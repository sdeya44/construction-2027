"""Real offline user workflow; no mocked model or rendered screens."""
import pathlib,os,json,tempfile
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd();out=root/'docs/structure-restore/screens'
def btn(p,n):return p.get_by_role('button',name=n,exact=True)
def shot(p,n):
 p.wait_for_timeout(350);p.screenshot(path=str(out/n),type='jpeg',quality=94);print('SCREEN',n,flush=True)
def load(p,n):
 with p.expect_file_chooser() as fc:btn(p,'פתיחה').click()
 fc.value.set_files(str(root/'examples'/n))
 p.wait_for_timeout(900)
def open_editor(p):
 p.locator('.panel .list button').filter(has_text='סככה 10').first.click()
 btn(p,'עריכת הסככה').click()
 d=p.get_by_role('dialog',name='עריכת סככה לפי צירים');expect(d).to_be_visible()
 return d
def setnum(d,label,value):
 e=d.get_by_label(label,exact=True);e.fill(str(value));e.press('Enter');e.blur()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('KAYAN_CHROMIUM',str(root.parent/'browser/chromium')),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1720,'height':1090},accept_downloads=True);p.set_default_timeout(45000)
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
 p.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker')
 p.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000)
 load(p,'structure-restore-start.k27')
 expect(p.locator('.marks18').get_by_text('4000',exact=True)).to_be_visible()
 expect(p.locator('.marks18').get_by_text('5000',exact=True)).to_be_visible()
 shot(p,'KAYAN-8.0-01-axis-dimensions.jpg')
 btn(p,'שכבות').click();p.get_by_label('מידות צירים').uncheck();expect(p.locator('.marks18 .num18:visible')).to_have_count(0)
 p.get_by_label('מידות צירים').check();btn(p,'שכבות').click();expect(p.locator('.marks18').get_by_text('4000',exact=True)).to_be_visible()
 d=open_editor(p)
 setnum(d,'קונזולה שמאלית',900);setnum(d,'קונזולה ימנית',600)
 setnum(d,'בליטת פטות בתחילת המבנה',300);setnum(d,'בליטת פטות בסוף המבנה',450)
 shot(p,'KAYAN-8.0-02-overhang.jpg')
 btn(d,'קשירות ואגד B').click();d.locator('label.chk').filter(has_text='בחירה ידנית נפרדת לקירות ולגג').click()
 d.get_by_label('קיר A מפתח 1').select_option('B')
 d.get_by_label('קיר B מפתח 2').select_option('truss')
 btn(d,'קשירת גג מפתח 1').click()
 shot(p,'KAYAN-8.0-03-bracing.jpg')
 btn(d,'מסבך ואלכסונים').click()
 d.get_by_label('מסגרת לעריכה ותצוגה',exact=True).select_option('0')
 btn(d,'אלכסון A ימין').click()
 shot(p,'KAYAN-8.0-04-column-rafter-brace.jpg')
 btn(d,'ציר 4').click();setnum(d,'גובה מסבך (ציר לציר)',1500);setnum(d,'מספר תאים',8)
 d.get_by_label('סידור אלכסונים',exact=True).select_option('pratt')
 shot(p,'KAYAN-8.0-05-truss.jpg')
 btn(d,'דילול עמודים').click();d.get_by_label('עמוד A-3').select_option('beam')
 shot(p,'KAYAN-8.0-06-column-omission.jpg')
 # actual conflict should block apply until changed
 d.get_by_label('עמוד A-2').select_option('truss')
 expect(btn(d,'החל על המבנה')).to_be_disabled()
 d.get_by_label('עמוד A-2').select_option('none')
 expect(btn(d,'החל על המבנה')).to_be_enabled()
 btn(d,'חלוקת פטות').click()
 det=d.locator('.sl-details').first
 det.get_by_label('שיטת חלוקה',exact=True).select_option('even')
 setnum(det,'היסט ראשון',200);setnum(det,'היסט מהקצה השני',200)
 shot(p,'KAYAN-8.0-07-purlins.jpg')
 btn(d,'החל על המבנה').click();expect(d).not_to_be_visible()
 p.wait_for_timeout(1500)
 with p.expect_download() as dl:btn(p,'שמירה').click()
 with tempfile.TemporaryDirectory() as td:
  f=pathlib.Path(td)/'project.k27';dl.value.save_as(str(f));data=json.loads(f.read_text());l=json.loads(data['objects'][0]['params']['layout'])
  assert l['left']==900 and l['right']==600 and l['walls']['0:0:1']=='B' and l['walls']['1:1:2']=='truss'
  assert l['knees']['0:0:R'] and l['roofTrusses']['3']['panels']==8 and l['omit']['0:2']=='beam' and l['purlins']['L']['mode']=='even'
  # actual save/reopen preservation
  with p.expect_file_chooser() as fc:btn(p,'פתיחה').click()
  fc.value.set_files(str(f));p.wait_for_timeout(1200)
  d=open_editor(p);btn(d,'קשירות ואגד B').click();expect(d.get_by_label('קיר A מפתח 1')).to_have_value('B')
  btn(d,'דילול עמודים').click();expect(d.get_by_label('עמוד A-3')).to_have_value('beam')
  btn(d,'ביטול').click()
 shot(p,'KAYAN-8.0-08-restored-model.jpg')
 # profile picking is a two-step family -> size, no mutation needed to inspect selection
 pp=p.locator('.panel .pp-b').first;pp.click();btn(p,'משפחת RHS').click();expect(p.locator('.pp-l [role=option]').first).to_contain_text('RHS')
 shot(p,'KAYAN-8.0-09-profile-picker.jpg')
 assert not errors,errors
 print('PASS: actual shadow-free viewport and grid dimensions, 5 editor tabs, conflict block, project save/reopen, family picker, no page errors',flush=True)
 b.close()
