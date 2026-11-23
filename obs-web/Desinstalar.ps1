param([string]$InstallDir=$PSScriptRoot)
$ErrorActionPreference='Stop'
if(Get-Process -Name obs64 -ErrorAction SilentlyContinue){throw 'Feche o OBS antes de remover o painel web.'}
$InstallDir=[IO.Path]::GetFullPath($InstallDir)
$statePath=Join-Path $InstallDir 'install-state.json'
if(!(Test-Path -LiteralPath $statePath)){throw 'Registro da instalação não encontrado.'}
$state=Get-Content -LiteralPath $statePath -Raw|ConvertFrom-Json
if([IO.Path]::GetFullPath($state.InstallDir) -ne $InstallDir){throw 'Registro de instalação não corresponde ao diretório.'}
Import-Module (Join-Path $InstallDir 'ObsDock.psm1') -Force
Update-PtzDock -ConfigPath $state.ConfigPath -BackupDirectory (Join-Path $InstallDir 'backups') -Remove
foreach($link in @((Join-Path $state.ShortcutsDir 'OBS + PTZ Vision.lnk'),(Join-Path $state.ShortcutsDir 'Iniciar PTZ Vision OBS Web.lnk'),(Join-Path $state.StartupDir 'PTZ Vision OBS Web.lnk'))){if(Test-Path -LiteralPath $link){Remove-Item -LiteralPath $link}}
$runtime=[IO.Path]::GetFullPath((Join-Path $InstallDir 'runtime')).TrimEnd('\')+'\'
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -and [IO.Path]::GetFullPath($_.ExecutablePath).StartsWith($runtime,[StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $_.ProcessId }
if($state.LegacyDisabled -and (Test-Path -LiteralPath ($state.LegacyDllPath+'.disabled-by-web-dock')) -and !(Test-Path -LiteralPath $state.LegacyDllPath)){
    Move-Item -LiteralPath ($state.LegacyDllPath+'.disabled-by-web-dock') -Destination $state.LegacyDllPath
}
Write-Output 'Painel e inicialização automática removidos. Os arquivos e backups foram preservados; a pasta pode ser excluída manualmente.'
