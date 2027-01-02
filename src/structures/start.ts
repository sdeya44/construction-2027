/*
 * נקודת פתיחה לסככה סגורה דו-שיפועית, לפי מפתח וגובה. אינה תחליף לבדיקה: ההשלמה האוטומטית מתחילה ממנה ובודקת הכול.
 * הערכים יצאו מהתאמה עם אנליזה חוזרת: מרווח מסגרות 6 מ', רוח 30 מ'/ש', שטח II, S275, בסיס פרקי, היסט H/150.
 */
export const SCOPE = { span: [12000, 24000], height: [4000, 8000], bay: 6000, slope: [10, 10] } as const;

type Row = readonly [span: number, height: number, column: string, rafter: string, post: string];
const TABLE: readonly Row[] = [
  [12000, 4000, 'IPE360', 'IPE300', 'HEA160'], [15000, 4000, 'IPE400', 'IPE330', 'HEA160'], [18000, 4000, 'IPE450', 'IPE360', 'HEA160'], [20000, 4000, 'IPE450', 'IPE400', 'HEA160'], [24000, 4000, 'IPE500', 'IPE450', 'HEA160'],
  [12000, 6000, 'IPE500', 'IPE400', 'HEA200'], [15000, 6000, 'IPE500', 'IPE450', 'HEA200'], [18000, 6000, 'IPE550', 'IPE450', 'HEA200'], [20000, 6000, 'IPE550', 'IPE450', 'HEA200'], [24000, 6000, 'IPE600', 'IPE500', 'HEA200'],
  [12000, 8000, 'IPE600', 'IPE500', 'HEA260'], [15000, 8000, 'IPE600', 'IPE500', 'HEA260'], [18000, 8000, 'IPE600', 'IPE600', 'HEA260'], [20000, 8000, 'IPE600', 'IPE600', 'HEA260'], [24000, 8000, 'IPE600', 'IPE600', 'HEA280'],
];

export interface Start { params: Record<string, string | number>; /** ערכים בהגדרות ההנדסיות */ basis: Record<string, number> }

/** מה חורג מהטווח שנבדק. ריק: בתוך הטווח */
export function outside(p: Record<string, unknown>): string[] {
  const out: string[] = [], n = (k: string) => Number(p[k]), m = (v: number) => `${v / 1000} מ׳`, bays = Array.isArray(p.bays) ? p.bays.map(Number) : [];
  if (p.roof === 'mono') out.push('גג חד-שיפועי'); if (n('nspan') > 1) out.push('יותר ממפתח אחד'); if (p.girts === false) out.push('סככה בלי קירות'); if (p.gable === false) out.push('חזית בלי עמודים');
  if (!(n('span') >= SCOPE.span[0] && n('span') <= SCOPE.span[1])) out.push(`מפתח ${m(n('span'))}, נבדק מ-${SCOPE.span[0] / 1000} עד ${m(SCOPE.span[1])}`);
  if (!(n('height') >= SCOPE.height[0] && n('height') <= SCOPE.height[1])) out.push(`גובה ${m(n('height'))}, נבדק מ-${SCOPE.height[0] / 1000} עד ${m(SCOPE.height[1])}`);
  if (bays.some((b) => b > SCOPE.bay)) out.push(`מרווח מסגרות ${m(Math.max(...bays))}, נבדק עד ${m(SCOPE.bay)}`);
  if (!(n('slope') >= SCOPE.slope[0] && n('slope') <= SCOPE.slope[1])) out.push(`שיפוע ${n('slope')}%, נבדק ${SCOPE.slope[0]}%`);
  return out;
}

/** נקודת הפתיחה: השורה הקרובה מלמעלה. null מחוץ לטווח */
export function start(p: Record<string, unknown>): Start | null {
  if (outside(p).length) return null; const span = Number(p.span), height = Number(p.height);
  const r = TABLE.filter((x) => x[0] >= span && x[1] >= height).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]!, high = r[1] > 6000, wide = r[0] > 20000;
  return {
    params: { column: r[2], rafter: r[3], post: r[4], girtStep: high ? 1000 : 1500, purlinStep: high ? 1400 : 1500, ...(high || wide ? { hangP: 'L60x8', eave: 'HEA180', strut: 'HEA180' } : {}), ...(wide ? { hangTip: 70 } : {}) },
    basis: { sheetT: 0.7, ...(high || wide ? { footL: 1200, footW: 1200 } : {}), ...(high ? { pileL: 10000, pileD: 800, pileN: 14 } : {}) },
  };
}
