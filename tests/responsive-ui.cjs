const {chromium}=require(process.env.PTZ_PLAYWRIGHT || 'playwright');const fs=require('fs'),assert=require('assert/strict');
const root=require('path').resolve(__dirname,'..')+'/';
(async()=>{
fs.mkdirSync(root+'build/responsive',{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.PTZ_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
for(const mobile of [false,true]){
 const page=await browser.newPage({hasTouch:true,viewport:{width:1280,height:800}}),errors=[],posts=[];
 page.on('pageerror',e=>errors.push(e.message));
 if(mobile){const py=fs.readFileSync(root+'android/tests/test_ui.py','utf8');await page.addInitScript(py.split("page.add_init_script('''")[1].split("''')")[0]);}
 else await page.addInitScript('window.ptzVisionDesktop=true');
 await page.route('**/*',route=>{const u=new URL(route.request().url()),name=u.pathname.slice(1);if(route.request().method()==='POST')posts.push(u.pathname+u.search);if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:fs.readFileSync(root+(mobile?'android/assets/':'src/')+'painel.html','utf8')});
 if(/\.(css|js)$/.test(name)&&fs.existsSync(root+'src/'+name))return route.fulfill({body:fs.readFileSync(root+'src/'+name),contentType:name.endsWith('.js')?'text/javascript':'text/css'});
 const c={mode:'visca-tcp',host:'192.168.1.100',port:5678,runpu:true};let d={};if(['/settings','/status'].includes(u.pathname))d={camera:c.host,id:c.host,connection:c,ptz:true,axes:[true,true,true,true],tracking:'Off',focus:'manual',presetSupport:true};if(u.pathname==='/presets')d={camera:c.host,presets:[]};if(u.pathname==='/live/status')d={state:'idle'};return route.fulfill({contentType:'application/json',body:JSON.stringify(d)});
 });
 await page.goto(mobile?'https://ptzvision.local/':'http://127.0.0.1:8758/');
 await page.waitForTimeout(300);
 await page.locator(mobile?'#mobileControllerTab':'[aria-controls=controllerView]').tap();
 for(const [width,height] of [[1440,900],[1024,768],[800,600],[670,480],[390,844],[320,568]]){
 await page.setViewportSize({width,height});await page.waitForTimeout(150);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${mobile?'Android':'Desktop'} overflow ${width}`);
 const selector=mobile?'#mobileController .controller-card, #controllerVideoStage':'#controllerDeck [data-controller-block]';
 const boxes=await page.locator(selector).evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}));
 for(const b of boxes)assert(b.w>0&&b.h>0&&b.x>=-1&&b.x+b.w<=width+1,`block outside viewport ${mobile} ${width} ${JSON.stringify(b)}`);
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert(!(a.x<b.x+b.w-1&&a.x+a.w>b.x+1&&a.y<b.y+b.h-1&&a.y+a.h>b.y+1),`overlap ${mobile} ${width}`)}
 await page.screenshot({path:`${root}build/responsive/${mobile?'android':'desktop'}-${width}.png`,fullPage:true});
 }
 if(mobile){await page.locator('#openLayout').tap();await page.locator('[data-field=block]').selectOption('3');await page.locator('[data-field=wide]').check();await page.locator('[data-action=save]').tap();assert(await page.evaluate(()=>!!localStorage.getItem('ptz-mobile-controller-layout-v1')));await page.locator('#mobileVideoOptions').tap();assert(await page.locator('#settingsSheet').isVisible());}
 else {await page.locator('.preview-options').tap();assert(await page.locator('#controllerPreviewMenu').isVisible());}
 if(mobile){await page.locator('#settingsSheet [data-close]').tap();await page.locator('#mobileLiveTab').tap();for(const [w,h] of [[390,844],[844,390]]){await page.setViewportSize({width:w,height:h});for(const id of ['openFocus','openPresets','openSettings']){await page.locator('#'+id).tap();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.locator('.sheet:not([hidden]) [data-close]').tap();}}}
 else {await page.keyboard.press('Escape');await page.setViewportSize({width:800,height:600});await page.locator('#controllerEdit').tap();await page.locator('.layout-options').first().tap();await page.locator('[data-wide]').check();await page.locator('[data-save]').tap();assert(await page.evaluate(()=>!!localStorage.getItem('ptz-controller-block-sizes-v1')));await page.locator('#controllerEdit').tap();for(const id of ['controlsView','liveView','presetsView','settingsView']){await page.locator('[aria-controls='+id+']').tap();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id+' overflow');}}
 await page.setViewportSize({width:1067,height:800});if(!mobile)await page.locator('[aria-controls=controlsView]').tap();await page.waitForTimeout(200);
 const stick=await page.locator('#panStick').boundingBox(),cdp=await page.context().newCDPSession(page);const point={x:stick.x+stick.width/2,y:stick.y+stick.height/2,id:1};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});point.x+=25;point.y-=20;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});await page.waitForTimeout(150);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await page.waitForTimeout(200);
 const calls=mobile?await page.evaluate(()=>testCalls.filter(c=>c.post).map(c=>c.url)):posts;const moves=calls.filter(c=>c.startsWith('/joystick?'));assert(moves.some(c=>Number(new URL(c,'http://test').searchParams.get('x'))>0),'touch drag moves');const last=new URL(moves.at(-1),'http://test');assert.equal(Number(last.searchParams.get('x')),0,'touch cancellation stops');
 assert.deepEqual(errors,[]);console.log('PASS',mobile?'Android':'Desktop','6 viewport sizes, no overlap or horizontal overflow, touch actions');await page.close();
}
const obs=await browser.newPage({hasTouch:true});await obs.route('**/*',route=>{const u=new URL(route.request().url());if(u.pathname==='/obs')return route.fulfill({contentType:'text/html',body:fs.readFileSync(root+'src/painel.html','utf8')});if(/\.(css|js)$/.test(u.pathname)&&fs.existsSync(root+'src'+u.pathname))return route.fulfill({body:fs.readFileSync(root+'src'+u.pathname),contentType:u.pathname.endsWith('.js')?'text/javascript':'text/css'});const connection={mode:'visca-tcp',host:'192.168.1.100',port:5678,runpu:true};return route.fulfill({contentType:'application/json',body:JSON.stringify({camera:connection.host,id:connection.host,connection,ptz:true,axes:[true,true,true,true],tracking:'Off',presets:[]})})});await obs.goto('http://127.0.0.1:8758/obs');for(const [width,height] of [[280,240],[420,400],[800,360]]){await obs.setViewportSize({width,height});await obs.waitForTimeout(100);assert(await obs.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'OBS horizontal overflow '+width)}await obs.close();console.log('PASS OBS responsive compact dock');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
