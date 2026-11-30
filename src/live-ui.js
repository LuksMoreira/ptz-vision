window.initLiveView = function(api) {
  if(document.body.classList.contains('obs-dock'))return;
  const $=selector=>document.querySelector(selector);
  const view=$('#liveView'),video=$('#liveVideo'),hint=$('#liveHint'),badge=$('#liveVideoStatus');
  let visible=false,profile=null,poll=null,connecting=false,revision=0,videoSession=false,configBusy=false;
  const pan=$('#panStick'),zoom=$('#zoomStick');
  const homes=[pan,zoom].map(element=>({element,parent:element.parentNode,next:element.nextSibling}));
  for (const [id,slot] of [['pan','#livePanSlot'],['zoom','#liveZoomSlot']]) {
    const source=document.getElementById(id);
    const label=document.createElement('label');
    label.className='live-speed';
    const name=document.createElement('span');
    name.textContent='Velocidade';
    const slider=document.createElement('input');
    slider.type='range';slider.min=source.min;slider.max=source.max;slider.value=source.value;
    slider.setAttribute('aria-label',id==='pan'?'Velocidade de pan e tilt na Live':'Velocidade do zoom na Live');
    const output=document.createElement('output');
    output.value=source.value;
    slider.oninput=()=>{
      api.release();
      source.value=slider.value;
      source.dispatchEvent(new Event('input',{bubbles:true}));
    };
    source.addEventListener('input',()=>{slider.value=source.value;output.value=source.value;});
    label.append(name,slider,output);$(slot).append(label);
  }
  function setState(state,message,demo=false) {
    video.hidden=state!=='live';
    badge.dataset.live=String(state==='live');badge.textContent=state==='live'?(demo?'Demonstração · sem câmera':'Vídeo ao vivo'):state==='loading'?'Conectando vídeo':state==='error'?'Vídeo indisponível':'Sem vídeo';
    hint.hidden=state==='live';$('#liveHintTitle').textContent=state==='loading'?'Conectando à câmera…':state==='error'?'Preview indisponível':'Preview ao vivo';
    $('#liveHintMessage').textContent=message || 'Configure o vídeo da câmera para acompanhar a imagem enquanto controla.';
    $('#liveConnect').disabled=state==='loading';$('#liveConnect').textContent=state==='live'?'Reconectar vídeo':'Conectar vídeo';
  }
  function renderTracking() {
    const mode=api.getTracking(),enabled=!!mode&&mode!=='Off',button=$('#liveTracking');
    button.disabled=!mode||api.isBusy();button.setAttribute('aria-pressed',String(enabled));
    button.setAttribute('aria-label',enabled?'Desativar tracking':'Ativar tracking');
    button.querySelector('span').textContent=!mode?'Tracking indisponível':enabled?'Tracking ativado':'Tracking desligado';
  }
  const controlLayout=window.createControlLayout({stage:$('.live-stage'),targets:{pan:$('#livePanSlot'),zoom:$('#liveZoomSlot')},release:api.release,topReserve:w=>w<620?120:76});
  window.ptzControlLayout=controlLayout;
  $('#liveLayout').onclick=()=>controlLayout.open();
  window.ptzUpdateLive=renderTracking;
  $('#liveTracking').onclick=()=>{if(!$('#liveTracking').disabled)api.changeTracking();};
  $('#liveStop').onclick=()=>{api.release();api.stop();};
  async function refreshVideo() {
    if(!visible||!videoSession)return;
    try {
      const data=await api.request('/live/status');if(!visible||!videoSession)return;
      if(data.state==='live')setState('live',null,data.demo);
      else if(data.state==='error'||data.state==='idle')setState('error',data.failure||'A conexão do vídeo foi encerrada. Toque em Conectar vídeo.');
      else setState('loading','Aguardando imagem da câmera…');
    }catch {setState('error','O serviço local está indisponível. Tente reconectar o vídeo.');}
  }
  async function connect(demo=false) {
    if(connecting||!visible)return;
    connecting=true;const current=++revision;api.release();
    video.removeAttribute('src');videoSession=false;setState('loading','Abrindo o stream de vídeo…');
    try {
      const data=await api.request(demo?'/live/demo':'/live/start',true);
      if(!visible||current!==revision)return;
      video.src=data.video;videoSession=true;await refreshVideo();
    }catch(error){if(current===revision)setState('error',error.message);}
    finally{if(current===revision)connecting=false;}
  }
  function disconnect() {revision++;connecting=false;videoSession=false;video.removeAttribute('src');clearInterval(poll);poll=null;}
  async function showConfig() {
    api.release();$('#liveConfig').hidden=false;$('#liveConfigMessage').textContent='';
    try {
      profile=await api.request('/live/settings');
      const captures=$('#liveUsbDevice');captures.replaceChildren(new Option('Automático (USB da câmera ou rede)',''),new Option('URL de rede','network'),new Option('Câmera virtual do OBS','obs'));
      try{const devices=await api.request('/devices');for(const device of devices.devices||[])captures.add(new Option('USB/captura · '+device.name,device.id));}catch{}
      if(profile.usbDevice&&![...captures.options].some(o=>o.value===profile.usbDevice))captures.add(new Option('Dispositivo salvo (desconectado)',profile.usbDevice));captures.value=profile.usbDevice||'';
      $('#liveUrl').value=profile.url;$('#liveUsername').value=profile.username;$('#livePassword').value='';$('#liveTransport').value=profile.transport;$('#liveClearPassword').checked=false;
      $('#livePassword').placeholder=profile.hasPassword?'Senha salva · deixe vazia para manter':'';
      $('#liveUrl').focus();
    }catch(error){$('#liveConfigMessage').textContent=error.message;}
  }
  $('#liveConfigure').onclick=showConfig;$('#liveConfigureHint').onclick=showConfig;
  $('#liveDemo').onclick=()=>connect(true);
  $('#liveConfigClose').onclick=()=>{if(!configBusy)$('#liveConfig').hidden=true;};
  $('#liveConnect').onclick=async()=>{
    if(!profile)try{profile=await api.request('/live/settings');}catch(error){setState('error',error.message);return;}
    if(!profile.url&&!profile.usbDevice&&!['onvif','uvc'].includes(api.getConnection()?.mode))showConfig();else connect();
  };
  $('#liveFullscreen').onclick=async()=>{
    api.release();
    try{if(document.fullscreenElement)await document.exitFullscreen();else await view.requestFullscreen();}
    catch {$('#liveToast').textContent='Use maximizar janela para ampliar o Live neste navegador.';$('#liveToast').hidden=false;}
  };
  document.addEventListener('fullscreenchange',()=>{$('#liveFullscreen').textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';api.release();});
  $('#liveConfigForm').onsubmit=async event=>{
    event.preventDefault();if(configBusy)return;configBusy=true;$('#liveSave').disabled=true;$('#liveConfigMessage').textContent='Salvando…';
    try {
      const response=await fetch('/live/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:$('#liveUrl').value,username:$('#liveUsername').value,password:$('#livePassword').value,clearPassword:$('#liveClearPassword').checked,transport:$('#liveTransport').value,usbDevice:$('#liveUsbDevice').value})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Não foi possível salvar o vídeo.');
      profile=data;$('#livePassword').value='';$('#liveConfig').hidden=true;disconnect();await connect();poll=setInterval(refreshVideo,1000);
    }catch(error){$('#liveConfigMessage').textContent=error.message;}finally{configBusy=false;$('#liveSave').disabled=false;}
  };
  $('#liveDiscover').onclick=async()=>{
    $('#liveDiscover').disabled=true;
    try{const data=await api.request('/stream');const uri=new URL(data.uri);uri.username='';uri.password='';$('#liveUrl').value=uri.href;$('#liveConfigMessage').textContent='URL consultada. Salve para conectar.';}
    catch(error){$('#liveConfigMessage').textContent=error.message;}finally{$('#liveDiscover').disabled=false;}
  };
  window.addEventListener('ptz:view',async event=>{
    const enter=event.detail==='liveView';
    if(enter===visible)return;
    controlLayout.cancel();api.release();visible=enter;document.body.classList.toggle('live-mode',enter);
    if(enter){
      $('#livePanSlot').prepend(pan);$('#liveZoomSlot').prepend(zoom);renderTracking();
      try{profile=await api.request('/live/settings');if(visible&&(profile.url||profile.usbDevice||['onvif','uvc'].includes(api.getConnection()?.mode)))connect();else setState('idle');}
      catch(error){setState('error',error.message);}
      clearInterval(poll);poll=setInterval(refreshVideo,1000);
    }else{
      disconnect();$('#liveConfig').hidden=true;
      for(const home of homes)home.parent.insertBefore(home.element,home.next);
      if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    }
  });
  const status=$('#status'),message=$('#message');
  const observer=new MutationObserver(()=>{
    const connected=status.dataset.online==='true';$('#livePtzStatus').dataset.live=String(connected);$('#livePtzStatus').textContent=connected?'PTZ conectado':'PTZ desconectado';
    const text=message.textContent;$('#liveToast').textContent=text;$('#liveToast').hidden=!text||text.startsWith('Câmera desconectada.');
  });
  observer.observe(status,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['data-online']});observer.observe(message,{childList:true,characterData:true,subtree:true});
  window.addEventListener('pagehide',disconnect);
  renderTracking();setState('idle');
};
