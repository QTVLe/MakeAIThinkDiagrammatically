@echo off
title Weave - MCP rehearsal
call "%~dp0runtime.cmd" demo.cjs
if errorlevel 1 (
  echo Make sure Launch Weave.cmd is running first.
  pause
  exit /b 1
)
