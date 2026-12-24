import { add, dot, len, scale, sub, type Vec3 } from '../core/vec';
import type { JointState } from '../connect/engine';
import { loadsKey } from '../connect/forces';
import { FAMILY_NAME } from '../connect/registry';
import { localFrame } from '../geometry/frame';
import type { ActionInput, Member, Project } from '../model/types';
import { designProps } from '../profiles/design';
import { sec } from '../profiles/sec';
import { Reader } from '../structures/kit';
import { inputKey, plan, type Combo } from './contract';
import { generatorOf, type Surface } from '../structures';

/*
 * מודל חישובי ניטרלי. נגזר מהמודל הפיזי בכל הרצה ואינו נשמר, ולכן אינו יכול להתיישן.
 * אינו מכיר אף מנוע. מה שאי אפשר לייצג נרשם כבעיה ועוצר את ההרצה.
 */
export type Axis = [number, number, number];
export interface AnalysisModel {
  format: 'k27-model/3';
  units: { length: 'mm'; force: 'N' };
  modelKey: string;
  loadsKey: string;
  /** חתימת כל נתוני החישוב. חוזרת עם התוצאות. */ inputKey: string;
  /** הצירופים שחייבים להתקבל. null: אי אפשר לקבוע. */ combos: Combo[] | null;
  actions: ActionInput;
  nodes: Record<string, Axis>;
  /** Ag: השטח למשקל, כשהשטח לקשיחות הוקטן */ sections: Record<string, { A: number; Iy: number; Iz: number; It: number; Ag?: number }>;
  /** web: כיוון גובה החתך. rel: מומנטים משוחררים בכל קצה. kind: truss נושא כוח צירי בלבד, tie רק מתיחה. */
  elements: { id: string; member: string; role: string; profile: string; i: string; j: string; x0: number; x1: number; web: Axis; relI: string; relJ: string; kind: 'frame' | 'truss' | 'tie' }[];
  /** קשר קשיח בין צירים שאינם נפגשים */
  links: { id: string; i: string; j: string; web: Axis; relJ: string; joint: string }[];
  supports: { node: string; joint: string; fix: [number, number, number, number, number, number] }[];
  /** איפה קוראים את הכוחות של כל מחבר. element ריק: האלמנט רציף מעל הסמך, והכוח נקרא מהקשר. */
  ends: { joint: string; member: string; element?: string; at: 'i' | 'j'; link?: string }[];
  /** זיז קצר מעבר לסמך: העומס שלו עובר לצומת */
  stubs: { member: string; node: string; length: number }[];
  /** רצועת העמסה לכל רכיב. n: ניצב החוצה. loc: מערכת המבנה, לחלוקה לאזורי רוח. */
  areas: { surface: string; side: string; kind: 'roof' | 'wall'; element: string; object: string; n: Axis; width: number; from: Axis; to: Axis }[];
  /** צורות שיש להן אזורי רוח בתקן */
  shapes: { object: string; shape: 'gable'; span: number; length: number; ridge: number; eave: number; slope: number; ax: Axis; ay: Axis }[];
  noWind: string[];
  columns: { member: string; top: string; bottom: string; height: number }[];
}
export interface Built { model: AnalysisModel; problems: string[]; notes: string[] }

const v3 = (q: Vec3): Axis => [q.x, q.y, q.z];
/** זיז ארוך יותר אינו "קצר", ולא מוזנח המומנט שלו */
const STUB = 400;

/** מה שנדרש מהמודל הפיזי */
export interface Source { members: Member[]; joints: Map<string, JointState>; surfaces: Surface[]; analysisKey: string }
export function buildAnalysisModel(p: Project, m: Source): Built {
  const problems: string[] = [], notes: string[] = [], mem = m.members.filter((x) => x.role && ['column', 'rafter', 'beam', 'brace', 'purlin', 'girt'].includes(x.kind)), F = new Map(mem.map((q) => [q.id, localFrame(q)] as const));
  const L = (q: Member) => F.get(q.id)!.length, at = (q: Member, t: number) => add(q.start, scale(F.get(q.id)!.ex, t));
  /** הנקודות הקרובות בין שני צירים */
  const near = (a: Member, b: Member): [number, number] => {
    const fa = F.get(a.id)!, fb = F.get(b.id)!, w = sub(a.start, b.start), k = dot(fa.ex, fb.ex), d = dot(fa.ex, w), e = dot(fb.ex, w), D = 1 - k * k, c = (x: number, l: number) => Math.max(0, Math.min(l, x));
    let s = D < 1e-9 ? 0 : c((k * e - d) / D, fa.length), t = c(e + s * k, fb.length); s = c(t * k - d, fa.length); t = c(e + s * k, fb.length); return [s, t];
  };
  let nn = 0; const nodes = new Map<string, Vec3>(), cuts = new Map<string, { t: number; node: string }[]>(mem.map((q) => [q.id, []]));
  const alias = new Map<string, string>(), find = (n: string): string => (alias.has(n) ? find(alias.get(n)!) : n);
  const nodeAt = (q: Member, t: number): string => { const l = cuts.get(q.id)!, h = l.find((c) => Math.abs(c.t - t) < 1); if (h) return h.node; const id = `N${++nn}`; nodes.set(id, at(q, t)); l.push({ t, node: id }); return id; };
  const links: AnalysisModel['links'] = [], supports: AnalysisModel['supports'] = [], ends: (AnalysisModel['ends'][number] & { end?: 'a' | 'b' })[] = [], stubs: AnalysisModel['stubs'] = [], rel = new Set<string>(), trim = new Map(mem.map((q) => [q.id, [0, L(q)] as [number, number]]));
  const undecided: string[] = [], semi: string[] = [];

  for (const J of m.joints.values()) {
    const s = J.site, nm = `${FAMILY_NAME[J.family]} ${s.sec.profile}`;
    if (!J.type) { problems.push(`אין מחבר: ${nm}`); continue; }
    if (J.family === 'cross') { notes.push('אלכסונים שמצטלבים אינם מחוברים זה לזה במודל'); continue; }
    if (J.fixity === null) { undecided.push(J.id); continue; }
    if (typeof J.fixity === 'object') { semi.push(J.id); continue; }
    const pinned = J.fixity === 'pinned';
    if (J.family === 'base') {
      const node = nodeAt(s.sec, s.end === 'a' ? 0 : L(s.sec)); supports.push({ node, joint: J.id, fix: pinned ? [1, 1, 1, 0, 0, 1] : [1, 1, 1, 1, 1, 1] }); ends.push({ joint: J.id, member: s.sec.id, at: s.end === 'a' ? 'i' : 'j', end: s.end }); continue;
    }
    for (const q of [s.sec, s.sec2]) {
      if (!q) continue;
      const [ts, tm] = near(q, s.main!), fl = L(q), end = ts < fl / 2 ? 'a' as const : 'b' as const, over = end === 'a' ? ts : fl - ts, mid = over > STUB, a = nodeAt(s.main!, tm), b = nodeAt(q, ts), gap = len(sub(nodes.get(a)!, nodes.get(b)!));
      if (!mid) { const tr = trim.get(q.id)!; if (end === 'a') tr[0] = ts; else tr[1] = ts; if (over > 1) stubs.push({ member: q.id, node: b, length: over }); if (pinned) rel.add(`${q.id}:${end}`); }
      // שתי יחידות פטה שנפגשות מעל אותו סמך: צומת אחד. צמתים נפרדים באותה נקודה היו מתחברים בחלק מהמנועים ובאחרים לא.
      const twin = links.find((l) => l.i === a && len(sub(nodes.get(l.j)!, nodes.get(b)!)) < 1); let link: string | undefined;
      if (gap < 1) { if (find(a) !== find(b)) alias.set(find(b), find(a)); if (mid) problems.push(`אלמנט רציף שציריו נחתכים בסמך אינו נתמך: ${nm}`); }
      else if (twin) { if (find(b) !== find(twin.j)) alias.set(find(b), find(twin.j)); link = twin.id; }
      else { link = `LK${links.length + 1}`; links.push({ id: link, i: a, j: b, joint: J.id, web: v3(F.get(q.id)!.ex), relJ: mid && pinned ? 'My' : '' }); }
      ends.push({ joint: J.id, member: q.id, at: mid ? 'j' : end === 'a' ? 'i' : 'j', ...(mid ? { link: link! } : { end }) });
    }
  }
  if (undecided.length) problems.push(`${undecided.length} מחברים בלי הגדרה אם הם קשיחים או פרקיים. קובעים בלשונית חוזק של המחבר`);
  if (semi.length) problems.push(`${semi.length} מחברים הוגדרו חצי-קשיחים. האנליזה עדיין אינה תומכת בקפיץ בצומת`);
  if (!supports.length) problems.push('אין בסיסים: למבנה אין סמכים');
  if (stubs.length) notes.push(`${stubs.length} זיזים קצרים מעבר לסמך: העומס עבר לצומת, והמומנט הקטן שלהם הוזנח`);

  // רכיבים
  const elements: AnalysisModel['elements'] = [], sections: AnalysisModel['sections'] = {}, approx = new Set<string>();
  for (const q of mem) {
    const [a, b] = trim.get(q.id)!; nodeAt(q, a); nodeAt(q, b);
    const c = cuts.get(q.id)!.filter((x) => x.t > a - 1 && x.t < b + 1).sort((x, y) => x.t - y.t), f = F.get(q.id)!, S = sec(q.profile), D = designProps(q.profile);
    if (!sections[q.profile]) { sections[q.profile] = { A: S.p.props.area, Iy: S.p.props.Iy, Iz: S.p.props.Iz, It: D.It ?? 0 }; if (!D.It) problems.push(`אין קבוע פיתול לפרופיל ${q.profile}`); if (Math.abs(D.Iyz) > 0.02 * S.p.props.Iy && !S.angle) approx.add(q.profile); }
    const kind = q.role === 'brace' ? (S.angle || S.p.family === 'RD' ? 'tie' as const : 'truss' as const) : 'frame' as const;
    if (kind !== 'frame' && c.length > 2) problems.push(`אלכסון ${q.profile} מחובר גם באמצעו, וזה אינו נתמך`);
    for (let k = 0; k < c.length - 1; k++) elements.push({ id: `${q.id}#${k + 1}`, member: q.id, role: q.role!, profile: q.profile, i: c[k]!.node, j: c[k + 1]!.node, x0: c[k]!.t, x1: c[k + 1]!.t, web: v3(f.v), relI: k === 0 && rel.has(`${q.id}:a`) ? 'My,Mz' : '', relJ: k === c.length - 2 && rel.has(`${q.id}:b`) ? 'My,Mz' : '', kind });
  }
  if (approx.size) notes.push(`בפרופילים ${[...approx].join(', ')} הוזנחה מכפלת האינרציה: הכיפוף חושב בצירי הגוף והאגף`);
  const of = new Map<string, AnalysisModel['elements']>(); for (const e of elements) (of.get(e.member) ?? of.set(e.member, []).get(e.member)!).push(e);

  // קו פטות רצוף בין שני עמודי מסגרת היה פועל כמוט לחיצה או מתיחה בין ראשי העמודים. מרווח הקדחים מונע זאת, ולכן בכל קו רכיב אחד מחליק לאורכו.
  let slip = 0; for (const s of m.surfaces.filter((x) => x.kind === 'wall' && /\.[FB]$/.test(x.id))) {
    const rows = new Map<number, Member[]>(); for (const q of mem) if (q.role === 'girt' && q.objId === s.objId && [q.start, q.end].every((e) => Math.abs(dot(sub(e, s.q[0]!), s.n)) < 260)) { const z = Math.round(q.start.z / 10); (rows.get(z) ?? rows.set(z, []).get(z)!).push(q); }
    for (const l of rows.values()) { const d = sub(l[0]!.end, l[0]!.start), q = l.sort((a, b) => dot(sub(a.start, b.start), d))[l.length >> 1]!, e = of.get(q.id)![0]!, k = `${q.profile}~slip`, S = sections[q.profile]!; sections[k] = { ...S, A: S.A / 1000, Ag: S.A }; e.profile = k; slip++; }
  }
  if (slip) notes.push('בכל קו פטות בחזית הונח חיבור אחד שמחליק לאורך הפטה, בזכות מרווח הקדחים. לכן הפטות אינן מותחות או תומכות בין עמודי המסגרת');

  // רצועות העמסה
  const areas: AnalysisModel['areas'] = [], shapes: AnalysisModel['shapes'] = [], noWind: string[] = [];
  for (const o of p.objects) {
    const mine = m.surfaces.filter((s) => s.objId === o.id && s.kind !== 'floor'), r = (o.rot * Math.PI) / 180, X = { x: Math.cos(r), y: Math.sin(r), z: 0 }, Y = { x: -Math.sin(r), y: Math.cos(r), z: 0 }, loc = (q: Vec3): Axis => { const d = sub(q, o.origin); return [dot(d, X), dot(d, Y), d.z]; };
    if (m.surfaces.some((s) => s.objId === o.id && s.kind === 'floor')) problems.push(`${o.name}: עומס על רצפות עדיין אינו מחושב`);
    if (o.gen === 'shed') {
      const R = new Reader(o, generatorOf('shed').params), S = R.num('span'), h = R.num('height'), sl = R.num('slope') / 100;
      if (R.str('roof') === 'gable' && R.num('nspan') === 1) shapes.push({ object: o.id, shape: 'gable', span: S, length: R.spans('bays').reduce((a, b) => a + b, 0), eave: h, ridge: h + (S / 2) * sl, slope: (Math.atan(sl) * 180) / Math.PI, ax: v3(X), ay: v3(Y) });
    }
    if (!shapes.some((s) => s.object === o.id) && mine.length) noWind.push(o.name);
    for (const s of mine) {
      const P = s.q, X0 = sub(P[1]!, P[0]!), up = ((w: Vec3) => scale(w, 1 / Math.max(1e-9, len(w))))(sub({ x: 0, y: 0, z: 1 }, scale(s.n, s.n.z))), co = (a: Vec3) => dot(sub(a, P[0]!), up), lo = Math.min(...P.map(co)), hi = Math.max(...P.map(co)), role = s.kind === 'roof' ? 'purlin' : 'girt'; void X0;
      const on = mem.filter((q) => q.role === role && q.objId === o.id && [q.start, q.end].every((e) => Math.abs(dot(sub(e, P[0]!), s.n)) < 260) && co(q.start) > lo - 5 && co(q.start) < hi + 5), lines = [...new Set(on.map((q) => Math.round(co(q.start) / 5) * 5))].sort((a, b) => a - b);
      if (!on.length) { problems.push(`${s.name}: אין פטות על המשטח, ולכן העומס שלו אינו מגיע לשלד`); continue; }
      if (!s.n || Math.abs(s.n.z) > 0.999) problems.push(`${s.name}: גג אופקי אינו נתמך`);
      for (const q of on) {
        const c = co(q.start), k = lines.findIndex((l) => Math.abs(l - c) < 6), l = lines[k]!, before = k ? (l - lines[k - 1]!) / 2 : s.kind === 'roof' ? l - lo : (l - lo) / 2, step = k ? l - lines[k - 1]! : lines[1] ? lines[1] - l : hi - l, after = k < lines.length - 1 ? (lines[k + 1]! - l) / 2 : s.kind === 'roof' ? hi - l : Math.min(hi - l, step);
        for (const e of of.get(q.id) ?? []) areas.push({ surface: s.id, side: s.id.split('/').pop()!.replace(/^\w+\./, ''), kind: s.kind as 'roof' | 'wall', element: e.id, object: o.id, n: v3(s.n), width: before + after, from: loc(at(q, e.x0)), to: loc(at(q, e.x1)) });
      }
    }
  }
  const columns = mem.filter((q) => q.role === 'column' && Math.abs(F.get(q.id)!.ex.z) > 0.9 && supports.some((s) => cuts.get(q.id)!.some((c) => find(c.node) === find(s.node)))).map((q) => { const l = of.get(q.id)!, a = nodes.get(l[0]!.i)!, b = nodes.get(l[l.length - 1]!.j)!, flip = a.z > b.z; return { member: q.id, top: find(flip ? l[0]!.i : l[l.length - 1]!.j), bottom: find(flip ? l[l.length - 1]!.j : l[0]!.i), height: Math.abs(a.z - b.z) }; });
  const used = new Set([...elements, ...links].flatMap((e) => [find(e.i), find(e.j)]));
  const M: Omit<AnalysisModel, 'inputKey'> = {
    format: 'k27-model/3', units: { length: 'mm', force: 'N' }, modelKey: m.analysisKey, loadsKey: loadsKey(p), combos: plan(p.actions, shapes, noWind), actions: p.actions,
    nodes: Object.fromEntries([...nodes].filter(([k]) => used.has(k)).map(([k, q]) => [k, v3(q)])), sections,
    elements: elements.map((e) => ({ ...e, i: find(e.i), j: find(e.j) })), links: links.map((l) => ({ ...l, i: find(l.i), j: find(l.j) })), supports: supports.map((s) => ({ ...s, node: find(s.node) })),
    ends: ends.map(({ end, ...e }) => { if (e.link) return e; const l = of.get(e.member)!; return { ...e, element: (end === 'a' ? l[0]! : l[l.length - 1]!).id }; }),
    stubs: stubs.map((s) => ({ ...s, node: find(s.node) })), areas, shapes, noWind, columns,
  };
  return {
    model: { ...M, inputKey: inputKey(M) }, problems: [...new Set(problems)], notes: [...new Set(notes)],
  };
}

/** בנייה שאינה נכשלת: תקלה בתרגום נרשמת כבעיה, והמודל אינו מוכן להרצה */
export function tryBuild(p: Project, m: Source): Built {
  try { return buildAnalysisModel(p, m); } catch (e) {
    const M = { format: 'k27-model/3', modelKey: m.analysisKey, loadsKey: loadsKey(p), inputKey: '', combos: null, ends: [], shapes: [], noWind: [] } as unknown as AnalysisModel;
    return { model: M, problems: [`המודל החישובי לא נבנה: ${(e as Error).message}`], notes: [] };
  }
}
