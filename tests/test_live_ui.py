from pathlib import Path
import subprocess,os,time,socket,json,urllib.request,contextlib,tempfile,shutil
from playwright.sync_api import sync_playwright
project=Path(__file__).resolve().parents[1]; scratch=Path(tempfile.mkdtemp(prefix='ptz-live-ui-'))
root=Path(os.environ.get('PTZ_SCREENSHOT_DIR',str(scratch)));root.mkdir(exist_ok=True,parents=True)
ff=os.environ['PTZ_TEST_FFMPEG']
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
rp,bp=port(),port();origin=f'http://127.0.0.1:{bp}'
config=scratch/'mediamtx.yml';config.write_text(f'logLevel: warn\nrtsp: true\nrtspAddress: 127.0.0.1:{rp}\nrtspTransports: [tcp]\nrtmp: false\nhls: false\nwebrtc: false\nsrt: false\npaths:\n  all_others:\n',encoding='utf-8')
env={**os.environ,'PTZ_VISION_PORT':str(bp),'RUNPU_SETTINGS_DIR':str(scratch/'settings'),'PTZ_FFMPEG':ff}
procs=[]
def start(args,**kw):
 p=subprocess.Popen(args,creationflags=subprocess.CREATE_NO_WINDOW,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,**kw);procs.append(p);return p
def api(path,data=None):
 req=urllib.request.Request(origin+path, None if data is None else json.dumps(data).encode(),headers={'Origin':origin,'Content-Type':'application/json'})
 return json.load(urllib.request.urlopen(req,timeout=15))
try:
 start([os.environ['PTZ_TEST_MEDIAMTX'],str(config)])
 start([os.environ.get('PTZ_TEST_NODE','node'),str(project/'src/servidor.cjs')],env=env)
 for _ in range(100):
  try:api('/live/status');break
  except Exception:time.sleep(.1)
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,**({'executable_path':os.environ['PTZ_CHROME']} if os.environ.get('PTZ_CHROME') else {}))
  page=browser.new_page(viewport={'width':1280,'height':800},has_touch=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(origin);page.locator('[aria-controls=liveView]').click()
  assert page.locator('#livePanSlot #panStick').count()==1
  page.locator('#liveDemo').click();page.wait_for_function("document.querySelector('#liveVideoStatus').dataset.live==='true'",timeout=20000)
  assert page.locator('#liveVideo').evaluate('(e)=>e.naturalWidth')>0
  for width,height in [(1280,800),(800,1280),(800,480)]:
   page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(100)
   for selector in ['#panStick','#zoomStick','#liveTracking']:
    b=page.locator(selector).bounding_box();assert b and b['x']>=0 and b['y']>=0 and b['x']+b['width']<=width+1 and b['y']+b['height']<=height+1,(selector,b,width,height)
   b=page.locator('#panStick').bounding_box();x,y=b['x']+b['width']/2,b['y']+b['height']/2
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+25,y-25);page.mouse.up()
   assert page.locator('#panStick .thumb').evaluate('(e)=>e.style.transform')=='translate(0px, 0px)'
  page.set_viewport_size({'width':1280,'height':800})
  page.mouse.move(600,300);page.wait_for_timeout(500);page.screenshot(path=str(root/'PTZ-Vision-Live.png'))
  page.locator('[aria-controls=controlsView]').click();assert page.locator('#controlsView #panStick').count()==1
  for codec,encoder in [('H.264','libopenh264'),('H.265','libkvazaar')]:
   url=f'rtsp://127.0.0.1:{rp}/test'
   args=[ff,'-hide_banner','-loglevel','error','-re','-f','lavfi','-i','testsrc2=size=640x360:rate=20','-an','-c:v',encoder,'-b:v','700k','-g','20','-pix_fmt','yuv420p']
   if encoder=='libkvazaar':args+=['-kvazaar-params','cpuid=0']
   publisher=start(args+['-f','rtsp','-rtsp_transport','tcp',url]);time.sleep(2)
   assert publisher.poll() is None,f'{codec} publisher failed'
   probe=subprocess.run([ff,'-hide_banner','-loglevel','error','-rtsp_transport','tcp','-timeout','5000000','-i',url,'-frames:v','1','-f','null','-'],capture_output=True,timeout=15,creationflags=subprocess.CREATE_NO_WINDOW)
   assert probe.returncode==0,probe.stderr.decode(errors='replace')
   api('/live/settings',{'url':url,'username':'','password':'','transport':'tcp'})
   page.locator('[aria-controls=liveView]').click()
   page.wait_for_function("document.querySelector('#liveVideoStatus').dataset.live==='true'",timeout=20000)
   try:page.wait_for_function("document.querySelector('#liveVideo').naturalWidth===640",timeout=20000)
   except Exception:
    print('STATE',api('/live/status'),page.locator('#liveHintMessage').inner_text(),flush=True);raise
   print('PASS RTSP TCP '+codec+' decoded in Live browser',flush=True)
   page.locator('[aria-controls=controlsView]').click();publisher.terminate();publisher.wait(timeout=10);time.sleep(2.5)
  assert not errors,errors
  browser.close();print('PASS Live shared controls, responsive layouts, demo, real RTSP video; no JavaScript errors',flush=True)
finally:
 for p in reversed(procs):
  if p.poll() is None:
   p.terminate()
   with contextlib.suppress(Exception):p.wait(timeout=10)

 shutil.rmtree(scratch,ignore_errors=True)
