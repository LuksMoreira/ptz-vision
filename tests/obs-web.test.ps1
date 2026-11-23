param([Parameter(Mandatory)][string]$PackageDirectory,[Parameter(Mandatory)][string]$WorkDirectory)
$ErrorActionPreference='Stop'
function Assert([bool]$Condition,[string]$Message){if(!$Condition){throw $Message}}
# Tests operate only on generated fixture directories, not the running user's OBS.
function Get-Process {
    [CmdletBinding()]param([string]$Name)
    if($Name -eq 'obs64'){return}
    Microsoft.PowerShell.Management\Get-Process @PSBoundParameters
}
$root=Join-Path ([IO.Path]::GetFullPath($WorkDirectory)) ('obs-web-test-'+[Guid]::NewGuid())
$config=Join-Path $root 'config';$installed=Join-Path $root 'installed';$menu=Join-Path $root 'menu';$startup=Join-Path $root 'startup';$legacy=Join-Path $root 'legacy/ptz-vision.dll'
New-Item -ItemType Directory -Force -Path $config,(Split-Path $legacy) | Out-Null
$initial="[General]`r`nUntouched=preserved`r`n[BasicWindow]`r`nOther=abc`r`nExtraBrowserDocks=[{`"title`":`"Existing`",`"url`":`"https://example.test/live`",`"uuid`":`"other-id`",`"unknown`":42},{`"title`":`"Old format`",`"url`":`"https://example.test/old`"}]`r`n[Video]`r`nWidth=1920`r`n"
$ini=Join-Path $config 'user.ini';[IO.File]::WriteAllText($ini,$initial)
[IO.File]::WriteAllText($legacy,'test DLL fixture')
$arguments=@{InstallDir=$installed;ObsConfigDir=$config;ShortcutsDir=$menu;StartupDir=$startup;LegacyDllPath=$legacy;NoStart=$true;Port=18761}
& (Join-Path $PackageDirectory 'Instalar.ps1') @arguments
Import-Module (Join-Path $installed 'ObsDock.psm1') -Force
$text=[IO.File]::ReadAllText($ini);$docks=@(Get-DockConfiguration -Text $text)
Assert ($docks.Count -eq 3) 'Existing docks were not preserved'
Assert ($docks[0].unknown -eq 42) 'Unknown dock metadata was changed'
Assert ($text.Contains("[General]`r`nUntouched=preserved") -and $text.Contains("[Video]`r`nWidth=1920")) 'Unrelated OBS sections changed'
Assert ($docks[2].url -eq 'http://127.0.0.1:18761/obs') 'Incorrect browser dock URL'
Assert ((Test-Path -LiteralPath ($legacy+'.disabled-by-web-dock')) -and !(Test-Path -LiteralPath $legacy)) 'Legacy plugin not retired reversibly'
Assert (Test-Path -LiteralPath (Join-Path $startup 'PTZ Vision OBS Web.lnk')) 'Autostart shortcut missing'
Assert (Test-Path -LiteralPath (Join-Path $installed 'runtime/node.exe')) 'Runtime missing'
$backups=@(Get-ChildItem (Join-Path $installed 'backups') -File)
Assert ([IO.File]::ReadAllText($backups[0].FullName) -eq $initial) 'OBS configuration backup differs'
& (Join-Path $PackageDirectory 'Instalar.ps1') @arguments
$docks=@(Get-DockConfiguration -Text ([IO.File]::ReadAllText($ini)))
Assert ($docks.Count -eq 3) 'Second installation duplicated the browser dock'
Assert (!(Test-Path -LiteralPath (Join-Path $installed 'runtime/runtime'))) 'Second installation nested the runtime'
$state=Get-Content -LiteralPath (Join-Path $installed 'install-state.json') -Raw | ConvertFrom-Json
Assert $state.LegacyDisabled 'Second installation lost legacy restore state'
$badDir=Join-Path $root 'bad';New-Item -ItemType Directory -Path $badDir | Out-Null
$badText="[BasicWindow]`nExtraBrowserDocks=broken json`n";[IO.File]::WriteAllText((Join-Path $badDir 'user.ini'),$badText)
$badArgs=$arguments.Clone();$badArgs.ObsConfigDir=$badDir;$badArgs.InstallDir=Join-Path $root 'must-not-exist'
$failed=$false;try{& (Join-Path $PackageDirectory 'Instalar.ps1') @badArgs}catch{$failed=$true}
Assert $failed 'Malformed OBS configuration was not rejected'
Assert ([IO.File]::ReadAllText((Join-Path $badDir 'user.ini')) -eq $badText) 'Malformed config was overwritten'
Assert (!(Test-Path -LiteralPath $badArgs.InstallDir)) 'Failed installation copied files before validation'
& (Join-Path $installed 'Desinstalar.ps1') -InstallDir $installed
$docks=@(Get-DockConfiguration -Text ([IO.File]::ReadAllText($ini)))
Assert ($docks.Count -eq 2) 'Uninstaller removed other docks'
Assert (Test-Path -LiteralPath $legacy) 'Legacy plugin fixture was not restored'
Assert (!(Test-Path -LiteralPath (Join-Path $startup 'PTZ Vision OBS Web.lnk'))) 'Autostart not removed'
Write-Output 'PASS OBS Web: non-destructive config merge, backups, idempotent install, shortcuts, malformed-config rejection, legacy restore and uninstall (isolated fixtures only).'
