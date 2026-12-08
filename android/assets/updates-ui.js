(()=>{
 const native=window.PtzAndroid,$=s=>document.querySelector(s);let releaseUrl='',busy=false,dismissed='';
 const banner=document.createElement('aside');banner.id='updateNotice';banner.hidden=true;banner.setAttribute('aria-label','Atualização disponível');
 banner.style.cssText='position:fixed;z-index:40;right:12px;top:12px;max-width:calc(100vw - 24px);width:320px;padding:14px;border:1px solid var(--border,var(--line));border-radius:14px;background:var(--surface,#262e3f);color:var(--ink,#f0f4fc);box-shadow:0 8px 25px #0005;pointer-events:auto';
 banner.innerHTML='<strong id="updateNoticeText"></strong><div style="display:flex;gap:8px;margin-top:12px"><a id="updateNoticeLink" target="_blank" rel="noopener">Baixar atualização</a><button type="button" id="updateDismiss" style="margin-left:auto">Depois</button></div>';document.body.append(banner);
 function allowed(url){return /^https:\/\/github\.com\/LuksMoreira\/ptz-vision\/releases\/(?:download\/v[0-9]+\.[0-9]+\.[0-9]+\/PTZ-Vision-(?:Setup-Windows-x64\.exe|Desktop-Setup-Windows-x64\.exe|Android\.apk)|tag\/v[0-9]+\.[0-9]+\.[0-9]+)$/.test(url||'');}
 window.ptzUpdatesState=data=>{
  busy=false;$('#updatesCheck').disabled=!!data.checking;$('#updatesEnabled').disabled=false;
  if(typeof data.enabled==='boolean')$('#updatesEnabled').checked=data.enabled;
  const message=data.checking?'Verificando atualizações…':data.message||($('#updatesEnabled').checked?'Verificação automática ativada.':'Verificação automática desativada.');
  $('#updatesState').textContent=(data.current?'Versão instalada: '+data.current+' · ':'')+message;
  releaseUrl=data.available&&allowed(data.url)?data.url:'';$('#updatesLink').hidden=!releaseUrl;
  if(releaseUrl){$('#updatesLink').href=releaseUrl;$('#updateNoticeLink').href=releaseUrl;$('#updateNoticeText').textContent='Nova versão '+data.latest+' disponível';banner.hidden=dismissed===data.latest;banner.dataset.version=data.latest;}else banner.hidden=true;
 };
 async function call(action=''){
  if(busy)return;busy=true;
  if(action){$('#updatesCheck').disabled=true;$('#updatesEnabled').disabled=true;$('#updatesState').textContent='Verificando atualizações…';}
  try{
   if(native?.updatesRead){if(action==='check'){native.updatesCheck();return;}ptzUpdatesState(JSON.parse(action?native.updatesSetEnabled(action==='enable'):native.updatesRead()));}
   else{const r=await fetch('/updates'+(action?'?'+action:''),{method:action?'POST':'GET'});if(!r.ok)throw Error();ptzUpdatesState(await r.json());}
  }catch{ptzUpdatesState({message:'Não foi possível verificar atualizações. Tente novamente mais tarde.'});}
 }
 $('#updatesCheck').onclick=()=>call('check');$('#updatesEnabled').onchange=async()=>{const enabled=$('#updatesEnabled').checked;await call(enabled?'enable':'disable');if(enabled)call('check');};
 $('#updateDismiss').onclick=()=>{dismissed=banner.dataset.version;banner.hidden=true;};
 for(const link of [$('#updatesLink'),$('#updateNoticeLink')])link.addEventListener('click',e=>{if(native?.updatesOpen){e.preventDefault();native.updatesOpen();}});
 // Local/native state reads only; automatic network checks belong to the service.
 const poll=setInterval(()=>{if(!document.hidden&&!busy)call();},10000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)call();});window.addEventListener('pagehide',()=>clearInterval(poll));call();
})();
