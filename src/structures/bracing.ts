import { v3 } from '../core/vec';
import { sec } from '../profiles/sec';
import { tryProfile } from '../profiles/library';
import type { Builder } from './kit';
import { trussDefault, trussLine, type TrussSpec, type WallMode } from './shed-layout';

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
}
export const defaultBracing = (): Bracing => ({ version: 1, walls: {}, knees: {}, floors: {}, kneeDrop: 800, kneeRun: 800, kneeProfile: 'SHS80x4', bBeam: 'RHS120x80x5', bBrace: 'SHS80x4', bDrop: 1000, bRun: 1000, bGap: 150, truss: { ...trussDefault(), depth: 800 }, floorProfile: 'L50x5' });
export const wallKey = (dir: 'X' | 'Y', level: string, line: string, from: string) => `${dir}:${level}:${line}:${from}`;
export const floorKey = (level: string, x: string, y: string) => `${level}:${x}:${y}`;

const dict = (v: unknown, ok: (x: unknown) => boolean) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).length <= 8000 && Object.entries(v).every(([k, x]) => /^[\w:.-]+$/.test(k) && ok(x));
const num = (v: unknown, a: number, b: number) => typeof v === 'number' && v >= a && v <= b, prof = (v: unknown) => typeof v === 'string' && !!tryProfile(v);
export function bracingOf(s: unknown): { cfg: Bracing; error?: string } {
  if (!s) return { cfg: defaultBracing() };
  try {
    const q = JSON.parse(String(s)) as Bracing, c = { ...defaultBracing(), ...q }, t = c.truss;
    if (q.version !== 1 || !dict(c.walls, (v) => ['none', 'X', 'B', 'truss', 'beam'].includes(String(v))) || !dict(c.knees, (v) => v === true) || !dict(c.floors, (v) => v === true)) throw Error();
    if (!num(c.kneeDrop, 200, 4000) || !num(c.kneeRun, 200, 6000) || !num(c.bDrop, 200, 4000) || !num(c.bRun, 200, 6000) || !num(c.bGap, 0, 1500) || ![c.kneeProfile, c.bBeam, c.bBrace, c.floorProfile, t.bottom, t.diag, t.vert].every(prof)) throw Error();
    if (!num(t.depth, 300, 6000) || !num(t.panels, 2, 40) || !Number.isInteger(t.panels) || !['pratt', 'howe', 'warren'].includes(t.pattern)) throw Error();
    return { cfg: c };
  } catch { return { cfg: defaultBracing(), error: 'הגדרת החיזוקים בקובץ אינה תקינה, ולא הופעלה' }; }
}

export interface Skeleton { xs: number[]; ys: number[]; zs: number[]; xk: string[]; yk: string[]; zk: string[]; column: string; beamX: string; beamY: string; joist?: string }
/** מפתח אחד בקיר: בין שני עמודים סמוכים, מהמפלס שמתחת ועד הקורה */
export interface Bay { key: string; dir: 'X' | 'Y'; k: number; line: number; i: number; /** נקודה לאורך המפתח */ at: (s: number, z: number) => ReturnType<typeof v3>; L: number; z0: number; /** מפלס עליון */ z1: number; beam: string; /** הקורה הגבוהה שמגיעה לצומת */ deep: number; /** חצי עמוד בכיוון המפתח */ fc: number }
export function bays(o: Skeleton): Bay[] {
  const c = sec(o.column), deep = Math.max(sec(o.beamX).h, sec(o.beamY).h), out: Bay[] = [];
  o.zs.forEach((z1, k) => {
    const z0 = k ? o.zs[k - 1]! : 0;
    o.ys.forEach((y, j) => o.xs.slice(1).forEach((x, i) => out.push({ key: wallKey('X', o.zk[k]!, o.yk[j]!, o.xk[i]!), dir: 'X', k, line: j, i, at: (s, z) => v3(o.xs[i]! + s, y, z), L: x - o.xs[i]!, z0, z1, beam: o.beamX, deep, fc: c.h / 2 })));
    o.xs.forEach((x, i) => o.ys.slice(1).forEach((y, j) => out.push({ key: wallKey('Y', o.zk[k]!, o.xk[i]!, o.yk[j]!), dir: 'Y', k, line: i, i: j, at: (s, z) => v3(x, o.ys[j]! + s, z), L: y - o.ys[j]!, z0, z1, beam: o.beamY, deep, fc: c.b / 2 })));
  });
  return out;
}
/** המצב ההתחלתי: מה שהקשירות הקבועות של השלד יוצרות */
export function seeded(o: Skeleton, braced: boolean): Bracing {
  const c = defaultBracing(); if (!braced) return c;
  for (const b of bays(o)) if (b.i === 0 && (b.line === 0 || b.line === (b.dir === 'X' ? o.ys : o.xs).length - 1)) c.walls[b.key] = 'X';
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
    const lo = q.k ? q.z0 + 300 : q.z0 + 350, hi = q.z1 - q.deep - 300;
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
    if (!c.floors[floorKey(o.zk[k]!, o.xk[i]!, o.yk[j]!)]) return;
    if (drop === null) { b.problem('BRACING', `אין מקום לקשירה אופקית במפלס ${(z / 1000).toFixed(2)}: היא עוברת מתחת לקורות המשנה ובתוך גובה הקורות הראשיות. אפשר לבחור קורת משנה נמוכה יותר או קורות ראשיות גבוהות יותר`); return; }
    const x0 = o.xs[i]!, y0 = o.ys[j]!, e = 400, w = z - drop;
    b.cross(`FB${o.zk[k]!}.${o.xk[i]!}.${o.yk[j]!}`, c.floorProfile, v3(x0 + e, y0, w), v3(x1 - e, y1, w), v3(x1 - e, y0, w), v3(x0 + e, y1, w));
  })));
}
