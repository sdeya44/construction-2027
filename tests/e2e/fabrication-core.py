"""Actual standalone UI: measured sections and coordinates, verified export,
   restricted false flattening, tube inspection and stale revision protection."""
import pathlib,os,tempfile,zipfile,json
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
out=root/'docs/fabrication-core/screens'
def btn(page,name):return page.get_by_role('button',name=name,exact=True)
def shot(page,name):
    page.wait_for_timeout(350)
    page.screenshot(path=str(out/name),type='jpeg',quality=93)
    print('SCREEN',name,flush=True)
def load(page,filename):
    with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
    fc.value.set_files(str(root/'examples'/filename))
    page.wait_for_timeout(400)
def architect(page):
    btn(page,'מחברים').click()
    page.locator('.panel .list button').filter(has_text='RHS80x80x4').first.click()
    page.get_by_role('button',name='KAYAN Architect',exact=False).click()
    d=page.get_by_role('dialog',name='KAYAN Architect')
    expect(d.locator('.ap-shell')).to_be_visible()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    btn(d,'תיק חלק מעובד').click()
    expect(d.locator('.cr-workspace')).to_be_visible()
    return d
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1800,'height':1150},accept_downloads=True);page.set_default_timeout(45000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
    page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
    load(page,'geometry-core-plate.k27')
    d=architect(page);expect(d.locator('.cr-state')).to_contain_text('מוצק שטוח הוכח')
    expect(d.locator('.cr-metrics')).to_contain_text('0.7384');expect(d.locator('.cr-table tbody tr')).to_have_count(4)
    shot(page,'KAYAN-7.0-01-flat-plate.jpg')
    d.get_by_role('button',name='בחר לולאה 2').click();expect(d.locator('.cr-coordinates')).to_be_visible()
    shot(page,'KAYAN-7.0-02-coordinates.jpg')
    page.keyboard.press('Escape');expect(d).not_to_be_visible()
    btn(page,'ייצור').click();expect(page.locator('.cr-panel')).to_be_visible()
    with tempfile.TemporaryDirectory() as td:
        with page.expect_download() as dl:btn(page,'תיק ביקורת ZIP').click()
        path=pathlib.Path(td)/'p.zip';dl.value.save_as(str(path))
        with zipfile.ZipFile(path) as z:
            assert z.testzip() is None
            names=z.namelist();assert any(n.endswith('.dxf') for n in names)
            assert 'geometry-review.pdf' in names
            r=json.loads(z.read('geometry-review.json'));assert r['parts'][0]['flat']['ok']
        # actual export by click, not simulated
        with page.expect_download() as pd:btn(page,'PDF חתכים').click()
        pdf=pathlib.Path(td)/'review.pdf';pd.value.save_as(str(pdf));assert pdf.read_bytes().startswith(b'%PDF')
        with page.expect_download() as dx:btn(page,'DXF ביקורת בלבד').click()
        dxf=pathlib.Path(td)/'p.dxf';dx.value.save_as(str(dxf));assert b'REVIEW_WARNING' in dxf.read_bytes()
    # open RHS actual slit and inspect specific plane
    load(page,'geometry-core-slot.k27')
    d=architect(page);expect(d.locator('.cr-state')).to_contain_text('חתכי פרופיל מדודים')
    expect(d.locator('.cr-drawings')).to_have_class('cr-drawings has-detail')
    btn(d,'V+').click();shot(page,'KAYAN-7.0-03-wall-section.jpg')
    btn(d,'חתך רוחבי').click();expect(d.locator('.cr-section-head')).to_contain_text('חתך רוחבי')
    shot(page,'KAYAN-7.0-04-cross-section.jpg')
    page.keyboard.press('Escape');expect(d).not_to_be_visible()
    btn(page,'ייצור').click();expect(btn(page,'DXF ביקורת בלבד')).to_be_disabled()
    load(page,'fabrication-core-blind.k27')
    d=architect(page);expect(d.locator('.cr-state')).to_contain_text('מתאר שטוח נדחה')
    shot(page,'KAYAN-7.0-05-blind-pocket.jpg')
    page.keyboard.press('Escape');expect(d).not_to_be_visible()
    btn(page,'ייצור').click();expect(btn(page,'DXF ביקורת בלבד')).to_be_disabled()
    assert not errors,errors
    print('PASS: actual plate and wall sections, coordinate selection, ZIP/PDF/DXF download, blind pocket blocked; no page errors',flush=True)
    browser.close()
