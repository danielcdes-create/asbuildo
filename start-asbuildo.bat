@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=5173"
set "URL=http://127.0.0.1:%PORT%/"

title Asbuildo
color 07
echo.
echo  Asbuildo
echo  --------

where node >nul 2>&1
if errorlevel 1 (
  echo  Node.js nao encontrado.
  echo  Instale em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1',%PORT%)).Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 (
  echo  Ja estava rodando na porta %PORT%.
  node scripts\check-health.mjs %PORT% 127.0.0.1
  if errorlevel 1 (
    echo  Porta ocupada por outro programa. Feche-o e tente de novo.
    pause
    exit /b 1
  )
  echo  Abrindo %URL%
  echo  Celular: https://gbp360.tail1093e7.ts.net
  start "" "%URL%"
  echo.
  echo  Esta janela pode fechar — o servidor ja estava no ar.
  echo.
  pause
  exit /b 0
)

echo  Logs abaixo (Tailscale, Mongo, token). Nao feche esta janela.
echo.

REM Abre o browser quando o health responder, sem esconder esta janela.
start /b powershell -NoProfile -Command "for ($i=0; $i -lt 60; $i++) { Start-Sleep -Seconds 1; try { $r = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:%PORT%/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { Start-Process '%URL%'; break } } catch {} }"

node scripts\dev-server.mjs
echo.
echo  Servidor encerrou.
pause
exit /b %errorlevel%
