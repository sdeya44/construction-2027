/** מפלסים לפי פנים עליונים, ופטות בין העמודים. OUT: תיקייה לתמונות */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
const OUT = process.env.OUT, file = resolve('dist-single/index.html'); if (!existsSync(file)) throw new Error('חסר dist-single. מריצים קודם npm run build:single');
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0; const ok = (v, t) => { console.log(`${v ? '✓' : '✗'} ${t}`); if (!v) bad++; }, errs = [];
const pg = await b.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: OUT ? 2 : 1 }); pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => d.accept());
const idle = async () => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !document.querySelector('.busy')); await pg.waitForTimeout(150); };
const shot = async (n) => { if (OUT) { await pg.mouse.move(5, 500); await pg.waitForTimeout(350); await pg.screenshot({ path: `${OUT}/${n}.png` }); } };
const btn = (n, x = false) => pg.locator('.panel').getByRole('button', { name: n, exact: x }), go = async (n) => { await pg.locator('.stages30').getByRole('button', { name: n }).click(); await idle(); }, next = async () => { await pg.locator('.build30 footer .main').click(); await idle(); };
const put = async (l, v) => { const i = pg.getByLabel(l, { exact: typeof l === 'string' }).first(); await i.fill(v); await i.press('Enter'); await idle(); }, count = async () => Number((await pg.locator('.status161, .statusbar, footer').allInnerTexts()).join(' ').match(/(\d+) אלמנטים/)?.[1] ?? -1), on = () => pg.locator('.panel [role=status]').innerText(), fill = async () => { await btn(/^מילוי/).click(); await idle(); }, tool = async (n) => { await pg.getByRole('radio', { name: n }).click(); await idle(); };
const hit = async (re, click = true) => { const q = await pg.locator('.vp canvas').first().boundingBox(); for (let y = q.y + 90; y < q.y + q.height - 60; y += 31) for (let x = q.x + 90; x < q.x + q.width - 60; x += 43) { await pg.mouse.move(x, y); await pg.waitForTimeout(48); const t = await pg.locator('.vp-info').innerText().catch(() => ''); if (re.test(t)) { if (click) { await pg.mouse.click(x, y); await idle(); } return t; } } return ''; };

await pg.goto(`file://${file}`); await pg.waitForSelector('.stages31'); await pg.locator('.stages31').click(); await idle();
await next(); await next(); await fill(); await next(); await fill(); await next();
const lv = () => pg.locator('.lev30').innerText(), nums = (s) => s.match(/\+\d\.\d{3}/g) ?? []; let n = nums(await lv()); ok(n[0] === '+4.000' && n[3] === '+4.000', `ראשית ומשנה באותם פנים: ${n.join(' ')}`); await shot('v1');
await btn('נמוכות, מקום לרצפה').click(); await idle(); n = nums(await lv()); ok(n[3] === '+3.920', `משנה נמוכה ב-80: ${n[3]}`); await btn('פנים באותו מפלס').click(); await idle(); n = nums(await lv()); ok(n[3] === '+4.000', 'חזרה לאותו מפלס'); await fill();
await go(/חיפוי/); await btn('בין העמודים').click(); await idle(); ok(await btn('בין העמודים').getAttribute('aria-pressed') === 'true' && /UPN120/.test(await pg.locator('.panel').innerText()), 'פטות בין העמודים מקבלות UPN120'); await fill(); ok(await count() > 100, `הפטות נבנו: ${await count()} אלמנטים`); await shot('v2');
await go(/חיבורים/); ok(/UPN120/.test(await pg.locator('.cards30').allInnerTexts().then((l) => l.join())), 'חיבור פטה לדופן העמוד ברשימה'); ok(await pg.locator('.cards30 [data-bad]').count() === 0, 'בלי חיבור פגום'); await pg.locator('.cards30 button', { hasText: 'UPN120' }).first().click(); await idle(); await shot('v3');
ok(!errs.length, `בלי שגיאות בדפדפן ${errs[0] ?? ''}`); await b.close(); process.exit(bad ? 1 : 0);
