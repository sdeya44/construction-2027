import type { Design } from '../basis';
import type { PadLoad, PadRow } from './footing';

/*
 * כלונס קדוח יחיד בחרסית, עם ראש כלונס, תחת עמוד פרקי. יחידות: N, mm, MPa. עומק נמדד מפני הראש.
 * חיכוך ועקירה: שיטת α, עם מקדמי הביטחון הכוללים מטבלה 3 במדריך LDSA 2017 לכלונסאות בחרסית.
 * כוח אופקי: Broms 1964, כלונס קצר עם ראש חופשי. נבדק מול הדוגמה הפתורה ב-SunCam 132 (tests/pile.test.ts).
 * תזוזה ומומנט: קורה על קפיצים. חתך הבטון: EN 1992-1-1, בלוק מלבני.
 * אין כאן שקיעה, השפעת קבוצה, מים, גזירה בבטון, וזיון ראש הכלונס.
 */
export type Pile = Design['pile'];
export interface Shaft { /** גובה ראש הכלונס */ H: number; L: number; W: number }

/** Broms: העומק הדרוש ונקודת המומנט המרבי. z0: העומק שהקרקע בו אינה נספרת */
export function broms(H: number, M0: number, D: number, cu: number, z0: number): { f: number; g: number; M: number; L: number } {
  const p = 9 * cu * D, f = H / p, M = M0 + H * (z0 + f / 2), g = Math.sqrt(M / (2.25 * cu * D)); return { f, g, M, L: z0 + f + g };
}
/** פי כמה אפשר להגדיל את הכוח והמומנט עד שהקרקע נכנעת */
export function bromsFactor(H: number, M0: number, D: number, cu: number, z0: number, L: number): number {
  if (L <= z0) return 0; let a = 0, b = 1; while (broms(H * b, M0 * b, D, cu, z0).L < L && b < 1e6) b *= 2;
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (broms(H * m, M0 * m, D, cu, z0).L <= L) a = m; else b = m; } return a;
}

/** מומנט התנגדות של חתך עגול בכוח צירי N (לחיצה חיובית). המיקום הגרוע של המוטות מבין שניים. 0: הכוח הצירי לבדו גדול מדי */
export function roundSection(D: number, n: number, db: number, cover: number, fck: number, gc: number, N: number, fyk = 500, gs = 1.15): number {
  const R = D / 2, rs = R - cover - db / 2, As = (Math.PI * db * db) / 4, fyd = fyk / gs, fcd = fck / gc;
  const at = (x: number, a0: number) => {
    const y = Math.min(0.8 * x, D), th = Math.acos(Math.max(-1, Math.min(1, 1 - y / R))), A = R * R * (th - Math.sin(th) * Math.cos(th)), S = (2 / 3) * (R * Math.sin(th)) ** 3; let F = A * fcd, M = S * fcd;
    for (let i = 0; i < n; i++) { const z = rs * Math.cos(a0 + (2 * Math.PI * i) / n), e = (0.0035 * (x - (R - z))) / x, s = Math.max(-fyd, Math.min(fyd, 200000 * e)); F += As * s; M += As * s * z; } return { F, M };
  };
  return Math.min(...[0, Math.PI / n].map((a0) => { let a = 1e-3, b = 20 * D; if (at(a, a0).F > N || at(b, a0).F < N) return 0; for (let i = 0; i < 60; i++) { const m = Math.sqrt(a * b); if (at(m, a0).F < N) a = m; else b = m; } return Math.max(0, at(b, a0).M); }));
}

/** כלונס כקורה על קפיצים, k ב-N/mm³ לפי עומק. לכוח יחידה ולמומנט יחידה בראש: תזוזה ומהלך המומנט */
export function winkler(L: number, D: number, EI: number, k: (z: number) => number): { yH: number; yM: number; mH: number[]; mM: number[] } {
  const n = Math.max(16, Math.ceil(L / 200)), h = L / n, q = 2 * (n + 1), A = Array.from({ length: q }, () => new Float64Array(q + 2)), c = EI / h ** 3;
  const K = [[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h], [-12, -6 * h, 12, -6 * h], [6 * h, 2 * h * h, -6 * h, 4 * h * h]];
  for (let e = 0; e < n; e++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) A[2 * e + i]![2 * e + j]! += c * K[i]![j]!;
  for (let i = 0; i <= n; i++) A[2 * i]![2 * i]! += k(i * h) * D * h * (i === 0 || i === n ? 0.5 : 1);
  A[0]![q] = 1; A[1]![q + 1] = 1;
  for (let i = 0; i < q; i++) for (let r = i + 1; r < Math.min(q, i + 4); r++) { const f = A[r]![i]! / A[i]![i]!; if (f) for (let j = i; j < q + 2; j++) if (j < i + 4 || j >= q) A[r]![j]! -= f * A[i]![j]!; }
  const X = [0, 1].map((s) => { const x = new Float64Array(q); for (let i = q - 1; i >= 0; i--) { let v = A[i]![q + s]!; for (let j = i + 1; j < Math.min(q, i + 4); j++) v -= A[i]![j]! * x[j]!; x[i] = v / A[i]![i]!; } return x; });
  const m = X.map((x) => Array.from({ length: n }, (_, e) => EI / h ** 2 * (6 * x[2 * e]! + 2 * h * x[2 * e + 1]! - 6 * x[2 * e + 2]! + 4 * h * x[2 * e + 3]!)));
  return { yH: X[0]![0]!, yM: Math.abs(X[1]![0]!), mH: m[0]!, mM: m[1]! };
}
const memo = new Map<string, ReturnType<typeof winkler>>();
const kN = (x: number) => (x / 1e3).toFixed(0);

/** כל הבדיקות של הכלונס למצב הרס אחד. העומס להשוואה מול ערך מותר הוא עומס ההרס חלקי Gsup, כמו ביסוד הרדוד */
export function pileRows(s: Shaft, q: PadLoad, D: Design): PadRow[] {
  const P = D.pile, G = D.ground, Gs = D.factors.Gsup, H = G.tie ? 0 : Math.hypot(q.Hx, q.Hy), cu = G.cu / 1e3, out: PadRow[] = [], size = `כלונס ⌀${P.D}, תחתית בעומק ${(P.L / 1e3).toFixed(1)} מ'`, cap = s.L * s.W * s.H * G.rho * 1e-6;
  const top = Math.max(P.skip, s.H), len = Math.max(0, P.L - top), rub = P.alpha * cu * Math.PI * P.D * len, note = `${size}. חיכוך ${(P.alpha * G.cu).toFixed(0)} kPa על ${(len / 1e3).toFixed(1)} מ', בלי ${(top / 1e3).toFixed(1)} המטרים העליונים`;
  const down = Math.max(0, q.N) + Gs * cap, up = Math.max(0, -q.N + q.dN);
  out.push({ name: 'כלונס: לחיצה', Ed: down / Gs, Rd: rub / P.Fc, ref: 'EN 1997-1 7.6.2, שיטת α; מדריך LDSA 2017 טבלה 3', unit: 'kN', note: `${note}. כולל ראש כלונס ${kN(cap)} kN, בלי נגד הקצה. מקדם ביטחון ${P.Fc}` });
  if (up > 0) out.push({ name: 'כלונס: עקירה', Ed: up / Gs, Rd: rub / P.Ft, ref: 'EN 1997-1 7.6.3; מדריך LDSA 2017 טבלה 3', unit: 'kN', note: `${note}. בלי משקל הכלונס. מקדם ביטחון ${P.Ft}` });
  const As = (P.n * Math.PI * P.db ** 2) / 4, Ac = (Math.PI * P.D ** 2) / 4, EI = 0.5 * 22000 * ((D.fck + 8) / 10) ** 0.3 * (Math.PI * P.D ** 4) / 64;
  if (H > 0 || q.M > 0) {
    // הקרקע העליונה: 1.5D לפי Broms, ולא פחות מגובה הראש
    const z0 = Math.max(1.5 * P.D, s.H), x = bromsFactor(H, q.M, P.D, cu, z0, P.L), byH = H > 0;
    out.push({ name: 'כלונס: כוח אופקי, כניעת הקרקע', Ed: (byH ? H : q.M) / Gs, Rd: ((byH ? H : q.M) * x) / P.Fh, ref: 'Broms 1964, חרסית, ראש חופשי', unit: byH ? 'kN' : 'kNm', note: `${size}. בלי ${(z0 / 1e3).toFixed(1)} המטרים העליונים. מקדם ביטחון ${P.Fh}` });
    const key = [P.L, P.D, EI, P.k1, P.k2, s.H].join(), w = memo.get(key) ?? winkler(P.L, P.D, EI, (z) => (z < s.H ? 0 : z < 3000 ? P.k1 : P.k2) * 1e-6); if (memo.size > 50) memo.clear(); memo.set(key, w);
    out.push({ name: 'כלונס: תזוזת הראש, מ"מ', Ed: (H * w.yH + q.M * w.yM) / Gs, Rd: P.y, ref: 'קורה על קפיצים', unit: '', note: `${size}. קפיץ קרקע ${P.k1} kN/m³ עד 3 מ' ו-${P.k2} מתחת. האנליזה מניחה סמך שאינו זז` });
    const b = broms((H * P.Fh) / Gs, (q.M * P.Fh) / Gs, P.D, cu, z0), M = Math.max((b.M * Gs) / P.Fh, ...w.mH.map((m, i) => Math.abs(H * m) + Math.abs(q.M * w.mM[i]!)));
    const Rd = Math.min(...[q.N - q.dN, q.N].map((N) => roundSection(P.D, P.n, P.db, 75, D.fck, D.gamma.c, N)));
    out.push({ name: 'כלונס: כפיפה עם כוח צירי', Ed: M, Rd, ref: 'EN 1992-1-1 6.1', unit: 'kNm', note: `${size}. ${P.n}⌀${P.db}, פלדה B500, כיסוי 75 מ"מ` });
  }
  if (P.swell) out.push({ name: 'כלונס: זיון למתיחה מתפיחה', Ed: 75 * (P.D / 1e3) * 9810, Rd: (As * 500) / 1.15, ref: 'Z = 75d − 0.7P, דוח ביסוס בנס ציונה 5301-0, סעיף 4.5', unit: 'kN', note: `${size}. בלי הפחתה של העומס הקבוע. הנוסחה מדוח של אתר אחר, ויש להחליפה לפי דוח הקרקע` });
  out.push({ name: 'כלונס: זיון מינימלי', Ed: 0.005 * Ac, Rd: As, ref: 'ת"י 940, 0.5% לפי דוחות ביסוס בחרסית', unit: '', note: `נדרש ${(0.005 * Ac).toFixed(0)} ממ"ר, יש ${As.toFixed(0)}` });
  return out;
}
export const pileUtil = (l: PadRow[]) => l.reduce((m, x) => Math.max(m, x.Ed / x.Rd), 0);

/** הכלונס הקצר ביותר בקוטר הנתון שעומד בכל המצבים, ואם אין, בקוטר הבא. מספר המוטות גדל עם הקוטר */
export function sizePile(s: Shaft, l: PadLoad[], D: Design): Pile | null {
  for (let d = D.pile.D; d <= 1000; d += 100) for (let L = 6000; L <= 18000; L += 500) for (const n of [Math.max(D.pile.n, 6), 8, 10, 12, 14]) {
    const pile = { ...D.pile, D: d, L, n }; if (n < D.pile.n || pile.D + 200 > Math.min(s.L, s.W)) continue; if (l.every((q) => pileUtil(pileRows(s, q, { ...D, pile })) <= 1)) return pile;
  }
  return null;
}
