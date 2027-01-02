"""Exercise the real application UI, common pose solve, scenario, rule edits,
geometry relation creation, undo, checked export, library and project application."""
import os,pathlib,json,tempfile,re
from playwright.sync_api import sync_playwright,expect
from studio_helper import open_studio
from profile_helper import choose_profile
root=pathlib.Path.cwd()
out=root/'docs/assembly/screens';out.mkdir(exist_ok=True)
def btn(q,n):return q.get_by_role('button',name=n,exact=True)
def shot(page,name):
    page.wait_for_timeout(400);page.screenshot(path=str(out/name),type='jpeg',quality=93);print('SCREEN',name,flush=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1800,'height':1150},accept_downloads=True)
    page.set_default_timeout(90000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
    page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
    with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
    fc.value.set_files(str(root/'examples/assembly-pro-start.k27'))
    page.wait_for_timeout(500);d=open_studio(page,'IPE300')
    btn(d,'הרכבה וקשרים').click()
    expect(d.locator('.ap-shell')).to_be_visible()
    shot(page,'KAYAN-4.0-01-workspace.jpg')
    d.get_by_role('button',name='דוגמת אגפים',exact=False).click()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער',timeout=60000)
    expect(d.locator('.ap-solver b')).to_have_text('6 / 6')
    expect(d.locator('.ap-stat').nth(0).locator('b')).to_have_text('7')
    expect(d.locator('.ap-stat').nth(1).locator('b')).to_have_text('16')
    assert not errors,errors
    d.locator('.ap-relationbar [data-relation-status]').nth(2).click()
    expect(d.locator('.gw-projection')).to_have_count(3)
    expect(d.locator('.gw-projection [data-ref]').first).to_be_visible()
    shot(page,'KAYAN-4.0-02-coupled.jpg')
    # Create a true joint relation using the UI's semantic reference picker.
    btn(d,'+ קשר גאומטרי').click()
    A=d.get_by_role('combobox',name='ייחוס A',exact=True);B=d.get_by_role('combobox',name='ייחוס B',exact=True)
    A.select_option(value=json.dumps({'kind':'plateCenter','key':'P1'},separators=(',',':')))
    B.select_option(value=json.dumps({'kind':'worldPlane','key':'Y'},separators=(',',':')))
    d.get_by_role('combobox',name='סוג קשר גאומטרי').select_option('offset')
    d.get_by_role('checkbox',name='הנע רכיב').check()
    d.get_by_role('textbox',name='היסט גאומטרי').fill('h-h')
    shot(page,'KAYAN-4.0-03-relation.jpg')
    btn(d,'צור קשר').click();expect(btn(d,'החל קשר')).to_be_enabled(timeout=90000);btn(d,'החל קשר').click()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    expect(d.locator('.ap-relationbar [data-relation-status]')).to_have_count(7)
    # Profile scenario is actually rebuilt and original draft stays intact.
    choose_profile(d,'חתך מבחן מחובר','IPE330')
    btn(d,'בדוק שינוי חתך').click()
    expect(d.locator('.ap-trialbar')).to_be_visible()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    expect(d.locator('.ap-solver b')).to_have_text('6 / 6')
    d.locator('.ap-relationbar [data-relation-status]').nth(2).click()
    expect(d.get_by_text('330 / 330 mm',exact=True).first).to_be_visible()
    shot(page,'KAYAN-4.0-04-profile.jpg')
    btn(d,'חזור לצומת האמיתי').click()
    # Alter reciprocal requirement to a known contradiction. It is tried on a copy, and the draft stays solved.
    revision=d.locator('.arc-revision').inner_text()
    pair=d.locator('.gw-rule').filter(has_text='מרווח פלטות לפי גובה הקורה').first
    pair.get_by_role('button',name='ערוך',exact=True).click()
    editor=d.get_by_role('region',name='עורך קשר חזותי');expect(editor).to_be_visible()
    btn(editor,'ערוך משוואת היעד').click()
    editor.get_by_label('היסט גאומטרי',exact=True).fill('h+40')
    btn(editor,'צור קשר').click()
    expect(editor.locator('.vc-trial.bad')).to_contain_text('הטיוטה לא שונתה',timeout=90000)
    expect(btn(editor,'החל קשר')).to_have_count(0)
    shot(page,'KAYAN-4.0-05-conflict.jpg')
    btn(editor,'סגור ללא שינוי').click()
    expect(d.locator('.arc-revision')).to_have_text(revision)
    expect(d.locator('.ap-solver b')).to_have_text('6 / 6')
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    # Undo and redo of the accepted relation.
    d.get_by_role('button',name='בטל עריכת טיוטה').click()
    expect(d.locator('.ap-relationbar [data-relation-status]')).to_have_count(6)
    d.get_by_role('button',name='חזור על עריכה').click()
    expect(d.locator('.ap-relationbar [data-relation-status]')).to_have_count(7)
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    # Save via existing checked path.
    btn(d,'בדוק לשמירה בספרייה').click()
    expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=60000)
    with tempfile.TemporaryDirectory() as td:
        with page.expect_download() as dl:btn(d,'ייצא פרט').click()
        path=pathlib.Path(td)/'assembly.k27lib';dl.value.save_as(str(path))
        item=json.loads(path.read_text())['items'][0]
        assert len(item['constraints'])==7 and any(q.get('relation',{}).get('offsetExpr')=='h-h' for q in item['constraints'])
        btn(d,'שמור בספרייה').click()
        assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.constraints?.some(q=>q.relation?.motion==="assemblyMounted"))')
        btn(d,'החל על 1 צמתים').click();expect(d).not_to_be_visible(timeout=30000)
        with page.expect_download() as dl3:page.keyboard.press('Control+Shift+s')
        path3=pathlib.Path(td)/'assembly.k27';dl3.value.save_as(str(path3));saved=json.loads(path3.read_text())
        assert len(saved['joints']['B:a']['constraints'])==7
    print('PASS coupled solve, relation authoring, profile scenario, contradiction, undo, library, apply',flush=True)
    assert not errors,errors
    browser.close()
