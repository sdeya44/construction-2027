import { useRef, useState, type CSSProperties } from 'react';
import { gapName } from '../../structures/gaps';
import type { Room, Spot } from '../../structures/spots';
import { dropGap, editGap, editRows, markedObj, sidesOf, type Marking } from '../marking';
import { get, setUi, useStore } from '../store';
import { Btn, Seg } from '../ui/kit';
import { evalNumber, fmt } from '../ui/text';

/** מידה שכתובת על השרטוט ונערכת בו. הערך במ"מ, התצוגה במטרים */
export function Tag({ v, name, x, y, put, min = 0, max = Infinity, hot }: { v: number; name: string; /** באחוזים */ x: number; /** בפיקסלים */ y: number; put: (v: number) => void; min?: number; max?: number; hot?: boolean }) {
  const [t, setT] = useState<string | null>(null), [bad, setBad] = useState(false);
  const done = () => { if (t === null) return; const n = evalNumber(t); setT(null); if (n === null) return; const q = Math.round(n * 1000); if (q < min || q > max) { setBad(true); setTimeout(() => setBad(false), 1600); return; } if (q !== Math.round(v)) put(q); };
  return <input className={`tag30 ${bad ? 'bad' : ''} ${hot ? 'hot' : ''}`} dir="ltr" inputMode="decimal" aria-label={name} title={`${name}${Number.isFinite(max) ? `: ${fmt(min / 1000)} עד ${fmt(max / 1000)} מ׳` : ''}`} style={{ left: `${x}%`, top: y } as CSSProperties} value={t ?? fmt(Math.round(v) / 1000)} onFocus={(e) => { setT(fmt(Math.round(v) / 1000)); const q = e.currentTarget; setTimeout(() => q.select()); }} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setT(null); e.stopPropagation(); } }} />;
}

/** הפתח בתוך המפתח שלו, בקנה מידה. כל מידה נערכת על השרטוט */
export function GapEditor({ s, room }: { s: Spot; room: Room }) {
  const o = useStore((q) => q.p.objects.find((x) => x.id === s.obj)); if (!o) return null; const { g, L, H, id } = room, W = 276, k = Math.min((W - 70) / L, 150 / H), x0 = 48 + (W - 70 - L * k) / 2, y0 = 14, hp = H * k, X = (v: number) => x0 + v * k, Y = (v: number) => y0 + hp - v * k, pc = (x: number) => (x / W) * 100, put = (d: Partial<typeof g>) => editGap(o, id, d), total = y0 + hp + 42;
  return <section className="gap30" aria-label="עריכת הפתח"><header><b>{gapName(g.kind)}</b><small>{s.name}</small><button type="button" className="x30" aria-label="סגירת העריכה" onClick={() => setUi({ mark: { ...get().ui.mark!, pick: undefined } })}>×</button></header>
    <div className="draw30" style={{ blockSize: total }}><svg viewBox={`0 0 ${W} ${total}`} aria-hidden><path className="wall" d={`M${X(0)} ${Y(0)}V${Y(H)}H${X(L)}V${Y(0)}z`} /><path className="stl" d={`M${X(0)} ${Y(0)}V${Y(H)}H${X(L)}V${Y(0)}`} /><rect className="hole" x={X(g.x)} y={Y(g.z + g.h)} width={g.w * k} height={g.h * k} />{g.kind === 'window' && <path className="hl" d={`M${X(g.x + g.w / 2)} ${Y(g.z)}V${Y(g.z + g.h)}`} />}
      <path className="dim" d={`M${X(0)} ${Y(0) + 20}H${X(g.x + g.w)}M${X(0)} ${Y(0) + 15}v10M${X(g.x)} ${Y(0) + 15}v10M${X(g.x + g.w)} ${Y(0) + 15}v10M${X(0) - 14} ${Y(0)}V${Y(g.z + g.h)}M${X(0) - 19} ${Y(0)}h10M${X(0) - 19} ${Y(g.z)}h10M${X(0) - 19} ${Y(g.z + g.h)}h10`} /></svg>
      <Tag v={g.x} name="מרחק מתחילת המפתח" x={pc(X(g.x / 2))} y={Y(0) + 20} put={(x) => put({ x })} min={room.from} max={room.to} /><Tag v={g.w} name="רוחב הפתח" x={pc(X(g.x + g.w / 2))} y={Y(0) + 20} put={(w) => put({ w })} min={300} max={12000} hot />
      <Tag v={g.h} name="גובה הפתח" x={pc(X(0) - 20)} y={Y(g.z + g.h / 2)} put={(h) => put({ h })} min={300} max={9000} hot />{g.kind !== 'door' && g.z > 0 && <Tag v={g.z} name="סף מהרצפה" x={pc(X(0) - 20)} y={Y(g.z / 2)} put={(z) => put({ z })} max={9000} />}</div>
    {s.why && <p className="alert bad">{s.why}</p>}
    <div className="row2"><Btn small onClick={() => put({ x: Math.round((room.from + room.to - g.w) / 2) })}>למרכז המפתח</Btn><Btn small kind="danger" onClick={() => dropGap(s)}>הסרת הפתח</Btn></div></section>;
}

/** סרגל הפטות של קיר או שיפוע: גוררים פטה, לוחצים על מקום ריק כדי להוסיף, או כותבים גובה */
export function RowsEditor({ u }: { u: Marking }) {
  const p = useStore((s) => s.p), o = markedObj(p, 'rows'), sides = o ? sidesOf(o) : [], [side, setSide] = useState(''), svg = useRef<SVGSVGElement>(null), [drag, setDrag] = useState<{ i: number; z: number } | null>(null);
  const picked = /^(\w+)#(\d+)$/.exec(u.pick ?? ''), d = sides.find((x) => x.key === picked?.[1]) ?? sides.find((x) => x.key === side) ?? sides[0]; if (!o || !d) return <p className="note">עדיין אין פטות. קודם סוגרים קירות בחיפוי.</p>;
  const sel = picked?.[1] === d.key ? Number(picked[2]) : -1, H = 360, top = 14, k = (H - 28) / d.len, Y = (z: number) => top + (d.len - z) * k, rows = drag ? d.rows.map((z, i) => (i === drag.i ? drag.z : z)) : d.rows, pick = (i: number | null) => setUi({ mark: { ...u, group: d.name, pick: i === null ? undefined : `${d.key}#${i}` } }), zOf = (e: { clientY: number }) => { const r = svg.current!.getBoundingClientRect(); return Math.round((d.len - ((e.clientY - r.top) * (H / r.height) - top) / k) / 50) * 50; };
  const lim = (i: number): [number, number] => [i ? d.rows[i - 1]! + d.min : 50, i < d.rows.length - 1 ? d.rows[i + 1]! - d.min : d.len], clamp = (i: number, z: number) => Math.max(lim(i)[0], Math.min(lim(i)[1], z)), move = (i: number, z: number) => editRows(o, d.key, d.rows.map((v, n) => (n === i ? clamp(i, z) : v))), from = d.roof ? 'מהמרזב, לאורך השיפוע' : 'מהקרקע';
  const add = (z: number) => { if (d.rows.some((v) => Math.abs(v - z) < d.min)) return; const l = [...d.rows, z].sort((a, b) => a - b); editRows(o, d.key, l); };
  return <section className="rows30" aria-label="מיקום הפטות">
    <div className="mk30-g">{sides.map((x) => <button type="button" key={x.key} aria-pressed={x.key === d.key} onClick={() => { setSide(x.key); setUi({ mark: { ...u, group: x.name, pick: undefined } }); }}>{x.name}{x.own && <i title="מיקום ידני" />}</button>)}</div>
    <p className="note">{d.rows.length} פטות. המרחק נמדד {from}. גוררים פטה, או לוחצים במקום ריק כדי להוסיף.</p>
    <div className="draw30" style={{ blockSize: H }}><svg ref={svg} viewBox={`0 0 276 ${H}`} aria-hidden onPointerMove={(e) => drag && setDrag({ i: drag.i, z: clamp(drag.i, zOf(e)) })} onPointerUp={() => { if (drag) { const g = drag; setDrag(null); if (Math.abs(g.z - d.rows[g.i]!) > 1) move(g.i, g.z); } }} onClick={(e) => { if (!(e.target as Element).closest('.pg')) add(Math.max(50, Math.min(d.len, zOf(e)))); }}>
      <rect className="wall" x="92" y={Y(d.len)} width="150" height={d.len * k} /><path className="stl" d={`M92 ${Y(0)}V${Y(d.len)}M242 ${Y(0)}V${Y(d.len)}`} /><path className="gnd" d={`M80 ${Y(0)}H254`} />
      {rows.map((z, i) => <g key={i} className={`pg ${i === sel ? 'on' : ''}`} onPointerDown={(e) => { (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId); pick(i); setDrag({ i, z }); }}><rect x="84" y={Y(z) - 9} width="166" height="18" className="grab" /><rect x="84" y={Y(z) - 3} width="166" height="6" rx="1" className="bar" /></g>)}
      {rows.map((z, i) => { const a = i ? rows[i - 1]! : 0, gap = z - a; return gap * k > 15 ? <text key={i} x="167" y={Y((z + a) / 2) + 4} textAnchor="middle">{fmt(Math.round(gap) / 1000)}</text> : null; })}</svg>
      {rows.map((z, i) => (i === sel || i === 0 || (Y(rows[i - 1]!) - Y(z) > 23 && (i - 1 !== sel || Y(rows[i - 1]!) - Y(z) > 23))) && <Tag key={`${d.key}${i}`} v={z} name={`פטה ${i + 1}, ${from}`} x={14} y={Y(z)} min={lim(i)[0]} max={lim(i)[1]} put={(v) => move(i, v)} hot={i === sel} />)}</div>
    <Spread n={d.rows.length} put={(n) => { const a = d.rows[0]!, b = d.rows[d.rows.length - 1]!; editRows(o, d.key, Array.from({ length: n }, (_, i) => Math.round(a + ((b - a) * i) / (n - 1)))); }} max={Math.floor((d.rows[d.rows.length - 1]! - d.rows[0]!) / d.min) + 1} />
    <div className="row2"><Btn small disabled={sel < 0 || d.rows.length < 2} onClick={() => { const l = d.rows.filter((_, i) => i !== sel); pick(null); editRows(o, d.key, l); }}>הסרת הפטה המסומנת</Btn><Btn small disabled={!d.own} onClick={() => { pick(null); editRows(o, d.key, null); }}>חזרה לחלוקה אוטומטית</Btn></div>
  </section>;
}
const Spread = ({ n, put, max }: { n: number; max: number; put: (n: number) => void }) => <div className="spread30"><span>חלוקה שווה בין הראשונה לאחרונה</span><Seg label="מספר פטות" value={String(n)} options={[n - 1, n, n + 1, n + 2].filter((v) => v >= 2 && v <= max).map((v) => ({ v: String(v), label: String(v) }))} onChange={(v) => put(Number(v))} /></div>;
