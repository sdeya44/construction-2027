"""המעבר למחולל המחברים, מול מחולל מדומה. אינו דורש את המחולל עצמו."""
import json
import os
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from connector import Connector  # noqa: E402

FAKE = '''
import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
class H(BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def out(s, x):
        b = json.dumps(x).encode(); s.send_response(200); s.send_header('Content-Type', 'application/json'); s.send_header('Set-Cookie', 'a=b'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s): s.out(dict(path=s.path, pid=os.getpid()))
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['Content-Length'])))
        if q.get('die') and not os.path.exists('died'): open('died', 'w').close(); os._exit(3)
        if q.get('always'): os._exit(4)
        s.out(dict(got=q, pid=os.getpid()))
v = HTTPServer(('127.0.0.1', 0), H)
threading.Thread(target=lambda: (sys.stdin.buffer.read(), os._exit(0)), daemon=True).start()
print('noise before'); print('KAYAN-CONNECTOR', v.server_port, flush=True); print('x' * 200000, flush=True); v.serve_forever()
'''


def folder(server=FAKE):
    d = tempfile.mkdtemp()
    with open(os.path.join(d, 'node_k27.py'), 'w', encoding='utf-8') as f:
        f.write("VERSION='9.9.9'\n")
    with open(os.path.join(d, 'server.py'), 'w', encoding='utf-8') as f:
        f.write(server)
    return d


def fails(f, text):
    try:
        f()
    except RuntimeError as x:
        assert text in str(x), str(x)
        return
    raise AssertionError('לא נכשל')


class ConnectorTest(unittest.TestCase):
    def test_missing(self):
        h = Connector(os.path.join(tempfile.mkdtemp(), 'none')).health()
        assert h['ok'] is False and 'אינו מותקן' in h['why']

    def test_relay_and_restart(self):
        c = Connector(folder())
        assert c.proc is None and c.health() == dict(ok=True, version='9.9.9')
        code, head, body = c.forward('GET', '/index.html?k27=1')
        a = json.loads(body)
        assert code == 200 and a['path'] == '/index.html?k27=1' and 'Set-Cookie' not in head
        assert json.loads(c.forward('POST', '/api/x', b'{"a": 1}')[2])['got'] == {'a': 1}
        # נפילה אחת: מופעל מחדש והבקשה נשלחת שוב
        b = json.loads(c.forward('POST', '/api/x', b'{"die": 1}')[2])
        assert b['got'] == {'die': 1} and b['pid'] != a['pid']
        # נפילה חוזרת: שגיאה, והשירות ממשיך
        fails(lambda: c.forward('POST', '/api/x', b'{"always": 1}'), 'הפסיק לענות')
        assert c.forward('GET', '/a')[0] == 200
        p = c.proc
        c.close()
        for _ in range(50):
            if p.poll() is not None:
                break
            time.sleep(.1)
        assert p.poll() is not None

    def test_paths(self):
        c = Connector(folder())
        for p in ('/../server.py', '/a/../../b', 'x'):
            assert c.forward('GET', p)[0] == 404
        assert c.proc is None

    def test_broken(self):
        c = Connector(folder("raise ModuleNotFoundError(\"No module named 'OCP'\")"))
        h = c.health()
        assert h['ok'] is False and 'CAD' in h['why']
        c = Connector(folder("raise ValueError('boom')"))
        assert 'boom' in c.health()['why']


if __name__ == '__main__':
    unittest.main()
