const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Updates,newer,releaseInfo}=require('../src/updates.cjs');
const release={tag_name:'v1.8.0',body:'<!-- ptz-vision-update {"windows":"1.8.0","android":"1.5.0"} -->',assets:[{name:'PTZ-Vision-Desktop-Setup-Windows-x64.exe'},{name:'PTZ-Vision-Android.apk'}]};
test('update comparison is numeric and platform-specific, excluding drafts and prereleases',()=>{
 assert.equal(newer('1.10.0','1.9.9'),true);assert.equal(newer('1.8.0','1.8.0'),false);assert.equal(newer('1.7.9','1.8.0'),false);assert.equal(newer('1.8.1-beta','1.8.0'),false);assert.equal(newer('2.9999999999999999999.0','1.0.0'),false);
 assert.equal(releaseInfo(release,'1.4.0','android').available,true);assert.equal(releaseInfo(release,'1.5.0','android').available,false);assert.equal(releaseInfo(release,'1.7.0').available,true);
 for(const data of [{...release,prerelease:true},{...release,draft:true},{...release,assets:[]}])assert.equal(releaseInfo(data,'1.0.0').available,false);
 assert.equal(releaseInfo({...release,body:''},'1.0.0','android').available,false);
 assert.equal(releaseInfo({...release,html_url:'https://evil.invalid'},'1.7.0').url,'https://github.com/LuksMoreira/ptz-vision/releases/download/v1.8.0/PTZ-Vision-Desktop-Setup-Windows-x64.exe');
 assert(releaseInfo({...release,assets:[...release.assets,{name:'PTZ-Vision-Setup-Windows-x64.exe'}]},'1.7.0').url.endsWith('/PTZ-Vision-Setup-Windows-x64.exe'));
});
test('automatic checks default on, migrate legacy preferences once and respect future opt-out',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-updates-'));let calls=0;const fetchLatest=async()=>{calls++;return release;};const instances=[];
 try{
  await fs.writeFile(path.join(dir,'updates.json'),JSON.stringify({enabled:false}));
  const first=new Updates(dir,'1.7.0',fetchLatest);instances.push(first);await first.load();await Promise.all([first.check(),first.check()]);assert.equal(calls,1);assert.equal(first.public().enabled,true);assert.equal(first.public().available,true);assert.equal(first.public().checking,false);
  assert.equal(JSON.parse(await fs.readFile(first.file)).policyVersion,2);
  await first.configure(false);const disabled=new Updates(dir,'1.8.0',fetchLatest);instances.push(disabled);await disabled.load();assert.equal(calls,1);assert.equal(disabled.public().enabled,false);await disabled.check();assert.equal(calls,2);assert.equal(disabled.public().available,false);
 }finally{instances.forEach(u=>u.close());await fs.rm(dir,{recursive:true,force:true});}
});
test('automatic polling repeats while enabled and manual checks remain available when disabled',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-updates-timer-'));let calls=0;const u=new Updates(dir,'1.7.0',async()=>{calls++;return release;},{intervalMs:30});
 try{await u.load();await u.check();for(let i=0;i<30&&calls<2;i++)await new Promise(r=>setTimeout(r,10));assert(calls>=2);await u.configure(false);await u.pending;const before=calls;await new Promise(r=>setTimeout(r,100));assert.equal(calls,before);await u.check();assert.equal(calls,before+1);}finally{u.close();await fs.rm(dir,{recursive:true,force:true});}
});
test('errors do not expose the provider or erase an already available update',async()=>{
 let fail=false;const u=new Updates(os.tmpdir(),'1.7.0',()=>{if(fail)throw Error('GitHub api.github.com secret detail');return release;});await u.check();fail=true;const data=await u.check();assert.equal(data.available,true);assert(!/github|api\.|secret/i.test(data.message));assert.equal(data.checking,false);await u.check();assert.equal(u.public().checking,false);
});
