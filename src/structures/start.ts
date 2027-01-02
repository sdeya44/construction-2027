import { isChanged, ITEMS, itemOf, setValue, valueOf } from '../basis';
import type { Project, StructObj } from '../model/types';
import { tryProfile } from '../profiles/library';
import { shed } from './shed';

/*
 * נקודת פתיחה לסככה סגורה דו-שיפועית, לפי מפתח וגובה. אינה תחליף לבדיקה: ההשלמה האוטומטית מתחילה ממנה ובודקת הכול.
 * הערכים יצאו מהתאמה עם אנליזה חוזרת: מרווח מסגרות 6 מ', רוח 30 מ'/ש', שטח II, S275, בסיס פרקי, היסט H/150.
 */
export const SCOPE = { span: [12000, 24000], height: [4000, 8000], bay: 6000, length: 24000, slope: 10, vb: 30, terrain: ['II', 'III', 'IV'] } as const;

type Row = readonly [span: number, height: number, column: string, rafter: string, post: string];
const TABLE: readonly Row[] = [
  [12000, 4000, 'IPE360', 'IPE300', 'HEA160'], [15000, 4000, 'IPE400', 'IPE330', 'HEA160'], [18000, 4000, 'IPE450', 'IPE360', 'HEA160'], [20000, 4000, 'IPE450', 'IPE400', 'HEA160'], [24000, 4000, 'IPE500', 'IPE450', 'HEA160'],
  [12000, 6000, 'IPE500', 'IPE400', 'HEA200'], [15000, 6000, 'IPE500', 'IPE450', 'HEA200'], [18000, 6000, 'IPE550', 'IPE450', 'HEA200'], [20000, 6000, 'IPE550', 'IPE450', 'HEA200'], [24000, 6000, 'IPE600', 'IPE500', 'HEA200'],
  [12000, 8000, 'IPE600', 'IPE500', 'HEA260'], [15000, 8000, 'IPE600', 'IPE500', 'HEA260'], [18000, 8000, 'IPE600', 'IPE600', 'HEA260'], [20000, 8000, 'IPE600', 'IPE600', 'HEA260'], [24000, 8000, 'IPE600', 'IPE600', 'HEA280'],
];

export interface Start { params: Record<string, string | number>; /** ערכים בהגדרות ההנדסיות */ basis: Record<string, number> }
const WIDE = 20000, HIGH = 6000;
/** נקודת הפתיחה למידות האלה: השורה הקרובה מלמעלה. הטווח עצמו נבדק ב-outside */
export function start(p: Record<string, unknown>): Start | null {
  const span = Number(p.span), height = Number(p.height), r = TABLE.filter((x) => x[0] >= span && x[1] >= height).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]; if (!r) return null; const high = r[1] > HIGH, wide = r[0] > WIDE;
  return {
    params: { column: r[2], rafter: r[3], post: r[4], girtStep: high ? 800 : 1500, purlinStep: high ? 1400 : 1500, ...(high || wide ? { hangP: 'L60x8', eave: 'HEA180', strut: 'HEA180' } : {}), ...(wide ? { hangTip: 70 } : {}) },
    basis: { sheetT: high ? 0.8 : 0.7, ...(high || wide ? { footL: 1200, footW: 1200 } : {}), ...(high ? { pileL: 10000, pileD: 800, pileN: 14 } : {}) },
  };
}

const num = (v: unknown) => Number(v), m = (v: number) => `${v / 1000} מ׳`, family = (v: unknown) => tryProfile(String(v))?.family, SIZES = ['span', 'height', 'bays', 'slope', 'nspan', 'roof', 'girts', 'gable'], FINER = ['girtStep', 'purlinStep'], LONGER = ['hangTip'];
const MORE = ['sheetT', 'footL', 'footW', 'footH', 'pileL', 'pileD', 'pileN'];
const paramsOf = (o: StructObj): Record<string, unknown> => ({ ...Object.fromEntries(shed.params.map((d) => [d.key, d.old === undefined ? d.def : d.old])), ...o.params });

/** מה במבנה, בחיפוי או בהגדרות חורג ממה שנבדק. ריק: בתוך הטווח. כל שינוי שלא נבדק נרשם, גם אם הוא לצד הבטוח */
export function outside(p: Project, o: StructObj): string[] {
  const out: string[] = [], q = paramsOf(o), bays = Array.isArray(q.bays) ? q.bays.map(num) : [], length = bays.reduce((a, b) => a + b, 0), [s0, s1] = SCOPE.span, [h0, h1] = SCOPE.height;
  if (q.roof !== 'gable') out.push('גג חד-שיפועי'); if (num(q.nspan) !== 1) out.push('יותר ממפתח אחד'); if (q.girts === false) out.push('בלי פטות קיר'); if (q.gable === false) out.push('חזית בלי עמודים');
  if (!(num(q.span) >= s0 && num(q.span) <= s1)) out.push(`מפתח ${m(num(q.span))}. נבדק מ-${s0 / 1000} עד ${m(s1)}`);
  if (!(num(q.height) >= h0 && num(q.height) <= h1)) out.push(`גובה ${m(num(q.height))}. נבדק מ-${h0 / 1000} עד ${m(h1)}`);
  if (!bays.length || !bays.every((b) => b <= SCOPE.bay)) out.push(`מרווח מסגרות ${m(Math.max(0, ...bays))}. נבדק עד ${m(SCOPE.bay)}`);
  if (!(length <= SCOPE.length)) out.push(`אורך ${m(length)}. נבדק עד ${m(SCOPE.length)}`);
  if (num(q.slope) !== SCOPE.slope) out.push(`שיפוע ${num(q.slope)}%. נבדק ${SCOPE.slope}%`);
  for (const d of shed.params) {
    const v = q[d.key]; if (SIZES.includes(d.key) || JSON.stringify(v) === JSON.stringify(d.def) || (d.when && !d.when(q as never))) continue;
    if (d.kind === 'profile' ? family(v) === family(d.def) : FINER.includes(d.key) ? num(v) <= num(d.def) : LONGER.includes(d.key) ? num(v) >= num(d.def) : false) continue;
    out.push(d.key === 'layout' ? 'פריסת מבנה מורחבת' : d.kind === 'profile' ? `${d.label} מסדרה אחרת, ${String(v)}` : `שינוי ב״${d.label}״`);
  }
  if (Object.keys(p.surfaces).some((k) => k.startsWith(`${o.id}/`))) out.push('שינוי בחיפוי או בפתחים'); if (p.elements.length) out.push('אלמנטים שנוספו מחוץ לסככה'); if (p.objects.length > 1) out.push('יותר ממבנה אחד בפרויקט');
  if (p.settings.steel === 'S235') out.push('פלדה S235. נבדק S275');
  for (const i of ITEMS) {
    if (!isChanged(p.basis, i)) continue; const v = valueOf(p.basis, i.id);
    if (i.id === 'vb' ? num(v) <= SCOPE.vb : i.id === 'terrain' ? (SCOPE.terrain as readonly string[]).includes(String(v)) : MORE.includes(i.id) ? num(v) >= num(i.value) : i.group === 'applies' && v === 'no') continue;
    out.push(i.id === 'vb' ? `רוח ${String(v)} מ׳/ש׳. נבדק עד ${SCOPE.vb}` : i.id === 'terrain' ? `שטח ${String(v)}. נבדק II ומעלה` : `שינוי בהגדרה ״${i.label}״`);
  }
  return out;
}

export interface StartRow { key: string; where: 'params' | 'basis'; label: string; from: string; to: string }
/** מה ישתנה אם מתחילים מהטבלה. מרווח, פח ויסוד רק לכיוון המחמיר: בחירה חזקה יותר של המשתמש נשארת */
export function startRows(p: Project, o: StructObj): StartRow[] {
  const s = start(o.params); if (!s || outside(p, o).length) return []; const q = paramsOf(o), rows: StartRow[] = [];
  for (const [k, to] of Object.entries(s.params)) { const d = shed.params.find((x) => x.key === k)!, from = q[k]; if (String(from) === String(to) || (FINER.includes(k) && num(from) < num(to)) || (LONGER.includes(k) && num(from) > num(to))) continue; rows.push({ key: k, where: 'params', label: d.label, from: String(from), to: String(to) }); }
  for (const [k, to] of Object.entries(s.basis)) { const from = valueOf(p.basis, k); if (num(from) < to) rows.push({ key: k, where: 'basis', label: itemOf(k)!.label, from: String(from), to: String(to) }); }
  return rows;
}
export function applyStart(p: Project, id: string, at: string, by: string): Project {
  const o = p.objects.find((x) => x.id === id), s = o && start(o.params), rows = o ? startRows(p, o) : []; if (!s || !rows.length) return p;
  const on = rows.filter((r) => r.where === 'params').map((r) => [r.key, s.params[r.key]!] as const);
  return { ...p, objects: p.objects.map((x) => (x.id === id ? { ...x, params: { ...x.params, ...Object.fromEntries(on) } } : x)), basis: rows.filter((r) => r.where === 'basis').reduce((b, r) => setValue(b, r.key, s.basis[r.key]!, 'טבלת פתיחה', by, at), p.basis) };
}
