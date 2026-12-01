const { test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { readVector, panPacket, zoomPacket } = require('../src/joystick.cjs');

test('joystick validation, diagonals, proportional speed and neutral stop', () => {
  assert.deepEqual(readVector(new URLSearchParams('x=-1&y=0.5&z=0.25')), {x:-1,y:0.5,z:0.25});
  for (const bad of ['x=NaN&y=0&z=0','x=0&y=0','x=&y=0&z=0','x=1.01&y=0&z=0','x=0&y=-2&z=0']) {
    assert.equal(readVector(new URLSearchParams(bad)), null);
  }
  assert.deepEqual(panPacket({x:-1,y:0.5}), [1,6,1,18,9,1,1]);
  assert.deepEqual(panPacket({x:0,y:0}), [1,6,1,1,1,3,3]);
  assert.deepEqual(zoomPacket({z:1}), [1,4,7,0x27]);
  assert.deepEqual(zoomPacket({z:-1}), [1,4,7,0x37]);
  assert.deepEqual(zoomPacket({z:0}), [1,4,7,0]);
});

test('UVC vectors use finite steps and ONVIF sends and stops active axes independently', async () => {
  const vm = require('node:vm');
  const { promisify } = require('node:util');
  const steps=[], commands=[];
  const exec = () => {};
  exec[promisify.custom] = async (file,args) => { steps.push(args); return {stdout:''}; };
  class Onvif {
    async connect(){return this;}
    ptz={continuousMove:async args=>commands.push(['move',args]),stop:async args=>commands.push(['stop',args])};
  }
  const source=await fs.readFile(path.join(__dirname,'../src/conexoes.cjs'),'utf8');
  const context={module:{exports:{}},__dirname:path.join(__dirname,'../src'),process,Buffer,setTimeout,clearTimeout,
    require:name=>name==='node:child_process'?{execFile:exec}:name==='onvif'?{Onvif}:require(name)};
  vm.runInNewContext(source,context);
  const {uvcDriver,onvifDriver}=context.module.exports;
  const usb=uvcDriver({device:'mock-usb'});
  await usb.vector({x:-0.5,y:1,z:-1});await usb.vector({x:0,y:0,z:0});
  assert.deepEqual(JSON.parse(JSON.stringify(steps)),[['step','mock-usb','0','-1','9'],['step','mock-usb','1','1','18'],['step','mock-usb','2','-1','7']]);
  const ip=onvifDriver({host:'127.0.0.1',port:80,endpoint:'/onvif/device_service',profile:'profile1'});
  await ip.vector({x:0.5,y:-0.25,z:0});
  await ip.vector({x:0.5,y:-0.25,z:1});
  await ip.vector({x:0,y:0,z:1});
  await ip.vector({x:0,y:0,z:0});
  assert.deepEqual(JSON.parse(JSON.stringify(commands)),[
    ['move',{profileToken:'profile1',velocity:{panTilt:{x:0.5,y:-0.25}},timeout:1500}],
    ['move',{profileToken:'profile1',velocity:{panTilt:{x:0.5,y:-0.25},zoom:{x:1}},timeout:1500}],
    ['stop',{profileToken:'profile1',panTilt:true,zoom:false}],
    ['move',{profileToken:'profile1',velocity:{zoom:{x:1}},timeout:1500}],
    ['stop',{profileToken:'profile1',panTilt:true,zoom:true}]
  ]);
});

async function listen(server) {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  return server.address().port;
}

test('live HTTP service sends combined VISCA, independent release and watchdog stops', {timeout:15000}, async t => {
  const received = [];
  const camera = net.createServer(socket => {
    let packet=[];
    socket.on('data', chunk => {
      for (const b of chunk) {
        packet.push(b);
        if (b!==255) continue;
        received.push(packet);
        socket.write(Buffer.from([0x90,0x41,255]));
        packet=[];
      }
    });
  });
  const cameraPort = await listen(camera);
  const reservation = net.createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const remoteReservation=net.createServer();
  const remotePort=await listen(remoteReservation);
  await new Promise(resolve=>remoteReservation.close(resolve));
  const settings = await fs.mkdtemp(path.join(os.tmpdir(),'ptz-joystick-test-'));
  await fs.writeFile(path.join(settings,'config.json'),JSON.stringify({connection:{mode:'visca-tcp',host:'127.0.0.1',port:cameraPort,runpu:false}}));
  const child = spawn(process.execPath,[path.join(__dirname,'../src/servidor.cjs')], {
    env:{...process.env,PTZ_VISION_PORT:String(port),PTZ_REMOTE_PORT:String(remotePort),RUNPU_SETTINGS_DIR:settings},stdio:'pipe',windowsHide:true
  });
  let errors='';child.stderr.on('data',chunk=>errors+=chunk);
  t.after(async()=>{child.kill();await new Promise(resolve=>camera.close(resolve));});
  const origin=`http://127.0.0.1:${port}`;
  for(let i=0;i<70;i++){
    try{if((await fetch(origin+'/health')).status===204)break;}catch{}
    if(i===69)assert.fail('Service failed to start: '+errors);
    await delay(30);
  }
  const post = (query,headers={Origin:origin}) => fetch(origin+query,{method:'POST',headers});
  assert.equal((await post('/joystick?x=-1&y=0.5&z=1')).status,200);
  assert.deepEqual(received.slice(-2),[[0x81,1,6,1,18,9,1,1,255],[0x81,1,4,7,0x27,255]]);
  const visual=await (await fetch(origin+'/motion')).json();assert.deepEqual(visual.vector,{x:-1,y:.5,z:1});const beforeRead=received.length;await fetch(origin+'/motion');assert.equal(received.length,beforeRead,'observer reads never send camera commands');
  assert.equal((await post('/joystick?x=0&y=0&z=1')).status,200);
  assert.deepEqual(received.slice(-2),[[0x81,1,6,1,1,1,3,3,255],[0x81,1,4,7,0x27,255]]);
  assert.equal((await post('/joystick?x=0&y=0&z=0')).status,200);
  assert.deepEqual(received.slice(-2),[[0x81,1,6,1,1,1,3,3,255],[0x81,1,4,7,0,255]]);
  assert.equal((await post('/joystick?x=2&y=0&z=0')).status,400);
  assert.equal((await post('/joystick?x=0&y=0&z=0',{Origin:'http://other.invalid'})).status,404);
  await post('/joystick?x=1&y=1&z=-1');
  await delay(1750);
  assert.deepEqual(received.slice(-2),[[0x81,1,6,1,1,1,3,3,255],[0x81,1,4,7,0,255]],'watchdog stops pan/tilt and zoom');
  assert.deepEqual((await (await fetch(origin+'/motion')).json()).vector,{x:0,y:0,z:0});
  await post('/joystick?x=-1&y=0&z=1');
  assert.equal((await post('/release')).status,200);
  assert.deepEqual(received.slice(-2),[[0x81,1,6,1,1,1,3,3,255],[0x81,1,4,7,0,255]],'OBS release stops the joystick without a bogus axis');
  const obs = await (await fetch(origin+'/obs')).text();
  const desktop = await (await fetch(origin+'/')).text();
  assert.equal(obs,desktop);
  assert.match(obs,/id="panStick"/);
  assert.match(obs,/id="zoomStick"/);
  if(process.platform==='win32'){
    const {signature}=require('../src/remote.cjs');const {randomBytes}=require('node:crypto');
    const enabled=await (await post('/remote?enable')).json();assert.equal(enabled.enabled,true);
    async function remote(query,key=enabled.key){const time=String(Date.now()),nonce=randomBytes(16).toString('hex');return fetch(`http://127.0.0.1:${remotePort}`+query,{method:'POST',headers:{'X-PTZ-Time':time,'X-PTZ-Nonce':nonce,'X-PTZ-Signature':signature(key,'POST',query,time,nonce)}});}
    assert.equal((await remote('/joystick?x=-1&y=0.5&z=1')).status,200);
    assert.deepEqual(received.slice(-2),[[0x81,1,6,1,18,9,1,1,255],[0x81,1,4,7,0x27,255]],'phone gateway sends the same camera packets as OBS');
    await delay(1750);
    assert.deepEqual(received.slice(-2),[[0x81,1,6,1,1,1,3,3,255],[0x81,1,4,7,0,255]],'computer watchdog stops after phone heartbeats disappear');
    await post('/remote?rotate');assert.equal((await remote('/stop')).status,401,'rotating the key revokes the previous phone');
    const disabled=await (await post('/remote?disable')).json();assert.equal(disabled.enabled,false);
  }
});
