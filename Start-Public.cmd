@echo off
setlocal
cd /d "%~dp0"
rem Public link via ngrok. Put your free ngrok domain (for example name.ngrok-free.app) into public-domain.txt
where ngrok >nul 2>&1
if errorlevel 1 (
  echo ngrok not found. Install it: winget install ngrok.ngrok
  echo Then run once: ngrok config add-authtoken YOUR_TOKEN
  goto fail
)
if not exist "public-domain.txt" (
  echo Create public-domain.txt with your ngrok domain, for example name.ngrok-free.app
  goto fail
)
set "DOMAIN="
set /p DOMAIN=<public-domain.txt
if not defined DOMAIN (
  echo public-domain.txt is empty.
  goto fail
)
set "DOMAIN=%DOMAIN: =%"
set "DOMAIN=%DOMAIN:https://=%"
set "DOMAIN=%DOMAIN:/=%"
set ALMA_PUBLIC_URL=https://%DOMAIN%
start "ngrok AlmaEstate" ngrok http 8000 --url=%ALMA_PUBLIC_URL%
call "%~dp0Start.cmd"
exit /b %errorlevel%
:fail
pause
exit /b 1
