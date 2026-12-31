/**
 * ניווט במעטפת עבור בדיקות הדפדפן. עד 13.0 היו שש לשוניות, ומעבר לשונית ניקה את הבחירה.
 * עכשיו יש חמש סביבות ששומרות את מצבן. tab מגיע לאותו מסך מתחילתו, כמו שהבדיקות מניחות; שימור המצב עצמו נבדק ב-shell-ui.mjs.
 */
const AT = { מודל: ['מודל', 'שלד'], מעטפת: ['מודל', 'מעטפת'], אנליזה: ['הנדסה', 'אנליזה'], בדיקה: ['הנדסה', 'בדיקה'], מחברים: ['מחברים'], ייצור: ['ייצור'], שרטוטים: ['שרטוטים'] };
export async function tab(pg, name) {
  const [env, screen] = AT[name], b = pg.locator('.top nav button', { hasText: env }), here = await b.getAttribute('aria-current');
  if (!here) await b.click();
  const s = screen && pg.locator('.subnav button', { hasText: screen }); if (s && !(await s.getAttribute('aria-current'))) await s.click();
  else if (name !== 'מודל' || here) await b.click();
  if (name === 'מודל' && !here) { const back = pg.locator('.panel .ph.back > button'); if (await back.count()) await back.click(); }
}
