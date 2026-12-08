#ifndef PackageVersion
  #define PackageVersion "1.9.22"
#endif

[Setup]
AppId={{C5042450-8BF3-4C33-B5AB-866E331F04C7}
AppName=PTZ Vision Beta
AppVersion={#PackageVersion}
AppPublisher=PTZ Vision
AppPublisherURL=https://github.com/LuksMoreira/ptz-vision
AppSupportURL=https://github.com/LuksMoreira/ptz-vision/issues
DefaultDirName={localappdata}\Programs\PTZ Vision
DefaultGroupName=PTZ Vision
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
CloseApplications=no
RestartApplications=no
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputBaseFilename=PTZ-Vision-Setup-Windows-x64
VersionInfoVersion={#PackageVersion}
VersionInfoDescription=Instalador PTZ Vision Desktop e OBS
UninstallDisplayIcon={uninstallexe}

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
brazilianportuguese.RunVision=Abrir PTZ Vision
brazilianportuguese.WebViewFailed=Não foi possível instalar o Microsoft Edge WebView2 Runtime. Verifique a conexão com a internet e tente novamente.
english.RunVision=Open PTZ Vision
english.WebViewFailed=Microsoft Edge WebView2 Runtime could not be installed. Check your internet connection and try again.

[Types]
Name: "full"; Description: "Desktop + OBS"
Name: "desktoponly"; Description: "Somente Desktop"
Name: "obsonly"; Description: "Somente OBS"
Name: "custom"; Description: "Personalizada"; Flags: iscustom

[Components]
Name: "desktop"; Description: "Aplicativo Desktop"; Types: full desktoponly
Name: "obs"; Description: "Integração com OBS (painel Web)"; Types: full obsonly

[Files]
Source: "{#DesktopSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: desktop
Source: "{#ObsWebSource}\*"; DestDir: "{localappdata}\Programs\PTZ Vision OBS Web"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: obs
Source: "Preparar-Instalacao.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "Preparar-Instalacao.ps1"; Flags: dontcopy
Source: "{#WebViewBootstrapper}"; DestName: "MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\PTZ Vision"; Filename: "{app}\PTZ-Vision.exe"; WorkingDir: "{app}"; Components: desktop

[Run]
Filename: "{app}\PTZ-Vision.exe"; Description: "{cm:RunVision}"; Flags: nowait postinstall skipifsilent; Components: desktop

[Code]
function HasWebViewRuntime: Boolean;
var
  Key, Version: String;
begin
  Key := 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  Result := (RegQueryStringValue(HKLM32, Key, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0')) or
            (RegQueryStringValue(HKCU, Key, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ExitCode: Integer;
  Args: String;
begin
  Result := '';
  if not (WizardIsComponentSelected('desktop') or WizardIsComponentSelected('obs')) then begin
    Result := 'Selecione Desktop, OBS ou ambos.';
    Exit;
  end;
  ExtractTemporaryFile('Preparar-Instalacao.ps1');
  Args := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\Preparar-Instalacao.ps1') + '" -DesktopDir "' + ExpandConstant('{app}') + '" -ObsDir "' + ExpandConstant('{localappdata}\Programs\PTZ Vision OBS Web') + '"';
  if WizardIsComponentSelected('desktop') then Args := Args + ' -Desktop';
  if WizardIsComponentSelected('obs') then Args := Args + ' -Obs';
  if (not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Args, '', SW_HIDE, ewWaitUntilTerminated, ExitCode)) or (ExitCode <> 0) then begin
    Result := 'Feche o PTZ Vision e o OBS e tente novamente. Não foi possível preparar a instalação.';
    Exit;
  end;
  if not WizardIsComponentSelected('desktop') then Exit;
  if HasWebViewRuntime then Exit;
  ExtractTemporaryFile('MicrosoftEdgeWebview2Setup.exe');
  if (not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '',
               SW_HIDE, ewWaitUntilTerminated, ExitCode)) or (not HasWebViewRuntime) then
    Result := CustomMessage('WebViewFailed');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ExitCode: Integer;
begin
  if (CurStep = ssPostInstall) and WizardIsComponentSelected('obs') then begin
    if (not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{localappdata}\Programs\PTZ Vision OBS Web\Instalar.ps1') + '"',
      '', SW_HIDE, ewWaitUntilTerminated, ExitCode)) or (ExitCode <> 0) then
      RaiseException('Não foi possível cadastrar o painel do OBS. Feche o OBS e execute novamente o instalador com o componente OBS selecionado.');
    SaveStringToFile(ExpandConstant('{app}\obs-component.txt'), 'OBS Web', False);
  end;
end;

function InitializeUninstall: Boolean;
var
  ExitCode: Integer;
  Args: String;
begin
  Args := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\Preparar-Instalacao.ps1') + '" -DesktopDir "' + ExpandConstant('{app}') + '" -ObsDir "' + ExpandConstant('{localappdata}\Programs\PTZ Vision OBS Web') + '" -Desktop -Uninstall -CheckOnly';
  if FileExists(ExpandConstant('{app}\obs-component.txt')) then Args := Args + ' -Obs';
  Result := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Args, '', SW_HIDE, ewWaitUntilTerminated, ExitCode) and (ExitCode = 0);
  if not Result then MsgBox('Feche o PTZ Vision e o OBS antes de desinstalar.', mbError, MB_OK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ExitCode: Integer;
  Args: String;
begin
  if CurUninstallStep <> usUninstall then Exit;
  Args := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\Preparar-Instalacao.ps1') + '" -DesktopDir "' + ExpandConstant('{app}') + '" -ObsDir "' + ExpandConstant('{localappdata}\Programs\PTZ Vision OBS Web') + '" -Desktop -Uninstall';
  if FileExists(ExpandConstant('{app}\obs-component.txt')) then Args := Args + ' -Obs';
  if (not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Args, '', SW_HIDE, ewWaitUntilTerminated, ExitCode)) or (ExitCode <> 0) then
    RaiseException('Não foi possível preparar a remoção. Feche o PTZ Vision e o OBS e tente novamente.');
end;

[UninstallDelete]
Type: files; Name: "{app}\obs-component.txt"
