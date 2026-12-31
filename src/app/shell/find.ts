import { jointName, ROLE_NAME } from '../../connect/engine';
import { FAMILY_NAME } from '../../connect/registry';
import { sheetSet, type SheetRef } from '../../drawing/set';
import { effectiveGrid } from '../../model/grid';
import { fabrication, openJoint, setUi, shownInput, viewApi, type State } from '../store';

/** חיפוש בפרויקט: מספר חלק, ציר, פרופיל, קוד מחבר ושרטוט. קריאה בלבד: תוצאה בוחרת או פותחת, ואינה משנה את המודל. */
export interface Hit { id: string; group: string; name: string; sub: string; /** התאמה מלאה מוצגת לפני הפעולות */ exact: boolean; run: () => void }
let of: { m: object; l: Hit[] } | null = null;

function index(s: State): Hit[] {
  if (of?.m === s.m) return of.l;
  const l: Hit[] = [], { m } = s, p = shownInput(s), add = (group: string, id: string, name: string, sub: string, run: () => void) => { l.push({ id: `${group}:${id}`, group, name, sub, exact: false, run }); };
  const pick = (ids: string[]) => { setUi({ ws: 'model', jointId: null, partId: null, tool: null, lib: null, sel: ids, objId: null }); viewApi.zoom?.(); };
  const by = <T,>(a: T[], k: (x: T) => string) => { const g = new Map<string, T[]>(); for (const x of a) { const q = g.get(k(x)); if (q) q.push(x); else g.set(k(x), [x]); } return g; };
  const g = effectiveGrid(p), axis = (k: 'x' | 'y') => g[k].forEach((a) => add('צירים', `${k}${a.pos}`, `ציר ${a.label}`, 'חתך בציר', () => setUi({ ws: 'model', jointId: null, partId: null, lib: null, view: { k, at: a.pos } }))); axis('x'); axis('y');
  for (const z of g.levels) if (z.z > 0) add('צירים', `z${z.z}`, `מפלס ${(z.z / 1000).toFixed(2)}`, 'תוכנית', () => setUi({ ws: 'model', jointId: null, partId: null, lib: null, view: { k: 'plan', z: z.z }, level: z.z }));
  for (const [k, e] of by(m.elems, (x) => x.profile)) add('פרופילים', k, k, `${e.length} אלמנטים`, () => pick(e.map((x) => x.id)));
  for (const [k, e] of by(m.elems, (x) => x.role)) add('פרופילים', `role-${k}`, ROLE_NAME[e[0]!.role], `${e.length} אלמנטים`, () => pick(e.map((x) => x.id)));
  for (const [k, j] of by([...m.joints.values()].filter((x) => x.type), (x) => `${x.type!.key}|${jointName(x)}`)) add('מחברים', k, jointName(j[0]!), `${j[0]!.type!.key}, ${FAMILY_NAME[j[0]!.family]}, ${j.length}`, () => openJoint(j[0]!.id));
  const open = (r: SheetRef) => () => setUi({ ws: 'sheets', jointId: null, partId: null, lib: null, tool: null, sheetId: r.id });
  try {
    const f = fabrication();
    for (const [k, q] of by(f.parts, (x) => x.mark)) { const ids = q.map((x) => x.memberId), el = ids.filter((x) => m.byId.get(x)?.role), first = m.byId.get(ids[0]!); add('חלקים', k, k, `${q[0]!.desc}, ${q.length} יח'`, () => (el.length ? pick(el) : first?.connId ? (openJoint(first.connId), setUi({ partId: first.id })) : pick([]))); }
    for (const r of sheetSet(p, m, f)) { if (r.kind === 'joint' && r.joints?.[0]) add('מחברים', r.number, r.number, `${r.title}, ${r.sub}`, () => openJoint(r.joints![0]!)); add('שרטוטים', r.id, r.kind === 'part' ? `שרטוט ${r.number}` : r.kind === 'assembly' ? `שרטוט מכלול ${r.number}` : `${r.number} ${r.title}`, r.sub, open(r)); }
  } catch { /* המספור לא הושלם. שאר החיפוש פועל */ }
  of = { m, l }; return l;
}
export function find(s: State, q: string, max = 24): Hit[] {
  const t = q.trim().toLowerCase().replace(/^ציר\s+/, ''), w = q.trim().toLowerCase().split(/\s+/).filter(Boolean); if (!t || s.busy || s.failed) return [];
  const rank = (h: Hit) => (h.exact ? 0 : h.name.toLowerCase().startsWith(w[0]!) ? 1 : 2);
  return index(s).filter((h) => { const x = `${h.name} ${h.sub} ${h.group}`.toLowerCase(); return w.every((k) => x.includes(k)); })
    .map((h) => { const n = h.name.toLowerCase(); return { ...h, exact: n === t || n === `ציר ${t}` || h.id.toLowerCase().startsWith(`${h.group}:${t}|`) }; })
    // אות בודדת מתאימה כמעט לכל דבר, ולכן מוצגת רק התאמה מלאה
    .filter((h) => t.length > 1 || h.exact).sort((a, b) => rank(a) - rank(b)).slice(0, max);
}
