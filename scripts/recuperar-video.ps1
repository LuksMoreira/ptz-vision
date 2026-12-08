param([Parameter(Mandatory)][string]$Destination,[string]$Archive)
$ErrorActionPreference='Stop'
if(!$Archive){
    $cache=Join-Path ([IO.Path]::GetTempPath()) 'ptz-video-published-1.9.20'
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    $Archive=Join-Path $cache 'desktop-1.9.20.zip'
    if(!(Test-Path -LiteralPath $Archive)){Invoke-WebRequest 'https://github.com/LuksMoreira/ptz-vision/releases/download/v1.9.20/PTZ-Vision-Desktop-Windows-x64.zip' -OutFile $Archive}
}
if((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne 'C5CDB24242C2404B4595578462724D0DC7601A2E153555ECF837FF3BE662D1CA'){throw 'Pacote de recuperação de vídeo divergente.'}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead([IO.Path]::GetFullPath($Archive))
try{
    foreach($name in 'ffmpeg.exe','FFmpeg-LICENSE.txt','FFmpeg-NOTICE.txt'){
        $entry=$zip.GetEntry($name)
        if(!$entry){throw "Arquivo de vídeo ausente: $name"}
        $inputStream=$entry.Open();$outputStream=[IO.File]::Create((Join-Path $Destination $name))
        try{$inputStream.CopyTo($outputStream)}finally{$inputStream.Dispose();$outputStream.Dispose()}
    }
}finally{$zip.Dispose()}
if((Get-FileHash -LiteralPath (Join-Path $Destination 'ffmpeg.exe')).Hash -ne 'C6D2CFC68D7B50D2613B2EEBA1AAB24A2908BC0BA89B292EE69F67C383D4F3CD'){throw 'Executável de vídeo recuperado divergente.'}
Write-Output 'Componente de vídeo recuperado do pacote publicado e validado por SHA-256.'
