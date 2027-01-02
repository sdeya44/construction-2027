import { useId, useRef, useState, type ReactNode } from 'react';
import { tryProfile } from '../../profiles/library';
import type { Role } from '../../model/types';
import { RibbonIcon, type RibbonGlyph } from '../shell/RibbonIcon';
import { CadIcon, type CadGlyph } from './CadIcon';
import { fmt, pct } from './text';

/* חלקי החלונית השמאלית: כותרת, סרגל כלים, לשוניות, מד ניצול ושרטוט חתך. העיצוב ב-inspector.css */

/** צבע התפקיד, זהה במודל, במקרא ובחלונית */
export const ROLE_TINT = { column: '#4075ac', rafter: '#c9822b', purlin: '#299b96', other: '#976ab5' };
export const roleTint = (r: Role) => (r === 'column' ? ROLE_TINT.column : r === 'rafter' || r === 'beam' ? ROLE_TINT.rafter : r === 'purlin' || r === 'girt' ? ROLE_TINT.purlin : ROLE_TINT.other);

/** כותרת של סביבה */
export const PanelHead = ({ icon, title, sub, subHidden, end }: { icon: RibbonGlyph; title: ReactNode; sub?: ReactNode; subHidden?: boolean; end?: ReactNode }) =>
  <header className="ph ph28"><span className="ic28" aria-hidden><RibbonIcon name={icon} size={28} /></span><div><h2>{title}</h2>{sub && <p hidden={!!subHidden}>{sub}</p>}</div>{end}</header>;

/** מד ניצול. מעל 100% הטבעת מלאה ואדומה */
export function Gauge({ v, name }: { v: number; name?: string | undefined }) {
  const r = 19, c = 2 * Math.PI * r, tone = v > 1 ? 'bad' : v > 0.9 ? 'high' : 'ok';
  return <span className={`gauge28 ${tone}`} role="img" aria-label={`ניצול ${pct(v)}${name ? `, ${name}` : ''}`} title={name}><svg viewBox="0 0 48 48" aria-hidden><circle cx="24" cy="24" r={r} /><circle className="v" cx="24" cy="24" r={r} strokeDasharray={`${Math.min(1, v) * c} ${c}`} transform="rotate(-90 24 24)" /></svg><b dir="ltr" aria-hidden>{pct(v)}</b></span>;
}

export interface Tool28 { icon: CadGlyph; name: string; on?: boolean | undefined; off?: boolean | undefined; danger?: boolean; run: () => void }
/** פעולות על הבחירה. קבוצות, עם קו ביניהן */
export const ToolRow = ({ groups }: { groups: Tool28[][] }) => <div className="tools28" role="toolbar" aria-label="פעולות על הבחירה">{groups.filter((g) => g.length).map((g, i) => <div key={i}>{g.map((t) => <button type="button" key={t.name} className={t.danger ? 'danger' : ''} aria-label={t.name} title={t.name} aria-pressed={t.on} disabled={t.off} onClick={t.run}><CadIcon name={t.icon} size={18} /></button>)}</div>)}</div>;

export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; label: string; n?: number | undefined; bad?: boolean | undefined }[]; onChange: (v: T) => void }) {
  return <div className="tabs28" role="tablist" aria-label={label} onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; if (!d) return; e.preventDefault(); const i = options.findIndex((o) => o.v === value), next = options[(i + d + options.length) % options.length]!; onChange(next.v); (e.currentTarget.children[options.indexOf(next)] as HTMLElement).focus(); }}>{options.map((o) => <button type="button" role="tab" key={o.v} aria-selected={o.v === value} tabIndex={o.v === value ? 0 : -1} onClick={() => onChange(o.v)}>{o.label}{!!o.n && <b className={o.bad ? 'bad' : ''}>{o.n}</b>}</button>)}</div>;
}

/** חתך בקנה מידה עם המידות שלו, כמו בשרטוט */
export function SectionDraw({ name, turn = 0 }: { name: string; turn?: number }) {
  const hatch = useId(), p = tryProfile(name); if (!p) return null;
  const W = 272, H = 158, { outer, holes } = p.outline, us = outer.map((q) => q.u), vs = outer.map((q) => q.v), u0 = Math.min(...us), v0 = Math.min(...vs), b = Math.max(...us) - u0, h = Math.max(...vs) - v0, k = Math.min(112 / h, 112 / b), cx = W / 2 + 4, x0 = cx - (b * k) / 2, y1 = 16 + (112 + h * k) / 2, y0 = y1 - h * k, X = (u: number) => x0 + (u - u0) * k, Y = (v: number) => y1 - (v - v0) * k;
  const d = [outer, ...holes].map((l) => `M${l.map((q) => `${X(q.u).toFixed(2)},${Y(q.v).toFixed(2)}`).join('L')}Z`).join(''), xr = x0 + b * k, { tw, tf, t } = p.dims as Record<string, number | undefined>, notes = [tw && ['גוף', tw], tf && ['אגף', tf], !tw && t && ['עובי', t]].filter(Boolean) as [string, number][];
  const tick = (x: number, y: number) => `M${x - 3} ${y + 3}L${x + 3} ${y - 3}`;
  return <figure className="sect28"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`חתך ${name}`}>
    <defs><pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" /></pattern></defs>
    <g transform={turn ? `rotate(${-turn} ${cx} ${16 + 56})` : undefined}><path className="ax" d={`M${cx} 8V${136}M${x0 - 14} ${(y0 + y1) / 2}H${xr + 14}`} /><path className="st" d={d} fillRule="evenodd" /><path d={d} fill={`url(#${hatch})`} fillRule="evenodd" /></g>
    {!turn && <><path className="dm" d={`M${x0 - 6} ${y0}H${x0 - 28}M${x0 - 6} ${y1}H${x0 - 28}M${x0 - 23} ${y0}V${y1}M${x0} ${y1 + 6}V${y1 + 20}M${xr} ${y1 + 6}V${y1 + 20}M${x0} ${y1 + 15}H${xr}${tick(x0 - 23, y0)}${tick(x0 - 23, y1)}${tick(x0, y1 + 15)}${tick(xr, y1 + 15)}`} />
      <text x={x0 - 28} y={(y0 + y1) / 2} transform={`rotate(-90 ${x0 - 28} ${(y0 + y1) / 2})`} textAnchor="middle">{fmt(Math.round(h * 10) / 10)}</text><text x={cx} y={y1 + 27} textAnchor="middle">{fmt(Math.round(b * 10) / 10)}</text></>}
  </svg>{notes.length > 0 && <figcaption>{notes.map(([l, v]) => <span key={l}>{l}<b dir="ltr">{v}</b></span>)}</figcaption>}</figure>;
}

/** ארבעת הסיבובים של החתך, כציורים קטנים */
export const TurnPick = ({ name, value, onChange }: { name: string; value: number | undefined; onChange: (v: number) => void }) => { const p = tryProfile(name); if (!p) return null; const us = p.outline.outer.map((q) => q.u), vs = p.outline.outer.map((q) => q.v), b = Math.max(...us) - Math.min(...us), h = Math.max(...vs) - Math.min(...vs), k = 20 / Math.max(b, h), mu = (Math.max(...us) + Math.min(...us)) / 2, mv = (Math.max(...vs) + Math.min(...vs)) / 2, d = [p.outline.outer, ...p.outline.holes].map((l) => `M${l.map((q) => `${((q.u - mu) * k).toFixed(1)},${(-(q.v - mv) * k).toFixed(1)}`).join('L')}Z`).join('');
  return <div className="turn28" role="group" aria-label="סיבוב החתך">{[...new Set([0, 90, 180, 270, ...(value === undefined ? [] : [value])])].map((r) => <button type="button" key={r} aria-pressed={r === value} aria-label={`סיבוב ${r}°`} title={`${r}°`} onClick={() => onChange(r)}><svg viewBox="-14 -14 28 28" aria-hidden><path d={d} transform={`rotate(${-r})`} fillRule="evenodd" /></svg></button>)}</div>; };

/** סקאלה: לחיצה או גרירה בין ערכים מסודרים. הערך נקבע כשמשחררים */
export function Scale28({ label, value, options, onChange, className = '' }: { label: string; value: string | undefined; options: { v: string; label: string; title?: string }[]; onChange: (v: string) => void; className?: string }) {
  const [hold, setHold] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), n = options.length, now = hold ?? options.findIndex((o) => o.v === value), at = (x: number) => { const r = box.current!.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor(((x - r.left) / r.width) * n))); }, set = (i: number) => { const o = options[i]; if (o && o.v !== value) onChange(o.v); };
  return <div className={`scale28 ${className}`} role="group" aria-label={label} dir="ltr" ref={box} style={{ ['--n' as string]: n, ['--i' as string]: now }} onPointerMove={(e) => { if (hold !== null) setHold(at(e.clientX)); }} onPointerUp={(e) => { if (hold === null) return; setHold(null); set(at(e.clientX)); }} onPointerCancel={() => setHold(null)}>
    {now >= 0 && <i aria-hidden onPointerDown={(e) => { e.preventDefault(); box.current!.setPointerCapture(e.pointerId); setHold(now); }} />}{options.map((o, i) => <button type="button" key={o.v} aria-pressed={o.v === value} className={i === now ? 'on' : ''} title={o.title} aria-label={o.title ?? o.v} onClick={() => set(i)}>{o.label}</button>)}</div>;
}
