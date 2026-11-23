"""Shared interaction assertions for desktop and Android preview layouts."""
def exercise_layout(page, button, enter=lambda:None, commands=lambda:[], screenshot=None):
    def set_value(name,value):
        page.locator('[data-layout-field='+name+']').evaluate('(e,v)=>{e.value=String(v);e.dispatchEvent(new Event("input",{bubbles:true}));}',value)
    def snapshot():
        return [page.locator(s).bounding_box() for s in ['#panStick','#zoomStick']]
    def same(a,b):
        return all(abs(x[k]-y[k])<2 for x,y in zip(a,b) for k in ['x','y','width','height'])
    def moving():
        return [v for v in commands() if any(abs(v.get(k,0))>0 for k in ['x','y','z'])]
    page.set_viewport_size({'width':1067,'height':667});page.wait_for_timeout(150);enter()
    initial=snapshot();before=len(moving());page.locator(button).click()
    editor=page.locator('.control-layout-editor');assert editor.is_visible()
    set_value('size',140);set_value('x',20);set_value('y',80)
    assert page.locator('#panStick').bounding_box()['width']>initial[0]['width']
    # Reposition by a real pointer gesture: it must never drive the camera.
    b=page.locator('#panStick').bounding_box();x,y=b['x']+b['width']/2,b['y']+b['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+55,y-10);page.mouse.up()
    page.keyboard.press('ArrowRight');page.wait_for_timeout(100)
    assert len(moving())==before,'Editing must not send camera movement'
    page.locator('[data-layout-action=cancel]').click();assert same(initial,snapshot()),'Cancel restores original layout'
    page.locator(button).click();set_value('size',140);set_value('x',20);set_value('y',80)
    page.locator('[data-layout-field=control]').select_option('zoom');set_value('size',80);set_value('x',85);set_value('y',70)
    # Touch-drag the zoom control, using its lower part outside the editor panel.
    b=page.locator('#zoomStick').bounding_box();x,y=b['x']+b['width']/2,b['y']+b['height']*.75
    cdp=page.context.new_cdp_session(page)
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':7}]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x-35,'y':y-10,'id':7}]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});page.wait_for_timeout(80)
    assert len(moving())==before,'Touch editing must not move camera'
    if screenshot:page.screenshot(path=str(screenshot))
    page.evaluate("()=>{window.originalLayoutStorage=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('fixture unavailable');};}")
    page.locator('[data-layout-action=save]').click();assert editor.is_visible()
    assert 'Não foi possível salvar' in page.locator('.layout-editor-status').inner_text()
    page.evaluate('()=>{Storage.prototype.setItem=window.originalLayoutStorage;}')
    page.locator('[data-layout-action=save]').click();landscape=snapshot()
    page.reload();page.wait_for_timeout(250);enter();page.wait_for_timeout(120)
    assert same(landscape,snapshot()),'Saved layout survives reload'
    before_move=len(moving());page.locator('#panStick').focus();page.keyboard.down('ArrowRight');page.wait_for_timeout(100);page.keyboard.up('ArrowRight');page.wait_for_timeout(100)
    assert len(moving())>before_move,'Saved layout still controls the camera'
    assert all(v==0 for v in commands()[-1].values()),'Release still sends neutral after customization' 
    page.locator(button).click();page.locator('[data-layout-action=reset]').click();page.locator('[data-layout-action=cancel]').click()
    assert same(landscape,snapshot()),'Cancel also cancels reset'
    page.set_viewport_size({'width':667,'height':1067});page.wait_for_timeout(150)
    page.locator(button).click();set_value('size',70);set_value('x',0);set_value('y',100);page.locator('[data-layout-action=save]').click()
    portrait=snapshot();assert portrait[0]['width']<landscape[0]['width']
    page.set_viewport_size({'width':1067,'height':667});page.wait_for_timeout(150)
    assert same(landscape,snapshot()),'Landscape layout restored after rotation'
    page.set_viewport_size({'width':667,'height':1067});page.wait_for_timeout(150)
    assert same(portrait,snapshot()),'Portrait layout saved independently'
    # Clamp saved controls inside every supported viewport and reset on Escape.
    for w,h in [(360,740),(844,390),(1280,800)]:
        page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(120)
        for b in snapshot():assert b['x']>=0 and b['y']>=0 and b['x']+b['width']<=w+1 and b['y']+b['height']<=h+1,(w,h,b)
    page.locator(button).click();page.keyboard.press('Escape');assert editor.is_hidden()
    print('PASS layout: resize, mouse/touch drag, no PTZ while editing, save/reload, cancel/reset, orientation profiles and bounds')
