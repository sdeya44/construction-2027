import { useSyncExternalStore } from 'react';

/** פריסת המעטפת במחשב הזה: העץ, חלונית ההקשר והמצב הממוקד. אינה חלק מהפרויקט. */
export interface Layout { /** null: לפי רוחב המסך */ tree: boolean | null; ctx: boolean; width: number; focus: boolean; /** העץ הימני: הפרויקט או אלמנטים לפי חתך */ nav: 'project' | 'sections'; /** ארבעה מבטים */ quad: boolean; /** סרגל פקודות בשורה אחת */ slim: boolean }
export const CTX_MIN = 300, CTX_MAX = 480, /** מכאן העץ פתוח מעצמו, כי נשאר למודל מספיק מקום */ WIDE = 2200;
const KEY = 'k27-shell', first: Layout = { tree: null, ctx: true, width: CTX_MIN, focus: false, nav: 'project', quad: false, slim: false };
export const clampWidth = (n: number) => (Number.isFinite(n) ? Math.min(CTX_MAX, Math.max(CTX_MIN, Math.round(n))) : CTX_MIN);
function read(): Layout {
  try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Layout>; return { tree: typeof o.tree === 'boolean' ? o.tree : null, ctx: o.ctx !== false, width: clampWidth(Number(o.width ?? CTX_MIN)), focus: o.focus === true, nav: o.nav === 'sections' ? 'sections' : 'project', quad: o.quad === true, slim: o.slim === true }; } catch { return first; }
}
let L = read(); const subs = new Set<() => void>();
export const layout = () => L;
export function setLayout(x: Partial<Layout>) { L = { ...L, ...x, ...(x.width !== undefined ? { width: clampWidth(x.width) } : {}) }; try { localStorage.setItem(KEY, JSON.stringify(L)); } catch { /* אין אחסון */ } subs.forEach((f) => f()); }
export const useLayout = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, layout);

/** מצב ממוקד: העץ מצטמצם ל-48, חלונית ההקשר נסגרת, והמודל מקבל לפחות 80% מהרוחב. פתיחה של חלונית יוצאת מהמצב. */
export const toggleFocus = () => setLayout({ focus: !L.focus });
/** בשרטוטים העץ הוא רשימת הגיליונות, ולכן הוא פתוח */
export const treeOpen = (l: Layout, width: number, sheets = false) => !l.focus && (l.tree ?? (sheets || width >= WIDE));
export const ctxOpen = (l: Layout) => !l.focus && l.ctx;
/** מצב ממוקד מוצא קודם את שתי החלוניות מהמצב הסגור, ואז משנה רק את מה שביקשו */
export const toggleTree = (open: boolean) => setLayout(L.focus ? { focus: false, tree: true } : { tree: !open });
export const toggleCtx = () => setLayout(L.focus ? { focus: false, ctx: true } : { ctx: !L.ctx });
/** פעולה שההמשך שלה בחלונית ההקשר פותחת אותה */
export const showCtx = () => { if (!ctxOpen(L)) setLayout({ focus: false, ctx: true }); };
export const toggleQuad = () => setLayout(L.quad && !L.focus ? { quad: false } : { quad: true, focus: false });
