@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "dev-loader\launch-isolated-mozaika.ps1"
