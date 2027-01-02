/**
 * מחולל המחברים מתוך התוכנה, בדפדפן: בחירה, חישוב, שינוי, עריכה בחלון המחולל וחזרה, התאמה לכוחות, שמירה ופתיחה בלי המחולל.
 * דורש engine/connector, את סביבת engine ו-dist-single. PY=<python>, SHOTS=<תיקייה>.
 */
import { tab as goTab } from './shell.mjs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright'), tmp = mkdtempSync(join(tmpdir(), 'k27c-')), errors = [], py = process.env.PY ?? 'engine/.venv/bin/python';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) }), ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
const pg = await ctx.newPage(); pg.setDefaultTimeout(15000);
const watch = (p, n) => { p.on('pageerror', (e) => errors.push(`${n}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && errors.push(`${n}: ${m.text()}`)); p.on('dialog', (d) => d.accept()); }; watch(pg, 'תוכנה');
const ok = (c, t) => { if (!c) throw new Error(`נכשל: ${t}`); }, shot = async (n, p = pg) => { if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, `${n}.png`) }); };
const idle = async () => { await pg.waitForTimeout(200); await pg.waitForFunction(() => !document.querySelector('.busy')); }, btn = (n, exact = true) => pg.getByRole('button', { name: n, exact }).first(), quiet = async () => { /* החישוב במחולל מתחיל רק אחרי שהמודל עצמו התעדכן */ await pg.waitForTimeout(250); await idle(); await pg.waitForTimeout(250); await pg.waitForFunction(() => !/המחולל מחשב את הפרט/.test(document.body.innerText), null, { timeout: 120000 }); await idle(); };
/** עריכה ישירה של הצומת החי, ובתוכה המחברים מהמחולל, מקופלת מתחת לכרטיס הצומת */
const direct = async () => { const d = pg.locator('.panel .cs-compat'); if (await d.count() && await d.getAttribute('open') === null) await d.locator('> summary').click(); };
const part = async (n) => { await pg.locator('.panel .seg').first().getByText(n, { exact: true }).click(); if (n === 'פרט') await direct(); await pg.waitForTimeout(80); };
/** עורך התבניות והספרייה המלאה נפתחים בתוך התוכנה, בחלון מודלי אחד, ולא בחלון דפדפן נפרד */
const cad = pg.locator('dialog.rw-cad-dialog'), wait60 = { timeout: 60000 };
const openCad = async (click) => { await click(); const f = await (await cad.locator('iframe').elementHandle()).contentFrame(); await f.waitForLoadState(); return f; };
const back = async (f) => { await f.locator('#k27Back').click(wait60).catch(async (e) => { if (await cad.count()) throw e; }); await cad.waitFor({ state: 'detached', timeout: 60000 }); };
const joints = () => goTab(pg, 'מחברים');
const pick = async () => { for (const g of ['קורה לעמוד', 'ראש עמוד']) { const b = pg.getByRole('button', { name: new RegExp(`^${g}`) }).first(); if (await b.count() && await b.getAttribute('aria-expanded') !== 'true') await b.click(); } await pg.waitForTimeout(200); await shot('list'); await pg.locator('.list button', { hasText: 'IPE330' }).first().click(); await direct(); };
const save = async () => { const [d] = await Promise.all([pg.waitForEvent('download'), btn('שמירה').click()]), f = join(tmp, 'p.k27'); await d.saveAs(f); return JSON.parse(readFileSync(f, 'utf8')); };
const open = async (o) => { const f = join(tmp, 'in.k27'); writeFileSync(f, JSON.stringify(o)); const [c] = await Promise.all([pg.waitForEvent('filechooser'), btn('פתיחה').click()]); await c.setFiles(f); await idle(); };
let done = 0; const only = process.env.ONLY; const step = async (n, f) => { if (only && !new RegExp(only).test(n)) return; try { await f(); ok(!errors.length, errors.join(' | ')); done++; console.log(`✓ ${n}`); } catch (e) { await shot('failed'); console.error(`✗ ${n}\n${e.stack}`); srv.kill(); await browser.close(); process.exit(1); } };

const srv = spawn(py, ['engine/server.py', '--no-browser', '--port', '0'], { env: { ...process.env, /* לא לשמור בספרייה האישית של המשתמש */ KAYAN_LIBRARY: join(tmp, 'library'), PYTHONUNBUFFERED: '1', PYTHONUTF8: '1' } });
const at = await new Promise((res, rej) => { let t = ''; srv.stdout.on('data', (d) => { t += d; const m = t.match(/http:\/\/127[^\s]+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error('השירות לא עלה בזמן')), 60000); });
const col = (id, x) => ({ id, role: 'column', profile: 'HEB260', a: { x, y: 0, z: 0 }, b: { x, y: 0, z: 4000 } }), raf = (id, x) => ({ id, role: 'rafter', profile: 'IPE330', a: { x, y: 0, z: 3900 }, b: { x: x + 6000, y: 0, z: 4500 } }), L = { V: 40, T: 0, C: 20, M: 70, Mr: 20 };
const project = { schemaVersion: 1, app: 'construction-2027', id: 'prj-conn', meta: { name: 'בדיקת מחולל' }, elements: [col('A', 0), raf('B', 0), col('C', 20000), raf('D', 20000)], loads: { 'B:a': L, 'D:a': L } };
const box = pg.locator('section, details, .sec', { hasText: 'ממחולל המחברים' }).last(), detail = (p, id = 'B:a') => Object.values(p.details ?? {}).filter((d) => d && p.joints[id]), chosen = (p, id = 'B:a') => p.joints[id];
let first;
await step('בחירת ברך מהמחולל וחישוב', async () => {
  await pg.goto(at); await pg.waitForTimeout(600); await open(project); await joints(); await idle();
  await pick(); await idle(); await shot('c0');
  const head = pg.getByText('ממחולל המחברים').first(); await head.click(); await pg.getByText('מחובר', { exact: true }).waitFor(); await shot('c1');
  await pg.locator('.types button', { hasText: 'ברך מהמחולל' }).click(); await quiet(); await shot('c2');
  const p = await save(); first = Object.keys(p.joints)[0]; ok(p.joints[first].type === 's.knee', 'הסוג נשמר'); const d = Object.values(p.details); ok(d.length === 1 && d[0].bolts.length >= 6, 'הפרט נשמר בפרויקט'); ok(Object.keys(d[0].strength.cases).length > 0, 'החוזק חושב');
});
await step('חוזק: שתי הבדיקות מוצגות', async () => { await part('חוזק'); await idle(); const t = await pg.locator('.panel').innerText(); ok(/כושר מומנט של המחבר/.test(t), 'שורת המחולל'); ok(/חישוב התוכנה/.test(t), 'שורת התוכנה'); await shot('c3'); });
await step('שינוי כוח: מתבקש חישוב, והתיקון מחשב', async () => {
  await pg.getByLabel('מומנט M').fill('90'); await pg.keyboard.press('Enter'); await idle(); await pg.waitForTimeout(400); await shot('c4'); const before = (await save()); ok(Object.values(before.details).every((d) => Object.keys(d.strength.cases).length === 1), 'עוד לא חושב');
  await part('פרט'); await btn('חישוב מחדש').click(); await quiet(); const p = await save(); ok(Object.values(p.details).some((d) => Object.keys(d.strength.cases).length === 2), 'נוסף מצב עומס');
});
await step('שינוי מידה מהפאנל', async () => { const s = pg.getByLabel('קוטר', { exact: true }).last(); await s.waitFor(); const was = Object.values((await save()).details).at(-1).bolts[0].d; await s.selectOption('24'); await quiet(); const p = await save(); ok(p.joints[first].studio.params.d === 24 && was !== 24, 'הכוונה נשמרה'); ok(Object.values(p.details).some((d) => d.bolts[0].d === 24), 'הפרט חושב'); await shot('c5'); });
await step('עריכה מלאה במחולל וחזרה', async () => {
  const ed = await openCad(() => btn('עריכת תבנית CAD (מתקדם)').click()); await ed.waitForFunction(() => { const b = document.getElementById('k27Back'); return b && !b.disabled; }, null, wait60); await shot('e1');
  ok(/IPE330/.test(await ed.locator('#k27').innerText()), 'פרטי הצומת'); const v = await ed.evaluate(() => ({ d: cur.params.d.v, host: Object.keys(cur.params).filter((k) => cur.params[k].host) })); ok(v.d === 24, 'המידה מהתוכנה הגיעה'); ok(v.host.includes('beam') && v.host.includes('col'), 'חתכים נעולים');
  await ed.evaluate(() => { const n = clone(cur); n.params.tep.v = 28; n.params.hh.v = 260; commit(n); }); await ed.waitForFunction(() => { const b = document.getElementById('k27Back'); return cur.params.tep.v === 28 && !b.disabled; }, null, { timeout: 60000 }); await shot('e2');
  await back(ed); await quiet(); const p = await save(), i = p.joints[first].studio; ok(i.params.tep === 28 && i.params.hh === 260 && i.params.d === 24, `הכוונה חזרה ${JSON.stringify(i.params)}`); ok(Object.values(p.details).some((d) => d.plates.some((q) => q.t === 28)), 'הפרט מהעריכה חושב כאן'); await shot('c6');
});
await step('התאמה לכוחות', async () => {
  await part('חוזק'); await pg.getByLabel('מומנט M').fill('190'); await pg.keyboard.press('Enter'); await idle(); await part('פרט'); await btn('איפוס', false).count(); await btn('חישוב מחדש').click(); await quiet(); await btn('התאמה לכוחות').click(); await pg.getByText(/הפרט הותאם לכוחות|לא נמצא פרט/).first().waitFor({ timeout: 240000 }); await shot('c7'); ok(await pg.getByText(/הפרט הותאם לכוחות/).count() > 0, 'נמצא פרט');
});
await step('החלה על צומת זהה, והשלמת החישוב שלו', async () => {
  await part('החלה'); await pg.locator('.panel').getByRole('button', { name: /^בדיקה והחלה קבוצתית/ }).click();
  const center = pg.getByRole('dialog', { name: 'מרכז מחברים' }); await center.getByRole('button', { name: 'בחר ללא עריכה פרטנית' }).click(); await center.getByRole('button', { name: 'בדיקה מקדימה' }).click(); await center.getByRole('button', { name: /^אשר החלה על/ }).click({ timeout: 120000 }); await idle(); await center.getByRole('button', { name: 'סגור מרכז מחברים' }).click(); let p = await save(); ok(Object.values(p.joints).filter((j) => j.studio).length === 2, 'שני צמתים עם אותה כוונה'); const n = Object.keys(p.details).length;
  await pg.getByText('כל המחברים').first().click(); await idle(); await shot('c8'); /* ההחלה הקבוצתית מחשבת כל צומת לפני שהיא נקלטת, ולכן לא נשאר חישוב להשלים */ ok(await pg.getByRole('button', { name: 'חישוב כולם במחולל' }).count() === 0, 'לא נשאר פרט בלי חישוב'); p = await save(); ok(Object.keys(p.details).length === n, 'צמתים זהים חולקים פרט אחד'); ok(Object.values(p.details).some((d) => Object.keys(d.strength.cases).length > 1), 'שני מצבי העומס באותו פרט'); await shot('c8b');
});
await step('מחבר מהספרייה: בחירה לפי תמונה, חישוב, עריכה בחלון וחזרה', async () => {
  await open({ ...project, id: 'prj-lib', elements: [col('A', 0), { id: 'B', role: 'beam', profile: 'IPE330', a: { x: 0, y: 0, z: 3000 }, b: { x: 6000, y: 0, z: 3000 } }], loads: { 'B:a': { V: 40, T: 0, C: 0, M: 0 } }, joints: {}, details: {} }); await joints(); await idle(); await pick(); await idle(); await part('פרט');
  const head = pg.getByText('ממחולל המחברים').first(); if (!await pg.locator('.libtiles').isVisible()) await head.click(); await pg.getByText('מחובר', { exact: true }).waitFor(); const t = pg.locator('.libtiles button'); ok(await t.count() >= 8, `מחברים שמתאימים ${await t.count()}`);
  await pg.locator('.libtiles img').first().scrollIntoViewIfNeeded(); await pg.waitForFunction(() => { const i = document.querySelector('.libtiles img'); return i.complete && i.naturalWidth > 0; }); await shot('l1');
  await pg.locator('.libtiles button', { hasText: 'זוג זוויתנים, קורה לאגף עמוד' }).click(); await quiet(); let p = await save(), id = Object.keys(p.joints)[0]; ok(p.joints[id].type === 's.lib.cleat-col-flange', p.joints[id].type); ok(Object.values(p.details).some((d) => d.profs?.length === 2 && d.bolts.length >= 9), 'שני זוויתנים וברגים'); await shot('l2');
  await part('חוזק'); await idle(); ok(/גזירה דו-צדדית|לחץ דופן/.test(await pg.locator('.panel').innerText()), 'שורות החוזק'); await part('פרט');
  const ed = await openCad(() => btn('עריכת תבנית CAD (מתקדם)').click()); await ed.waitForFunction(() => { const b = document.getElementById('k27Back'); return b && !b.disabled; }, null, wait60); ok(await ed.evaluate(() => cur.params.beam.host && cur.params.beam.v === 'IPE330' && res.strength.kind === 'path'), 'הצומת נעול והחישוב פועל'); await shot('l3');
  await ed.evaluate(() => { const n = clone(cur); n.params.d.v = 20; commit(n); }); await ed.waitForFunction(() => cur.params.d.v === 20 && !document.getElementById('k27Back').disabled, null, wait60); await back(ed); await quiet(); p = await save(); ok(p.joints[id].studio.params.d === 20 && Object.values(p.details).some((d) => d.bolts.every((q) => q.d === 20) && d.profs?.length === 2), 'השינוי חזר');
});
await step('הספרייה המלאה בחלון נפרד, ומחבר שמור שנכנס למבנה', async () => {
  // הספרייה המלאה של המחולל נפתחת מתבנית שאין לה עדיין מסלול למודל
  await btn('ספריית המחברים').click(); const lib = pg.getByRole('region', { name: 'ספריית המחברים' }); await lib.getByLabel('התאמה למפגש').selectOption('all'); await lib.getByLabel('מקור המחבר').selectOption('cad');
  const own = lib.locator('summary', { hasText: 'תבנית עצמאית שאינה זמינה למודל' }), cards = lib.locator('.cs-catalog-card'); for (let i = 0; i < await cards.count() && !await own.count(); i++) { await cards.nth(i).click(); await pg.waitForTimeout(40); } ok(await own.count() === 1, 'נמצאה תבנית עצמאית'); await own.click();
  const w = await openCad(() => lib.getByRole('button', { name: 'פתח בתצוגת התאימות של CAD' }).click()); await w.locator('.tile').first().waitFor({ state: 'attached', timeout: 60000 }); ok(await w.locator('.tile').count() === 133, `${await w.locator('.tile').count()} מחברים`); await shot('l4');
  await w.locator('.tile[data-id=fin-col-flange] .open').click(wait60); await w.locator('.say.ok').first().waitFor(wait60); await w.click('#libGo'); await w.waitForSelector('#lib', { state: 'hidden' }); await w.waitForFunction(() => fresh, null, wait60); await w.evaluate(() => setParam('t', 12)); await pg.waitForTimeout(300); await w.waitForFunction(() => fresh, null, wait60);
  const s = w.locator('#libSave'); await s.locator('input').fill('סנפיר מפעל'); await s.locator('[data-act=lib-new]').click(); await w.waitForFunction(() => document.getElementById('libSave').innerText.includes('נשמר'), null, wait60); await cad.getByRole('button', { name: 'סגור ובטל' }).click();
  await pg.reload(); await pg.waitForTimeout(600); await open({ ...project, id: 'prj-own', elements: [col('A', 0), { id: 'B', role: 'beam', profile: 'IPE330', a: { x: 0, y: 0, z: 3000 }, b: { x: 6000, y: 0, z: 3000 } }], loads: { 'B:a': { V: 40, T: 0, C: 0, M: 0 } }, joints: {}, details: {} }); await joints(); await idle(); await pick(); await idle(); await part('פרט'); if (!await pg.locator('.libtiles').isVisible()) await pg.getByText('ממחולל המחברים').first().click();
  await pg.locator('.libtiles button', { hasText: 'סנפיר מפעל' }).click(); await quiet(); const p = await save(), d = Object.values(p.details)[0]; ok(d && d.plates[0].t === 12 && d.strength.names.length > 5, 'הפלטה והחוזק של המחבר השמור'); await shot('l5');
});
await step('פתיחה בלי השירות: הפרט מוצג, וחישוב אינו זמין', async () => {
  const p = await save(); await pg.goto(pathToFileURL('dist-single/index.html').href); await pg.waitForTimeout(500); await open(p); const q = await save(); ok(JSON.stringify(q.details) === JSON.stringify(p.details), 'הפרטים נשמרו'); await joints(); await idle(); await pick(); await idle(); ok(await pg.getByText('לא מחובר').count() > 0, 'מצב הקשר'); ok(await btn('עריכת תבנית CAD (מתקדם)').isDisabled(), 'עריכה חסומה'); await shot('c9');
});
await step('סככה עם כלל לתושבות מהמחולל: אנליזה, חישוב הכוחות וחיזוק מרוכז', async () => {
  await pg.goto(at); await pg.waitForTimeout(600); const seat = { type: 's.purlin', studio: { family: 'purlin', params: {}, options: {} } };
  await open({ schemaVersion: 1, app: 'construction-2027', id: 'prj-shed', meta: { name: 'סככה' }, objects: [{ id: 'S1', gen: 'shed', name: 'סככה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { bays: [6000, 6000] } }], rules: { seat } });
  await joints(); await idle(); await pg.getByRole('button', { name: 'חישוב כולם במחולל' }).click(); await pg.getByRole('button', { name: 'חישוב כולם במחולל' }).waitFor({ state: 'detached', timeout: 120000 }); await idle(); let p = await save(); const n0 = Object.keys(p.details).length; ok(n0 > 0, 'הגאומטריה חושבה'); await shot('d1');
  await goTab(pg, 'בדיקה'); await idle(); await pg.getByRole('button', { name: /^הפעלת / }).click(); for (let i = 0; i < 40; i++) { await pg.waitForTimeout(6000); await shot('d2'); const t = await pg.locator('.panel').innerText(); if (/בעיות חוסמות ייצור|אין בעיות חוסמות/.test(t)) break; }
  p = await save(); const cases = Object.values(p.details).reduce((a, d) => a + Object.keys(d.strength.cases).length, 0); ok(cases > 10, `החוזק חושב אחרי האנליזה, ${cases}`); console.log('  פרטים', Object.keys(p.details).length, 'מצבי עומס', cases);
  const fix = pg.getByRole('button', { name: /^חיזוק אוטומטי של/ }); if (await fix.count()) { await fix.click(); await pg.getByText(/מחברים חוזקו|לא נמצא חיזוק/).first().waitFor({ timeout: 1500000 }); await pg.waitForTimeout(1500); await idle(); } p = await save(); const s = Object.values(p.joints).filter((j) => j.type === 's.purlin' && j.studio.options?.nb === 4).length; console.log('  תושבות שהוגדלו:', s); ok(s > 0, 'המחולל הגדיל תושבות'); await shot('d3');
});
srv.kill(); await browser.close(); console.log(`${done} שלבים עברו`);
