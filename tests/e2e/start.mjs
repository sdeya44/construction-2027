/** מידות מומלצות להתחלה וסימון מחוץ לטווח, בדפדפן, בלי שירות אנליזה. דורש dist-single. SHOTS=<תיקייה> */
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright'), errors = [], b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 }); pg.setDefaultTimeout(20000); pg.on('pageerror', (e) => errors.push(e.message));
const ok = (c, t) => { if (!c) throw new Error(`נכשל: ${t}`); console.log(`✓ ${t}`); }, idle = async () => { await pg.waitForTimeout(300); await pg.waitForFunction(() => !document.querySelector('.busy'), null, { timeout: 60000 }); }, shot = async (n) => { if (process.env.SHOTS) await pg.screenshot({ path: join(process.env.SHOTS, `${n}.png`) }); };
const put = async (label, v) => { const i = pg.getByLabel(label, { exact: true }).first(); await i.fill(v); await i.press('Enter'); await idle(); }, card = (k) => pg.locator(`[data-start="${k}"]`).first();
try {
  await pg.goto(pathToFileURL(resolve('dist-single/index.html')).href); await pg.waitForSelector('.start'); await pg.locator('.gens button', { hasText: 'סככה / האנגר' }).first().click(); await idle();
  ok(await card('table').isVisible(), 'סככה חדשה: מוצגות מידות להתחלה'); await put('מפתח', '24'); await put('גובה בציר העמוד (פני קורה)', '8'); await shot('start-table'); await card('table').locator('summary').click(); const t = await card('table').innerText();
  ok(/IPE450 → IPE600/.test(t) && /0.6 → 0.8/.test(t), 'מפתח 24 וגובה 8: קורת גג IPE600 ופח 0.8'); await card('table').getByRole('button', { name: 'החלת המידות' }).click(); await idle(); ok(!(await pg.locator('[data-start]').count()), 'אחרי ההחלה אין מה להציע'); await shot('start-applied');
  await pg.keyboard.press('Control+z'); await idle(); ok(await card('table').isVisible(), 'ביטול אחד מחזיר הכול');
  const sk = pg.getByLabel('עריכה בשרטוט, רוחב'); await sk.fill('18'); await sk.press('Enter'); await idle(); ok((await pg.getByLabel('מפתח', { exact: true }).first().inputValue()) === '18', 'מידה בשרטוט משנה את המבנה'); await sk.fill('500'); await sk.press('Enter'); await idle(); ok((await sk.inputValue()) === '18', 'ערך מחוץ לתחום נדחה');
  await put('מפתח', '30'); ok(await card('outside').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight - 120; }), 'האזהרה נראית בזמן שמשנים מפתח'); const u = await card('outside').innerText(); await shot('start-outside'); ok(/לא נתמך עדיין/.test(u) && /מפתח 30/.test(u) && !(await pg.locator('[data-start="table"]').count()), 'מפתח 30: לא נתמך עדיין, בלי הצעה');
  ok(!errors.length, 'בלי שגיאות בדפדפן');
} catch (e) { await shot('start-failed'); console.error(e.message, errors); process.exitCode = 1; }
await b.close();
