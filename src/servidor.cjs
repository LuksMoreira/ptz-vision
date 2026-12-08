const http = require('node:http');
const net = require('node:net');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { bridge, viscaTransport, uvcDriver, onvifDriver } = require('./conexoes.cjs');
const { readVector, panPacket, zoomPacket } = require('./joystick.cjs');
const { LiveProfile, LivePreview, secret } = require('./live.cjs');
const { discoverVisca,discoverTcp,discoverRtsp,describeRtsp } = require('./discovery.cjs');
const run = promisify(execFile);
const motionState=new (require('./motion-state.cjs').MotionState)();
const usbDetector=require('./usb-discovery.cjs').createUsbDetector({bridge});
const defaultCamera = net.isIPv4(process.env.PTZ_DEFAULT_CAMERA) ? process.env.PTZ_DEFAULT_CAMERA : '192.0.2.1';
const settingsDir = process.env.RUNPU_SETTINGS_DIR || path.join(process.env.LOCALAPPDATA || require('node:os').homedir(), 'RunpuPTZ');
const settingsFile = path.join(settingsDir, 'config.json');
const {PcClient,validTarget} = require('./pc-client.cjs');
const pcClient = new PcClient(settingsDir);
const {PcPair,discoverComputers}=require('./pc-pair.cjs');
const pcPair=new PcPair(pcClient);
let pcDiscovery;
const liveProfile = new LiveProfile(settingsDir);
const liveReady = liveProfile.load();
// Retain the startup error for the preview API without crashing camera controls.
liveReady.catch(() => {});
const livePreview = new LivePreview();
let connection = { mode:'visca-tcp', host:defaultCamera, port:5678, runpu:true };
let presets = [];
let discoveryPending;
function discoverCameras() {
  if (discoveryPending) return discoveryPending;
  const { Discovery } = require('onvif');
  const cameras = new Map();
  const found = (data, sender) => {
    const match = data.probeMatches?.probeMatch;
    for (const address of String(match?.XAddrs ?? '').trim().split(/\s+/)) {
      let url;
      try { url = new URL(address); } catch { continue; }
      if (!['http:','https:'].includes(url.protocol) || !net.isIPv4(url.hostname) ||
          url.hostname !== sender.address || !/^\/[A-Za-z0-9_./-]{1,150}$/.test(url.pathname) ||
          url.username || url.password || url.search || url.hash) continue;
      const secure = url.protocol === 'https:';
      cameras.set(url.href,{host:url.hostname,port:Number(url.port)||(secure?443:80),endpoint:url.pathname,secure,mode:'onvif'});
    }
  };
  const ignoreMalformedReply = () => {};
  Discovery.on('device',found);
  Discovery.on('error',ignoreMalformedReply);
  const onvif = Promise.resolve().then(()=>Discovery.probe({
    resolve:false,type:'udp4',timeout:3000,types:['dn:NetworkVideoTransmitter']
  })).catch(()=>{}).finally(()=>{
      Discovery.off('device',found);
      Discovery.off('error',ignoreMalformedReply);
    });
  discoveryPending = Promise.all([onvif,discoverVisca([connection.host]),discoverTcp([connection.host])])
    .then(async ([,udp,tcp])=>{
      const all=[...udp,...tcp,...cameras.values()],hosts=new Map();
      for(const camera of all)if(hosts.has(camera.host)||hosts.size<8)hosts.set(camera.host,camera);
      await Promise.all([...hosts].map(async([host,camera])=>{
        let streamUrl='';
        if(camera.mode==='onvif')try{
          const temporary=onvifDriver(camera);
          try{const uri=new URL(await temporary.stream());if(uri.protocol==='rtsp:'&&uri.hostname===host){uri.username='';uri.password='';if(await describeRtsp(uri.href))streamUrl=uri.href;}}finally{if(temporary.close)await temporary.close().catch(()=>{});}
        }catch{}
        if(!streamUrl)streamUrl=await discoverRtsp(host);
        let runpu=false;
        try{runpu=/^get_aimode=(Off|Single_Track|Frame_Track)\b/m.test(await cgi('param.cgi?get_aimode',host));}catch{}
        for(const item of all)if(item.host===host){if(streamUrl)item.streamUrl=streamUrl;item.runpu=runpu;}
      }));
      return {cameras:all.sort((a,b)=>a.host.localeCompare(b.host,'en',{numeric:true})||a.port-b.port)};
    })
    .finally(()=>{discoveryPending=undefined;});
  return discoveryPending;
}
try {
  const config = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  if (net.isIPv4(config.camera)) connection.host = config.camera;
  if (config.connection) connection = normalizeConnection(config.connection) ?? connection;
  if (Array.isArray(config.presets)) presets = config.presets.filter(preset =>
    preset && typeof preset.id === 'string' && typeof preset.name === 'string' &&
    typeof preset.camera === 'string' && validPreset(preset));
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Não foi possível ler a configuração:', error.message);
}
const address = '127.0.0.1';
const port = Number(process.env.PTZ_VISION_PORT) || 8758;
const origin = `http://${address}:${port}`;
const panelFile = path.join(__dirname, 'painel.html');
const {RemoteControl} = require('./remote.cjs');
const remoteControl = new RemoteControl(settingsDir,port,Number(process.env.PTZ_REMOTE_PORT)||8759);
const remoteReady = remoteControl.load();
const {Updates}=require('./updates.cjs');
const updates=new Updates(settingsDir,require('./version.json').windows);
const updatesReady=updates.load();
let remoteQueue=Promise.resolve();
const trackingModes = ['Off', 'Single_Track', 'Frame_Track'];
const directions = { left: [1,3], right: [2,3], up: [3,1], down: [3,2], stop: [3,3] };
const lens = {
  zoom: { register: 7, directions: { stop: 0, in: 0x20, out: 0x30 } },
  focus: { register: 8, directions: { stop: 0, far: 0x20, near: 0x30 } }
};
const timers = {};
let queue = Promise.resolve();
let driver = createDriver(connection);

function normalizeConnection(input) {
  const { mode, host } = input;
  if(mode==='pc'){const target={mode,host,port:Number(input.port),runpu:input.runpu===true};return validTarget(target)?target:null;}
  if (mode === 'uvc' && typeof input.device === 'string' && input.device.length > 0 && input.device.length <= 1024)
    return { mode, device:input.device };
  if (mode === 'serial' && /^COM(?:[1-9]\d{0,2})$/i.test(input.com) &&
      [2400,4800,9600,19200,38400,57600,115200].includes(Number(input.baud)) &&
      /^[1-7]$/.test(String(input.unit))) {
    return { mode, com:input.com.toUpperCase(), baud:Number(input.baud), unit:Number(input.unit) };
  }
  const port = Number(input.port);
  if (!net.isIPv4(host) || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (mode === 'onvif') {
    if (typeof input.endpoint !== 'string' || !/^\/[A-Za-z0-9_./-]{1,150}$/.test(input.endpoint) ||
        typeof input.profile !== 'string' || input.profile.length > 100) return null;
    return { mode, host, port, endpoint:input.endpoint, profile:input.profile, secure:input.secure === true, runpu:input.runpu === true };
  }
  if (!['visca-tcp','visca-udp','visca-sony'].includes(mode)) return null;
  const localPort = Number(input.localPort);
  if (mode === 'visca-sony' && (!Number.isInteger(localPort) || localPort < 0 || localPort > 65535)) return null;
  return { mode, host, port, ...(mode === 'visca-sony' ? {localPort} : {}), runpu:input.runpu === true };
}

function targetKey(target = connection) {
  switch (target.mode) {
    case 'pc': return `pc:${target.host}:${target.port}`;
    case 'uvc': return `usb:${target.device}`;
    case 'serial': return `serial:${target.com}:${target.unit}`;
    case 'onvif': return `onvif:${target.host}:${target.port}:${target.profile}`;
    default: return target.host;
  }
}

function settings() {
  return { camera:connection.host ?? null, id:targetKey(), connection };
}

function serialize(action) {
  const result = queue.then(action);
  queue = result.catch(() => {});
  return result;
}

function validPosition(position, length) {
  return Array.isArray(position) && position.length === length &&
    position.every(value => Number.isInteger(value) && value >= 0 && value <= 15);
}

async function readPosition(visca, command, length) {
  const reply = await visca(command, true);
  const position = reply.slice(2, -1);
  if (!validPosition(position, length)) throw new Error('A câmera retornou uma posição VISCA inválida');
  return position;
}

function validPreset(position) {
  if (position.usb) return Array.isArray(position.usb) && position.usb.length === 3 && position.usb.every(Number.isInteger);
  if (position.onvif) return [position.onvif.panTilt?.x, position.onvif.panTilt?.y, position.onvif.zoom?.x].every(Number.isFinite);
  return validPosition(position.panTilt, 8) && validPosition(position.zoom, 4);
}

function controllerKey() {
  const {mode,host,port,endpoint,profile,secure}=connection;
  if (mode==='serial'||mode==='uvc') return 'controller:'+targetKey();
  return 'controller:'+JSON.stringify([mode,host,port,endpoint,profile,secure]);
}

function requireCamera(url) {
  const expected = url.searchParams.get('expectedConnection');
  if (expected !== null && expected !== JSON.stringify(connection)) {
    const error = new Error('A câmera ativa mudou. Selecione a câmera novamente.');
    error.statusCode = 409;
    throw error;
  }
}

function cameraPresets(key = targetKey()) {
  return presets.filter(preset => preset.camera === key).map(({ id, name }) => ({ id, name }));
}

async function saveConfig(nextConnection, nextPresets) {
  await fs.promises.mkdir(settingsDir, { recursive: true });
  const pendingFile = path.join(settingsDir, `config-${process.pid}.tmp`);
  await fs.promises.writeFile(pendingFile, JSON.stringify({ camera: nextConnection.host ?? null,
    connection:nextConnection, presets:nextPresets }) + '\n');
  await fs.promises.rename(pendingFile, settingsFile);
  presets = nextPresets;
}

function createDriver(target) {
  if(target.mode==='pc')return {move:()=>pcClient.request(target,'/stop',true),close:async()=>{}};
  if (target.mode === 'uvc') return uvcDriver(target);
  if (target.mode === 'onvif') return onvifDriver(target);
  const visca = viscaTransport(target);
  async function focusStatus() {
    const reply = await visca([9, 4, 0x38], true);
    return { 2:'auto', 3:'manual' }[reply[2]] ?? null;
  }
  return {
    async status() {
      await visca([9, 6, 0x12], true);
      const focus = await focusStatus().catch(() => null);
      return { focus, axes:[true,true,true,!!focus], presetSupport:true };
    },
    async move(axis, direction, speed) {
      if (axis === 'pan') {
        await visca([1, 6, 1, speed, speed, ...directions[direction]]);
      } else {
        const { register, directions } = lens[axis];
        const opcode = directions[direction] + (direction === 'stop' ? 0 : speed);
        await visca([1, 4, register, opcode]);
      }
    },
    async vector(value) {
      // Stop the other axis even when only one thumb is released.
      try { await visca(panPacket(value)); }
      finally { await visca(zoomPacket(value)); }
    },
    async focus(mode) {
      await visca([1, 4, 0x38, mode === 'auto' ? 2 : 3], true);
      return focusStatus();
    },
    async capture() {
      const panTilt = await readPosition(visca, [9, 6, 0x12], 8);
      const zoom = await readPosition(visca, [9, 4, 0x47], 4);
      return { panTilt, zoom };
    },
    async recall(preset) {
      await visca([1, 6, 2, 8, 8, ...preset.panTilt]);
      await visca([1, 4, 0x47, ...preset.zoom]);
    },
  };
}

let trackingCredentials;
async function cgi(endpoint, target = connection.host) {
  let login = process.env.PTZ_LOGIN;
  if (!login) {
    if (!trackingCredentials) {
      trackingCredentials = fs.promises.readFile(path.join(settingsDir,'tracking-login.json'),'utf8')
        .then(JSON.parse).then(async saved => ({host:saved.host,login:await secret(saved.secret,true)}))
        .catch(()=>null);
    }
    const saved = await trackingCredentials;
    if (saved?.host === target) login = saved.login;
  }
  if (!login) {
    await liveReady;
    const preview = liveProfile.value;
    if (preview.url && new URL(preview.url).hostname === target && preview.username)
      login = preview.username + ':' + (preview.secret ? await secret(preview.secret, true) : '');
  }
  login ||= process.env.PTZ_ONVIF_LOGIN || ':';
  const curl = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe');
  const { stdout } = await run(curl, [
    '--silent', '--show-error', '--fail', '--max-time', '3', '--digest', '--user',
    login, `http://${target}/cgi-bin/${endpoint}`
  ], { windowsHide: true });
  return stdout;
}

async function trackingStatus(target) {
  const result = await cgi('param.cgi?get_aimode', target);
  return require('./tracking.cjs').parseTracking(result);
}

async function move(axis, direction, speed) {
  clearTimeout(timers[axis]);
  if (direction !== 'stop') {
    const timer = setTimeout(() => {
      serialize(() => {
        if (timers[axis] === timer) return move(axis, 'stop', 1);
      }).catch(console.error);
    }, 1500);
    timers[axis] = timer;
  } else {
    delete timers[axis];
  }
  await driver.move(axis, direction, speed);
}

async function stopAll() {
  motionState.set({x:0,y:0,z:0});
  clearTimeout(timers.joystick);
  delete timers.joystick;
  try {
    await move('pan', 'stop', 1);
  } finally {
    try {
      await move('zoom', 'stop', 1);
    } finally {
      if (timers.focus) await move('focus', 'stop', 1);
    }
  }
}

async function joystick(value,display) {
  clearTimeout(timers.joystick);
  const timer = setTimeout(() => {
    serialize(() => {
      if (timers.joystick === timer) return stopAll();
    }).catch(console.error);
  }, 1500);
  timers.joystick = timer;
  await driver.vector(value);
  motionState.set(value,display);
  if (value.x === 0 && value.y === 0 && value.z === 0 && timers.joystick === timer) {
    clearTimeout(timer);
    delete timers.joystick;
  }
}

const server = http.createServer(async (req, res) => {
  function json(code, data) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
  if (req.headers.host !== `${address}:${port}`) return json(403, {});
  if(req.method==='GET'&&req.url==='/updates'){
    if(req.headers['sec-fetch-site']==='cross-site')return json(403,{});
    await updatesReady;return json(200,updates.public());
  }
  if(req.method==='POST'&&req.headers.origin===origin&&/^\/updates\?(check|enable|disable)$/.test(req.url)){
    try{await updatesReady;const action=req.url.split('?')[1];return json(200,action==='check'?await updates.check():await updates.configure(action==='enable'));}
    catch{return json(502,{error:'Não foi possível salvar a preferência de atualização.'});}
  }
  if(req.url==='/remote'&&req.method==='GET'){
    if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==origin))return json(403,{});
    await remoteReady;return json(200,remoteControl.public());
  }
  if(req.url.startsWith('/remote/pair')){
    if((req.headers.origin&&req.headers.origin!==origin)||req.headers['sec-fetch-site']==='cross-site')return json(403,{});
    await remoteReady;
    if(req.method==='GET'&&req.url==='/remote/pair')return json(200,remoteControl.pairingState());
    if(req.method==='POST'&&req.headers.origin===origin){
      try{
        if(req.url==='/remote/pair')return json(200,remoteControl.openPairing());
        const match=/^\/remote\/pair\?approve=([a-f0-9]{32})$/.exec(req.url);
        if(match)return json(200,remoteControl.approvePair(match[1]));
      }catch(error){return json(409,{error:error.message});}
    }
    return json(404,{});
  }
  if(req.method==='POST'&&req.headers.origin===origin&&/^\/remote\?(enable|disable|rotate)$/.test(req.url)){
    try{
      await remoteReady;
      const action=req.url.split('?')[1];
      const result=remoteQueue.then(async()=>{
        if(action==='disable'||action==='rotate')await serialize(stopAll).catch(()=>{});
        return remoteControl.configure(action==='rotate'?remoteControl.enabled:action==='enable',action==='rotate');
      });
      remoteQueue=result.catch(()=>{});return json(200,await result);
    }catch{return json(502,{error:'Não foi possível ativar o acesso. Confira se a porta 8759 está livre.'});}
  }
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(204, { 'X-PTZ-Vision': '1', 'Cache-Control': 'no-store' });
    return res.end();
  }
  try {
    const liveUrl = new URL(req.url, origin);
    if(liveUrl.pathname.startsWith('/pc/')){
      if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==origin)||(req.method==='POST'&&req.headers.origin!==origin))return json(403,{});
      if(req.method==='POST'&&liveUrl.pathname==='/pc/discover'){
        if(!pcDiscovery)pcDiscovery=discoverComputers({ports:[Number(liveUrl.searchParams.get('port'))]}).finally(()=>{pcDiscovery=null;});
        return json(200,await pcDiscovery);
      }
      if(req.method==='POST'&&liveUrl.pathname==='/pc/pair/start')return json(200,await pcPair.start({host:liveUrl.searchParams.get('host'),port:Number(liveUrl.searchParams.get('port'))}));
      if(req.method==='GET'&&liveUrl.pathname==='/pc/pair/status')return json(200,await pcPair.poll(liveUrl.searchParams.get('id')));
      if(req.method==='POST'&&liveUrl.pathname==='/pc/pair/cancel')return json(200,pcPair.cancel());
      return json(404,{});
    }
    const pcPaths=new Set(['/motion','/status','/presets','/presets/recall','/presets/delete','/joystick','/stop','/release','/move','/focus','/tracking']);
    if(connection.mode==='pc'&&pcPaths.has(liveUrl.pathname)){
      if(req.headers['x-ptz-relayed'])return json(409,{error:'O computador remoto precisa controlar uma câmera diretamente.'});
      if(req.headers['sec-fetch-site']==='cross-site'||(req.method==='POST'&&req.headers.origin!==origin))return json(403,{});
      if(!['GET','POST'].includes(req.method))return json(404,{});
      requireCamera(liveUrl);
      try{
        const data=await pcClient.forward(connection,req.url,req.method==='POST',targetKey());
        if(liveUrl.pathname==='/motion')return json(200,{...data,id:targetKey()});
        if(liveUrl.pathname==='/status'){
          connection.runpu=data.tracking!=null;
          return json(200,{...data,id:targetKey(),camera:connection.host,remoteConnection:data.connection,connection});
        }
        if(liveUrl.pathname.startsWith('/presets'))data.camera=targetKey();
        return json(200,data);
      }catch(error){if(liveUrl.pathname==='/status')return json(200,{...settings(),ptz:false,axes:[false,false,false,false],focus:null,tracking:null,presetSupport:false,failure:error.message});throw error;}
    }

    if (req.method === 'GET' && liveUrl.pathname.startsWith('/live/')) {
      if (req.headers['sec-fetch-site'] === 'cross-site') return json(403, {});
      if (liveUrl.pathname === '/live/settings') { await liveReady;return json(200,liveProfile.public()); }
      if (liveUrl.pathname === '/live/status') return json(200,livePreview.status());
      if (liveUrl.pathname === '/live/frame') return json(200,livePreview.mobileFrame(liveUrl.searchParams.get('session')));
      if (liveUrl.pathname === '/live/video') {
        if (!livePreview.attach(liveUrl.searchParams.get('session'),res)) return json(404,{error:'Reconecte o preview.'});
        return;
      }
    }
    if (req.method === 'GET' && (req.url === '/' || req.url === '/obs')) {
      const html = await fs.promises.readFile(panelFile);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }
    if (req.method === 'GET' && ['/updates-ui.js','/obs-controls.js','/motion-ui.js','/usb-ui.js','/pc-ui.js','/axis-magnet.js','/live.css','/live-ui.js','/layout-editor.css','/layout-editor.js'].includes(req.url)) {
      const file=await fs.promises.readFile(path.join(__dirname,req.url.slice(1)));
      res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store'});
      return res.end(file);
    }
    if(req.method==='GET'&&req.url==='/motion'){if(req.headers['sec-fetch-site']==='cross-site')return json(403,{});return json(200,{id:targetKey(),...motionState.get()});}
    if (req.method === 'GET' && req.url === '/settings') return json(200, settings());
    if (req.method === 'GET' && liveUrl.pathname === '/presets') {
      requireCamera(liveUrl);
      const key=liveUrl.searchParams.get('controller')==='true' ? controllerKey() : targetKey();
      return json(200,{camera:targetKey(),presets:cameraPresets(key)});
    }
    if(req.method==='GET'&&liveUrl.pathname==='/usb/discover'){if(req.headers['sec-fetch-site']==='cross-site')return json(403,{});return json(200,await usbDetector({refresh:liveUrl.searchParams.get('refresh')==='1'}));}
    if (req.method === 'GET' && req.url === '/devices') {
      const data=await usbDetector();return json(200,{devices:data.devices,ports:data.ports});
    }
    if (req.method === 'GET' && req.url === '/stream') {
      const uri = await serialize(async () => {
        if (!driver.stream) throw new Error('Selecione ONVIF para consultar a URL RTSP.');
        return driver.stream();
      });
      if (typeof uri !== 'string' || !/^rtsps?:\/\//i.test(uri)) throw new Error('A câmera não forneceu uma URL RTSP.');
      return json(200, { uri });
    }
    if (req.method === 'GET' && req.url === '/status') {
      const { status, capabilities, tracking, failure } = await serialize(async () => {
        const status = settings();
        const selected = connection;
        const tracking = selected.host ? trackingStatus(selected.host).then(mode => {
          if (connection === selected) connection.runpu = true;
          return mode;
        }).catch(() => { if (connection === selected) connection.runpu = false; return null; }) : null;
        try { return { status, capabilities:await driver.status(), tracking }; }
        catch (error) { return { status, tracking, failure:error.message }; }
      });
      const axes = capabilities?.axes ?? [false,false,false,false];
      return json(200, { ...status, ptz:!!capabilities, focus:capabilities?.focus ?? null,
        axes, presetSupport:capabilities?.presetSupport ?? axes.slice(0,3).every(Boolean),
        failure, tracking:await tracking });
    }
    if (req.method !== 'POST' || req.headers.origin !== origin) return json(404, {});
    const url = new URL(req.url, origin);
    if (url.pathname === '/discover') return json(200,await discoverCameras());
    if (url.pathname === '/live/settings') {
      await liveReady;
      if (!req.headers['content-type']?.startsWith('application/json')) return json(400,{error:'Configuração de vídeo inválida.'});
      let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>8192)return json(413,{error:'Configuração muito grande.'});}
      const result=await liveProfile.save(JSON.parse(body));
      livePreview.stop();return json(200,result);
    }
    if (url.pathname === '/live/start') {
      await liveReady;
      const selectedCapture=liveProfile.value.usbDevice|| (connection.mode==='uvc'?connection.device:'');
      if(selectedCapture&&selectedCapture!=='network'){if(selectedCapture==='obs'){const session=livePreview.start({obsVirtualCamera:true});return json(200,{video:`/live/video?session=${session}`});}const devices=(await usbDetector()).devices;const source=require('./usb-discovery.cjs').captureSource(selectedCapture,devices);const session=livePreview.start(source);return json(200,{video:`/live/video?session=${session}`});}
      if(!liveProfile.public().url&&connection.mode.startsWith('visca-')){
        const detected=await discoverRtsp(connection.host);
        if(detected)await liveProfile.save({url:detected,username:'',password:'',transport:'tcp'});
      }
      const useObs = url.searchParams.get('mobile')==='true' && !liveProfile.public().url && ['uvc','serial'].includes(connection.mode);
      const source=useObs ? {obsVirtualCamera:true} : await liveProfile.source(()=>serialize(async()=>{
        if(!driver.stream)throw new Error('Informe a URL do vídeo ou selecione ONVIF para consulta automática.');
        return driver.stream();
      }),connection.host);
      const session=livePreview.start(source);
      return json(200,{video:`/live/video?session=${session}`});
    }
    if (url.pathname === '/live/demo') {
      const session=livePreview.start({demo:true});
      return json(200,{video:`/live/video?session=${session}`,demo:true});
    }
    if (url.pathname === '/release') {
      await serialize(async () => {
        if (timers.joystick) await stopAll();
        else for (const axis of Object.keys(timers)) await move(axis, 'stop', 1);
      });
      return json(200, {});
    }
    if (['/presets', '/presets/recall', '/presets/delete'].includes(url.pathname)) {
      const { pathname, searchParams } = url;
      const result = await serialize(async () => {
        requireCamera(url);
        const controller = searchParams.get('controller') === 'true';
        const key = controller ? controllerKey() : targetKey();
        if (searchParams.get('camera') !== targetKey()) {
          return { code: 409, error: 'A conexão mudou. Abra a aba Presets novamente.' };
        }
        if (pathname === '/presets') {
          const name = searchParams.get('name')?.trim();
          if (!name || name.length > 60) return { code: 400, error: 'Digite um nome com até 60 caracteres.' };
          if (controller && !/^Controladora [1-6]$/.test(name)) return {code:400,error:'Posição inválida.'};
          if (!controller && cameraPresets(key).some(preset => preset.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
            return { code: 409, error: 'Já existe um preset com esse nome para esta câmera.' };
          }
          await stopAll();
          const position = await driver.capture();
          if (!validPreset(position)) throw new Error('A câmera retornou uma posição inválida.');
          const retained = controller ? presets.filter(preset => preset.camera !== key || preset.name !== name) : presets;
          await saveConfig(connection, [...retained, { id:randomUUID(), camera:key, name, ...position }]);
        } else {
          const preset = presets.find(entry => entry.camera === key && entry.id === searchParams.get('id'));
          if (!preset) return { code: 404, error: 'Preset não encontrado.' };
          if (pathname === '/presets/delete') {
            await saveConfig(connection, presets.filter(entry => entry !== preset));
          } else {
            await stopAll();
            await driver.recall(preset);
          }
        }
        return { code:200, camera:targetKey(), presets:cameraPresets(key) };
      });
      const { code, ...data } = result;
      return json(code, data);
    }
    if (url.pathname === '/settings') {
      const fields = Object.fromEntries(url.searchParams);
      const candidate = normalizeConnection({ ...fields, mode:fields.mode || 'visca-tcp',
        host:(fields.host || fields.camera)?.trim(),
        port:fields.port || (!fields.mode ? 5678 : undefined), runpu:fields.runpu === 'true' || !fields.mode,
        secure:fields.secure === 'true' });
      if (!candidate) return json(400, { error:'Verifique o endereço, a porta ou o dispositivo selecionado.' });
        if(fields.previewUrl){
          const video=new URL(fields.previewUrl);
          if(video.protocol!=='rtsp:'||video.hostname!==candidate.host||video.username||video.password)return json(400,{error:'O vídeo detectado deve usar o mesmo IP da câmera.'});
        }
      if(candidate.mode==='pc'){
        if(candidate.port===remoteControl.port&&['127.0.0.1',...remoteControl.public().addresses].includes(candidate.host))return json(400,{error:'Escolha outro computador, não este mesmo PC.'});
        await pcClient.configure(candidate,fields.pcKey);
      }
      if(fields.usbPreviewDevice){require('./usb-discovery.cjs').captureSource(fields.usbPreviewDevice,(await usbDetector()).devices);}
      const saved = await serialize(async () => {
        if (JSON.stringify(candidate) === JSON.stringify(connection)) return settings();
        if (Object.keys(timers).length) await stopAll();
        if(connection.mode==='pc')await pcClient.request(connection,'/stop',true).catch(()=>{});
        await saveConfig(candidate, presets);
        if (driver.close) await driver.close().catch(() => {});
        connection = candidate;
        driver = createDriver(connection);
        livePreview.stop();
        return settings();
      });
        if(fields.previewUrl){
          await liveReady;
          await liveProfile.save({url:fields.previewUrl,username:'',password:'',transport:'tcp'});
          livePreview.stop();
        }
      if(fields.usbPreviewDevice){const devices=(await usbDetector()).devices;require('./usb-discovery.cjs').captureSource(fields.usbPreviewDevice,devices);await liveReady;await liveProfile.save({...liveProfile.public(),password:'',usbDevice:fields.usbPreviewDevice});livePreview.stop();}
      return json(200, saved);
    }
    if (url.pathname === '/stop') {
      await serialize(() => { requireCamera(url); return stopAll(); });
      return json(200, {});
    }
    if (url.pathname === '/joystick') {
      const value = readVector(url.searchParams);
      if (!value) return json(400, { error: 'Posição do joystick inválida.' });
      await serialize(() => { requireCamera(url); return joystick(value,{x:url.searchParams.get('ux'),y:url.searchParams.get('uy'),z:url.searchParams.get('uz')}); });
      return json(200, {});
    }
    if (url.pathname === '/focus') {
      const mode = url.searchParams.get('mode');
      if (!['auto', 'manual'].includes(mode)) return json(400, { error: 'Modo de foco inválido' });
      const actual = await serialize(async () => {
        requireCamera(url);
        if (timers.focus) await move('focus', 'stop', 1);
        if (!driver.focus) throw new Error('Esta conexão não oferece ajuste de foco.');
        return driver.focus(mode);
      });
      if (actual !== mode) return json(502, { error: 'A câmera não confirmou o modo de foco' });
      return json(200, { focus: actual });
    }
    if (url.pathname === '/tracking') {
      const mode = url.searchParams.get('mode');
      if (!trackingModes.includes(mode)) return json(400, { error: 'Modo inválido' });
      const actual = await serialize(async () => {
        requireCamera(url);
        await trackingStatus(); // Confirm support before sending a tracking command.
        await stopAll();
        const result = JSON.parse(await cgi(`ptzctrl.cgi?post_aimode&${mode}`));
        if (String(result.status) !== '200') throw new Error('A câmera recusou o modo de rastreamento');
        let actual;
        for (let attempt = 0; attempt < 10; attempt++) {
          actual = await trackingStatus();
          if (actual === mode) return actual;
          await delay(200);
        }
        return actual;
      });
      if (actual !== mode) return json(502, { error: 'A câmera não confirmou o modo solicitado', tracking: actual });
      return json(200, { tracking: actual });
    }
    if (url.pathname === '/move') {
      const axis = url.searchParams.get('axis');
      const direction = url.searchParams.get('direction');
      const speed = Number(url.searchParams.get('speed'));
      const valid = axis === 'pan' ? Object.keys(directions) : Object.keys(lens[axis]?.directions ?? {});
      if (!valid.includes(direction) || !Number.isInteger(speed) || speed < 1 || speed > (axis === 'pan' ? 18 : 7)) {
        return json(400, { error: 'Movimento inválido' });
      }
      await serialize(() => { requireCamera(url); return move(axis, direction, speed); });
      return json(200, {});
    }
    return json(404, {});
  } catch (error) {
    const message = error.cmd ? 'Falha ao acessar a interface da câmera' : error.message;
    return json(error.statusCode === 409 ? 409 : 502, { error: message });
  }
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true });
  } else {
    console.error(error.message);
    process.exitCode = 1;
  }
});
server.listen(port, address, () => {
  console.log(`PTZ Vision disponível em ${origin}`);
  if (process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true });
  }
});

process.on('exit',()=>livePreview.stop());
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{livePreview.stop();server.close();process.exit(0);});
