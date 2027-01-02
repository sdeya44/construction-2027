import { valueOf } from '../basis';
import { allElems, type Model } from '../connect/engine';
import { collapsed } from '../connect/forces';
import type { Elem, Member, Project, StructObj } from '../model/types';
import { catalogNames, getProfile, massPerMeter, normalizeName, tryProfile, type Family } from '../profiles/library';
import { sec } from '../profiles/sec';
import { generatorOf } from '../structures';
import { withBasis } from './code';
import { memberReports } from './member/members';
import { purlinReports, twinsOf } from './member/purlins';
import { sagKind, sagOf } from './service';

/*
 * הצעת פרופילים. לכל פרמטר של מבנה, כמו "עמוד" או "פטת גג", נבדקים הפרופילים מאותה סדרה מהקל לכבד, עם הכוחות מהאנליזה האחרונה.
 * חתך אחר משנה את הקשיחות ולכן את הכוחות. לכן זו הצעה בלבד, והיא תקפה רק אחרי אנליזה נוספת.
 */
export interface Group { id: string; label: string; profile: string; /** איפה הפרופיל נקבע */ at: { obj: string; key: string } | { elems: string[] }; members: string[]; util: number; why: string; state: 'ok' | 'fail' | 'open' }
export interface Suggestion extends Group { to: string | null; toUtil: number; toState: Group['state']; /** שינוי במשקל כל הקבוצה, ק"ג */ kg: number; note: string; /** כשאין פרופיל שעומד: הניצול של הטוב ביותר שנוסה */ near?: number }
export const DRIFT = 'היסט ראש העמוד';
export const FELL = 'קריסה באנליזה';
const SAG = 'שקיעה';
const same = (a: string, b: string) => normalizeName(a) === normalizeName(b);

/** כל מקום שבו נקבע פרופיל, והאלמנטים שהוא קובע. האלמנטים נמצאים בבנייה חוזרת עם פרופיל אחר, ולא לפי שם */
export function groupsOf(p: Project, m: Model): Group[] {
  const base = new Map(allElems(p).map((e) => [e.id, e])), out: Group[] = [], used = new Set<string>(), size = (e: string) => (m.byId.has(e) ? [e] : []);
  const add = (id: string, label: string, profile: string, at: Group['at'], elems: string[]) => { const members = elems.flatMap(size); if (!members.length) return; elems.forEach((e) => used.add(e)); const s = stateOf(p, m, members); if (s) out.push({ id, label, profile, at, members, ...s }); };
  for (const o of p.objects) for (const d of generatorOf(o.gen).params) {
    if (d.kind !== 'profile' || (d.when && !d.when(o.params as never))) continue; const cur = String(o.params[d.key] ?? d.def), fam = tryProfile(cur)?.family, other = catalogNames().find((f) => f.family === fam)?.names.find((n) => !same(n, cur)); if (!other) continue;
    const now = allElems({ ...p, objects: [{ ...o, params: { ...o.params, [d.key]: other } } as StructObj], elements: [] }).filter((e) => { const b = base.get(e.id); return b && same(b.profile, cur) && same(e.profile, other); }).map((e) => e.id);
    add(`${o.id}.${d.key}`, p.objects.length > 1 ? `${d.label}, ${o.name}` : d.label, cur, { obj: o.id, key: d.key }, now);
  }
  const free = new Map<string, Elem[]>(); for (const e of p.elements) if (base.has(e.id) && !used.has(e.id)) { const k = `${e.role}|${normalizeName(e.profile)}`; free.set(k, [...(free.get(k) ?? []), e]); }
  const ROLE: Record<string, string> = { column: 'עמודים', beam: 'קורות', rafter: 'קורות גג', brace: 'אלכסונים', purlin: 'פטות גג', girt: 'פטות קיר' };
  for (const [k, l] of free) add(`el.${k}`, `${ROLE[l[0]!.role ?? ''] ?? 'אלמנטים'} שצוירו`, l[0]!.profile, { elems: l.map((e) => e.id) }, l.map((e) => e.id));
  return out;
}
export interface State { /** עומד בחוזק וביציבות, בלי קשר לשקיעה ולהיסט */ strong?: boolean; util: number; why: string; state: Group['state'] }
/** התוצאה החמורה של קבוצה: חוזק, יציבות, שקיעה והיסט */
function stateOf(p: Project, m: Model, members: string[]): State | null {
  const l = members.flatMap((id) => m.memberReports.get(id) ?? []); if (!l.length) return null;
  const w = l.reduce((a, r) => (rank(r.status, r.util) > rank(a.status, a.util) ? r : a)), s = serviceOf(p, m, members, 1, 1), top = l.reduce((a, r) => Math.max(a, r.util), 0);
  if (members.some((id) => collapsed(p.forces).has(id))) return { util: Math.max(top, 1.01), why: FELL, state: 'fail' };
  if (s.util > Math.max(1, top)) return { util: s.util, why: s.why, state: 'fail' };
  return { util: Math.max(top, s.util), why: s.util > top ? s.why : w.rows[0]?.name ?? '', state: l.some((r) => r.status === 'fail') || top > 1 ? 'fail' : l.some((r) => r.status === 'none') ? 'open' : 'ok' };
}
/** מצב כל אלמנט לבדו, כולל שקיעה, היסט וקריסה באנליזה: אותו מספר שמופיע בקבוצה שלו */
const alone = new WeakMap<Model, Map<string, State>>();
export function memberStates(p: Project, m: Model): Map<string, State> {
  let c = alone.get(m); if (!c) { c = new Map(); for (const id of m.memberReports.keys()) { const s = stateOf(p, m, [id]); if (s) c.set(id, s); } alone.set(m, c); } return c;
}
const rank = (s: string, u: number) => (s === 'fail' ? 1000 : 0) + u;
/** קורות הגג שמחוברות לכל עמוד. היסט המסגרת תלוי גם בהן: כשהעמוד גדל לבדו, החלק של הקורה נשאר */
const framed = new WeakMap<Model, Map<string, string[]>>();
function raftersOf(m: Model): Map<string, string[]> {
  let o = framed.get(m); if (!o) { o = new Map(); for (const j of m.joints.values()) if (j.family === 'beamColumn' && j.site.main && j.site.sec.role === 'rafter') o.set(j.site.main.id, [...(o.get(j.site.main.id) ?? []), j.site.sec.id]); framed.set(m, o); } return o;
}
/** שקיעה והיסט ביחס לגבול. ky, kz: פי כמה החתך הנבדק קשיח מהנוכחי */
export function serviceOf(p: Project, m: Model, members: string[], ky: number, kz: number): { util: number; why: string } {
  const lim = m.design.limits, mine = new Set(members); let util = 0, why = '';
  for (const s of Object.values(m.defl ?? {})) {
    const d = s.top ? ((s.top[0] / s.L) * Number(valueOf(p.basis, 'driftLimit') ?? lim.drift)) / ky : 0;
    // העמוד והקורה מוקשחים יחד באותו יחס, ולכן ההיסט קטן באותו יחס
    if (d > util && s.members.some((x) => mine.has(x) || raftersOf(m).get(x)?.some((r) => mine.has(r)))) { util = d; why = DRIFT; }
    if (!s.members.some((x) => mine.has(x))) continue; const k = sagKind(s), u = (Math.abs(sagOf(s, lim.part)[0]) / s.L) * lim[k] / (k === 'beam' ? ky : Math.min(ky, kz)); if (u > util) { util = u; why = SAG; }
  }
  return { util, why };
}
const LIMIT_H = 700;
/** הפרופיל הקל ביותר בסדרה שקשיח פי 1.8 בשני הצירים. אם אין, החזק שבה */
function firm(profile: string, l: string[]): string | null {
  const A = getProfile(profile).props, k = (n: string) => { const B = getProfile(n).props; return Math.min(B.Iy / A.Iy, B.Iz / A.Iz); }; return l.find((n) => k(n) >= 1.8) ?? l.filter((n) => k(n) > 1.05).sort((a, b) => k(b) - k(a))[0] ?? null;
}
/** פרופילים מאותה סדרה, מהקל לכבד */
export function series(profile: string): string[] {
  const f = tryProfile(profile)?.family as Family | undefined, l = catalogNames().find((x) => x.family === f)?.names ?? [], seen = new Set<string>();
  return [...new Set([...l, profile])].map((n) => ({ n, q: tryProfile(n) })).filter((x) => x.q && !seen.has(normalizeName(x.n)) && seen.add(normalizeName(x.n)) && (sec(x.n).h ?? 0) <= LIMIT_H).map((x) => ({ n: x.n, w: massPerMeter(x.q!, 7850) })).sort((a, b) => a.w - b.w).map((x) => x.n);
}
/** בודק חתך אחר בקבוצה, עם אותם כוחות */
export function tryOne(p: Project, m: Model, g: Group, to: string): State | null {
  const mine = new Set(g.members), swap = (q: Member): Member => (mine.has(q.id) ? { ...q, profile: to } : q), members = m.members.map(swap), byId = new Map(members.map((q) => [q.id, q])), f = p.forces!.members!, elems = m.elems;
  const joints = new Map([...m.joints].map(([k, j]) => { const s = j.site; return [k, [s.sec, s.main, s.sec2].some((x) => x && mine.has(x.id)) ? { ...j, site: { ...s, sec: byId.get(s.sec.id) ?? s.sec, ...(s.main ? { main: byId.get(s.main.id) ?? s.main } : {}), ...(s.sec2 ? { sec2: byId.get(s.sec2.id) ?? s.sec2 } : {}) } } : j]; })) as typeof m.joints;
  const thin = m.members.some((q) => mine.has(q.id) && (['hang', 'fly', 'purlin', 'girt'].includes(q.role ?? '') || sec(q.profile).cold)), own = new Map(elems.flatMap((e) => (e.buckling ? [[e.id, e.buckling] as const] : []))), D = m.design;
  const l = withBasis(p.basis, () => { const a = memberReports(members, joints, f, D.gamma, p.settings.steel, own), all = thin ? new Map([...a, ...purlinReports(members, joints, f, D, p.settings.steel, a, twinsOf(p.forces!.report?.combos))]) : a; return g.members.flatMap((id) => all.get(id) ?? []); }); if (!l.length) return null;
  const A = getProfile(g.profile).props, B = getProfile(to).props, s = serviceOf(p, m, g.members, B.Iy / A.Iy, B.Iz / A.Iz), top = l.reduce((a, r) => Math.max(a, r.util), 0), w = l.reduce((a, r) => (rank(r.status, r.util) > rank(a.status, a.util) ? r : a));
  return { strong: top <= 1 && l.every((r) => r.status === 'partial'), util: Math.max(top, s.util), why: s.util > top ? s.why : w.rows[0]?.name ?? '', state: l.some((r) => r.status === 'fail') || Math.max(top, s.util) > 1 ? 'fail' : l.some((r) => r.status === 'none') ? 'open' : 'ok' };
}
/** שקיעה והיסט נמדדים מול הגבול עצמו. הניצול הרצוי משאיר רזרבה בחוזק בלבד */
const within = (s: State, target: number) => s.state !== 'fail' && s.util <= (s.why === SAG || s.why === DRIFT ? 1 : target);
/** מחזיר הצעה לכל קבוצה, אחת אחת. target: הניצול המרבי הרצוי בחוזק. פרופיל שעומד אינו מוגדל. up: בסבב חוזר מותר רק להגדיל, אחרת שני פרופילים מתחלפים בלי סוף */
export function* suggest(p: Project, m: Model, target: number, up = false): Generator<Suggestion> {
  if (!m.forcesValid || !p.forces?.members) return;
  // כשחסרים צירופים, ייתכן שדווקא הם קובעים. לכן לא מקטינים שום פרופיל
  const short = !!p.forces.report?.combos.some((c) => !c.ok); up ||= short;
  for (const g of groupsOf(p, m)) {
    const len = m.members.filter((q) => g.members.includes(q.id)).reduce((a, q) => a + Math.hypot(q.end.x - q.start.x, q.end.y - q.start.y, q.end.z - q.start.z) * (q.twin ? 2 : 1) / 1000, 0), w = (n: string) => massPerMeter(getProfile(n), 7850), keep = (note: string): Suggestion => ({ ...g, to: null, toUtil: g.util, toState: g.state, kg: 0, note });
    if (up && g.state === 'ok') { yield keep(''); continue; }
    const A = getProfile(g.profile).props, all = series(g.profile), at = all.findIndex((n) => same(n, g.profile)); let best: Suggestion | null = null, far: Suggestion | null = null, near = g.util, tried = 0, open: Suggestion | null = null;
    for (const n of all.slice(up ? at + 1 : 0)) {
      // חתך חלש בהרבה גם בשטח וגם בכפיפה אינו מועמד, ולכן אינו מחושב
      const B = getProfile(n).props, need = Math.min(1, g.util / target) * 0.5; if (B.Wy < A.Wy * need && B.area < A.area * need) continue;
      // לצירוף שקרס אין כוחות, ולכן הבדיקה לבדה לא תדרוש חיזוק: הצעד הקטן ביותר הוא רבע בקשיחות, והאנליזה הבאה מכריעה
      if (g.why === FELL && Math.min(B.Iy / A.Iy, B.Iz / A.Iz) < 1.25) continue;
      if (g.state === 'ok' && all.indexOf(n) >= at) break; const v = serviceOf(p, m, g.members, B.Iy / A.Iy, B.Iz / A.Iz); if (v.util > 1) near = Math.min(near, v.util); if (v.util > 1 && !(g.why === DRIFT && v.why === DRIFT && up)) continue; // השקיעה נבדקת מיד, והחוזק הוא החלק הארוך
      if (++tried > 60) break; let s: State | null = null; try { s = tryOne(p, m, g, n); } catch { continue; } if (!s) continue; if (v.util <= 1) near = Math.min(near, s.util);
      // היסט: אם אין בסדרה עמוד קשיח מספיק, לוקחים את הקשיח ביותר, והקורה משלימה בסבב הבא
      if (v.util > 1) { if (s.strong && B.Iy > (far ? getProfile(far.to!).props.Iy : A.Iy)) far = { ...g, to: n, toUtil: v.util, toState: 'open', kg: Math.round((w(n) - w(g.profile)) * len), note: 'הקשיח ביותר בסדרה. ההיסט תלוי גם בשאר המסגרת' }; continue; }
      const x: Suggestion = { ...g, to: n, toUtil: s.util, toState: s.state, kg: Math.round((w(n) - w(g.profile)) * len), note: s.why };
      if (s.state === 'ok' && within(s, target)) { best = x; break; } if (s.state === 'open' && within(s, target) && !open) open = x;
    }
    if (best && same(best.to!, g.profile)) yield keep('');
    else if (best) yield best;
    else if (far) yield far;
    // קרוב לקריסה הכוחות מוגברים מאוד, ולפיהם שום פרופיל לא עומד. הצעד הראשון הוא חיזוק של הקשיחות, והאנליזה הבאה נותנת כוחות אמיתיים
    else if (g.why === FELL && firm(g.profile, all.slice(at + 1))) { const to = firm(g.profile, all.slice(at + 1))!; yield { ...g, to, toUtil: 1, toState: 'open', kg: Math.round((w(to) - w(g.profile)) * len), note: 'צעד ראשון. האנליזה הבאה תקבע אם הוא מספיק' }; }
    else if (g.state === 'ok') yield keep('');
    else yield { ...keep(open ? `אין בסדרה ${tryProfile(g.profile)!.family} פרופיל שמגיע למסקנה. חסרה בדיקה, או נתון של הפח` : `אין בסדרה ${tryProfile(g.profile)!.family} פרופיל שעומד. כדאי לשנות מרווח, תמיכה או סוג פרופיל`), near };
  }
}
/** שגיאות גאומטריה והחלפה לפרט פרקי, לפי צומת. התנגשות בין שני אלמנטים שאין ביניהם צומת: שני המזהים עם קו מפריד */
export const trouble = (m: Model) => new Set(m.issues.filter((i) => i.severity === 'error' && i.jointId && ['FIXITY', 'CLASH', 'JOINT', 'HOLE', 'EDGE'].includes(i.code)).map((i) => i.jointId!).concat(m.issues.filter((i) => i.code === 'CLASH' && i.elementId && i.relatedIds?.[0]).map((i) => [i.elementId!, i.relatedIds![0]!].sort().join('|')), [...m.joints.values()].filter((j) => j.error || j.problems.length).map((j) => j.id)));
/** האלמנטים שבעיה נוגעת בהם */
export const touched = (m: Model, key: string): string[] => { const s = m.joints.get(key)?.site; return s ? [s.sec.id, s.main?.id, s.sec2?.id].filter((x): x is string => !!x) : key.split('|').length === 2 ? key.split('|') : []; };
/** בעיות חדשות שהצעה גרמה להן. בהתנגשות בין אלמנטים ללא צומת מוותר האלמנט המשני. עמוד או קורת גג אינם נפסלים בגללה, וההתנגשות נשארת בדיווח */
function news(q: Model, was: Set<string>, now: Suggestion[]): { bad: string[]; hit: Set<string | undefined> } {
  const light = (id: string) => !['column', 'rafter'].includes(q.byId.get(id)?.role ?? ''), of = (k: string) => (q.joints.has(k) ? touched(q, k) : touched(q, k).filter(light)), on = new Set(now.filter((x) => x.to).flatMap((x) => x.members)), bad = [...trouble(q)].filter((k) => !was.has(k) && (q.joints.has(k) || of(k).some((id) => on.has(id))));
  return { bad, hit: new Set(bad.flatMap(of)) };
}
/** מוודא שהמחברים נבנים עם הפרופילים המוצעים. קבוצה שפוגעת בצומת עולה לפרופיל הבא, עד לזה שקיים היום */
export function fit(p: Project, m: Model, l: Suggestion[], build: (q: Project) => Model): Suggestion[] {
  const was = trouble(m); let now = l;
  for (let k = 0; k < 8 && now.some((x) => x.to); k++) {
    const q = build({ ...applySizes(p, now), forces: null }), { bad, hit } = news(q, was, now); if (!bad.length) return now;
    const step = now.map((x): Suggestion => {
      if (!x.to || !x.members.some((i) => hit.has(i))) return x; const all = series(x.profile), at = all.findIndex((n) => same(n, x.profile)), i = all.findIndex((n) => same(n, x.to!)); let s: State | null = null, to = '';
      for (const n of all.slice(i + 1, i < at ? at : undefined)) { try { s = tryOne(p, m, x, n); } catch { s = null; } if (s?.state === 'ok' && s.util <= 1) { to = n; break; } s = null; }
      const w = (n: string) => massPerMeter(getProfile(n), 7850); return s ? { ...x, to, toUtil: s.util, toState: s.state, kg: Math.round((x.kg * (w(to) - w(x.profile))) / (w(x.to) - w(x.profile))), note: 'הוגדל כדי שהמחבר ייכנס' } : { ...x, to: null, toUtil: x.util, toState: x.state, kg: 0, note: x.state === 'ok' ? 'פרופיל קל יותר אינו מתאים למחברים' : 'הפרופיל שעומד בחוזק אינו מתאים למחברים' };
    });
    if (JSON.stringify(step) === JSON.stringify(now)) break; now = step;
  }
  // מוותרים רק על ההצעות שנוגעות בצומת הבעייתי. הצעה אחת שאינה מתאימה אינה מבטלת את השאר
  while (now.some((x) => x.to)) {
    const q = build({ ...applySizes(p, now), forces: null }), { bad, hit } = news(q, was, now); if (!bad.length) break;
    const near = now.some((x) => x.to && x.members.some((i) => hit.has(i)));
    now = now.map((x) => (x.to && (!near || x.members.some((i) => hit.has(i))) ? { ...x, to: null, toUtil: x.util, toState: x.state, kg: 0, note: 'ההצעה פוגעת במחברים' } : x));
  }
  return now;
}
/** מחיל הצעות על הפרויקט */
export function applySizes(p: Project, l: Suggestion[]): Project {
  const go = l.filter((x) => x.to), objs = new Map<string, Record<string, string>>(), els = new Map<string, string>();
  for (const x of go) if ('obj' in x.at) objs.set(x.at.obj, { ...objs.get(x.at.obj), [x.at.key]: x.to! }); else for (const id of x.at.elems) els.set(id, x.to!);
  return { ...p, objects: p.objects.map((o) => (objs.has(o.id) ? { ...o, params: { ...o.params, ...objs.get(o.id)! } } : o)), elements: p.elements.map((e) => (els.has(e.id) ? { ...e, profile: els.get(e.id)! } : e)) };
}
