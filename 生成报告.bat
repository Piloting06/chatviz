@echo off
rem Double-click: make the chat report (long image, 6 Moments cards, or offline interactive HTML).
rem First run needs internet to install dependencies. Guide: 使用说明.md
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
set "PY=chatviz\.venv\Scripts\python.exe"

if not exist "%PY%" (
    echo First run: creating a private Python environment...
    where py >nul 2>nul
    if errorlevel 1 (
        python -m venv chatviz\.venv
    ) else (
        py -3 -m venv chatviz\.venv
    )
)
if not exist "%PY%" (
    echo Python was not found. Install 64-bit Python 3.10 or newer: https://www.python.org/downloads/
    echo Tick "Add python.exe to PATH" in the installer, then run this file again.
    pause
    exit /b 1
)
if not exist "chatviz\.venv\.deps-ok" (
    echo First run: installing dependencies, this takes a few minutes...
    "%PY%" -m pip install --quiet --disable-pip-version-check numpy pandas matplotlib zstandard
    if errorlevel 1 (
        echo Could not install dependencies. Check the network connection and run again.
        pause
        exit /b 1
    )
    echo ok> "chatviz\.venv\.deps-ok"
)

"%PY%" tools\launch.py %*
echo.
pause
