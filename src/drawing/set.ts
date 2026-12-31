import {placeValues} from "./placement";
import {shownMm} from "./printed-mm";
import {steelManifest} from '../fab/manifest';
import { strToU8, zipSync } from 'fflate';
import { cross, dot, norm, sub, type Vec3 } from '../core/vec';
import type { Model } from '../connect/engine';
import { stamp } from '../core/source';
import { approvalOf } from '../approval';
import { externalState } from '../external';
import { statuses } from '../checks/centre';
import { STATE_NAME } from '../checks/coverage';
import { assertRelease, type Release } from '../release';
import { FAMILY_NAME } from '../connect/registry';
import { gutterFiles, plateDxf, plateFile, profileFiles, toBytes } from '../fab/cutfiles';
import { bomTables, sequenceTable, toXlsx, type Table } from '../fab/export';
import { computeBom, cutPlans } from '../fab/bom';
import { projectToIfc } from '../fab/ifc';
import type { Fabrication } from '../fab/marks';
import { nestParts, nestPlates, nestTables, nestZip, type NestResult } from '../fab/nesting';
import { localFrame } from '../geometry/frame';
import { effectiveGrid } from '../model/grid';
import type { DerivedModel, Member, Project } from '../model/types';
import { hull, type Pt } from '../connect/builder';
import { sheetList, type Envelope } from '../envelope';
import { sec as secOf } from '../profiles/sec';
import { assemblySheet, renderIso } from './assembly';
import { sheetToDxf } from './dxf';
import { placeLabels, type LabelReq } from './labels';
import { partSheet } from './part';
import { sheetsToPdf } from './pdf';
import { drawArea, fitScale, frameAndTitle, newSheet, today, View, type P, type Sheet, type SheetSize, type TitleInfo } from './sheet';
import { cachedSolidPure } from './solidCache';

/** ערכת השרטוטים: כל גיליון מתואר כאן פעם אחת, וממנו נוצרים תצוגה, PDF ו-DXF */
export type SheetKind = 'erection' | 'assembly' | 'part' | 'joint';
export interface SheetRef { /** כל הצמתים שהשרטוט מתאר */ joints?: string[]; id: string; kind: SheetKind; title: string; sub: string; number: string; make: () => Sheet }
export const KIND_NAME: Record<SheetKind, string> = { erection: 'הרכבה', assembly: 'מכלולים', part: 'חלקים', joint: 'מחברים' };

const titleOf = (p: Project, title: string, number: string, extra: Partial<TitleInfo> = {}, ok = approvalOf(p)): TitleInfo => ({
  company: p.settings.plant.name, project: p.meta.name, projectNo: p.meta.number, client: p.meta.client, title, number, rev: p.revision.current, scale: '', date: today(),
  status: ok ? 'לייצור' : 'טיוטה', drawnBy: p.meta.drawnBy, checkedBy: p.settings.checkedBy, approvedBy: ok?.by ?? '', note: ok ? `אושר: ${ok.by}, ${ok.ref}`.slice(0, 70) : 'טיוטה, לא לייצור. טרום-תכן – לאשר מול מהנדס',
  revisions: p.revision.log.map((r) => ({ rev: r.rev, date: r.date, note: r.note })), material: p.settings.steel, finish: p.settings.finish, exec: p.settings.execClass, details: p.settings.plant.details, logo: p.settings.plant.logo, ...extra,
});
const finish = (s: Sheet, scale: number) => { s.scale = scale; s.title.scale = scale ? `1:${scale}` : 'ללא'; frameAndTitle(s); return s; };

// ───────── מבטי הרכבה ─────────
interface Proj { x: Vec3; y: Vec3 }
const pr = (q: Vec3, v: Proj): P => ({ x: dot(q, v.x), y: dot(q, v.y) });
const outline = (m: Member, v: Proj): Pt[] => { const s = cachedSolidPure(m); return hull([...s.startRing, ...s.endRing].map((q): Pt => { const k = pr(q, v); return [k.x, k.y]; })); };
function erection(p: Project, fab: Fabrication, ms: Member[], v: Proj, title: string, number: string, axes: { label: string; pos: number }[], cross2: { label: string; pos: number }[] | null, levels: number[]): Sheet {
  const size: SheetSize = p.settings.paper, sh = newSheet(size, titleOf(p, title, number), 1), A = drawArea(sh), polys = ms.map((m) => outline(m, v)), all = polys.flat();
  if (!all.length) return finish(sh, 0);
  const x0 = Math.min(...all.map((q) => q[0])), x1 = Math.max(...all.map((q) => q[0])), y0 = Math.min(...all.map((q) => q[1])), y1 = Math.max(...all.map((q) => q[1]));
  const box = { x0: A.x0 + 16, x1: A.x1 - 16, y0: A.y0 + 22, y1: A.y1 - 8 }, k = fitScale(x1 - x0, y1 - y0, box.x1 - box.x0, box.y1 - box.y0);
  const w = (x1 - x0) / k, h = (y1 - y0) / k, view = new View(sh, k, { x: (box.x0 + box.x1 - w) / 2, y: (box.y0 + box.y1 - h) / 2 }, { x: x0, y: y0 });
  const inX = axes.filter((a) => a.pos > x0 - 600 && a.pos < x1 + 600), low = y0 - 9 * k;
  for (const a of inX) { view.line({ x: a.pos, y: low }, { x: a.pos, y: y1 + 4 * k }, 'AXIS'); view.bubble({ x: a.pos, y: low - 3.2 * k }, a.label); }
  inX.slice(1).forEach((a, i) => view.dim({ x: inX[i]!.pos, y: y0 }, { x: a.pos, y: y0 }, { x: 1, y: 0 }, -6));
  if (cross2) for (const a of cross2.filter((a) => a.pos > y0 - 600 && a.pos < y1 + 600)) { view.line({ x: x0 - 9 * k, y: a.pos }, { x: x1 + 4 * k, y: a.pos }, 'AXIS'); view.bubble({ x: x0 - 12.2 * k, y: a.pos }, a.label); }
  if (cross2) cross2.filter((a) => a.pos > y0 - 600 && a.pos < y1 + 600).forEach((a, i, l) => { if (i) view.dim({ x: x0, y: l[i - 1]!.pos }, { x: x0, y: a.pos }, { x: 0, y: 1 }, 6); });
  for (const z of levels) if (z > y0 - 300 && z < y1 + 300) view.level({ x: x1 + 2 * k, y: z }, z);
  polys.forEach((q) => view.poly(q.map(([x, y]) => ({ x, y })), true, 'OUTLINE'));
  const seen = new Set<string>(), labels: LabelReq[] = [];
  ms.forEach((m, i) => {
    const part = fab.parts.find((x) => x.memberId === m.id), as = fab.assemblies.find((a) => a.id === part?.assembly) ?? fab.assemblies.find((a) => part && a.parts.includes(part.id));
    const mark = as?.mark ?? part?.mark; if (!mark) return;
    const c = polys[i]!, a = pr(m.start, v), b = pr(m.end, v), at = view.p((a.x + b.x) / 2, (a.y + b.y) / 2);
    if (!c.length) return;
    let rot = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; if (rot > 90.1) rot -= 180; if (rot < -89.9) rot += 180;
    const len = Math.hypot(b.x - a.x, b.y - a.y) / k, key = `${mark}|${Math.round(at.x / 6)}|${Math.round(at.y / 4)}`;
    if (seen.has(key)) return; seen.add(key);
    labels.push({ p: { x: at.x, y: at.y + 0.7 }, s: mark, h: 2.5, layer: 'MARK', bold: true, rot: len > 8 ? rot : 0 });
  });
  placeLabels(sh, labels, { x0: A.x0, x1: A.x1, y0: A.y0, y1: A.y1 });

  return finish(sh, k);
}

// ───────── גיליון מחבר ─────────
/** קטע בתוך מצולע קמור */
function clipLine(a: P, b: P, poly: Pt[]): [P, P] | null {
  let t0 = 0, t1 = 1; const cx = poly.reduce((z, q) => z + q[0], 0) / poly.length, cy = poly.reduce((z, q) => z + q[1], 0) / poly.length;
  for (let i = 0; i < poly.length; i++) {
    const q = poly[i]!, r = poly[(i + 1) % poly.length]!, f = (x: number, y: number) => (r[0] - q[0]) * (y - q[1]) - (r[1] - q[1]) * (x - q[0]), s = Math.sign(f(cx, cy)) || 1, A = f(a.x, a.y) * s, B = f(b.x, b.y) * s;
    if (A < 0 && B < 0) return null;
    if (A < 0) t0 = Math.max(t0, A / (A - B)); else if (B < 0) t1 = Math.min(t1, A / (A - B));
  }
  const at = (t: number): P => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return t1 > t0 ? [at(t0), at(t1)] : null;
}
/** האלמנט מקוצר לסביבת הצומת, לתצוגה בלבד */
function near(m: Member, c: Vec3, r: number): Member {
  if (m.connId) return m;
  const f = localFrame(m), t = dot(sub(c, m.start), f.ex), n: Member = { ...m };
  if (t - r > 0) { delete n.startCut; if (n.cope) { n.cope = { ...n.cope }; delete n.cope.start; } n.start = { x: m.start.x + f.ex.x * (t - r), y: m.start.y + f.ex.y * (t - r), z: m.start.z + f.ex.z * (t - r) }; }
  if (t + r < f.length) { delete n.endCut; if (n.cope) { n.cope = { ...n.cope }; delete n.cope.end; } n.end = { x: m.start.x + f.ex.x * (t + r), y: m.start.y + f.ex.y * (t + r), z: m.start.z + f.ex.z * (t + r) }; }
  return n;
}
export function jointSheet(p: Project, d: Model, fab: Fabrication, id: string, number: string): Sheet {
  const c = d.connById.get(id)!, j = d.joints.get(id)!, sh = newSheet(p.settings.paper, titleOf(p, `${FAMILY_NAME[c.type]}: ${c.label}`, number), 1), A = drawArea(sh);
  const ctr = j.site.p, parts = c.parts.map((x) => d.byId.get(x)!), solidParts = parts.filter((m) => m.kind === 'plate' || m.kind === 'cleat');
  const ext = Math.max(200, ...solidParts.flatMap((m) => { const s = cachedSolidPure(m); return [...s.startRing, ...s.endRing].map((q) => Math.hypot(q.x - ctr.x, q.y - ctr.y, q.z - ctr.z)); })) + 60;
  const mem = c.members.map((x) => near(d.byId.get(x)!, ctr, ext)), draw = [...mem, ...solidParts, ...parts.filter((m) => m.kind === 'bolt' || m.kind === 'anchor')];
  // מבט ראשי: מישור הצומת (האלמנט המתחבר והנושא); השני ניצב לו
  const a = localFrame(d.byId.get(c.members[0]!)!).ex, b = c.members[1] ? localFrame(d.byId.get(c.members[1])!).ex : { x: 1, y: 0, z: 0 };
  let n = cross(a, b); n = Math.hypot(n.x, n.y, n.z) < 0.1 ? cross(a, localFrame(d.byId.get(c.members[0]!)!).v) : n; n = norm(n);
  const up = Math.abs(n.z) > 0.8 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 }, Y = norm(sub(up, { x: n.x * dot(up, n), y: n.y * dot(up, n), z: n.z * dot(up, n) })), X = cross(Y, n);
  const W = (A.x1 - 100 - A.x0) / 2, H = A.y1 - A.y0, half = H / 2;
  const cells: { v: Proj; t: string; x: number; y: number; w: number; h: number }[] = [
    { v: { x: X, y: Y }, t: 'מבט חזית', x: A.x0, y: A.y0, w: W, h: H }, { v: { x: n, y: Y }, t: 'מבט צד', x: A.x0 + W, y: A.y0 + half, w: W, h: half }, { v: { x: X, y: { x: -n.x, y: -n.y, z: -n.z } }, t: 'מבט על', x: A.x0 + W, y: A.y0, w: W, h: half },
  ];

  const boxes = cells.map((q) => { const o = draw.flatMap((m) => outline(m, q.v)); return { x0: Math.min(...o.map((k) => k[0])), x1: Math.max(...o.map((k) => k[0])), y0: Math.min(...o.map((k) => k[1])), y1: Math.max(...o.map((k) => k[1])) }; });
  // לכל מבט קנה מידה משלו, כדי שהמבט הראשי לא יוקטן בגלל המבטים הקטנים
  const ks = cells.map((q, i) => fitScale(boxes[i]!.x1 - boxes[i]!.x0, boxes[i]!.y1 - boxes[i]!.y0, q.w - 20, q.h - 26)), one = ks.every((x) => x === ks[0]);
  cells.forEach((q, i) => {
    const k = ks[i]!, B = boxes[i]!, view = new View(sh, k, { x: q.x + q.w / 2 - (B.x1 - B.x0) / 2 / k, y: q.y + q.h / 2 - (B.y1 - B.y0) / 2 / k - 2 }, { x: B.x0, y: B.y0 }), labels: LabelReq[] = [], dimmed = new Set<string>();
    for (const m of mem) view.poly(outline(m, q.v).map(([x, y]) => ({ x, y })), true, 'THIN');
    // קווי האגפים, כדי שהחתך יזוהה במבט
    const nv = cross(q.v.x, q.v.y);
    for (const m of mem) { const x = secOf(m.profile), f = localFrame(m); if (!x.isI && !x.open || Math.abs(dot(f.v, nv)) > 0.1 || Math.abs(dot(f.ex, nv)) > 0.9) continue; for (const g of [1, -1]) { const w = (x.h / 2 - x.tf) * g, sh2 = (e: Vec3) => pr({ x: e.x + f.v.x * w, y: e.y + f.v.y * w, z: e.z + f.v.z * w }, q.v); const r = clipLine(sh2(m.start), sh2(m.end), outline(m, q.v)); if (r) view.line(r[0], r[1], 'THIN'); } }
    for (const m of solidParts) {
      const flat = m.contour && Math.abs(dot(localFrame(m).v, cross(q.v.x, q.v.y))) > 0.98;
      const pts = flat ? cachedSolidPure(m).startRing.map((x) => pr(x, q.v)) : outline(m, q.v).map(([x, y]) => ({ x, y }));
      view.poly(pts, true, 'OUTLINE');
      const mk = fab.parts.find((x) => x.memberId === m.id)?.mark, xs = pts.map((x) => x.x), ys = pts.map((x) => x.y);
      if (mk && (flat || i === 0) && !dimmed.has(`m${mk}${Math.round(xs[0]! / 30)}${Math.round(ys[0]! / 30)}`)) dimmed.add(`m${mk}${Math.round(xs[0]! / 30)}${Math.round(ys[0]! / 30)}`), labels.push({ p: view.p((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2), s: mk, h: 2.5, layer: 'MARK', bold: true });
      const dk = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(Math.round).join();
      if (flat && !dimmed.has(dk)) { dimmed.add(dk); view.dim({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.min(...ys) }, { x: 1, y: 0 }, -7, axisLabel(Math.max(...xs)-Math.min(...xs))); view.dim({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.min(...xs), y: Math.max(...ys) }, { x: 0, y: 1 }, 7, axisLabel(Math.max(...ys)-Math.min(...ys))); }
    }
    const vn = cross(q.v.x, q.v.y);
    for (const bo of c.bolts) { const e = pr(bo.p, q.v); if (Math.abs(dot(bo.axis, vn)) > 0.98) { view.circle(e, bo.hole / 2); view.line({ x: e.x - bo.hole, y: e.y }, { x: e.x + bo.hole, y: e.y }, 'AXIS'); view.line({ x: e.x, y: e.y - bo.hole }, { x: e.x, y: e.y + bo.hole }, 'AXIS'); } else { const f = pr({ x: bo.p.x + bo.axis.x * bo.length, y: bo.p.y + bo.axis.y * bo.length, z: bo.p.z + bo.axis.z * bo.length }, q.v); view.line(e, f, 'AXIS'); } }
    // מרווחי ברגים במבט שבו רואים אותם
    const face = c.bolts.filter((bo) => Math.abs(dot(bo.axis, vn)) > 0.98).map((bo) => pr(bo.p, q.v));
    for (const [ax, dir, off] of [['x', { x: 1, y: 0 }, 7], ['y', { x: 0, y: 1 }, -7]] as const) {
      const u = [...new Set(face.map((e) => Math.round(e[ax])))].sort((r, s) => r - s), o = face.length ? (ax === 'x' ? Math.max(...face.map((e) => e.y)) : Math.max(...face.map((e) => e.x))) : 0;
      if (u.length <= 8) u.slice(1).forEach((e, z) => { if (e - u[z]! > 15) view.dim(ax === 'x' ? { x: u[z]!, y: o } : { x: o, y: u[z]! }, ax === 'x' ? { x: e, y: o } : { x: o, y: e }, dir, off); });
    }
    placeLabels(sh, labels, { x0: q.x, x1: q.x + q.w, y0: q.y, y1: q.y + q.h });
    sh.ents.push({ k: 'text', p: { x: q.x + q.w / 2, y: q.y + q.h - 7 }, s: one ? q.t : `${q.t}, קנ"מ 1:${k}`, h: 3.5, align: 'center', layer: 'TEXT', bold: true });
  });
  // טבלאות
  let y = A.y1 - 4; const x1 = A.x1 - 2, x0 = A.x1 - 96;
  const row = (cols: string[], bold = false) => { const at = [x1, x1 - 16, x1 - 84]; cols.forEach((s, i) => sh.ents.push({ k: 'text', p: { x: at[i]!, y }, s, h: 2.6, align: 'right', layer: 'TEXT', bold })); y -= 5; };
  const rule = () => { sh.ents.push({ k: 'line', a: { x: x0, y: y + 3.6 }, b: { x: x1, y: y + 3.6 }, layer: 'THIN' }); };
  row(['סימון', 'חלק', 'כמות'], true); rule();
  const cnt = new Map<string, { desc: string; q: number }>();
  for (const m of [...solidParts, ...c.members.map((x) => d.byId.get(x)!)]) { const f = fab.parts.find((x) => x.memberId === m.id); if (f) { const e = cnt.get(f.mark); if (e) e.q++; else cnt.set(f.mark, { desc: f.desc, q: 1 }); } }
  for (const [mk, e] of [...cnt].slice(0, 14)) row([mk, e.desc, String(e.q)]);
  y -= 3; row(['ברגים וריתוך'], true); rule();
  const bc = new Map<string, number>(); for (const bo of c.bolts) { const t = `${bo.standard === 'עוגן' ? 'עוגן ' : ''}M${bo.d}×${bo.length} ${bo.grade}, קדח ${bo.hole}${bo.head ? `, ראש ⌀${bo.head.dh}×${bo.head.t}` : ''}`; bc.set(t, (bc.get(t) ?? 0) + 1); }
  for (const [t, q] of bc) row(['', t, String(q)]);
  const ws = new Map<string, number>(); for (const w of c.welds) { const t = w.type === 'butt' ? `ריתוך השקה מלא, t=${w.a}` : `ריתוך פינה a=${w.a}`; ws.set(t, (ws.get(t) ?? 0) + w.length); }
  for (const [t, L] of ws) row(['', t, `${(L / 1000).toFixed(2)} מ'`]);
  if (j.notes.length) { y -= 3; row(['הערות'], true); rule(); for (const t of j.notes) row(['', t]); }
  y -= 3; row(['', j.report ? `ניצול מרבי ${(j.report.maxUtil * 100).toFixed(0)}% (בדיקה חלקית)` : 'חוזק: לא נבדק, לא הוזנו כוחות']);
  // תלת-ממד בשטח שמתחת לטבלה
  if (y - A.y0 > 55) renderIso(sh, draw, draw.map(() => ''), { x0, x1, y0: A.y0 + 2, y1: Math.min(y - 2, A.y0 + 110) }, null, (o) => { const f = localFrame(mem[0]!), r = sub(o, mem[0]!.start); return { t: dot(r, f.ex), u: dot(r, f.u), v: dot(r, f.v) }; }, 'תלת-ממד (ללא קנ"מ)');
  return finish(sh, ks[0]!);
}

// ───────── רשימת הגיליונות ─────────
export function sheetSet(p: Project, d: Model, fab: Fabrication): SheetRef[] {
  const out: SheetRef[] = [], g = effectiveGrid(p), raw = d.members.filter((m) => m.role), lv = g.levels.map((l) => l.z), box = (m: Member) => { const s = cachedSolidPure(m), q = [...s.startRing, ...s.endRing]; return { z0: Math.min(...q.map((x) => x.z)), z1: Math.max(...q.map((x) => x.z)) }; };
  let n = 1; const num = (s: string) => `${s}-${String(n++).padStart(2, '0')}`;
  const top: Proj = { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
  const add = (title: string, sub2: string, ms: Member[], v: Proj, ax: { label: string; pos: number }[], c2: { label: string; pos: number }[] | null, levels: number[]) => { if (!ms.length) return; const number = num('E'); out.push({ id: number, kind: 'erection', title, sub: sub2, number, make: () => erection(p, fab, ms, v, title, number, ax, c2, levels) }); };
  const baseParts = d.members.filter((m) => m.kind === 'anchor' || (m.kind === 'plate' && m.connId && d.joints.get(m.connId)?.family === 'base'));
  add('תוכנית עוגנים ובסיסים', 'מפלס 0.00', baseParts, top, g.x, g.y, []);
  const lev = [...new Set(lv.filter((z) => z > 400))].sort((a, b) => a - b);
  lev.forEach((z, i) => { const next = lev[i + 1] ?? Infinity; const ms = raw.filter((m) => { const b = box(m); return m.role !== 'column' && m.role !== 'post' && m.role !== 'girt' && b.z0 > z - 1300 && b.z1 <= next - (Number.isFinite(next) ? 150 : 0) && b.z1 > z - 900; }); add(`תוכנית מפלס ${(z / 1000).toFixed(2)}`, `${ms.length} אלמנטים`, ms, top, g.x, g.y, []); });
  if (!lev.length && raw.length) add('תוכנית כללית', `${raw.length} אלמנטים`, raw, top, g.x, g.y, []);
  const onAxis = (m: Member, k: 'x' | 'y', pos: number) => Math.abs(m.start[k] - pos) < 320 && Math.abs(m.end[k] - pos) < 320 && !(Math.abs(m.start.z - m.end.z) < 50 && Math.hypot(m.start.x - m.end.x, m.start.y - m.end.y) < 50);
  for (const a of g.y) { const ms = raw.filter((m) => onAxis(m, 'y', a.pos)); if (ms.length > 1) add(`חתך בציר ${a.label}`, `${ms.length} אלמנטים`, ms, { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } }, g.x, null, lv); }
  for (const a of g.x) { const ms = raw.filter((m) => onAxis(m, 'x', a.pos)); if (ms.length > 1) add(`חתך בציר ${a.label}`, `${ms.length} אלמנטים`, ms, { x: { x: 0, y: 1, z: 0 }, y: { x: 0, y: 0, z: 1 } }, g.y, null, lv); }
  const cmp = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
  for (const a of [...new Map(fab.assemblies.map((x) => [x.mark, x])).values()].filter((x) => x.parts.length > 1).sort((x, y) => cmp(x.mark, y.mark))) { const q = fab.assemblies.filter((x) => x.mark === a.mark).length, main = fab.byPart.get(a.main)!; out.push({ id: `A-${a.mark}`, kind: 'assembly', title: a.mark, sub: `${main.profile}, ${q} יח'`, number: a.mark, make: () => { const sh = newSheet('A3', titleOf(p, `מכלול ${a.mark} (${q} יח')`, a.mark, { weight: `${a.weight.toFixed(1)} ק"ג` }), 1); const s = assemblySheet(sh, fab, d, a.mark); sh.title.scale = s; frameAndTitle(sh); return sh; } }); }
  for (const x of [...new Map(fab.parts.map((q) => [q.mark, q])).values()].sort((a, b) => cmp(a.mark, b.mark))) { const q = fab.parts.filter((y) => y.mark === x.mark).length; out.push({ id: `P-${x.mark}`, kind: 'part', title: x.mark, sub: `${x.desc}, ${q} יח'`, number: x.mark, make: () => { const sh = newSheet('A4', titleOf(p, `חלק ${x.mark} (${q} יח')`, x.mark, { material: x.material, weight: `${x.weight.toFixed(2)} ק"ג` }), 1); const s = partSheet(sh, fab, d, x.mark); sh.title.scale = s; frameAndTitle(sh); return sh; } }); }
  const js = new Map<string, { id: string; ids: string[] }>();
  for (const c of d.connections) if (c.bolts.length) { const j = d.joints.get(c.id)!, k = [c.type, j.type?.key, JSON.stringify(j.params), ...c.members.map((x) => d.byId.get(x)!.profile), ...c.parts.map((x) => fab.parts.find((q) => q.memberId === x)?.mark ?? '')].join('|'), h = js.get(k); if (h) h.ids.push(c.id); else js.set(k, { id: c.id, ids: [c.id] }); }
  let jn = 1;
  for (const e of js.values()) { const c = d.connById.get(e.id)!, number = `J-${String(jn++).padStart(2, '0')}`; out.push({ id: number, kind: 'joint', title: `${c.label}`, sub: `${c.members.map((x) => d.byId.get(x)!.profile).join(' / ')}, ${e.ids.length} צמתים`, number, joints: e.ids, make: () => jointSheet(p, d, fab, e.id, number) }); }
  return out.map((x) => stamp({ ...x, make: () => stamp(placeValues(x.make()), p, d, fab) }, p, d, fab));
}

export async function setPdf(r: Release, refs: SheetRef[]): Promise<Uint8Array> {
  assertRelease(r, ...refs);
  const kinds: SheetKind[] = ['erection', 'assembly', 'joint', 'part'], sorted = kinds.flatMap((k) => refs.filter((x) => x.kind === k)), sheets = sorted.map((x) => x.make());
  return sheetsToPdf(r, sheets, { title: r.p.meta.name, outline: kinds.map((k) => ({ title: KIND_NAME[k], items: sorted.flatMap((x, i) => (x.kind === k ? [{ title: `${x.number} ${x.title}`, page: i }] : [])) })) });
}

// ───────── טבלאות ─────────
export function envelopeTables(e: Envelope): Table[] {
  if (!e.surfaces.some((s) => s.on)) return [];
  const r2 = (x: number) => Math.round(x * 100) / 100, m = new Map<string, { len: number; pcs: number; girth: number }>();
  for (const f of e.flashings) { const h = m.get(f.name); if (h) { h.len += f.length; h.pcs += f.pcs; } else m.set(f.name, { len: f.length, pcs: f.pcs, girth: f.girth }); }
  return [
    { name: 'חיפוי: לוחות', headers: ['מערכת', 'צבע', 'משטח', 'אורך', 'רוחב', 'חיתוך מיוחד', 'כמות', 'מ"ר'], rows: sheetList(e).map((x) => [x.system, x.color, x.surface, x.len, x.w, x.cut ? 'כן' : '', x.qty, r2(x.area)]) },
    { name: 'חיפוי: פחים', headers: ['סוג', 'פריסה', 'אורך כולל (מ\')', 'יחידות של 3 מ\''], rows: [...m].map(([k, x]) => [k, x.girth, r2(x.len / 1000), x.pcs]) },
    { name: 'מזחלות ומרזבים', headers: ['מזחלת', 'אורך (מ\')', 'שטח ניקוז (מ"ר)', 'יחידות', 'מרזבים', 'גובה מרזב (מ\')', 'מתלים', 'מ"ר למרזב'], rows: e.gutters.map((g) => [g.name, r2(g.length / 1000), r2(g.area), g.pieces.length, g.downs.length, r2((g.downs[0]?.h ?? 0) / 1000), g.hangers, r2(g.areaPer)]) },
  ];
}
export function allTables(p: Project, d: Model, fab: Fabrication, e: Envelope): Table[] { return [...bomTables(computeBom(d, fab), cutPlans(fab, p)), sequenceTable(d, fab), ...envelopeTables(e)].map((t) => stamp(t, p, d, fab, e)); }

// ───────── חבילת ייצור ─────────
export function nesting(p: Project, d: DerivedModel, fab: Fabrication): NestResult {
  const r = nestPlates(nestParts(d, fab), { sheetW: p.settings.sheetW, sheetH: p.settings.sheetH, kerf: 2, margin: p.settings.nestMargin, rotate: true, cell: 5 });
  for (const s of r.sheets) stamp(s, p, d, fab);
  return stamp(r, p, d, fab);
}
/** מה חוסם הוצאה לייצור: שגיאות גאומטריה וכשל חוזק */
export const blockers = (d: Model) => d.issues.filter((i) => i.severity === 'error');
export interface PackParts { drawings: boolean; plates: boolean; profiles: boolean; nest: boolean; gutters: boolean; lists: boolean; ifc: boolean }
export async function productionZip(r: Release, want: PackParts, step: (s: string) => void = () => {}): Promise<Uint8Array> {
  assertRelease(r);
  // טיוטה: בלי קובצי חיתוך, גם אם התבקשו
  if (r.kind === 'draft') want = { ...want, plates: false, profiles: false, nest: false, gutters: false };
  // החישובים שהאישור נשען עליהם יוצאים יחד עם הקבצים
  const docs = Object.fromEntries((r.kind === 'production' ? r.p.external.filter((x) => externalState(r.p, r.m, x) === 'valid') : []).map((x) => [`${x.id}-${x.file.name.replace(/[^\p{L}\p{N}._ -]+/gu, '-')}`, Uint8Array.from(atob(x.file.data), (c) => c.charCodeAt(0))]));
  const ok = approvalOf(r.p), { p, m: d, fab, env: e } = r, files: Record<string, Uint8Array> = {}, put = (dir: string, q: Record<string, Uint8Array>) => { for (const [k, v] of Object.entries(q)) files[`${dir}/${k}`] = v; }, wait = () => new Promise((r) => setTimeout(r, 0));
  const np = nestParts(d, fab);
  if (want.plates) { step('קובצי פלטות'); await wait(); put('01-plates-dxf', toBytes(Object.fromEntries(np.map((n) => [plateFile(n), plateDxf(r, n)])))); }
  if (want.profiles) { step('קובצי פרופילים'); await wait(); put('02-profiles-dxf', toBytes(profileFiles(r))); }
  if (want.gutters && e.gutters.length) put('03-gutters-dxf', toBytes(gutterFiles(r)));
  if (want.nest) { step('סידור על לוחות'); await wait(); const n = nesting(p, d, fab); files['04-nesting/nesting.zip'] = nestZip(r, n).zip; files['04-nesting/nesting.xlsx'] = toXlsx(r, nestTables(np, n).map((t) => stamp(t, p, n)), p.meta.name); }
  if (want.lists) { step('רשימות'); await wait(); files['05-lists/lists.xlsx'] = toXlsx(r, allTables(p, d, fab, e), p.meta.name); }
  if (want.drawings) {
    step('שרטוטים'); await wait();
    const refs = sheetSet(p, d, fab); files['06-drawings/drawings.pdf'] = await setPdf(r, refs);
    for (const x of refs.filter((q) => q.kind === 'erection')) files[`06-drawings/${x.number}.dxf`] = strToU8(sheetToDxf(r, x.make()));
  }
  if (want.ifc) files['07-model/model.ifc'] = strToU8(projectToIfc(r));
  files['README.txt'] = strToU8(`${p.meta.name}, מהדורה ${p.revision.current}\r\n${r.kind === 'draft' || !ok ? 'טיוטה - לא לייצור. טרום-תכן, לאשר מול מהנדס' : `אושר לייצור: ${ok.by}${ok.license ? `, רישיון ${ok.license}` : ''}, אסמכתא: ${ok.ref}, ${ok.at.slice(0, 10)}`}\r\nמצב הבדיקות בתוכנה:\r\n${statuses(p, d, e).map((c) => `- ${c.name}: ${STATE_NAME[c.state]}${c.why.length ? `. ${c.why.join('. ')}` : ''}`).join('\r\n')}\r\nיחידות: מ"מ, 1:1\r\nשכבות DXF: CUT חיתוך, HOLE קדחים, THIN כיפוף או קו עזר (לא לחיתוך), MARK סימון\r\nשם קובץ פלטה: סימון_פלדה_עובי_כמות\r\n`);
  put('00-external-calculations', docs);
  step('אריזה'); await wait();
  // עריכה בזמן ההפקה: החבילה לא נמסרת
  if(r.kind==='production')files['00-steel-parts.json']=strToU8(steelManifest(r,want,np,files));
  assertRelease(r);
  return zipSync(files, { level: 6 });
}
function axisLabel(v:number){const d=shownMm(v);return Math.abs(d*10-Math.round(d*10))<1e-7?String(d):undefined}
