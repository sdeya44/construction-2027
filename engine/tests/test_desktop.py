"""חלון התוכנה: פתיחה, פרויקט בלחיצה כפולה, שמירה לאותו קובץ, הפעלה שנייה וסגירה. הדפדפן מוחלף בתוכנית קטנה."""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
FAKE = '''#!{py}
import os, sys, time
open(os.environ['OUT'], 'a').write([a for a in sys.argv if a.startswith('--app=')][0][6:] + '\\n')
while os.path.exists(os.environ['OPEN']): time.sleep(.05)
'''


def call(url, body=None, **head):
    q = urllib.request.Request(url, None if body is None else json.dumps(body).encode(), {'Content-Type': 'application/json', **head})
    try:
        with urllib.request.urlopen(q, timeout=60) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as x:
        return x.code, json.load(x)


@unittest.skipIf(sys.platform == 'win32', 'הדפדפן המדומה הוא סקריפט')
class DesktopTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            self.port = s.getsockname()[1]
        b, self.out, self.open = (os.path.join(self.d, n) for n in ('browser', 'out', 'open'))
        with open(b, 'w') as f:
            f.write(FAKE.format(py=sys.executable))
        os.chmod(b, 0o755)
        open(self.open, 'w').close()
        self.page = os.path.join(HERE, '..', '..', 'dist-single', 'index.html')
        self.env = {**os.environ, 'OUT': self.out, 'OPEN': self.open, 'K27_BROWSER': b, 'K27_PORT': str(self.port), 'LOCALAPPDATA': self.d}
        self.file = os.path.join(self.d, 'סככה א.k27')
        with open(self.file, 'w', encoding='utf-8') as f:
            f.write('{"a": "ישן"}')

    def run_app(self, *a):
        return subprocess.Popen([sys.executable, os.path.join(HERE, '..', 'desktop.py'), *a], env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)

    def urls(self, n):
        for _ in range(200):
            if os.path.exists(self.out):
                l = open(self.out).read().split()
                if len(l) >= n:
                    return l
            time.sleep(.05)
        raise AssertionError('החלון לא נפתח')

    def test_flow(self):
        if not os.path.isfile(self.page):
            self.skipTest('נדרש npm run build:single')
        p, at = self.run_app(self.file), f'http://127.0.0.1:{self.port}'
        try:
            k = self.urls(1)[0].split('?file=')[1]
            self.assertEqual(call(f'{at}/api/file/{k}')[1], dict(name='סככה א.k27', text='{"a": "ישן"}'))
            self.assertEqual(call(f'{at}/api/file/{k}', dict(text='{"a": "חדש"}'))[0], 200)
            with open(self.file, encoding='utf-8') as f:
                self.assertEqual(f.read(), '{"a": "חדש"}')
            self.assertEqual(sorted(x for x in os.listdir(self.d) if x.endswith('.tmp')), [])
            # אתר אחר אינו יכול לפתוח או לכתוב, ומזהה שלא ניתן אינו קורא דבר
            self.assertEqual(call(f'{at}/api/open', dict(path=self.file), Origin='https://example.com')[0], 403)
            self.assertEqual(call(f'{at}/api/file/{k}', dict(text='x'), Origin='https://example.com')[0], 403)
            self.assertEqual(call(f'{at}/api/file/abc')[0], 404)
            self.assertEqual(call(f'{at}/api/file/abc', dict(text='x'))[0], 404)
            self.assertEqual(call(f'{at}/api/file/{k}', [1])[0], 404)
            self.assertEqual(call(f'{at}/api/open', dict(path='/etc/passwd'))[0], 409)
            self.assertEqual(call(f'{at}/api/health')[1]['service'], 'k27-analysis/1')
            # הפעלה שנייה: חלון נוסף באותו שירות
            q = self.run_app(self.file)
            self.assertIn(f':{self.port}/?file=', self.urls(2)[1])
            time.sleep(8.5)
        finally:
            os.remove(self.open)
        self.assertEqual(p.wait(20), 0)
        self.assertEqual(q.wait(20), 0)
        p.stdout.close()
        q.stdout.close()

    def test_port_taken(self):
        with socket.socket() as s:
            s.bind(('127.0.0.1', self.port))
            s.listen()
            p = self.run_app()
            text = p.communicate(timeout=60)[0].decode()
        self.assertEqual(p.returncode, 1)
        self.assertIn('תפוסה', text)


if __name__ == '__main__':
    unittest.main()
