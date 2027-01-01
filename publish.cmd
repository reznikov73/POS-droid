@echo off
chcp 65001 >nul
rem Выкладка POS Droid в GitHub Releases: setup.exe + latest.json (sha256).
rem   publish.cmd            — выложить уже собранное
rem   publish.cmd /build     — собрать и выложить
rem   publish.cmd /dryrun    — показать latest.json, ничего не отправляя
set ARGS=
if /i "%~1"=="/build" set ARGS=-Build
if /i "%~1"=="/dryrun" set ARGS=-DryRun
if not "%~2"=="" set NOTES=%~2
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish.ps1" %ARGS% %NOTES%
set RC=%ERRORLEVEL%
set NOTES=
if not "%GC_NO_PAUSE%"=="1" pause
exit /b %RC%
