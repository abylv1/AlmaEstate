@echo off
cd /d "%~dp0"
call Start.cmd admin
if not errorlevel 1 pause
