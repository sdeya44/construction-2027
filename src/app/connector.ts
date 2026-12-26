import { useSyncExternalStore } from 'react';
import { casesOf } from '../connect/forces';
import { withBasis } from '../checks/code';
import { sizeStudioJoint, usable } from '../connect/design';
import { detailKey, isStudio, mergeDetail, missingCases, newIntent, parseDetail, request, STUDIO_TYPES, STUDIO_VERSION } from '../connect/studio';
import type { ConnChoice, ParamValue, Project, StudioDetail, StudioIntent } from '../model/types';
import { commit, get, settled, toast } from './store';

/*
 * החיבור למחולל המחברים. הוא רץ באותו מחשב, מאחורי השירות המקומי של התוכנה, בכתובת /connector/.
 * התוכנה שולחת צומת, מקבלת פרט מחושב ושומרת אותו בפרויקט. בלי השירות הפרויקט נפתח ומוצג כרגיל, ורק חישוב חדש אינו אפשרי.
 */
export interface FormParam { k: string; l: string; v: number; g: string; unit: string; min?: number; max?: number; choices?: number[] }
export interface Form { options: { k: string; l: string; v: ParamValue; choices: [ParamValue, string][] }[]; params: FormParam[] }
export interface Link { state: 'checking' | 'on' | 'off'; why: string; busy: string[]; errors: Record<string, string>; /** טפסים לפי חתימת הפרט, בזיכרון בלבד */ forms: Record<string, Form> }
let L: Link = { state: 'checking', why: '', busy: [], errors: {}, forms: {} };
const subs = new Set<() => void>(), set = (n: Partial<Link>) => { L = { ...L, ...n }; subs.forEach((f) => f()); };
export const useLink = (): Link => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => L);

export async function probeConnector(): Promise<boolean> {
  if (!location.protocol.startsWith('http')) { set({ state: 'off', why: 'התוכנה פתוחה כקובץ יחיד, בלי מנוע. יש להפעיל את KAYAN 2027 מהסמל בשולחן העבודה' }); return false; }
  try {
    const r = await fetch('/connector/health', { cache: 'no-store' }), x = (await r.json()) as { ok?: boolean; version?: string; why?: string };
    if (!r.ok || !x.ok) { set({ state: 'off', why: x.why ?? 'המחולל אינו מותקן בשירות המקומי' }); return false; }
    if (x.version !== STUDIO_VERSION) { set({ state: 'off', why: `מותקן מחולל בגרסה ${x.version}, ונדרשת ${STUDIO_VERSION}` }); return false; }
    set({ state: 'on', why: '' }); return true;
  } catch { set({ state: 'off', why: 'המנוע אינו פועל. יש לסגור את החלון ולהפעיל שוב את KAYAN 2027' }); return false; }
}
export async function ask(body: unknown): Promise<{ detail: unknown; form?: Form; model?: Record<string, unknown> }> {
  let r: Response; try { r = await fetch('/connector/api/node/k27', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { set({ state: 'off', why: 'הקשר למחולל נותק' }); throw new Error('אין קשר למחולל'); }
  const x = (await r.json().catch(() => ({}))) as { error?: string; detail: unknown }; if (!r.ok) throw new Error(x.error ?? `המחולל החזיר שגיאה ${r.status}`); return x;
}
const choiceOf = (p: Project, id: string): ConnChoice | undefined => { const j = get().m.joints.get(id); return p.joints[id] ?? (j ? p.rules[j.family] : undefined); };
/** בקשת הצומת כפי שהוא במודל עכשיו */
export function requestOf(id: string, intent?: StudioIntent) {
  const { p, m } = get(), j = m.joints.get(id), c = choiceOf(p, id), i = intent ?? c?.studio; if (!j || !i) return null; const type = c && isStudio(c.type) ? j.type : null;
  return withBasis(p.basis, () => ({ key: detailKey(j.site, i), req: request(p, j.site, i, type ? casesOf(p, j.site, type, j.choice, usable(m, j)) : []) }));
}
/** מחשב צמתים במחולל. צמתים עם אותה חתימה נשלחים פעם אחת, עם כל הכוחות שלהם יחד */
export async function compute(ids: string[]): Promise<number> {
  if (L.state !== 'on' && !(await probeConnector())) { toast(L.why, true); return 0; }
  await idle(); const jobs = new Map<string, { req: NonNullable<ReturnType<typeof requestOf>>['req']; ids: string[] }>(), errors = { ...L.errors };
  for (const id of ids) { delete errors[id]; const r = requestOf(id); if (!r) continue; const o = jobs.get(r.key); if (o) { o.ids.push(id); const has = new Set(o.req.cases.map((c) => c.key)); o.req.cases.push(...r.req.cases.filter((c) => !has.has(c.key))); } else jobs.set(r.key, { req: r.req, ids: [id] }); }
  set({ busy: [...new Set([...L.busy, ...ids])], errors }); let done = 0;
  for (const [key, q] of jobs) {
    try {
      const x = await ask(q.req), d = parseDetail(x.detail); if (x.form) set({ forms: { ...L.forms, [key]: x.form } });
      commit((p) => ({ ...p, details: prune({ ...p, details: { ...p.details, [key]: mergeDetail(p.details?.[key], d) } }, key) }), 'studio'); done += q.ids.length;
    } catch (e) { const why = (e as Error).message; set({ errors: { ...L.errors, ...Object.fromEntries(q.ids.map((i) => [i, why])) } }); if (jobs.size === 1) toast(why, true); }
    set({ busy: L.busy.filter((b) => !q.ids.includes(b)) });
  }
  set({ busy: L.busy.filter((b) => !ids.includes(b)) }); return done;
}
const idle = async () => { if (get().busy) await settled(); };
/** פרטים שאף צומת אינו משתמש בהם נשארים עד 60, כדי שביטול פעולה לא ידרוש חישוב חוזר */
function prune(p: Project, keep: string): NonNullable<Project['details']> {
  const all = Object.entries(p.details ?? {}); if (all.length <= 60) return p.details ?? {}; const m = get().m, used = new Set<string>([keep]);
  withBasis(p.basis, () => { for (const [id, j] of m.joints) { const i = (p.joints[id] ?? p.rules[j.family])?.studio; if (i) used.add(detailKey(j.site, i)); } });
  const extra = all.filter(([k]) => !used.has(k)).slice(-Math.max(0, 60 - used.size)); return Object.fromEntries([...all.filter(([k]) => used.has(k)), ...extra]);
}
/** כל צומת שהפרט שלו חסר או שהחוזק שלו לא מעודכן */
export function stale(): string[] {
  const { p, m } = get(); return withBasis(p.basis, () => [...m.joints.values()].filter((j) => { const c = choiceOf(p, j.id), i = c?.studio; if (!i || !isStudio(c!.type) || STUDIO_TYPES.find((x) => x.key === c!.type)?.fits(j.site)) return false; const d = p.details?.[detailKey(j.site, i)]; return !d || (!!j.type && missingCases(d, p, j.site, casesOf(p, j.site, j.type, j.choice, usable(m, j))).length > 0); }).map((j) => j.id));
}
/** משלים את כל מה שחסר, אם המחולל זמין. נקרא גם אחרי אנליזה, כי הכוחות השתנו */
export async function computeStale(): Promise<number> { await idle(); const ids = stale(); return ids.length && (await probeConnector()) ? compute(ids) : 0; }
/** החלה על צמתים דומים. צומת שהפרט אינו מתאים לו, או יוצר בו בעיה גאומטרית, חוזר למה שהיה */
export async function applyStudio(ids: string[], c: ConnChoice): Promise<void> {
  await idle(); const was = get().p.joints, t = STUDIO_TYPES.find((x) => x.key === c.type), fit = ids.filter((id) => { const j = get().m.joints.get(id); return !!j && !t?.fits(j.site); }); if (!fit.length) { toast('הפרט אינו מתאים לאף אחד מהצמתים הדומים', true); return; }
  commit((p) => ({ ...p, joints: { ...p.joints, ...Object.fromEntries(fit.map((id) => [id, structuredClone(c)])) } })); await idle(); const need = new Set(stale()); if (need.size) await compute(fit.filter((id) => need.has(id))); await idle();
  const bad = fit.filter((id) => { const j = get().m.joints.get(id); return !j || !!j.error || j.problems.length > 0; });
  if (bad.length) commit((p) => { const joints = { ...p.joints }; for (const id of bad) { const o = was[id]; if (o) joints[id] = o; else delete joints[id]; } return { ...p, joints }; });
  toast(`הוחל על עוד ${fit.length - bad.length} צמתים${ids.length - fit.length + bad.length ? `. ב-${ids.length - fit.length + bad.length} צמתים הפרט אינו נכנס, והם נשארו כפי שהיו` : ''}`, bad.length === fit.length, true);
}
/** התאמה לכוחות של קבוצת צמתים. צמתים עם אותו פרט מקבלים פרט אחד, לפי החמור שבהם */
export async function sizeGroup(p0: Project, ids: string[]): Promise<{ joints: Record<string, ConnChoice>; details: NonNullable<Project['details']> }> {
  const out = { joints: {} as Record<string, ConnChoice>, details: {} as NonNullable<Project['details']> }, m = get().m; if (!ids.length || !(await probeConnector())) return out;
  const keyOf = (id: string) => { const j = m.joints.get(id), i = choiceOf(p0, id)?.studio; return j && i ? withBasis(p0.basis, () => detailKey(j.site, i)) : ''; }, groups = new Map<string, string[]>(); for (const id of m.joints.keys()) { const k = isStudio(m.joints.get(id)!.type?.key) ? keyOf(id) : ''; if (k) groups.set(k, [...(groups.get(k) ?? []), id]); }
  for (const l of groups.values()) {
    const hard = l.filter((id) => ids.includes(id)).sort((a, b) => (m.joints.get(b)!.report?.maxUtil ?? 0) - (m.joints.get(a)!.report?.maxUtil ?? 0))[0]; if (!hard) continue;
    try { const x = await sizeStudioJoint(p0, hard, ask); if (!x?.ok) continue; for (const id of l) out.joints[id] = x.choice; out.details[x.key] = x.detail; } catch (e) { set({ errors: { ...L.errors, [hard]: (e as Error).message } }); }
  }
  return out;
}
const put = (id: string, c: ConnChoice, key = '') => commit((p) => ({ ...p, joints: { ...p.joints, [id]: c } }), key);
export async function chooseStudio(id: string, type: string) { put(id, { type, studio: newIntent(type) }); await compute([id]); }

// ───────── ספריית המחברים של המחולל ─────────
/** מחבר שהמשתמש שמר בספרייה. base: המחבר המובנה שממנו נוצר */
export interface OwnConnector { id: string; name: string; base: string; thumb?: string }
export async function ownConnectors(): Promise<OwnConnector[]> {
  try {
    const r = await fetch('/connector/api/node/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ do: 'index' }) }); if (!r.ok) return [];
    const x = (await r.json()) as { items?: { id: string; mine?: boolean; name: { he: string }; source?: { base?: string }; thumb?: string }[] }; return (x.items ?? []).flatMap((q) => (q.id.startsWith('u-') && q.source?.base ? [{ id: q.id, name: q.name.he, base: q.source.base, ...(q.thumb?.startsWith('data:image/') ? { thumb: q.thumb } : {}) }] : []));
  } catch { return []; }
}
/** מחבר שמור נכנס לפרויקט עם ההגדרה שלו, ולכן שינוי מאוחר בספרייה אינו משנה מבנה קיים */
export async function chooseOwn(id: string, c: OwnConnector) {
  try {
    const r = await fetch('/connector/api/node/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ do: 'get', id: c.id }) }), x = (await r.json()) as { model?: Record<string, unknown>; error?: string }; if (!r.ok || !x.model) throw new Error(x.error ?? 'המחבר לא נקרא');
    const { design: _, ...model } = x.model; put(id, { type: `s.lib.${c.base}`, studio: { family: `lib:${c.id}`, model } }); await compute([id]);
  } catch (e) { toast((e as Error).message, true); }
}
/** הספרייה המלאה בחלון נפרד: כל המחברים, עריכה, חישוב ושמירה. אינה קשורה לצומת */
export async function openFullLibrary() { if (!(await probeConnector())) { toast(L.why, true); return; } if (!window.open('/connector/index.html?library=1', 'kayan-library')) toast('הדפדפן חסם את חלון הספרייה. יש לאשר חלונות קופצים לכתובת הזו', true); }
export async function patchIntent(id: string, f: (i: StudioIntent) => StudioIntent) { const c = choiceOf(get().p, id); if (!c?.studio) return; put(id, { ...c, studio: f(c.studio) }, `st-${id}`); await compute([id]); }
export const setIntentParam = (id: string, k: string, v: ParamValue | undefined) => patchIntent(id, (i) => { const params = { ...i.params }; if (v === undefined) delete params[k]; else params[k] = v; const { params: _, ...r } = i; if (i.model) { const m = structuredClone(i.model) as { params: Record<string, { v: ParamValue }> }; if (v !== undefined && m.params[k]) m.params[k]!.v = v; return { ...i, model: m }; } return { ...r, ...(Object.keys(params).length ? { params } : {}) }; });
/** מגדיל את הפרט עד שהוא נושא את כל הכוחות. המחולל עובר על סולם חיזוקים, והתוצאה נבדקת שוב כאן, גם מול החישוב של התוכנה */
export async function sizeStudio(id: string): Promise<void> {
  if (L.state !== 'on' && !(await probeConnector())) { toast(L.why, true); return; }
  await idle(); const from = get().p; set({ busy: [...L.busy, id] });
  try {
    const x = await sizeStudioJoint(from, id, ask); if (!x) { toast('אין כוחות תקפים בצומת, או שלא נמצא פרט תקין', true); return; }
    if (get().p !== from) { toast('הפרויקט השתנה תוך כדי ההתאמה, ולכן התוצאה לא נקלטה. אפשר להריץ שוב', true); return; }
    const form = (x.reply as { form?: Form }).form; if (form) set({ forms: { ...L.forms, [x.key]: form } });
    commit((p) => ({ ...p, joints: { ...p.joints, [id]: x.choice }, details: prune({ ...p, details: { ...p.details, [x.key]: mergeDetail(p.details?.[x.key], x.detail) } }, x.key) }), `size-${id}`);
    const u = x.state.report!, rerun = x.rerun ? '. קשיחות החיבור השתנתה, ולכן יש להריץ את האנליזה מחדש' : '';
    if (x.ok) toast(`הפרט הותאם לכוחות, ניצול ${(u.maxUtil * 100).toFixed(0)}% במה שנבדק${rerun}`, false, true); else toast(`לא נמצא פרט שעומד בכל הדרישות. נקלט הטוב ביותר, ניצול ${Number.isFinite(u.maxUtil) ? (u.maxUtil * 100).toFixed(0) + '%' : 'לא חסום'}${rerun}`, true);
  } catch (e) { set({ errors: { ...L.errors, [id]: (e as Error).message } }); toast((e as Error).message, true); } finally { set({ busy: L.busy.filter((b) => b !== id) }); }
}
export const setIntentOption = (id: string, k: string, v: ParamValue) => patchIntent(id, (i) => ({ ...i, options: { ...i.options, [k]: v } }));
export async function loadForm(id: string) { const r = requestOf(id); if (!r || L.forms[r.key] || L.busy.includes(id) || L.errors[id]) return; try { const x = await ask({ ...r.req, cases: [] }); if (x.form) set({ forms: { ...L.forms, [r.key]: x.form } }); } catch (e) { set({ errors: { ...L.errors, [id]: (e as Error).message } }); } }

// ───────── עריכה מלאה בחלון המחולל ─────────
let win: Window | null = null, editing: string | null = null;
/** פותח את המחולל על הצומת. החלון מקבל את הבקשה, ומחזיר כוונה בלבד. החישוב והקליטה נשארים כאן */
export function openEditor(id: string) {
  if (!requestOf(id)) return; editing = id; win = window.open('/connector/index.html?k27=1', 'kayan-connector'); if (!win) toast('הדפדפן חסם את חלון המחולל. יש לאשר חלונות קופצים לכתובת הזו', true);
}
if (typeof window !== 'undefined') window.addEventListener('message', (e: MessageEvent) => {
  if (e.origin !== location.origin || !win || e.source !== win || !editing) return; const x = e.data as { type?: string; intent?: StudioIntent } | null, id = editing;
  if (x?.type === 'k27-ready') { const r = requestOf(id); if (r) win.postMessage({ type: 'k27-joint', request: r.req }, location.origin); }
  if (x?.type === 'k27-return' && x.intent && typeof x.intent.family === 'string') { const was = choiceOf(get().p, id); if (was?.studio?.family !== x.intent.family) return; const n = x.intent; void patchIntent(id, () => n).then(() => { if (!L.errors[id]) toast('הפרט חזר מהמחולל ונקלט בצומת', false, true); }); window.focus(); }
});
export type { StudioDetail };
