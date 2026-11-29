const {test}=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {RemoteControl}=require('../src/remote.cjs');
const {PcClient}=require('../src/pc-client.cjs');
const {PcPair,discoverComputers}=require('../src/pc-pair.cjs');
test('LAN discovery and confirmed pairing connect without exposing the long credential',{skip:process.platform!=='win32'},async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-pair-'));
 const local=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({id:'usb:test',connection:{mode:'uvc',device:'test'}}));});await new Promise(r=>local.listen(0,'127.0.0.1',r));
 const reserve=http.createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const port=reserve.address().port;await new Promise(r=>reserve.close(r));
 const remote=new RemoteControl(directory,local.address().port,port),client=new PcClient(path.join(directory,'client')),pair=new PcPair(client);
 try{await remote.configure(true);const target={host:'127.0.0.1',port};
  const result=await discoverComputers({ports:[port],addresses:['127.0.0.1'],includeSelf:true,timeout:200});assert(result.computers.some(pc=>pc.host===target.host&&pc.port===port));
  await assert.rejects(pair.start(target),'receiver must explicitly open pairing');pair.cancel();remote.openPairing();
  const pending=await pair.start(target);assert.equal(pending.state,'pending');assert.match(pending.code,/^\d{6}$/);assert.equal(remote.pairingState().requests[0].code,pending.code);assert.equal((await pair.poll(pending.id)).state,'pending');
  await assert.rejects(client.key(target),'not trusted before confirmation');remote.approvePair(pending.id);
  const approved=await pair.poll(pending.id);assert.deepEqual(approved,{state:'approved',...target});assert(!JSON.stringify(approved).includes(remote.key));assert(!(await fs.readFile(client.file,'utf8')).includes(remote.key));
  const reloaded=new PcPair(new PcClient(path.join(directory,'client')));assert.equal((await reloaded.start(target)).state,'approved','known PC reconnects without another code');
  await remote.configure(true,true);remote.openPairing();const request=await pair.start(target);pair.cancel();remote.approvePair(request.id);await assert.rejects(pair.poll(request.id),'cancelled session cannot complete');
 }finally{pair.cancel();remote.close();await new Promise(r=>local.close(r));await fs.rm(directory,{recursive:true,force:true});}
});
