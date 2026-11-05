@echo off
setlocal
cd /d "%~dp0"
if "%PROCESSOR_ARCHITECTURE%"=="x86" (
  if exist "%~dp0DevBench-win32.exe" (
    "%~dp0DevBench-win32.exe" %*
    if errorlevel 1 pause
    exit /b
  )
)
if exist "%~dp0DevBench.exe" (
  "%~dp0DevBench.exe" %*
  if errorlevel 1 pause
  exit /b
)
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\server.ps1" %*
if errorlevel 1 pause
