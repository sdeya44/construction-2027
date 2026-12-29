"""Real offline browser acceptance of archiving, restoring, favorites and company deletion."""
import pathlib,json,tempfile,re,os
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
def btn(p,n):return p.get_by_role('button',name=n,exact=True)
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=str(root.parent/'browser/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=browser.new_page(viewport={'width':1600,'height':1000},accept_downloads=True)
 p.set_default_timeout(25000);errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
 p.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker;')
 p.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
 with p.expect_file_chooser() as f:btn(p,'פתיחה').click()
 f.value.set_files(str(root/'examples/rule-foundry.k27'));p.wait_for_timeout(800)
 def save(n):
  with p.expect_download() as dl:p.keyboard.press('Control+Shift+s')
  f=pathlib.Path(td)/(n+'.k27');dl.value.save_as(str(f));return json.loads(f.read_text())
 original=save('before')
 def lib_open():
  btn(p,'מחברים').click()
  p.locator('.cs-entry button').filter(has_text='ספריית מחברים').click()
  expect(lib).to_be_visible()
 lib=p.get_by_role('region',name='ספריית המחברים')
 lib_open()
 cards=lib.locator('.cs-catalog-card')
 def tab(n):
  lib.get_by_role('button',name=re.compile('^'+n+r' \(')).click()
 def search(q,source='all'):
  lib.get_by_label('מקור המחבר').select_option(source)
  if lib.get_by_label('התאמה למפגש').count():lib.get_by_label('התאמה למפגש').select_option('all')
  lib.get_by_label('חיפוש מחבר מאוחד').fill(q)
 search('base4','builtin');expect(cards).to_have_count(1);cards.first.click()
 btn(lib,'☆ הוסף למועדפים').click()
 tab('מועדפים');expect(cards).to_have_count(1)
 lib.get_by_label('כלול בהצעות ובבחירה אוטומטית').uncheck()
 expect(cards.first).to_contain_text('בחירה ידנית בלבד')
 btn(lib,'הסר מהספרייה (העבר לארכיון)').click()
 expect(cards).to_have_count(0)
 tab('פעילים');expect(cards).to_have_count(0)
 tab('ארכיון');search('base4','builtin');expect(cards).to_have_count(1);cards.first.click()
 expect(btn(lib,'שחזר לספרייה הפעילה')).to_be_visible()
 if os.environ.get('K27_SCREEN_DIR'):p.screenshot(path=os.environ['K27_SCREEN_DIR']+'/v92-library-archive.png')
 prefs=lambda:json.loads(p.evaluate("localStorage.getItem('k27-catalog-curation-v1')"))
 assert 'type:base4' in prefs()['archived'] and 'type:base4' in prefs()['favorites'] and 'type:base4' in prefs()['excluded']
 btn(lib,'סגירה').click()
 archived=save('archived')
 assert original['joints']==archived['joints']
 assert 'base4' in archived['autoConnectionPolicy']['blocked']
 print('PASS archive, favorite, exclusion, existing explicit joints preserved in actual project download',flush=True)
 p.reload(wait_until='load',timeout=90000);p.wait_for_timeout(800)
 assert 'type:base4' in prefs()['archived']
 lib_open();search('base4','builtin');expect(cards).to_have_count(0)
 tab('ארכיון');search('base4','builtin');expect(cards).to_have_count(1);cards.first.click()
 btn(lib,'שחזר לספרייה הפעילה').click()
 expect(cards).to_have_count(0)
 tab('פעילים');search('base4','builtin');expect(cards).to_have_count(1);cards.first.click()
 expect(lib.get_by_label('כלול בהצעות ובבחירה אוטומטית')).not_to_be_checked()
 lib.get_by_label('כלול בהצעות ובבחירה אוטומטית').check()
 assert 'type:base4' not in prefs()['excluded']
 assert 'type:base4' in prefs()['favorites']
 print('PASS archive persisted after reload; restore retains the favorite and manual-only setting',flush=True)
 f=pathlib.Path(td)/'company.k27lib';f.write_text(json.dumps({'app':'construction-2027','kind':'library','version':1,'items':[{'id':'qa-company','name':'QA פרט חברה','family':'base','type':'base4'}]}))
 with p.expect_file_chooser() as fc:btn(lib,'ייבוא ספרייה').click()
 fc.value.set_files(str(f));search('QA פרט חברה','company');expect(cards).to_have_count(1);cards.first.click()
 btn(lib,'שכפל').click();expect(cards).to_have_count(2)
 btn(lib,'מחק לצמיתות מהספרייה').click();expect(cards).to_have_count(1)
 assert 'עותק' not in cards.first.inner_text()
 cards.first.click();btn(lib,'העבר לארכיון').click();expect(cards).to_have_count(0)
 tab('ארכיון');search('QA פרט חברה','company');expect(cards).to_have_count(1);cards.first.click();btn(lib,'שחזר לספרייה הפעילה').click()
 tab('פעילים');search('QA פרט חברה','company');expect(cards).to_have_count(1)
 if os.environ.get('K27_SCREEN_DIR'):p.screenshot(path=os.environ['K27_SCREEN_DIR']+'/v92-library.png')
 print('PASS import, duplicate, confirmed permanent deletion of copy, archive and restore original company definition',flush=True)
 lib.get_by_text('גיבוי העדפות הספרייה',exact=True).click()
 with p.expect_download() as dl:btn(lib,'ייצוא העדפות').click()
 dest=pathlib.Path(td)/'prefs.k27prefs';dl.value.save_as(str(dest));q=json.loads(dest.read_text())
 assert q['kind']=='catalog-curation' and q['preferences']==prefs()
 print('PASS preference backup downloaded and parsed',flush=True)
 assert not errors,errors
 browser.close()
