const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Updates,newer,releaseInfo}=require('../src/updates.cjs');
const release={tag_name:'v1.8.0',body:'<!-- ptz-vision-update {"windows":"1.8.0","android":"1.5.0"} -->',assets:[{name:'PTZ-Vision-Desktop-Setup-Windows-x64.exe'},{name:'PTZ-Vision-Android.apk'}]};
test('update comparison is numeric and platform-specific, excluding drafts and prereleases',()=>{
 assert.equal(newer('1.10.0','1.9.9'),true);assert.equal(newer('1.8.0','1.8.0'),false);assert.equal(newer('1.7.9','1.8.0'),false);assert.equal(newer('1.8.1-beta','1.8.0'),false);assert.equal(newer('2.9999999999999999999.0','1.0.0'),false);
 assert.equal(releaseInfo(release,'1.4.0','android').available,true);
 assert.equal(releaseInfo(release,'1.5.0','android').available,false,'Android compares 1.5.0, never Windows tag 1.8.0');
 assert.equal(releaseInfo(release,'1.7.0').available,true);
 assert.equal(releaseInfo({...release,prerelease:true},'1.0.0').available,false);
 assert.equal(releaseInfo({...release,draft:true},'1.0.0').available,false);
 assert.equal(releaseInfo({...release,assets:[]},'1.0.0').available,false);
 assert.equal(releaseInfo({...release,body:''},'1.0.0','android').available,false);
 assert.equal(releaseInfo({...release,html_url:'https://evil.invalid'},'1.7.0').url,'https://github.com/LuksMoreira/ptz-vision/releases/tag/v1.8.0');
});
test('checks stay opt-in, persist, run on startup and coalesce concurrent requests',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ptz-updates-'));let calls=0;const fetchLatest=async()=>{calls++;return release;};
 try{
  const first=new Updates(dir,'1.7.0',fetchLatest);await first.load();assert.equal(calls,0);assert.equal(first.public().enabled,false);
  await first.configure(true);const next=new Updates(dir,'1.7.0',fetchLatest);await next.load();await Promise.all([next.check(),next.check()]);assert.equal(calls,1);assert.equal(next.public().available,true);assert.equal(next.public().checking,false);
  await next.configure(false);const disabled=new Updates(dir,'1.8.0',fetchLatest);await disabled.load();assert.equal(calls,1);await disabled.check();assert.equal(calls,2);assert.equal(disabled.public().available,false);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('private repositories and network errors do not throw or leave checks stuck',async()=>{
 const u=new Updates(os.tmpdir(),'1.8.0',()=>{throw Error('Repositório privado');});
 const data=await u.check();assert.equal(data.available,false);assert.equal(data.message,'Repositório privado');assert.equal(data.checking,false);await u.check();assert.equal(u.public().checking,false);
});
