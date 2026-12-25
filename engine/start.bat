@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
rem The Windows build of OpenSees is linked to python312.dll, so only Python 3.12 can load it.
if not exist .venv\ok goto install
.venv\Scripts\python -c "import sys; sys.exit(sys.version_info[:2] != (3, 12))" >nul 2>&1
if errorlevel 1 goto install
goto run
:install
set PY=py -3.12
%PY% -c "import sys" >nul 2>&1
if not errorlevel 1 goto make
set PY=python
%PY% -c "import sys; sys.exit(sys.version_info[:2] != (3, 12))" >nul 2>&1
if errorlevel 1 goto nopython
:make
if exist .venv rmdir /s /q .venv
%PY% -m venv .venv
if errorlevel 1 goto bad
.venv\Scripts\python -m pip install -r requirements.txt
if errorlevel 1 goto bad
.venv\Scripts\python -c "import openseespy.opensees, Pynite, eurocodepy, scipy"
if errorlevel 1 goto noload
echo ok> .venv\ok
:run
if not exist connector\requirements.txt goto start
if exist .venv\connector-ok goto start
echo Installing the connection generator. This happens once and needs the internet.
.venv\Scripts\python -m pip install -r connector\requirements.txt
if errorlevel 1 goto noconn
.venv\Scripts\python -c "import OCP.gp, numpy"
if errorlevel 1 goto noconn
echo ok> .venv\connector-ok
goto start
:noconn
echo The connection generator was not installed. The rest of the program works without it.
:start
.venv\Scripts\python server.py %*
if errorlevel 1 pause
exit /b
:nopython
echo Python 3.12, 64-bit, was not found. Newer versions do not work with the analysis engine on Windows.
echo Install "Windows installer (64-bit)" for Python 3.12 from https://www.python.org/downloads/windows/ and run this file again.
pause
exit /b 1
:bad
echo Installation failed. An internet connection is required for the first run only.
pause
exit /b 1
:noload
echo The libraries were installed, but the analysis engine could not be loaded. Please send the text above.
pause
exit /b 1
