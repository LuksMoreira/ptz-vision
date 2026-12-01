const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const dgram = require('node:dgram');
const {randomBytes,createHmac,timingSafeEqual,createHash,createPublicKey,publicEncrypt,constants} = require('node:crypto');
const {secret} = require('./live.cjs');

function privateAddress(ip) {
  if (ip?.startsWith('::ffff:')) ip=ip.slice(7);
  const a=String(ip).split('.').map(Number);
  return a.length===4&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&
    (a[0]===10||a[0]===127||(a[0]===192&&a[1]===168)||(a[0]===172&&a[1]>=16&&a[1]<=31));
}
const allowedGet=new Set(['/motion','/status','/settings','/presets','/live/frame']);
const allowedPost=new Set(['/joystick','/stop','/release','/move','/focus','/tracking','/presets','/presets/recall','/presets/delete','/live/start']);
function signature(key,method,url,time,nonce) {
  return createHmac('sha256',key).update(`${method}\n${url}\n${time}\n${nonce}`).digest('hex');
}

class RemoteControl {
  constructor(directory,localPort,remotePort=8759) {
    this.file=path.join(directory,'remote.json');this.localPort=localPort;this.port=remotePort;
    this.key='';this.enabled=false;this.server=null;this.error='';this.nonces=new Map();this.pending=0;
    this.discovery=null;this.pairUntil=0;this.pairs=new Map();
  }
  async load() {
    try {
      const data=JSON.parse(await fs.readFile(this.file,'utf8'));
      if(data.secret)this.key=await secret(data.secret,true);
      if(!/^[a-f0-9]{64}$/.test(this.key))this.key='';
      if(data.enabled===true&&this.key)await this.start();
    } catch(e) {if(e.code!=='ENOENT')this.error='Não foi possível iniciar o acesso remoto. Ative novamente no painel.';}
  }
  public() {
    const addresses=Object.values(os.networkInterfaces()).flat().filter(i=>i.family==='IPv4'&&!i.internal&&privateAddress(i.address)).map(i=>i.address);
    return {enabled:this.enabled,port:this.port,addresses:[...new Set(addresses)],key:this.key,error:this.error};
  }
  async save(enabled) {
    await fs.mkdir(path.dirname(this.file),{recursive:true});
    const value={enabled,secret:await secret(this.key)};
    const temp=this.file+'.'+process.pid+'.tmp';
    await fs.writeFile(temp,JSON.stringify(value),{mode:0o600});await fs.rename(temp,this.file);
  }
  async configure(enabled,rotate=false) {
    if(rotate||!this.key)this.key=randomBytes(32).toString('hex');
    this.nonces.clear();this.pairs.clear();this.pairUntil=0;this.error='';
    if(enabled)await this.start();else this.close();
    try{await this.save(enabled);}catch(e){this.close();throw e;}
    return this.public();
  }
  close(){
    this.enabled=false;
    if(this.server){this.server.close();this.server.closeAllConnections();this.server=null;}
    if(this.discovery){this.discovery.close();this.discovery=null;}
    this.nonces.clear();this.pairs.clear();this.pairUntil=0;
  }
  async start() {
    if(this.server){this.enabled=true;return;}
    const server=http.createServer((req,res)=>this.handle(req,res));
    server.headersTimeout=5000;server.requestTimeout=8000;server.maxHeadersCount=24;
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(this.port,'0.0.0.0',()=>{server.removeListener('error',reject);resolve();});});
    server.on('error',e=>{this.error=e.code==='EADDRINUSE'?'A porta de acesso remoto está ocupada.':'Falha no acesso remoto.';});
    this.server=server;this.enabled=true;
    const discovery=dgram.createSocket('udp4');
    this.discovery=discovery;
    discovery.on('error',()=>{
      if(this.discovery===discovery){this.discovery=null;try{discovery.close();}catch{}}
    });
    discovery.on('message',(message,sender)=>{
      if(!this.enabled||!privateAddress(sender.address)||message.toString()!=='PTZVISION-PC/1')return;
      const response=Buffer.from(JSON.stringify({service:'PTZVISION-PC/1',name:os.hostname().slice(0,80),port:this.port}));
      discovery.send(response,sender.port,sender.address,()=>{});
    });
    discovery.bind(this.port,'0.0.0.0');
  }
  pairingState() {
    const now=Date.now();
    for(const [id,pair] of this.pairs)if(pair.expires<=now)this.pairs.delete(id);
    return {open:this.pairUntil>now,requests:[...this.pairs.values()].filter(pair=>!pair.approved).map(({id,code})=>({id,code}))};
  }
  openPairing() {
    if(!this.enabled)throw new Error('Ative o acesso remoto antes de parear.');
    this.pairs.clear();this.pairUntil=Date.now()+120000;
    return this.pairingState();
  }
  approvePair(id) {
    if(!this.pairingState().open)throw new Error('A janela de pareamento expirou.');
    const pair=this.pairs.get(id);
    if(!pair||pair.approved)throw new Error('Solicitação de pareamento indisponível.');
    pair.approved=publicEncrypt({key:pair.key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(this.key)).toString('base64');
    this.pairUntil=0;
    for(const other of this.pairs.keys())if(other!==id)this.pairs.delete(other);
    return this.pairingState();
  }
  pairRequest(req,url,answer) {
    const state=this.pairingState();
    const id=url.searchParams.get('id');
    if(!/^[a-f0-9]{32}$/.test(id||''))return answer(400,{error:'Solicitação de pareamento inválida.'});
    const existing=this.pairs.get(id),address=req.socket.remoteAddress;
    if(req.method==='GET'&&url.pathname==='/pair/status'){
      if(!existing||existing.address!==address)return answer(404,{error:'Solicitação expirada. Busque o computador novamente.'});
      return answer(200,existing.approved?{state:'approved',encrypted:existing.approved}:{state:'pending'});
    }
    if(req.method!=='POST'||url.pathname!=='/pair/start')return answer(404,{error:'Recurso indisponível.'});
    if(!state.open)return answer(403,{error:'No PC, abra Configurações e clique em Permitir pareamento.'});
    if(existing||this.pairs.size>=12)return answer(429,{error:'Há solicitações pendentes. Abra o pareamento novamente no PC.'});
    const encoded=url.searchParams.get('public');
    if(!/^[A-Za-z0-9_-]{340,450}$/.test(encoded||''))return answer(400,{error:'Chave de pareamento inválida.'});
    try{
      const key=createPublicKey({key:Buffer.from(encoded,'base64url'),format:'der',type:'spki'});
      if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength!==2048)throw new Error();
      const code=String(createHash('sha256').update(id+':'+encoded).digest().readUInt32BE()%1000000).padStart(6,'0');
      this.pairs.set(id,{id,code,key,address,expires:this.pairUntil,approved:null});
      return answer(200,{state:'pending'});
    }catch{return answer(400,{error:'Chave de pareamento inválida.'});}
  }
  handle(req,res) {
    const answer=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
    if(!this.enabled||!privateAddress(req.socket.remoteAddress)||req.headers.origin||req.headers['sec-fetch-site'])return answer(403,{error:'Acesso reservado ao aplicativo pareado na rede local.'});
    if(!req.url.startsWith('/')||req.url.startsWith('//')||req.url.length>4096||req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0)return answer(400,{error:'Comando inválido.'});
    let url;try{url=new URL(req.url,'http://localhost');}catch{return answer(400,{});}
    if(url.pathname.startsWith('/pair/'))return this.pairRequest(req,url,answer);
    const list=req.method==='GET'?allowedGet:req.method==='POST'?allowedPost:null;
    if(!list?.has(url.pathname))return answer(404,{error:'Recurso indisponível no controle remoto.'});
    const time=req.headers['x-ptz-time'],nonce=req.headers['x-ptz-nonce'],sig=req.headers['x-ptz-signature'];
    if(!/^\d{13}$/.test(time||'')||Math.abs(Date.now()-Number(time))>30000||!/^[a-f0-9]{32}$/.test(nonce||'')||!/^[a-f0-9]{64}$/.test(sig||''))return answer(401,{error:'Confira a chave e o horário automático do dispositivo.'});
    const expected=signature(this.key,req.method,req.url,time,nonce);
    if(!timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(expected,'hex')))return answer(401,{error:'Chave de conexão incorreta.'});
    for(const [n,t] of this.nonces)if(Date.now()-t>30000)this.nonces.delete(n);
    if(this.nonces.has(nonce))return answer(401,{error:'Comando repetido.'});
    if(this.pending>=16||this.nonces.size>=5000)return answer(429,{error:'Aguarde antes de enviar mais comandos.'});
    this.nonces.set(nonce,Date.now());this.pending++;
    const local=http.request({host:'127.0.0.1',port:this.localPort,path:req.url,method:req.method,
      headers:{'X-PTZ-Relayed':'1',Host:`127.0.0.1:${this.localPort}`,Origin:`http://127.0.0.1:${this.localPort}`},timeout:7000},response=>{
      let body='';response.setEncoding('utf8');response.on('data',chunk=>{body+=chunk;if(body.length>1048576)local.destroy(new Error('Resposta muito grande.'));});
      response.on('end',()=>{if(!res.writableEnded){try{answer(response.statusCode,JSON.parse(body));}catch{answer(502,{error:'Resposta inválida do computador.'});}}});
    });
    local.on('timeout',()=>local.destroy(new Error('Tempo excedido.')));
    local.on('error',()=>{if(!res.writableEnded)answer(502,{error:'O controle da câmera no computador não respondeu.'});});
    local.once('close',()=>this.pending--);local.end();
  }
}
module.exports={RemoteControl,privateAddress,signature};
