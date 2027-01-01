"""Exercise the actual standalone browser UI, including unsupported language,
finite scenario search, real rendered candidate, accepted definition and saved library."""
import os,pathlib,json,tempfile,re
from playwright.sync_api import sync_playwright,expect
from studio_helper import open_studio,open_study,four_views
from profile_helper import choose_profile
root=pathlib.Path.cwd()
out=root/'docs/intent/screens';out.mkdir(exist_ok=True)
def btn(q,n):return q.get_by_role('button',name=n,exact=True)
def shot(page,name):
    page.wait_for_timeout(500);page.screenshot(path=str(out/name),type='jpeg',quality=93);print('SCREEN',name,flush=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1800,'height':1150},accept_downloads=True)
    page.set_default_timeout(120000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
    page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
    with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
    fc.value.set_files(str(root/'examples/design-intent.k27'))
    page.wait_for_timeout(500);d=open_studio(page,'IPE300')
    btn(d,'התאמה חכמה').click();btn(d,'צור לפי דרישות תכנון').click()
    txt=d.get_by_role('textbox',name='תיאור כוונת המחבר')
    original=txt.input_value();txt.fill(original+'; חריץ אלכסון')
    btn(d,'פענח דרישות').click();expect(d.get_by_role('alert')).to_contain_text('דרישה שאינה נתמכת')
    btn(d,'זוג פלטות גוף').click();btn(d,'פענח דרישות').click()
    expect(d.locator('.di-confirm')).to_contain_text('זוג פלטות גוף סימטריות')
    # The visual controls change actual parsed intent and the raw specification.
    d.locator('.di-edit summary').click()
    b=d.locator('.di-edit-choice').first.get_by_role('button',name='10',exact=True)
    b.click();assert 'עובי 8;' in txt.input_value()
    b.click();assert 'עובי 8,10;' in txt.input_value()
    d.locator('.di-edit summary').click()
    choose_profile(d,'חתך מחובר תרחיש 1','IPE330')
    choose_profile(d,'חתך נושא תרחיש 1','HEB340')
    choose_profile(d,'חתך מחובר תרחיש 2','IPE270')
    shot(page,'KAYAN-3.0-01-intent.jpg')
    d.get_by_role('button',name=re.compile('אשר דרישות וחפש חלופות')).click()
    expect(d.locator('.di-result-head').first).to_contain_text('חיפוש הושלם',timeout=120000)
    print('RESULT',d.locator('.di-result-head').first.inner_text(),flush=True)
    expect(d.locator('.di-table tbody tr')).to_have_count(16)
    # Select an actual successful complex candidate (with stiffeners, 3 rows).
    rows=d.locator('.di-table tbody tr').filter(has_text='צלעות').filter(has=page.locator('td:nth-child(3)',has_text=re.compile('^3$'))).filter(has_text='3/3')
    assert rows.count()>0
    rows.first.get_by_role('button').click()
    expect(d.locator('.di-viewport canvas')).to_be_visible(timeout=30000)
    d.locator('.di-detail .di-pills button').nth(1).click()
    expect(d.locator('.di-viewport canvas')).to_be_visible()
    expect(d.locator('.di-stats')).to_contain_text('קדחים')
    print('PASS scenario selection and real model',flush=True)
    shot(page,'KAYAN-3.0-02-alternatives.jpg')
    d.locator('.di-detail').scroll_into_view_if_needed()
    shot(page,'KAYAN-3.0-03-geometry.jpg')
    with tempfile.TemporaryDirectory() as td:
        with page.expect_download() as dl:btn(d,'ייצוא דוח ראיות').click()
        path=pathlib.Path(td)/'intent.json';dl.value.save_as(str(path));report=json.loads(path.read_text());assert report['complete'] and report['done']==48
        choice=next(q['candidate']['choice'] for q in report['rows'] if q['candidate']['stiff'] and q['candidate']['rows']==3 and q['ok']);assert choice['endFits'] and any(q.get('relation') for q in choice['constraints'])
        btn(d,'פתח כטיוטה פרמטרית').click()
        expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=60000)
        four_views(d);expect(d.locator('.gw-projection')).to_have_count(3)
        shot(page,'KAYAN-3.0-04-in-editor.jpg')
        open_study(d);btn(d,'בדוק רק את הטיוטה').click()
        expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=60000)
        with page.expect_download() as dl2:btn(d,'ייצא פרט').click()
        path2=pathlib.Path(td)/'intent.k27lib';dl2.value.save_as(str(path2));data=json.loads(path2.read_text())['items'][0]
        assert len(data['comps'])==5 and data['endFits'] and any(q.get('relation',{}).get('drive')=='IB' for q in data['constraints'])
        btn(d,'שמור בספרייה').click()
        assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.constraints?.some(q=>q.relation?.drive==="IB"))')
        btn(d,'החל על 1 צמתים').click();expect(d).not_to_be_visible(timeout=30000)
        with page.expect_download() as dl3:page.keyboard.press('Control+Shift+s')
        path3=pathlib.Path(td)/'intent.k27';dl3.value.save_as(str(path3));saved=json.loads(path3.read_text())
        assert saved['joints']['B:a']['endFits'] and any('intent.symmetry' in str(q['expr']) for q in saved['joints']['B:a']['constraints'])
        print('PASS accepted editable definition, library export, project application',flush=True)
    assert not errors,errors
    browser.close()
