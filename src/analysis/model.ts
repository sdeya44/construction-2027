import { floorStrips } from './floors';
import {transverse,parseLayout} from '../structures/shed-layout'
import { add, dot, len, scale, sub, type Vec3 } from '../core/vec';
import type { JointState } from '../connect/engine';
import { faceJoint, P } from '../connect/conntype';
import { chordEnd, loadsKey, webEnd } from '../connect/forces';
import { FAMILY_NAME } from '../connect/registry';
import { localFrame } from '../geometry/frame';
import { floorBasis, resolve, type Design } from '../basis';
import type { Member, Project } from '../model/types';
import { designProps } from '../profiles/design';
import { sec } from '../profiles/sec';
import { Reader } from '../structures/kit';
import { inputKey, plan, type Combo } from './contract';
import { spansOf, type Span } from './spans';
import { compound } from '../checks/member/haunch';
import { ieff, pairOf } from '../checks/member/builtup';
import { shapeOf } from '../checks/member/lib';
import { idleBars, straightBars } from '../checks/member/lines';
import { staysOf, type Seat, type Stay } from './stays';
import { pieces } from '../structures/cover';
import { enclosure, type FreeWall, type Openings } from './openings';
import { generatorOf, type Surface } from '../structures';

/*
 * מודל חישובי ניטרלי. נגזר מהמודל הפיזי בכל הרצה ואינו נשמר, ולכן אינו יכול להתיישן.
 * אינו מכיר אף מנוע. מה שאי אפשר לייצג נרשם כבעיה ועוצר את ההרצה.
 */
export type Axis = [number, number, number];
export interface AnalysisModel {
  format: 'k27-model/5';
  units: { length: 'mm'; force: 'N' };
  modelKey: string;
  loadsKey: string;
  /** חתימת כל נתוני החישוב. חוזרת עם התוצאות. */ inputKey: string;
  /** הצירופים שחייבים להתקבל. null: אי אפשר לקבוע. */ combos: Combo[] | null;
  actions: Design['actions'];
  /** המקדמים מבסיס התכן. המנוע אינו מכיל מקדם משלו. */ factors: Design['factors'];
  /** קווי הקשירה של פטות הגג, כשהמתכנן החליט לספור אותם בשלד. בקיר לא: שם הם יוצרים עם הפטות מסבך שמעמיס על התושבות */ tied?: string[];
  nodes: Record<string, Axis>;
  sections: Record<string, { A: number; Iy: number; Iz: number; It: number }>;
  /** web: כיוון גובה החתך. rel: מומנטים משוחררים בכל קצה. kind: truss נושא כוח צירי בלבד, tie רק מתיחה. */
  elements: { id: string; member: string; role: string; profile: string; i: string; j: string; x0: number; x1: number; web: Axis; relI: string; relJ: string; kind: 'frame' | 'truss' | 'tie' }[];
  /** קשר קשיח בין צירים שאינם נפגשים */
  links: { id: string; i: string; j: string; web: Axis; relJ: string; joint: string }[];
  supports: { node: string; joint: string; fix: [number, number, number, number, number, number] }[];
  /** קפיץ בבסיס, לצירופים שבהם הבסיס אינו פרק. profile: החתך של הקטע הקצר שלידו */ bases: { joint: string; node: string; element: string; at: 'i' | 'j'; profile: string }[];
  /** איפה קוראים את הכוחות של כל מחבר. element ריק: האלמנט רציף מעל הסמך, והכוח נקרא מהקשר. */
  ends: { joint: string; member: string; element?: string; at: 'i' | 'j'; link?: string }[];
  /** האלמנטים שלאורכם נדרשים כוחות פנימיים, לתכן האלמנט */ track: string[];
  /** המפתחים שבהם נמדדת שקיעה בצירופי השירות */ spans: Span[];
  /** האגפים הלחוצים שהפטות מייצבות, 5.3.3 */ stays: Stay[];
  /** זיז קצר מעבר לסמך: העומס שלו עובר לצומת */
  stubs: { member: string; node: string; length: number }[];
  /** רצועת העמסה לכל רכיב. n: ניצב החוצה. loc: מערכת המבנה, לחלוקה לאזורי רוח. */
  areas: { surface: string; side: string; kind: 'roof' | 'wall' | 'floor'; /** רצפה בלבד, kN/m²: קבוע ושימושי */ g?: number; q?: number; element: string; object: string; n: Axis; width: number; from: Axis; to: Axis }[];
  /** צורות שיש להן אזורי רוח בתקן */
  shapes: { object: string; shape: 'gable'; span: number; length: number; ridge: number; eave: number; slope: number; ax: Axis; ay: Axis; /** פתחים שקובעים את הלחץ הפנימי, 7.2.9 */ open?: Openings; /** חיכוך הרוח במבנה סגור, רק כשהתקן דורש אותו */ cfr?: number; /** גג פתוח, 7.3 */ canopy?: Canopy }[];
  noWind: string[];
  /** מקדם הצירוף של העומס השימושי ברצפות. קיים רק כשיש רצפות */ floors?: { psi: number };
  /** ax, ay: צירי המבנה שהעמוד שייך לו. סטיית העמודים פועלת בכיווני המבנה ולא בצירי העולם. */
  columns: { member: string; top: string; bottom: string; height: number; ax: Axis; ay: Axis }[];
}
/** plan: תחום הגג במערכת המבנה, x0 y0 x1 y1. bare: רכיבי שלד חשופים, גובה ורוחב החתך */
export interface Canopy { kind: 'duo' | 'mono'; plan: [number, number, number, number]; phi: number; cfr: number; cfm: number; walls: FreeWall[]; bare: { element: string; h: number; b: number }[] }
/** מה עוצר את האנליזה, ועל מה זה יושב, כדי שהממשק יוכל להציע תיקון. text הוא אחד מ-problems */
export interface Stop { kind: 'joint' | 'fixity' | 'clad'; ids: string[]; text: string }
export interface Built { model: AnalysisModel; problems: string[]; stops: Stop[]; notes: string[] }

const v3 = (q: Vec3): Axis => [q.x, q.y, q.z];
/** האם חיכוך הרוח נדרש במבנה סגור: EN 1991-1-4 5.3(4), השטח המקביל לרוח גדול מפי 4 מהניצב, ו-7.5(3), יש שטח מעבר ל-2b או 4h. אותו תנאי נמצא ב-dragged שב-engine/loads.py */
export function rubs(s: { span: number; length: number; eave: number; ridge: number; slope: number }): boolean {
  const sides = 2 * s.length * s.eave, gables = s.span * (s.eave + s.ridge), roof = (s.length * s.span) / Math.cos((s.slope * Math.PI) / 180), on = (par: number, perp: number, b: number, d: number) => par > 4 * perp && Math.min(2 * b, 4 * s.ridge) < d;
  return on(gables + roof, sides, s.length, s.span) || on(sides + roof, gables, s.span, s.length);
}
/** זיז ארוך יותר אינו "קצר", ולא מוזנח המומנט שלו */
const STUB = 400;

interface Line { e: string; girt: boolean; a: Vec3; b: Vec3 }
/**
 * חלוקת לחץ הקיר בין מה שתומך בחיפוי: פטות הקיר, ובקצה העליון קורת הקשר או קורת הגג.
 * הנחה: הלוחות אנכיים ופשוטים בין תמיכות, ולכן כל תמיכה מקבלת חצי מהמרחק לזו שמעליה ולזו שמתחתיה. חצי הרצועה התחתונה יורד ליסוד.
 * k: הפער בין השטח כולו לבין מה שחולק. נובע מהקיר שבולט מעבר לציר העמוד הפינתי, ומוחזר לרצועות כדי שלא ייעלם עומס.
 */
function wallStrips(s: Surface, lines: Line[]): { strips: (Line & { width: number })[]; k: number; /** חלק השטח שאין מתחתיו תמיכה, מעבר לבליטות */ lost: number; /** כמה הקיר בולט מעבר לתמיכות, מ"מ */ past: number } {
  const P = s.q, O = P[0]!, X = ((w: Vec3) => scale(w, 1 / len(w)))(sub(P[1]!, O)), uv = (q: Vec3): [number, number] => { const d = sub(q, O); return [dot(d, X), d.z]; }, poly = P.map(uv), us = poly.map((q) => q[0]), u0 = Math.min(...us), u1 = Math.max(...us);
  /** תחתית וראש הקיר בקו אנכי */
  const span = (u: number): [number, number] => { const z: number[] = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]!; if (Math.abs(a[0] - b[0]) < 1e-6) return; const t = (u - a[0]) / (b[0] - a[0]); if (t >= -1e-9 && t <= 1 + 1e-9) z.push(a[1] + t * (b[1] - a[1])); }); return [Math.min(...z), Math.max(...z)]; };
  const L = lines.map((l) => { const [a, va] = uv(l.a), [b, vb] = uv(l.b), v = (u: number) => (Math.abs(b - a) < 1 ? va : va + ((u - a) / (b - a)) * (vb - va)); return { ...l, lo: Math.min(a, b), hi: Math.max(a, b), v }; })
    // קורה נחשבת תומכת רק כשהיא לאורך הקצה העליון של הקיר ובמישור שלו
    .filter((l) => l.hi - l.lo > 1 && (l.girt || [l.a, l.b].every((q) => Math.abs(dot(sub(q, O), s.n)) < 400 && Math.abs(span(Math.max(u0, Math.min(u1, uv(q)[0])))[1] - uv(q)[1]) < 600)));
  // פטה וקורה באותו גובה: החיפוי מחובר לפטה, והקורה אינה תמיכה נוספת
  for (let i = L.length - 1; i >= 0; i--) { const q = L[i]!, m = (q.lo + q.hi) / 2; if (!q.girt && L.some((g) => g.girt && g.lo < m && g.hi > m && Math.abs(g.v(m) - q.v(m)) <= 5)) L.splice(i, 1); }
  const K = 24, at = (u: number, v: number, sign: 1 | -1) => L.reduce<number | null>((m, l) => { if (u < l.lo - 1 || u > l.hi + 1) return m; const x = l.v(u); return sign * (x - v) > 5 && (m === null || sign * (x - m) < 0) ? x : m; }, null);
  let ground = 0, got = 0, w0 = Infinity, w1 = -Infinity;
  const strips = L.map(({ lo, hi, v, ...l }) => {
    let sum = 0; w0 = Math.min(w0, lo); w1 = Math.max(w1, hi);
    for (let i = 0; i < K; i++) { const u = lo + ((i + 0.5) / K) * (hi - lo), y = v(u), [b, t] = span(u), up = at(u, y, 1), dn = at(u, y, -1); if (dn === null) ground += (((y - b) / 2) * (hi - lo)) / K; sum += (up === null ? t - y : (up - y) / 2) + (dn === null ? y - b : y - dn) / 2; }
    const width = sum / K, len0 = len(sub(l.b, l.a)); got += width * (hi - lo); return { ...l, width: (width * (hi - lo)) / len0 };
  });
  const area = Math.abs(poly.reduce((a, q, i) => { const n = poly[(i + 1) % poly.length]!; return a + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
  const wide = (u1 - u0) / (w1 - w0), k = got ? (area - ground * wide) / got : Infinity;
  return { strips, k, lost: Math.abs(k / wide - 1), past: u1 - u0 - (w1 - w0) };
}

/** החלקים הסגורים של קיר, כל אחד כקיר בפני עצמו */
function patches(s: Surface): Surface[] {
  if (!s.bare?.length) return [s]; const O = s.q[0]!, d = sub(s.q[1]!, O), X = scale(d, 1 / len(d)), uv = s.q.map((q): [number, number] => [dot(sub(q, O), X), q.z - O.z]);
  return pieces(uv, s.bare).map((p) => { const q = p.poly.map(([x, z]) => ({ x: O.x + X.x * x, y: O.y + X.y * x, z: O.z + z })), i = q.findIndex((_, k) => { const a = p.poly[k]!, b = p.poly[(k + 1) % q.length]!; return Math.abs(a[1] - b[1]) < 1 && b[0] > a[0] + 1 && Math.abs(a[1] - p.lo) < 1; }); return { ...s, q: [...q.slice(Math.max(0, i)), ...q.slice(0, Math.max(0, i))] }; });
}
/** התמיכות שמאחורי החלק הזה: פטה נחתכת לקצותיו, ופטה שעל השפה נספרת */
function patchLines(s: Surface, lines: Line[], cut: boolean): Line[] {
  if (!cut) return lines; const O = s.q[0]!, d = sub(s.q[1]!, O), X = scale(d, 1 / len(d)), us = s.q.map((q) => dot(sub(q, O), X)), zs = s.q.map((q) => q.z), a = Math.min(...us), b = Math.max(...us), lo = Math.min(...zs), hi = Math.max(...zs);
  return lines.filter((l) => { const u = [l.a, l.b].map((q) => dot(sub(q, O), X)), m = (u[0]! + u[1]!) / 2, z = (l.a.z + l.b.z) / 2; return m > a - 1 && m < b + 1 && (!l.girt || (z > lo - 1 && z < hi + 1)); });
}

/** מוט תמיכה שקצה אחד שלו באוויר, למשל אחרי מחיקת הפטה */
const halfFly = (m: Source) => { const n = new Map<string, number>(); for (const x of m.members) if (x.role === 'fly' || x.role === 'hang') n.set(x.id, 0); for (const j of m.joints.values()) if (j.family === 'fly' || j.family === 'hang') n.set(j.site.sec.id, (n.get(j.site.sec.id) ?? 0) + 1); return new Set([...n].filter(([, k]) => k < 2).map(([id]) => id)); };
/** מה שנדרש מהמודל הפיזי */
export interface Source { members: Member[]; joints: Map<string, JointState>; surfaces: Surface[]; analysisKey: string }
export function buildAnalysisModel(p: Project, m: Source): Built {
  const problems: string[] = [], stops: Stop[] = [], halt = (kind: Stop['kind'] | 'other', ids: string[], text: string) => { problems.push(text); if (kind !== 'other') stops.push({ kind, ids, text }); }, notes: string[] = [], half = halfFly(m), idle = idleBars(m.joints), mem = m.members.filter((x) => x.role && ['column', 'rafter', 'beam', 'brace', 'purlin', 'girt'].includes(x.kind) && !half.has(x.id)), F = new Map(mem.map((q) => [q.id, localFrame(q)] as const));
  const L = (q: Member) => F.get(q.id)!.length, at = (q: Member, t: number) => add(q.start, scale(F.get(q.id)!.ex, t));
  /** הנקודות הקרובות בין שני צירים */
  const near = (a: Member, b: Member): [number, number] => {
    const fa = F.get(a.id)!, fb = F.get(b.id)!, w = sub(a.start, b.start), k = dot(fa.ex, fb.ex), d = dot(fa.ex, w), e = dot(fb.ex, w), D = 1 - k * k, c = (x: number, l: number) => Math.max(0, Math.min(l, x));
    let s = D < 1e-9 ? 0 : c((k * e - d) / D, fa.length), t = c(e + s * k, fb.length); s = c(t * k - d, fa.length); t = c(e + s * k, fb.length); return [s, t];
  };
  let nn = 0; const nodes = new Map<string, Vec3>(), cuts = new Map<string, { t: number; node: string }[]>(mem.map((q) => [q.id, []]));
  const alias = new Map<string, string>(), find = (n: string): string => (alias.has(n) ? find(alias.get(n)!) : n);
  const nodeAt = (q: Member, t: number): string => { const l = cuts.get(q.id)!, h = l.find((c) => Math.abs(c.t - t) < 1); if (h) return h.node; const id = `N${++nn}`; nodes.set(id, at(q, t)); l.push({ t, node: id }); return id; };
  const links: AnalysisModel['links'] = [], supports: AnalysisModel['supports'] = [], ends: (AnalysisModel['ends'][number] & { end?: 'a' | 'b' })[] = [], stubs: AnalysisModel['stubs'] = [], rel = new Set<string>(), held = new Map<string, number[]>(), hold = (q: Member, t: number) => { (held.get(q.id) ?? held.set(q.id, []).get(q.id)!).push(t); }, trim = new Map(mem.map((q) => [q.id, [0, L(q)] as [number, number]]));
  const rock: { joint: string; node: string; q: Member; S: number }[] = [], springs = new Map<string, { a: number; b: number; I: number; key: string }[]>(), relZ = new Set<string>(), relY = new Set<string>(), seats: Seat[] = [], struts: Seat[] = [], undecided: string[] = [], semi: string[] = [], propped = new Set<string>();

  /**
   * קפיץ סיבובי בציר החזק: קטע קצר של הקורה, באורך l, עם EI = S·l. סיבובו תחת מומנט אחיד הוא M/S. שני המנועים מקבלים אותו בלי רכיב מיוחד.
   * בברך הקטע הוא מציר העמוד עד הפאה שלו, במקום שבו יושב החיבור.
   */
  const spring = (q: Member, t: number, l: number, S: number) => { const end = t > L(q) / 2, a = end ? t - l : t, b = end ? t : t + l; nodeAt(q, a); nodeAt(q, b); (springs.get(q.id) ?? springs.set(q.id, []).get(q.id)!).push({ a, b, I: (S * l) / 210000, key: `${q.profile}~${Math.round(S / 1e6)}/${Math.round(l)}` }); };

  // המוטות שנפגשים על פטה אחת מוברגים זה ליד זה, עד 200 מ"מ מהקו. במודל הם נפגשים בנקודה אחת, הממוצע שלהם
  const hung = new Map<string, number[][]>(); for (const J of m.joints.values()) if (J.family === 'hang' && ['girt', 'purlin'].includes(J.site.main!.role!) && !half.has(J.site.sec.id)) { const l = hung.get(J.site.main!.id) ?? hung.set(J.site.main!.id, []).get(J.site.main!.id)!, g = l.find((x) => x.some((t) => Math.abs(t - J.site.t) < 250)); if (g) g.push(J.site.t); else l.push([J.site.t]); }
  const late = (f: string) => Number(f === 'fly' || f === 'hang');
  for (const J of [...m.joints.values()].sort((a, b) => late(a.family) - late(b.family))) {
    const s = J.site, nm = `${FAMILY_NAME[J.family]} ${s.sec.profile}`;
    if (!J.type) { halt('joint', [J.id], `אין מחבר: ${nm}`); continue; }
    if (half.has(s.sec.id)) continue;
    if (J.family === 'cross') { notes.push('אלכסונים שמצטלבים אינם מחוברים זה לזה במודל'); continue; }
    if (J.fixity === null) { undecided.push(J.id); continue; }
    const soft = typeof J.fixity === 'object' ? J.fixity.sj * 1e6 : 0; if (soft && !['base', 'beamColumn', 'apex', 'splice'].includes(J.family)) { semi.push(J.id); continue; }
    const pinned = J.fixity === 'pinned';
    if (J.family === 'base') {
      const node = nodeAt(s.sec, s.end === 'a' ? 0 : L(s.sec)); if (soft) { spring(s.sec, s.end === 'a' ? 0 : L(s.sec), 100, soft); relZ.add(`${s.sec.id}:${s.end}`); } supports.push({ node, joint: J.id, fix: pinned ? [1, 1, 1, 0, 0, 1] : [1, 1, 1, 1, 1, 1] }); if (pinned && J.stiff && p.fixity[J.id] === undefined) { nodeAt(s.sec, s.end === 'a' ? 100 : L(s.sec) - 100); rock.push({ joint: J.id, node, q: s.sec, S: J.stiff.sj * 1e6 }); } ends.push({ joint: J.id, member: s.sec.id, at: s.end === 'a' ? 'i' : 'j', end: s.end }); continue;
    }
    if (J.family === 'fly') {
      // ציר הזוויתן מוסט לצד בחצי רוחב הרגל. במודל הוא במישור שעובר בציר הפטה: קשר קשיח של כ-27 מ"מ מקלקל את הדיוק של המשוואות בסדר שני
      const q = s.sec, m0 = s.main!, ex = F.get(m0.id)!.ex, t = s.end === 'a' ? 0 : L(q), seat = cuts.get(m0.id)!.find((c) => Math.abs(c.t - s.t) < 80), a = nodeAt(m0, seat?.t ?? s.t), e = at(q, t); let node = a, link: string | undefined;
      if (m0.role !== 'purlin' && m0.role !== 'girt') { node = `N${++nn}`; nodes.set(node, sub(e, scale(ex, dot(sub(e, nodes.get(a)!), ex)))); link = `LK${links.length + 1}`; links.push({ id: link, i: a, j: node, joint: J.id, web: v3(ex), relJ: '' }); }
      cuts.get(q.id)!.push({ t, node }); ends.push({ joint: J.id, member: q.id, at: s.end === 'a' ? 'i' : 'j', end: s.end }); if (!link) propped.add(m0.id); continue;
    }
    if (J.family === 'hang') {
      const q = s.sec;
      if (s.main!.role !== 'girt' && s.main!.role !== 'purlin') {
        // המוט נשאר במישור ציר הפטה, והקשר אל ציר הקורה כולל את כל ההיסט: הקורה מקבלת גם פיתול
        const low = [...m.joints.values()].find((x) => x.family === 'hang' && x.site.sec.id === q.id && x.id !== J.id)!.site, gm = low.main!, fq = F.get(q.id)!, a = nodeAt(s.main!, s.t), e = at(q, s.end === 'a' ? 0 : L(q)), node = `N${++nn}`; nodes.set(node, add(e, scale(fq.u, dot(sub(gm.start, e), fq.u))));
        const link = `LK${links.length + 1}`; links.push({ id: link, i: a, j: node, joint: J.id, web: v3(F.get(s.main!.id)!.ex), relJ: '' }); cuts.get(q.id)!.push({ t: s.end === 'a' ? 0 : L(q), node }); ends.push({ joint: J.id, member: q.id, at: s.end === 'a' ? 'i' : 'j', end: s.end }); continue;
      }
      const g = hung.get(s.main!.id)!.find((x) => x.includes(s.t))!, node = nodeAt(s.main!, g.reduce((a, x) => a + x, 0) / g.length); cuts.get(q.id)!.push({ t: s.end === 'a' ? 0 : L(q), node }); ends.push({ joint: J.id, member: q.id, at: s.end === 'a' ? 'i' : 'j', end: s.end }); continue;
    }
    // במוט מסבך שמגיע לרכס, sec2 הוא החגורה השנייה שלפיה הוא נחתך. היא כבר מחוברת בחיבור הרכס, ולכן אינה אלמנט שמתחבר כאן
    for (const q of [s.sec, J.family === 'web' ? undefined : s.sec2]) {
      if (!q) continue;
      const [ts, tm] = near(q, s.main!), fl = L(q), end = ts < fl / 2 ? 'a' as const : 'b' as const, over = end === 'a' ? ts : fl - ts, mid = over > STUB, a = nodeAt(s.main!, tm), b = nodeAt(q, ts), gap = len(sub(nodes.get(a)!, nodes.get(b)!));
      if (J.family === 'seat' && (q.role === 'purlin' || q.role === 'girt')) seats.push({ main: s.main!.id, t: tm, node: b, purlin: q.id, side: dot(sub(nodes.get(b)!, nodes.get(a)!), F.get(s.main!.id)!.v) >= 0 ? 1 : -1 });
      if (J.family === 'beamBeam' && s.main!.role === 'chord' && q.role === 'beam') struts.push({ main: s.main!.id, t: tm, node: a, purlin: q.id, side: 1 });
      if (J.family !== 'apex' && J.family !== 'splice') { if (q.role === 'column') hold(s.main!, tm); else hold(q, ts); }
      if (!mid) { const tr = trim.get(q.id)!; if (end === 'a') tr[0] = ts; else tr[1] = ts; if (over > 1) stubs.push({ member: q.id, node: b, length: over }); if (pinned) (p.fixity[J.id] !== undefined ? rel : chordEnd(J.type, s) ? relY : webEnd(J.type, s) ? (Math.abs(dot(F.get(q.id)!.v, F.get(s.main!.id)!.u)) > 0.7 ? relZ : relY) : rel).add(`${q.id}:${end}`); if (soft) spring(q, ts, J.family === 'beamColumn' ? Math.max(100, faceJoint(s).face.off) : 200, J.family === 'beamColumn' ? soft : 2 * soft); }
      // שתי יחידות פטה שנפגשות מעל אותו סמך: צומת אחד. צמתים נפרדים באותה נקודה היו מתחברים בחלק מהמנועים ובאחרים לא.
      const twin = links.find((l) => l.i === a && len(sub(nodes.get(l.j)!, nodes.get(b)!)) < 1); let link: string | undefined;
      if (gap < 1) { if (find(a) !== find(b)) alias.set(find(b), find(a)); if (mid) problems.push(`אלמנט רציף שציריו נחתכים בסמך אינו נתמך: ${nm}`); }
      else if (twin) { if (find(b) !== find(twin.j)) alias.set(find(b), find(twin.j)); link = twin.id; }
      else { link = `LK${links.length + 1}`; links.push({ id: link, i: a, j: b, joint: J.id, web: v3(F.get(q.id)!.ex), relJ: mid && pinned ? 'My' : '' }); }
      ends.push({ joint: J.id, member: q.id, at: mid ? 'j' : end === 'a' ? 'i' : 'j', ...(mid ? { link: link! } : { end }) });
    }
  }
  if (idle.size) notes.push(`${idle.size} מוטות שמחזיקים את האגף החופשי של הפטות אינם נספרים כקשירה של השלד. כל צירוף נפתר גם איתם (צירופים עם k), והכוח שנכפה עליהם נבדק במוטות ובמחברים שלהם`);
  if (half.size) notes.push(`${half.size} מוטות תמיכה או תלייה אינם מחוברים בשני הקצוות, ולכן אינם במודל ואינם תומכים`);
  if (propped.size) notes.push('מוטות התמיכה לאגף הפנימי נכללים במודל. ציר המוט הועבר למישור ציר הפטה, והפיתול הקטן שהאקסצנטריות הזו יוצרת בפטה אינו נכלל');
  if (hung.size) notes.push('מוטות התלייה מחוברים במודל לציר הפטה. ההיסט בין הציר לאגף הפנימי, והפיתול שהוא יוצר, אינם נכללים');
  if (undecided.length) halt('fixity', undecided, `${undecided.length === 1 ? 'מחבר אחד בלי הגדרה אם הוא קשיח או פרקי' : `${undecided.length} מחברים בלי הגדרה אם הם קשיחים או פרקיים`}. קובעים בלשונית חוזק של המחבר`);
  if (semi.length) halt('fixity', semi, `${semi.length} מחברים הוגדרו חצי-קשיחים. קפיץ בצומת נתמך בברך, ברכס, בחיבור המשך ובבסיס בלבד`);
  if (!supports.length) problems.push('אין בסיסים: למבנה אין סמכים');
  if (stubs.length) notes.push(`${stubs.length} זיזים קצרים מעבר לסמך: העומס עבר לצומת, והמומנט הקטן שלהם הוזנח`);

  // הברך: קטעים עם החתך המורכב בציר החזק, סביב ציר הקורה. בלעדיהם המומנט בעמוד יוצא קטן מדי (SCI P397 נספח D: כ-7%). לציר החלש ולפיתול נספרת הקורה לבדה
  const deep = new Map<string, { a: number; b: number; key: string; A: number; I: number }[]>();
  for (const J of m.joints.values()) {
    const q = J.site.sec, s = J.type?.haunch && !J.error && J.fixity && J.fixity !== 'pinned' && F.has(q.id) ? shapeOf(q.profile) : null, h = s?.kind === 'I' ? J.type!.haunch!(J.site, new P(J.params)) : null; if (!s || !h) continue;
    const l = L(q), n = 4, step = (h.x1 - h.x0) / n, at0 = (x: number) => (J.site.end === 'a' ? x : l - x), list = deep.get(q.id) ?? deep.set(q.id, []).get(q.id)!; if (!(step > 20) || h.x1 > l) continue;
    for (let i = 0; i <= n; i++) nodeAt(q, at0(h.x0 + i * step));
    for (let i = 0; i < n; i++) { const d = h.h * (1 - (i + 0.5) / n), c = compound(s, h, d, true), x = [at0(h.x0 + i * step), at0(h.x0 + (i + 1) * step)].sort((a, b) => a - b) as [number, number]; list.push({ a: x[0], b: x[1], key: `${q.profile}~h${Math.round(d)}/${Math.round(h.b)}x${h.tf}x${h.tw}`, A: c.A, I: c.I }); }
  }

  // רכיבים
  const upright = straightBars(m.joints);
  const elements: AnalysisModel['elements'] = [], sections: AnalysisModel['sections'] = {}, approx = new Set<string>();
  for (const q of mem) {
    const [a, b] = trim.get(q.id)!; nodeAt(q, a); nodeAt(q, b);
    // פטה שמוט תמיכה נשען עליה נלחצת בין המוטות: רכיב קובי אחד אינו רואה את הכיפוף שהלחיצה מוסיפה באמצעו
    if (propped.has(q.id)) { const l = cuts.get(q.id)!.map((x) => x.t).filter((t) => t > a - 1 && t < b + 1).sort((x, y) => x - y); l.slice(1).forEach((t, i) => { const n = Math.ceil((t - l[i]!) / 1600); for (let k = 1; k < n; k++) nodeAt(q, l[i]! + ((t - l[i]!) * k) / n); }); }
    const c = cuts.get(q.id)!.filter((x) => x.t > a - 1 && x.t < b + 1).sort((x, y) => x.t - y.t), f = F.get(q.id)!, S = sec(q.profile), D = designProps(q.profile);
    // מיתר כפול: שני הפרופילים, ובציר החלש האינרציה האפקטיבית (6.74). המפתח שונה, כדי שפרופיל בודד באותו מודל יישאר כפי שהוא
    const pair = q.twin ? shapeOf(q.profile) : null, prof = pair ? `${q.profile}~x2/${q.twin!.gap}/${Math.round(L(q))}` : q.profile;
    if (pair) sections[prof] = { A: 2 * pair.A, Iy: 2 * pair.Iy, Iz: ieff(pair, pairOf(pair, q.twin!), L(q)), It: 2 * pair.It };
    else if (!sections[q.profile]) { sections[q.profile] = { A: S.p.props.area, Iy: S.p.props.Iy, Iz: S.p.props.Iz, It: D.It ?? 0 }; if (!D.It) problems.push(`אין קבוע פיתול לפרופיל ${q.profile}`); if (Math.abs(D.Iyz) > 0.02 * S.p.props.Iy && !S.angle) approx.add(q.profile); }
    const kind = q.role === 'fly' ? 'truss' as const : q.role === 'hang' ? (upright.has(q.id) ? 'truss' as const : 'tie' as const) : q.role === 'brace' ? (S.angle || S.p.family === 'RD' ? 'tie' as const : 'truss' as const) : 'frame' as const;
    if (kind !== 'frame' && c.length > 2) problems.push(`אלכסון ${q.profile} מחובר גם באמצעו, וזה אינו נתמך`);
    const at0 = (k: number) => springs.get(q.id)?.find((x) => c[k]!.t > x.a - 1 && c[k + 1]!.t < x.b + 1);
    const deepAt = (k: number) => deep.get(q.id)?.find((x) => c[k]!.t > x.a - 2 && c[k + 1]!.t < x.b + 2);
    for (const x of deep.get(q.id) ?? []) sections[x.key] = { ...sections[prof]!, A: x.A, Iy: x.I };
    for (const x of springs.get(q.id) ?? []) sections[x.key] = { ...sections[prof]!, Iy: x.I };
    for (let k = 0; k < c.length - 1; k++) elements.push({ id: `${q.id}#${k + 1}`, member: q.id, role: idle.has(q.id) ? 'line' : q.role!, profile: (at0(k) ?? deepAt(k))?.key ?? prof, i: c[k]!.node, j: c[k + 1]!.node, x0: c[k]!.t, x1: c[k + 1]!.t, web: v3(f.v), relI: k !== 0 ? '' : rel.has(`${q.id}:a`) ? 'My,Mz' : relZ.has(`${q.id}:a`) ? 'Mz' : relY.has(`${q.id}:a`) ? 'My' : '', relJ: k !== c.length - 2 ? '' : rel.has(`${q.id}:b`) ? 'My,Mz' : relZ.has(`${q.id}:b`) ? 'Mz' : relY.has(`${q.id}:b`) ? 'My' : '', kind });
  }
  if (approx.size) notes.push(`בפרופילים ${[...approx].join(', ')} הוזנחה מכפלת האינרציה: הכיפוף חושב בצירי הגוף והאגף`);
  const of = new Map<string, AnalysisModel['elements']>(); for (const e of elements) (of.get(e.member) ?? of.set(e.member, []).get(e.member)!).push(e);

  const bases = rock.map(({ joint, node, q, S }): AnalysisModel['bases'][number] => { const e = of.get(q.id)!.find((x) => x.i === node || x.j === node)!, l = e.x1 - e.x0, profile = `${q.profile}~b${Math.round(S / 1e6)}/${Math.round(l)}`; sections[profile] = { ...sections[e.profile]!, Iy: (S * l) / 210000 }; return { joint, node, element: e.id, at: e.i === node ? 'i' : 'j', profile }; });

  // רצועות העמסה
  const D = resolve(p.basis), FB = floorBasis(p.basis), open: (AnalysisModel['shapes'][number] & { canopy: Canopy })[] = [], dirs = new Map<string, { ax: Axis; ay: Axis }>(), areas: AnalysisModel['areas'] = [], shapes: AnalysisModel['shapes'] = [], noWind: string[] = [];
  const wind = (o: Project['objects'][number], all: Surface[], loc: (q: Vec3) => Axis, ax: Axis, ay: Axis) => {
    const no = (why = '') => { noWind.push(why ? `${o.name} (${why})` : o.name); }, E = enclosure(all, (id) => p.surfaces[id] ?? {}, D.open, loc), cano = o.gen === 'canopy', R = new Reader(o, generatorOf(o.gen).params);
    if (o.gen === 'truss' && E.kind === 'open') {
      // גג אגדים בלי קירות: גג פתוח דו-שיפועי. הגבהים נלקחים מהחיפוי עצמו
      const q = all.filter((s) => s.kind === 'roof').flatMap((s) => s.q.map(loc)), at = (k: number) => q.map((v) => v[k]!), sl = R.num('slope') / 100, slope = (Math.atan(sl) * 180) / Math.PI; if (D.open.phi === null) return no('חסר ערך: חסימה מתחת לגג פתוח, φ. קובעים אותו בהגדרות הנדסיות, רוח ושלג'); if (slope > 30) return no('גג פתוח בשיפוע מעל 30°: אין מקדמים בתקן');
      open.push({ object: o.id, shape: 'gable', span: R.num('span'), length: R.spans('bays').reduce((a, b) => a + b, 0), eave: Math.min(...at(2)), ridge: Math.max(...at(2)), slope, ax, ay, canopy: { kind: 'duo', plan: [Math.min(...at(0)), Math.min(...at(1)), Math.max(...at(0)), Math.max(...at(1))], phi: D.open.phi, cfr: D.open.cfr, cfm: D.open.cfm, walls: [], bare: [] } }); return;
    }
    if (o.gen !== 'shed' && !cano) return no(); if (E.kind === 'none') return no(E.why);
    const mono = cano || R.str('roof') === 'mono', n = cano ? 1 : R.num('nspan'), S = cano ? R.num('front') + R.num('back') : transverse(R.num('span'),mono?n:1,parseLayout(o.params.layout).layout).reduce((s,v)=>s+v,0), sl = R.num('slope') / 100, slope = (Math.atan(sl) * 180) / Math.PI, h = R.num('height') - (cano ? R.num('back') * sl : 0);
    const base = { object: o.id, shape: 'gable' as const, span: S, length: R.spans('bays').reduce((a, b) => a + b, 0), eave: h, ridge: h + (mono ? S : S / 2) * sl, slope, ax, ay };
    if (E.kind === 'closed') { if (mono || n !== 1) return no(); shapes.push({ ...base, ...(E.open ? { open: E.open } : {}), ...(rubs(base) ? { cfr: D.open.cfr } : {}) }); if (E.note) notes.push(`${o.name}: ${E.note}`); return; }
    if (!mono && n !== 1) return no('גג פתוח בכמה מפתחים אינו נתמך'); if (slope > 30) return no('גג פתוח בשיפוע מעל 30°: אין מקדמים בתקן'); if (D.open.phi === null) return no('חסר ערך: חסימה מתחת לגג פתוח, φ. קובעים אותו בהגדרות הנדסיות, רוח ושלג');
    const q = all.filter((s) => s.kind === 'roof').flatMap((s) => s.q.map(loc)), x = q.map((v) => v[0]), y = q.map((v) => v[1]);
    open.push({ ...base, canopy: { kind: mono ? 'mono' : 'duo', plan: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], phi: D.open.phi, cfr: D.open.cfr, cfm: D.open.cfm, walls: E.walls, bare: [] } });
  };
  for (const o of p.objects) {
    const all = m.surfaces.filter((s) => s.objId === o.id && s.kind !== 'floor' && s.kind !== 'inner'), mine = all.filter((s) => (p.surfaces[s.id]?.on ?? true) && !s.off), r = (o.rot * Math.PI) / 180, X = { x: Math.cos(r), y: Math.sin(r), z: 0 }, Y = { x: -Math.sin(r), y: Math.cos(r), z: 0 }, loc = (q: Vec3): Axis => { const d = sub(q, o.origin); return [dot(d, X), dot(d, Y), d.z]; };
    dirs.set(o.id, { ax: v3(X), ay: v3(Y) });
    if (m.surfaces.some((s) => s.objId === o.id && s.kind === 'floor')) {
      const fl = floorStrips(o, mem); if (!fl) problems.push(`${o.name}: אי אפשר לחלק את עומס הרצפה, כי אין מידע על השדות`); else {
        if (fl.lost.length) problems.push(`${o.name}: ב-${fl.lost.length} שדות רצפה אין קורות שנושאות את הרצפה`); let off = 0;
        for (const s of fl.strips) { const L = fl.loads[s.level]!.load, es = of.get(s.member) ?? [], q = es.length ? mem.find((x) => x.id === s.member)! : null; if (!q) { off++; continue; } for (const e of es) { const a = Math.max(e.x0, s.t0), b = Math.min(e.x1, s.t1), share = (b - a) / (e.x1 - e.x0); if (!(share > 0.01)) continue; areas.push({ surface: `${o.id}/floor.${s.level}`, side: 'floor', kind: 'floor', g: L.g ?? FB.g, q: L.q ?? FB.q, element: e.id, object: o.id, n: [0, 0, 1], width: s.width * share, from: loc(at(q, e.x0)), to: loc(at(q, e.x1)) }); } }
        if (off) problems.push(`${o.name}: ${off} קורות רצפה אינן במודל החישובי`);
        notes.push(`${o.name}: העומס השימושי ברצפות מונח על כל השדות יחד. העמסה לסירוגין, הפחתת שטח והמרצפת כדיאפרגמה אינן נכללות`);
      }
    }
    if (m.surfaces.some((s) => s.objId === o.id && s.kind === 'inner')) notes.push(`${o.name}: לקירות הפנימיים יש משקל עצמי של השלד בלבד. לחץ רוח פנימי עליהם אינו מחושב`);
    if (all.length) wind(o, all, loc, v3(X), v3(Y));
    for (const s of mine) {
      const P = s.q, up = ((w: Vec3) => scale(w, 1 / Math.max(1e-9, len(w))))(sub({ x: 0, y: 0, z: 1 }, scale(s.n, s.n.z))), co = (a: Vec3) => dot(sub(a, P[0]!), up), lo = Math.min(...P.map(co)), hi = Math.max(...P.map(co)), role = s.kind === 'roof' ? 'purlin' : 'girt';
      const on = mem.filter((q) => q.role === role && q.objId === o.id && [q.start, q.end].every((e) => Math.abs(dot(sub(e, P[0]!), s.n)) < 260) && co(q.start) > lo - 5 && co(q.start) < hi + 5), lines = [...new Set(on.map((q) => Math.round(co(q.start) / 5) * 5))].sort((a, b) => a - b);
      if (!on.length && !(s.kind === 'wall' && mem.some((q) => q.objId === o.id && q.id.includes('/IG')))) { halt(s.kind === 'wall' ? 'clad' : 'other', [s.id], `${s.name}: יש חיפוי ואין פטות, ולכן העומס שלו אינו מגיע לשלד. מוסיפים פטות, או מכבים את החיפוי בלשונית מעטפת`); continue; }
      if (!s.n || Math.abs(s.n.z) > 0.99998) problems.push(`${s.name}: גג אופקי אינו נתמך. צריך שיפוע של 1% לפחות`);
      if (s.kind === 'wall') {
        const side = s.id.split('/').pop()!.replace(/^\w+\./, ''), lines = [...on, ...mem.filter((q) => (q.role === 'beam' || q.role === 'rafter') && q.objId === o.id && !on.includes(q))].flatMap((q) => (of.get(q.id) ?? []).map((e) => ({ e: e.id, girt: q.role === 'girt', a: at(q, e.x0), b: at(q, e.x1) }))), ts = patches(s).map((c) => wallStrips(c, patchLines(c, lines, !!s.bare))), strips = ts.flatMap((t) => t.strips.map((x) => ({ ...x, k: t.k })));
        if (ts.some((t) => !(t.lost < (s.bare ? 0.12 : 0.03)) || t.past > 1200)) halt('clad', [s.id], `${s.name}: חלק מהקיר אינו נתמך בפטות או בקורות, ולכן העומס שלו אינו מגיע לשלד`);
        for (const x of strips) areas.push({ surface: s.id, side, kind: 'wall', element: x.e, object: o.id, n: v3(s.n), width: x.width * x.k, from: loc(x.a), to: loc(x.b) });
        continue;
      }
      for (const q of on) {
        const c = co(q.start), k = lines.findIndex((l) => Math.abs(l - c) < 6), l = lines[k]!, before = k ? (l - lines[k - 1]!) / 2 : l - lo, after = k < lines.length - 1 ? (lines[k + 1]! - l) / 2 : hi - l;
        for (const e of of.get(q.id) ?? []) areas.push({ surface: s.id, side: s.id.split('/').pop()!.replace(/^\w+\./, ''), kind: 'roof', element: e.id, object: o.id, n: v3(s.n), width: before + after, from: loc(at(q, e.x0)), to: loc(at(q, e.x1)) });
      }
    }
  }
  // שלד חשוף: כל מה שאינו נושא חיפוי בעצמו. פטות הגג צמודות לחיפוי ואינן נספרות
  const clad = new Set(areas.map((a) => a.element)), objOf = new Map(mem.map((q) => [q.id, q.objId]));
  for (const s of open) { for (const e of elements) if (objOf.get(e.member) === s.object && e.role !== 'purlin' && !clad.has(e.id)) { const c = sec(e.profile.split('~')[0]!); s.canopy.bare.push({ element: e.id, h: c.h, b: c.b }); } shapes.push(s); }
  if (!areas.length) problems.push('אין במודל משטח שנושא עומס, ולכן האנליזה הייתה כוללת משקל עצמי בלבד');
  else { const bare = p.objects.filter((o) => !areas.some((a) => a.object === o.id)).map((o) => o.name); if (bare.length || p.elements.length) notes.push(`משקל עצמי בלבד, בלי עומס שימושי: ${[...bare, ...(p.elements.length ? ['אלמנטים חופשיים'] : [])].join(', ')}`); }
  const columns = mem.filter((q) => q.role === 'column' && Math.abs(F.get(q.id)!.ex.z) > 0.9 && supports.some((s) => cuts.get(q.id)!.some((c) => find(c.node) === find(s.node)))).map((q) => { const l = of.get(q.id)!, a = nodes.get(l[0]!.i)!, b = nodes.get(l[l.length - 1]!.j)!, flip = a.z > b.z; return { member: q.id, top: find(flip ? l[0]!.i : l[l.length - 1]!.j), bottom: find(flip ? l[l.length - 1]!.j : l[0]!.i), height: Math.abs(a.z - b.z), ...(dirs.get(q.objId ?? '') ?? { ax: [1, 0, 0] as Axis, ay: [0, 1, 0] as Axis }) }; });
  const used = new Set([...elements, ...links].flatMap((e) => [find(e.i), find(e.j)]));
  const roof = new Set(elements.filter((e) => e.role === 'purlin').flatMap((e) => [find(e.i), find(e.j)])), tied = [...new Set(elements.filter((e) => e.role === 'line' && (roof.has(find(e.i)) || roof.has(find(e.j)))).map((e) => e.member))];
  const M: Omit<AnalysisModel, 'inputKey'> = {
    format: 'k27-model/5', units: { length: 'mm', force: 'N' }, modelKey: m.analysisKey, loadsKey: loadsKey(p), combos: plan(D.actions, D.factors, shapes, noWind, bases.length > 0, elements.some((e) => e.role === 'line'), areas.some((a) => a.kind === 'floor' && a.q) ? FB.psi : undefined), actions: D.actions, factors: D.factors,
    ...(D.ties && tied.length ? { tied } : {}),
    nodes: Object.fromEntries([...nodes].filter(([k]) => used.has(k)).map(([k, q]) => [k, v3(q)])), sections,
    elements: elements.map((e) => ({ ...e, i: find(e.i), j: find(e.j) })), links: links.map((l) => ({ ...l, i: find(l.i), j: find(l.j) })), supports: supports.map((s) => ({ ...s, node: find(s.node) })), bases: bases.map((x) => ({ ...x, node: find(x.node) })),
    ends: ends.map(({ end, ...e }) => { if (e.link) return e; const l = of.get(e.member)!; return { ...e, element: (end === 'a' ? l[0]! : l[l.length - 1]!).id }; }),
    track: mem.map((q) => q.id), spans: spansOf(mem, m.joints.values(), of, held, at), stays: staysOf(mem, m.joints.values(), of, seats, struts, (id) => F.get(id)!.ex).map((s) => ({ ...s, pts: s.pts.map((q) => ({ ...q, node: find(q.node) })), ends: s.ends.map(find) as [string, string] })), stubs: stubs.map((s) => ({ ...s, node: find(s.node) })), areas, shapes, noWind, columns, ...(areas.some((a) => a.kind === 'floor') ? { floors: { psi: FB.psi } } : {}),
  };
  return {
    model: { ...M, inputKey: inputKey(M) }, problems: [...new Set(problems)], stops, notes: [...new Set(notes)],
  };
}

/** בנייה שאינה נכשלת: תקלה בתרגום נרשמת כבעיה, והמודל אינו מוכן להרצה */
export function tryBuild(p: Project, m: Source): Built {
  try { return buildAnalysisModel(p, m); } catch (e) {
    const M = { format: 'k27-model/5', modelKey: m.analysisKey, loadsKey: loadsKey(p), inputKey: '', combos: null, bases: [], ends: [], track: [], spans: [], stays: [], shapes: [], noWind: [] } as unknown as AnalysisModel;
    return { model: M, problems: [`המודל החישובי לא נבנה: ${(e as Error).message}`], stops: [], notes: [] };
  }
}
