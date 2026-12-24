import { getProfile, type Profile } from './library';

/** תצוגה אחידה של חתך למודול המחברים: מידות חוסמות, עובי גוף ואגף, ומה אפשר לעשות איתו */
export interface Sec {
  p: Profile;
  h: number; b: number; tw: number; tf: number; r: number;
  /** I או H */ isI: boolean;
  /** פרופיל פתוח עם גוף ואגפים (I, H, U) */ open: boolean;
  hollow: boolean;
  round: boolean;
  angle: boolean;
  cold: boolean;
}

const cache = new Map<string, Sec>();
export function sec(name: string): Sec {
  const hit = cache.get(name);
  if (hit) return hit;
  const p = getProfile(name), d = p.dims, f = p.family;
  const isI = ['IPE', 'HEA', 'HEB', 'HEM', 'INP'].includes(f), isU = f === 'UPN' || f === 'UPE';
  const t = d.t ?? (f === 'RD' ? d.d / 2 : 0);
  const s: Sec = {
    p, h: p.props.h, b: p.props.b,
    tw: d.tw ?? t, tf: d.tf ?? t, r: d.r ?? 0,
    isI, open: isI || isU, hollow: ['RHS', 'SHS', 'CHS'].includes(f), round: f === 'CHS' || f === 'RD',
    angle: f === 'L', cold: f === 'C' || f === 'Z',
  };
  cache.set(name, s);
  return s;
}
/** גובה הגוף הישר בין רדיוסי השורש */
export const clearWeb = (s: Sec) => s.h - 2 * s.tf - 2 * s.r;
