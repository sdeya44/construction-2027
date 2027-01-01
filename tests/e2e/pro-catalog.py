from playwright.sync_api import sync_playwright,expect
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
 page.locator('.panel .cs-entry button').filter(has_text='ניהול מחברים').click(timeout=12000)
 center=page.get_by_role('dialog',name='מרכז מחברים');expect(center).to_be_visible()
 # An empty project still opens management, and leads to the one library.
 expect(center.locator('.cc-groups')).to_contain_text('לא נמצאו קבוצות')
 center.get_by_role('button',name='ספריית מחברים',exact=True).click();expect(center).not_to_be_visible()
 lib=page.get_by_role('region',name='ספריית המחברים');expect(lib).to_be_visible()
 source=lib.get_by_label('מקור המחבר');count=lib.locator('.cs-catalog-count');cards=lib.locator('.cs-catalog-card')
 # The library opens on a sample junction, showing what fits it. The whole collection is one choice away.
 lib.get_by_label('התאמה למפגש').select_option('all')
 source.select_option('cad');expect(count).to_contain_text('143 מחברים')
 more=lib.get_by_role('button',name='הצג עוד')
 while more.count():more.click()
 expect(cards).to_have_count(143)
 lib.get_by_label('חיפוש מחבר מאוחד').fill('bc-ep-both');expect(cards).to_have_count(1)
 print('catalog filter works',flush=True)
 lib.get_by_label('חיפוש מחבר מאוחד').fill('')
 source.select_option('company');expect(cards).to_have_count(0);expect(count).to_contain_text('0 מחברים')
 lib.get_by_role('button',name='סגירה',exact=True).click();expect(lib).not_to_be_visible()
 print('errors',errors,flush=True)
 assert not errors
 b.close()
