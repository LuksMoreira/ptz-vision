#ifndef PackageVersion
  #define PackageVersion "1.6.0"
#endif

[Setup]
AppId={{C5042450-8BF3-4C33-B5AB-866E331F04C7}
AppName=PTZ Vision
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
OutputBaseFilename=PTZ-Vision-Desktop-Setup-Windows-x64
VersionInfoVersion={#PackageVersion}
VersionInfoDescription=Instalador do aplicativo PTZ Vision
UninstallDisplayIcon={app}\PTZ-Vision.exe

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
brazilianportuguese.RunVision=Abrir PTZ Vision
brazilianportuguese.WebViewFailed=Não foi possível instalar o Microsoft Edge WebView2 Runtime. Verifique a conexão com a internet e tente novamente.
english.RunVision=Open PTZ Vision
english.WebViewFailed=Microsoft Edge WebView2 Runtime could not be installed. Check your internet connection and try again.

[Files]
Source: "{#DesktopSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#WebViewBootstrapper}"; DestName: "MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\PTZ Vision"; Filename: "{app}\PTZ-Vision.exe"; WorkingDir: "{app}"

[Run]
Filename: "{app}\PTZ-Vision.exe"; Description: "{cm:RunVision}"; Flags: nowait postinstall skipifsilent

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
begin
  Result := '';
  if HasWebViewRuntime then Exit;
  ExtractTemporaryFile('MicrosoftEdgeWebview2Setup.exe');
  if (not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '',
               SW_HIDE, ewWaitUntilTerminated, ExitCode)) or (not HasWebViewRuntime) then
    Result := CustomMessage('WebViewFailed');
end;
