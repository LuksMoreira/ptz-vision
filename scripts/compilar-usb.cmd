@echo off
setlocal
if not defined VCToolsInstallDir (
    for /f "usebackq delims=" %%I in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -find VC\Auxiliary\Build\vcvars64.bat`) do call "%%I"
)
if not defined VCToolsInstallDir (
    echo MSVC x64 nao encontrado. Instale as ferramentas C++ do Visual Studio.
    exit /b 1
)
pushd "%~dp0.."
if not exist build mkdir build
cl /nologo /O2 /MT /EHsc /std:c++20 /utf-8 /Fobuild\camera-bridge.obj /Feplugin\camera-bridge.exe plugin\camera-bridge.cpp ole32.lib oleaut32.lib strmiids.lib
set "buildResult=%errorlevel%"
popd
exit /b %buildResult%
