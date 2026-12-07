window.initObsControls=function(api){
  const pan=document.querySelector('#panStick'),view=document.querySelector('#controlsView');
  const style=document.createElement('style');
  style.textContent=`
  .obs-dock #controlsView .obs-control-choice{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;font-size:12px;grid-column:1/-1}
  .obs-dock #obsControlMode{min-width:0;width:auto;min-height:44px;padding:6px 10px;font-size:12px}
  .obs-dock #obsDirectionPad{display:grid;grid-template-columns:repeat(3,minmax(44px,1fr));gap:4px;width:min(100%,160px);min-width:140px;touch-action:none}
  .obs-dock #obsDirectionPad[hidden],.obs-dock #panStick[hidden]{display:none!important}
  .obs-dock #obsDirectionPad button{min-width:0;min-height:44px;padding:4px;font-size:22px;line-height:1;touch-action:none;user-select:none}
  .obs-dock #obsDirectionPad button[data-active=true]{background:var(--accent);color:#11231f}
  .obs-dock #obsPresets{grid-column:1/-1;display:block;margin:0;padding:10px 12px;border:0;border-top:1px solid var(--border);border-radius:0;background:transparent;box-shadow:none}
  .obs-dock #obsPresets h2{margin:0 0 8px;font-size:12px}
  .obs-dock #obsPresetSlots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
  .obs-dock #obsPresetSlots button{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:5px;min-width:0;min-height:44px;padding:4px;font-size:14px}
  .obs-dock #obsPresetSlots small{font-size:10px;font-weight:400}
  .obs-dock .obs-preset-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}
  .obs-dock .obs-preset-actions button{min-width:0;min-height:44px;padding:6px;font-size:12px}
  .obs-dock #obsPresetNotice{font-size:11px;overflow-wrap:anywhere;margin:6px 0 0}
  .obs-dock #obsPresetNotice:empty{display:none}
  .obs-dock #obsPresetNotice[data-error=true]{color:#ffb5a8}
  .obs-dock[data-obs-control=arrows] #controlsView .layout{grid-template-columns:minmax(140px,1fr) var(--obs-zoom,48px);gap:8px}
  .obs-dock[data-obs-control=arrows] .zoom-joystick{height:140px}
  @media(max-width:239px){.obs-dock[data-obs-control=arrows] #controlsView .layout{grid-template-columns:1fr}.obs-dock[data-obs-control=arrows] .zoom-joystick{height:110px}}
  `;
  document.head.append(style);
  const choice=document.createElement('label');choice.className='obs-control-choice';
  choice.innerHTML='Pan / Tilt <select id="obsControlMode" aria-label="Tipo de controle Pan e Tilt"><option value="joystick">Joystick</option><option value="arrows">Setas</option></select>';
  view.prepend(choice);
  const mode=choice.querySelector('select'),pad=document.createElement('div');pad.id='obsDirectionPad';pad.setAttribute('role','group');pad.setAttribute('aria-label','Direções: segure para mover, solte para parar');
  const directions=[[-1,1,'↖','Cima e esquerda'],[0,1,'↑','Cima'],[1,1,'↗','Cima e direita'],[-1,0,'←','Esquerda'],[0,0,'■','Parar'],[1,0,'→','Direita'],[-1,-1,'↙','Baixo e esquerda'],[0,-1,'↓','Baixo'],[1,-1,'↘','Baixo e direita']];
  const arrows=directions.map(([x,y,icon,label])=>{const b=document.createElement('button');b.type='button';b.textContent=icon;b.setAttribute('aria-label',label);b.dataset.x=x;b.dataset.y=y;pad.append(b);return b;});
  pan.after(pad);
  let held=null,keyHeld=null;
  function paint(vector){for(const b of arrows)b.dataset.active=String((Number(b.dataset.x)||Number(b.dataset.y))&&Math.sign(vector.x||0)===Number(b.dataset.x)&&Math.sign(vector.y||0)===Number(b.dataset.y)?true:false);}
  function end(){if(held===null&&keyHeld===null)return;held=keyHeld=null;api.pan(0,0);paint({});}
  function begin(button){const s=api.state(),x=Number(button.dataset.x),y=Number(button.dataset.y);if(s.busy||!s.online||(x&&!s.axes[0])||(y&&!s.axes[1]))return false;api.pan(x,y);paint({x,y});return true;}
  for(const b of arrows){
    if(b.dataset.x==='0'&&b.dataset.y==='0'){b.onclick=()=>{end();api.release();api.stop();};continue;}
    b.onpointerdown=e=>{if(e.button!==0||held!==null||keyHeld!==null)return;e.preventDefault();if(!begin(b))return;held=e.pointerId;b.setPointerCapture(e.pointerId);};
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{if(held===e.pointerId)end();};
    b.onkeydown=e=>{if(![' ','Enter'].includes(e.key))return;e.preventDefault();if(e.repeat||held!==null||keyHeld!==null)return;if(begin(b))keyHeld=e.key;};
    b.onkeyup=e=>{if(e.key===keyHeld){e.preventDefault();end();}};
    b.onblur=()=>{if(keyHeld!==null)end();};
  }
  function setMode(value){end();api.release();const selected=value==='arrows'?'arrows':'joystick';mode.value=selected;pad.hidden=selected!=='arrows';pan.hidden=selected==='arrows';document.body.dataset.obsControl=selected;try{localStorage.setItem('ptz-obs-control',selected);}catch{}window.dispatchEvent(new Event('resize'));}
  let stored;try{stored=localStorage.getItem('ptz-obs-control');}catch{}setMode(stored);
  mode.onchange=()=>setMode(mode.value);
  document.querySelector('#stop').addEventListener('click',end);
  window.addEventListener('blur',end);window.addEventListener('ptz:view',end);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)end();});
  window.addEventListener('ptz:motion-visual',e=>{if(held===null&&keyHeld===null)paint(e.detail);});
  const presets=document.createElement('section');presets.id='obsPresets';
  presets.innerHTML='<h2>Presets de posição</h2><div id="obsPresetSlots" role="group" aria-label="Posições da câmera"></div><div class="obs-preset-actions"><button id="obsSavePreset" type="button">Salvar</button><button id="obsRecallPreset" type="button">Chamar</button></div><p id="obsPresetNotice" role="status"></p>';
  view.querySelector('.compact-footer').after(presets);
  // Presets now live on the main page; the desktop preset tab stays unchanged.
  document.querySelector('#compactMenu [data-open-view="presetsView"]')?.remove();
  const slots=presets.querySelector('#obsPresetSlots'),save=presets.querySelector('#obsSavePreset'),recall=presets.querySelector('#obsRecallPreset'),notice=presets.querySelector('#obsPresetNotice');
  let entries=[],selected=0,shown=null,pending=false,busy=false,revision=0,last=0;
  const name=i=>'Controladora '+(i+1);
  const buttons=Array.from({length:6},(_,i)=>{const b=document.createElement('button');b.type='button';b.onclick=()=>{selected=i;render();};slots.append(b);return b;});
  function render(){const s=api.state(),usable=s.online&&s.presetSupport&&!s.busy&&!busy&&!pending;buttons.forEach((b,i)=>{const saved=entries.some(e=>e.name===name(i));b.replaceChildren(document.createTextNode(String(i+1)));const label=document.createElement('small');label.textContent=saved?'Salvo':'Vazio';b.append(label);b.setAttribute('aria-label','Preset '+(i+1)+' · '+label.textContent);b.setAttribute('aria-pressed',String(selected===i));b.disabled=busy||pending;});save.disabled=!usable;recall.disabled=!usable||!entries.some(e=>e.name===name(selected));for(const b of arrows){const x=Number(b.dataset.x),y=Number(b.dataset.y);b.disabled=!!(x||y)&&(!s.online||s.busy||busy||(x&&!s.axes[0])||(y&&!s.axes[1]));}}
  function message(text,error=false){notice.textContent=text;notice.dataset.error=error;}
  async function load(){const s=api.state();if(!s.connection||!s.online||pending||busy||s.busy)return;const token=++revision,key=s.id;pending=true;render();try{const query=new URLSearchParams({controller:'true',expectedConnection:JSON.stringify(s.connection)});const data=await api.request('/presets?'+query);if(token!==revision||key!==api.state().id||data.camera!==key)return;entries=data.presets||[];last=Date.now();}catch(e){if(token===revision)message(e.message,true);}finally{pending=false;render();}}
  async function run(capturing){const s=api.state(),entry=entries.find(e=>e.name===name(selected));if(busy||pending||s.busy||!s.online||!s.presetSupport||(!capturing&&!entry))return;const key=s.id,slot=selected;busy=true;api.busy(true);++revision;render();try{end();await api.drain();const query=new URLSearchParams({camera:key,controller:'true',expectedConnection:JSON.stringify(s.connection),...(capturing?{name:name(slot)}:{id:entry.id})});const data=await api.request('/presets'+(capturing?'':'/recall')+'?'+query,true);if(key!==api.state().id)return;entries=data.presets||[];last=Date.now();message(capturing?'Posição '+(slot+1)+' salva.':'Posição '+(slot+1)+' chamada.');}catch(e){if(key===api.state().id)message(e.message,true);}finally{busy=false;api.busy(false);render();}}
  save.onclick=()=>run(true);recall.onclick=()=>run(false);
  return {refresh(){const s=api.state();const identity=JSON.stringify([s.id,s.connection]);if(shown!==identity){shown=identity;entries=[];selected=0;last=0;++revision;message('');end();}render();if(Date.now()-last>3500)load();}};
};
