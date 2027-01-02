import { freeSet, isFrame, isGap, mark, planOf, putRows, setGap, sidesOf, spotsOf, marksFor, MARKS, setSettings, settingsOf, spots, type FreeSet, type Mark, type Spot } from '../structures/spots';
import type { Project, StructObj } from '../model/types';
import { applyObject20 } from './actions';
import { commit, get, setUi, toast, type Ui } from './store';

/** סימון חיזוקים על המודל. group: out החוץ, all הכול, או שם של ציר. free: מידות לאלמנטים חופשיים */
export interface Marking { tool: Mark; group: string; mirror: boolean; /** לחיצה על כל המפתח, ולא על חלק אחד */ whole?: boolean; /** הפתח או הפטה שעורכים: מפתח המשבצת */ pick?: string | undefined; free: FreeSet }
/** הסימון פעיל רק בתצוגת המודל, וכשלא מציירים */
export const marking = (u: Ui): Marking | null => (u.mark && u.ws === 'model' && !u.tool && !u.mode18 ? u.mark : null);

export const firstGroup = (t: Mark) => (t === 'knee' || t === 'omit' || t === 'rtruss' || t === 'col' || t === 'over' ? 'all' : 'out');
/** הכלים שיש להם מקום בפרויקט הזה */
export const toolsOf = (p: Project): Mark[] => { const l = new Set([...p.objects.flatMap((o) => marksFor(o.gen)), ...(p.elements.length ? marksFor(null) : [])]); return MARKS.map((x) => x.k).filter((k) => l.has(k)); };
export function startMarking(t?: Mark) { const u = get().ui, l = toolsOf(get().p), prev = u.mark?.tool, tool = t ?? (prev && !isFrame(prev) ? prev : l.find((k) => !isFrame(k))!); setUi({ ws: 'model', stage: null, mark: { mirror: false, free: freeSet(), ...u.mark, tool, group: firstGroup(tool), pick: undefined }, sel: [], objId: null, jointId: null, tool: null, mode18: undefined, view: { k: '3d' }, solo: null }); }

let memo: { p: Project; m: Marking; all: Spot[] } | null = null;
export function allSpots(p: Project, m: Marking): Spot[] { if (!memo || memo.p !== p || memo.m.tool !== m.tool || memo.m.free !== m.free) memo = { p, m, all: spots(p, m.tool, m.free) }; return memo.all; }
export const groupsOf = (all: Spot[]) => [...new Map(all.map((s) => [s.group, s.inner])).entries()].map(([name, inner]) => ({ name, inner }));
export function shownSpots(p: Project, m: Marking): Spot[] {
  const all = allSpots(p, m).filter((s) => { const o = get().ui.stage?.obj; return !o || !s.obj || s.obj === o; }); if (m.group === 'all') return all;
  const l = all.filter((s) => (m.group === 'out' ? !s.inner : s.group === m.group)); return l.length ? l : all;
}
export const MIRROR: readonly Mark[] = ['X', 'B', 'beam', 'truss', 'knee', 'roof', 'clad', 'door', 'window', 'opening', 'main', 'infill', 'deck'];
/** המשבצת המקבילה בקיר החיצוני שממול */
function facing(all: Spot[], s: Spot): Spot[] {
  if (isFrame(get().ui.mark?.tool ?? 'X')) { const lv = (k: string) => k.replace(/^([XY]:)?\w+:/, '$1'); return all.filter((x) => x.obj === s.obj && x.id !== s.id && lv(x.key) === lv(s.key)); }
  if (s.inner || !s.obj) return []; if (/:[LR]\d+:\d+$/.test(s.key)) { const k = s.key.replace(/([LR])(\d+:\d+)$/, (_, d: string, r: string) => (d === 'L' ? 'R' : 'L') + r); return all.filter((x) => x.obj === s.obj && x.key === k); } const cut = (k: string) => { const a = k.split(':'); return (/^[XY]$/.test(a[0]!) ? [a[0], a[1], a[3], a[4]] : a.slice(1)).join(':'); };
  return all.filter((x) => x.obj === s.obj && !x.inner && x.group !== s.group && cut(x.key) === cut(s.key));
}
const put = (list: Spot[], on: boolean): boolean => {
  const u = get().ui.mark; if (!u || !list.length) return false; const r = mark(get().p, u.tool, list, on, u.free);
  if (r.why) { toast(r.why, true); return false; } const was = get().p; commit(() => r.p); if (!on && (u.tool === 'col' || u.tool === 'main')) fell(was, r.p, u.tool, list[0]!.obj); return true;
};
/** עמוד או קורה שירדו לוקחים איתם את מה שנשען עליהם, וזה נאמר */
const fell = (a: Project, b: Project, t: Mark, id: string) => { const n = (p: Project) => { const o = p.objects.find((x) => x.id === id), q = o && planOf(o); return q ? Object.keys(t === 'main' ? {} : q.beams).length + Object.keys(q.cells).length + Object.keys(q.deck).length : 0; }, d = n(a) - n(b); if (d > 0) toast(`ירדו גם ${d} קורות, שדות ורצפות שנשארו בלי תמיכה`, false, true);
};
/** לחיצה על משבצת: מוסיפה, מחליפה חיזוק אחר, או מסירה */
export function press(id: string) {
  const s = get(), m = marking(s.ui); if (!m) return; const all = allSpots(s.p, m), q = all.find((x) => x.id === id); if (!q) return;
  // פתח או פטה שכבר קיימים: לחיצה בוחרת אותם לעריכה
  if (q.on && (isGap(m.tool) || m.tool === 'rows')) { setUi({ mark: { ...get().ui.mark!, pick: m.pick === q.key ? undefined : q.key, group: q.group } }); return; }
  if (q.why && !q.on) { toast(`${q.name}: ${q.why}`, true); return; }
  const own = m.whole ? all.filter((x) => x.obj === q.obj && x.cell === q.cell && (q.on ? x.on : !x.why)) : [q];
  const had = isGap(m.tool) ? new Set(all.filter((x) => x.on).map((x) => x.key)) : null;
  const done = put([...new Set([...own, ...(m.mirror && MIRROR.includes(m.tool) ? own.flatMap((x) => facing(all, x)).filter((x) => q.on || !x.why) : [])])], !q.on);
  if (done && had) { const n = allSpots(get().p, m).find((x) => x.on && x.obj === q.obj && x.cell === q.cell && !had.has(x.key)); if (n) setUi({ mark: { ...get().ui.mark!, pick: n.key } }); }
}
export const fill = (on: boolean) => { const m = marking(get().ui); if (m) put(shownSpots(get().p, m).filter((s) => s.on !== on && (!on || (!s.why && !s.other))), on); };
/** מה שכבר קיים מקבל את ההגדרה שנבחרה עכשיו */
export const restyle = (l: Spot[]) => put(l, true);
/** המבנה שהגדרות הכלי שלו מוצגות. בשלבי ההקמה: המבנה שמקימים */
export const markedObj = (p: Project, t: Mark): StructObj | undefined => { const id = get().ui.stage?.obj; return p.objects.find((o) => o.id === id && marksFor(o.gen).includes(t)) ?? p.objects.find((o) => marksFor(o.gen).includes(t)); };
export function change(t: Mark, d: Parameters<typeof setSettings>[1]) {
  const s = get(), u = s.ui.mark!, o = markedObj(s.p, t); if (!o) { setUi({ mark: { ...u, free: { ...u.free, ...d } as FreeSet } }); return; }
  applyObject20(o, setSettings(o, d), `mark-${o.id}-${Object.keys(d).join()}`);
}
/** עריכת פתח אחד. הכול נבדק מחדש, ואם אין מקום לא משתנה דבר */
export function editGap(o: StructObj, id: string, d: Parameters<typeof setGap>[2]) {
  const n = setGap(o, id, d), bad = spotsOf(n, 'door').find((s) => s.room?.id === id)?.why; if (bad) { toast(`לא שונה. ${bad}`, true); return; }
  applyObject20(o, setGap(o, id, d), `gap-${o.id}-${id}-${Object.keys(d).join()}`);
}
export function dropGap(s: Spot) { const u = get().ui.mark; if (u && put([s], false)) setUi({ mark: { ...u, pick: undefined } }); }
export function editRows(o: StructObj, side: string, rows: number[] | null) { applyObject20(o, putRows(o, side, rows && [...rows].sort((a, b) => a - b)), `rows-${o.id}-${side}`); }
export { MARKS, settingsOf, sidesOf };
