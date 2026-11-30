const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const net=require('node:net');
const {spawn}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const {validateSource,LiveProfile,JpegFrames}=require('../src/live.cjs');
test('USB preview source persists independently of the network URL',async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-usb-profile-'));
 try{const profile=new LiveProfile(directory);await profile.save({url:'',username:'',password:'',transport:'tcp',usbDevice:'@device:pnp:test'});const reloaded=new LiveProfile(directory);await reloaded.load();assert.equal(reloaded.public().usbDevice,'@device:pnp:test');await reloaded.save({url:'',username:'',password:'',transport:'tcp'});assert.equal(reloaded.public().usbDevice,'@device:pnp:test');await assert.rejects(reloaded.save({url:'',username:'',password:'',usbDevice:'bad\nname'}));}finally{await fs.rm(directory,{recursive:true,force:true});}
});

test('network video sources and fragmented JPEG frames',()=>{
  for(const value of ['rtsp://192.168.1.10/live','rtsps://cam.test/live','https://cam.test/video.mjpg','http://cam.test/live.m3u8','rtmp://cam.test/live','srt://cam.test:9000'])assert.equal(typeof validateSource(value),'string');
  for(const value of ['file:///etc/passwd','lavfi:testsrc2','rtsp://user:password@cam.test/live','rtsp://cam.test/live\nfoo'])assert.throws(()=>validateSource(value));
  const frames=[],parser=new JpegFrames(frame=>frames.push(Buffer.from(frame)));
  parser.push(Buffer.from([0,255]));parser.push(Buffer.from([216,1,2,255]));parser.push(Buffer.from([217,255,216,3,255,217]));
  assert.deepEqual(frames,[Buffer.from([255,216,1,2,255,217]),Buffer.from([255,216,3,255,217])]);
});

test('preview password is protected with Windows DPAPI and never returned',{skip:process.platform!=='win32'},async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-live-profile-'));
  const profile=new LiveProfile(directory);await profile.load();
  const output=await profile.save({url:'rtsp://192.0.2.5/live',username:'operator',password:'fixture-secret-123',transport:'tcp'});
  assert.equal(output.hasPassword,true);assert.equal(output.password,undefined);
  const disk=await fs.readFile(profile.file,'utf8');assert.ok(!disk.includes('fixture-secret-123'));
  const source=await profile.source(()=>{throw Error('unexpected ONVIF');},'192.0.2.5');
  assert.equal(new URL(source.url).password,'fixture-secret-123');
  await profile.save({url:'rtsp://192.0.2.6/live',username:'operator',password:'',transport:'udp'});
  assert.equal(profile.public().hasPassword,false,'changing host clears old credentials');
});

async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}

test('real FFmpeg demo streams JPEG and stops when the last viewer leaves',{skip:!process.env.PTZ_TEST_FFMPEG,timeout:25000},async t=>{
  const settings=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-live-server-')),port=await freePort(),origin=`http://127.0.0.1:${port}`;
  const child=spawn(process.execPath,[path.join(__dirname,'../src/servidor.cjs')],{env:{...process.env,PTZ_FFMPEG:process.env.PTZ_TEST_FFMPEG,PTZ_VISION_PORT:String(port),RUNPU_SETTINGS_DIR:settings},windowsHide:true,stdio:'ignore'});
  const abort=new AbortController();t.after(()=>{abort.abort();child.kill();});
  for(let i=0;i<60;i++){try{if((await fetch(origin+'/health')).status===204)break;}catch{}await delay(50);}
  assert.equal((await fetch(origin+'/live.css')).headers.get('content-type'),'text/css; charset=utf-8');
  assert.equal((await fetch(origin+'/live-ui.js')).headers.get('content-type'),'text/javascript; charset=utf-8');
  assert.equal((await fetch(origin+'/live/demo',{method:'POST',headers:{Origin:'http://wrong.invalid'}})).status,404);
  const start=await fetch(origin+'/live/demo',{method:'POST',headers:{Origin:origin}});
  assert.equal(start.status,200);const {video}=await start.json();
  assert.match(video,/^\/live\/video\?session=/);
  assert.equal((await fetch(origin+'/live/video?session=wrong')).status,404);
  const stream=await fetch(origin+video,{signal:abort.signal});assert.match(stream.headers.get('content-type'),/multipart\/x-mixed-replace/);
  const reader=stream.body.getReader();let bytes=Buffer.alloc(0),count=0;
  const timeout=setTimeout(()=>abort.abort(),10000);
  while(count<2){const part=await reader.read();assert.equal(part.done,false);bytes=Buffer.concat([bytes,part.value]);count=bytes.toString('latin1').split('Content-Type: image/jpeg').length-1;}
  clearTimeout(timeout);assert.ok(bytes.includes(Buffer.from([255,216])));
  const live=await(await fetch(origin+'/live/status')).json();assert.equal(live.state,'live');assert.equal(live.demo,true);
  abort.abort();await delay(2400);
  const idle=await(await fetch(origin+'/live/status')).json();assert.equal(idle.state,'idle');
});
