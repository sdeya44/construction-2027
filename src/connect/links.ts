import { nativeDimensions } from './parametric';
import type { ConnChoice, ConnParams, ParamBound, ParamLimit, ParamLink } from '../model/types';
import { sec as secOf } from '../profiles/sec';
import { BOLT_SIZES, holeD } from './builder';
import type { ConnParamDef, ConnType } from './conntype';
import type { Site } from './site';

/*
 * קשרים בין מידות. הקשר נשמר בבחירת המחבר ומחושב לפני הבנייה, ולכן הבנייה, הבדיקות והשרטוטים מקבלים מספרים רגילים.
 * פרט בלי קשרים מתנהג בדיוק כמו קודם.
 */
export interface Source { key: string; name: string; /** profile: מהפרופיל. bolt: מהבורג. dim: מידה אחרת של הפרט */ from: 'profile' | 'bolt' | 'dim' }
const SITE: [string, string, 'sec' | 'main', 'h' | 'b' | 'tw' | 'tf'][] = [
  ['h', 'גובה האלמנט המחובר', 'sec', 'h'], ['b', 'רוחב האלמנט המחובר', 'sec', 'b'], ['tw', 'עובי הגוף של האלמנט המחובר', 'sec', 'tw'], ['tf', 'עובי האגף של האלמנט המחובר', 'sec', 'tf'],
  ['mh', 'גובה הנושא', 'main', 'h'], ['mb', 'רוחב הנושא', 'main', 'b'], ['mtw', 'עובי הגוף של הנושא', 'main', 'tw'], ['mtf', 'עובי האגף של הנושא', 'main', 'tf'],
];
/** שמות הנתונים מתחילים ב-$, כדי שלא יתנגשו בפרמטר של סוג המחבר (למשל t או g) */
export const given = (s: Site, p: ConnParams): Record<string, number> => {
  const out: Record<string, number> = {}; for (const [k, , who, q] of SITE) { const m = who === 'sec' ? s.sec : s.main; if (m) out[`$${k}`] = secOf(m.profile)[q]; }
  if (typeof p.d === 'number' && BOLT_SIZES.includes(p.d)) out.$d0 = holeD(p.d); return out;
};
const isDim = (d: ConnParamDef) => d.kind === 'mm';
/** מידות שאפשר לקשור: מ"מ בלבד. כמות, קוטר ופרופיל בוחרים מרשימה */
export const linkable = (t: ConnType, k: string): boolean => t.params.some((d) => d.key === k && isDim(d));
export function sources(t: ConnType, s: Site): Source[] {
  const round = secOf(s.sec.profile).round;
  return [...SITE.filter(([k, , who]) => (who === 'sec' || s.main) && !(round && k === 'b')).map(([k, name]): Source => ({ key: `$${k}`, name: round && k === 'h' ? 'קוטר האלמנט המחובר' : name, from: 'profile' })), ...(t.params.some((d) => d.kind === 'bolt' && d.key === 'd') ? [{ key: '$d0', name: 'קוטר הקדח', from: 'bolt' as const }] : []), ...t.params.filter(isDim).map((d): Source => ({ key: d.key, name: d.label, from: 'dim' }))];
}
export const nameOf = (t: ConnType, s: Site, k: string): string => sources(t, s).find((x) => x.key === k)?.name ?? t.params.find((d) => d.key === k)?.label ?? k;
/** k נקבע, ישירות או בשרשרת, לפי on */
export function follows(links: Record<string, ParamLink> | undefined, k: string, on: string): boolean {
  const seen = new Set<string>(); for (let q = links?.[k]; q && !seen.has(q.s); q = links?.[q.s]) { if (q.s === on) return true; seen.add(q.s); } return false;
}
export const fed = (links: Record<string, ParamLink> | undefined, k: string): string[] => Object.keys(links ?? {}).filter((x) => links![x]!.s === k);
const r10 = (x: number) => Math.round(x * 10) / 10;
/** מידה מתקבלת בצעד שאפשר לייצר: מילימטר שלם, וחצי מ"מ רק בריתוך */
export function apply(l: ParamLink, src: number, d?: ConnParamDef): number { const x = l.f * src + l.c; return l.r5 ? Math.ceil(x / 5 - 1e-6) * 5 : d?.step !== undefined && d.step < 1 ? Math.round(x / d.step) * d.step : Math.round(x); }

/** מידות אחרי הקשרים. נעולות מוחזרות לערך שנקבע. שגיאה: קשר למידה שאינה קיימת, או מעגל */
export function settle(t: ConnType, s: Site, p: ConnParams, c: ConnChoice | null | undefined): { params: ConnParams; error?: string } {
  if(c?.drives&&Object.keys(c.drives).length){try{return {params:nativeDimensions(t,s,p,c)}}catch(e){return {params:p,error:(e as Error).message}}}
  if (!c?.links && !c?.locked?.length) return { params: p };
  const out = { ...p }; for (const k of c.locked ?? []) if (c.params?.[k] !== undefined) out[k] = c.params[k]!;
  const env = given(s, out), links = c.links ?? {}, done = new Set<string>(), busy = new Set<string>(); let error: string | undefined;
  const value = (k: string): number => {
    if (k in env) return env[k]!; const l = links[k], d = t.params.find((x) => x.key === k); if (!d || !isDim(d)) throw new Error(`הקשר נשען על מידה שאינה קיימת בסוג הזה`);
    if (!l || done.has(k)) return Number(out[k]); if (busy.has(k)) throw new Error('הקשרים יוצרים מעגל'); busy.add(k); const x = apply(l, value(l.s), d); if (!Number.isFinite(x)) throw new Error('הקשר אינו נותן מספר'); out[k] = x; done.add(k); busy.delete(k); return x;
  };
  // קשר של סוג אחר, למשל אחרי החלפת סוג, אינו נוגע לפרט הזה
  for (const k of Object.keys(links)) if (linkable(t, k)) try { value(k); } catch (e) { error ??= `${nameOf(t, s, k)}: ${(e as Error).message}`; busy.clear(); }
  return { params: out, ...(error ? { error } : {}) };
}

export interface Broken { key: string; side: 'min' | 'max'; value: number; bound: number; rule: ParamBound }
export const boundOf = (b: ParamBound, s: Site, p: ConnParams): number => (b[0] === 'num' ? b[1] : b[1] * (given(s, p)[b[0]] ?? Number(p[b[0]])));
export function broken(t: ConnType, s: Site, p: ConnParams, limits: Record<string, ParamLimit> | undefined): Broken[] {
  const out: Broken[] = [];
  for (const [key, l] of Object.entries(limits ?? {})) { if (!linkable(t, key)) continue; const value = Number(p[key]); for (const side of ['min', 'max'] as const) { const rule = l[side]; if (!rule) continue; const bound = boundOf(rule, s, p); if (Number.isFinite(bound) && (side === 'min' ? value < bound - 0.05 : value > bound + 0.05)) out.push({ key, side, value, bound: r10(bound), rule }); } }
  return out;
}

// ───────── ניסוח ─────────
const n2 = (x: number) => String(Math.round(x * 100) / 100);
export const boundText = (t: ConnType, s: Site, b: ParamBound): string => (b[0] === 'num' ? `${n2(b[1])} מ"מ` : b[1] === 1 ? nameOf(t, s, b[0]) : `${n2(b[1])} × ${nameOf(t, s, b[0])}`);
export const brokenText = (t: ConnType, s: Site, b: Broken): string => `${nameOf(t, s, b.key)} ${n2(b.value)} מ"מ, והכלל דורש ${b.side === 'min' ? 'לפחות' : 'לכל היותר'} ${n2(b.bound)}${b.rule[0] === 'num' ? '' : ` (${boundText(t, s, b.rule)})`}`;
export function linkText(t: ConnType, s: Site, l: ParamLink): string {
  const n = nameOf(t, s, l.s), a = l.f === 1 ? (l.c ? n : `שווה ל${n}`) : `${n2(l.f)} × ${n}`; return `${a}${l.c ? ` ${l.c > 0 ? 'ועוד' : 'פחות'} ${n2(Math.abs(l.c))}` : ''}${l.r5 ? ', מעוגל ל-5' : ''}`;
}
/** ניסוחים אפשריים לקשר, מהקרוב לערך הקיים. כולם מחושבים מהמידות שעל המסך */
export function suggest(value: number, src: number, s: string): ParamLink[] {
  const out: ParamLink[] = [], add = (f: number, c: number) => { if (Number.isFinite(f) && f > 0 && !out.some((x) => x.f === f && x.c === c)) out.push({ s, f, c }); };
  if (Math.abs(value - src) < 0.6) add(1, 0); const f = Math.round((value / src) * 20) / 20, c = Math.round(value - src);
  if (f >= 0.05 && f <= 12 && f !== 1) add(f, 0); if (c && Math.abs(c) <= 200) add(1, c); add(1, 0);
  return out.sort((a, b) => Math.abs(a.f * src + a.c - value) - Math.abs(b.f * src + b.c - value) || (a.c ? 1 : 0) - (b.c ? 1 : 0)).slice(0, 3);
}
/** ערך שמקיים את הגבול, לכפתור התיקון */
export const mend = (b: Broken): number => (b.side === 'min' ? Math.ceil(b.bound / 5 - 1e-6) * 5 : Math.floor(b.bound / 5 + 1e-6) * 5 || Math.floor(b.bound));
