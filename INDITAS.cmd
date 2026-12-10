@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launch.ps1" -Language auto -DefaultLanguage hu %*
if errorlevel 1 pause
