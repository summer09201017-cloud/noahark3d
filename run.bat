@echo off
REM noahark3d playtest. English-only, CRLF.
cd /d "%~dp0"
echo Starting Noah Ark 3D ...
if not exist "node_modules" call npm install
call npm run dev -- --open
pause
