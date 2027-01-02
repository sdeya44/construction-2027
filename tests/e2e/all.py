"""מריץ את כל בדיקות הדפדפן במקביל, מול dist-single/index.html. קודם: npm run build:single.

python tests/e2e/all.py [-j 3] [--logs DIR] [שם ...]
בדיקה שתלויה במחולל המחברים (engine/connector, שאינו במאגר) מדווחת SKIP כשהוא חסר, ולא נספרת כהצלחה.
"""
import argparse, concurrent.futures as cf, os, pathlib, subprocess, sys, tempfile, time

ROOT = pathlib.Path(__file__).resolve().parents[2]
CAD = {'connector.mjs', 'pro-cad.py'}
NOT_TESTS = {'all.py', 'profile_helper.py', 'studio_helper.py', 'shell.mjs'}


def chromium():
    for k in ('CHROMIUM_EXECUTABLE', 'KAYAN_CHROMIUM'):
        if os.environ.get(k): return os.environ[k]
    p = pathlib.Path('/opt/pw-browsers/chromium')
    if p.exists(): return str(p)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw: return pw.chromium.executable_path


def run(f, env, logs):
    t = time.time(); shots = logs / f.stem; shots.mkdir(parents=True, exist_ok=True)
    e = dict(env, K27_SCREENSHOTS=str(shots), KAYAN_SCREEN_DIR=str(shots), KAYAN_VISUAL_QA=str(shots), K27_SCREEN_DIR=str(shots), SHOTS=str(shots))
    try: r = subprocess.run(['node' if f.suffix == '.mjs' else sys.executable, str(f)], cwd=ROOT, env=e, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=1500); code, out = r.returncode, r.stdout
    except subprocess.TimeoutExpired as x: code, out = 124, (x.stdout or b'') + b'\nTIMEOUT'
    (logs / f'{f.name}.log').write_bytes(out)
    return f.name, code, time.time() - t, out.decode('utf-8', 'replace').strip().splitlines()[-1:] or ['']


def main():
    a = argparse.ArgumentParser(); a.add_argument('-j', type=int, default=3); a.add_argument('--logs'); a.add_argument('names', nargs='*'); a = a.parse_args()
    logs = pathlib.Path(a.logs or tempfile.mkdtemp(prefix='k27-e2e-')).resolve(); logs.mkdir(parents=True, exist_ok=True); chrome = chromium()
    env = {'PY': sys.executable, **os.environ, 'CHROMIUM_EXECUTABLE': chrome, 'KAYAN_CHROMIUM': chrome, 'LC_ALL': 'C.UTF-8', 'PYTHONIOENCODING': 'utf-8'}; cad = (ROOT / 'engine/connector').is_dir()
    if cad: env.setdefault('K27_CAD', '1')  # החלק של pro-recipes שעובר דרך המחולל
    files = sorted((f for f in pathlib.Path(__file__).parent.iterdir() if f.suffix in ('.py', '.mjs') and f.name not in NOT_TESTS and (not a.names or any(n in f.name for n in a.names))), key=lambda f: -f.stat().st_size)
    skip = [f for f in files if f.name in CAD and not cad]; bad = []
    for f in skip: print(f'SKIP {f.name}: engine/connector אינו מותקן', flush=True)
    with cf.ThreadPoolExecutor(a.j) as ex:
        for x in cf.as_completed([ex.submit(run, f, env, logs) for f in files if f not in skip]):
            name, code, sec, last = x.result(); bad += [name] if code else []; print(f'{"FAIL" if code else "PASS"} {name} ({sec:.0f}s){"  " + last[0][:200] if code else ""}', flush=True)
    print(f'{len(files) - len(skip) - len(bad)} עברו, {len(bad)} נכשלו, {len(skip)} דולגו. יומנים: {logs}'); sys.exit(1 if bad else 0)


if __name__ == '__main__': main()
