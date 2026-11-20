@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=5173"
set "URL=http://127.0.0.1:%PORT%/"

title Asbuildo (Servidor / Relay Tailscale)
color 07
echo.
echo  ==============================================================
echo   Asbuildo — Guia de As-Built para Marcenaria de Precisao
echo  ==============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo  Node.js nao encontrado.
  echo  Instale em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)

if "%~1"=="--local" (
  echo  [MODO OFFLINE/LOCAL ATIVADO] Executando dev-server local no Windows...
  node scripts\dev-server.mjs
  exit /b %errorlevel%
)

powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1',%PORT%)).Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 (
  echo  Tunel ou processo local ja ativo na porta %PORT%.
  node scripts\check-health.mjs %PORT% 127.0.0.1
  if errorlevel 1 (
    echo  Porta ocupada por outro programa. Feche-o e tente de novo.
    pause
    exit /b 1
  )
  echo  Abrindo %URL%
  start "" "%URL%"
  echo.
  echo  Esta janela pode fechar — o servidor / tunel ja esta ativo.
  echo.
  pause
  exit /b 0
)

where python >nul 2>&1
if errorlevel 1 (
  echo  Python nao encontrado para o relay SSH; iniciando servidor local...
  node scripts\dev-server.mjs
  exit /b %errorlevel%
)

where ssh >nul 2>&1
if errorlevel 1 (
  echo  Cliente OpenSSH nao encontrado; iniciando servidor local...
  node scripts\dev-server.mjs
  exit /b %errorlevel%
)

echo  Iniciando relay seguro Windows -> VPS (evita split-brain com o Atlas)...
start /b powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { Start-Sleep -Seconds 1; node scripts\check-health.mjs %PORT% 127.0.0.1 >$null 2>&1; if ($LASTEXITCODE -eq 0) { Start-Process '%URL%'; break } }"

python scripts\proxy_to_vps.py
echo.
echo  Relay encerrou.
pause
exit /b %errorlevel%
