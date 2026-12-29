import {excludedAt} from '../model/auto-connection-policy';
import type { JointState, Model } from '../connect/engine';
import { hash53 } from '../core/hash';
import type { Envelope } from '../envelope';
import type { CheckRun, Checks, Project, ValidationIssue } from '../model/types';
import { coverage, type CheckId, type CheckItem, type CheckState } from './coverage';

/*
 * מרכז הבדיקות. התוכנה מחשבת ברקע כדי לבחור מחברים ולשמור על השחרור, אבל זו אינה בדיקה שבוצעה.
 * בדיקה בוצעה רק אחרי שהמשתמש הפעיל אותה, ורק כל עוד הנתונים שלה לא השתנו.
 * שער השחרור אינו תלוי ברישום הזה: הוא בודק את המודל בעצמו, ולכן אי אפשר לעקוף כשל על ידי אי-הפעלה.
 */
/** בדיקות שנרשמות בהפעלה. האנליזה והיציבות נרשמות דרך הכוחות עצמם. */
export type RunId = 'geometry' | 'members' | 'thin' | 'connections' | 'deflection' | 'fabrication';
export const RUNS: RunId[] = ['geometry', 'members', 'thin', 'connections', 'deflection', 'fabrication'];
/** מה אפשר לסמן במסך, לפי סדר הביצוע */
export const PICKS: CheckId[] = ['geometry', 'analysis', 'members', 'thin', 'connections', 'deflection', 'fabrication'];
export const noChecks = (): Checks => ({ runs: {}, defer: {} });
const isRun = (id: CheckId): id is RunId => (RUNS as string[]).includes(id);

/** לאיזו בדיקה שייכת כל בעיה. build: מונע את בניית המודל, ומוצג תמיד. קוד שאינו מוכר מוצג תמיד. */
type Owner = RunId | 'build' | 'analysis' | 'basis';
const OWNER: Record<string, Owner> = {
  GEOMETRY: 'geometry', CLASH: 'geometry', OVERLAP: 'geometry', CHECK_FAILED: 'geometry', AUDIT_WELD: 'geometry', AUDIT_BOLT: 'geometry', LOOSE: 'geometry', THROUGH: 'geometry', NOCONN: 'geometry', OPENING: 'geometry', DOWNOPEN: 'geometry', FLATROOF: 'geometry',
  STALE_FORCES: 'analysis', FORCES_PARTIAL: 'analysis', MEMBER: 'members', THIN: 'thin', STRENGTH: 'connections', UNCOVERED: 'connections', FIXITY: 'connections', NOLOAD: 'connections', SERVICE: 'deflection', LENGTH: 'fabrication', BASIS: 'basis',
};
export const ownerOf = (i: ValidationIssue): Owner => (Object.hasOwn(OWNER, i.code) ? OWNER[i.code]! : 'build');

const forcesSig = new WeakMap<object, string>();
function sig(p: Project): string { const f = p.forces; if (!f) return ''; let k = forcesSig.get(f); if (!k) { const { at: _, ...r } = f; k = hash53(JSON.stringify(r)); forcesSig.set(f, k); } return k; }
/**
 * חתימת מה שהבדיקה תלויה בו: הקלט, וגם הבעיות שנמצאו. עדיף שתתיישן מיותר ולא תישאר בתוקף בטעות.
 * עומס אינו פוסל בדיקת גאומטריה, ומקור או שם אינם פוסלים דבר.
 */
export function keyOf(id: RunId, p: Project, m: Model, env: Envelope): string {
  const s = p.settings, D = m.design, shape = [p.grid, p.objects, p.elements, p.overrides, p.autoConnect, p.rules, p.joints, p.splices, p.surfaces, s.steel, s.boltGrade, s.stockLength, s.stockLengths, s.gutter];
  const policy=[...m.sites.keys()].map(id=>[id,excludedAt(p,id)] as const).filter(([,v])=>v.length);if(policy.length)shape.push(policy as never);
  const own = [...m.issues, ...env.issues].filter((i) => ownerOf(i) === id || (id === 'geometry' && ownerOf(i) === 'build')).map((i) => [i.code, i.message, i.jointId, i.elementId]);
  const dep = id === 'geometry' ? [shape, D.clash, D.contact] : id === 'members' ? [shape, p.fixity, sig(p), m.forces.state, D.gamma] : id === 'thin' ? [shape, p.fixity, sig(p), m.forces.state, D.gamma, D.thin] : id === 'connections' ? [shape, p.fixity, p.loads, sig(p), m.forces.state, D.gamma, D.fck, D.minor, D.foot, D.ground] : id === 'deflection' ? [m.analysisKey, sig(p), m.forces.state, D.limits] : [shape, s.kerf];
  return `k1-${id}-${hash53(JSON.stringify([dep, own]))}`;
}
const isCurrent = (id: RunId, p: Project, m: Model, env: Envelope) => { const r = p.checks.runs[id]; return !!r && r.key === keyOf(id, p, m, env); };

export interface Status extends CheckItem { /** מתי הופעלה, אם נרשמה הפעלה */ at?: string; /** תוצאת ההפעלה הקודמת, כשהיא כבר לא עדכנית */ was?: CheckState }
/** מצב כל הבדיקות כפי שהמשתמש צריך לראות אותו. כאן בלבד נקבע מה נחשב כבדיקה שבוצעה. */
export function statuses(p: Project, m: Model, env: Envelope): Status[] {
  return coverage(m, env).map((c): Status => {
    if (c.state === 'na' || c.state === 'unavailable' || c.id === 'basis') return c;
    const r = isRun(c.id) ? p.checks.runs[c.id] : undefined, d = p.checks.defer[c.id];
    if (isRun(c.id)) {
      if (isCurrent(c.id, p, m, env)) return { ...c, at: r!.at };
      if (d) return { ...c, state: 'deferred', why: [`נדחתה: ${d.why}`] };
      return r ? { ...c, state: 'stale', at: r.at, was: r.state, why: ['הנתונים השתנו מאז ההפעלה'] } : { ...c, state: 'not-run', why: [] };
    }
    // אנליזה ויציבות: הכוחות הם הרישום. דחייה אינה מסתירה תוצאה קיימת
    if (d && (c.state === 'not-run' || c.state === 'stale')) return { ...c, state: 'deferred', why: [`נדחתה: ${d.why}`] };
    return { ...c, ...(p.forces?.at && c.state !== 'not-run' ? { at: p.forces.at } : {}) };
  });
}
/** הבדיקות שהופעלו ועדיין בתוקף */
export function current(p: Project, m: Model, env: Envelope): Set<RunId> { return new Set(RUNS.filter((id) => isCurrent(id, p, m, env))); }
/** הבעיות שמותר להציג: מה שמונע בנייה, ומה שנמצא בבדיקה שהמשתמש הפעיל ועדיין בתוקף */
export const visible = (l: ValidationIssue[], on: Set<RunId>): ValidationIssue[] => l.filter((i) => { const o = ownerOf(i); return o === 'build' || o === 'analysis' || o === 'basis' || on.has(o); });

/** מצב מחבר ברשימות ובמודל. בלי הפעלה אין סימון של בעיה, מלבד מחבר שלא נבנה. */
export function jointDot(j: JointState, on: Set<RunId>): 'ok' | 'warn' | 'bad' | 'none' {
  if (j.error || (on.has('geometry') && j.problems.length) || (on.has('connections') && j.report?.status === 'fail')) return 'bad';
  if (j.from === 'none' || !j.type) return 'none';
  return !on.has('connections') ? 'none' : j.report?.status === 'partial' ? 'ok' : 'warn';
}

/** מה חייב לרוץ קודם כדי שהבדיקות שנבחרו יוכלו להסתיים */
export function needs(ids: CheckId[], p: Project, m: Model): CheckId[] {
  const run = m.forces.state === 'complete', hand = Object.values(p.loads).some((l) => Object.values(l).some((v) => v !== undefined));
  return !run && !ids.includes('analysis') && (ids.includes('deflection') || ids.includes('members') || ids.includes('thin') || (ids.includes('connections') && !hand)) ? ['analysis'] : [];
}
/** רישום הפעלה, מהתוצאה המחושבת. בדיקה שאין לה ממה לחשב אינה נרשמת. */
export function record(p: Project, m: Model, env: Envelope, ids: RunId[], at: string): Checks {
  const runs = { ...p.checks.runs }, defer = { ...p.checks.defer }, c = coverage(m, env);
  for (const id of ids) { const x = c.find((q) => q.id === id); if (!x || ['not-run', 'stale', 'unavailable', 'na'].includes(x.state)) continue; runs[id] = { key: keyOf(id, p, m, env), at, state: x.state }; delete defer[id]; }
  return { runs, defer };
}
export function defer(c: Checks, id: CheckId, why: string, by: string, at: string): Checks {
  if (!why.trim()) throw new Error('כדי לדחות בדיקה צריך לכתוב סיבה'); if (!PICKS.includes(id) && id !== 'stability') throw new Error('אי אפשר לדחות את הבדיקה הזו');
  return { ...c, defer: { ...c.defer, [id]: { why: why.trim(), by, at } } };
}
export const undefer = (c: Checks, id: CheckId): Checks => { const { [id]: _, ...defer } = c.defer; return { ...c, defer }; };

/** קריאה מקובץ. רישום פגום נזרק, ואז הבדיקה מוצגת כטרם נבדקה. */
export function parseChecks(o: unknown): Checks {
  const r = (o && typeof o === 'object' ? o : {}) as Partial<Checks>, out = noChecks(), S = ['pass', 'partial', 'fail'], rec = (x: unknown) => Object.entries(x && typeof x === 'object' ? x : {}) as [string, Record<string, unknown> | null][];
  for (const [k, x] of rec(r.runs)) if (isRun(k as CheckId) && x && typeof x.key === 'string' && typeof x.at === 'string' && S.includes(x.state as string)) out.runs[k as RunId] = { key: x.key, at: x.at, state: x.state as CheckRun['state'] };
  for (const [k, x] of rec(r.defer)) if ([...PICKS, 'stability'].includes(k as CheckId) && x && typeof x.why === 'string' && x.why.trim()) out.defer[k as CheckId] = { why: x.why, by: String(x.by ?? ''), at: String(x.at ?? '') };
  return out;
}
