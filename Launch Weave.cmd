@echo off
title Weave - local workspace
call "%~dp0runtime.cmd" server.cjs --open %*
if errorlevel 1 (
  echo Could not start the shared session. Open index.html for the private playground.
  pause
  exit /b 1
)
