import { add, v3, type Vec3 } from '../core/vec';
import type { Elem, Project, StructObj } from '../model/types';
import { sec } from '../profiles/sec';
import { lineIds } from './axes';
import { bays, bracingOf, defaultBracing, drawBay, ENDS, floorKey, rowsOf, seeded, type Bay, type Bracing } from './bracing';
import { skeletonOf } from './frames';
import { buildStructure, keepIds } from './index';
import { Builder, cum, divide, Reader } from './kit';
import { roofLine, roofNodes, shed, tiersAt } from './shed';
import { bayKey, cellKey, colKey, customize, kneeKey, parseLayout, splitsOf, transverse, trussDefault, type ShedLayout, type WallMode } from './shed-layout';

/*
 * סימון על המודל: כל מקום שאפשר לשים בו חיזוק הוא משבצת. בוחרים כלי, ולחיצה על משבצת מוסיפה או מסירה.
 * הנתונים נשארים בהגדרות המבנה (layout בסככה, bracing בשלד קומות), ולכן החיזוק זז עם הצירים. באלמנטים חופשיים נוספים אלמנטים.
 */
export type Mark = 'X' | 'B' | 'beam' | 'truss' | 'knee' | 'roof' | 'rtruss' | 'omit' | 'clad';
export const MARKS: readonly { k: Mark; name: string; hint: string }[] = [
  { k: 'X', name: 'אלכסון X', hint: 'שני אלכסונים בין עמודים סמוכים' },
  { k: 'B', name: 'אגד B', hint: 'קורה אופקית עם אלכסון קצר בכל צד' },
  { k: 'beam', name: 'קורת המשך', hint: 'קורת האגד נמשכת למפתח הבא, בלי אלכסונים' },
  { k: 'truss', name: 'מסבך בקיר', hint: 'מסבך בראש המפתח, במקום אגד B' },
  { k: 'knee', name: 'אלכסון פינה', hint: 'בין העמוד לקורה, בפינה אחת' },
  { k: 'roof', name: 'קשירת גג', hint: 'אלכסונים במישור הגג או התקרה' },
  { k: 'rtruss', name: 'מסבך גג', hint: 'מסגרת שלמה הופכת למסבך' },
  { k: 'clad', name: 'חיפוי קיר', hint: 'סוגרים או פותחים חלקי קיר, בהיקף ובפנים' },
  { k: 'omit', name: 'ביטול עמוד', hint: 'עמוד פנימי יורד, וקורה נושאת במקומו' },
];
export const markName = (k: string) => MARKS.find((x) => x.k === k)?.name ?? k;
const WALL: readonly Mark[] = ['X', 'B', 'beam', 'truss'], isWall = (k: Mark): k is 'X' | 'B' | 'beam' | 'truss' => WALL.includes(k);

/** cell: המפתח כולו. strip, part: המקום בחלוקה לחלקים. surf: המשטח שהחלק שייך אליו.
 * on: הכלי הזה כבר כאן. other: יש כאן חיזוק אחר, ולחיצה תחליף אותו. why: אי אפשר כאן */
export interface Spot { cell: string; strip: string; part: [number, number]; surf?: string; id: string; /** ריק: אלמנטים חופשיים */ obj: string; key: string; name: string; group: string; /** קו פנימי, מוסתר בתצוגת החוץ */ inner: boolean; polys: Vec3[][]; shade: 0 | 1; on: boolean; other?: string; why?: string }
export const LETTER = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));
/** הגדרות לאלמנטים חופשיים, שאין להם מבנה שיחזיק אותן */
export interface FreeSet extends Bracing { brace: string }
export const freeSet = (): FreeSet => ({ ...defaultBracing(), brace: 'L80x8' });

const world = (o: StructObj) => { const a = (o.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return (p: Vec3): Vec3 => add(o.origin, v3(p.x * c - p.y * s, p.x * s + p.y * c, p.z)); };
const shade = (...n: number[]) => (n.reduce((a, b) => a + b, 0) % 2) as 0 | 1;
/** המשבצת של פינה גדולה מעט מהאלכסון עצמו, כדי שיהיה קל ללחוץ */
const corner = (q: Bay, e: 'a' | 'b', c: Bracing) => { const s = (x: number) => (e === 'a' ? x : q.L - x), r = Math.min(q.L / 2 - 50, Math.max(900, q.fc + c.kneeRun)), z = q.z1 - sec(q.beam).h / 2, lo = Math.max(q.z0 + 200, z - Math.max(900, c.kneeDrop + 200)); return [q.at(s(0), lo), q.at(s(r), lo), q.at(s(r), z), q.at(s(0), z)]; };
const rect = (q: Bay) => [q.at(0, q.z0), q.at(q.L, q.z0), q.at(q.L, q.z1), q.at(0, q.z1)];

/** אילו כלים יש למבנה הזה */
export const marksFor = (gen: string | null): Mark[] => (gen === 'shed' ? MARKS.map((x) => x.k) : gen === null ? ['X', 'B', 'beam', 'truss', 'knee'] : ['building', 'platform', 'rack'].includes(gen) ? ['X', 'B', 'beam', 'truss', 'knee', 'roof', 'clad'] : []);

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
  const put = (key: string, name: string, group: string, polys: Vec3[][], s: 0 | 1, on: boolean, x: { inner?: boolean; other?: string | undefined; why?: string | false | undefined; cell?: string; strip?: string; part?: [number, number]; surf?: string } = {}) => out.push({ cell: x.cell ?? key, strip: x.strip ?? x.cell ?? key, part: x.part ?? [0, 1], ...(x.surf ? { surf: `${o.id}/${x.surf}` } : {}), id: `${o.id}|${key}`, obj: o.id, key, name, group, inner: !!x.inner, polys: polys.map((a) => a.map(W)), shade: s, on, ...(x.other ? { other: x.other } : {}), ...(x.why ? { why: x.why } : {}) });
  const gone = (i: number, f: number) => !!cfg.omit[colKey(i, fk[f]!)], between = (f: number) => `בין ציר ${f + 1} ל-${f + 2}`;
  if (isWall(t)) for (const i of [0, n]) for (let f = 0; f < L; f++) {
    const key = cellKey(i, fk[f]!, fk[f + 1]!), v = cfg.walls[key] ?? 'none', x = xs[i]!;
    const m = t === 'X' ? tiersAt(r, mono && i > 0, top(x), ys[f + 1]! - ys[f]!) : 1;
    for (let k = 0; k < m; k++) put(m > 1 ? `${key}:${k}` : key, `קיר ${LETTER(i)}, ${between(f)}${m > 1 ? `, מקטע ${k + 1} מלמטה` : ''}`, `קיר ${LETTER(i)}`, [[v3(x, ys[f]!, (top(x) * k) / m), v3(x, ys[f + 1]!, (top(x) * k) / m), v3(x, ys[f + 1]!, (top(x) * (k + 1)) / m), v3(x, ys[f]!, (top(x) * (k + 1)) / m)]], shade(f, k), v === t && !(t === 'X' && cfg.skip[`w:${key}:${k}`]), { cell: key, part: [k, m], other: v !== 'none' && v !== t ? v : undefined, why: (gone(i, f) || gone(i, f + 1)) && 'עמוד שבוטל בקצה המפתח' });
  }
  if (t === 'roof') { const planes = mono ? [{ k: 'S', name: 'שיפוע', a: 0, b: xs[n]! }] : w.flatMap((v, i) => [{ k: `L${i}`, name: n > 1 ? `שיפוע שמאל ${i + 1}` : 'שיפוע שמאל', a: xs[i]!, b: xs[i]! + v / 2 }, { k: `R${i}`, name: n > 1 ? `שיפוע ימין ${i + 1}` : 'שיפוע ימין', a: xs[i + 1]!, b: xs[i]! + v / 2 }]), wide = Math.min(...ys.slice(1).map((y, f) => y - ys[f]!));
    for (const g of planes) { const dir = Math.sign(g.b - g.a), len = Math.abs(g.b - g.a), nodes = roofNodes(cfg.roofParts, sec(r.str('column')).h / 2, len, (gable ? posts : []).map((x) => (x - g.a) * dir), wide), m = nodes.length - 1;
      for (let f = 0; f < L; f++) { const cell = bayKey(fk[f]!, fk[f + 1]!); for (let k = 0; k < m; k++) { const a = g.a + dir * (k ? nodes[k]! : 0), c = g.a + dir * (k < m - 1 ? nodes[k + 1]! : len), key = `${cell}:${g.k}:${k}`; put(key, `גג, ${between(f)}, ${g.name}${m > 1 ? `, חלק ${k + 1} מהקיר` : ''}`, n > 1 || !mono ? g.name : 'גג', [[v3(a, ys[f]!, top(a) + 60), v3(c, ys[f]!, top(c) + 60), v3(c, ys[f + 1]!, top(c) + 60), v3(a, ys[f + 1]!, top(a) + 60)]], shade(f, k, g.k[0] === 'R' ? 1 : 0), !!cfg.roofs[cell] && !cfg.skip[`r:${key}`], { cell, strip: `${cell}:${g.k}`, part: [k, m] }); } } } }
  if (t === 'clad') {
    const cuts = splitsOf(cfg.cladParts, cfg.cladLow, r.num('height')), R = cuts.length + 1, sr = sec(r.str('rafter')).h, part = (k: number) => (R === 1 ? '' : k === 0 ? ', למטה' : k === R - 1 ? ', למעלה' : `, חלק ${k + 1}`);
    /** at: נקודה לאורך הקיר. mid: שבירת הרכס בתוך המשבצת */
    const tiles = (cell: string, name: string, group: string, at: (s: number, z: number) => Vec3, a: number, b: number, mid: number[], hi: (s: number) => number, s0: number, inner: boolean, surf: string, why?: string | false) => { for (let k = 0; k < R; k++) { const lo = k ? cuts[k - 1]! : 0, H = (s: number) => (k < R - 1 ? Math.min(cuts[k]!, hi(s)) : hi(s)), up = [a, ...mid.filter((s) => s > a + 1 && s < b - 1), b].reverse(); put(`${cell}:${k}`, `${name}${part(k)}`, group, [[at(a, lo), at(b, lo), ...up.map((s) => at(s, H(s)))]], shade(s0, k), inner ? !!cfg.inner[`${cell}:${k}`] : !cfg.open[`${cell}:${k}`] && !off[`${o.id}/${surf}`], { inner, cell, part: [k, R], surf, why }); } };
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
    else if (t === 'clad') { const inner = /^[TA]:/.test(k), d = inner ? c.inner : c.open; if (on === inner) d[k] = true; else delete d[k]; }
    else if (t === 'knee') { if (on) c.knees[k] = true; else delete c.knees[k]; } else if (t === 'rtruss') { if (on) c.roofTrusses[k] = trussDefault(); else delete c.roofTrusses[k]; } else if (on) c.omit[k] = 'beam'; else delete c.omit[k];
  }
  return { ...o, params: { ...o.params, layout: JSON.stringify(c) } };
}

// ───────── שלד קומות ─────────
function frameOf(o: StructObj) { const s = skeletonOf(o); if (!s) return null; const r = s.bracing ? bracingOf(s.bracing) : { cfg: seeded(s, s.braced) }; return r.error ? null : { s, c: r.cfg }; }
function baySpots(list: { q: Bay; group: string; inner: boolean; name: string; shade: 0 | 1 }[], t: Mark, obj: string, W: (p: Vec3) => Vec3, c: Bracing, wall: (q: Bay) => WallMode, knee: (q: Bay, e: 'a' | 'b') => boolean, walled: (q: Bay) => boolean = () => false): Spot[] {
  return list.flatMap((l): Spot[] => {
    const v = wall(l.q), w = walled(l.q) ? { why: 'יש כאן קיר פנימי. פותחים אותו קודם' } : {}, base = { cell: l.q.key, strip: l.q.key, part: [0, 1] as [number, number], obj, group: l.group, inner: l.inner };
    if (isWall(t)) return [{ ...base, id: `${obj}|${l.q.key}`, key: l.q.key, name: l.name, polys: [rect(l.q).map(W)], shade: l.shade, on: v === t, ...(v !== 'none' && v !== t ? { other: v } : {}), ...(ENDS.some((e) => knee(l.q, e)) ? { why: 'יש כאן אלכסוני פינה. מסירים אותם קודם' } : w) }];
    return ENDS.map((e) => ({ ...base, id: `${obj}|${l.q.key}:${e}`, key: `${l.q.key}:${e}`, name: `${l.name}, ${e === 'a' ? 'תחילת המפתח' : 'סוף המפתח'}`, polys: [corner(l.q, e, c).map(W)], shade: l.shade, on: knee(l.q, e), ...(v !== 'none' ? { why: `יש כאן ${markName(v)}. מסירים אותו קודם` } : w) }));
  });
}
function frameSpots(o: StructObj, t: Mark, off: Off): Spot[] {
  const f = frameOf(o); if (!f) return []; const { s, c } = f, W = world(o), lv = (k: number) => `מפלס ${(s.zs[k]! / 1000).toFixed(2)}`;
  if (t === 'roof') return s.zs.flatMap((z, k) => s.xs.slice(1).flatMap((x1, i) => s.ys.slice(1).flatMap((y1, j) => Array.from({ length: c.floorParts }, (_, m): Spot => { const N = c.floorParts, cell = floorKey(s.zk[k]!, s.xk[i]!, s.yk[j]!), key = N > 1 ? `${cell}:${m}` : cell, d = (x1 - s.xs[i]!) / N, x0 = s.xs[i]! + d * m, x2 = x0 + d, y0 = s.ys[j]!; return { cell, strip: cell, part: [m, N], id: `${o.id}|${key}`, obj: o.id, key, name: `${lv(k)}, ${LETTER(i)}–${LETTER(i + 1)}, ${j + 1}–${j + 2}${N > 1 ? `, חלק ${m + 1}` : ''}`, group: lv(k), inner: k < s.zs.length - 1, polys: [[v3(x0, y0, z + 20), v3(x2, y0, z + 20), v3(x2, y1, z + 20), v3(x0, y1, z + 20)].map(W)], shade: shade(i * N + m, j), on: !!c.floors[cell] && !c.skip[`${cell}:${m}`] }; }))));
  const list = bays(s).map((q) => { const n = (q.dir === 'X' ? s.ys : s.xs).length - 1, axis = q.dir === 'X' ? String(q.line + 1) : LETTER(q.line), to = (i: number) => (q.dir === 'X' ? LETTER(i) : String(i + 1)); return { q, group: `ציר ${axis}`, inner: q.line > 0 && q.line < n, name: `ציר ${axis}, ${to(q.i)}–${to(q.i + 1)}, קומה ${q.k + 1}`, shade: shade(q.i, q.k) }; });
  const has = (q: Bay, e: 'a' | 'b') => !!c.knees[`${q.key}:${e}`];
  if (t === 'clad') return list.flatMap(({ q, group, inner, name, shade: sh }) => { const z = rowsOf(c, q.z0, q.z1), N = z.length - 1, v = c.walls[q.key] ?? 'none', surf = `${o.id}/${inner ? `in.${q.key.replace(/:/g, '.')}` : `wall.${q.dir}${(q.dir === 'X' ? s.yk : s.xk)[q.line]!}`}`, why = !inner ? '' : v !== 'none' ? `יש כאן ${markName(v)}. מסירים אותו קודם` : ENDS.some((e) => has(q, e)) ? 'יש כאן אלכסוני פינה. מסירים אותם קודם' : '';
    return z.slice(1).map((hi, k): Spot => { const top = inner && k === N - 1 ? hi - q.deep : hi, lo = z[k]!, key = `${q.key}:${k}`; return { cell: q.key, strip: q.key, part: [k, N], surf, id: `${o.id}|${key}`, obj: o.id, key, name: `${name}${N === 1 ? '' : k === 0 ? ', למטה' : k === N - 1 ? ', למעלה' : `, חלק ${k + 1}`}`, group, inner, polys: [[q.at(0, lo), q.at(q.L, lo), q.at(q.L, top), q.at(0, top)].map(W)], shade: shade(sh, k), on: !!c.clad[key] && !off[surf], ...(why ? { why } : {}) }; }); });
  const walled = (q: Bay) => q.line > 0 && q.line < (q.dir === 'X' ? s.ys : s.xs).length - 1 && Array.from({ length: c.cladParts }, (_, k) => k).some((k) => c.clad[`${q.key}:${k}`]);
  return baySpots(list, t, o.id, W, c, (q) => c.walls[q.key] ?? 'none', has, walled);
}
function frameMark(o: StructObj, t: Mark, keys: string[], on: boolean): StructObj {
  const f = frameOf(o); if (!f) return o; const c = structuredClone(f.c);
  if (t === 'roof') { for (const [cell, set, l] of parted(frameSpots(o, t, {}), keys, on)) { if (set.size) c.floors[cell] = true; else delete c.floors[cell]; for (const s of l) if (set.size && !set.has(s.key)) c.skip[`${cell}:${s.part[0]}`] = true; else delete c.skip[`${cell}:${s.part[0]}`]; } keys = []; }
  for (const k of keys) { if (isWall(t)) { if (on) c.walls[k] = t; else delete c.walls[k]; } else { const d = t === 'knee' ? c.knees : c.clad; if (on) d[k] = true; else delete d[k]; } }
  return { ...o, params: { ...o.params, bracing: JSON.stringify(c) } };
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
  if (t === 'roof' || t === 'rtruss' || t === 'omit' || t === 'clad') return [];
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
const spotsOf = (o: StructObj, t: Mark, off: Off = {}) => (o.gen === 'shed' ? shedSpots(o, t, off) : frameSpots(o, t, off));
const markOf = (o: StructObj, t: Mark, keys: string[], on: boolean) => (o.gen === 'shed' ? shedMark : frameMark)(o, t, keys, on);
export function spots(p: Project, t: Mark, c: FreeSet, obj?: string | null): Spot[] {
  return [...p.objects.filter((o) => !obj || o.id === obj).flatMap((o) => (!marksFor(o.gen).includes(t) ? [] : spotsOf(o, t, offOf(p)))), ...(obj ? [] : freeSpots(p.elements, t, c))];
}
/** מוסיף או מסיר. אם המבנה שיוצא אינו תקין הפרויקט לא משתנה, ו-why מסביר */
export function mark(p: Project, t: Mark, list: Spot[], on: boolean, c: FreeSet): { p: Project; why?: string } {
  const stock = p.settings.stockLength; let why: string | undefined;
  // קיר שכובה במעטפת: החלק שנלחץ נסגר, והשאר נשאר פתוח
  const off = offOf(p), woke = on && t === 'clad' ? [...new Set(list.flatMap((s) => (s.surf && off[s.surf] ? [s.surf] : [])))] : [];
  const objects = p.objects.map((o) => {
    const keys = list.filter((s) => s.obj === o.id).map((s) => s.key); if (!keys.length) return o;
    const dark = woke.length ? spotsOf(o, t).filter((s) => s.surf && woke.includes(s.surf) && !keys.includes(s.key)).map((s) => s.key) : [], n = markOf(dark.length ? markOf(o, t, dark, false) : o, t, keys, on), was = new Set(buildStructure(o, stock).issues.map((i) => i.message)), bad = buildStructure(n, stock).issues.find((i) => i.severity === 'error' && !was.has(i.message));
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

