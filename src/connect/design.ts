import type { StrengthReport } from '../checks/report';
import { add, dot, scale, sub, type Vec3 } from '../core/vec';
import type { ConnChoice, ConnParams, JointComp, LibraryItem, Project, StudioDetail, StudioIntent, Val } from '../model/types';
import { massPerMeter, getProfile } from '../profiles/library';
import { localFrame } from '../geometry/frame';
import { BOLT_SIZES, holeD, JointBuilder } from './builder';
import { handEdited } from './check';
import { design, withBasis } from '../checks/code';
import { P, runCheck, type ConnType } from './conntype';
import { casesOf, checkCases, holds, type LoadCase } from './forces';
import { allElems, derive, invalidParam, type JointState, type Model } from './engine';
import { connType, typesFor } from './registry';
import { broken, settle } from './links';
import { detailKey, isStudio, parseDetail, request } from './studio';
import { TEMPLATES } from './templates';

/*
 * תכן אוטומטי של צומת: התאמה לכוחות והשוואת חלופות.
 * הבנייה והבדיקה רצות על סביבת הצומת בלבד, ולכן מהירות גם במודל גדול.
 */
const near = (p: Vec3, a: Vec3, b: Vec3) => { const d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1))), q = sub(p, add(a, scale(d, t))); return Math.hypot(q.x, q.y, q.z); };
/** פרויקט עם האלמנטים שסביב הצומת בלבד. המזהים נשמרים. */
export function aroundJoint(p: Project, j: JointState): Project {
  const id = new Set([j.site.sec.id, j.site.main?.id, j.site.sec2?.id, j.site.mate?.id]), el = allElems(p).filter((e) => id.has(e.id) || near(j.site.p, e.a, e.b) < 1500).map(({ objId: _, ...e }) => e);
  if (p.forces && j.hold) p = { ...p, forces: { ...p.forces, holds: { [j.id]: j.hold } } };
  const q: Project = { ...p, objects: [], elements: el, overrides: {}, splices: {}, autoConnect: true };
  return derive(q, true).joints.has(j.id) ? q : p;
}

/** סדרת צעדים מהקטן לגדול: זרוע, ברגים, עובי וריתוך */
function growth(t: ConnType, base: ConnParams, moment: boolean): ConnParams[] {
  const steps: ConnParams[] = [{}, ...(t.params.some((d) => d.key === 'tip') ? [{ tip: true }] : [])];
  const has = (k: string) => t.params.some((d) => d.key === k), num = (k: string) => Number(base[k]), sizes = BOLT_SIZES.filter((d) => d <= 30 && d >= num('d'));
  const fix = (d: number): ConnParams => ({ ...(has('p') ? { p: Math.max(num('p'), Math.ceil((3 * holeD(d)) / 5) * 5) } : {}), ...(has('e') ? { e: Math.max(num('e'), Math.ceil((1.5 * holeD(d)) / 5) * 5) } : {}) });
  // זרוע לפני חומר: פלטה בולטת וברך עמוקה יותר יעילות יותר מעובי ומברגים נוספים
  const M = moment, tall = has('hH') ? [1, 1.2, 1.35, 1.5, 1.8] : [1], shapes: ConnParams[] = !M ? [{}] : tall.flatMap((f) => {
    const h: ConnParams = f > 1 ? { hH: Math.ceil((num('hH') * f) / 10) * 10, hL: Math.ceil((num('hL') * f) / 50) * 50 } : {};
    return has('extT') && !base.extT ? [h, { ...h, extT: true }] : [h];
  });
  for (const shape of shapes) for (const kt of [1, 1.25, 1.6, 2, 2.5]) for (const dr of has('rows') ? [0, 1, 2, 3, 4] : has('nf') ? [0, 1, 2, 3] : [0]) for (const d of has('d') ? sizes : [0]) for (const wide of t.families.includes('seat') && has('w') ? [0, 20, 40, 70] : [0]) for (const deep of has('emb') ? [1, 1.3, 1.7, 2.3] : [1]) {
    const c: ConnParams = { ...shape, ...(d ? { d, ...fix(d) } : {}) };
    // עוגן בבסיס: עומק וראש לפי הקוטר
    if (deep > 1) c.emb = Math.min(1200, Math.ceil((num('emb') * deep) / 10) * 10);
    if (has('dh') && d) c.dh = Math.max(num('dh'), Math.ceil((3 * d) / 5) * 5);
    // תושבת רחבה יותר: יעילה מול כוח לאורך הפטה
    if (wide) c.w = num('w') + wide;
    if (has('rows')) c.rows = num('rows') + dr;
    if (has('nf')) { c.nf = num('nf') + dr; c.nw = num('nw') + Math.min(2, dr); }
    for (const k of ['t', 'tf', 'tw']) if (has(k)) c[k] = Math.ceil(num(k) * kt);
    for (const k of ['a', 'aF', 'aW']) if (has(k)) c[k] = Math.ceil(num(k) * kt);
    if (has('stiff') && (kt > 1 || dr)) c.stiff = true;
    if (has('tip')) steps.push({ ...c, tip: base.tip === true }); steps.push(has('tip') ? { ...c, tip: true } : c);
  }
  return steps;
}
const times = (v: Val, k: number): Val => (v === 0 || v === '0' ? v : typeof v === 'number' ? Math.ceil(v * k) : `ceil((${v})*${k})`);
/** מעבה פרט מרכיבים. עובי שמוגדר כפרמטר גדל בפרמטר עצמו, כדי שגם המיקומים שתלויים בו יזוזו. */
function thicker(c: ConnChoice, k: number): Partial<ConnChoice> {
  if (k === 1 || !c.comps) return {};
  const names = new Set((c.vars ?? []).map((v) => v.name)), uses = (v: Val) => typeof v === 'string' && (v.match(/[A-Za-z_]\w*/g) ?? []).some((n) => names.has(n)), grow = new Set(c.comps.flatMap((q) => (q.k === 'plate' || q.k === 'stiff') && typeof q.t === 'string' && names.has(q.t) ? [q.t] : []));
  const val = (v: Val) => (uses(v) ? v : times(v, k));
  return { comps: c.comps.map((q): JointComp => (q.k === 'plate' || q.k === 'stiff' ? { ...q, t: val(q.t), a: val(q.a) } : q)), ...(c.vars ? { vars: c.vars.map((v) => (grow.has(v.name) ? { ...v, expr: times(v.expr, k) } : v)) } : {}) };
}
/** מידות היסוד הן נתון של המקום ולא של סוג המחבר: כשמחליפים סוג הן עוברות איתו. אחרת בדיקת הבטון הייתה עוברת רק כי הנתון אבד */
export const PLACE = ['fL', 'fW', 'fH', 'rebar'];
export function onSite(j: JointState, c: ConnChoice): ConnChoice {
  const t = connType(c.type), keep = Object.fromEntries(PLACE.filter((k) => j.params[k] && t?.params.some((d) => d.key === k)).map((k) => [k, j.params[k]!])); return Object.keys(keep).length ? { ...c, params: { ...c.params, ...keep } } : c;
}
export interface Sized { choice: ConnChoice; report: StrengthReport; state: JointState }

/** 6.3.1: כשהקשיחות של המחבר נכנסה לאנליזה, המומנט חייב להישאר עד 2/3 מההתנגדות. אחרת הפרט החדש שומר על חוזק ומפר את המודל */
const inRange = (p: Project, id: string, t: ConnType, r: StrengthReport) => !t.stiff || t.families.includes('base') || p.fixity[id] !== undefined || r.rows.every((x) => !x.name.includes('מומנט: קבוצות') || x.util <= 2 / 3 + 1e-9);
/** מתאים בחירה אחת לכוחות, או null אם לא נמצא פרט שעובר גם חוזק וגם גאומטריה */
function sizeChoice(p: Project, j0: JointState, t: ConnType, choice: ConnChoice, limit: number): Sized | null {
  if(choice.drives&&Object.keys(choice.drives).length||choice.featureDrives?.length||choice.constraints?.length)return null;
  const id = j0.id, cases = casesOf(p, j0.site, t, choice, true), base = { ...t.defaults(j0.site), ...choice.params }, tryIt = (c: ConnChoice): Sized | null => { const j = derive({ ...p, joints: { ...p.joints, [id]: c } }, true).joints.get(id); return j && !j.problems.length && holds(j.report) && inRange(p, id, t, j.report) ? { choice: c, report: j.report, state: j } : null; };
  if (!t.check || handEdited(choice)) {
    // פרט שנערך נבדק רק מהגאומטריה שלו, ולכן כל צעד נבנה במלואו
    const d0 = Number(base.d) || 0;
    for (const k of [1, 1.25, 1.6, 2]) for (const d of d0 ? BOLT_SIZES.filter((x) => x >= d0 && x <= 24) : [0]) {
      const params: ConnParams = { ...base, ...(d ? { d } : {}) }; for (const q of ['t', 'tf', 'tw', 'a', 'aF', 'aW']) if (typeof params[q] === 'number') params[q] = Math.ceil(Number(params[q]) * k);
      if (d > d0 && typeof params.e === 'number') params.e = Math.max(params.e, Math.ceil((1.5 * holeD(d)) / 5) * 5);
      if (d > d0 && typeof params.p === 'number') params.p = Math.max(params.p, Math.ceil((3 * holeD(d)) / 5) * 5);
      const fit = settle(t, j0.site, params, choice); if (fit.error || invalidParam(t, fit.params)) continue;
      const r = tryIt({ ...choice, type: t.key, params: fit.params, ...thicker(choice, k) }); if (r) return r;
    }
    return null;
  }
  // קודם חישוב חוזק בלבד (מהיר), ורק למועמד שעובר בונים ובודקים גאומטריה.
  // צורה שנתקעה בגאומטריה (למשל אלכסון שכן) מפנה מקום לצורה הבאה.
  const geo = new Map<string, number>();
  for (const s of growth(t, base, hasMoment(cases))) {
    const fit = settle(t, j0.site, { ...base, ...s }, choice), params = fit.params, shape = `${params.hH}/${params.extT}`, n = geo.get(shape) ?? 0;
    if (n >= limit || fit.error || invalidParam(t, params) || broken(t, j0.site, params, choice.limits).length) continue;
    let r: StrengthReport;
    try { r = checkCases(t, { site: j0.site, p: new P(params), steel: p.settings.steel, grade: p.settings.boltGrade, fck: design().fck, b: new JointBuilder(j0.site, p.settings.steel, p.settings.boltGrade) }, null, cases, (q, c) => runCheck(q, c)); } catch { continue; }
    if (!holds(r) || !inRange(p, j0.id, t, r)) continue;
    geo.set(shape, n + 1);
    const x = tryIt({ ...choice, type: t.key, params }); if (x) return x;
  }
  return null;
}
const limitOf = (t: ConnType, p: Project, j: JointState) => (hasMoment(casesOf(p, j.site, t, null, true)) && t.params.some((d) => d.key === 'hH' || d.key === 'extT') ? 3 : 10);

const hasMoment = (l: LoadCase[]) => l.some((k) => (k.loads.M ?? 0) > 0 || (k.loads.Mr ?? 0) > 0);
/** הצומת קיבל כוחות, ביד או מאנליזה בתוקף */
export const hasForces = (p: Project, id: string, valid: boolean): boolean => Object.values(p.loads[id] ?? {}).some((v) => v !== undefined) || (valid && !!p.forces?.joints[id]?.length);

/** אפשר לבדוק את הצומת מול כוחות האנליזה: הם בתוקף, או שמאז רק פרט של מחבר השתנה. מוטות תמיכה ותלייה תלויים גם בתכן האלמנטים, שאינו רץ אז */
export const usable = (m: Pick<Model, 'forcesValid' | 'trial'>, j: JointState): boolean => m.forcesValid || (m.trial && j.family !== 'fly' && j.family !== 'hang');
/** הצומת עם הבדיקה שלו. אחרי שינוי פרט שמשנה קשיחות הבדיקה היא לפי האנליזה האחרונה, ו-trial אומר זאת */
export function tried(p: Project, m: Model, j: JointState): { j: JointState; trial: boolean } {
  if (m.forcesValid || !usable(m, j) || !hasForces(p, j.id, true)) return { j, trial: false };
  const x = withBasis(p.basis, () => derive(aroundJoint(p, j), true).joints.get(j.id)); return x?.report ? { j: { ...j, report: x.report }, trial: true } : { j, trial: false };
}
/** חיזוק: מגדיל ברגים, עובי וריתוך עד שכל מה שנבדק עובר ואין בעיה גאומטרית. מחליף סוג רק כשהנוכחי אינו מספיק. */
export const strengthen = (p: Project, id: string, blocked:string[]=[]): Sized | null => withBasis(p.basis, () => strengthen0(p, derive(p), id, blocked));
function strengthen0(p0: Project, m: Model, id: string, blocked:string[]): Sized | null {
  const j0 = m.joints.get(id); if (!j0?.type || !hasForces(p0, id, usable(m, j0))) return null;
  const p = usable(m, j0) ? p0 : { ...p0, forces: null };
  const q = aroundJoint(p, j0), cur = j0.choice ?? { type: j0.type.key }, own = sizeChoice(q, j0, j0.type, { ...cur, type: j0.type.key, params: j0.params }, limitOf(j0.type, q, j0));
  if (own) return own;
  // סוג אחר שמשנה את הצומת מקשיח לפרקי, או שאין לו הגדרה, משנה את שלד החישוב. זו החלטה של המשתמש ולא חיזוק
  const acts = (s: JointState) => (s.fixity === null ? 'none' : s.fixity === 'pinned' ? 'pin' : 'moment'), was = acts(j0);
  for (const t of typesFor(j0.family)) if (t !== j0.type && !blocked.includes(t.key) && !isStudio(t.key) && t.check && !t.fits(j0.site)) { const r = sizeChoice(q, j0, t, onSite(j0, { type: t.key }), limitOf(t, q, j0)); if (r && (was === 'none' || acts(r.state) === was)) return r; }
  return null;
}

/** פרט שנמצא לצומת דומה: נבדק כאן על הכוחות והגאומטריה של הצומת הזה */
function reuse(p0: Project, m: Model, id: string, c: ConnChoice): ConnChoice | null {
  const j0 = m.joints.get(id)!; if (j0.choice && (handEdited(j0.choice) || Object.keys(j0.choice).some((k) => k !== 'type' && k !== 'params'))) return null;
  const p = aroundJoint(usable(m, j0) ? p0 : { ...p0, forces: null }, j0), choice = onSite(j0, c), j = derive({ ...p, joints: { ...p.joints, [id]: choice } }, true).joints.get(id);
  return j?.type && !j.problems.length && !j.error && holds(j.report) && inRange(p, id, j.type, j.report) ? choice : null;
}
/**
 * חיזוק של כמה מחברים. מכל קבוצה של צמתים דומים מתחילים בעמוס ביותר, והפרט שלו נבדק באחרים לפני שמחפשים להם פרט משלהם.
 * כך יוצאים מעט פרטים שונים לייצור, והחיפוש קצר. מחזיר רק את מי שנמצא לו פרט שעומד.
 */
export function* strengthenMany(p: Project, m: Model, ids: string[], blocked: string[] = []): Generator<number, Record<string, ConnChoice>> {
  const got: Record<string, ConnChoice> = {}, found = new Map<string, ConnChoice[]>(), key = (id: string) => { const s = m.joints.get(id)!.site; return [m.joints.get(id)!.type?.key, s.sec.profile, s.main?.profile, !!s.sec2].join('|'); }, util = (id: string) => m.joints.get(id)?.report?.maxUtil ?? 0;
  let n = 0; for (const id of ids.filter((x) => m.joints.get(x)?.type).sort((a, b) => util(b) - util(a))) {
    yield n++; const k = key(id), l = found.get(k) ?? [];
    const c = withBasis(p.basis, () => { for (const x of l) { const r = reuse(p, m, id, x); if (r) return r; } const own = strengthen0(p, m, id, blocked)?.choice ?? null; if (own && !handEdited(own) && Object.keys(own).every((q) => q === 'type' || q === 'params') && l.length < 3) found.set(k, [...l, own]); return own; });
    if (c) got[id] = c;
  }
  return got;
}

export interface StudioSized { choice: ConnChoice; key: string; detail: StudioDetail; state: JointState; reply: unknown; ok: boolean; /** הקשיחות השתנתה, ולכן יש להריץ אנליזה מחדש */ rerun: boolean }
/**
 * חיזוק פרט מהמחולל. המחולל עובר על סולם חיזוקים ומחזיר את הראשון שעומד, והפרט נבנה ונבדק כאן על אותם כוחות, גם בחישוב של התוכנה.
 * אם הבדיקה כאן מחמירה יותר, או שהפרט פוגע במבנה, המחולל ממשיך מהצעד הבא. ask שולח בקשה למחולל ומחזיר את תשובתו.
 */
export async function sizeStudioJoint(p0: Project, id: string, ask: (req: object) => Promise<unknown>): Promise<StudioSized | null> {
  const m = derive(p0), j = m.joints.get(id), c = j?.choice ?? null, intent = c?.studio; if (!j?.type || !c || !intent || Object.keys(intent.drives??{}).length || c.featureDrives?.length || c.constraints?.length || !hasForces(p0, id, usable(m, j))) return null;
  const p = aroundJoint(usable(m, j) ? p0 : { ...p0, forces: null }, j), t = j.type, req = withBasis(p.basis, () => request(p, j.site, intent, casesOf(p, j.site, t, c, true))); let best: StudioSized | null = null;
  for (let from = 0; ; ) {
    let x: { detail: unknown; intent: StudioIntent; passed: boolean; step: number; steps: number }; try { x = (await ask({ ...req, size: true, from })) as typeof x; } catch (e) { if (best) break; throw e; }
    const detail = parseDetail(x.detail), choice = { ...c, studio: x.intent }, key = withBasis(p.basis, () => detailKey(j.site, x.intent)), s = derive({ ...p, joints: { ...p.joints, [id]: choice }, details: { ...p.details, [key]: detail } }, true).joints.get(id);
    if (s?.report && !s.problems.length) {
      const ok = s.report.status !== 'fail' && !s.report.uncovered?.length && inRange(p, id, t, s.report), now = { choice, key, detail, state: s, reply: x, ok, rerun: !!t.stiff && p.fixity[id] === undefined && s.stiff?.sj !== j.stiff?.sj };
      if (!best || ok || s.report.maxUtil < best.state.report!.maxUtil) best = now; if (ok) break;
    }
    from = x.step + 1; if (from >= x.steps || !x.passed) break;
  }
  return best;
}

export interface Alternative {
  key: string; name: string; kind: 'type' | 'template' | 'library';
  choice: ConnChoice;
  /** מתאים: עומד בכל מה שנבדק. open: נבנה נקי ובלי מסקנת חוזק. fail: לא נמצא פרט שעובר. */
  state: 'ok' | 'open' | 'fail';
  util: number | null; note: string;
  bolts: number; sizes: string; plateKg: number; weldM: number; parts: number;
  current: boolean;
}
export function quantities(j: JointState) {
  const b = j.b; if (!b) return { bolts: 0, sizes: '', plateKg: 0, weldM: 0, parts: 0 };
  const steel = b.parts.filter((m) => m.kind === 'plate' || m.kind === 'cleat'), poly = (c: { s: number; u: number }[]) => Math.abs(c.reduce((a, q, i) => { const r = c[(i + 1) % c.length]!; return a + q.s * r.u - r.s * q.u; }, 0)) / 2;
  const kg = steel.reduce((a, m) => a + (m.contour ? poly(m.contour) * getProfile(m.profile).dims.t! * 7.85e-6 : (localFrame(m).length / 1000) * massPerMeter(getProfile(m.profile), 7850)), 0);
  return { bolts: b.bolts.length, sizes: [...new Set(b.bolts.map((q) => `M${q.d}`))].join(', '), plateKg: Math.round(kg * 10) / 10, weldM: Math.round(b.welds.reduce((a, w) => a + w.length, 0) / 100) / 10, parts: steel.length };
}
/** מועמדים להשוואה. כל אחד מחושב בנפרד, כדי שהמסך יתעדכן תוך כדי. */
export function candidatesFor(p: Project, j: JointState, library: LibraryItem[]): { key: string; name: string; kind: Alternative['kind']; choice: ConnChoice }[] {
  const s = j.site;
  return [
    ...typesFor(j.family).filter((t) => t.key !== 'custom' && (!isStudio(t.key) || t.key === j.type?.key) && !t.fits(s)).map((t) => ({ key: t.key, name: t.name, kind: 'type' as const, choice: t.key === j.type?.key && j.choice ? j.choice : onSite(j, { type: t.key }) })),
    ...TEMPLATES.filter((t) => t.families.includes(j.family) && !t.fits(s)).map((t) => ({ key: `tpl:${t.key}`, name: t.name, kind: 'template' as const, choice: t.make(s) })),
    ...[...p.library, ...library.filter((x) => !p.library.some((q) => q.id === x.id))].filter((x) => x.family === j.family).map(({ id, name, family: _, ...c }) => ({ key: `lib:${id}`, name, kind: 'library' as const, choice: onSite(j, { ...c, label: name }) })),
  ];
}
/** local: הפרויקט סביב הצומת (aroundJoint), עם forces רק אם הם בתוקף */
export const evaluate = (local: Project, j: JointState, c: ReturnType<typeof candidatesFor>[number]): Alternative => withBasis(local.basis, () => evaluate0(local, j, c));
function evaluate0(local: Project, j: JointState, c: ReturnType<typeof candidatesFor>[number]): Alternative {
  const id = j.id, loaded = !!j.type && casesOf(local, j.site, j.type, null, true).some((k) => Object.values(k.loads).some((v) => !!v)), t = connType(c.choice.type), current = c.kind === 'type' ? j.type?.key === c.key && !j.choice?.label : !!j.choice?.label && j.choice.label === c.name;
  const pack = (state: Alternative['state'], x: JointState | null, choice: ConnChoice, note: string): Alternative => ({ ...c, choice, state, note, current, util: x?.report && Number.isFinite(x.report.maxUtil) && x.report.status !== 'none' ? x.report.maxUtil : null, ...(x ? quantities(x) : { bolts: 0, sizes: '', plateKg: 0, weldM: 0, parts: 0 }) });
  if (!t) return pack('fail', null, c.choice, 'סוג המחבר אינו קיים');
  const build = () => derive({ ...local, joints: { ...local.joints, [id]: c.choice } }, true).joints.get(id) ?? null;
  // את הפרט מהמחולל מתאימים רק במחולל. כאן מוצג מה שכבר חושב
  if (loaded && isStudio(t.key)) { const x = build(), r = x?.report, why = x?.error ?? x?.problems[0]; return pack(why || r?.status === 'fail' ? 'fail' : holds(r) ? 'ok' : 'open', x, c.choice, why ?? (r?.status === 'fail' ? `לא עומד: ${r.governing}` : r?.missing[0] ?? '')); }
  if (loaded) { const r = sizeChoice(local, j, t, c.choice, 3); if (r) return pack(r.report.onlyMinor ? 'open' : 'ok', r.state, r.choice, r.report.onlyMinor ? `עומד במה שנבדק. לא נבדק: ${r.report.uncovered!.join(', ')}` : ''); }
  const x = build(), why = x?.problems[0] ?? '';
  if (why) return pack('fail', x, c.choice, why);
  if (!loaded) return pack('open', x, c.choice, 'אין כוחות תכן');
  const r = x?.report;
  if (r?.status === 'none') return pack('open', x, c.choice, r.uncovered ? `לא נבדק: ${r.uncovered.join(', ')}` : `חסר: ${r.missing.join(', ')}`);
  return pack('fail', x, c.choice, r?.governing ? `לא עומד: ${r.governing}` : 'לא נמצא פרט שעומד בכוחות');
}

/*
 * פרט אחד לכל הצמתים הזהים. הכוחות שונים ממסגרת למסגרת, ולכן פרט שהותאם לצומת אחד נבדק גם בצמתים הקובעים האחרים.
 */
export interface Place { local: Project; j: JointState }
const COMP = ['N', 'Vy', 'Vz', 'Mx', 'My', 'Mz'] as const;
/** הצומת עצמו, ומכל האחרים רק אלה שבהם אחד מרכיבי הכוח הוא הגדול או הקטן ביותר */
export function placesOf(p0: Project, joints: ReadonlyMap<string, JointState>, id: string, same: string[], valid: boolean): Place[] {
  const j = joints.get(id); if (!j) return []; const p = valid ? p0 : { ...p0, forces: null }, pick = new Set<string>();
  const list = same.filter((x) => hasForces(p0, x, valid));
  for (const c of COMP) for (const sg of [1, -1]) { let best = '', top = 0; for (const x of list) for (const e of p.forces?.joints[x] ?? []) { const v = sg * e[c]; if (v > top) { top = v; best = x; } } if (best) pick.add(best); }
  for (const c of ['V', 'T', 'C', 'M', 'Mr'] as const) { let best = '', top = 0; for (const x of list) { const v = p.loads[x]?.[c] ?? 0; if (v > top) { top = v; best = x; } } if (best) pick.add(best); }
  { let best = '', top = 0; for (const x of list) { const v = joints.get(x)?.hold?.N ?? 0; if (v > top) { top = v; best = x; } } if (best) pick.add(best); }
  return [j, ...[...pick].map((x) => joints.get(x)!)].map((q) => ({ local: aroundJoint(p, q), j: q }));
}
/** מתאים פרט לכל המקומות יחד. הניצול הוא הגבוה מביניהם, ו-at הוא הצומת שקובע אותו */
export function evaluateAll(at: Place[], c: ReturnType<typeof candidatesFor>[number]): Alternative & { at?: string } {
  const [first, ...rest] = at; let r = evaluate(first!.local, first!.j, c), lead = ''; if (r.state === 'fail' || !rest.length) return r;
  const look = (q: Place, choice: ConnChoice): JointState | null => withBasis(q.local.basis, () => derive({ ...q.local, joints: { ...q.local.joints, [q.j.id]: onSite(q.j, choice) } }, true).joints.get(q.j.id) ?? null);
  for (let round = 0; round < 4; round++) {
    const seen = rest.map((q) => ({ q, x: look(q, r.choice) })), bad = seen.filter(({ x }) => x?.report && !x.problems.length && x.report.status === 'fail').sort((a, b) => b.x!.report!.maxUtil - a.x!.report!.maxUtil)[0];
    if (!bad) { let util = r.util, w = lead; for (const { q, x } of seen) { const u = x?.report && x.report.status !== 'none' && !x.problems.length ? x.report.maxUtil : 0; if (u > (util ?? 0)) { util = u; w = q.j.id; } } return { ...r, util, ...(w ? { at: w } : {}) }; }
    const n = evaluate(bad.q.local, bad.q.j, { ...c, choice: r.choice }); r = { ...n, current: r.current }; lead = bad.q.j.id;
    if (n.state === 'fail') return { ...r, util: bad.x!.report!.maxUtil, at: bad.q.j.id, note: `לא עומד בצומת זהה אחר: ${bad.x!.report!.governing ?? ''}` };
  }
  return { ...r, state: 'fail', note: 'לא נמצא פרט אחד שעומד בכל הצמתים הזהים' };
}
