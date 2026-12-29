"""שרת מקומי: מגיש את התוכנה ומריץ אנליזה במחשב הזה. אינו נגיש מהרשת.

python server.py [--port 8727] [--app ../dist-single/index.html] [--no-browser]

הדף והשירות באותה כתובת, ולכן אין CORS. דף מאתר אחר אינו יכול להפעיל את השירות: נבדקים Host, Origin וסוג התוכן.
"""
import argparse
import json
import os
import secrets
import sys
import threading
import time
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from connector import Connector

HERE = os.path.dirname(os.path.abspath(__file__))
MAX_BODY = 60_000_000


class Job:
    """הרצה אחת בכל פעם: OpenSees מחזיק מודל יחיד בתהליך"""

    def __init__(self):
        self.lock = threading.Lock()
        self.id, self.state, self.done, self.total, self.result, self.error, self.stop = 0, 'idle', 0, 0, None, '', threading.Event()

    def start(self, model):
        with self.lock:
            if self.state == 'running':
                return None
            self.id += 1
            self.state, self.done, self.total, self.result, self.error, self.stop = 'running', 0, 0, None, '', threading.Event()
        threading.Thread(target=self._work, args=(model,), daemon=True).start()
        return self.id

    def _progress(self, i, n):
        self.done, self.total = i, n

    def _work(self, model):
        import loads
        import solve
        try:
            r = solve.run(model, self._progress, self.stop.is_set)
            self.result, state = r, 'done'
        except InterruptedError:
            state = 'cancelled'
        except loads.LoadError as x:
            self.error, state = str(x), 'error'
        except Exception as x:
            traceback.print_exc()
            self.error, state = f'תקלה בשירות האנליזה: {type(x).__name__}: {x}', 'error'
        with self.lock:
            self.state = state

    def view(self):
        return dict(id=self.id, state=self.state, done=self.done, total=self.total, error=self.error)


class Engines:
    """הספריות הכבדות נטענות ברקע, והחלון נפתח מיד. מי ששואל עליהן ממתין לסוף הטעינה"""

    def __init__(self, lazy, cad_only=False):
        self.ready, self.info, self.error = threading.Event(), None, None
        if cad_only:
            self.error = RuntimeError("מצב CAD בלבד: שירות האנליזה אינו פעיל")
            self.ready.set()
        elif lazy:
            threading.Thread(target=self._load, daemon=True).start()
        else:
            self._load()
            if self.error:
                raise self.error

    def _load(self):
        try:
            import adapters
            versions = adapters.versions()
            import openseespy.opensees  # noqa: F401
            import loads  # noqa: F401
            self.info = dict(versions=versions)
        except Exception as x:  # גם ספרייה חסרה וגם DLL שלא נטען
            self.error = x
        self.ready.set()


class Files:
    """פרויקטים שנפתחו בלחיצה כפולה. הדף מקבל מזהה אקראי, ולכן הוא קורא ושומר רק קובץ שהמשתמש פתח"""

    def __init__(self):
        self.by = {}

    def add(self, path):
        path = os.path.abspath(path)
        if not path.lower().endswith('.k27') or not os.path.isfile(path):
            raise ValueError('אפשר לפתוח רק קובץ פרויקט קיים, עם הסיומת k27')
        k = secrets.token_hex(16)
        self.by[k] = path
        return k

    def read(self, k):
        with open(self.by[k], encoding='utf-8') as f:
            return dict(name=os.path.basename(self.by[k]), text=f.read())

    def write(self, k, text):
        """כותב לקובץ זמני ואז מחליף, כדי שתקלה באמצע לא תמחק את הפרויקט"""
        path = self.by[k]
        tmp = path + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)


def handler(job, app, port, eng, link, files, seen):
    hosts = {f'127.0.0.1:{port}', f'localhost:{port}'}

    class H(BaseHTTPRequestHandler):
        server_version = 'K27'

        def log_message(self, *_):
            pass

        def send(self, code, body, kind='application/json; charset=utf-8', frame=False):
            b = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(b)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('X-Frame-Options', 'SAMEORIGIN' if frame else 'DENY')
            if frame: self.send_header('Content-Security-Policy', "frame-ancestors 'self'")
            self.end_headers()
            self.wfile.write(b)

        def allowed(self):
            o = self.headers.get('Origin')
            if self.headers.get('Host') in hosts and (o is None or o in {f'http://{h}' for h in hosts}):
                return True
            self.close_connection = True
            self.send(403, {'error': 'הבקשה לא הגיעה מהתוכנה'})
            return False

        def relay(self, method):
            body = None
            if method == 'POST':
                n = int(self.headers.get('Content-Length') or 0)
                if not 0 < n <= 8_000_000:
                    return self.send(413, {'error': 'גודל הבקשה אינו תקין'})
                body = self.rfile.read(n)
            try:
                code, head, out = link.forward(method, self.path[len('/connector'):], body)
            except RuntimeError as x:
                return self.send(503, {'error': str(x)})
            kind = next((v for k, v in head.items() if k.lower() == 'content-type'), 'application/octet-stream')
            self.send(code, out, kind, frame=method == 'GET' and self.path.split('?')[0] == '/connector/index.html' and kind.startswith('text/html'))

        def do_GET(self):
            if not self.allowed():
                return
            seen['at'] = time.monotonic()
            if self.path.split('?')[0] in ('/', '/index.html'):
                with open(app, 'rb') as f:
                    return self.send(200, f.read(), 'text/html; charset=utf-8')
            if self.path == '/connector/health':
                return self.send(200, link.health())
            if self.path.startswith('/connector/'):
                return self.relay('GET')
            if self.path == '/api/health':
                eng.ready.wait(120)
                if eng.info is None:
                    return self.send(503, {'error': f'מנוע החישוב לא נטען: {eng.error}'})
                return self.send(200, dict(service='k27-analysis/1', **eng.info))
            if self.path == '/api/alive':
                return self.send(200, dict(service='k27'))
            if self.path.startswith('/api/file/'):
                try:
                    return self.send(200, files.read(self.path[len('/api/file/'):]))
                except (KeyError, OSError, ValueError):
                    return self.send(404, {'error': 'הקובץ אינו נגיש'})
            if self.path == '/api/job':
                return self.send(200, job.view())
            if self.path == '/api/result':
                return self.send(200, job.result) if job.state == 'done' else self.send(409, {'error': 'אין תוצאה'})
            self.send(404, {'error': 'לא נמצא'})

        def do_POST(self):
            if not self.allowed():
                return
            self.close_connection = True
            if (self.headers.get('Content-Type') or '').split(';')[0] != 'application/json':
                return self.send(415, {'error': 'נדרש JSON'})
            if self.path.startswith('/connector/api/'):
                return self.relay('POST')
            if self.path == '/api/cancel':
                job.stop.set()
                return self.send(200, job.view())
            if self.path == '/api/open' or self.path.startswith('/api/file/'):
                n = int(self.headers.get('Content-Length') or 0)
                if not 0 < n <= MAX_BODY:
                    return self.send(413, {'error': 'גודל הקובץ אינו תקין'})
                try:
                    q = json.loads(self.rfile.read(n))
                    if self.path == '/api/open':
                        return self.send(200, dict(id=files.add(str(q['path']))))
                    files.write(self.path[len('/api/file/'):], str(q['text']))
                    return self.send(200, dict(ok=True))
                except (KeyError, TypeError):
                    return self.send(404, {'error': 'הקובץ אינו נגיש'})
                except (OSError, ValueError) as x:
                    return self.send(409, {'error': f'הקובץ לא נשמר: {x}'})
            if self.path != '/api/run':
                return self.send(404, {'error': 'לא נמצא'})
            # A missing/disabled analysis engine must reject before creating a job.
            eng.ready.wait(120)
            if eng.info is None:
                return self.send(503, {'error': f'מנוע החישוב לא נטען: {eng.error}'})
            try:
                n = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                n = 0
            if not 0 < n <= MAX_BODY:
                return self.send(413, {'error': 'גודל המודל אינו תקין'})
            try:
                model = json.loads(self.rfile.read(n))
                if not isinstance(model, dict):
                    raise ValueError
            except ValueError:
                return self.send(400, {'error': 'המודל אינו JSON תקין'})
            k = job.start(model)
            self.send(202, dict(id=k)) if k else self.send(409, {'error': 'הרצה אחרת עדיין פועלת'})
    return H


class Local(ThreadingHTTPServer):
    # ב-Windows האפשרות הזו מרשה לשתי תוכנות להאזין לאותה כתובת
    allow_reuse_address = sys.platform != 'win32'


def serve(port, app, lazy=False, cad_only=False):
    eng = Engines(lazy, cad_only)  # בלי lazy ספרייה חסרה נכשלת כאן, לפני שהדף נפתח
    s = Local(('127.0.0.1', port), None)
    s.daemon_threads = True
    s.link = Connector()
    s.files, s.job, s.seen = Files(), Job(), dict(at=time.monotonic())
    s.RequestHandlerClass = handler(s.job, app, s.server_address[1], eng, s.link, s.files, s.seen)
    return s


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('--port', type=int, default=8727)
    a.add_argument('--app', default=os.path.join(HERE, '..', 'dist-single', 'index.html'))
    a.add_argument('--no-browser', action='store_true')
    a.add_argument('--cad-only', action='store_true', help='Start the model and local CAD connector without structural analysis')
    a = a.parse_args()
    if not os.path.isfile(a.app):
        sys.exit(f'לא נמצא קובץ התוכנה: {a.app}\nיש להריץ קודם: npm run build:single')
    s = serve(a.port, a.app, cad_only=a.cad_only)
    url = f'http://127.0.0.1:{s.server_address[1]}/'
    print(f'קונסטרוקציה 2027 פועלת בכתובת {url}\nלסגירה: Ctrl+C', flush=True)
    if not a.no_browser:
        webbrowser.open(url)
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        s.link.close()
