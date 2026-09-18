@echo off
cd /d %~dp0
set "IEOS_HOST=0.0.0.0"
set "IEOS_TLS_KEY_PATH=%~dp0certs\lan-key.pem"
set "IEOS_TLS_CERT_PATH=%~dp0certs\lan-cert.pem"
call pnpm run build
if errorlevel 1 exit /b %errorlevel%
call pnpm start
