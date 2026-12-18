@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.11 -m venv .venv 2>nul || py -3.12 -m venv .venv 2>nul || python -m venv .venv
  if errorlevel 1 goto fail
)
if not exist ".venv\alma-ready-1" goto install
".venv\Scripts\python.exe" -c "import pgserver, psycopg, fastapi, uvicorn, sqlalchemy, alembic, shapely, PIL" >nul 2>&1
if not errorlevel 1 goto launch
:install
  ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r backend\requirements-local.txt
  if errorlevel 1 goto fail
  echo installed > ".venv\alma-ready-1"
:launch
".venv\Scripts\python.exe" local.py %1
if errorlevel 1 goto fail
exit /b 0
:fail
echo AlmaEstate stopped. See the error above. PostgreSQL log: .local\postgres.log
pause
exit /b 1
