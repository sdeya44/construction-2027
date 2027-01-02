import { reseat } from '../structures/level';
import { piecesOf } from '../model/pieces';
import {excludedAt} from '../model/auto-connection-policy';
import { RecipeFeatures, assembleRecipe } from './recipe';
import { broken, brokenText, settle } from './links';
import { add, dot, len, scale, sub, type Plane, type Vec3 } from '../core/vec';
import type { StrengthReport } from '../checks/report';
import { stamp } from '../core/source';
import { auditContacts } from '../geometry/audit';
import { aabb, clash } from '../geometry/clash';
import { coreOverlapVolume, machiningMeasures, kernelReady, slotKey } from '../geometry/kernel';
import { localFrame } from '../geometry/frame';
import { buildParts } from '../geometry/parts';
import { memberSolid, registerSlots } from '../geometry/solid';
import { effectiveGrid } from '../model/grid';
import type { ConnChoice, ConnParams, Connection, CopeEnd, DerivedModel, Elem, EndForces, Family, Fixity, ForceSet, Hold, IssueFix, Member, MemberKind, Project, Role, Saddle, ValidationIssue } from '../model/types';
import { tryProfile } from '../profiles/library';
import { clearWeb, sec as secOf } from '../profiles/sec';
import { buildStructure, type Surface } from '../structures';
import { BOLT_SIZES, JointBuilder, type PlateRef } from './builder';
import { allVars } from './comps';
import { gaps, problems as basisProblems, type Design, type Gap } from '../basis';
import { exceeded, head, PART_NAME, perL, ratio, sagOf } from '../checks/service';
import { memberReports, type MemberReport } from '../checks/member/members';
import { purlinReports, twinsOf } from '../checks/member/purlins';
import { design, withBasis } from '../checks/code';
import { matchForces, type ForcesStatus } from '../analysis/contract';
import { tryBuild, type Source } from '../analysis/model';
import { casesOf, checkCases, collapsed, frameKey, holdCase, modelKey, typeFixity } from './forces';
import { classify } from '../checks/stiffness';
import { handEdited } from './check';
import { applyExternal } from '../external';
import { faceJoint, P, type ConnType } from './conntype';
import { nearEnd } from './types/endplates';
import { detect } from './detect';
import { detailKey, isStudio, missingCases, studioNums } from './studio';
import { connType, FAMILY_NAME, LADDER, preferred } from './registry';
import { shiftOf, twinOf, twinParts } from './twin';
import type { Site } from './site';

const KIND: Record<Role, MemberKind> = {
  column: 'column', rafter: 'rafter', beam: 'beam', chord: 'beam', web: 'brace', brace: 'brace', purlin: 'purlin', girt: 'girt',
  stringer: 'beam', tread: 'beam', post: 'column', rail: 'beam', crane: 'beam', fly: 'brace', hang: 'brace',
};
export const ROLE_NAME: Record<Role, string> = {
  column: 'עמוד', rafter: 'קורת גג', beam: 'קורה', chord: 'חגורה', web: 'אלכסון מסבך', brace: 'אלכסון קשירה', purlin: 'פטת גג', girt: 'פטת קיר',
  stringer: 'לחי מדרגות', tread: 'מדרך', post: 'עמודון', rail: 'מאחז', crane: 'קורת עגורן', fly: 'מוט תמיכה לאגף', hang: 'מוט תלייה לפטות',
};

export interface JointState {
  id: string; site: Site; family: Family;
  type: ConnType | null;
  params: ConnParams;
  /** מאיפה הגיעה הבחירה */
  from: 'joint' | 'rule' | 'auto' | 'none';
  /** התוכנה שינתה פרמטר כדי למנוע התנגשות */
  tuned: ConnParams | null;
  plates: PlateRef[];
  /** מה שנבנה בפועל: ברגים, ריתוכים ומשטחים, לעורך ולבדיקות */
  b: JointBuilder | null;
  /** השינויים של המשתמש שפעילים בצומת, מהבחירה שלו או מכלל המשפחה */
  choice: ConnChoice | null;
  notes: string[];
  report: StrengthReport | null;
  /** התנהגות במודל החישובי: הצהרת המשתמש, ובלעדיה לפי סוג המחבר. null = לא ידוע */
  fixity: Fixity | null;
  /** הקשיחות הסיבובית שחושבה מהפרט, EN 1993-1-8 6.3. בלעדיה אין למחבר חישוב קשיחות */ stiff?: JointStiffness;
  /** כוח התמיכה באגף שהצומת מעביר, מבדיקת האלמנטים */ hold?: Hold;
  error?: string;
  problems: string[];
}
/** שם הפרט כפי שהוא מופיע ברשימות ובשרטוטים */
export const jointName = (j: Pick<JointState, 'type' | 'choice'>): string => (j.type ? j.choice?.label ?? j.type.name : '');
/** sj: kNm/rad, הקטנה מבין שני הכיוונים. cls: סיווג לפי 5.2.2.5, לברך בלבד */
export interface JointStiffness { sj: number; dir: 'norm' | 'rev'; parts: { name: string; k: number }[]; z: number; cls: 'rigid' | 'semi' | 'pinned' | null; limit: number | null; /** בסיס: קשיחות הקרקע מתחת ליסוד, kNm/rad */ soil?: number }
/** מצב קבוצת כוחות מול המודל והעומסים הנוכחיים */
export function statusOf(p: Project, f: Omit<ForceSet, 'at'>, m: Source): ForcesStatus {
  const at = new Map([...m.joints].filter(([, j]) => j.family !== 'cross').map(([id, j]) => [id, [j.site.sec.id, ...(j.site.sec2 ? [j.site.sec2.id] : [])]]));
  return matchForces(f, tryBuild(p, m), at);
}
export interface Model extends DerivedModel {
  /** חתימת כל מה שהאנליזה תלויה בו */
  analysisKey: string;
  /** יש כוחות מאנליזה והם שייכים למודל הזה */
  /** מצב הכוחות מול הקלט הנוכחי */ forces: ForcesStatus;
  /** הכוחות שייכים לקלט הזה ומשמשים בבדיקות. אינו אומר שהם מלאים. */ forcesValid: boolean;
  /** רק פרט של מחבר השתנה מאז האנליזה. הכוחות משמשים לניסיון בסטודיו, וחוסמים ייצור */ trial: boolean;
  /** הערכים שהחישוב הזה השתמש בהם */ design: Design;
  /** תכן אלמנטים. ריק כשאין כוחות לאורך האלמנטים */ memberReports: Map<string, MemberReport>;
  /** שקיעה בכל מפתח. null: אין תוצאות מלאות, או שהן מגרסה שלא מדדה */ defl: ForceSet['defl'] | null;
  /** מה עוד לא הוכרע בהגדרות ההנדסיות */ gaps: Gap[];
  /** היסט מרבי של ראש עמוד בשירות, חלקי גובהו. null: אין תוצאה מלאה */ drift: number | null;
  elems: Elem[];
  surfaces: Surface[];
  sites: Map<string, Site>;
  joints: Map<string, JointState>;
}

// ───────── אלמנטים ─────────
/** כל האלמנטים בפרויקט: ממבנים (עם השינויים של המשתמש) וחופשיים */
export function allElems(p: Project): Elem[] {
  const out: Elem[] = [];
  const push = (e: Elem) => {
    const o = p.overrides[e.id];
    if (o?.hidden) return;
    const r: Elem = o ? { ...e, ...(o.profile ? { profile: o.profile, ...(o.roll ? {} : reseat(e, o.profile)) } : {}), ...(o.material ? { material: o.material } : {}), ...(o.roll !== undefined ? { roll: (e.roll ?? 0) + o.roll } : {}), ...(o.buckling ? { buckling: o.buckling } : {}), ...(o.twin !== undefined ? { twin: o.twin ?? undefined } : {}) } as Elem : e;
    const cuts = p.splices[e.id];
    if (!cuts?.length) { out.push(r); return; }
    const d = sub(r.b, r.a), L = Math.hypot(d.x, d.y, d.z);
    for (const q of piecesOf(r.id, L, cuts)) out.push({ ...r, id: q.id, a: add(r.a, scale(d, q.s0 / L)), b: add(r.a, scale(d, q.s1 / L)) });
  };
  for (const o of p.objects) for (const e of buildStructure(o, p.settings.stockLength).elems) push(e);
  p.elements.forEach(push);
  return out;
}
const memCache = new Map<string, Member>();
const memo = <T>(m: Map<string, T>, k: string, f: () => T, max = 20000): T => { let v = m.get(k); if (!v) { if (m.size > max) m.clear(); v = f(); m.set(k, v); } return v; };
const pt = (v: Vec3) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
function toMember(e: Elem, steel: string): Member {
  const tw = twinOf(e), mat = e.material ?? steel, k = `${tw ? JSON.stringify(tw) : ''}${e.id}|${e.role}|${e.profile}|${pt(e.a)}|${pt(e.b)}|${e.up ? pt(e.up) : ''}|${e.roll ?? 0}|${e.mirror ?? false}|${mat}`;
  return memo(memCache, k, () => ({
    id: e.id, kind: KIND[e.role], role: e.role, label: ROLE_NAME[e.role], ...(e.objId ? { objId: e.objId } : {}), start: e.a, end: e.b, profile: e.profile, material: mat,
    ...(tw ? { twin: tw, shiftU: shiftOf(e.profile, tw) } : {}), rollDeg: e.roll ?? 0, mirror: e.mirror ?? false, anchor: 'center' as const, refUp: e.up ?? { x: 0, y: 0, z: 1 }, source: e.objId ? 'generated' as const : 'manual' as const, manualPlacement: !e.objId,
  }));
}

// ───────── בחירת מחבר ─────────
interface Candidate { type: ConnType; params: ConnParams; tuned: ConnParams | null; choice?: ConnChoice; /** קשר בין מידות שאי אפשר לחשב */ bad?: string }
function candidates(s: Site, p: Project): { list: Candidate[]; from: JointState['from']; error?: string } {
  const own = p.joints[s.id], rule = p.rules[s.family];
  const mk = (t: ConnType, c?: ConnChoice): Candidate[] => {
    const base = { ...safeDefaults(t, s), ...(c?.params ?? {}), ...(isStudio(t.key) ? studioNums(s, c, p.details) : {}) };
    const ch = c ? { choice: c } : {};
    const set = (x: Candidate): Candidate => { const r=settle(t,s,x.params,c);return {...x,params:r.params,...(r.error?{bad:r.error}:{})}; };
    return [{ type: t, params: base, tuned: null, ...ch }, ...(LADDER[t.key] ?? []).filter((l) => Object.keys(l).every((k) => c?.params?.[k] === undefined && !c?.links?.[k] && !c?.drives?.[k] && !c?.locked?.includes(k) && (typeof l[k] !== 'number' || k !== 'gap' || Number(l[k]) > Number(base[k])))).map((l) => ({ type: t, params: { ...base, ...l }, tuned: l, ...ch }))].map(set);
  };
  if (own) {
    if (own.type === 'none') return { list: [], from: 'none' };
    const t = connType(own.type);
    if (!t) return { list: [], from: 'joint', error: 'סוג המחבר אינו קיים בגרסה זו' };
    const why = t.fits(s);
    // בחירה של המשתמש אינה מוחלפת. אם אינה אפשרית נאמר למה.
    return why ? { list: [], from: 'joint', error: `${t.name}: ${why}` } : { list: mk(t, own), from: 'joint' };
  }
  if (rule?.type === 'none') return { list: [], from: 'none' };
  const excluded=excludedAt(p,s.id);
  const order = [...new Set([...(rule ? [rule.type] : []), ...preferred(s).filter(k=>!excluded.includes(k))])].map(connType).filter((t): t is ConnType => !!t && t.families.includes(s.family) && !t.fits(s));
  const list = order.flatMap((t) => mk(t, rule?.type === t.key ? rule : undefined));
  return list.length ? { list, from: rule && order[0]?.key === rule.type ? 'rule' : 'auto' } : { list, from: 'auto', error: excluded.length?'אין מחבר מותר ומתאים לצומת לפי מדיניות הספרייה':'אין מחבר מוכן שמתאים לצומת הזה' };
}
function safeDefaults(t: ConnType, s: Site): ConnParams { return t.defaults(s); }

/** פרמטר לא חוקי נדחה עם הסבר, ולא מעוגל בשקט */
export function invalidParam(t: ConnType, v: ConnParams): string | null {
  for (const d of t.params) {
    const x = v[d.key];
    if (d.kind === 'bool') { if (x !== undefined && typeof x !== 'boolean') return `${d.label}: ערך לא חוקי`; continue; }
    if (d.kind === 'profile') { if (typeof x !== 'string' || !tryProfile(x)) return `${d.label}: פרופיל לא מוכר`; continue; }
    if (typeof x !== 'number' || !Number.isFinite(x)) return `${d.label}: חסר ערך`;
    if (d.kind === 'bolt' && !BOLT_SIZES.includes(x)) return `${d.label}: M${x} אינו קוטר נתמך`;
    if (d.kind === 'int' && !Number.isInteger(x)) return `${d.label}: נדרש מספר שלם`;
    if (d.min !== undefined && x < d.min) return `${d.label}: ${x} קטן מהמינימום ${d.min}`;
    if (d.max !== undefined && x > d.max) return `${d.label}: ${x} גדול מהמקסימום ${d.max}`;
  }
  return null;
}

/** בפרט חופשי מרחק הקצה יכול להיות נוסחה: פרמטר משתמש בשם gap גובר על המספר */
function cutGap(s: Site, c: Candidate): ConnParams {
  if (c.type.key !== 'custom' || !c.choice?.vars?.some((v) => v.name === 'gap')) return c.params;
  const g = allVars(s, c.params, c.choice).v.gap;
  return typeof g === 'number' && Number.isFinite(g) ? { ...c.params, gap: g } : c.params;
}
/** עמוד שנגמר ליד הצומת מגיע לפחות עד ראש הקורה, אחרת הפלטות והריתוכים נשענים על אוויר */
function reachBeamTop(b: JointBuilder): void {
  const s = b.site; if (s.family !== 'beamColumn' || !s.main || b.reaches.length) return;
  const j = faceJoint(s), e = nearEnd(s, 700), k = Math.abs(dot(j.s.f.v, j.ax.Y)); if (!e || k < 0.5 || Math.abs(dot(j.m.f.ex, j.ax.Y)) < 0.9) return;
  b.reach(s.main, e, add(j.O, scale(j.ax.Y, j.s.s.h / 2 / k)));
}
/** זהות הפרט המחושב, כדי שתוצאה חדשה מהמחולל תיבנה מחדש */
const detailIds = new WeakMap<object, number>(); let detailCount = 0;
function studioStamp(s: Site, c: Candidate, p: Project): string { const i = c.choice?.studio, d = i && p.details ? p.details[detailKey(s, i)] : undefined; if (!d) return `none/${JSON.stringify(design().foot)}`; let n = detailIds.get(d); if (n === undefined) detailIds.set(d, (n = ++detailCount)); return `${n}/${JSON.stringify(design().foot)}`; }
interface Built { b: JointBuilder; problems: string[]; error?: string }
const buildCache = new Map<string, Built>();
const memKey = (m?: Member) => (m ? `${m.twin ? JSON.stringify(m.twin) : ''}${m.id}|${m.profile}|${pt(m.start)}|${pt(m.end)}|${pt(m.refUp)}|${m.rollDeg}|${m.mirror}|${m.material}` : '');
function buildJoint(s: Site, c: Candidate, p: Project): Built {
  const choice = c.choice;
  const k = [s.id, s.family, s.end, s.mainEnd ?? '', c.type.key, JSON.stringify(c.params), c.bad ?? '', JSON.stringify(choice?.limits ?? 0), JSON.stringify([choice?.edits, choice?.bolts, choice?.comps, choice?.vars, choice?.drives, choice?.featureDrives, choice?.constraints, choice?.endFits, choice?.coreDimensions, choice?.coreCuts, isStudio(c.type.key) ? [choice?.studio, studioStamp(s, c, p)] : 0]), p.settings.steel, p.settings.boltGrade, memKey(s.sec), memKey(s.main), memKey(s.sec2), memKey(s.mate)].join('¦');
  return memo(buildCache, k, () => {
    let features:RecipeFeatures|undefined;
    try{if(choice?.featureDrives?.length)features=new RecipeFeatures(s,c.params,choice);}catch(e){return {b:new JointBuilder(s,p.settings.steel,p.settings.boltGrade),problems:[],error:(e as Error).message};}
    const b = new JointBuilder(s, p.settings.steel, p.settings.boltGrade, choice?.edits ?? {}, choice?.bolts ?? {},features), bad = c.bad ?? invalidParam(c.type, c.params);
    if (bad) return { b, problems: [], error: bad };
    try { assembleRecipe(b,c.type,cutGap(s,c),c.params,choice,p.details,()=>reachBeamTop(b),features); } catch (e) { const bad = new JointBuilder(s, p.settings.steel, p.settings.boltGrade); if (b.studio === 'missing') bad.studio = 'missing'; return { b: bad, problems: [], error: `המחבר לא נבנה: ${(e as Error).message}` }; }
    if (b.parts.some((m) => ![m.start, m.end].every((v) => [v.x, v.y, v.z].every(Number.isFinite)))) return { b: new JointBuilder(s, p.settings.steel, p.settings.boltGrade), problems: [], error: 'הגאומטריה של הצומת אינה אפשרית' };
    return { b, problems: [...Object.values(b.compErrors), ...broken(c.type, s, c.params, choice?.limits).map((x) => brokenText(c.type, s, x)), ...plateProblems(b)] };
  });
}
/** מרחקי קדחים בפלטות: 1.2d0 לשפה, 2.2d0 בין קדחים (EN 1993-1-8 טבלה 3.3) */
function plateProblems(b: JointBuilder): string[] {
  const out: string[] = [];
  for (const pl of b.plates) {
    const c = pl.contour;
    for (const [i, h] of pl.holes.entries()) {
      const d = c.reduce((m, q, k) => { const r = c[(k + 1) % c.length]!, ax = r[0] - q[0], ay = r[1] - q[1], t = Math.max(0, Math.min(1, ((h.x - q[0]) * ax + (h.y - q[1]) * ay) / (ax * ax + ay * ay || 1))); return Math.min(m, Math.hypot(h.x - q[0] - ax * t, h.y - q[1] - ay * t)); }, Infinity);
      if (!inside(c, h.x, h.y) || d < 1.2 * h.d - 0.6) out.push(`${pl.desc}: קדח במרחק ${d.toFixed(0)} מ"מ מהשפה, נדרש לפחות ${(1.2 * h.d).toFixed(0)}`);
      for (const g of pl.holes.slice(i + 1)) { const s = Math.hypot(h.x - g.x, h.y - g.y), need = 2.2 * Math.max(h.d, g.d); if (s < need - 0.6) out.push(`${pl.desc}: ${s.toFixed(0)} מ"מ בין קדחים, נדרש לפחות ${need.toFixed(0)}`); }
    }
  }
  return [...new Set(out)];
}
const inside = (c: [number, number][], x: number, y: number) => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const a = c[i]!, b = c[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) r = !r; } return r; };

// ───────── הרכבה ─────────
type EndCuts = { cut?: Plane; saddle?: Saddle; reach?: number; cope?: CopeEnd };
const finalCache = new WeakMap<Member, Map<string, Member>>();
function finalize(m: Member, a: EndCuts, z: EndCuts): Member {
  const k = JSON.stringify([a, z]);
  if (k === '[{},{}]') return m;
  let by = finalCache.get(m);
  if (!by) finalCache.set(m, (by = new Map()));
  return memo(by, k, () => {
    const f = localFrame(m), n: Member = { ...m };
    const plane = (e: EndCuts, end: 'a' | 'b'): Plane | undefined => {
      if (e.cut) return e.cut;
      if (e.reach === undefined) return undefined;
      const longer = end === 'a' ? e.reach < 0 : e.reach > f.length;
      return longer ? { point: add(m.start, scale(f.ex, e.reach)), normal: f.ex } : undefined;
    };
    const sc = plane(a, 'a'), ec = plane(z, 'b');
    if (sc) n.startCut = sc;
    if (ec) n.endCut = ec;
    if (a.saddle || z.saddle) n.saddle = { ...(a.saddle ? { start: a.saddle } : {}), ...(z.saddle ? { end: z.saddle } : {}) };
    if (a.cope || z.cope) n.cope = { ...(a.cope ? { start: a.cope } : {}), ...(z.cope ? { end: z.cope } : {}) };
    return n;
  }, 40);
}

const clashCache = new WeakMap<Member, WeakMap<Member, { key: string; d: number }>>();
function depth(a: Member, b: Member, fit?: { wall: number }): number {
  let m = clashCache.get(a);
  if (!m) clashCache.set(a, (m = new WeakMap()));
  const tol = design().clash, key = `${tol}/${fit?.wall ?? ''}${slotKey(a)}|${slotKey(b)}`, old = m.get(b); if (old?.key === key) return old.d;
  // בדיקה שלא הושלמה מוחזרת כ-NaN וחוסמת. היא אינה "אין התנגשות".
  let d: number; try { d = clash(a, b, fit, tol)?.depth ?? 0; if (!Number.isFinite(d)) d = NaN; } catch { d = NaN; }
  m.set(b, { key, d }); return d;
}

interface Stage { members: Member[]; byId: Map<string, Member>; conns: Connection[]; coreProblems:{id:string;message:string}[] }
/** שלב ההרכבה: אלמנטים אחרי חיתוכים, וכל חלקי המחברים */
function assemble(raw: Member[], sel: Map<string, { st: JointState; built: Built | null }>): Stage {
  const ends = new Map<string, [EndCuts, EndCuts]>(), of = (id: string, e: 'a' | 'b') => { let x = ends.get(id); if (!x) ends.set(id, (x = [{}, {}])); return x[e === 'a' ? 0 : 1]; };
  const byRaw = new Map(raw.map((m) => [m.id, m])), parts: Member[] = [], conns: Connection[] = [];
  const ops=new Map<string,import('../model/types').ResolvedCoreCut[]>(),expected=new Map<string,import('../geometry/kernel').CutMeasure>(),coreProblems:Stage['coreProblems']=[];
  const at = (m: Member, p: Plane) => { const f = localFrame(m), k = dot(f.ex, p.normal); return Math.abs(k) < 1e-6 ? 0 : dot(sub(p.point, m.start), p.normal) / k; };
  for (const { st, built } of sel.values()) {
    if (!built) continue;
    const b = built.b;
    parts.push(...b.parts);
    for(const op of b.machining){const a=ops.get(op.target)??[];a.push(op);ops.set(op.target,a);}
    for(const e of b.machiningEvidence)if(e.measure)expected.set(st.id+'|'+e.id,e.measure);
    for (const c of b.cuts) {
      const m = byRaw.get(c.memberId)!, e = of(c.memberId, c.end), t = at(m, c.plane);
      // שני מחברים באותו קצה: הקצר קובע
      if (e.cut) { const o = at(m, e.cut); if (c.end === 'a' ? o >= t : o <= t) continue; }
      e.cut = c.plane; if (c.saddle) e.saddle = c.saddle; else delete e.saddle;
    }
    for (const c of b.reaches) { const m = byRaw.get(c.memberId)!, f = localFrame(m), t = dot(sub(c.point, m.start), f.ex), e = of(c.memberId, c.end); e.reach = e.reach === undefined ? t : c.end === 'a' ? Math.min(e.reach, t) : Math.max(e.reach, t); }
    for (const c of b.copes) of(c.memberId, c.end).cope = c.cope;
    if (b.parts.length || b.welds.length || b.bolts.length || b.machining.length) conns.push({
      id: st.id, type: st.family, label: jointName(st), members: [st.site.sec.id, ...(st.site.main ? [st.site.main.id] : []), ...(st.site.sec2 ? [st.site.sec2.id] : []), ...(st.site.mate && st.type?.corner ? [st.site.mate.id] : [])],
      parts: b.parts.map((m) => m.id), bolts: b.bolts, welds: b.welds, ...(b.slots.length ? { slots: b.slots } : {}), ...(b.holes.length ? { holes: b.holes } : {}),
    });
  }
  const own = raw.map((m) => { const e = ends.get(m.id); return e ? finalize(m, e[0], e[1]) : m; }), pair = twinParts(own, [...sel.values()].filter((x) => x.built).map((x) => x.st)); conns.push(...pair.conns);
  let members = [...own, ...pair.parts, ...parts];
  if(ops.size){
    members=members.map(m=>{
      const cuts=ops.get(m.id);if(!cuts)return m;
      const next={...m,machining:cuts},owners=[...new Set(cuts.map(q=>q.jointId))];
      try{
        if(owners.length!==1)throw Error('עיבוד אותו חלק מצמתים שונים דורש תיאום בעלות מפורש');
        if(conns.some(c=>c.slots?.some(q=>q.memberId===m.id))||next.cope||next.saddle||next.snip)throw Error('חיתוך ליבה מתנגש בעיבוד קיים');
        for(const row of machiningMeasures(next)){
          const e=expected.get(owners[0]+'|'+row.id);
          if(!e||Math.abs(e.removed-row.removed)>Math.max(.05,e.removed*1e-6)||e.fragments!==row.fragments)throw Error('חיסור החומר השתנה במודל המורכב: '+row.id);
        }
        return next;
      }catch(e){for(const id of owners)coreProblems.push({id,message:(e as Error).message});const original={...m};delete original.machining;return original;}
    });
    const by=new Map(members.map(m=>[m.id,m]));
    for(const [id,cuts] of ops)for(const op of cuts)if(op.source)try{
      const a=by.get(id),b=by.get(op.source);
      if(!a?.machining||!b||coreOverlapVolume(a,b)>.05)throw Error('התאמת הפלטה במוצק הסופי לא התקיימה: '+op.id);
    }catch(e){coreProblems.push({id:op.jointId,message:(e as Error).message});}
    for(const c of conns)for(const w of c.welds)if(w.between.some(id=>ops.has(id)))coreProblems.push({id:c.id,message:'תפר ריתוך על חלק מעובד טרם אומת לאחר חיסור'});
    for(const c of conns)for(const h of [...c.bolts.flatMap(b=>b.holesIn),...(c.holes??[]).map(h=>h.memberId)])if(ops.has(h))coreProblems.push({id:c.id,message:'קדח/בורג על חלק מעובד טרם אומת מול גבולות החומר'});
  }
  registerSlots(members, conns);
  return { members, byId: new Map(members.map((m) => [m.id, m])), conns, coreProblems };
}

/** בדיקת קדחים באלמנט הראשי: שפה, קצה ורדיוס שורש */
const holeCache = new WeakMap<Member, Map<string, string | null>>();
function memberHole(m: Member, p: Vec3, axis: Vec3, d: number, hole: number): string | null {
  let by = holeCache.get(m);
  if (!by) holeCache.set(m, (by = new Map()));
  const k = `${pt(p)}${pt(axis)}${hole}`;
  if (by.has(k)) return by.get(k)!;
  const f = localFrame(m), s = secOf(m.profile), r = sub(p, m.start), need = 1.2 * hole - 0.6;
  let why: string | null = null;
  const v = dot(r, f.v), u = dot(r, f.u);
  if (Math.abs(dot(axis, f.v)) > 0.95) { if (s.b / 2 - Math.abs(u) < need) why = `קדח M${d} קרוב לשפת האגף של ${m.label} ${m.profile}`; }
  else if (Math.abs(dot(axis, f.u)) > 0.95) {
    if (s.isI && Math.abs(v) > clearWeb(s) / 2 - d * 0.55) why = `קדח M${d} קרוב לאגף של ${m.label} ${m.profile}`;
    else if (!s.isI && s.h / 2 - Math.abs(v) < need) why = `קדח M${d} קרוב לשפה של ${m.label} ${m.profile}`;
  }
  if (!why) {
    const sol = memberSolid(m, []), t = dot(r, f.ex), S = sol.startRing.map((q) => dot(sub(q, m.start), f.ex)), E = sol.endRing.map((q) => dot(sub(q, m.start), f.ex));
    if (t - Math.max(...S) < need && t - Math.min(...S) < need + 40 && t - Math.min(...S) < need || Math.min(...E) - t < need && Math.max(...E) - t < need) why = `קדח M${d} קרוב לקצה של ${m.label} ${m.profile}`;
  }
  by.set(k, why);
  return why;
}

/** חיפוש זוגות קרובים בתאים, כדי שגם מודל של אלפי חלקים ייבדק מהר */
function pairs(ms: Member[]): [Member, Member][] {
  const C = 1500, cells = new Map<string, number[]>(), box = ms.map((m) => boxOf(m)), out: [Member, Member][] = [], seen = new Set<number>();
  ms.forEach((_, i) => { const b = box[i]!; for (let x = Math.floor(b.min.x / C); x <= Math.floor(b.max.x / C); x++) for (let y = Math.floor(b.min.y / C); y <= Math.floor(b.max.y / C); y++) for (let z = Math.floor(b.min.z / C); z <= Math.floor(b.max.z / C); z++) { const k = `${x},${y},${z}`, l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); } });
  const hit = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }) => a.min.x < b.max.x - 0.5 && b.min.x < a.max.x - 0.5 && a.min.y < b.max.y - 0.5 && b.min.y < a.max.y - 0.5 && a.min.z < b.max.z - 0.5 && b.min.z < a.max.z - 0.5;
  for (const l of cells.values()) for (let i = 0; i < l.length; i++) for (let k = i + 1; k < l.length; k++) { const a = l[i]!, b = l[k]!; if (!hit(box[a]!, box[b]!)) continue; const key = a * 100003 + b; if (seen.has(key)) continue; seen.add(key); out.push([ms[a]!, ms[b]!]); }
  return out;
}
const boxCache = new WeakMap<Member, { min: Vec3; max: Vec3 }>();
const boxOf = (m: Member) => { let b = boxCache.get(m); if (!b) boxCache.set(m, (b = aabb(m))); return b; };

interface Hit { a: Member; b: Member; depth: number }
function clashes(st: Stage, failed: (a: Member, b: Member) => void): Hit[] {
  const skip = new Set<string>(), fits = new Map<string, { wall: number }>(), key = (a: string, b: string) => (a < b ? `${a}¦${b}` : `${b}¦${a}`), out: Hit[] = [];
  for (const c of st.conns) {
    // בורג וחלקים שהוא עובר בהם: הקדח נבדק בנפרד. צינור שיושב על צינור עגול: נבדק מול עובי הדופן
    for (const b of c.bolts) for (const h of b.holesIn) skip.add(key(`${b.id}.S`, h));
    for (const w of c.welds) { const m = st.byId.get(w.between[0]), n = st.byId.get(w.between[1]); if (m?.role && n?.role && (secOf(m.profile).round || secOf(n.profile).round)) fits.set(key(m.id, n.id), { wall: Math.min(secOf(m.profile).tw, secOf(n.profile).tw) }); }
  }
  if (!kernelReady()) return out;
  for (const [a, b] of pairs(st.members)) {
    if (a.connId && a.connId === b.connId && (a.kind === 'bolt' || a.kind === 'anchor') && (b.kind === 'bolt' || b.kind === 'anchor') && a.id.slice(0, a.id.lastIndexOf('.')) === b.id.slice(0, b.id.lastIndexOf('.'))) continue;
    if (skip.has(key(a.id, b.id))) continue;
    const d = depth(a, b, fits.get(key(a.id, b.id)));
    if (Number.isNaN(d)) failed(a, b); else if (d > 0) out.push({ a, b, depth: d });
  }
  return out;
}

/**
 * שני אלמנטים על אותו ציר עם חפיפה לאורך: אותה פלדה פעמיים. נבדק רק כשהחפיפה ודאית (אותו פרופיל, או שני חתכי I),
 * כדי לא לסמן צינור שנכנס בתוך צינור.
 */
function doubled(ms: Member[]): { a: Member; b: Member; len: number }[] {
  return pairs(ms).flatMap(([a, b]) => {
    if (a.profile !== b.profile && !(secOf(a.profile).isI && secOf(b.profile).isI)) return [];
    const f = localFrame(a), g = localFrame(b); if (Math.abs(dot(f.ex, g.ex)) < 0.99999) return [];
    const at = (p: Vec3) => { const r = sub(p, a.start), t = dot(r, f.ex), q = sub(r, scale(f.ex, t)); return { t, off: Math.hypot(q.x, q.y, q.z) }; }, s = at(b.start), e = at(b.end);
    if (Math.max(s.off, e.off) > 2) return [];
    const len = Math.min(f.length, Math.max(s.t, e.t)) - Math.max(0, Math.min(s.t, e.t));
    return len > 20 ? [{ a, b, len }] : [];
  });
}

const partName = (m: Member) => m.partDesc ?? `${m.label} ${m.profile}`;

/** המודל המלא: אלמנטים, מחברים, בדיקת גאומטריה, תיקון אוטומטי ובעיות */
export type OrphanBook = 'overrides' | 'splices' | 'joints' | 'loads' | 'fixity';
const BOOK: Record<OrphanBook, string> = { overrides: 'שינוי באלמנט', splices: 'חיבור המשך', joints: 'בחירת מחבר', loads: 'כוחות', fixity: 'התנהגות צומת' };
/** כל האלמנטים שהמבנים והמשתמש יצרו, גם מוסתרים */
const elemIds = (p: Project): string[] => [...p.objects.flatMap((o) => buildStructure(o, p.settings.stockLength).elems.map((e) => e.id)), ...p.elements.map((e) => e.id)];
/** הגדרות שנשמרו למזהה שאינו קיים עוד. לעולם אינן עוברות לאלמנט אחר. */
export function orphans(p: Project, elems = new Set(elemIds(p)), joints: Set<string>): { book: OrphanBook; key: string; name: string }[] {
  const of = (book: OrphanBook, has: Set<string>) => Object.keys(p[book]).filter((k) => !has.has(k)).map((key) => ({ book, key, name: `${BOOK[book]}: ${key.replace(/[^~@*:]*\//g, '')}` }));
  return [...of('overrides', elems), ...of('splices', elems), ...of('joints', joints), ...of('loads', joints), ...of('fixity', joints)];
}
/** הקשיחות מהפרט שנבחר. בקורה עם רכס, המפתח הוא מעמוד לעמוד */
function jointStiffness(s: JointState, all: Map<string, { st: JointState }>, p: Project): JointStiffness | null {
  if (!s.type?.stiff) return null; let r: ReturnType<NonNullable<typeof s.type.stiff>>;
  try { r = s.type.stiff({ site: s.site, p: new P(s.params), steel: p.settings.steel, grade: p.settings.boltGrade }); } catch { return null; } if (!r) return null;
  const dir = r.norm.S <= r.rev.S ? 'norm' as const : 'rev' as const, k = r[dir], v = k.S / 1e6; if (!(v > 1)) return null;
  /* בבסיס הקפיץ הוא חסם עליון שהקרקע קובעת. עיגול כלפי מעלה מונע הרצה חוזרת אחרי כל שינוי קטן בעוגן */ const e2 = 10 ** (Math.floor(Math.log10(v)) - 1), sj = s.family === 'base' ? Math.ceil(v / e2 - 1e-9) * e2 : Number(v.toPrecision(3)), len = (q: Member) => Math.hypot(q.end.x - q.start.x, q.end.y - q.start.y, q.end.z - q.start.z); let cls: JointStiffness['cls'] = null, limit: number | null = null;
  if (s.family === 'beamColumn' && s.site.main) {
    const b = s.site.sec, seen = new Set([b.id]); let L = len(b); for (let more = true; more;) { more = false; for (const { st } of all.values()) if (st.family === 'apex' && st.site.main && seen.has(st.site.sec.id) !== seen.has(st.site.main.id)) { const o = seen.has(st.site.sec.id) ? st.site.main : st.site.sec; seen.add(o.id); L += len(o); more = true; } }
    const Ib = secOf(b.profile).p.props.Iy, Ic = secOf(s.site.main.profile).p.props.Iy, Lc = len(s.site.main); limit = (25 * 210000 * Ib) / L / 1e6; cls = Ib / L / (Ic / Lc) < 0.1 ? 'semi' : classify(sj * 1e6, Ib, L);
  }
  return { sj, dir, parts: k.parts, z: k.z, cls, limit, ...(k.soil ? { soil: Number((k.soil / 1e6).toPrecision(3)) } : {}) };
}
/**
 * פלטה פינתית מוסרת את הרכיב שלאורך הקורה ישר לקורה, אחרי המחבר שלה לעמוד. האנליזה מוסרת אותו בנקודת הצומת.
 * לכן הכוח הצירי שעובר בפועל במחבר הקורה הוא N + F·cosα, והוא נבדק בנוסף לערך מהאנליזה.
 */
function throughCorner(p: Project, s: JointState, all: Map<string, { st: JointState }>): EndForces[] {
  const own = p.forces?.joints[s.id]; if (!own?.length || s.family !== 'beamColumn' && s.family !== 'beamBeam') return []; const out: EndForces[] = [];
  for (const { st: b } of all.values()) {
    if (!b.type?.corner || !b.site.mate || !b.site.main) continue; const pair = [b.site.main.id, b.site.mate.id]; if (!pair.includes(s.site.sec.id) || !pair.includes(s.site.main?.id ?? '') || len(sub(b.site.p, s.site.p)) > 900) continue;
    const k = dot(b.site.dir, s.site.dir); for (const e of p.forces!.joints[b.id] ?? []) { const o = own.find((x) => x.combo === e.combo); if (o) out.push({ ...o, combo: `${o.combo}, עם האלכסון`, N: o.N + k * e.N }); }
  }
  return out;
}
/** trustForces: לחישוב של צומת בודד מתוך מודל שהכוחות שלו כבר נבדקו */
export const derive = (p: Project, trustForces = false): Model => withBasis(p.basis, () => compute(p, trustForces));
function compute(p: Project, trustForces: boolean): Model {
  const issues: ValidationIssue[] = p.objects.flatMap(o=>buildStructure(o,p.settings.stockLength).issues), elems = allElems(p), raw: Member[] = [];
  for (const e of elems) {
    const d = sub(e.b, e.a);
    if (!tryProfile(e.profile)) { issues.push({ code: 'PROFILE', severity: 'error', elementId: e.id, message: `הפרופיל ${e.profile} אינו מוכר` }); continue; }
    if (Math.hypot(d.x, d.y, d.z) < 20) { issues.push({ code: 'SHORT', severity: 'error', elementId: e.id, message: 'אלמנט קצר מדי' }); continue; }
    raw.push(toMember(e, p.settings.steel));
  }
  const det = detect(raw), sites = new Map(det.sites.map((s) => [s.id, s]));
  type Sel = { st: JointState; built: Built | null; list: Candidate[]; k: number; tried: { k: number; score: number; why: string }[] };
  const sel = new Map<string, Sel>();
  if (p.autoConnect) for (const s of det.sites) {
    // תקלה בצומת אחד נשארת בצומת הזה, וחוסמת אותו עם הסבר
    let c: ReturnType<typeof candidates>;
    try { c = candidates(s, p); } catch (e) { c = { list: [], from: p.joints[s.id] ? 'joint' : 'auto', error: `החיבור לא חושב: ${(e as Error).message}` }; }
    const st: JointState = { id: s.id, site: s, family: s.family, type: null, params: {}, from: c.from, tuned: null, plates: [], b: null, choice: null, notes: [], report: null, fixity: null, problems: [], ...(c.error ? { error: c.error } : {}) };
    sel.set(s.id, { st, built: null, list: c.list, k: 0, tried: [] });
  }
  const use = (x: Sel, k: number) => {
    x.k = k;
    const c = x.list[k]!, b = buildJoint(x.st.site, c, p);
    x.built = b; x.st.type = c.type; x.st.params = c.params; x.st.tuned = c.tuned; x.st.plates = b.b.plates; x.st.b = b.b; x.st.choice = c.choice ?? null; x.st.notes = b.b.notes;
    if (b.error) x.st.error = b.error; else delete x.st.error;
  };
  for (const x of sel.values()) if (x.list.length) use(x, 0);

  // בנייה, בדיקה, ותיקון מדורג של מחברים שנבחרו אוטומטית
  let st = assemble(raw, sel), hits: Hit[] = [], unchecked = new Map<string, ValidationIssue>();
  const evaluate = () => {
    unchecked = new Map();
    hits = clashes(st, (a, b) => { unchecked.set(`${a.id}|${b.id}`, { code: 'CHECK_FAILED', severity: 'error', elementId: a.id, relatedIds: [b.id], message: `בדיקת ההתנגשות בין ${partName(a)} ל${partName(b)} לא הושלמה` }); });
    const pr = new Map<string, string[]>(), put = (id: string | undefined, msg: string) => { if (!id) return; const l = pr.get(id); if (l) { if (!l.includes(msg)) l.push(msg); } else pr.set(id, [msg]); };
    for(const q of st.coreProblems)put(q.id,q.message);
    for (const x of sel.values()) { if (x.built) for (const q of x.built.problems) put(x.st.id, q); if (x.st.error) put(x.st.id, x.st.error); }
    for (const h of hits) {
      const msg = `${partName(h.a)} נכנס ל${partName(h.b)} בעומק ${h.depth.toFixed(1)} מ"מ`;
      put(h.a.connId, msg); if (h.b.connId !== h.a.connId) put(h.b.connId, msg);
      // שני אלמנטים שנפגשים בצומת: הבעיה שייכת לצומת שלהם
      if (!h.a.connId && !h.b.connId) for (const c of st.conns) if (c.members.includes(h.a.id) && c.members.includes(h.b.id)) put(c.id, msg);
    }
    for (const c of st.conns) for (const b of c.bolts) for (const h of b.holesIn) { const m = st.byId.get(h); if (m?.role) { const w = memberHole(m, b.p, b.axis, b.d, b.hole); if (w) put(c.id, w); } }
    for (const f of auditContacts({ connections: st.conns, byId: st.byId } as unknown as DerivedModel, design().contact, (m) => { unchecked.set(m.id, { code: 'CHECK_FAILED', severity: 'error', elementId: m.id, message: `הגוף של ${partName(m)} לא נבנה, ולכן המגעים שלו לא נבדקו` }); })) if (!(f.kind === 'bolt' && st.byId.get(f.a)?.role && f.gap < 900)) put(f.conn, f.kind === 'weld' ? `ריתוך: מרווח ${f.gap.toFixed(1)} מ"מ בין החלקים` : `בורג לא עובר דרך ${partName(st.byId.get(f.a)!)}`);
    return pr;
  };
  let probs = evaluate();
  for (let round = 0; round < 14; round++) {
    let moved = false;
    for (const [id, l] of probs) {
      const x = sel.get(id);
      if (!x || x.list.length < 2 || x.k >= x.list.length || x.tried.some((t) => t.k === x.k)) continue;
      x.tried.push({ k: x.k, score: l.length + (x.st.error ? 100 : 0), why: l[0] ?? '' });
      const next = x.k + 1;
      if (next < x.list.length && x.tried.length < 12) { use(x, next); moved = true; }
      // נגמרו האפשרויות: חוזרים לניסיון עם הכי מעט בעיות
      else { const best = [...x.tried].sort((a, b) => a.score - b.score || a.k - b.k)[0]!; if (best.k !== x.k) { use(x, best.k); moved = true; } }
    }
    if (!moved) break;
    st = assemble(raw, sel); probs = evaluate();
  }

  // ───── התנהגות הצמתים וכוחות האנליזה ─────
  const fix = new Map<string, Fixity | null>();
  /** הפרט הקשיח שנבחר ראשון לא נכנס, והתוכנה עברה לפרט פרקי. זה משנה את שיטת הנשיאה, ולכן אינו נעשה בשקט. חיבור לגוף העמוד, כמו בעמוד חזית, אינו ברך */
  const softened = [...sel.values()].filter((x) => x.st.from !== 'joint' && x.st.type && x.list[0] && x.list[0].type !== x.st.type && p.fixity[x.st.id] === undefined && typeFixity(x.list[0].type, x.st.site) === 'rigid' && typeFixity(x.st.type, x.st.site) === 'pinned' && x.st.site.main && faceJoint(x.st.site).face.kind !== 'web').map((x) => ({ why: x.tried[0]?.why ?? '', id: x.st.id, was: x.list[0]!.type.name, now: x.st.type!.name, elem: x.st.site.sec.id, family: x.st.family }));
  /** פרט שנקבע בכלל, או פרט קשיח, שלא נכנס והוחלף בפרט אחר שאינו פרקי. הקשיחות והחוזק משתנים, ולכן גם זה נאמר */
  const swapped = [...sel.values()].filter((x) => x.st.type && x.list[0] && x.list[0].type !== x.st.type && !softened.some((q) => q.id === x.st.id) && (x.st.from === 'rule' || (x.st.family === 'beamColumn' && x.list[0].type.haunch) || x.st.family === 'apex')).map((x) => ({ why: x.tried[0]?.why ?? '', id: x.st.id, was: x.list[0]!.type.name, now: x.st.type!.name, elem: x.st.site.sec.id, family: x.st.family }));
  for (const [id, { st: s }] of sel) if (s.type) { const foot = s.family === 'base'; if (foot || typeFixity(s.type, s.site) === 'rigid') { const k = jointStiffness(s, sel, p); if (k) s.stiff = k; } s.fixity = p.fixity[id] ?? (s.stiff && !foot ? { sj: s.stiff.sj } : typeFixity(s.type, s.site)); fix.set(id, s.fixity); if (foot && s.stiff && p.fixity[id] === undefined) fix.set(`${id}+`, { sj: s.stiff.sj }); }
  const analysisKey = modelKey(elems, fix, p.settings.steel), surfaces = stamp(p.objects.flatMap((o) => buildStructure(o, p.settings.stockLength).surfaces), p);
  // trustForces: חישוב מקומי של צומת אחד, מתוך מודל שהכוחות שלו כבר אומתו
  const forces: ForcesStatus = !p.forces || trustForces ? { state: p.forces ? 'partial' : 'none', reasons: [], rows: 0, need: null } : statusOf(p, p.forces, { members: st.members, joints: new Map([...sel].map(([k, x]) => [k, x.st])), surfaces, analysisKey });
  const forcesValid = forces.state === 'partial' || forces.state === 'complete', redo = 'יש להריץ את האנליזה מחדש או למחוק את הכוחות';
  if (!trustForces && (forces.state === 'stale' || forces.state === 'invalid')) issues.push({ code: 'STALE_FORCES', severity: 'error', message: `${forces.state === 'stale' ? 'המודל או העומסים השתנו אחרי האנליזה. ' : ''}${forces.reasons.join('. ')}, ולכן אינם בשימוש. ${redo}`, fix: { kind: 'forces', label: 'מחיקת כוחות האנליזה' } });
  if (!trustForces && forces.state === 'partial') issues.push({ code: 'FORCES_PARTIAL', severity: 'error', message: 'תוצאות האנליזה חלקיות. הן משמשות לטיוטה בלבד', detail: forces.reasons.join('\n'), fix: { kind: 'forces', label: 'מחיקת כוחות האנליזה' } });
  // ראש העמוד נמדד גם לאורך עמוד עם חיבורי המשך, ולכן נלקח הגדול מבין שתי המדידות
  const defl = forces.state === 'complete' ? p.forces!.defl ?? null : null, top = head({ defl }), drift = forces.state === 'complete' ? Math.max(top ? top.top![0] / top.L : 0, ...p.forces!.report!.combos.filter((c) => c.kind === 'sls').map((c) => c.drift)) : null, lim = design().limits.drift;
  if (drift !== null && drift > 1 / lim) issues.push({ code: 'SERVICE', severity: 'error', ...(top ? { elementId: top.members[0]! } : {}), message: `היסט ראש עמוד H/${Math.round(1 / drift)}, והגבול הוא H/${lim}` });
  // חריגה אחת לכל תפקיד ופרופיל, החמורה, עם מספר האחרים. אחרת עשרות פטות זהות דוחקות את כשלי החוזק מהרשימה
  const past = new Map<string, ReturnType<typeof exceeded>>(), part = design().limits.part; for (const x of exceeded({ defl, design: design() })) { const q = st.byId.get(x.id), k = `${x.s.role}|${q?.label}|${q?.profile}`; (past.get(k) ?? past.set(k, []).get(k)!).push(x); }
  for (const l of past.values()) { const { id, s, limit } = l.reduce((a, x) => (ratio(x.s, part) > ratio(a.s, part) ? x : a)), q = st.byId.get(id), [x, c] = sagOf(s, part); issues.push({ code: 'SERVICE', severity: 'error', elementId: id, message: `${q ? `${q.label} ${q.profile}` : id}: ${s.role === 'column' ? 'כיפוף' : 'שקיעה'} ${perL(ratio(s, part))}, והגבול הוא L/${limit} (${Math.abs(x).toFixed(0)} מ"מ, ${PART_NAME[part]}, ${c})${l.length > 1 ? l.length === 2 ? '. חורג גם אלמנט דומה אחד' : `. חורגים גם ${l.length - 1} אלמנטים דומים` : ''}` }); }
  // 5.3.3: תמיכות שאינן מחזיקות את האגפים הלחוצים. אורכי הקריסה בתכן האלמנטים נשענים עליהן, ולכן זה כשל ולא הערה
  const loose = forcesValid && !trustForces ? (p.forces?.report?.combos ?? []).filter((c) => c.stay) : []; if (loose.length) issues.push({ code: 'BRACING', severity: 'error', message: `הפטות והקשירה אינן מייצבות את האגפים הלחוצים ב-${loose.length} צירופים, למשל ${loose[0]!.id}`, detail: [...loose.slice(0, 8).map((c) => `${c.id}: ${c.stay}`), 'החיפוי אינו נחשב כמייצב. אפשר להוסיף קומות לקשירת הקיר, תמיכה לאגף הפנימי בכל פטת קיר, או לספור את קווי הקשירה של פטות הגג בבסיס התכן'].join('\n') });
  let memberChecks = new Map<string, MemberReport>();
  // אלמנט שקרס באנליזה: בצירוף שלו אין כוחות, ולכן שום בדיקה אחרת לא הייתה אומרת זאת
  if (forcesValid && !trustForces) for (const [id, l] of collapsed(p.forces)) { const q = st.byId.get(id); if (q) issues.push({ code: secOf(q.profile).cold ? 'THIN' : 'MEMBER', severity: 'error', elementId: id, message: `${q.label} ${q.profile}: קורס באנליזה ${l.length === 1 ? `בצירוף ${l[0]!.id}` : `ב-${l.length} צירופים, למשל ${l[0]!.id}`}. צריך פרופיל חזק יותר או תמיכה נוספת`, detail: l.slice(0, 6).map((c) => `${c.id}: ${c.why}`).join('\n') }); }
  if (forcesValid && !trustForces && p.forces?.members) {
    const js = new Map([...sel].map(([k, x]) => [k, x.st] as const));
    try { memberChecks = memberReports(st.members, js, p.forces.members, design().gamma, p.settings.steel, new Map(elems.flatMap((e) => (e.buckling ? [[e.id, e.buckling] as const] : [])))); }
    catch (e) { issues.push({ code: 'MEMBER', severity: 'error', message: `תכן האלמנטים לא הושלם: ${(e as Error).message}` }); }
    try { memberChecks = new Map([...memberChecks, ...purlinReports(st.members, js, p.forces.members, design(), p.settings.steel, memberChecks, twinsOf(p.forces.report?.combos))]); } catch (e) { issues.push({ code: 'THIN', severity: 'error', message: `תכן הפטות לא הושלם: ${(e as Error).message}` }); }
    for (const r of memberChecks.values()) if (r.status === 'fail') { const q = st.byId.get(r.id)!, w = r.rows[0]!; issues.push({ code: secOf(q.profile).cold ? 'THIN' : 'MEMBER', severity: 'error', elementId: r.id, message: Number.isFinite(r.util) ? `${q.label} ${q.profile}: ניצול ${r.util > 9.99 ? 'מעל 1000' : (r.util * 100).toFixed(0)}% (${w.name}, ${w.combo})` : `${q.label} ${q.profile}: אין חישוב שמראה שהאלמנט עומד (${w.name}, ${w.combo})${r.open.find((x) => x.includes('מחלקה 4')) ? '. ' + r.open.find((x) => x.includes('מחלקה 4')) + '. יש לבחור פרופיל עבה יותר או דרגת פלדה נמוכה יותר' : ''}` }); }
  }
  for (const x of softened) issues.push({ code: 'FIXITY', severity: 'error', jointId: x.id, elementId: x.elem, message: `${FAMILY_NAME[x.family]}: הפרט "${x.was}" לא נכנס, ונבחר הפרט הפרקי "${x.now}". המסגרת מאבדת קשיחות${x.why ? `. הסיבה: ${x.why}` : ''}` });
  for (const x of swapped) issues.push({ code: 'FIXITY', severity: 'warning', jointId: x.id, elementId: x.elem, message: `${FAMILY_NAME[x.family]}: הפרט "${x.was}" לא נכנס, ונבחר במקומו "${x.now}". הקשיחות והחוזק שונים מהצמתים הדומים${x.why ? `. הסיבה: ${x.why}` : ''}` });
  for (const message of basisProblems(p.basis)) issues.push({ code: 'BASIS', severity: 'error', message });

  // ───── בעיות ─────
  for (const [id, x] of sel) {
    const s = x.st; s.problems = probs.get(id) ?? [];
    if (x.st.type && x.built && !x.st.error) {
      const cases = casesOf(p, s.site, x.st.type, s.choice, forcesValid, throughCorner(p, s, sel)), hold = s.family === 'fly' || s.family === 'hang' ? memberChecks.get(s.site.sec.id)?.restraint : undefined;
      if (hold?.N) { s.hold = hold; cases.push(holdCase(hold)); }
      if (cases.length) {
        try { s.report = checkCases(x.st.type, { site: s.site, p: new P(s.params), steel: p.settings.steel, grade: p.settings.boltGrade, fck: design().fck, b: x.built.b }, s.choice, cases); }
        catch (e) { s.report = null; s.problems = [...s.problems, `חוזק לא חושב: ${(e as Error).message}`]; }
      }
    }
    const nm = `${FAMILY_NAME[s.family]}${s.type ? `, ${jointName(s)}` : ''}`;
    if (s.type && isStudio(s.type.key) && x.built) { const d = x.built.b.studio, late = d === 'missing' ? 'הפרט עוד לא חושב במחולל' : d && missingCases(d, p, s.site, casesOf(p, s.site, s.type, s.choice, forcesValid)).length ? 'הכוחות, החומר או הגדרות התכן השתנו, והחוזק לא חושב מחדש' : ''; if (late) issues.push({ code: 'STUDIO', severity: d === 'missing' ? 'error' : 'warning', jointId: id, elementId: s.site.sec.id, message: `${nm}: ${late}`, fix: { kind: 'studio', label: 'חישוב במחולל', jointIds: [id] } }); }
    if (s.family === 'base' && s.report) s.report = { ...s.report, open: [...s.report.open, s.stiff && forcesValid && p.fixity[id] === undefined ? `קשיחות הבסיס: כל צירוף נבדק פעמיים, עם פרק ועם קפיץ של ${s.stiff.sj.toLocaleString('en')} kNm/rad (צירופים עם r). הקפיץ הוא חסם עליון, ותלוי במודול הקרקע` : p.fixity[id] !== undefined ? 'קשיחות הבסיס נקבעה ביד, ונבדק רק המצב הזה' : 'קשיחות הבסיס לא חושבה: המומנט שהוא מעביר בפועל לא נבדק'] };
    if (s.stiff && s.family !== 'base' && s.report && p.fixity[id] === undefined) {
      const top = s.report.rows.filter((x) => x.name.includes('מומנט: קבוצות')).reduce((a, x) => (x.util > a ? x.util : a), 0);
      // 6.3.1: Sj,ini תקפה עד 2/3 מההתנגדות. מעליו המודל קשיח מהמציאות
      if (top > 2 / 3 + 1e-9 && top <= 1) issues.push({ code: 'STIFFNESS', severity: 'error', jointId: id, elementId: s.site.sec.id, message: `${nm}: המומנט הוא ${(top * 100).toFixed(0)}% מההתנגדות, והקשיחות באנליזה תקפה עד 67%. מחזקים את הפרט, או קובעים קשיחות של ${Math.floor(s.stiff.sj / (1.5 * top) ** 2.7)} kNm/rad ומריצים שוב`, fix: { kind: 'joint', label: 'חיזוק אוטומטי', jointIds: [id] } });
      if (handEdited(s.choice)) s.report = { ...s.report, open: [...s.report.open, 'הקשיחות הסיבובית חושבה מהפרט לפני השינוי הידני'] };
    }
    if (s.report?.status === 'fail') issues.push({ code: 'STRENGTH', severity: 'error', jointId: id, elementId: s.site.sec.id, message: Number.isFinite(s.report.maxUtil) ? `${nm}: ניצול ${s.report.maxUtil > 9.99 ? 'מעל 1000' : (s.report.maxUtil * 100).toFixed(0)}% (${s.report.governing})` : `${nm}: ${s.report.governing}`, fix: { kind: 'joint', label: 'חיזוק אוטומטי', jointIds: [id] } });
    if (s.report?.uncovered) issues.push({ code: 'UNCOVERED', severity: 'warning', jointId: id, elementId: s.site.sec.id, message: `${nm}: ${s.report.uncovered.join(', ')} לא נבדק במחבר הזה, ולכן אין מסקנת חוזק` });
    if (s.type?.pinned && s.fixity && s.fixity !== 'pinned') issues.push({ code: 'FIXITY', severity: 'warning', jointId: id, elementId: s.site.sec.id, message: `${nm}: הוצהר ${s.fixity === 'rigid' ? 'קשיח' : 'חצי-קשיח'}, אבל המחבר הוא פרקי` });
    if (s.problems.length) issues.push({ code: s.error ? 'JOINT' : 'GEOMETRY', severity: 'error', jointId: id, elementId: s.site.sec.id, message: `${nm}: ${s.problems[0]}`, ...(s.problems.length > 1 ? { detail: s.problems.slice(1).join('\n') } : {}), ...(s.from === 'joint' ? { fix: { kind: 'joint', label: 'החזרה לבחירה אוטומטית', jointIds: [id], type: 'auto' } as IssueFix } : {}) });
  }
  if (!kernelReady() && raw.length) issues.push({ code: 'CHECK_FAILED', severity: 'error', message: 'בדיקת ההתנגשויות לא פועלת: ספריית הגופים לא נטענה. יש לטעון את התוכנה מחדש' });
  issues.push(...unchecked.values());
  const seen = new Set<string>();
  for (const { a, b, len } of doubled(raw)) { seen.add([a.id, b.id].sort().join()); issues.push({ code: 'OVERLAP', severity: 'error', elementId: a.id, relatedIds: [b.id], message: `${partName(a)} ו${partName(b)} חופפים על אותו ציר לאורך ${(len / 1000).toFixed(2)} מ'` }); }
  for (const h of hits) if (!h.a.connId && !h.b.connId && !st.conns.some((c) => c.members.includes(h.a.id) && c.members.includes(h.b.id))) {
    const k = [h.a.id, h.b.id].sort().join(); if (seen.has(k)) continue; seen.add(k);
    issues.push({ code: 'CLASH', severity: 'error', elementId: h.a.id, relatedIds: [h.b.id], message: `${partName(h.a)} עובר דרך ${partName(h.b)} (${h.depth.toFixed(0)} מ"מ)` });
  }
  const lostKeys = orphans(p, new Set(elemIds(p)), new Set(sites.keys()));
  if (lostKeys.length && !trustForces) issues.push({ code: 'ORPHAN', severity: 'warning', message: lostKeys.length === 1 ? 'הגדרה אחת שייכת לאלמנט או לצומת שאינו במודל, ואינה בשימוש' : `${lostKeys.length} הגדרות שייכות לאלמנטים או לצמתים שאינם במודל, ואינן בשימוש`, detail: lostKeys.slice(0, 20).map((k) => k.name).join('\n'), fix: { kind: 'purge', label: 'ניקוי ההגדרות' } });
  if (!p.autoConnect && det.sites.length) issues.push({ code: 'NOCONN', severity: 'warning', message: `${det.sites.length} צמתים בלי מחברים`, fix: { kind: 'connect', label: 'חיבור כל הצמתים' } });
  for (const m of det.loose) if (raw.length > 1) issues.push({ code: 'LOOSE', severity: 'warning', elementId: m.id, message: `${m.label} ${m.profile} לא נוגע באף אלמנט` });
  for (const m of raw) if ((m.role === 'fly' || m.role === 'hang') && !det.loose.includes(m) && !(sites.has(`${m.id}:a`) && sites.has(`${m.id}:b`))) issues.push({ code: 'LOOSE', severity: 'warning', elementId: m.id, message: `${m.label} ${m.profile} מחובר רק בקצה אחד, ולכן אינו ${m.role === 'fly' ? 'תומך באגף' : 'נושא את הפטות'}` });
  for (const t of det.through) issues.push({ code: 'THROUGH', severity: 'warning', elementId: t.a.id, relatedIds: [t.b.id], message: `${t.a.label} ו${t.b.label} מצטלבים באמצע`, fix: { kind: 'split', label: 'פיצול בנקודת המפגש', elementId: t.b.id, at: Math.round(t.tb) } });
  const maxL = Math.max(...p.settings.stockLengths, p.settings.stockLength);
  const parts = buildParts(st.members);
  for (const q of parts) { const m = st.byId.get(q.memberId); if (m?.role && q.length > maxL) { const n = Math.ceil(q.length / maxL); issues.push({ code: 'LENGTH', severity: 'warning', elementId: m.id, message: `${m.label} ${m.profile} באורך ${(q.length / 1000).toFixed(2)} מ' ארוך ממוט הגלם (${maxL / 1000} מ')`, fix: { kind: 'splice', label: `חלוקה ל-${n} עם חיבור המשך`, elementId: m.id, at: Array.from({ length: n - 1 }, (_, i) => Math.round((q.length * (i + 1)) / n / 10) * 10) } }); } }
  const noLoad = [...sel.values()].filter((x) => x.st.type && x.st.family !== 'cross' && !x.st.report).length;
  if (noLoad) issues.push({ code: 'NOLOAD', severity: 'info', message: `${noLoad} מחברים ללא כוחות תכן: נבדקה הגאומטריה בלבד, לא החוזק` });
  const g = effectiveGrid(p);
  const rank = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const jmap = new Map([...sel].map(([k, x]) => [k, x.st] as const)), told = trustForces ? issues : applyExternal(p, { byId: st.byId, joints: jmap }, issues); told.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return stamp({
    grid: [...g.x.map((a) => ({ dir: 'X' as const, ...a })), ...g.y.map((a) => ({ dir: 'Y' as const, ...a }))], elems, surfaces, members: st.members, byId: st.byId, parts, connections: st.conns, connById: new Map(st.conns.map((c) => [c.id, c])),
    memberReports: memberChecks, design: design(), gaps: gaps(p.basis), issues: told, analysisKey, forces, forcesValid, trial: !trustForces && forces.state === 'stale' && !!p.forces?.frameKey && p.forces.frameKey === frameKey(p, elems), drift, defl, sites, joints: jmap,
  }, p);
}
