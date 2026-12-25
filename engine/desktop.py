"""התוכנה כחלון רגיל במחשב: python desktop.py [project.k27]

מפעיל את השירות ופותח אותו בחלון משלו, בלי שורת כתובת ובלי חלון שחור. סגירת החלון סוגרת את הכול.
החלון הוא Microsoft Edge, שמגיע עם Windows, בפרופיל נפרד של התוכנה. לכן היסטוריה ותוספים של הדפדפן אינם מעורבים.
הפעלה שנייה, או לחיצה כפולה על פרויקט, משתמשת בשירות שכבר פועל.
"""
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
# הכתובת קבועה: הספרייה וההגדרות נשמרות בחלון לפי הכתובת
PORT = 8727
NAME = 'KAYAN 2027'


def home():
    base = os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), '.local', 'share')
    d = os.path.join(base, 'KAYAN2027')
    os.makedirs(d, exist_ok=True)
    return d


def ask(port, path, body=None):
    q = urllib.request.Request(f'http://127.0.0.1:{port}{path}', None if body is None else json.dumps(body).encode(), {'Content-Type': 'application/json'} if body is not None else {})
    # בלי שרת מתווך: בחברות עם proxy הפנייה למחשב עצמו נכשלת
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(q, timeout=5) as r:
        return json.load(r)


def running(port):
    try:
        return ask(port, '/api/alive').get('service') == 'k27'
    except (OSError, ValueError, AttributeError):
        return False


def browser():
    """Edge, ואם אין אז Chrome. None: הדפדפן הרגיל של המחשב"""
    if os.environ.get('K27_BROWSER'):
        return os.environ['K27_BROWSER']
    if sys.platform != 'win32':
        return shutil.which('microsoft-edge') or shutil.which('google-chrome') or shutil.which('chromium')
    import winreg
    for exe in ('msedge.exe', 'chrome.exe'):
        for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            try:
                p = winreg.QueryValue(root, rf'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exe}').strip('"')
            except OSError:
                continue
            if os.path.isfile(p):
                return p
    return None


def window(url):
    """מחזיר את תהליך החלון, או None כשנפתח בדפדפן הרגיל"""
    exe = browser()
    if exe:
        try:
            return subprocess.Popen([exe, f'--app={url}', f'--user-data-dir={os.path.join(home(), "window")}', '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--disable-sync',
                                     '--disable-features=Translate,msEdgeSidebarV2', '--window-size=1500,920'])
        except OSError:
            traceback.print_exc()
    webbrowser.open(url)
    return None


def message(text):
    print(text, flush=True)
    if sys.platform == 'win32' and not os.environ.get('K27_QUIET'):
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, NAME, 0x10)


def hold(s, proc, opened, quiet=180):
    """עד שהחלון נסגר. חלון שנסגר מיד מסר את הדף לדפדפן שכבר פתוח, ואז ממתינים לפי הדף עצמו"""
    if proc:
        proc.wait()
        if time.monotonic() - opened > 8:
            return
    while time.monotonic() - s.seen['at'] < quiet or s.job.state == 'running':
        time.sleep(1)


def main(argv):
    path = next((a for a in argv if not a.startswith('--')), None)
    port = int(os.environ.get('K27_PORT') or PORT)
    app = next((p for p in (os.path.join(HERE, '..', 'index.html'), os.path.join(HERE, '..', 'dist-single', 'index.html')) if os.path.isfile(p)), None)
    if not app:
        message('קובץ התוכנה חסר. יש להתקין אותה מחדש.')
        return 1
    if running(port):
        window(f'http://127.0.0.1:{port}/' + (f'?file={ask(port, "/api/open", dict(path=path))["id"]}' if path else ''))
        return 0
    import server
    try:
        s = server.serve(port, app, lazy=True)
    except OSError:
        message(f'הכתובת הפנימית {port} תפוסה בידי תוכנה אחרת, ולכן התוכנה לא נפתחה. הפעלה מחדש של המחשב פותרת את זה בדרך כלל.')
        return 1
    threading.Thread(target=s.serve_forever, daemon=True).start()
    try:
        url = f'http://127.0.0.1:{port}/' + (f'?file={s.files.add(path)}' if path else '')
        opened = time.monotonic()
        hold(s, window(url), opened)
    finally:
        s.link.close()
        s.shutdown()
    return 0


if __name__ == '__main__':
    if sys.stdout is None or sys.stderr is None:  # בלי חלון שחור אין לאן להדפיס, ולכן כותבים לקובץ
        sys.stdout = sys.stderr = open(os.path.join(home(), 'log.txt'), 'w', encoding='utf-8', buffering=1)
    try:
        sys.exit(main(sys.argv[1:]))
    except SystemExit:
        raise
    except BaseException as x:
        traceback.print_exc()
        message(f'התוכנה לא נפתחה: {x}\nהפרטים בקובץ {os.path.join(home(), "log.txt")}')
        sys.exit(1)
