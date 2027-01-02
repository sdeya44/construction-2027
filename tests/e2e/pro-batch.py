from playwright.sync_api import sync_playwright
from pathlib import Path
import json
import os
fixture={'schemaVersion':2,'app':'construction-2027','id':'batch-test','meta':{'name':'בדיקת PRO'},'elements':[{'id':'c'+str(i),'role':'column','profile':'HEB300','a':{'x':i*8000,'y':0,'z':0},'b':{'x':i*8000,'y':0,'z':4000}} for i in range(3)],'joints':{'c0:a':{'type':'base4','label':'STD A'},'c2:a':{'type':'baseRibs'}}}
Path('/tmp/PRO-test.k27').write_text(json.dumps(fixture))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900}); errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("delete window.showOpenFilePicker; delete window.showSaveFilePicker;")
 page.goto(Path('dist-single/index.html').resolve().as_uri(),wait_until='load',timeout=90000)
 page.wait_for_timeout(700)
 with page.expect_file_chooser() as fc:page.get_by_role('button',name='פתיחה',exact=True).click()
 fc.value.set_files('/tmp/PRO-test.k27')
 page.wait_for_timeout(1100)
 page.get_by_role('button',name='מחברים',exact=True).click()
 page.locator('.panel .cs-entry button').filter(has_text='ניהול מחברים').click()
 print('groups:', page.locator('.cc-group').all_text_contents(),flush=True)
 page.locator('.cc-group').first.click()
 print('rows:',page.locator('.cc-table tbody tr').all_text_contents(),flush=True)
 page.get_by_text('בחר ללא עריכה פרטנית',exact=True).click()
 assert page.get_by_text('1 נבחרו',exact=True).is_visible()
 page.get_by_role('button',name='בדיקה מקדימה').click()
 page.get_by_role('button',name='אשר החלה על 1 צמתים').wait_for(timeout=30000)
 print('preview:', page.locator('.cc-result').inner_text(),flush=True)
 page.get_by_role('button',name='אשר החלה על 1 צמתים').click()
 page.wait_for_timeout(800)
 assert 'STD A' in page.locator('.cc-table tbody tr').filter(has_text='c1:a').inner_text()
 assert 'STD A' not in page.locator('.cc-table tbody tr').filter(has_text='c2:a').inner_text()
 page.get_by_role('button',name='סגור מרכז מחברים').click()
 page.get_by_role('button',name='ביטול',exact=True).first.click()
 page.wait_for_timeout(800)
 page.locator('.panel .cs-entry button').filter(has_text='ניהול מחברים').click()
 page.locator('.cc-group').first.click()
 assert 'STD A' not in page.locator('.cc-table tbody tr').filter(has_text='c1:a').inner_text()
 print('apply, preserved exception and undo passed; errors',errors,flush=True)
 assert not errors
 b.close()
