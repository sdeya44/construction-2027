"""Real Chromium: slot generation, evidence, actual edit, contradiction, library export."""
import os,pathlib,json,tempfile
from playwright.sync_api import sync_playwright,expect
from studio_helper import open_studio
from profile_helper import choose_profile
root=pathlib.Path.cwd()
out=root/'docs/core/screens';out.mkdir(exist_ok=True)
def btn(q,n):return q.get_by_role('button',name=n,exact=True)
def shot(page,name):
    page.wait_for_timeout(350);page.screenshot(path=str(out/name),type='jpeg',quality=93);print('SCREEN',name,flush=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1800,'height':1150},accept_downloads=True)
    page.set_default_timeout(45000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
    page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
    with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
    fc.value.set_files(str(root/'examples/geometry-core-start.k27'))
    page.wait_for_timeout(500);d=open_studio(page,'RHS80x80x4')
    btn(d,'הרכבה וקשרים').click()
    expect(d.locator('.ap-shell')).to_be_visible()
    d.get_by_role('button',name='דוגמת חריץ',exact=False).click()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    expect(d.locator('.core-proof-metrics')).to_contain_text('19.98')
    expect(d.locator('.core-proof-metrics')).to_contain_text('12')
    expect(d.locator('[data-core-cut="slot1"]')).to_have_count(3)
    assert not errors,errors
    shot(page,'KAYAN-6.0-01-slot.jpg')
    btn(d,'בודד חלק מעובד').click()
    btn(d.locator('.gw-3d'),'על').click()
    shot(page,'KAYAN-6.0-02-isolated.jpg')
    btn(d.locator('.gw-3d'),'תלת־ממד').click()
    btn(d,'הצג הרכבה').click()
    # Edit actual shape clearance formula via form.
    d.get_by_role('textbox',name='מרווח לכל צד (מ״מ)',exact=True).fill('2')
    btn(d,'החל פעולה').click()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    expect(d.locator('.core-proof-metrics')).to_contain_text('14')
    btn(d,'משוואות מידה').click()
    expect(d.locator('.core-evidence')).to_contain_text('דרגה 2/2')
    shot(page,'KAYAN-6.0-03-equations.jpg')
    # Reject overconstraint by adding a third inconsistent equation.
    btn(d,'+ משוואה').click()
    d.get_by_role('textbox',name='צד שמאל 3',exact=True).fill('reach')
    d.get_by_role('textbox',name='צד ימין 3',exact=True).fill('700')
    btn(d,'פתור משוואות').click()
    expect(d.locator('.ap-badge')).to_contain_text('טיוטה חסומה')
    expect(d.locator('[data-core-cut="slot1"]')).to_have_count(0)
    expect(d.locator('.core-evidence')).to_contain_text('אין פתרון משותף')
    shot(page,'KAYAN-6.0-04-conflict.jpg')
    btn(d,'בטל עריכת טיוטה').click()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    btn(d.locator('.core-tabs'),'עיבוד חומר').click()
    choose_profile(d,'חתך מבחן מחובר','RHS100x100x5')
    btn(d,'בדוק שינוי חתך').click()
    expect(d.locator('.ap-trialbar')).to_be_visible()
    expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
    shot(page,'KAYAN-6.0-05-profile.jpg')
    btn(d,'חזור לצומת האמיתי').click()
    btn(d,'בדוק לשמירה בספרייה').click()
    expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=60000)
    with tempfile.TemporaryDirectory() as td:
        with page.expect_download() as dl:btn(d,'ייצא פרט').click()
        path=pathlib.Path(td)/'core.k27lib';dl.value.save_as(str(path))
        item=json.loads(path.read_text())['items'][0]
        assert len(item['coreCuts'])==1 and len(item['coreDimensions']['equations'])==2
        (root/'docs/core/e2e-export.k27lib').write_text(path.read_text())
        btn(d,'שמור בספרייה').click()
        assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.coreCuts?.some(q=>q.shape?.kind==="fit"))')
        d.get_by_role('checkbox',name='אני מאשר החלפת הגדרות ערוכות ביעדים (לא נעילות)').check()
        btn(d,'החל על 1 צמתים').click();expect(d).not_to_be_visible(timeout=30000)
        with page.expect_download() as dl3:page.keyboard.press('Control+Shift+s')
        path3=pathlib.Path(td)/'core.k27';dl3.value.save_as(str(path3));saved=json.loads(path3.read_text())
        assert len(saved['joints']['R:a']['coreCuts'])==1
    print('PASS slot authoring, measured cut, edit gap, simultaneous dimensions, contradiction, undo, profile, verified library, apply',flush=True)
    assert not errors,errors
    browser.close()
