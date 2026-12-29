"""Real browser integration test for unified 4-view workspace, run from repo root."""
import pathlib, os, json, tempfile
from playwright.sync_api import sync_playwright,expect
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
    btn(page,'מחברים').click();page.locator('.panel .list button').filter(has_text='IPE300').first.click()
    page.get_by_role('button',name='KAYAN Architect',exact=False).click()
    d=page.get_by_role('dialog',name='KAYAN Architect');expect(d.locator('.gw-grid')).to_be_visible(timeout=30000)
    btn(d,'מקורות וספרייה').click()
    d.locator('.arc-catalog button').filter(has_text='פלטות אגף ופלטת גוף').filter(has_text='מתכון פרמטרי').first.click()
    expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    expect(d.locator('.gw-projection')).to_have_count(3)
    expect(d.locator('.gw-3d canvas')).to_be_visible(timeout=30000)
    d.locator('.arc-tree-list button').filter(has_text='פלטת אגף עליון').first.click()
    expect(d.locator('.gw-projection').first).to_have_attribute('data-selected-part',__import__('re').compile(r'#P1$'))
    print('SELECTED',d.locator('.gw-projection').first.get_attribute('data-selected-part'),flush=True)
    print('CANVAS',d.locator('.gw-3d canvas').bounding_box(),flush=True)
    shot(page,'KAYAN-1.2-01-four-views.jpg')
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
    print('RELATION',d.locator('.gw-ribbon').inner_text(),flush=True)
    shot(page,'KAYAN-1.2-02-visual-constraint.jpg')
    btn(d,'צור קשר').click();expect(btn(d,'החל קשר')).to_be_enabled(timeout=90000);btn(d,'החל קשר').click()
    expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
    expect(d.locator('.gw-rule')).to_contain_text('מתקיים',timeout=30000)
    expect(d.locator('.gw-rule')).to_contain_text('מניע · הצבה')
    label=d.locator('.gw-projection').first.get_by_role('button',name='גרור תווית קשר');bb=label.bounding_box()
    if bb:
        page.mouse.move(bb['x']+bb['width']/2,bb['y']+bb['height']/2);page.mouse.down();page.mouse.move(bb['x']+bb['width']/2+30,bb['y']+bb['height']/2+35,steps=8);page.mouse.up()
    shot(page,'KAYAN-1.2-03-constraint-result.jpg')
    # Confirm existing dimensions/equation editor remains available.
    btn(d,'מידות ועריכה').click();expect(d.locator('.vs-svg')).to_be_visible()
    expect(d.locator('.vs-fields')).to_contain_text('עובי פלטה')
    btn(d,'4 מבטים').click()
    btn(d,'חיפוש ותיקון').click();btn(d,'בדוק רק את הטיוטה').click()
    expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=90000)
    print('PASS',d.locator('.arc-kpis').all_text_contents(),flush=True)
    with tempfile.TemporaryDirectory() as td:
        with page.expect_download() as dl:btn(d,'ייצא פרט').click()
        f=pathlib.Path(td)/'relation.k27lib';dl.value.save_as(str(f));c=json.loads(f.read_text())['items'][0]
        assert len(c['comps'])==7 and c['constraints'][-1]['relation']['drive']=='P1'
        btn(d,'שמור בספרייה').click()
        assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.constraints?.some(q=>q.relation?.drive==="P1"))')
        btn(d,'החל על 1 צמתים').click();expect(d).not_to_be_visible(timeout=30000)
        with page.expect_download() as dl:page.keyboard.press('Control+Shift+s')
        f=pathlib.Path(td)/'project.k27';dl.value.save_as(str(f));p=json.loads(f.read_text())
        assert p['joints']['B:a']['constraints'][-1]['relation']['drive']=='P1'
        print('PASS export, personal catalogue, project application',flush=True)
    assert not errors, errors
    browser.close()
