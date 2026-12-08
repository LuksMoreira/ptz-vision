const {chromium}=require(process.env.PTZ_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PTZ_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:280,height:600}}),errors=[],posts=[];page.on('pageerror',e=>errors.push(e.message));
  const root=path.resolve(__dirname,'../src');let entries=[],rejectSave=false,online=true;
  const connection={mode:'visca-tcp',host:'192.168.1.100',port:5678,runpu:true};
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),file=u.pathname==='/obs'?'painel.html':u.pathname.slice(1);
   if(fs.existsSync(path.join(root,file))&&/\.(html|css|js)$/.test(file))return route.fulfill({body:fs.readFileSync(path.join(root,file)),contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript'});
   if(req.method()==='POST')posts.push(u);
   if(u.pathname==='/presets'&&req.method()==='POST'){
    if(rejectSave)return route.fulfill({status:409,json:{error:'A conexão mudou.'}});
    entries=entries.filter(e=>e.name!==u.searchParams.get('name'));entries.push({id:'slot-'+u.searchParams.get('name'),name:u.searchParams.get('name')});
   }
   const data={camera:connection.host,id:connection.host,connection,ptz:online,axes:[true,true,true,true],tracking:'Off',presets:entries,presetSupport:true,focus:'manual'};
   return route.fulfill({json:data});
  });
  async function chooseMode(value){await page.locator('#compactSettings').click();await page.locator('#compactMenu [data-open-view=settingsView]').click();assert(await page.locator('#obsControlMode').isVisible());await page.locator('#obsControlMode').selectOption(value);await page.locator('#settingsView .compact-back').click();await page.waitForTimeout(100);}
  await page.goto('http://127.0.0.1:8758/obs');await page.waitForTimeout(400);
  assert(await page.locator('#obsPresets').isVisible());assert.equal(await page.locator('#compactMenu [data-open-view=presetsView]').count(),0);
  const before=posts.length;await page.locator('#obsPresetSlots button').nth(2).tap();assert.equal(posts.length,before,'selecting a slot never moves or saves');
  await page.locator('#obsSavePreset').tap();await page.waitForTimeout(150);assert.equal(entries[0].name,'Controladora 3');
  const saved=posts.find(u=>u.pathname==='/presets');assert.equal(saved.searchParams.get('controller'),'true');assert.deepEqual(JSON.parse(saved.searchParams.get('expectedConnection')),connection);
  await page.locator('#obsRecallPreset').tap();await page.waitForTimeout(150);assert(posts.some(u=>u.pathname==='/presets/recall'&&u.searchParams.get('id')===entries[0].id));
  await page.locator('#obsSavePreset').tap();await page.waitForTimeout(150);assert.equal(entries.length,1,'saving again overwrites the same position');
  rejectSave=true;await page.locator('#obsPresetSlots button').nth(3).tap();await page.locator('#obsSavePreset').tap();await page.waitForTimeout(150);assert.match(await page.locator('#obsPresetNotice').innerText(),/conexão mudou/);assert(await page.locator('#obsRecallPreset').isDisabled());rejectSave=false;
  await chooseMode('arrows');await page.waitForTimeout(150);assert(await page.locator('#panStick').isHidden());
  const dpad=page.locator('#obsDirectionPad');
  for(const [x,y] of [[-1,1],[0,1],[1,1],[-1,0],[1,0],[-1,-1],[0,-1],[1,-1]]){
   const b=dpad.locator(`[data-x="${x}"][data-y="${y}"]`);await b.scrollIntoViewIfNeeded();const rect=await b.boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.waitForTimeout(75);const move=posts.filter(u=>u.pathname==='/joystick').at(-1);assert.equal(Math.sign(Number(move.searchParams.get('x'))),x);assert.equal(Math.sign(Number(move.searchParams.get('y'))),y);assert.deepEqual(JSON.parse(move.searchParams.get('expectedConnection')),connection);await page.mouse.up();await page.waitForTimeout(75);const stop=posts.filter(u=>u.pathname==='/joystick').at(-1);assert.equal(Number(stop.searchParams.get('x')),0);assert.equal(Number(stop.searchParams.get('y')),0);
  }
  // Touch cancellation stops movement, including an intentional diagonal.
  await dpad.scrollIntoViewIfNeeded();const b=await dpad.locator('[data-x="1"][data-y="1"]').boundingBox();const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:b.x+b.width/2,y:b.y+b.height/2}]});await page.waitForTimeout(80);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await page.waitForTimeout(100);assert.equal(Number(posts.filter(u=>u.pathname==='/joystick').at(-1).searchParams.get('x')),0);
  await dpad.locator('[data-x="0"][data-y="1"]').focus();await page.keyboard.down('Space');await page.waitForTimeout(80);assert(Number(posts.filter(u=>u.pathname==='/joystick').at(-1).searchParams.get('y'))>0);await page.keyboard.up('Space');await page.waitForTimeout(80);assert.equal(Number(posts.filter(u=>u.pathname==='/joystick').at(-1).searchParams.get('y')),0);
  const panRect=await dpad.locator('[data-x="1"][data-y="0"]').boundingBox(),zoomRect=await page.locator('#zoomStick').boundingBox();
  const p1={id:1,x:panRect.x+panRect.width/2,y:panRect.y+panRect.height/2},p2={id:2,x:zoomRect.x+zoomRect.width/2,y:zoomRect.y+zoomRect.height*.25};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p1,p2]});await page.waitForTimeout(120);
  let combined=posts.filter(u=>u.pathname==='/joystick').at(-1);assert(Number(combined.searchParams.get('x'))>0&&Number(combined.searchParams.get('z'))>0,'arrows and zoom work simultaneously');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[p1]});await page.waitForTimeout(100);combined=posts.filter(u=>u.pathname==='/joystick').at(-1);assert.equal(Number(combined.searchParams.get('x')),0);assert(Number(combined.searchParams.get('z'))>0,'releasing pan preserves zoom');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(100);assert.equal(Number(posts.filter(u=>u.pathname==='/joystick').at(-1).searchParams.get('z')),0);
  for(const mode of ['joystick','arrows']){
   await chooseMode(mode);
   for(const [width,height] of [[200,160],[200,400],[280,240],[280,320],[320,650],[420,200],[420,400],[640,180],[800,200],[800,360],[1200,240]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(150);
    const result=await page.evaluate(()=>({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,layout:document.body.dataset.obsLayout,unit:document.querySelector('#controlsView').style.getPropertyValue('--u')}));
    assert(result.w<=width+1&&result.h<=height+1,'scroll in '+mode+' '+width+'x'+height+' '+JSON.stringify(result));
    const selector='#obsPresetSlots button,.obs-preset-actions button,#stop,#compactTracking,'+(mode==='arrows'?'#obsDirectionPad button':'#panStick')+',#zoomStick';
    for(const el of await page.locator(selector).all()){const r=await el.boundingBox();assert(r&&r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.x+r.width<=width+1&&r.y+r.height<=height+1,'control outside '+mode+' '+width+'x'+height);}
    const separation=await page.evaluate(()=>{const pan=document.querySelector(document.body.dataset.obsControl==='arrows'?'#obsDirectionPad':'#panStick').getBoundingClientRect(),zoom=document.querySelector('#zoomStick').getBoundingClientRect();return {pan:pan.toJSON(),zoom:zoom.toJSON(),separate:pan.right<=zoom.left};});
    assert(separation.separate,'pan overlaps zoom '+mode+' '+width+'x'+height+' '+JSON.stringify(separation));
    assert(await page.locator('#obsControlMode').isHidden(),'choice must stay in settings');
    if([[280,240],[800,200]].some(([w,h])=>w===width&&h===height)){fs.mkdirSync(path.resolve(__dirname,'../build/obs-controls'),{recursive:true});await page.screenshot({path:path.resolve(__dirname,'../build/obs-controls/'+mode+'-'+width+'x'+height+'.png')});}
   }
  }
  fs.mkdirSync(path.resolve(__dirname,'../build/obs-controls'),{recursive:true});await page.setViewportSize({width:320,height:650});await page.screenshot({path:path.resolve(__dirname,'../build/obs-controls/arrows.png'),fullPage:true});
  await page.reload();await page.waitForTimeout(300);assert.equal(await page.locator('#obsControlMode').inputValue(),'arrows','choice persists');
  await chooseMode('joystick');await page.waitForTimeout(100);assert(await page.locator('#panStick').isVisible());assert(await dpad.isHidden());await page.screenshot({path:path.resolve(__dirname,'../build/obs-controls/joystick.png'),fullPage:true});
  assert.deepEqual(errors,[]);console.log('PASS OBS: eight directions, mouse/touch/keyboard stops, presets on main page, overwrite, errors, persistent choice and 22 layouts without scrolling, unclipped controls and settings-only choice');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
