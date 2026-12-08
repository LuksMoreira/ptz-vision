# PTZ Vision Beta — 1.9.23

Corrigida a sobreposição entre joystick e zoom no OBS ao redimensionar o painel. O ajuste respeita o espaço de cada controle, mantém o joystick circular e também valida o modo de setas.

Esta distribuição para testes exibe a identificação **BETA** junto à marca no desktop, no painel do OBS e no Android. O título da janela Windows, o nome do painel OBS, a identificação do instalador e o nome do aplicativo Android também indicam Beta. O pacote Android continua com o mesmo identificador e assinatura para atualizar a instalação existente. As versões numéricas e a verificação automática de atualizações permanecem compatíveis.

---

# Atualizações automáticas — 1.9.21

Desktop, OBS e Android verificam novas versões automaticamente ao iniciar e, enquanto estiverem ativos, a cada seis horas. A verificação é executada separadamente dos comandos da câmera. A nova política ativa a opção uma vez para instalações antigas; a preferência pode ser alterada depois em Configurações.

A interface usa **Verificar atualizações**, **Nova versão disponível** e **Baixar atualização**, sem citar o provedor. O botão abre diretamente o instalador unificado Windows ou o APK Android da versão detectada. Baixar e instalar continuam dependendo de ação do usuário. O endereço de origem permanece no destino técnico do download. Sem conexão, os controles continuam disponíveis e a atualização pode ser verificada manualmente.

---

# Correção do joystick no redimensionamento — 1.9.20

O cálculo do layout considera o contorno do controle, sem confundir o deslocamento da bolinha com falta de espaço. O gesto mantém a geometria inicial enquanto estiver pressionado; redimensionar o dock interrompe o movimento e libera a captura do ponteiro. O espelhamento remoto recalcula o deslocamento visual depois do ajuste. Inclui testes com movimento remoto, atualização de status durante o gesto e sucessivos redimensionamentos.

---

# OBS responsivo — 1.9.19

A tela principal adapta o tamanho dos controles e a posição dos presets à largura e altura do dock, nos modos joystick e setas. O seletor do tipo de controle fica em Configurações e não ocupa espaço na tela principal. Layouts estreitos, largos e baixos são verificados com todos os controles dentro do viewport e sem barras de rolagem.

---

# OBS: joystick, setas e presets — 1.9.19

Em **Opções do painel → Configurações**, escolha **Joystick** ou **Setas** em Pan / Tilt. A escolha é salva neste computador. Segure uma seta para mover a câmera e solte para parar; há quatro direções e quatro diagonais. O botão central interrompe os movimentos. Mouse, toque e Espaço/Enter funcionam nos botões direcionais. A velocidade segue o ajuste Pan/Tilt em Velocidades e foco.

Os seis presets ficam abaixo dos controles em docks verticais ou ao lado em docks horizontais. Selecione o número e clique em **Salvar** para guardar/substituir a posição atual, ou em **Chamar** para levar a câmera à posição salva. Selecionar o número sozinho não move a câmera. As posições são as mesmas da Controladora desktop, por câmera e conexão. São posições da câmera; não mudam a cena do OBS. O painel calcula o espaço disponível, reorganiza os blocos e ajusta controles e textos para manter a tela principal sem rolagem. As telas de configuração continuam roláveis quando necessário.

---

# Instalação unificada — 1.9.19

Baixe `PTZ-Vision-Setup-Windows-x64.exe` na [release](https://github.com/LuksMoreira/ptz-vision/releases/tag/v1.9.19). Escolha **Desktop**, **OBS Web** ou **ambos** na tela de componentes. Feche o PTZ Vision e, ao selecionar OBS, feche também o OBS antes da instalação. Não é necessário instalar o desktop para usar o painel do OBS. A integração utiliza o OBS já instalado; não instala o OBS Studio.

O mesmo instalador permite adicionar o outro componente depois. Desmarcar um componente já instalado não o remove. A remoção em Aplicativos instalados do Windows desinstala os componentes gerenciados pelo instalador; configurações de câmera, cenas do OBS e backups são preservados. Para mudar de combinação, remova e instale novamente escolhendo os componentes desejados. O antigo nome do instalador desktop permanece como cópia do instalador unificado para compatibilidade com atualizadores antigos.

Instalação silenciosa: `/VERYSILENT /COMPONENTS="desktop"`, `/COMPONENTS="obs"` ou `/COMPONENTS="desktop,obs"`. O pacote nativo OBS legado continua disponível separadamente para compatibilidade. O pacote Android permanece separado.

---

## Android 1.7.4 — RTSP TCP

O preview direto usa AndroidX Media3/ExoPlayer 1.5.1 com RTP intercalado na conexão RTSP TCP, fallback de decodificador e seleção somente de vídeo. O preview vindo do PC continua usando frames JPEG. O APK mantém a assinatura da 1.7.2 e 1.7.3; instale por cima para preservar os dados. A compilação Android agora requer Gradle 8.11.1, JDK 17 e SDK 35. Credenciais de assinatura continuam em variáveis de ambiente, fora do repositório. A reprodução no aparelho precisa ser validada com o usuário; compilar o APK não comprova reprodução física.

## Descoberta automática na rede

Use **Buscar câmeras na rede**, escolha um protocolo encontrado e salve. A busca verifica ONVIF (WS-Discovery), VISCA TCP (5678/1259), VISCA UDP (1259), VISCA Sony (52381) e procura vídeo RTSP H.264 por ONVIF e caminhos compatíveis nas portas 554/8554. O preview é preenchido com um endereço confirmado, sem mover a câmera. Usa as redes IPv4 privadas locais; protocolos proprietários, portas personalizadas e redes com isolamento podem exigir configuração manual. Credenciais não são adivinhadas nem incorporadas ao app.

Android 1.7.3 usa a mesma assinatura da 1.7.2. Instale por cima para manter os dados. Para versões até 1.7.1, anote as configurações e reinstale.

## Atualização Windows 1.9.7 / Android 1.7.3

Velocidades na Live, descoberta VISCA UDP e preview móvel com frames menores e tolerância a pausas. Tracking nativo exige habilitar Runpu e informar as credenciais da câmera; pelo PC usa as credenciais locais do serviço.

**Assinatura Android:** mudou na 1.7.2; a 1.7.3 preserva essa nova assinatura. A chave fica privada, fora do repositório.

# PTZ Vision

**Versão atual:** [PTZ Vision 1.9.7 — downloads para desktop, OBS Web, Android e códigos-fonte](https://github.com/LuksMoreira/ptz-vision/releases/tag/v1.9.7).

Para conectar o Android sem digitar a chave, abra **Parear celular** no PC, use **Buscar computadores na rede** no Android e autorize no PC o número exibido no celular.

No Android, a aba **Controladora** tem preview, Pan/Tilt, Zoom, foco, tracking e seis presets. No modo **Conectar ao computador**, o celular recebe a fonte da aba Live ou o vídeo ONVIF. Para vídeo de uma câmera USB ou cena do OBS, inicie a **Câmera virtual do OBS**. Na conexão direta, o app tenta RTSP e pode usar imagens ONVIF quando o RTSP falha.

Use **Buscar câmeras na rede** nas configurações de conexão para encontrar ONVIF e VISCA UDP (1259 / Sony 52381) automaticamente.

A aba **Controladora** do Windows reúne cartões de câmera, preview ao vivo, seis presets por câmera com chamada explícita, foco, tracking e controles de Pan/Tilt e Zoom. A grade pode ser reorganizada e redimensionada, inclusive em tela cheia.

Painel local para câmeras PTZ de diferentes marcas. Os controles disponíveis variam de acordo com a câmera e o protocolo.

## Android — Lenovo Tab P11

A versão Android 1.2.0 mostra o preview RTSP em tela cheia, com controles translúcidos por cima da imagem, e controla a câmera diretamente pelo Wi-Fi. Requer Android 8.0 ou superior.

- [Baixar APK Android 1.2.0](android/apk/PTZ-Vision-Android.apk?raw=true).
- [Instruções, recursos e limitações](android/LEIA-ME.txt).
- [Código-fonte Android](android/), [testes de protocolos](android/tests/NetworkTests.java) e [testes da interface](android/tests/test_ui.py).
- [SHA-256 do APK](android/apk/SHA256SUMS).

O joystick à esquerda controla pan/tilt, com diagonais e velocidade proporcional ao deslocamento. O controle vertical à direita aproxima/afasta o zoom e volta ao centro ao soltar. Os dois controles funcionam simultaneamente por multitouch. O botão central **TRACKING** ativa/desativa o rastreamento nativo Runpu quando oferecido pela câmera. Presets, foco e configurações ficam nos botões superiores.

Instale o APK no tablet, conecte-o à mesma rede da câmera e informe protocolo, IP, porta de controle e URL RTSP em **Configurações**. A URL do vídeo deve usar o mesmo IP da câmera, sem credenciais no endereço; use os campos de usuário e senha. Em ONVIF, deixe a URL vazia para consulta automática. Comece com um stream H.264 compatível. O preview usa o player nativo do Android, preserva a proporção do vídeo e permanece sem áudio.

Compatível com VISCA TCP, VISCA UDP simples, VISCA over IP Sony e ONVIF Media1/Profile S. Não inclui NDI, USB UVC ou portas seriais do Windows. A versão 1.1.0 tem a mesma assinatura e identificador do APK 1.0.0 e pode ser instalada como atualização.

O APK foi compilado e assinado, com assinatura/alinhamento verificados. Passaram os testes de rede com câmeras simuladas, conversão do joystick, diagonais, zoom com retorno ao centro, multitouch independente, tracking liga/desliga e layouts em retrato/paisagem. A reprodução RTSP real e a validação física no Lenovo Tab P11 e na câmera do usuário ainda estão pendentes; codec e latência dependem da câmera e da rede.

Para recompilar, use `android/build.py` com JDK 17, Python 3, Android SDK plataforma 35/build-tools 35.0.0 e as variáveis de assinatura descritas nas instruções. As chaves privadas de assinatura e suas senhas ficam fora deste repositório.

## Instalação Windows

### OBS Web — integração recomendada, sem DLL do OBS

A nova distribuição **PTZ Vision OBS Web** usa um Painel de Navegador Personalizado do próprio OBS e um serviço local separado. Ela não carrega uma DLL PTZ Vision no OBS e não vincula o projeto ao SDK do OBS nem ao Qt. Atualizações normais do OBS não exigem recompilar o painel; ainda é necessário que o OBS mantenha o recurso de painéis de navegador. Não há garantia absoluta para toda versão futura.

- [Instruções de instalação, recuperação manual e remoção](obs-web/LEIA-ME.txt).
- [Instalador por usuário](obs-web/Instalar.ps1), [serviço local](obs-web/Iniciar-Servico.ps1) e [testes isolados de instalação](tests/obs-web.test.ps1).
- [Empacotamento OBS Web](scripts/empacotar-obs-web.ps1).

Extraia o pacote `PTZ-Vision-OBS-Web-Windows-x64.zip`, feche o OBS e execute `Instalar-PTZ-Vision-OBS-Web.cmd`. O instalador cadastra **PTZ Vision Web**, preserva os outros painéis, guarda backup do INI alterado e configura o início oculto do serviço no login do Windows. O módulo nativo legado, se encontrado na pasta padrão, é desativado por renomeação reversível. Não é necessário atualizar o OBS para instalar esse painel.

A URL do painel é `http://127.0.0.1:8758/obs`. Se uma versão futura mudar o formato do arquivo de configuração, o painel também pode ser adicionado manualmente em **Painéis de navegador personalizados**. O serviço e a interface web continuam sendo os mesmos.

No OBS, a interface usa um **bloco compacto de até 280 px de largura**, com joystick pan/tilt e zoom vertical lado a lado, um único botão de tracking liga/desliga e parada rápida. Conexão, velocidades, foco e presets ficam no menu superior. Os controles principais cabem em aproximadamente 280 × 240 px e continuam livres visualmente sem câmera; comandos só são enviados após confirmar a conexão. O indicador do cabeçalho mostra o estado da câmera. O botão de tracking depende do rastreamento nativo compatível e da confirmação da câmera.

Foram verificados instalação/remoção com configurações fictícias, preservação de painéis e backups, reinstalação sem duplicatas, rejeição de configurações inválidas, inicialização do serviço e reutilização de uma única instância. Esses testes não alteraram a instalação real do OBS do usuário.

A integração também foi instalada e verificada em **OBS Studio 32.1.2 no Windows x64**, sem atualização do OBS. Foram confirmados o serviço local respondendo, o cadastro e carregamento do painel **PTZ Vision Web** e a presença dos joysticks pan/tilt e zoom no navegador integrado. A DLL nativa legada foi desativada de forma reversível. A validação de movimento com uma câmera real continua dependente da configuração do dispositivo.

### Controles por joystick — versão 1.3.0

O aplicativo desktop e o painel do OBS compartilham os novos controles: joystick de pan/tilt com diagonais e velocidade proporcional ao deslocamento, e zoom vertical que volta ao centro ao soltar. Os limites de velocidade continuam ajustáveis. Os controles funcionam por mouse ou toque; telas multitoque permitem usar pan/tilt e zoom simultaneamente. As setas do teclado controlam pan/tilt e as teclas `+`/`−` controlam zoom. O botão **Parar tudo**, a troca de aba, a perda de foco e o watchdog interrompem os movimentos.

VISCA TCP/UDP/Sony e VISCA serial enviam velocidades independentes de pan/tilt; ONVIF envia velocidades combinadas; USB UVC respeita os passos e eixos que o driver expõe. O desktop Windows 1.4 oferece preview de rede na aba Live, com controles sobrepostos e tela cheia. No dock OBS Web, configure o vídeo como fonte do próprio OBS. O Android também mantém seu preview RTSP.

Feche o PTZ Vision e o OBS antes de substituir os arquivos, para que o serviço local seja reiniciado com a interface nova.

### Pacotes Windows

Baixe os pacotes Windows x64 em [Releases](https://github.com/LuksMoreira/ptz-vision/releases).

- **Plugin nativo legado para OBS Studio 32.2.2**. Feche o OBS e o PTZ Vision se estiverem em uso. Execute `PTZ-Vision-OBS-Setup-Windows-x64.exe`, abra o OBS e selecione **Painéis → PTZ Vision**. O OBS precisa ter o componente Navegador. O instalador também permite remover o plugin em **Aplicativos instalados** do Windows.
- **Plugin nativo legado em ZIP**. Extraia o pacote e execute `Instalar-PTZ-Vision.cmd`.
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


## Desktop 1.4 — aba Live para touchscreen

A aba **Live** exibe o vídeo com controles translúcidos sobre a imagem: pan/tilt à esquerda, zoom vertical à direita e tracking liga/desliga no centro. Os joysticks voltam ao centro ao soltar, aceitam dois toques simultâneos e continuam visíveis sem câmera. **Tela cheia** ocupa o monitor atual; Escape sai. As abas Controles, Presets e Configurações continuam disponíveis.

Em **Live → Vídeo**, informe a URL do stream e, se necessário, usuário e senha em campos separados. Em conexões ONVIF, **Consultar ONVIF** busca a URL anunciada pela câmera. Prefira RTSP/TCP em Wi-Fi; UDP também é selecionável. O preview usa FFmpeg independente e suporta fontes RTSP/RTSPS, HTTP/HTTPS (incluindo MJPEG/HLS), RTMP/RTMPS e SRT, conforme codec e autenticação suportados pelo FFmpeg. Isso amplia a compatibilidade, mas não garante todos os modelos ou formatos proprietários. Câmeras USB ainda usam UVC para controle; este preview recebe URLs de rede.

A imagem é convertida localmente para MJPEG, até 1280×720/20 fps, sem áudio. Prefira o substream da câmera para reduzir carga e atraso. Senhas são protegidas pelo Windows DPAPI do usuário atual e não retornam pela API. O preview encerra após sair da aba; não grava vídeo. O serviço continua restrito ao computador local. Tracking depende do suporte nativo Runpu já implementado: o preview não acrescenta tracking universal.

**Testar sem câmera** mostra um padrão animado identificado como demonstração e permite experimentar a interface offline. A aba Live é da versão desktop; o dock OBS mantém o bloco compacto.

### Compilar e validar Live

O empacotamento inclui FFmpeg LGPL como executável separado. `scripts/preparar-video.ps1` fixa versão e SHA-256 e inclui licença e links dos fontes. Para usar o binário auditado já extraído, defina `PTZ_FFMPEG_BUILD` antes de empacotar. Não adicione esse binário ao Git.

`node --test tests/joystick.test.cjs tests/live.test.cjs` valida vetores, watchdog, URLs, DPAPI e streaming/encerramento com FFmpeg quando `PTZ_TEST_FFMPEG` está definido. `tests/test_joystick_ui.py` valida desktop e OBS. `tests/test_live_ui.py` usa Playwright e MediaMTX para simular RTSP H.264 e H.265, validar o vídeo no navegador e os controles em paisagem/retrato. Configure `PTZ_TEST_FFMPEG`, `PTZ_TEST_MEDIAMTX`, opcionalmente `PTZ_TEST_NODE`, `PTZ_CHROME` e `PTZ_SCREENSHOT_DIR`.


## Layout dos controles — Windows 1.5 / Android 1.2

O bloco OBS Web ocupa a largura disponível e ajusta os joysticks à largura e altura do dock. Em docks baixos e largos, tracking e parada passam para a lateral. O menu de conexão, foco e presets continua acessível. Docks muito pequenos podem precisar de rolagem para mensagens ou configurações.

No **desktop → Live → Controles ⚙** e no **Android → botão ✥ (Ajustar joysticks)**, arraste pan/tilt e zoom para reposicionar ou selecione cada controle no editor e ajuste Tamanho, Horizontal e Vertical. Os tamanhos são independentes (70–150%) e limitados ao espaço disponível. **Salvar layout** mantém os ajustes neste dispositivo. Retrato e paisagem têm layouts separados, que se adaptam ao redimensionar a janela ou girar a tela.

**Cancelar** descarta a edição; **Padrão** prepara os valores originais e exige Salvar para confirmar. Escape ou Voltar no Android cancela o editor. A edição interrompe movimentos e não envia comandos PTZ ao arrastar. O botão de tracking continua central e depende do suporte da câmera. O ajuste de posição no desktop é da aba Live; a aba Controles tradicional mantém sua organização. O tamanho do bloco OBS é automático.

As preferências do desktop ficam no perfil local do WebView/navegador; no Android, nas preferências privadas do app. A atualização do APK mantém a mesma assinatura e identificador. Não é necessário ter uma câmera conectada para ajustar o layout.


### Aparência azul e grafite

Tema claro e escuro, ícone com círculo simples e controles com relevo suave. A troca de tema fica no cabeçalho do desktop, no menu do dock OBS e nas configurações do Android. O preview permanece vazio sem fonte de vídeo. Todas as opções de conexão, foco, presets, tracking e edição de joysticks continuam disponíveis. A fonte Urbanist está incorporada para funcionar sem internet; licença OFL incluída.


## Celular controlando a câmera do computador

1. No PTZ Vision do PC ou nas configurações do dock OBS Web, selecione a câmera USB, USB–serial ou IP e verifique seus eixos disponíveis.
2. Em Configurações → Controle pelo celular, ative o acesso. A porta padrão é 8759. A interface mostra os IPs locais e uma chave de conexão.
3. No Android 1.4.0 ou mais recente, selecione “Conectar ao computador · USB / OBS”. Informe IP, porta e chave do PC. Chave vazia mantém a salva para o mesmo PC e porta.
4. Use pan/tilt, zoom, foco, tracking e presets conforme o suporte do driver/câmera. Os presets desse modo ficam no computador.

O computador precisa permanecer ligado, com o serviço PTZ Vision aberto, na mesma rede local. O OBS usa o mesmo serviço; não exige uma versão específica de OBS nem obs-websocket. Uma câmera USB fixa sem motores PTZ não ganha movimento por software. O preview USB continua no OBS: esta conexão transporta comandos, sem transmitir a saída de vídeo do OBS ao celular.

Se a rede bloquear o acesso, permita o executável node.exe da instalação do PTZ Vision na rede privada do Firewall do Windows e confira se o Wi-Fi isola os dispositivos. Não é necessário abrir portas no roteador. O modo fica desligado até ser ativado pelo usuário do PC. Desativar ou trocar a chave interrompe o movimento e revoga a chave anterior. A chave fica protegida por DPAPI no Windows e pelo Android Keystore no aplicativo; cada requisição usa HMAC-SHA256 com horário e nonce para rejeitar comandos forjados ou repetidos. Use redes privadas confiáveis: a autenticação não cifra as respostas de estado da câmera.


Atualizações: a opção “Verificar atualizações ao iniciar” fica em Configurações e começa desativada, preparada para quando o repositório GitHub estiver público. “Verificar agora” consulta manualmente a release estável. Desktop e OBS comparam a versão Windows; Android usa sua própria versão, informada nos metadados da release. Rede indisponível, repositório privado e limites da API não interrompem controles ou preview. Nenhum download ou instalação ocorre sem ação do usuário.


## Correções Windows 1.9.8
Preview desktop até 1920×1080/20 fps com JPEG de maior qualidade. Tracking Runpu compatível é consultado automaticamente e só fica disponível com resposta válida da câmera, usando também as credenciais do preview para o mesmo IP. A detecção não ativa o tracking sozinha. O código Android inclui buffer menor e detecção automática; o APK publicado permanece 1.7.4 até recompilação e assinatura.


## Windows 1.9.9 — layouts e touchscreen
Controladora responsiva, ajustes de altura e largura dos blocos, alvos de toque e preview com opções em um único ícone. O código Android inclui personalização da Controladora por orientação, ordem, largura dos blocos, tamanho dos joysticks e altura do preview. O APK Android continua 1.7.4 enquanto a chave original de assinatura não estiver disponível. Testes visuais e de toque: `node tests/responsive-ui.cjs` com Playwright instalado e Chrome (ou `PTZ_CHROME`).

## Windows 1.9.10 — magnetismo e encaixe da Controladora
Magnetismo de pan/tilt em Configurações: desligado, leve, médio (padrão) e forte. Pequenos desvios transversais são ignorados; um deslocamento maior libera diagonais, com histerese para evitar oscilações. Mouse e toque compartilham a mesma lógica em Controles, Live, Controladora e OBS. Zoom e teclado mantêm seus comandos originais.
Padrão da Controladora: Tracking/Zoom à esquerda, Preview/Presets/Foco no centro e Pan/Tilt à direita. A migração reorganiza layouts legados; personalizações posteriores são mantidas. Em tela cheia, alturas mínimas personalizadas não forçam blocos além da área disponível. O código Android inclui magnetismo e os blocos Foco/Tracking separados; o APK permanece 1.7.4 até assinatura com a chave original.

## Windows 1.9.11 — computador controlando outro computador
No PC ligado à câmera, selecione a câmera USB, serial ou IP e ative Configurações → Acesso por celular ou outro computador. No PC controlador, selecione Outro computador · PTZ Vision e informe o IPv4 privado do destino, porta (normalmente 8759) e chave de 64 caracteres. Salve a conexão; chave vazia mantém a salva para o mesmo IP/porta. Ambos precisam estar na mesma rede privada e com o serviço aberto. Configure o firewall privado do PC de destino se necessário.
Controles, Live, Controladora e OBS encaminham pan/tilt, zoom, parada, foco, tracking e presets conforme as capacidades da câmera do PC de destino. Presets ficam no destino. A chave é criptografada com DPAPI e não entra nos perfis da interface. O destino valida assinatura HMAC, horário e nonce. Conexões encadeadas entre PCs não são aceitas. O vídeo é configurado separadamente por URL de rede na aba Live; esta conexão transporta comandos.

### Windows 1.9.12
A chave do outro computador é descriptografada uma vez por conexão e mantida apenas na memória do serviço; os comandos seguintes não iniciam um processo de descriptografia, reduzindo a latência. O arquivo de credenciais continua criptografado com DPAPI.

## Windows 1.9.13 — descoberta e pareamento sem copiar chave
No PC que controla a câmera, ative o acesso remoto e clique em Permitir pareamento. No PC controlador, selecione Outro computador · PTZ Vision: a busca lista computadores com acesso ativo na mesma rede privada. Escolha um PC e clique em Conectar. Compare o código curto mostrado nos dois PCs e autorize no destino. O aplicativo guarda automaticamente a credencial criptografada, salva a conexão e não exibe nem copia a chave para o formulário. PCs já pareados reconectam sem um novo código; trocar a chave no destino revoga o acesso antigo.
A descoberta usa UDP e identifica o nome, IP e porta dos computadores; não autoriza controle por si só. Cancelar ou expirar o pareamento impede a conclusão da sessão. Configurações avançadas mantêm a conexão manual como alternativa. O firewall privado e o isolamento do Wi-Fi podem impedir a descoberta.

### Windows 1.9.14 — magnetismo discreto
Removidos os destaques de borda e linhas do encaixe magnético. O comportamento e a intensidade configurável continuam funcionando. O mesmo ajuste está nos fontes Android; o APK continua dependendo da assinatura original para atualização.

## Windows 1.9.15 — câmeras PTZ USB e preview
A aba Configurações atualiza a lista de câmeras PTZ USB: o driver UVC precisa confirmar Pan/Tilt, ou a câmera precisa responder às consultas de posição VISCA USB–serial. Webcams comuns, interfaces apenas de foco, hubs e adaptadores sem câmera confirmada não são listados. A consulta serial percorre os bauds e endereços VISCA já suportados, em segundo plano, sem comandos de movimento. Ela pode levar algum tempo por porta; Atualizar reinicia buscas sem confirmação. A marca não é usada como critério. Drivers proprietários ou que não expõem os controles padrão não permitem confirmação universal.
O preview acompanha automaticamente a câmera UVC selecionada. Vídeo e serial associados ao mesmo ContainerId pelo Windows são ligados ao salvar a conexão. Na aba Live, Origem do preview permite escolher outra câmera PTZ USB, URL de rede ou Câmera virtual do OBS. Não há escolha automática de webcam. Se o vídeo e o controle não puderem ser associados com segurança, configure a origem manualmente. Captura exclusiva por outro programa pode exigir a Câmera virtual do OBS.
Os pacotes da release incluem o instalador desktop, o instalador OBS nativo e o OBS Web.

### 1.9.16

Os joysticks refletem visualmente os movimentos nos dispositivos conectados ao mesmo PC, sem reenviar comandos. O controle local tem prioridade; parada ou perda de comunicação centraliza os controles. Novo APK 1.9.16: com.ptzvision.android.next (PTZ Vision Novo), assinado para instalação ao lado da versão antiga. As próximas versões desse pacote usam a mesma chave.
