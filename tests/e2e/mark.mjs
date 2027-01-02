/** סימון חיזוקים על המודל: בניין שתי קומות עם אלכסוני פינה, וסככה עם אגד B וקשירת גג. הכול בלחיצות בלבד */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
const OUT = process.env.OUT, file = resolve('dist-single/index.html'); if (!existsSync(file)) throw new Error('חסר dist-single. מריצים קודם npm run build:single');
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0; const ok = (v, t) => { console.log(`${v ? '✓' : '✗'} ${t}`); if (!v) bad++; };
const errs = [];
async function flow(run) {
const pg = await b.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: OUT ? 2 : 1 }); pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message));
await pg.goto(`file://${file}`); const gen = async (i) => { await pg.waitForSelector('.start, .gens'); await pg.locator('.gens button').nth(i).click(); await idle(); };
const idle = async () => { await pg.waitForTimeout(150); await pg.waitForFunction(() => !document.querySelector('.busy')); await pg.waitForTimeout(150); };
const put = async (l, v) => { const i = pg.getByLabel(l, { exact: true }).first(); await i.fill(v); await i.press('Enter'); await idle(); }, prof = async (l, f, n) => { await pg.locator('.panel .fld', { hasText: l }).locator('.pp-b').first().click(); await pg.getByRole('button', { name: `משפחת ${f}` }).click(); await pg.getByLabel('חיפוש פרופיל').fill(n); await pg.keyboard.press('Enter'); await idle(); };
const tool = (n) => pg.getByRole('radio', { name: n }).click(), on = () => pg.locator('.panel [role=status]').innerText(), shot = async (n) => { if (OUT) { await pg.mouse.move(5, 500); await pg.waitForTimeout(300); await pg.screenshot({ path: `${OUT}/${n}.png` }); } };
/** מצביע על המודל עד שהרמז מתאים, ולוחץ */
const hit = async (re, click = true) => { const q = await pg.locator('.vp canvas').first().boundingBox(); for (let y = q.y + 110; y < q.y + q.height - 60; y += 34) for (let x = q.x + 100; x < q.x + q.width - 60; x += 46) { await pg.mouse.move(x, y); await pg.waitForTimeout(48); const t = await pg.locator('.vp-info').innerText(); if (re.test(t)) { if (click) { await pg.mouse.down(); await pg.mouse.up(); await idle(); } return t; } } return ''; };
if (run === 'house') {
await gen(1); await put('גובהי קומות', '2x4'); await put('מפתחים לרוחב', '2x6'); await put('מפתחים לאורך', '2x6');
await pg.getByRole('tab', { name: 'שלד' }).click(); await prof('עמוד', 'SHS', 'SHS200x4'); await pg.locator('.panel .fld', { hasText: 'קורה לרוחב' }).locator('.pp-b').click(); await pg.getByLabel('חיפוש פרופיל').fill('IPE260'); ok(await pg.getByRole('option', { name: /מידה קרובה/ }).count() === 2, 'IPE260 אינו קיים: מוצעות שתי המידות הקרובות'); await pg.getByRole('option', { name: /IPE270/ }).click(); await idle(); await prof('קורה לאורך', 'IPE', 'IPE270');
await pg.getByRole('tab', { name: 'ייצוב' }).click(); await pg.getByRole('button', { name: 'סימון חיזוקים על המודל', exact: true }).click(); await idle();
ok(/מסומנים 8 מתוך 24/.test(await on()), 'הקשירות שהיו מוצגות כמסומנות'); await shot('m1');
await pg.getByRole('button', { name: 'הכול', exact: true }).click(); await pg.getByRole('button', { name: /^ניקוי/ }).click(); await idle(); ok(/עדיין לא סומן/.test(await on()), 'ניקוי כל המשבצות');
await tool('אלכסון פינה'); ok(!!(await hit(/^ציר .*לחיצה מוסיפה אלכסון פינה/)) && /מסומנים 1 מתוך 48/.test(await on()), 'לחיצה על פינה במודל מוסיפה אלכסון אחד');
ok(!!(await hit(/לחיצה מסירה/)) && /עדיין לא סומן/.test(await on()), 'לחיצה נוספת מסירה אותו');
await pg.getByRole('button', { name: /^מילוי 48/ }).click(); await idle(); ok(/מסומנים 48 מתוך 48/.test(await on()), 'מילוי כל 48 הפינות'); await shot('m2');
await tool('אלכסון X'); ok(/אלכסוני פינה/.test(await hit(/אלכסוני פינה/, false)), 'משבצת שאי אפשר לסמן מסבירה למה');
await pg.getByRole('button', { name: /^ניקוי/ }).first().waitFor(); await tool('חיפוי קיר'); await pg.getByRole('button', { name: 'ציר 1', exact: true }).click(); await pg.getByRole('button', { name: /^מילוי/ }).click(); await idle(); ok(/מסומנים 4 מתוך/.test(await on()), 'בניין: חיפוי של ציר 1 בלבד'); await shot('m8'); await pg.locator('.actbar').getByRole('button', { name: 'ביטול', exact: true }).click(); await idle();
await pg.keyboard.press('Escape'); ok(await pg.locator('.mk30').count() === 0, 'Esc מסיים את הסימון'); await pg.locator('.actbar').getByRole('button', { name: 'ביטול', exact: true }).click(); await idle();
} else {
await gen(0);
await pg.getByRole('button', { name: 'פקודה: סימון חיזוקים על המודל' }).click(); await idle(); ok(await pg.getByRole('radio').count() === 9, 'בסככה תשעה כלים, מהסרגל');
await pg.getByRole('button', { name: /^ניקוי/ }).click(); await idle(); await tool('אגד B'); await pg.locator('.panel label', { hasText: 'לסמן גם בצד שממול' }).click(); ok(!!(await hit(/^קיר .*מוסיפה אגד B/)) && /מסומנים 2 מתוך/.test(await on()), 'אגד B בלחיצה, גם בקיר שממול');
await tool('קורת המשך'); ok(!!(await hit(/מוסיפה קורת המשך/)) && /מסומנים 2 מתוך/.test(await on()), 'קורת המשך במפתח אחר'); await shot('m3');
await tool('קשירת גג'); const r = await hit(/^גג.*לחיצה מוסיפה/); ok(!!r, `קשירת גג בלחיצה: ${r.split('.')[0]}`); await shot('m4');
const choose = async (l, v) => { await pg.getByLabel(l, { exact: true }).selectOption({ label: v }); await idle(); };
await choose('חלקים בכל שיפוע', '3'); ok(/מתוך 24/.test(await on()), 'הגג מתחלק לשלושה חלקים בכל שיפוע'); ok(!!(await hit(/^גג.*חלק 2.*לחיצה מסירה/)) && await pg.locator('.panel .alert', { hasText: 'קשירת הגג חלקית' }).count() === 1, 'חלק אחד בלי אלכסון, עם אזהרה'); await shot('m5');
await tool('חיפוי קיר'); await choose('חלקים לגובה', '2'); await pg.getByLabel('גובה החלק התחתון').fill('3'); await pg.keyboard.press('Enter'); await idle(); ok(!!(await hit(/^קיר .*למעלה.*לחיצה פותחת/)), 'פתיחת החלק העליון של קיר בלחיצה'); await pg.getByRole('button', { name: 'פנים, מסגרת 3', exact: true }).click(); await pg.getByRole('button', { name: /^מילוי/ }).click(); await idle(); ok(/מסומנים/.test(await on()), 'קיר פנימי'); await shot('m6');
await pg.getByRole('button', { name: 'סיום הסימון' }).click(); await pg.locator('.actbar button', { hasText: 'מעטפת' }).click(); await idle(); await shot('m7');
}
}
await Promise.all([flow('house'), flow('shed')]);
ok(!errs.length, `בלי שגיאות בדפדפן ${errs[0] ?? ''}`); await b.close(); process.exit(bad ? 1 : 0);
