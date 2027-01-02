/*
 * המתאם לספריית member-checks (MIT). הקובץ היחיד שמכיר אותה. יחידות: N, mm, MPa.
 * בשימוש רק הנוסחאות שלה: עקומות קריסה, χ, עומס ומומנט קריטיים, C1 ומידות גזירה. הרישום, ההנחות והשילוב הם כאן ב-ec3-member.ts.
 */
import { c1FromMomentDiagram, chi, epsilon, imperfectionFactor, mcr3Factor, ncrFlexural, resolveSection, selectBucklingCurve, selectLtbCurve, type SectionGeometry } from 'member-checks/ec3';
import { channel, designProps } from '../../profiles/design';
import { sec } from '../../profiles/sec';

export const E = 210000, G = 81000;
export { epsilon };
export interface Shape {
  kind: 'I' | 'U' | 'RHS' | 'CHS'; h: number; b: number; tw: number; tf: number; r: number; t: number;
  A: number; Iy: number; Iz: number; It: number; Iw: number; Wply: number; Wplz: number; Wely: number; Welz: number; Avy: number; Avz: number;
  /** מקדם הסטייה של עקומת הקריסה */ curve(axis: 'y' | 'z', fy: number): { name: string; a: number }; curveLT(): { name: string; a: number };
  /** פרופיל U, מרחקים ממרכז הגזירה: y0 למרכז הכובד, ea לציר השרטוט. Wf, Wfe: מודול פלסטי ואלסטי של אגף אחד */ u?: { y0: number; ea: number; ys: number; Wf: number; Wfe: number };
}
const centre = (o: { u: number; v: number }[]) => { let A = 0, S = 0; o.forEach((a, i) => { const b = o[(i + 1) % o.length]!, c = a.u * b.v - b.u * a.v; A += c / 2; S += ((a.u + b.u) * c) / 6; }); return S / A; };
const memo = new Map<string, Shape | null>();
/** null: צורה שהבדיקה אינה מכסה */
export function shapeOf(name: string): Shape | null {
  const hit = memo.get(name); if (hit !== undefined) return hit;
  const s = sec(name), D = designProps(name), P = s.p.props, f = s.p.family;
  const g: SectionGeometry | null = s.isI && f !== 'INP' ? { kind: 'I', h: s.h, b: s.b, tw: s.tw, tf: s.tf, r: s.r } : f === 'RHS' ? { kind: 'RHS', h: Math.max(s.h, s.b), b: Math.min(s.h, s.b), t: s.tw } : f === 'SHS' ? { kind: 'SHS', h: s.h, t: s.tw } : f === 'CHS' ? { kind: 'CHS', d: s.h, t: s.tw } : null;
  let out: Shape | null = null;
  // כל העקומות של U הן c (טבלה 6.2), ובקריסה צידית d (טבלה 6.4, חתכים אחרים). Avz לפי 6.2.6(3). ב-UPN האגף משופע והמתאר בעובי ממוצע, ולכן יש תקרה למודולים הפלסטיים ול-Iw
  if ((f === 'UPN' || f === 'UPE') && D.It) {
    const { e0, Iw } = channel(s.p.dims), o = s.p.outline.outer, lo = Math.min(...o.map((q) => q.u)), ys = centre(o) - lo;
    out = { kind: 'U', h: s.h, b: s.b, tw: s.tw, tf: s.tf, r: s.r, t: s.tw, A: P.area, Iy: P.Iy, Iz: P.Iz, It: D.It, Iw: Iw * (f === 'UPN' ? 0.85 : 1), Wply: f === 'UPN' ? Math.min(D.Wply, 1.18 * P.Wy) : D.Wply, Wplz: f === 'UPN' ? Math.min(D.Wplz, 1.9 * P.Wz) : D.Wplz, Wely: P.Iy / (s.h / 2), Welz: Math.min(P.Wz, P.Iz / (s.b - ys)), Avy: 2 * (s.b - s.tw - s.r) * s.tf, Avz: P.area - 2 * s.b * s.tf + (s.tw + s.r) * s.tf,
      curve: () => ({ name: 'c', a: imperfectionFactor('c') }), curveLT: () => ({ name: 'd', a: imperfectionFactor('d') }), u: { y0: e0 + ys - s.tw / 2, ea: e0 + s.b / 2 - s.tw / 2, ys, Wf: (s.tf * s.b ** 2) / 4, Wfe: (s.tf * s.b ** 2) / 6 } };
  }
  // RHS ששוכב על הצד: הציר החזק אינו ציר הגובה. עדיין לא נתמך
  if (g && D.It && !(f === 'RHS' && s.h < s.b)) {
    const fab = g.kind === 'I' ? 'rolled' as const : 'coldFormed' as const, av = 'h' in g && g.kind === 'I' ? resolveSection(g, {}, { fabrication: fab }).properties : null, kind = g.kind === 'I' ? 'I' : g.kind === 'CHS' ? 'CHS' : 'RHS';
    out = {
      kind, h: s.h, b: s.b, tw: s.tw, tf: s.tf, r: s.r, t: s.tw, A: P.area, Iy: P.Iy, Iz: P.Iz, It: D.It, Iw: D.Iw ?? 0, Wply: D.Wply, Wplz: D.Wplz, Wely: P.Iy / (s.h / 2), Welz: P.Iz / (s.b / 2), // 6.2.6(3): צינור מלבני A·h/(b+h), עגול 2A/π. ברדיוס של דופן עבה הספרייה דוחה צינורות קטנים, ולכן כאן במפורש
      Avy: av?.Avy ?? (kind === 'CHS' ? (2 * P.area) / Math.PI : (P.area * s.b) / (s.b + s.h)), Avz: av?.Avz ?? (kind === 'CHS' ? (2 * P.area) / Math.PI : (P.area * s.h) / (s.b + s.h)),
      curve: (axis, fy) => { const n = selectBucklingCurve(g, fab, fy, axis); return { name: n, a: imperfectionFactor(n) }; }, curveLT: () => { const n = selectLtbCurve(g, fab, 'general'); return { name: n, a: imperfectionFactor(n) }; },
    };
  }
  memo.set(name, out); return out;
}
export const Ncr = (I: number, L: number) => ncrFlexural(E, I, L);
/** 6.3.1.2: χ. מתחת לתמירות 0.2 אין הפחתה */
export const reduction = (lam: number, a: number) => (lam <= 0.2 ? 1 : chi(lam, a));
export const Mcr = (s: Shape, L: number, C1: number, C2 = 0, zg = 0) => mcr3Factor({ E, G, Iz: s.Iz, It: s.It, Iw: s.Iw, L, C1, C2, zg });
export const c1Of = (st: { x: number; My: number }[]) => c1FromMomentDiagram(st);
/** 6.3.1.4: קריסה בכיפוף עם פיתול של חתך עם ציר סימטריה אחד, y. Lt: המרחק בין תמיכות שמונעות סיבוב */
export function ncrTF(s: Shape, Ly: number, Lt: number): number {
  if (!s.u) return Infinity; const i2 = (s.Iy + s.Iz) / s.A + s.u.y0 ** 2, NT = (G * s.It + (Math.PI ** 2 * E * s.Iw) / Lt ** 2) / i2, Ny = Ncr(s.Iy, Ly), q = NT / Ny, k = s.u.y0 ** 2 / i2;
  return (Ny / (2 * (1 - k))) * (1 + q - Math.sqrt((1 - q) ** 2 + 4 * k * q));
}
