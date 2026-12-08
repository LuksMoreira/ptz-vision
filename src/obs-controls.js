window.initObsControls=function(api){
  const pan=document.querySelector('#panStick'),view=document.querySelector('#controlsView');
  const style=document.createElement('style');
  style.textContent=`
  .obs-dock:not(.compact-details){min-height:100dvh;margin:0}
  .obs-dock:not(.compact-details) main{padding:0;min-height:0;width:100%;max-width:none}
  .obs-dock #controlsView:not([hidden]){--u:1;display:grid!important;grid-template-columns:minmax(0,1fr);grid-template-areas:"motion" "tools" "presets" "message";gap:0;align-items:stretch;min-width:0;min-height:0}
  .obs-dock[data-obs-layout=side] #controlsView:not([hidden]){grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);grid-template-areas:"motion presets" "tools presets" "message message";align-items:center}
  .obs-dock #controlsView .layout{grid-area:motion;display:grid!important;grid-template-columns:minmax(0,1fr) calc(42px * var(--u));gap:calc(8px * var(--u));padding:calc(5px * var(--u)) calc(8px * var(--u));align-items:center;min-width:0}
  .obs-dock #controlsView .layout>section{min-width:0;padding:0;margin:0;border:0;gap:0}
  .obs-dock #controlsView .layout h2{margin:0 0 calc(4px * var(--u));font-size:calc(11px * var(--u));line-height:1.15;white-space:nowrap}
  .obs-dock #panStick,.obs-dock #obsDirectionPad{width:calc(140px * var(--u));max-width:100%;height:auto;aspect-ratio:1;margin:0 auto}
  .obs-dock #panStick{height:calc(140px * var(--u));width:calc(140px * var(--u));max-width:none}
  .obs-dock #zoomStick{width:calc(42px * var(--u));height:calc(140px * var(--u));margin:0 auto}
  .obs-dock #obsDirectionPad{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));gap:calc(3px * var(--u));touch-action:none;min-width:0}
  .obs-dock #obsDirectionPad[hidden],.obs-dock #panStick[hidden]{display:none!important}
  .obs-dock #obsDirectionPad button{min-width:0;min-height:0;width:100%;height:100%;padding:0;font-size:calc(21px * var(--u));line-height:1;touch-action:none;user-select:none;border-radius:calc(7px * var(--u))}
  .obs-dock #obsDirectionPad button[data-active=true]{background:var(--accent);color:#11231f}
  .obs-dock #controlsView .compact-footer{grid-area:tools;display:flex;flex-direction:row;gap:calc(6px * var(--u));padding:calc(4px * var(--u)) calc(8px * var(--u));min-width:0}
  .obs-dock #compactTracking{height:calc(34px * var(--u));min-height:0;font-size:calc(10px * var(--u));padding:0 calc(5px * var(--u));flex:1;width:auto;gap:calc(4px * var(--u))}
  .obs-dock #compactTracking svg{width:calc(15px * var(--u));height:calc(15px * var(--u))}
  .obs-dock #controlsView .compact-footer #stop{width:calc(34px * var(--u));height:calc(34px * var(--u));min-height:0;padding:0;flex:none}
  .obs-dock #controlsView .compact-footer #stop svg{width:calc(14px * var(--u));height:calc(14px * var(--u))}
  .obs-dock #obsPresets{grid-area:presets;display:block;margin:0;padding:calc(6px * var(--u)) calc(8px * var(--u));min-width:0;min-height:0;border:0;border-top:1px solid var(--border);border-radius:0;background:transparent;box-shadow:none}
  .obs-dock[data-obs-layout=side] #obsPresets{border-top:0;border-left:1px solid var(--border)}
  .obs-dock #obsPresets h2{margin:0 0 calc(5px * var(--u));font-size:calc(11px * var(--u));line-height:1.2}
  .obs-dock #obsPresetSlots{display:grid;grid-template-columns:repeat(var(--obs-preset-cols,3),minmax(0,1fr));gap:calc(4px * var(--u))}
  .obs-dock #obsPresetSlots button{display:flex;align-items:center;justify-content:center;flex-wrap:nowrap;gap:calc(4px * var(--u));min-width:0;min-height:0;height:calc(40px * var(--u));padding:0 calc(3px * var(--u));font-size:calc(13px * var(--u));line-height:1.1;border-radius:calc(7px * var(--u))}
  .obs-dock #obsPresetSlots small{font-size:calc(9px * var(--u));font-weight:400;white-space:nowrap}
  .obs-dock .obs-preset-actions{display:grid;grid-template-columns:1fr 1fr;gap:calc(5px * var(--u));margin-top:calc(5px * var(--u))}
  .obs-dock .obs-preset-actions button{min-width:0;min-height:0;height:calc(34px * var(--u));padding:0 calc(4px * var(--u));font-size:calc(11px * var(--u));line-height:1.1;border-radius:calc(7px * var(--u))}
  .obs-dock #obsPresetNotice,.obs-dock #controlsView #message{font-size:calc(10px * var(--u));line-height:1.2;overflow-wrap:anywhere;margin:calc(3px * var(--u)) 0 0;padding:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
  .obs-dock #controlsView #message{grid-area:message;margin:0;padding:0 calc(8px * var(--u)) calc(3px * var(--u))}
  .obs-dock #obsPresetNotice:empty,.obs-dock #controlsView #message:empty,.obs-dock #controlsView #message[data-offline=true]{display:none}
  .obs-dock #obsPresetNotice[data-error=true]{color:#ffb5a8}
  .obs-dock.obs-dense #obsPresetSlots small{display:none}
  .obs-dock #obsPresetSlots button{position:relative}
  .obs-dock.obs-dense #obsPresetSlots button[data-saved=true]::after{content:"";position:absolute;right:calc(4px * var(--u));top:calc(4px * var(--u));width:calc(4px * var(--u));height:calc(4px * var(--u));border-radius:50%;background:currentColor}
  .obs-dock .obs-control-choice{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin:8px 0 16px;padding:10px 0;border-bottom:1px solid var(--border)}
  .obs-dock #obsControlMode{min-width:0;width:auto;min-height:44px;padding:6px 10px;font-size:12px}
  `;
  document.head.append(style);
  const choice=document.createElement('label');choice.className='obs-control-choice';
  choice.innerHTML='Pan / Tilt <select id="obsControlMode" aria-label="Tipo de controle Pan e Tilt"><option value="joystick">Joystick</option><option value="arrows">Setas</option></select>';
  document.querySelector('#settingsView').insertBefore(choice,document.querySelector('#cameraSettings'));
  const settingsLink=document.querySelector('#compactMenu [data-open-view="settingsView"]');if(settingsLink)settingsLink.textContent='Configurações';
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
  function setMode(value){end();api.release();const selected=value==='arrows'?'arrows':'joystick';mode.value=selected;pad.hidden=selected!=='arrows';pan.hidden=selected==='arrows';document.body.dataset.obsControl=selected;try{localStorage.setItem('ptz-obs-control',selected);}catch{}scheduleFit();}
  let fitFrame=0,fitDeferred=false;
  function scheduleFit(){if(!fitFrame)fitFrame=requestAnimationFrame(()=>{fitFrame=0;fit();});}
  function fit(){
    if(view.hidden)return;
    if(held!==null||keyHeld!==null||view.querySelector("[data-joystick-held]")){fitDeferred=true;return;}
    fitDeferred=false;
    window.scrollTo(0,0);
    const available=innerHeight-document.querySelector('.compact-head').getBoundingClientRect().height;
    const candidates=[['stack',3],['stack',6],['side',2],['side',3]];
    let best={unit:0,layout:'stack',cols:3};
    function apply(layout,cols,unit){document.body.dataset.obsLayout=layout;document.body.classList.toggle('obs-dense',unit<.85);view.style.setProperty('--u',unit);view.style.setProperty('--obs-preset-cols',cols);}
    function fits(){const motion=pan.hidden?pad:pan, r=motion.getBoundingClientRect(), cell=motion.parentElement.getBoundingClientRect(), zoom=document.querySelector("#zoomStick").getBoundingClientRect();if(r.left<cell.left-.1||r.right>cell.right+.1||r.right>zoom.left-.1)return false;const bounds=view.getBoundingClientRect();if(bounds.height>available-.5)return false;const nodes=[...view.querySelectorAll('#panStick:not([hidden]),#obsDirectionPad:not([hidden]),#zoomStick,#obsDirectionPad:not([hidden]) button,#obsPresetSlots button,.obs-preset-actions button,#compactTracking,#stop')];return nodes.every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+.1&&r.top>=0&&r.bottom<=innerHeight+.1&&(el.id==='panStick'||el.id==='zoomStick'||el.scrollWidth<=el.clientWidth+1);});}
    for(const [layout,cols] of candidates){let low=.15,high=2.5;for(let i=0;i<11;i++){const mid=(low+high)/2;apply(layout,cols,mid);if(fits())low=mid;else high=mid;}if(low>best.unit+.015)best={unit:low,layout,cols};}
    apply(best.layout,best.cols,Math.max(.15,best.unit-.003));
    window.dispatchEvent(new Event('ptz:joystick-layout'));
  }
  window.addEventListener('resize',()=>{end();api.release();scheduleFit();});
  window.addEventListener('ptz:view',scheduleFit);
  for(const event of ['pointerup','pointercancel','lostpointercapture','keyup','blur'])window.addEventListener(event,()=>{if(fitDeferred)scheduleFit();});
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
  function render(){const s=api.state(),usable=s.online&&s.presetSupport&&!s.busy&&!busy&&!pending;buttons.forEach((b,i)=>{const saved=entries.some(e=>e.name===name(i));b.replaceChildren(document.createTextNode(String(i+1)));const label=document.createElement('small');label.textContent=saved?'Salvo':'Vazio';b.append(label);b.dataset.saved=String(saved);b.setAttribute('aria-label','Preset '+(i+1)+' · '+label.textContent);b.setAttribute('aria-pressed',String(selected===i));b.disabled=busy||pending;});save.disabled=!usable;recall.disabled=!usable||!entries.some(e=>e.name===name(selected));for(const b of arrows){const x=Number(b.dataset.x),y=Number(b.dataset.y);b.disabled=!!(x||y)&&(!s.online||s.busy||busy||(x&&!s.axes[0])||(y&&!s.axes[1]));}}
  function message(text,error=false){notice.textContent=text;notice.title=text;notice.dataset.error=error;scheduleFit();}
  async function load(){const s=api.state();if(!s.connection||!s.online||pending||busy||s.busy)return;const token=++revision,key=s.id;pending=true;render();try{const query=new URLSearchParams({controller:'true',expectedConnection:JSON.stringify(s.connection)});const data=await api.request('/presets?'+query);if(token!==revision||key!==api.state().id||data.camera!==key)return;entries=data.presets||[];last=Date.now();}catch(e){if(token===revision)message(e.message,true);}finally{pending=false;render();}}
  async function run(capturing){const s=api.state(),entry=entries.find(e=>e.name===name(selected));if(busy||pending||s.busy||!s.online||!s.presetSupport||(!capturing&&!entry))return;const key=s.id,slot=selected;busy=true;api.busy(true);++revision;render();try{end();await api.drain();const query=new URLSearchParams({camera:key,controller:'true',expectedConnection:JSON.stringify(s.connection),...(capturing?{name:name(slot)}:{id:entry.id})});const data=await api.request('/presets'+(capturing?'':'/recall')+'?'+query,true);if(key!==api.state().id)return;entries=data.presets||[];last=Date.now();message(capturing?'Posição '+(slot+1)+' salva.':'Posição '+(slot+1)+' chamada.');}catch(e){if(key===api.state().id)message(e.message,true);}finally{busy=false;api.busy(false);render();}}
  for(const target of ['#message','#compactTracking'])new MutationObserver(scheduleFit).observe(document.querySelector(target),{childList:true,characterData:true,subtree:true});
  save.onclick=()=>run(true);recall.onclick=()=>run(false);
  scheduleFit();
  return {refresh(){const s=api.state();const identity=JSON.stringify([s.id,s.connection]);if(shown!==identity){shown=identity;entries=[];selected=0;last=0;++revision;message('');end();}render();if(Date.now()-last>3500)load();}};
};
