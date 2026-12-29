"""Actual offline UI: visual source selection, dimension links, edge constraint, save/apply."""
import json,os,pathlib,tempfile
from playwright.sync_api import sync_playwright,expect
from profile_helper import choose_profile
root=pathlib.Path.cwd()
out=pathlib.Path(os.environ.get('K27_SCREENSHOTS','docs/visual'));out.mkdir(parents=True,exist_ok=True)
def btn(d,n):return d.get_by_role('button',name=n,exact=True)
def shot(page,n):
 page.wait_for_timeout(350);page.screenshot(path=str(out/(n+'.jpg')),type='jpeg',quality=94);print('SCREEN',n,flush=True)
def ready(d):
 d.page.wait_for_timeout(500)
 try:expect(d.locator('.arc-status')).to_contain_text('טיוטה עברה שער בנייה',timeout=30000)
 except Exception:
  print('BLOCKED',d.locator('.arc-alert').all_text_contents(),flush=True);d.page.screenshot(path=str(out/'failure.jpg'));raise
def choose(d,title):
 d.locator('.vs-fields button').filter(has_text=title).first.click()
def change(d,title,value):
 choose(d,title);ed=d.locator('.vs-editor')
 btn(ed,'מידה קבועה').click();ed.get_by_label('ערך מידה בשרטוט',exact=True).fill(str(value))
 ed.get_by_role('button',name='החל מידה' if not ed.get_by_role('button',name='נתק קשר וקבע מידה',exact=True).count() else 'נתק קשר וקבע מידה',exact=True).click()
 ready(d)
def link(d,title,source,factor,offset):
 choose(d,title);ed=d.locator('.vs-editor');btn(ed,'קישור למידה אחרת').click()
 ed.get_by_label('מידת מקור בשרטוט',exact=True).select_option(source)
 ed.get_by_label('כפולת קשר',exact=True).fill(str(factor));ed.get_by_label('תוספת קשר',exact=True).fill(str(offset))
 btn(ed,'החל מידה').click();ready(d)
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_EXECUTABLE'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=browser.new_page(viewport={'width':1536,'height':1000},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
 page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
 with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
 fc.value.set_files(str(root/'examples/architect.k27'));page.wait_for_timeout(500)
 btn(page,'מחברים').click();page.locator('.panel .list button').filter(has_text='IPE300').first.click()
 page.get_by_role('button',name='KAYAN Architect',exact=False).click()
 d=page.get_by_role('dialog',name='KAYAN Architect');btn(d,'שרטוט וקשרים').click();expect(d.locator('.vs-svg')).to_be_visible(timeout=30000)
 shot(page,'01-direct-drawing')
 btn(d,'+ מחבר חדש').click();expect(d.locator('.arc-object')).to_contain_text('מחבר חופשי חדש')
 name=d.get_by_label('שם הטיוטה',exact=True);name.fill('KAYAN | מחבר מתוך השרטוט');name.press('Tab')
 btn(d,'+ פלטה').click();ready(d)
 # Click actual dimension label and actual source geometry, not a formula input.
 d.get_by_role('button',name='ערוך גובה פלטה',exact=True).locator('rect').click()
 expect(d.locator('.vs-editor-title')).to_contain_text('גובה פלטה')
 source=d.get_by_role('button',name='מקור גובה הפרופיל המחובר',exact=True)
 expect(source).to_be_visible(timeout=30000);source.locator('rect').click()
 ed=d.locator('.vs-editor');expect(ed.get_by_label('מידת מקור בשרטוט',exact=True)).to_have_value('h')
 ed.get_by_label('כפולת קשר',exact=True).fill('0.5');ed.get_by_label('תוספת קשר',exact=True).fill('0')
 shot(page,'02-visual-link')
 btn(ed,'החל מידה').click();ready(d)
 expect(d.locator('.vs-editor-title')).to_contain_text('150')
 expect(d.locator('.vs-editor-title')).to_contain_text('גובה הפרופיל המחובר')
 shot(page,'03-linked-dimension')
 change(d,'עובי פלטה',12);change(d,'גרון ריתוך',4)
 btn(d,'שכפל עם היסט Y נגדי').click();ready(d)
 expect(d.locator('.vs-head')).to_contain_text('צד נגדי')
 btn(d,'+ קבוצת ברגים').click()
 sf=d.get_by_label('משטח ייחוס',exact=True)
 opts=sf.locator('option').all_text_contents()
 print('SURFACES',opts,flush=True)
 v=sf.locator('option').filter(has_text='פלטה חדשה · פנים').first.get_attribute('value');sf.select_option(v)
 expect(d.locator('.arc-status')).to_contain_text('תצוגת טיוטה חסומה',timeout=30000)
 assert 'קרוב לקצה' in ' '.join(d.locator('.arc-alert').all_text_contents())
 link(d,'היסט Y','gap',1,30);change(d,'קוטר בורג',16);ready(d)
 # Select first actual plate and click measured minimum edge distance.
 d.locator('.arc-tree-list button').filter(has_text='פלטה חדשה').first.click()
 choose(d,'מרחק קדח לשפה')
 expect(d.locator('.vs-editor')).to_contain_text('הגבל את המידה בפועל')
 d.get_by_label('מרחק שפה מזערי נדרש',exact=True).fill('25')
 d.locator('.vs-editor').get_by_role('button',name='הוסף אילוץ',exact=True).click()
 ready(d);expect(d.locator('.vs-rule-strip')).to_contain_text('מרחק קדח לשפה ≥ 25')
 expect(d.locator('.vs-svg')).to_contain_text('עומד בדרישה · מינימום 25 מ״מ')
 expect(d.get_by_label('שנה מינימום מרחק שפה',exact=True)).to_have_value('25')
 shot(page,'04-edge-constraint')
 # Same recipe, two real joints and one profile scenario.
 btn(d,'חיפוש ותיקון').click();d.locator('.arc-targets label').filter(has_text='B2:a').locator('input').check()
 d.locator('.arc-inspector .arc-panel-title').filter(has_text='חתכי מבחן').get_by_role('button',name='+',exact=True).click()
 choose_profile(d,'חתך מחובר 1','IPE240')
 btn(d,'בדוק רק את הטיוטה').click()
 expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=90000)
 expect(btn(d,'החל על 2 צמתים')).to_be_enabled()
 d.locator('.arc-result').scroll_into_view_if_needed();shot(page,'05-verified-three-scenarios')
 with page.expect_download() as dl:btn(d,'ייצא פרט').click()
 f=pathlib.Path(td)/'part.k27lib';dl.value.save_as(str(f));c=json.loads(f.read_text())['items'][0]
 assert c['type']=='custom' and len(c['comps'])==3 and len(c['constraints'])==1
 assert c['comps'][0]['w']=='(h)*(0.5)' and c['comps'][0]['t']==12
 assert c['constraints'][0]['expr'].endswith('edgeMin>=25')
 btn(d,'שמור בספרייה').click();assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.name.includes("מחבר מתוך השרטוט"))')
 btn(d,'החל על 2 צמתים').click();expect(d).not_to_be_visible(timeout=30000)
 with page.expect_download() as dl:page.keyboard.press('Control+Shift+s')
 f=pathlib.Path(td)/'project.k27';dl.value.save_as(str(f));r=json.loads(f.read_text());assert r['joints']['B:a']['type']==r['joints']['B2:a']['type']=='custom'
 assert not errors,errors
 shot(page,'06-applied')
 print('PASS visual drawing source, affine link, exact measure constraint, three scenarios, library, atomic application, no page errors',flush=True)
 browser.close()
