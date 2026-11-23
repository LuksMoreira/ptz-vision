# PTZ Vision

Painel local para câmeras PTZ de diferentes marcas. Os controles disponíveis variam de acordo com a câmera e o protocolo.

## Android — Lenovo Tab P11

A versão Android controla as câmeras diretamente pela rede Wi-Fi, sem depender de computador ou OBS. Requer Android 8.0 ou superior.

- [Baixar APK Android 1.0.0](android/apk/PTZ-Vision-Android.apk?raw=true).
- [Instruções, recursos e limitações](android/LEIA-ME.txt).
- [Código-fonte Android](android/) e [testes de protocolos](android/tests/NetworkTests.java).
- [SHA-256 do APK](android/apk/SHA256SUMS).

Instale o APK no tablet, conecte-o à mesma rede da câmera e informe o protocolo, IP e porta em **Configurações**. Compatível com VISCA TCP, VISCA UDP simples, VISCA over IP Sony e ONVIF Media1/Profile S. Foco e rastreamento Runpu dependem da câmera. Esta versão oferece controle PTZ e consulta de URL RTSP; não inclui reprodução de vídeo, USB UVC ou portas seriais do Windows.

O APK foi compilado e assinado, com assinatura/alinhamento verificados. Os testes de rede com câmeras simuladas e os testes de interface em retrato/paisagem passaram. A validação física no Lenovo Tab P11 e com a câmera do usuário ainda está pendente.

Para recompilar, use `android/build.py` com JDK 17, Python 3, Android SDK plataforma 35/build-tools 35.0.0 e as variáveis de assinatura descritas nas instruções. As chaves privadas de assinatura e suas senhas ficam fora deste repositório.

## Instalação Windows

Baixe os pacotes Windows x64 em [Releases](https://github.com/LuksMoreira/ptz-vision/releases).

- **Plugin para OBS Studio 32.2.2**. Feche o OBS e o PTZ Vision se estiverem em uso. Execute `PTZ-Vision-OBS-Setup-Windows-x64.exe`, abra o OBS e selecione **Painéis → PTZ Vision**. O OBS precisa ter o componente Navegador. O instalador também permite remover o plugin em **Aplicativos instalados** do Windows.
- **Plugin em ZIP**. Extraia o pacote e execute `Instalar-PTZ-Vision.cmd`.
- **Aplicativo desktop independente**. Execute `PTZ-Vision-Desktop-Setup-Windows-x64.exe` e abra **PTZ Vision** pelo menu Iniciar. O app usa uma janela própria e inicia o serviço de controle automaticamente. O instalador prepara o Microsoft Edge WebView2 Runtime se for necessário.
- **Desktop em ZIP**. Extraia o pacote e abra `PTZ-Vision.exe`. Essa opção usa o WebView2 Runtime instalado no Windows.

Em **Configurações**, escolha o protocolo de controle e informe o IP/porta ou selecione o dispositivo USB/COM.

| Conexão de controle | Configuração |
| --- | --- |
| VISCA TCP | IPv4 e porta do fabricante, geralmente 5678. |
| VISCA UDP simples | IPv4 e porta do fabricante, geralmente 1259. |
| VISCA over IP (Sony) | UDP com cabeçalho e sequência Sony. Porta padrão 52381. Use porta local 0 se o dispositivo responder à porta de origem. |
| ONVIF | Endereço, porta e caminho do serviço da câmera. Controle pan, tilt e zoom. Presets dependem de posição absoluta; a consulta RTSP usa o perfil ONVIF. |
| USB UVC | Selecione o dispositivo DirectShow. O driver precisa expor pan, tilt, zoom ou foco. Os ajustes seguem os passos do driver. |
| USB–serial VISCA | Adaptador USB para RS-232 ou RS-485, porta COM, baud e endereço VISCA conforme a câmera. |

Em câmeras Runpu compatíveis, habilite **Rastreamento nativo Runpu via IP**. Configure a variável de ambiente de usuário `PTZ_LOGIN` no Windows no formato `usuário:senha` para o rastreamento. Para ONVIF autenticado, use `PTZ_ONVIF_LOGIN` no mesmo formato. Reinicie o aplicativo ou o OBS depois de mudar essas variáveis. Se o processo ainda estiver usando o ambiente antigo, encerre a sessão do Windows e entre novamente.

## Vídeo no OBS

- **USB UVC** usa **Dispositivo de captura de vídeo**.
- **NDI** usa **Fonte NDI** com o DistroAV. No PTZ Vision, selecione um protocolo de controle oferecido pela mesma câmera.
- **RTSP, RTMP, HTTP e SRT** usam **Fonte de mídia** com uma URL compatível com a câmera. O painel consulta a URL RTSP quando a câmera oferece ONVIF.

O app e o plugin compartilham a configuração em `%LOCALAPPDATA%\RunpuPTZ\config.json`. Os presets guardam pan, tilt e zoom no computador, por IP.

## Código e empacotamento

- `src/` contém a interface e o serviço local em Node.js.
- `desktop/` contém a janela Windows Forms com WebView2.
- `plugin/` contém a integração C++ com o OBS, a DLL do painel e o código da ponte DirectShow/serial.
- `installer/` contém os inicializadores e o instalador.
- Execute `npm ci --omit=dev --ignore-scripts` e `scripts/compilar-usb.cmd` antes de rodar `scripts/empacotar.ps1`. O script gera os dois ZIPs no Windows, inclui o runtime Node.js e verifica seu SHA-256. Para usar um runtime já baixado, passe `-Runtime <caminho para node.exe>`.
- Para gerar também os instaladores executáveis, passe `-InnoCompiler <caminho para ISCC.exe>`. `scripts/preparar-inno.ps1` prepara a versão do Inno Setup usada pelo GitHub Actions.

Para recompilar a DLL, configure o projeto CMake em `plugin/` com MSVC x64, o SDK do OBS Studio 32.2.2, Qt 6.11 e `OBS_BROWSER_SOURCE` apontando para o código de obs-browser indicado no CMakeLists.
