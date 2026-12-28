@echo off
title SMS-Attendance Server
echo ============================================================
echo   SMS-Attendance - Student Management & Smart QR Attendance
echo ============================================================
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Python 3 is not installed or not in PATH!
    echo Please install Python 3.8+ from https://www.python.org/downloads/
    pause
    exit /b 1
)
echo Starting SMS-Attendance at http://localhost:8088 ...
start "" http://localhost:8088
python server.py
pause
