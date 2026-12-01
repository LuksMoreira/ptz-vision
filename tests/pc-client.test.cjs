const {test}=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {PcClient,validTarget}=require('../src/pc-client.cjs');
const {RemoteControl}=require('../src/remote.cjs');
test('PC client uses authenticated remote control, preserves camera identity and protects its saved key',{skip:process.platform!=='win32'},async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-pc-client-'));const calls=[];
 const connection={mode:'uvc',device:'test-camera'},id='usb:test-camera';
 const local=http.createServer((req,res)=>{calls.push(req.url);assert.equal(req.headers['x-ptz-relayed'],'1');const url=new URL(req.url,'http://localhost');let data={id,camera:null,connection};if(url.pathname==='/motion')data={id,vector:{x:.2,y:0,z:0},display:{x:.8,y:0,z:0}};if(url.pathname==='/status')data={...data,ptz:true,axes:[true,true,true,true],focus:'manual',tracking:'Off',presetSupport:true};if(url.pathname==='/presets')data={camera:id,presets:[{id:'one',name:'Palco'}]};res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data));});
 await new Promise(r=>local.listen(0,'127.0.0.1',r));const remote=new RemoteControl(directory,local.address().port,0);let client;
 try{await remote.configure(true);const target={mode:'pc',host:'127.0.0.1',port:remote.server.address().port};client=new PcClient(path.join(directory,'source'));
 await client.configure(target,remote.key);assert(!(await fs.readFile(client.file,'utf8')).includes(remote.key),'key is encrypted');
 const status=await client.forward(target,'/status',false,'pc-test');assert.equal(status.ptz,true);
 await client.forward(target,'/joystick?x=.8&y=0&z=0&expectedConnection='+encodeURIComponent(JSON.stringify(target)),true,'pc-test');
 assert.deepEqual(JSON.parse(new URL(calls.at(-1),'http://test').searchParams.get('expectedConnection')),connection);
 const presets=await client.forward(target,'/presets?camera=pc-test',false,'pc-test');assert.equal(presets.presets[0].name,'Palco');assert.equal(new URL(calls.at(-1),'http://test').searchParams.get('camera'),id);
 await assert.rejects(client.forward(target,'/presets?camera=stale',false,'pc-test'));
 await assert.rejects(client.configure(target,'0'.repeat(64)));
 const reloaded=new PcClient(path.join(directory,'source'));assert.equal((await reloaded.forward(target,'/status',false,'pc-test')).tracking,'Off');
 const source=path.join(directory,'source');await fs.writeFile(path.join(source,'config.json'),JSON.stringify({connection:target,presets:[]}));
 const reservation=http.createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));const sourcePort=reservation.address().port;await new Promise(r=>reservation.close(r));
 const child=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'../src/servidor.cjs')],{env:{...process.env,RUNPU_SETTINGS_DIR:source,PTZ_VISION_PORT:String(sourcePort)},windowsHide:true,stdio:'ignore'});
 try{const base='http://127.0.0.1:'+sourcePort;let ready=false;for(let i=0;i<80;i++){try{ready=(await fetch(base+'/health')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,50));}assert(ready,'source PC service starts');
 const state=await (await fetch(base+'/status')).json();assert.equal(state.connection.mode,'pc');assert.equal(state.ptz,true);assert(!JSON.stringify(state).includes(remote.key));
 const mirrored=await (await fetch(base+'/motion')).json();assert.equal(mirrored.id,state.id);assert.equal(mirrored.display.x,.8);
 const command='/joystick?x=.5&y=0&z=0&expectedConnection='+encodeURIComponent(JSON.stringify(state.connection));assert.equal((await fetch(base+command,{method:'POST',headers:{Origin:base}})).status,200);
 const result=await (await fetch(base+'/presets?camera='+encodeURIComponent(state.id))).json();assert.equal(result.camera,state.id);assert.equal(result.presets[0].name,'Palco');
 assert.equal((await fetch(base+command,{method:'POST',headers:{Origin:'https://untrusted.example'}})).status,403);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));}
 await remote.configure(false);await assert.rejects(client.forward(target,'/stop',true,'pc-test'));
 }finally{remote.close();await new Promise(r=>local.close(r));await fs.rm(directory,{recursive:true,force:true});}
});
test('remote targets reject public addresses and invalid ports',()=>{
 for(const host of ['8.8.8.8','example.com','192.168.1.2@evil','::1'])assert(!validTarget({host,port:8759}));
 for(const port of [0,65536,NaN,'8759'])assert(!validTarget({host:'192.168.1.2',port}));assert(validTarget({host:'192.168.1.2',port:8759}));
});
