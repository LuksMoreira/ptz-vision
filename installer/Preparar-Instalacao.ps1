param([Parameter(Mandatory)][string]$DesktopDir,[switch]$Desktop,[switch]$Obs,[switch]$Uninstall,[switch]$CheckOnly,[string]$ObsDir=(Join-Path $env:LOCALAPPDATA 'Programs\PTZ Vision OBS Web'))
$ErrorActionPreference='Stop'
try {
    if($Obs -and (Get-Process -Name obs64 -ErrorAction SilentlyContinue)){throw 'Feche o OBS antes de continuar.'}
    $paths=@()
    if($Desktop){$paths+=Join-Path $DesktopDir 'PTZ-Vision.exe'}
    # A desktop instance can reuse the OBS service. Do not stop it while its UI is open.
    if($Obs -and $ObsDir -eq (Join-Path $env:LOCALAPPDATA 'Programs\PTZ Vision OBS Web')){$paths+=Join-Path $env:LOCALAPPDATA 'Programs\PTZ Vision\PTZ-Vision.exe'}
    $processes=@(Get-CimInstance Win32_Process)
    foreach($p in $processes){if($p.ExecutablePath -and $p.ExecutablePath -in $paths){throw 'Feche o PTZ Vision antes de continuar.'}}
    if($CheckOnly){return}
    $nodes=@()
    if($Desktop){$nodes+=Join-Path $DesktopDir 'node.exe'}
    if($Obs){$nodes+=Join-Path $obsDir 'runtime\node.exe'}
    foreach($p in $processes){if($p.Name -eq 'node.exe' -and $p.ExecutablePath -and $p.ExecutablePath -in $nodes){Stop-Process -Id $p.ProcessId -ErrorAction Stop}}
    if($Uninstall -and $Obs -and (Test-Path -LiteralPath (Join-Path $obsDir 'install-state.json'))){& (Join-Path $obsDir 'Desinstalar.ps1') -InstallDir $obsDir}
}catch{Write-Error $_;exit 1}
