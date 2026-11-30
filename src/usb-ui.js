document.addEventListener('DOMContentLoaded',()=>{
 const $=id=>document.getElementById(id),view=$('settingsView');if(!$('usbScan'))return;let entries=[],busy=false,timer=null,selected='';
 function show(){const entry=entries.find(e=>e.id===$('usbDevices').value);$('usbUse').disabled=!entry?.mode;$('usbDetail').textContent=entry?.detail||'Nenhum dispositivo encontrado.';selected=entry?.id||'';}
 async function scan(refresh=false){if(busy||view.hidden||document.hidden)return;busy=true;$('usbScan').disabled=true;
  try{const response=await fetch('/usb/discover'+(refresh?'?refresh=1':''));const data=await response.json();if(!response.ok)throw Error(data.error||'Não foi possível consultar USB.');entries=(data.detected||[]).filter(e=>e.confirmed&&['uvc','serial'].includes(e.mode));const previous=$('usbDevices').value||selected;
   $('usbDevices').replaceChildren(...entries.map(e=>new Option(e.name+' · '+(e.mode==='uvc'?'Vídeo/UVC':e.mode==='serial'?'Serial':e.mode==='network'?'Rede USB':'USB'),e.id)));
   if(entries.some(e=>e.id===previous))$('usbDevices').value=previous;show();$('usbState').textContent=data.errors?.join(' ')||(data.serialScanning?'Consultando câmeras VISCA USB–serial'+(data.serialProgress?.com?' em '+data.serialProgress.com:'')+'…':entries.length+' câmera(s) PTZ confirmada(s). Webcams comuns não são listadas.');
  }catch(e){$('usbState').textContent=e.message;}finally{busy=false;$('usbScan').disabled=false;}
 }
 $('mode').addEventListener('change',()=>{$('usbPreviewDevice').value='';});
 $('usbDevices').onchange=show;$('usbScan').onclick=()=>scan(true);
 $('usbUse').onclick=()=>{const entry=entries.find(e=>e.id===$('usbDevices').value);if(!entry?.mode)return;
    const mode=$('mode');mode.value=entry.mode;mode.dispatchEvent(new Event('change',{bubbles:true}));
  const select=$(entry.mode==='uvc'?'device':'com'),value=entry.device||entry.com;if(![...select.options].some(o=>o.value===value))select.add(new Option(entry.name,value));select.value=value;if(entry.mode==='serial'){$('baud').value=entry.baud||9600;$('unit').value=entry.unit||1;}$('usbPreviewDevice').value=entry.previewDevice||'';
  $('settingsMessage').textContent=entry.mode==='serial'?'Porta preenchida. Confira baud e endereço VISCA e salve para consultar a câmera.':'Dispositivo preenchido. Salve a conexão para usar os recursos disponíveis.';
 };
 function schedule(){clearInterval(timer);if(!view.hidden){scan();timer=setInterval(scan,6000);}}
 window.addEventListener('ptz:view',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)scan();});window.addEventListener('pagehide',()=>clearInterval(timer));schedule();
});
