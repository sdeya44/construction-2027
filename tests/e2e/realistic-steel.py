"""Main visual renderer regression, using real standalone WebGL in Chromium."""
import os,pathlib,tempfile,json
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
out=pathlib.Path(os.environ.get('KAYAN_VISUAL_QA',tempfile.mkdtemp(prefix='kayan-steel-')))
out.mkdir(parents=True,exist_ok=True)
def btn(p,n):return p.get_by_role('button',name=n,exact=True)
def screenshot(p,n): 
 p.mouse.move(1350,40);p.wait_for_timeout(400)
 p.screenshot(path=str(out/n),type='jpeg',quality=95)
 print('rendered',out/n,flush=True)
def load(p,filename):
 with p.expect_file_chooser() as fc:btn(p,'פתיחה').click()
 fc.value.set_files(str(root/'examples'/filename))
 p.wait_for_timeout(1100)
def save(p):
 with tempfile.TemporaryDirectory() as td:
  with p.expect_download() as dl:btn(p,'שמירה').click()
  f=pathlib.Path(td)/'model.k27';dl.value.save_as(str(f))
  return json.loads(f.read_text())
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1720,'height':1090},accept_downloads=True)
 p.set_default_timeout(30000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
 p.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
 p.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
 load(p,'structure-restore-demo.k27')
 expect(p.locator('.tags .axis-dim').filter(has_text='4.00 m')).to_be_visible()
 expect(p.locator('.nogl')).to_have_count(0)
 baseline=save(p)
 screenshot(p,'light-main.jpg')
 # Front and shaded 3D model share the same accurate members and axis chains.
 btn(p,'חזית').click();p.wait_for_timeout(400);screenshot(p,'elevation.jpg')
 btn(p,'איזומטרי').click();p.wait_for_timeout(400)
 # Selected geometry remains identifiable in orange.
 p.locator('.panel .list button').filter(has_text='סככה 10').first.click()
 screenshot(p,'selected.jpg')
 p.mouse.click(240,145) # blank model space: clear selection
 # Check dark theme and return to the original theme.
 btn(p,'הגדרות').click();p.get_by_label('ערכת צבעים').select_option('dark');btn(p,'סגירה').click()
 screenshot(p,'dark-main.jpg')
 btn(p,'הגדרות').click();p.get_by_label('ערכת צבעים').select_option('light');btn(p,'סגירה').click()
 # Visual interaction must not mutate the structural project.
 after=save(p)
 for k in ('objects','grid','joints','settings'):
  assert baseline.get(k)==after.get(k),k
 load(p,'geometry-core-plate.k27')
 btn(p,'מחברים').click()
 p.locator('.panel .list button').filter(has_text='RHS80x80x4').first.click()
 screenshot(p,'joint.jpg')
 expect(p.locator('.nogl')).to_have_count(0)
 assert not errors,errors
 print('PASS: offline WebGL, main and front view, axis dimensions, selection, dark theme, joint view, project unchanged; no page errors',flush=True)
 b.close()
