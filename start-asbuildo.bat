@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=5173"
set "URL=http://127.0.0.1:%PORT%/"
set "LOG=%~dp0asbuildo-serve.log"

title Asbuildo

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Node.js nao encontrado.
  echo  Instale em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)

REM Se ja estiver rodando, so abre o navegador
powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1',%PORT%)).Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 goto OPEN_BROWSER

echo.
echo  Iniciando Asbuildo em %URL%
echo  (pode demorar alguns segundos na primeira vez)
echo.

REM /D define o diretorio de trabalho; aspas simples no caminho do log
start "Asbuildo-server" /D "%~dp0" /min cmd /c "npx --yes serve -l %PORT% . > asbuildo-serve.log 2>&1"

set /a N=0
:WAIT_LOOP
set /a N+=1
if %N% gtr 60 goto FAIL_START
powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1',%PORT%)).Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 goto OPEN_BROWSER
timeout /t 1 /nobreak >nul
goto WAIT_LOOP

:FAIL_START
echo.
echo  Nao foi possivel iniciar o servidor na porta %PORT%.
echo  Conteudo do log:
echo  ----------------------------------------
if exist "%LOG%" type "%LOG%"
if not exist "%LOG%" echo  (log vazio — npx pode ter falhado antes de gravar)
echo  ----------------------------------------
echo.
echo  Tente no terminal:
echo    cd /d "%~dp0"
echo    npm start
echo.
pause
exit /b 1

:OPEN_BROWSER
start "" "%URL%"
exit /b 0
