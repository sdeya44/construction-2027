"""בונה את התקנת Windows על Linux: python desktop/build.py [--connector DIR] [--out DIR] [--no-setup]

דורש makensis, x86_64-w64-mingw32-gcc, rsvg-convert, convert, pip ו-zstandard, ואחרי npm run build:single.
כל רכיב מורד מהכתובת שב-lock.json ונבדק מול החתימה שלו. --wine WRAPPER מהדר את קובצי Python מראש, כדי שההפעלה הראשונה תהיה מהירה.
המחולל אינו במאגר, ולכן התקנה שכוללת אותו אינה מיועדת לפרסום.
"""
import argparse
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DROP = {'test', 'tests', 'idlelib', 'tkinter', 'ensurepip', 'lib2to3', 'turtledemo', 'pydoc_data', '__pycache__'}


def fetch(x, cache):
    f = cache / x['url'].rsplit('/', 1)[1]
    if not f.is_file() or hashlib.sha256(f.read_bytes()).hexdigest() != x['sha256']:
        with urllib.request.urlopen(x['url']) as r:
            f.write_bytes(r.read())
    if hashlib.sha256(f.read_bytes()).hexdigest() != x['sha256']:
        sys.exit(f'החתימה של {f.name} אינה תואמת')
    return f


def runtime(out, lock, cache):
    import zstandard
    sp = out / 'Lib' / 'site-packages'
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        for x in lock:
            if x['kind'] == 'conda':
                z = zipfile.ZipFile(fetch(x, cache))
                n = next(k for k in z.namelist() if k.startswith('pkg-'))
                raw = zstandard.ZstdDecompressor().stream_reader(io.BytesIO(z.read(n))).read()
                tarfile.open(fileobj=io.BytesIO(raw)).extractall(t / 'c', filter='data')
        out.mkdir(parents=True)
        for f in (t / 'c').iterdir():
            # api-ms-win ו-ucrtbase הם חלק מ-Windows 10 ואילך
            if f.name in ('DLLs', 'Lib', 'python.exe', 'pythonw.exe', 'LICENSE_PYTHON.txt') or (f.suffix == '.dll' and not re.match(r'api-ms-win|ucrtbase', f.name)):
                shutil.move(f, out / f.name)
        for f in (t / 'c' / 'Library' / 'bin').glob('*.dll'):
            shutil.move(f, out / f.name)
        shutil.rmtree(sp, ignore_errors=True)
        sp.mkdir()
        for x in lock:
            if x['kind'] == 'conda':
                continue
            f = fetch(x, cache)
            if x['kind'] == 'source':
                subprocess.run([sys.executable, '-m', 'pip', 'wheel', '-q', '--no-deps', '-w', t / 'w', f], check=True)
                f = next((t / 'w').glob(x['name'] + '*.whl'))
            zipfile.ZipFile(f).extractall(sp)
        for d in list(sp.glob('*.data')):
            for k in ('purelib', 'platlib'):
                if (d / k).is_dir():
                    shutil.copytree(d / k, sp, dirs_exist_ok=True)
            shutil.rmtree(d)
    for d in sorted(out.rglob('*'), reverse=True):
        # numpy.testing נטען בידי scipy, ולכן רק תיקיות בשם tests
        if d.is_dir() and (d.name in ('tests', '__pycache__') or (d.parent == out / 'Lib' and d.name in DROP)):
            shutil.rmtree(d)
    for f in ('*.lib', '*.pdb', '*.a'):
        for q in out.rglob(f):
            q.unlink()


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--connector')
    a.add_argument('--out', default=str(ROOT / 'dist-desktop'))
    a.add_argument('--cache', default=str(Path.home() / '.cache' / 'k27-win'))
    a.add_argument('--wine')
    a.add_argument('--no-setup', action='store_true')
    a = a.parse_args()
    ver = json.loads((ROOT / 'package.json').read_text())['version']
    page = ROOT / 'dist-single' / 'index.html'
    if not page.is_file():
        sys.exit('יש להריץ קודם npm run build:single')
    lock = [x for x in json.loads((HERE / 'lock.json').read_text()) if a.connector or x.get('only') != 'connector']
    out, cache = Path(a.out).resolve(), Path(a.cache)
    cache.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(out, ignore_errors=True)
    src = out / 'app'
    runtime(src / 'runtime', lock, cache)
    eng = src / 'app' / 'engine'
    shutil.copytree(ROOT / 'engine', eng, ignore=shutil.ignore_patterns('.venv', '__pycache__', 'tests', 'connector', 'start.*', 'requirements.txt'))
    shutil.copy(page, src / 'app' / 'index.html')
    if a.connector:
        shutil.copytree(a.connector, eng / 'connector', ignore=shutil.ignore_patterns('__pycache__', 'test_*', '*.md'))
    more = Path(a.connector or '.') / 'LICENSES.txt'
    (src / 'licenses.txt').write_text('רכיבי קוד פתוח בתוכנה\n\n' + '\n'.join(f"{x['name']} {x.get('version', '')}: {x['license']}\n  {x['url']}" for x in lock) + '\n' + (more.read_text(encoding='utf-8') if a.connector and more.is_file() else ''), encoding='utf-8-sig')
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        for s in (16, 24, 32, 48, 64, 256):
            subprocess.run(['rsvg-convert', '-w', str(s), '-h', str(s), '-o', t / f'{s}.png', ROOT / 'public' / 'icon.svg'], check=True)
        subprocess.run(['convert', *[t / f'{s}.png' for s in (16, 24, 32, 48, 64, 256)], t / 'icon.ico'], check=True)
        for f in ('launcher.rc', 'launcher.c', 'setup.nsi'):
            shutil.copy(HERE / f, t)
        subprocess.run(['x86_64-w64-mingw32-windres', f'-DVER_N={ver.replace(".", ",")},0', f'-DVER_S=\\"{ver}\\"', 'launcher.rc', 'rc.o'], cwd=t, check=True)
        subprocess.run(['x86_64-w64-mingw32-gcc', '-O2', '-s', '-municode', '-mwindows', '-static', 'launcher.c', 'rc.o', '-o', src / 'KAYAN 2027.exe', '-lshell32', '-luser32'], cwd=t, check=True)
        if a.wine:
            subprocess.run([a.wine, 'wine', src / 'runtime' / 'python.exe', '-X', 'utf8', '-m', 'compileall', '-q', '-j', '1', '--invalidation-mode', 'unchecked-hash', src / 'runtime' / 'Lib', eng], check=False)
        if not a.no_setup:
            exe = out / f'KAYAN-2027-Setup-{ver}.exe'
            subprocess.run(['makensis', '-V2', '-INPUTCHARSET', 'UTF8', f'-DVER={ver}', f'-DSRC={src}', f'-DOUT={exe}', 'setup.nsi'], cwd=t, check=True)
            print(exe, round(exe.stat().st_size / 1e6), 'MB')


if __name__ == '__main__':
    main()
