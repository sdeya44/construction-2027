from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1440,'height':900}); errors=[]
 page.on('pageerror', lambda e:errors.append(str(e)))
 page.goto(Path('dist-single/index.html').resolve().as_uri(),wait_until='load',timeout=90000)
 page.wait_for_timeout(2000)
 print('Title:',page.title(),flush=True)
 print('Buttons',page.get_by_role('button').all_text_contents()[:40],flush=True)
 # navigate to joints (before and after generating model)
 buttons=page.get_by_role('button',name='מחברים',exact=True)
 print('joints nav:',buttons.count(),flush=True)
 if buttons.count(): buttons.first.click()
 page.get_by_role('button',name='מרכז מחברים PRO').click(timeout=12000)
 page.get_by_role('button',name='קטלוג מחברים').click()
 print('catalog cards:',page.locator('.cc-card').count(),flush=True)
 assert page.locator('.cc-card').count()==133
 page.get_by_role('checkbox',name='בעלי מסלול שילוב במודל').check()
 assert page.locator('.cc-card').count()==50
 page.get_by_role('searchbox',name='חיפוש במרכז מחברים').fill('bc-ep-both')
 assert page.locator('.cc-card').count()==1
 print('catalog filter works',flush=True)
 page.get_by_role('button',name='פרטי חברה').click()
 assert page.get_by_text('עדיין אין סטנדרטים שמורים').is_visible()
 page.get_by_role('button',name='סגור מרכז מחברים').click()
 assert not page.get_by_role('dialog',name='מרכז מחברים').count()
 print('errors',errors,flush=True)
 assert not errors
 b.close()
