@echo off
chcp 65001 >nul
title TheEnd AI - Local Runner
echo ========================================
echo       THEEND AI - LOCAL INSTALLER
echo ========================================
where ollama >nul 2>nul
if errorlevel 1 (
  echo Ollama is not installed.
  echo Opening official Ollama download page...
  start https://ollama.com/download/windows
  echo Install Ollama, then run this file again.
  pause
  exit /b 1
)
where py >nul 2>nul
if errorlevel 1 (
  echo Python launcher was not found. Install Python 3.10+ from python.org.
  start https://www.python.org/downloads/windows/
  pause
  exit /b 1
)
echo Checking model qwen2.5:7b. First download is about 4.7 GB.
ollama pull qwen2.5:7b
if errorlevel 1 (
  echo Model download failed. Check your internet connection and disk space.
  pause
  exit /b 1
)
echo Starting TheEnd AI local runner...
py "%~dp0theend_local.py"
pause
