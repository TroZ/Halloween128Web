@echo off
rem Builds themes.json / themes.js from the theme folders in this folder (Windows).
rem Double-click this file after adding, removing or changing a theme's files.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-themes.ps1"
pause
