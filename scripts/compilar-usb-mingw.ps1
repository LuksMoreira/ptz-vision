param([Parameter(Mandatory)][string]$Toolchain)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path ([IO.Path]::GetFullPath($Toolchain)) 'bin/x86_64-w64-mingw32-clang++.exe'
& $compiler '-std=c++20' '-O2' '-static' '-municode' "$root/plugin/camera-bridge.cpp" '-lole32' '-loleaut32' '-lstrmiids' '-o' "$root/plugin/camera-bridge.exe"
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar ponte USB/serial com LLVM-MinGW.' }
$licenses = Join-Path $root 'plugin/runtime-licenses'
New-Item -ItemType Directory -Force -Path $licenses | Out-Null
Copy-Item -LiteralPath (Join-Path $Toolchain 'LICENSE.TXT') -Destination (Join-Path $licenses 'LLVM-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $Toolchain 'x86_64-w64-mingw32/share/mingw32/COPYING.MinGW-w64-runtime.txt') -Destination (Join-Path $licenses 'MinGW-runtime.txt')
Copy-Item -LiteralPath (Join-Path $Toolchain 'x86_64-w64-mingw32/share/mingw32/COPYING.winpthreads.txt') -Destination (Join-Path $licenses 'winpthreads.txt')
