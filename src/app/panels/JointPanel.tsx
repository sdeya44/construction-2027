import {CadIcon} from '../ui/CadIcon';
import { PanelHead } from '../ui/inspector';
import { Stage } from '../ui/Stage';
import { Art21, FAMILY_ART } from '../Menu21';
import {useCuration,isArchived} from '../catalog-curation';
import { useEffect, useMemo, useState } from 'react';
import { jointName, type JointState } from '../../connect/engine';
import { BOLT_SIZES } from '../../connect/builder';
import { casesOf, typeFixity } from '../../connect/forces';
import { partRows } from '../../connect/parts';
import { WhoContinues } from './WhoContinues';
import { FAMILY_NAME, typesFor } from '../../connect/registry';
import { TEMPLATES } from '../../connect/templates';
import { sheetSet } from '../../drawing/set';
import type { ConnChoice, Family } from '../../model/types';
import type { StrengthReport } from '../../checks/report';
import * as A from '../actions';
import { hasForces, onSite, tried, usable } from '../../connect/design';
import { suggestPad, suggestPile } from '../../connect/foot';
import { useShared } from '../library';
import { jointDot } from '../../checks/centre';
import { activeChecks, commit, fabrication, get, openJoint, openConnectionEditor, setUi, shownInput, toast, useStore } from '../store';
import { Btn, Check, Num, ProfilePick, Section, Seg, Select, Status } from '../ui/kit';
import { he, pct } from '../ui/text';
import { openLibrary } from './LibraryView';
import { CompareTab } from './StudioTabs';
import { GeneratorWorkbench } from './GeneratorWorkbench';
import { ConnectorBox, StudioStale } from './ConnectorBox';
import { DimRow, Flex } from './DimCard';
import { isStudio } from '../../connect/studio';
import { ConnectionCenter } from './ConnectionCenter';

const useDots = () => { const on = useStore(activeChecks); return { on, stateOf: (j: JointState) => jointDot(j, on) }; };

export function JointPanel() {
  const ui = useStore((s) => s.ui), m = useStore((s) => s.m), j = ui.jointId ? m.joints.get(ui.jointId) : undefined;
  return j ? <Studio raw={j} key={j.id} /> : <JointList />;
}

function JointList() {
  const [center, setCenter] = useState(false),prefs=useCuration();
  const m = useStore((s) => s.m), p = useStore((s) => s.p), ui = useStore((s) => s.ui), { on, stateOf } = useDots();
  const groups = useMemo(() => { const g = new Map<Family, Map<string, JointState[]>>(); for (const j of m.joints.values()) { const a = g.get(j.family) ?? new Map<string, JointState[]>(); g.set(j.family, a); const k = `${jointName(j) || 'ללא מחבר'}|${j.site.sec.profile}|${j.site.main?.profile ?? ''}`; const l = a.get(k); if (l) l.push(j); else a.set(k, [j]); } return g; }, [m]);
  const all = [...m.joints.values()], bad = all.filter((j) => stateOf(j) === 'bad').length;
  return <>
    <PanelHead icon="joint" title="מחברים" sub={all.length ? `${he(all.length)} צמתים זוהו לפי הגאומטריה` : 'אין צמתים. מוסיפים מבנה או מציירים אלמנטים שנפגשים.'} />
    {(on.size > 0 || bad > 0) && <div className="jsum28"><div aria-hidden>{(['ok', 'warn', 'none', 'bad'] as const).map((k) => { const n = all.filter((j) => stateOf(j) === k).length; return n > 0 && <i key={k} style={{ flexGrow: n, background: { ok: 'var(--v-ok)', warn: '#e2912b', none: 'var(--line2)', bad: 'var(--v-bad)' }[k] }} />; })}</div><div className="stats">{on.has('connections') && <><span><Status s="ok" />{all.filter((j) => stateOf(j) === 'ok').length} עומדים במה שנבדק</span><span><Status s="warn" />{all.filter((j) => stateOf(j) === 'warn').length} בלי מסקנה</span></>}{(on.size > 0 || bad > 0) && <span><Status s="bad" />{bad} עם בעיה</span>}</div></div>}
    <div className="cs-entry cad-project-tools" role="group" aria-label="כלי מחברים">
<button className="cs-entry-main" title="בדיקה והחלה על צמתים במבנה" onClick={()=>setCenter(true)}><CadIcon name="list" size={23}/><b>ניהול מחברים</b></button>
<button title="בחירה, יצירה ופרטי החברה" onClick={()=>openLibrary()}><CadIcon name="library" size={23}/><b>ספריית מחברים</b></button>
<button disabled={!all.length} title="בחר צומת מהרשימה או פתח את הצומת הראשון" onClick={()=>{const first=all[0];if(first)openConnectionEditor(first.id)}}><CadIcon name="drawing" size={23}/><b>מחולל מחברים</b></button>
</div>
    {center && <ConnectionCenter close={() => setCenter(false)} />}
    <StudioStale />
    <Check label="לחבר אוטומטית כל צומת" value={p.autoConnect} onChange={(v) => commit((q) => ({ ...q, autoConnect: v }))} hint="התוכנה בוחרת מחבר לפי סוג המפגש, הפרופילים והזווית" />
    {[...groups].map(([f, g]) => { const rule = p.rules[f], n = [...g.values()].reduce((a, l) => a + l.length, 0); return <Section key={f} className="fam28" title={<><Art21 name={FAMILY_ART[f] ?? 'joint'} /><span className="ft">{FAMILY_NAME[f]}<small>{n} צמתים</small></span></>} open={groups.size < 5} extra={<>{(() => { const l = [...g.values()].flat(), b = l.filter((j) => stateOf(j) === 'bad').length, w = l.filter((j) => stateOf(j) === 'warn').length; return <>{b > 0 && <span className="cnt27 bad" title="עם בעיה">{b}</span>}{w > 0 && <span className="cnt27" title="בלי מסקנה">{w}</span>}</>; })()}<button type="button" className="eye28" aria-pressed={ui.family === f} aria-label={`סימון במודל: ${FAMILY_NAME[f]}`} title={ui.family === f ? 'הצגת הכול' : 'סימון במודל'} onClick={() => setUi({ family: ui.family === f ? null : f })}><CadIcon name="eye" size={17} /></button></>}>
      <Select label="כלל לכל המשפחה" value={rule?.type ?? 'auto'} options={[{ v: 'auto', label: 'אוטומטי' }, ...typesFor(f).filter((t) => (t.key !== 'custom' && !isStudio(t.key)&&!isArchived(prefs,'type:'+t.key)) || rule?.type === t.key).map((t) => ({ v: t.key, label: t.key === 'custom' ? 'פרט מורכב שנקבע ככלל' : t.name })), { v: 'none', label: 'ללא מחבר' }]} onChange={(v) => v !== rule?.type && A.setRule(f, v === 'auto' ? null : { type: v })} />
      <ul className="list">{[...g].map(([k, l]) => { const j = l.find((x) => stateOf(x) === 'bad') ?? l[0]!, [name, a, b] = k.split('|'); return <li key={k}><button type="button" onClick={() => openJoint(j.id)}><Status s={stateOf(j)} /><b>{name}</b><small><span dir="ltr">{a}{b ? ` / ${b}` : ''}</span></small><em>{l.length}</em></button></li>; })}</ul>
    </Section>; })}
  </>;
}
/** הספרייה של המחשב יחד עם מה שנשמר בתוך הפרויקט */
export const useLibrary = () => { const own = useStore((s) => s.p.library), all = useShared(); return useMemo(() => [...own, ...all.filter((x) => !own.some((q) => q.id === x.id))], [own, all]); };
type Tab = 'detail' | 'comps' | 'loads' | 'compare' | 'apply';
let lastTab: Tab = 'detail';
function Studio({ raw }: { raw: JointState }) {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), { j, trial } = useMemo(() => tried(p, m, raw), [p, m, raw]), on = useStore(activeChecks), s = j.site, sim = useMemo(() => A.similar(j.id), [m, j.id]), making = useStore((q) => (q.ui.making?.id === j.id ? q.ui.making : null)), [tab, setTabState] = useState<Tab>(lastTab), setTab = (t: Tab) => { lastTab = t; setTabState(t); if (t !== 'comps') setUi({ put: null }); };
  useEffect(() => { if (!making) return; setTab('comps'); document.querySelector('.side .panel, .panel')?.scrollTo(0, 0); }, [!!making]);
  const busy=useStore(q=>q.busy),[quick,Q]=useState(false);
  const idx = sim.length ? [j.id, ...sim].sort() : [], next = idx.length ? idx[(idx.indexOf(j.id) + 1) % idx.length]! : null;
  return <>
    <header className="ph back"><button type="button" onClick={() => setUi({ jointId: null, partId: null })}>כל המחברים</button><h2>{FAMILY_NAME[j.family]}</h2><p><span dir="ltr">{s.sec.profile}{s.main ? ` → ${s.main.profile}` : ''}</span>{next && <>. עוד {sim.length} זהים, <button type="button" className="lnk" onClick={() => openJoint(next)}>לצומת הבא</button></>}</p></header>
    <Stage self={null} joints={[j]} />
    {making && <Making j={j} sim={sim} before={making.before} />}
    <Verdict j={j} trial={trial} />
    <WhoContinues j={j} />
    <div className="cs-entry"><button className="cs-entry-main" disabled={busy} onClick={()=>openConnectionEditor(j.id)}><b>מחולל מחברים</b><span>עריכה, אילוצים, התאמה חכמה ובדיקה בטיוטה אחת</span></button><button onClick={()=>openLibrary(j.id)}><b>ספריית מחברים</b><span>בחר תבנית אחרת לצומת</span></button><button onClick={()=>setUi({jointId:null,partId:null})}><b>ניהול מחברים</b><span>חזרה לכל הצמתים</span></button></div>
    <Seg label="מידע על המחבר" value={tab==='comps'?'detail':tab} onChange={setTab} options={[{ v: 'detail', label: 'פרט' }, { v: 'loads', label: 'חוזק' }, { v: 'compare', label: 'השוואה' }, { v: 'apply', label: 'החלה' }]} />
    {j.problems.length > 0 && <div className="alert bad" role="alert"><b>הפרט אינו תקין</b>{j.problems.slice(0, 5).map((t) => <p key={t}>{t}</p>)}</div>}
    {j.report?.status === 'fail' && (tab === 'loads' || on.has('connections')) && <div className="alert bad"><b>הפרט אינו עומד בכוחות: {j.report.governing}{Number.isFinite(j.report.maxUtil) ? `, ${pct(j.report.maxUtil)}` : ''}</b><Btn small kind="main" onClick={() => A.autoStrengthen(j.id)}>חיזוק אוטומטי</Btn></div>}
    {tab==='detail'||tab==='comps'?<><Composition j={j} edited={A.current(j.id)}/><details className="cs-compat" open={quick||!!making}><summary onClick={e=>{e.preventDefault();Q(!quick)}}>עריכה ישירה במודל (תאימות)</summary>{(quick||making)&&<><p className="note">השינויים כאן חלים מיד על הצומת. למחבר פרמטרי חדש או לעריכת טיוטה השתמש במחולל.</p><DetailTab j={j}/><GeneratorWorkbench j={j} onCatalog={()=>openLibrary(j.id)}/></>}</details></>:tab==='loads'?<LoadsTab j={j} sim={sim}/>:tab==='compare'?<CompareTab j={j}/>:<ApplyTab j={j} sim={sim}/>}
  </>;
}

/** פרט חדש לספרייה נבנה על צומת אמיתי, עם הפרופילים והכוחות שלו. ביטול מחזיר את מה שהיה */
function Making({ j, sim, before }: { j: JointState; sim: string[]; before: ConnChoice | null }) {
  const [name, setName] = useState(''), empty = !j.b?.parts.length, bad = !!j.error || j.problems.length > 0;
  const save = () => { const n = name.trim(); if (!n || empty || bad) return; A.saveLibrary(j.id, n); const c = A.current(j.id); if (c) A.setJoint([j.id], { ...c, label: n }); setUi({ making: null, put: null }); };
  return <form className="making" onSubmit={(e) => { e.preventDefault(); save(); }}><b>בניית פרט חדש</b><p>הפרט נבנה על הצומת הזה. אחרי השמירה הוא מופיע בספרייה לכל חיבור מאותו סוג{sim.length ? `, ואפשר להחיל אותו על ${sim.length} הצמתים הזהים` : ''}.</p>
    <input className="txt" aria-label="שם הפרט החדש" placeholder="שם הפרט, למשל ברך של החברה" value={name} onChange={(e) => setName(e.target.value)} />
    <div className="chips"><button className="btn main small" disabled={!name.trim() || empty || bad} title={empty ? 'עוד לא נוסף חלק' : bad ? 'קודם מתקנים את הבעיות שמופיעות למטה' : ''}>שמירה בספרייה</button><Btn small kind="ghost" onClick={() => { A.setJoint([j.id], before); setUi({ making: null, put: null }); }}>ביטול</Btn></div></form>;
}

/** הכוח הקובע והניצול, תמיד גלויים כשיש כוחות */
function Verdict({ j, trial }: { j: JointState; trial: boolean }) {
  const p = useStore((s) => s.p), valid = useStore((s) => usable(s.m, j)), r = j.report; if (!r || !j.type || !hasForces(p, j.id, valid)) return null;
  const top = [...r.rows].sort((a, b) => b.util - a.util)[0], c = top?.combo ? casesOf(p, j.site, j.type, j.choice, valid).find((x) => x.name === top.combo) : undefined, f = (c?.loads ?? p.loads[j.id] ?? {}) as Record<string, number | undefined>, show = ([['M', 'M', 'kNm', ''], ['Mr', 'M', 'kNm', ' הפוך'], ['V', 'V', 'kN', ''], ['T', 'N', 'kN', ' מתיחה'], ['C', 'N', 'kN', ' לחיצה']] as const).filter(([k]) => (f[k] ?? 0) > 0.5);
  return <div className={`vd ${r.status === 'fail' ? 'bad' : ''}`}><div><b>{r.status === 'fail' ? 'לא עומד' : r.status === 'none' ? 'אין מסקנת חוזק' : 'עומד במה שנבדק'}</b><small>{top ? <>{top.name}{top.combo ? <>, <bdi>{top.combo}</bdi></> : ''}</> : ''}</small><small>{show.map(([k, l, u, w], i) => <span key={k}>{i ? ', ' : ''}<bdi dir="ltr">{l} {Math.round(f[k]!)} {u}</bdi>{w}</span>)}</small>{trial && <small className="try">לפי האנליזה האחרונה. מאז השתנתה קשיחות של מחבר, ולכן לפני ייצור מריצים אותה שוב.</small>}</div>{r.status !== 'none' && <strong>{Number.isFinite(r.maxUtil) ? pct(r.maxUtil) : '∞'}</strong>}</div>;
}

function DetailTab({ j }: { j: JointState }) {
  const prefs=useCuration(),own = useStore((s) => s.p.joints[j.id]), s = j.site, types = typesFor(j.family).filter((t) => t.key !== 'custom' && !isStudio(t.key)&&!isArchived(prefs,'type:'+t.key)), free = typesFor(j.family).find((t) => t.key === 'custom'), tpls = TEMPLATES.filter((t) => t.families.includes(j.family)&&!isArchived(prefs,'tpl:'+t.key)), lib = useLibrary().filter((x) => x.family === j.family&&!isArchived(prefs,'lib:'+x.id)), edited = A.current(j.id);
  const fit = <T extends { fits: (x: typeof s) => string | null }>(l: T[]) => l.filter((t) => !t.fits(s)), unfit = [...types, ...tpls].filter((t) => t.fits(s));
  return <>
    {j.type && !isStudio(j.type.key) && <Section title="מידות">
      {j.tuned && <p className="note">התוכנה שינתה {Object.keys(j.tuned).map((k) => j.type!.params.find((d) => d.key === k)?.label ?? k).join(', ')} כדי למנוע התנגשות.</p>}
      <ParamFields j={j} ed={A.jointEditor(j.id)} own={own} />
      {j.notes.map((n) => <p className="note" key={n}>{n}</p>)}
    </Section>}
    {(Object.keys(edited?.links ?? {}).length > 0 || Object.keys(edited?.limits ?? {}).length > 0) && <Flex j={j} />}
    <Section title="סוג המחבר" extra={<span className="tag">{{ joint: 'נקבע לצומת הזה', rule: 'לפי כלל המשפחה', auto: 'נבחר אוטומטית', none: 'ללא מחבר' }[j.from]}</span>}>
      <Btn onClick={() => openLibrary(j.id)}>בחירה מהספרייה, עם תמונות</Btn>
      <div className="types">{fit(types).map((t) => { const on = j.type?.key === t.key; return <button type="button" key={t.key} aria-pressed={on && !edited?.label} title={t.desc} onClick={() => (!on || edited?.label) && A.setJoint([j.id], onSite(j, { type: t.key }))}><TypeIcon k={t.key} /><b>{t.name}</b><small>{t.desc}</small></button>; })}</div>
      <h4 className="sub">פרטים מורכבים, פתוחים לעריכה</h4>
      <div className="types">{fit(tpls).map((t) => <button type="button" key={t.key} aria-pressed={edited?.label === t.name} title={t.desc} onClick={() => edited?.label !== t.name && A.setJoint([j.id], t.make(s))}><TypeIcon k={t.key} /><b>{t.name}</b><small>{t.desc}</small></button>)}
        {free && !free.fits(s) && <button type="button" aria-pressed={j.type?.key === 'custom' && !edited?.label} title={free.desc} onClick={() => (j.type?.key !== 'custom' || edited?.label) && A.setJoint([j.id], { type: 'custom' })}><TypeIcon k="custom" /><b>{free.name}</b><small>{free.desc}</small></button>}</div>
      {unfit.length > 0 && <details className="unfit"><summary>לא מתאימים לצומת הזה ({unfit.length})</summary><ul>{unfit.map((t) => <li key={t.key}><b>{t.name}</b> {t.fits(s)}</li>)}</ul></details>}
      {lib.length > 0 && <Select label="מהספרייה" value="" options={[{ v: '', label: 'בחירה…' }, ...lib.map((x) => ({ v: x.id, label: x.name }))]} onChange={(v) => { const x = lib.find((q) => q.id === v); if (x) A.applyLibrary(j.id, x); }} />}
      <div className="chips">{own && <Btn small onClick={() => A.setJoint([j.id], null)}>חזרה לאוטומטי</Btn>}{j.from !== 'none' && <Btn small kind="ghost" onClick={() => A.setJoint([j.id], { type: 'none' })}>ללא מחבר בצומת</Btn>}</div>
    </Section>
    <ConnectorBox j={j} />
  </>;
}

/** ממה הפרט מורכב. המספרים זהים לאלה שעל המודל, ולחיצה פותחת את החלק */
function Composition({ j, edited }: { j: JointState; edited: ConnChoice | null }) {
  const partId = useStore((s) => s.ui.partId), rows = useMemo(() => partRows(j), [j]); if (!rows.length) return null;
  const plate = new Map(j.plates.map((x) => [x.id, x])), touched = (id: string) => { const x = plate.get(id); return !!x && (!!edited?.edits?.[x.key] || x.holes.some((h) => h.bolt && edited?.bolts?.[h.bolt])); };
  return <Section title="הרכב הפרט"><ul className="parts plates">{rows.map((r) => { const k = partId ? r.ids.indexOf(partId) : -1, body = <><i className={r.at ? 'pin' : 'pin off'}>{r.at ? r.n : ''}</i><b>{r.kind !== 'weld' && r.count > 1 ? `${r.count} × ` : ''}{r.name}{r.ids.some(touched) && <em>נערכה</em>}</b><bdi dir="ltr">{r.dim}</bdi></>; return <li key={r.n} className={k >= 0 ? 'cur' : ''}>{r.ids.length ? <button type="button" aria-pressed={k >= 0} title={r.count > 1 ? 'לחיצה נוספת עוברת לחלק הבא' : ''} onClick={() => setUi({ partId: k + 1 < r.ids.length ? r.ids[k + 1]! : null })}>{body}</button> : body}</li>; })}</ul><p className="note">לוחצים על פלטה או על בורג, כאן או במודל, ועורכים מידות, קדחים ופינות.</p></Section>;
}
/** המידות של הפרט, עם סימון של מה ששונה מברירת המחדל */
export function ParamFields({ j, ed, own }: { j: JointState; ed: A.Editor; own: ConnChoice | undefined }) {
  const def = useMemo(() => { try { return j.type?.defaults(j.site) ?? {}; } catch { return {}; } }, [j]); if (!j.type) return null;
  return <>{j.type.params.map((d) => { const v = j.params[d.key], ch = own?.params?.[d.key] !== undefined && own.params[d.key] !== def[d.key], put = (x: number | string | boolean | undefined) => ed.patch((c) => A.withParamOf(c, d.key, x), `jp-${j.id}-${d.key}`), c = { changed: ch, onReset: () => put(undefined), ...(d.hint ? { hint: d.hint } : {}) };
    if(ed.c?.drives?.[d.key])return <div className="rw-driven" key={d.key}><b>{d.label}</b><bdi>{String(v)} · ƒx</bdi></div>;
    if (d.kind === 'bool') return <Check key={d.key} label={d.label} value={v === true} onChange={put} {...(d.hint ? { hint: d.hint } : {})} />;
    if (d.kind === 'bolt') return <Select key={d.key} label={d.label} value={String(v)} options={BOLT_SIZES.map((b) => ({ v: String(b), label: `M${b}` }))} onChange={(x) => put(Number(x))} {...c} />;
    if (d.kind === 'profile') return <ProfilePick key={d.key} label={d.label} value={String(v)} onChange={put} {...(d.profiles ? { only: d.profiles } : {})} {...c} />;
    if (d.kind === 'mm') return <DimRow key={d.key} j={j} ed={ed} d={d} value={v as number} {...c} />;
    return <Num key={d.key} label={d.label} unit={d.kind === 'int' ? '' : 'מ״מ'} value={v as number} step={d.step ?? 1} {...(d.min !== undefined ? { min: d.min } : {})} {...(d.max !== undefined ? { max: d.max } : {})} onChange={(x) => x !== undefined && put(d.kind === 'int' ? Math.round(x) : x)} {...c} />; })}</>;
}

function LoadsTab({ j, sim }: { j: JointState; sim: string[] }) {
  const p = useStore((s) => s.p), valid = useStore((s) => usable(s.m, j)), loads = p.loads[j.id] ?? {}, an = valid ? p.forces?.joints[j.id] ?? [] : [], combos = [...new Set(an.map((e) => e.combo))], any = Object.keys(loads).length > 0 || an.length > 0, bends = !!j.type && typeFixity(j.type, j.site) === 'rigid';
  const pile = useStore((s) => s.m.design.found) === 'pile', own = p.fixity[j.id], byType = j.type ? typeFixity(j.type, j.site) : null, NAME = { rigid: 'קשיח', pinned: 'פרקי' } as const, cur = own === undefined ? 'type' : typeof own === 'object' ? 'semi' : own;
  return <Section title="כוחות ובדיקת חוזק">
    <div className="loads">{([['V', 'גזירה V', 'kN'], ['T', j.family === 'base' ? 'עקירה T' : 'מתיחה T', 'kN'], ['C', 'לחיצה C', 'kN'], ['M', bends ? 'מומנט M, כיוון רגיל' : 'מומנט M', 'kNm'], ...(bends ? [['Mr', 'מומנט הפוך', 'kNm'] as const] : [])] as const).map(([k, l, u]) => <Num key={k} label={l} unit={u} min={0} max={100000} step={5} optional value={loads[k]} onChange={(v) => A.setLoads(j.id, k, v)} />)}</div>
    {bends && <p className="note">{j.family === 'apex' ? 'כיוון רגיל: מתיחה בצד התחתון. הפוך: מתיחה בצד העליון, למשל בעילוי רוח.' : 'כיוון רגיל: מתיחה בצד העליון. הפוך: מתיחה בצד התחתון, למשל בעילוי רוח.'}</p>}
    {combos.length > 0 && <p className="note">נבדקו גם {combos.length} צירופים מהאנליזה ({p.forces!.engine}), כל אחד לבדו.</p>}
    {!j.report ? <p className="note">בלי כוחות תכן נבדקת הגאומטריה בלבד. כוח שאינו פועל מזינים כ-0.</p> : <Report r={j.report} />}
    <div className="chips"><Btn small disabled={!any} onClick={() => A.autoStrengthen(j.id)}>התאמת הפרט לכוחות</Btn>{sim.length > 0 && Object.keys(loads).length > 0 && <Btn small onClick={() => A.copyLoads(j.id, sim)}>אותם כוחות ל-{sim.length} הזהים</Btn>}{j.family === 'base' && valid && pile && <Btn small onClick={() => { const s = get(), q = suggestPile(s.p, s.m), D = s.m.design.pile; if (!q) return toast('לא נמצא כלונס עד קוטר 1 מ׳ ועומק 18 מ׳ מתחת לראש הזה. כדאי להגדיל את הראש או לעדכן את ערכי הקרקע', true); if (q.D === D.D && q.n <= D.n && q.L <= D.L) return toast(`הכלונס שבהגדרות עומד. הקצר שעומד: ⌀${q.D}, ${q.L / 1000} מ׳`); A.setPile(q); toast(`כל הכלונסאות: ⌀${q.D}, עומק ${q.L / 1000} מ׳, ${q.n}⌀${q.db}`); }}>כלונס שעומד</Btn>}{j.family === 'base' && valid && !pile && <Btn small onClick={() => { const s = get(), q = suggestPad(s.p, s.m); if (!q) return toast('לא נמצא יסוד עד 4×4 מ׳ בגובה הזה. כדאי להגדיל את הגובה, לסמן קשר אופקי ברצפה, או לעבור לכלונסאות', true); const D = s.m.design.foot; if (D.L >= q.L && D.W >= q.W && D.H === q.H) return toast(`היסוד שבהגדרות עומד. הקטן שעומד: ${q.L}×${q.W}×${q.H}`); A.setPad(q); toast(`כל היסודות: ${q.L}×${q.W}×${q.H} מ״מ. יש להריץ שוב את האנליזה`); }}>מידת יסוד שעומדת</Btn>}</div>
    <Select label="במודל החישובי" value={cur} options={[{ v: 'type', label: `לפי המחבר: ${j.stiff && j.family === 'base' ? 'פרקי, וגם קפיץ' : j.stiff ? `Sj=${j.stiff.sj.toLocaleString('en')} kNm/rad` : byType ? NAME[byType] : 'לא ידוע'}` }, { v: 'rigid', label: 'קשיח' }, { v: 'pinned', label: 'פרקי' }, { v: 'semi', label: 'חצי-קשיח' }]} onChange={(v) => A.setFixity(j.id, v === 'type' ? null : v === 'semi' ? { sj: 10000 } : (v as 'rigid' | 'pinned'))} />
    {j.stiff && <details><summary>איך חושבה הקשיחות{j.stiff.cls ? `: ${{ rigid: 'קשיח', semi: 'חצי-קשיח', pinned: 'פרקי' }[j.stiff.cls]} לפי 5.2.2.5` : ''}</summary><ul>{j.stiff.parts.map((x) => <li key={x.name}>{x.name}: <bdi dir="ltr">k={x.k.toFixed(1)} mm</bdi></li>)}<li>זרוע: <bdi dir="ltr">z={j.stiff.z.toFixed(0)} mm</bdi>. {j.family !== 'base' && <>הכיוון ה{j.stiff.dir === 'norm' ? 'רגיל' : 'הפוך'}, שהוא הרך מבין השניים</>}</li>{j.stiff.soil && <li>הקרקע מתחת ליסוד: <bdi dir="ltr">{j.stiff.soil.toLocaleString('en')} kNm/rad</bdi></li>}{j.family === 'base' && <li>יחד, הקפיץ בצירופים שמסומנים r: <bdi dir="ltr">{j.stiff.sj.toLocaleString('en')} kNm/rad</bdi></li>}{j.stiff.limit && <li>גבול לחיבור קשיח: <bdi dir="ltr">{Math.round(j.stiff.limit).toLocaleString('en')} kNm/rad</bdi></li>}</ul><p className="note">{j.family === 'base' ? 'EN 1993-1-8 6.3 וקשיחות יסוד על קרקע אלסטית. הבסיס האמיתי נמצא בין פרק לקפיץ, ולכן שני המצבים נבדקים.' : 'EN 1993-1-8 6.3, בלי תרומת הברך עצמה. הערך נכנס לאנליזה גם כשהחיבור מסווג קשיח.'}</p></details>}
    {typeof own === 'object' && <Num label="קשיחות סיבובית Sj" unit="kNm/rad" min={1} max={10000000} step={1000} value={own.sj} onChange={(v) => v && A.setFixity(j.id, { sj: v })} />}
  </Section>;
}

function ApplyTab({ j, sim }: { j: JointState; sim: string[] }) {
  const m = useStore((s) => s.m), conn = m.connById.get(j.id), [name, setName] = useState<string | null>(null), [center,setCenter]=useState(false);
  const sheet = () => { const r = sheetSet(shownInput(get()), m, fabrication()).find((x) => x.joints?.includes(j.id)); if (r) setUi({ dialog: 'sheets', sheetId: r.id }); else toast('לצומת בלי ברגים אין שרטוט צומת. הריתוכים מופיעים בשרטוט ההרכבה.'); };
  return <Section title="החלה ושמירה">
    {center&&<ConnectionCenter close={()=>setCenter(false)} initialJoint={j.id}/>}<div className="col">{sim.length > 0 && <Btn kind="main" disabled={!j.type} onClick={() => setCenter(true)}>בדיקה והחלה קבוצתית ({sim.length})</Btn>}<Btn disabled={!j.type} onClick={() => A.applyRule(j.id)}>קביעה ככלל לכל {FAMILY_NAME[j.family]}</Btn>
      {name === null ? <Btn disabled={!j.type} onClick={() => setName(`${jointName(j)} ${j.site.sec.profile}`)}>שמירה בספרייה</Btn> : <form className="inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { A.saveLibrary(j.id, name.trim()); setName(null); } }}><input className="txt" autoFocus aria-label="שם המחבר בספרייה" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn main small">שמירה</button></form>}
      <Btn disabled={!conn} onClick={sheet}>שרטוט הצומת</Btn></div>
    {conn && <p className="note">{conn.bolts.length ? `${conn.bolts.length} ברגים (${[...new Set(conn.bolts.map((b) => `M${b.d}x${b.length}`))].join(', ')}). ` : ''}{conn.welds.length ? `${(conn.welds.reduce((a, w) => a + w.length, 0) / 1000).toFixed(2)} מ' ריתוך.` : ''}</p>}
  </Section>;
}

export function Report({ r }: { r: StrengthReport }) {
  return <div className="rep">
    <div className={`verdict ${r.status}`}><b>{r.status === 'fail' ? 'לא עומד' : r.status === 'none' ? (r.uncovered ? 'אין מסקנת חוזק' : 'חסרים כוחות') : `ניצול מרבי ${pct(r.maxUtil)}`}</b><span>{r.status === 'partial' ? 'במה שנבדק. טרום-תכן, לאשר מול מהנדס.' : r.status === 'none' ? [r.uncovered ? `לא נבדק במחבר הזה: ${r.uncovered.join(', ')}` : '', r.missing.length ? `חסר: ${r.missing.join(', ')}` : ''].filter(Boolean).join('. ') : `קובע: ${r.governing}`}</span></div>
    {r.rows.length > 0 && <table><thead><tr><th>מצב גבול</th><th>Ed</th><th>Rd</th><th>ניצול</th></tr></thead><tbody>{[...r.rows].sort((a, b) => b.util - a.util).map((x) => <tr key={x.name} className={x.util > 1 ? 'bad' : ''} title={`${x.ref}${x.note ? `\n${x.note}` : ''}`}><td>{x.name}{x.combo && <small> <bdi dir="ltr">{x.combo}</bdi></small>}<i className="bar" style={{ inlineSize: `${Math.min(100, x.util * 100)}%` }} /></td><td>{x.Ed.toFixed(1)}</td><td>{x.Rd.toFixed(1)}</td><td><b>{Number.isFinite(x.util) ? pct(x.util) : '∞'}</b></td></tr>)}</tbody></table>}
    {r.rules.some((x) => !x.ok) && <><h4>המלצות פירוט שלא מתקיימות</h4><ul>{r.rules.filter((x) => !x.ok).map((x) => <li key={x.name}>{x.name}: {x.detail}</li>)}</ul></>}
    <details><summary>לא נבדק ({r.open.length})</summary><ul>{r.open.map((x) => <li key={x}>{x}</li>)}</ul></details>
  </div>;
}

const ICON: Record<string, string> = {
  basePin: 'M16 4V24M32 4V24M10 24H38V29H10ZM20 29H28V33H20ZM24 20V44',
  base4: 'M20 4V26M28 4V26M8 26H40V31H8ZM14 22V40M34 22V40', baseRibs: 'M20 4V26M28 4V26M8 26H40V31H8ZM20 12L10 26M28 12L38 26M13 31V40M35 31V40', baseIn: 'M16 4V26M32 4V26M12 26H36V31H12ZM21 22V40M27 22V40',
  haunch: 'M6 3V41M14 3V41M14 10H18V36H14M18 10H44M18 20H40L18 36', endplate: 'M6 3V41M14 3V41M14 8H18V34H14M18 12H44M18 28H44M12 16H21M12 24H21', fin: 'M6 3V41M14 3V41M14 14H28V30H14M20 10H44V34H20ZM24 18V18.5M24 26V26.5', shearPlate: 'M6 3V41M14 3V41M14 14H18V28H14M18 10H44M18 32H44M12 18H21M12 24H21', cleats: 'M6 3V41M14 3V41M14 13H20V31H14M20 13H28V31M20 9H44V35H20Z', platePair: 'M4 14H20V30H4M44 14H28V30H44M20 8H23V36H20ZM25 8H28V36H25Z',
  apexPlate: 'M4 20L22 12V30L4 38M44 20L26 12V30L44 38M22 8H24V36H22ZM24 8H26V36H24Z', splicePlate: 'M4 12H22M4 30H22M26 12H44M26 30H44M22 7H24V35H22ZM24 7H26V35H24Z', cover: 'M3 12H23V32H3M45 12H25V32H45M10 17H38V27H10Z', miter: 'M4 24L24 14L44 24M4 36L24 26L44 36M24 14V26', cap: 'M4 8H44M4 20H44M10 20H38V24H10ZM19 24V42M29 24V42M15 17V28M33 17V28',
  cornerBolt: 'M4 3V41M12 3V41M12 5H44M12 14H44M12 14H34V24L24 36H12ZM22 22L42 40M29 17L46 33', cornerTongue: 'M4 3V41M12 3V41M12 5H44M12 14H44M12 14H34V22L22 34H12ZM30 28L42 41M36 22L46 33M30 28L36 22',
  gussetBolt: 'M4 40H44M8 40V24L22 12L32 22V40M20 22L40 4M28 30L46 12', gussetTongue: 'M4 40H44M10 40V28L24 16L32 24V40M22 26L42 6M28 32L46 14M22 26L28 32', weld: 'M6 3V41M16 3V41M16 14H44M16 30H44M16 14L20 10M16 30L20 34', cleatPlate: 'M4 34H44M4 42H44M22 34V10H26V34M26 8H38V28H26', cleatAngle: 'M4 34H44M4 42H44M14 34V31H26V10H29V34M29 8H40V28H29', seatBolts: 'M4 28H44M4 40H44M12 8H36M12 24H36V28H12ZM18 20V33M30 20V33', seatWeld: 'M4 28H44M4 40H44M14 8H34V28H14ZM14 28L10 24M34 28L38 24', custom: 'M8 14H26V32H8ZM14 20V20.5M20 26V26.5M36 10V26M28 18H44', doubleFin: 'M6 3V41M14 3V41M14 13H28V31H14M14 16H31V34H28M20 9H44V28', flangePlates: 'M6 3V41M14 3V41M14 6H32V9H14M14 35H32V38H14M18 10H44M18 34H44M14 18H25V26H14M20 4V11M27 4V11M20 33V40M27 33V40', ribEndplate: 'M6 3V41M14 3V41M14 4H18V40H14M18 14H44M18 30H44M18 5L30 14M18 39L30 30M12 9H21M12 35H21', seatBracket: 'M6 3V41M14 3V41M18 8H44M18 24H44M14 24H36V28H14M14 40L34 28M30 21V31', seatAngles: 'M6 3V41M14 3V41M18 12H44M18 30H44M14 30H32V33H17V42H14M14 12H32V9H17V2H14M26 6V15M26 27V36',
  crossBolt: 'M6 6L42 38M12 2L46 32M42 6L6 38M36 2L2 32M24 21V23',
};
export const TypeIcon = ({ k }: { k: string }) => <svg viewBox="0 0 48 44" aria-hidden><path d={ICON[k] ?? 'M8 8H40V36H8Z'} /></svg>;
