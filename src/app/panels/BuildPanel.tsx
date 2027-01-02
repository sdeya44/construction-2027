import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { FAMILY_NAME } from '../../connect/registry';
import { aroundJoint } from '../../connect/design';
import { floorBasis } from '../../basis';
import type { Project, StructObj } from '../../model/types';
import type { JointState } from '../../connect/engine';
import { tryProfile, type Profile } from '../../profiles/library';
import { defaultParams, generatorOf } from '../../structures';
import { LETTER, levelKeys, newBrush, planOf, setLoad, type Brush } from '../../structures/spots';
import type { Cell, Col } from '../../structures/plan';
import * as A from '../actions';
import { marking, type Marking } from '../marking';
import { countOf, endStages, goStage, stageObj, stagesOf, type Stage, type StageId } from '../stages';
import { openJoint, setUi, toast, useStore } from '../store';
import { Btn, Check, Num, ProfilePick, Section, Seg } from '../ui/kit';
import { fmt, parseSpans, showSpans } from '../ui/text';
import { DetailPic } from './DetailPic';
import { Tag } from './GapRows';
import { MarkBody, PIC } from './MarkPanel';
import './build.css';

const ICON: Record<StageId, ReactNode> = {
  axes: <><path className="s" d="M12 9v21M28 9v21M7 14h28M7 25h28" /><path className="h" d="M12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM28 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></>,
  levels: <><path className="s" d="M12 28V4M28 28V4" /><path className="h" d="M5 28h30M5 17h30M5 6h30" /></>,
  col: PIC.col, main: PIC.main, infill: PIC.infill, deck: PIC.deck, brace: PIC.X, roof: PIC.roof, skin: PIC.clad, gaps: PIC.door, rows: PIC.rows,
  joints: <><path className="s" d="M5 3h9v26H5zM14 10h21v12H14" /><path className="h" d="M14 7h3v18h-3M20 13v0M20 19v0M25 13v0M25 19v0" /></>,
  calc: <><path className="s" d="M5 27V8h30v19" /><path className="h" d="M5 8c9 10 21 10 30 0M20 2v9M16 8l4 4 4-4" /></>,
};
const par = (o: StructObj): Record<string, unknown> => ({ ...defaultParams(generatorOf(o.gen)), ...o.params });

/** סרגל השלבים, מעל המודל. כל שלב פתוח תמיד */
export function StageBar() {
  const s = useStore((x) => x), at = s.ui.stage, o = stageObj(s.p, at?.obj), list = useMemo(() => (o ? stagesOf(o) : []), [o]); if (!at || !o) return null;
  const jb = [...s.m.joints.values()], done = (id: StageId) => id === 'axes' || id === 'levels' ? true : id === 'joints' ? jb.length > 0 && jb.every((j) => !j.error && !j.problems.length) : id === 'calc' ? s.m.forcesValid : (countOf(o, id) ?? 0) > 0;
  return <nav className="stages30" aria-label="שלבי ההקמה">{list.map((g, i) => { const n = countOf(o, g.id), on = at.id === g.id; return <button type="button" key={g.id} aria-current={on ? 'step' : undefined} data-done={done(g.id) || undefined} title={g.say || g.name} onClick={() => goStage(g.id)}><svg viewBox="0 0 40 32" aria-hidden>{ICON[g.id]}</svg><span><small>{i + 1}</small>{g.name}</span>{!!n && <b>{n}</b>}</button>; })}<button type="button" className="end30" onClick={endStages}>סיום</button></nav>;
}

/** חלונית השלב */
export function BuildPanel() {
  const ui = useStore((s) => s.ui), p = useStore((s) => s.p), o = stageObj(p, ui.stage?.obj); if (!o || !ui.stage) return null;
  const list = stagesOf(o), i = Math.max(0, list.findIndex((g) => g.id === ui.stage!.id)), g = list[i]!, u = marking(ui), prev = list[i - 1], next = list[i + 1];
  return <div className="build30"><header><small>שלב {i + 1} מתוך {list.length}, {o.name}</small><h2>{g.name}</h2><p>{g.say}</p></header>
    <div className="body30">{g.id === 'axes' ? <AxesStage o={o} /> : g.id === 'levels' ? <LevelsStage o={o} /> : g.id === 'joints' ? <JointsStage u={u} g={g} /> : u ? <MarkBody u={u} tools={g.tools} top={<Top o={o} u={u} />} /> : <Btn kind="main" onClick={() => goStage(g.id)}>חזרה לסימון</Btn>}</div>
    <footer>{prev && <Btn onClick={() => goStage(prev.id)}>{prev.name}</Btn>}{next && <Btn kind="main" onClick={() => goStage(next.id)}>הבא: {next.name}</Btn>}</footer></div>;
}
const Top = ({ o, u }: { o: StructObj; u: Marking }) => (u.tool === 'col' ? <ColTop o={o} u={u} /> : u.tool === 'main' ? <MainTop o={o} u={u} /> : u.tool === 'infill' ? <InfillTop o={o} u={u} /> : u.tool === 'deck' ? <DeckTop o={o} /> : null);

// ───────── צירים ומפלסים ─────────
/** תוכנית הצירים. כל מידה נערכת במקומה, ו-+ מוסיף מפתח בכל צד */
function AxesStage({ o }: { o: StructObj }) {
  const P = par(o), shed = o.gen === 'shed', kx = shed ? '' : 'bx', ky = shed ? 'bays' : 'by', bx = shed ? [1] : (P.bx as number[]), by = P[ky] as number[], X = bx.reduce((a, b) => a + b, 0), Y = by.reduce((a, b) => a + b, 0); const [hot, setHot] = useState<{ k: string; i: number } | null>(null);
  if (shed) return <><Chain o={o} k={ky} name="מרווחי המסגרות" v={by} /><p className="note">המפתח, הגובה והשיפוע של הסככה נערכים על השרטוט שלה.</p><Btn onClick={() => { endStages(); setUi({ objId: o.id, sel: [] }); }}>מידות הסככה</Btn></>;
  const W = 276, pw = W - 96, k = Math.min(pw / X, 230 / Y), x0 = 52 + (pw - X * k) / 2, y0 = 52, xs = [0, ...bx.map(((a) => (b: number) => (a += b))(0))], ys = [0, ...by.map(((a) => (b: number) => (a += b))(0))], px = (v: number) => x0 + v * k, py = (v: number) => y0 + (Y - v) * k, H = Y * k + 104, set = (key: string, v: number[], i: number, n: number) => A.setParam(o.id, key, v.map((q, m) => (m === i ? n : q)));
  const cut = (key: string, v: number[], i: number) => { setHot(null); if (i === 0) A.editFirst(o.id, key, false); else A.setParam(o.id, key, i === v.length ? v.slice(0, -1) : [...v.slice(0, i - 1), v[i - 1]! + v[i]!, ...v.slice(i + 1)]); };
  const bub = (key: string, i: number, x: number, y: number, t: string) => <g key={`${key}${i}`} role="button" tabIndex={0} aria-label={`ציר ${t}`} className={hot?.k === key && hot.i === i ? 'bub on' : 'bub'} onClick={() => setHot(hot?.k === key && hot.i === i ? null : { k: key, i })} onKeyDown={(e) => e.key === 'Enter' && setHot({ k: key, i })}><circle cx={x} cy={y} r="11" /><text x={x} y={y + 4} textAnchor="middle">{t}</text></g>;
  const tightX = bx.some((b) => b * k < 34), tightY = by.some((b) => b * k < 24), hv = hot?.k === kx ? bx : by, name = hot ? (hot.k === kx ? LETTER(hot.i) : String(hot.i + 1)) : '';
  return <><div className="draw30 plan30" style={{ blockSize: H }}><svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="תוכנית הצירים">
    {xs.map((x, i) => <path key={i} className={hot?.k === kx && hot.i === i ? 'ax on' : 'ax'} d={`M${px(x)} 30V${py(0) + 14}`} />)}{ys.map((y, i) => <path key={i} className={hot?.k === ky && hot.i === i ? 'ax on' : 'ax'} d={`M30 ${py(y)}H${px(X) + 14}`} />)}{xs.flatMap((x) => ys.map((y) => <rect key={`${x}:${y}`} className="nd" x={px(x) - 3} y={py(y) - 3} width="6" height="6" />))}
    {xs.map((x, i) => bub(kx, i, px(x), 19, LETTER(i)))}{ys.map((y, i) => bub(ky, i, 19, py(y), String(i + 1)))}<path className="dim" d={`M${px(0)} ${py(0) + 28}H${px(X)}${xs.map((x) => `M${px(x)} ${py(0) + 23}v10`).join('')}M${px(X) + 28} ${py(0)}V${py(Y)}${ys.map((y) => `M${px(X) + 23} ${py(y)}h10`).join('')}`} /></svg>
    {!tightX && bx.map((b, i) => <Tag key={`x${i}`} v={b} name={`מרחק ${LETTER(i)}–${LETTER(i + 1)}`} x={(px(xs[i]! + b / 2) / W) * 100} y={py(0) + 28} min={800} max={15000} put={(n) => set(kx, bx, i, n)} />)}{!tightY && by.map((b, i) => <Tag key={`y${i}`} v={b} name={`מרחק ${i + 1}–${i + 2}`} x={((px(X) + 30) / W) * 100} y={py(ys[i]! + b / 2)} min={800} max={15000} put={(n) => set(ky, by, i, n)} />)}
    <button type="button" className="plus30" style={{ left: `${(px(X) + 30) / W * 100}%`, top: 19 }} aria-label="ציר נוסף לרוחב" title="ציר נוסף לרוחב" onClick={() => A.setParam(o.id, kx, [...bx, bx[bx.length - 1]!])}>+</button><button type="button" className="plus30" style={{ left: `${19 / W * 100}%`, top: py(0) + 28 }} aria-label="ציר נוסף לאורך" title="ציר נוסף לאורך, בסוף" onClick={() => A.setParam(o.id, ky, [...by, by[by.length - 1]!])}>+</button></div>
    {hot && hot.i <= hv.length && <div className="hot30"><b>ציר {name}</b><Btn small onClick={() => { const v = hv, i = hot.i; if (i === v.length) A.setParam(o.id, hot.k, [...v, v[v.length - 1]!]); else { const half = Math.round(v[i]! / 20) * 10; if (half < 800) { toast('המפתח קצר מכדי לחלק אותו', true); return; } A.setParam(o.id, hot.k, [...v.slice(0, i), half, v[i]! - half, ...v.slice(i + 1)]); } setHot(null); }}>{hot.i === hv.length ? 'ציר נוסף אחריו' : 'ציר באמצע המפתח שאחריו'}</Btn><Btn small disabled={hv.length < 2} onClick={() => cut(hot.k, hv, hot.i)}>הסרת הציר</Btn></div>}
    <Chain o={o} k={kx} name="לרוחב, A B C" v={bx} /><Chain o={o} k={ky} name="לאורך, 1 2 3" v={by} /></>;
}
/** כל המרווחים בשורה אחת: 5 6 5.5, או 3x6 למרווחים שווים */
function Chain({ o, k, name, v }: { o: StructObj; k: string; name: string; v: number[] }) {
  const [t, setT] = useState<string | null>(null), [bad, setBad] = useState(''), d = generatorOf(o.gen).params.find((x) => x.key === k)!, show = showSpans(v);
  const put = () => { if (t === null) return; const a = parseSpans(t); setT(null); if (t.trim() === show) return; const no = !a ? 'לדוגמה: 5 6 5.5, או 3x6' : a.some((x) => x < (d.min ?? 0) || x > (d.max ?? 1e9)) ? `כל מרווח בין ${fmt(d.min! / 1000)} ל-${fmt(d.max! / 1000)} מ׳` : ''; if (no) { setBad(no); setTimeout(() => setBad(''), 2600); return; } A.setParam(o.id, k, a!); };
  return <label className="chain30"><span>{name}</span><input dir="ltr" aria-label={name} value={t ?? show} onFocus={(e) => e.target.select()} onChange={(e) => setT(e.target.value)} onBlur={put} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setT(null); e.stopPropagation(); } }} /><em>מ׳</em>{bad && <b role="alert">{bad}</b>}</label>;
}
function LevelsStage({ o }: { o: StructObj }) {
  const v = par(o).levels as number[], T = v.reduce((a, b) => a + b, 0), W = 276, k = Math.min(300 / T, 60 / 2400), hs = v.map((h) => Math.max(34, h * k)), S = hs.reduce((a, b) => a + b, 0), H = S + 44, y = [H - 18, ...hs.map(((a) => (h: number) => (a -= h))(H - 18))], zs = [0, ...v.map(((a) => (h: number) => (a += h))(0))];
  return <><div className="draw30" style={{ blockSize: H }}><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="חתך המפלסים"><path className="gnd" d={`M60 ${y[0]}H232`} /><path className="stl" d={`M100 ${y[0]}V${y[v.length]}M190 ${y[0]}V${y[v.length]}`} />{y.slice(1).map((q, i) => <path key={i} className="bm" d={`M94 ${q}H196`} />)}{y.map((q, i) => <text key={i} x="206" y={q + 4} direction="ltr">{`+${(zs[i]! / 1000).toFixed(2)}`}</text>)}<path className="dim" d={`M42 ${y[0]}V${y[v.length]}${y.map((q) => `M37 ${q}h10`).join('')}`} /></svg>
    {v.map((h, i) => <Tag key={i} v={h} name={`גובה קומה ${i + 1}`} x={(42 / W) * 100} y={(y[i]! + y[i + 1]!) / 2} min={o.gen === 'rack' ? 700 : 2000} max={9000} put={(n) => A.setParam(o.id, 'levels', v.map((q, m) => (m === i ? n : q)))} />)}</div>
    <div className="row2"><Btn onClick={() => A.setParam(o.id, 'levels', [...v, v[v.length - 1]!])}>מפלס נוסף</Btn><Btn disabled={v.length < 2} onClick={() => A.setParam(o.id, 'levels', v.slice(0, -1))}>הסרת המפלס העליון</Btn></div><Chain o={o} k="levels" name="גובהי הקומות" v={v} />
    <p className="note">מפלס חדש מקבל את מה שסומן במפלס שמתחתיו. אפשר לשנות אותו אחר כך.</p></>;
}

// ───────── מה הלחיצה הבאה שמה ─────────
const useBrush = (u: Marking) => { const b = u.free.brush ?? newBrush(); return [b, <K extends keyof Brush>(k: K, d: Partial<Brush[K]>) => setUi({ mark: { ...u, free: { ...u.free, brush: { ...b, [k]: { ...b[k], ...d } } } } })] as const; };
const I = ['IPE', 'HEA', 'HEB', 'RHS', 'SHS'] as const;
const hb = (p: Profile) => { const u = p.outline.outer.map((q) => q.u), v = p.outline.outer.map((q) => q.v); return { b: Math.max(...u) - Math.min(...u), h: Math.max(...v) - Math.min(...v) }; };
function ColTop({ o, u }: { o: StructObj; u: Marking }) {
  const [b, set] = useBrush(u), P = par(o), c: Col = b.col, v = (P.levels as number[] | undefined) ?? [Number(P.height)], ids = useMemo(() => levelKeys(o), [o]), lo = c.base === undefined ? 0 : ids.indexOf(c.base) + 1, hi = c.top === undefined ? v.length : ids.indexOf(c.top) + 1, name = c.p ?? String(P.column), q = tryProfile(name), turnable = !!q && Math.abs(hb(q).h - hb(q).b) > 1 || /^(HE|IPE)/.test(name);
  const zs = [0, ...v.map(((a) => (h: number) => (a += h))(0))], H = Math.min(190, 30 * v.length + 24), d = (H - 24) / v.length, Y = (i: number) => H - 12 - i * d, m = (i: number) => (i ? `+${(zs[i]! / 1000).toFixed(2)}` : 'קרקע');
  const ends = (label: string, at: number, l: number[], put: (i: number) => void) => <div className="end31"><span>{label}</span>{l.length > 4 ? <select aria-label={label} value={at} onChange={(e) => put(Number(e.target.value))}>{l.map((i) => <option key={i} value={i}>{m(i)}</option>)}</select> : <Seg label={label} value={String(at)} options={l.map((i) => ({ v: String(i), label: m(i) }))} onChange={(x) => put(Number(x))} />}</div>;
  return <Section title="העמוד הבא"><ProfilePick label="פרופיל" value={name} families={[...I, 'CHS'] as never} onChange={(x) => set('col', { p: x === P.column ? undefined : x })} />
    {v.length > 1 && <div className="rng30"><svg viewBox={`0 0 90 ${H}`} style={{ blockSize: H }} aria-hidden>{zs.map((_, i) => <path key={i} className={i ? 'ax' : 'gnd'} d={`M6 ${Y(i)}H84`} />)}<path className="colm" d={`M45 ${Y(lo)}V${Y(hi) - (c.ext ? 9 : 0)}`} /></svg><div>{ends('נגמר במפלס', hi, zs.map((_, i) => i).filter((i) => i > lo), (i) => set('col', { top: i === v.length ? undefined : ids[i - 1] }))}{ends('מתחיל במפלס', lo, zs.map((_, i) => i).filter((i) => i < hi), (i) => set('col', { base: i ? ids[i - 1] : undefined }))}</div></div>}
    <Num label="המשך מעל המפלס" value={c.ext ?? 0} min={0} max={6000} step={50} onChange={(x) => set('col', { ext: x ? x : undefined })} />{turnable && <Check label="לסובב את העמוד ב-90°" value={!!c.turn} onChange={(x) => set('col', { turn: x ? true : undefined })} />}</Section>;
}
function MainTop({ o, u }: { o: StructObj; u: Marking }) {
  const [b, set] = useBrush(u), P = par(o), any = P.beamX === P.beamY ? String(P.beamX) : '';
  return <Section title="הקורה הבאה">{b.main.p || any ? <ProfilePick label="פרופיל" value={b.main.p ?? any} families={[...I, 'UPN', 'UPE'] as never} onChange={(x) => set('main', { p: x === any ? undefined : x })} /> : <><ProfilePick label="לרוחב, בין A ל-B" value={String(P.beamX)} families={[...I, 'UPN', 'UPE'] as never} onChange={(x) => A.setParam(o.id, 'beamX', x)} /><ProfilePick label="לאורך, בין 1 ל-2" value={String(P.beamY)} families={[...I, 'UPN', 'UPE'] as never} onChange={(x) => A.setParam(o.id, 'beamY', x)} /></>}
    <Check label="פרופיל מיוחד לקורות שאסמן עכשיו" value={!!b.main.p} onChange={(x) => set('main', { p: x ? String(P.beamX) : undefined })} /><p className="note">פני הקורה העליונים בגובה המפלס.</p></Section>;
}
function InfillTop({ o, u }: { o: StructObj; u: Marking }) {
  const [b, set] = useBrush(u), P = par(o), c: Cell = b.infill, name = c.p ?? String(P.joist), drop = Number(P.joistDrop ?? 0), step = c.step ?? Number(P.joistStep), mp = tryProfile(String(c.dir === 'X' ? P.beamY : P.beamX)), jp = tryProfile(name), main = mp && { dims: mp.dims, ...hb(mp) }, jo = jp && hb(jp), dir = c.none ? 'none' : c.dir ?? 'Y', z0 = (P.levels as number[] | undefined)?.[0] ?? Number(P.height ?? 0), k = main ? 74 / Math.max(main.h, (jo?.h ?? 0) + drop) : 1;
  const way = (v: 'Y' | 'X' | 'none', label: string, d: string) => <button type="button" key={v} aria-pressed={dir === v} onClick={() => set('infill', v === 'none' ? { none: true, dir: undefined } : { none: undefined, dir: v === 'Y' ? undefined : v })}><svg viewBox="0 0 48 40" aria-hidden><path className="s" d="M4 4h40v32H4z" /><path className="h" d={d} /></svg><span>{label}</span></button>;
  return <Section title="קורות המשנה הבאות"><div className="ways30" role="group" aria-label="כיוון קורות המשנה">{way('Y', 'לאורך', 'M14 4v32M24 4v32M34 4v32')}{way('X', 'לרוחב', 'M4 12h40M4 20h40M4 28h40')}{way('none', 'בלי', '')}</div>
    {!c.none && <><ProfilePick label="פרופיל" value={name} families={['IPE', 'HEA', 'HEB', 'UPN', 'UPE', 'RHS'] as never} onChange={(x) => set('infill', { p: x === P.joist ? undefined : x })} /><Num label="מרווח, לכל היותר" unit="מ׳" scale={1000} step={0.1} min={300} max={6000} value={step} onChange={(x) => x && set('infill', { step: x === P.joistStep ? undefined : x })} />
      {main && jo && <div className="draw30" style={{ blockSize: 118 }}><svg viewBox="0 0 276 118" role="img" aria-label="קורת המשנה מול הקורה הראשית"><path className="lvl" d="M10 24H266" />{[46, 230].map((x) => <path key={x} className="stl2" d={sect(x, 24, main.b * k, main.h * k, Number(main.dims.tw ?? main.dims.t ?? 8) * k, Number(main.dims.tf ?? main.dims.t ?? 10) * k)} />)}{drop > 0 && <rect className="slab" x={46 + main.b * k / 2} y="24" width={184 - main.b * k} height={drop * k} />}<rect className="jst" x="56" y={24 + drop * k} width="164" height={jo.h * k} /><path className="jst" d={`M56 ${24 + drop * k + 4}H220M56 ${24 + (drop + jo.h) * k - 4}H220`} /><text x="138" y="16" textAnchor="middle">{drop ? 'מקום לרצפה' : 'באותו מפלס'}</text></svg></div>}
      {main && jo && <div className="lev30"><b /><span>פנים עליונים</span><span>ציר</span><span>תחתית</span>{([['ראשית', main.h, 0], ['משנה', jo.h, drop]] as const).map(([t, h, d]) => <Fragment key={t}><b>{t}</b>{[-d, -d - h / 2, -d - h].map((z, i) => <bdi dir="ltr" key={i}>+{((z0 + z) / 1000).toFixed(3)}</bdi>)}</Fragment>)}</div>}
      <div className="ways30 two" role="group" aria-label="גובה קורות המשנה">{([[0, 'פנים באותו מפלס', 'M6 12h36v12H6z'], [80, 'נמוכות, מקום לרצפה', 'M6 20h36v12H6z']] as const).map(([v, t, d]) => <button type="button" key={v} aria-pressed={v ? drop > 0 : drop === 0} onClick={() => (v ? drop > 0 : drop === 0) || A.setParam(o.id, 'joistDrop', v)}><svg viewBox="0 0 48 44" aria-hidden><path className="h" d="M1 12h8M5 12v24M1 36h8M39 12h8M43 12v24M39 36h8" /><path className="s" d={d} /></svg><span>{t}</span></button>)}</div>
      <Num label="ירידה מפני הקורה הראשית" value={drop} min={0} max={400} step={10} hint="המפלס הוא הפנים העליונים, ונשמר גם כשמחליפים פרופיל. סבכה או פח על הקורות: 0" onChange={(x) => x !== undefined && A.setParam(o.id, 'joistDrop', x)} /></>}</Section>;
}
const sect = (x: number, y: number, b: number, h: number, tw: number, tf: number) => `M${x - b / 2} ${y}h${b}v${Math.max(2, tf)}H${x + tw / 2}V${y + h - Math.max(2, tf)}H${x + b / 2}v${Math.max(2, tf)}h${-b}v${-Math.max(2, tf)}H${x - tw / 2}V${y + Math.max(2, tf)}H${x - b / 2}z`;
function DeckTop({ o }: { o: StructObj }) {
  const p = useStore((s) => s.p), f = floorBasis(p.basis), pl = planOf(o), ids = levelKeys(o), zs = ((par(o).levels as number[] | undefined) ?? [Number(par(o).height)]).map(((a) => (h: number) => (a += h))(0)); if (!pl) return null;
  return <Section title="עומסים על הרצפה">{ids.map((id, i) => ({ id, i })).reverse().map(({ id, i }) => { const l = pl.loads[id], put = (d: { g?: number; q?: number }) => A.applyObject20(o, setLoad(o, id, { ...l, ...d }), `load-${o.id}-${id}-${Object.keys(d).join()}`), n = Object.keys(pl.deck).filter((x) => x.startsWith(`${id}:`)).length; return <div className="load30" key={id} data-off={!n || undefined}><b dir="ltr">+{(zs[i]! / 1000).toFixed(2)}</b><Num label="קבוע" unit="kN/m²" step={0.1} min={0} max={50} value={l?.g ?? f.g} onChange={(g) => g !== undefined && put({ g })} /><Num label="שימושי" unit="kN/m²" step={0.5} min={0} max={50} value={l?.q ?? f.q} onChange={(q) => q !== undefined && put({ q })} />{l && <button type="button" className="lnk" onClick={() => A.applyObject20(o, setLoad(o, id, null))}>לפי ההגדרות ההנדסיות</button>}</div>; })}
    <p className="note">קבוע: משקל הרצפה והריצוף, בלי הקורות. העומס עובר לקורות המשנה לפי הרוחב שכל אחת נושאת.</p></Section>;
}

// ───────── חיבורים ─────────
function JointsStage({ u, g }: { u: Marking | null; g: Stage }) {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), groups = useMemo(() => { const a = new Map<string, JointState[]>(); for (const j of m.joints.values()) { const k = [j.family, j.type?.key ?? '', j.site.sec.profile, j.site.main?.profile ?? ''].join('|'), l = a.get(k); if (l) l.push(j); else a.set(k, [j]); } return [...a.values()].sort((x, y) => y.length - x.length); }, [m]), fams = [...new Set(groups.map((l) => l[0]!.family))], [all, setAll] = useState(false), shown = all ? groups : groups.slice(0, 12);
  return <>{g.tools.length > 0 && u && <Section title="מי ממשיך בצומת"><p className="who30"><svg viewBox="0 0 64 44" aria-hidden><path className="h" d="M26 2v40M38 2v40" /><path className="s" d="M38 14h24M38 30h24M26 14H2M26 30H2" /></svg><span>בלי סימון, <b>העמוד ממשיך</b> והקורה מתחברת לצדו.</span></p><p className="who30"><svg viewBox="0 0 64 44" aria-hidden><path className="h" d="M2 6h60M2 20h60" /><path className="s" d="M26 42V24M38 42V24M20 24h24" /></svg><span>לחיצה על קורה ליד עמוד: <b>הקורה ממשיכה</b> ויושבת על ראש העמוד. חיבור כזה אינו מעביר מומנט, ולכן צריך חיזוקי קיר.</span></p><MarkBody u={u} tools={g.tools} /></Section>}
    <Section title={`צורת החיבור, ${groups.length} סוגים`}>{groups.length === 0 ? <p className="note">החיבורים נוצרים לבד בכל מקום ששני אלמנטים נפגשים.</p> : <><p className="note">לחיצה על חיבור פותחת אותו, עם חלופות בתמונות. הבחירה יכולה לחול על כל הזהים.</p>
      {fams.map((f) => { const l = shown.filter((x) => x[0]!.family === f); return l.length ? <Fragment key={f}><h3 className="fam30">{FAMILY_NAME[f]}</h3><div className="cards30">{l.map((x) => <Card key={x[0]!.id} p={p} l={x} />)}</div></Fragment> : null; })}{groups.length > shown.length && <Btn onClick={() => setAll(true)}>עוד {groups.length - shown.length} סוגים</Btn>}</>}</Section></>;
}
function Card({ p, l }: { p: Project; l: JointState[] }) {
  const bad = l.find((j) => j.error || j.problems.length || j.report?.status === 'fail'), j = bad ?? l[0]!, local = useMemo(() => aroundJoint({ ...p, forces: null }, j), [j.site.sec.profile, j.site.main?.profile, j.id, p.settings, p.details]);
  return <button type="button" data-bad={!!bad || undefined} onClick={() => openJoint(j.id)}><DetailPic local={local} id={j.id} choice={A.current(j.id)} alt={j.type?.name ?? 'ללא מחבר'} /><b>{j.type?.name ?? 'ללא מחבר'}</b><small><bdi dir="ltr">{j.site.sec.profile}{j.site.main ? ` / ${j.site.main.profile}` : ''}</bdi></small><em>{l.length}</em></button>;
}
