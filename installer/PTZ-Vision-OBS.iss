#ifndef PackageVersion
  #define PackageVersion "1.8.0"
#endif

[Setup]
AppId={{A87188FC-FE69-4ED0-B619-F205146E10E2}
AppName=PTZ Vision para OBS Studio
AppVersion={#PackageVersion}
AppPublisher=PTZ Vision
AppPublisherURL=https://github.com/LuksMoreira/ptz-vision
AppSupportURL=https://github.com/LuksMoreira/ptz-vision/issues
DefaultDirName={commonappdata}\obs-studio\plugins\ptz-vision
DisableDirPage=yes
DisableProgramGroupPage=yes
UsePreviousAppDir=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=commandline
CloseApplications=no
RestartApplications=no
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputBaseFilename=PTZ-Vision-OBS-Setup-Windows-x64
VersionInfoVersion={#PackageVersion}
VersionInfoDescription=Instalador do plugin PTZ Vision para OBS Studio

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
brazilianportuguese.FinishedLabelNoIcons=O PTZ Vision foi instalado. Ao abrir o OBS Studio, selecione Painéis > PTZ Vision.
english.FinishedLabelNoIcons=PTZ Vision was installed. In OBS Studio, select Docks > PTZ Vision.

[Files]
Source: "{#PluginSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
