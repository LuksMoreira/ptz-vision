Set-StrictMode -Version Latest

function Get-DockConfiguration {
    param([string]$Text)
    $section = ''
    foreach ($line in ($Text -split '\r?\n')) {
        if ($line -match '^\s*\[([^\]]+)\]\s*$') { $section = $Matches[1] }
        elseif ($section -eq 'BasicWindow' -and $line -match '^ExtraBrowserDocks=(.*)$') {
            $value = $Matches[1].Trim()
            if (!$value) { return @() }
            $parsed = ConvertFrom-Json -InputObject $value -ErrorAction Stop
            if (!$value.StartsWith('[')) { throw 'ExtraBrowserDocks precisa ser uma lista JSON.' }
            return @($parsed)
        }
    }
    return @()
}

function Set-DockConfiguration {
    param([string]$Text, [object[]]$Docks)
    $json = ConvertTo-Json -InputObject @($Docks) -Depth 20 -Compress
    $newline = if ($Text.Contains("`r`n")) { "`r`n" } else { "`n" }
    $lines = [Collections.Generic.List[string]]::new()
    $section = ''; $written = $false; $hasSection = $false
    foreach ($line in ($Text -split '\r?\n')) {
        if ($line -match '^\s*\[([^\]]+)\]\s*$') {
            if ($section -eq 'BasicWindow' -and !$written) { $lines.Add("ExtraBrowserDocks=$json"); $written=$true }
            $section = $Matches[1]
            if ($section -eq 'BasicWindow') { $hasSection=$true }
        }
        if ($section -eq 'BasicWindow' -and $line -match '^ExtraBrowserDocks=') {
            if (!$written) { $lines.Add("ExtraBrowserDocks=$json"); $written=$true }
        } else { $lines.Add($line) }
    }
    if (!$hasSection) { $lines.Add('[BasicWindow]') }
    if (!$written) { $lines.Add("ExtraBrowserDocks=$json") }
    return [string]::Join($newline,$lines)
}

function Update-PtzDock {
    param([string]$ConfigPath,[string]$BackupDirectory,[int]$Port=8758,[switch]$Remove)
    $id='a9d27cb5c54d4966a2445c1b5859ee01'
    $text=if(Test-Path -LiteralPath $ConfigPath){[IO.File]::ReadAllText($ConfigPath)}else{''}
    $docks=@(Get-DockConfiguration -Text $text)
    $keep=@($docks | Where-Object { !$_.PSObject.Properties['uuid'] -or $_.uuid -ne $id })
    if(!$Remove) { $keep += [pscustomobject]@{title='PTZ Vision Web';url="http://127.0.0.1:$Port/obs";uuid=$id} }
    $updated=Set-DockConfiguration -Text $text -Docks $keep
    New-Item -ItemType Directory -Force -Path (Split-Path $ConfigPath),$BackupDirectory | Out-Null
    if(Test-Path -LiteralPath $ConfigPath){
        $backup=Join-Path $BackupDirectory ((Split-Path $ConfigPath -Leaf)+'.'+[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss-fffffff')+'.bak')
        Copy-Item -LiteralPath $ConfigPath -Destination $backup
    }
    $pending=$ConfigPath+'.ptz-pending'
    [IO.File]::WriteAllText($pending,$updated,[Text.UTF8Encoding]::new($false))
    Move-Item -LiteralPath $pending -Destination $ConfigPath -Force
}

Export-ModuleMember -Function Get-DockConfiguration,Set-DockConfiguration,Update-PtzDock
