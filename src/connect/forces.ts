import { resolve } from '../basis';
import { design } from '../checks/code';
import { hash53 } from '../core/hash';
import { add, dot, len, scale, sub } from '../core/vec';
import type { StrengthReport, StrengthRow } from '../checks/report';
import type { AnalysisReport, ConnChoice, Elem, EndForces, Fixity, ForceSet, Hold, JointLoads, Project, Sag, SagValue, SideForce, Steel } from '../model/types';
import { steel as steelOf } from '../checks/ec3';
import { sec as secOf } from '../profiles/sec';
import { designProps } from '../profiles/design';
import { checkJoint, handEdited } from './check';
import { faceJoint, type CheckCtx, type ConnType } from './conntype';
import { view, type Site } from './site';
import { pairOf } from './types/endplates';

/*
 * מהכוחות של האנליזה לבדיקת המחבר. כל צירוף נבדק לבדו, כי שילוב מרבי מצירופים שונים אינו מצב שקורה.
 * רכיב שהבדיקה אינה מכסה נרשם כלא מכוסה ומונע מסקנה. רכיב זניח נרשם עם ערכו.
 */
export interface LoadCase { name: string; loads: JointLoads; neglected: string[]; lost: string[] }

/** רעש חישוב: מתחת לזה הרכיב הוא אפס */
const NOISE = 0.05;
const kN = (x: number) => (Math.abs(x) < 10 ? x.toFixed(1) : x.toFixed(0));

/** takes: הרכיבים המשניים שהבדיקה של הפרט הזה מכסה */
export function toCase(site: Site, t: ConnType, name: string, ends: EndForces[], steel: string, takes: SideForce[]): LoadCase {
  const S = secOf(site.sec.profile), D = designProps(site.sec.profile), fy = steelOf(site.sec.material || steel, S.tf || S.tw).fy;
  const sum = (k: 'N' | 'Vy' | 'Vz' | 'Mx' | 'My' | 'Mz') => ends.reduce((a, e) => a + e[k], 0), neglected: string[] = [], lost: string[] = [], z = (x: number) => (Math.abs(x) < NOISE ? 0 : x);
  const minor = (label: string, x: number, lim: number, unit: string) => { if (!z(x)) return; (Math.abs(x) <= lim ? neglected : lost).push(`${label} ${kN(Math.abs(x))} ${unit}`); };
  const Vz = z(sum('Vz')), Vy = z(sum('Vy')), l: JointLoads = { V: 0, T: 0, C: 0, M: 0, Mr: 0 }, small = (x: number) => Math.max(0.5, design().minor * Math.abs(x));
  const Mz = (D.Wplz * fy) / 1e6, Mx = D.It ? ((D.It / Math.max(S.tf, S.tw)) * fy) / Math.sqrt(3) / 1e6 : 0;
  // שתי יחידות פטה מאותו סמך: המומנט עובר ביניהן ולא למחבר
  const big = (k: 'Mx' | 'My' | 'Mz') => ends.reduce((a, e) => (Math.abs(e[k]) > Math.abs(a) ? e[k] : a), 0);
  const side = (k: SideForce, label: string, x: number, lim: number, unit: string) => { if (takes.includes(k)) l[k] = Math.abs(z(x)); else minor(label, x, lim, unit); };
  // צירי המחבר: X ניצב לפלטה. באלמנט משופע חלק מהגזירה הופך לכוח ניצב, ולהפך.
  const ax = ['beamColumn', 'beamBeam', 'cap'].includes(site.family) ? faceJoint(site).ax : null, pr = site.family === 'apex' || site.family === 'splice' ? pairOf(site) : null;
  const X = ax?.X ?? (pr ? scale(pr.N, dot(pr.N, site.dir) >= 0 ? 1 : -1) : null), c = X ? Math.min(1, Math.abs(dot(site.dir, X))) : 1, sn = Math.sqrt(1 - c * c), mx = big('Mx') * c, mz = big('Mz') * c;
  side('Mx', 'פיתול Mx', Math.abs(mx) + Math.abs(big('Mz')) * sn, design().minor * Mx, 'kNm'); side('Mz', 'מומנט מחוץ למישור Mz', Math.abs(mz) + Math.abs(big('Mx')) * sn, design().minor * Mz, 'kNm');

  if (site.family === 'seat') {
    // V לוחץ אל הנושא, T מרחיק ממנו
    if (Vz > 0) l.T = Vz; else l.V = -Vz;
    side('Vy', 'כוח לאורך השיפוע', Vy, small(Vz), 'kN');
    // הברגים של כל יחידה נושאים את הכוח שלה, והתושבת את ההפרש. נלקח הגדול.
    side('A', 'כוח לאורך הפטה', Math.max(...ends.map((e) => Math.abs(e.N)), ends.length > 1 ? Math.abs(ends[0]!.N - ends[1]!.N) : 0), small(Vz), 'kN');
    side('Me', 'מומנט בקצה הפטה', big('My'), (design().minor * D.Wply * fy) / 1e6, 'kNm');
    return { name, loads: l, neglected, lost };
  }
  const f = view(site.sec).f, on = X ? add(add(scale(site.dir, sum('N')), scale(f.v, sum('Vz'))), scale(f.u, sum('Vy'))) : null, N = z(on ? dot(on, X!) : sum('N')); if (N > 0) l.T = N; else l.C = -N;
  if (site.family === 'brace' || site.family === 'web' || site.family === 'fly' || site.family === 'hang') {
    if (takes.includes('Vy')) l.V = Math.hypot(Vy, Vz); else minor('גזירה באלכסון', Math.hypot(Vy, Vz), small(N), 'kN');
    // מחוץ למישור המסבך. במישור שלו הקצה משוחרר, ולכן רק אחד משני המומנטים אינו אפס
    if (takes.includes('Mz')) l.Mz = z(Math.hypot(sum('My'), sum('Mz'))); else minor('מומנט באלכסון', sum('My'), (design().minor * D.Wply * fy) / 1e6, 'kNm');
    return { name, loads: l, neglected, lost };
  }
  const inP = on ? z(len(sub(sub(on, scale(X!, dot(on, X!))), scale(f.u, dot(on, f.u))))) : Math.abs(Vz);
  // בבסיס ובפלטת ראש הברגים נושאים גזירה בכל כיוון, ולכן נבדק השקול
  if (site.family === 'base' || site.family === 'cap' || (rigidType(t, site) && !takes.includes('Vy'))) l.V = Math.hypot(Vy, inP);
  else { l.V = inP; side('Vy', 'גזירה מחוץ למישור Vy', Vy, small(Vz), 'kN'); }
  if (site.family === 'base' && takes.includes('Vy')) l.Vy = Math.abs(Vy);
  // My מוגדר לפי גב האלמנט. ברכס הבדיקה מוגדרת לפי הצד העליון בעולם.
  let M = z(sum('My'));
  if ((site.family === 'apex' || site.family === 'splice') && dot(view(site.sec).f.v, pairOf(site).Y) < 0) M = -M;
  if (site.family === 'apex') M = -M;
  if (M >= 0) l.M = M; else l.Mr = -M;
  return { name, loads: l, neglected, lost };
}

const rigidType = (t: ConnType, s: Site) => !t.pinned && ['beamColumn', 'beamBeam', 'apex', 'splice'].includes(s.family) && t.key !== 'custom' && (typeof t.carries === 'function' ? t.carries(s) : t.carries ?? '').includes('M');
/** קצה מיתר שמרותך סביב לעמוד: פרק במישור המסבך בלבד (EN 1993-1-8 5.1.5). מחוץ למישור הריתוך רציף, והוא מחזיק את העמוד מפני סיבוב סביב צירו. המומנט הזה נבדק בריתוך. */
export const chordEnd = (t: ConnType, s: Site) => t.key === 'weld' && s.family === 'beamColumn' && s.sec.role === 'chord';
/** מוט מסבך שמרותך לשני הפרופילים של מיתר כפול: פרק במישור המסבך, ומחוץ לו שני התפרים הם זוג כוחות. כך המוט מחזיק את המיתר מפני פיתול */
export const webEnd = (t: ConnType, s: Site) => t.key === 'twinWeld' && s.family === 'web';
/** התנהגות הצומת לפי סוג המחבר. null = הסוג אינו קובע, והמשתמש צריך להצהיר. */
export function typeFixity(t: ConnType, s: Site): 'rigid' | 'pinned' | null {
  if (['base', 'cap', 'seat', 'brace', 'web', 'cross', 'fly', 'hang'].includes(s.family) || t.pinned) return t.key === 'custom' && s.family !== 'cross' ? null : 'pinned';
  // מסבך, EN 1993-1-8 5.1.5: המיתר רציף בריתוך המשך בחדירה מלאה, וקצה המיתר על העמוד הוא פרק
  if (s.sec.role === 'chord') { if (chordEnd(t, s)) return 'pinned'; if (t.key === 'miter' && s.main?.role === 'chord' && s.main.profile === s.sec.profile) return 'rigid'; }
  // מוט לחיצה בין מסבכים, על פלטת קשר אחת: כמו אלכסון באותו מחבר
  if (t.key === 'gussetTongue' && s.family === 'beamBeam' && s.main?.role === 'chord') return 'pinned';
  return rigidType(t, s) ? 'rigid' : null;
}

/** כוח התמיכה באגף נבדק לבדו, כפי שהסעיף דורש, ובשני הסימנים */
export const holdCase = (h: Hold): LoadCase => ({ name: `תמיכה באגף, ${h.combo}`, loads: { T: h.N / 1e3, C: h.pull ? 0 : h.N / 1e3 }, neglected: [], lost: [] });
/** כל המצבים שהצומת נבדק בהם: ההזנה הידנית, וכל צירוף מהאנליזה */
export function casesOf(p: Project, site: Site, t: ConnType, ch: ConnChoice | null, analysis: boolean, more: EndForces[] = []): LoadCase[] {
  const own = p.loads[site.id], out: LoadCase[] = [], by = new Map<string, EndForces[]>();
  if (own && Object.values(own).some((v) => v !== undefined)) out.push({ name: '', loads: own, neglected: [], lost: [] });
  if (analysis) for (const e of [...(p.forces?.joints[site.id] ?? []), ...more]) { const l = by.get(e.combo); if (l) l.push(e); else by.set(e.combo, [e]); }
  const hold = analysis ? p.forces?.holds?.[site.id] : undefined; if (hold) out.push(holdCase(hold));
  for (const [k, l] of by) out.push(toCase(site, t, k, l, p.settings.steel, t.check && !handEdited(ch) ? (typeof t.takes === 'function' ? t.takes(site) : t.takes ?? []) : []));
  // EQU: קבוע מייצב בלי מלוא המשקל. הקבוע בעמוד אינו נמסר לבדו, ולכן נלקח ממנו חסם עליון: הלחיצה הגדולה חלקי γG
  if (site.family === 'base') { const { Gsup } = design().factors, dead = Math.max(0, ...[...by.values()].flat().map((e) => -e.N)) / Gsup, dN = (1 - design().ground.Gstb) * dead; for (const c of out) if (c.name) c.loads = { ...c.loads, dN, ...(/^U\d+r/.test(c.name) ? { rocks: true } : {}) }; }
  return out;
}

/** הפרט עומד בכל מה שנבדק. אינו אומר שיש מסקנת חוזק מלאה: רכיבים לא מכוסים נשארים בדוח. */
export const holds = (r?: StrengthReport | null): r is StrengthReport => !!r && (r.status === 'partial' || !!r.onlyMinor);

/** בדיקה של כל המצבים ואיחוד: מכל מצב גבול נשמר הצירוף הקובע */
export function checkCases(t: ConnType, c: Omit<CheckCtx, 'loads'>, ch: ConnChoice | null, cases: LoadCase[], check = checkJoint): StrengthReport {
  const one = (k: LoadCase): StrengthReport => {
    const r = check(t, { ...c, loads: k.loads }, ch), open = k.neglected.length ? [...r.open, ...k.neglected.map((x) => `${x} הוזנח (עד ${design().minor * 100}% מחוזק החתך או מהכוח הראשי)`)] : r.open;
    if (!k.lost.length) return { ...r, open };
    return { ...r, open, status: r.status === 'fail' ? 'fail' : 'none', uncovered: [...(r.uncovered ?? []), ...k.lost], ...(r.status === 'partial' ? { onlyMinor: true } : {}) };
  };
  if (cases.length === 1 && !cases[0]!.name) return one(cases[0]!);
  const all = cases.map((k) => ({ k, r: one(k) })), rows = new Map<string, StrengthRow>(), tag = (k: LoadCase) => k.name || 'הזנה ידנית';
  for (const { k, r } of all) for (const x of r.rows) { const o = rows.get(x.name); if (!o || x.util > o.util) rows.set(x.name, { ...x, combo: tag(k) }); }
  const uniq = (f: (r: StrengthReport) => string[] | undefined) => [...new Set(all.flatMap(({ r }) => f(r) ?? []))], unc = new Map<string, { s: string; v: number }>();
  // אותו רכיב בכמה צירופים: מוצג הגדול
  const put = (x: string, k: LoadCase) => { const m = /^(.*?) ([\d.]+) (kNm?)$/.exec(x), key = m ? m[1]! : x, v = m ? Number(m[2]) : 0, o = unc.get(key); if (!o || v > o.v) unc.set(key, { s: `${x} (${tag(k)})`, v }); };
  for (const { k, r } of all) for (const x of r.uncovered ?? []) put(x, k);
  const neg = new Map<string, { s: string; v: number }>(), open = uniq((r) => r.open).filter((x) => { const m = /^(.*?) ([\d.]+) (kNm?) הוזנח/.exec(x); if (!m) return true; const o = neg.get(m[1]!); if (!o || Number(m[2]) > o.v) neg.set(m[1]!, { s: x, v: Number(m[2]) }); return false; });
  const list = [...rows.values()], gov = list.reduce<StrengthRow | undefined>((a, x) => (!a || x.util > a.util ? x : a), undefined), st = all.map(({ r }) => r.status);
  const rules = new Map(all.flatMap(({ r }) => r.rules).map((x) => [x.name, x] as const)), uncovered = [...unc.values()].map((x) => x.s);
  return {
    status: st.includes('fail') ? 'fail' : st.includes('none') || !st.length ? 'none' : 'partial',
    rows: list, rules: [...rules.values()], open: [...open, ...[...neg.values()].map((x) => x.s)], missing: uniq((r) => r.missing), maxUtil: gov?.util ?? 0,
    ...(uncovered.length ? { uncovered } : {}), ...(st.includes('none') && all.every(({ r }) => r.status === 'partial' || r.onlyMinor) ? { onlyMinor: true } : {}), ...(gov ? { governing: gov.combo ? `${gov.name}, ${gov.combo}` : gov.name } : {}),
  };
}

/** חתימת כל מה שהאנליזה תלויה בו: אלמנטים, חתכים, חומר והתנהגות הצמתים. פרט המחבר עצמו אינו חלק ממנה. */
export function modelKey(elems: Elem[], fix: Map<string, Fixity | null>, steel: Steel): string {
  const r = (x: number) => Math.round(x * 10) / 10, v = (q?: { x: number; y: number; z: number }) => (q ? [r(q.x), r(q.y), r(q.z)] : 0);
  const s = JSON.stringify([
    elems.map((e) => [e.id, e.role, e.profile, e.material ?? steel, v(e.a), v(e.b), e.up ? [e.up.x, e.up.y, e.up.z].map((x) => Math.round(x * 1e4)) : 0, e.roll ?? 0, e.mirror ? 1 : 0, ...(e.twin ? [[e.twin.gap, e.twin.a]] : [])]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
    [...fix].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  ]);
  return `m2-${hash53(s)}`;
}

/** חתימת העומסים והמקדמים שלהם. המקור הוא תיעוד ואינו משנה תוצאה. */
export function loadsKey(p: Pick<Project, 'basis'>): string {
  const { actions: a, factors: f } = resolve(p.basis), s = JSON.stringify([a.dead, a.live, a.snow, a.wind, a.wind ? [a.vb, a.terrain] : 0, f]);
  let h = 5381, k = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = (Math.imul(h, 33) ^ c) >>> 0; k = (Math.imul(k, 33) ^ c) >>> 0; }
  return `a2-${h.toString(36)}${k.toString(36)}`;
}

/** חתימת השלד והעומסים בלי פרטי המחברים. כשרק היא נשמרה, הכוחות הקודמים משמשים לניסיון בסטודיו ולא לייצור */
export const frameKey = (p: Project, elems: Elem[]): string => `f1-${hash53(JSON.stringify([modelKey(elems, new Map(), p.settings.steel), loadsKey(p), p.objects.map(({ name: _, ...o }) => o), p.surfaces, Object.entries(p.fixity).sort(([a], [b]) => (a < b ? -1 : 1))]))}`;

const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((q): q is string => typeof q === 'string') : []);
/** דוח ההרצה מתוך הקובץ, גם כשההרצה לא הושלמה. null: קובץ חיצוני בלי דוח. */
export function readReport(o: { report?: unknown }): AnalysisReport | null {
  const r = o.report as Partial<AnalysisReport> | undefined; if (r === undefined) return null;
  if (!r || !['ok', 'failed', 'mismatch'].includes(r.status!) || !Array.isArray(r.combos)) throw new Error('דוח האנליזה בקובץ אינו תקין');
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  return {
    status: r.status!, check: String(r.check ?? ''), facts: list(r.facts), notes: list(r.notes), reasons: list(r.reasons),
    combos: r.combos.map((c) => ({ id: String(c.id), kind: c.kind === 'sls' ? 'sls' : 'uls', text: String(c.text ?? ''), ok: c.ok === true, ...(c.why ? { why: String(c.why) } : {}), ...(c.stay ? { stay: String(c.stay) } : {}), ...(c.member ? { member: String(c.member) } : {}), ...(c.only === 'purlin' || c.only === 'clad' || c.only === 'line' ? { only: c.only } : {}), d: n(c.d), drift: n(c.drift), slack: n(c.slack), amp: n(c.amp), residual: n(c.residual), diff: c.diff ? { N: n(c.diff.N), M: n(c.diff.M), d: n(c.diff.d) } : null })),
  };
}

/** האלמנטים שקרסו בצירופים שנכשלו */
export function collapsed(f: Pick<ForceSet, 'report'> | null): Map<string, AnalysisReport['combos']> {
  const out = new Map<string, AnalysisReport['combos']>(); for (const c of f?.report?.combos ?? []) if (!c.ok && c.member) (out.get(c.member) ?? out.set(c.member, []).get(c.member)!).push(c); return out;
}

const NUM = ['N', 'Vy', 'Vz', 'Mx', 'My', 'Mz'] as const;
/** קריאת קובץ כוחות. כל שישה הרכיבים חייבים להופיע: רכיב חסר אינו אפס. */
export function parseForces(text: string): Omit<ForceSet, 'at'> {
  let o: { format?: string; engine?: { name?: string; version?: string }; modelKey?: string; loadsKey?: unknown; inputKey?: unknown; report?: unknown; units?: { force?: string; moment?: string }; ends?: unknown; members?: unknown; defl?: unknown };
  try { o = JSON.parse(text) as typeof o; } catch { throw new Error('הקובץ אינו JSON תקין'); }
  if (o?.format !== 'k27-forces/1') throw new Error('הקובץ אינו קובץ כוחות של התוכנה (k27-forces/1)');
  if (o.units?.force !== 'kN' || o.units.moment !== 'kNm') throw new Error('היחידות בקובץ חייבות להיות kN ו-kNm');
  if (typeof o.modelKey !== 'string' || !o.modelKey) throw new Error('חסרה בקובץ חתימת המודל');
  const report = readReport(o);
  const stop = (why = ''): never => { throw new Error(`האנליזה לא הושלמה: ${report!.reasons.join('. ') || why || 'יש צירופים שנכשלו'}`); };
  // צירופים שהושלמו נקלטים גם כשאחרים נכשלו, והתוצאה חלקית. פער בין המנועים אינו נקלט, וגם לא דוח שסותר את עצמו
  const lost = new Set(report?.combos.filter((c) => !c.ok).map((c) => c.id) ?? []); if (report && (report.status === 'mismatch' || (report.status === 'ok') !== !lost.size)) stop();
  if (!Array.isArray(o.ends) || !o.ends.length) { if (lost.size) stop(); throw new Error('אין כוחות בקובץ'); }
  const joints: Record<string, EndForces[]> = {}, seen = new Set<string>();
  for (const [i, x] of (o.ends as Record<string, unknown>[]).entries()) {
    const at = `שורה ${i + 1}`;
    if (!x || typeof x.joint !== 'string' || typeof x.member !== 'string' || typeof x.combo !== 'string' || !x.combo) throw new Error(`${at}: חסר צומת, אלמנט או צירוף`);
    for (const k of NUM) if (typeof x[k] !== 'number' || !Number.isFinite(x[k])) throw new Error(`${at}: הרכיב ${k} חסר או אינו מספר`);
    if (lost.has(x.combo)) throw new Error(`${at}: יש כוחות לצירוף ${x.combo}, שלפי הדוח לא הושלם`);
    const id = JSON.stringify([x.joint, x.member, x.combo]); if (seen.has(id)) throw new Error(`${at}: אותו קצה מופיע פעמיים באותו צירוף`); seen.add(id);
    (joints[x.joint] ??= []).push({ member: x.member, combo: x.combo, ...(Object.fromEntries(NUM.map((k) => [k, x[k]])) as Pick<EndForces, (typeof NUM)[number]>) });
  }
  const members: NonNullable<ForceSet['members']> = {};
  if (o.members !== undefined) for (const [k, v] of Object.entries((o.members ?? {}) as Record<string, { x?: unknown; f?: unknown }>)) {
    const x = v?.x, f = v?.f, num = (a: unknown): a is number[] => Array.isArray(a) && a.every((q) => typeof q === 'number' && Number.isFinite(q));
    if (!num(x) || x.length < 2 || !f || typeof f !== 'object' || Object.values(f).some((a) => !num(a) || a.length !== 6 * x.length)) throw new Error(`הכוחות לאורך האלמנט ${k} פגומים`);
    members[k] = { x, f: f as Record<string, number[]> };
  }
  const defl: Record<string, Sag> = {}, val = (q: unknown): q is SagValue => Array.isArray(q) && q.length === 3 && Number.isFinite(q[0]) && typeof q[1] === 'string' && Number.isFinite(q[2]);
  if (o.defl !== undefined) for (const [k, s] of Object.entries((o.defl ?? {}) as Record<string, Partial<Sag> | null>)) {
    if (!s || typeof s.role !== 'string' || !Array.isArray(s.members) || !s.members.every((q) => typeof q === 'string') || !(Number(s.L) > 0) || !val(s.v) || !val(s.r) || !val(s.vv) || !val(s.vr) || (s.top !== undefined && !val(s.top))) throw new Error(`נתוני השקיעה של ${k} פגומים`);
    defl[k] = { role: s.role, members: s.members, L: Number(s.L), tip: s.tip === 'a' || s.tip === 'b' ? s.tip : null, v: s.v, r: s.r, vv: s.vv, vr: s.vr, ...(s.top ? { top: s.top } : {}) };
  }
  // צירוף של לחץ מקומי נמסר רק לאלמנטים שהוא תקף להם: או כולם, או אף אחד. מי צריך לקבל אותם נבדק מול המודל ב-matchForces
  // בלי דוח אי אפשר לדעת איזה צירוף מקומי: צירופים שחסרים יחד באותם אלמנטים נחשבים קבוצה כזו
  const rows = Object.entries(joints).flatMap(([j, l]) => [...new Set(l.map((e) => e.member))].map((m) => ({ j, m, has: new Set(l.filter((e) => e.member === m).map((e) => e.combo)) }))), combos = [...new Set(rows.flatMap((r) => [...r.has]))];
  const only = new Map(report ? report.combos.filter((c) => c.only).map((c) => [c.id, c.only as string] as const) : combos.filter((c) => rows.some((r) => !r.has.has(c))).map((c) => [c, 'local'] as const)), base = combos.filter((c) => !only.has(c)), groups = [...new Set(only.values())].map((g) => combos.filter((c) => only.get(c) === g));
  // מוט שמחזיק רק את האגף החופשי מקבל כוחות מהצירופים שלו בלבד
  const own = (r: (typeof rows)[number]) => [...r.has].every((c) => only.get(c) === 'line');
  for (const r of rows) if ((!own(r) || !r.has.size) && (combos.length && !base.length) || (!own(r) && base.some((c) => !r.has.has(c))) || groups.some((g) => g.some((c) => r.has.has(c)) && g.some((c) => !r.has.has(c)))) throw new Error(`בצומת ${r.j} חסרים צירופים לאלמנט ${r.m}`);
  return { engine: o.engine?.name ?? 'לא צוין', version: o.engine?.version ?? '', modelKey: o.modelKey, joints, ...(o.members !== undefined ? { members } : {}), ...(o.defl !== undefined ? { defl } : {}), ...(typeof o.loadsKey === 'string' ? { loadsKey: o.loadsKey } : {}), ...(typeof o.inputKey === 'string' ? { inputKey: o.inputKey } : {}), ...(report ? { report } : {}) };
}
