const {execFile}=require('node:child_process'),{promisify}=require('node:util'),path=require('node:path');
const {createHash}=require('node:crypto');const run=promisify(execFile);
async function windowsUsb(){
 const script="[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); $serial=@(Get-CimInstance Win32_SerialPort -ErrorAction SilentlyContinue); @(Get-CimInstance Win32_PnPEntity | Where-Object {($_.Present -ne $false) -and ($_.ConfigManagerErrorCode -ne 45) -and (($_.PNPDeviceID -like 'USB\\*') -or ($_.PNPClass -eq 'Ports'))} | ForEach-Object { $instance=$_.PNPDeviceID; $parent=$instance; $usb=$parent -like 'USB\\*'; for($i=0;$i -lt 4 -and !$usb;$i++){try{$parent=(Get-PnpDeviceProperty -InstanceId $parent -KeyName 'DEVPKEY_Device_Parent' -ErrorAction Stop).Data; $usb=$parent -like 'USB\\*'}catch{break}}; if($usb){$c='';if($_.PNPClass -in @('Camera','Image','Ports')){try{$c=(Get-PnpDeviceProperty -InstanceId $instance -KeyName 'DEVPKEY_Device_ContainerId' -ErrorAction Stop).Data.ToString();if($c -eq '00000000-0000-0000-0000-000000000000'){$c=''}}catch{}}; $com=($serial | Where-Object {$_.PNPDeviceID -eq $instance} | Select-Object -First 1 -ExpandProperty DeviceID); [pscustomobject]@{Name=$_.Name;PNPClass=$_.PNPClass;PNPDeviceID=$instance;Status=$_.Status;Container=$c;Com=$com}}}) | ConvertTo-Json -Compress";
 const {stdout}=await run(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:12000,maxBuffer:1048576});const result=JSON.parse(stdout||'[]');return Array.isArray(result)?result:[result];
}
const key=value=>createHash('sha256').update(value).digest('hex').slice(0,20);
function normalizeId(value){return String(value||'').toLowerCase().replace(/\\/g,'#');}

async function probeSerial(bridge,candidate,active=()=>true,progress=()=>{}){
 for(const baud of [9600,38400,115200,19200,57600,4800,2400])for(let unit=1;unit<=7;unit++){
  if(!active())return null;progress({com:candidate.com,baud,unit});
  try{const packet=Buffer.from([0x80+unit,9,6,0x12,255]).toString('hex');const text=(await bridge('serial',candidate.com,baud,packet,'1')).trim();
   if(!/^[0-9a-f]{22}$/i.test(text))continue;const reply=Buffer.from(text,'hex');
   if(reply[0]===((unit+8)<<4)&&(reply[1]&240)===80&&reply[10]===255&&[...reply.subarray(2,10)].every(n=>n<=15))return {...candidate,baud,unit};
  }catch{}
 }return null;
}
async function inventory({bridge,inspect=windowsUsb,confirmed=new Map()}){
 const errors=[];async function read(action){try{return JSON.parse(await bridge(action));}catch{errors.push('Não foi possível consultar '+(action==='list'?'as câmeras.':'as portas USB–serial.'));return [];}}
 const [rawDevices,rawPorts,pnp]=await Promise.all([read('list'),read('ports'),inspect().catch(()=>{errors.push('Não foi possível consultar os vínculos USB do Windows.');return [];})]);
 const serialCandidates=rawPorts.flatMap(com=>{const hardware=pnp.find(p=>p.PNPClass==='Ports'&&(p.Com===com||new RegExp('\\('+com+'\\)','i').test(p.Name||'')));return hardware?[{com,name:hardware.Name||com,key:hardware.PNPDeviceID,container:hardware.Container||''}]:[];});
 const serial=serialCandidates.map(c=>confirmed.get(c.key)).filter(Boolean),detected=[],devices=[];
 for(const device of rawDevices){const hardware=pnp.find(p=>normalizeId(device.id).includes(normalizeId(p.PNPDeviceID)));if(!hardware)continue;
  let axes=null;try{const result=JSON.parse(await bridge('status',device.id));if(Array.isArray(result.axes)&&result.axes.length===4)axes=result.axes.map(Boolean);}catch{}
  const linked=hardware.Container?serial.find(c=>c.container&&c.container===hardware.Container):null;
  if(!(axes?.[0]||axes?.[1])&&!linked)continue;
  devices.push(device);
  if(linked)detected.push({id:'camera:'+key(device.id),name:device.name,kind:'usb-serial-camera',mode:'serial',com:linked.com,baud:linked.baud,unit:linked.unit,previewDevice:device.id,confirmed:true,detail:'VISCA USB–serial confirmado · vídeo USB associado pelo Windows.'});
  else detected.push({id:'video:'+key(device.id),name:device.name,kind:'usb-ptz',mode:'uvc',device:device.id,axes,confirmed:true,detail:'PTZ UVC confirmado · '+['Pan','Tilt','Zoom','Foco'].filter((_,i)=>axes[i]).join(', ')});
 }
 for(const camera of serial)if(!detected.some(d=>d.com===camera.com))detected.push({id:'serial:'+camera.key,name:camera.name,kind:'usb-serial-camera',mode:'serial',com:camera.com,baud:camera.baud,unit:camera.unit,confirmed:true,detail:'VISCA USB–serial confirmado · '+camera.com+' · '+camera.baud+' baud · endereço '+camera.unit+'. Selecione o vídeo separadamente na aba Live.'});
 return {devices,ports:serial.map(c=>c.com),detected,errors,serialCandidates};
}
function createUsbDetector(options){let cached=null,pending=null,at=0,running=false,active=new Set(),progress=null;const confirmed=new Map(),checked=new Map();
 async function worker(candidates){if(running)return;running=true;try{for(const c of candidates){if(confirmed.has(c.key)||(checked.has(c.key)&&Date.now()-checked.get(c.key)<30000))continue;checked.set(c.key,Date.now());const camera=await probeSerial(options.bridge,c,()=>active.has(c.key),p=>{progress=p;});if(camera&&active.has(c.key))confirmed.set(c.key,camera);checked.set(c.key,Date.now());cached=null;}}finally{running=false;progress=null;}}
 const publicResult=result=>{const {serialCandidates,...data}=result;return {...data,serialScanning:running,serialProgress:progress};};
 return (request={})=>{if(request.refresh&&!running){cached=null;for(const k of checked.keys())if(!confirmed.has(k))checked.delete(k);}if(pending)return pending;if(cached&&Date.now()-at<4000)return Promise.resolve(publicResult(cached));pending=inventory({...options,confirmed}).then(result=>{active=new Set(result.serialCandidates.map(c=>c.key));for(const k of checked.keys())if(!active.has(k)){checked.delete(k);confirmed.delete(k);}cached=result;at=Date.now();worker(result.serialCandidates).catch(()=>{});return publicResult(result);}).finally(()=>pending=null);return pending;};
}
function captureSource(id,devices){const device=devices.find(d=>d.id===id);if(!device)throw Error('A câmera PTZ USB selecionada não está disponível ou não teve o controle confirmado.');if(!/^@device:[a-z]+:/i.test(device.id))throw Error('O driver não forneceu um identificador de captura compatível.');return {captureDevice:device.id.replace(/^@device:([a-z]+):/i,'@device_$1_')};}
module.exports={windowsUsb,inventory,createUsbDetector,captureSource,probeSerial};
