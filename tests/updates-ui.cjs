const {chromium}=require(process.env.PTZ_PLAYWRIGHT||'playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.PTZ_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});try{
 const root=path.resolve(__dirname,'..');
 for(const mode of ['desktop','obs','android']){
  const mobile=mode==='android',p=await browser.newPage({viewport:{width:800,height:650}}),errors=[],actions=[];let enabled=true,available=false;
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{const real=window.setInterval;window.setInterval=(fn,ms,...args)=>{if(ms===10000)window.runUpdatePoll=fn;return real(fn,ms,...args);};});
  if(mobile){const py=fs.readFileSync(root+'/android/tests/test_ui.py','utf8');await p.addInitScript(py.split("page.add_init_script('''")[1].split("''')")[0]+`
   window.autoAvailable=false;window.updateCalls=0;window.updateOpened=false;
   window.autoState=()=>({enabled:localStorage.getItem('updates-auto')!=='false',current:'1.9.20',latest:'99.0.0',available:autoAvailable,url:'https://github.com/LuksMoreira/ptz-vision/releases/download/v99.0.0/PTZ-Vision-Android.apk',message:'Você está usando a versão mais recente disponível.'});
   PtzAndroid.updatesRead=()=>JSON.stringify(autoState());PtzAndroid.updatesSetEnabled=v=>{localStorage.setItem('updates-auto',String(v));return JSON.stringify(autoState());};PtzAndroid.updatesCheck=()=>{updateCalls++;autoAvailable=true;setTimeout(()=>ptzUpdatesState({...autoState(),message:'Nova versão 99.0.0 disponível.'}),25);};PtzAndroid.updatesOpen=()=>{updateOpened=true;};
  `);}
  else if(mode==='desktop')await p.addInitScript('window.ptzVisionDesktop=true');
  await p.route('**/*',route=>{const u=new URL(route.request().url()),file=['/','/obs'].includes(u.pathname)?'painel.html':u.pathname.slice(1);
   if(/\.(html|js|css)$/.test(file)&&fs.existsSync(root+'/src/'+file))return route.fulfill({body:fs.readFileSync(root+(mobile&&file==='painel.html'?'/android/assets/':'/src/')+file),contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript'});
   if(u.pathname==='/updates'){
    if(route.request().method()==='POST')actions.push(u.search.slice(1));if(u.search==='?enable')enabled=true;if(u.search==='?disable')enabled=false;if(u.search==='?check')available=true;
    return route.fulfill({json:{enabled,current:'1.9.20',latest:'99.0.0',available,url:'https://github.com/LuksMoreira/ptz-vision/releases/download/v99.0.0/PTZ-Vision-Setup-Windows-x64.exe',message:available?'Nova versão 99.0.0 disponível.':'Você está usando a versão mais recente disponível.'}});
   }
   const connection={mode:'visca-tcp',host:'192.0.2.1',port:5678,runpu:false};return route.fulfill({json:{id:connection.host,camera:connection.host,connection,ptz:false,axes:[false,false,false,false],presets:[]}});
  });
  await p.goto(mobile?'https://ptzvision.local/':'http://127.0.0.1:8758/'+(mode==='obs'?'obs':''));await p.waitForTimeout(250);
  assert.equal(actions.filter(a=>a==='check').length,0,'UI startup reads state instead of duplicating service network checks');
  if(mobile)await p.locator('#openSettings').click();else if(mode==='obs'){await p.locator('#compactSettings').click();await p.locator('[data-open-view=settingsView]').click();}else await p.locator('[aria-controls=settingsView]').click();
  assert(await p.locator('#updatesEnabled').isChecked());assert(!/github/i.test(await p.locator('body').innerText()),'provider name visible in '+mode);
  // A background result appears through local/native polling, with no manual request.
  available=true;if(mobile)await p.evaluate(()=>autoAvailable=true);await p.evaluate(()=>runUpdatePoll());await p.locator('#updateNotice').waitFor({state:'visible'});
  assert.equal(actions.filter(a=>a==='check').length,0);assert.equal(await p.locator('#updatesLink').innerText(),'Baixar atualização');
  assert.match(await p.locator('#updatesLink').getAttribute('href'),/\/releases\/download\//);
  if(mobile){await p.locator('#updateNoticeLink').click();assert(await p.evaluate(()=>updateOpened));}
  await p.locator('#updateDismiss').click();assert(await p.locator('#updateNotice').isHidden());
  await p.locator('#updatesCheck').click();await p.waitForTimeout(100);assert(mobile?await p.evaluate(()=>updateCalls===1):actions.includes('check'));
  await p.locator('#updatesEnabled').uncheck();await p.waitForTimeout(100);assert.equal(await p.locator('#updatesEnabled').isChecked(),false);
  assert(!/github/i.test(await p.locator('body').innerText()));
  await p.evaluate(()=>ptzUpdatesState({available:true,latest:'100.0.0',url:'https://evil.invalid/download',message:'Nova versão disponível.'}));assert(await p.locator('#updateNotice').isHidden(),'foreign download target rejected');
  assert.deepEqual(errors,[]);console.log('PASS updates UI',mode,': automatic default, background notice, manual check, opt-out and provider-free text');await p.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
