/**
 * סדר העבודה המודרך עם שירות האנליזה: פתיחת סככה עם פרופילים לא מתאימים, הצעד הבא, הצעת פרופילים והחלה.
 * דורש את סביבת engine ו-dist-single. PY=<python>, SHOTS=<תיקייה>.
 */
import { tab as goTab } from './shell.mjs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright'), py = process.env.PY ?? 'engine/.venv/bin/python', errors = [];
const srv = spawn(py, ['engine/server.py', '--no-browser', '--port', '0'], { env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONUTF8: '1' } });
const at = await new Promise((res, rej) => { let t = ''; srv.stdout.on('data', (d) => { t += d; const m = t.match(/http:\/\/127[^\s]+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error('השירות לא עלה בזמן')), 60000); });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await browser.newPage({ viewport: { width: 1500, height: 900 } }); pg.setDefaultTimeout(20000);
pg.on('pageerror', (e) => errors.push(e.message)); await pg.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
const ok = (c, t) => { if (!c) throw new Error(`נכשל: ${t}`); console.log(`✓ ${t}`); }, idle = async () => { await pg.waitForTimeout(300); await pg.waitForFunction(() => !document.querySelector('.busy'), null, { timeout: 60000 }); };
const next = async () => (await pg.locator('.next').innerText()).replace(/\n/g, ' '), tab = async (t) => { await goTab(pg, t); await idle(); }, shot = async (n) => { if (process.env.SHOTS) await pg.screenshot({ path: join(process.env.SHOTS, `${n}.png`) }); };
try {
  await pg.goto(at); await pg.waitForSelector('.start'); const [c] = await Promise.all([pg.waitForEvent('filechooser'), pg.getByRole('button', { name: 'פתיחה', exact: true }).first().click()]); await c.setFiles('tests/fixtures/shed5.json'); await idle();
  ok(/הצעד הבא/.test(await next()), `נאמר מה הצעד הבא: ${await next()}`);
  await tab('אנליזה'); await pg.getByRole('button', { name: 'הרצת אנליזה', exact: true }).click(); await pg.getByText(/\d+ צירופים הושלמו/).waitFor({ timeout: 120000 }); await idle(); ok(true, 'האנליזה רצה');
  // תוצאות על המודל: מקרא, מהלכים, ולחיצה על קבוצה
  const dock = pg.locator('.rdock'), sum = async () => (await dock.locator('.rkey li b').allInnerTexts()).reduce((a, x) => a + Number(x), 0); await dock.waitFor(); ok((await sum()) > 0, `מפת ניצול: ${await sum()} אלמנטים ומחברים במקרא`);
  await dock.getByRole('button', { name: 'מומנט', exact: true }).click(); await pg.waitForFunction(() => [...document.querySelectorAll('.rlabels span')].some((e) => !e.hidden && /kNm/.test(e.textContent))); ok(true, 'מהלך מומנטים עם ערכי קיצון'); await shot('guided-moment'); await dock.getByRole('button', { name: 'ניצול', exact: true }).click();
  await pg.locator('.gov27 button').first().click(); ok(/נבחר/.test(await pg.locator('body').innerText()) && (await pg.locator('.gov27 button').first().getAttribute('aria-pressed')) === 'true', 'לחיצה על קבוצה מסמנת אותה'); await shot('guided-group'); await pg.locator('.gov27 button').first().click();
  // הקובץ כבר מכיל תוצאות, ולכן ההצעה וההחלה באות בזמן שההרצה עוד פעילה

  await pg.getByRole('button', { name: 'הצעת פרופילים', exact: true }).click(); await pg.waitForSelector('.sz', { timeout: 200000 }); await shot('guided-sizes'); const before = (await pg.locator('.sz').innerText()).replace(/\n/g, ' '); ok(/HEA|IPE/.test(before), `הצעה: ${before.slice(0, 260)}`);
  await pg.getByRole('button', { name: 'החלה והרצת אנליזה' }).click(); await pg.waitForFunction(() => /הפרופילים הוחלו|אחרי \d סבבים|נשארו אלמנטים|לא הושלמה/.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 240000 }); const t = await pg.locator('.toast').innerText(); ok(/עומדים במה שנבדק/.test(t), t); await idle(); await shot('guided-after');
  ok(!errors.length, 'בלי שגיאות בדפדפן');
} catch (e) { await shot('guided-failed'); console.error(e.message, errors); process.exitCode = 1; }
await browser.close(); srv.kill();
