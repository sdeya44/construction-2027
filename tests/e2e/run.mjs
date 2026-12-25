/**
 * בדיקת דפדפן מקצה לקצה על הקובץ היחיד (npm run build:single).
 * דורש playwright מותקן. SHOTS=<תיקייה> שומר צילומי מסך. ב-Linux נדרש LC_ALL=C.UTF-8, אחרת שמות קבצים בעברית הופכים ל-download.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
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
const part = async (n) => { await pg.locator('.panel .seg').first().getByText(n, { exact: true }).click(); await pg.waitForTimeout(60); };
const group = async (n) => { await pg.locator('.basis nav button', { hasText: n }).click(); await pg.waitForTimeout(80); }, basis = async (n) => { await btn('הגדרות הנדסיות').click(); await group(n); };
const row = (n) => pg.locator('.chks li').filter({ has: pg.locator('.chk-h b').getByText(n, { exact: true }) }), stateIs = async (n, t) => ok((await row(n).locator('.cst').innerText()).trim() === t, `${n}: ${t}, ולא ${(await row(n).locator('.cst').innerText()).trim()}`);
const check = async (...names) => { await tab('בדיקה'); await idle(); const b = pg.locator('.chks input[type=checkbox]:visible'); for (let i = 0; i < await b.count(); i++) await b.nth(i).setChecked(false); for (const n of names) await pg.getByLabel(`לבדוק: ${n}`).check(); await pg.getByRole('button', { name: /^הפעלת / }).click(); await idle(); await pg.waitForTimeout(150); };
const only = process.env.ONLY?.split(',');
let done = 0; const step = async (n, f) => { if (only && !only.some((o) => n.includes(o))) return; try { await f(); ok(!errors.length, errors.join(' | ')); done++; console.log(`✓ ${n}`); } catch (e) { await shot('fail'); console.log(`✕ ${n}\n  ${e.message.split('\n').slice(0, 4).join('\n  ')}`); process.exitCode = 1; errors.length = 0; } };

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
  await part('חוזק'); await pg.getByLabel('גזירה V').fill('120'); await pg.keyboard.press('Enter'); await idle(); await pg.getByLabel('מומנט M').fill('480'); await pg.keyboard.press('Enter'); await idle();
  ok(await pg.locator('.verdict.fail').count() === 1, 'כשל צפוי'); await shot('fail-joint'); await btn('חיזוק אוטומטי').click(); await pg.waitForSelector('.verdict.partial', { timeout: 60000 }); await idle(); await shot('strong');
  await part('החלה'); await pg.locator('.panel button', { hasText: 'הצמתים הזהים' }).first().click(); await idle(); ok(await pg.locator('.alert.bad').count() === 0, 'בלי בעיות');
});
const cur = () => pg.locator('.ped svg circle.on').getAttribute('cx').then(Number), dragBy = async (l, dx, dy) => { const b = await l.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await pg.mouse.move(x + dx, y + dy, { steps: 4 }); await pg.mouse.up(); await idle(); };
await step('עורך פלטה: גרירת בורג ופינה, קדח וביטול', async () => {
  await part('פרט'); await pg.locator('.plates button').first().click(); await pg.waitForSelector('.ped svg'); const bolt = pg.locator('.ped circle.mv').first(); await bolt.click(); await idle(); const x = await cur(); await shot('plate0');
  await dragBy(pg.locator('.ped circle.on'), 14, 0); const x1 = await cur(); ok(x1 > x, `הבורג זז: ${x} ל-${x1}`); await pg.keyboard.press('ArrowLeft'); await idle(); ok(await cur() < x1, 'חץ מזיז');
  await dragBy(pg.locator('.ped rect.mv').first(), -14, 0); ok(await pg.locator('.ped rect.on').count() === 1, 'פינה'); await btn('הוספת קדח').click(); await idle(); ok(await pg.getByText('קדח 1', { exact: true }).count() === 1, 'קדח'); ok(await pg.locator('.plates em').count() > 0, 'סומנה כנערכה'); await shot('plate');
  await btn('איפוס הפלטה').click(); await idle(); ok(await pg.locator('.plates em').count() === 0, 'איפוס'); await pg.locator('.ped .x').click();
});
await step('בחירת חלק בתלת-ממד ומבטים', async () => {
  for (const v of ['חזית', 'מלמעלה', 'לאורך האלמנט', 'איזומטרי']) { await btn(v).click(); await pg.waitForTimeout(150); } await btn('אלמנטים שקופים').click(); await pg.waitForTimeout(300);
  const b = await pg.locator('.vp').boundingBox(); let hit = false; for (let i = 0; i < 80 && !hit; i++) { await pg.mouse.click(b.x + b.width * (0.4 + 0.02 * (i % 10)), b.y + b.height * (0.35 + 0.035 * Math.floor(i / 10))); await pg.waitForTimeout(40); hit = await pg.locator('.ped').count() > 0; } ok(hit, 'לחיצה על פלטה פותחת עורך'); await shot('pick'); await pg.locator('.ped .x').click(); await btn('אלמנטים שקופים').click();
});
await step('תבנית בקורה משופעת', async () => {
  await part('פרט'); for (const [n, f] of [['פלטות גוף כפולות', 'slope-fin'], ['פלטת קצה עם צלעות אגף', 'slope-rib']]) { await pg.locator('.types button', { hasText: n }).click(); await idle(); ok(await pg.locator('.alert.bad', { hasText: 'הפרט אינו תקין' }).count() === 0, `${n} תקין`); await btn('חזית').click(); await pg.waitForTimeout(200); await shot(f); await btn('ביטול').click(); await idle(); }
});
await step('מעטפת: שער בקיר', async () => { await tab('מעטפת'); await idle(); await pg.locator('.list button', { hasText: 'קיר ימין' }).click(); await btn('שער או דלת', false).click(); await idle(); await shot('door'); ok(await pg.getByText('פתחים (1)').count() === 1, 'פתח'); });
await step('בדיקה: אין חסימות', async () => { await tab('בדיקה'); await idle(); await stateIs('גאומטריה והתנגשויות', 'טרם נבדק'); ok(await pg.locator('.issues li').count() === 0, 'אין התרעות לפני הפעלה'); await shot('check-start'); await check('גאומטריה והתנגשויות', 'התאמה לייצור'); await stateIs('גאומטריה והתנגשויות', 'הושלם'); await stateIs('התאמה לייצור', 'חלקי'); await row('מחברים').getByRole('button', { name: 'דחייה' }).click(); await pg.getByLabel('סיבת הדחייה').fill('אחרי בחירת הפרופילים'); await pg.keyboard.press('Enter'); await stateIs('מחברים', 'נדחה'); const t = await pg.locator('.ph h2').innerText(); ok(!/חוסמות ייצור/.test(t) || /אין/.test(t), t); await shot('check'); });
/** מסמך חיצוני לכל הבדיקות הפתוחות, ואחריו אישור המהדורה */
const attach = async () => { await btn('צירוף חישוב חיצוני').click(); for (const [l, v] of [['שם המתכנן', 'מתכנן לדוגמה'], ['אסמכתא', 'תיק חישובים 12'], ['תקן ומהדורה', 'EN 1993-1-1:2005'], ['סעיפים', '5, 6'], ['צירופים', 'כל הצירופים']]) await pg.getByLabel(l, { exact: true }).first().fill(v); const [c] = await Promise.all([pg.waitForEvent('filechooser'), btn('בחירת קובץ החישוב').click()]); await c.setFiles({ name: 'calc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 example') }); await shot('external-form'); await btn('רישום החישוב').click(); await pg.getByText('לכל בדיקה פתוחה יש חישוב בתוקף').waitFor(); await idle(); };
const sign = async () => { await attach(); await pg.getByLabel('שם המתכנן').fill('מתכנן לדוגמה'); await pg.getByLabel('אסמכתא').fill('חישוב 12, 24.12.2026'); await btn('רישום אישור המתכנן').click(); await idle(); };
await step('חבילת ייצור ZIP', async () => {
  await tab('ייצור'); await idle(); await shot('make'); ok(await btn('הורדת חבילת ZIP').isDisabled(), 'בלי אישור אין ייצור');
  const d0 = await grab(() => btn('הורדת טיוטה').click()), n0 = Object.keys(unzipSync(d0.data)); ok(d0.name.startsWith('טיוטה') && n0.length && !n0.some((x) => /^0[1-4]-/.test(x)), `טיוטה: ${n0.join()}`); await sign(); await shot('make-approved'); const z = await grab(() => btn('הורדת חבילת ZIP').click()), f = Object.keys(unzipSync(z.data));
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
await step('בניין: צומת קורה ישרה לעמוד', async () => {
  await btn('חדש').click(); await idle(); await pg.locator('.gens button').nth(1).click(); await idle(); await tab('מחברים'); await idle(); await btn('קורה לעמוד', false).click(); await pg.locator('.list button').first().click(); await pg.waitForTimeout(300); await part('חוזק'); await pg.getByLabel('גזירה V').fill('60'); await pg.keyboard.press('Enter'); await idle();
});
await step('השוואת חלופות ובחירה', async () => {
  await part('השוואה'); await pg.waitForFunction(() => document.querySelectorAll('.alts li').length > 2 && !document.querySelector('.panel [role=status]'), undefined, { timeout: 90000 }); await shot('compare');
  const n = await pg.locator('.alts li').count(); ok(n > 2, `${n} חלופות`); await pg.locator('.alts li:not(.cur) .btn').first().click(); await idle(); ok(await pg.locator('.alert.bad').count() === 0, 'החלופה תקינה'); await btn('ביטול').click(); await idle();
});
await step('פרט מורכב: תבנית, רכיב, נוסחה וספרייה', async () => {
  await part('פרט'); await pg.locator('.types button', { hasText: 'פלטות אגף ופלטת גוף' }).first().click(); await idle(); await shot('template'); ok(await pg.locator('.alert.bad', { hasText: 'הפרט אינו תקין' }).count() === 0, 'התבנית תקינה');
  await part('רכיבים'); const n = await pg.locator('.list li').count(); ok(n > 1, 'רכיבי התבנית'); await btn('+ צלע').click(); await idle(); ok(await pg.locator('.list li').count() === n + 1, 'צלע נוספה'); await shot('comps');
  const f = pg.getByLabel('אורך הבסיס'); await f.fill('h/2+('); ok(await pg.locator('.fx.bad').count() === 1, 'נוסחה שגויה מסומנת'); await f.fill('60+20'); await pg.keyboard.press('Enter'); await idle(); ok((await pg.locator('.fx', { has: f }).innerText()).includes('80'), 'ערך הנוסחה');
  await part('החלה'); await btn('שמירה בספרייה').click(); await pg.getByLabel('שם המחבר בספרייה').fill('פלטות אגפים עם צלע'); await pg.keyboard.press('Enter'); await idle(); await shot('apply');
  const lib = await pg.evaluate(() => JSON.parse(localStorage.getItem('k27-library'))); ok(lib.length === 1 && lib[0].comps.length === n + 1, 'נשמר במחשב'); await btn('שרטוט הצומת').click(); await pg.waitForSelector('.sheet-p svg'); await shot('joint-sheet'); await btn('סגירה').click();
  await part('פרט'); await btn('חזרה לאוטומטי').click(); await idle(); await pg.getByLabel('מהספרייה').selectOption({ label: 'פלטות אגפים עם צלע' }); await idle(); await part('רכיבים'); ok(await pg.locator('.list li').count() === n + 1, 'הוחל מהספרייה'); await part('פרט'); await btn('חזרה לאוטומטי').click(); await idle();
});
await step('פרט חופשי מאפס', async () => {
  await pg.locator('.types button', { hasText: 'פרט חופשי' }).click(); await idle(); await part('רכיבים'); await btn('+ פלטה').click(); await idle(); await btn('+ ברגים').click(); await idle(); await shot('custom'); ok(await pg.locator('.list li').count() === 2, 'שני רכיבים'); await part('פרט'); await btn('חזרה לאוטומטי').click(); await idle();
});
await step('כל המחוללים נטענים בלי חסימות', async () => { for (let i = 0; i < 9; i++) { await btn('חדש').click(); await idle(); await pg.locator('.gens button').nth(i).click(); await idle(); await pg.waitForTimeout(250); await shot(`gen${i}`); ok(await pg.locator('.top nav .badge').count() === 0, `מחולל ${i}: מידול שקט`); await check('גאומטריה והתנגשויות'); await stateIs('גאומטריה והתנגשויות', 'הושלם'); await tab('מודל'); } });
const file = async (name, o) => { const [c] = await Promise.all([pg.waitForEvent('filechooser'), btn('פתיחה').click()]); await c.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, app: 'construction-2027', ...o })) }); await idle(); await pg.waitForTimeout(300); };
const beam = (id, profile, y, x0 = 0, x1 = 12000) => ({ id, role: 'beam', profile, a: { x: x0, y, z: 3000 }, b: { x: x1, y, z: 3000 } });
await step('חישוב שנכשל: מצב קבוע, אין הפקה, השמירה והשחזור עובדים', async () => {
  await file('broken.k27', { id: 'prj-broken', meta: { name: 'חישוב שנכשל' }, elements: [beam('B', 'IPE300', 0), beam('C', 'HEA300', 6000)], settings: { stockLengths: null } });
  ok(await pg.locator('.stale').count() === 1, 'הודעה קבועה'); await pg.waitForTimeout(8500); ok(await pg.locator('.stale').count() === 1, 'נשארת אחרי שהתראה הייתה נעלמת'); await shot('failed');
  await tab('בדיקה'); ok((await pg.locator('.ph h2').innerText()) === 'החישוב לא הושלם', 'לשונית בדיקה'); await tab('ייצור'); ok(await btn('הורדת חבילת ZIP').count() === 0 || await btn('הורדת חבילת ZIP').isDisabled(), 'ZIP חסום'); await shot('failed-make');
  const s = await grab(() => btn('שמירה').click()); ok(JSON.parse(s.data.toString()).elements.length === 2, 'הקלט נשמר לקובץ');
  await pg.waitForTimeout(800); await pg.reload(); await pg.waitForSelector('.stale'); ok(await pg.locator('.start').count() === 0, 'שוחזר אחרי רענון');
  await btn('חדש').click(); await idle(); await pg.locator('.gens button').first().click(); await idle(); await pg.waitForTimeout(900); await btn('חדש').click(); await idle(); await pg.waitForTimeout(900); await pg.reload(); await pg.waitForSelector('.start');
  await pg.locator('.copies button', { hasText: 'חישוב שנכשל' }).waitFor(); await shot('copies'); await pg.locator('.copies button', { hasText: 'חישוב שנכשל' }).click(); await idle(); ok(await pg.locator('.stale').count() === 1, 'העותק נפתח');
});
await step('שתי קורות על אותו ציר: כל שש ההורדות חסומות', async () => {
  await file('double.k27', { id: 'prj-double', meta: { name: 'כפול' }, elements: [beam('B', 'IPE300', 0), beam('C', 'IPE300', 0, 3000, 9000), { id: 'P', role: 'column', profile: 'HEB200', a: { x: 0, y: 9000, z: 0 }, b: { x: 0, y: 9000, z: 4000 } }] });
  ok(await pg.locator('.stale').count() === 0, 'החישוב הושלם'); ok(await pg.locator('.top nav .badge').count() === 0, 'שקט לפני בדיקה'); await check('גאומטריה והתנגשויות'); ok(await pg.locator('.top nav .badge').count() === 1, 'מונה אחרי בדיקה'); ok(await pg.getByText('חופפים על אותו ציר').count() > 0, 'הבעיה מוסברת'); await shot('double');
  await tab('ייצור'); ok(await btn('הורדת חבילת ZIP').isDisabled(), 'ZIP'); await part('רשימות'); ok(await btn('הורדה לאקסל').isDisabled(), 'אקסל');
  await part('חיתוך'); await btn('סידור על לוחות', false).click(); await pg.waitForSelector('.nest'); ok(await pg.locator('.nest button').first().isDisabled(), 'DXF של לוח'); await shot('double-nest');
  await part('חבילה'); await btn('הרכבה', false).click(); await pg.waitForSelector('.sheet-p svg'); for (const l of ['DXF', 'PDF']) ok(await btn(l).isDisabled(), l); ok(await pg.locator('.sheet-t .btn.main').isDisabled(), 'PDF של סוג'); await shot('double-sheet'); await btn('סגירה').click();
});
await step('התנגשות: אלכסון שעובר דרך גוף קורה, בין נקודות הדגימה הישנות', async () => {
  await file('clash.k27', { id: 'prj-clash', meta: { name: 'התנגשות' }, elements: [beam('B', 'IPE300', 0), { id: 'X', role: 'brace', profile: 'CHS42.4x3', a: { x: 6300, y: -3000, z: 3000 }, b: { x: 6300, y: 3000, z: 3000 } }] });
  await check('גאומטריה והתנגשויות'); ok(await pg.getByText('עובר דרך').count() > 0, 'ההתנגשות מוצגת'); await stateIs('גאומטריה והתנגשויות', 'נכשל'); await shot('clash'); await tab('ייצור'); ok(await btn('הורדת חבילת ZIP').isDisabled() && await btn('הורדת טיוטה').isDisabled(), 'חוסמת ייצור וטיוטה');
});
await step('שינוי מרווח פטות: עריכה על פטה שנעלמה מדווחת וניתנת לביטול', async () => {
  await btn('חדש').click(); await idle(); await pg.locator('.gens button').first().click(); await idle(); const p0 = JSON.parse((await grab(() => btn('שמירה').click())).data.toString()), S = p0.objects[0].id, id = `${S}/PL0.2.0`; await file('ids.k27', { ...p0, id: 'prj-ids', overrides: { [id]: { profile: 'Z250x80x20x2.5' } } });
  await tab('מודל'); await pg.locator('.list button').first().click(); await idle(); const f = pg.getByLabel('מרווח פטות גג'); if (!await f.isVisible().catch(() => false)) await pg.getByText('גג וקירות').first().click(); await f.fill('1.2'); await pg.keyboard.press('Enter'); await idle();
  ok((await pg.locator('.toast').innerText()).includes('הגדרה אחת'), 'הודעה'); await shot('ids'); await pg.locator('.toast button').click(); await idle(); const q = JSON.parse((await grab(() => btn('שמירה').click())).data.toString()); ok(q.objects[0].params.purlinStep === 1500 && !!q.overrides[id], 'ביטול');
});
await step('שש ההורדות במודל תקין', async () => {
  await btn('חדש').click(); await idle(); await pg.locator('.gens button').first().click(); await idle(); await tab('ייצור'); await sign(); const got = [];
  await part('רשימות'); got.push((await grab(() => btn('הורדה לאקסל').click())).name); await part('חיתוך'); await btn('סידור על לוחות', false).click(); await pg.waitForSelector('.nest', { timeout: 60000 }); got.push((await grab(() => pg.locator('.nest button').first().click())).name);
  await part('חבילה'); got.push((await grab(() => btn('הורדת חבילת ZIP').click())).name); await btn('הרכבה', false).click(); await pg.waitForSelector('.sheet-p svg'); for (const l of ['DXF', 'PDF']) got.push((await grab(() => btn(l).click())).name); got.push((await grab(() => pg.locator('.sheet-t .btn.main').click())).name); await btn('סגירה').click(); ok(got.length === 6 && !got.some((x) => x.startsWith('טיוטה')), got.join()); console.log(`  ${got.join(' | ')}`);
});
await step('מסגרת בהתחלה, מומנט הפוך ומקדמי תקן', async () => {
  await file('v1.k27', { id: 'prj-v1', meta: { name: 'גרסה קודמת' }, objects: [{ id: 'S1', gen: 'shed', name: 'סככה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { bays: [6000, 6000] } }], loads: { 'S1/F1.RL0:a': { V: 40, M: 90 } }, overrides: { 'S1/F1.C0': { profile: 'HEB300' } } });
  ok(await pg.getByText('הומר לגרסה הנוכחית').count() === 1, 'הודעת המרה'); const save = async () => JSON.parse((await grab(() => btn('שמירה').click())).data.toString()); let s = await save(); ok(s.schemaVersion === 2 && !!s.basis && !s.settings.code, 'נשמר בגרסה 2');
  await tab('מודל'); await pg.getByRole('button', { name: /^סככה/ }).first().click(); await btn('הוספה בהתחלה').click(); await idle(); await shot('frame-first'); s = await save(); ok(s.objects[0].params.bays.length === 3 && s.objects[0].origin.y === -6000 && s.objects[0].axes.bays.ids.join() === '3,0,1,2', 'מסגרת חדשה לפני הראשונה'); ok(!!s.overrides['S1/F1.C0'], 'השינוי נשאר');
  await tab('מחברים'); await btn('קורה לעמוד', false).click(); await pg.locator('.list button').first().click(); await idle(); await part('חוזק'); ok(await pg.getByLabel('מומנט הפוך').count() === 1, 'שדה מומנט הפוך'); await pg.getByLabel('גזירה V').fill('40'); await pg.getByLabel('מומנט M, כיוון רגיל').fill('60'); await pg.getByLabel('מומנט הפוך').fill('70'); await pg.keyboard.press('Enter'); await idle(); ok(await pg.locator('.rep td', { hasText: 'קבוצות שורות ברגים, מומנט הפוך' }).count() === 1, 'הכיוון ההפוך נבדק'); await shot('reverse');
  const M2 = pg.getByLabel('γM2, ברגים וריתוך', { exact: true }), src = pg.getByLabel('γM2, ברגים וריתוך: מקור או נימוק'); await basis('חומרים ומקדמי ביטחון'); await M2.fill('1.35'); await pg.keyboard.press('Enter'); await idle(); ok(await pg.getByText('בלי לציין מקור').count() > 0, 'מקור נדרש'); await shot('code'); await src.fill('דוגמה'); await pg.keyboard.press('Enter'); await idle(); ok(await pg.getByText('בלי לציין מקור').count() === 0, 'מקור נרשם');
  await pg.getByRole('button', { name: /^מה שונה/ }).click(); ok(await pg.locator('.brow:not(.head)').count() === 1, 'סינון שינויים'); await pg.getByRole('button', { name: /^מה חסר/ }).click(); await shot('basis-gaps'); ok(await pg.locator('.brow:not(.head)').count() > 5, 'סינון חסרים'); await pg.getByRole('button', { name: /^יומן שינויים/ }).click(); await shot('basis-log'); ok(await pg.locator('.basis tbody tr').count() === 1, 'השינוי נרשם');
  for (const [k, n] of [['מה חל על המבנה', 'applies'], ['עומסים באתר', 'actions'], ['רוח ושלג', 'wind'], ['תקנים ומסמכים', 'standards'], ['בקרת החישוב', 'engine'], ['גבולות שקיעה והיסט', 'service']]) { await group(k); await shot(`basis-${n}`); }
  await group('גבולות שקיעה והיסט'); await pg.locator('.brow', { hasText: 'היסט ראש עמוד' }).locator('.ctl input').fill('200'); await pg.keyboard.press('Enter'); await idle(); await group('חומרים ומקדמי ביטחון'); await pg.locator('.brow', { has: M2 }).getByRole('button', { name: /חזרה לערך/ }).click(); await idle(); await btn('סגירה').click(); s = await save(); ok(!s.basis.set.M2 && s.basis.set.driftLimit.value === 200 && s.basis.log.length === 3, 'חזרה לברירת המחדל נרשמת'); await tab('בדיקה'); await stateIs('הגדרות הנדסיות', 'חלקי'); await shot('basis-check');
});
/** הסככה החלשה שעליה נבנו הבדיקות של כשל. ברירת המחדל של התוכנה עומדת */
const weak = () => file('weak.k27', { id: 'prj-weak', meta: { name: 'סככה חלשה' }, objects: [{ id: 'S1', gen: 'shed', name: 'סככה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { span: 18000, bays: [6000, 6000, 6000, 6000], column: 'HEA240', rafter: 'IPE330', purlin: 'Z200x80x20x2', girt: 'C150x50x20x2', post: 'IPE240', flyP: 'L50x5', fly: 0, hang: false, girtTop: false } }] });
await step('בסיס עמוד: עיגון בבטון, מידות יסוד וחיזוק', async () => {
  await btn('חדש').click(); await idle(); await pg.locator('.gens button').first().click(); await idle(); await tab('מחברים'); await idle(); await btn('בסיס עמוד', false).click(); await pg.waitForTimeout(200); await pg.locator('.list button').first().click(); await idle(); await pg.waitForTimeout(500); await shot('anchor-base');
  await part('חוזק'); for (const [l, v] of [['לחיצה C', '0'], ['גזירה V', '55'], ['עקירה T', '80']]) { await pg.getByLabel(l).fill(v); await pg.keyboard.press('Enter'); await idle(); } ok(await pg.getByText('בטון: עקירת חרוט').count() > 0, 'חרוט'); ok(await pg.getByText('כלונס: עקירה').count() > 0, 'הכלונס נבדק לפי המידות שבהגדרות'); await pg.getByText('בטון: עקירת חרוט').first().scrollIntoViewIfNeeded(); await shot('anchor-rows');
  await part('פרט'); for (const [l, v] of [[/^יסוד: אורך/, '1000'], [/^יסוד: רוחב/, '800'], [/^יסוד: גובה/, '700']]) { const f = pg.getByRole('textbox', { name: l }); await f.scrollIntoViewIfNeeded(); await f.fill(v); await pg.keyboard.press('Enter'); await idle(); } await shot('anchor-dims');
  await part('חוזק'); ok(await pg.locator('.verdict.fail').count() === 1, 'שפת הבטון נכשלת'); await pg.getByText('בטון: שבירת השפה').first().scrollIntoViewIfNeeded(); await shot('anchor-edge');
});
await step('מוטות תלייה לפטות הקיר: מודל, מחבר ואוזן', async () => {
  await btn('חדש').click(); await idle(); await pg.locator('.gens button').first().click(); await idle(); await pg.locator('.panel').getByText('ייצוב', { exact: true }).click(); await pg.getByText('מוטות תלייה לפטות הקיר').scrollIntoViewIfNeeded(); await shot('hang-param');
  await tab('בדיקה'); await idle(); ok(await pg.getByText('חוסם ייצור').count() === 0, 'ברירת המחדל בלי בעיות גאומטריה'); await tab('מודל'); await pg.locator('.bar.view button', { hasText: 'צד' }).click(); await pg.waitForTimeout(400); await shot('hang-side'); await pg.locator('.bar.view button', { hasText: 'חזית' }).click(); await pg.waitForTimeout(400); await shot('hang-gable');
  await tab('מחברים'); await idle(); await btn('מוט תלייה לפטות', false).click(); await pg.waitForTimeout(200); for (const [t, n] of [['בורג לאגף', 'hang-bolt'], ['אוזן', 'hang-lug']]) { await pg.locator('.list button', { hasText: t }).first().click(); await idle(); await pg.waitForTimeout(600); ok(await pg.locator('.alert.bad').count() === 0, 'בלי התנגשות'); await shot(n); await pg.getByText('כל המחברים').click(); await idle(); await btn('מוט תלייה לפטות', false).click(); await pg.waitForTimeout(200); }
});
await step('מוט תמיכה לאגף הפנימי: פרמטר, מודל, מחבר ורשימה', async () => {
  await weak(); await tab('מודל'); await pg.locator('.ph.back > button').click().catch(() => {}); const n = await count(); await pg.getByRole('button', { name: /^סככה/ }).first().click(); ok(await pg.getByLabel('זוויתן התמיכה').count() === 0, 'השדה מופיע רק כשיש מוטות');
  await pg.locator('.panel').getByText('ייצוב', { exact: true }).click(); const f = pg.getByRole('textbox', { name: /^תמיכה לאגף הפנימי בקורת הגג/ }); await f.scrollIntoViewIfNeeded(); await f.fill('2'); await pg.keyboard.press('Enter'); await idle(); await shot('fly-param'); ok(await pg.getByText('זוויתן התמיכה').count() > 0, 'בחירת זוויתן'); await pg.locator('.ph.back > button').click(); ok(await count() === n + 26, `26 מוטות, התקבלו ${await count() - n}`);
  await tab('מחברים'); await idle(); await btn('מוט תמיכה לאגף', false).click(); await pg.waitForTimeout(200); await pg.locator('.list button', { hasText: 'אוזן' }).first().click(); await idle(); await pg.waitForTimeout(600); await shot('fly-lug'); await pg.locator('.bar.view button', { hasText: 'חזית' }).click(); await pg.waitForTimeout(300); await shot('fly-front'); ok(await pg.locator('.alert.bad').count() === 0, 'בלי התנגשות');
});
// אנליזה: דורש python עם engine/requirements.txt. נתיב אחר: K27_PY
const py = process.env.K27_PY ?? ['engine/.venv/bin/python', 'engine/.venv/Scripts/python.exe'].find(existsSync);
if (!py) console.log('- אנליזה: דולג, אין סביבת python ב-engine/.venv');
else await step('אנליזה: הרצה, קליטה, התיישנות וסירוב', async () => {
  const save = async () => JSON.parse((await grab(() => btn('שמירה').click())).data.toString()), srv = spawn(py, ['engine/server.py', '--no-browser', '--port', '0'], { env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONUTF8: '1' } });
  try {
    await weak(); await tab('אנליזה'); await idle(); ok(await pg.getByText('מנוע החישוב אינו פועל').count() === 1, 'הסבר כשאין שירות'); await shot('analysis-off');
    const at = await new Promise((res, rej) => { let t = ''; srv.stdout.on('data', (d) => { t += d; const m = t.match(/http:\/\/127[^\s]+/); if (m) res(m[0]); }); srv.on('exit', () => rej(new Error('השירות לא עלה'))); setTimeout(() => rej(new Error('השירות לא עלה בזמן')), 60000); });
    await pg.goto(at); await pg.waitForSelector('.start'); await weak(); await tab('אנליזה'); await idle(); await shot('analysis');
    const go = btn('הרצת אנליזה'); await go.click(); await btn('הפסקה').waitFor(); await pg.waitForFunction(() => document.querySelector('.run')?.textContent.includes('צירוף 3'), undefined, { timeout: 60000 }); await shot('analysis-run'); await btn('הפסקה').click(); await go.waitFor(); ok((await save()).forces === null, 'הפסקה אינה קולטת');
    await tab('בדיקה'); await stateIs('אנליזה, סדר ראשון ושני', 'טרם נבדק'); await pg.getByLabel('לבדוק: אנליזה, סדר ראשון ושני').uncheck(); ok(await pg.getByText('ירוץ גם: אנליזה').count() === 1, 'התלות מוצגת'); await pg.getByRole('button', { name: /^הפעלת / }).click(); await pg.waitForFunction(() => document.querySelector('.run')?.textContent.includes('צירוף 3'), undefined, { timeout: 60000 }); await shot('check-run'); await pg.getByText('בעיות חוסמות ייצור').waitFor({ timeout: 600000 }); await idle(); await stateIs('שקיעות והיסטים', 'נכשל'); await stateIs('מחברים', 'נכשל'); await stateIs('חוזק ויציבות אלמנטים', 'נכשל'); await stateIs('פטות דקות דופן, EN 1993-1-3', 'נכשל'); await shot('check-done'); await row('פטות דקות דופן, EN 1993-1-3').scrollIntoViewIfNeeded(); await shot('thin-row'); await pg.getByRole('button', { name: /^פטת גג Z200x80x20x2: ניצול/ }).first().click(); await idle(); ok(await pg.getByText('ניצול מרבי').count() === 1 && await pg.getByText(/לפי פח שעוד לא אושר מול היצרן/).count() === 1, 'חלונית פטה אומרת על איזה פח היא נשענת'); await pg.getByText('ניצול מרבי').scrollIntoViewIfNeeded(); await shot('thin-member'); await basis('פטות וחיפוי'); for (const [l, v] of [['גג: קשיחות גזירה של החיפוי', '10000'], ['גג: קשיחות סיבוב של החיפוי', '650']]) { await pg.getByLabel(l).first().fill(v); await pg.keyboard.press('Enter'); } await idle(); await shot('basis-thin'); await btn('סגירה').click(); await tab('בדיקה'); await stateIs('פטות דקות דופן, EN 1993-1-3', 'לא עדכני'); await stateIs('חוזק ויציבות אלמנטים', 'נכשל'); await check('פטות דקות דופן, EN 1993-1-3'); await pg.getByRole('button', { name: /^פטת גג Z200x80x20x2: ניצול/ }).first().click(); await idle(); ok(await pg.getByText('קריסת האגף החופשי').count() >= 1, 'האגף החופשי נבדק אחרי שנמסרו הנתונים'); await pg.getByText('ניצול מרבי').scrollIntoViewIfNeeded(); await shot('thin-free'); while ((await save()).basis.log.length) { await btn('ביטול').click(); await idle(); } await check('פטות דקות דופן, EN 1993-1-3'); await stateIs('פטות דקות דופן, EN 1993-1-3', 'נכשל'); await pg.getByRole('button', { name: /^קורת גג IPE330: ניצול/ }).first().click(); await idle(); ok(await pg.getByText('ניצול מרבי').count() === 1, 'חלונית חוזק'); await pg.getByText('ניצול מרבי').scrollIntoViewIfNeeded(); await shot('member'); const LT = pg.getByLabel('מרחק בין תמיכות צידיות'); await pg.getByLabel('על מה נשענים האורכים').fill('מוט תמיכה לאגף הפנימי'); await LT.fill('3'); await pg.keyboard.press('Enter'); await idle(); await pg.waitForTimeout(400); ok(await pg.getByText('אורכי קריסה לפי המתכנן: מוט תמיכה לאגף הפנימי').count() === 1, 'אורך מתכנן בתוקף, והבדיקה נשארת מעודכנת'); await shot('member-lt'); await btn('ביטול').click(); await idle(); await tab('אנליזה'); await pg.getByText('צירופים הושלמו').waitFor({ timeout: 240000 }); await idle(); await shot('analysis-done'); await pg.locator('summary', { hasText: 'כל הצירופים' }).scrollIntoViewIfNeeded(); await shot('analysis-results'); await check('מחברים', 'שקיעות והיסטים'); await stateIs('מחברים', 'נכשל'); await stateIs('אנליזה, סדר ראשון ושני', 'הושלם'); await shot('analysis-check'); if (process.env.SHOTS) console.log('  ' + (await pg.locator('.issues li p, .issues li button').allInnerTexts()).filter((x) => x.includes('ניצול')).join('\n  ')); await tab('אנליזה');
    for (const [k, t, n] of [[/^קורת גג IPE330.*שקיעה L/, 'יחסית לקו שבין התמיכות', 'rafter'], [/היסט ראש עמוד H/, 'היסט הראש יחסית לבסיס', 'column'], [/^פטת קיר.*שקיעה L/, 'השקול בשני הצירים', 'girt']]) { await tab('בדיקה'); await pg.getByRole('button', { name: k }).first().click(); await idle(); const q = pg.getByText(t).first(); ok(await q.count() === 1, `חלונית שקיעה: ${n}`); await q.scrollIntoViewIfNeeded(); await shot(`sag-${n}`); if (n === 'column') ok(await pg.locator('.verdict.fail', { hasText: 'היסט הראש' }).count() === 1, 'הכותרת אומרת מה חורג'); }
    await tab('בדיקה'); await row('שקיעות והיסטים').evaluate((e) => { const d = e.querySelector('details'); if (d) d.open = true; e.scrollIntoView(); }); await shot('sag-check');
    await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300); await shot('sag-narrow'); await pg.setViewportSize({ width: 1500, height: 900 }); await idle(); await tab('אנליזה');
    let s = await save(); const j = s.forces.joints; ok(s.forces.report.status === 'ok' && Object.keys(j).length > 100, 'כוחות בקובץ'); const forces = s.forces;
    ok(await pg.getByText('המחברים מול הכוחות').count() === 1, 'סיכום מחברים'); await tab('מחברים'); await btn('קורה לעמוד', false).click(); await pg.locator('.list button').first().click(); await idle(); await part('חוזק'); ok(await pg.getByText('צירופים מהאנליזה').count() === 1, 'הצומת נבדק מול האנליזה'); await shot('analysis-joint');
    await tab('אנליזה'); await basis('עומסים באתר'); await pg.getByLabel('מהירות רוח בסיסית', { exact: true }).fill('33'); await pg.keyboard.press('Enter'); await idle(); await btn('סגירה').click(); ok(await pg.getByText('המודל או העומסים השתנו').count() === 1, 'התיישנות לפי עומסים'); await tab('בדיקה'); ok(await pg.getByText('העומסים השתנו אחרי האנליזה').count() === 1, 'חוסם ייצור'); await tab('אנליזה');
    const put = async (o) => { const [c] = await Promise.all([pg.waitForEvent('filechooser'), btn('קליטת קובץ כוחות').click()]); await c.setFiles({ name: 'f.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) }); await idle(); };
    const out = { format: 'k27-forces/1', units: { force: 'kN', moment: 'kNm' }, engine: { name: 'x', version: '1' }, modelKey: forces.modelKey, loadsKey: forces.loadsKey, ends: Object.entries(j).flatMap(([joint, l]) => l.map((e) => ({ joint, ...e }))) };
    await put(out); ok(await pg.getByText('הכוחות חושבו לעומסים אחרים').count() === 1, 'עומסים אחרים נדחים');
    await put({ ...out, ends: [], report: { ...forces.report, status: 'mismatch', reasons: ['בדיקה'], combos: [{ ...forces.report.combos[0], ok: false, why: 'פער' }] } }); ok(await pg.getByText('פער בין שני המנועים').count() === 1, 'הרצה כושלת מוצגת ואינה נקלטת'); await shot('analysis-bad');
    await btn('ביטול').click(); await idle(); const one = Object.keys(j)[0]; await put({ ...out, inputKey: forces.inputKey, report: forces.report, ends: out.ends.filter((e) => e.joint === one) }); ok(await pg.locator('.alert b', { hasText: 'תוצאה חלקית, לטיוטה בלבד' }).count() === 1, `קובץ חלקי מסומן כטיוטה: ${await pg.locator('.alert').allInnerTexts()}`); await shot('analysis-partial'); await tab('ייצור'); ok(await btn('הורדת חבילת ZIP').isDisabled(), 'תוצאה חלקית חוסמת ייצור'); await tab('אנליזה');
    await btn('ביטול').click(); await idle(); s = await save(); ok(!s.basis.set.vb && s.basis.log.length === 0 && !!s.forces, 'ביטול מחזיר את העומסים'); await tab('בדיקה'); ok(await pg.getByText('העומסים השתנו אחרי האנליזה').count() === 0, 'הכוחות תקפים שוב');
  } finally { srv.removeAllListeners('exit'); srv.kill(); }
  await pg.goto(url); await pg.waitForTimeout(500);
});
if (py) await step('ברירת המחדל עם נתוני הפרויקט: בסיס פרקי, כלונסאות, חיזוק מרוכז', async () => {
  const srv = spawn(py, ['engine/server.py', '--no-browser', '--port', '0'], { env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONUTF8: '1' } });
  try {
    const at = await new Promise((res, rej) => { let t = ''; srv.stdout.on('data', (d) => { t += d; const m = t.match(/http:\/\/127[^\s]+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error('השירות לא עלה בזמן')), 60000); });
    await pg.goto(at); await pg.waitForTimeout(600); await btn('חדש').click(); await idle(); await pg.locator('.gens button').first().click(); await idle(); await tab('בדיקה'); await idle(); await pg.getByRole('button', { name: /^הפעלת / }).click(); await pg.getByText('בעיות חוסמות ייצור').waitFor({ timeout: 600000 }); await idle();
    await stateIs('חוזק ויציבות אלמנטים', 'חלקי'); await stateIs('פטות דקות דופן, EN 1993-1-3', 'חלקי'); await stateIs('שקיעות והיסטים', 'חלקי'); await stateIs('מחברים', 'נכשל'); await shot('default-before');
    await tab('מחברים'); await btn('בסיס עמוד', false).click(); await pg.locator('.list button').first().click(); await idle(); await part('חוזק'); ok(await pg.getByText('כלונס: עקירה').count() > 0, 'הכלונס נבדק'); await shot('base-small');
    await part('פרט'); await shot('base-pin'); await part('חוזק'); await basis('יסודות וקרקע'); await shot('ground'); ok(await pg.locator('.brow', { hasText: 'מאמץ מגע מותר' }).count() === 0, 'ערכי יסוד בודד מוסתרים בכלונס'); await btn('סגירה').click(); await idle();
    await btn('כלונס שעומד').click(); await pg.getByText('הכלונס שבהגדרות עומד').waitFor({ timeout: 20000 }); await shot('base-sized');
    await tab('בדיקה'); await idle(); await pg.getByRole('button', { name: /^חיזוק אוטומטי של/ }).click(); await pg.getByText(/מחברים חוזקו/).first().waitFor({ timeout: 1500000 }); await idle(); await pg.waitForTimeout(800);
    await stateIs('מחברים', 'חלקי'); await stateIs('פטות דקות דופן, EN 1993-1-3', 'חלקי'); ok(await pg.getByText('חוסם ייצור').count() === 0, 'אין בעיות חוסמות'); await shot('default-after');
  } finally { srv.kill(); }
  await pg.goto(url); await pg.waitForTimeout(500);
});
if (py) await step('סככה פתוחה: חסר φ, קביעה והרצה', async () => {
  const srv = spawn(py, ['engine/server.py', '--no-browser', '--port', '0'], { env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONUTF8: '1' } });
  try {
    const at = await new Promise((res, rej) => { let t = ''; srv.stdout.on('data', (d) => { t += d; const m = t.match(/http:\/\/127[^\s]+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error('השירות לא עלה בזמן')), 60000); }), off = { on: false };
    await pg.goto(at); await pg.waitForTimeout(600); await file('open.k27', { id: 'prj-open', meta: { name: 'סככה פתוחה' }, objects: [{ id: 'S1', gen: 'shed', name: 'סככה פתוחה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: { girts: false, gable: false } }], surfaces: { 'S1/wall.L': off, 'S1/wall.R': off, 'S1/wall.F': off, 'S1/wall.B': off } });
    await tab('אנליזה'); await idle(); ok(await pg.locator('.alert.bad', { hasText: 'חסימה מתחת לגג פתוח' }).count() === 1, 'חסר φ, עם הסבר'); ok(await btn('הרצת אנליזה').isDisabled(), 'אין הרצה בלי φ'); await shot('open-missing');
    await basis('רוח ושלג'); await shot('open-basis'); await pg.locator('.brow', { hasText: 'חסימה מתחת לגג פתוח' }).locator('.ctl input').fill('0'); await pg.keyboard.press('Enter'); await idle(); await btn('סגירה').click(); await idle(); ok(await pg.locator('.alert.bad').count() === 0, 'אפשר להריץ'); await btn('הרצת אנליזה').click(); await pg.getByText(/\d+ צירופים הושלמו/).waitFor({ timeout: 240000 }); await idle(); await shot('open-done'); await pg.locator('summary', { hasText: 'כל הצירופים' }).click(); await pg.getByText('לפטות בלבד').first().scrollIntoViewIfNeeded(); await shot('open-combos');
  } finally { srv.kill(); }
  await pg.goto(url); await pg.waitForTimeout(500);
});
await step('הגדרות, עזרה וערכה כהה', async () => { await btn('הגדרות').click(); await pg.getByLabel('שם המפעל').fill('מפעל לדוגמה'); await pg.keyboard.press('Enter'); await shot('settings'); await pg.getByLabel('ערכת צבעים').selectOption('dark'); await btn('סגירה').click(); await pg.waitForTimeout(400); await shot('dark'); await btn('?').click(); await pg.waitForTimeout(150); await shot('help'); await btn('סגירה').click(); });
await step('טלפון: צפייה בלבד', async () => { const m = await browser.newContext({ ...devices['iPhone 13'] }), q = await m.newPage(); q.on('pageerror', (e) => errors.push(e.message)); await q.goto(url); await q.waitForTimeout(700); ok(await q.getByText('צפייה בפרויקט').count() === 1, 'מסך פתיחה'); ok(await q.locator('.panel').count() === 0, 'אין עריכה'); if (process.env.SHOTS) await q.screenshot({ path: join(process.env.SHOTS, 'phone.png') }); await m.close(); });
await browser.close(); console.log(`${done} שלבים עברו`);
