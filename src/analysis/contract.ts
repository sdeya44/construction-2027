import { unspanned } from './spans';
import type { Design } from '../basis';
import type { ForceSet } from '../model/types';
import { hash53 } from '../core/hash';
import type { AnalysisModel, Built } from './model';

/*
 * החוזה בין המודל, העומסים, הצירופים והתוצאות.
 * מה שצריך להתקבל נקבע כאן מהקלט, לפני החישוב, ולעולם לא מתוך השורות שהגיעו.
 */
/** התפקיד לצורך צירוף מקומי. מוט תמיכה או קשירה שמחובר לפטת גג מקבל ממנה את הלחץ המקומי, ולכן נבדק איתה */
export function localRoles(M: Pick<AnalysisModel, 'elements'>): [string, string][] {
  const on = (r: string) => new Set(M.elements.filter((e) => e.role === r).flatMap((e) => [e.i, e.j])), roof = on('purlin'), wall = on('girt'); return M.elements.map((e) => [e.member, e.role === 'line' ? 'line' : e.role === 'hang' && (roof.has(e.i) || roof.has(e.j)) ? 'purlin' : e.role !== 'fly' ? e.role : roof.has(e.i) || roof.has(e.j) ? 'purlin' : wall.has(e.i) || wall.has(e.j) ? 'girt' : e.role]);
}
/** האם הצירוף המקומי נדרש לאלמנט מהתפקיד הזה. clad: פטות הגג והקיר, התלייה ומוטות התמיכה שנשענים עליהן */
export type Local = 'purlin' | 'clad' | 'line';
/** האם צירוף נדרש לאלמנט. line: מוטות שמחזיקים את האגף החופשי, שאינם נספרים בשלד */
/** tied: קווי הקשירה נספרים בשלד, ולכן הם מקבלים גם את צירופי השלד */
export const asked = (only: Local | undefined, role: string | undefined, tied = false) => (role === 'line' || only === 'line' ? role === only || (tied && !only) : !only || asksLocal(only, role));
export const asksLocal = (only: Local, role: string | undefined) => (only === 'purlin' ? role === 'purlin' : role === 'purlin' || role === 'girt' || role === 'hang');
export interface Combo { id: string; kind: 'uls' | 'sls'; factors: Record<string, number>; /** הלחץ המקומי בצירוף תקף לתפקיד הזה בלבד. תוצאות של אלמנטים אחרים אינן נמסרות */ only?: Local; /** הבסיסים בקשיחות המחושבת שלהם במקום פרק */ base?: true }
type Shape = AnalysisModel['shapes'][number];

/**
 * כל הצירופים הנדרשים, לפי העומסים וצורת הגג. null: אי אפשר לקבוע רשימה.
 * המנוע בונה את הצירופים בעצמו ומשווה לרשימה הזו. פער עוצר את ההרצה.
 */
export function plan(a: Design['actions'], f: Design['factors'], shapes: Shape[], noWind: string[], bases = false, lines = false, psi?: number): Combo[] | null {
  const G = f.Gsup, Q = f.Q, out: Combo[] = [], floor = psi !== undefined, live = [...(floor ? ['P'] : []), ...(a.live ? ['Q'] : []), ...(a.snow ? ['S'] : [])], with_ = (k: string): Record<string, number> => (!floor ? {} : { ...(k !== 'P' ? { P: Q * psi } : {}), ...(k !== 'S' && a.snow ? { S: Q * f.psiS } : {}) }), wind: string[] = [];
  if (a.wind) {
    if (!shapes.length || noWind.length || shapes.some((s) => !(s.slope >= 0 && s.slope <= (s.canopy ? 30 : 45)))) return null;
    // מספר מערכי הסימנים בגג: EN 1991-1-4 טבלאות 7.2 ו-7.4. נבדק מול הספרייה ב-engine/tests
    const closed = shapes.filter((s) => !s.canopy), open = shapes.filter((s) => s.canopy), nx = Math.max(...closed.map((s) => (s.slope < 5 ? 2 : 4))), ny = Math.max(...closed.map((s) => (s.slope < 5 ? 2 : 1)));
    // גג פתוח: n הוא מקדם הכוח cf, מטה ומעלה, ובדו-שיפועי גם צד אחד בלבד (איור 7.17). c הוא הלחץ המקומי cp,net, לפטות
    const nc = open.some((s) => s.canopy!.kind === 'duo') ? 6 : 2;
    for (const x of ['X', 'Y'] as const) for (const sg of ['+', '−']) {
      if (closed.length) for (let i = 1; i <= (x === 'X' ? nx : ny); i++) for (const c of ['p', 's']) wind.push(`W${x}${sg}${i}${c}`);
      if (open.length) wind.push(...Array.from({ length: nc }, (_, i) => `W${x}${sg}${i + 1}n`), `W${x}${sg}1c`, `W${x}${sg}2c`);
    }
  }
  // מבנה סגור: לחץ מקומי לפי השטח העמוס, EN 1991-1-4 7.2.1. אחרי כל המצבים האחרים, כדי ששמות הצירופים הקיימים לא ישתנו
  wind.push(...wind.filter((w) => /[ps]$/.test(w)).map((w) => `${w}l`));
  let n = 0; const still = (factors: Combo['factors']) => { n++; for (const d of ['X+', 'X−', 'Y+', 'Y−']) out.push({ id: `U${n}${d}`, kind: 'uls', factors }); }, part = (w: string): Pick<Combo, 'only'> => (w[0] !== 'W' ? {} : w.endsWith('c') ? { only: 'purlin' } : w.endsWith('l') ? { only: 'clad' } : {}), blow = (factors: Combo['factors'], w: string) => out.push({ id: `U${++n}`, kind: 'uls', factors, ...part(w) });
  if (!live.length && !wind.length) still({ G });
  for (const k of live) still({ G, [k]: Q, ...with_(k) });
  for (const w of wind) { blow({ G: f.Ginf, [w]: Q }, w); blow({ G, [w]: Q, ...(a.snow ? { S: Q * f.psiS } : {}), ...(floor ? { P: Q * psi } : {}) }, w); if (a.snow) blow({ G, S: Q, [w]: Q * f.psiW, ...(floor ? { P: Q * psi } : {}) }, w); if (floor) blow({ G, P: Q, [w]: Q * f.psiW, ...(a.snow ? { S: Q * f.psiS } : {}) }, w); }
  [...live, ...wind].forEach((k, i) => out.push({ id: `S${i + 1}`, kind: 'sls', factors: { G: 1, [k]: 1 }, ...part(k) }));
  // הבסיס בין פרק לקפיץ: כל צירוף של השלד נבדק בשני הקצוות. אחרי כל האחרים, כדי ששמות הצירופים לא ישתנו
  if (bases) out.push(...out.filter((c) => c.kind === 'uls' && !c.only).map((c): Combo => ({ ...c, id: c.id.replace(/^U\d+/, '$&r'), base: true })));
  if (lines) out.push(...out.filter((c) => c.kind === 'uls' && !c.only && !c.base).map((c): Combo => ({ ...c, id: c.id.replace(/^U\d+/, '$&k'), only: 'line' })));
  return out;
}

/** חתימת כל מה שנשלח לחישוב: גאומטריה, חתכים, שחרורים, רצועות העמסה, עומסים, מקדמים וצירופים. המפתחים לשקיעה הם מה שנמדד ולא קלט. */
export function inputKey({ spans: _, ...M }: Omit<AnalysisModel, 'inputKey'>): string {
  return `i1-${hash53(JSON.stringify(M, (_k, x: unknown) => (typeof x === 'number' ? Math.round(x * 1e9) / 1e9 : x)))}`;
}

/**
 * none: אין כוחות. invalid: רשומות שאינן שייכות למודל או פגומות. stale: חושב מקלט אחר.
 * partial: שייך לקלט הנוכחי אבל חסר, או שאי אפשר להוכיח שהוא מלא. מתאים לטיוטה בלבד. complete: כל קצה בכל צירוף.
 */
export type ForcesState = 'none' | 'invalid' | 'stale' | 'partial' | 'complete';
export interface ForcesStatus { state: ForcesState; reasons: string[]; rows: number; /** כמה רשומות נדרשות. null: לא ניתן לקבוע */ need: number | null; /** שקיעות: בכמה מפתחים חסרה מדידה, מתוך כמה. null: אין תוצאות בתוקף. אינו משפיע על תוקף הכוחות */ sag?: { lost: number; of: number } }

const NUM = ['N', 'Vy', 'Vz', 'Mx', 'My', 'Mz'] as const;
/** allowed: אילו אלמנטים נפגשים בכל צומת במודל הנוכחי */
export function matchForces(f: Omit<ForceSet, 'at'> | null, b: Pick<Built, 'model' | 'problems'>, allowed: Map<string, string[]>): ForcesStatus {
  if (!f) return { state: 'none', reasons: [], rows: 0, need: null };
  const M = b.model, ids = M.combos?.map((c) => c.id) ?? null, full = M.combos?.filter((c) => c.kind === 'uls') ?? null, uls = full?.map((c) => c.id) ?? null, only = new Map(full?.flatMap((c) => (c.only ? [[c.id, c.only] as const] : [])));
  /** הצירופים שנדרשים לאלמנט: צירוף של לחץ מקומי נדרש רק לתפקיד שלו */
  const tied = new Set(M.tied), roles = new Map(only.size ? localRoles(M) : []), asks = (c: string, member: string) => asked(only.get(c), roles.get(member), tied.has(member)), ulsOf = (member: string) => (only.size ? uls!.filter((c) => asks(c, member)) : uls!), need = uls && !b.problems.length ? M.ends.reduce((a, e) => a + ulsOf(e.member).length, 0) : null;
  let rows = 0; const end = (state: ForcesState, ...reasons: string[]): ForcesStatus => ({ state, reasons, rows, need });

  const seen = new Map<string, Set<string>>(), combos = new Set<string>(), lostJ = new Set<string>(), lostM = new Set<string>(), outside = new Set<string>(); let broken = 0, twice = 0;
  for (const [j, l] of Object.entries(f.joints)) {
    if (!Array.isArray(l)) { broken++; continue; }
    for (const e of l) {
      rows++; if (!e || typeof e.member !== 'string' || typeof e.combo !== 'string' || NUM.some((k) => !Number.isFinite(e[k]))) { broken++; continue; }
      const k = `${j}|${e.member}`, s = seen.get(k) ?? new Set<string>(); if (s.has(e.combo)) twice++; s.add(e.combo); seen.set(k, s); combos.add(e.combo); if (!asks(e.combo, e.member)) outside.add(`${e.member} ב-${e.combo}`);
      const ms = allowed.get(j); if (!ms) lostJ.add(j); else if (!ms.includes(e.member)) lostM.add(`${e.member} ב-${j}`);
    }
  }
  if (f.modelKey !== M.modelKey) return end('stale', 'הכוחות חושבו למודל אחר');
  if (f.loadsKey !== undefined && f.loadsKey !== M.loadsKey) return end('stale', 'הכוחות חושבו לעומסים אחרים');
  if (f.inputKey !== undefined && f.inputKey !== M.inputKey) return end('stale', 'הכוחות חושבו מנתוני חישוב אחרים');
  if (broken) return end('invalid', `${broken} רשומות כוח פגומות`);
  if (twice) return end('invalid', `${twice} רשומות כוח מופיעות פעמיים`);
  if (lostJ.size) return end('invalid', `הכוחות כוללים ${lostJ.size} צמתים שאינם במודל, למשל ${[...lostJ][0]}`);
  if (lostM.size) return end('invalid', `הכוחות כוללים ${lostM.size} אלמנטים שאינם בצומת שלהם, למשל ${[...lostM][0]}`);
  if (f.inputKey !== undefined && outside.size) return end('invalid', `כוחות של שלד בצירוף של לחץ מקומי: ${[...outside][0]}`);
  const strange = uls ? [...combos].filter((c) => !uls.includes(c)) : [];
  if (f.inputKey !== undefined && strange.length) return end('invalid', `צירופים שאינם נדרשים לעומסים האלה: ${strange.slice(0, 5).join(', ')}`);

  const why: string[] = [];
  if (f.inputKey === undefined) why.push('בקובץ אין חתימה של נתוני החישוב, ולכן אי אפשר לוודא שהוא שייך לעומסים הנוכחיים');
  if (!f.report) why.push('אין בקובץ דוח הרצה');
  else {
    const bad = f.report.combos.filter((c) => !c.ok).length; if (f.report.status !== 'ok' || bad) why.push(`${bad} מתוך ${f.report.combos.length} צירופים לא הושלמו. מה שנבדק כאן אינו כולל אותם`);
    if (ids) { const got = f.report.combos.map((c) => c.id), miss = ids.filter((c) => !got.includes(c)); if (miss.length || got.length !== ids.length) why.push(miss.length ? `בדוח ההרצה חסרים ${miss.length} מתוך ${ids.length} צירופים` : 'רשימת הצירופים בדוח ההרצה אינה הרשימה הנדרשת'); }
  }
  if (b.problems.length) why.push('למודל הנוכחי אי אפשר לקבוע אילו תוצאות נדרשות'); else if (!uls) why.push('אי אפשר לקבוע את רשימת הצירופים הנדרשת');
  else if (strange.length) why.push('הצירופים בקובץ אינם הצירופים של התוכנה');
  else {
    const noC = uls.filter((c) => !combos.has(c)).length, noE = M.ends.filter((e) => !seen.has(`${e.joint}|${e.member}`)), gaps = M.ends.reduce((a, e) => a + ulsOf(e.member).filter((c) => !seen.get(`${e.joint}|${e.member}`)?.has(c)).length, 0);
    if (noC) why.push(`חסרים ${noC} מתוך ${uls.length} צירופי הרס`);
    if (noE.length) why.push(`חסרים כוחות ל-${noE.length} מתוך ${M.ends.length} קצוות, ב-${new Set(noE.map((e) => e.joint)).size} מחברים`);
    const thin = M.track.filter((k) => !ulsOf(k).every((c) => !combos.has(c) || f.members?.[k]?.f[c])).length; if (thin) why.push(`חסרים כוחות לאורך ${thin} מתוך ${M.track.length} אלמנטים`);
    if (gaps && !noC && !noE.length) why.push(`חסרות ${gaps} רשומות כוח`);
  }
  const bare = unspanned(M).length;
  return { ...end(why.length ? 'partial' : 'complete', ...why), sag: { lost: M.spans.filter((x) => !f.defl?.[x.id]).length + bare, of: M.spans.length + bare } };
}
