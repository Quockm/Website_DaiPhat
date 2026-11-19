@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Dang khoi tao moi truong Python (.venv)...
    python -m venv .venv
    echo [2/2] Dang cai dat thu vien can thiet...
    .venv\Scripts\pip install -r requirements.txt
)

start "" ".venv\Scripts\pythonw.exe" app.py

