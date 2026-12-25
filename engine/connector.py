"""מחולל המחברים מאחורי השירות המקומי.

המחולל רץ בתהליך נפרד, כי הוא טוען גרעין CAD ומודולים משלו. כאן רק מפעילים אותו ומעבירים אליו בקשות תחת /connector/.
התהליך נסגר יחד עם השירות: הוא קורא מצינור שהשירות מחזיק.
"""
import atexit
import http.client
import os
import subprocess
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
KEEP = {'content-type', 'content-length'}


class Connector:
    def __init__(self, folder=None, python=None):
        self.folder = folder or os.environ.get('K27_CONNECTOR') or os.path.join(HERE, 'connector')
        self.python, self.lock, self.proc, self.port = python or sys.executable, threading.Lock(), None, 0
        atexit.register(self.close)

    def version(self):
        """גרסת המחולל כפי שהוא רשום בקובץ שלו, בלי להפעיל אותו"""
        try:
            with open(os.path.join(self.folder, 'node_k27.py'), encoding='utf-8') as f:
                for line in f:
                    if line.startswith('VERSION='):
                        return line.split("'")[1]
        except OSError:
            pass
        return None

    def health(self):
        v = self.version()
        if not v:
            return dict(ok=False, why='המחולל אינו מותקן. יש להעתיק את תיקיית connector אל engine')
        try:
            self.start()
            return dict(ok=True, version=v)
        except RuntimeError as x:
            return dict(ok=False, version=v, why=str(x))

    def start(self):
        with self.lock:
            if self.proc and self.proc.poll() is None:
                return self.port
            env = {**os.environ, 'PYTHONUTF8': '1', 'PYTHONDONTWRITEBYTECODE': '1'}
            try:
                self.proc = subprocess.Popen([self.python, os.path.join(self.folder, 'server.py'), '--port', '0', '--embedded'], cwd=self.folder, env=env,
                                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            except OSError as x:
                raise RuntimeError(f'המחולל לא הופעל: {x}') from None
            tail = []
            threading.Thread(target=lambda p: [tail.append(l) or tail.__delitem__(slice(0, -20)) for l in p.stderr], args=(self.proc,), daemon=True).start()
            for raw in self.proc.stdout:
                if raw.startswith(b'KAYAN-CONNECTOR '):
                    self.port = int(raw.split()[1])
                    # הגרעין מדפיס לפלט. קוראים אותו כל הזמן כדי שהצינור לא יתמלא ויעצור את התהליך
                    threading.Thread(target=lambda p: [None for _ in p.stdout], args=(self.proc,), daemon=True).start()
                    return self.port
            self.proc.wait(10)
            why = b''.join(tail[-3:]).decode('utf-8', 'replace').strip()
            raise RuntimeError('חסרה ספריית ה-CAD של המחולל. יש להריץ את start.bat שוב עם חיבור לאינטרנט' if 'OCP' in why or 'numpy' in why else f'המחולל לא עלה: {why[-300:]}')

    def forward(self, method, path, body=None):
        """מחזיר (קוד, כותרות, תוכן). path בלי הקידומת /connector"""
        if '..' in path or not path.startswith('/'):
            return 404, {}, b''
        for again in (True, False):
            port = self.start()
            c = http.client.HTTPConnection('127.0.0.1', port, timeout=300)
            try:
                c.request(method, path, body, {'Content-Type': 'application/json'} if body is not None else {})
                r = c.getresponse()
                return r.status, {k: v for k, v in r.getheaders() if k.lower() in KEEP}, r.read()
            except (OSError, http.client.HTTPException):
                # תהליך שנפל מופעל מחדש פעם אחת. חישוב שנכשל פעמיים מוחזר כשגיאה
                try:
                    self.proc.wait(1)  # הקשר נסגר רגע לפני שהתהליך נרשם כסגור
                except subprocess.TimeoutExpired:
                    again = False
                if again:
                    continue
                raise RuntimeError('המחולל הפסיק לענות באמצע החישוב') from None
            finally:
                c.close()

    def close(self):
        p, self.proc = self.proc, None
        if p and p.poll() is None:
            try:
                p.stdin.close()
                p.wait(3)
            except (OSError, subprocess.TimeoutExpired):
                p.kill()
