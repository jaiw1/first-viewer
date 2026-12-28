@echo off
title First Viewer
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   This needs Node.js, and it is not on this computer.
  echo   Get version 22.12 or newer from https://nodejs.org and try again.
  echo.
  pause
  exit /b 1
)
node scripts\start.js
if errorlevel 1 pause
