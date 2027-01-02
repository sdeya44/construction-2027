import { useEffect, useMemo, useRef, useState } from 'react';
import { memberStates } from '../../checks/sizing';
import { ROLE_NAME } from '../../connect/engine';
import type { Member } from '../../model/types';
import { BANDS, lineOf, memberBand, OPEN, peakOf, RESULTS, type Band, type Result } from '../results';
import { goto, resultOn, select, setUi, useStore, viewApi } from '../store';
import { fmt, he, mtr, pct } from '../ui/text';

type K = Exclude<Result, 'util'>;
/** סרגל התוצאות מתחת למודל: מה מוצג, המקרא, והמהלכים של האלמנט שנבחר */
export function ResultDock() {
  const s = useStore((x) => x), { ui, m, p } = s, r = resultOn(s), ws = ui.ws === 'analysis' || ui.ws === 'check', has = ws && !ui.jointId && !ui.lib && m.forcesValid && !!p.forces;
  const count = useMemo(() => { const c = new Map<string, string[]>(); if (has) for (const e of m.elems) { const b = memberBand(memberStates(p, m), m, { id: e.id, role: e.role }); if (b) c.set(b.k, [...(c.get(b.k) ?? []), e.id]); } return c; }, [m, p, has]), lost = useMemo(() => (has ? [...m.joints.values()].filter((j) => j.report?.status === 'fail').length : 0), [m, has]);
  if (!has) return null;
  const k = r?.k ?? 'off', now = RESULTS.find((x) => x.k === k), one = ui.sel.length === 1 ? m.byId.get(ui.sel[0]!) : undefined, set = (q: Partial<NonNullable<typeof ui.result>>) => setUi({ result: { k, combo: r?.combo ?? null, ...q } });
  const combos = (p.forces!.report?.combos ?? []).filter((c) => c.ok && !c.only && p.forces!.members && Object.values(p.forces!.members)[0]?.f[c.id]);
  return <><Labels unit={now?.unit ?? ''} /><section className="rdock" aria-label="תוצאות על המודל">
    {one?.role && p.forces!.members?.[one.id] && <MemberLines x={one} combo={r?.combo ?? null} />}
    <div className="rbar"><div className="seg" role="group" aria-label="תצוגת תוצאות">{[...RESULTS, { k: 'off' as const, name: 'מודל', hint: 'המודל בלי תוצאות' }].map((x) => <button type="button" key={x.k} aria-pressed={k === x.k} title={x.hint} onClick={() => set({ k: x.k })}>{x.name}</button>)}</div>
      {k === 'util' ? <ul className="rkey" aria-label="מקרא ניצול">{[...BANDS, OPEN].map((b) => <Key key={b.k} b={b} ids={count.get(b.k) ?? []} />)}{lost > 0 && <li><button type="button" title="מחברים שלא עומדים. לרשימת הבעיות" onClick={() => goto('check')}><i className="jt" aria-hidden /><span>מחברים</span><b>{lost}</b></button></li>}</ul>
        : k !== 'off' && <label className="rcombo"><span>צירוף</span><select value={r?.combo ?? ''} onChange={(e) => set({ combo: e.target.value || null })}><option value="">מעטפת כל צירופי ההרס</option>{combos.map((c) => <option key={c.id} value={c.id}>{c.id}: {c.text}</option>)}</select><em>{now?.hint}</em></label>}
    </div>
  </section></>;
}
const Key = ({ b, ids }: { b: Band; ids: string[] }) => <li><button type="button" disabled={!ids.length} title={ids.length ? `סימון ${ids.length} אלמנטים` : 'אין אלמנטים בתחום הזה'} onClick={() => select(ids)}><i style={{ background: b.color }} aria-hidden /><span>{b.name}</span><b>{ids.length}</b></button></li>;

/** ערכי הקיצון ליד המהלך. המיקום מתעדכן עם המצלמה, בלי רינדור מחדש */
function Labels({ unit }: { unit: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { viewApi.labels27 = (l) => { const e = box.current; if (!e) return; while (e.children.length < l.length) e.append(document.createElement('span')); [...e.children].forEach((c, i) => { const h = c as HTMLElement, q = l[i]; h.hidden = !q || q.z > 1; if (q) { const t = `${q.t} ${unit}`; if (h.textContent !== t) h.textContent = t; h.style.transform = `translate(${q.x}px, ${q.y}px) translate(-50%, -130%)`; } }); }; return () => { delete viewApi.labels27; }; }, [unit]);
  return <div className="rlabels" dir="ltr" aria-hidden ref={box} />;
}

const LINES: { k: K; name: string; unit: string }[] = [{ k: 'M', name: 'מומנט', unit: 'kNm' }, { k: 'V', name: 'גזירה', unit: 'kN' }, { k: 'N', name: 'כוח צירי', unit: 'kN' }];
function MemberLines({ x, combo }: { x: Member; combo: string | null }) {
  const m = useStore((s) => s.m), p = useStore((s) => s.p), f = p.forces!, [at, setAt] = useState<number | null>(null), r = m.memberReports.get(x.id), st = memberStates(p, m).get(x.id), lines = useMemo(() => LINES.map((q) => ({ ...q, line: lineOf(f, x.id, q.k, combo) })), [f, x.id, combo]);
  return <div className="rline">
    <div className="rwho"><b>{ROLE_NAME[x.role!]} <bdi dir="ltr">{x.profile}</bdi></b><span>{combo ? <>צירוף <bdi dir="ltr">{combo}</bdi></> : 'מעטפת צירופי ההרס'}</span>
      {r && st && <><div className={`rbig ${st.state === 'fail' ? 'bad' : ''}`}>{st.state === 'open' ? 'בלי מסקנה' : pct(st.util)}</div>{st.why !== r.rows[0]?.name && <span>{st.why}</span>}<ol>{r.rows.slice(0, 3).map((w, i) => <li key={i}><span>{w.name}</span><b>{pct(w.util)}</b></li>)}</ol></>}</div>
    {lines.map((q) => q.line && <Chart key={q.k} {...q} line={q.line} at={at} onAt={setAt} />)}
  </div>;
}
const W = 300, H = 96;
function Chart({ name, unit, line, at, onAt }: { name: string; unit: string; line: NonNullable<ReturnType<typeof lineOf>>; at: number | null; onAt: (x: number | null) => void }) {
  const L = line.x[line.x.length - 1]! || 1, top = Math.max(0, ...line.hi), low = Math.min(0, ...line.lo), h = Math.max(1e-6, top - low), X = (v: number) => (v / L) * W, Y = (v: number) => 6 + ((top - v) / h) * (H - 12), peak = peakOf(line);
  const d = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${X(line.x[i]!).toFixed(1)} ${Y(v).toFixed(1)}`).join(''), area = `${d(line.hi)}${[...line.lo].reverse().map((v, i) => `L${X(line.x[line.x.length - 1 - i]!).toFixed(1)} ${Y(v).toFixed(1)}`).join('')}Z`, flat = line.hi.every((v, i) => Math.abs(v - line.lo[i]!) < 1e-9), zero = `M0 ${Y(0)}${d(line.hi).replace(/^M/, 'L')}L${W} ${Y(0)}Z`;
  const i = at === null ? null : line.x.reduce((b, v, n) => (Math.abs(v - at * L) < Math.abs(line.x[b]! - at * L) ? n : b), 0), n1 = (v: number) => he(v, Math.abs(v) < 10 ? 1 : 0);
  return <figure className="rchart"><figcaption><b>{name}</b><span dir="ltr">{i === null ? `${n1(peak.v)} ${unit}` : flat ? `${n1(line.hi[i]!)} ${unit}` : `${n1(line.lo[i]!)} … ${n1(line.hi[i]!)} ${unit}`}</span><small>{i === null ? <bdi dir="ltr">{peak.by}</bdi> : `${mtr(line.x[i]!)} מ׳`}</small></figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${name} לאורך האלמנט, מרבי ${fmt(Math.round(peak.v * 10) / 10)} ${unit}`} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); onAt(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width))); }} onPointerLeave={() => onAt(null)}>
      <path className="fill" d={flat ? zero : area} /><path className="ln" d={d(line.hi)} />{!flat && <path className="ln" d={d(line.lo)} />}<path className="ax" d={`M0 ${Y(0)}H${W}`} />{i !== null && <path className="cur" d={`M${X(line.x[i]!)} 0V${H}`} />}
    </svg></figure>;
}
