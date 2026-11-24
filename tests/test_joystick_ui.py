"""pip install playwright; python -m playwright install chromium; python tests/test_joystick_ui.py"""
import json, os
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
from layout_editor_ui import exercise_layout

root = Path(__file__).resolve().parents[1]
panel = (root / 'src/painel.html').read_text(encoding='utf-8')
screenshots = Path(os.environ.get('PTZ_SCREENSHOT_DIR', root / 'build'))
screenshots.mkdir(parents=True, exist_ok=True)

def show_view(page, route, name):
    if route != '/obs':
        page.locator('[aria-controls='+name+']').click()
    elif name == 'controlsView':
        if page.locator('#controlsView').is_hidden(): page.locator('.compact-back:visible').click()
    else:
        page.locator('#compactSettings').click()
        page.locator('[data-open-view='+name+']').click()

def vectors(calls):
    return [{k: float(v[0]) for k, v in parse_qs(urlparse(c).query).items()}
            for c in calls if c.startswith('/joystick?')]

with sync_playwright() as p:
    options = {'executable_path': os.environ['PTZ_CHROME']} if os.environ.get('PTZ_CHROME') else {}
    browser = p.chromium.launch(headless=True, **options)
    for route, width, height, name in [('/',1010,800,'Desktop'),('/obs',420,950,'OBS')]:
        page = browser.new_page(viewport={'width':width,'height':height},has_touch=True,device_scale_factor=1.25)
        if route == '/': page.add_init_script('window.ptzVisionDesktop=true;')
        errors, calls = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        config = {'mode':'visca-tcp','host':'192.168.1.100','port':5678,'runpu':False}
        camera_state = {'online': True, 'tracking': 'Off'}
        def respond(request):
            u = urlparse(request.request.url)
            if request.request.method == 'POST': calls.append(u.path + ('?' + u.query if u.query else ''))
            if u.path in ['/', '/obs']: request.fulfill(content_type='text/html',body=panel); return
            if u.path in ['/live.css','/live-ui.js','/layout-editor.css','/layout-editor.js']:
                request.fulfill(content_type='text/css' if u.path.endswith('.css') else 'text/javascript',body=(root / ('src'+u.path)).read_text('utf-8')); return
            data = {}
            if u.path == '/settings': data = {'camera':config['host'],'id':config['host'],'connection':config}
            elif u.path == '/status': data = {'camera':config['host'],'id':config['host'],'connection':config,'ptz':camera_state['online'],'axes':[camera_state['online']]*4,'focus':'manual' if camera_state['online'] else None,'tracking':camera_state['tracking'] if camera_state['online'] else None,'presetSupport':camera_state['online']}
            elif u.path == '/tracking':
                camera_state['tracking']=parse_qs(u.query)['mode'][0]
                data={'tracking':camera_state['tracking']}
            elif u.path == '/presets': data = {'camera':config['host'],'presets':[]}
            request.fulfill(content_type='application/json',body=json.dumps(data))
        page.route('http://127.0.0.1:8758/**', respond)
        page.goto('http://127.0.0.1:8758'+route)
        page.wait_for_function("document.querySelector('#status').dataset.online==='true'")
        assert page.locator('[data-axis=pan]').count() == 0
        assert page.locator('[data-axis=zoom]').count() == 0
        box = page.locator('#panStick').bounding_box()
        x,y = box['x']+box['width']/2, box['y']+box['height']/2
        page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+25,y-20);page.wait_for_timeout(100)
        assert any(v['x']>0 and v['y']>0 for v in vectors(calls)),name+' diagonal'
        page.mouse.up();page.wait_for_timeout(100)
        assert vectors(calls)[-1] == {'x':0,'y':0,'z':0},name+' pan return'
        assert page.locator('#panStick .thumb').evaluate('(e)=>e.style.transform')=='translate(0px, 0px)'
        zbox=page.locator('#zoomStick').bounding_box();zx=zbox['x']+zbox['width']/2;zy=zbox['y']+zbox['height']/2
        page.mouse.move(zx,zy);page.mouse.down();page.mouse.move(zx,zy-20);page.wait_for_timeout(100)
        assert any(v['z']>0 for v in vectors(calls)),name+' zoom in'
        page.mouse.move(zx,zy+20);page.wait_for_timeout(100)
        assert any(v['z']<0 for v in vectors(calls)),name+' zoom out'
        page.mouse.up();page.wait_for_timeout(100)
        assert vectors(calls)[-1]['z']==0
        client=page.context.new_cdp_session(page)
        pan={'x':x,'y':y,'id':1};zoom={'x':zx,'y':zy,'id':2}
        client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[pan,zoom]})
        pan['x']+=25;pan['y']-=20;zoom['y']-=20
        client.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[pan,zoom]});page.wait_for_timeout(120)
        assert any(v['x']>0 and v['y']>0 and v['z']>0 for v in vectors(calls)),name+' multitouch'
        client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[pan]});page.wait_for_timeout(100)
        assert vectors(calls)[-1]['x']==0 and vectors(calls)[-1]['z']>0,name+' independent release'
        client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});page.wait_for_timeout(100)
        assert vectors(calls)[-1]=={'x':0,'y':0,'z':0}
        page.keyboard.down('ArrowUp');page.keyboard.down('ArrowRight');page.wait_for_timeout(100)
        assert vectors(calls)[-1]['x']>0 and vectors(calls)[-1]['y']>0
        page.keyboard.up('ArrowUp');page.keyboard.up('ArrowRight');page.wait_for_timeout(100)
        assert vectors(calls)[-1]=={'x':0,'y':0,'z':0}
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),name+' overflow'
        if route == '/':
            exercise_layout(page,'#liveLayout',enter=lambda:page.locator('[aria-controls=liveView]').click(),commands=lambda:vectors(calls),screenshot=screenshots/'PTZ-Vision-Desktop-ajustar-controles.png')
            page.locator('[aria-controls=controlsView]').click()
        if route == '/obs':
            assert page.locator('.tabs').is_hidden()
            assert page.locator('#compactTracking').is_visible()
            page.locator('#compactTracking').click();page.wait_for_timeout(120)
            assert page.locator('#compactTracking').get_attribute('aria-pressed')=='true'
            page.locator('#compactTracking').click();page.wait_for_timeout(120)
            assert page.locator('#compactTracking').get_attribute('aria-pressed')=='false'
            show_view(page, route, 'advancedView')
            assert page.locator('#pan').is_visible() and page.locator('#zoom').is_visible()
            assert page.locator('.focus-section').is_visible()
            show_view(page, route, 'controlsView')
            for dock_width in [200,234,280,420]:
                page.set_viewport_size({'width':dock_width,'height':260})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'Compact dock {dock_width}px overflow'
                assert page.locator('#compactTracking').bounding_box()['y']+page.locator('#compactTracking').bounding_box()['height']<=260
            for w,h in [(180,190),(200,260),(280,240),(420,350),(768,180),(1000,210),(1200,700)]:
                page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(100)
                for selector in ['#panStick','#zoomStick','#compactTracking','#stop']:
                    b=page.locator(selector).bounding_box()
                    assert b and b['x']>=0 and b['y']>=0 and b['x']+b['width']<=w+1 and b['y']+b['height']<=h+1,(selector,b,w,h)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'OBS overflow {w}x{h}'
            page.set_viewport_size({'width':280,'height':240});page.wait_for_timeout(100)
            assert page.evaluate('document.documentElement.scrollHeight<=innerHeight'),'Compact controls should fit in 280x240'
        page.screenshot(path=str(screenshots/f'PTZ-Vision-{name}-joysticks.png'),full_page=True)
        show_view(page, route, 'settingsView');assert page.locator('#settingsView').is_visible()
        page.locator('#mode').select_option('uvc');assert page.locator('[data-connection=uvc]').is_visible()
        page.locator('#mode').select_option('onvif');assert page.locator('#endpoint').is_visible()
        show_view(page, route, 'presetsView');assert page.locator('#presetForm').is_visible()
        assert not errors,errors
        if route=='/obs':
            show_view(page, route, 'controlsView')
            for w in [340,550]:
                page.set_viewport_size({'width':w,'height':900})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'OBS {w}px overflow'
        show_view(page, route, 'controlsView')
        camera_state['online'] = False
        page.evaluate('refresh()')
        page.wait_for_function("document.querySelector('#status').dataset.online==='false'")
        assert page.locator('#panStick').get_attribute('aria-disabled')=='false'
        assert page.locator('#zoomStick').get_attribute('aria-disabled')=='false'
        before = len(vectors(calls))
        for selector in ['#panStick','#zoomStick']:
            b=page.locator(selector).bounding_box();cx=b['x']+b['width']/2;cy=b['y']+b['height']/2
            page.mouse.move(cx,cy);page.mouse.down();page.mouse.move(cx,cy-25);page.wait_for_timeout(500)
            assert page.locator(selector+' .thumb').evaluate('(e)=>e.style.transform')!='translate(0px, 0px)',name+' offline thumb can move'
            page.mouse.up();page.wait_for_timeout(180)
            assert page.locator(selector+' .thumb').evaluate('(e)=>e.style.transform')=='translate(0px, 0px)',name+' offline spring return'
        assert len(vectors(calls))==before,name+' offline joystick must not send camera requests'
        camera_state['online']=True;page.evaluate('refresh()')
        page.wait_for_function("document.querySelector('#status').dataset.online==='true'")
        page.keyboard.down('ArrowRight');page.wait_for_timeout(100);page.keyboard.up('ArrowRight');page.wait_for_timeout(100)
        assert len(vectors(calls))>before,name+' reconnect resumes camera commands'
        assert not errors,errors
        # Theme survives reload, and cosmetic changes never issue camera commands.
        before_theme=len(vectors(calls))
        if route=='/obs': page.locator('#compactSettings').click()
        page.locator('.theme-toggle:visible').click()
        assert page.locator('html').get_attribute('data-theme')=='light'
        assert len(vectors(calls))==before_theme
        if route=='/obs': page.locator('#compactSettings').click()
        page.screenshot(path=str(screenshots/f'PTZ-Vision-{name}-claro.png'),full_page=True)
        page.reload();page.wait_for_timeout(200)
        assert page.locator('html').get_attribute('data-theme')=='light'
        if route=='/obs': page.locator('#compactSettings').click()
        page.locator('.theme-toggle:visible').click()
        assert page.locator('html').get_attribute('data-theme')=='dark'
        if route=='/obs': page.locator('#compactSettings').click()
        assert not errors,errors
        page.close()
        print('PASS',name,': diagonal, spring return, bidirectional zoom, multitouch release, keyboard, settings and responsive layout')
    browser.close()
