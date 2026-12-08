const https=require('node:https');
const fs=require('node:fs/promises');
const path=require('node:path');
const REPOSITORY='LuksMoreira/ptz-vision';
function newer(candidate,current){
  const parse=s=>/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(s));
  const a=parse(candidate),b=parse(current);if(!a||!b)return false;
  if([...a.slice(1),...b.slice(1)].some(n=>!Number.isSafeInteger(Number(n))))return false;
  for(let i=1;i<=3;i++){const x=Number(a[i]),y=Number(b[i]);if(x!==y)return x>y;}return false;
}
function releaseInfo(release,current,platform='windows'){
  if(!release||release.draft||release.prerelease)return {available:false};
  const match=/<!-- ptz-vision-update ([^\r\n]+) -->/.exec(release.body||'');
  let versions;try{versions=match?JSON.parse(match[1]):null;}catch{return {available:false};}
  const version=versions?.[platform]||(platform==='windows'?String(release.tag_name||'').replace(/^v/,''):'');
  const tag=String(release.tag_name||'');if(!/^v\d+\.\d+\.\d+$/.test(tag)||!/^\d+\.\d+\.\d+$/.test(version))return {available:false};
  const names=platform==='android'?['PTZ-Vision-Android.apk']:['PTZ-Vision-Setup-Windows-x64.exe','PTZ-Vision-Desktop-Setup-Windows-x64.exe'];
  const asset=names.find(name=>release.assets?.some(a=>a.name===name));
  if(!asset)return {available:false};
  return {available:newer(version,current),latest:version,url:`https://github.com/${REPOSITORY}/releases/download/${tag}/${asset}`};
}
function latest(){return new Promise((resolve,reject)=>{
  const req=https.get(`https://api.github.com/repos/${REPOSITORY}/releases/latest`,{headers:{Accept:'application/vnd.github+json','User-Agent':'PTZ-Vision-Updater','X-GitHub-Api-Version':'2022-11-28'}},res=>{
    let body='';res.setEncoding('utf8');res.on('data',chunk=>{body+=chunk;if(Buffer.byteLength(body)>1048576)req.destroy(new Error('Não foi possível verificar atualizações.'));});
    res.on('error',reject);res.on('end',()=>{if(res.statusCode!==200){const e=new Error(res.statusCode===404?'Atualizações indisponíveis no momento. Tente novamente mais tarde.':res.statusCode===403||res.statusCode===429?'Aguarde alguns minutos antes de verificar novamente.':'Não foi possível verificar atualizações.');reject(e);return;}try{resolve(JSON.parse(body));}catch{reject(new Error('Não foi possível verificar atualizações.'));}});
  });const timer=setTimeout(()=>req.destroy(new Error('Não foi possível verificar atualizações. Confira sua conexão.')),5000);req.once('close',()=>clearTimeout(timer));req.on('error',reject);
});}
const CHECK_INTERVAL=6*60*60*1000;
class Updates{
  constructor(directory,current,fetchLatest=latest,{intervalMs=CHECK_INTERVAL,now=Date.now}={}){this.file=path.join(directory,'updates.json');this.current=current;this.fetchLatest=fetchLatest;this.intervalMs=intervalMs;this.now=now;this.enabled=true;this.pending=null;this.lastAttempt=null;this.timer=null;this.state={available:false,message:'Verificação automática ativada.'};}
  async load(){let stored;try{stored=JSON.parse(await fs.readFile(this.file,'utf8'));}catch{}
    this.enabled=stored?.policyVersion===2?stored.enabled!==false:true;
    if(stored?.policyVersion!==2){try{await this.configure(this.enabled);}catch{}}
    this.state.message=this.enabled?'Verificação automática ativada.':'Verificação automática desativada.';
    if(this.enabled)this.check();
    this.timer=setInterval(()=>{this.checkDue();},Math.min(this.intervalMs,60000));this.timer.unref?.();
  }
  close(){clearInterval(this.timer);this.timer=null;}
  public(){return {enabled:this.enabled,current:this.current,checking:!!this.pending,...this.state};}
  async configure(enabled){const value=enabled===true;await fs.mkdir(path.dirname(this.file),{recursive:true});const temp=this.file+'.'+process.pid+'.tmp';await fs.writeFile(temp,JSON.stringify({enabled:value,policyVersion:2}),{mode:0o600});await fs.rename(temp,this.file);this.enabled=value;if(!this.state.available)this.state.message=value?'Verificação automática ativada.':'Verificação automática desativada.';return this.public();}
  checkDue(){if(!this.enabled)return Promise.resolve(this.public());const now=this.now();if(this.lastAttempt!==null&&now>=this.lastAttempt&&now-this.lastAttempt<this.intervalMs)return this.pending||Promise.resolve(this.public());return this.check();}
  async check(){if(this.pending)return this.pending;this.lastAttempt=this.now();this.pending=Promise.resolve().then(()=>this.fetchLatest()).then(release=>{const info=releaseInfo(release,this.current);if(!info.latest)throw Error('invalid update metadata');this.state={...info,message:info.available?`Nova versão ${info.latest} disponível.`:'Você está usando a versão mais recente disponível.'};}).catch(()=>{this.state={...this.state,message:'Não foi possível verificar atualizações. Tente novamente mais tarde.'};}).then(()=>{this.pending=null;return this.public();});return this.pending;}
}
module.exports={Updates,newer,releaseInfo,latest,CHECK_INTERVAL};
