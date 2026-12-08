@echo off
chcp 65001 >nul
cd /d "%~dp0"
set QWEN_TTS_MODE=base
set QWEN_TTS_PORT=8088

set "PY_EXE="
if exist "G:\Qwen3-TTS\env\python.exe" set "PY_EXE=G:\Qwen3-TTS\env\python.exe"
if not defined PY_EXE if exist "%~dp0env\python.exe" set "PY_EXE=%~dp0env\python.exe"
if not defined PY_EXE if exist "%~dp0..\env\python.exe" set "PY_EXE=%~dp0..\env\python.exe"
if not defined PY_EXE set "PY_EXE=python"

"%PY_EXE%" -X utf8 "%~dp0launch_galgame_api.py" %*
if "%1"=="--dry-run" exit /b %errorlevel%
echo.
pause
