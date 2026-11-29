@echo off
cd /d %~dp0
set "IEOS_HOST=127.0.0.1"
call pnpm run build
if errorlevel 1 exit /b %errorlevel%
call pnpm start
