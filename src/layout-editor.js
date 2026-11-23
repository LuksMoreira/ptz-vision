/* Shared preview layout editor. Coordinates are fractions of the usable area. */
window.createControlLayout = function(options) {
  const stage=options.stage,targets=options.targets,key='ptz-control-layout-v1';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  let profiles={},draft=null,editing=false,drag=null,orientation='',lastFocus=null,previousSize='';
  const clone=value=>JSON.parse(JSON.stringify(value));
  try { const value=JSON.parse(options.storage?.read() ?? localStorage.getItem(key) ?? '{}');
    if(value&&typeof value==='object')for(const name of ['portrait','landscape']) {
      const profile=value[name];if(!profile||typeof profile!=='object')continue;
      const parsed={};for(const id of ['pan','zoom']) {
        const c=profile[id];if(c&&['x','y','size'].every(k=>Number.isFinite(c[k])))parsed[id]={x:clamp(c.x,0,1),y:clamp(c.y,0,1),size:clamp(c.size,.7,1.5)};
      }if(parsed.pan&&parsed.zoom)profiles[name]=parsed;
    }
  }catch{}
  const panel=document.createElement('div');panel.className='control-layout-editor';panel.hidden=true;
  panel.setAttribute('role','region');panel.setAttribute('aria-label','Ajustar joysticks');
  panel.innerHTML='<div class="layout-editor-title">Arraste os joysticks para reposicionar</div><div class="layout-editor-fields"><label>Controle<select data-layout-field="control"><option value="pan">Pan / tilt</option><option value="zoom">Zoom</option></select></label><label>Tamanho <output data-layout-value="size"></output><input data-layout-field="size" type="range" min="70" max="150" value="100"></label><label>Horizontal <output data-layout-value="x"></output><input data-layout-field="x" type="range" min="0" max="100"></label><label>Vertical <output data-layout-value="y"></output><input data-layout-field="y" type="range" min="0" max="100"></label></div><div class="layout-editor-actions"><button type="button" data-layout-action="reset">Padrão</button><button type="button" data-layout-action="cancel">Cancelar</button><button type="button" data-layout-action="save">Salvar layout</button></div><p role="status" class="layout-editor-status"></p>';
  stage.append(panel);
  for(const [id,element] of Object.entries(targets))element.dataset.layoutControl=id;
  const field=name=>panel.querySelector(`[data-layout-field="${name}"]`);
  const status=panel.querySelector('.layout-editor-status');
  function geometry() {
    const r=stage.getBoundingClientRect();return {w:r.width,h:r.height,top:Math.min(options.topReserve?.(r.width)??90,r.height*.3)};
  }
  function clear() {
    stage.classList.remove('custom-control-layout');
    for(const element of Object.values(targets))for(const name of ['left','top','right','bottom','width','--control-size'])element.style.removeProperty(name);
  }
  function baseSize(g) {return options.baseSize?.(g)??(g.w<620||g.h<550?140:clamp(g.w*.18,150,212));}
  function dimensions(id,c,g) {
    const size=clamp(baseSize(g)*c.size,64,Math.max(64,Math.min(g.w-24,g.h-g.top-36)));
    return {size,w:id==='pan'?size:clamp(size*.36,40,88),h:size+24};
  }
  function current() {return editing?draft:profiles[orientation];}
  function apply() {
    const profile=current();if(!profile){clear();return;}
    const g=geometry();stage.classList.add('custom-control-layout');
    for(const [id,element] of Object.entries(targets)) {
      const c=profile[id],d=dimensions(id,c,g);
      element.style.setProperty('--control-size',d.size+'px');element.style.width=d.w+'px';
      element.style.left=(12+c.x*Math.max(0,g.w-d.w-24))+'px';
      element.style.top=(g.top+c.y*Math.max(0,g.h-g.top-d.h-12))+'px';element.style.right='auto';element.style.bottom='auto';
    }
  }
  function defaults() {
    clear();const g=geometry(),r=stage.getBoundingClientRect(),result={};
    for(const [id,element] of Object.entries(targets)) {
      const box=element.getBoundingClientRect(),d=dimensions(id,{size:1},g);
      result[id]={size:1,x:clamp((box.left-r.left-12)/Math.max(1,g.w-d.w-24),0,1),y:clamp((box.top-r.top-g.top)/Math.max(1,g.h-g.top-d.h-12),0,1)};
    }return result;
  }
  function sync() {
    if(!draft)return;const c=draft[field('control').value];
    for(const name of ['size','x','y']){const value=Math.round(c[name]*100);field(name).value=value;panel.querySelector(`[data-layout-value="${name}"]`).textContent=value+'%';}
  }
  function finish() {
    editing=false;drag=null;panel.hidden=true;stage.classList.remove('editing-control-layout');draft=null;apply();lastFocus?.focus();
  }
  function cancel() {if(!editing)return;options.release();finish();}
  function open() {
    if(editing)return;options.release();lastFocus=document.activeElement;
    const fallback=defaults();draft=clone(profiles[orientation]??fallback);editing=true;
    stage.classList.add('editing-control-layout');panel.hidden=false;status.textContent='';field('control').value='pan';apply();sync();field('control').focus();
  }
  field('control').onchange=sync;
  for(const name of ['size','x','y'])field(name).oninput=()=>{draft[field('control').value][name]=Number(field(name).value)/100;apply();sync();};
  panel.querySelector('[data-layout-action="cancel"]').onclick=cancel;
  panel.querySelector('[data-layout-action="reset"]').onclick=()=>{draft=defaults();apply();sync();status.textContent='Padrão restaurado. Toque em Salvar layout para confirmar.';};
  panel.querySelector('[data-layout-action="save"]').onclick=()=>{
    const next={...profiles,[orientation]:clone(draft)};
    try{const text=JSON.stringify(next);if(options.storage)options.storage.write(text);else localStorage.setItem(key,text);profiles=next;finish();}
    catch{status.textContent='Não foi possível salvar neste dispositivo. Você pode cancelar e tentar novamente.';}
  };
  stage.addEventListener('pointerdown',event=>{
    if(!editing||panel.contains(event.target))return;
    event.preventDefault();event.stopImmediatePropagation();
    const element=event.target.closest('[data-layout-control]');if(!element||event.button!==0||drag)return;
    const id=element.dataset.layoutControl;field('control').value=id;sync();
    const r=element.getBoundingClientRect();drag={id,pointer:event.pointerId,dx:event.clientX-r.left,dy:event.clientY-r.top};element.setPointerCapture(event.pointerId);
  },true);
  stage.addEventListener('pointermove',event=>{
    if(!editing||!drag||event.pointerId!==drag.pointer)return;
    event.preventDefault();event.stopImmediatePropagation();const g=geometry(),r=stage.getBoundingClientRect(),c=draft[drag.id],d=dimensions(drag.id,c,g);
    c.x=clamp((event.clientX-r.left-drag.dx-12)/Math.max(1,g.w-d.w-24),0,1);c.y=clamp((event.clientY-r.top-drag.dy-g.top)/Math.max(1,g.h-g.top-d.h-12),0,1);apply();sync();
  },true);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,event=>{if(editing&&!panel.contains(event.target)){event.stopImmediatePropagation();if(drag?.pointer===event.pointerId)drag=null;}},true);
  stage.addEventListener('click',event=>{if(editing&&!panel.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();}},true);
  window.addEventListener('keydown',event=>{
    if(!editing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();cancel();return;}
    if(!panel.contains(event.target)&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();}
    if(event.key==='Tab') {
      const items=[...panel.querySelectorAll('button,input,select')];const first=items[0],last=items.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  },true);
  function resize() {
    const g=geometry();if(g.w<=0||g.h<=0)return;const next=g.w>=g.h?'landscape':'portrait';
    const size=g.w+':'+g.h;if(previousSize&&previousSize!==size)options.release();previousSize=size;
    if(next!==orientation){if(editing)cancel();orientation=next;}
    apply();
  }
  new ResizeObserver(resize).observe(stage);window.addEventListener('blur',()=>{drag=null;});resize();
  return {open,cancel,refresh:resize,get editing(){return editing;}};
};
