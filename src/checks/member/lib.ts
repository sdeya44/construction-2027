/*
 * המתאם לספריית member-checks (MIT). הקובץ היחיד שמכיר אותה. יחידות: N, mm, MPa.
 * בשימוש רק הנוסחאות שלה: עקומות קריסה, χ, עומס ומומנט קריטיים, C1 ומידות גזירה. הרישום, ההנחות והשילוב הם כאן ב-ec3-member.ts.
 */
import { c1FromMomentDiagram, chi, epsilon, imperfectionFactor, mcr3Factor, ncrFlexural, resolveSection, selectBucklingCurve, selectLtbCurve, type SectionGeometry } from 'member-checks/ec3';
import { designProps } from '../../profiles/design';
import { sec } from '../../profiles/sec';

export const E = 210000, G = 81000;
export { epsilon };
export interface Shape {
  kind: 'I' | 'RHS' | 'CHS'; h: number; b: number; tw: number; tf: number; r: number; t: number;
  A: number; Iy: number; Iz: number; It: number; Iw: number; Wply: number; Wplz: number; Wely: number; Welz: number; Avy: number; Avz: number;
  /** מקדם הסטייה של עקומת הקריסה */ curve(axis: 'y' | 'z', fy: number): { name: string; a: number }; curveLT(): { name: string; a: number };
}
const memo = new Map<string, Shape | null>();
/** null: צורה שהבדיקה אינה מכסה */
export function shapeOf(name: string): Shape | null {
  const hit = memo.get(name); if (hit !== undefined) return hit;
  const s = sec(name), D = designProps(name), P = s.p.props, f = s.p.family;
  const g: SectionGeometry | null = s.isI && f !== 'INP' ? { kind: 'I', h: s.h, b: s.b, tw: s.tw, tf: s.tf, r: s.r } : f === 'RHS' ? { kind: 'RHS', h: Math.max(s.h, s.b), b: Math.min(s.h, s.b), t: s.tw } : f === 'SHS' ? { kind: 'SHS', h: s.h, t: s.tw } : f === 'CHS' ? { kind: 'CHS', d: s.h, t: s.tw } : null;
  let out: Shape | null = null;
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
