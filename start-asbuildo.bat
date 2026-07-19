@echo off
setlocal
cd /d "%~dp0"

REM Abre o Asbuildo no navegador (sobe o servidor se precisar)
title Asbuildo

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js nao encontrado. Instale em https://nodejs.org
  pause
  exit /b 1
)

REM Se a porta 5173 ja estiver em uso, so abre o navegador
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 5173); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 (
  start "" "http://localhost:5173/"
  exit /b 0
)

echo Iniciando Asbuildo...
start "Asbuildo-server" /min cmd /c "cd /d \"%~dp0\" && npx --yes serve -l 5173 ."

REM Aguarda o servidor responder (ate ~15s)
set /a n=0
:wait
set /a n+=1
if %n% gtr 30 goto open_anyway
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 5173); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 goto open
timeout /t 1 /nobreak >nul
goto wait

:open_anyway
echo Servidor demorou a subir; abrindo o navegador mesmo assim...
:open
start "" "http://localhost:5173/"
exit /b 0
