param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$Destination = [IO.Path]::GetFullPath($Destination)
$download = Join-Path $env:TEMP 'ptz-innosetup-6.4.3.exe'
$url = 'https://github.com/jrsoftware/issrc/releases/download/is-6_4_3/innosetup-6.4.3.exe'
Invoke-WebRequest $url -OutFile $download
if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ne
    'f3c42116542c4cc57263c5ba6c4feabfc49fe771f2f98a79d2f7628b8762723b') {
    throw 'SHA-256 do Inno Setup não corresponde à versão esperada.'
}
$setup = Start-Process -FilePath $download -ArgumentList @(
    '/CURRENTUSER', '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOICONS', ('/DIR="' + $Destination + '"')
) -WindowStyle Hidden -Wait -PassThru
if ($setup.ExitCode -ne 0 -or !(Test-Path -LiteralPath (Join-Path $Destination 'ISCC.exe'))) {
    throw "O Inno Setup não foi preparado. Código $($setup.ExitCode)."
}
