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
  const asset=platform==='android'?'PTZ-Vision-Android.apk':'PTZ-Vision-Desktop-Setup-Windows-x64.exe';
  if(!release.assets?.some(a=>a.name===asset))return {available:false};
  return {available:newer(version,current),latest:version,url:`https://github.com/${REPOSITORY}/releases/tag/${tag}`};
}
function latest(){return new Promise((resolve,reject)=>{
  const req=https.get(`https://api.github.com/repos/${REPOSITORY}/releases/latest`,{headers:{Accept:'application/vnd.github+json','User-Agent':'PTZ-Vision-Updater','X-GitHub-Api-Version':'2022-11-28'}},res=>{
    let body='';res.setEncoding('utf8');res.on('data',chunk=>{body+=chunk;if(Buffer.byteLength(body)>1048576)req.destroy(new Error('Resposta inválida do GitHub.'));});
    res.on('error',reject);res.on('end',()=>{if(res.statusCode!==200){const e=new Error(res.statusCode===404?'Repositório privado ou release indisponível. Ative esta opção quando o GitHub estiver público.':res.statusCode===403||res.statusCode===429?'Limite de consultas do GitHub atingido. Tente mais tarde.':'Não foi possível consultar o GitHub.');reject(e);return;}try{resolve(JSON.parse(body));}catch{reject(new Error('Resposta inválida do GitHub.'));}});
  });const timer=setTimeout(()=>req.destroy(new Error('Sem resposta do GitHub. Tente novamente com internet.')),5000);req.once('close',()=>clearTimeout(timer));req.on('error',reject);
});}
class Updates{
  constructor(directory,current,fetchLatest=latest){this.file=path.join(directory,'updates.json');this.current=current;this.fetchLatest=fetchLatest;this.enabled=false;this.pending=null;this.state={available:false,message:'Verificação automática desativada. Disponível quando o GitHub estiver público.'};}
  async load(){try{this.enabled=JSON.parse(await fs.readFile(this.file,'utf8')).enabled===true;}catch{}if(this.enabled)this.check();}
  public(){return {enabled:this.enabled,current:this.current,checking:!!this.pending,...this.state};}
  async configure(enabled){const value=enabled===true;await fs.mkdir(path.dirname(this.file),{recursive:true});const temp=this.file+'.'+process.pid+'.tmp';await fs.writeFile(temp,JSON.stringify({enabled:value}),{mode:0o600});await fs.rename(temp,this.file);this.enabled=value;return this.public();}
  async check(){if(this.pending)return this.pending;this.pending=Promise.resolve().then(()=>this.fetchLatest()).then(release=>{const info=releaseInfo(release,this.current);this.state={...info,message:info.available?`Versão ${info.latest} disponível.`:'Você está usando a versão mais recente disponível.'};}).catch(e=>{this.state={available:false,message:e.message||'Não foi possível consultar o GitHub. Seus controles continuam disponíveis.'};}).then(()=>{this.pending=null;return this.public();});return this.pending;}
}
module.exports={Updates,newer,releaseInfo,latest};
