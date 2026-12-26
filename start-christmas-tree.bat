@echo off
setlocal
cd /d "%~dp0"
python -c "import http.server" >nul 2>&1
if not errorlevel 1 (
  start "Snowlight local server" /D "%~dp0" cmd /k python -m http.server 19876 --bind 127.0.0.1
) else (
  py -3 -c "import http.server" >nul 2>&1
  if errorlevel 1 (
    echo The Snowlight launcher needs Python 3.
    echo On Android, open the APK instead.
    pause
    exit /b 1
  )
  start "Snowlight local server" /D "%~dp0" cmd /k py -3 -m http.server 19876 --bind 127.0.0.1
)
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:19876/christmas-hand-tree.html"
endlocal
