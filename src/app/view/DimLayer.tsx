import { useEffect, useMemo, useRef } from 'react';
import { dimsOf, givenDims, GROUP_NAME, type Dim, type DimGroup } from '../../connect/dims';
import { broken, fed, follows, given, nameOf } from '../../connect/links';
import type { JointState } from '../../connect/engine';
import type { ConnChoice } from '../../model/types';
import { add } from '../../core/vec';
import * as A from '../actions';
import { offerLink } from '../panels/DimCard';
import { get, setUi, toast, useStore } from '../store';
import type { Scene3 } from './scene';

/*
 * המידות על הצומת. הקווים נבנים מ-dimsOf, ולכן כל קו הוא מידה שהפרמטר באמת קובע.
 * לחיצה בוחרת מידה, גרירה של הידית קושרת אותה למידה אחרת, וגרירה של הקצה משנה את הערך.
 */
type Line = Omit<Dim, 'group'> & { group?: DimGroup; from: 'dim' | 'given' };
interface Live { j: JointState; c: ConnChoice | null; lines: Line[]; el: SVGSVGElement; flash: Map<string, number>; at: Map<string, [number, number]>; ends: Map<string, [number, number, number, number]>; pull: { x: number; y: number } | null; grip: { v: number } | null }
let live: Live | null = null;
const cache = new WeakMap<JointState, Line[]>();
const linesOf = (j: JointState): Line[] => { let l = cache.get(j); if (!l) cache.set(j, (l = j.type && !j.error ? [...dimsOf(j.type, j.site, j.params).map((d) => ({ ...d, from: 'dim' as const })), ...givenDims(j.site, j.b).map((d) => ({ ...d, from: 'given' as const }))] : [])); return l; };
const n1 = (x: number) => String(Math.round(x * 10) / 10), valueOf = (L: Live, k: string) => given(L.j.site, L.j.params)[k] ?? Number(L.j.params[k]);
const LINK = 'M-1 3l-2 2a2.500 2.500 0 0 1-3.500-3.500l2-2M1-1l2-2a2.500 2.500 0 0 1 3.500 3.500l-2 2M-2.500 3.500l5-5', LOCK = 'M-4 0h8v6h-8zM-2.500 0v-2.500a2.500 2.500 0 0 1 5 0v2.500';

/** ציור לפי המצלמה. נקרא אחרי כל תמונה של התלת-ממד */
export function dimFrame(S: Scene3): void {
  const L = live; if (!L) return; const { ui } = get(), W = L.el.clientWidth, H = L.el.clientHeight; if (!W) return;
  const links = L.c?.links ?? {}, sel = ui.dim, src = sel ? links[sel]?.s : undefined, kids = sel ? fed(links, sel) : [], bad = new Set(L.j.type ? broken(L.j.type, L.j.site, L.j.params, L.c?.limits).map((b) => b.key) : []), want = ui.linking || !!L.pull;
  const show = L.lines.filter((l) => (l.from === 'given' ? want || l.key === src || l.key === ui.offer?.s : !ui.dimGroup || l.group === ui.dimGroup || l.key === sel || l.key === src || kids.includes(l.key) || bad.has(l.key) || want));
  const mid = S.px(L.j.site.p); let o = '<defs><marker id="dar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>'; L.at.clear(); L.ends.clear();
  let away = 0; const draw: { l: Line; x1: number; y1: number; x2: number; y2: number; nx: number; ny: number }[] = [];
  for (const l of show) {
    const a = S.px(l.a), b = S.px(l.b); if (a.z > 1 || b.z > 1) continue; const q = S.px(add(l.a, l.out)), dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), real = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y, l.b.z - l.a.z); let nx = q.x - a.x, ny = q.y - a.y; const m = Math.hypot(nx, ny);
    // מידה שפונה אל המצלמה אינה נקראת במבט הזה
    const unit = Math.hypot(...(['x', 'y', 'z'] as const).map((k) => { const w = S.px({ ...l.a, [k]: l.a[k] + 10 }); return Math.hypot(w.x - a.x, w.y - a.y) / 10; })) / Math.SQRT2; if (l.from === 'dim' && l.key !== sel && !bad.has(l.key) && !kids.includes(l.key) && len < 0.2 * real * unit) { away++; continue; }
    // כשההיסט פונה אל המצלמה, או מקביל לקו, הוא ניצב לקו ומתרחק ממרכז הצומת
    const flat = m > 0.25 * unit && (len < 2 || Math.abs(nx * dx + ny * dy) / (m * len) < 0.9);
    if (flat) { nx /= m; ny /= m; } else if (len > 2) { nx = -dy / len; ny = dx / len; if (nx * (a.x + dx / 2 - mid.x) + ny * (a.y + dy / 2 - mid.y) < 0) { nx = -nx; ny = -ny; } } else { nx = 0; ny = -1; }
    const off = l.from === 'given' ? 26 : len < 30 ? 44 : 34; draw.push({ l, x1: a.x, y1: a.y, x2: b.x, y2: b.y, nx, ny }); L.at.set(l.key, [(a.x + b.x) / 2 + nx * off, (a.y + b.y) / 2 + ny * off]); L.ends.set(l.key, [a.x, a.y, b.x, b.y]);
  }
  // תוויות חופפות נדחפות בציר שבו החפיפה קטנה, ונשארות בתוך המסך
  const pts = [...L.at.values()]; for (let r = 0; r < 24; r++) for (let i = 0; i < pts.length; i++) for (let k = i + 1; k < pts.length; k++) { const a = pts[i]!, b = pts[k]!, dx = b[0] - a[0], dy = b[1] - a[1], ox = 60 - Math.abs(dx), oy = 28 - Math.abs(dy); if (ox <= 0 || oy <= 0) continue; if (ox < oy) { const m = (ox / 2) * (Math.sign(dx) || 1); a[0] -= m; b[0] += m; } else { const m = (oy / 2) * (Math.sign(dy) || 1); a[1] -= m; b[1] += m; } }
  for (const p of pts) { p[0] = Math.max(32, Math.min(W - 32, p[0])); p[1] = Math.max(70, Math.min(H - 20, p[1])); }
  const cls = (l: Line) => [l.key === sel ? 'sel' : '', bad.has(l.key) ? 'bad' : '', l.from === 'given' ? 'giv' : links[l.key] ? 'rel' : L.c?.locked?.includes(l.key) ? 'lock' : 'num', want && l.key !== sel && !follows(links, l.key, sel ?? '') ? 'can' : ''].join(' ');
  for (const { l, x1, y1, x2, y2, nx, ny } of draw) { const [cx, cy] = L.at.get(l.key)!, h = Math.max(8, Math.min(26, (cx - (x1 + x2) / 2) * nx + (cy - (y1 + y2) / 2) * ny)); if (l.key === '$d0') { o += `<path class="ln ${cls(l)}" d="M${x1} ${y1}L${cx} ${cy}"/>`; continue; } o += `<path class="ln ${cls(l)}" d="M${x1} ${y1}L${x1 + nx * h} ${y1 + ny * h}L${x2 + nx * h} ${y2 + ny * h}L${x2} ${y2}M${(x1 + x2) / 2 + nx * h} ${(y1 + y2) / 2 + ny * h}L${cx} ${cy}"/>`; }
  const arrow = (a: string, b: string, main: boolean) => { const p = L.at.get(a), q = L.at.get(b); if (!p || !q) return; const mx = (p[0] + q[0]) / 2 + (q[1] - p[1]) * 0.18, my = (p[1] + q[1]) / 2 - (q[0] - p[0]) * 0.18; o += `<path class="ar" ${main ? '' : 'stroke-dasharray="6 5"'} d="M${p[0]} ${p[1]}Q${mx} ${my} ${q[0]} ${q[1]}" marker-end="url(#dar)"/>`; };
  if (src && sel) arrow(src, sel, true); if (sel) for (const k of kids) arrow(sel, k, false);
  if (L.pull && sel && L.at.has(sel)) o += `<path class="ar" stroke-dasharray="7 5" d="M${L.at.get(sel)!.join(' ')}L${L.pull.x} ${L.pull.y}"/>`;
  for (const { l } of draw) {
    const [x, y] = L.at.get(l.key)!, v = l.key === sel && L.grip ? L.grip.v : valueOf(L, l.key), t = `${l.key === '$d0' ? '⌀' : ''}${n1(v)}`, ic = L.c?.locked?.includes(l.key) ? LOCK : links[l.key] ? LINK : '', w = Math.max(40, t.length * 8.5 + (ic ? 27 : 14)), fl = L.flash.get(l.key);
    o += `<g class="chip ${cls(l)}" data-k="${l.key}" role="button" tabindex="0" aria-label="${(L.j.type ? nameOf(L.j.type, L.j.site, l.key) : l.key).replace(/"/g, '&quot;')}, ${n1(v)} מילימטר" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><rect class="hit" x="${-w / 2 - 3}" y="-17" width="${w + 6}" height="34"/><rect x="${-w / 2}" y="-12" width="${w}" height="24" rx="4"/><text x="${ic ? -8 : 0}" y="5">${t}</text>${ic ? `<path class="ic" transform="translate(${w / 2 - 13} -1)" d="${ic}"/>` : ''}${fl && l.key !== sel ? `<text class="fl" x="${(x < mid.x ? -1 : 1) * (w / 2 + 22)}" y="5">${fl > 0 ? '+' : ''}${n1(fl)}</text>` : ''}</g>`;
  }
  if (sel && !want && !ui.offer && L.at.has(sel) && !L.c?.locked?.includes(sel)) {
    const [x, y] = L.at.get(sel)!, e = L.ends.get(sel)!; o += `<g class="knob" transform="translate(${Math.min(W - 18, x + 46)} ${y})"><title>גוררים אל מידה אחרת כדי ליצור קשר</title><circle class="hit" r="18"/><circle r="12"/><path d="${LINK}" transform="translate(0 -1)"/></g>`;
    if (!links[sel]) o += `<g class="grip" transform="translate(${e[2].toFixed(1)} ${e[3].toFixed(1)})"><title>גוררים כדי לשנות את המידה</title><circle class="hit" r="15"/><circle r="6"/></g>`;
  }
  L.el.innerHTML = o; const more = document.querySelector('.groups .away'); if (more) more.textContent = away ? `עוד ${away} במבט אחר` : '';
}

const keep = new Map<string, Record<string, unknown>>();
export function DimLayer({ id, readOnly, redraw }: { id: string; readOnly: boolean; redraw: () => void }) {
  const svg = useRef<SVGSVGElement>(null), j = useStore((s) => s.m.joints.get(id)), p = useStore((s) => s.p), ui = useStore((s) => s.ui), c = useMemo(() => (j ? A.current(id) : null), [p, j]), lines = useMemo(() => (j ? linesOf(j) : []), [j]), groups = useMemo(() => [...new Set(lines.flatMap((l) => (l.group ? [l.group] : [])))], [lines]);
  useEffect(() => {
    if (!j || !svg.current) return; const was = keep.get(id), flash = new Map<string, number>(); if (was) for (const l of lines) { const a = l.from === 'given' ? undefined : was[l.key], b = j.params[l.key]; if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) > 0.4) flash.set(l.key, b - a); } keep.set(id, j.params);
    live = { j, c, lines, el: svg.current, flash, at: new Map(), ends: new Map(), pull: null, grip: null }; redraw(); const t = flash.size ? setTimeout(() => { if (live) live.flash = new Map(); redraw(); }, 2800) : undefined; return () => { clearTimeout(t); live = null; };
  }, [j, c, lines]);
  useEffect(redraw, [ui.dim, ui.linking, ui.offer, ui.dimGroup]);
  if (!j?.type) return null;
  const at = (e: React.PointerEvent): [number, number] => { const r = svg.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, near = (x: number, y: number) => [...live!.at].filter(([k]) => k !== ui.dim).map(([k, q]) => [k, Math.hypot(q[0] - x, q[1] - y)] as const).sort((a, b) => a[1] - b[1]).find((q) => q[1] < 34)?.[0];
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    const L = live, t = e.target as Element; if (!L || readOnly) return; const k = t.closest('.knob') ? 'pull' : t.closest('.grip') ? 'grip' : ''; if (!k || !ui.dim) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = at(e);
    if (k === 'pull') { L.pull = { x, y }; redraw(); return; } const q = L.ends.get(ui.dim)!, len = Math.hypot(q[2] - q[0], q[3] - q[1]); if (len < 4) return toast('מסובבים את המבט כדי לראות את המידה לאורכה'); L.grip = { v: Number(L.j.params[ui.dim]) }; drag.current = { x, y, ux: (q[2] - q[0]) / len, uy: (q[3] - q[1]) / len, k: Number(L.j.params[ui.dim]) / len, v: Number(L.j.params[ui.dim]), snap: null };
  };
  const move = (e: React.PointerEvent) => {
    const L = live; if (!L) return; const [x, y] = at(e); if (L.pull) { L.pull = { x, y }; redraw(); return; } const d = drag.current; if (!d || !L.grip || !ui.dim) return; const def = j.type!.params.find((q) => q.key === ui.dim)!, step = def.step ?? 1; let v = d.v + ((x - d.x) * d.ux + (y - d.y) * d.uy) * d.k; d.snap = null;
    // נצמדים למידה אחרת רק כשהן שוות, ומציעים לשמור את זה כקשר
    for (const l of L.lines) { if (l.key === ui.dim || l.key === '$d0' || follows(c?.links, l.key, ui.dim)) continue; const w = valueOf(L, l.key); if (w > 5 && Math.abs(w - v) < Math.max(1.2, 5 * d.k)) { v = w; d.snap = l.key; break; } } if (!d.snap) v = Math.round(v / Math.max(step, 1)) * Math.max(step, 1);
    L.grip.v = Math.max(def.min ?? 0, Math.min(def.max ?? 1e5, v)); redraw();
  };
  const up = (e: React.PointerEvent) => {
    const L = live; if (!L || !ui.dim) return; const [x, y] = at(e); if (L.pull) { L.pull = null; const k = near(x, y); if (k) offerLink(j, ui.dim, k); else toast('גוררים את הידית עד למידה אחרת'); redraw(); return; }
    const d = drag.current, g = L.grip; drag.current = null; L.grip = null; if (!d || !g) return; if (Math.abs(g.v - d.v) < 0.05) { redraw(); return; } const k = ui.dim; A.patchJoint(id, (q) => A.drive(q, k, { v: g.v })); if (d.snap) setUi({ offer: { key: k, s: d.snap, snap: true } });
  };
  const pick = (t: Element) => { const k = t.closest('[data-k]')?.getAttribute('data-k'); if (!k) return; if (ui.linking && ui.dim) { offerLink(j, ui.dim, k); return; } if (k[0] === '$') return; setUi({ dim: ui.dim === k ? null : k, offer: null, linking: false }); };
  const has = lines.some((l) => l.from === 'dim');
  return <><svg className="dims" ref={svg} role="group" aria-label="מידות הפרט" onPointerDown={down} onPointerMove={move} onPointerUp={up} onClick={(e) => pick(e.target as Element)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e.target as Element); } }} />
    {has && <div className="bar groups" role="group" aria-label="אילו מידות מוצגות"><button type="button" aria-pressed={!ui.dimGroup} onClick={() => setUi({ dimGroup: null })}>כל המידות</button>{groups.length > 1 && groups.map((g) => <button type="button" key={g} aria-pressed={ui.dimGroup === g} onClick={() => setUi({ dimGroup: g })}>{GROUP_NAME[g]}</button>)}<span className="away" /></div>}</>;
}
const drag: { current: { x: number; y: number; ux: number; uy: number; k: number; v: number; snap: string | null } | null } = { current: null };
