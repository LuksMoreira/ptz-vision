import os,json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path=os.environ.get('PTZ_CHROME','C:/Program Files/Google/Chrome/Application/chrome.exe'))
 for route in ['/','/obs']:
  page=browser.new_page(viewport={'width':950,'height':800});enabled=True;checks=[];errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  def respond(r):
   global enabled
   u=urlparse(r.request.url)
   if u.path in ['/','/obs']:r.fulfill(content_type='text/html',body=(root/'src/painel.html').read_text(encoding='utf-8'));return
   if u.path in ['/updates-ui.js','/obs-controls.js','/motion-ui.js','/usb-ui.js','/pc-ui.js','/axis-magnet.js','/live.css','/live-ui.js','/layout-editor.css','/layout-editor.js']:
    r.fulfill(content_type='text/css' if u.path.endswith('.css') else 'text/javascript',body=(root/'src'/u.path[1:]).read_text(encoding='utf-8'));return
   data={}
   if u.path in ['/settings','/status']:data={'connection':{'mode':'visca-tcp','host':'192.0.2.1','port':5678,'runpu':False},'camera':'192.0.2.1','id':'192.0.2.1','ptz':False,'axes':[False]*4,'presets':[]}
   if u.path=='/presets':data={'camera':'192.0.2.1','presets':[]}
   if u.path=='/updates':
    if u.query in ['enable','disable']:enabled=u.query=='enable'
    if u.query=='check':checks.append(1)
    data={'enabled':enabled,'current':'1.8.0','available':u.query=='check','latest':'99.0.0','url':'https://github.com/LuksMoreira/ptz-vision/releases/download/v99.0.0/PTZ-Vision-Setup-Windows-x64.exe','message':'Versão disponível.' if u.query=='check' else 'Verificação automática desativada.'}
   r.fulfill(content_type='application/json',body=json.dumps(data))
  page.route('http://127.0.0.1:8758/**',respond)
  def settings():
   if route=='/obs':page.locator('#compactSettings').click();page.locator('[data-open-view=settingsView]').click()
   else:page.locator('[aria-controls=settingsView]').click()
  page.goto('http://127.0.0.1:8758'+route);page.wait_for_timeout(200);settings()
  assert page.locator('#updatesEnabled').is_checked();assert not checks
  page.locator('#updatesCheck').click();page.locator('#updateNotice').wait_for(state='visible');assert len(checks)==1
  assert page.locator('#updatesLink').get_attribute('href').startswith('https://github.com/LuksMoreira/ptz-vision/releases/download/')
  page.locator('#updateDismiss').click();assert page.locator('#updateNotice').is_hidden()
  page.reload();page.wait_for_timeout(200);assert len(checks)==1
  page.locator('#updateDismiss').click();settings();page.locator('#updatesEnabled').uncheck();page.wait_for_timeout(100)
  page.reload();page.wait_for_timeout(200);assert len(checks)==1;assert not errors,errors
  page.close();print('PASS update UI',route,': automatic default, manual checks, preferences and safe download link')
 browser.close()
