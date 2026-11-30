const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');

const SCHEMES = ['rtsp:', 'rtsps:', 'http:', 'https:', 'rtmp:', 'rtmps:', 'srt:'];

function validateSource(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (text.length > 2048 || /[\r\n\0]/.test(text)) throw new Error('Endereço de vídeo inválido.');
  let url;
  try { url = new URL(text); } catch { throw new Error('Informe uma URL de vídeo completa.'); }
  if (!SCHEMES.includes(url.protocol) || !url.hostname || url.hash)
    throw new Error('Use RTSP, RTSPS, HTTP(S), RTMP(S) ou SRT.');
  if (url.username || url.password) throw new Error('Informe usuário e senha nos campos próprios, sem credenciais na URL.');
  return url.href;
}

function secret(value, decrypt = false) {
  if (!value) return Promise.resolve('');
  if (process.platform !== 'win32') return Promise.reject(new Error('O armazenamento protegido de senha requer Windows.'));
  const code = `Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());$r=[Security.Cryptography.ProtectedData]::${decrypt ? 'Unprotect' : 'Protect'}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Out.Write([Convert]::ToBase64String($r))`;
  const input = decrypt ? value : Buffer.from(value, 'utf8').toString('base64');
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',code], {windowsHide:true, stdio:['pipe','pipe','ignore']});
    let output = '';
    const timer = setTimeout(() => child.kill(), 6000);
    child.stdout.on('data', chunk => { output += chunk; });
    child.on('error', () => { clearTimeout(timer); reject(new Error('Não foi possível proteger a senha no Windows.')); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0 || !output.trim()) return reject(new Error('Não foi possível acessar a senha protegida deste usuário do Windows.'));
      resolve(decrypt ? Buffer.from(output.trim(),'base64').toString('utf8') : output.trim());
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

class LiveProfile {
  constructor(directory) { this.file = path.join(directory,'preview.json'); this.value = {url:'',username:'',secret:'',transport:'tcp',usbDevice:''}; }
  async load() {
    try {
      const saved = JSON.parse(await fs.promises.readFile(this.file,'utf8'));
      this.value = {url:validateSource(saved.url),username:String(saved.username || '').slice(0,128),secret:String(saved.secret || ''),transport:saved.transport === 'udp' ? 'udp' : 'tcp',usbDevice:typeof saved.usbDevice==='string'?saved.usbDevice:''};
    } catch (error) { if (error.code !== 'ENOENT') throw new Error('Não foi possível ler a configuração do preview.'); }
    return this.public();
  }
  public() { const {url,username,transport,usbDevice} = this.value; return {url,username,transport,usbDevice,hasPassword:!!this.value.secret}; }
  async save(input) {
    const url = validateSource(input.url), username = String(input.username || '');
    if (username.length > 128 || /[\r\n\0]/.test(username) || typeof input.password !== 'string' || input.password.length > 512)
      throw new Error('Usuário ou senha inválidos.');
    const sameHost = url && this.value.url ? new URL(url).hostname === new URL(this.value.url).hostname : url === this.value.url;
    let encrypted = sameHost && username === this.value.username ? this.value.secret : '';
    if (input.password) encrypted = await secret(input.password);
    if (input.clearPassword === true) encrypted = '';
    const usbDevice=input.usbDevice===undefined?(this.value.usbDevice||''):input.usbDevice;
    if(typeof usbDevice!=='string'||usbDevice.length>2048||/[\r\n\0]/.test(usbDevice))throw new Error('Dispositivo de vídeo inválido.');
    const next = {url,username,secret:encrypted,transport:input.transport === 'udp' ? 'udp' : 'tcp',usbDevice};
    await fs.promises.mkdir(path.dirname(this.file),{recursive:true});
    const temp = this.file+'.'+process.pid+'.tmp';
    await fs.promises.writeFile(temp,JSON.stringify(next)+'\n',{mode:0o600});
    await fs.promises.rename(temp,this.file);
    this.value = next;
    return this.public();
  }
  async source(resolveOnvif, cameraHost) {
    let value = this.value.url;
    if (!value) {
      const discovered = new URL(await resolveOnvif());
      if (discovered.hostname !== cameraHost) throw new Error('ONVIF anunciou outro endereço de vídeo. Informe a URL manualmente.');
      discovered.username='';discovered.password='';value=validateSource(discovered.href);
    }
    const url = new URL(value);
    let username = this.value.username, password = this.value.secret ? await secret(this.value.secret,true) : '';
    if (!username) {
      const login = process.env.PTZ_RTSP_LOGIN || (url.hostname === cameraHost ? process.env.PTZ_ONVIF_LOGIN || process.env.PTZ_LOGIN : '') || '';
      const separator = login.indexOf(':');
      username = separator < 0 ? login : login.slice(0,separator);
      password = separator < 0 ? '' : login.slice(separator+1);
    }
    if (username) { url.username=username;url.password=password; }
    return {url:url.href,transport:this.value.transport};
  }
}

class JpegFrames {
  constructor(onFrame) { this.buffer=Buffer.alloc(0);this.onFrame=onFrame; }
  push(chunk) {
    this.buffer=Buffer.concat([this.buffer,chunk]);
    if(this.buffer.length > 8*1024*1024) throw new Error('Frame de vídeo muito grande.');
    for(;;) {
      const start=this.buffer.indexOf(Buffer.from([255,216]));
      if(start < 0){this.buffer=this.buffer.subarray(Math.max(0,this.buffer.length-1));return;}
      const end=this.buffer.indexOf(Buffer.from([255,217]),start+2);
      if(end < 0){if(start)this.buffer=this.buffer.subarray(start);return;}
      this.onFrame(this.buffer.subarray(start,end+2));this.buffer=this.buffer.subarray(end+2);
    }
  }
}

class LivePreview {
  constructor(options={}) {
    this.executable=options.executable || process.env.PTZ_FFMPEG || path.join(__dirname,'ffmpeg.exe');
    this.clients=new Set();this.process=null;this.session=null;this.sourceKey=null;
    this.frame=null;this.lastFrameAt=0;this.state='idle';this.failure=null;this.timer=null;this.idle=null;this.demo=false;this.mobileLastSeen=0;
  }
  status() { return {state:this.state,failure:this.failure,demo:this.demo,lastFrameAge:this.lastFrameAt ? Date.now()-this.lastFrameAt : null}; }
  scheduleIdle(timeout) {
    clearTimeout(this.idle);
    this.idle=setTimeout(()=>{if(!this.clients.size)this.stop();},timeout);
    this.idle.unref();
  }
  mobileFrame(session) {
    if (!this.process || session!==this.session || this.demo) return {state:'error',failure:this.failure||'A sessão de vídeo terminou. Reconecte o preview.'};
    this.mobileLastSeen=Date.now();
    this.scheduleIdle(20000);
    if (this.encodedFrame !== this.frame) {
      this.encodedFrame = this.frame;
      this.encodedJpeg = this.frame && this.frame.length<=700000 ? this.frame.toString('base64') : null;
    }
    return {...this.status(),frameId:this.lastFrameAt,jpeg:this.encodedJpeg};
  }
  start(source) {
    if(this.process && this.sourceKey === JSON.stringify(source)) return this.session;
    if(!fs.existsSync(this.executable)) throw new Error('Componente de vídeo não encontrado. Instale o pacote atualizado com FFmpeg.');
    this.stop();this.state='loading';this.failure=null;this.session=randomUUID();this.sourceKey=JSON.stringify(source);
    this.demo=source.demo===true;
    const args=['-hide_banner','-loglevel','error','-nostdin'];
    if(this.demo)args.push('-re','-f','lavfi','-i','testsrc2=size=1280x720:rate=20');
    else if(source.captureDevice)args.push('-f','dshow','-rtbufsize','32M','-i','video='+source.captureDevice);
    else if(source.obsVirtualCamera===true)args.push('-f','dshow','-i','video=OBS Virtual Camera');
    else {
      const protocol=new URL(source.url).protocol;
      if(protocol === 'rtsp:' || protocol === 'rtsps:')args.push('-rtsp_transport',source.transport,'-timeout','5000000','-fflags','nobuffer','-flags','low_delay');
      else args.push('-rw_timeout','5000000');
      args.push('-protocol_whitelist','rtsp,rtsps,rtp,tcp,udp,http,https,tls,crypto,rtmp,rtmps,srt','-i',source.url);
    }
    args.push('-map','0:v:0','-an','-sn','-dn','-vf',"fps=20,scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v','mjpeg','-q:v','3','-threads','2','-f','image2pipe','pipe:1');
    const child=spawn(this.executable,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});
    this.process=child;const began=Date.now();
    const parser=new JpegFrames(frame=>{
      if(this.process !== child)return;
      this.frame=frame;this.lastFrameAt=Date.now();this.state='live';
      for(const client of this.clients)this.write(client,frame);
    });
    child.stdout.on('data',chunk=>{try{parser.push(chunk);}catch{this.fail('O stream retornou um frame inválido.',child);}});
    // Camera URLs and credentials can appear on stderr; never log or return it.
    child.stderr.on('data',()=>{});
    child.on('error',()=>this.fail('Não foi possível iniciar o componente de vídeo.',child));
    child.on('exit',()=>this.fail(source.captureDevice?'Captura USB indisponível. Confira a conexão ou se outro aplicativo está usando a câmera; no OBS, tente a Câmera virtual.':'Vídeo desconectado. Confira URL, credenciais, protocolo e rede; depois reconecte.',child));
    this.timer=setInterval(()=>{
      if(Date.now()-(this.lastFrameAt || began)>12000)this.fail('Sem imagem há 12 segundos. Confira a câmera e reconecte o vídeo.',child);
    },1000);this.timer.unref();
    this.scheduleIdle(15000);
    return this.session;
  }
  attach(session,res) {
    if(!this.process || session !== this.session)return false;
    clearTimeout(this.idle);this.idle=null;
    res.writeHead(200,{'Content-Type':'multipart/x-mixed-replace; boundary=ptzframe','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Connection':'close'});
    this.clients.add(res);if(this.frame)this.write(res,this.frame);
    res.on('close',()=>{
      this.clients.delete(res);
      if(!this.clients.size)this.scheduleIdle(Date.now()-this.mobileLastSeen<20000 ? 20000 : 2000);
    });
    return true;
  }
  write(client,frame) {
    if(client.destroyed)return;
    if(client.writableNeedDrain || client.writableLength > 256*1024)return;
    client.write(`--ptzframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`);
    client.write(frame);client.write('\r\n');
  }
  fail(message,child) {
    if(this.process !== child)return;
    this.stop();this.state='error';this.failure=message;
  }
  stop() {
    clearInterval(this.timer);clearTimeout(this.idle);this.timer=this.idle=null;
    const child=this.process;this.process=null;if(child)child.kill();
    for(const client of this.clients)client.end();this.clients.clear();
    this.session=null;this.sourceKey=null;this.frame=null;this.encodedFrame=null;this.encodedJpeg=null;this.lastFrameAt=0;this.state='idle';this.failure=null;this.demo=false;this.mobileLastSeen=0;
  }
}

module.exports={validateSource,secret,LiveProfile,JpegFrames,LivePreview};
