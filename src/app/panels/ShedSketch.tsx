import { useState } from 'react';
import type { StructObj } from '../../model/types';
import { defaultParams, generatorOf } from '../../structures';
import { parseLayout, transverse } from '../../structures/shed-layout';
import * as A from '../actions';
import { ROLE_TINT as ROLE } from '../ui/inspector';
import { evalNumber, fmt } from '../ui/text';

const W = 276;
/** חתך ומבט צד בקנה מידה, לפי הפרמטרים. המידות הראשיות נערכות ישירות על השרטוט */
export function ShedSketch({ o, key27 = true }: { o: StructObj; /** מקרא עם הפרופילים */ key27?: boolean }) {
  const g = generatorOf('shed'), P = { ...defaultParams(g), ...o.params }, n = Number(P.nspan), H = Number(P.height), sl = Number(P.slope) / 100, mono = P.roof === 'mono', lay = parseLayout(String(P.layout ?? '')).layout, w = transverse(Number(P.span), n, lay), total = w.reduce((a, x) => a + x, 0), bays = P.bays as number[], long = bays.reduce((a, x) => a + x, 0);
  if (!(total > 0) || !(H > 0) || !long) return null;
  const rise = mono ? total * sl : (Math.max(...w) / 2) * sl, k = Math.min((W - 84) / total, 92 / (H + rise)), x0 = 66 + (W - 84 - total * k) / 2, base = 26 + (H + rise) * k, X = (v: number) => x0 + v * k, Y = (v: number) => base - v * k;
  const xs = w.reduce<number[]>((a, v) => [...a, a[a.length - 1]! + v], [0]), roofAt = (i: number): [number, number][] => (mono ? [[xs[i]!, H + xs[i]! * sl], [xs[i + 1]!, H + xs[i + 1]! * sl]] : [[xs[i]!, H], [(xs[i]! + xs[i + 1]!) / 2, H + (w[i]! / 2) * sl], [xs[i + 1]!, H]]);
  const top = (i: number) => (mono ? H + xs[i]! * sl : H), line = (l: [number, number][]) => l.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(' '), step = Math.max(400, Number(P.purlinStep) || 1500), gs = Math.max(400, Number(P.girtStep) || 1500);
  const dots = xs.slice(0, -1).flatMap((_, i) => { const r = roofAt(i); return r.slice(1).flatMap((b, j) => { const a = r[j]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), c = Math.max(1, Math.round(L / step)); return Array.from({ length: c + 1 }, (_, q) => [a[0] + ((b[0] - a[0]) * q) / c, a[1] + ((b[1] - a[1]) * q) / c] as const); }); });
  // מבט צד: מסגרות, מרווחים וקשירות
  const e0 = base + 44, eh = 34, ek = (W - 24) / long, ys = bays.reduce<number[]>((a, v) => [...a, a[a.length - 1]! + v], [0]), br = new Set(P.braced === 'none' ? [] : P.braced === 'first' ? [0] : P.braced === 'second' ? [1, bays.length - 2].filter((i) => i >= 0) : [0, bays.length - 1]), hs = base + 20;
  const simple = n === 1;
  return <div className="sketch27" aria-label="שרטוט הסככה"><svg viewBox={`0 0 ${W} ${e0 + eh + 20}`} role="img" aria-label="חתך רוחב ומבט צד בקנה מידה">
    <path className="gnd" d={`M${X(0) - 12} ${base}H${X(total) + 12}M8 ${e0 + eh}H${W - 8}`} />
    {xs.map((x, i) => <line key={i} x1={X(x)} x2={X(x)} y1={Y(0)} y2={Y(top(i))} stroke={ROLE.column} strokeWidth="4" />)}{w.map((_, i) => <polyline key={i} points={line(roofAt(i))} stroke={ROLE.rafter} strokeWidth="3.4" strokeLinejoin="round" fill="none" />)}
    {dots.map(([a, b], i) => <rect key={i} x={X(a) - 1.4} y={Y(b) - 5.4} width="2.8" height="2.8" fill={ROLE.purlin} />)}{P.girts !== false && Array.from({ length: Math.floor((H - 300) / gs) + 1 }, (_, i) => 300 + i * gs).flatMap((z, i) => [<rect key={`l${i}`} x={X(0) - 5.6} y={Y(z) - 1.4} width="2.8" height="2.8" fill={ROLE.purlin} />, <rect key={`r${i}`} x={X(total) + 2.8} y={Y(z) - 1.4} width="2.8" height="2.8" fill={ROLE.purlin} />])}
    <path className="dm" d={`M${X(0)} ${hs - 5}v10M${X(total)} ${hs - 5}v10M${X(0)} ${hs}H${X(total)}M${X(0) - 39} ${Y(0)}h27M${X(0) - 39} ${Y(H)}h27M${X(0) - 34} ${Y(0)}V${Y(H)}`} />
    <rect x="12" y={e0} width={W - 24} height={eh} className="wall" /><path className="dm" d={ys.map((y) => `M${12 + y * ek} ${e0}v${eh}`).join('')} style={{ stroke: ROLE.column, strokeWidth: 2 }} />{[...br].map((i) => <path key={i} className="dm" style={{ stroke: ROLE.other }} d={`M${12 + ys[i]! * ek} ${e0}L${12 + ys[i + 1]! * ek} ${e0 + eh}M${12 + ys[i]! * ek} ${e0 + eh}L${12 + ys[i + 1]! * ek} ${e0}`} />)}
    {bays.length < 10 && bays.map((b, i) => <text key={i} x={12 + (ys[i]! + b / 2) * ek} y={e0 + eh + 14} textAnchor="middle">{fmt(b / 1000)}</text>)}
  </svg>
    {simple ? <Dim o={o} k="span" v={total} x={(X(0) + X(total)) / 2} y={hs} h={e0 + eh + 20} name="רוחב" /> : <span className="tag" style={at((X(0) + X(total)) / 2, hs, e0 + eh + 20)}>{w.length} × {fmt(Math.round(total / n) / 1000)}</span>}
    <Dim o={o} k="height" v={H} x={Math.max(30, X(0) - 34)} y={(Y(0) + Y(H)) / 2} h={e0 + eh + 20} name="גובה" />
    <Dim o={o} k="slope" v={Number(P.slope)} unit="%" x={mono ? X(total * 0.5) : X(w[0]! * 0.25)} y={Y(mono ? H + total * 0.5 * sl : H + w[0]! * 0.25 * sl) - 17} h={e0 + eh + 20} name="שיפוע" />
    {key27 && <ul><li><i style={{ background: ROLE.column }} />עמוד <bdi dir="ltr">{String(P.column)}</bdi></li><li><i style={{ background: ROLE.rafter }} />קורת גג <bdi dir="ltr">{String(P.rafter)}</bdi></li><li><i style={{ background: ROLE.purlin }} />פטת גג <bdi dir="ltr">{String(P.purlin)}</bdi></li><li><i style={{ background: ROLE.other }} />אלכסון <bdi dir="ltr">{P.braced === 'none' ? 'ללא' : String(P.brace)}</bdi></li></ul>}
  </div>;
}
const at = (x: number, y: number, h: number) => ({ left: `${(x / W) * 100}%`, top: `calc((100cqi * ${h / W}) * ${y / h})` });
function Dim({ o, k, v, x, y, h, unit, name }: { o: StructObj; k: string; v: number; x: number; y: number; h: number; unit?: string; name: string }) {
  const sc = unit ? 1 : 1000, d = generatorOf('shed').params.find((q) => q.key === k)!, [t, setT] = useState<string | null>(null), [bad, setBad] = useState(false);
  const put = () => { if (t === null) return; const n = evalNumber(t); setT(null); if (n === null) return; const q = Math.round(n * sc * 1000) / 1000; if (q < (d.min ?? -Infinity) || q > (d.max ?? Infinity)) { setBad(true); setTimeout(() => setBad(false), 1500); return; } if (q !== v) A.setParam(o.id, k, q); };
  return <input className={`tag ${bad ? 'bad' : ''}`} dir="ltr" inputMode="decimal" aria-label={`עריכה בשרטוט, ${name}`} title={`${name}: ${fmt((d.min ?? 0) / sc)} עד ${fmt((d.max ?? 0) / sc)} ${unit ?? 'מ׳'}`} style={at(x, y, h)} value={t ?? `${fmt(v / sc)}${unit ?? ''}`} onFocus={(e) => { setT(fmt(v / sc)); const q = e.currentTarget; setTimeout(() => q.select()); }} onChange={(e) => setT(e.target.value)} onBlur={put} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setT(null); e.stopPropagation(); } }} />;
}
