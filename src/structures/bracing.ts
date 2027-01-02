import { cross, sub, v3 } from '../core/vec';
import type { Opening } from '../model/types';
import { sec } from '../profiles/sec';
import { tryProfile } from '../profiles/library';
import { planOk, type Plan, type Solved } from './plan';
import { LIP, type Bare } from './cover';
import { divide, type Builder } from './kit';
import { blocked, frameRows, GAP_SIZE, gapsOk, jambFor, jambs, rowsOk, runsOf, sizesOk, type Gap, type GapList, type GapSize, type Node } from './gaps';
import { snapTo, splitsOf, trussDefault, trussLine, type TrussSpec, type WallMode } from './shed-layout';

/*
 * חיזוקים בשלד קומות, לפי מקום: בכל קו צירים, בכל מפתח ובכל קומה. נשמרים כטקסט בפרמטר bracing.
 * ריק: הקשירות הקבועות שבפרמטר braced. המפתחות בנויים ממזהי הצירים והמפלסים, ולכן נשארים במקומם כשמוסיפים ציר.
 */
export interface Bracing {
  version: 1;
  /** X או Y (כיוון הקורה), מפלס, הציר שהקו עליו, הציר שבו המפתח מתחיל */ walls: Record<string, WallMode>;
  /** מפתח הקיר ועוד a או b: באיזה קצה של הקורה */ knees: Record<string, true>;
  /** מפלס, ציר לרוחב, ציר לאורך */ floors: Record<string, true>;
  /** מידות אלכסון הפינה: מתחתית הקורה למטה, ומפני העמוד לאורך הקורה */ kneeDrop: number; kneeRun: number; kneeProfile: string;
  bBeam: string; bBrace: string; bDrop: number; bRun: number; bGap: number; truss: TrussSpec; floorProfile: string;
  /** חלקים סגורים בחיפוי: מפתח הקיר והחלק לגובה, מלמטה */ clad: Record<string, true>; cladParts: number; cladLow: number; girt: string; girtStep: number; rail: string; /** פטות ההיקף נחתכות בין דופנות העמודים, ופניהן במישור פני העמוד. חסר: רציפות לפני העמודים */ girtIn?: boolean;
  /** חלקים בכל שדה של תקרה, וחלקים בלי אלכסון */ floorParts: number; skip: Record<string, true>;
  /** צמתים שבהם הקורה עוברת מעל העמוד, והכיוון שלה. מפלס, ציר לרוחב, ציר לאורך. בשאר הצמתים העמוד ממשיך */ over: Record<string, 'X' | 'Y'>;
  /** פתחים שסומנו על המודל, ועמודון. ריק: לפי עומק העמוד */ gaps: Record<string, Gap>; gapSize: Record<Gap['kind'], GapSize>; /** מקומות לפתח בכל משבצת */ gapCols: number; jamb: string; /** גובהי פטות שנקבעו ידנית, לכל קיר היקפי */ rows: Record<string, number[]>;
  /** מה קיים בשלד. null: הכול */ plan: Plan | null;
}
export const defaultBracing = (): Bracing => ({ version: 1, walls: {}, knees: {}, floors: {}, kneeDrop: 800, kneeRun: 800, kneeProfile: 'SHS80x4', bBeam: 'RHS120x80x5', bBrace: 'SHS80x4', bDrop: 1000, bRun: 1000, bGap: 150, truss: { ...trussDefault(), depth: 800 }, floorProfile: 'L50x5', clad: {}, cladParts: 1, cladLow: 2000, girt: 'C200x80x25x3', girtStep: 1500, rail: 'SHS80x4', floorParts: 1, skip: {}, over: {}, gaps: {}, gapSize: structuredClone(GAP_SIZE), gapCols: 1, jamb: '', rows: {}, plan: null });
export const wallKey = (dir: 'X' | 'Y', level: string, line: string, from: string) => `${dir}:${level}:${line}:${from}`;
export const floorKey = (level: string, x: string, y: string) => `${level}:${x}:${y}`;

const dict = (v: unknown, ok: (x: unknown) => boolean) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).length <= 8000 && Object.entries(v).every(([k, x]) => /^[\w:.-]+$/.test(k) && ok(x));
const num = (v: unknown, a: number, b: number) => typeof v === 'number' && v >= a && v <= b, prof = (v: unknown) => typeof v === 'string' && !!tryProfile(v);
export function bracingOf(s: unknown): { cfg: Bracing; error?: string } {
  if (!s) return { cfg: defaultBracing() };
  try {
    const q = JSON.parse(String(s)) as Bracing, c = { ...defaultBracing(), ...q }, t = c.truss;
    if (q.version !== 1 || !dict(c.walls, (v) => ['none', 'X', 'B', 'truss', 'beam'].includes(String(v))) || !dict(c.knees, (v) => v === true) || !dict(c.floors, (v) => v === true) || !dict(c.clad, (v) => v === true) || !dict(c.skip, (v) => v === true) || !dict(c.over, (v) => v === 'X' || v === 'Y') || !gapsOk(c.gaps) || !sizesOk(c.gapSize) || !rowsOk(c.rows) || !planOk(c.plan) || (c.girtIn !== undefined && typeof c.girtIn !== 'boolean') || !num(c.gapCols, 1, 6) || !Number.isInteger(c.gapCols) || (c.jamb !== '' && !prof(c.jamb))) throw Error();
    if (!num(c.kneeDrop, 200, 4000) || !num(c.kneeRun, 200, 6000) || !num(c.bDrop, 200, 4000) || !num(c.bRun, 200, 6000) || !num(c.bGap, 0, 1500) || !num(c.cladParts, 1, 4) || !Number.isInteger(c.cladParts) || !num(c.cladLow, 400, 9000) || !num(c.girtStep, 400, 3000) || !num(c.floorParts, 1, 6) || !Number.isInteger(c.floorParts) || ![c.girt, c.rail, c.kneeProfile, c.bBeam, c.bBrace, c.floorProfile, t.bottom, t.diag, t.vert].every(prof)) throw Error();
    if (!num(t.depth, 300, 6000) || !num(t.panels, 2, 40) || !Number.isInteger(t.panels) || !['pratt', 'howe', 'warren'].includes(t.pattern)) throw Error();
    return { cfg: c };
  } catch { return { cfg: defaultBracing(), error: 'הגדרת החיזוקים בקובץ אינה תקינה, ולא הופעלה' }; }
}

export interface Skeleton { xs: number[]; ys: number[]; zs: number[]; xk: string[]; yk: string[]; zk: string[]; column: string; beamX: string; beamY: string; joist?: string; /** השלד לפי מה שסומן. חסר: הכול קיים */ solved?: Solved }
/** מפתח אחד בקיר: בין שני עמודים סמוכים, מהמפלס שמתחת ועד הקורה */
export interface Bay { key: string; dir: 'X' | 'Y'; k: number; line: number; i: number; /** נקודה לאורך המפתח */ at: (s: number, z: number) => ReturnType<typeof v3>; L: number; z0: number; /** מפלס עליון */ z1: number; beam: string; /** הקורה הגבוהה שמגיעה לצומת */ deep: number; /** חצי עמוד בכיוון המפתח */ fc: number }
export function bays(o: Skeleton): Bay[] {
  const c = sec(o.column), deep = Math.max(sec(o.beamX).h, sec(o.beamY).h), out: Bay[] = [];
  o.zs.forEach((z1, k) => {
    const z0 = k ? o.zs[k - 1]! : 0;
    o.ys.forEach((y, j) => o.xs.slice(1).forEach((x, i) => out.push({ key: wallKey('X', o.zk[k]!, o.yk[j]!, o.xk[i]!), dir: 'X', k, line: j, i, at: (s, z) => v3(o.xs[i]! + s, y, z), L: x - o.xs[i]!, z0, z1, beam: o.beamX, deep, fc: c.h / 2 })));
    o.xs.forEach((x, i) => o.ys.slice(1).forEach((y, j) => out.push({ key: wallKey('Y', o.zk[k]!, o.xk[i]!, o.yk[j]!), dir: 'Y', k, line: i, i: j, at: (s, z) => v3(x, o.ys[j]! + s, z), L: y - o.ys[j]!, z0, z1, beam: o.beamY, deep, fc: c.b / 2 })));
  });
  const s = o.solved; if (!s) return out;
  // רק מפתח שיש בו עמוד בשני הצדדים וקורה מעליו
  return out.flatMap((q): Bay[] => { const n = (m: number): [number, number] => (q.dir === 'X' ? [m, q.line] : [q.line, m]), a = n(q.i), e = n(q.i + 1); if (!s.stands(...a, q.k) || !s.stands(...e, q.k) || !s.seg(q.dir, q.k, q.line, q.i)) return []; const half = (p: [number, number]) => { const c0 = s.col(...p)!, v = sec(c0.p); return ((q.dir === 'X') !== !!c0.turn ? v.h : v.b) / 2; }; return [{ ...q, beam: s.prof(q.dir, q.k, q.line, q.i), deep: Math.max(s.deep(...a, q.k), s.deep(...e, q.k)), fc: Math.max(half(a), half(e)) }]; });
}
/** המפלסים של אלכסון X בתוך קומה */
const crossLevels = (q: Bay): [number, number] => [q.k ? q.z0 + 300 : q.z0 + 350, q.z1 - q.deep - 300];
/** המצב ההתחלתי: מה שהקשירות הקבועות של השלד יוצרות */
export function seeded(o: Skeleton, braced: boolean): Bracing {
  const c = defaultBracing(); if (!braced) return c;
  for (const b of bays(o)) if (b.i === 0 && (b.line === 0 || b.line === (b.dir === 'X' ? o.ys : o.xs).length - 1)) { const [lo, hi] = crossLevels(b); if (hi - lo > 800) c.walls[b.key] = 'X'; }
  return c;
}
/** עומק המישור של X אופקי: מתחת לקורות המשנה ובתוך גובה הקורות הראשיות. כל זרוע בולטת לצד אחר של המישור. null: אין לו מקום */
export function floorDrop(o: Skeleton, profile: string): number | null {
  const s = sec(profile), w = Math.max(s.h, s.b) + 5, d = (o.joist ? sec(o.joist).h : 40) + w + 5;
  return d + w <= Math.min(sec(o.beamX).h, sec(o.beamY).h) ? d : null;
}

/** החלקים של מפתח אחד. ends: באילו קצוות יש אלכסון פינה */
export function drawBay(b: Builder, q: Bay, mode: WallMode, ends: readonly ('a' | 'b')[], c: Bracing, brace: string): void {
  const id = q.key.replace(/:/g, '.'), where = `קומה ${q.k + 1}`, h = sec(q.beam).h, under = q.z1 - h;
  if (mode === 'X') {
    const [lo, hi] = crossLevels(q);
    if (hi - lo <= 800) b.problem('BRACING', `אין גובה לאלכסון X ב${where}`);
    else b.cross(`BW${id}`, brace, q.at(0, lo), q.at(q.L, hi), q.at(0, hi), q.at(q.L, lo));
  } else if (mode === 'B' || mode === 'beam') {
    const z = under - c.bGap - sec(c.bBeam).h / 2;
    if (z - (mode === 'B' ? c.bDrop : 0) < q.z0 + 300 || (mode === 'B' && 2 * (c.bRun + q.fc) + 300 >= q.L)) b.problem('BRACING', `אגד B אינו נכנס במפתח ב${where}`);
    else {
      b.el(`BW${id}.B`, 'beam', c.bBeam, q.at(0, z), q.at(q.L, z));
      if (mode === 'B') { b.el(`BW${id}.K1`, 'brace', c.bBrace, q.at(0, z - c.bDrop), q.at(c.bRun, z)); b.el(`BW${id}.K2`, 'brace', c.bBrace, q.at(q.L, z - c.bDrop), q.at(q.L - c.bRun, z)); }
    }
  } else if (mode === 'truss') {
    const z = q.z1 - h / 2;
    if (z - c.truss.depth < q.z0 + 500) b.problem('BRACING', `אין גובה למסבך ב${where}`);
    else trussLine(b, { key: `BW${id}.T`, a: q.at(0, 0), b: q.at(q.L, 0), top: () => z, bottom: () => z - c.truss.depth, topProfile: q.beam, spec: c.truss, existingTop: true });
  }
  for (const end of ends) {
    // המידות מפני העמוד ומתחתית הקורה. קו האלכסון נמשך עד צירי העמוד והקורה
    const t = c.kneeDrop / c.kneeRun, low = under - c.kneeDrop - q.fc * t, far = q.fc + c.kneeRun + h / 2 / t, s = (x: number) => (end === 'a' ? x : q.L - x);
    if (low < q.z0 + 300 || 2 * far + 200 > q.L) { b.problem('BRACING', `אלכסון הפינה אינו נכנס במפתח ב${where}`); continue; }
    b.el(`KN${id}.${end}`, 'brace', c.kneeProfile, q.at(s(0), low), q.at(s(far), q.z1 - h / 2));
  }
}
export const ENDS = ['a', 'b'] as const;
export function skeletonBracing(b: Builder, o: Skeleton & { brace: string }, c: Bracing): void {
  for (const q of bays(o)) drawBay(b, q, c.walls[q.key] ?? 'none', ENDS.filter((e) => c.knees[`${q.key}:${e}`]), c, o.brace);
  const drop = floorDrop(o, c.floorProfile);
  o.zs.forEach((z, k) => o.xs.slice(1).forEach((x1, i) => o.ys.slice(1).forEach((y1, j) => {
    if (!c.floors[floorKey(o.zk[k]!, o.xk[i]!, o.yk[j]!)] || (o.solved && !(o.solved.held(k, i, j, 'X') && o.solved.held(k, i, j, 'Y')))) return;
    if (drop === null) { b.problem('BRACING', `אין מקום לקשירה אופקית במפלס ${(z / 1000).toFixed(2)}: היא עוברת מתחת לקורות המשנה ובתוך גובה הקורות הראשיות. אפשר לבחור קורת משנה נמוכה יותר או קורות ראשיות גבוהות יותר`); return; }
    const x0 = o.xs[i]!, y0 = o.ys[j]!, n = c.floorParts, w = z - drop, base = `FB${o.zk[k]!}.${o.xk[i]!}.${o.yk[j]!}`, d = (x1 - x0) / n;
    if (d < 900) { b.problem('BRACING', 'החלקים של הקשירה האופקית צרים מדי. אפשר לבחור פחות חלקים'); return; }
    for (let m = 0; m < n; m++) { if (c.skip[`${floorKey(o.zk[k]!, o.xk[i]!, o.yk[j]!)}:${m}`]) continue; const a = x0 + m * d + (m ? 150 : 400), e = x0 + (m + 1) * d - (m < n - 1 ? 150 : 400); b.cross(n > 1 ? `${base}.${m}` : base, c.floorProfile, v3(a, y0, w), v3(e, y1, w), v3(e, y0, w), v3(a, y1, w)); }
  })));
  cladding(b, o, c);
}
/** גבולות החלקים בקומה אחת, מלמטה למעלה, כולל הקצוות */
export const rowsOf = (c: Bracing, z0: number, z1: number) => [z0, ...splitsOf(c.cladParts, c.cladLow, z1 - z0).map((z) => z0 + z), z1];
/** קיר היקפי אחד: גבולות המשבצות לגובה והפטות שבו, לפני שבודקים מה סגור */
export function wallRows(o: Skeleton, c: Bracing, dir: 'X' | 'Y', l: number): { cells: { k: number; r: number; lo: number; hi: number }[]; rows: { z: number; key: string }[]; own: boolean } {
  const lk = (dir === 'X' ? o.yk : o.xk)[l]!, own = c.rows[`${dir}${lk}`], cells = o.zs.flatMap((z1, k) => rowsOf(c, k ? o.zs[k - 1]! : 0, z1).slice(1).map((hi, r, a) => ({ k, r, lo: r ? a[r - 1]! : k ? o.zs[k - 1]! : 0, hi }))), N = cells.length;
  if (own) return { own: true, rows: own.map((z, i) => ({ z, key: `R${i}` })), cells: cells.map((q, m) => ({ ...q, lo: m ? snapTo(q.lo, own) : q.lo, hi: m < N - 1 ? snapTo(q.hi, own) : q.hi })) };
  // קורה שעוברת מעל עמוד תופסת את המקום שבו הפטה נשענת עליו: הפטה יורדת אל מתחת לקורה
  const b = sec(c.girt).b, feet = new Set(Object.values(c.gaps).flatMap((g) => { const a = g.cell.split(':'); return a[0] === dir && a[2] === lk ? [a[1]!] : []; })), inH = c.girtIn ? Math.max(0, ...bays(o).filter((q) => q.dir === dir && q.line === l).map((q) => sec(q.beam).h)) : 0, low = (z: number) => { if (inH) { const v = o.zs.find((v) => z > v - inH - b / 2 - 30 && z < v + b / 2 + 30); return v === undefined ? z : v - inH - b / 2 - 30; } const k = o.zs.findIndex((v) => z > v - 400 && z < v + 60); if (k < 0) return z; const H = Math.max(0, ...(dir === 'X' ? o.xk : o.yk).map((n) => { const d = c.over[dir === 'X' ? floorKey(o.zk[k]!, n, lk) : floorKey(o.zk[k]!, lk, n)]; return d ? sec(d === 'X' ? o.beamX : o.beamY).h : 0; })); return H ? Math.min(z, o.zs[k]! - H - b / 2 - 35) : feet.has(o.zk[k + 1] ?? '') ? Math.min(z, o.zs[k]! - b / 2 - 35) : z; };
  const at = cells.map((q, m) => ({ ...q, lo: m ? low(q.lo) : q.lo, hi: m < N - 1 ? low(q.hi) : q.hi }));
  return { own: false, cells: at, rows: at.flatMap((cell, m) => divide(m ? cell.lo : 150, m === N - 1 ? low(cell.hi - 100) : cell.hi, c.girtStep).flatMap((z, j, a) => (j === a.length - 1 && m < N - 1 ? [] : [{ z, key: `${o.zk[cell.k]!}.${cell.r}.${j}` }]))) };
}
/** הפתחים של משבצת. פתח בחלק שאינו מחופה ממתין, ואין לו שלד */
const gapsIn = (c: Bracing, q: Bay, z: number[]): GapList => Object.entries(c.gaps).filter(([, g]) => g.cell === q.key && z.slice(1).every((hi, r) => !!c.clad[`${q.key}:${r}`] || q.z0 + g.z >= hi || q.z0 + g.z + g.h <= z[r]!)).sort((a, b) => a[1].x - b[1].x);
/** חיפוי קירות לפי משבצות. בהיקף: פטות על פני העמודים. בפנים: קורות רכב בין העמודים, כדי שקירות מצטלבים לא ייפגשו */
function cladding(b: Builder, o: Skeleton & { brace: string }, c: Bracing): void {
  if (!Object.keys(c.clad).length) return; const all = bays(o), cs = sec(o.column), g = sec(c.girt), rs = sec(c.rail), R = c.cladParts, H = o.zs[o.zs.length - 1]!;
  for (const dir of ['X', 'Y'] as const) {
    const lines = dir === 'X' ? o.ys : o.xs, along = dir === 'X' ? o.xs : o.ys, ak = dir === 'X' ? o.xk : o.yk, lk = dir === 'X' ? o.yk : o.xk, last = lines.length - 1, col0 = (dir === 'X' ? cs.b : cs.h) / 2, br = sec(o.brace), V = (s: number, t: number, z: number) => (dir === 'X' ? v3(s, t, z) : v3(t, s, z)), N = along.length - 1;
    lines.forEach((t, l) => {
      // עמודים בגודל שונה באותו קיר: הפטות לפני הבולט שבהם
      const col = o.solved ? Math.max(0, ...along.map((_, n) => { const q = dir === 'X' ? o.solved!.col(n, l) : o.solved!.col(l, n), v = q && sec(q.p); return v ? ((dir === 'X') !== !!q!.turn ? v.b : v.h) / 2 : 0; })) || col0 : col0;
      const mine = all.filter((q) => q.dir === dir && q.line === l), shut = (i: number, k: number, r: number) => { const q = mine.find((x) => x.i === i && x.k === k); return !!q && r >= 0 && r < R && !!c.clad[`${q.key}:${r}`]; }; if (!mine.some((q) => Array.from({ length: R }, (_, r) => r).some((r) => c.clad[`${q.key}:${r}`]))) return;
      const axis = dir === 'X' ? `ציר ${l + 1}` : `ציר ${l < 26 ? String.fromCharCode(65 + l) : l + 1}`;
      if (l === 0 || l === last) {
        // עמוד צר: אלכסון X בולט מפניו. הפטות עוברות לפניו, על מרווח
        const crossed = mine.some((q) => c.walls[q.key] === 'X'), face = c.girtIn ? (o.solved ? Math.min(...along.flatMap((_, n) => { const q = dir === 'X' ? o.solved!.col(n, l) : o.solved!.col(l, n), v = q && sec(q.p); return v ? [((dir === 'X') !== !!q!.turn ? v.b : v.h) / 2] : []; })) : col0) - g.h : crossed ? Math.max(col, 10 + Math.max(br.b, br.h)) : col;
        if (c.girtIn && crossed && face < 10 + Math.max(br.b, br.h)) b.problem('GIRT', `קיר ב${axis}: אלכסון X במישור העמודים נכנס בפטות שבין העמודים. בקיר עם אלכסון X הפטות צריכות להיות על פני העמודים`);
        const out = l ? 1 : -1, n = V(0, out, 0), off = t + out * (face + g.h / 2), W = wallRows(o, c, dir, l), cells = W.cells, on = (i: number, m: number) => m >= 0 && m < cells.length && i >= 0 && i < N && shut(i, cells[m]!.k, cells[m]!.r), over = Math.max(0, Math.min(60, face - 10)), cell = (z: number) => cells.findIndex((q) => z <= q.hi), has = (i: number, z: number) => on(i, cell(z - 1)) || on(i, cell(z + 1));
        // פרופיל פתוח פונה למטה, כדי שלא יאסוף מים: כיוון הציור נקבע כך שצד הפתח בחתך למטה
        const down = cross(sub(V(1, 0, 0), V(0, 0, 0)), n).z > 0, inset = (id: string, a: ReturnType<typeof V>, e: ReturnType<typeof V>) => b.el(id, 'beam', c.girt, down ? a : e, down ? e : a, n);
        const rows = [...W.rows]; if (W.own) cells.slice(1).forEach((q, m) => { if (!rows.some((r) => r.z === q.lo) && along.some((_, i) => on(i, m) !== on(i, m + 1))) rows.push({ z: q.lo, key: `S${m}` }); });
        // פתחים: עמודון בציר הקורה, מהרצפה עד תחתית הקורה שמעל
        const jp = jambFor(c.jamb, col * 2), jb = sec(jp).b, gaps = new Map(mine.map((q) => [q, gapsIn(c, q, rowsOf(c, q.z0, q.z1))] as const)), opens: Opening[] = [];
        const nodesAt = (z: number): Node[] => along.flatMap((s, i) => { const q = mine.find((x) => x.i === i && z > x.z0 + 1 && z < x.z1 - sec(x.beam).h); return [{ s, key: ak[i]!, bay: i }, ...(q ? jambs(gaps.get(q)!, s, i, jb, q.z0) : [])]; });
        for (const { z, key } of rows) { const nodes = nodesAt(z), edge = (q: Node) => (q.jamb ? jb / 2 : over); runsOf(nodes, (i) => has(nodes[i]!.bay, z) && !blocked(nodes[i]!, z, g.b)).forEach((r) => { if (c.girtIn) { r.slice(1).forEach((e, i) => inset(`IG${dir}${lk[l]!}.${key}.${r[i]!.key}`, V(r[i]!.s, off, z), V(e.s, off, z))); return; } b.line(`G${dir}${lk[l]!}.${key}`, 'girt', c.girt, r.map((q) => V(q.s, off, z)), n, over, r.map((q) => q.key), r.some((q) => q.jamb) ? { start: edge(r[0]!), end: edge(r.at(-1)!), stock: b.stock } : undefined); }); }
        for (const [q, list] of gaps) for (const [id, v] of list) {
          const top = q.z1 - sec(q.beam).h, [a, e] = jambs([[id, v]], along[q.i]!, q.i, jb, q.z0) as [Node, Node];
          if (v.z + v.h > top - q.z0 - g.b - 10) { b.problem('OPENING', `פתח ב${axis}, קומה ${q.k + 1}: אין מקום למשקוף מתחת לקורה`); continue; }
          for (const x of [a, e]) b.el(`JB${id}.${x.jamb!.side}`, 'column', jp, V(x.s, t, q.z0), V(x.s, t, top), n);
          for (const f of frameRows(v, q.z0, rows.filter((r) => has(q.i, r.z) && r.z > q.z0 && r.z < top).map((r) => r.z), g.b)) if (c.girtIn) inset(`IG${f.k}${id}`, V(a.s, off, f.z), V(e.s, off, f.z)); else b.line(`G${f.k}${id}`, 'girt', c.girt, [V(a.s, off, f.z), V(e.s, off, f.z)], n, jb / 2, ['0']);
        }
        const pad = (dir === 'X' ? cs.h : cs.b) / 2 + (c.girtIn ? 0 : g.h), s0 = along[0]! - pad, s1 = along[N]! + pad, plane = t + out * (face + g.h), flip = (dir === 'X') === (out > 0), A = flip ? s1 : s0, E = flip ? s0 : s1, bare: Bare[] = [];
        for (let i = 0; i < N; i++) cells.forEach((q, m) => { if (on(i, m)) return; const a = i ? along[i]! : s0 - 1e5, e = i < N - 1 ? along[i + 1]! : s1 + 1e5; bare.push({ x0: Math.min(flip ? A - e : a - A, flip ? A - a : e - A), x1: Math.max(flip ? A - e : a - A, flip ? A - a : e - A), z0: m ? q.lo + (on(i, m - 1) ? LIP : 0) : -1e5, z1: m < cells.length - 1 ? q.hi - (on(i, m + 1) ? LIP : 0) : 1e5 }); });
        for (const [q, list] of gaps) for (const [id, v] of list) opens.push({ id, kind: v.kind, x: flip ? A - along[q.i]! - v.x - v.w : along[q.i]! + v.x - A, z: q.z0 + v.z, w: v.w, h: v.h });
        b.surface(`wall.${dir}${lk[l]!}`, 'wall', `קיר חוץ, ${axis}`, [V(A, plane, 0), V(E, plane, 0), V(E, plane, H), V(A, plane, H)], n, bare, false, opens);
        return;
      }
      for (const q of mine) {
        const on = (r: number) => shut(q.i, q.k, r), rs0 = Array.from({ length: R }, (_, r) => r); if (!rs0.some(on)) continue;
        const key = q.key.replace(/:/g, '.'), top = q.z1 - q.deep, m = rowsOf(c, q.z0, q.z1).slice(1, -1).filter((z) => z < top - 400), lv = [q.z0 + 150, ...m, top - 120], row = (z: number) => m.filter((v) => v <= z).length, half = q.fc + 10, n = V(0, 1, 0), P = (s: number, z: number) => { const a = q.at(s, z); return v3(a.x + (n.x * rs.b) / 2, a.y + (n.y * rs.b) / 2, z); };
        const gl = gapsIn(c, q, rowsOf(c, q.z0, q.z1)), nodes: Node[] = [{ s: 0, key: '0', bay: 0 }, ...jambs(gl, 0, 0, rs.b, q.z0), { s: q.L, key: '1', bay: 1 }], level: number[] = [];
        lv.slice(1).forEach((z, j) => divide(lv[j]!, z, c.girtStep).forEach((h, k, a) => { if ((k === a.length - 1 && j < lv.length - 2) || !(on(row(h - 1)) || on(row(h + 1)))) return; level.push(h); runsOf(nodes, (i) => !blocked(nodes[i]!, h, rs.b)).forEach((r) => r.slice(1).forEach((e, i) => b.el(`IR${key}.${j}.${k}${gl.length ? `.${r[i]!.key}` : ''}`, 'beam', c.rail, q.at(r[i]!.s, h), q.at(e.s, h)))); }));
        for (const [id, v] of gl) {
          if (v.z + v.h > top - q.z0 - rs.b - 10) { b.problem('OPENING', `פתח ב${axis}, קומה ${q.k + 1}: אין מקום למשקוף מתחת לקורה`); continue; }
          const [a, e] = nodes.filter((x) => x.jamb?.id === id) as [Node, Node]; for (const x of [a, e]) b.el(`JB${id}.${x.jamb!.side}`, 'column', c.rail, q.at(x.s, q.z0), q.at(x.s, q.z1 - sec(q.beam).h), n);
          for (const f of frameRows(v, q.z0, level, rs.b)) b.el(`G${f.k}${id}`, 'beam', c.rail, q.at(a.s, f.z), q.at(e.s, f.z));
        }
        const [A, E] = dir === 'X' ? [q.L - half, half] : [half, q.L - half];
        b.surface(`in.${key}`, 'inner', `קיר פנימי, ${axis}, מפתח ${q.i + 1}, קומה ${q.k + 1}`, [P(A, q.z0), P(E, q.z0), P(E, top - 15), P(A, top - 15)], n, Array.from({ length: m.length + 1 }, (_, r) => r).filter((r) => !on(r)).map((r) => ({ x0: -1e5, x1: 1e5, z0: r ? m[r - 1]! - q.z0 + (on(r - 1) ? LIP : 0) : -1e5, z1: r < m.length ? m[r]! - q.z0 - (on(r + 1) ? LIP : 0) : 1e5 })), false, gl.map(([id, v]) => ({ id, kind: v.kind, x: dir === 'X' ? A - v.x - v.w : v.x - A, z: v.z, w: v.w, h: v.h })));
      }
    });
  }
}
