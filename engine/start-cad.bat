@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
if exist ".venv-cad\Scripts\python.exe" goto install
py -3.12 -m venv .venv-cad
if errorlevel 1 goto bad
:install
.venv-cad\Scripts\python -c "import OCP.gp,numpy" >nul 2>&1
if not errorlevel 1 goto run
.venv-cad\Scripts\python -m pip install -r connector\requirements.txt
if errorlevel 1 goto bad
:run
.venv-cad\Scripts\python -c "import OCP.gp,numpy"
if errorlevel 1 goto bad
.venv-cad\Scripts\python server.py --cad-only %*
if errorlevel 1 goto bad
exit /b 0
:bad
echo CAD-only startup failed. Install Python 3.12 64-bit and check internet access for the first dependency installation.
pause
exit /b 1
