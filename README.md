# PTZ Vision

Painel local para câmeras PTZ Runpu. Controle pan, tilt, zoom, foco automático e manual, rastreamento nativo e presets de posição.

## Instalação

Baixe os pacotes Windows x64 em [Releases](https://github.com/LuksMoreira/ptz-vision/releases).

- **Plugin para OBS Studio 32.2.2**. Extraia o ZIP, execute `Instalar-PTZ-Vision.cmd`, reinicie o OBS e abra **Painéis → PTZ Vision**. O OBS precisa ter o componente Navegador.
- **Aplicativo independente**. Extraia o ZIP e abra `Abrir-PTZ-Vision.cmd`. O painel é servido em `http://127.0.0.1:8758`.

Em **Configurações**, informe o IPv4 da câmera. Para habilitar o rastreamento, configure a variável de ambiente de usuário `PTZ_LOGIN` no Windows no formato `usuário:senha` e reinicie o aplicativo ou o OBS. Caso o processo ainda esteja usando o ambiente antigo, encerre a sessão do Windows e entre novamente.

O app e o plugin compartilham a configuração em `%LOCALAPPDATA%\RunpuPTZ\config.json`. Os presets guardam pan, tilt e zoom no computador, por IP.

## Código e empacotamento

- `src/` contém a interface e o serviço local em Node.js.
- `plugin/` contém a integração C++ com o OBS e a DLL Windows x64 da versão testada.
- `installer/` contém os inicializadores e o instalador.
- `scripts/empacotar.ps1` gera os dois ZIPs no Windows, inclui o runtime Node.js e verifica seu SHA-256. Para usar um runtime já baixado, passe `-Runtime <caminho para node.exe>`.

Para recompilar a DLL, configure o projeto CMake em `plugin/` com MSVC x64, o SDK do OBS Studio 32.2.2, Qt 6.11 e `OBS_BROWSER_SOURCE` apontando para o código de obs-browser indicado no CMakeLists.
