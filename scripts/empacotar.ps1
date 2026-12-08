param(
    [string]$Runtime,
    [string]$OutDir,
    [string]$NodeLicense,
    [string]$InnoCompiler,
    [string]$DesktopSdk,
    [string]$WebViewBootstrapper,
    [ValidatePattern('^\d+\.\d+\.\d+$')]
    [string]$SetupVersion = '1.9.23'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$OutDir) { $OutDir = Join-Path $root 'dist' }
$OutDir = [IO.Path]::GetFullPath($OutDir)
$stage = Join-Path ([IO.Path]::GetTempPath()) ("ptz-vision-" + [Guid]::NewGuid())
New-Item -ItemType Directory -Path $stage,$OutDir -Force | Out-Null

if (!$Runtime) {
    $Runtime = Join-Path $stage 'node.exe'
    Invoke-WebRequest 'https://nodejs.org/dist/v24.22.3/win-x64/node.exe' -OutFile $Runtime
}
if ((Get-FileHash -LiteralPath $Runtime -Algorithm SHA256).Hash -ne
    '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6') {
    throw 'SHA-256 do Node.js Windows x64 não corresponde ao runtime esperado.'
}
if (!$NodeLicense) {
    $NodeLicense = Join-Path $stage 'Node-LICENSE.txt'
    Invoke-WebRequest 'https://raw.githubusercontent.com/nodejs/node/v24.22.3/LICENSE' -OutFile $NodeLicense
}
if ((Get-FileHash -LiteralPath $NodeLicense -Algorithm SHA256).Hash -ne
    '5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace') {
    throw 'SHA-256 da licença Node.js não corresponde ao esperado.'
}

$obs = Join-Path $stage 'obs'
$data = Join-Path $obs 'ptz-vision/data'
$bin = Join-Path $obs 'ptz-vision/bin/64bit'
$desktop = Join-Path $stage 'desktop'
New-Item -ItemType Directory -Path $data,$bin,$desktop -Force | Out-Null
foreach ($destination in @($data, $desktop)) {
    Copy-Item -LiteralPath "$root/src/updates-ui.js","$root/src/obs-controls.js","$root/src/motion-state.cjs","$root/src/motion-ui.js","$root/src/usb-ui.js","$root/src/usb-discovery.cjs","$root/src/pc-ui.js","$root/src/pc-pair.cjs","$root/src/pc-client.cjs","$root/src/axis-magnet.js","$root/src/tracking.cjs","$root/src/servidor.cjs","$root/src/discovery.cjs","$root/src/remote.cjs","$root/src/updates.cjs","$root/src/version.json","$root/src/painel.html","$root/src/conexoes.cjs","$root/src/joystick.cjs","$root/src/live.cjs","$root/src/live.css","$root/src/live-ui.js","$root/src/layout-editor.js","$root/src/layout-editor.css","$root/src/urbanist-OFL.txt",
        "$root/plugin/camera-bridge.exe" -Destination $destination
    Copy-Item -LiteralPath "$root/node_modules" -Destination $destination -Recurse
    Copy-Item -LiteralPath $NodeLicense -Destination (Join-Path $destination 'Node-LICENSE.txt')
    Copy-Item -LiteralPath $Runtime -Destination (Join-Path $destination 'node.exe')
    Copy-Item -LiteralPath "$root/LICENSE" -Destination (Join-Path $destination 'LICENSE.txt')
    if (Test-Path -LiteralPath "$root/plugin/runtime-licenses") {
        Copy-Item -LiteralPath "$root/plugin/runtime-licenses" -Destination $destination -Recurse
    }
}
Copy-Item -LiteralPath "$root/plugin/ptz-vision.dll" -Destination $bin
Copy-Item -LiteralPath "$root/installer/Instalar-PTZ-Vision.cmd" -Destination $obs
Copy-Item -LiteralPath "$root/installer/Abrir-PTZ-Vision.cmd" -Destination $desktop
Copy-Item -LiteralPath "$root/README.md" -Destination $obs
Copy-Item -LiteralPath "$root/README.md" -Destination $desktop
& (Join-Path $PSScriptRoot 'compilar-desktop.ps1') -OutDir $desktop -SdkPackage $DesktopSdk

& (Join-Path $PSScriptRoot 'preparar-video.ps1') -Destination $desktop
foreach ($file in @('ffmpeg.exe','FFmpeg-LICENSE.txt','FFmpeg-NOTICE.txt')) {
    Copy-Item -LiteralPath (Join-Path $desktop $file) -Destination $data
}
Compress-Archive -Path "$obs/*" -DestinationPath (Join-Path $OutDir 'PTZ-Vision-OBS-Windows-x64.zip') -Force
Compress-Archive -Path "$desktop/*" -DestinationPath (Join-Path $OutDir 'PTZ-Vision-Desktop-Windows-x64.zip') -Force

# Browser-dock distribution has no binary dependency on OBS or Qt.
& (Join-Path $PSScriptRoot 'empacotar-obs-web.ps1') -Runtime $Runtime -NodeLicense $NodeLicense -OutDir $OutDir

$unifiedObs = Join-Path $stage 'obs-web'
Expand-Archive -LiteralPath (Join-Path $OutDir 'PTZ-Vision-OBS-Web-Windows-x64.zip') -DestinationPath $unifiedObs

if ($InnoCompiler) {
    $compiler = (Resolve-Path -LiteralPath $InnoCompiler).Path
    & $compiler "/DPluginSource=$obs/ptz-vision" "/DPackageVersion=$SetupVersion" "/O$OutDir" "$root/installer/PTZ-Vision-OBS.iss"
    if ($LASTEXITCODE -ne 0) { throw "O Inno Setup retornou código $LASTEXITCODE." }
    if (!$WebViewBootstrapper) {
        $WebViewBootstrapper = Join-Path $stage 'MicrosoftEdgeWebview2Setup.exe'
        Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $WebViewBootstrapper
    }
    $WebViewBootstrapper = (Resolve-Path -LiteralPath $WebViewBootstrapper).Path
    $signature = Get-AuthenticodeSignature -LiteralPath $WebViewBootstrapper
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|,\s*)O=Microsoft Corporation(,|$)') {
        throw 'A assinatura do instalador WebView2 da Microsoft é inválida.'
    }
    & $compiler "/DDesktopSource=$desktop" "/DWebViewBootstrapper=$WebViewBootstrapper" "/DPackageVersion=$SetupVersion" "/O$OutDir" "/DObsWebSource=$unifiedObs" "$root/installer/PTZ-Vision-Unificado.iss"
    if ($LASTEXITCODE -ne 0) { throw "O Inno Setup retornou código $LASTEXITCODE." }
    # Existing updaters still recognize the old desktop asset name.
    Copy-Item -LiteralPath (Join-Path $OutDir 'PTZ-Vision-Setup-Windows-x64.exe') -Destination (Join-Path $OutDir 'PTZ-Vision-Desktop-Setup-Windows-x64.exe') -Force
}

