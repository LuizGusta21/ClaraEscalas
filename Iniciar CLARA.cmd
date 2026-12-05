@echo off
setlocal
title CLARA - Escalas inteligentes
cd /d "%~dp0clara-escalas"
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://localhost:5173/' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200 -and $r.Content -match 'CLARA') { exit 0 } } catch {}; exit 1"
if not errorlevel 1 (
  start "" "http://localhost:5173/"
  exit /b 0
)
where npm >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 22 ou superior e abra este arquivo novamente.
  pause
  exit /b 1
)
if not exist "node_modules" (
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo.
echo CLARA pronto. Mantenha esta janela aberta enquanto usa o app.
echo Abra http://localhost:5173 no navegador.
echo.
start "" "http://localhost:5173/"
call npm run preview -- --port 5173 --strictPort
if errorlevel 1 pause
