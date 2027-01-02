import { resolveIntent } from './parametric';
import type { StrengthReport, StrengthRow } from '../checks/report';
import { design } from '../checks/code';
import { hash53 } from '../core/hash';
import { add, cross, dot, norm, scale, sub, type Vec3 } from '../core/vec';
import { localFrame } from '../geometry/frame';
import type { Haunch } from '../checks/member/haunch';
import type { ConnChoice, ConnParams, Family, JointLoads, Member, SideForce, Project, StudioCases, StudioDetail, StudioIntent } from '../model/types';
import { sec as secOf } from '../profiles/sec';
import type { JointBuilder, PlateRef } from './builder';
import { faceJoint, type ConnType, type P } from './conntype';
import type { LoadCase } from './forces';
import { LIBRARY } from './studioLibrary';
import { endPoint, faceOf, view, type Site } from './site';
import { tryProfile } from '../profiles/library';
import { nearEnd, pairOf, studioSecond, studioStiffness } from './types/endplates';

/*
 * פרטים ממחולל המחברים (KAYAN Connection Studio).
 * הבחירה בפרויקט היא הכוונה בלבד: משפחה, אפשרויות ומידות (StudioIntent). הפרט המחושב נשמר ב-p.details לפי חתימה של הצומת והכוונה.
 * כל שינוי בפרופיל, בזווית או בכוונה נותן חתימה אחרת, ולכן אין מצב שבו פרט ישן יושב על צומת חדש.
 * הפרט נשמר בצירי הצומת: ראשית על פני הנושא, X החוצה, Y לאורך גובה האלמנט. צמתים זהים חולקים פרט אחד.
 */
export const STUDIO_VERSION = '0.14.0';
export const isStudio = (type?: string): boolean => !!type?.startsWith('s.');
export interface Frame { O: Vec3; X: Vec3; Y: Vec3; Z: Vec3 }
const world = (f: Frame, q: readonly number[]): Vec3 => add(f.O, turn(f, q));
const turn = (f: Frame, q: readonly number[]): Vec3 => add(scale(f.X, q[0]!), add(scale(f.Y, q[1]!), scale(f.Z, q[2]!)));

export function frameOf(s: Site): Frame {
  if (s.family === 'apex' || s.family === 'splice') { const q = pairOf(s); return { O: q.O, X: q.N, Y: q.Y, Z: cross(q.N, q.Y) }; }
  if (s.family === 'base') { const f = localFrame(s.sec), Y = s.dir, X = norm(sub(f.v, scale(Y, dot(f.v, Y)))); return { O: endPoint(s.sec, s.end), X, Y, Z: cross(X, Y) }; }
  if (s.family === 'seat') { const f = localFrame(s.main!), F = faceOf(s.main!, s.dir); const Y = f.ex.z < -1e-6 || (Math.abs(f.ex.z) < 1e-6 && f.ex.x + f.ex.y < 0) ? scale(f.ex, -1) : f.ex; return { O: add(s.p, scale(F.N, F.off)), X: F.N, Y, Z: cross(F.N, Y) }; }
  const j = faceJoint(s); return { O: j.O, X: j.ax.X, Y: j.ax.Y, Z: cross(j.ax.X, j.ax.Y) };
}
const r4 = (x: number) => { const y = Math.round(x * 1e4) / 1e4; return Object.is(y, -0) ? 0 : y; };
/** האלמנט בצירי הצומת. נקודת הציר היא הקרובה לראשית, ולכן אורך האלמנט אינו משנה */
function memberOf(m: Member, f: Frame, key: 'sec' | 'main', dir?: Vec3) {
  const S = secOf(m.profile), g = localFrame(m), u = dir ?? g.ex, d = S.p.dims, fam = S.isI ? 'I' : S.p.family === 'CHS' ? 'CHS' : S.hollow ? 'RHS' : S.cold ? S.p.family : S.p.family;
  const into = (q: Vec3) => [f.X, f.Y, f.Z].map((a) => r4(dot(q, a))), fine = (q: Vec3) => [f.X, f.Y, f.Z].map((a) => Math.round(dot(q, a) * 1e8) / 1e8 + 0), rel = sub(m.start, f.O), o = sub(rel, scale(g.ex, dot(rel, g.ex)));
  return { key, p: { f: fam, name: m.profile, h: S.h, b: S.cold ? d.b ?? S.b : S.b, tw: S.tw, tf: S.tf, r: S.r, t: S.tw, c: d.c ?? 0 }, o: into(o), u: fine(u), v: fine(g.v), n: fine(g.u), mat: m.material };
}
/** תיאור הצומת כפי שהמחולל מקבל אותו */
export function describe(s: Site) {
  const f = frameOf(s), pair = s.family === 'apex' || s.family === 'splice';
  return { family: s.family, sec: memberOf(s.sec, f, 'sec', s.family === 'seat' ? undefined : s.dir), ...(s.main ? { main: memberOf(s.main, f, 'main', pair ? scale(view(s.main).f.ex, s.mainEnd === 'a' ? 1 : -1) : undefined) } : {}), ...(s.sec2 ? { split: true } : {}) };
}
const coarse = (x: unknown): unknown => (typeof x === 'number' ? Math.round(x * 1e3) / 1e3 + 0 : Array.isArray(x) ? x.map(coarse) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, y]) => [k, coarse(y)])) : x);
const bare = (d: ReturnType<typeof describe>) => { const n = ({ mat: _, ...m }: ReturnType<typeof memberOf>) => m; return { ...d, sec: n(d.sec), ...(d.main ? { main: n(d.main) } : {}) }; };
/** חתימת הפרט: גרסה, גאומטריית הצומת, הכוונה, ויסוד בבסיס. הכוחות והחומרים נבדקים בנפרד, ואינם משנים את הגאומטריה */
export function detailKey(s: Site, i: StudioIntent): string { const F = s.family === 'base' ? design().foot : 0; return `d1-${hash53(JSON.stringify(coarse([i.drives&&Object.keys(i.drives).length?STUDIO_VERSION:'0.13.0', bare(describe(s)), i, F])))}`; }

const LOADS = ['V', 'T', 'C', 'M', 'Mr', 'Vy', 'Mx', 'Mz', 'A'] as const;
/** חתימת מצב עומס יחד עם כל מה שהחוזק תלוי בו מחוץ לפרט */
export function caseKey(l: JointLoads, steel: string, grade: string, s: Site): string {
  const D = design(); return hash53(JSON.stringify([LOADS.map((k) => (l[k] === undefined ? null : Math.round(l[k]! * 1e3) / 1e3)), D.gamma, steel, grade, s.sec.material, s.main?.material ?? 0, s.family === 'base' ? [D.fck, D.foot] : 0]));
}
const only = (l: JointLoads): JointLoads => Object.fromEntries(LOADS.flatMap((k) => (l[k] === undefined ? [] : [[k, l[k]]])));
export interface StudioRequest { format: 'k27-joint/1'; id: string; key: string; intent: StudioIntent; steel: string; boltGrade: string; basis: object; cases: { key: string; loads: JointLoads }[]; [k: string]: unknown }
export function request(p: Project, s: Site, i: StudioIntent, cases: LoadCase[]): StudioRequest {
  const D = design(), by = new Map(cases.map((c) => [caseKey(c.loads, p.settings.steel, p.settings.boltGrade, s), only(c.loads)]));
  const resolved = resolveIntent(s,i);
  return { format: 'k27-joint/1', id: s.id, key: detailKey(s, i), ...describe(s), intent: resolved.intent, ...(resolved.driven ? { driven: resolved.driven } : {}), steel: p.settings.steel, boltGrade: p.settings.boltGrade, basis: { ...D.gamma, fck: D.fck, ...(s.family === 'base' ? { foot: D.foot } : {}) }, cases: [...by].map(([key, loads]) => ({ key, loads })) };
}
/** מצבי העומס של הצומת שעוד לא חושבו במחולל */
export const missingCases = (d: StudioDetail, p: Project, s: Site, cases: LoadCase[]): LoadCase[] => cases.filter((c) => !d.strength.cases[caseKey(c.loads, p.settings.steel, p.settings.boltGrade, s)]);

// ───────── קליטה ─────────
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x), vec = (x: unknown, n = 3): boolean => Array.isArray(x) && x.length === n && x.every(isNum);
/** פרט שהגיע מהשירות או מקובץ. מבנה פגום נדחה בשלמותו */
export function parseDetail(x: unknown): StudioDetail {
  const d = x as StudioDetail, no = (why: string): never => { throw new Error(`הפרט מהמחולל אינו תקין: ${why}`); }, S = d?.strength;
  if (d?.format !== 'k27-detail/1' || typeof d.family !== 'string') no('סוג הקובץ'); if (d.engine !== STUDIO_VERSION && d.engine !== '0.13.0') no(`גרסה ${d.engine}, נדרשת ${STUDIO_VERSION}`);
  for (const k of ['plates', 'bolts', 'welds', 'cuts', 'slots', 'copes', 'notes', 'problems', 'warnings'] as const) if (!Array.isArray(d[k]) || d[k].length > 400) no(k);
  if (d.plates.some((q) => typeof q.k !== 'string' || !/^[\w-]{1,20}$/.test(q.k) || !vec(q.o) || !vec(q.x) || !vec(q.y) || !isNum(q.t) || q.t <= 0 || !Array.isArray(q.c) || q.c.length < 3 || q.c.length > 200 || !q.c.every((c) => vec(c, 2)))) no('פלטה');
  if (d.profs !== undefined && (!Array.isArray(d.profs) || d.profs.length > 40 || d.profs.some((q) => typeof q.k !== 'string' || !/^[\w-]{1,20}$/.test(q.k) || typeof q.p !== 'string' || !tryProfile(q.p) || !vec(q.a) || !vec(q.b) || !vec(q.v) || !vec(q.n)))) no('פרופיל בתוך הפרט');
  if (d.bolts.some((q) => !vec(q.p) || !vec(q.x) || !isNum(q.d) || !isNum(q.h) || !isNum(q.g) || !Array.isArray(q.on))) no('בורג'); if (d.welds.some((q) => !vec(q.f) || !vec(q.e) || !isNum(q.t) || !isNum(q.L))) no('ריתוך');
  if (d.cuts.some((q) => !vec(q.p) || !vec(q.n)) || d.slots.some((q) => !vec(q.p) || !vec(q.a) || !vec(q.n) || !isNum(q.L) || !isNum(q.w)) || d.copes.some((q) => !vec(q.up) || !isNum(q.c) || !isNum(q.d))) no('חיתוך');
  if (!S || !Array.isArray(S.names) || !Array.isArray(S.blocks) || !Array.isArray(S.open) || !S.cases || Object.values(S.cases).some((c) => c.r?.some((r) => !vec(r, 3) || !S.names[r[0]!]))) no('חוזק');
  return d;
}
/** צירוף תוצאות חוזק חדשות לפרט שכבר קיים */
export function mergeDetail(old: StudioDetail | undefined, d: StudioDetail): StudioDetail {
  if (!old) return d; const S = d.strength, O = old.strength, ix = <T,>(l: T[], x: T): number => { const k = JSON.stringify(x); let i = l.findIndex((q) => JSON.stringify(q) === k); if (i < 0) i = l.push(x) - 1; return i; };
  const names = [...S.names], blocks = [...S.blocks], rules = [...S.rules], cases: StudioCases = {};
  for (const [k, c] of Object.entries(O.cases)) cases[k] = { ...(c.r ? { r: c.r.map((r): [number, number, number] => [ix(names, O.names[r[0]]!), r[1], r[2]]) } : {}), ...(c.b ? { b: c.b.map((i) => ix(blocks, O.blocks[i]!)) } : {}), ...(c.x ? { x: c.x.map((i) => ix(rules, O.rules[i]!)) } : {}), ...(c.m ? { m: c.m } : {}) };
  return { ...d, strength: { names, blocks, rules, open: [...new Set([...S.open, ...O.open])], cases: { ...cases, ...S.cases } } };
}

// ───────── בנייה ─────────
/** מניח את הפרט על הצומת. אין כאן חישוב מחדש: רק העברה מצירי הצומת לעולם */
export function buildStudio(b: JointBuilder, choice: ConnChoice | undefined, details: Project['details']): void {
  const s = b.site, i = choice?.studio; if (!i) throw new Error('לא נבחר פרט במחולל'); const d = details?.[detailKey(s, i)];
  if (!d) { b.studio = 'missing'; throw new Error('הפרט עוד לא חושב לצומת הזה. נדרש חישוב במחולל'); }
  b.studio = d; const F = frameOf(s), id = (k: string): string => { if (k === 'sec') return s.sec.id; if (k === 'main' && s.main) return s.main.id; const p = refs.get(k); if (!p) throw new Error(`הפרט מפנה לחלק ${k} שאינו בו`); return p.id; }, refs = new Map<string, { id: string }>(), plates = new Map<string, PlateRef>(), mem = (k: string) => (k === 'sec' ? s.sec : s.main!);
  for (const q of d.plates) { const r = b.plate({ key: q.k, desc: q.d, o: world(F, q.o), x: turn(F, q.x), y: turn(F, q.y), t: q.t, contour: q.c.map((c): [number, number] => [c[0]!, c[1]!]) }); refs.set(q.k, r); plates.set(q.k, r); }
  for (const q of d.profs ?? []) { const a = world(F, q.a), z = world(F, q.b), up = turn(F, q.v); refs.set(q.k, b.cleat(q.k, q.d, q.p, a, z, up, dot(localFrame({ start: a, end: z, refUp: up, rollDeg: 0, mirror: false }).u, turn(F, q.n)) < 0)); }
  for (const q of d.bolts) {
    if (q.emb !== undefined) b.anchor(q.k, world(F, q.p), turn(F, q.x), q.d, 1.3 * q.d + 20, q.emb + (q.grout ?? 0), q.h, plates.get(q.on[0]!)!, q.gr ?? '5.6');
    else b.bolt(q.k, world(F, q.p), turn(F, q.x), q.d, q.g, q.on.map(id), 'site', q.h);
  }
  for (const w of d.welds) { b.weld(id(w.a), id(w.b), w.t, world(F, w.f), world(F, w.e), w.L); if (w.butt) b.welds[b.welds.length - 1]!.type = 'butt'; }
  for (const c of d.cuts) b.cut(mem(c.m), c.m === 'sec' ? s.end : s.mainEnd!, world(F, c.p), turn(F, c.n));
  for (const c of d.slots) b.slots.push({ memberId: mem(c.m).id, p: world(F, c.p), axis: turn(F, c.a), nrm: turn(F, c.n), L: c.L, w: c.w });
  if (d.copes.length) { const f = localFrame(s.sec), top = (c: (typeof d.copes)[number]) => dot(turn(F, c.up), f.v) > 0, n = (t: boolean) => { const c = d.copes.find((q) => top(q) === t); return c ? { [t ? 'top' : 'bottom']: { c: c.c, d: c.d } } : {}; }; b.cope(s.sec, s.end, { ...n(true), ...n(false) }); }
  if (s.main && s.family === 'beamColumn') {
    // עמוד שנגמר ליד הצומת מגיע עד ראש הפלטה
    const e = nearEnd(s, 700), g = localFrame(s.main), hi = Math.max(...d.plates.filter((q) => d.bolts.some((z) => z.on.includes(q.k) && z.on.includes('main'))).flatMap((q) => q.c.map((c) => q.o[1]! + q.x[1]! * c[0]! + q.y[1]! * c[1]!)));
    if (e && Number.isFinite(hi) && Math.abs(dot(g.ex, F.Y)) > 0.9) b.reach(s.main, e, add(F.O, scale(F.Y, hi + 5)));
  }
  b.notes.push(...d.notes, ...d.warnings); d.problems.forEach((t, k) => { b.compErrors[`studio${k}`] = `במחולל: ${t}`; });
}

// ───────── חוזק ─────────
export function studioReport(b: JointBuilder, l: JointLoads, steel: string, grade: string): StrengthReport {
  const d = b.studio, none = (m: string): StrengthReport => ({ status: 'none', rows: [], rules: [], open: [], missing: [m], maxUtil: 0 });
  if (!d || d === 'missing') return none('הפרט לא חושב במחולל'); const S = d.strength, c = S.cases[caseKey(l, steel, grade, b.site)];
  if (!c) return none('הכוחות, החומר או הגדרות התכן השתנו מאז החישוב במחולל'); if (c.m) return { ...none(''), missing: c.m };
  const rows = (c.r ?? []).map(([i, Ed, Rd]): StrengthRow => { const n = S.names[i]!; return { name: n[0], Ed, Rd, unit: (['kN', 'kNm'].includes(n[2]) ? n[2] : '') as StrengthRow['unit'], util: Rd > 0 ? Ed / Rd : Infinity, ref: n[1], ...(n[2] === 'MPa' ? { note: 'MPa' } : n[3] ? { note: n[3] } : {}) }; });
  const gov = rows.reduce<StrengthRow | undefined>((a, r) => (!a || r.util > a.util ? r : a), undefined), max = gov?.util ?? 0, blocked = (c.b ?? []).map((i) => S.blocks[i]!);
  return { status: max > 1 + 1e-9 ? 'fail' : blocked.length || !rows.length ? 'none' : 'partial', rows, rules: (c.x ?? []).map((i) => { const r = S.rules[i]!; return { name: r[0], ok: false, detail: r[1], ref: r[2] }; }), open: [...S.open, `חושב במחולל המחברים, ${d.skill}`], missing: [], maxUtil: max, ...(blocked.length ? { uncovered: blocked } : {}), ...(gov ? { governing: gov.name } : {}) };
}

// ───────── הסוגים ─────────
export const isLibrary = (type?: string): boolean => !!type?.startsWith('s.lib.');
interface Kind { key: string; family: string; name: string; desc: string; at: Family; carries: string; pinned?: boolean; takes?: SideForce[]; fits: (s: Site) => string | null }
const onFlange = (s: Site) => (view(s.main!).s.isI && faceJoint(s).face.kind !== 'flange' ? 'במחולל החיבור הוא לאגף בלבד, וכאן האלמנט מגיע לגוף' : null);
const square = (s: Site) => { const j = faceJoint(s); return Math.abs(j.skew) > 0.01 ? 'האלמנט אינו במישור של הנושא' : null; };
const I = (s: Site) => (view(s.sec).s.isI ? null : 'דורש קורה מסוג I או H');
const same = (s: Site) => (s.sec.profile === s.main!.profile ? null : 'דורש אותו פרופיל בשני הצדדים');
const upright = (s: Site) => (Math.abs(s.dir.z) > 0.99999 ? null : 'דורש עמוד אנכי');
const cold = (s: Site) => view(s.sec).s.cold;
const KINDS: Kind[] = [
  { key: 's.knee', family: 'knee', at: 'beamColumn', carries: 'VTCM', takes: ['Vy', 'Mx', 'Mz'], name: 'ברך מהמחולל', desc: 'פלטת קצה, האנץ׳ ומקשחים, עם עריכה מלאה.', fits: (s) => I(s) ?? (view(s.main!).s.isI ? null : 'דורש עמוד I או H') ?? onFlange(s) ?? square(s) ?? (Math.abs(faceJoint(s).slope) > 30 ? 'השיפוע מעל 30 מעלות' : null) },
  { key: 's.fin', family: 'fincol', at: 'beamColumn', carries: 'VTC', pinned: true, name: 'פלטת גוף מהמחולל', desc: 'פלטה מרותכת לעמוד וברגים בגוף הקורה.', fits: (s) => I(s) ?? (view(s.main!).s.isI || view(s.main!).s.p.family === 'RHS' || view(s.main!).s.p.family === 'SHS' ? null : 'דורש עמוד I, H או RHS') ?? onFlange(s) ?? square(s) ?? (Math.abs(faceJoint(s).slope) > 0.001 ? 'דורש קורה ניצבת לעמוד' : null) },
  { key: 's.beam', family: 'beam', at: 'beamBeam', carries: 'VTC', pinned: true, name: 'פלטת גוף וקיטום מהמחולל', desc: 'קורה משנית לגוף הראשית, עם קיטום.', fits: (s) => I(s) ?? (view(s.main!).s.isI && faceJoint(s).face.kind === 'web' ? null : 'דורש חיבור לגוף של קורה ראשית I או H') ?? square(s) ?? (Math.abs(faceJoint(s).slope) > 0.001 || Math.abs(Math.abs(dot(localFrame(s.main!).v, localFrame(s.sec).v)) - 1) > 1e-6 ? 'דורש קורה משנית ניצבת לראשית, ששתיהן עומדות באותו כיוון' : null) },
  { key: 's.ridge', family: 'ridge', at: 'apex', carries: 'VTCM', takes: ['Vy', 'Mx', 'Mz'], name: 'רכס מהמחולל', desc: 'פלטות קצה ברכס, עם אפשרות להאנץ׳.', fits: (s) => I(s) ?? same(s) },
  { key: 's.splice', family: 'splice', at: 'splice', carries: 'VTCM', name: 'המשכי מהמחולל', desc: 'פלטות אגף וגוף בברגים.', fits: (s) => I(s) ?? same(s) },
  { key: 's.base', family: 'base', at: 'base', carries: 'VTC', takes: ['Mx'], pinned: true, name: 'בסיס פרקי מהמחולל', desc: 'פלטת בסיס ועוגנים. אינו מכסה מומנט.', fits: (s) => upright(s) ?? (view(s.sec).s.isI || ['RHS', 'SHS'].includes(view(s.sec).s.p.family) ? null : 'דורש עמוד I, H או RHS') },
  { key: 's.diagonal', family: 'diagonal', at: 'brace', carries: 'TC', name: 'סכין ופלטת קשר מהמחולל', desc: 'אלכסון חלול עם סכין בחריץ ופלטת קשר אחת.', fits: hollow },
  { key: 's.bframe', family: 'bframe', at: 'brace', carries: 'TC', name: 'סכין בין שתי פלטות מהמחולל', desc: 'אלכסון חלול, סכין ושתי פלטות תמך.', fits: hollow },
  { key: 's.purlin', family: 'purlin', at: 'seat', carries: 'VT', takes: ['Vy', 'A'], name: 'תושבת פטה מהמחולל', desc: 'תושבת מרותכת וברגים לפטת C או Z.', fits: (s) => (cold(s) ? null : 'מיועד לפטות C ו-Z') ?? seat(s) },
  { key: 's.purlinrhs', family: 'purlinrhs', at: 'seat', carries: 'VT', takes: ['Vy', 'A'], name: 'תושבת לפטת RHS מהמחולל', desc: 'תושבת מרותכת לקורה ולפטה.', fits: (s) => (view(s.sec).s.hollow && !view(s.sec).s.round ? null : 'מיועד לפטת RHS') ?? seat(s) },
];
function hollow(s: Site): string | null { return view(s.sec).s.hollow ? (view(s.main!).s.isI ? onFlange(s) ?? square(s) ?? (Math.abs(faceJoint(s).slope) > 60 ? 'הזווית מעל 60 מעלות' : null) : 'דורש נושא I או H') : 'מיועד לצינור RHS או CHS'; }
function seat(s: Site): string | null { return s.sec2 ? 'הפטה מחולקת מעל הקורה, והמחולל בונה תושבת לפטה רציפה בלבד' : view(s.main!).s.isI && faceOf(s.main!, s.dir).kind === 'flange' ? null : 'דורש אגף של פרופיל I או H'; }

const kindOf = (s: Site['sec']) => { const q = view(s).s; return q.isI ? 'I' : q.p.family === 'SHS' ? 'RHS' : q.p.family; };
/** התאמה ראשונית של מחבר מהספרייה. ההתאמה המדויקת נבדקת במחולל, שמקבל רק פרט ששני הצירים שלו יושבים על האלמנטים */
function libFits(id: string, at: Family, sec: string, main: string) { return (s: Site): string | null => {
  const S = kindOf(s.sec), need = (what: string, l: string) => `${what}: מיועד לפרופיל ${l.split(' ').join(' או ')}`; if (!sec.split(' ').includes(S)) return need('האלמנט המתחבר', sec);
  if (at === 'base') return upright(s); if (!s.main || !main.split(' ').includes(kindOf(s.main))) return need('הנושא', main);
  if (at === 'splice') return id === 'cc-ep-size' ? (s.sec.profile !== s.main.profile ? null : 'מיועד לשני פרופילים שונים') : same(s);
  if (at === 'seat') return s.sec2 ? 'הפטה מחולקת מעל הקורה' : view(s.main).s.isI && faceOf(s.main, s.dir).kind === 'flange' ? null : 'דורש אגף של פרופיל I או H';
  const j = faceJoint(s); if (id === 'tube-t' || id === 'tube-chs-rhs') return Math.abs(j.skew) > 0.01 ? 'האלמנט אינו במישור של הנושא' : null;
  const web = at === 'beamBeam' || id.endsWith('-web') || id === 'strut-chs'; if ((j.face.kind === 'web') !== web) return web ? 'מיועד לחיבור לגוף של הנושא' : 'מיועד לחיבור לאגף של הנושא';
  if (Math.abs(j.slope) > 0.001) return 'דורש אלמנט ניצב לנושא'; if (id !== 'fin-skew' && Math.abs(j.skew) > 0.01) return 'האלמנט אינו במישור של הנושא';
  return id === 'fin-skew' && Math.abs(j.skew) < 1 ? 'מיועד לקורה שמגיעה באלכסון אופקי' : null;
}; }
for (const [id, name, at, carries, sec, main] of LIBRARY) KINDS.push({ key: `s.lib.${id}`, family: `lib:${id}`, name, desc: 'מספריית המחברים.', at, carries, ...(['beamColumn', 'beamBeam', 'base'].includes(at) && !carries.includes('M') ? { pinned: true } : {}), ...(at === 'base' ? { takes: ['Mx' as const] } : at === 'seat' ? { takes: ['Vy' as const] } : {}), fits: libFits(id, at, sec, main) });

/** שני חישובים בלתי תלויים של אותו פרט. כל שורה נשמרת, והחמורה קובעת. כוח צירי גדול מכוסה בחישוב של התוכנה, ולכן אינו חוסם */
function second(a: StrengthReport, b: StrengthReport | null): StrengthReport {
  if (!b) return a; const rows = [...a.rows, ...b.rows.map((r) => ({ ...r, name: `חישוב התוכנה: ${r.name}` }))], gov = rows.reduce<StrengthRow | undefined>((x, r) => (!x || r.util > x.util ? r : x), undefined), max = gov?.util ?? 0, left = (a.uncovered ?? []).filter((x) => !x.startsWith('הכוח הצירי')), { uncovered: _u, governing: _g, ...rest } = a;
  return { ...rest, rows, rules: [...a.rules, ...b.rules], maxUtil: max, status: max > 1 + 1e-9 ? 'fail' : left.length ? 'none' : 'partial', ...(left.length ? { uncovered: left } : {}), ...(gov ? { governing: gov.name } : {}) };
}
const has = (p: P) => typeof p.v.rows === 'number', n = (p: P, k: string) => Number(p.v[k] ?? 0);
/** מידות ההאנץ׳ לבדיקת הקורה לאורכה */
const haunch = (s: Site, p: P): Haunch | null => {
  if (!has(p) || !n(p, 'hH')) return null; const j = faceJoint(s), S = j.s.s, k = Math.tan((j.slope * Math.PI) / 180), cs = Math.cos((j.slope * Math.PI) / 180), L = n(p, 'hL') * cs, hH = n(p, 'hH'), end = endPoint(s.sec, s.end), ax = scale(j.s.f.ex, s.end === 'a' ? 1 : -1), x0 = dot(sub(add(j.O, scale(j.ax.X, n(p, 'tp'))), end), ax);
  return { x0, x1: x0 + L / cs, h: hH * cs, b: S.b, tf: n(p, 'thf'), tw: n(p, 'thw'), aW: n(p, 'aW'), aT: n(p, 'thf'), alpha: Math.atan(k + hH / L) - Math.atan(k), side: dot(j.ax.Y, j.s.f.v) > 0 ? -1 : 1, stiff: false };
};
export const STUDIO_TYPES: (ConnType & { studio: string })[] = KINDS.map((k) => ({
  key: k.key, studio: k.family, name: k.name, desc: k.desc, families: [k.at], params: [], defaults: () => ({}), fits: k.fits, carries: k.carries, ...(k.pinned ? { pinned: true } : {}), ...(k.takes ? { takes: k.takes } : {}),
  build: () => { /* הפרט מונח ב-buildStudio, שמקבל גם את הבחירה */ }, check: (c) => { const r = studioReport(c.b, c.loads, c.steel, c.grade); return (k.family === 'knee' || k.family === 'ridge') && has(c.p) && !r.missing.length ? second(r, studioSecond(c.site, c.p, c.loads, c.steel, c.grade)) : isLibrary(k.key) && k.carries.includes('M') ? { ...r, open: [...r.open, 'קשיחות המחבר לא חושבה, ובאנליזה הוא נחשב קשיח'] } : r; },
  ...(k.family === 'knee' ? { haunch } : {}), ...(k.family === 'knee' || k.family === 'ridge' ? { stiff: (c) => (has(c.p) ? studioStiffness(c.site, c.p, c.steel, c.grade) : null) } : {}),
}));
/** המידות שהפרט המחושב מוסר לשאר התוכנה: קשיחות והאנץ׳ */
export function studioNums(s: Site, c: ConnChoice | undefined, details: Project['details']): ConnParams { const i = c?.studio; if (!i) return {}; try { return details?.[detailKey(s, i)]?.num ?? {}; } catch { return {}; } }
export const newIntent = (type: string): StudioIntent => ({ family: STUDIO_TYPES.find((t) => t.key === type)!.studio });
