import { add, v3, type Vec3 } from '../core/vec';
import type { Elem, Project, StructObj } from '../model/types';
import { sec } from '../profiles/sec';
import { lineIds } from './axes';
import { bays, bracingOf, defaultBracing, drawBay, ENDS, floorKey, rowsOf, seeded, wallRows, type Bay, type Bracing } from './bracing';
import { gapName, halfOf, jambFor, misfit, type Gap, type GapList, type GapSize } from './gaps';
import { skeletonOf } from './frames';
import { fullPlan, nodeKey, prune, regrid, segKey, solve, type Beam, type Cell, type Col, type Plan } from './plan';
import { buildStructure, keepIds } from './index';
import { Builder, cum, divide, Reader } from './kit';
import { roofLine, roofNodes, roofRows, shed, tiersAt } from './shed';
import { bayKey, cellKey, colKey, customize, kneeKey, parseLayout, splitsOf, transverse, trussDefault, type ShedLayout, type WallMode } from './shed-layout';

/*
 * סימון על המודל: כל מקום שאפשר לשים בו חיזוק הוא משבצת. בוחרים כלי, ולחיצה על משבצת מוסיפה או מסירה.
 * הנתונים נשארים בהגדרות המבנה (layout בסככה, bracing בשלד קומות), ולכן החיזוק זז עם הצירים. באלמנטים חופשיים נוספים אלמנטים.
 */
export type Mark = 'X' | 'B' | 'beam' | 'truss' | 'knee' | 'roof' | 'rtruss' | 'omit' | 'clad' | 'over' | 'door' | 'window' | 'opening' | 'rows' | 'col' | 'main' | 'infill' | 'deck';
export const MARKS: readonly { k: Mark; name: string; hint: string }[] = [
  { k: 'col', name: 'עמוד', hint: 'באיזה צומת צירים עומד עמוד, מאיזה מפלס ועד איזה מפלס' },
  { k: 'main', name: 'קורה ראשית', hint: 'קורה בין שני עמודים. בלי עמוד באמצע היא רציפה עד התמיכה הבאה' },
  { k: 'infill', name: 'קורות משנה', hint: 'קורות בתוך שדה, בכיוון ובמרווח שבוחרים' },
  { k: 'deck', name: 'רצפה', hint: 'השדות שמכוסים ברצפה. העומס עובר לקורות שמתחתיה' },
  { k: 'X', name: 'אלכסון X', hint: 'שני אלכסונים בין עמודים סמוכים' },
  { k: 'B', name: 'אגד B', hint: 'קורה אופקית עם אלכסון קצר בכל צד' },
  { k: 'beam', name: 'קורת המשך', hint: 'קורת האגד נמשכת למפתח הבא, בלי אלכסונים' },
  { k: 'truss', name: 'מסבך בקיר', hint: 'מסבך בראש המפתח, במקום אגד B' },
  { k: 'knee', name: 'אלכסון פינה', hint: 'בין העמוד לקורה, בפינה אחת' },
  { k: 'roof', name: 'קשירת גג', hint: 'אלכסונים במישור הגג או התקרה' },
  { k: 'rtruss', name: 'מסבך גג', hint: 'מסגרת שלמה הופכת למסבך' },
  { k: 'clad', name: 'חיפוי קיר', hint: 'סוגרים או פותחים חלקי קיר, בהיקף ובפנים' },
  { k: 'door', name: 'דלת או שער', hint: 'פתח מהרצפה בקיר מחופה, עם עמודונים ומשקוף' },
  { k: 'window', name: 'חלון', hint: 'פתח בקיר מחופה, עם עמודונים, סף ומשקוף' },
  { k: 'opening', name: 'פתח חופשי', hint: 'פתח בלי דלת. ברוח הוא תמיד פתוח' },
  { k: 'rows', name: 'מיקום פטות', hint: 'הגובה או המרחק של כל פטה בקיר ובגג' },
  { k: 'over', name: 'קורה מעל עמוד', hint: 'הקורה רציפה ועוברת מעל ראש העמוד. בשאר הצמתים העמוד רציף והקורה מתחברת לצדו' },
  { k: 'omit', name: 'ביטול עמוד', hint: 'עמוד פנימי יורד, וקורה נושאת במקומו' },
];
export const markName = (k: string) => MARKS.find((x) => x.k === k)?.name ?? k;
const WALL: readonly Mark[] = ['X', 'B', 'beam', 'truss'], isWall = (k: Mark): k is 'X' | 'B' | 'beam' | 'truss' => WALL.includes(k);

export type { Gap };
export const isGap = (k: Mark): k is Gap['kind'] => k === 'door' || k === 'window' || k === 'opening';
const FRAME = ['col', 'main', 'infill', 'deck'] as const;
/** מה שבונה את השלד עצמו, לפי סדר ההקמה */
export const isFrame = (k: Mark): k is (typeof FRAME)[number] => (FRAME as readonly Mark[]).includes(k);
/** cell: המפתח כולו. strip, part: המקום בחלוקה לחלקים. surf: המשטח שהחלק שייך אליו.
 * on: הכלי הזה כבר כאן. other: יש כאן חיזוק אחר, ולחיצה תחליף אותו. why: אי אפשר כאן */
export interface Spot { cell: string; strip: string; part: [number, number]; surf?: string; id: string; /** ריק: אלמנטים חופשיים */ obj: string; key: string; name: string; group: string; /** קו פנימי, מוסתר בתצוגת החוץ */ inner: boolean; polys: Vec3[][]; shade: 0 | 1; on: boolean; other?: string; why?: string; /** פתח קיים, והמקום שבו הוא יושב */ room?: Room }
export interface Room { id: string; g: Gap; /** רוחב המפתח מציר לציר, וגובהו */ L: number; H: number; /** פני העמודים */ from: number; to: number; /** הגובה הפנוי */ top: number }
export const LETTER = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
/** הגדרות לאלמנטים חופשיים, שאין להם מבנה שיחזיק אותן */
export interface FreeSet extends Bracing { brace: string; /** מה הלחיצה הבאה שמה */ brush?: Brush }
export interface Brush { col: Col; main: Beam; infill: Cell }
export const newBrush = (): Brush => ({ col: {}, main: {}, infill: {} });
export const freeSet = (): FreeSet => ({ ...defaultBracing(), brace: 'L80x8' });

const world = (o: StructObj) => { const a = (o.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return (p: Vec3): Vec3 => add(o.origin, v3(p.x * c - p.y * s, p.x * s + p.y * c, p.z)); };
const shade = (...n: number[]) => (n.reduce((a, b) => a + b, 0) % 2) as 0 | 1;
/** המשבצת של פינה גדולה מעט מהאלכסון עצמו, כדי שיהיה קל ללחוץ */
const corner = (q: Bay, e: 'a' | 'b', c: Bracing) => { const s = (x: number) => (e === 'a' ? x : q.L - x), r = Math.min(q.L / 2 - 50, Math.max(900, q.fc + c.kneeRun)), z = q.z1 - sec(q.beam).h / 2, lo = Math.max(q.z0 + 200, z - Math.max(900, c.kneeDrop + 200)); return [q.at(s(0), lo), q.at(s(r), lo), q.at(s(r), z), q.at(s(0), z)]; };
const rect = (q: Bay) => [q.at(0, q.z0), q.at(q.L, q.z0), q.at(q.L, q.z1), q.at(0, q.z1)];

/** אילו כלים יש למבנה הזה */
export const marksFor = (gen: string | null): Mark[] => (gen === 'shed' ? MARKS.map((x) => x.k).filter((k) => k !== 'over' && !isFrame(k)) : gen === null ? ['X', 'B', 'beam', 'truss', 'knee'] : ['building', 'platform', 'rack'].includes(gen) ? [...FRAME.filter((k) => gen !== 'rack' || k === 'col' || k === 'main'), 'X', 'B', 'beam', 'truss', 'knee', 'roof', 'clad', 'door', 'window', 'opening', 'rows', 'over'] : []);

/** לכל מפתח שנגעו בו: אילו חלקים מסומנים אחרי השינוי */
function parted(all: Spot[], keys: string[], on: boolean): [string, Set<string>, Spot[]][] {
  const hit = new Set(keys); return [...new Set(all.filter((s) => hit.has(s.key)).map((s) => s.cell))].map((cell) => { const l = all.filter((s) => s.cell === cell); return [cell, new Set(l.filter((s) => (hit.has(s.key) ? on : s.on)).map((s) => s.key)), l]; });
}
/** משטחים שכובו בלשונית המעטפת */
type Off = Record<string, boolean>;
const offOf = (p: Project): Off => Object.fromEntries(Object.entries(p.surfaces).map(([k, s]) => [k, s.on === false]));

// ───────── סככה ─────────
function shedOf(o: StructObj) {
  const r = new Reader(o, shed.params), parsed = parseLayout(o.params.layout); if (parsed.error) return null;
  const n = r.num('nspan'), fk = r.keys('bays'), ys = cum(r.spans('bays')), cfg = customize(parsed.layout, r.str('braced'), fk, n), w = transverse(r.num('span'), n, cfg), xs = cum(w), mono = r.str('roof') === 'mono';
  const posts = xs.slice(0, -1).flatMap((x, i) => divide(x, xs[i + 1]!, r.num('postStep')).slice(1, -1)), gable = r.bool('gable'), pk = lineIds(o, gable ? 'G' : 'GI', posts).ids;
  return { r, posts, pk, gable, n, fk, ys, cfg, w, xs, mono, top: roofLine(mono, r.num('height'), r.num('slope') / 100, xs), raw: parsed.layout };
}
function shedSpots(o: StructObj, t: Mark, off: Off): Spot[] {
  const q = shedOf(o); if (!q) return []; const { r, posts, pk, gable, n, fk, ys, cfg, xs, w, mono, top } = q, W = world(o), L = fk.length - 1, out: Spot[] = [];
  const put = (key: string, name: string, group: string, polys: Vec3[][], s: 0 | 1, on: boolean, x: { inner?: boolean; other?: string | undefined; why?: string | false | undefined; cell?: string; strip?: string; part?: [number, number]; room?: Room | undefined; surf?: string } = {}) => out.push({ cell: x.cell ?? key, strip: x.strip ?? x.cell ?? key, part: x.part ?? [0, 1], ...(x.surf ? { surf: `${o.id}/${x.surf}` } : {}), ...(x.room ? { room: x.room } : {}), id: `${o.id}|${key}`, obj: o.id, key, name, group, inner: !!x.inner, polys: polys.map((a) => a.map(W)), shade: s, on, ...(x.other ? { other: x.other } : {}), ...(x.why ? { why: x.why } : {}) });
  const gone = (i: number, f: number) => !!cfg.omit[colKey(i, fk[f]!)], between = (f: number) => `בין ציר ${f + 1} ל-${f + 2}`;
  if (isWall(t)) for (const i of [0, n]) for (let f = 0; f < L; f++) {
    const key = cellKey(i, fk[f]!, fk[f + 1]!), v = cfg.walls[key] ?? 'none', x = xs[i]!;
    const m = t === 'X' ? tiersAt(r, mono && i > 0, top(x), ys[f + 1]! - ys[f]!) : 1;
    for (let k = 0; k < m; k++) put(m > 1 ? `${key}:${k}` : key, `קיר ${LETTER(i)}, ${between(f)}${m > 1 ? `, מקטע ${k + 1} מלמטה` : ''}`, `קיר ${LETTER(i)}`, [[v3(x, ys[f]!, (top(x) * k) / m), v3(x, ys[f + 1]!, (top(x) * k) / m), v3(x, ys[f + 1]!, (top(x) * (k + 1)) / m), v3(x, ys[f]!, (top(x) * (k + 1)) / m)]], shade(f, k), v === t && !(t === 'X' && cfg.skip[`w:${key}:${k}`]), { cell: key, part: [k, m], other: v !== 'none' && v !== t ? v : undefined, why: (gone(i, f) || gone(i, f + 1)) ? 'עמוד שבוטל בקצה המפתח' : t === 'X' && Object.values(cfg.gaps).some((g) => g.cell === key) && 'יש כאן דלת או חלון. מסירים אותם קודם' });
  }
  if (t === 'rows') for (const s of sidesOf(o)) rowTiles(s, (key, name, poly, on, sh) => put(key, name, s.name, [poly], sh, on, { cell: s.key }));
  if (t === 'roof') { const planes = mono ? [{ k: 'S', name: 'שיפוע', a: 0, b: xs[n]! }] : w.flatMap((v, i) => [{ k: `L${i}`, name: n > 1 ? `שיפוע שמאל ${i + 1}` : 'שיפוע שמאל', a: xs[i]!, b: xs[i]! + v / 2 }, { k: `R${i}`, name: n > 1 ? `שיפוע ימין ${i + 1}` : 'שיפוע ימין', a: xs[i + 1]!, b: xs[i]! + v / 2 }]), wide = Math.min(...ys.slice(1).map((y, f) => y - ys[f]!));
    for (const g of planes) { const dir = Math.sign(g.b - g.a), len = Math.abs(g.b - g.a), nodes = roofNodes(cfg.roofParts, sec(r.str('column')).h / 2, len, (gable ? posts : []).map((x) => (x - g.a) * dir), wide), m = nodes.length - 1;
      for (let f = 0; f < L; f++) { const cell = bayKey(fk[f]!, fk[f + 1]!); for (let k = 0; k < m; k++) { const a = g.a + dir * (k ? nodes[k]! : 0), c = g.a + dir * (k < m - 1 ? nodes[k + 1]! : len), key = `${cell}:${g.k}:${k}`; put(key, `גג, ${between(f)}, ${g.name}${m > 1 ? `, חלק ${k + 1} מהקיר` : ''}`, n > 1 || !mono ? g.name : 'גג', [[v3(a, ys[f]!, top(a) + 60), v3(c, ys[f]!, top(c) + 60), v3(c, ys[f + 1]!, top(c) + 60), v3(a, ys[f + 1]!, top(a) + 60)]], shade(f, k, g.k[0] === 'R' ? 1 : 0), !!cfg.roofs[cell] && !cfg.skip[`r:${key}`], { cell, strip: `${cell}:${g.k}`, part: [k, m] }); } } } }
  if (t === 'clad' || isGap(t)) {
    const cuts = splitsOf(cfg.cladParts, cfg.cladLow, r.num('height')), R = cuts.length + 1, sr = sec(r.str('rafter')).h, part = (k: number) => (R === 1 ? '' : k === 0 ? ', למטה' : k === R - 1 ? ', למעלה' : `, חלק ${k + 1}`);
    /** at: נקודה לאורך הקיר. mid: שבירת הרכס בתוך המשבצת */
    const tiles = (cell: string, name: string, group: string, at: (s: number, z: number) => Vec3, a: number, b: number, mid: number[], hi: (s: number) => number, s0: number, inner: boolean, surf: string, why?: string | false) => { if (isGap(t)) { const shut = (k: number) => (inner ? !!cfg.inner[`${cell}:${k}`] : !cfg.open[`${cell}:${k}`]) && (inner || !off[`${o.id}/${surf}`]), edge = (inner ? sec(r.str('column')) : sec(r.str('column'))).h / 2, flat = Math.min(hi(a), hi(b)); gapTiles(cfg, t, { cell, a, L: b - a, edge: [edge, edge], top: inner ? flat - 300 : flat - 300, jamb: 2 * halfOf(inner ? cfg.rail : jambFor(cfg.jamb, 120)), z: [0, ...cuts, flat], shut, why: (why || '') || (!inner && cfg.walls[cell] === 'X' ? 'יש כאן אלכסון X. מסירים אותו קודם' : '') }, (key, text, l, h, c, z, on, other, bad, room) => put(key, `${name}${text}`, group, [[at(l, c), at(h, c), at(h, z), at(l, z)]], shade(s0, key.length), on, { inner, cell, surf, other, why: bad, room })); return; } for (let k = 0; k < R; k++) { const lo = k ? cuts[k - 1]! : 0, H = (s: number) => (k < R - 1 ? Math.min(cuts[k]!, hi(s)) : hi(s)), up = [a, ...mid.filter((s) => s > a + 1 && s < b - 1), b].reverse(); put(`${cell}:${k}`, `${name}${part(k)}`, group, [[at(a, lo), at(b, lo), ...up.map((s) => at(s, H(s)))]], shade(s0, k), inner ? !!cfg.inner[`${cell}:${k}`] : !cfg.open[`${cell}:${k}`] && !off[`${o.id}/${surf}`], { inner, cell, part: [k, R], surf, why }); } };
    const tall = (x: number) => top(x), und = (x: number) => top(x) - sr, ridge = mono ? [] : w.map((v, i) => xs[i]! + v / 2), sup = [...xs, ...(gable ? posts : [])].sort((a, b) => a - b), all = [...xs, ...posts].sort((a, b) => a - b), kx = (x: number) => (x === 0 ? 'L' : pk[posts.indexOf(x)] ?? `C${xs.indexOf(x)}`);
    for (const i of [0, n]) for (let f = 0; f < L; f++) tiles(cellKey(i, fk[f]!, fk[f + 1]!), `קיר ${LETTER(i)}, ${between(f)}`, `קיר ${LETTER(i)}`, (s, z) => v3(xs[i]!, s, z), ys[f]!, ys[f + 1]!, [], () => top(xs[i]!), f, false, i ? 'wall.R' : 'wall.L');
    for (const [s, f, name] of [['F', 0, 'חזית קדמית'], ['B', L, 'חזית אחורית']] as const) sup.slice(1).forEach((x, i) => tiles(`${s}:${kx(sup[i]!)}`, `${name}, חלק ${i + 1}`, name, (u, z) => v3(u, ys[f]!, z), sup[i]!, x, [...xs, ...ridge].sort((a, b) => a - b), tall, i, false, `wall.${s}`));
    for (let f = 1; f < L; f++) all.slice(1).forEach((x, i) => tiles(`T:${fk[f]!}:${kx(all[i]!)}`, `קיר פנימי במסגרת ${f + 1}, חלק ${i + 1}`, `פנים, מסגרת ${f + 1}`, (u, z) => v3(u, ys[f]!, z), all[i]!, x, [...xs, ...ridge].sort((a, b) => a - b), und, i, true, `in.T.${fk[f]!}.${kx(all[i]!)}`, cfg.roofTrusses[fk[f]!] ? 'במסגרת הזו יש מסבך גג' : xs.some((_, j) => [-1, 1].some((d) => cfg.knees[kneeKey(j, fk[f]!, d)])) ? 'במסגרת הזו יש אלכסוני פינה' : xs.some((_, j) => gone(j, f)) && 'במסגרת הזו בוטל עמוד'));
    for (let i = 1; i < n; i++) for (let f = 0; f < L; f++) tiles(`A:${cellKey(i, fk[f]!, fk[f + 1]!)}`, `קיר פנימי בציר ${LETTER(i)}, ${between(f)}`, `פנים, ציר ${LETTER(i)}`, (s, z) => v3(xs[i]!, s, z), ys[f]!, ys[f + 1]!, [], () => und(xs[i]!), f, true, `in.A.${i}.${fk[f]!}`, (gone(i, f) || gone(i, f + 1)) && 'עמוד שבוטל בקצה המפתח');
  }
  const knees = (f: number) => xs.some((_, i) => [-1, 1].some((d) => cfg.knees[kneeKey(i, fk[f]!, d)])), line = (f: number) => ({ group: `מסגרת ${f + 1}`, inner: f > 0 && f < L });
  if (t === 'knee') fk.forEach((k, f) => xs.forEach((x, i) => { for (const d of [-1, 1]) {
    if ((i === 0 && d < 0) || (i === n && d > 0)) continue;
    const key = kneeKey(i, k, d), half = w[d < 0 ? i - 1 : i]! * (mono ? 1 : 0.5), run = Math.min(half, Math.max(900, cfg.kneeRun)), lo = Math.max(200, top(x) - Math.max(900, cfg.kneeDrop + 200)), g = line(f);
    put(key, `מסגרת ${f + 1}, ציר ${LETTER(i)}${xs.length > 2 ? (d < 0 ? ', שמאל' : ', ימין') : ''}`, g.group, [[v3(x, ys[f]!, lo), v3(x + d * run, ys[f]!, lo), v3(x + d * run, ys[f]!, top(x + d * run)), v3(x, ys[f]!, top(x))]], shade(f, i), !!cfg.knees[key], { inner: g.inner, why: cfg.roofTrusses[k] ? 'במסגרת הזו יש מסבך גג' : gone(i, f) && 'העמוד בוטל' });
  } }));
  if (t === 'rtruss') fk.forEach((k, f) => { const g = line(f), d = cfg.roofTrusses[k]?.depth ?? 1200, c = mono ? xs : xs.flatMap((x, i) => (i < n ? [x, x + w[i]! / 2] : [x])); put(k, `מסגרת ${f + 1}`, g.group, c.slice(1).map((b, i) => { const a = c[i]!; return [v3(a, ys[f]!, top(a) - d), v3(b, ys[f]!, top(b) - d), v3(b, ys[f]!, top(b)), v3(a, ys[f]!, top(a))]; }), shade(f), !!cfg.roofTrusses[k], { inner: g.inner, why: knees(f) ? 'במסגרת הזו יש אלכסוני פינה' : xs.some((_, i) => gone(i, f)) && 'במסגרת הזו בוטל עמוד' }); });
  if (t === 'omit') xs.forEach((x, i) => fk.forEach((k, f) => { if (f === 0 || f === L) return; const key = colKey(i, k), v = cfg.omit[key], wall = [f - 1, f].some((b) => (cfg.walls[cellKey(i, fk[b]!, fk[b + 1]!)] ?? 'none') !== 'none'); put(key, `עמוד ${LETTER(i)}${f + 1}`, `ציר ${LETTER(i)}`, [[v3(x, ys[f]! - 450, 0), v3(x, ys[f]! + 450, 0), v3(x, ys[f]! + 450, top(x)), v3(x, ys[f]! - 450, top(x))]], shade(f), !!v, { inner: i > 0 && i < n, why: !v && (wall ? 'חיזוק קיר נשען על העמוד הזה' : cfg.roofTrusses[k] && 'במסגרת הזו יש מסבך גג') }); }));
  return out;
}
function shedMark(o: StructObj, t: Mark, keys: string[], on: boolean): StructObj {
  const q = shedOf(o); if (!q) return o; const c: ShedLayout = structuredClone(isWall(t) || t === 'roof' ? q.cfg : q.raw);
  // X וגג: מפתח מסומן, פחות המקטעים שהוסרו ממנו
  if (t === 'X' || t === 'roof') { c.roofEven ||= t === 'roof'; for (const [cell, set, l] of parted(shedSpots(o, t, {}), keys, on)) { if (t === 'X') c.walls[cell] = set.size ? 'X' : 'none'; else c.roofs[cell] = set.size > 0; const key = (s: Spot) => (t === 'X' ? `w:${cell}:${s.part[0]}` : `r:${s.key}`); for (const s of l) if (set.size && !set.has(s.key)) c.skip[key(s)] = true; else delete c.skip[key(s)]; } keys = []; }
  for (const k of keys) {
    if (isWall(t)) { c.walls[k] = on ? t : 'none'; for (const s of Object.keys(c.skip)) if (s.startsWith(`w:${k}:`)) delete c.skip[s]; }
    else if (isGap(t)) c.gaps = withGap(c, t, k, on, shedSpots(o, t, {}));
    else if (t === 'rows') return setRows(o, k, on);
    else if (t === 'clad') { const inner = /^[TA]:/.test(k), d = inner ? c.inner : c.open; if (on === inner) d[k] = true; else delete d[k]; }
    else if (t === 'knee') { if (on) c.knees[k] = true; else delete c.knees[k]; } else if (t === 'rtruss') { if (on) c.roofTrusses[k] = trussDefault(); else delete c.roofTrusses[k]; } else if (on) c.omit[k] = 'beam'; else delete c.omit[k];
  }
  return { ...o, params: { ...o.params, layout: JSON.stringify(c) } };
}

// ───────── שלד קומות ─────────
function frameOf(o: StructObj) { const s = skeletonOf(o); if (!s) return null; const r = s.bracing ? bracingOf(s.bracing) : { cfg: seeded(s, s.braced) }; return r.error ? null : { s, c: r.cfg }; }
function baySpots(list: { q: Bay; group: string; inner: boolean; name: string; shade: 0 | 1 }[], t: Mark, obj: string, W: (p: Vec3) => Vec3, c: Bracing, wall: (q: Bay) => WallMode, knee: (q: Bay, e: 'a' | 'b') => boolean, walled: (q: Bay) => string = () => ''): Spot[] {
  return list.flatMap((l): Spot[] => {
    const v = wall(l.q), w = walled(l.q) ? { why: walled(l.q) } : {}, base = { cell: l.q.key, strip: l.q.key, part: [0, 1] as [number, number], obj, group: l.group, inner: l.inner };
    if (isWall(t)) return [{ ...base, id: `${obj}|${l.q.key}`, key: l.q.key, name: l.name, polys: [rect(l.q).map(W)], shade: l.shade, on: v === t, ...(v !== 'none' && v !== t ? { other: v } : {}), ...(ENDS.some((e) => knee(l.q, e)) ? { why: 'יש כאן אלכסוני פינה. מסירים אותם קודם' } : w) }];
    return ENDS.map((e) => ({ ...base, id: `${obj}|${l.q.key}:${e}`, key: `${l.q.key}:${e}`, name: `${l.name}, ${e === 'a' ? 'תחילת המפתח' : 'סוף המפתח'}`, polys: [corner(l.q, e, c).map(W)], shade: l.shade, on: knee(l.q, e), ...(v !== 'none' ? { why: `יש כאן ${markName(v)}. מסירים אותו קודם` } : w) }));
  });
}
const same = (a: object, b: object) => { const f = (x: object) => JSON.stringify(Object.entries(x).filter(([, v]) => v !== undefined && v !== '').sort()); return f(a) === f(b); };
/** עמודים, קורות, קורות משנה ורצפות. brush: מה הלחיצה שמה, ומה שכבר קיים אחרת מוצג כ"אחר" */
function buildSpots(o: StructObj, t: (typeof FRAME)[number], brush: Brush): Spot[] {
  const f = frameOf(o); if (!f) return []; const { s, c } = f, W = world(o), plan = c.plan ?? fullPlan(s), S = s.solved ?? solve(s, plan, c.over), m2 = (z: number) => `+${(z / 1000).toFixed(2)}`, lv = (k: number) => `מפלס ${m2(s.zs[k]!)}`, last = s.zs.length - 1, out: Spot[] = [];
  const put = (key: string, name: string, group: string, polys: Vec3[][], sh: 0 | 1, now: object | undefined, want: object, x: { inner?: boolean; why?: string; cell?: string } = {}) => { const on = !!now && same(now, want); out.push({ cell: x.cell ?? key, strip: key, part: [0, 1], id: `${o.id}|${key}`, obj: o.id, key, name, group, inner: !!x.inner, polys: polys.map((a) => a.map(W)), shade: sh, on, ...(now && !on ? { other: t } : {}), ...(!now && x.why ? { why: x.why } : {}) }); };
  if (t === 'col') {
    const w = brush.col, b = w.base === undefined ? -1 : s.zk.indexOf(w.base), e = w.top === undefined ? last : s.zk.indexOf(w.top);
    s.xs.forEach((x, i) => s.ys.forEach((y, j) => { const now = plan.cols[nodeKey(s.xk[i]!, s.yk[j]!)], q = S.col(i, j), z0 = q ? (q.b < 0 ? 0 : s.zs[q.b]!) : b < 0 ? 0 : s.zs[b] ?? 0, z1 = s.zs[q ? q.t : e] ?? s.zs[last]!, r = 380, why = e <= b ? 'ראש העמוד חייב להיות מעל הבסיס שלו' : b >= 0 && !S.through(i, j, b) ? `העמוד עומד על ${lv(b)}, ואין שם קורה רציפה שתישא אותו` : ''; put(nodeKey(s.xk[i]!, s.yk[j]!), `עמוד ${LETTER(i)}${j + 1}${q ? `, ${q.p}, עד ${m2(z1)}` : ''}`, 'עמודים', [[v3(x - r, y - r, z0 + 20), v3(x + r, y - r, z0 + 20), v3(x + r, y + r, z0 + 20), v3(x - r, y + r, z0 + 20)], [v3(x - 190, y, z0), v3(x + 190, y, z0), v3(x + 190, y, z1), v3(x - 190, y, z1)], [v3(x, y - 190, z0), v3(x, y + 190, z0), v3(x, y + 190, z1), v3(x, y - 190, z1)]], shade(i, j), now, w, why ? { why } : {}); })); return out;
  }
  s.zs.forEach((z, k) => {
    const inner = k > 0, zk = s.zk[k]!; if (t === 'main') {
      for (const d of ['X', 'Y'] as const) { const at = d === 'X' ? s.xs : s.ys, lines = d === 'X' ? s.ys : s.xs, N = at.length - 1, ak = d === 'X' ? s.xk : s.yk, lk = d === 'X' ? s.yk : s.xk, ax = (n: number) => (d === 'X' ? LETTER(n) : String(n + 1));
        lines.forEach((c0, l) => {
          const node = (n: number): [number, number] => (d === 'X' ? [n, l] : [l, n]), rest = (n: number) => { const t0 = S.through(...node(n), k); return S.sup(...node(n), k) || (!!t0 && t0 !== d); };
          // בקצה בלי עמוד: הקורה הניצבת יכולה לשאת, אם יש לה עמודים בשני הצדדים
          const could = (n: number) => { const [i, j] = node(n), has = (s1: 1 | -1) => { for (let m = l + s1; m >= 0 && m < lines.length; m += s1) if (d === 'X' ? S.sup(i, m, k) : S.sup(m, j, k)) return true; return false; }; return has(1) && has(-1); };
          for (let n = 0; n < N;) { let e = n + 1; while (e < N && !rest(e)) e++; const keys = Array.from({ length: e - n }, (_, m) => segKey(d, zk, lk[l]!, ak[n + m]!)), vals = keys.map((q) => plan.beams[q]), now = vals.every(Boolean) ? vals[0] : undefined, why = [n, e].some((m) => !rest(m) && !could(m)) ? 'אין בקצה עמוד או קורה שתישא את הקורה הזו' : '', a = at[n]! + 250, q = at[e]! - 250, P = (u: number, v: number, h: number) => (d === 'X' ? v3(u, c0 + v, h) : v3(c0 + v, u, h)), h = 330;
            put(`${keys[0]!}~${e - n}`, `${lv(k)}, ציר ${d === 'X' ? l + 1 : LETTER(l)}, ${ax(n)}–${ax(e)}${now ? `, ${S.prof(d, k, l, n)}` : ''}`, lv(k), [[P(a, -h, z + 25), P(q, -h, z + 25), P(q, h, z + 25), P(a, h, z + 25)], [P(a, 0, z - h), P(q, 0, z - h), P(q, 0, z + 25), P(a, 0, z + 25)]], shade(n, l, d === 'X' ? 0 : 1), now, brush.main, { inner, ...(why ? { why } : {}) }); n = e; }
        }); }
      return;
    }
    s.xs.slice(1).forEach((x1, i) => s.ys.slice(1).forEach((y1, j) => {
      const key = floorKey(zk, s.xk[i]!, s.yk[j]!), x0 = s.xs[i]!, y0 = s.ys[j]!, g = 130, w = brush.infill, cell = plan.cells[key], ok = S.held(k, i, j, t === 'infill' && !w.none ? w.dir ?? 'Y' : undefined), why = ok ? '' : t === 'deck' ? 'אין קורות ראשיות שהרצפה תישען עליהן' : `אין קורות ראשיות בשני הקצוות של קורות המשנה. מוסיפים אותן, או מחליפים כיוון`;
      put(key, `${lv(k)}, ${LETTER(i)}–${LETTER(i + 1)}, ${j + 1}–${j + 2}`, lv(k), [[v3(x0 + g, y0 + g, z + 30), v3(x1 - g, y0 + g, z + 30), v3(x1 - g, y1 - g, z + 30), v3(x0 + g, y1 - g, z + 30)]], shade(i, j), t === 'deck' ? (plan.deck[key] ? {} : undefined) : cell, t === 'deck' ? {} : w, { inner, ...(why ? { why } : {}) });
    }));
  });
  return out;
}
function buildMark(o: StructObj, t: (typeof FRAME)[number], keys: string[], on: boolean, brush: Brush): StructObj {
  const f = frameOf(o); if (!f) return o; const c = structuredClone(f.c), p = (c.plan ??= fullPlan(f.s)), set = <T extends object>(d: Record<string, T>, k: string, v: T) => { if (on) d[k] = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '')) as T; else delete d[k]; };
  for (const k of keys) {
    if (t === 'col') set(p.cols, k, brush.col); else if (t === 'infill') set(p.cells, k, brush.infill); else if (t === 'deck') { if (on) p.deck[k] = true; else delete p.deck[k]; }
    else { const [first, n] = k.split('~') as [string, string], a = first.split(':') as ['X' | 'Y', string, string, string], ak = a[0] === 'X' ? f.s.xk : f.s.yk, i = ak.indexOf(a[3]); for (let m = 0; m < Number(n); m++) set(p.beams, segKey(a[0], a[1], a[2], ak[i + m]!), brush.main); }
  }
  return settle(o, f.s, f.c, c);
}
type Cfg = Bracing;
/** אחרי שינוי בשלד: מה שאיבד תמיכה יורד, וגם החיזוקים, החיפוי והפתחים שישבו במפתח שכבר אינו קיים */
function settle(o: StructObj, s: NonNullable<ReturnType<typeof frameOf>>['s'], was: Cfg, c: Cfg): StructObj {
  c.plan = prune(s, c.plan!, c.over).plan; const list = (x: Cfg) => bays({ ...s, ...(x.plan ? { solved: solve(s, x.plan, x.over) } : { solved: undefined as never }) }), now = new Set(list(c).map((q) => q.key)), old = new Set(list(was).map((q) => q.key)), dead = (k: string) => { const b = k.split(':').slice(0, 4).join(':'); return old.has(b) && !now.has(b); };
  for (const d of [c.walls, c.knees, c.clad] as Record<string, unknown>[]) for (const k of Object.keys(d)) if (dead(k)) delete d[k]; for (const [k, g] of Object.entries(c.gaps)) if (dead(g.cell)) delete c.gaps[k];
  const S = solve(s, c.plan, c.over); for (const k of Object.keys(c.floors)) { const [z, x, y] = k.split(':') as [string, string, string], a = [s.zk.indexOf(z), s.xk.indexOf(x), s.yk.indexOf(y)] as const; if (a.every((n) => n >= 0) && !(S.held(...a, 'X') && S.held(...a, 'Y'))) delete c.floors[k]; }
  return { ...o, params: { ...o.params, bracing: JSON.stringify(c) } };
}
/** שינוי בצירים או במפלסים: מה שנוסף מקבל את מה שיש לידו */
export function regridded(old: StructObj, now: StructObj): StructObj {
  const a = old.gen === 'shed' ? null : frameOf(old), b = a?.c.plan ? skeletonOf({ ...now, params: { ...now.params, bracing: '' } }) : null; if (!a || !b) return now; const c = structuredClone(a.c); c.plan = prune(b, regrid(a.s, b, c.plan!), c.over).plan; return { ...now, params: { ...now.params, bracing: JSON.stringify(c) } };
}
/** המזהים הקבועים של המפלסים, כמו שהתוכנית שומרת אותם */
export const levelKeys = (o: StructObj): string[] => frameOf(o)?.s.zk ?? [];
export const planOf = (o: StructObj): Plan | null => { const f = o.gen === 'shed' ? null : frameOf(o); return f ? f.c.plan ?? fullPlan(f.s) : null; };
/** עומס רצפה במפלס אחד. null: לפי ההגדרות ההנדסיות */
export function setLoad(o: StructObj, zk: string, v: { g?: number; q?: number } | null): StructObj { const f = frameOf(o); if (!f) return o; const c = structuredClone(f.c); c.plan ??= fullPlan(f.s); if (v) c.plan.loads[zk] = v; else delete c.plan.loads[zk]; return { ...o, params: { ...o.params, bracing: JSON.stringify(c) } }; }
function frameSpots(o: StructObj, t: Mark, off: Off): Spot[] {
  const f = frameOf(o); if (!f) return []; const { s, c } = f, W = world(o), lv = (k: number) => `מפלס ${(s.zs[k]! / 1000).toFixed(2)}`;
  if (t === 'roof') return s.zs.flatMap((z, k) => s.xs.slice(1).flatMap((x1, i) => s.ys.slice(1).flatMap((y1, j) => Array.from({ length: c.floorParts }, (_, m): Spot => { const N = c.floorParts, cell = floorKey(s.zk[k]!, s.xk[i]!, s.yk[j]!), key = N > 1 ? `${cell}:${m}` : cell, d = (x1 - s.xs[i]!) / N, x0 = s.xs[i]! + d * m, x2 = x0 + d, y0 = s.ys[j]!; return { cell, strip: cell, part: [m, N], id: `${o.id}|${key}`, obj: o.id, key, name: `${lv(k)}, ${LETTER(i)}–${LETTER(i + 1)}, ${j + 1}–${j + 2}${N > 1 ? `, חלק ${m + 1}` : ''}`, group: lv(k), inner: k < s.zs.length - 1, polys: [[v3(x0, y0, z + 20), v3(x2, y0, z + 20), v3(x2, y1, z + 20), v3(x0, y1, z + 20)].map(W)], shade: shade(i * N + m, j), on: !!c.floors[cell] && !c.skip[`${cell}:${m}`] }; }))));
  if (t === 'over') return s.zs.flatMap((z, k) => s.xs.flatMap((x, i) => s.ys.flatMap((y, j) => (['X', 'Y'] as const).map((d): Spot => {
    const node = floorKey(s.zk[k]!, s.xk[i]!, s.yk[j]!), key = `${node}:${d}`, v = c.over[node], X = d === 'X', at = X ? s.xs : s.ys, n = X ? i : j, l = at[n]!, a = n ? Math.max(l - 900, (l + at[n - 1]!) / 2 + 50) : l - 300, e = n < at.length - 1 ? Math.min(l + 900, (l + at[n + 1]!) / 2 - 50) : l + 300, [me, other] = [sec(X ? s.beamX : s.beamY).h, sec(X ? s.beamY : s.beamX).h], P = (u: number, h: number) => W(X ? v3(u, y, h) : v3(x, u, h)), name = X ? 'קורות לרוחב' : 'קורות לאורך';
    return { cell: node, strip: key, part: [0, 1], id: `${o.id}|${key}`, obj: o.id, key, name: `עמוד ${LETTER(i)}${j + 1}, ${lv(k)}, ${X ? 'הקורה לרוחב' : 'הקורה לאורך'}`, group: name, inner: false, polys: [[P(a, z - 800), P(e, z - 800), P(e, z + 60), P(a, z + 60)]], shade: shade(i, j, X ? 0 : 1), on: v === d, ...(v && v !== d ? { other: 'over' } : {}), ...(other > me ? { why: 'הקורה הניצבת גבוהה יותר ונתקעת בעמוד. בוחרים לה פרופיל נמוך יותר' } : {}) };
  }))));
  const list = bays(s).map((q) => { const n = (q.dir === 'X' ? s.ys : s.xs).length - 1, axis = q.dir === 'X' ? String(q.line + 1) : LETTER(q.line), to = (i: number) => (q.dir === 'X' ? LETTER(i) : String(i + 1)); return { q, group: `ציר ${axis}`, inner: q.line > 0 && q.line < n, name: `ציר ${axis}, ${to(q.i)}–${to(q.i + 1)}, קומה ${q.k + 1}`, shade: shade(q.i, q.k) }; });
  const has = (q: Bay, e: 'a' | 'b') => !!c.knees[`${q.key}:${e}`];
  if (t === 'rows') return sidesOf(o).flatMap((d) => { const out: Spot[] = []; rowTiles(d, (key, name, poly, on, sh) => out.push({ cell: d.key, strip: key, part: [0, 1], id: `${o.id}|${key}`, obj: o.id, key, name, group: d.name, inner: false, polys: [poly.map(W)], shade: sh, on })); return out; });
  if (isGap(t)) return list.flatMap(({ q, group, inner, name, shade: sh }) => { const out: Spot[] = [], v = c.walls[q.key] ?? 'none', surf = `${o.id}/${inner ? `in.${q.key.replace(/:/g, '.')}` : `wall.${q.dir}${(q.dir === 'X' ? s.yk : s.xk)[q.line]!}`}`, z = rowsOf(c, q.z0, q.z1).map((x) => x - q.z0), col = sec(s.column), depth = q.dir === 'X' ? col.b : col.h;
    gapTiles(c, t, { cell: q.key, a: 0, L: q.L, edge: [q.fc, q.fc], top: q.z1 - q.z0 - (inner ? q.deep : sec(q.beam).h) - sec(inner ? c.rail : c.girt).b - 15, jamb: 2 * halfOf(inner ? c.rail : jambFor(c.jamb, depth)), z, shut: (r) => !!c.clad[`${q.key}:${r}`] && !off[surf], why: v !== 'none' ? `יש כאן ${markName(v)}. מסירים אותו קודם` : ENDS.some((e) => has(q, e)) ? 'יש כאן אלכסוני פינה. מסירים אותם קודם' : '' }, (key, text, l, h, lo, hi, on, other, why, room) => out.push({ ...(room ? { room } : {}), cell: q.key, strip: q.key, part: [0, 1], surf, id: `${o.id}|${key}`, obj: o.id, key, name: `${name}${text}`, group, inner, polys: [[q.at(l, q.z0 + lo), q.at(h, q.z0 + lo), q.at(h, q.z0 + hi), q.at(l, q.z0 + hi)].map(W)], shade: sh, on, ...(other ? { other } : {}), ...(why ? { why } : {}) })); return out; });
  if (t === 'clad') return list.flatMap(({ q, group, inner, name, shade: sh }) => { const z = rowsOf(c, q.z0, q.z1), N = z.length - 1, v = c.walls[q.key] ?? 'none', surf = `${o.id}/${inner ? `in.${q.key.replace(/:/g, '.')}` : `wall.${q.dir}${(q.dir === 'X' ? s.yk : s.xk)[q.line]!}`}`, why = !inner ? '' : v !== 'none' ? `יש כאן ${markName(v)}. מסירים אותו קודם` : ENDS.some((e) => has(q, e)) ? 'יש כאן אלכסוני פינה. מסירים אותם קודם' : '';
    return z.slice(1).map((hi, k): Spot => { const top = inner && k === N - 1 ? hi - q.deep : hi, lo = z[k]!, key = `${q.key}:${k}`; return { cell: q.key, strip: q.key, part: [k, N], surf, id: `${o.id}|${key}`, obj: o.id, key, name: `${name}${N === 1 ? '' : k === 0 ? ', למטה' : k === N - 1 ? ', למעלה' : `, חלק ${k + 1}`}`, group, inner, polys: [[q.at(0, lo), q.at(q.L, lo), q.at(q.L, top), q.at(0, top)].map(W)], shade: shade(sh, k), on: !!c.clad[key] && !off[surf], ...(why ? { why } : {}) }; }); });
  const walled = (q: Bay) => (Object.values(c.gaps).some((g) => g.cell === q.key) ? 'יש כאן דלת או חלון. מסירים אותם קודם' : q.line > 0 && q.line < (q.dir === 'X' ? s.ys : s.xs).length - 1 && Array.from({ length: c.cladParts }, (_, k) => k).some((k) => c.clad[`${q.key}:${k}`]) ? 'יש כאן קיר פנימי. פותחים אותו קודם' : '');
  return baySpots(list, t, o.id, W, c, (q) => c.walls[q.key] ?? 'none', has, walled);
}
function frameMark(o: StructObj, t: Mark, keys: string[], on: boolean, brush?: Brush): StructObj {
  if (isFrame(t)) return buildMark(o, t, keys, on, brush ?? newBrush());
  const f = frameOf(o); if (!f) return o; const c = structuredClone(f.c);
  if (t === 'roof') { for (const [cell, set, l] of parted(frameSpots(o, t, {}), keys, on)) { if (set.size) c.floors[cell] = true; else delete c.floors[cell]; for (const s of l) if (set.size && !set.has(s.key)) c.skip[`${cell}:${s.part[0]}`] = true; else delete c.skip[`${cell}:${s.part[0]}`]; } keys = []; }
  if (isGap(t)) { for (const k of keys) c.gaps = withGap(c, t, k, on, frameSpots(o, t, {})); keys = []; }
  if (t === 'rows') return keys.length ? setRows(o, keys[0]!, on) : o;
  if (t === 'over') { for (const k of keys) { const node = k.slice(0, -2); if (on) c.over[node] = k.slice(-1) as 'X' | 'Y'; else delete c.over[node]; } keys = []; }
  for (const k of keys) { if (isWall(t)) { if (on) c.walls[k] = t; else delete c.walls[k]; } else { const d = t === 'knee' ? c.knees : c.clad; if (on) d[k] = true; else delete d[k]; } }
  return { ...o, params: { ...o.params, bracing: JSON.stringify(c) } };
}

// ───────── פתחים ─────────
interface GapCfg { gaps: Record<string, Gap>; gapSize: Record<Gap['kind'], GapSize> }
/** משבצת קיר מתחלקת לאורכה למקומות, ופתח קיים הוא משבצת בגודלו. x נמדד מתחילת המשבצת */
function gapTiles(c: GapCfg & { gapCols?: number }, t: Gap['kind'], q: { cell: string; a: number; L: number; edge: [number, number]; top: number; jamb: number; z: number[]; shut: (r: number) => boolean; why: string }, f: (key: string, text: string, l: number, h: number, lo: number, hi: number, on: boolean, other: string | undefined, why: string | undefined, room?: Room) => void): void {
  const mine: GapList = Object.entries(c.gaps).filter(([, g]) => g.cell === q.cell), size = c.gapSize[t], hi = q.z[q.z.length - 1]!, all = mine.map(([id, g], i) => ({ id, g, i }));
  for (const { id, g, i } of all) f(`${q.cell}~${id}`, `, ${gapName(g.kind)}${mine.length > 1 ? ` ${i + 1}` : ''}`, q.a + g.x, q.a + g.x + g.w, g.z, Math.min(hi, g.z + g.h), g.kind === t, g.kind === t ? undefined : g.kind, misfit(g, q.edge[0], q.L - q.edge[1], q.top, mine.filter(([x]) => x !== id), q.jamb), { id, g, L: q.L, H: hi, from: q.edge[0], to: q.L - q.edge[1], top: q.top });
  const from = q.edge[0], free = q.L - q.edge[0] - q.edge[1], need = size.w + 2 * q.jamb, n = Math.max(1, Math.min(c.gapCols ?? 1, Math.floor(free / need)));
  for (let k = 0; k < n; k++) {
    const l = from + (free * k) / n, h = from + (free * (k + 1)) / n, g = place(t, q.cell, (l + h) / 2, size); if (mine.some(([, o]) => o.x + o.w / 2 > l && o.x + o.w / 2 < h)) continue;
    const open = q.z.slice(1).some((z, r) => !q.shut(r) && g.z < z && g.z + g.h > q.z[r]!);
    f(`${q.cell}~@${k}~${Math.round(g.x)}`, n > 1 ? `, מקום ${k + 1}` : '', q.a + l, q.a + h, 0, hi, false, undefined, q.why || (open ? 'הקיר פתוח כאן. קודם סוגרים אותו בחיפוי קיר' : misfit(g, from, q.L - q.edge[1], q.top, mine, q.jamb)));
  }
}
const place = (kind: Gap['kind'], cell: string, mid: number, s: GapSize): Gap => ({ kind, cell, x: Math.round((mid - s.w / 2) / 10) * 10, z: s.z, w: s.w, h: s.h });
function withGap(c: GapCfg, t: Gap['kind'], key: string, on: boolean, _all: Spot[]): Record<string, Gap> {
  const [cell, id, x] = key.split('~') as [string, string, string?], gaps = { ...c.gaps }; if (!on) { delete gaps[id]; return gaps; }
  if (!id.startsWith('@')) { gaps[id] = { ...gaps[id]!, kind: t }; return gaps; } let n = 1; while (gaps[`g${n}`]) n++; const s = c.gapSize[t]; gaps[`g${n}`] = { kind: t, cell, x: Number(x), z: s.z, w: s.w, h: s.h }; return gaps;
}
const cfgOf = (o: StructObj) => (o.gen === 'shed' ? shedOf(o)?.raw : frameOf(o)?.c);
/** הפתחים של המבנה */
export const gapsOfObj = (o: StructObj): GapList => Object.entries(cfgOf(o)?.gaps ?? {});
/** שינוי מידה או מקום של פתח אחד */
export function setGap(o: StructObj, id: string, d: Partial<Gap>): StructObj { const c = cfgOf(o), g = c?.gaps[id]; return g ? put(o, { gaps: { ...c!.gaps, [id]: { ...g, ...d } } }) : o; }

/** הצומת של השלד שבו נמצאת הנקודה, ומי יכול להמשיך בו. X, Y: הקורה לרוחב או לאורך */
export function overAt(o: StructObj, at: Vec3): { node: string; now: 'col' | 'X' | 'Y'; can: { d: 'X' | 'Y'; spot: Spot }[] } | null {
  const f = o.gen === 'shed' ? null : frameOf(o); if (!f) return null; const W = world(o), { s, c } = f, near = (l: number[], v: (x: number) => Vec3, tol: number) => l.findIndex((x) => { const q = v(x); return Math.abs(q.x - at.x) + Math.abs(q.y - at.y) + Math.abs(q.z - at.z) < tol; });
  for (const [i, x] of s.xs.entries()) for (const [j, y] of s.ys.entries()) { const k = near(s.zs, (z) => W(v3(x, y, z)), 900); if (k < 0) continue; const node = floorKey(s.zk[k]!, s.xk[i]!, s.yk[j]!); return { node, now: c.over[node] ?? 'col', can: frameSpots(o, 'over', {}).filter((q) => q.cell === node).map((spot) => ({ d: spot.key.slice(-1) as 'X' | 'Y', spot })) }; }
  return null;
}

// ───────── מיקום פטות ─────────
/** קו של פטות: קיר או שיפוע. at: מיקום לאורך הפטה ולאורך החלוקה. גג נמדד במעלה השיפוע מהמרזב */
export interface RowSide { key: string; name: string; roof: boolean; own: boolean; rows: number[]; len: number; /** המרחק הקטן בין פטות */ min: number; span: [number, number]; at: (s: number, z: number) => Vec3 }
export function sidesOf(o: StructObj): RowSide[] {
  if (o.gen !== 'shed') { const f = frameOf(o); if (!f) return []; const { s, c } = f, b = sec(c.girt).b, H = s.zs[s.zs.length - 1]!; return (['X', 'Y'] as const).flatMap((dir) => { const lines = dir === 'X' ? s.ys : s.xs, along = dir === 'X' ? s.xs : s.ys; return [0, lines.length - 1].flatMap((l): RowSide[] => { const lk = (dir === 'X' ? s.yk : s.xk)[l]!; if (!Object.keys(c.clad).some((k) => { const a = k.split(':'); return a[0] === dir && a[2] === lk; })) return []; const w = wallRows(s, c, dir, l); return [{ key: `${dir}${lk}`, name: `ציר ${dir === 'X' ? l + 1 : LETTER(l)}`, roof: false, own: w.own, rows: w.rows.map((q) => q.z), len: H, min: b + 30, span: [along[0]!, along[along.length - 1]!], at: (u, z) => (dir === 'X' ? v3(u, lines[l]!, z) : v3(lines[l]!, u, z)) }]; }); }); }
  const q = shedOf(o); if (!q) return []; const { r, raw, xs, ys, w, mono, top, posts, gable, n } = q, sr = sec(r.str('rafter')), sl = r.num('slope') / 100, cos = 1 / Math.hypot(1, sl), drop = sr.h / 2 / cos, W = xs[n]!, L = ys[ys.length - 1]!, out: RowSide[] = [];
  const pur = sec(r.str('purlin')), rs = (k: 'L' | 'R', g: { a: number; b: number; key: string }, name: string) => { const X = { a: g.a === 0 ? g.a - raw.left : g.a === W ? g.a + raw.right : g.a, b: mono && g.b === W ? g.b + raw.right : g.b }, dir = Math.sign(g.b - g.a), px = roofRows(r, raw, g, X, gable ? posts : []).px; out.push({ key: `P${k}`, name, roof: true, own: raw.purlins[k].mode !== 'legacy', rows: px.map((x) => Math.abs(x - X.a) / cos), len: Math.abs(X.b - X.a) / cos, min: pur.b + 20, span: [0, L], at: (u, d) => { const x = X.a + dir * d * cos; return v3(x, u, top(x) + pur.h); } }); };
  if (mono) rs('L', { key: 'S', a: 0, b: W }, 'גג'); else { rs('L', { key: 'L0', a: 0, b: w[0]! / 2 }, 'שיפוע שמאל'); rs('R', { key: 'R0', a: xs[1]!, b: w[0]! / 2 }, 'שיפוע ימין'); }
  if (!r.bool('girts')) return out; const b = sec(r.str('girt')).b, step = r.num('girtStep'), lv = (lim: number) => { const l: number[] = []; for (let z = Math.min(step, 1200); z < lim; z += step) l.push(z); return l; };
  for (const [k, x] of [['L', 0], ['R', W]] as const) { const lim = top(x) - drop - sr.h / 2 - 150, l = raw.rows[k] ?? lv(lim); if (!raw.rows[k] && r.bool('girtTop') && lim - (l[l.length - 1] ?? 0) > 400) l.push(lim); out.push({ key: k, name: k === 'L' ? 'קיר A' : `קיר ${LETTER(n)}`, roof: false, own: !!raw.rows[k], rows: [...l], len: lim + 150, min: b + 30, span: [0, L], at: (u, z) => v3(x, u, z) }); }
  if (gable) for (const [k, y] of [['F', 0], ['B', L]] as const) { const zMax = Math.max(...xs.map(top), mono ? 0 : r.num('height') + Math.max(...w) * sl / 2), sup = [...xs, ...posts], l = (raw.rows[k] ?? lv(zMax)).filter((z) => raw.rows[k] || sup.filter((x) => top(x) - drop - sr.h / 2 > z + b).length > 1); out.push({ key: k, name: k === 'F' ? 'חזית קדמית' : 'חזית אחורית', roof: false, own: !!raw.rows[k], rows: [...l], len: zMax - sr.h, min: b + 30, span: [0, W], at: (u, z) => v3(u, y, z) }); }
  return out;
}
function rowTiles(s: RowSide, f: (key: string, name: string, poly: Vec3[], on: boolean, sh: 0 | 1) => void): void {
  const strip = (a: number, b: number) => [s.at(s.span[0], a), s.at(s.span[1], a), s.at(s.span[1], b), s.at(s.span[0], b)], m = (v: number) => (v / 1000).toFixed(2);
  s.rows.forEach((z, i) => { const t = 90, prev = s.rows[i - 1]; f(`${s.key}#${i}`, `${s.name}, פטה ${i + 1}, ${m(z)} מ' ${s.roof ? 'מהמרזב' : 'מהקרקע'}${prev === undefined ? '' : `, ${m(z - prev)} מ' מהפטה שלפניה`}`, strip(Math.max(0, z - t), z + t), true, 0); if (prev !== undefined && z - prev > 2 * s.min + 2 * t) f(`${s.key}+${i}`, `${s.name}, מרווח ${m(z - prev)} מ'`, strip(prev + t, z - t), false, (i % 2) as 0 | 1); });
}
/** שמירת המיקומים של קו אחד. null: חזרה לחלוקה האוטומטית */
export function putRows(o: StructObj, side: string, rows: number[] | null): StructObj {
  const c = cfgOf(o); if (!c) return o; const l = rows?.map((z) => Math.round(z * 10) / 10);
  if (side[0] === 'P' && o.gen === 'shed') { const k = side[1] as 'L' | 'R', q = (c as ShedLayout).purlins; return put(o, { purlins: { ...q, [k]: l ? { ...q[k], mode: 'manual', measure: 'slope', start: 'eave', first: 0, last: 0, stations: l.join(' ') } : { ...q[k], mode: 'legacy' } } }); }
  const next = { ...c.rows }; if (l) next[side] = l; else delete next[side]; return put(o, { rows: next });
}
function setRows(o: StructObj, key: string, on: boolean): StructObj {
  const m = key.match(/^(\w+)([#+])(\d+)$/), s = m && sidesOf(o).find((x) => x.key === m[1]); if (!m || !s) return o; const i = Number(m[3]), l = [...s.rows];
  if (m[2] === '+' && on) l.splice(i, 0, (l[i - 1]! + l[i]!) / 2); else if (m[2] === '#' && !on) l.splice(i, 1); else return o; return putRows(o, s.key, l);
}

// ───────── אלמנטים חופשיים ─────────
const FREE = 'BW.', freeId = (beam: string) => `${FREE}${beam}.`;
/** מפתחות בין עמודים שצוירו או נוצרו מאזורים: קורה אופקית ששני קצותיה בעמודים */
export function freeBays(es: Elem[]): { q: Bay; u: Vec3; line: number }[] {
  const cols = es.filter((e) => e.role === 'column' && Math.hypot(e.a.x - e.b.x, e.a.y - e.b.y) < 5).map((e) => ({ e, x: e.a.x, y: e.a.y, lo: Math.min(e.a.z, e.b.z), hi: Math.max(e.a.z, e.b.z), s: sec(e.profile) }));
  const at = (p: Vec3) => cols.find((c) => p.z > c.lo + 200 && p.z < c.hi + c.s.h && Math.hypot(c.x - p.x, c.y - p.y) <= Math.max(c.s.h, c.s.b) / 2 + 40);
  const beams = es.filter((e) => (e.role === 'beam' || e.role === 'rafter') && !e.id.startsWith(FREE) && Math.abs(e.a.z - e.b.z) < 5).flatMap((e) => { const a = at(e.a), b = at(e.b); return a && b && a !== b && Math.hypot(a.x - b.x, a.y - b.y) > 800 ? [{ e, a, b }] : []; });
  const same = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y) < 5;
  return beams.map(({ e, a, b }) => {
    const L = Math.hypot(b.x - a.x, b.y - a.y), u = v3((b.x - a.x) / L, (b.y - a.y) / L, 0), h = sec(e.profile).h, z1 = e.a.z + h / 2;
    const below = beams.filter((o) => o.e !== e && ((same(o.a, a) && same(o.b, b)) || (same(o.a, b) && same(o.b, a))) && o.e.a.z < e.a.z - 800).map((o) => o.e.a.z + sec(o.e.profile).h / 2), z0 = below.length ? Math.max(...below) : Math.min(...cols.filter((c) => same(c, a) || same(c, b)).map((c) => c.lo));
    const up = a.e.up ?? v3(1, 0, 0), along = Math.abs(up.x * u.x + up.y * u.y) > 0.7, deep = Math.max(...beams.filter((o) => Math.abs(o.e.a.z - e.a.z) < 400 && [o.a, o.b].some((c) => same(c, a) || same(c, b))).map((o) => sec(o.e.profile).h));
    return { u, line: Math.abs(u.x) >= Math.abs(u.y) ? a.y : a.x, q: { key: e.id, dir: Math.abs(u.x) >= Math.abs(u.y) ? 'X' : 'Y', k: below.length, line: 0, i: 0, at: (s, z) => v3(a.x + u.x * s, a.y + u.y * s, z), L, z0, z1, beam: e.profile, deep, fc: (along ? a.s.h : a.s.b) / 2 } satisfies Bay };
  });
}
function freeSpots(es: Elem[], t: Mark, c: FreeSet): Spot[] {
  if (t === 'roof' || t === 'rtruss' || t === 'omit' || t === 'clad' || t === 'over' || isFrame(t) || isGap(t) || t === 'rows') return [];
  const l = freeBays(es), ids = new Set(es.filter((e) => e.id.startsWith(FREE)).map((e) => e.id)), lines = (d: 'X' | 'Y') => [...new Set(l.filter((x) => x.q.dir === d).map((x) => Math.round(x.line / 10)))].sort((a, b) => a - b), at = { X: lines('X'), Y: lines('Y') };
  const has = (q: Bay, m: string) => ids.has(`${freeId(q.key)}${m}`), wall = (q: Bay): WallMode => (has(q, 'X1') ? 'X' : has(q, 'B') ? 'B' : has(q, 'beam') ? 'beam' : has(q, 'T1') ? 'truss' : 'none');
  const list = l.map((x) => { const i = at[x.q.dir].indexOf(Math.round(x.line / 10)), axis = x.q.dir === 'X' ? String(i + 1) : LETTER(i); return { q: x.q, group: `ציר ${axis}`, inner: i > 0 && i < at[x.q.dir].length - 1, name: `ציר ${axis}, קומה ${x.q.k + 1}`, shade: shade(x.q.k, Math.round((x.q.dir === 'X' ? x.q.at(0, 0).x : x.q.at(0, 0).y) / Math.max(x.q.L, 1))) }; });
  return baySpots(list, t, '', (p) => p, c, wall, (q, e) => has(q, `K${e}`));
}
function freeMark(es: Elem[], t: Mark, keys: string[], on: boolean, c: FreeSet): { es: Elem[]; why?: string } {
  const all = new Map(freeBays(es).map((x) => [x.q.key, x.q])); let out = es;
  for (const k of keys) {
    const end = t === 'knee' ? (k.slice(-1) as 'a' | 'b') : null, key = end ? k.slice(0, -2) : k, q = all.get(key), pre = freeId(key); if (!q) continue;
    out = out.filter((e) => (end ? e.id !== `${pre}K${end}` : !e.id.startsWith(pre))); if (!on) continue;
    const b = new Builder({ id: 'M', gen: '', name: 'החיזוק', origin: v3(0, 0, 0), rot: 0, params: {} }, 12000); drawBay(b, { ...q, key: 'q' }, isWall(t) ? t : 'none', end ? [end] : [], c, c.brace);
    if (b.issues.length) return { es, why: b.issues[0]!.message };
    out = [...out, ...b.elems.map(({ objId: _, ...e }, i) => ({ ...e, id: pre + (end ? `K${end}` : t === 'X' ? `X${i + 1}` : t === 'truss' ? `T${i + 1}` : t === 'beam' ? 'beam' : ['B', 'B1', 'B2'][i]!) }))];
  }
  return { es: out };
}

// ───────── מה שהממשק קורא ─────────
/** כל המשבצות של הכלי. obj: רק במבנה הזה */
export const spotsOf = (o: StructObj, t: Mark, off: Off = {}, brush?: Brush) => (o.gen === 'shed' ? shedSpots(o, t, off) : isFrame(t) ? buildSpots(o, t, brush ?? newBrush()) : frameSpots(o, t, off));
const markOf = (o: StructObj, t: Mark, keys: string[], on: boolean, brush?: Brush) => (o.gen === 'shed' ? shedMark(o, t, keys, on) : frameMark(o, t, keys, on, brush));
export function spots(p: Project, t: Mark, c: FreeSet, obj?: string | null): Spot[] {
  return [...p.objects.filter((o) => !obj || o.id === obj).flatMap((o) => (!marksFor(o.gen).includes(t) ? [] : spotsOf(o, t, offOf(p), c.brush))), ...(obj ? [] : freeSpots(p.elements, t, c))];
}
/** מוסיף או מסיר. אם המבנה שיוצא אינו תקין הפרויקט לא משתנה, ו-why מסביר */
export function mark(p: Project, t: Mark, list: Spot[], on: boolean, c: FreeSet): { p: Project; why?: string } {
  const stock = p.settings.stockLength; let why: string | undefined;
  // קיר שכובה במעטפת: החלק שנלחץ נסגר, והשאר נשאר פתוח
  const off = offOf(p), woke = on && t === 'clad' ? [...new Set(list.flatMap((s) => (s.surf && off[s.surf] ? [s.surf] : [])))] : [];
  const objects = p.objects.map((o) => {
    const keys = list.filter((s) => s.obj === o.id).map((s) => s.key); if (!keys.length) return o;
    const dark = woke.length ? spotsOf(o, t).filter((s) => s.surf && woke.includes(s.surf) && !keys.includes(s.key)).map((s) => s.key) : [], n = markOf(dark.length ? markOf(o, t, dark, false) : o, t, keys, on, c.brush), was = new Set(buildStructure(o, stock).issues.map((i) => i.message)), bad = buildStructure(n, stock).issues.find((i) => i.severity === 'error' && !was.has(i.message));
    if (bad) why = bad.message.replace(`${o.name}: `, ''); return keepIds(o, n, stock);
  });
  const free = list.filter((s) => !s.obj).map((s) => s.key), f = free.length ? freeMark(p.elements, t, free, on, c) : { es: p.elements }; why ??= f.why;
  const surfaces = woke.length ? { ...p.surfaces, ...Object.fromEntries(woke.map((k) => [k, { ...p.surfaces[k], on: true }])) } : p.surfaces;
  return why ? { p, why } : { p: { ...p, objects, elements: f.es, surfaces } };
}
/** ההגדרות של הכלי במבנה, או null כשהמבנה עוד לא מחזיק אותן */
export const settingsOf = (o: StructObj): { shed: ShedLayout } | { frame: Bracing; brace: string } | null => { if (o.gen === 'shed') { const q = shedOf(o); return q && { shed: q.cfg }; } const f = frameOf(o); return f && { frame: f.c, brace: f.s.brace }; };
type Settings = Partial<Bracing> & Partial<ShedLayout> & { brace?: string; girt?: string; tiers?: number };
/** שינוי מספר החלקים: כל חלק חדש מקבל את מה שהיה במקום שבו הוא נמצא */
export function setSettings(o: StructObj, d: Settings): StructObj {
  const next = put(o, d), t: Mark | null = d.tiers !== undefined ? 'X' : d.roofParts !== undefined || d.floorParts !== undefined ? 'roof' : d.cladParts !== undefined ? 'clad' : null; if (!t) return next;
  const was = new Map<string, Spot[]>(); for (const s of spotsOf(o, t)) (was.get(s.strip) ?? was.set(s.strip, []).get(s.strip)!).push(s);
  const now = spotsOf(next, t), want = now.filter((s) => { const l = was.get(s.strip); return !!l?.find((q) => q.part[0] === Math.floor(((s.part[0] + 0.5) / s.part[1]) * l.length))?.on; }), keys = new Set(want.map((s) => s.key)), touched = now.filter((s) => t === 'clad' || was.get(s.strip)?.some((q) => q.on));
  const clean = markOf(wipe(next, t), t, touched.filter((s) => !keys.has(s.key)).map((s) => s.key), false); return markOf(clean, t, [...keys], true);
}
/** בלי שאריות של החלוקה הקודמת */
function wipe(o: StructObj, t: Mark): StructObj {
  const shed = o.gen === 'shed', c = shed ? shedOf(o)?.[t === 'clad' ? 'raw' : 'cfg'] : frameOf(o)?.c; if (!c) return o; const x = structuredClone(c) as ShedLayout & Bracing;
  if (t === 'clad') { if (shed) { x.open = {}; x.inner = {}; } else x.clad = {}; } else for (const k of Object.keys(x.skip)) if (!shed || k.startsWith(t === 'X' ? 'w:' : 'r:')) delete x.skip[k];
  return { ...o, params: { ...o.params, [shed ? 'layout' : 'bracing']: JSON.stringify(x) } };
}
function put(o: StructObj, d: Settings): StructObj {
  const { brace, tiers, ...y } = d, x: Settings = { ...y }, params: StructObj['params'] = { ...o.params, ...(brace ? { brace } : {}), ...(tiers !== undefined ? { tiers } : {}) }; if (o.gen === 'shed' && x.girt) { params.girt = x.girt; delete x.girt; }
  if (o.gen === 'shed' && x.girtStep) { params.girtStep = x.girtStep; delete x.girtStep; } if (!Object.keys(x).length) return { ...o, params };
  if (o.gen === 'shed') { const q = shedOf(o); return q ? { ...o, params: { ...params, layout: JSON.stringify({ ...q.raw, ...x }) } } : o; }
  const f = frameOf(o); return f ? { ...o, params: { ...params, bracing: JSON.stringify({ ...f.c, ...x }) } } : o;
}
export const hasMarks = (p: Project) => p.objects.some((o) => marksFor(o.gen).length) || freeBays(p.elements).length > 0;

