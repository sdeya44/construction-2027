/*
 * קיר שמחופה בחלקו. הקיר הוא מצולע אחד, ובתוכו מלבנים פתוחים: x לאורך השפה התחתונה, z כלפי מעלה.
 * מכאן קוראים הלוחות, הפחים, הרוח והעומסים, כדי שכולם יראו אותו קיר.
 */
export type P2 = [number, number];
export interface Bare { x0: number; x1: number; z0: number; z1: number }
export interface Piece { poly: P2[]; a: number; b: number; lo: number; hi: number }

export const areaOf2 = (p: P2[]) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]!; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
/** חיתוך מצולע קמור או קעור-אנכית בקו אחד */
export function clip(poly: P2[], axis: 0 | 1, lim: number, keepLess: boolean): P2[] {
  const out: P2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!, ia = keepLess ? a[axis] <= lim + 1e-6 : a[axis] >= lim - 1e-6, ib = keepLess ? b[axis] <= lim + 1e-6 : b[axis] >= lim - 1e-6;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (lim - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out.filter((q, i) => { const r = out[(i + 1) % out.length]!; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.5; });
}
/** רצועות אנכיות, ובכל אחת קטעי הגובה הסגורים */
export function bands(poly: P2[], bare: Bare[]): { a: number; b: number; iv: P2[] }[] {
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.min(...zs), hi = Math.max(...zs);
  const cuts = [...new Set([x0, x1, ...bare.flatMap((r) => [r.x0, r.x1]).filter((x) => x > x0 + 1 && x < x1 - 1)])].sort((a, b) => a - b), out: { a: number; b: number; iv: P2[] }[] = [];
  cuts.slice(1).forEach((b, i) => {
    const a = cuts[i]!; let iv: P2[] = [[lo, hi]];
    for (const r of bare) if (r.x0 <= a + 1 && r.x1 >= b - 1) iv = iv.flatMap(([p, q]): P2[] => [[p, Math.min(q, r.z0)], [Math.max(p, r.z1), q]]).filter(([p, q]) => q - p > 1);
    const last = out[out.length - 1]; if (last && JSON.stringify(last.iv) === JSON.stringify(iv)) last.b = b; else out.push({ a, b, iv });
  });
  return out;
}
/** החלקים הסגורים. בלי מלבנים פתוחים: המצולע עצמו */
export function pieces(poly: P2[], bare: Bare[] = []): Piece[] {
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]); if (!bare.length) return [{ poly, a: Math.min(...xs), b: Math.max(...xs), lo: Math.min(...zs), hi: Math.max(...zs) }];
  return bands(poly, bare).flatMap(({ a, b, iv }) => iv.map(([lo, hi]) => ({ poly: clip(clip(clip(clip(poly, 0, a, false), 0, b, true), 1, lo, false), 1, hi, true), a, b, lo, hi }))).filter((p) => p.poly.length > 2 && areaOf2(p.poly) > 2e4);
}
/** רוחב הכיסוי על הפטה מעבר לציר שלה, בשפת החיפוי */
export const LIP = 30;
