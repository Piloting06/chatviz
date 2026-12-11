@echo off
rem Double-click: open ChatViz local offline Desktop Studio GUI (no command line needed).
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
set "PY=chatviz\.venv\Scripts\python.exe"

if not exist "%PY%" (
    where py >nul 2>nul
    if errorlevel 1 (
        python -m venv chatviz\.venv
    ) else (
        py -3 -m venv chatviz\.venv
    )
)
if not exist "%PY%" (
    echo Python was not found. Install 64-bit Python 3.10 or newer: https://www.python.org/downloads/
    pause
    exit /b 1
)
if not exist "chatviz\.venv\.deps-ok" (
    "%PY%" -m pip install --quiet --disable-pip-version-check numpy pandas matplotlib zstandard
    if errorlevel 1 (
        pause
        exit /b 1
    )
    echo ok> "chatviz\.venv\.deps-ok"
)

set PYTHONPATH=chatviz\src
"%PY%" -m chatviz gui --out-dir "%cd%\out"
