import { dot, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import { newProject } from '../model/defaults';
import type { ConnChoice, Elem, Family, LibraryItem, Project } from '../model/types';
import type { Family as ProfileFamily } from '../profiles/library';
import { sec as secOf } from '../profiles/sec';
import { buildStructure, defaultParams, generatorOf } from '../structures';
import { faceJoint } from './conntype';
import { allElems, derive, type JointState } from './engine';
import { preferred, typesFor } from './registry';
import { isStudio } from './studio';
import { defaultTwin, isU } from './twin';
import type { Site } from './site';
import { TEMPLATES } from './templates';

/*
 * בחירת מחבר לפי מה שמחברים: איזה אלמנט, אל מה, ובאיזו צורת מפגש.
 * הרשימה כאן מתארת רק את המפגשים. מה מתאים לכל מפגש קובעים סוגי המחברים עצמם (fits), ולכן סוג חדש מופיע מיד.
 */
export type Kind = 'column' | 'beam' | 'purlin' | 'brace' | 'web' | 'fly' | 'hang';
export type Target = 'found' | 'column' | 'beam' | 'purlin' | 'brace' | 'chord';
export const KIND_LABEL: Record<Kind | Target, string> = { column: 'עמוד', beam: 'קורה', purlin: 'פטה', brace: 'אלכסון', web: 'מוט מסבך', fly: 'מוט תמיכה', hang: 'מוט תלייה', found: 'יסוד', chord: 'חגורה' };
const I: ProfileFamily[] = ['IPE', 'HEA', 'HEB', 'HEM'], H: ProfileFamily[] = ['SHS', 'RHS', 'CHS'];
/** הפרופילים שמקובלים בכל תפקיד, לבחירה במסך */
export const PROFILES: Record<Kind | Target, ProfileFamily[]> = { column: [...I, ...H], beam: [...I, 'UPN', ...H], purlin: ['Z', 'C', 'RHS', 'SHS', ...I], brace: ['L', 'UPN', ...H, 'RD'], web: [...H, 'L'], fly: ['L'], hang: ['L'], found: [], chord: [...H, ...I] };

export interface Relation {
  key: string; a: Kind; b: Target; name: string;
  /** המשפחה שהצומת שייך לה. null: אין עדיין פרט מוכן לסידור הזה */
  family: Family | null;
  /** פרופילי הדוגמה */
  pa: string; pb: string;
  /** האלמנטים של הדוגמה. A מתחבר אל B */
  elems: (a: string, b: string) => Elem[];
}
const el = (id: string, role: Elem['role'], profile: string, a: Vec3, b: Vec3, more: Partial<Elem> = {}): Elem => ({ id, role, profile, a, b, ...more });
const L = 1500, O = v3(0, 0, 0), hOf = (p: string) => secOf(p).h, stack = (a: string, b: string) => (hOf(a) + hOf(b)) / 2;
const colB = (b: string) => el('B', 'column', b, v3(0, 0, -L), v3(0, 0, L)), beamB = (b: string, role: Elem['role'] = 'beam') => el('B', role, b, v3(0, -L, 0), v3(0, L, 0));
/** מוט תמיכה או תלייה נלקח מסככה קטנה: המקום שלו תלוי בפטה ובקורה, והמחולל כבר יודע אותו */
function fromShed(role: 'fly' | 'hang', a: string, purlin: string | null, rafter: string | null): Elem[] {
  const g = generatorOf('shed'), all = buildStructure({ id: 'S', gen: 'shed', name: '', origin: O, rot: 0, params: { ...defaultParams(g), bays: [6000, 6000], span: 12000, lines: 0, ...(role === 'fly' ? { flyP: a } : { hangP: a }), ...(purlin ? { purlin, girt: purlin } : {}), ...(rafter ? { rafter } : {}) } }).elems.map(({ objId: _, ...e }) => e);
  const near = (p: Vec3, e: Elem) => { const d = sub(e.b, e.a), t = Math.max(0, Math.min(1, dot(sub(p, e.a), d) / (dot(d, d) || 1))), q = sub(p, { x: e.a.x + d.x * t, y: e.a.y + d.y * t, z: e.a.z + d.z * t }); return Math.hypot(q.x, q.y, q.z); };
  const want = (e: Elem) => (rafter || role === 'fly' ? e.role === 'rafter' || e.role === 'purlin' : e.role === 'girt');
  const rods = all.filter((e) => e.role === role), rod = rods.find((e) => [e.a, e.b].every((p) => all.some((q) => (q.role === 'purlin' || q.role === 'girt' || q.role === 'rafter') && near(p, q) < 420)) && all.some((q) => want(q) && (!rafter || q.role === 'rafter') && Math.min(near(e.a, q), near(e.b, q)) < 420)) ?? rods[0];
  return rod ? [rod, ...all.filter((q) => ['purlin', 'girt', 'rafter'].includes(q.role) && Math.min(near(rod.a, q), near(rod.b, q)) < 420)] : [];
}

export const RELATIONS: Relation[] = [
  { key: 'base', a: 'column', b: 'found', name: 'עומד על היסוד', family: 'base', pa: 'IPE300', pb: '', elems: (a) => [el('A', 'column', a, O, v3(0, 0, L))] },
  { key: 'cap', a: 'column', b: 'beam', name: 'הקורה עוברת מעל העמוד', family: 'cap', pa: 'HEA200', pb: 'IPE300', elems: (a, b) => [el('A', 'column', a, v3(0, 0, -L), O), el('B', 'beam', b, v3(-L, 0, hOf(b) / 2), v3(L, 0, hOf(b) / 2))] },
  { key: 'colSplice', a: 'column', b: 'column', name: 'המשך באותו קו', family: 'splice', pa: 'HEB240', pb: 'HEB240', elems: (a, b) => [el('A', 'column', a, v3(0, 0, L), v3(0, 0, 2 * L)), el('B', 'column', b, v3(0, 0, 2 * L), v3(0, 0, 3 * L))] },
  { key: 'beamColF', a: 'beam', b: 'column', name: 'לאגף העמוד', family: 'beamColumn', pa: 'IPE300', pb: 'HEB240', elems: (a, b) => [colB(b), el('A', 'beam', a, O, v3(L, 0, 0))] },
  { key: 'beamColW', a: 'beam', b: 'column', name: 'לגוף העמוד', family: 'beamColumn', pa: 'IPE200', pb: 'HEB300', elems: (a, b) => [colB(b), el('A', 'beam', a, O, v3(0, L, 0))] },
  { key: 'beamBeam', a: 'beam', b: 'beam', name: 'לצד הקורה', family: 'beamBeam', pa: 'IPE240', pb: 'IPE400', elems: (a, b) => [beamB(b), el('A', 'beam', a, O, v3(L, 0, 0))] },
  { key: 'splice', a: 'beam', b: 'beam', name: 'המשך באותו קו', family: 'splice', pa: 'IPE300', pb: 'IPE300', elems: (a, b) => [el('A', 'beam', a, v3(-L, 0, 0), O), el('B', 'beam', b, O, v3(L, 0, 0))] },
  { key: 'apex', a: 'beam', b: 'beam', name: 'רכס', family: 'apex', pa: 'IPE300', pb: 'IPE300', elems: (a, b) => [el('A', 'rafter', a, v3(-L, 0, -L / 10), O), el('B', 'rafter', b, O, v3(L, 0, -L / 10))] },
  { key: 'beamOver', a: 'beam', b: 'beam', name: 'אחת מעל השנייה', family: null, pa: 'IPE200', pb: 'IPE300', elems: (a, b) => [beamB(b), el('A', 'beam', a, v3(-L, 0, stack(a, b)), v3(L, 0, stack(a, b)))] },
  { key: 'purlinBeam', a: 'purlin', b: 'beam', name: 'רציפה מעל הקורה', family: 'seat', pa: 'Z200x70x20x2', pb: 'IPE300', elems: (a, b) => [beamB(b, 'rafter'), el('A', 'purlin', a, v3(-L, 0, stack(a, b)), v3(L, 0, stack(a, b)))] },
  { key: 'purlinBeam2', a: 'purlin', b: 'beam', name: 'שתי פטות נפגשות מעל הקורה', family: 'seat', pa: 'Z200x70x20x2', pb: 'IPE300', elems: (a, b) => { const z = stack(a, b); return [beamB(b, 'rafter'), el('A', 'purlin', a, v3(-L, 0, z), v3(0, 0, z)), el('A2', 'purlin', a, v3(0, 0, z), v3(L, 0, z))]; } },
  { key: 'girtCol', a: 'purlin', b: 'column', name: 'על פני העמוד', family: 'seat', pa: 'C200x80x25x3', pb: 'HEB240', elems: (a, b) => { const x = stack(a, b); return [colB(b), el('A', 'girt', a, v3(x, -L, 0), v3(x, L, 0), { up: v3(1, 0, 0) })]; } },
  { key: 'purlinSplice', a: 'purlin', b: 'purlin', name: 'המשך באותו קו', family: null, pa: 'Z200x70x20x2', pb: 'Z200x70x20x2', elems: (a, b) => [el('A', 'purlin', a, v3(-L, 0, 0), O), el('B', 'purlin', b, O, v3(L, 0, 0))] },
  { key: 'braceCol', a: 'brace', b: 'column', name: 'בזווית לעמוד', family: 'brace', pa: 'L70x7', pb: 'HEB240', elems: (a, b) => [colB(b), el('A', 'brace', a, O, v3(0, 1100, 1100))] },
  { key: 'braceCorner', a: 'brace', b: 'column', name: 'בפינה שבין העמוד לקורה', family: 'brace', pa: 'CHS88.9x4', pb: 'HEB240', elems: (a, b) => { const u = Math.SQRT1_2; return [el('B', 'column', b, v3(0, 0, -L), O), el('K', 'beam', 'IPE240', O, v3(2 * L, 0, 0)), el('A', 'brace', a, O, v3(1300, 0, -1300), { up: v3(u, 0, u) })]; } },
  { key: 'braceBeam', a: 'brace', b: 'beam', name: 'בזווית לקורה', family: 'brace', pa: 'L70x7', pb: 'IPE300', elems: (a, b) => [beamB(b, 'rafter'), el('A', 'brace', a, O, v3(1100, 1100, 0), { roll: 90 })] },
  { key: 'cross', a: 'brace', b: 'brace', name: 'הצטלבות', family: 'cross', pa: 'L70x7', pb: 'L70x7', elems: (a, b) => { const s = Math.SQRT1_2, y = 5 + secOf(a).b / 2, w = 5 + secOf(b).b / 2; return [el('A', 'brace', a, v3(-1000, y, -1000), v3(1000, y, 1000), { up: v3(-s, 0, s) }), el('B', 'brace', b, v3(-1000, -w, 1000), v3(1000, -w, -1000), { up: v3(-s, 0, -s) })]; } },
  { key: 'web', a: 'web', b: 'chord', name: 'אל חגורת המסבך', family: 'web', pa: 'SHS80x4', pb: 'SHS120x5', elems: (a, b) => [{ ...el('B', 'chord', b, v3(-L, 0, 0), v3(L, 0, 0)), ...(isU(b) ? { twin: defaultTwin() } : {}) }, el('A', 'web', a, O, v3(500, 0, 900))] },
  { key: 'flyPurlin', a: 'fly', b: 'purlin', name: 'לגוף הפטה', family: 'fly', pa: 'L60x6', pb: 'Z260x67x24x3', elems: (a, b) => fromShed('fly', a, b, null) },
  { key: 'flyBeam', a: 'fly', b: 'beam', name: 'לאגף הפנימי של הקורה', family: 'fly', pa: 'L60x6', pb: 'IPE450', elems: (a, b) => fromShed('fly', a, null, b) },
  { key: 'hangPurlin', a: 'hang', b: 'purlin', name: 'לאגף הפטה', family: 'hang', pa: 'L60x6', pb: 'Z260x67x24x3', elems: (a, b) => fromShed('hang', a, b, null) },
  { key: 'hangBeam', a: 'hang', b: 'beam', name: 'מתחת לקורת הגג', family: 'hang', pa: 'L60x6', pb: 'IPE450', elems: (a, b) => fromShed('hang', a, null, b) },
];
export const relation = (key: string): Relation => RELATIONS.find((r) => r.key === key)!;
export const targetsOf = (a: Kind): Target[] => [...new Set(RELATIONS.filter((r) => r.a === a).map((r) => r.b))];
export const relationsOf = (a: Kind, b: Target): Relation[] => RELATIONS.filter((r) => r.a === a && r.b === b);
const PURLIN = new Set(['purlin', 'girt']);

/** צורת המפגש של צומת קיים, כדי שהבחירה במסך כבר תהיה מלאה */
export function relationAt(s: Site): Relation {
  const main = s.main?.role;
  const key = ((): string => {
    switch (s.family) {
      case 'base': return 'base';
      case 'cap': return 'cap';
      case 'splice': return s.sec.role === 'column' ? 'colSplice' : 'splice';
      case 'beamColumn': return faceJoint(s).face.kind === 'web' ? 'beamColW' : 'beamColF';
      case 'beamBeam': return 'beamBeam';
      case 'apex': return 'apex';
      case 'seat': return main === 'column' ? 'girtCol' : s.sec2 ? 'purlinBeam2' : 'purlinBeam';
      case 'brace': return s.mate ? 'braceCorner' : main === 'column' ? 'braceCol' : 'braceBeam';
      case 'cross': return 'cross';
      case 'web': return 'web';
      case 'fly': return main && PURLIN.has(main) ? 'flyPurlin' : 'flyBeam';
      case 'hang': return main && PURLIN.has(main) ? 'hangPurlin' : 'hangBeam';
    }
  })();
  return relation(key);
}

export interface Sample { local: Project; id: string | null }
/** פרויקט קטן עם הצומת לדוגמה, בערכי התקן ובפלדה של הפרויקט הנוכחי */
export function sample(r: Relation, pa: string, pb: string, p?: Project): Sample {
  const local: Project = { ...newProject(), ...(p ? { settings: p.settings, basis: p.basis } : {}), elements: r.elems(pa, pb) };
  if (!r.family) return { local, id: null };
  const all = [...derive(local, true).joints.values()].filter((j) => j.family === r.family && relationAt(j.site).key === r.key);
  return { local, id: all[0]?.id ?? null };
}

export interface Fit { key: string; name: string; desc: string; kind: 'type' | 'template' | 'library'; choice: ConnChoice; /** למה הפרט אינו מתאים כאן. null: מתאים */ why: string | null; auto: boolean }
/** כל הפרטים של המשפחה, עם מי שמתאים ומי שלא. הפרט שהתוכנה בוחרת לבד מסומן וראשון */
export function fitsAt(s: Site, library: LibraryItem[] = []): Fit[] {
  const first = preferred(s).find((k) => { const t = typesFor(s.family).find((x) => x.key === k); return !!t && !t.fits(s); });
  const types = typesFor(s.family);
  const out: Fit[] = [
    ...types.filter((t) => t.key !== 'custom' && !isStudio(t.key)).map((t): Fit => ({ key: t.key, name: t.name, desc: t.desc, kind: 'type', choice: { type: t.key }, why: t.fits(s), auto: t.key === first })),
    ...TEMPLATES.filter((t) => t.families.includes(s.family)).map((t): Fit => { const why = t.fits(s); return { key: `tpl:${t.key}`, name: t.name, desc: t.desc, kind: 'template', choice: why ? { type: 'custom' } : t.make(s), why, auto: false }; }),
    ...library.filter((x) => x.family === s.family).map(({ id, name, family: _, ...c }): Fit => { const t = types.find((q) => q.key === c.type); return { key: `lib:${id}`, name, desc: 'פרט של החברה', kind: 'library', choice: { ...structuredClone(c), label: name }, why: t ? t.fits(s) : 'סוג המחבר אינו קיים בגרסה זו', auto: false }; }),
  ];
  return [...out.filter((x) => x.auto), ...out.filter((x) => !x.auto)];
}

/** צמתים בפרויקט עם אותה צורת מפגש ואותם פרופילים */
export const sameAs = (joints: Iterable<JointState>, r: Relation, pa: string, pb: string): string[] => [...joints].filter((j) => j.family === r.family && j.site.sec.profile === pa && (!pb || j.site.main?.profile === pb) && relationAt(j.site).key === r.key).map((j) => j.id);

/** פרויקט של צומת אחד בלבד, עם אלמנטים מקוצרים סביבו. לתמונה של הפרט */
export function cutout(local: Project, id: string, choice: ConnChoice | null): { p: Project; id: string } | null {
  // המידות של הפרט עצמו, כולל ברירות המחדל שלו: ברך ארוכה צריכה קורה ארוכה בתמונה
  const j = derive(choice ? { ...local, joints: { ...local.joints, [id]: choice } } : local, true).joints.get(id); if (!j) return null;
  const s = j.site, keep = new Set([s.sec.id, s.main?.id, s.sec2?.id, j.type?.corner ? s.mate?.id : undefined]), hL = Number(j.params.hL) || 0, R = Math.max(430, 1.5 * Math.max(...[s.sec, s.main, s.sec2, j.type?.corner ? s.mate : undefined].flatMap((m) => (m ? [secOf(m.profile).h] : []))) + 220, hL ? hL + 450 : 0);
  const clip = (e: Elem): Elem => { const d = norm(sub(e.b, e.a)), len = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y, e.b.z - e.a.z), t = Math.max(0, Math.min(len, dot(sub(s.p, e.a), d))), at = (k: number): Vec3 => { const q = scale(d, k); return { x: e.a.x + q.x, y: e.a.y + q.y, z: e.a.z + q.z }; }, lo = Math.max(0, t - R), hi = Math.min(len, t + R); return { ...e, a: at(lo), b: at(hi) }; };
  const els = allElems(local).filter((e) => keep.has(e.id)).map(clip); if (els.length < keep.size - (keep.has(undefined) ? 1 : 0)) return null;
  return { p: { ...local, objects: [], overrides: {}, splices: {}, elements: els, joints: choice ? { [id]: choice } : local.joints[id] ? { [id]: local.joints[id]! } : {}, autoConnect: true }, id };
}
