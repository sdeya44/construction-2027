import type { Design } from '../basis';

/*
 * יסוד בודד: קשיחות הסיבוב של הקרקע, עילוי, התהפכות, מאמץ מגע והחלקה. יחידות: N, mm, MPa, אלא אם נכתב אחרת.
 * EN 1997-1:2004 סעיף 6 ונספח A. מאמץ המגע המותר נמסר מיועץ הקרקע, כמקובל בישראל, ולכן נבדק מול עומס בלי מקדם.
 * אין כאן זיון, סדיקה, שקיעה או תפיחה של חרסית.
 */
export type Ground = Design['ground'];
export interface Pad { L: number; W: number; H: number }

/**
 * קשיחות סיבוב של יסוד קשיח על חצי מרחב אלסטי, N·mm/rad. L: המידה בכיוון המומנט, W: הניצבת.
 * נוסחאות Gazetas ליסוד מלבני, בלי תוספת על שקיעה בקרקע. null: הקרקע הוגדרה כקשיחה
 */
export function soilRotation(p: Pick<Pad, 'L' | 'W'>, g: Pick<Ground, 'E' | 'nu'>): number | null {
  if (!g.E || !p.L || !p.W) return null;
  const G = g.E / (2 * (1 + g.nu)), I = (p.W * p.L ** 3) / 12, k = (G / (1 - g.nu)) * I ** 0.75;
  return p.W >= p.L ? k * (p.W / p.L) ** 0.25 * (2.4 + (0.5 * p.L) / p.W) : k * 3 * (p.L / p.W) ** 0.15;
}
export interface PadLoad { /** לחיצה חיובית */ N: number; /** מומנט בראש היסוד, בכיוון L */ M: number; /** כוח אופקי בכל כיוון */ Hx: number; Hy: number; /** כמה מהעומס הקבוע יורד במצב EQU */ dN: number }
export interface PadRow { name: string; Ed: number; Rd: number; ref: string; unit: 'kN' | 'kNm' | 'kPa' | ''; note?: string }
const kN = (x: number) => (x / 1e3).toFixed(0);

/** כל הבדיקות למצב הרס אחד */
export function padRows(p: Pad, q: PadLoad, g: Ground, Gsup: number): PadRow[] {
  const own = p.L * p.W * p.H * g.rho * 1e-6, Hx = g.tie ? 0 : q.Hx, Hy = g.tie ? 0 : q.Hy, mx = Math.abs(q.M) + Hx * p.H, my = Hy * p.H, out: PadRow[] = [], size = `יסוד ${p.L}×${p.W}×${p.H}, משקל ${kN(own)} kN`;
  // EQU: קבוע מייצב מוקטן. עילוי של העמוד הוא כוח מהפך, ולחיצה שלו מייצבת
  const up = Math.max(0, -q.N + q.dN), down = Math.max(0, q.N - q.dN);
  if (up > 0) out.push({ name: 'יסוד: עילוי', Ed: up, Rd: g.Gstb * own, ref: 'EN 1997-1 2.4.7.2, טבלה A.1', unit: 'kN', note: `${size}. בלי עפר מעל היסוד ובלי חיכוך בדפנות` });
  const turn = (M: number, B: number) => ({ Ed: M + (up * B) / 2, Rd: ((g.Gstb * own + down) * B) / 2 }), a = turn(mx, p.L), b = turn(my, p.W), t = a.Ed / a.Rd >= b.Ed / b.Rd ? a : b;
  if (t.Ed > 0) out.push({ name: 'יסוד: התהפכות', ...t, ref: 'EN 1997-1 2.4.7.2, 6.5.4, טבלה A.1', unit: 'kNm', note: `${size}. כולל הכוח האופקי בזרוע של גובה היסוד. בלי לחץ עפר נגדי` });
  // מאמץ מגע על השטח האפקטיבי. משקל היסוד פעם מוגדל ופעם לא, כי הוא מגדיל את הכוח ומקטין את האקסצנטריות
  let worst = 0, area = 0;
  for (const f of [1, Gsup]) { const V = q.N + f * own; if (!(V > 0)) continue; const A = (p.L - (2 * mx) / V) * (p.W - (2 * my) / V), ok = p.L > (2 * mx) / V && p.W > (2 * my) / V; if (f === 1) area = ok ? A : 0; if (ok) worst = Math.max(worst, V / A / Gsup); }
  // בלי שטח מגע אין מאמץ לחשב: העילוי או ההתהפכות כבר נכשלו
  if (worst) out.push({ name: 'יסוד: מאמץ מגע', Ed: worst, Rd: g.qa / 1e3, ref: 'EN 1997-1 6.5.2, נספח D (שטח אפקטיבי)', unit: 'kPa', note: `${size}. עומס ההרס חלקי ${Gsup}, מול מאמץ מותר של ${g.qa} kPa` });
  const H = Math.hypot(Hx, Hy), V = Math.max(0, q.N + own);
  if (H > 0) out.push({ name: 'יסוד: החלקה', Ed: H, Rd: Math.min(area * (g.cu / 1e3), V * g.mu) / g.gRh, ref: 'EN 1997-1 6.5.3, טבלה A.5', unit: 'kN', note: `הקטן מבין הידבקות ${g.cu} kPa על שטח המגע לבין חיכוך ${g.mu}. בלי לחץ עפר נגדי: חרסית מתכווצת ומתרחקת מהיסוד` });
  return out;
}
/**
 * המומנט המרבי שיסוד מעביר לעמוד לפני שהוא מתרומם בקצה ומסתובב סביב השפה: כל המשקל, מוגדל, בזרוע של חצי יסוד.
 * חסם עליון למומנט בעוגנים כשהבסיס הוא קפיץ. בעומס הזה היסוד עצמו נבדק במצב הפרקי, שמאוזן בלי מומנט בבסיס.
 */
export const rockLimit = (p: Pad, q: PadLoad, g: Ground, Gsup: number) => Math.max(0, ((Gsup * p.L * p.W * p.H * g.rho * 1e-6 + q.N) * p.L) / 2 - (g.tie ? 0 : q.Hx * p.H));
export const padUtil = (l: PadRow[]) => l.reduce((m, x) => Math.max(m, x.Ed / x.Rd), 0);

/** היסוד הריבועי הקטן שעומד בכל המצבים, בגובה נתון. null: לא נמצא עד 4 מ' */
export function sizePad(H: number, min: number, l: PadLoad[], g: Ground, Gsup: number): Pad | null {
  for (let L = Math.ceil(min / 100) * 100; L <= 4000; L += 100) { const p = { L, W: L, H }; if (l.every((q) => padUtil(padRows(p, q, g, Gsup)) <= 1)) return p; }
  return null;
}
