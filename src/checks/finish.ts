import type { Model } from '../connect/engine';
import { endPoint } from '../connect/site';
import { add, dot, scale, sub, type Vec3 } from '../core/vec';
import { collapsed } from '../connect/forces';
import { isStudio } from '../connect/studio';
import type { ConnChoice, Project } from '../model/types';
import { generatorOf } from '../structures';
import { applySizes, DRIFT, touched, trouble, type Suggestion } from './sizing';

/*
 * השלמת התכן: אנליזה, הגדלת אלמנטים, חיזוק מחברים, ואנליזה חוזרת כשהקשיחות השתנתה, עד שכל מה שנבדק עומד.
 * הסדר קבוע: קודם השלד, כי פרופיל אחר משנה את הכוחות בכל המחברים. רק אחרי שהוא עומד מחזקים מחברים.
 * הלולאה רק מגדילה, ולכן היא נעצרת. הקובץ אינו תלוי במסך: התוכנה ובדיקות הסריקה מריצות אותו זהה, כל אחת דרך Env משלה.
 */
export type Phase = 'analysis' | 'members' | 'joints';
export interface Change { label: string; from: string; to: string }
export interface Left { members: string[]; service: number; joints: string[]; /** אין מסקנה: לא נכשל, וגם לא נבדק עד הסוף */ open: number; /** אלמנטים שעוברים זה דרך זה */ clash: number }
export interface Outcome { /** כל מה שנבדק עומד, והאנליזה שלמה ובתוקף */ ok: boolean; why: string; runs: number; members: Change[]; joints: string[]; /** עמודים וקורות שאין להם פרופיל בסדרה. הלולאה נעצרה בהם, והשאר לא נוסה */ frame: string[]; /** קבוצות בלי פרופיל שעומד בסדרה */ short: Suggestion[]; left: Left }
export interface Env {
  now(): { p: Project; m: Model };
  /** מחיל שינוי וממתין למודל. false: הפרויקט השתנה בינתיים או שהחישוב נכשל */
  put(f: (p: Project) => Project): Promise<boolean>;
  /** מריץ אנליזה על המודל הנוכחי וקולט אותה. מחזיר הסבר אם לא נקלטה */
  run(): Promise<string>;
  /** הצעות הגדלה. null: הופסק */
  sizes(): Promise<Suggestion[] | null>;
  /** פרט חזק יותר לכל צומת שנמצא לו כזה. null: הופסק */
  joints(ids: string[]): Promise<{ joints: Record<string, ConnChoice>; details?: Project['details'] } | null>;
  /** פרופיל כבד יותר לקורות שלמחבר שלהן לא נמצא פרט. null: הופסק */
  hosts(ids: string[]): Promise<Suggestion[] | null>;
  say(phase: Phase, run: number, text: string): void;
  stopped(): boolean;
}
export interface Options { members: boolean; joints: boolean; /** הגבלת מספר האנליזות */ runs?: number }

/** מחברים שצריך לחזק: נכשלו, חרגו מתחום הקשיחות שהונחה באנליזה, או פרט מהמחולל שלא כיסה את הכוחות */
export function weakJoints(m: Model): string[] {
  const soft = new Set(m.issues.filter((i) => i.code === 'STIFFNESS').map((i) => i.jointId)); return [...m.joints.values()].filter((j) => j.report?.status === 'fail' || soft.has(j.id) || (isStudio(j.type?.key) && !!j.report?.uncovered?.length)).map((j) => j.id);
}
export function leftOf(p: Project, m: Model): Left {
  const bad = new Set([...m.memberReports.values()].filter((r) => r.status === 'fail').map((r) => r.id)); for (const id of collapsed(p.forces).keys()) bad.add(id);
  return { members: [...bad], service: m.issues.filter((i) => i.code === 'SERVICE').length, joints: weakJoints(m), clash: m.issues.filter((i) => i.code === 'CLASH').length, open: [...m.memberReports.values()].filter((r) => r.status === 'none').length + [...m.joints.values()].filter((j) => j.report?.status === 'none').length };
}
/** תמיכות שבוטלו במבנה, וברירת המחדל כוללת אותן. בלעדיהן לרוב אין פרופיל שעומד. ההחלטה של המשתמש, כי היא מוסיפה אלמנטים */
export interface Advice { obj: string; name: string; set: Record<string, number | boolean>; labels: string[] }
const STAYS = ['fly', 'lines', 'hang', 'girtTop'];
export function adviceOf(p: Project, l: Left): Advice[] {
  if (!weakFrame(l)) return []; const ids = l.members;
  return p.objects.flatMap((o) => { const off = generatorOf(o.gen).params.filter((d) => STAYS.includes(d.key) && !!d.def && !(o.params[d.key] ?? d.def) && (!d.when || d.when(o.params as never))); return off.length && (l.service || ids.some((i) => i.startsWith(`${o.id}/`))) ? [{ obj: o.id, name: o.name, set: Object.fromEntries(off.map((d) => [d.key, d.def as number | boolean])), labels: off.map((d) => d.label.split(',')[0]!) }] : []; });
}
/** למה נשאר: קבוצה לכל סוג מחבר או פרופיל עם אותה בדיקה קובעת, מהחמור לקל */
export interface Reason { label: string; why: string; util: number; n: number; /** אלמנטים לסימון במודל */ elems: string[] }
export function reasonsOf(p: Project, m: Model, l: Left): Reason[] {
  const out = new Map<string, Reason>(), add = (label: string, why: string, util: number, el: string) => { why = why.replace(/, [US]\w*[+-]?$/, ''); const k = `${label}|${why}`, r = out.get(k); if (r) { r.n++; r.util = Math.max(r.util, util); r.elems.push(el); } else out.set(k, { label, why, util, n: 1, elems: [el] }); }, fell = collapsed(p.forces);
  for (const id of l.members) { const r = m.memberReports.get(id), pf = m.byId.get(id)?.profile ?? id; if (fell.has(id)) add(pf, 'קורס באנליזה', Infinity, id); else add(pf, r?.rows[0]?.name ?? '', r?.util ?? 0, id); }
  for (const id of l.joints) { const j = m.joints.get(id); if (!j) continue; const fail = j.report?.status === 'fail'; add(j.type?.name ?? 'מחבר', fail ? j.report!.governing ?? '' : 'מחוץ לתחום הקשיחות שהונח באנליזה', fail ? j.report!.maxUtil ?? 0 : 0, j.site.sec.id); }
  return [...out.values()].sort((a, b) => b.util - a.util);
}
export const weakFrame = (l: Left) => l.members.length + l.service > 0;

export async function finish(e: Env, o: Options): Promise<Outcome> {
  const max = o.runs ?? 10, members = new Map<string, Change>(), mine = new Map<string, ConnChoice | undefined>(), hopeless = new Set<string>(); let runs = 0, stuck = false, short: Suggestion[] = [];
  const end = (why = '', frame: string[] = []): Outcome => { const { p, m } = e.now(), left = leftOf(p, m); return { ok: !why && m.forces.state === 'complete' && !left.joints.length && !left.clash && !weakFrame(left), why, runs, members: [...members.values()].filter((c) => c.from !== c.to), joints: [...mine.keys()].filter((id) => m.joints.has(id)), frame, short, left }; };
  const halt = 'הופסק', moved = 'הפרויקט השתנה בזמן העבודה';
  const grow = (go: Suggestion[]) => {
    const { m } = e.now(); for (const x of go) members.set(x.id, { label: x.label, from: members.get(x.id)?.from ?? x.profile, to: x.to! });
    // פרט שחוזק לפי הפרופיל הקודם אינו מתאים לחדש. הוא חוזר למה שהיה, ויחוזק שוב לפי הכוחות החדשים
    const hit = new Set(go.flatMap((x) => x.members)), back = [...mine.keys()].filter((id) => { const s = m.joints.get(id)?.site; return s && [s.sec, s.sec2, s.main].some((q) => q && hit.has(q.id)); });
    return e.put((q) => applySizes({ ...q, joints: restore(q.joints, back, mine) }, go)).then((ok) => { if (ok) back.forEach((id) => mine.delete(id)); return ok; });
  };
  for (let step = 0; step < 60; step++) {
    if (e.stopped()) return end(halt);
    let { p, m } = e.now(); /** גם תוצאה חלקית מספיקה להגדלה: צירוף לא מושלם הוא לרוב שלד חלש מדי */ const fresh = () => m.forcesValid;
    // בלי אנליזה, חיזוק בלבד עובד גם מול עומסים שהוזנו ביד
    if (!fresh() && (o.members || p.forces)) {
      if (runs >= max) return end(`אחרי ${max} אנליזות עדיין יש שינויים`); e.say('analysis', ++runs, 'אנליזה'); const why = await e.run(); if (e.stopped()) return end(halt); ({ p, m } = e.now()); if (why || !fresh()) return end(why || m.forces.reasons.join('. ') || 'האנליזה לא הושלמה'); hopeless.clear(); stuck = false; short = [];
    }
    const left = leftOf(p, m);
    if (o.members && weakFrame(left) && !stuck) {
      e.say('members', runs, 'מתאים פרופילים'); const l = await e.sizes(); if (!l || e.stopped()) return end(halt); short = l.filter((x) => x.state === 'fail' && !x.to);
      // עמוד או קורה שאין להם פתרון בסדרה צריכים תמיכה או מרווח אחר. כל הגדלה או חיזוק לפני שזה נפתר רק מוסיפים פלדה
      const dead = l.filter((x) => x.state === 'fail' && !x.to && x.why !== DRIFT && x.members.some((id) => ['column', 'rafter'].includes(m.byId.get(id)?.role ?? ''))); if (dead.length) return end('', dead.map((x) => `${x.label} ${x.profile}`));
      const go = l.filter((x) => x.to);
      if (go.length) { if (!(await grow(go))) return end(moved); continue; }
      stuck = true;
    }
    // כוחות של תוצאה חלקית אינם סופיים, ולכן אין טעם לחזק לפיהם
    const ids = o.joints && m.forces.state !== 'partial' ? left.joints.filter((id) => !hopeless.has(id)) : [];
    // לקורה שהגוף שלה דק למחבר אין פרט שעומד. פרופיל כבד יותר פותר את שניהם
    if (!ids.length && o.joints && o.members && m.forces.state !== 'partial' && left.joints.length && runs < max) { e.say('joints', runs, 'מתאים קורות למחברים'); const l = await e.hosts(left.joints); if (!l || e.stopped()) return end(halt); if (l.length) { if (!(await grow(l))) return end(moved); hopeless.clear(); continue; } }
    if (!ids.length) return end(m.forces.state === 'partial' ? m.forces.reasons.join('. ') : '');
    e.say('joints', runs, `מחזק ${ids.length} מחברים`); const r = await e.joints(ids); if (!r || e.stopped()) return end(halt); ids.forEach((id) => { if (!r.joints[id]) hopeless.add(id); }); if (!Object.keys(r.joints).length) continue;
    const was = trouble(m), old = new Map(Object.keys(r.joints).map((id) => [id, p.joints[id]])); if (!(await e.put((q) => ({ ...q, joints: { ...q.joints, ...r.joints }, ...(r.details && Object.keys(r.details).length ? { details: { ...q.details, ...r.details } } : {}) })))) return end(moved);
    // כל פרט נבדק לבדו. שני פרטים שגדלו זה ליד זה עלולים להיפגש, ואז הם חוזרים למה שהיו
    const next = e.now().m, bad = [...trouble(next)].filter((id) => !was.has(id)), near = new Set(bad.flatMap((id) => touched(next, id))), ends = new Set(bad.flatMap((id) => culprit(next, id, [...old.keys()])));
    const undo = bad.length ? [...old.keys()].filter((id) => bad.includes(id) || ends.has(id)) : [], off = bad.length && !undo.length ? [...old.keys()].filter((id) => { const s = next.joints.get(id)?.site; return s && [s.sec.id, s.main?.id, s.sec2?.id].some((x) => x && near.has(x)); }) : undo;
    if (off.length) { if (!(await e.put((q) => ({ ...q, joints: restore(q.joints, off, old) })))) return end(moved); off.forEach((id) => hopeless.add(id)); }
    for (const [id, c] of old) if (!off.includes(id) && !mine.has(id)) mine.set(id, c);
  }
  return end('יותר מדי שינויים ברצף');
}
/** שני אלמנטים שנפגשו אחרי חיזוק: מבין המחברים שהשתנו, זה שקצה האלמנט שלו הקרוב ביותר לאלמנט השני */
export function culprit(m: Pick<Model, 'joints' | 'byId'>, key: string, ids: string[]): string[] {
  const [a, b] = key.split('|'); if (!a || !b) return [];
  const l = ids.flatMap((id) => { const s = m.joints.get(id)?.site; if (!s || (s.sec.id !== a && s.sec.id !== b)) return []; const o = m.byId.get(s.sec.id === a ? b : a); return o ? [{ id, d: away(endPoint(s.sec, s.end), o.start, o.end) }] : []; }).sort((x, y) => x.d - y.d); return l.slice(0, 1).map((x) => x.id);
}
function away(p: Vec3, a: Vec3, b: Vec3): number { const d = sub(b, a), k = Math.min(1, Math.max(0, dot(sub(p, a), d) / (dot(d, d) || 1))), v = sub(p, add(a, scale(d, k))); return Math.sqrt(dot(v, v)); }
function restore(j: Project['joints'], ids: string[], was: Map<string, ConnChoice | undefined>): Project['joints'] {
  const o = { ...j }; for (const id of ids) { const c = was.get(id); if (c) o[id] = c; else delete o[id]; } return o;
}
