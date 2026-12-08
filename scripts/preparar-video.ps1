param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference='Stop'
$tag='autobuild-2026-11-23-12-43'
$archive='ffmpeg-N-129241-g05c674c913-win64-lgpl.zip'
$cache=Join-Path ([IO.Path]::GetTempPath()) 'ptz-video-05c674c913'
New-Item -ItemType Directory -Force -Path $cache,$Destination | Out-Null
$exe=$env:PTZ_FFMPEG_BUILD
if(!$exe){
    try{
    $zip=Join-Path $cache $archive
    if(!(Test-Path -LiteralPath $zip)){Invoke-WebRequest "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/$tag/$archive" -OutFile $zip}
    if((Get-FileHash -LiteralPath $zip).Hash -ne 'e638eb63e84d9a6201ec65e31abd82aed64fa72e654c483847320e28fe201e50'){throw 'Arquivo FFmpeg divergente.'}
    Expand-Archive -LiteralPath $zip -DestinationPath $cache -Force
    $exe=Join-Path $cache 'ffmpeg-N-129241-g05c674c913-win64-lgpl/bin/ffmpeg.exe'
    }catch{
        & (Join-Path $PSScriptRoot 'recuperar-video.ps1') -Destination $Destination
        return
    }
}
if((Get-FileHash -LiteralPath $exe).Hash -ne 'C6D2CFC68D7B50D2613B2EEBA1AAB24A2908BC0BA89B292EE69F67C383D4F3CD'){throw 'Executável FFmpeg divergente.'}
Copy-Item -LiteralPath $exe -Destination (Join-Path $Destination 'ffmpeg.exe') -Force
Copy-Item -LiteralPath (Join-Path (Split-Path (Split-Path $exe -Parent) -Parent) 'LICENSE.txt') -Destination (Join-Path $Destination 'FFmpeg-LICENSE.txt') -Force
@"
FFmpeg shared as a separate executable, LGPL v3 build. No FFmpeg code is linked into PTZ Vision.
Build and corresponding source archives: https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/tag/$tag
Build scripts: https://github.com/FFmpeg-Builds/FFmpeg-Builds
Upstream revision: 05c674c913
Binary SHA256: C6D2CFC68D7B50D2613B2EEBA1AAB24A2908BC0BA89B292EE69F67C383D4F3CD
The executable can be replaced; PTZ_FFMPEG overrides its path.
"@ | Set-Content -LiteralPath (Join-Path $Destination 'FFmpeg-NOTICE.txt') -Encoding UTF8
