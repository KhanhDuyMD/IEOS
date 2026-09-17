@echo off
cd /d %~dp0
call pnpm run build
if errorlevel 1 exit /b %errorlevel%
call pnpm start
