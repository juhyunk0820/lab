@echo off
setlocal
powershell.exe -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0Register-Owner.ps1"
exit /b %errorlevel%
