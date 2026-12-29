"""Real, offline Chromium acceptance of the 11.0 visual constraints and verified transactions.
Screenshots are optional and for local verification only.
"""
import os,pathlib,tempfile,json
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
def btn(c,t):return c.get_by_role('button',name=t,exact=True)
def shot(p,name):
 if os.environ.get('K27_SCREEN_DIR'):p.screenshot(path=os.environ['K27_SCREEN_DIR']+'/'+name+'.png')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=str(root.parent/'browser/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 errors=[]
 def open_example(file,match):
  p=b.new_page(viewport={'width':1800,'height':1120},accept_downloads=True)
  p.set_default_timeout(45000);p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
  p.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker;')
  p.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
  with p.expect_file_chooser() as f:btn(p,'פתיחה').click()
  f.value.set_files(str(root/'examples'/file));p.wait_for_timeout(450)
  btn(p,'מחברים').click()
  p.locator('.panel .list button').filter(has_text=match).first.click()
  p.locator('.cs-entry button').filter(has_text='מחולל מחברים').click()
  d=p.get_by_role('dialog',name='מחולל מחברים')
  expect(d).to_be_visible()
  return p,d

 p,d=open_example('assembly-pro-start.k27','IPE300')
 btn(d,'הרכבה וקשרים').click()
 d.get_by_role('button',name='דוגמת אגפים',exact=False).click()
 expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער',timeout=60000)
 expect(d.locator('.ap-solver b')).to_have_text('6 / 6')
 rev=d.locator('.arc-revision').inner_text()
 # Edit existing driven equation and prove rejection is transactional.
 d.locator('.vc-status-strip button').filter(has_text='מרווח פלטות לפי גובה הקורה').click()
 btn(d,'ערוך קשר').click()
 editor=d.get_by_role('region',name='עורך קשר חזותי')
 expect(editor).to_be_visible()
 btn(editor,'ערוך משוואת היעד').click()
 distance=editor.get_by_label('היסט גאומטרי',exact=True)
 old=distance.input_value()
 distance.fill('('+old+')+40')
 btn(editor,'צור קשר').click()
 expect(editor.locator('.vc-trial.bad')).to_be_visible(timeout=90000)
 expect(editor.locator('.vc-trial.bad')).to_contain_text('הטיוטה לא שונתה')
 expect(d.locator('.arc-revision')).to_have_text(rev)
 expect(btn(editor,'החל קשר')).to_have_count(0)
 shot(p,'11-conflict')
 distance.fill(old)
 btn(editor,'צור קשר').click()
 expect(editor.locator('.vc-trial.ok')).to_be_visible(timeout=90000)
 expect(d.locator('.vc-preview-grid')).to_be_visible()
 expect(d.locator('.arc-revision')).to_have_text(rev)
 btn(editor,'סגור ללא שינוי').click()
 expect(d.locator('.arc-revision')).to_have_text(rev)
 print('PASS rejected contradictory edit; exact trial preview and cancel leave draft unchanged',flush=True)
 # Construct a new relation by visual A pick; choose B with filtered semantic list.
 d.locator('.studio-object-tree button').filter(has_text='פלטת אגף עליון').last.click()
 btn(d,'+ קשר גאומטרי').click()
 editor=d.get_by_role('region',name='עורך קשר חזותי')
 btn(editor,'צירים').click()
 # Pick one actual plate axis in the orthographic views.
 markers=d.locator('.gw-projection [data-ref]').filter(has_text='P1 · ציר x')
 expect(markers.first).to_be_visible()
 markers.first.locator('rect').click()
 expect(editor.get_by_label('ייחוס A')).to_have_value('{"kind":"plateAxis","key":"P1","axis":"x"}')
 # Set B a world plane via search; geometry determines its present acute angle.
 editor.get_by_label('חיפוש ייחוס').fill('עולם')
 B=editor.get_by_label('ייחוס B')
 option=B.locator('option').filter(has_text='מישור עולם Y')
 B.select_option(option.get_attribute('value'))
 editor.get_by_label('סוג קשר גאומטרי').select_option('angle')
 editor.get_by_label('הנע רכיב').check()
 value=editor.get_by_label('זווית גאומטרית')
 angle=float(value.input_value())
 btn(editor,'ערוך משוואת היעד').click()
 btn(editor,'נקה נוסחה').click()
 editor.get_by_label('חפש משתנה למשוואה').fill('h')
 editor.get_by_role('button',name='הוסף מקור h',exact=True).click()
 assert value.input_value()=='h'
 value.fill('h-h+'+str(angle))
 editor.get_by_label('שם קשר חזותי').fill('זווית בדיקה פרמטרית')
 btn(editor,'צור קשר').click()
 expect(editor.locator('.vc-trial.ok')).to_be_visible(timeout=90000)
 expect(editor.locator('.vc-trial')).to_contain_text('זווית')
 expect(d.locator('.vc-preview-grid')).to_be_visible()
 expect(d.locator('.arc-revision')).to_have_text(rev)
 shot(p,'11-angle-trial')
 btn(editor,'החל קשר').click()
 expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער',timeout=60000)
 expect(d.locator('.gw-relations')).to_contain_text('זווית בדיקה פרמטרית')
 expect(d.locator('.ap-solver b')).to_have_text('6 / 6')
 assert d.locator('.arc-revision').inner_text()!=rev
 btn(d,'בדוק טיוטה').click()
 expect(btn(d,'ייצא פרט')).to_be_enabled(timeout=90000)
 with tempfile.TemporaryDirectory() as td:
  with p.expect_download() as dl:btn(d,'ייצא פרט').click()
  f=pathlib.Path(td)/'angle.k27lib'
  dl.value.save_as(str(f))
  choice=json.loads(f.read_text())['items'][0]
  r=next(q for q in choice['constraints'] if q['label']=='זווית בדיקה פרמטרית')
  assert r['relation']['type']=='angle' and r['relation']['angleExpr'].startswith('h-h')
  assert len(choice['constraints'])==7
 print('PASS projected axis click, filtered source, formula token, measured angle, explicit accept, verified recipe export',flush=True)
 assert not errors,errors
 print('PASS no page errors',flush=True)
 b.close()
