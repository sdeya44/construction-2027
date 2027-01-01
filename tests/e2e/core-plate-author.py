"""Author a fourth hole via actual visual operation form, verify, screenshot."""
import pathlib,os
from playwright.sync_api import sync_playwright,expect
from studio_helper import open_studio
root=pathlib.Path.cwd()
def btn(q,n):return q.get_by_role('button',name=n,exact=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':1800,'height':1150})
 page.set_default_timeout(30000)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
 page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
 with page.expect_file_chooser() as fc:btn(page,'פתיחה').click()
 fc.value.set_files(str(root/'examples/geometry-core-plate.k27'))
 page.wait_for_timeout(500);d=open_studio(page,'RHS80x80x4');expect(d.locator('.ap-shell')).to_be_visible()
 expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
 btn(d,'+ פעולה').click()
 d.get_by_role('combobox',name='סוג פעולת חיתוך').select_option('round')
 d.get_by_role('combobox',name='חלק לחיסור').select_option('K1')
 d.get_by_role('combobox',name='ייחוס פעולת חיתוך').select_option('p:K1')
 for name,value in [('X מקומי','25'),('Y מקומי','25'),('Z מקומי','0'),('קוטר','8'),('עומק חיסור','20')]:d.get_by_role('textbox',name=name,exact=True).fill(value)
 d.get_by_role('combobox',name='גושים מוסרים צפויים').select_option('1')
 btn(d,'החל פעולה').click()
 expect(d.locator('.ap-badge')).to_contain_text('גאומטריה עברה שער')
 expect(d.locator('.core-operation')).to_have_count(4)
 expect(d.locator('.core-proof-metrics')).to_contain_text('0.5')
 btn(d,'בודד חלק מעובד').click()
 path=root/'docs/core/screens/KAYAN-6.0-06-new-hole.jpg';page.wait_for_timeout(400);page.screenshot(path=str(path),type='jpeg',quality=93)
 print('PASS actual four-hole plate authoring, new round subtraction from UI',flush=True);assert not errors,errors;b.close()
