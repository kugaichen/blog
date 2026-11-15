@echo off
chcp 65001 >nul
cd /d "%~dp0"
node scripts\publish-map.mjs --preview
set "MAP_RESULT=%ERRORLEVEL%"
if "%MAP_RESULT%"=="0" start "" "%~dp0.map-sync-tmp\preview\papers\index.html"
pause
exit /b %MAP_RESULT%
