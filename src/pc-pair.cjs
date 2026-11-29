const dgram=require('node:dgram'),os=require('node:os'),http=require('node:http');
const {randomBytes,generateKeyPair,createHash,privateDecrypt,constants}=require('node:crypto');
const {promisify}=require('node:util');
const {validTarget}=require('./pc-client.cjs');
const {privateAddress}=require('./remote.cjs');
async function discoverComputers(options={}){
 const ports=[...new Set([8759,...(options.ports||[])])].filter(p=>Number.isInteger(p)&&p>0&&p<=65535).slice(0,2);
 const own=new Set(['127.0.0.1']),broadcasts=new Set(options.addresses||['255.255.255.255']),found=new Map();
 for(const entry of Object.values(os.networkInterfaces()).flat())if(entry.family==='IPv4'){
  own.add(entry.address);if(entry.internal||!privateAddress(entry.address))continue;
  const ip=entry.address.split('.').map(Number),mask=entry.netmask.split('.').map(Number);
  if(!options.addresses&&mask.length===4)broadcasts.add(ip.map((n,i)=>n|(~mask[i]&255)).join('.'));
 }
 return new Promise((resolve,reject)=>{const socket=dgram.createSocket('udp4');let timer,done=false;
  const finish=error=>{if(done)return;done=true;clearTimeout(timer);try{socket.close();}catch{}error?reject(Error('Não foi possível buscar computadores na rede.')):resolve({computers:[...found.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.host.localeCompare(b.host))});};
  socket.on('error',finish);socket.on('message',(message,sender)=>{if(message.length>1024||!privateAddress(sender.address)||(!options.includeSelf&&own.has(sender.address)))return;
   try{const data=JSON.parse(message);if(data.service!=='PTZVISION-PC/1'||!Number.isInteger(data.port)||data.port!==sender.port||data.port<1||data.port>65535||found.size>=48)return;
    found.set(sender.address+':'+data.port,{host:sender.address,port:data.port,name:String(data.name||'PTZ Vision').slice(0,80)});
   }catch{}
  });socket.bind(0,'0.0.0.0',()=>{socket.setBroadcast(true);for(const address of broadcasts)for(const port of ports)socket.send('PTZVISION-PC/1',port,address,()=>{});timer=setTimeout(()=>finish(),options.timeout||1900);});
 });
}
function exchange(target,url,post){return new Promise((resolve,reject)=>{const req=http.request({hostname:target.host,port:target.port,path:url,method:post?'POST':'GET',timeout:7000,headers:{Accept:'application/json'}},res=>{let body='';res.setEncoding('utf8');res.on('data',c=>{body+=c;if(body.length>32768)req.destroy();});res.on('end',()=>{if(res.statusCode!==200)return reject(Error('No computador de destino, ative o acesso remoto e clique em Permitir pareamento.'));try{resolve(JSON.parse(body));}catch{reject(Error('Resposta de pareamento inválida.'));}});});req.on('timeout',()=>req.destroy());req.on('error',()=>reject(Error('O computador não respondeu ao pareamento. Confira a rede e o acesso remoto.')));req.end();});}
class PcPair{
 constructor(client){this.client=client;this.session=null;}
 cancel(){clearTimeout(this.session?.timer);this.session=null;return {state:'cancelled'};}
 async start(target){if(!validTarget(target))throw Error('Selecione um computador da rede local.');this.cancel();
  const session={id:randomBytes(16).toString('hex'),target,expires:Date.now()+120000};this.session=session;session.timer=setTimeout(()=>{if(this.session===session)this.cancel();},120000);session.timer.unref();
  try{await this.client.configure(target,'');if(this.session!==session)throw Error('Pareamento cancelado.');this.cancel();return {state:'approved',host:target.host,port:target.port};}catch(error){if(this.session!==session)throw error;}
  const keys=await promisify(generateKeyPair)('rsa',{modulusLength:2048});if(this.session!==session)throw Error('Pareamento cancelado.');
  session.privateKey=keys.privateKey;const encoded=keys.publicKey.export({type:'spki',format:'der'}).toString('base64url');
  session.code=String(createHash('sha256').update(session.id+':'+encoded).digest().readUInt32BE()%1000000).padStart(6,'0');
  await exchange(target,'/pair/start?id='+session.id+'&public='+encoded,true);if(this.session!==session)throw Error('Pareamento cancelado.');
  return {id:session.id,code:session.code,state:'pending'};
 }
 async poll(id){const session=this.session;if(!session||session.id!==id||Date.now()>session.expires){this.cancel();throw Error('Pareamento expirado. Busque o computador novamente.');}
  if(session.pending)return session.pending;
  session.pending=(async()=>{const data=await exchange(session.target,'/pair/status?id='+session.id,false);if(this.session!==session)throw Error('Pareamento cancelado.');
   if(data.state!=='approved')return {state:'pending',code:session.code};
   const key=privateDecrypt({key:session.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(data.encrypted,'base64')).toString('utf8');
   if(!/^[a-f0-9]{64}$/.test(key))throw Error('Pareamento inválido.');await this.client.configure(session.target,key);
   if(this.session!==session)throw Error('Pareamento cancelado.');this.cancel();return {state:'approved',host:session.target.host,port:session.target.port};
  })();try{return await session.pending;}finally{session.pending=null;}
 }
}
module.exports={discoverComputers,PcPair};
