(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PTZMagnet=api;})(typeof window==='object'?window:globalThis,function(){
  const levels={off:0,light:.22,medium:.35,strong:.48};
  const key='ptz-magnetism-v1';let level='medium';
  try{const saved=localStorage.getItem(key);if(saved in levels)level=saved;}catch{}
  function create(){let axis=null;return {reset(){axis=null;},apply(x,y,setting=level){
    if(!Number.isFinite(x)||!Number.isFinite(y)){axis=null;return {x:0,y:0,axis:null};}
    const a=Math.abs(x),b=Math.abs(y),snap=levels[setting]??levels.medium;
    if(!snap||Math.hypot(x,y)<.12){axis=null;return {x,y,axis};}
    // A wider exit cone than entry cone prevents chatter near the edge.
    const escape=Math.min(.9,snap+.3);
    if(axis==='x'&&b>Math.max(.18,a*escape))axis=null;
    if(axis==='y'&&a>Math.max(.18,b*escape))axis=null;
    if(!axis){if(a>.12&&b<=a*snap)axis='x';else if(b>.12&&a<=b*snap)axis='y';}
    return {x:axis==='y'?0:x,y:axis==='x'?0:y,axis};
  }};}
  function set(value){if(!(value in levels))return;level=value;try{localStorage.setItem(key,value);}catch{}if(typeof window==='object')window.dispatchEvent(new Event('ptz:magnetism'));}
  if(typeof document==='object')document.addEventListener('DOMContentLoaded',()=>{
    const form=document.querySelector('#settingsForm,#cameraSettings');if(!form)return;
    const label=document.createElement('label');label.className='full magnetism-setting';label.textContent='Magnetismo do joystick';
    const select=document.createElement('select');select.setAttribute('aria-label','Magnetismo do joystick');
    for(const [value,text] of Object.entries({off:'Desligado',light:'Leve',medium:'Médio',strong:'Forte'}))select.add(new Option(text,value));
    select.value=level;select.onchange=()=>set(select.value);label.append(select);form.append(label);
    const style=document.createElement('style');style.textContent='.magnetism-setting{display:grid;gap:6px;margin:12px 0}.magnetism-setting select{min-height:44px;color:var(--ink);background:var(--surface);border:1px solid var(--border);border-radius:8px}#panStick[data-magnet=x]{box-shadow:inset 0 0 0 2px var(--accent)}#panStick[data-magnet=y]{box-shadow:inset 0 0 0 2px var(--accent)}#panStick[data-magnet=x]::after,#panStick[data-magnet=y]::after{content:"";position:absolute;pointer-events:none;background:var(--accent);opacity:.45}#panStick[data-magnet=x]::after{left:8%;right:8%;height:2px;top:50%}#panStick[data-magnet=y]::after{top:8%;bottom:8%;width:2px;left:50%}';document.head.append(style);
  });
  return {create,set,get:()=>level};
});
