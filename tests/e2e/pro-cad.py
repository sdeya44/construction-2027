"""End-to-end: real local CAD service, safe preview, different profiles, preserve overrides, undo.
Run from root with Python playwright and the connector's CAD requirements.
Optional CHROMIUM_EXECUTABLE. The test intentionally does not run structural analysis.
"""
import json, os, pathlib, subprocess, sys, tempfile, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path.cwd()
fixture={'schemaVersion':2,'app':'construction-2027','id':'cad-pro-test','meta':{'name':'CAD PRO'},'elements':[
 {'id':'c'+str(i),'role':'column','profile':profile,'a':{'x':i*8000,'y':0,'z':0},'b':{'x':i*8000,'y':0,'z':4000}}
 for i,profile in enumerate(['HEB300','HEB300','HEB400','HEB300'])],
 'joints':{'c3:a':{'type':'baseRibs'}}}
with tempfile.TemporaryDirectory() as td:
 tmp=pathlib.Path(td); fixture_file=tmp/'CAD.k27';fixture_file.write_text(json.dumps(fixture),encoding='utf8')
 code='import sys;sys.path.insert(0,"engine");import server;s=server.serve(0,"dist-single/index.html",cad_only=True);print("PORT",s.server_address[1],flush=True);s.serve_forever()'
 with (tmp/'server.err').open('w+') as err:
  proc=subprocess.Popen([sys.executable,'-c',code],stdout=subprocess.PIPE,stderr=err,text=True,env={**os.environ,'KAYAN_LIBRARY':str(tmp/'library'),'PYTHONDONTWRITEBYTECODE':'1'})
  try:
   line=proc.stdout.readline();assert line.startswith('PORT '),line
   url='http://127.0.0.1:'+line.split()[1]
   with urllib.request.urlopen(url+'/connector/health',timeout=40) as r:
    health=json.load(r);assert health.get('ok'),health
   for request in [url+'/api/health',urllib.request.Request(url+'/api/run',b'{}',{'Content-Type':'application/json','Origin':url},method='POST')]:
    try:
     urllib.request.urlopen(request,timeout=10);raise AssertionError('analysis incorrectly available')
    except urllib.error.HTTPError as e:assert e.code==503,e.code
   with urllib.request.urlopen(url+'/api/job',timeout=10) as r:assert json.load(r)['state']=='idle'
   print('PASS: CAD-only rejects analysis without creating a job',flush=True)
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1440,'height':900})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script('delete window.showOpenFilePicker; delete window.showSaveFilePicker;')
    page.goto(url,wait_until='load',timeout=60000)
    page.wait_for_timeout(800)
    with page.expect_file_chooser() as fc:page.get_by_role('button',name='פתיחה',exact=True).click()
    fc.value.set_files(str(fixture_file));page.wait_for_timeout(1100)
    page.get_by_role('button',name='מחברים',exact=True).click()
    page.get_by_role('button',name='מרכז מחברים PRO').click()
    page.get_by_role('button',name='קטלוג מחברים').click()
    page.get_by_role('searchbox',name='חיפוש במרכז מחברים').fill('base-plain')
    card=page.locator('.cc-card');assert card.count()==1
    card.get_by_role('button',name='בחר צמתי יעד').click()
    page.get_by_role('checkbox',name='כל הצמתים המתאימים בפרויקט, גם בפרופילים שונים').check()
    page.get_by_role('button',name='בחר ללא עריכה פרטנית').click()
    assert page.get_by_text('3 נבחרו',exact=True).is_visible()
    page.get_by_role('button',name='בדיקה מקדימה').click()
    page.get_by_role('button',name='אשר החלה על 3 צמתים').wait_for(timeout=60000)
    print('PREVIEW',page.locator('.cc-result').inner_text(),flush=True)
    page.get_by_role('button',name='אשר החלה על 3 צמתים').click();page.wait_for_timeout(900)
    for id in ['c0:a','c1:a','c2:a']:assert 'בסיס עמוד בלי מקשחים' in page.locator('.cc-table tbody tr').filter(has_text=id).inner_text()
    assert 'צלעות' in page.locator('.cc-table tbody tr').filter(has_text='c3:a').inner_text()
    page.get_by_role('button',name='סגור מרכז מחברים').click()
    page.get_by_role('button',name='ביטול',exact=True).first.click();page.wait_for_timeout(850)
    page.get_by_role('button',name='מרכז מחברים PRO').click();page.locator('.cc-group').first.click()
    assert 'בסיס עמוד בלי מקשחים' not in page.locator('.cc-table tbody tr').filter(has_text='c0:a').inner_text()
    assert not errors, errors
    print('PASS: actual CAD, preview, multi-profile, exception, undo',flush=True)
    browser.close()
  finally:
   proc.terminate()
   try:proc.wait(timeout=5)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()
