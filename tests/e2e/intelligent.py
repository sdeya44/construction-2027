"""Real browser integration test of intelligent construction, reference selection, drag, end fit, export and application, run from repo root."""
import pathlib, os, json, tempfile
from playwright.sync_api import sync_playwright,expect
from studio_helper import open_studio,open_study,load_source,advanced_drawing
root=pathlib.Path.cwd()
out=pathlib.Path(os.environ.get('KAYAN_SCREEN_DIR',str(root.parent.parent/'deliverables')))
out.mkdir(exist_ok=True,parents=True)
def btn(d,n):return d.get_by_role('button',name=n,exact=True)
def shot(page,name):
    page.wait_for_timeout(700);page.screenshot(path=str(out/name),type='jpeg',quality=95); print('SCREEN',name,flush=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1800,'height':1150},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept());page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
    page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
    with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
    fc.value.set_files(str(root/'examples/architect.k27'));page.wait_for_timeout(500)
    d=open_studio(page,'IPE300')
    load_source(d,'tpl:flangePlates');btn(d,'4 מבטים').click();expect(d.locator('.gw-grid')).to_be_visible(timeout=30000)
    expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    expect(d.locator('.gw-projection')).to_have_count(3)
    expect(d.locator('.gw-3d canvas')).to_be_visible(timeout=30000)
    d.locator('.arc-tree-list button').filter(has_text='פלטת אגף עליון').first.click()
    expect(d.locator('.gw-projection').first).to_have_attribute('data-selected-part',__import__('re').compile(r'#P1$'))
    print('SELECTED',d.locator('.gw-projection').first.get_attribute('data-selected-part'),flush=True)
    print('CANVAS',d.locator('.gw-3d canvas').bounding_box(),flush=True)
    shot(page,'KAYAN-2.0-01-arrangement.jpg')
    # A direct-handle edit must create a new revision and undo must restore it.
    btn(d,'✥ גרור רכיב').click()
    handle=d.locator('.gw-projection').get_by_role('button',name=__import__('re').compile('גרור מיקום')).first
    expect(handle).to_be_visible();box=handle.bounding_box();assert box
    before=d.locator('.arc-revision').inner_text()
    page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);page.mouse.down();page.mouse.move(box['x']+box['width']/2+3,box['y']+box['height']/2+4,steps=6);page.mouse.up()
    expect(d.locator('.arc-revision')).not_to_have_text(before,timeout=10000)
    btn(d,'בטל עריכת טיוטה').click();expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    print('PASS direct drag and undo',flush=True)
    btn(d,'+ קשר גאומטרי').click()
    # Click the actual projected edge/plane marker; B chosen by semantic face selector.
    els=d.locator('.gw-projection').first.locator('[data-ref]')
    keys=els.evaluate_all('(els)=>els.map(e=>e.dataset.ref)')
    print('MARKERS',keys,flush=True)
    face=json.dumps({'kind':'surface','key':'P1+'},separators=(',',':'))
    target=els.filter(has_text='P1 · פנים').first
    target.locator('rect').click()
    expect(d.get_by_role('combobox',name='ייחוס A')).to_have_value(face)
    b=d.get_by_role('combobox',name='ייחוס B')
    options=b.locator('option').evaluate_all('(els)=>els.map(e=>({v:e.value,t:e.textContent}))')
    source=next(q['v'] for q in options if '"key":"sec.top"' in q['v'])
    b.select_option(source);expect(d.get_by_role('checkbox',name='הנע רכיב')).to_be_enabled()
    d.get_by_role('checkbox',name='הנע רכיב').check()
    print('RELATION',d.locator('.vc-builder').inner_text(),flush=True)
    shot(page,'KAYAN-2.0-02-plate-pose.jpg')
    btn(d,'צור קשר').click();expect(btn(d,'החל קשר')).to_be_enabled(timeout=90000);btn(d,'החל קשר').click()
    expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    expect(d.locator('.gw-rule')).to_contain_text('מתקיים',timeout=30000)
    expect(d.locator('.gw-rule')).to_contain_text('מניע · הצבה')
    expect(d.locator('.gi-evidence')).to_contain_text('דרגות מוגדרות')
    label=d.locator('.gw-projection').first.get_by_role('button',name='גרור תווית קשר');bb=label.bounding_box()
    if bb:
        page.mouse.move(bb['x']+bb['width']/2,bb['y']+bb['height']/2);page.mouse.down();page.mouse.move(bb['x']+bb['width']/2-12,bb['y']+bb['height']/2-8,steps=8);page.mouse.up()
    shot(page,'KAYAN-2.0-03-pose-evidence.jpg')
    # Confirm existing dimensions/equation editor remains available.
    advanced_drawing(d)
    expect(d.locator('.vs-fields')).to_contain_text('עובי פלטה')
    btn(d,'4 מבטים').click()
    d.locator('.arc-tree-list button').filter(has_text='ברגים בגוף').first.click()
    btn(d,'+ קשר גאומטרי').click();btn(d,'נקודות ופינות').click()
    marker=d.locator('.gw-projection').first.locator('[data-ref]').filter(has_text='B2 · מרכז').first
    expect(marker).to_be_visible();marker.locator('rect').click()
    a=d.get_by_role('combobox',name='ייחוס A');assert '"kind":"framePoint"' in a.input_value()
    b=d.get_by_role('combobox',name='ייחוס B');opts=b.locator('option').evaluate_all('(els)=>els.map(e=>({v:e.value,t:e.textContent}))')
    src=next(q['v'] for q in opts if '"kind":"plateEdge"' in q['v'] and '"key":"P3"' in q['v'])
    b.select_option(src);d.get_by_role('checkbox',name='הנע רכיב').check()
    shot(page,'KAYAN-2.0-04-bolt-pattern.jpg')
    btn(d,'צור קשר').click();expect(btn(d,'החל קשר')).to_be_enabled(timeout=90000);btn(d,'החל קשר').click();expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    expect(d.locator('.gw-rule')).to_have_count(2);expect(d.locator('.gi-evidence')).to_contain_text('דרגות מוגדרות')
    print('PASS bolt group driven by a plate edge',flush=True)
    # End fit uses the original gap with the original host face, preserving geometry.
    btn(d,'חיתוך קצה').click()
    b=d.get_by_role('combobox',name='מקור חיתוך');opts=b.locator('option').evaluate_all('(els)=>els.map(e=>({v:e.value,t:e.textContent}))')
    src=next(q['v'] for q in opts if '"key":"main.near"' in q['v']);b.select_option(src)
    d.get_by_role('combobox',name='מקור מידת חיתוך').select_option('gap')
    shot(page,'KAYAN-2.0-05-parametric-cut.jpg')
    btn(d,'החל חיתוך').click();expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    expect(d.locator('.gi-fits')).to_contain_text('מישור קצה חושב לפני רכיבים וקדחים')
    print('PASS parametric end fit',flush=True)
    open_study(d);btn(d,'בדוק רק את הטיוטה').click()
    expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=90000)
    print('PASS',d.locator('.arc-kpis').all_text_contents(),flush=True)
    with tempfile.TemporaryDirectory() as td:
        with page.expect_download() as dl:btn(d,'ייצא פרט').click()
        f=pathlib.Path(td)/'relation.k27lib';dl.value.save_as(str(f));c=json.loads(f.read_text())['items'][0]
        assert len(c['comps'])==7 and any(x.get('relation',{}).get('drive')=='P1' and x['relation']['motion']=='mounted' for x in c['constraints']) and any(x.get('relation',{}).get('drive')=='B2' for x in c['constraints']) and c['endFits']
        btn(d,'שמור בספרייה').click()
        assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.constraints?.some(q=>q.relation?.drive==="P1"))')
        btn(d,'החל על 1 צמתים').click();expect(d).not_to_be_visible(timeout=30000)
        with page.expect_download() as dl:page.keyboard.press('Control+Shift+s')
        f=pathlib.Path(td)/'project.k27';dl.value.save_as(str(f));p=json.loads(f.read_text())
        assert any(x.get('relation',{}).get('drive')=='P1' for x in p['joints']['B:a']['constraints']) and p['joints']['B:a']['endFits']
        print('PASS export, personal catalogue, project application',flush=True)
    assert not errors, errors
    browser.close()
