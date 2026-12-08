import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
from layout_editor_ui import exercise_layout
root=Path(__file__).resolve().parents[1];(root/'build').mkdir(exist_ok=True);panel=(root/'assets/painel.html').read_text(encoding='utf-8')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,**({'executable_path':os.environ['PTZ_CHROME']} if os.environ.get('PTZ_CHROME') else {}))
 page=browser.new_page(viewport={'width':1067,'height':667},device_scale_factor=1.5,has_touch=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script('''
 window.testCalls=[];window.testUpdatesChecks=0;window.testUpdateOpened=false;window.testConfigured=true;window.testTracking='Off';
 window.testConnection={mode:'visca-tcp',host:'192.168.1.100',port:5678,streamUrl:'rtsp://192.168.1.100:554/live',runpu:true,username:'operator'};
 window.PtzAndroid={updatesRead(){return JSON.stringify({enabled:localStorage.getItem('test-update-enabled')==='true',current:'1.5.0',available:false,message:'Verificação automática desativada.'});},updatesSetEnabled(v){localStorage.setItem('test-update-enabled',String(v));return this.updatesRead();},updatesCheck(){testUpdatesChecks++;setTimeout(()=>ptzUpdatesState({...JSON.parse(this.updatesRead()),available:true,latest:'99.0.0',url:'https://github.com/LuksMoreira/ptz-vision/releases/tag/v99.0.0',message:'Versão disponível.'}),30);},updatesOpen(){testUpdateOpened=true;},themeRead(){return localStorage.getItem("test-theme")||"dark";},themeWrite(v){localStorage.setItem("test-theme",v);},request(id,url,post){
 testCalls.push({url,post});const u=new URL(url,'https://ptzvision.local');let data={};
 if(u.pathname==='/settings'){
 if(post){testConnection=Object.fromEntries(u.searchParams);testConnection.port=Number(testConnection.port);testConnection.runpu=testConnection.runpu==='true';testConfigured=true;}
 data={camera:testConnection.host,id:testConnection.host,connection:testConnection,configured:testConfigured};
 }else if(u.pathname==='/status') data={camera:testConnection.host,id:testConnection.host,connection:testConnection,ptz:true,axes:[true,true,true,true],focus:'manual',tracking:testTracking,presetSupport:true};
 else if(u.pathname==='/discover')data={cameras:[{host:'192.168.1.58',port:1259,mode:'visca-udp',streamUrl:'rtsp://192.168.1.58:554/stream2'},{host:'192.168.1.58',port:52381,mode:'visca-sony',localPort:0},{host:'192.168.1.58',port:5678,mode:'visca-tcp'}]};
 else if(u.pathname==='/presets')data={camera:testConnection.host,presets:[]};
 else if(u.pathname==='/tracking'){testTracking=u.searchParams.get('mode');data={tracking:testTracking};}
 else if(u.pathname==='/stream')data={uri:'rtsp://192.168.1.100:554/onvif'};
 setTimeout(()=>ptzReply(id,data,true),25);
 },previewStart(){setTimeout(()=>ptzVideo('live','Ao vivo'),30);},previewStop(){ptzVideo('idle','Preview parado.');},openCamera(){},controlLayoutRead(){return localStorage.getItem('test-layout')||'{}';},controlLayoutWrite(value){localStorage.setItem('test-layout',value);}};
 ''')
 def resource(route):
  name=route.request.url.rsplit('/',1)[-1]
  if name in ['updates-ui.js','motion-ui.js','axis-magnet.js','layout-editor.js','layout-editor.css']:route.fulfill(status=200,content_type='text/javascript' if name.endswith('.js') else 'text/css',body=(root/'assets'/name).read_text('utf-8'))
  else:route.fulfill(status=200,content_type='text/html',body=panel)
 page.route('https://ptzvision.local/**',resource)
 page.goto('https://ptzvision.local/');page.wait_for_timeout(250)
 assert page.locator('#videoHint').is_hidden(),'Live video hides placeholder'
 assert page.locator('#panStick').get_attribute('aria-disabled')=='false'
 assert page.locator('#tracking').get_attribute('aria-pressed')=='false'
 assert page.locator('#livePanSpeed').is_visible() and page.locator('#liveZoomSpeed').is_visible()
 page.locator('#livePanSpeed').evaluate("e=>{e.value='3';e.dispatchEvent(new Event('input'));}")
 page.locator('#liveZoomSpeed').evaluate("e=>{e.value='2';e.dispatchEvent(new Event('input'));}")
 assert page.locator('#controllerPanSpeed').input_value()=='3'
 assert page.locator('#controllerZoomSpeed').input_value()=='2'
 assert page.evaluate("getComputedStyle(document.body).backgroundColor==='rgba(0, 0, 0, 0)'"),'Transparent web layer for native video'
 box=page.locator('#panStick').bounding_box();cx=box['x']+box['width']/2;cy=box['y']+box['height']/2
 page.mouse.move(cx,cy);page.mouse.down();page.mouse.move(cx+48,cy-40);page.wait_for_timeout(120)
 calls=page.evaluate('testCalls')
 from urllib.parse import urlparse,parse_qs
 def vectors(calls):return [dict((k,float(v[0])) for k,v in parse_qs(urlparse(c['url']).query).items() if k in ('x','y','z')) for c in calls if c['url'].startswith('/joystick?')]
 v=vectors(calls);assert any(c['x']>0 and c['y']>0 for c in v),'Diagonal joystick'
 assert all(abs(c['x'])<=3/18+.001 and abs(c['y'])<=3/18+.001 for c in v),'Live pan speed limits real commands'
 page.mouse.up();page.wait_for_timeout(180)
 assert vectors(page.evaluate('testCalls'))[-1]=={'x':0,'y':0,'z':0},'Release pan sends neutral'
 assert page.locator('#panStick .knob').evaluate('(e)=>e.style.transform')=='translate(0px, 0px)'
 box=page.locator('#zoomStick').bounding_box();cx=box['x']+box['width']/2;cy=box['y']+box['height']/2
 page.mouse.move(cx,cy);page.mouse.down();page.mouse.move(cx,cy-45);page.wait_for_timeout(120)
 assert any(c['z']>0 for c in vectors(page.evaluate('testCalls'))),'Zoom up moves in'
 assert all(abs(c['z'])<=2/7+.001 for c in vectors(page.evaluate('testCalls'))),'Live zoom speed limits real commands'
 page.mouse.move(cx,cy+45);page.wait_for_timeout(120)
 assert any(c['z']<0 for c in vectors(page.evaluate('testCalls'))),'Zoom down moves out'
 page.mouse.up();page.wait_for_timeout(130)
 assert vectors(page.evaluate('testCalls'))[-1]['z']==0,'Zoom spring return sends stop'
 # Two real touch contacts: pan and zoom remain independent on release.
 cdp=page.context.new_cdp_session(page)
 pb=page.locator('#panStick').bounding_box();zb=page.locator('#zoomStick').bounding_box()
 pan={'x':pb['x']+pb['width']/2,'y':pb['y']+pb['height']/2,'id':1}
 zoom={'x':zb['x']+zb['width']/2,'y':zb['y']+zb['height']/2,'id':2}
 cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[pan,zoom]})
 pan['x']+=40;pan['y']-=30;zoom['y']-=40
 cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[pan,zoom]});page.wait_for_timeout(160)
 assert any(c['x']>0 and c['y']>0 and c['z']>0 for c in vectors(page.evaluate('testCalls'))),'Simultaneous multitouch pan/tilt + zoom'
 cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[pan]});page.wait_for_timeout(140)
 assert vectors(page.evaluate('testCalls'))[-1]['x']==0 and vectors(page.evaluate('testCalls'))[-1]['z']>0,'Releasing pan preserves zoom'
 cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});page.wait_for_timeout(140)
 assert vectors(page.evaluate('testCalls'))[-1]=={'x':0,'y':0,'z':0},'All touches released -> neutral'
 page.locator('#tracking').click();page.wait_for_timeout(200);assert page.locator('#tracking').get_attribute('aria-pressed')=='true'
 page.locator('#tracking').click();page.wait_for_timeout(200);assert page.locator('#tracking').get_attribute('aria-pressed')=='false'
 # Screenshot uses a labeled test background; no camera/video is connected in browser QA.
 page.evaluate("toast('')")
 page.add_style_tag(content="body{background:radial-gradient(ellipse at 65% 32%,#45564c 0%,#293d37 34%,#1a292c 70%,#101a22 100%)} body:before{content:'PRÃ‰VIA DA INTERFACE Â· SEM CÃ‚MERA CONECTADA';position:fixed;top:47%;left:50%;transform:translateX(-50%);font:10px system-ui;letter-spacing:2px;color:#aebdb3aa;white-space:nowrap}")
 page.screenshot(path=str(root/'build/preview.png'))
 for width,height in [(667,1067),(360,740),(844,390)]:
  page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(50)
  for selector in ['#panStick','#zoomStick','#tracking']:
   b=page.locator(selector).bounding_box();assert b['x']>=0 and b['y']>=0 and b['x']+b['width']<=width+1 and b['y']+b['height']<=height+1,(width,height,selector,b)
 page.set_viewport_size({'width':1067,'height':667});page.locator('#openSettings').click();page.wait_for_timeout(100)
 assert page.locator('#settingsSheet').is_visible()
 page.locator('#discoverCameras').click();page.locator('#discoveredCameras').wait_for(state='visible')
 page.locator('#discoveredCameras').select_option('0')
 assert page.locator('#host').input_value()=='192.168.1.58'
 assert page.locator('#mode').input_value()=='visca-udp'
 assert page.locator('#port').input_value()=='1259'
 assert page.locator('#streamUrl').input_value()=='rtsp://192.168.1.58:554/stream2'
 page.locator('#host').fill('192.168.1.100')
 page.locator('#runpuStream').click()
 assert page.locator('#streamUrl').input_value()=='rtsp://192.168.1.100:554/stream2'
 assert page.locator('#panStick').get_attribute('aria-disabled')=='true'
 page.locator('#mode').select_option('onvif');assert page.locator('#endpoint').is_visible();assert page.locator('#port').input_value()=='80'
 page.locator('#password').fill('test-password');page.locator('#settingsForm button[type=submit]').click();page.wait_for_timeout(300)
 assert page.locator('#settingsSheet').is_hidden();assert page.locator('#password').input_value()==''
 page.evaluate("ptzVideo('error','Sem vÃ­deo de teste')");assert page.locator('#videoHint').is_visible();assert page.locator('#reconnect').inner_text()=='Reconectar preview'
 exercise_layout(page,'#openLayout',commands=lambda:vectors(page.evaluate('testCalls')),screenshot=root/'build/layout-editor.png')
 page.locator('#openSettings').click();page.wait_for_timeout(300)
 page.locator('.theme-toggle').click()
 assert page.locator('html').get_attribute('data-theme')=='light'
 page.reload();page.wait_for_timeout(300)
 assert page.locator('html').get_attribute('data-theme')=='light'
 page.locator('#openSettings').click();page.wait_for_timeout(300)
 page.locator('.theme-toggle').click()
 assert page.locator('html').get_attribute('data-theme')=='dark'
 page.locator('#settingsSheet [data-close]').click();page.wait_for_timeout(200)
 page.locator('#openSettings').click();page.wait_for_timeout(300)
 page.locator('#mode').select_option('pc')
 assert page.locator('#port').input_value()=='8759'
 assert page.locator('#pcHelp').is_visible()
 assert page.locator('#streamUrl').is_disabled() and page.locator('#streamUrl').is_hidden()
 assert page.locator('#password').is_visible() and page.locator('#password').is_enabled()
 page.locator('#host').fill('192.168.1.20');page.locator('#password').fill('0'*64)
 page.screenshot(path=str(root.parent/'PTZ-Vision-Android-conectar-PC.png'))
 page.locator('#settingsForm button[type=submit]').click();page.wait_for_timeout(400)
 assert page.locator('#settingsSheet').is_hidden()
 assert page.evaluate("connection.mode==='pc'")
 assert page.locator('#videoHint').is_hidden(),'PC preview starts through native bridge'
 page.locator('#openSettings').click();page.wait_for_timeout(200)
 assert not page.locator('#updatesEnabled').is_checked();assert page.evaluate('testUpdatesChecks')==0
 page.locator('#updatesEnabled').check();page.locator('#updateNotice').wait_for(state='visible')
 assert page.evaluate('testUpdatesChecks')==1
 page.locator('#updateNoticeLink').click();assert page.evaluate('testUpdateOpened')
 page.locator('#updateDismiss').click();assert page.locator('#updateNotice').is_hidden()
 page.reload();page.locator('#updateNotice').wait_for(state='visible');assert page.evaluate('testUpdatesChecks')==1
 page.locator('#updateDismiss').click();page.locator('#openSettings').click();page.wait_for_timeout(200)
 page.locator('#updatesEnabled').uncheck();page.reload();page.wait_for_timeout(200)
 assert page.evaluate('testUpdatesChecks')==0
 page.evaluate("motionEnabled=false;axes=[false,false,false,false];updateControls();testCalls.length=0")
 for selector in ['#panStick','#zoomStick']:
  stick=page.locator(selector);assert stick.get_attribute('aria-disabled')=='false'
  box=stick.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
  page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,y-35);page.wait_for_timeout(450)
  assert stick.locator('.knob').evaluate('(e)=>e.style.transform')!='translate(0px, 0px)'
  page.mouse.up()
  assert stick.locator('.knob').evaluate('(e)=>e.style.transform')=='translate(0px, 0px)'
 assert not vectors(page.evaluate('testCalls'))
 print('PASS offline joystick and zoom, release, no motion commands')
 assert not errors,errors
 browser.close()
 print('PASS UI: transparent preview layer, diagonal joystick, zoom in/out + spring return, real multitouch independent release, tracking toggle, responsive layouts, settings, playback error/reconnect, no JS errors')



