@echo off
setlocal
title Instalar PTZ Vision para OBS Studio
set "plugin=%~dp0ptz-vision"
set "dest=%ProgramData%\obs-studio\plugins\ptz-vision"
if not exist "%plugin%\bin\64bit\ptz-vision.dll" goto incomplete
if not exist "%plugin%\data\node.exe" goto incomplete
if not exist "%dest%\bin\64bit" mkdir "%dest%\bin\64bit"
if not exist "%dest%\bin\64bit" goto failed
robocopy "%plugin%\data" "%dest%\data" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP
if errorlevel 8 goto failed
copy /Y "%plugin%\bin\64bit\ptz-vision.dll" "%dest%\bin\64bit\ptz-vision.dll" >nul
if errorlevel 1 goto failed
echo PTZ Vision instalado. Reinicie o OBS e abra Paineis ^> PTZ Vision.
pause
exit /b 0

:incomplete
echo Extraia todos os arquivos do ZIP na mesma pasta e tente novamente.
pause
exit /b 1

:failed
echo Falha ao copiar o plugin. Feche o OBS antes de atualizar.
echo Se houver erro de acesso, execute este instalador como administrador.
pause
exit /b 1
