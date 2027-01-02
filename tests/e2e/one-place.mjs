/** מקום אחד לעריכה, חלון תלת-ממד אחיד בכל הסביבות ומונה בעיות אחד. דורש dist-single. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright'), errors = [];
const browser = await chromium.launch({ ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await browser.newPage({ viewport: { width: 1920, height: 1000 } }); pg.setDefaultTimeout(9000); pg.on('pageerror', (e) => errors.push(e.message)); await pg.addInitScript(() => { delete window.showOpenFilePicker; });
const ok = (c, t) => { if (!c) throw new Error(`נכשל: ${t}`); console.log(`✓ ${t}`); }, shot = async (n) => { if (process.env.SHOTS) await pg.screenshot({ path: join(process.env.SHOTS, `${n}.png`) }); };
const idle = async () => { await pg.waitForTimeout(300); await pg.waitForFunction(() => !document.querySelector('.busy')); }, env = async (n) => { await pg.locator('.top nav button', { hasText: n }).click(); await idle(); };
/** הטקסט והמקום של כל מידה על המודל */
const dims = () => pg.locator('.marks18 .num18').evaluateAll((l) => l.filter((e) => e.offsetParent).map((e) => `${e.textContent}@${e.style.transform}`).sort().join('|'));
const tool = (n) => pg.locator('.etools').getByRole('button', { name: n }), side = '.side .inspect23';
try {
  await pg.goto(pathToFileURL('dist-single/index.html').href); await pg.waitForSelector('.start');
  const [c] = await Promise.all([pg.waitForEvent('filechooser'), pg.getByRole('button', { name: 'פתיחה', exact: true }).first().click()]); await c.setFiles('examples/structure-restore-demo.k27'); await idle(); await pg.waitForTimeout(1200);
  const share = await pg.locator('.vp canvas').evaluate((e) => { const r = e.getBoundingClientRect(); return r.width * r.height / innerWidth / innerHeight; }); // A70.3: סרגל עם שמות וקבוצות עולה 28 פיקסלים. מי שצריך את כל הגובה מצמצם אותו לשורה אחת
  ok(share >= 0.68, `המודל תופס ${Math.round(share * 100)}% מהמסך ב-1920`);

  const base = await dims(); ok(base.split('|').length >= 3, `מידות על המודל: ${base.split('|').length}`);
  for (const n of ['מחברים', 'הנדסה', 'ייצור', 'מודל']) { await env(n); ok(await dims() === base, `אותן מידות באותו מקום: ${n}`); ok(await pg.locator('.cube22').isVisible() && await pg.locator('.quad19').isVisible() && await pg.locator('.bar.view [data-icon=layers]').isVisible(), `קובייה, מבטים ושכבות: ${n}`); }

  // בחירה מתוך העץ, ואז כל העריכה בחלונית
  await pg.getByRole('button', { name: 'הצגת העץ' }).click(); await pg.locator('.nav-seg').getByText('לפי חתך', { exact: true }).click(); await pg.locator('.treebar .ngroup').first().click(); await idle(); ok(await tool('הזזה, העתקה וסיבוב').isVisible() && await tool('אורך').count() === 0, 'בחירה מרובה: רק הכלים שמתאימים לה'); await pg.getByRole('button', { name: 'צמצום העץ' }).click();
  await pg.keyboard.press('Escape'); await idle(); const at = await pg.locator('.vp canvas').first().boundingBox(); let hit; for (let y = 0.35; y < 0.75 && !hit; y += 0.05) for (let x = 0.3; x < 0.75; x += 0.05) { await pg.mouse.click(at.x + at.width * x, at.y + at.height * y); await pg.waitForTimeout(120); if (/^קורת גג/.test(await pg.locator('.panel .ph h2').first().innerText())) { hit = [at.x + at.width * x, at.y + at.height * y]; break; } } ok(hit, 'נבחרה קורת גג'); await idle();
  for (const n of ['הזזה, העתקה וסיבוב', 'אורך', /^צמתים/]) { await tool(n).click(); await idle(); ok(await pg.locator(side).count() === 1 && await pg.locator('.stage .inspect23').count() === 0, `בחלונית ולא על המודל: ${n}`); await tool(n).click(); ok(await pg.locator(side).count() === 0, `נסגר: ${n}`); }
  // החלונית: לשונית אחת מוצגת בכל פעם, והיא נשמרת במעבר בין אלמנטים
  const stage = pg.locator('.stage28');
  ok(await stage.locator('canvas').count() === 1 && await pg.locator('.tools28').evaluate((e) => e.scrollWidth <= e.clientWidth), 'האלמנט בתלת-ממד, וכל הפעולות נכנסות בשורה'); ok(await stage.locator('.spot28').count() > 0 && /^\d+$/.test(await stage.locator('.len28').innerText()), 'נקודות חיבור ואורך על הציור');
  { const at = async () => (await stage.locator('.spot28').evaluateAll((l) => l.map((e) => e.style.left + e.style.top))).join(), before = await at(); await stage.focus(); await pg.keyboard.press('ArrowLeft'); ok(await at() !== before, 'חיצים מסובבים את האלמנט'); const a = await at(), b = await stage.boundingBox(); await pg.mouse.move(b.x + 20, b.y + b.height - 30); await pg.mouse.down(); await pg.mouse.move(b.x + 90, b.y + b.height - 50, { steps: 4 }); await pg.mouse.up(); ok(await at() !== a, 'גרירה מסובבת את האלמנט'); }
  for (const n of ['חוזק', 'חיבורים', 'מיקום', 'חתך']) { await pg.getByRole('tab', { name: new RegExp(`^${n}`) }).click(); ok(await pg.locator('.tabs28 [aria-selected=true]').count() === 1 && await pg.locator('.panel').evaluate((e) => e.scrollWidth <= e.clientWidth), `לשונית ${n}, בלי גלישה`); }
  ok(await pg.locator('.cut28').getByRole('group', { name: 'סיבוב החתך' }).getByRole('button').count() === 4, 'ארבעה סיבובים כציורים');
  ok(await pg.locator('.side').getByText('מידות המבנה באלמנט הזה').isVisible(), 'מידות המבנה בחלונית'); await shot('one-place');
  await pg.mouse.click(...hit, { button: 'right' }); const menu = await pg.locator('.menu [role=menuitem]').count(); ok(menu >= 6 && menu <= 8, `לחיצה ימנית: ${menu} פעולות`); await pg.keyboard.press('Escape');
  // חלונית סגורה: הכלי נפתח יחד איתה
  await pg.locator('.fold').click(); ok(await pg.locator('.side').count() === 0, 'חלונית סגורה'); await idle(); await pg.mouse.click(hit[0] - 150, hit[1], { button: 'right' }); await pg.getByRole('menuitem', { name: 'הזזה, העתקה וסיבוב' }).click(); await idle(); ok(await pg.locator(side).count() === 1, 'הכלי פותח את החלונית'); await pg.keyboard.press('Escape');

  // מונה אחד: כל עוד לא נבדק אין מספר, ואחרי הבדיקה אותו מספר בכל מקום
  const badge = async () => Number(/\d+/.exec(await pg.locator('.top nav button', { hasText: 'הנדסה' }).innerText())?.[0] ?? 0); ok(await badge() === 0, 'אין מונה לפני בדיקה');
  await env('ייצור'); ok(!/\d+ בעיות/.test(await pg.locator('.panel').innerText()), 'גם מסך הייצור אינו מציג מספר אחר'); await pg.getByRole('button', { name: 'בדיקה והצגת הבעיות' }).first().click(); await idle(); await pg.waitForTimeout(800);
  const n = await badge(); ok(n > 0 && new RegExp(`^${n} `).test(await pg.locator('.panel .ph h2').innerText()), `כותרת ורשימה: ${n}`); await pg.getByRole('button', { name: 'הצגת העץ' }).click(); await pg.locator('.nav-seg').getByText('מבנה', { exact: true }).click().catch(() => {}); ok(Number(await pg.getByRole('treeitem', { name: /^בעיות/ }).locator('em').innerText()) === n, 'אותו מספר בעץ');
  await env('שרטוטים'); ok((await pg.locator('.shut').innerText()).includes(`${n} בעיות`), 'אותו מספר בשרטוטים'); await pg.getByRole('button', { name: 'לרשימת הבעיות' }).click(); await idle(); ok(await pg.locator('.issues').count() > 0, 'הקישור מוביל לרשימה'); await shot('one-count');
  ok(!errors.length, `בלי שגיאות בדפדפן ${errors.join()}`);
} catch (e) { await shot('one-failed'); console.error(e.message, errors); process.exitCode = 1; }
await browser.close();
