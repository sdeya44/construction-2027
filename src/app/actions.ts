import { refit, rehold, reseat, setLevel } from '../structures/level';
import { MIN_PIECE, piecesOf, rekeyPieces, renameJoints, renameKey, rootOf } from '../model/pieces';
import {blockedTypes,getCuration} from './catalog-curation';
import { setValue, valueOf, type Value } from '../basis';
import { makeApproval } from '../approval';
import { makeExternal, type NewExternal } from '../external';
import { record, statuses } from '../checks/centre';
import { strengthen } from '../connect/design';
import type { ForcesStatus } from '../analysis/contract';
import { allElems, orphans, statusOf } from '../connect/engine';
import { FAMILY_NAME } from '../connect/registry';
import { isStudio } from '../connect/studio';
import { applyStudio, compute, computeStale, sizeStudio } from './connector';
import { uid } from '../core/ids';
import { add, dist, dot, norm, scale, sub, type Vec3 } from '../core/vec';
import { frameKey, parseForces } from '../connect/forces';
import type { BucklingInput, Twin, ConnChoice, ConnParams, BoltEdit, Elem, Family, Fixity, IssueFix, JointComp, LibraryItem, ParamBound, ParamLink, PlateEdit, Project, Role, Steel, StructObj, SurfaceSetting } from '../model/types';
import { buildStructure, defaultParams, generatorOf, keepIds } from '../structures';
import { regridded } from '../structures/spots';
import { addFirst, axisIds, dropFirst, reconcile } from '../structures/axes';
import { Reader } from '../structures/kit';
import { addShared, dropShared, validDefinition } from './library';
import { canCommitBatch, planBatch } from './batch';
import { standardChoice } from './standard';
import { commit, get, openJoint, releaseRefusals, select, setUi, toast } from './store';

/*
 * כל הפעולות על הפרויקט. החלוניות קוראות לפעולות האלה בלבד.
 */
const rid = rootOf;

// ───────── מבנים ─────────
export function addStructure(gen: string) {
  const g = generatorOf(gen), p = get().p, id = uid('s'), n = p.objects.filter((o) => o.gen === gen).length;
  // מבנה נוסף נכנס ליד הקיימים ולא עליהם
  const x = p.objects.reduce((m, o) => { const b = buildStructure(o, p.settings.stockLength).elems; return Math.max(m, ...b.flatMap((e) => [e.a.x, e.b.x])); }, p.objects.length ? -Infinity : -6000);
  const o: StructObj = { id, gen, name: n ? `${g.name} ${n + 1}` : g.name, origin: { x: Math.ceil((x + 6000) / 1000) * 1000, y: 0, z: 0 }, rot: 0, params: defaultParams(g) };
  commit((q) => ({ ...q, objects: [...q.objects, o] })); setUi({ dialog: null, ws: 'model', sel: [], objId: id, view: { k: '3d' }, solo: null });
}
export const patchObj = (id: string, f: Partial<StructObj>, key = '') => commit((p) => ({ ...p, objects: p.objects.map((o) => (o.id === id ? { ...o, ...f } : o)) }), key);
export const withParam = (o: StructObj, k: string, v: number | string | boolean | number[], stock?: number): StructObj => {
  const n = { ...o, params: { ...o.params, [k]: v } }; if (!Array.isArray(v)) return keepIds(o, n, stock);
  const rd = (x: StructObj) => new Reader(x, generatorOf(o.gen).params).spans(k), old = rd(o), now = rd(n);
  return keepIds(o, regridded(o, { ...n, axes: { ...o.axes, [k]: reconcile(axisIds(o, k, old.length), old, now) } }), stock);
};
/** כמה הגדרות יושבות על אלמנטים שהיו במבנה ונעלמו בשינוי */
function lostSettings(p: Project, old: StructObj, now: StructObj): number {
  const ids = (o: StructObj) => buildStructure(o, p.settings.stockLength).elems.map((e) => e.id), left = new Set(ids(now)), gone = new Set(ids(old).filter((x) => !left.has(x))); if (!gone.size) return 0;
  return [p.overrides, p.splices, p.joints, p.loads, p.fixity].reduce((n, r) => n + Object.keys(r).filter((k) => k.split(/[~@*:]/).some((x) => gone.has(x))).length, 0);
}
export function setParam(id: string, k: string, v: number | string | boolean | number[]) {
  const p = get().p, o = p.objects.find((x) => x.id === id); if (!o) return; const n = withParam(o, k, v, p.settings.stockLength);
  applyObject20(o,n,`prm-${id}-${k}`)
}
export function applyObject20(o:StructObj,n:StructObj,key=''){
  const p=get().p,lost=lostSettings(p,o,n)
  commit((q) => ({ ...q, objects: q.objects.map((x) => (x === o ? n : x)) }), key);
  if (lost) toast(lost === 1 ? 'הגדרה אחת הייתה על אלמנט שהוסר בשינוי, ואינה בשימוש' : `${lost} הגדרות היו על אלמנטים שהוסרו בשינוי, ואינן בשימוש`, false, true);
}
/** מרווח חדש לפני הציר הראשון, או הסרת הראשון. שאר המבנה נשאר במקומו ושומר על זהותו. */
export function shiftFirst(o: StructObj, k: string, add: boolean, stock?: number): StructObj {
  const s = new Reader(o, generatorOf(o.gen).params).spans(k), a = axisIds(o, k, s.length); if (!add && s.length < 2) return o;
  const w = s[0]! * (add ? -1 : 1), r = (o.rot * Math.PI) / 180, d = k === 'bx' ? { x: Math.cos(r), y: Math.sin(r) } : { x: -Math.sin(r), y: Math.cos(r) }, up = k === 'levels' || k === 'panels';
  if (up) return o;
  return keepIds(o, regridded(o, { ...o, origin: { ...o.origin, x: o.origin.x + w * d.x, y: o.origin.y + w * d.y }, params: { ...o.params, [k]: add ? [s[0]!, ...s] : s.slice(1) }, axes: { ...o.axes, [k]: add ? addFirst(a) : dropFirst(a) } }), stock);
}
/** אורך מוט הגלם קובע איפה קווים מתחלקים ליחידות, ולכן גם כאן הזהויות מותאמות */
export const setStock = (lengths: number[]) => commit((p) => { const stockLength = Math.max(...lengths); return { ...p, settings: { ...p.settings, stockLengths: lengths, stockLength }, objects: p.objects.map((o) => keepIds(o, o, p.settings.stockLength, stockLength)) }; });
export const editFirst = (id: string, k: string, add: boolean) => commit((p) => ({ ...p, objects: p.objects.map((o) => (o.id === id ? shiftFirst(o, k, add, p.settings.stockLength) : o)) }));
export function duplicateObj(id: string) {
  const p = get().p, o = p.objects.find((x) => x.id === id); if (!o) return; const el = buildStructure(o, p.settings.stockLength).elems.flatMap((e) => [e.a.x, e.b.x]), w = Math.max(...el) - Math.min(...el), n: StructObj = { ...o, placement26:undefined, id: uid('s'), name: `${o.name} (עותק)`, origin: { ...o.origin, x: Math.ceil((o.origin.x + w + 3000) / 500) * 500 } };
  commit((q) => ({ ...q, objects: [...q.objects, n] })); select([], n.id);
}
const dropKeys = <T,>(r: Record<string, T>, bad: (k: string) => boolean): Record<string, T> => Object.fromEntries(Object.entries(r).filter(([k]) => !bad(k)));
export function deleteObj(id: string) {
  if(get().p.objects.some(o=>o.placement26?.parent===id)){toast('יש לנתק אגפים תלויים לפני מחיקה',true);return}
  const p = get().p, o = p.objects.find((x) => x.id === id); if (!o) return; const ids = new Set(buildStructure(o, p.settings.stockLength).elems.map((e) => e.id));
  commit((q) => ({ ...q, objects: q.objects.filter((x) => x.id !== id), overrides: dropKeys(q.overrides, (k) => ids.has(k)), splices: dropKeys(q.splices, (k) => ids.has(k)) })); select([]); toast(`${o.name} נמחק`, false, true);
}
/** פירוק מבנה לאלמנטים חופשיים. המזהים נשמרים, ולכן גם המחברים שנבחרו. */
export function explodeObj(id: string) {
  if(get().p.objects.some(o=>o.placement26?.parent===id||o.id===id&&o.placement26)){toast('יש לנתק קשרי אגפים לפני פירוק',true);return}
  const p = get().p, o = p.objects.find((x) => x.id === id); if (!o) return;
  const el = buildStructure(o, p.settings.stockLength).elems.filter((e) => !p.overrides[e.id]?.hidden).map((e): Elem => { const v = p.overrides[e.id], { objId: _, ...r } = e; return { ...r, ...(v?.profile ? { profile: v.profile, ...(v.roll ? {} : reseat(e, v.profile)) } : {}), ...(v?.material ? { material: v.material } : {}), ...(v?.roll !== undefined ? { roll: (e.roll ?? 0) + v.roll } : {}), ...(v?.buckling ? { buckling: v.buckling } : {}), ...(v?.twin ? { twin: v.twin } : {}) }; }), ids = new Set(el.map((e) => e.id));
  commit((q) => ({ ...q, objects: q.objects.filter((x) => x.id !== id), elements: [...q.elements, ...el], overrides: dropKeys(q.overrides, (k) => ids.has(k)) })); select([]); toast('המבנה פורק לאלמנטים חופשיים. משטחי החיפוי שלו הוסרו.', false, true);
}

// ───────── אלמנטים ─────────
/** אלמנט מתוך מבנה הופך לחופשי: המקור מוסתר והעותק מקבל את מקומו באותו מזהה עם סיומת */
function own(p: Project, ids: string[]): { p: Project; ids: string[] } {
  const all = new Map(get().m.elems.map((e) => [rid(e.id), e])), free = new Set(p.elements.map((e) => e.id)), add2: Elem[] = [], hide: Project['overrides'] = {}, out: string[] = [];
  for (const id of [...new Set(ids.map(rid))]) {
    if (free.has(id)) { out.push(id); continue; }
    const o = p.objects.flatMap((x) => buildStructure(x, p.settings.stockLength).elems).find((e) => e.id === id), src = o ?? all.get(id); if (!src) continue;
    const v = p.overrides[id], { objId: _, ...r } = src, n = `${id}'`;
    add2.push({ ...r, id: n, ...(v?.profile ? { profile: v.profile, ...(v.roll || !o ? {} : reseat(src, v.profile)) } : {}), ...(v?.material ? { material: v.material } : {}), ...(v?.roll !== undefined ? { roll: (src.roll ?? 0) + v.roll } : {}), ...(v?.buckling ? { buckling: v.buckling } : {}), ...(v?.twin ? { twin: v.twin } : {}) }); hide[id] = { ...v, hidden: true }; out.push(n);
  }
  if (!add2.length) return { p, ids: out };
  const { p: q } = renameJoints(p, (r) => { const root = rootOf(r.id); return hide[root] ? { ...r, id: `${root}'${r.id.slice(root.length)}` } : r; });
  return { p: { ...q, elements: [...p.elements, ...add2], overrides: { ...p.overrides, ...hide }, splices: Object.fromEntries(Object.entries(p.splices).map(([k, x]) => [hide[k] ? `${k}'` : k, x])) }, ids: out };
}
export function addElement(role: Role, profile: string, a: Vec3, b: Vec3): string | null {
  if (dist(a, b) < 50) return null; const id = uid('e'), d = norm(sub(b, a));
  const e: Elem = { id, role, profile, a, b, ...(Math.abs(d.z) > 0.98 ? { up: { x: 1, y: 0, z: 0 } } : {}) };
  commit((p) => ({ ...p, elements: [...p.elements, e] })); return id;
}
export function editElements(ids: string[], v: { profile?: string; material?: Steel; roll?: number; buckling?: BucklingInput | undefined; /** null: ביטול */ twin?: Twin | null }, key = '') {
  const set = new Set(ids.map(rid)), { twin, ...rest } = v, free1: Partial<Elem> = { ...(rest as Partial<Elem>), ...(twin !== undefined ? { twin: twin ?? undefined } as Partial<Elem> : {}) };
  commit((p) => {
    const free = new Set(p.elements.map((e) => e.id)), o = { ...p.overrides };
    for (const id of set) if (!free.has(id)) o[id] = { ...o[id], ...v };
    return { ...p, elements: p.elements.map((e) => (set.has(e.id) ? { ...e, ...refit(e, v.profile), ...free1 } : e)), overrides: o };
  }, key);
}
/** קו הייחוס והמפלס של קורות חופשיות */
export function holdElements(ids: string[], hold: 'top' | 'bottom' | undefined) { const s = new Set(ids.map(rid)); commit((p) => ({ ...p, elements: p.elements.map((e) => (s.has(e.id) ? rehold(e, hold) : e)) })); }
export function levelElements(ids: string[], z: number) { const s = new Set(ids.map(rid)); commit((p) => ({ ...p, elements: p.elements.map((e) => (s.has(e.id) ? setLevel(e, z) : e)) }), `level-${ids.join()}`); }
/** פעולה שמעבירה הגדרות בין קטעים צריכה מודל מחושב, כדי לדעת איפה כל צומת */
const ready = () => { if (!get().busy && !get().failed) return true; toast('המודל עדיין מחושב. יש לנסות שוב בעוד רגע', true); return false; };
const gone = (lost: string[]) => { const n = new Set(lost).size; if (n) toast(n === 1 ? 'הגדרות של מחבר שאינו קיים עוד הוסרו. ביטול מחזיר אותן' : `הגדרות של ${n} מחברים שאינם קיימים עוד הוסרו. ביטול מחזיר אותן`, false, true); };
/** האלמנט השלם כפי שהוא מוצג, לפני החלוקה לקטעים */
function whole(p: Project, root: string) {
  const e = allElems({ ...p, splices: dropKeys(p.splices, (k) => k === root) }).find((x) => x.id === root); if (!e) return null;
  const L = dist(e.a, e.b), d = norm(sub(e.b, e.a)), sites = get().m.sites;
  /** מקום הצומת לאורך האלמנט, מהמודל שלפני השינוי */
  const at = (key: string) => { const s = sites.get(key); return s ? dot(sub(s.p, e.a), d) : null; };
  return { e, L, d, at, was: piecesOf(root, L, p.splices[root]) };
}
/** קובע את חיבורי ההמשך של אלמנט, וההגדרות של כל צומת נשארות במקומן */
function recut(p: Project, root: string, cuts: number[]): { p: Project; lost: string[] } {
  const w = whole(p, root), splices = dropKeys(p.splices, (k) => k === root); if (!w) return { p: { ...p, splices }, lost: [] };
  const now = piecesOf(root, w.L, cuts), r = rekeyPieces(p, w.was, now, w.at);
  return { p: { ...r.p, splices: now.length > 1 ? { ...splices, [root]: now.slice(1).map((q) => q.s0) } : splices }, lost: r.lost };
}
export function resetElements(ids: string[]) { const s = new Set(ids.map(rid)); let lost: string[] = [];
  if ([...s].some((id) => get().p.splices[id]) && !ready()) return;
  commit((p) => { let q = p; for (const id of s) if (p.splices[id]) { const r = recut(q, id, []); q = r.p; lost.push(...r.lost); } return { ...q, overrides: dropKeys(q.overrides, (k) => s.has(k)) }; }); gone(lost); }
export function deleteElements(ids: string[]) {
  const s = new Set(ids.map(rid)); if (!s.size) return;
  commit((p) => { const free = new Set(p.elements.map((e) => e.id)), o = { ...p.overrides }; for (const id of s) if (!free.has(id)) o[id] = { ...o[id], hidden: true }; return { ...p, elements: p.elements.filter((e) => !s.has(e.id)), overrides: o }; });
  select([]); toast(s.size === 1 ? 'האלמנט נמחק' : `${s.size} אלמנטים נמחקו`, false, true);
}
export const hiddenCount = (p: Project, objId: string) => { const o = p.objects.find((x) => x.id === objId); return o ? buildStructure(o, p.settings.stockLength).elems.filter((e) => p.overrides[e.id]?.hidden && !p.elements.some((f) => f.id === `${e.id}'`)).length : 0; };
export function unhide(objId: string) { commit((p) => { const o = p.objects.find((x) => x.id === objId)!, ids = new Set(buildStructure(o, p.settings.stockLength).elems.map((e) => e.id)); return { ...p, overrides: Object.fromEntries(Object.entries(p.overrides).map(([k, v]) => { if (!ids.has(k) || p.elements.some((f) => f.id === `${k}'`)) return [k, v]; const { hidden: _, ...r } = v; return [k, r]; })) }; }); }
/** העתקה או הזזה. n עותקים במרווח קבוע. */
export function moveElements(ids: string[], d: Vec3, copy: boolean, n = 1) {
  if (!ids.length || Math.hypot(d.x, d.y, d.z) < 1) return; let sel: string[] = [];
  commit((p0) => {
    if (copy) {
      const src = get().m.elems.filter((e) => ids.includes(e.id)), out = Array.from({ length: n }, (_, k) => src.map((e): Elem => { const { objId: _o, ...r } = e, t = scale(d, k + 1); return { ...r, id: uid('e'), a: add(e.a, t), b: add(e.b, t) }; })).flat(); sel = out.map((e) => e.id); return { ...p0, elements: [...p0.elements, ...out] };
    }
    const o = own(p0, ids); sel = o.ids; const s = new Set(o.ids); return { ...o.p, elements: o.p.elements.map((e) => (s.has(e.id) ? { ...e, a: add(e.a, d), b: add(e.b, d) } : e)) };
  });
  select(sel); toast(copy ? (sel.length === 1 ? 'נוצר עותק' : `נוצרו ${sel.length} עותקים`) : 'הוזז', false, true);
}
export function moveEnd(id: string, end: 'a' | 'b', v: Vec3) {
  const root = rid(id), w = whole(get().p, root); if (!w) return;
  if (w.was.length > 1) {
    const i = w.was.findIndex((q) => q.id === id);
    if (i >= 0 && (end === 'a' ? i > 0 : i < w.was.length - 1)) { toast('בקצה הזה יש חיבור המשך. אפשר להזיז רק את קצות האלמנט השלם', true); return; }
    if (!ready()) return;
  }
  let s: string[] = [], lost: string[] = [];
  commit((p0) => {
    let p = p0; const x = whole(p0, root)!;
    if (x.was.length > 1) {
      // חיבורי ההמשך נשארים במקומם בחלל, והמרחקים נמדדים מההתחלה החדשה
      const shift = end === 'a' ? dot(sub(v, x.e.a), x.d) : 0, L = end === 'a' ? dist(v, x.e.b) : dist(x.e.a, v);
      const now = piecesOf(root, L, x.was.slice(1).map((q) => q.s0 - shift)), r = rekeyPieces(p0, x.was.map((q) => ({ ...q, s0: q.s0 - shift, s1: q.s1 - shift })), now, (k) => { const t = x.at(k); return t === null ? null : t - shift; });
      lost = r.lost; const rest = dropKeys(r.p.splices, (k) => k === root); p = { ...r.p, splices: now.length > 1 ? { ...rest, [root]: now.slice(1).map((q) => q.s0) } : rest };
    }
    const o = own(p, [root]); s = o.ids; return { ...o.p, elements: o.p.elements.map((e) => (e.id === s[0] ? { ...e, [end]: v } : e)) };
  }, `end-${id}-${end}`);
  select(get().p.splices[s[0]!]?.length ? s.map((q) => (end === 'a' ? `${q}~1` : `${q}~${get().p.splices[q]!.length + 1}`)) : s); gone(lost);
}
/** שני אלמנטים נפרדים. at: מרחק מתחילת האלמנט או הקטע שנבחר. חיבורי ההמשך וההגדרות נשארים במקומם. */
export function splitElement(id: string, at: number) {
  const root = rid(id), w = whole(get().p, root), piece = w?.was.find((q) => q.id === id); if (!w || !piece) return;
  if (at < MIN_PIECE || at > piece.s1 - piece.s0 - MIN_PIECE) { toast('נקודת הפיצול קרובה מדי לקצה', true); return; }
  if (!ready()) return;
  let s: string[] = [], lost: string[] = [];
  commit((p0) => {
    const { e, L, d, at: pos, was } = whole(p0, root)!, t = piece.s0 + at, cuts = was.slice(1).map((q) => q.s0), taken = new Set([...allElems(p0).map((x) => rid(x.id)), ...Object.keys(p0.overrides), ...p0.elements.map((x) => x.id)]);
    const o = own(p0, [root]), base = o.p.elements.find((x) => x.id === o.ids[0])!;
    // שם שנגזר מהמקור ממוין לידו, ולכן צומת עם אלמנט שלישי אינו מחליף צדדים
    let n = 2; while (taken.has(`${base.id}.s${n}`)) n++; const nid = `${base.id}.s${n}`;
    const left = cuts.filter((c) => c < t), right = cuts.filter((c) => c > t).map((c) => c - t), A = piecesOf(base.id, t, left), B = piecesOf(nid, L - t, right);
    const old = was.map((q) => ({ ...q, id: base.id + q.id.slice(root.length) })), names = new Map(Object.keys({ ...p0.joints, ...p0.loads, ...p0.fixity, ...p0.autoConnectionPolicy?.existing }).map((k) => [renameKey(k, (r) => (rid(r.id) === root ? { ...r, id: base.id + r.id.slice(root.length) } : r))!.key, k]));
    const r = rekeyPieces(o.p, old, [...A, ...B.map((q) => ({ ...q, s0: q.s0 + t, s1: q.s1 + t }))], (k) => pos(names.get(k) ?? k)); lost = r.lost;
    const m = add(e.a, scale(d, t)), rest = dropKeys(r.p.splices, (k) => k === base.id);
    s = [A[A.length - 1]!.id, B[0]!.id];
    return { ...r.p, splices: { ...rest, ...(A.length > 1 ? { [base.id]: A.slice(1).map((q) => q.s0) } : {}), ...(B.length > 1 ? { [nid]: B.slice(1).map((q) => q.s0) } : {}) }, elements: [...r.p.elements.map((x) => (x.id === base.id ? { ...x, a: e.a, b: m } : x)), { ...base, id: nid, a: m, b: e.b }] };
  }); select(s); gone(lost);
}
/** חיבורי המשך נוספים. at: מרחקים מתחילת האלמנט או הקטע שנבחר. חיבורים קיימים נשארים. */
export function addSplices(id: string, at: number[]) {
  const root = rid(id), w = whole(get().p, root), piece = w?.was.find((q) => q.id === id); if (!w || !piece || !at.length) return;
  if (at.some((t) => t < MIN_PIECE || t > piece.s1 - piece.s0 - MIN_PIECE)) { toast('חיבור ההמשך קרוב מדי לקצה או לחיבור המשך אחר', true); return; }
  if (!ready()) return; let lost: string[] = [];
  commit((p) => { const x = whole(p, root)!, r = recut(p, root, [...x.was.slice(1).map((q) => q.s0), ...at.map((t) => piece.s0 + t)]); lost = r.lost; return r.p; }); select([]); gone(lost);
}

// ───────── מחברים ─────────
export const setJoint = (ids: string[], c: ConnChoice | null, key = '') => commit((p) => { const j = { ...p.joints }; for (const id of ids) if (c) j[id] = c; else delete j[id]; return { ...p, joints: j }; }, key);
export const setLoads = (id: string, k: 'V' | 'T' | 'C' | 'M' | 'Mr', v: number | undefined) => commit((p) => { const l = { ...p.loads[id] }; if (v === undefined) delete l[k]; else l[k] = v; const loads = { ...p.loads }; if (Object.keys(l).length) loads[id] = l; else delete loads[id]; return { ...p, loads }; }, `load-${id}-${k}`);
/** קביעת ערך בבסיס התכן. null: חזרה לברירת המחדל */
/** מידה אחידה לכל היסודות, בפעולה אחת */
export const setPad = (q: { L: number; W: number; H: number }) => { const by = get().p.meta.designer || get().p.meta.drawnBy, at = new Date().toISOString(); commit((p) => ({ ...p, basis: ([['footL', q.L], ['footW', q.W], ['footH', q.H]] as const).reduce((b, [id, v]) => setValue(b, id, v, 'הותאם לכוחות האנליזה', by, at), p.basis) }), 'pad'); };
export const setPile = (q: { D: number; L: number; n: number }) => { const by = get().p.meta.designer || get().p.meta.drawnBy, at = new Date().toISOString(); commit((p) => ({ ...p, basis: ([['pileD', q.D], ['pileL', q.L], ['pileN', q.n]] as const).reduce((b, [id, v]) => setValue(b, id, v, 'הותאם לכוחות האנליזה', by, at), p.basis) }), 'pile'); };
export const setBasis = (id: string, v: Value, source?: string) => { try { const by = get().p.meta.designer || get().p.meta.drawnBy, at = new Date().toISOString(); commit((p) => ({ ...p, basis: setValue(p.basis, id, v, source, by, at) }), `basis-${id}`); } catch (e) { toast((e as Error).message, true); } };
/** מקור אחד לכמה ערכים, בלי לשנות אותם */
export const setSource = (ids: string[], source: string) => commit((p) => ({ ...p, basis: ids.reduce((b, id) => setValue(b, id, valueOf(b, id), source, '', ''), p.basis) }));
export const setAnnex = (annex: string) => commit((p) => ({ ...p, basis: { ...p.basis, annex } }), 'annex');
/** קליטת תוצאות אנליזה. נדחה כל מה שלא שייך למודל ולעומסים המוצגים עכשיו. תוצאה חלקית נקלטת לטיוטה, ומוחזר מה חסר בה. */
export function importForces(text: string): ForcesStatus {
  const s = get(), f = parseForces(text); if (s.busy || s.failed) throw new Error('המודל עדיין מחושב. יש לנסות שוב בעוד רגע');
  const st = statusOf(s.p, f, s.m); if (st.state === 'stale' || st.state === 'invalid') throw new Error(`${st.reasons.join('. ')}. יש להריץ את האנליזה על המודל הנוכחי`);
  commit((p) => ({ ...p, forces: { ...f, at: new Date().toISOString(), frameKey: frameKey(p, s.m.elems) } })); return st;
}
/** אישור המתכנן לכל המהדורה. אפשרי רק כשאין בעיה חוסמת, ונשמר איתו מה שהתוכנה לא השלימה. */
export function approve(who: { by: string; license: string; ref: string }) {
  const s = get(), why = releaseRefusals(s, 'production').filter((r) => r.code !== 'NOT_APPROVED'); if (s.busy || why.length) throw new Error(why[0]?.message ?? 'המודל עדיין מחושב');
  // הגאומטריה נבדקה עכשיו בשער השחרור, ולכן נרשמת כבדיקה שהופעלה
  const q = { ...s.p, checks: record(s.p, s.m, s.env, ['geometry'], new Date().toISOString()) }, a = makeApproval(q, who, statuses(q, s.m, s.env)); commit(() => ({ ...q, approval: a }));
}
/** רישום חישוב חיצוני עם הקובץ עצמו. נשמר בתוך הפרויקט ונכנס לחבילת הייצור */
export const MAX_DOC = 6e6;
export async function addExternal(x: Omit<NewExternal, 'file'>, file: File): Promise<void> {
  if (file.size > MAX_DOC) throw new Error(`הקובץ גדול מ-${MAX_DOC / 1e6}MB. מצרפים קובץ מוקטן, או מפצלים אותו`); if (!file.size) throw new Error('הקובץ ריק');
  const raw = new Uint8Array(await file.arrayBuffer()), sum = new Uint8Array(await crypto.subtle.digest('SHA-256', raw)); let s = ''; for (let i = 0; i < raw.length; i += 8192) s += String.fromCharCode(...raw.subarray(i, i + 8192));
  const g = get(); if (g.busy || g.failed) throw new Error('המודל עדיין מחושב'); const r = makeExternal(g.p, g.m, { ...x, file: { name: file.name, size: file.size, sha256: [...sum].map((b) => b.toString(16).padStart(2, '0')).join(''), data: btoa(s) } }); commit((p) => ({ ...p, external: [...p.external, r] }));
}
export const dropExternal = (id: string) => commit((p) => ({ ...p, external: p.external.filter((x) => x.id !== id) }));
export const revokeApproval = () => commit((p) => ({ ...p, approval: null }));
export const clearForces = () => commit((p) => ({ ...p, forces: null }));
export const setFixity = (id: string, v: Fixity | null) => commit((p) => ({ ...p, fixity: v === null ? dropKeys(p.fixity, (k) => k === id) : { ...p.fixity, [id]: v } }), `fix-${id}`);
export const copyLoads = (from: string, to: string[]) => commit((p) => { const l = p.loads[from], loads = { ...p.loads }; if (l) for (const id of to) loads[id] = l; return { ...p, loads }; });
/** הבחירה הנוכחית בצומת, כולל ערכי ברירת מחדל שהמשתמש שינה בלבד. צומת שמקבל כלל משפחה יורש גם את הרכיבים והעריכות. */
export const current = (id: string): ConnChoice | null => { const { p, m } = get(), j = m.joints.get(id); return p.joints[id] ?? (j?.type ? { ...j.choice, type: j.type.key, params: { ...j.choice?.params, ...j.tuned } } : null); };
/** שדות ריקים אינם נשמרים */
export function cleanChoice(n: ConnChoice): ConnChoice {
  const full = (r?: object) => !!r && Object.keys(r).length > 0, { edits, bolts, comps, vars, links, limits, locked, ...r } = n, lim = Object.fromEntries(Object.entries(limits ?? {}).filter(([, x]) => x.min || x.max));
  return { ...r, ...(full(edits) ? { edits: edits! } : {}), ...(full(bolts) ? { bolts: bolts! } : {}), ...(comps?.length ? { comps } : {}), ...(vars?.length ? { vars } : {}), ...(full(links) ? { links: links! } : {}), ...(full(lim) ? { limits: lim } : {}), ...(locked?.length ? { locked } : {}) };
}
/** שינוי בבחירה של צומת */
export function patchJoint(id: string, f: (c: ConnChoice) => ConnChoice, key = '') { const c = current(id); if (c) setJoint([id], cleanChoice(f(c)), key); }
/** עריכת פרט: בצומת של הפרויקט, או בפרט שבספרייה */
export interface Editor { c: ConnChoice | null; patch: (f: (c: ConnChoice) => ConnChoice, key?: string) => void }
export const jointEditor = (id: string): Editor => ({ c: current(id), patch: (f, key) => patchJoint(id, f, key) });
export const withParamOf = (c: ConnChoice, k: string, v: ConnParams[string] | undefined): ConnChoice => { if(c.drives?.[k])return c; const params = { ...c.params }; if (v === undefined) delete params[k]; else params[k] = v; return { ...c, params }; };
/** קובע מה קובע את המידה: מספר, קשר, או מספר נעול. תמיד אחד מהם */
export function drive(c: ConnChoice, k: string, by: { v: number } | { link: ParamLink } | { lock: number }): ConnChoice {
  if(c.drives?.[k])return c;
  const links = { ...c.links }, params = { ...c.params }, locked = (c.locked ?? []).filter((x) => x !== k); delete links[k];
  if ('link' in by) { links[k] = by.link; delete params[k]; } else if ('lock' in by) { params[k] = by.lock; locked.push(k); } else params[k] = by.v;
  return { ...c, params, links, locked };
}
export const withLimit = (c: ConnChoice, k: string, side: 'min' | 'max', b: ParamBound | null): ConnChoice => { const l = { ...c.limits?.[k] }; if (b) l[side] = b; else delete l[side]; return { ...c, limits: { ...c.limits, [k]: l } }; };
export const withComp = (c: ConnChoice, q: JointComp): ConnChoice => ({ ...c, comps: c.comps?.some((x) => x.id === q.id) ? c.comps.map((x) => (x.id === q.id ? q : x)) : [...(c.comps ?? []), q] });
export const withoutComp = (c: ConnChoice, k: string): ConnChoice => ({ ...c, comps: (c.comps ?? []).filter((x) => x.id !== k), ...(c.edits ? { edits: dropKeys(c.edits, (e) => e.replace(/['.].*$/, '') === k) } : {}), ...(c.bolts ? { bolts: dropKeys(c.bolts, (e) => e.replace(/['.].*$/, '') === k) } : {}) });
const emptyEdit = (e: PlateEdit) => !e.addW && !e.addH && !e.chamfer && !e.holes?.length && !Object.values(e.corners ?? {}).some(([x, y]) => x || y);
export function setPlateEdit(id: string, key: string, e: PlateEdit) {
  const q=current(id)?.featureDrives??[];if(q.some(f=>f.kind==='plate'&&f.key===key&&(f.field==='width'&&e.addW||f.field==='height'&&e.addH||e.corners||e.chamfer))){toast('המתאר נשלט במשוואה. שנה אותה במחולל לפני עריכה ידנית',true);return;}
  patchJoint(id, (c) => { const edits = { ...c.edits }; if (emptyEdit(e)) delete edits[key]; else edits[key] = e; return { ...c, edits }; }, `pe-${id}-${key}`); }
export function setBolts(id: string, b: Record<string, BoltEdit | null>, key = '') {
  const q=current(id)?.featureDrives??[];if(q.some(f=>f.kind==='bolt'&&b[f.key]&&(b[f.key]!.off||f.field==='dx'&&b[f.key]!.dx||f.field==='dy'&&b[f.key]!.dy))){toast('הבורג נשלט במשוואה. שנה אותה במחולל לפני עריכה ידנית',true);return;}
  patchJoint(id, (c) => { const bolts = { ...c.bolts }; for (const [k, e] of Object.entries(b)) if (!e || (!e.off && !e.dx && !e.dy)) delete bolts[k]; else bolts[k] = e; return { ...c, bolts }; }, key); }
/** צמתים מאותה משפחה עם אותם פרופילים */
export function similar(id: string): string[] { const { m } = get(), j = m.joints.get(id); if (!j) return []; const k = (x: typeof j) => `${x.family}|${x.site.sec.profile}|${x.site.main?.profile ?? ''}|${x.site.sec.role}|${x.site.main?.role ?? ''}|${x.site.mate?.profile ?? ''}`; return [...m.joints.values()].filter((x) => x.id !== id && k(x) === k(j)).map((x) => x.id); }
/** The older quick-apply controls use the same all-or-nothing transaction as the workbench.
 * Direct editing remains a separate draft workflow. */
export async function applyTo(ids: string[], c: ConnChoice, more = false): Promise<number> {
  if(isStudio(c.type))return applyStudio(ids,c);
  const before=get();if(before.busy||before.failed){toast('המודל עדיין מחושב',true);return 0;}
  const plan=planBatch(before.p,before.m,ids,c),why=plan.blockers[0];
  if(!canCommitBatch(plan,get().p)){toast('החלה נחסמה: '+(why??'המודל השתנה'),true);return 0;}
  commit(()=>plan.next);toast(`הוחל על ${more?'עוד ':''}${plan.rows.length} צמתים. נדרשת בדיקה מחדש.`,false,true);return plan.rows.length;
}
export function applySimilar(id: string) { const c = current(id); if (c) void applyTo(similar(id), c, true); }
export function setRule(f: Family, c: ConnChoice | null) { commit((p) => { const r = { ...p.rules }; if (c) r[f] = c; else delete r[f]; return { ...p, rules: r }; }); }
export function applyRule(id: string) { const j = get().m.joints.get(id), c = current(id); if (!j || !c) return; setRule(j.family, c); if (isStudio(c.type)) void computeStale(); toast(`נקבע ככלל לכל הצמתים מסוג ${FAMILY_NAME[j.family]}. צומת שלא מתאים לו נשאר בבחירה אוטומטית.`, false, true); }
/** שמירה בפרויקט ובספרייה של המחשב, כדי שהפרט יהיה זמין גם בפרויקט הבא */
export function saveLibrary(id: string, name: string, fixed = false) {
  const j = get().m.joints.get(id), c = j && standardChoice(j, j.choice, fixed); if (!j?.type || !c || !name.trim() || j.error || j.problems.length) { toast('לא ניתן לשמור פרט לא תקין או ללא שם',true); return; }
  saveDetail({ ...c, id: uid('lib'), name: name.trim(), family: j.family });
}
/** פרט חדש בספרייה, או עדכון של פרט קיים. צמתים שכבר משתמשים בו אינם משתנים */
export function saveDetail(x: LibraryItem) {
  if(!validDefinition(x)){toast('הגדרת פרט חברה אינה תקינה',true);return;} const { name } = x; commit((p) => ({ ...p, library: [...p.library.filter((q) => q.id !== x.id), x] })); toast(addShared([x]) ? `${name} נשמר בספרייה ויופיע גם בפרויקטים אחרים` : `${name} נשמר בפרויקט הזה בלבד: הדפדפן חוסם אחסון`);
}
export function deleteLibrary(id: string) { const saved=dropShared(id); if (get().p.library.some((x) => x.id === id)) commit((p) => ({ ...p, library: p.library.filter((x) => x.id !== id) })); if(!saved)toast('האחסון המקומי חסום; המחיקה מהספרייה המקומית אינה מובטחת לאחר רענון',true); }
export const applyLibrary = (id: string, { id: _, name, family: _f, ...c }: LibraryItem) => { const x: ConnChoice = { ...structuredClone(c), label: name }; void applyTo([id],x); };
export function autoStrengthen(id: string) {
  const c=current(id);if(c&&(Object.keys(c.drives??{}).length||Object.keys(c.studio?.drives??{}).length||c.featureDrives?.length||c.constraints?.length)){toast('פרט מבוקר במשוואות או נעילות: שנה את המידות בעורך ואמת מחדש',true);return;}
  if (isStudio(get().m.joints.get(id)?.type?.key)) { void sizeStudio(id); return; }
  setUi({ toast: { text: 'מחפש פרט שעומד בכוחות…' } });
  setTimeout(() => {
    const was = get().m.joints.get(id)?.type?.name, r = strengthen(get().p, id,blockedTypes(getCuration()));
    if (!r) { toast('לא נמצא חיזוק שעובר את כל הבדיקות. כדאי להחליף פרופיל או סוג מחבר.', true); return; }
    setJoint([id], r.choice); const now = r.choice.type; toast(`נמצא פרט שעובר את מה שנבדק, ניצול ${(r.report.maxUtil * 100).toFixed(0)}%${get().m.joints.get(id)?.type?.key !== now && was ? '. סוג המחבר הוחלף.' : ''}${r.report.onlyMinor ? '. נשארו רכיבי כוח שלא נבדקו' : ''}`, false, true);
  }, 30);
}

// ───────── מעטפת ─────────
export const patchSurface = (ids: string[], s: SurfaceSetting, key = '') => commit((p) => { const o = { ...p.surfaces }; for (const id of ids) o[id] = { ...o[id], ...s }; return { ...p, surfaces: o }; }, key);

// ───────── תיקון בלחיצה ─────────
export function applyFix(f: IssueFix) {
  if (f.kind === 'purge') { const l = orphans(get().p, undefined, new Set(get().m.sites.keys())); commit((p) => l.reduce((q, x) => ({ ...q, [x.book]: dropKeys(q[x.book] as Record<string, unknown>, (k) => k === x.key) }), p)); return; }
  if (f.kind === 'forces') { clearForces(); return; }
  if (f.kind === 'studio') { void compute(f.jointIds); return; }
  if (f.kind === 'connect') { commit((p) => ({ ...p, autoConnect: true })); return; }
  if (f.kind === 'splice') { addSplices(f.elementId, f.at); return; }
  if (f.kind === 'split') { splitElement(f.elementId, f.at); return; }
  if (f.type === 'auto') { setJoint(f.jointIds, null); return; }
  if (f.type) { setJoint(f.jointIds, { type: f.type, ...(f.params ? { params: f.params } : {}) }); return; }
  const id = f.jointIds[0]; if (id) { openJoint(id); autoStrengthen(id); }
}

import {transform235} from './transform235'
export function turn235(ids:string[],base:Vec3,angle:number,copy:boolean){
 if(!ids.length||!Number.isFinite(angle)||angle%360===0)return
 const src=get().m.elems.filter(e=>ids.includes(e.id))
 let selected:string[]=[]
 commit(p=>{
  if(copy){
   const rows=src.map(e=>{const {objId,...x}=transform235(e,base,{x:0,y:0,z:0},angle);return {...x,id:uid('e')}})
   selected=rows.map(r=>r.id)
   return {...p,elements:[...p.elements,...rows]}
  }
  const result=own(p,ids);selected=result.ids
  return {...result.p,elements:result.p.elements.map(e=>selected.includes(e.id)?transform235(e,base,{x:0,y:0,z:0},angle):e)}
 })
 select(selected)
}
