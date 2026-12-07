@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 is required. Install it and double-click this file again.
  pause
  exit /b 1
)
node scripts\serve.mjs --launch
if errorlevel 1 (
  pause
  exit /b 1
)
