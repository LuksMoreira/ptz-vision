const {chromium}=require(process.env.PTZ_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.PTZ_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});try{
 async function until(check,message){for(let i=0;i<60;i++){if(await check())return;await new Promise(r=>setTimeout(r,50));}assert.fail(message);}
 const p=await browser.newPage({hasTouch:true,viewport:{width:320,height:650}}),errors=[],posts=[];
 p.on('pageerror',e=>errors.push(e.message));const root=path.resolve(__dirname,'../src'),connection={mode:'visca-tcp',host:'192.168.1.100',port:5678,runpu:true};let remote={x:0,y:0,z:0};
 await p.route('**/*',route=>{const req=route.request(),u=new URL(req.url()),file=u.pathname==='/obs'?'painel.html':u.pathname.slice(1);if(/\.(html|css|js)$/.test(file)&&fs.existsSync(path.join(root,file)))return route.fulfill({body:fs.readFileSync(path.join(root,file)),contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript'});if(req.method()==='POST')posts.push(u);let data={id:connection.host,camera:connection.host,connection,axes:[true,true,true,true],ptz:true,tracking:'Off',focus:'manual',presetSupport:true,presets:[]};if(u.pathname==='/motion')data={id:connection.host,display:remote};return route.fulfill({json:data});});
 await p.goto('http://127.0.0.1:8758/obs');await p.waitForTimeout(400);
 // A translated remote thumb must not be treated as overflow while probing smaller layouts.
 const original=await p.locator('#panStick').boundingBox();remote={x:1,y:0,z:1};await p.waitForFunction(()=>document.querySelector('#panStick').hasAttribute('data-remote-motion'));
 await p.locator('#compactTracking span').evaluate(e=>e.textContent=e.textContent);await p.waitForTimeout(200);
 const mirrored=await p.locator('#panStick').boundingBox();assert(Math.abs(mirrored.width-original.width)<3,`remote thumb collapsed layout: ${original.width} -> ${mirrored.width}`);
 remote={x:0,y:0,z:0};await p.waitForTimeout(250);
 for(const [width,height] of [[320,650],[280,240],[800,200],[200,160],[420,400],[280,240]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(150);const stick=p.locator('#panStick'),box=await stick.boundingBox();
  assert(Math.abs(box.width-box.height)<1,'joystick must remain circular');
  const center={x:box.x+box.width/2,y:box.y+box.height/2};await p.mouse.move(center.x,center.y);await p.mouse.down();await p.mouse.move(center.x+box.width*.4,center.y);await p.waitForTimeout(80);
  const moving=posts.filter(u=>u.pathname==='/joystick').at(-1);assert(Number(moving.searchParams.get('x'))>0,'rightward gesture after resize');assert.equal(Number(moving.searchParams.get('y')),0);
  // Status text updates must not resize the surface under an active pointer.
  await p.locator('#compactTracking span').evaluate(e=>e.textContent=e.textContent);await p.waitForTimeout(100);const held=await stick.boundingBox();assert(Math.abs(held.width-box.width)<1,'layout changed during gesture');
  await p.setViewportSize({width:width+30,height:height+20});await p.waitForFunction(()=>!document.querySelector('#panStick').hasAttribute('data-joystick-held'));await until(()=>Number(posts.filter(u=>u.pathname==='/joystick').at(-1)?.searchParams.get('x'))===0,'resize never sent neutral');const neutral=posts.filter(u=>u.pathname==='/joystick').at(-1);assert.equal(Number(neutral.searchParams.get('x')),0,'resize stops active gesture');assert.equal(Number(neutral.searchParams.get('y')),0);await p.mouse.up();
  assert.equal(await stick.getAttribute('data-joystick-held'),null);await p.waitForTimeout(200);
  const inside=await p.evaluate(()=>{const s=document.querySelector('#panStick').getBoundingClientRect(),t=document.querySelector('#panStick .thumb').getBoundingClientRect();return t.left>=s.left-1&&t.right<=s.right+1&&t.top>=s.top-1&&t.bottom<=s.bottom+1;});assert(inside,'thumb outside resized joystick');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1),'resize introduces scrolling');
 }
 assert.deepEqual(errors,[]);console.log('PASS OBS resize: remote motion does not collapse layout, held gestures keep geometry, resize stops and recenters, subsequent gestures stay finite and directional.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
