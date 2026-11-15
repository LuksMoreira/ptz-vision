@echo off
title PTZ Vision
"%~dp0node.exe" "%~dp0servidor.cjs" --open
if errorlevel 1 pause
