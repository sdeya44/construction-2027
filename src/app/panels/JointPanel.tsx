import { useMemo, useState } from 'react';
import type { JointState } from '../../connect/engine';
import { BOLT_SIZES, type PlateRef } from '../../connect/builder';
import { FAMILY_NAME, typesFor } from '../../connect/registry';
import type { Family, PlateEdit } from '../../model/types';
import type { StrengthReport } from '../../checks/report';
import * as A from '../actions';
import { commit, openJoint, setUi, useStore } from '../store';
import { Btn, Check, Num, ProfilePick, Section, Select, Status } from '../ui/kit';
import { fmt, he } from '../ui/text';

const stateOf = (j: JointState) => (j.problems.length || j.report?.status === 'fail' ? 'bad' : j.from === 'none' || !j.type ? 'none' : j.report?.status === 'partial' ? 'ok' : 'warn') as 'ok' | 'warn' | 'bad' | 'none';

export function JointPanel() {
  const ui = useStore((s) => s.ui), m = useStore((s) => s.m), j = ui.jointId ? m.joints.get(ui.jointId) : undefined;
  return j ? <Studio j={j} key={j.id} /> : <JointList />;
}

function JointList() {
  const m = useStore((s) => s.m), p = useStore((s) => s.p), ui = useStore((s) => s.ui);
  const groups = useMemo(() => { const g = new Map<Family, Map<string, JointState[]>>(); for (const j of m.joints.values()) { const a = g.get(j.family) ?? new Map<string, JointState[]>(); g.set(j.family, a); const k = `${j.type?.name ?? 'ללא מחבר'}|${j.site.sec.profile}|${j.site.main?.profile ?? ''}`; const l = a.get(k); if (l) l.push(j); else a.set(k, [j]); } return g; }, [m]);
  const all = [...m.joints.values()], bad = all.filter((j) => stateOf(j) === 'bad').length, noLoad = all.filter((j) => j.type?.check && !j.report).length;
  return <>
    <header className="ph"><h2>מחברים</h2><p>{all.length ? `${he(all.length)} צמתים זוהו לפי הגאומטריה` : 'אין צמתים. מוסיפים מבנה או מציירים אלמנטים שנפגשים.'}</p></header>
    <div className="stats"><span><Status s="ok" />{all.filter((j) => stateOf(j) === 'ok').length} חושבו</span><span><Status s="warn" />{noLoad} ללא כוחות</span><span><Status s="bad" />{bad} עם בעיה</span></div>
    <Check label="לחבר אוטומטית כל צומת" value={p.autoConnect} onChange={(v) => commit((q) => ({ ...q, autoConnect: v }))} hint="התוכנה בוחרת מחבר לפי סוג המפגש, הפרופילים והזווית" />
    {[...groups].map(([f, g]) => { const rule = p.rules[f], n = [...g.values()].reduce((a, l) => a + l.length, 0); return <Section key={f} title={`${FAMILY_NAME[f]} (${n})`} open={groups.size < 5} extra={<button type="button" className="lnk" aria-pressed={ui.family === f} onClick={() => setUi({ family: ui.family === f ? null : f })}>{ui.family === f ? 'הצגת הכול' : 'סימון במודל'}</button>}>
      <Select label="כלל לכל המשפחה" value={rule?.type ?? 'auto'} options={[{ v: 'auto', label: 'אוטומטי' }, ...typesFor(f).map((t) => ({ v: t.key, label: t.name })), { v: 'none', label: 'ללא מחבר' }]} onChange={(v) => A.setRule(f, v === 'auto' ? null : { type: v })} />
      <ul className="list">{[...g].map(([k, l]) => { const j = l.find((x) => stateOf(x) === 'bad') ?? l[0]!, [name, a, b] = k.split('|'); return <li key={k}><button type="button" onClick={() => openJoint(j.id)}><Status s={stateOf(j)} /><b>{name}</b><small><span dir="ltr">{a}{b ? ` / ${b}` : ''}</span></small><em>{l.length}</em></button></li>; })}</ul>
    </Section>; })}
    <Library />
  </>;
}
function Library() {
  const p = useStore((s) => s.p); if (!p.library.length) return null;
  return <Section title={`ספריית המחברים (${p.library.length})`} open={false}><ul className="list">{p.library.map((x) => <li key={x.id} className="with-x"><span><b>{x.name}</b><small>{FAMILY_NAME[x.family]}</small></span><button type="button" className="x" aria-label={`מחיקת ${x.name}`} onClick={() => A.deleteLibrary(x.id)}>✕</button></li>)}</ul></Section>;
}

function Studio({ j }: { j: JointState }) {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), s = j.site, own = p.joints[j.id], types = typesFor(j.family), sim = useMemo(() => A.similar(j.id), [m, j.id]), [name, setName] = useState<string | null>(null), loads = p.loads[j.id] ?? {}, conn = m.connById.get(j.id);
  const def = useMemo(() => { try { return j.type?.defaults(s) ?? {}; } catch { return {}; } }, [j]);
  const lib = p.library.filter((x) => x.family === j.family), idx = sim.length ? [j.id, ...sim].sort() : [], next = idx.length ? idx[(idx.indexOf(j.id) + 1) % idx.length]! : null;
  return <>
    <header className="ph back"><button type="button" onClick={() => setUi({ jointId: null })}>כל המחברים</button><h2>{FAMILY_NAME[j.family]}</h2><p><span dir="ltr">{s.sec.profile}{s.main ? ` → ${s.main.profile}` : ''}</span>{next && <>. עוד {sim.length} זהים, <button type="button" className="lnk" onClick={() => openJoint(next)}>לצומת הבא</button></>}</p></header>
    {j.problems.length > 0 && <div className="alert bad" role="alert"><b>הפרט אינו תקין</b>{j.problems.slice(0, 5).map((t) => <p key={t}>{t}</p>)}</div>}
    {j.report?.status === 'fail' && <div className="alert bad"><b>הפרט אינו עומד בכוחות: {j.report.governing}{Number.isFinite(j.report.maxUtil) ? `, ${Math.round(j.report.maxUtil * 100)}%` : ''}</b><Btn small kind="main" onClick={() => A.autoStrengthen(j.id)}>חיזוק אוטומטי</Btn></div>}
    <Section title="סוג המחבר" extra={<span className="tag">{{ joint: 'נקבע לצומת הזה', rule: 'לפי כלל המשפחה', auto: 'נבחר אוטומטית', none: 'ללא מחבר' }[j.from]}</span>}>
      <div className="types">{types.map((t) => { const why = t.fits(s), on = j.type?.key === t.key; return <button type="button" key={t.key} aria-pressed={on} disabled={!!why} title={why ?? t.desc} onClick={() => !on && A.setJoint([j.id], { type: t.key })}><TypeIcon k={t.key} /><b>{t.name}</b><small>{why ?? t.desc}</small></button>; })}</div>
      <div className="chips">{own && <Btn small onClick={() => A.setJoint([j.id], null)}>חזרה לאוטומטי</Btn>}{j.from !== 'none' && <Btn small kind="ghost" onClick={() => A.setJoint([j.id], { type: 'none' })}>ללא מחבר בצומת</Btn>}</div>
      {lib.length > 0 && <Select label="מהספרייה" value="" options={[{ v: '', label: 'בחירה…' }, ...lib.map((x) => ({ v: x.id, label: x.name }))]} onChange={(v) => { const x = lib.find((q) => q.id === v); if (x) A.setJoint([j.id], { type: x.type, ...(x.params ? { params: x.params } : {}), ...(x.edits ? { edits: x.edits } : {}) }); }} />}
    </Section>
    {j.type && <Section title="מידות">
      {j.tuned && <p className="note">התוכנה שינתה {Object.keys(j.tuned).map((k) => j.type!.params.find((d) => d.key === k)?.label ?? k).join(', ')} כדי למנוע התנגשות.</p>}
      {j.type.params.map((d) => { const v = j.params[d.key], ch = own?.params?.[d.key] !== undefined && own.params[d.key] !== def[d.key], c = { changed: ch, onReset: () => A.setJointParam(j.id, d.key, undefined), ...(d.hint ? { hint: d.hint } : {}) }, put = (x: number | string | boolean) => A.setJointParam(j.id, d.key, x);
        if (d.kind === 'bool') return <Check key={d.key} label={d.label} value={v === true} onChange={put} {...(d.hint ? { hint: d.hint } : {})} />;
        if (d.kind === 'bolt') return <Select key={d.key} label={d.label} value={String(v)} options={BOLT_SIZES.map((b) => ({ v: String(b), label: `M${b}` }))} onChange={(x) => put(Number(x))} {...c} />;
        if (d.kind === 'profile') return <ProfilePick key={d.key} label={d.label} value={String(v)} onChange={put} {...(d.profiles ? { only: d.profiles } : {})} {...c} />;
        return <Num key={d.key} label={d.label} unit={d.kind === 'int' ? '' : 'מ״מ'} value={v as number} step={d.step ?? 1} {...(d.min !== undefined ? { min: d.min } : {})} {...(d.max !== undefined ? { max: d.max } : {})} onChange={(x) => x !== undefined && put(d.kind === 'int' ? Math.round(x) : x)} {...c} />; })}
      {j.notes.map((n) => <p className="note" key={n}>{n}</p>)}
    </Section>}
    {j.plates.length > 0 && <Plates j={j} edits={own?.edits ?? {}} />}
    {j.type?.check && <Section title="כוחות ובדיקת חוזק">
      <div className="loads">{([['V', 'גזירה V', 'kN'], ['T', j.family === 'base' ? 'עקירה T' : 'מתיחה T', 'kN'], ['C', 'לחיצה C', 'kN'], ['M', 'מומנט M', 'kNm']] as const).map(([k, l, u]) => <Num key={k} label={l} unit={u} min={0} max={100000} step={5} optional value={loads[k]} onChange={(v) => A.setLoads(j.id, k, v)} />)}</div>
      {!j.report ? <p className="note">בלי כוחות תכן נבדקת הגאומטריה בלבד. כוח שאינו פועל מזינים כ-0.</p> : <Report r={j.report} />}
      <div className="chips"><Btn small disabled={!Object.keys(loads).length} onClick={() => A.autoStrengthen(j.id)}>התאמת הפרט לכוחות</Btn>{sim.length > 0 && Object.keys(loads).length > 0 && <Btn small onClick={() => A.copyLoads(j.id, sim)}>אותם כוחות ל-{sim.length} הזהים</Btn>}</div>
    </Section>}
    <Section title="החלה ושמירה">
      <div className="col">{sim.length > 0 && <Btn kind="main" disabled={!j.type} onClick={() => A.applySimilar(j.id)}>החלה על {sim.length} הצמתים הזהים</Btn>}<Btn disabled={!j.type} onClick={() => A.applyRule(j.id)}>קביעה ככלל לכל {FAMILY_NAME[j.family]}</Btn>
        {name === null ? <Btn disabled={!j.type} onClick={() => setName(`${j.type!.name} ${s.sec.profile}`)}>שמירה בספרייה</Btn> : <form className="inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { A.saveLibrary(j.id, name.trim()); setName(null); } }}><input className="txt" autoFocus aria-label="שם המחבר בספרייה" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn main small">שמירה</button></form>}</div>
      {conn && <p className="note">{conn.bolts.length ? `${conn.bolts.length} ברגים (${[...new Set(conn.bolts.map((b) => `M${b.d}x${b.length}`))].join(', ')}). ` : ''}{conn.welds.length ? `${(conn.welds.reduce((a, w) => a + w.length, 0) / 1000).toFixed(2)} מ' ריתוך.` : ''}</p>}
    </Section>
  </>;
}

export function Report({ r }: { r: StrengthReport }) {
  return <div className="rep">
    <div className={`verdict ${r.status}`}><b>{r.status === 'fail' ? 'לא עומד' : r.status === 'none' ? (r.uncovered ? 'אין מסקנת חוזק' : 'חסרים כוחות') : `ניצול מרבי ${Math.round(r.maxUtil * 100)}%`}</b><span>{r.status === 'partial' ? 'במה שנבדק. טרום-תכן, לאשר מול מהנדס.' : r.status === 'none' ? [r.uncovered ? `לא נבדק במחבר הזה: ${r.uncovered.join(', ')}` : '', r.missing.length ? `חסר: ${r.missing.join(', ')}` : ''].filter(Boolean).join('. ') : `קובע: ${r.governing}`}</span></div>
    {r.rows.length > 0 && <table><thead><tr><th>מצב גבול</th><th>Ed</th><th>Rd</th><th>ניצול</th></tr></thead><tbody>{[...r.rows].sort((a, b) => b.util - a.util).map((x) => <tr key={x.name} className={x.util > 1 ? 'bad' : ''} title={`${x.ref}${x.note ? `\n${x.note}` : ''}`}><td>{x.name}<i className="bar" style={{ inlineSize: `${Math.min(100, x.util * 100)}%` }} /></td><td>{x.Ed.toFixed(1)}</td><td>{x.Rd.toFixed(1)}</td><td><b>{Number.isFinite(x.util) ? `${Math.round(x.util * 100)}%` : '∞'}</b></td></tr>)}</tbody></table>}
    {r.rules.some((x) => !x.ok) && <><h4>המלצות פירוט שלא מתקיימות</h4><ul>{r.rules.filter((x) => !x.ok).map((x) => <li key={x.name}>{x.name}: {x.detail}</li>)}</ul></>}
    <details><summary>לא נבדק ({r.open.length})</summary><ul>{r.open.map((x) => <li key={x}>{x}</li>)}</ul></details>
  </div>;
}

/** עריכת פלטות: תוספת מידות, קיטום וקדחים. לחיצה על הפלטה מוסיפה קדח. */
function Plates({ j, edits }: { j: JointState; edits: Record<string, PlateEdit> }) {
  const [k, setK] = useState(j.plates[0]!.key), pl = j.plates.find((x) => x.key === k) ?? j.plates[0]!, e = edits[pl.key] ?? {}, put = (x: Partial<PlateEdit>) => A.setPlateEdit(j.id, pl.key, { ...e, ...x });
  return <Section title="עריכת פלטות" open={Object.keys(edits).length > 0}>
    {j.plates.length > 1 && <Select label="פלטה" value={pl.key} options={j.plates.map((x, i) => ({ v: x.key, label: `${x.desc} ${j.plates.filter((y, n) => y.desc === x.desc && n < i).length + 1}${edits[x.key] ? ' (נערכה)' : ''}` }))} onChange={setK} />}
    <PlateSvg pl={pl} extra={e.holes?.length ?? 0} onAdd={(x, y) => put({ holes: [...(e.holes ?? []), { x, y, d: 18 }] })} />
    <Num label="תוספת לרוחב" value={e.addW ?? 0} min={-400} max={1000} step={5} onChange={(v) => put({ addW: v ?? 0 })} /><Num label="תוספת לגובה" value={e.addH ?? 0} min={-400} max={1000} step={5} onChange={(v) => put({ addH: v ?? 0 })} /><Num label="קיטום פינות" value={e.chamfer ?? 0} min={0} max={200} step={5} onChange={(v) => put({ chamfer: v ?? 0 })} />
    {(e.holes ?? []).map((h, i) => <div className="xyz hole" key={i}><h4>קדח {i + 1}<button type="button" className="x" aria-label={`מחיקת קדח ${i + 1}`} onClick={() => put({ holes: e.holes!.filter((_, n) => n !== i) })}>✕</button></h4>{(['x', 'y', 'd'] as const).map((q) => <Num key={q} label={{ x: 'X', y: 'Y', d: 'קוטר' }[q]} value={Math.round(h[q] * 10) / 10} step={q === 'd' ? 1 : 5} {...(q === 'd' ? { min: 6, max: 200 } : {})} onChange={(v) => v !== undefined && put({ holes: e.holes!.map((z, n) => (n === i ? { ...z, [q]: v } : z)) })} />)}</div>)}
    <p className="note">לחיצה בתוך הציור מוסיפה קדח. מרחקי שפה נבדקים אוטומטית.</p>
  </Section>;
}
function PlateSvg({ pl, extra, onAdd }: { pl: PlateRef; extra: number; onAdd: (x: number, y: number) => void }) {
  const xs = pl.contour.map((q) => q[0]), ys = pl.contour.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.max((x1 - x0) / 250, (y1 - y0) / 150), pad = 24 * k, fs = 11 * k;
  return <svg className="plate" viewBox={`${x0 - pad} ${-y1 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`} role="img" aria-label={`${pl.desc} ${Math.round(x1 - x0)} על ${Math.round(y1 - y0)}, עובי ${pl.t}`} onClick={(e) => { const s = e.currentTarget, q = s.createSVGPoint(); q.x = e.clientX; q.y = e.clientY; const r = q.matrixTransform(s.getScreenCTM()!.inverse()), x = Math.round(r.x / 5) * 5, y = Math.round(-r.y / 5) * 5; if (x > x0 && x < x1 && y > y0 && y < y1) onAdd(x, y); }}>
    <polygon points={pl.contour.map(([x, y]) => `${x},${-y}`).join(' ')} vectorEffect="non-scaling-stroke" />
    {pl.holes.map((h, i) => <circle key={i} cx={h.x} cy={-h.y} r={h.d / 2} className={i < extra ? 'x' : ''} vectorEffect="non-scaling-stroke" />)}
    <text x={(x0 + x1) / 2} y={-y1 - 8 * k} fontSize={fs} textAnchor="middle">{fmt(x1 - x0)}</text><text x={x1 + 6 * k} y={-(y0 + y1) / 2} fontSize={fs} transform={`rotate(-90 ${x1 + 14 * k} ${-(y0 + y1) / 2})`} textAnchor="middle">{fmt(y1 - y0)}</text><text x={(x0 + x1) / 2} y={-y0 + 17 * k} fontSize={fs} textAnchor="middle">t={pl.t}</text>
  </svg>;
}

const ICON: Record<string, string> = {
  base4: 'M20 4V26M28 4V26M8 26H40V31H8ZM14 22V40M34 22V40', baseRibs: 'M20 4V26M28 4V26M8 26H40V31H8ZM20 12L10 26M28 12L38 26M13 31V40M35 31V40', baseIn: 'M16 4V26M32 4V26M12 26H36V31H12ZM21 22V40M27 22V40',
  haunch: 'M6 3V41M14 3V41M14 10H18V36H14M18 10H44M18 20H40L18 36', endplate: 'M6 3V41M14 3V41M14 8H18V34H14M18 12H44M18 28H44M12 16H21M12 24H21', fin: 'M6 3V41M14 3V41M14 14H28V30H14M20 10H44V34H20ZM24 18V18.5M24 26V26.5', shearPlate: 'M6 3V41M14 3V41M14 14H18V28H14M18 10H44M18 32H44M12 18H21M12 24H21', cleats: 'M6 3V41M14 3V41M14 13H20V31H14M20 13H28V31M20 9H44V35H20Z', platePair: 'M4 14H20V30H4M44 14H28V30H44M20 8H23V36H20ZM25 8H28V36H25Z',
  apexPlate: 'M4 20L22 12V30L4 38M44 20L26 12V30L44 38M22 8H24V36H22ZM24 8H26V36H24Z', splicePlate: 'M4 12H22M4 30H22M26 12H44M26 30H44M22 7H24V35H22ZM24 7H26V35H24Z', cover: 'M3 12H23V32H3M45 12H25V32H45M10 17H38V27H10Z', miter: 'M4 24L24 14L44 24M4 36L24 26L44 36M24 14V26', cap: 'M4 8H44M4 20H44M10 20H38V24H10ZM19 24V42M29 24V42M15 17V28M33 17V28',
  gussetBolt: 'M4 40H44M8 40V24L22 12L32 22V40M20 22L40 4M28 30L46 12', gussetTongue: 'M4 40H44M10 40V28L24 16L32 24V40M22 26L42 6M28 32L46 14M22 26L28 32', weld: 'M6 3V41M16 3V41M16 14H44M16 30H44M16 14L20 10M16 30L20 34', cleatPlate: 'M4 34H44M4 42H44M22 34V10H26V34M26 8H38V28H26', cleatAngle: 'M4 34H44M4 42H44M14 34V31H26V10H29V34M29 8H40V28H29', seatBolts: 'M4 28H44M4 40H44M12 8H36M12 24H36V28H12ZM18 20V33M30 20V33', seatWeld: 'M4 28H44M4 40H44M14 8H34V28H14ZM14 28L10 24M34 28L38 24', crossBolt: 'M6 6L42 38M12 2L46 32M42 6L6 38M36 2L2 32M24 21V23',
};
export const TypeIcon = ({ k }: { k: string }) => <svg viewBox="0 0 48 44" aria-hidden><path d={ICON[k] ?? 'M8 8H40V36H8Z'} /></svg>;
