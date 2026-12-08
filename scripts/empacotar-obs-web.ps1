param([Parameter(Mandatory)][string]$Runtime,[Parameter(Mandatory)][string]$NodeLicense,[string]$OutDir)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if(!$OutDir){$OutDir=Join-Path $root 'dist'}
$OutDir=[IO.Path]::GetFullPath($OutDir)
if((Get-FileHash -LiteralPath $Runtime -Algorithm SHA256).Hash -ne '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'){throw 'Runtime Node.js não corresponde ao pacote auditado do projeto.'}
if((Get-FileHash -LiteralPath $NodeLicense -Algorithm SHA256).Hash -ne '5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace'){throw 'Licença Node.js não corresponde ao pacote esperado.'}
$stage=Join-Path ([IO.Path]::GetTempPath()) ('ptz-obs-web-'+[Guid]::NewGuid())
$runtimeDir=Join-Path $stage 'runtime'
New-Item -ItemType Directory -Force -Path $stage,$runtimeDir,$OutDir | Out-Null
Copy-Item -Path "$root/obs-web/*" -Destination $stage -Recurse
foreach($name in @('updates-ui.js','obs-controls.js','motion-state.cjs','motion-ui.js','usb-ui.js','usb-discovery.cjs','pc-ui.js','pc-pair.cjs','pc-client.cjs','axis-magnet.js','tracking.cjs','servidor.cjs','discovery.cjs','remote.cjs','updates.cjs','version.json','conexoes.cjs','joystick.cjs','painel.html','live.cjs','live.css','live-ui.js','layout-editor.js','layout-editor.css','urbanist-OFL.txt')){Copy-Item -LiteralPath (Join-Path "$root/src" $name) -Destination $runtimeDir}
Copy-Item -LiteralPath "$root/node_modules" -Destination $runtimeDir -Recurse
Copy-Item -LiteralPath "$root/plugin/camera-bridge.exe" -Destination $runtimeDir
Copy-Item -LiteralPath $Runtime -Destination (Join-Path $runtimeDir 'node.exe')
Copy-Item -LiteralPath $NodeLicense -Destination (Join-Path $runtimeDir 'Node-LICENSE.txt')
Copy-Item -LiteralPath "$root/LICENSE" -Destination (Join-Path $runtimeDir 'LICENSE.txt')
if(Test-Path -LiteralPath "$root/plugin/runtime-licenses"){Copy-Item -LiteralPath "$root/plugin/runtime-licenses" -Destination $runtimeDir -Recurse}
& (Join-Path $PSScriptRoot 'preparar-video.ps1') -Destination $runtimeDir
Compress-Archive -Path "$stage/*" -DestinationPath (Join-Path $OutDir 'PTZ-Vision-OBS-Web-Windows-x64.zip') -Force
Write-Output "Pacote: $(Join-Path $OutDir 'PTZ-Vision-OBS-Web-Windows-x64.zip')"
Write-Output "Stage: $stage"

