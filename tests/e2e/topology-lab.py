"""Offline real app acceptance: compose, inspect and export definition, apply guarded custom."""
import json,os,pathlib,tempfile
from playwright.sync_api import sync_playwright,expect
from studio_helper import open_studio,open_direct,open_lab,check_and_apply,btn
root=pathlib.Path.cwd()
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept());page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker;')
 page.goto((root/'dist-single/index.html').as_uri(),wait_until='load',timeout=90000);page.wait_for_timeout(500)
 with page.expect_file_chooser() as fc:page.get_by_role('button',name='פתיחה',exact=True).click()
 fc.value.set_files(str(root/'examples/topology-lab.k27'));page.wait_for_timeout(500)
 print('JOINTS',str(page.locator('.panel .list').all_inner_texts())[:1000],flush=True)
 d=open_studio(page,'פלטת גוף')
 dlg=open_lab(d,'צור חלופות להרכב','מעבדת טופולוגיה')
 expect(dlg).to_be_visible()
 dlg.get_by_role('button',name='טען הדגמה טופולוגית').click()
 dlg.get_by_role('button',name='צור ובדוק חלופות').click()
 expect(dlg.get_by_text('16 מתוך 20 חלופות עברו את כל החתכים',exact=True)).to_be_visible(timeout=90000)
 expect(dlg.locator('.topo-table tbody tr')).to_have_count(20)
 expect(dlg.locator('.topo-graph')).to_be_visible()
 expect(dlg.get_by_role('img',name='חלופה טופולוגית תלת ממדית')).to_be_visible(timeout=30000)
 with page.expect_download() as dl:dlg.get_by_role('button',name='ייצא ראיות',exact=True).click()
 output=pathlib.Path(td)/'evidence.json';dl.value.save_as(str(output));evidence=json.loads(output.read_text())
 assert evidence['complete'] and evidence['done']==60
 assert len([r for r in evidence['rows'] if r['ok']])==16
 assert len({r['blueprint']['branch'] for r in evidence['rows'] if r['ok']})==4
 if os.environ.get('K27_EVIDENCE'):pathlib.Path(os.environ['K27_EVIDENCE']).write_text(json.dumps(evidence,indent=2,ensure_ascii=False))
 # Failed branch remains blocked, even when a single scenario is valid.
 dlg.get_by_role('button',name='גוף + מדף',exact=True).first.click()
 dlg.get_by_label('בחר חתך להצגה').select_option('1')
 expect(dlg.get_by_role('button',name='קבל לטיוטה')).to_be_disabled()
 expect(dlg.locator('.sl-inspect .sl-error')).to_contain_text('מרחק קדח לשפה FS')
 # Double fin: graph, measured three-layer bolt stack and library definition.
 dlg.get_by_role('button',name='זוג פלטות גוף',exact=True).first.click()
 expect(dlg.get_by_role('button',name='קבל לטיוטה')).to_be_enabled()
 expect(dlg.locator('.topo-stack span').first).to_be_visible()
 assert dlg.locator('.topo-stack>div').first.locator('span').count()==3
 expect(dlg.get_by_role('img',name='חלופה טופולוגית תלת ממדית')).to_be_visible(timeout=30000)
 if os.environ.get('K27_SCREENSHOT'):page.screenshot(path=os.environ['K27_SCREENSHOT'])
 dlg.get_by_role('button',name='קבל לטיוטה').click();expect(dlg).not_to_be_visible(timeout=90000)
 # Export, library and application belong to the studio, after its own check of the accepted draft.
 expect(btn(d,'ייצא פרט')).to_be_disabled();expect(btn(d,'שמור בספרייה')).to_be_disabled()
 btn(d,'בדוק טיוטה').click();expect(btn(d,'ייצא פרט')).to_be_enabled(timeout=90000)
 with page.expect_download() as dl:btn(d,'ייצא פרט').click()
 output=pathlib.Path(td)/'export.k27lib';dl.value.save_as(str(output));item=json.loads(output.read_text())['items'][0]
 assert item['type']=='custom' and len(item['comps'])==3 and len(item['constraints'])>15
 btn(d,'שמור בספרייה').click()
 assert page.evaluate('JSON.parse(localStorage.getItem("k27-library")).some(x=>x.type==="custom" && x.comps?.length===3)')
 check_and_apply(d);open_direct(page)
 page.wait_for_timeout(300)
 page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='אילוצים').click()
 expect(page.locator('.rw-constraint')).to_have_count(len(item['constraints']))
 expect(page.locator('.rw-constraint').filter(has_text='תקין')).to_have_count(len(item['constraints']))
 assert not errors,errors
 print('PASS 20 generated alternatives, 60 builds, 16 pass across three profiles, rejected seat, 3-layer actual stack, export, local library and atomic apply with',len(item['constraints']),'live constraints',flush=True)
 browser.close()
