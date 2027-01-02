import { stamp } from '../core/source';
import { add, cross, dist, dot, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import type { GutterSettings, Opening, Project, ValidationIssue } from '../model/types';
import type { Surface } from '../structures';
import { areaOf2, bands, clip, pieces, type P2 } from '../structures/cover';

/**
 * מעטפת: חיפוי, מזחלות ומרזבים. עובדת על משטחים (מצולעים מישוריים) ואינה יודעת איזה מבנה יצר אותם.
 * נתוני הלוחות הם מידות כלליות; יש לאמת מול הספק לפני הזמנה.
 */
export interface CladSystem { key: string; name: string; kind: 'sheet' | 'panel'; cover: number; t: number; height: number; kg: number; maxLen: number }
export const SYSTEMS: CladSystem[] = [
  { key: 'sheet35', name: 'פח טרפזי 35 מ"מ', kind: 'sheet', cover: 1000, t: 0.6, height: 35, kg: 6, maxLen: 12000 },
  { key: 'sheet18', name: 'פח גלי / טרפזי 18 מ"מ', kind: 'sheet', cover: 1050, t: 0.5, height: 18, kg: 4.8, maxLen: 12000 },
  { key: 'panel50', name: 'פנל מבודד 50 מ"מ', kind: 'panel', cover: 1000, t: 50, height: 50, kg: 11, maxLen: 12000 },
  { key: 'panel80', name: 'פנל מבודד 80 מ"מ', kind: 'panel', cover: 1000, t: 80, height: 80, kg: 12.5, maxLen: 12000 },
  { key: 'panel100', name: 'פנל מבודד 100 מ"מ', kind: 'panel', cover: 1000, t: 100, height: 100, kg: 13.5, maxLen: 12000 },
];
export const systemOf = (k?: string) => SYSTEMS.find((s) => s.key === k) ?? SYSTEMS[0]!;
export const CLAD_COLORS: { key: string; name: string; hex: string }[] = [
  { key: 'white', name: 'לבן', hex: '#e9ecec' }, { key: 'silver', name: 'כסוף', hex: '#b9c0c4' }, { key: 'sand', name: 'חול', hex: '#d8c8a4' },
  { key: 'blue', name: 'כחול', hex: '#3f6f9f' }, { key: 'green', name: 'ירוק', hex: '#4f7a5c' }, { key: 'red', name: 'אדום', hex: '#a4473a' }, { key: 'graphite', name: 'גרפיט', hex: '#4a5055' },
];

export interface SheetPiece { id: string; surfaceId: string; poly: P2[]; len: number; w: number; /** חיתוך שאינו ישר: שיפוע או פתח */ cut: boolean; pts: Vec3[] }
export interface CladSurface {
  s: Surface; on: boolean; sys: CladSystem; color: string; openings: Opening[];
  /** מערכת מקומית: x לאורך השפה התחתונה, y במעלה המשטח */
  O: Vec3; X: Vec3; Y: Vec3; poly: P2[]; area: number; net: number; L: number; H: number; sheets: SheetPiece[]; gutter: boolean;
}
export interface Flashing { key: string; name: string; length: number; girth: number; pcs: number; from: Vec3; to: Vec3 }
export interface GutterRun {
  id: string; name: string; a: Vec3; b: Vec3; out: Vec3; length: number; area: number; valley: boolean;
  pieces: { x: number; len: number; outlets: number[] }[]; downs: { x: number; top: Vec3; foot: Vec3; h: number }[]; hangers: number; areaPer: number;
}
export interface Envelope { surfaces: CladSurface[]; flashings: Flashing[]; gutters: GutterRun[]; issues: ValidationIssue[] }

const area = areaOf2;
function surface(s: Surface, p: Project): CladSurface {
  const set = p.surfaces[s.id] ?? {}, sys = systemOf(set.system), O = s.q[0]!, X = norm(sub(s.q[1]!, O)), Y = norm(cross(s.n, X)), flip = dot(sub(s.q[s.q.length - 1]!, O), Y) < 0;
  const Yy = flip ? scale(Y, -1) : Y, poly = s.q.map((q): P2 => { const r = sub(q, O); return [dot(r, X), dot(r, Yy)]; });
  const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const on = (set.on ?? s.kind !== 'floor') && !s.off, parts = pieces(poly, s.bare), openings = s.kind === 'wall' || s.kind === 'inner' ? [...(set.openings ?? []), ...(s.openings ?? [])] : [];
  const sheets: SheetPiece[] = [];
  const at = (q: P2) => add(O, add(scale(X, q[0]), scale(Yy, q[1])));
  let i = -1;
  if (on) for (const part of parts) for (let x = part.a; x < part.b - 1; x += sys.cover) {
    i++; const x1 = part.b, strip = clip(clip(part.poly, 0, x, false), 0, Math.min(x + sys.cover, x1), true);
    if (strip.length < 3) continue;
    // פתח שתופס את כל רוחב הלוח מפצל אותו; פתח חלקי נחתך באתר ומסומן
    let segs: P2[][] = [strip], notch = false;
    for (const o of openings) {
      if (o.x + o.w <= x + 1 || o.x >= Math.min(x + sys.cover, x1) - 1) continue;
      if (o.x <= x + 1 && o.x + o.w >= Math.min(x + sys.cover, x1) - 1) segs = segs.flatMap((g) => [clip(g, 1, o.z, true), clip(g, 1, o.z + o.h, false)]).filter((g) => g.length > 2 && area(g) > 2e4);
      else notch = true;
    }
    segs.forEach((g, k) => {
      const lo = Math.min(...g.map((q) => q[1])), hi = Math.max(...g.map((q) => q[1])), n = Math.ceil((hi - lo) / sys.maxLen - 1e-6);
      for (let m = 0; m < n; m++) {
        const piece = n === 1 ? g : clip(clip(g, 1, lo + ((hi - lo) * m) / n, false), 1, lo + ((hi - lo) * (m + 1)) / n, true);
        if (piece.length < 3) continue;
        const a = Math.min(...piece.map((q) => q[1])), b = Math.max(...piece.map((q) => q[1])), lap = m < n - 1 ? 200 : 0;
        const straight = piece.length === 4 && piece.filter((q) => Math.abs(q[1] - a) < 1).length === 2 && piece.filter((q) => Math.abs(q[1] - b) < 1).length === 2;
        sheets.push({ id: `${s.id}#${i}.${k}.${m}`, surfaceId: s.id, poly: piece, len: Math.round(b - a + lap), w: Math.round(Math.max(...piece.map((q) => q[0])) - Math.min(...piece.map((q) => q[0]))), cut: notch || !straight, pts: piece.map(at) });
      }
    });
  }
  const gross = s.bare?.length ? parts.reduce((a, q) => a + area(q.poly), 0) : area(poly), net = gross - openings.reduce((a, o) => a + o.w * o.h, 0);
  return { s, on, sys, color: set.color ?? (s.kind === 'roof' ? 'silver' : 'white'), openings, O, X, Y: Yy, poly, area: gross, net, L: x1 - x0, H: y1 - y0, sheets, gutter: s.kind === 'roof' && (set.gutter ?? true) };
}

const near = (a: Vec3, b: Vec3, tol: number) => dist(a, b) < tol;
const sameEdge = (a: [Vec3, Vec3], b: [Vec3, Vec3], tol: number) => (near(a[0], b[0], tol) && near(a[1], b[1], tol)) || (near(a[0], b[1], tol) && near(a[1], b[0], tol));

export const GUTTER_FLAT = (g: GutterSettings) => flatWidth([g.lip, g.front, g.width, g.back], g.t);
/** פריסת פח מכופף ב-90°: סכום מידות חוץ פחות קיזוז לכל כיפוף. רדיוס פנימי = עובי, מקדם K=0.42 */
export function flatWidth(outside: number[], t: number): number { return Math.round((outside.reduce((a, x) => a + x, 0) - (outside.length - 1) * bendDeduction(t)) * 10) / 10; }
export const bendDeduction = (t: number) => 2 * (t + t) - (Math.PI / 2) * (t + 0.42 * t);

export function buildEnvelope(p: Project, surfaces: Surface[]): Envelope {
  const cs = surfaces.map((s) => surface(s, p)), issues: ValidationIssue[] = [], flashings: Flashing[] = [], gutters: GutterRun[] = [], g = p.settings.gutter;
  const roofs = cs.filter((c) => c.s.kind === 'roof' && c.on), walls = cs.filter((c) => c.s.kind === 'wall' && c.on);
  const fl = (key: string, name: string, a: Vec3, b: Vec3, girth: number) => { const L = dist(a, b); if (L > 50) flashings.push({ key, name, length: L, girth, pcs: Math.ceil(L / 3000), from: a, to: b }); };
  const low = (c: CladSurface): [Vec3, Vec3] => [c.s.q[0]!, c.s.q[1]!], high = (c: CladSurface): [Vec3, Vec3] => [c.s.q[2]!, c.s.q[3]!];
  const done = new Set<string>();
  roofs.forEach((c, i) => {
    // רכס וגיא: שפה משותפת לשני משטחי גג
    const ridge = roofs.find((d, k) => k > i && sameEdge(high(c), high(d), 350));
    if (ridge) { fl('ridge', 'רוכב רכס', high(c)[0], high(c)[1], 500); done.add(`${c.s.id}h`); done.add(`${ridge.s.id}h`); }
    const step = roofs.some((d) => d !== c && (sameEdge(high(c), low(d), 350)));
    if (!done.has(`${c.s.id}h`) && !step) fl('top', 'פח קצה עליון', high(c)[0], high(c)[1], 400);
    fl('rake', 'פח חזית בשיפוע', c.s.q[1]!, c.s.q[2]!, 400); fl('rake', 'פח חזית בשיפוע', c.s.q[3]!, c.s.q[0]!, 400);
    const valley = roofs.find((d) => d !== c && sameEdge(low(c), low(d), 700)), cont = roofs.some((d) => d !== c && sameEdge(low(c), high(d), 350)), flat = Math.abs(c.Y.z) < 0.01;
    if (cont || done.has(`${c.s.id}l`)) return;
    if (valley) done.add(`${valley.s.id}l`);
    if (!c.gutter && !(valley && valley.gutter)) { fl('eave', 'פח שפה תחתונה', low(c)[0], low(c)[1], 250); return; }
    if (flat) { issues.push({ code: 'FLATROOF', severity: 'warning', surfaceId: c.s.id, message: `${c.s.name}: גג ללא שיפוע, המים לא יגיעו למזחלת` }); return; }
    // אזור הניקוז: כל המשטחים שזורמים לשפה הזו
    let A = (c.area + (valley?.area ?? 0)) / 1e6; let up: CladSurface | undefined = c;
    for (let k = 0; k < 20 && up; k++) { const cur: CladSurface = up; up = roofs.find((d) => d !== cur && sameEdge(high(cur), low(d), 350)); if (up) A += up.area / 1e6; }
    let [a, b] = low(c);
    const out0 = norm(v3(-c.Y.x, -c.Y.y, 0)), L = dist(a, b), dir = norm(sub(b, a));
    if (valley) { const [p0, p1] = low(valley); const q0 = near(a, p0, 700) ? p0 : p1, q1 = q0 === p0 ? p1 : p0; a = scale(add(a, q0), 0.5); b = scale(add(b, q1), 0.5); }
    const n = Math.max(1, Math.ceil(A / g.areaPerDown), Math.ceil(L / 25000)), xs = Array.from({ length: n }, (_, k) => (n === 1 ? Math.min(300, L / 2) : 300 + ((L - 600) * k) / (n - 1)));
    const step2 = g.pieceLength - g.overlap, pcs = Math.max(1, Math.ceil((L - g.overlap) / step2)), pieces = Array.from({ length: pcs }, (_, k) => { const x = k * step2, len = Math.min(g.pieceLength, L - x); return { x, len: Math.round(len), outlets: xs.filter((o) => o >= x + (k ? g.overlap : 0) && o < x + len + (k === pcs - 1 ? 1 : 0)).map((o) => Math.round(o - x)) }; });
    const ctr = valley ? v3(0, 0, 0) : scale(out0, g.width / 2), drop = v3(0, 0, -(valley ? g.back : Math.max(g.back, g.front)));
    const downs = xs.map((x) => { const top = add(add(add(a, scale(dir, x)), ctr), drop); return { x, top, foot: v3(top.x, top.y, 0), h: Math.max(0, top.z) }; });
    gutters.push({ id: c.s.id, name: valley ? 'מזחלת גיא' : `מזחלת, ${c.s.name}`, a, b, out: out0, length: L, area: A, valley: !!valley, pieces, downs, hangers: Math.ceil(L / g.hangerStep) + 1, areaPer: A / n });
    // מרזב שעובר בתוך פתח בקיר
    for (const d of downs) for (const w of walls) for (const o of w.openings) { const r = sub(d.top, w.O), x = dot(r, w.X); if (Math.abs(dot(r, w.s.n)) < 900 && x > o.x - g.downD && x < o.x + o.w + g.downD) issues.push({ code: 'DOWNOPEN', severity: 'warning', surfaceId: w.s.id, message: `מרזב עובר מול פתח ב${w.s.name}` }); }
  });
  /** קטעי הגובה הסגורים בשפה האנכית של הקיר */
  const closedAt = (c: CladSurface, q: Vec3): P2[] => { const b = bands(c.poly, c.s.bare ?? []), x = dot(sub(q, c.O), c.X); return (Math.abs(x - b[0]!.a) < Math.abs(x - b[b.length - 1]!.b) ? b[0]! : b[b.length - 1]!).iv.map(([lo, hi]) => [lo + c.O.z, hi + c.O.z]); };
  // פינות אנכיות בין קירות
  walls.forEach((c, i) => walls.slice(i + 1).forEach((d) => {
    const e = (x: CladSurface): [Vec3, Vec3][] => { const q = x.s.q; return [[q[1]!, q[2]!], [q[q.length - 1]!, q[0]!]]; };
    for (const a of e(c)) for (const b of e(d)) { const la = a[0].z < a[1].z ? a[0] : a[1], lb = b[0].z < b[1].z ? b[0] : b[1]; if (Math.hypot(la.x - lb.x, la.y - lb.y) < 450) { const top = Math.min(Math.max(a[0].z, a[1].z), Math.max(b[0].z, b[1].z)); if (!c.s.bare && !d.s.bare) fl('corner', 'פינה חיצונית', la, v3(la.x, la.y, top), 350); else for (const [p, q] of closedAt(c, la)) for (const [r, t] of closedAt(d, lb)) fl('corner', 'פינה חיצונית', v3(la.x, la.y, Math.max(p, r)), v3(la.x, la.y, Math.max(p, r, Math.min(q, t, top))), 350); } }
  }));
  for (const w of [...walls, ...cs.filter((c) => c.s.kind === 'inner' && c.on)]) {
    if (!w.s.bare) fl('base', 'פח תחתון (סף מים)', w.s.q[0]!, w.s.q[1]!, 200);
    else {
      // שפות של חיפוי חלקי: תחתית, ראש וצדדים
      const at = (x: number, y: number) => add(w.O, add(scale(w.X, x), scale(w.Y, y))), B = bands(w.poly, w.s.bare), H = Math.max(...w.poly.map((q) => q[1])), cap = (x: number, hi: number) => { const s = clip(clip(w.poly, 0, x - 1, false), 0, x + 1, true).map((q) => q[1]); return Math.min(hi, Math.max(...s)); };
      for (const q of B) for (const [lo, hi] of q.iv) { if (lo < 50) fl('base', 'פח תחתון (סף מים)', at(q.a, lo), at(q.b, lo), 200); else fl('under', 'פח גמר תחתון', at(q.a, lo), at(q.b, lo), 250); if (hi < H - 1) fl('over', 'פח גמר עליון', at(q.a, hi), at(q.b, hi), 250); }
      B.slice(1).forEach((q, i) => { const x = q.a, l = B[i]!.iv, r = q.iv, zs = [...new Set([...l, ...r].flat())].sort((a, b) => a - b), is = (v: P2[], z: number) => v.some(([a, b]) => z > a && z < b); zs.slice(1).forEach((z, k) => { const a = zs[k]!, m = (a + z) / 2, top = cap(x, z); if (is(l, m) !== is(r, m) && top > a) fl('side', 'פח גמר צד', at(x, a), at(x, top), 300); }); });
      for (const o of w.openings) if (!pieces(w.poly, w.s.bare).some((q) => o.x >= q.a - 1 && o.x + o.w <= q.b + 1 && o.z >= q.lo - 1 && o.z + o.h <= q.hi + 1)) issues.push({ code: 'OPENING', severity: 'warning', surfaceId: w.s.id, message: `פתח חורג מהחלק המחופה ב${w.s.name}` });
    }
    for (const o of w.openings) {
      const at = (x: number, y: number) => add(w.O, add(scale(w.X, x), scale(w.Y, y)));
      fl('jamb', 'פח מסגרת לפתח', at(o.x, o.z), at(o.x, o.z + o.h), 300); fl('jamb', 'פח מסגרת לפתח', at(o.x + o.w, o.z), at(o.x + o.w, o.z + o.h), 300); fl('head', 'פח מעל פתח', at(o.x, o.z + o.h), at(o.x + o.w, o.z + o.h), 300);
      if (o.z > 50) fl('sill', 'אדן', at(o.x, o.z), at(o.x + o.w, o.z), 250);
      const corners: P2[] = [[o.x, o.z], [o.x + o.w, o.z], [o.x + o.w, o.z + o.h], [o.x, o.z + o.h]];
      if (corners.some((q) => !insideP(w.poly, q))) issues.push({ code: 'OPENING', severity: 'error', surfaceId: w.s.id, message: `פתח חורג מגבולות ${w.s.name}` });
      w.openings.filter((x) => x.id > o.id && x.x < o.x + o.w && x.x + x.w > o.x && x.z < o.z + o.h && x.z + x.h > o.z).forEach(() => issues.push({ code: 'OPENING', severity: 'error', surfaceId: w.s.id, message: `שני פתחים חופפים ב${w.s.name}` }));
    }
  }
  return stamp({ surfaces: cs, flashings, gutters, issues }, p, surfaces);
}
const insideP = (c: P2[], q: P2) => { let r = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) { const a = c[i]!, b = c[j]!; if (a[1] > q[1] + 0.01 !== b[1] > q[1] + 0.01 && q[0] < ((b[0] - a[0]) * (q[1] + 0.01 - a[1])) / (b[1] - a[1]) + a[0] + 1) r = !r; } return r; };

/** חתך המזחלת (מידות חוץ), מהדופן הפנימית אל השפה החיצונית: x החוצה, y למעלה */
export const gutterSection = (g: GutterSettings): P2[] => [[0, 0], [0, -g.back], [g.width, -g.back], [g.width, -g.back + g.front], [g.width - g.lip, -g.back + g.front]];

/** רשימת לוחות מקובצת לפי מערכת, צבע ואורך */
export function sheetList(e: Envelope): { system: string; color: string; surface: string; len: number; w: number; cut: boolean; qty: number; area: number }[] {
  const m = new Map<string, ReturnType<typeof sheetList>[number]>();
  for (const c of e.surfaces) for (const s of c.sheets) {
    const k = [c.sys.key, c.color, c.s.id, s.len, s.w, s.cut].join('|'), r = m.get(k), color = CLAD_COLORS.find((x) => x.key === c.color)?.name ?? '';
    if (r) r.qty++; else m.set(k, { system: c.sys.name, color, surface: c.s.name, len: s.len, w: s.w, cut: s.cut, qty: 1, area: 0 });
  }
  return [...m.values()].map((r) => ({ ...r, area: (r.qty * r.len * r.w) / 1e6 })).sort((a, b) => a.system.localeCompare(b.system) || a.surface.localeCompare(b.surface) || b.len - a.len);
}
