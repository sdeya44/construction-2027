import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { PlateRef } from '../../connect/builder';
import type { JointState } from '../../connect/engine';
import { dot } from '../../core/vec';
import type { BoltEdit, PlateEdit } from '../../model/types';
import * as A from '../actions';
import { setUi, useStore } from '../store';
import { Btn, Num } from '../ui/kit';
import { fmt } from '../ui/text';

/*
 * עורך פלטה גרפי: גוררים ברגים, קדחים ופינות. כל שינוי נשמר כהפרש מהפרט הפרמטרי, ולכן שורד שינוי מידות.
 */
type Pt = [number, number];
type Item = { k: 'bolt'; key: string } | { k: 'hole'; i: number } | { k: 'corner'; i: number };
const same = (a: Item | null, b: Item) => !!a && a.k === b.k && (a.k === 'bolt' ? a.key === (b as { key: string }).key : a.i === (b as { i: number }).i);
const round = (x: number, s: number) => Math.round(x / s) * s;

export function PlateEditor() {
  const ui = useStore((s) => s.ui), m = useStore((s) => s.m), j = ui.jointId ? m.joints.get(ui.jointId) : undefined;
  if (!j || !ui.partId || ui.ws !== 'joints') return null;
  const pl = j.plates.find((x) => x.id === ui.partId) ?? j.plates.find((x) => x.holes.some((h) => h.bolt && `${j.id}#${h.bolt}` === ui.partId));
  if (!pl) return null;
  const bolt = pl.holes.find((h) => h.bolt && `${j.id}#${h.bolt}` === ui.partId)?.bolt;
  return <Editor key={`${j.id}${pl.key}`} j={j} pl={pl} start={bolt ? { k: 'bolt', key: bolt } : null} />;
}

function Editor({ j, pl, start }: { j: JointState; pl: PlateRef; start: Item | null }) {
  const choice = A.current(j.id), edit: PlateEdit = choice?.edits?.[pl.key] ?? {}, extra = edit.holes?.length ?? 0, frozen = !!edit.chamfer;
  const [sel, setSel] = useState<Item | null>(start), [sym, setSym] = useState(true), [step, setStep] = useState(5), [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null), svg = useRef<SVGSVGElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (start) setSel(start); }, [start?.k === 'bolt' ? start.key : '']);
  const c = pl.contour, xs = c.map((q) => q[0]), ys = c.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mid: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
  // המסגרת קפואה בזמן גרירה, כדי שהציור לא יזוז מתחת לסמן
  const frame = useRef({ x0, x1, y0, y1 }); if (!drag) frame.current = { x0, x1, y0, y1 }; const fr = frame.current, k = Math.max((fr.x1 - fr.x0) / 520, (fr.y1 - fr.y0) / 210), pad = 34 * k;
  const removed = (j.b?.boltRefs ?? []).filter((b) => b.off && b.plies.includes(pl.id));

  const at = (q: Item): Pt | null => { if (q.k === 'corner') return c[q.i] ?? null; const h = q.k === 'hole' ? pl.holes[q.i] : pl.holes.find((x) => x.bolt === q.key); return h ? [h.x, h.y] : null; };
  const items = useMemo((): Item[] => [...pl.holes.flatMap((h, i): Item[] => (h.bolt ? [{ k: 'bolt', key: h.bolt }] : i < extra ? [{ k: 'hole', i }] : [])), ...(frozen || c.length > 14 ? [] : c.map((_, i): Item => ({ k: 'corner', i })))], [pl, extra, frozen]);
  // מרכז הסימטריה: של קבוצת הברגים, ובפינות של הפלטה
  const bolts = pl.holes.filter((h) => h.bolt), bc: Pt = bolts.length ? [(Math.min(...bolts.map((h) => h.x)) + Math.max(...bolts.map((h) => h.x))) / 2, (Math.min(...bolts.map((h) => h.y)) + Math.max(...bolts.map((h) => h.y))) / 2] : mid;
  /** הפריט שנגרר, ובמצב סימטרי גם בני הזוג שלו בשיקוף */
  const moved = (q: Item, dx: number, dy: number): { q: Item; dx: number; dy: number }[] => {
    const p = at(q); if (!p) return []; const out = [{ q, dx, dy }]; if (!sym || q.k === 'hole') return out;
    const o = q.k === 'bolt' ? bc : mid;
    for (const [sx, sy] of [[-1, 1], [1, -1], [-1, -1]] as const) {
      const t: Pt = [o[0] + (p[0] - o[0]) * sx, o[1] + (p[1] - o[1]) * sy], z = items.find((i) => i.k === q.k && (() => { const a = at(i)!; return Math.hypot(a[0] - t[0], a[1] - t[1]) < 1.5; })());
      if (z && !out.some((e) => same(e.q, z))) out.push({ q: z, dx: dx * sx, dy: dy * sy });
    }
    return out;
  };
  const apply = (q: Item, dx: number, dy: number, key: string) => {
    if (!dx && !dy) return; const l = moved(q, dx, dy);
    if (q.k === 'bolt') { const o: Record<string, BoltEdit> = {}; for (const e of l) { const id = (e.q as { key: string }).key, r = j.b!.boltRefs.find((b) => b.key === id)!, was = choice?.bolts?.[id] ?? {}; const w = { x: pl.x.x * e.dx + pl.y.x * e.dy, y: pl.x.y * e.dx + pl.y.y * e.dy, z: pl.x.z * e.dx + pl.y.z * e.dy }; o[id] = { ...was, dx: r2((was.dx ?? 0) + dot(w, r.x)), dy: r2((was.dy ?? 0) + dot(w, r.y)) }; } A.setBolts(j.id, o, key); }
    else if (q.k === 'corner') { const corners = { ...edit.corners }; for (const e of l) { const i = (e.q as { i: number }).i, w = corners[i] ?? [0, 0]; corners[i] = [r2(w[0] + e.dx), r2(w[1] + e.dy)]; } A.setPlateEdit(j.id, pl.key, { ...edit, corners }); }
    else A.setPlateEdit(j.id, pl.key, { ...edit, holes: edit.holes!.map((h, i) => (i === q.i ? { ...h, x: r2(h.x + dx), y: r2(h.y + dy) } : h)) });
  };
  const remove = (q: Item) => {
    if (q.k === 'bolt') A.setBolts(j.id, { [q.key]: { ...choice?.bolts?.[q.key], off: true } }); else if (q.k === 'hole') A.setPlateEdit(j.id, pl.key, { ...edit, holes: edit.holes!.filter((_, i) => i !== q.i) }); else { const { [String(q.i)]: _, ...corners } = edit.corners ?? {}; A.setPlateEdit(j.id, pl.key, { ...edit, corners }); }
    setSel(null);
  };
  const xy = (e: { clientX: number; clientY: number }): Pt => { const s = svg.current!, p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const r = p.matrixTransform(s.getScreenCTM()!.inverse()); return [r.x, -r.y]; };
  const down = (e: PointerEvent, q: Item) => { if (e.button) return; e.stopPropagation(); setSel(q); const p = xy(e); setDrag({ x: p[0], y: p[1], dx: 0, dy: 0 }); svg.current!.setPointerCapture(e.pointerId); box.current?.focus(); };
  const move = (e: PointerEvent) => { if (!drag || !sel) return; const p = xy(e); let dx = round(p[0] - drag.x, step), dy = round(p[1] - drag.y, step); if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } setDrag({ ...drag, dx, dy }); };
  const up = () => { if (drag && sel) apply(sel, drag.dx, drag.dy, ''); setDrag(null); };
  const key = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input,select')) return;
    if (e.key === 'Escape') { e.stopPropagation(); if (sel) setSel(null); else setUi({ partId: null }); return; } if (!sel) return;
    const s = e.shiftKey ? 1 : step, d = ({ ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] } as Record<string, Pt>)[e.key];
    if (d) { e.preventDefault(); apply(sel, d[0], d[1], `nudge-${j.id}-${pl.key}`); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); remove(sel); }
  };
  const live = drag && sel ? moved(sel, drag.dx, drag.dy) : [], off = (q: Item): Pt => { const e = live.find((z) => same(z.q, q)); return e ? [e.dx, e.dy] : [0, 0]; };
  const con = c.map((q, i): Pt => { const o = off({ k: 'corner', i }); return [q[0] + o[0], q[1] + o[1]]; }), sp = sel ? at(sel) : null, so = sel ? off(sel) : [0, 0], cur: Pt | null = sp ? [sp[0] + so[0]!, sp[1] + so[1]!] : null;
  const dirty = !!choice?.edits?.[pl.key] || pl.holes.some((h) => h.bolt && choice?.bolts?.[h.bolt]) || removed.length > 0;
  const reset = () => A.patchJoint(j.id, (q) => { const edits = { ...q.edits }, b = { ...q.bolts }; delete edits[pl.key]; for (const r of j.b!.boltRefs) if (r.plies.includes(pl.id)) delete b[r.key]; return { ...q, edits, bolts: b }; });
  const setPos = (n: 'x' | 'y', v: number | undefined) => { if (!sel || !sp || v === undefined) return; const d = n === 'x' ? v + x0 - sp[0] : v + y0 - sp[1]; apply(sel, n === 'x' ? d : 0, n === 'y' ? d : 0, `pos-${j.id}-${pl.key}`); };

  return <div className="ped" ref={box} tabIndex={-1} role="region" aria-label="עורך פלטה" onKeyDown={key}>
    <header><b>{pl.desc}</b><span dir="ltr">{Math.round(x1 - x0)}×{Math.round(y1 - y0)}×{pl.t}</span><i />
      <label className="mini"><input type="checkbox" checked={sym} onChange={(e) => setSym(e.target.checked)} />סימטרי</label>
      <label className="mini">צעד<select value={step} onChange={(e) => setStep(Number(e.target.value))}>{[1, 5, 10].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
      <Btn small onClick={() => { A.setPlateEdit(j.id, pl.key, { ...edit, holes: [...(edit.holes ?? []), { x: round(mid[0], 5), y: round(mid[1], 5), d: 18 }] }); setSel({ k: 'hole', i: extra }); }}>הוספת קדח</Btn>
      {removed.length > 0 && <Btn small onClick={() => A.setBolts(j.id, Object.fromEntries(removed.map((b) => [b.key, { ...choice?.bolts?.[b.key], off: false }])))}>החזרת {removed.length === 1 ? 'הבורג' : `${removed.length} ברגים`}</Btn>}
      <Btn small kind="ghost" disabled={!dirty} onClick={reset}>איפוס הפלטה</Btn><button type="button" className="x" aria-label="סגירת עורך הפלטה" onClick={() => setUi({ partId: null })}>✕</button></header>
    <div className="ped-b">
      <svg ref={svg} viewBox={`${fr.x0 - pad} ${-fr.y1 - pad} ${fr.x1 - fr.x0 + 2 * pad} ${fr.y1 - fr.y0 + 2 * pad}`} role="img" aria-label={`${pl.desc}, ${pl.holes.length} קדחים`} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onPointerDown={() => { setSel(null); box.current?.focus(); }}>
        <polygon points={con.map(([x, y]) => `${x},${-y}`).join(' ')} vectorEffect="non-scaling-stroke" />
        {cur && <g className="dim"><path d={`M${x0} ${-cur[1]}H${cur[0]}M${cur[0]} ${-y0}V${-cur[1]}`} vectorEffect="non-scaling-stroke" /><text x={(x0 + cur[0]) / 2} y={-cur[1] - 4 * k} fontSize={12 * k} textAnchor="middle">{fmt(Math.round(cur[0] - x0))}</text><text x={cur[0] + 5 * k} y={-(y0 + cur[1]) / 2} fontSize={12 * k}>{fmt(Math.round(cur[1] - y0))}</text></g>}
        {pl.holes.map((h, i) => { const q: Item | null = h.bolt ? { k: 'bolt', key: h.bolt } : i < extra ? { k: 'hole', i } : null, o = q ? off(q) : [0, 0]; return <circle key={i} cx={h.x + o[0]!} cy={-h.y - o[1]!} r={h.d / 2} className={`${q ? 'mv' : ''} ${h.bolt ? '' : 'x'} ${q && same(sel, q) ? 'on' : ''}`} vectorEffect="non-scaling-stroke" {...(q ? { onPointerDown: (e: PointerEvent) => down(e, q) } : {})}><title>{h.bolt ? `בורג ${h.bolt}` : q ? 'קדח נוסף' : 'עוגן, אינו ניתן להזזה כאן'}</title></circle>; })}
        {items.map((q) => { if (q.k !== 'corner') return null; const p = con[q.i]!, r = 5.5 * k; return <rect key={q.i} x={p[0] - r} y={-p[1] - r} width={2 * r} height={2 * r} className={`mv ${same(sel, q) ? 'on' : ''}`} vectorEffect="non-scaling-stroke" onPointerDown={(e) => down(e, q)} />; })}
        <text x={(x0 + x1) / 2} y={-y1 - 12 * k} fontSize={12 * k} textAnchor="middle">{fmt(Math.round(x1 - x0))}</text>
      </svg>
      <div className="ped-s">
        {sel && sp ? <><h4>{sel.k === 'bolt' ? `בורג ${sel.key}` : sel.k === 'hole' ? `קדח ${sel.i + 1}` : `פינה ${sel.i + 1}`}</h4><Num label="מצד שמאל" value={Math.round((sp[0] - x0) * 10) / 10} onChange={(v) => setPos('x', v)} /><Num label="מלמטה" value={Math.round((sp[1] - y0) * 10) / 10} onChange={(v) => setPos('y', v)} />{sel.k === 'hole' && <Num label="קוטר" value={edit.holes?.[sel.i]?.d ?? 18} min={6} max={200} onChange={(v) => v !== undefined && A.setPlateEdit(j.id, pl.key, { ...edit, holes: edit.holes!.map((h, i) => (i === sel.i ? { ...h, d: v } : h)) })} />}<Btn small kind="danger" onClick={() => remove(sel)}>{sel.k === 'corner' ? 'החזרת הפינה' : 'מחיקה'}</Btn></>
          : <><Num label="תוספת לרוחב" value={edit.addW ?? 0} min={-400} max={1000} step={5} onChange={(v) => A.setPlateEdit(j.id, pl.key, { ...edit, addW: v ?? 0 })} /><Num label="תוספת לגובה" value={edit.addH ?? 0} min={-400} max={1000} step={5} onChange={(v) => A.setPlateEdit(j.id, pl.key, { ...edit, addH: v ?? 0 })} /><Num label="קיטום פינות" value={edit.chamfer ?? 0} min={0} max={200} step={5} onChange={(v) => A.setPlateEdit(j.id, pl.key, { ...edit, chamfer: v ?? 0 })} /><p className="note">גוררים ברגים ופינות. חצים מזיזים, Shift נועל כיוון, Delete מוחק.{frozen ? ' כשיש קיטום אי אפשר לגרור פינות.' : ''}</p></>}
      </div>
    </div>
    {j.problems[0] && <p className="ped-w">{j.problems[0]}</p>}
  </div>;
}
const r2 = (x: number) => Math.round(x * 100) / 100;
