@echo off
chcp 65001 >nul
cd /d "%~dp0"
node scripts\publish-map.mjs --publish
set "MAP_RESULT=%ERRORLEVEL%"
if not "%MAP_RESULT%"=="0" echo Map publication stopped. Please read the error above.
pause
exit /b %MAP_RESULT%
