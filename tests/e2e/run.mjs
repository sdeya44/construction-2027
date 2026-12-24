/**
 * בדיקת דפדפן מקצה לקצה על הקובץ היחיד (npm run build:single).
 * דורש playwright מותקן. SHOTS=<תיקייה> שומר צילומי מסך.
 */
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = pathToFileURL('dist-single/index.html').href, tmp = mkdtempSync(join(tmpdir(), 'k27-')), errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const pg = await ctx.newPage(); pg.setDefaultTimeout(9000);
// בלי חלון בחירת קבצים של המערכת: נבדק מסלול ההורדה הרגיל
await pg.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errors.push(m.text())); pg.on('dialog', (d) => d.accept());
const ok = (c, t) => { if (!c) throw new Error(`נכשל: ${t}`); }, shot = async (n) => { if (process.env.SHOTS) await pg.screenshot({ path: join(process.env.SHOTS, `${n}.png`) }); };
const idle = async () => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !document.querySelector('.busy')); }, btn = (n, exact = true) => pg.getByRole('button', { name: n, exact }).first(), tab = (n) => pg.locator('.top nav button', { hasText: n }).click();
const count = async () => Number((await pg.locator('.ph p').first().innerText()).replace(/,/g, '').match(/^(\d+) אלמנטים/)?.[1] ?? 0);
const grab = async (f) => { const [d] = await Promise.all([pg.waitForEvent('download', { timeout: 90000 }), f()]); const p = join(tmp, d.suggestedFilename());  await d.saveAs(p); return { name: d.suggestedFilename(), data: readFileSync(p) }; };
let done = 0; const step = async (n, f) => { try { await f(); ok(!errors.length, errors.join(' | ')); done++; console.log(`✓ ${n}`); } catch (e) { await shot('fail'); console.log(`✕ ${n}\n  ${e.message.split('\n').slice(0, 4).join('\n  ')}`); process.exitCode = 1; errors.length = 0; } };

await pg.goto(url); await pg.waitForSelector('.start');
await step('ציור חופשי: עמודים וקורה על צירים', async () => {
  await pg.getByLabel('מרווחי צירים A, B, C').fill('2x6'); await pg.keyboard.press('Enter'); await pg.getByLabel('מרווחי צירים 1, 2, 3').fill('5'); await pg.keyboard.press('Enter'); await idle();
  await btn('ציור חופשי').click(); await pg.waitForTimeout(300); await pg.getByLabel('תפקיד').selectOption('column'); await pg.waitForTimeout(200);
  await pg.getByLabel('מבט', { exact: true }).selectOption('p0'); await pg.waitForTimeout(500);
  const at = async (l) => { const b = await pg.locator('.tags span', { hasText: new RegExp(`^${l}$`) }).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const A = await at('A'), B = await at('B'), n1 = await at('1');
  await pg.mouse.move(A.x + 2, n1.y + 2); await pg.mouse.click(A.x + 2, n1.y + 2); await idle(); await pg.mouse.move(B.x, n1.y); await pg.mouse.click(B.x, n1.y); await idle(); await shot('draw1');
  await btn('קורה', false).click(); await pg.waitForTimeout(200); await pg.getByLabel('גובה המישור').fill('4'); await pg.keyboard.press('Enter'); await pg.locator('.vp canvas').focus().catch(() => {}); await pg.getByLabel('מבט', { exact: true }).selectOption({ label: 'ציר 1' }); await pg.waitForTimeout(500);
  const a2 = await at('A'), b2 = await at('B'), z4 = await pg.locator('.tags .lvl').first().boundingBox();
  ok(z4, 'סימון מפלס'); await shot('draw2');
  // ראש העמודים: ארבעה מטרים מעל המפלס 0
  const g = Math.abs(b2.x - a2.x) / 6000, y0 = z4.y + z4.height / 2, y4 = y0 - 4000 * g;
  await pg.mouse.move(a2.x, y4); await pg.mouse.click(a2.x, y4); await pg.waitForTimeout(100); await pg.mouse.move(b2.x, y4, { steps: 3 }); await shot('draw3'); await pg.mouse.click(b2.x, y4); await idle();
  await btn('סיום ציור').click(); await idle(); ok(await count() === 3, `3 אלמנטים, התקבלו ${await count()}`);
  await tab('מחברים'); await idle(); const t = await pg.locator('.panel').innerText(); ok(/בסיס עמוד \(2\)/.test(t), 'שני בסיסים'); ok(/(ראש עמוד|קורה לעמוד) \(2\)/.test(t), 'שני חיבורי קורה'); await shot('draw4');
});
await step('ביטול וחזרה', async () => { await tab('מודל'); const n = await count(); await btn('ביטול').click(); await idle(); ok(await count() === n - 1, 'ביטול'); await btn('חזרה').click(); await idle(); ok(await count() === n, 'חזרה'); });
await step('פרויקט חדש ומבנה פרמטרי', async () => { await btn('חדש').click(); await idle(); await pg.getByLabel('מבט', { exact: true }).selectOption('3d').catch(() => {}); await pg.locator('.gens button').first().click(); await idle(); await pg.waitForTimeout(400); await pg.getByLabel('מפתח', { exact: true }).fill('20'); await pg.keyboard.press('Enter'); await idle(); await shot('shed'); await pg.locator('.ph.back > button').click(); ok(await count() > 100, 'אלמנטים'); });
let member = '';
await step('בחירה במודל, שינוי פרופיל והעתקה', async () => {
  const n = await count(), b = await pg.locator('.vp').boundingBox(); let hit = false;
  for (let i = 0; i < 60 && !hit; i++) { await pg.mouse.click(b.x + b.width * (0.3 + 0.007 * i), b.y + b.height * 0.52); await pg.waitForTimeout(60); hit = await pg.getByText('חתך וחומר').count() > 0; if (await pg.locator('.top nav [aria-current]').innerText() !== 'מודל') { await tab('מודל'); } }
  ok(hit, 'נבחר אלמנט'); member = await pg.locator('.ph h2').innerText(); await pg.locator('.pp-b').first().click(); await pg.getByLabel('חיפוש פרופיל').fill('HEB300'); await shot('profile'); await pg.keyboard.press('Enter'); await idle(); ok((await pg.locator('.ph h2').innerText()).includes('HEB300'), 'פרופיל השתנה');
  await pg.locator('.panel').getByLabel('X', { exact: true }).first().fill('40'); await pg.keyboard.press('Enter'); await btn('העתקה').click(); await idle(); await pg.locator('.ph.back > button').click(); ok(await count() === n + 1, 'עותק'); await btn('ביטול').click(); await idle(); await btn('ביטול').click(); await idle();
});
await step('סטודיו: החלפת סוג, כוחות, חיזוק והחלה', async () => {
  await tab('מחברים'); await idle(); await btn('קורה לעמוד', false).click(); await pg.locator('.list button').first().click(); await pg.waitForTimeout(400); await shot('studio');
  await pg.getByLabel('גזירה V').fill('120'); await pg.keyboard.press('Enter'); await idle(); await pg.getByLabel('מומנט M').fill('260'); await pg.keyboard.press('Enter'); await idle();
  ok(await pg.locator('.verdict.fail').count() === 1, 'כשל צפוי'); await shot('fail-joint'); await btn('חיזוק אוטומטי').click(); await pg.waitForSelector('.verdict.partial', { timeout: 60000 }); await idle(); await shot('strong');
  await pg.locator('.panel button', { hasText: 'הצמתים הזהים' }).first().click(); await idle(); ok(await pg.locator('.alert.bad').count() === 0, 'בלי בעיות');
});
await step('עריכת פלטה: קדח בלחיצה', async () => { await btn('עריכת פלטות').click(); await pg.locator('.plate').click({ position: { x: 150, y: 60 } }); await idle(); ok(await pg.getByText('קדח 1').count() > 0, 'קדח'); await shot('plate'); await btn('ביטול').click(); await idle(); });
await step('מעטפת: שער בקיר', async () => { await tab('מעטפת'); await idle(); await pg.locator('.list button', { hasText: 'קיר ימין' }).click(); await btn('שער או דלת', false).click(); await idle(); await shot('door'); ok(await pg.getByText('פתחים (1)').count() === 1, 'פתח'); });
await step('בדיקה: אין חסימות', async () => { await tab('בדיקה'); await idle(); const t = await pg.locator('.ph h2').innerText(); ok(!/חוסמות ייצור/.test(t) || /אין/.test(t), t); await shot('check'); });
await step('חבילת ייצור ZIP', async () => {
  await tab('ייצור'); await idle(); await shot('make'); const z = await grab(() => btn('הורדת חבילת ZIP').click()), f = Object.keys(unzipSync(z.data));
  for (const d of ['01-plates-dxf', '02-profiles-dxf', '03-gutters-dxf', '04-nesting', '05-lists', '06-drawings']) ok(f.some((x) => x.startsWith(d)), `חסר ${d}`); console.log(`  ${f.length} קבצים, ${(z.data.length / 1e6).toFixed(1)} MB`);
});
await step('שרטוטים: צפייה ו-PDF', async () => { await btn('הרכבה', false).click(); await pg.waitForSelector('.sheet-p svg'); await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(300); await shot('sheets'); const d = await grab(() => btn('PDF').click()); ok(d.data.subarray(0, 5).toString() === '%PDF-', 'PDF'); await btn('סגירה').click(); });
await step('רשימות וניסטינג', async () => { await btn('רשימות').click(); const x = await grab(() => btn('הורדה לאקסל').click()); ok(x.data.subarray(0, 2).toString() === 'PK', 'xlsx'); await shot('lists'); await btn('חיתוך').click(); await btn('סידור על לוחות', false).click(); await pg.waitForSelector('.nest', { timeout: 60000 }); await shot('nest'); });
await step('שמירה, רענון ופתיחה', async () => {
  const f = await grab(() => btn('שמירה').click()); ok(f.name.endsWith('.k27'), f.name); const j = JSON.parse(f.data.toString()); ok(j.objects.length === 1 && Object.keys(j.joints).length > 0, 'תוכן');
  await pg.waitForTimeout(700); await pg.reload(); await pg.waitForFunction(() => document.querySelector('.list')); ok(await count() > 100, 'שוחזר אחרי רענון');
  await btn('חדש').click(); await idle(); const [c] = await Promise.all([pg.waitForEvent('filechooser'), btn('פתיחה').click()]); await c.setFiles(join(tmp, f.name)); await idle(); await pg.waitForTimeout(500); ok(await count() > 100, 'נפתח');
  const [c2] = await Promise.all([pg.waitForEvent('filechooser'), btn('פתיחה').click()]); await c2.setFiles({ name: 'x.k27', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await pg.waitForSelector('.toast.bad.on'); ok((await pg.locator('.toast').innerText()).includes('אינו קובץ של התוכנה'), 'קובץ זר נדחה');
});
await step('כל המחוללים נטענים בלי חסימות', async () => { for (let i = 0; i < 9; i++) { await btn('חדש').click(); await idle(); await pg.locator('.gens button').nth(i).click(); await idle(); await pg.waitForTimeout(250); await shot(`gen${i}`); const t = await pg.locator('.top nav .badge').count(); ok(t === 0, `מחולל ${i}: ${t} בעיות`); } });
await step('הגדרות, עזרה וערכה כהה', async () => { await btn('הגדרות').click(); await pg.getByLabel('שם המפעל').fill('מפעל לדוגמה'); await pg.keyboard.press('Enter'); await shot('settings'); await pg.getByLabel('ערכת צבעים').selectOption('dark'); await btn('סגירה').click(); await pg.waitForTimeout(400); await shot('dark'); await btn('?').click(); await pg.waitForTimeout(150); await shot('help'); await btn('סגירה').click(); });
await step('טלפון: צפייה בלבד', async () => { const m = await browser.newContext({ ...devices['iPhone 13'] }), q = await m.newPage(); q.on('pageerror', (e) => errors.push(e.message)); await q.goto(url); await q.waitForTimeout(700); ok(await q.getByText('צפייה בפרויקט').count() === 1, 'מסך פתיחה'); ok(await q.locator('.panel').count() === 0, 'אין עריכה'); if (process.env.SHOTS) await q.screenshot({ path: join(process.env.SHOTS, 'phone.png') }); await m.close(); });
await browser.close(); console.log(`${done} שלבים עברו`);
