@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

if defined ASBUILDO_LOCAL_PORT (
  set "PORT=%ASBUILDO_LOCAL_PORT%"
) else (
  set "PORT=5173"
)
set "URL=http://127.0.0.1:%PORT%/"
set "RUST_BIN=%~dp0target\release\asbuildo-server.exe"
set "NATIVE_EXE_ART=%~dp0artifacts\asbuildo-windows-x64.exe"
set "NATIVE_EXE_TAURI=%~dp0src-tauri\target\release\asbuildo.exe"
if not exist "%NATIVE_EXE_TAURI%" set "NATIVE_EXE_TAURI=%~dp0target\release\asbuildo.exe"

title Asbuildo v2.3.7 (Aplicativo Nativo Windows / Rust)
color 07

if "%~1"=="" (
  if exist "%NATIVE_EXE_ART%" (
    start "" "%NATIVE_EXE_ART%"
    exit /b 0
  )
  if exist "%NATIVE_EXE_TAURI%" (
    start "" "%NATIVE_EXE_TAURI%"
    exit /b 0
  )
)

echo.
echo  ==============================================================
echo   Asbuildo v2.3.7 — Servidor / Relay Auxiliar em Rust
echo  ==============================================================
echo.

if "%~1"=="--local" (
  echo  [MODO OFFLINE/LOCAL ATIVADO] Executando asbuildo-server em Rust...
  if exist "%RUST_BIN%" (
    "%RUST_BIN%"
    exit /b %errorlevel%
  )
  cargo run --release -p asbuildo-server
  exit /b %errorlevel%
)

powershell -NoProfile -Command "try { $p = [int]$env:PORT; if ($p -lt 1 -or $p -gt 65535) { exit 1 }; (New-Object Net.Sockets.TcpClient('127.0.0.1', $p)).Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 (
  echo  Tunel ou processo local ja ativo na porta %PORT%.
  if exist "%RUST_BIN%" (
    "%RUST_BIN%" --health-check %PORT% 127.0.0.1
  ) else (
    node scripts\check-health.mjs %PORT% 127.0.0.1
  )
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
  echo  Python nao encontrado para o relay SSH; iniciando asbuildo-server local...
  if exist "%RUST_BIN%" (
    "%RUST_BIN%"
    exit /b %errorlevel%
  )
  cargo run --release -p asbuildo-server
  exit /b %errorlevel%
)

where ssh >nul 2>&1
if errorlevel 1 (
  echo  Cliente OpenSSH nao encontrado; iniciando asbuildo-server local...
  if exist "%RUST_BIN%" (
    "%RUST_BIN%"
    exit /b %errorlevel%
  )
  cargo run --release -p asbuildo-server
  exit /b %errorlevel%
)

echo  Validando configuracao do relay SSH...
python scripts\proxy_to_vps.py --check-config
if errorlevel 1 (
  echo.
  echo  Falha na configuracao do relay SSH. Verifique o .env ou use --local.
  pause
  exit /b 1
)

echo  Iniciando relay seguro Windows -> VPS (evita split-brain com o Atlas)...
if exist "%RUST_BIN%" (
  start /b powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { Start-Sleep -Seconds 1; & $env:RUST_BIN --health-check ([int]$env:PORT) 127.0.0.1 >$null 2>&1; if ($LASTEXITCODE -eq 0) { Start-Process -FilePath $env:URL; break } }"
) else (
  start /b powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { Start-Sleep -Seconds 1; node scripts\check-health.mjs $env:PORT 127.0.0.1 >$null 2>&1; if ($LASTEXITCODE -eq 0) { Start-Process -FilePath $env:URL; break } }"
)

python scripts\proxy_to_vps.py
echo.
echo  Relay encerrou.
pause
exit /b %errorlevel%
