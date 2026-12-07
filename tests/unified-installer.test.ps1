param([Parameter(Mandatory)][string]$Compiler,[Parameter(Mandatory)][string]$WorkDirectory)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$root=Join-Path ([IO.Path]::GetFullPath($WorkDirectory)) ('unified-installer-test-'+[Guid]::NewGuid())
New-Item -ItemType Directory -Path $root | Out-Null
function Assert($condition,$message){if(!$condition){throw $message}}
function Run-Installer($exe,$arguments){
    $p=Start-Process -FilePath $exe -ArgumentList $arguments -WindowStyle Hidden -PassThru -Wait
    Assert ($p.ExitCode -eq 0) "Installer failed with $($p.ExitCode): $arguments"
}
# Compile the real installer with isolated destinations and tiny payloads.
# No user OBS configuration, shortcuts or production uninstall registration is touched.
foreach($components in 'desktop','obs','desktop,obs'){
    $case=Join-Path $root ($components.Replace(',','-'))
    $desk=Join-Path $case 'payload-desktop';$obs=Join-Path $case 'payload-obs';$app=Join-Path $case 'installed'
    New-Item -ItemType Directory -Force -Path $desk,(Join-Path $obs 'runtime'),(Join-Path $app 'config') | Out-Null
    [IO.File]::WriteAllText((Join-Path $desk 'PTZ-Vision.exe'),'test fixture')
    [IO.File]::WriteAllText((Join-Path $desk 'version.json'),'{"windows":"test"}')
    [IO.File]::WriteAllText((Join-Path $obs 'runtime/servidor.cjs'),'// fixture')
    Copy-Item -Path "$repo/obs-web/*" -Destination $obs -Recurse
    Copy-Item -LiteralPath "$repo/installer/Preparar-Instalacao.ps1" -Destination $case
    $bootstrap=Join-Path $case 'bootstrap.exe';[IO.File]::WriteAllText($bootstrap,'fixture')
    $ini=Join-Path $app 'config/user.ini'
    [IO.File]::WriteAllText($ini,"[BasicWindow]`r`nExtraBrowserDocks=[{`"title`":`"Existing`",`"url`":`"https://example.test/`",`"uuid`":`"other`"}]`r`n")
    $text=Get-Content -LiteralPath "$repo/installer/PTZ-Vision-Unificado.iss" -Raw
    $text=$text.Replace('C5042450-8BF3-4C33-B5AB-866E331F04C7',[Guid]::NewGuid().ToString())
    $text=$text.Replace('{localappdata}\Programs\PTZ Vision OBS Web','{app}\OBS').Replace('{autoprograms}\PTZ Vision','{app}\menu\PTZ Vision')
    $text=$text.Replace("ExpandConstant('{app}\OBS\Instalar.ps1') + '""'","ExpandConstant('{app}\OBS\Instalar.ps1') + '"" -NoStart -InstallDir ""' + ExpandConstant('{app}\OBS') + '"" -ObsConfigDir ""' + ExpandConstant('{app}\config') + '"" -ShortcutsDir ""' + ExpandConstant('{app}\menu') + '"" -StartupDir ""' + ExpandConstant('{app}\startup') + '"" -LegacyDllPath ""' + ExpandConstant('{app}\legacy\ptz-vision.dll') + '""'")
    $text=[regex]::Replace($text,'(?s)function HasWebViewRuntime: Boolean;.*?end;','function HasWebViewRuntime: Boolean; begin Result := True; end;')
    $text=$text.Replace('Compression=lzma2','Compression=none')
    $iss=Join-Path $case 'test.iss';[IO.File]::WriteAllText($iss,$text,[Text.UTF8Encoding]::new($true))
    & $Compiler "/DDesktopSource=$desk" "/DObsWebSource=$obs" "/DWebViewBootstrapper=$bootstrap" "/O$case" $iss | Out-Null
    Assert ($LASTEXITCODE -eq 0) 'Fixture compiler failed'
    $exe=Join-Path $case 'PTZ-Vision-Setup-Windows-x64.exe'
    $args="/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=`"$app`" /COMPONENTS=`"$components`" /LOG=`"$case/install.log`""
    Run-Installer $exe $args
    Assert ((Test-Path -LiteralPath (Join-Path $app 'PTZ-Vision.exe')) -eq ($components -like '*desktop*')) 'Wrong desktop component selection'
    Assert ((Test-Path -LiteralPath (Join-Path $app 'OBS/install-state.json')) -eq ($components -like '*obs*')) 'Wrong OBS component selection'
    if($components -like '*obs*'){
        $state=Get-Content -LiteralPath (Join-Path $app 'OBS/install-state.json') -Raw | ConvertFrom-Json
        Assert ($state.ConfigPath -eq $ini) 'Fixture escaped isolated config'
        Import-Module (Join-Path $app 'OBS/ObsDock.psm1') -Force
        Assert (@(Get-DockConfiguration -Text ([IO.File]::ReadAllText($ini))).Count -eq 2) 'OBS dock missing or another dock lost'
    }
    Run-Installer $exe $args
    if($components -like '*obs*'){Assert (@(Get-DockConfiguration -Text ([IO.File]::ReadAllText($ini))).Count -eq 2) 'Reinstall duplicated dock'}
    # Adding OBS to a desktop-only installation keeps desktop installed.
    if($components -eq 'desktop'){
        Run-Installer $exe ($args.Replace('/COMPONENTS="desktop"','/COMPONENTS="obs"'))
        Assert (Test-Path -LiteralPath (Join-Path $app 'PTZ-Vision.exe')) 'Adding OBS removed desktop'
        Assert (Test-Path -LiteralPath (Join-Path $app 'OBS/install-state.json')) 'Adding OBS failed'
    }
    Run-Installer (Join-Path $app 'unins000.exe') '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
    Assert (!(Test-Path -LiteralPath (Join-Path $app 'PTZ-Vision.exe'))) 'Desktop executable left behind'
    Assert (!(Test-Path -LiteralPath (Join-Path $app 'startup/PTZ Vision OBS Web.lnk'))) 'OBS autostart left behind'
    if(Test-Path -LiteralPath $ini){$remaining=[IO.File]::ReadAllText($ini);Assert ($remaining.Contains('https://example.test/') -and !$remaining.Contains('127.0.0.1')) 'Uninstall did not preserve the other OBS dock'}
    Write-Output "PASS unified installer ${components}: selection, reinstall, removal and preserved OBS configuration"
}
