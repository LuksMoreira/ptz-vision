param([switch]$OpenObs,[string]$BaseDirectory=$PSScriptRoot,[int]$Port=8758,[string]$ObsExecutable)
$ErrorActionPreference='Stop'
if($Port -lt 1 -or $Port -gt 65535){throw 'Porta local inválida.'}
$origin="http://127.0.0.1:$Port"
function Test-PtzService {
    try {
        $request=[Net.HttpWebRequest]::Create($origin+'/health');$request.Proxy=$null;$request.Timeout=700;$request.AllowAutoRedirect=$false
        $response=$request.GetResponse()
        try{return $response.StatusCode -eq 204 -and $response.Headers['X-PTZ-Vision'] -eq '1'}finally{$response.Close()}
    }catch{return $false}
}
$mutex=[Threading.Mutex]::new($false,"Local\PTZVisionWebLauncher-$Port")
$locked=$false
try {
    try{$locked=$mutex.WaitOne(15000)}catch [Threading.AbandonedMutexException]{$locked=$true}
    if(!$locked){throw 'Outro inicializador PTZ Vision está ocupado.'}
    if(!(Test-PtzService)){
        $runtime=Join-Path $BaseDirectory 'runtime'
        if(!(Test-Path -LiteralPath (Join-Path $runtime 'node.exe'))){throw 'Runtime incompleto. Instale novamente o pacote.'}
        $env:PTZ_VISION_PORT=[string]$Port
        $logs=Join-Path $BaseDirectory 'logs';New-Item -ItemType Directory -Force -Path $logs | Out-Null
        $process=Start-Process -FilePath (Join-Path $runtime 'node.exe') -ArgumentList 'servidor.cjs' -WorkingDirectory $runtime -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs 'service.out.log') -RedirectStandardError (Join-Path $logs 'service.err.log') -PassThru
        for($i=0;$i -lt 70;$i++){
            if(Test-PtzService){break}
            if($process.HasExited){throw 'O serviço não iniciou. Consulte a pasta logs.'}
            Start-Sleep -Milliseconds 150
        }
        if(!(Test-PtzService)){throw 'O serviço local não respondeu. A porta pode estar ocupada por outro aplicativo.'}
    }
}finally{if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()}
if($OpenObs){
    if(!$ObsExecutable){$ObsExecutable=Join-Path $env:ProgramFiles 'obs-studio/bin/64bit/obs64.exe'}
    if(!(Test-Path -LiteralPath $ObsExecutable)){throw 'OBS não encontrado. Abra o OBS pelo atalho normal após iniciar o serviço.'}
    if(!(Get-Process -Name obs64 -ErrorAction SilentlyContinue)){Start-Process -FilePath $ObsExecutable -WorkingDirectory (Split-Path $ObsExecutable) -WindowStyle Normal}
}
