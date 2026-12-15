@echo off
setlocal
cd /d "%~dp0"
set "WEAVE_NODE="
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do if not defined WEAVE_NODE set "WEAVE_NODE=%%N"
if not defined WEAVE_NODE for /f "delims=" %%N in ('powershell.exe -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1"') do set "WEAVE_NODE=%%N"
if not defined WEAVE_NODE (
  echo Weave needs Node.js 22 or newer. You can still open index.html directly. 1>&2
  exit /b 1
)
"%WEAVE_NODE%" %*
exit /b %errorlevel%
