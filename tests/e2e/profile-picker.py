"""Real browser: one selector in model, library, and connection studio.
Selection of a family or envelope never changes the model before an actual profile is picked."""
import os,json,pathlib,tempfile
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
def btn(p,n):return p.get_by_role('button',name=n,exact=True)
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=str(root.parent/'browser/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1600,'height':1000},accept_downloads=True)
 p.set_default_timeout(25000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
 p.goto((root/'dist-single/index.html').as_uri(),timeout=90000,wait_until='load')
 def load(name):
  with p.expect_file_chooser() as f:btn(p,'פתיחה').click()
  f.value.set_files(str(root/'examples'/name));p.wait_for_timeout(800)
 def save(name):
  with p.expect_download() as d:btn(p,'שמירה').click()
  f=pathlib.Path(td)/(name+'.k27');d.value.save_as(str(f));return json.loads(f.read_text())
 load('structure-restore-start.k27')
 p.locator('.panel .list button').filter(has_text='סככה 10').first.click()
 original=save('before')
 t=p.locator('.panel .pp-b').first;old=t.inner_text()
 t.click();pop=p.locator('.pp-floating')
 expect(pop).to_be_visible()
 btn(pop,'משפחת IPE').click()
 q=pop.get_by_label('חיפוש פרופיל',exact=True)
 q.fill('200');expect(pop.locator('.pp-l').get_by_role('option')).to_have_count(1);expect(pop.locator('.pp-l').get_by_role('option').first).to_contain_text('IPE200')
 q.fill('HEB200');expect(pop.locator('.pp-l').get_by_role('option')).to_have_count(0)
 btn(pop,'משפחת RHS').click();expect(q).to_have_value('')
 pop.get_by_label('מידת חתך',exact=True).select_option('100x50')
 values=pop.locator('.pp-l').get_by_role('option').all_inner_texts()
 assert len(values)>1 and all(v.startswith('RHS100x50x') for v in values),values
 if os.environ.get('K27_SCREENSHOT'):p.screenshot(path=os.environ['K27_SCREENSHOT'])
 q.fill('HEB300');expect(pop.locator('.pp-l').get_by_role('option')).to_have_count(0);q.press('Escape')
 expect(pop).not_to_be_visible();expect(t).to_have_text(old)
 assert save('nochange')['objects']==original['objects']
 t.click();btn(pop,'משפחת IPE').click();q.fill('240');pop.locator('.pp-l').get_by_role('option').filter(has_text='IPE240').click();expect(t).to_contain_text('IPE240')
 assert original['objects']!=save('changed')['objects']
 print('PASS family filter is strict, cross-family query rejected, envelope selects thickness variants, cancel preserves model, select updates actual model',flush=True)
 # Library restricts available families as defined for the relation.
 btn(p,'מחברים').click()
 p.locator('.cs-entry button').filter(has_text='ספריית מחברים').click()
 lib=p.get_by_role('region',name='ספריית המחברים');expect(lib).to_be_visible()
 lib.locator('.pp-b').first.click();expect(pop).to_be_visible()
 btn(pop,'משפחת IPE').click();q.fill('300');expect(pop.locator('.pp-l').get_by_role('option')).to_have_count(1);pop.locator('.pp-l').get_by_role('option').first.click()
 expect(lib.locator('.pp-b').first).to_contain_text('IPE300')
 btn(lib,'סגירה').click()
 # Scenario selector in the editor drill-down must retain same-family allowed list.
 load('rule-foundry.k27');btn(p,'מחברים').click();p.locator('.panel .list button').filter(has_text='פלטת בסיס').first.click()
 p.locator('.cs-entry button').filter(has_text='מחולל מחברים').click()
 edit=p.get_by_role('dialog',name='מחולל מחברים')
 btn(edit,'התאמה חכמה').click();edit.get_by_role('button',name='גלה משוואה למידה',exact=False).click()
 lab=edit.get_by_role('region',name='גילוי חוק פרמטרי');btn(lab,'טען הדגמת למידה').click()
 btn(lab,'חתך אימות 3').click()
 expect(pop).to_be_visible();expect(pop.get_by_role('group',name='משפחת פרופילים').get_by_role('button')).to_have_count(1)
 expect(btn(pop,'משפחת HEB')).to_have_attribute('aria-pressed','true')
 q.fill('IPE300');expect(pop.locator('.pp-l').get_by_role('option')).to_have_count(0)
 q.fill('500');pop.locator('.pp-l').get_by_role('option').filter(has_text='HEB500').click()
 expect(btn(lab,'חתך אימות 3')).to_contain_text('HEB500')
 assert not errors,errors
 print('PASS unified library and embedded learned-rule scenario picker; original family restrictions hold; no page errors',flush=True)
 b.close()
