const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const os=require('node:os');
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {RemoteControl,privateAddress,signature}=require('../src/remote.cjs');
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));

test('LAN commands require valid signed requests; replay, stale timestamps, origins and settings writes are rejected',async()=>{
  const received=[];
  const backend=http.createServer((req,res)=>{received.push({url:req.url,method:req.method,origin:req.headers.origin});res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,connection:{mode:'uvc',device:'fixture'},axes:[true,true,true,true]}));});
  const port=await listen(backend),remote=new RemoteControl(os.tmpdir(),port,0);remote.key=randomBytes(32).toString('hex');
  await remote.start();const remotePort=remote.server.address().port;
  const url=`http://127.0.0.1:${remotePort}`;
  function headers(method,route,key=remote.key,time=String(Date.now()),nonce=randomBytes(16).toString('hex')){return {'X-PTZ-Time':time,'X-PTZ-Nonce':nonce,'X-PTZ-Signature':signature(key,method,route,time,nonce)};}
  try{
    assert.equal((await fetch(url+'/status')).status,401);
    const h=headers('GET','/status');assert.equal((await fetch(url+'/status',{headers:h})).status,200);
    assert.equal((await fetch(url+'/status',{headers:h})).status,401);
    assert.equal((await fetch(url+'/status',{headers:headers('GET','/status','0'.repeat(64))})).status,401);
    assert.equal((await fetch(url+'/status',{headers:headers('GET','/status',remote.key,String(Date.now()-60000))})).status,401);
    assert.equal((await fetch(url+'/status',{headers:{...headers('GET','/status'),Origin:'http://evil.invalid'}})).status,403);
    assert.equal((await fetch(url+'/settings?mode=uvc',{method:'POST',headers:headers('POST','/settings?mode=uvc')})).status,404);
    assert.equal((await fetch(url+'/remote',{headers:headers('GET','/remote')})).status,404);
    assert.equal((await fetch(url+'/live/settings',{headers:headers('GET','/live/settings')})).status,404);
    for(const route of ['/joystick?x=0.5&y=-0.3&z=1','/stop','/release','/focus?mode=auto','/presets/recall?camera=usb%3Afixture&id=one']){
      assert.equal((await fetch(url+route,{method:'POST',headers:headers('POST',route)})).status,200);
      assert.equal(received.at(-1).url,route);assert.equal(received.at(-1).origin,`http://127.0.0.1:${port}`);
    }
    assert.equal(received.length,6,'Only authorized camera routes reach the local service');
  }finally{remote.close();backend.closeAllConnections();await new Promise(r=>backend.close(r));}
});

test('remote addresses stay on private LAN ranges',()=>{
  for(const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','172.31.255.1','192.168.1.2','::ffff:192.168.1.2'])assert.equal(privateAddress(ip),true,ip);
  for(const ip of ['8.8.8.8','0.0.0.0','172.15.1.1','172.32.0.1','192.168.999.1','::1','example.com'])assert.equal(privateAddress(ip),false,ip);
});

test('remote key is protected at rest, reloads and can be revoked', {skip:process.platform!=='win32'},async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-remote-test-'));
  const r=new RemoteControl(dir,1,0);
  try{
    const first=await r.configure(true);assert.equal(first.enabled,true);const saved=await fs.readFile(r.file,'utf8');assert.ok(!saved.includes(first.key));r.close();
    const loaded=new RemoteControl(dir,1,0);await loaded.load();assert.equal(loaded.key,first.key);assert.equal(loaded.enabled,true);
    const rotated=await loaded.configure(true,true);assert.notEqual(rotated.key,first.key);await loaded.configure(false);assert.equal(loaded.enabled,false);assert.equal(loaded.server,null);
  }finally{r.close();await fs.rm(dir,{recursive:true,force:true});}
});
