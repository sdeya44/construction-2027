import { add, v3, type Vec3 } from '../core/vec';
import type { Elem, Project, StructObj } from '../model/types';
import { sec } from '../profiles/sec';
import { bays, bracingOf, defaultBracing, drawBay, ENDS, floorKey, seeded, type Bay, type Bracing } from './bracing';
import { skeletonOf } from './frames';
import { buildStructure, keepIds } from './index';
import { Builder, cum, Reader } from './kit';
import { shed, roofLine } from './shed';
import { bayKey, cellKey, colKey, customize, kneeKey, parseLayout, transverse, trussDefault, type ShedLayout, type WallMode } from './shed-layout';

/*
 * סימון על המודל: כל מקום שאפשר לשים בו חיזוק הוא משבצת. בוחרים כלי, ולחיצה על משבצת מוסיפה או מסירה.
 * הנתונים נשארים בהגדרות המבנה (layout בסככה, bracing בשלד קומות), ולכן החיזוק זז עם הצירים. באלמנטים חופשיים נוספים אלמנטים.
 */
export type Mark = 'X' | 'B' | 'beam' | 'truss' | 'knee' | 'roof' | 'rtruss' | 'omit';
export const MARKS: readonly { k: Mark; name: string; hint: string }[] = [
  { k: 'X', name: 'אלכסון X', hint: 'שני אלכסונים בין עמודים סמוכים' },
  { k: 'B', name: 'אגד B', hint: 'קורה אופקית עם אלכסון קצר בכל צד' },
  { k: 'beam', name: 'קורת המשך', hint: 'קורת האגד נמשכת למפתח הבא, בלי אלכסונים' },
  { k: 'truss', name: 'מסבך בקיר', hint: 'מסבך בראש המפתח, במקום אגד B' },
  { k: 'knee', name: 'אלכסון פינה', hint: 'בין העמוד לקורה, בפינה אחת' },
  { k: 'roof', name: 'קשירת גג', hint: 'אלכסונים במישור הגג או התקרה' },
  { k: 'rtruss', name: 'מסבך גג', hint: 'מסגרת שלמה הופכת למסבך' },
  { k: 'omit', name: 'ביטול עמוד', hint: 'עמוד פנימי יורד, וקורה נושאת במקומו' },
];
export const markName = (k: string) => MARKS.find((x) => x.k === k)?.name ?? k;
const WALL: readonly Mark[] = ['X', 'B', 'beam', 'truss'], isWall = (k: Mark): k is 'X' | 'B' | 'beam' | 'truss' => WALL.includes(k);

/** on: הכלי הזה כבר כאן. other: יש כאן חיזוק אחר, ולחיצה תחליף אותו. why: אי אפשר כאן */
export interface Spot { id: string; /** ריק: אלמנטים חופשיים */ obj: string; key: string; name: string; group: string; /** קו פנימי, מוסתר בתצוגת החוץ */ inner: boolean; polys: Vec3[][]; shade: 0 | 1; on: boolean; other?: string; why?: string }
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
export const marksFor = (gen: string | null): Mark[] => (gen === 'shed' ? MARKS.map((x) => x.k) : gen === null ? ['X', 'B', 'beam', 'truss', 'knee'] : ['building', 'platform', 'rack'].includes(gen) ? ['X', 'B', 'beam', 'truss', 'knee', 'roof'] : []);

// ───────── סככה ─────────
function shedOf(o: StructObj) {
  const r = new Reader(o, shed.params), parsed = parseLayout(o.params.layout); if (parsed.error) return null;
  const n = r.num('nspan'), fk = r.keys('bays'), ys = cum(r.spans('bays')), cfg = customize(parsed.layout, r.str('braced'), fk, n), w = transverse(r.num('span'), n, cfg), xs = cum(w), mono = r.str('roof') === 'mono';
  return { n, fk, ys, cfg, w, xs, mono, top: roofLine(mono, r.num('height'), r.num('slope') / 100, xs), raw: parsed.layout };
}
function shedSpots(o: StructObj, t: Mark): Spot[] {
  const q = shedOf(o); if (!q) return []; const { n, fk, ys, cfg, xs, w, mono, top } = q, W = world(o), L = fk.length - 1, out: Spot[] = [];
  const put = (key: string, name: string, group: string, polys: Vec3[][], s: 0 | 1, on: boolean, x: { inner?: boolean; other?: string | undefined; why?: string | false | undefined } = {}) => out.push({ id: `${o.id}|${key}`, obj: o.id, key, name, group, inner: !!x.inner, polys: polys.map((a) => a.map(W)), shade: s, on, ...(x.other ? { other: x.other } : {}), ...(x.why ? { why: x.why } : {}) });
  const gone = (i: number, f: number) => !!cfg.omit[colKey(i, fk[f]!)], between = (f: number) => `בין ציר ${f + 1} ל-${f + 2}`;
  if (isWall(t)) for (const i of [0, n]) for (let f = 0; f < L; f++) {
    const key = cellKey(i, fk[f]!, fk[f + 1]!), v = cfg.walls[key] ?? 'none', x = xs[i]!;
    put(key, `קיר ${LETTER(i)}, ${between(f)}`, `קיר ${LETTER(i)}`, [[v3(x, ys[f]!, 0), v3(x, ys[f + 1]!, 0), v3(x, ys[f + 1]!, top(x)), v3(x, ys[f]!, top(x))]], shade(f), v === t, { other: v !== 'none' && v !== t ? v : undefined, why: (gone(i, f) || gone(i, f + 1)) && 'עמוד שבוטל בקצה המפתח' });
  }
  if (t === 'roof') for (let f = 0; f < L; f++) {
    const key = bayKey(fk[f]!, fk[f + 1]!), cuts = mono ? xs : xs.flatMap((x, i) => (i < n ? [x, x + w[i]! / 2] : [x]));
    // פס שלם מקיר לקיר: קשירה בחצי גג אינה מעבירה את הרוח לשני הקירות
    put(key, `גג, ${between(f)}`, 'גג', cuts.slice(1).map((b, i) => { const a = cuts[i]!; return [v3(a, ys[f]!, top(a) + 60), v3(b, ys[f]!, top(b) + 60), v3(b, ys[f + 1]!, top(b) + 60), v3(a, ys[f + 1]!, top(a) + 60)]; }), shade(f), !!cfg.roofs[key]);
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
  for (const k of keys) {
    if (isWall(t)) c.walls[k] = on ? t : 'none'; else if (t === 'roof') c.roofs[k] = on;
    else if (t === 'knee') { if (on) c.knees[k] = true; else delete c.knees[k]; } else if (t === 'rtruss') { if (on) c.roofTrusses[k] = trussDefault(); else delete c.roofTrusses[k]; } else if (on) c.omit[k] = 'beam'; else delete c.omit[k];
  }
  return { ...o, params: { ...o.params, layout: JSON.stringify(c) } };
}

// ───────── שלד קומות ─────────
function frameOf(o: StructObj) { const s = skeletonOf(o); if (!s) return null; const r = s.bracing ? bracingOf(s.bracing) : { cfg: seeded(s, s.braced) }; return r.error ? null : { s, c: r.cfg }; }
function baySpots(list: { q: Bay; group: string; inner: boolean; name: string; shade: 0 | 1 }[], t: Mark, obj: string, W: (p: Vec3) => Vec3, c: Bracing, wall: (q: Bay) => WallMode, knee: (q: Bay, e: 'a' | 'b') => boolean): Spot[] {
  return list.flatMap((l): Spot[] => {
    const v = wall(l.q), base = { obj, group: l.group, inner: l.inner };
    if (isWall(t)) return [{ ...base, id: `${obj}|${l.q.key}`, key: l.q.key, name: l.name, polys: [rect(l.q).map(W)], shade: l.shade, on: v === t, ...(v !== 'none' && v !== t ? { other: v } : {}), ...(ENDS.some((e) => knee(l.q, e)) ? { why: 'יש כאן אלכסוני פינה. מסירים אותם קודם' } : {}) }];
    return ENDS.map((e) => ({ ...base, id: `${obj}|${l.q.key}:${e}`, key: `${l.q.key}:${e}`, name: `${l.name}, ${e === 'a' ? 'תחילת המפתח' : 'סוף המפתח'}`, polys: [corner(l.q, e, c).map(W)], shade: l.shade, on: knee(l.q, e), ...(v !== 'none' ? { why: `יש כאן ${markName(v)}. מסירים אותו קודם` } : {}) }));
  });
}
function frameSpots(o: StructObj, t: Mark): Spot[] {
  const f = frameOf(o); if (!f) return []; const { s, c } = f, W = world(o), lv = (k: number) => `מפלס ${(s.zs[k]! / 1000).toFixed(2)}`;
  if (t === 'roof') return s.zs.flatMap((z, k) => s.xs.slice(1).flatMap((x1, i) => s.ys.slice(1).map((y1, j) => { const key = floorKey(s.zk[k]!, s.xk[i]!, s.yk[j]!), x0 = s.xs[i]!, y0 = s.ys[j]!; return { id: `${o.id}|${key}`, obj: o.id, key, name: `${lv(k)}, ${LETTER(i)}–${LETTER(i + 1)}, ${j + 1}–${j + 2}`, group: lv(k), inner: k < s.zs.length - 1, polys: [[v3(x0, y0, z + 20), v3(x1, y0, z + 20), v3(x1, y1, z + 20), v3(x0, y1, z + 20)].map(W)], shade: shade(i, j), on: !!c.floors[key] }; })));
  const list = bays(s).map((q) => { const n = (q.dir === 'X' ? s.ys : s.xs).length - 1, axis = q.dir === 'X' ? String(q.line + 1) : LETTER(q.line), to = (i: number) => (q.dir === 'X' ? LETTER(i) : String(i + 1)); return { q, group: `ציר ${axis}`, inner: q.line > 0 && q.line < n, name: `ציר ${axis}, ${to(q.i)}–${to(q.i + 1)}, קומה ${q.k + 1}`, shade: shade(q.i, q.k) }; });
  return baySpots(list, t, o.id, W, c, (q) => c.walls[q.key] ?? 'none', (q, e) => !!c.knees[`${q.key}:${e}`]);
}
function frameMark(o: StructObj, t: Mark, keys: string[], on: boolean): StructObj {
  const f = frameOf(o); if (!f) return o; const c = structuredClone(f.c);
  for (const k of keys) { if (isWall(t)) { if (on) c.walls[k] = t; else delete c.walls[k]; } else { const d = t === 'knee' ? c.knees : c.floors; if (on) d[k] = true; else delete d[k]; } }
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
  if (t === 'roof' || t === 'rtruss' || t === 'omit') return [];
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
export function spots(p: Project, t: Mark, c: FreeSet, obj?: string | null): Spot[] {
  return [...p.objects.filter((o) => !obj || o.id === obj).flatMap((o) => (!marksFor(o.gen).includes(t) ? [] : o.gen === 'shed' ? shedSpots(o, t) : frameSpots(o, t))), ...(obj ? [] : freeSpots(p.elements, t, c))];
}
/** מוסיף או מסיר. אם המבנה שיוצא אינו תקין הפרויקט לא משתנה, ו-why מסביר */
export function mark(p: Project, t: Mark, list: Spot[], on: boolean, c: FreeSet): { p: Project; why?: string } {
  const stock = p.settings.stockLength; let why: string | undefined;
  const objects = p.objects.map((o) => {
    const keys = list.filter((s) => s.obj === o.id).map((s) => s.key); if (!keys.length) return o;
    const n = o.gen === 'shed' ? shedMark(o, t, keys, on) : frameMark(o, t, keys, on), was = new Set(buildStructure(o, stock).issues.map((i) => i.message)), bad = buildStructure(n, stock).issues.find((i) => i.severity === 'error' && !was.has(i.message));
    if (bad) why = bad.message.replace(`${o.name}: `, ''); return keepIds(o, n, stock);
  });
  const free = list.filter((s) => !s.obj).map((s) => s.key), f = free.length ? freeMark(p.elements, t, free, on, c) : { es: p.elements }; why ??= f.why;
  return why ? { p, why } : { p: { ...p, objects, elements: f.es } };
}
/** ההגדרות של הכלי במבנה, או null כשהמבנה עוד לא מחזיק אותן */
export const settingsOf = (o: StructObj): { shed: ShedLayout } | { frame: Bracing; brace: string } | null => { if (o.gen === 'shed') { const q = shedOf(o); return q && { shed: q.cfg }; } const f = frameOf(o); return f && { frame: f.c, brace: f.s.brace }; };
export function setSettings(o: StructObj, d: Partial<Bracing> & Partial<ShedLayout> & { brace?: string }): StructObj {
  const { brace, ...x } = d, params = { ...o.params, ...(brace ? { brace } : {}) }; if (!Object.keys(x).length) return { ...o, params };
  if (o.gen === 'shed') { const q = shedOf(o); return q ? { ...o, params: { ...params, layout: JSON.stringify({ ...q.raw, ...x }) } } : o; }
  const f = frameOf(o); return f ? { ...o, params: { ...params, bracing: JSON.stringify({ ...f.c, ...x }) } } : o;
}
export const hasMarks = (p: Project) => p.objects.some((o) => marksFor(o.gen).length) || freeBays(p.elements).length > 0;

