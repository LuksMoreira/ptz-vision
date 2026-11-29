document.addEventListener('DOMContentLoaded',()=>{
 const $=id=>document.getElementById(id),form=$('cameraSettings'),mode=$('mode');if(!form||!$('pcSearch'))return;
 let computers=[],id=null,timer=null,generation=0,searching=false;
 async function api(path,post=false){const response=await fetch(path,{method:post?'POST':'GET'});const data=await response.json();if(!response.ok)throw Error(data.error||'Não foi possível conectar ao computador.');return data;}
 function cancel(){generation++;clearTimeout(timer);if(id)api('/pc/pair/cancel',true).catch(()=>{});id=null;$('pcConnect').disabled=!computers.length;$('pcCancel').hidden=true;}
 async function search(){if(searching)return;cancel();searching=true;$('pcSearch').disabled=true;$('pcStatus').textContent='Buscando computadores na rede…';
  try{const data=await api('/pc/discover?port='+encodeURIComponent($('port').value||8759),true);computers=data.computers||[];
   $('pcComputers').replaceChildren(...computers.map((pc,i)=>new Option(pc.name+' · '+pc.host,String(i))));
   $('pcComputers').hidden=!computers.length;$('pcConnect').disabled=!computers.length;
   $('pcStatus').textContent=computers.length?'Selecione um computador. No destino, clique em Permitir pareamento.':'Nenhum computador encontrado. Ative o acesso remoto no outro PC e confira a mesma rede e o firewall privado.';
  }catch(e){$('pcStatus').textContent=e.message;}finally{searching=false;$('pcSearch').disabled=false;}
 }
 $('pcSearch').onclick=search;$('pcComputers').onchange=()=>{cancel();const pc=computers[Number($('pcComputers').value)];if(pc){$('cameraIp').value=pc.host;$('port').value=pc.port;}};
 $('pcConnect').onclick=async()=>{cancel();const version=generation,pc=computers[Number($('pcComputers').value)];if(!pc)return;$('pcConnect').disabled=true;$('pcCancel').hidden=false;$('pcStatus').textContent='Solicitando pareamento…';
  try{const result=await api('/pc/pair/start?host='+encodeURIComponent(pc.host)+'&port='+pc.port,true);if(version!==generation)return;if(result.state==='approved'){$('pcCancel').hidden=true;$('pcConnect').disabled=false;$('cameraIp').value=result.host;$('port').value=result.port;$('pcKey').value='';$('pcStatus').textContent='Computador conhecido. Conectando…';form.requestSubmit();return;}id=result.id;$('pcStatus').textContent='Confirme o código '+result.code+' no computador '+pc.name+'.';
   async function poll(){try{const state=await api('/pc/pair/status?id='+id);if(version!==generation)return;
    if(state.state==='approved'){id=null;$('pcCancel').hidden=true;$('pcConnect').disabled=false;$('cameraIp').value=state.host;$('port').value=state.port;$('pcKey').value='';$('pcStatus').textContent='Computador pareado. Conectando…';form.requestSubmit();return;}
    timer=setTimeout(poll,800);
   }catch(e){if(version===generation){cancel();$('pcStatus').textContent=e.message;}}}
   timer=setTimeout(poll,600);
  }catch(e){if(version===generation){cancel();$('pcStatus').textContent=e.message;}}
 };
 $('pcCancel').onclick=()=>{cancel();$('pcStatus').textContent='Pareamento cancelado.';};
 mode.addEventListener('change',()=>{cancel();if(mode.value==='pc')search();});
 for(const field of [$('cameraIp'),$('port')])field.addEventListener('input',()=>{if(id)cancel();});
 window.addEventListener('ptz:view',event=>{if(event.detail!=='settingsView')cancel();});window.addEventListener('pagehide',cancel);
});
