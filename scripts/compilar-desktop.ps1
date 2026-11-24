param([Parameter(Mandatory)][string]$OutDir, [string]$SdkPackage)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$OutDir = [IO.Path]::GetFullPath($OutDir)
$cache = Join-Path ([IO.Path]::GetTempPath()) ('ptz-webview-' + [Guid]::NewGuid())
New-Item -ItemType Directory -Path $cache,$OutDir -Force | Out-Null
if (!$SdkPackage) {
    $SdkPackage = Join-Path $cache 'webview2.nupkg'
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4314.35/microsoft.web.webview2.1.0.4314.35.nupkg' -OutFile $SdkPackage
}
if ((Get-FileHash -LiteralPath $SdkPackage).Hash -ne '90778deb1b77e36292828b4b5833c9255c27533f40e0ddd55891ae718944edc4') {
    throw 'SHA-256 do SDK WebView2 não corresponde ao esperado.'
}
tar.exe -xf $SdkPackage -C $cache
if ($LASTEXITCODE -ne 0) { throw 'Falha ao extrair SDK WebView2.' }
$assemblies = Join-Path $cache 'lib/net462'
$core = Join-Path $assemblies 'Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $assemblies 'Microsoft.Web.WebView2.WinForms.dll'
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$arguments = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    "/out:$(Join-Path $OutDir 'PTZ-Vision.exe')", "/win32manifest:$(Join-Path $root 'desktop/app.manifest')",
    "/win32icon:$(Join-Path $root 'desktop/PTZ-Vision.ico')",
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    "/reference:$core", "/reference:$forms", (Join-Path $root 'desktop/PTZVision.cs')
)
& $csc @arguments
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o aplicativo desktop.' }
Copy-Item -LiteralPath $core,$forms,(Join-Path $cache 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $OutDir
Copy-Item -LiteralPath (Join-Path $cache 'LICENSE.txt') -Destination (Join-Path $OutDir 'WebView2-LICENSE.txt')
