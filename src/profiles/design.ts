import { builtinRow, getProfile } from './library';
import { onCatalogChange } from './userCatalog';
import { signedArea, type Outline, type P2 } from './section';

/*
 * מאפייני חתך לתכן ולאנליזה, מעבר לטבלת הקטלוג: פלסטיים, פיתול, עיוות ומכפלת אינרציה.
 * לכל ערך נרשם מקור. ערך שאין לו שיטה מתאימה הוא null ולא אפס.
 */
export type PropSource = 'catalog' | 'outline' | 'formula' | null;
export interface DesignProps {
  /** mm³ */ Wply: number; Wplz: number;
  /** mm⁴ */ Iyz: number; It: number | null;
  /** mm⁶ */ Iw: number | null;
  source: { Wply: PropSource; Wplz: PropSource; Iyz: PropSource; It: PropSource; Iw: PropSource };
}

const cut = (p: P2[], k: 'u' | 'v', c: number, above: boolean): P2[] => {
  const o: P2[] = [], s = above ? 1 : -1;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]!, da = s * (a[k] - c), db = s * (b[k] - c); if (da >= 0) o.push(a); if (da > 0 !== db > 0 && da !== db) { const t = da / (da - db); o.push({ u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t }); } });
  return o;
};
/** שטח ומומנט סטטי של החלק מעל c, כולל חורים */
function part(o: Outline, k: 'u' | 'v', c: number, above: boolean): { A: number; S: number } {
  let A = 0, S = 0;
  const add = (poly: P2[], sg: number) => { const q = cut(poly, k, c, above); if (q.length < 3) return; const d = Math.sign(signedArea(poly)) * sg; q.forEach((a, i) => { const b = q[(i + 1) % q.length]!, x = (a.u * b.v - b.u * a.v) * d; A += x / 2; S += ((a[k] + b[k]) * x) / 6; }); };
  add(o.outer, 1); for (const h of o.holes) add(h, -1);
  return { A, S: S - A * c };
}
function plastic(o: Outline, k: 'u' | 'v'): number {
  const x = o.outer.map((q) => q[k]); let lo = Math.min(...x), hi = Math.max(...x);
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (part(o, k, m, true).A > part(o, k, m, false).A) lo = m; else hi = m; }
  const c = (lo + hi) / 2; return part(o, k, c, true).S - part(o, k, c, false).S;
}
function product(o: Outline): number {
  let A = 0, Su = 0, Sv = 0, I = 0;
  const add = (p: P2[], sg: number) => { const d = Math.sign(signedArea(p)) * sg; p.forEach((a, i) => { const b = p[(i + 1) % p.length]!, c = (a.u * b.v - b.u * a.v) * d; A += c / 2; Su += ((a.u + b.u) * c) / 6; Sv += ((a.v + b.v) * c) / 6; I += ((a.u * b.v + 2 * a.u * a.v + 2 * b.u * b.v + b.u * a.v) * c) / 24; }); };
  add(o.outer, 1); for (const h of o.holes) add(h, -1);
  return I - (Su * Sv) / A;
}

/** פרופיל U לפי קו אמצע הדופן. e0: מאמצע הגוף עד מרכז הגזירה, בצד שמול האגפים. נבדק מול הטבלה של SCI P385 נספח A */
export function channel(d: Record<string, number>): { e0: number; Iw: number } {
  const b = d.b! - d.tw! / 2, h = d.h! - d.tf!, F = 6 * b * d.tf! + h * d.tw!;
  return { e0: (3 * b * b * d.tf!) / F, Iw: ((d.tf! * b ** 3 * h * h) / 12) * ((3 * b * d.tf! + 2 * h * d.tw!) / F) };
}
const cache = new Map<string, DesignProps>();
onCatalogChange(() => cache.clear());
export function designProps(name: string): DesignProps {
  const P = getProfile(name), hit = cache.get(P.name); if (hit) return hit;
  const o = P.outline, d = P.dims, f = P.family, row = builtinRow(P.name), isI = ['IPE', 'HEA', 'HEB', 'HEM'].includes(f);
  let It: number | null = row?.It ?? null, from: PropSource = It === null ? null : 'catalog', Iw: number | null = null, wf: PropSource = null;
  const formula = (x: number) => { It = x; from = 'formula'; };
  if (It === null) {
    // EN 10365 נספח: פרופיל I עם רדיוסי שורש
    if (isI) { const { h, b, tw, tf, r } = d as Record<'h' | 'b' | 'tw' | 'tf' | 'r', number>, a = -0.042 + (0.2204 * tw) / tf + (0.1355 * r) / tf - (0.0865 * r * tw) / tf ** 2 - (0.0725 * tw * tw) / tf ** 2, D = ((tf + r) ** 2 + (r + 0.25 * tw) * tw) / (2 * r + tf); formula((2 / 3) * b * tf ** 3 * (1 - (0.63 * tf) / b) + ((h - 2 * tf) * tw ** 3) / 3 + 2 * a * D ** 4); }
    else if (f === 'C' || f === 'Z' || f === 'L') { const t = d.t!, L = P.props.area / t; formula((L * t ** 3) / 3); }
    else if (f === 'CHS') formula(2 * P.props.Iy);
    else if (f === 'RD') formula((Math.PI * d.d! ** 4) / 32);
    else if (f === 'PL') { const a = Math.max(d.b!, d.t!), t = Math.min(d.b!, d.t!); formula(a * t ** 3 * (1 / 3 - 0.21 * (t / a) * (1 - t ** 4 / (12 * a ** 4)))); }
    else if (f === 'RHS' || f === 'SHS') { const h = d.h! - d.t!, b = d.b! - d.t!; formula((2 * d.t! * h * h * b * b) / (h + b)); }
  }
  if (isI) { Iw = (P.props.Iz * (d.h! - d.tf!) ** 2) / 4; wf = 'formula'; }
  else if (['CHS', 'RD', 'L', 'PL'].includes(f)) { Iw = 0; wf = 'formula'; }
  /* UPN: האגף משופע, והנוסחה היא לאגף בעובי קבוע */
  else if (f === 'UPE') { Iw = channel(d).Iw; wf = 'formula'; }
  // קשת השורש במתאר היא מצולע, ולכן בפרופיל I החישוב הוא בנוסחה המדויקת
  let Wply = plastic(o, 'v');
  if (isI) { const { h, b, tw, tf, r } = d as Record<'h' | 'b' | 'tw' | 'tf' | 'r', number>, hw = h - 2 * tf; Wply = b * tf * (h - tf) + (tw * hw * hw) / 4 + 4 * (1 - Math.PI / 4) * r * r * (hw / 2 - (r * (10 - 3 * Math.PI)) / (12 - 3 * Math.PI)); }
  const out: DesignProps = { Wply, Wplz: plastic(o, 'u'), Iyz: product(o), It, Iw, source: { Wply: isI ? 'formula' : 'outline', Wplz: 'outline', Iyz: 'outline', It: from, Iw: wf } };
  // חתך סימטרי: מכפלת האינרציה היא אפס בדיוק ולא שארית נומרית
  if (Math.abs(out.Iyz) < 1e-6 * P.props.Iy) out.Iyz = 0;
  cache.set(P.name, out); return out;
}
