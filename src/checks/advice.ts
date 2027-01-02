import { itemOf, resolve, setValue, valueOf } from '../basis';
import { strengthenMany } from '../connect/design';
import { allElems, derive, type Model } from '../connect/engine';
import { suggestPad, suggestPile } from '../connect/foot';
import type { Elem, Project, StructObj } from '../model/types';
import { generatorOf } from '../structures';
import { adviceOf, weakJoints, type Outcome } from './finish';
import { otherSeries } from './family';
import { applySizes, trouble, type Suggestion } from './sizing';

/*
 * שינויים שפותרים את מה שנשאר אחרי ההשלמה, אבל משנים את המבנה או את היסוד: תמיכות, מרווח פטות, ומידות ראש הכלונס והכלונס.
 * לכן הם מוצעים בלבד. אחרי אישור ההשלמה רצה שוב, והאנליזה מכריעה.
 */
export interface Plan { id: string; title: string; why: string; rows: { label: string; from: string; to: string }[]; /** חלופה להצעה אחרת, או שינוי שפוגע בתמיכות. אינה מסומנת מראש */ alt?: boolean; /** הקבוצות שההצעה מטפלת בהן */ groups?: string[]; apply(p: Project, at: string, by: string): Project }

/** המרווח הגדול בפועל בין פטות שכנות, מ"מ. המבנה מחלק את השיפוע לחלקים שווים, ולכן הוא קטן מהמרווח שנקבע */
export function gapOf(p: Project, o: StructObj, role: 'purlin' | 'girt'): number {
  const k = Math.round, l = allElems({ ...p, objects: [{ ...o, origin: { x: 0, y: 0, z: 0 }, rot: 0 }], elements: [], overrides: {}, splices: {} }).filter((e) => e.role === role), by = new Map<string, number[]>();
  // פטת גג: אותו מרווח מסגרות, לפי המקום לרוחב. פטת קיר: אותו קטע קיר, לפי הגובה
  const put = (e: Elem) => { const key = role === 'purlin' ? `${k(e.a.y)}|${k(e.b.y)}` : [e.a.x, e.a.y, e.b.x, e.b.y].map(k).join('|'); by.set(key, [...(by.get(key) ?? []), role === 'purlin' ? (e.a.x + e.b.x) / 2 : (e.a.z + e.b.z) / 2]); }; l.forEach(put);
  return Math.max(0, ...[...by.values()].flatMap((v) => v.sort((a, b) => a - b).slice(1).map((x, i) => x - v[i]!)));
}
const ROLES: Record<string, { step: string; role: 'purlin' | 'girt' }> = { purlin: { step: 'purlinStep', role: 'purlin' }, girt: { step: 'girtStep', role: 'girt' } };
const SHEET_MAX = 1, /** צפוף מזה אינו מעשי. בסריקה גם 400 מ"מ לא פתר: הכוח בקו הקשירה מצטבר מכל הפטות */ GAP_MIN = 800;
/** עובי הפח שבו החיפוי עדיין מחזיק את הפטות כשהמרווח קטן פי k. S יחסי למרווח ול-t בחזקת 1.5 (EN 1993-1-3, 10.1b). null: בקפיצות של 0.1 מ"מ. אין עובי כזה עד 1 מ"מ, או שהקשיחות נמסרה ביד */
export function sheetFor(m: Pick<Model, 'memberReports' | 'byId'>, role: string, k: number, s: { t: number; zinc: number }): number | null {
  const l = [...m.memberReports.values()].filter((r) => r.sheet && m.byId.get(r.id)?.role === role).map((r) => r.sheet!), over = Math.max(0, ...l.map((x) => (1.02 * x.need) / (x.S * k))); if (over <= 1) return s.t; if (l.some((x) => x.own)) return null;
  const t = Math.ceil((s.zinc + (s.t - s.zinc) * over ** (2 / 3)) * 10 - 1e-9) / 10; return t <= SHEET_MAX ? t : null;
}
/** מרווח קטן יותר לפטות שאין להן פרופיל בסדרה. העומס על פטה יחסי למרווח, והאנליזה הבאה בודקת */
export function spacing(p: Project, m: Model, short: Suggestion[]): Plan | null {
  const groups: string[] = [], rows: Plan['rows'] = [], set: { obj: string; key: string; to: number }[] = [], sheet = resolve(p.basis).thin.sheet, t0 = sheet.t, was = trouble(m); let q = p, t1 = t0;
  for (const g of short) {
    if (!('obj' in g.at)) continue; const at = g.at, r = ROLES[at.key], o = q.objects.find((x) => x.id === at.obj); if (!r || !o) continue;
    const d = generatorOf(o.gen).params.find((x) => x.key === r.step); if (!d) continue; const now = Number(o.params[r.step] ?? d.def), gap = gapOf(q, o, r.role), over = Math.min(2, Math.max(1.02, Number.isFinite(g.near ?? g.util) ? g.near ?? g.util : 2)), want = (gap * 0.95) / over; if (!gap) continue;
    for (let s = Math.ceil(now / 50) * 50 - 50, tries = 0; s >= Math.max(d.min ?? 0, GAP_MIN) && tries < 4; s -= 50) {
      const no = { ...o, params: { ...o.params, [r.step]: s } }; if (gapOf(q, no, r.role) > want) continue; tries++;
      const t = { ...q, objects: q.objects.map((x) => (x.id === o.id ? no : x)), forces: null }; if ([...trouble(derive(t))].some((id) => !was.has(id))) continue;
      // החיפוי מחזיק את הפטה לצד רק אם יש לה מספיק קשיחות גזירה, והיא יחסית למרווח. מרווח קטן בלי זה מחליף כשל בחוסר מסקנה
      const thick = sheetFor(m, r.role, gapOf(q, no, r.role) / gap, sheet); if (thick === null) break; t1 = Math.max(t1, thick);
      q = t; set.push({ obj: o.id, key: r.step, to: s }); groups.push(g.id); rows.push({ label: p.objects.length > 1 ? `${d.label}, ${o.name}` : d.label, from: `${now}`, to: `${s}` }); break;
    }
  }
  if (t1 > t0) rows.push({ label: itemOf('sheetT')!.label, from: `${t0}`, to: `${t1}` });
  return set.length ? { id: 'spacing', groups, title: 'מרווח פטות קטן יותר', why: `אין בסדרה פרופיל שעומד במרווח הנוכחי. ההצעה לפי היחס בין העומס למרווח, והאנליזה הבאה תבדוק אותה.${t1 > t0 ? ' כשהפטות צפופות, כל אחת מקבלת פחות קשיחות מהחיפוי. לכן נדרש גם פח עבה יותר, ומשקלו אינו מתעדכן לבד בעומסים.' : ''}`, rows, apply: (x, at, by) => ({ ...x, basis: t1 > t0 ? setValue(x.basis, 'sheetT', t1, 'הצעת השלמת התכן, לאישור המתכנן', by, at) : x.basis, objects: x.objects.map((o) => ({ ...o, params: { ...o.params, ...Object.fromEntries(set.filter((s) => s.obj === o.id).map((s) => [s.key, s.to])) } })) }) } : null;
}

/** הראש והכלונס, או היסוד הבודד, הקטנים ביותר שבהם נמצא פרט שעומד לכל הבסיסים שנכשלו */
export function* footing(p: Project, m: Model): Generator<number, Plan | null> {
  const weak = new Set(weakJoints(m)), ids = [...m.joints.values()].filter((j) => j.family === 'base' && weak.has(j.id) && !j.params.fL && !j.params.fW && !j.params.fH).map((j) => j.id).sort((a, b) => (m.joints.get(b)!.report?.maxUtil ?? 0) - (m.joints.get(a)!.report?.maxUtil ?? 0)); if (!ids.length || !m.forcesValid) return null;
  const num = (b: Project['basis'], id: string) => Number(valueOf(b, id)), b0 = p.basis, L = num(b0, 'footL'), W = num(b0, 'footW'), H = num(b0, 'footH'), pile = valueOf(b0, 'footKind') === 'pile'; if (!(L && W && H)) return null;
  const with_ = (b: Project['basis'], v: Record<string, number>, src = 'הצעה', by = '', at = '') => Object.entries(v).reduce((a, [id, x]) => (num(a, id) === x ? a : setValue(a, id, x, src, by, at)), b), top = pile ? 0 : suggestPad(p, m)?.L ?? 0;
  const sizes: { L: number; W: number; H: number }[] = []; for (const h of [0, 200, 400]) for (let k = 0; k <= 10; k++) { const grow = (v: number) => Math.max(top, Math.min(pile ? 2000 : 5000, v + k * 100)); sizes.push({ L: grow(L), W: grow(W), H: H + h }); }
  sizes.sort((a, b) => a.L * a.W * a.H - b.L * b.W * b.H); let n = 0; const seen = new Set<string>();
  for (const s of sizes) {
    const key = `${s.L}/${s.W}/${s.H}`; if (seen.has(key)) continue; seen.add(key); yield n++;
    let v: Record<string, number> = { footL: s.L, footW: s.W, footH: s.H }; const q0 = { ...p, basis: with_(b0, v) };
    if (pile) { const x = suggestPile(q0, m); if (!x) continue; v = { ...v, pileD: x.D, pileL: Math.max(x.L, num(b0, 'pileL')), pileN: x.n }; } const q = { ...p, basis: with_(b0, v) };
    // קודם העמוס ביותר, ורק אם הוא עומד את כולם
    const one = strengthenMany(q, m, ids.slice(0, 1)); let r = one.next(); while (!r.done) r = one.next(); if (!r.value[ids[0]!]) continue;
    const all = strengthenMany(q, m, ids.slice(1)); let a = all.next(); while (!a.done) { yield n; a = all.next(); } if (!ids.slice(1).every((id) => (a.value as Record<string, unknown>)[id])) continue;
    const to = Object.entries(v).filter(([id, x]) => x !== num(b0, id)); if (!to.length) return null;
    return { id: 'foot', title: pile ? 'ראש כלונס וכלונס גדולים יותר' : 'יסוד גדול יותר', why: 'בבסיסים שנכשלו הבטון קובע, ולא הפלדה. המידות הן לטרום-תכן, ולפי ערכי הקרקע שבהגדרות.', rows: to.map(([id, x]) => ({ label: itemOf(id)!.label, from: `${num(b0, id)}`, to: `${x}` })), apply: (x, at, by) => ({ ...x, basis: with_(x.basis, Object.fromEntries(to), 'הצעת השלמת התכן, לאישור המתכנן', by, at) }) };
  }
  return null;
}
/** אלכסוני קשירה שצריכים שני ברגים, והזוויתן הארוך יותר פוגע בקורה: ההרחקה הקטנה ביותר שבה כולם נבנים */
export function* tips(p: Project, m: Model): Generator<number, Plan | null> {
  const weak = weakJoints(m).filter((id) => m.joints.get(id)?.type?.key === 'hangBolt'), was = trouble(m), rows: Plan['rows'] = [], set = new Map<string, number>(); if (!weak.length || !m.forcesValid) return null;
  const g = strengthenMany(p, m, weak); let r = g.next(), n = 0; while (!r.done) { yield n++; r = g.next(); } const got = r.value as Project['joints'];
  for (const o of p.objects) {
    const d = generatorOf(o.gen).params.find((x) => x.key === 'hangTip'), ids = weak.filter((id) => got[id] && m.joints.get(id)!.site.sec.id.startsWith(`${o.id}/`)); if (!d || !ids.length) continue; const now = Number(o.params.hangTip ?? d.def);
    for (let s = now + 10; s <= d.max!; s += 10) {
      yield n++; const q = derive({ ...p, forces: null, joints: { ...p.joints, ...Object.fromEntries(ids.map((id) => [id, got[id]!])) }, objects: p.objects.map((x) => (x.id === o.id ? { ...x, params: { ...x.params, hangTip: s } } : x)) });
      if ([...trouble(q)].some((id) => !was.has(id))) continue; set.set(o.id, s); rows.push({ label: p.objects.length > 1 ? `${d.label}, ${o.name}` : d.label, from: `${now}`, to: `${s}` }); break;
    }
  }
  return set.size ? { id: 'tip', title: 'הרחקת אלכסוני הקשירה מהקורה', why: 'באלכסונים העמוסים נדרשים שני ברגים, והזוויתן הארוך יותר פוגע בקורה או בזוויתן שלידו.', rows, apply: (x) => ({ ...x, objects: x.objects.map((o) => (set.has(o.id) ? { ...o, params: { ...o.params, hangTip: set.get(o.id)! } } : o)) }) } : null;
}
const FRAME = ['column', 'rafter'];
/** פרופיל מסדרה אחרת, לקבוצות שאין להן פרופיל בסדרה שלהן. covered: קבוצות שיש להן גם הצעת מרווח */
export function* families(p: Project, m: Model, short: Suggestion[], covered: (g: Suggestion) => boolean): Generator<number, Plan[]> {
  const out: Plan[] = [];
  for (const g of short) {
    const x = yield* otherSeries(p, m, g); if (!x) continue;
    out.push({ id: `series.${g.id}`, title: `סדרת פרופילים אחרת: ${g.label}`, why: `אין בסדרה הנוכחית פרופיל שעומד. זה הקל ביותר שעומד בסדרות האחרות, ${Math.round(x.toUtil * 100)}% לפי הכוחות האחרונים, והאנליזה הבאה תבדוק אותו.${x.lost ? ' מוט התמיכה לאגף מתחבר רק לפטה מסוג C או Z, ולכן התמיכות מתבטלות, וקורת הגג עלולה להיכשל בלעדיהן.' : ''}${covered(g) ? ' זו חלופה למרווח הקטן יותר.' : ''}`, alt: covered(g) || x.lost > 0,
      rows: [{ label: g.label, from: g.profile, to: x.to! }, ...(x.lost ? [{ label: 'תמיכות לאגף שמתבטלות', from: '0', to: `${x.lost}` }] : [])], apply: (q) => applySizes(q, [x]) });
  }
  return out;
}
/** כל ההצעות למצב שבו ההשלמה נעצרה. בלי תמיכות אין טעם בהצעות האחרות: הכוחות ישתנו */
/** הפרויקט שממנו ממשיכים אחרי אישור. תמיכות: מהפרופילים שלפני ההשלמה. מרווח או סדרה אחרת: האלמנטים מתחלפים, ולכן המחברים שחוזקו חוזרים למה שהיו ויחוזקו שוב */
export function accept(l: Plan[], before: Project, now: Project, at: string, by: string): Project {
  const from = l.some((x) => x.id.startsWith('stay')) ? before : l.some((x) => x.id === 'spacing' || x.id.startsWith('series')) ? { ...now, joints: before.joints, details: before.details } : now; return l.reduce((p, x) => x.apply(p, at, by), from);
}
export function* plans(p: Project, m: Model, r: Outcome): Generator<number, Plan[]> {
  const stay = adviceOf(p, r.left); if (stay.length) return stay.map((a) => ({ id: `stay.${a.obj}`, title: 'החזרת תמיכות שבוטלו', why: 'בלעדיהן ייתכן שאין פרופיל שעומד.', rows: a.labels.map((label) => ({ label, from: 'ללא', to: 'כן' })), apply: (x) => ({ ...x, objects: x.objects.map((o) => (o.id === a.obj ? { ...o, params: { ...o.params, ...a.set } } : o)) }) }));
  if (r.why) return []; /** בלי עמוד או קורה שעומדים, הכוחות בכל השאר עוד ישתנו */ const isFrame = (g: Suggestion) => g.members.some((id) => FRAME.includes(m.byId.get(id)?.role ?? '')); if (r.frame.length) return yield* families(p, m, r.short.filter(isFrame), () => false); const out: Plan[] = [], s = r.short.length ? spacing(p, m, r.short) : null; if (s) out.push(s); yield 0; out.push(...(yield* families(p, m, r.short, (g) => 'obj' in g.at && !!s?.groups?.includes(g.id)))); const f = yield* footing(p, m); if (f) out.push(f); const t = yield* tips(p, m); if (t) out.push(t); return out;
}
