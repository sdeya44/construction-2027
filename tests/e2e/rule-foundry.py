"""Browser acceptance: learn from actual models, independent holdout,
blocked holdout, evidence export, application, persistent domain predicates."""
import json,os,pathlib,tempfile
from playwright.sync_api import sync_playwright,expect
from profile_helper import choose_profile
root=pathlib.Path.cwd()
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept());page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker;')
 page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000);page.wait_for_timeout(800)
 with page.expect_file_chooser() as fc:page.get_by_role('button',name='פתיחה',exact=True).click()
 fc.value.set_files(str(root/'examples/rule-foundry.k27'));page.wait_for_timeout(700)
 page.get_by_role('button',name='מחברים',exact=True).click()
 page.locator('.panel .list button').filter(has_text='פלטת בסיס').first.click()
 page.locator('.recipe-workbench').wait_for()
 page.get_by_role('button',name='גילוי חוק פרמטרי').click()
 dlg=page.get_by_role('dialog',name='גילוי חוק פרמטרי')
 expect(dlg).to_be_visible()
 dlg.get_by_role('button',name='טען הדגמת למידה').click()
 expect(dlg.locator('.sl-summary > div').first).to_contain_text('33')
 dlg.get_by_role('button',name='גלה ואמת חוק').click()
 expect(dlg.get_by_text('החוק עבר אימות גאומטרי',exact=True)).to_be_visible(timeout=90000)
 expect(dlg.locator('.rf-formula h3')).to_have_text('sec.h+200')
 expect(dlg.locator('.sl-summary > div').nth(2)).to_contain_text('3 / 3')
 expect(dlg.locator('.rf-replays tbody tr')).to_have_count(6)
 expect(dlg.get_by_role('button',name='החל חוק מאומת')).to_be_enabled()
 dlg.get_by_role('button',name='בחר אימות HEB450').click()
 expect(dlg.locator('.rf-replays tbody tr.selected')).to_contain_text('650')
 if os.environ.get('K27_SCREENSHOT'):page.screenshot(path=os.environ['K27_SCREENSHOT'])
 def evidence(name):
  with page.expect_download() as dl:dlg.get_by_role('button',name='ייצא ראיות',exact=True).click()
  output=pathlib.Path(td)/(name+'.json');dl.value.save_as(str(output));return json.loads(output.read_text())
 first=evidence('pass')
 assert first['applicable'] is True and first['done']==39 and all(q['ok'] for q in first['replays'])
 assert first['fit']['best']['coefficient']==1 and first['fit']['best']['offset']==200
 assert len(first['guards'])==5
 if os.environ.get('K27_EVIDENCE'):pathlib.Path(os.environ['K27_EVIDENCE']).write_text(json.dumps(first,indent=2,ensure_ascii=False))
 print('PASS 33 learning build attempts, 6 true replays (3 held out), formula discovered, evidence export',flush=True)
 choose_profile(dlg,'חתך אימות 3','HEB500')
 dlg.get_by_role('button',name='גלה ואמת חוק').click()
 expect(dlg.get_by_text('החוק לא אושר',exact=True)).to_be_visible(timeout=90000)
 expect(dlg.get_by_role('button',name='החל חוק מאומת')).to_be_disabled()
 second=evidence('fail')
 assert second['fit']['best']['expression']==first['fit']['best']['expression']
 assert not second['applicable'] and not second['replays'][-1]['ok'] and 'definition' not in second
 if os.environ.get('K27_FAILURE_EVIDENCE'):pathlib.Path(os.environ['K27_FAILURE_EVIDENCE']).write_text(json.dumps(second,indent=2,ensure_ascii=False))
 print('PASS HEB500 holdout failed before out-of-domain build; frozen rule unchanged and application blocked',flush=True)
 dlg.get_by_role('button',name='טען הדגמת למידה').click()
 dlg.get_by_role('button',name='גלה ואמת חוק').click()
 expect(dlg.get_by_text('החוק עבר אימות גאומטרי',exact=True)).to_be_visible(timeout=90000)
 dlg.get_by_role('button',name='החל חוק מאומת').click()
 expect(dlg).not_to_be_visible(timeout=90000)
 page.wait_for_timeout(700)
 page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='אילוצים').click()
 expect(page.locator('.rw-constraint')).to_have_count(6)
 expect(page.locator('.rw-constraint').filter(has_text='תקין')).to_have_count(6)
 page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='רכיבים').click()
 expect(page.locator('.rw-feature').filter(has_text='bp').first).to_contain_text('500')
 print('PASS application on original model, 6 persistent predicates, actual 500 mm base plate',flush=True)
 assert not errors,errors
 browser.close()
