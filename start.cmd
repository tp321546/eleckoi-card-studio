@echo off
chcp 65001 >nul
title Eleckoi Card Maker
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode

cls
node server.mjs
goto finished

:nonode
cls
echo.
echo   ============================================================
echo    ERROR: node was not found on this computer.
echo.
echo    Install Node.js first ( https://nodejs.org ), or make sure
echo    it is in PATH. Then open this window again.
echo   ============================================================
echo.
pause
exit /b 1

:finished
echo.
echo   ============================================================
echo    This window is closed, so the server has stopped.
echo.
echo    Your card is SAFE. Every entry is already saved as a .md
echo    file inside the  projects  folder.
echo.
echo    Double-click start.cmd again to keep editing.
echo   ============================================================
echo.
pause
