import { freeSet, mark, marksFor, MARKS, setSettings, settingsOf, spots, type FreeSet, type Mark, type Spot } from '../structures/spots';
import type { Project, StructObj } from '../model/types';
import { applyObject20 } from './actions';
import { commit, get, setUi, toast, type Ui } from './store';

/** סימון חיזוקים על המודל. group: out החוץ, all הכול, או שם של ציר. free: מידות לאלמנטים חופשיים */
export interface Marking { tool: Mark; group: string; mirror: boolean; /** לחיצה על כל המפתח, ולא על חלק אחד */ whole?: boolean; free: FreeSet }
/** הסימון פעיל רק בתצוגת המודל, וכשלא מציירים */
export const marking = (u: Ui): Marking | null => (u.mark && u.ws === 'model' && !u.tool && !u.mode18 ? u.mark : null);

export const firstGroup = (t: Mark) => (t === 'knee' || t === 'omit' || t === 'rtruss' ? 'all' : 'out');
/** הכלים שיש להם מקום בפרויקט הזה */
export const toolsOf = (p: Project): Mark[] => { const l = new Set([...p.objects.flatMap((o) => marksFor(o.gen)), ...(p.elements.length ? marksFor(null) : [])]); return MARKS.map((x) => x.k).filter((k) => l.has(k)); };
export function startMarking(t?: Mark) { const u = get().ui, l = toolsOf(get().p), tool = t ?? u.mark?.tool ?? l[0]!; setUi({ ws: 'model', mark: { mirror: false, free: freeSet(), ...u.mark, tool, group: firstGroup(tool) }, sel: [], objId: null, jointId: null, tool: null, mode18: undefined, view: { k: '3d' }, solo: null }); }

let memo: { p: Project; m: Marking; all: Spot[] } | null = null;
export function allSpots(p: Project, m: Marking): Spot[] { if (!memo || memo.p !== p || memo.m.tool !== m.tool || memo.m.free !== m.free) memo = { p, m, all: spots(p, m.tool, m.free) }; return memo.all; }
export const groupsOf = (all: Spot[]) => [...new Map(all.map((s) => [s.group, s.inner])).entries()].map(([name, inner]) => ({ name, inner }));
export function shownSpots(p: Project, m: Marking): Spot[] {
  const all = allSpots(p, m); if (m.group === 'all') return all;
  const l = all.filter((s) => (m.group === 'out' ? !s.inner : s.group === m.group)); return l.length ? l : all;
}
export const MIRROR: readonly Mark[] = ['X', 'B', 'beam', 'truss', 'knee', 'roof', 'clad'];
/** המשבצת המקבילה בקיר החיצוני שממול */
function facing(all: Spot[], s: Spot): Spot[] {
  if (s.inner || !s.obj) return []; if (/:[LR]\d+:\d+$/.test(s.key)) { const k = s.key.replace(/([LR])(\d+:\d+)$/, (_, d: string, r: string) => (d === 'L' ? 'R' : 'L') + r); return all.filter((x) => x.obj === s.obj && x.key === k); } const cut = (k: string) => { const a = k.split(':'); return (/^[XY]$/.test(a[0]!) ? [a[0], a[1], a[3], a[4]] : a.slice(1)).join(':'); };
  return all.filter((x) => x.obj === s.obj && !x.inner && x.group !== s.group && cut(x.key) === cut(s.key));
}
const put = (list: Spot[], on: boolean): boolean => {
  const u = get().ui.mark; if (!u || !list.length) return false; const r = mark(get().p, u.tool, list, on, u.free);
  if (r.why) { toast(r.why, true); return false; } commit(() => r.p); return true;
};
/** לחיצה על משבצת: מוסיפה, מחליפה חיזוק אחר, או מסירה */
export function press(id: string) {
  const s = get(), m = marking(s.ui); if (!m) return; const all = allSpots(s.p, m), q = all.find((x) => x.id === id); if (!q) return;
  if (q.why && !q.on) { toast(`${q.name}: ${q.why}`, true); return; }
  const own = m.whole ? all.filter((x) => x.obj === q.obj && x.cell === q.cell && (q.on ? x.on : !x.why)) : [q];
  put([...new Set([...own, ...(m.mirror && MIRROR.includes(m.tool) ? own.flatMap((x) => facing(all, x)).filter((x) => q.on || !x.why) : [])])], !q.on);
}
export const fill = (on: boolean) => { const m = marking(get().ui); if (m) put(shownSpots(get().p, m).filter((s) => s.on !== on && (!on || (!s.why && !s.other))), on); };
/** המבנה שהגדרות הכלי שלו מוצגות */
export const markedObj = (p: Project, t: Mark): StructObj | undefined => p.objects.find((o) => marksFor(o.gen).includes(t));
export function change(t: Mark, d: Parameters<typeof setSettings>[1]) {
  const s = get(), u = s.ui.mark!, o = markedObj(s.p, t); if (!o) { setUi({ mark: { ...u, free: { ...u.free, ...d } as FreeSet } }); return; }
  applyObject20(o, setSettings(o, d), `mark-${o.id}-${Object.keys(d).join()}`);
}
export { MARKS, settingsOf };
