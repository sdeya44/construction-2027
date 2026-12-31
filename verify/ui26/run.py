from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 t=b.new_page(viewport={'width':1600,'height':960})
 errors=[]
 t.on('pageerror',lambda e:print(str(e),flush=True) or errors.append(str(e)))
 def shot(v):
  t.wait_for_timeout(350);t.screenshot(path='verify/ui26/'+v+'.png');Image.open('verify/ui26/'+v+'.png').resize((800,480)).save('/tmp/'+v+'.png');print(v,errors,flush=True)
 t.add_init_script('window.showOpenFilePicker=undefined;window.showSaveFilePicker=undefined')
 t.goto(Path('dist-single/index.html').resolve().as_uri())
 t.set_default_timeout(80000)
 t.on('dialog',lambda d:d.accept())
 def click(s): t.locator('.mod24').get_by_text(s,exact=True).first.click()
 t.locator('.entry24').click()
 click('טעינת דוגמה • שלושה אגפים')
 def zones():t.locator('.entry24').click()
 zones()
 t.locator('.map26').get_by_text('✎ 18000').click()
 t.get_by_label('מפתח במ״מ').fill('21500')
 m=t.locator('.mod24')
 assert '3,500' in m.inner_text() or '3500' in m.inner_text(),m.inner_text()
 shot('Plan26')
 click('החלה במודל ↗')
 zones()
 def office():
  m.locator('[data-zone=office] text').click()
  assert t.get_by_label('היסט X').input_value()=='1500'
 office()
 shot('Bind26')
 click('סגירה ✕')
 t.keyboard.press('Control+z')
 zones()
 assert t.get_by_label('מפתח במ״מ').input_value()=='18000'
 t.get_by_label('סיבוב °').fill('31')
 shot('Turn26')
 click('סגירה ✕')
 t.keyboard.press('Control+y')
 zones()
 assert t.get_by_label('מפתח במ״מ').input_value()=='21500'
 click('סגירה ✕')
 t.locator('.cube22 button').click()
 shot('Campus26')
 print(t.locator('.status161').inner_text(),errors,flush=True)
 with t.expect_download(timeout=35000) as saved:
  t.get_by_text('שמירה',exact=True).first.click()
 saved.value.save_as('/tmp/round26.k27')
 import json
 data=json.loads(Path('/tmp/round26.k27').read_text())
 assert data['objects'][1]['origin']['x']==23000 and data['objects'][2]['origin']['y']==-10000
 with t.expect_file_chooser() as picker:t.get_by_text('פתיחה',exact=True).first.click()
 picker.value.set_files('/tmp/round26.k27')
 zones()
 assert t.get_by_label('מפתח במ״מ').input_value()=='21500'
 office()
 print('File roundtrip OK',flush=True)
 assert not errors
