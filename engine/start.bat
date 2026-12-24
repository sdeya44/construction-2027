@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
if exist .venv\ok goto run
python -m venv .venv
if errorlevel 1 goto bad
.venv\Scripts\python -m pip install -r requirements.txt
if errorlevel 1 goto bad
echo ok> .venv\ok
:run
.venv\Scripts\python server.py %*
if errorlevel 1 pause
exit /b
:bad
echo Installation failed. Python 3.12 or newer and an internet connection are required.
pause
