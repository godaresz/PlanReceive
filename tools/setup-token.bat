@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish-to-web.ps1" -SetToken
pause
