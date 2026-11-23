param(
    [string]$InstallDir=(Join-Path $env:LOCALAPPDATA 'Programs/PTZ Vision OBS Web'),
    [string]$ObsConfigDir=(Join-Path $env:APPDATA 'obs-studio'),
    [string]$ShortcutsDir=(Join-Path $env:APPDATA 'Microsoft/Windows/Start Menu/Programs'),
    [string]$StartupDir=[Environment]::GetFolderPath('Startup'),
    [string]$LegacyDllPath=(Join-Path $env:ProgramData 'obs-studio/plugins/ptz-vision/bin/64bit/ptz-vision.dll'),
    [ValidateRange(1,65535)][int]$Port=8758,
    [switch]$NoStart
)
$ErrorActionPreference='Stop'
if(Get-Process -Name obs64 -ErrorAction SilentlyContinue){throw 'Feche o OBS antes de instalar o painel web.'}
$InstallDir=[IO.Path]::GetFullPath($InstallDir)
if($InstallDir -eq [IO.Path]::GetPathRoot($InstallDir)){throw 'Diretório de instalação inválido.'}
if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'runtime/servidor.cjs'))){throw 'Extraia o ZIP inteiro antes de instalar.'}
$config=Join-Path $ObsConfigDir 'user.ini'
if(!(Test-Path -LiteralPath $config)){
    $global=Join-Path $ObsConfigDir 'global.ini'
    if(Test-Path -LiteralPath $global){$config=$global}
}
Import-Module (Join-Path $PSScriptRoot 'ObsDock.psm1') -Force
# Parse before changing any files; malformed user configuration is never overwritten.
if(Test-Path -LiteralPath $config){$null=Get-DockConfiguration -Text ([IO.File]::ReadAllText($config))}
New-Item -ItemType Directory -Force -Path $InstallDir,$ShortcutsDir,$StartupDir | Out-Null
if([IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') -ne $InstallDir.TrimEnd('\')){
    foreach($name in @('runtime','ObsDock.psm1','Iniciar-Servico.ps1','Desinstalar.ps1','LEIA-ME.txt')){
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $InstallDir -Force -Recurse
    }
}
$backupDirectory=Join-Path $InstallDir 'backups'
Update-PtzDock -ConfigPath $config -BackupDirectory $backupDirectory -Port $Port
$shell=New-Object -ComObject WScript.Shell
$powershell=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
foreach($item in @(
    @{Path=(Join-Path $ShortcutsDir 'OBS + PTZ Vision.lnk');Open=$true},
    @{Path=(Join-Path $ShortcutsDir 'Iniciar PTZ Vision OBS Web.lnk');Open=$false},
    @{Path=(Join-Path $StartupDir 'PTZ Vision OBS Web.lnk');Open=$false}
)){
    $link=$shell.CreateShortcut($item.Path);$link.TargetPath=$powershell
    $link.Arguments='-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "'+(Join-Path $InstallDir 'Iniciar-Servico.ps1')+'" -Port '+$Port+$(if($item.Open){' -OpenObs'}else{''})
    $link.WorkingDirectory=$InstallDir;$link.WindowStyle=7;$link.Description='PTZ Vision: controles por joystick no painel web do OBS';$link.Save()
}
$legacyDisabled=$false
$oldStatePath=Join-Path $InstallDir 'install-state.json'
if(Test-Path -LiteralPath $oldStatePath){
    $oldState=Get-Content -LiteralPath $oldStatePath -Raw | ConvertFrom-Json
    if($oldState.LegacyDllPath -eq $LegacyDllPath -and $oldState.LegacyDisabled -and (Test-Path -LiteralPath ($LegacyDllPath+'.disabled-by-web-dock'))){$legacyDisabled=$true}
}
if(Test-Path -LiteralPath $LegacyDllPath){
    $disabled=$LegacyDllPath+'.disabled-by-web-dock'
    if(Test-Path -LiteralPath $disabled){throw 'Já existe um backup da DLL legada. Verifique os arquivos antes de continuar.'}
    try{Move-Item -LiteralPath $LegacyDllPath -Destination $disabled;$legacyDisabled=$true}
    catch{Write-Warning 'Não foi possível desativar a DLL antiga. Renomeie somente ptz-vision.dll para ptz-vision.dll.disabled-by-web-dock na pasta do plugin para evitar avisos de incompatibilidade.'}
}
$state=[ordered]@{InstallDir=$InstallDir;ConfigPath=$config;Port=$Port;ShortcutsDir=$ShortcutsDir;StartupDir=$StartupDir;LegacyDllPath=$LegacyDllPath;LegacyDisabled=$legacyDisabled}
[IO.File]::WriteAllText((Join-Path $InstallDir 'install-state.json'),($state|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
if(!$NoStart){& (Join-Path $InstallDir 'Iniciar-Servico.ps1') -Port $Port}
Write-Output 'PTZ Vision Web instalado. Abra o OBS e ative Painéis > PTZ Vision Web.'
Write-Output "URL manual de recuperação: http://127.0.0.1:$Port/obs"
