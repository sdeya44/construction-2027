"""Browser acceptance of the unified visual editor and the embedded advanced CAD editor.
Run with Python playwright and Chromium; requires the local CAD adapter for K27_CAD=1.
"""
import json,os,pathlib,subprocess,sys,tempfile,urllib.request
from playwright.sync_api import sync_playwright
root=pathlib.Path.cwd()
fixture={'schemaVersion':2,'app':'construction-2027','id':'recipe-test','meta':{'name':'בדיקת מחולל'},'elements':[
 {'id':'c0','role':'column','profile':'HEB300','a':{'x':0,'y':0,'z':0},'b':{'x':0,'y':0,'z':4000}}],
 'joints':{'c0:a':{'type':'base4'}}}
with tempfile.TemporaryDirectory() as td:
 t=pathlib.Path(td);fp=t/'recipe.k27';fp.write_text(json.dumps(fixture),encoding='utf8');proc=None
 try:
  url=(root/'dist-single/index.html').as_uri()
  if os.environ.get('K27_CAD')=='1':
   code='import sys;sys.path.insert(0,"engine");import server;s=server.serve(0,"dist-single/index.html",cad_only=True);print("PORT",s.server_address[1],flush=True);s.serve_forever()'
   proc=subprocess.Popen([sys.executable,'-c',code],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,env={**os.environ,'KAYAN_LIBRARY':str(t/'library'),'PYTHONDONTWRITEBYTECODE':'1'})
   url='http://127.0.0.1:'+proc.stdout.readline().split()[1]
   with urllib.request.urlopen(url+'/connector/health',timeout=60) as r:assert json.load(r)['version']=='0.14.0'
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
   page=browser.new_page(viewport={'width':1440,'height':900});errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('dialog',lambda d:d.accept())
   page.add_init_script('delete window.showOpenFilePicker;delete window.showSaveFilePicker;')
   page.goto(url,wait_until='load',timeout=90000);page.wait_for_timeout(700)
   with page.expect_file_chooser() as fc:page.get_by_role('button',name='פתיחה',exact=True).click()
   fc.value.set_files(str(fp));page.wait_for_timeout(900)
   page.get_by_role('button',name='מחברים',exact=True).click()
   page.locator('.panel .list button').filter(has_text='פלטת בסיס').first.click()
   page.locator('.recipe-workbench').wait_for()
   page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='משוואות').click()
   page.get_by_label('מידה להנעה',exact=True).select_option('t')
   page.get_by_label('משוואה',exact=True).fill('r5(sec.h/20)')
   page.get_by_label('מינימום',exact=True).fill('10')
   page.get_by_label('מקסימום',exact=True).fill('40')
   assert '15' in page.locator('.rw-result').first.inner_text()
   page.get_by_role('button',name='שמור משוואה').click()
   page.wait_for_timeout(750)
   assert 'p.t' in page.locator('.rw-graph').inner_text() or 'sec.h' in page.locator('.rw-graph').inner_text()
   assert '15' in page.locator('.rw-graph').inner_text()
   page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='רכיבים').click()
   pl=page.locator('.rw-feature').filter(has_text='bp').first
   assert '15' in pl.inner_text()
   pl.click()
   page.get_by_label('משוואה',exact=True).fill('raw+40')
   page.get_by_role('button',name='שמור משוואה').click();page.wait_for_timeout(600)
   assert page.locator('.rw-feature').filter(has_text='bp').first.locator('i').inner_text()=='ƒx'
   page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='אילוצים').click()
   page.get_by_label('שם אילוץ').fill('בדיקת מגבלה')
   page.get_by_label('משוואה',exact=True).fill('plate.count>=100')
   page.get_by_role('button',name='שמור אילוץ').click();page.wait_for_timeout(600)
   assert 'חסום' in page.locator('.rw-constraint').inner_text()
   page.locator('.rw-constraint').click()
   page.get_by_role('button',name='מחק אילוץ').click();page.wait_for_timeout(600)
   assert page.locator('.rw-constraint').count()==0
   print('PASS native equation, graph, live feature geometry, blocking/removing constraint',flush=True)
   # screenshots only for internal visual QA
   page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='משוואות').click();page.get_by_label('מידה להנעה',exact=True).select_option('t')
   if os.environ.get('K27_SCREENSHOT'):page.screenshot(path=os.environ['K27_SCREENSHOT'])
   if proc:
    page.get_by_role('button',name='כל המחברים').click()
    page.get_by_role('button',name='מרכז מחברים PRO').click()
    page.get_by_role('button',name='קטלוג מחברים').click()
    page.get_by_role('searchbox',name='חיפוש במרכז מחברים').fill('base-plain')
    page.locator('.cc-card').get_by_role('button',name='בחר צמתי יעד').click()
    # explicit manual selection because this joint already has a user definition
    page.locator('.cc-table tbody tr').first.locator('input[type=checkbox]').check()
    page.get_by_role('button',name='בדיקה מקדימה').click()
    page.get_by_role('button',name='אשר החלה על 1 צמתים').wait_for(timeout=90000)
    page.get_by_role('button',name='אשר החלה על 1 צמתים').click();page.wait_for_timeout(700)
    page.get_by_role('button',name='סגור מרכז מחברים').click()
    page.locator('.panel .list button').filter(has_text='בסיס עמוד בלי מקשחים').first.click()
    page.get_by_role('button',name='מבנה מתקדם').wait_for(timeout=45000)
    page.get_by_role('button',name='מבנה מתקדם').click()
    fr=page.frame_locator('.rw-cad-dialog iframe')
    fr.locator('#k27').wait_for(state='visible',timeout=30000)
    assert 'HEB300' in fr.locator('#k27').inner_text()
    page.get_by_role('button',name='סגור ובטל').click()
    page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='משוואות').click()
    page.get_by_label('מידה להנעה',exact=True).locator('option[value=tb]').wait_for(state='attached',timeout=30000)
    page.get_by_label('מידה להנעה',exact=True).select_option('tb')
    page.get_by_label('משוואה',exact=True).fill('r5(sec.h/20)+15')
    page.get_by_role('button',name='שמור משוואה').click()
    page.locator('.rw-graph').get_by_text('tb',exact=True).wait_for(timeout=90000)
    page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name='רכיבים').click()
    assert '30' in page.locator('.rw-feature').filter(has_text='BP').first.inner_text()
    print('PASS embedded CAD editor and shared CAD equation',flush=True)
   assert not errors,errors
   browser.close()
 finally:
  if proc:
   proc.terminate()
   try:proc.wait(timeout=8)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()
