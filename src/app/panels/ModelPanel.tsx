import { isFlat, levelOf } from '../../structures/level';
import {dimensions18,parameter18} from '../control18'
import { sec } from '../../profiles/sec';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { jointName, ROLE_NAME, type JointState } from '../../connect/engine';
import { dist, sub } from '../../core/vec';
import { defaultTwin, isU, twinError, twinOf } from '../../connect/twin';
import type { Elem, Role, Steel, StructObj, Twin } from '../../model/types';
import { getProfile, massPerMeter, tryProfile } from '../../profiles/library';
import { buildStructure, defaultParams, generatorOf, type ParamDef } from '../../structures';
import * as A from '../actions';
import { StartCard } from './StartCard';
import { Stage } from '../ui/Stage';
import { keepChecks } from '../checks';
import { jointDot, ownerOf } from '../../checks/centre';
import { activeChecks, commit, focusIssue, get, issueKey, openJoint, select, setUi, toast, useStore, viewApi, type Tool } from '../store';
import { ShedSketch } from './ShedSketch';
import { Gauge, PanelHead, roleTint, SectionDraw, Tabs, ToolRow, Scale28, TurnPick } from '../ui/inspector';
import type { CadGlyph } from '../ui/CadIcon';
import { RibbonIcon } from '../shell/RibbonIcon';
import { ShedLayoutPanel } from './ShedLayoutPanel';
import { startMarking } from '../marking';
import { canStage, goStage } from '../stages';
import { marksFor } from '../../structures/spots';
import { Deflection } from './Deflection';
import { NearProfiles, useUtil } from './ElemCard';
import { like as pickLike, sizeNow } from '../commands';
import { Context22 } from '../Cad22';
import { setEditSlot } from '../shell/slot';
import { Btn, Check, Field, Num, ProfilePick, Section, Seg, Select, Status, Text } from '../ui/kit';
import { fmt, he, mtr, parseSpans, pct, showSpans } from '../ui/text';

export function ModelPanel() {
  const ui = useStore((s) => s.ui), p = useStore((s) => s.p);
  if (ui.tool?.k === 'draw') return <DrawPanel t={ui.tool} />;
  const o = p.objects.find((x) => x.id === ui.objId);
  if (o) return <ObjPanel o={o} key={o.id} />;
  if (ui.sel.length) return <ElemPanel ids={ui.sel} />;
  return <Overview />;
}

function Overview() {
  const issues = useStore((s) => s.m.issues), stuck = useMemo(() => issues.filter((i) => i.severity === 'error' && ownerOf(i) === 'build'), [issues]);
  const p = useStore((s) => s.p), m = useStore((s) => s.m), mass = useMemo(() => m.members.reduce((a, x) => { const q = tryProfile(x.profile); return q && x.kind !== 'bolt' && x.kind !== 'anchor' ? a + (massPerMeter(q, 7850) * dist(x.start, x.end)) / 1000 : a; }, 0), [m]);
  const mix = useMemo(() => { const out = new Map<string, { ids: string[]; kg: number; pr: string }>(); for (const x of m.members) { const q = x.role ? tryProfile(x.profile) : null; if (!x.role || !q) continue; const r = out.get(x.role) ?? { ids: [], kg: 0, pr: x.profile }; if (r.pr !== x.profile) r.pr = ''; r.ids.push(x.id); r.kg += (massPerMeter(q, 7850) * dist(x.start, x.end)) / 1000; out.set(x.role, r); } return [...out].map(([role, v]) => ({ role: role as Role, ...v })).sort((a, b) => b.kg - a.kg); }, [m]), one = p.objects.length === 1 && !p.elements.length && p.objects[0]!.gen === 'shed' ? p.objects[0]! : null;
  return <>
    <PanelHead icon="structure" title="המודל" sub={m.elems.length ? `${he(m.elems.length)} אלמנטים, ${he(m.joints.size)} צמתים, כ-${he(mass / 1000, 1)} טון` : 'עדיין ריק'} />
    {stuck.length > 0 && <div className="alert bad" role="alert"><b>{stuck.length === 1 ? 'אלמנט אחד לא נבנה' : `${stuck.length} פריטים לא נבנו`}</b>{stuck.slice(0, 5).map((i) => <button type="button" className="lnk" key={issueKey(i)} onClick={() => focusIssue(i)}>{i.message}</button>)}</div>}
    {one && <ShedSketch o={one} key27={false} />}
    {mix.length > 0 && <section className="mix28-box" aria-label="הרכב השלד"><ul className="mix28">{mix.map((x) => <li key={x.role}><button type="button" title={`סימון במודל, ${x.ids.length} יחידות`} onClick={() => select(x.ids.filter((i) => m.elems.some((e) => e.id === i)))}><span>{ROLE_NAME[x.role]}<bdi dir="ltr">{x.pr}</bdi></span><b>{he(x.kg / 1000, x.kg < 1000 ? 2 : 1)} <em>טון</em></b><i><u style={{ inlineSize: `${(x.kg / mix[0]!.kg) * 100}%`, background: roleTint(x.role) }} /></i></button></li>)}</ul></section>}
    <div className="row2"><Btn kind={p.objects.length ? '' : 'main'} onClick={() => setUi({ dialog: 'gallery' })}>הוספת מבנה</Btn><Btn onClick={() => startDraw('beam')}>ציור חופשי</Btn></div>
    {p.objects.length > 0 && <ul className="cards28" aria-label="מבנים בפרויקט">{p.objects.map((o) => <li key={o.id}><button type="button" onClick={() => { select([], o.id); viewApi.zoom?.(); }}><span className="ic28" aria-hidden><RibbonIcon name="structure" size={28} /></span><span><b>{o.name}</b><small>{generatorOf(o.gen).name}</small></span><i className="chev" aria-hidden /></button></li>)}</ul>}
    {p.elements.length > 0 && <Section title={`אלמנטים חופשיים (${p.elements.length})`} open={p.elements.length < 12}><ul className="list">{p.elements.slice(0, 60).map((e) => <li key={e.id}><button type="button" onClick={() => { select([e.id]); viewApi.zoom?.(); }}><b dir="ltr">{e.profile}</b><small>{ROLE_NAME[e.role]}, {mtr(dist(e.a, e.b))} מ'</small></button></li>)}</ul>{p.elements.length > 60 && <p className="note">מוצגים 60 הראשונים.</p>}</Section>}
    {!p.modular24&&<GridSection key={p.objects.length ? 'has' : 'none'} />}
  </>;
}
function GridSection() {
  const p = useStore((s) => s.p), cum = (a: number[]) => a.reduce<number[]>((o, x) => [...o, o[o.length - 1]! + x], [0]), spans = (l: { pos: number }[]) => l.slice(1).map((a, i) => a.pos - l[i]!.pos);
  const set = (k: 'x' | 'y', a: number[] | null) => commit((q) => ({ ...q, grid: { ...q.grid, [k]: a ? cum(a).map((pos) => ({ label: '', pos })) : [] } }));
  return <Section title="צירים ומפלסים לציור חופשי" open={!p.objects.length}>
    <Spans label="מרווחי צירים A,&nbsp;B,&nbsp;C" value={spans(p.grid.x)} onChange={(a) => set('x', a)} optional /><Spans label="מרווחי צירים 1,&nbsp;2,&nbsp;3" value={spans(p.grid.y)} onChange={(a) => set('y', a)} optional />
    <Spans label="גובה מפלסים" value={p.grid.levels.map((l) => l.z)} onChange={(a) => commit((q) => ({ ...q, grid: { ...q.grid, levels: (a ?? []).map((z) => ({ label: '', z })) } }))} optional abs />
    <p className="note">במטרים, עם רווח ביניהם. 3x6 פירושו שלושה מרווחים של 6 מ'. הצירים של המבנים נוספים לבד.</p>
  </Section>;
}
function Spans({ label, value, onChange, optional, hint, abs, changed, onReset }: { label: string; value: number[]; onChange: (a: number[] | null) => void; optional?: boolean; hint?: string; abs?: boolean; changed?: boolean; onReset?: () => void }) {
  const show = abs ? value.map((v) => fmt(v / 1000)).join(' ') : showSpans(value), [t, setT] = useState<string | null>(null), [bad, setBad] = useState(false);
  const put = () => { if (t === null) return; const a = parseSpans(t); if (!t.trim() && optional) { onChange(null); setT(null); return; } if (!a) { setBad(true); setTimeout(() => { setBad(false); setT(null); }, 1800); return; } if (t !== show) onChange(a); setT(null); };
  return <Field label={label} {...(hint ? { hint } : {})} {...(changed ? { changed } : {})} {...(onReset ? { onReset } : {})}><span className={`num wide ${bad ? 'bad' : ''}`}><input aria-label={label} dir="ltr" value={t ?? show} placeholder={optional ? '3x6 5' : ''} onChange={(e) => setT(e.target.value)} onBlur={put} onKeyDown={(e) => { if (e.key === 'Enter') put(); }} /><em>מ׳</em>{bad && <b>לדוגמה: 3x6 5</b>}</span></Field>;
}

// ───────── מבנה פרמטרי ─────────
export function ParamField({ d, v, onChange, changed, onReset }: { d: ParamDef; v: number | string | boolean | number[]; onChange: (v: number | string | boolean | number[]) => void; changed?: boolean; onReset?: () => void }) {
  const c = { ...(d.hint ? { hint: d.hint } : {}), ...(changed ? { changed } : {}), ...(onReset ? { onReset } : {}) };
  if (d.kind === 'bool') return <Check label={d.label} value={!!v} onChange={onChange} {...(d.hint ? { hint: d.hint } : {})} />;
  if (d.kind === 'select') return <Select label={d.label} value={String(v)} options={d.options!} onChange={onChange} {...c} />;
  if (d.kind === 'profile') return <ProfilePick label={d.label} value={String(v)} onChange={onChange} {...(d.families ? { families: d.families } : {})} {...c} />;
  if (d.kind === 'spans') return <Spans label={d.label} value={v as number[]} onChange={(a) => a && onChange(a)} {...c} />;
  const sc = d.kind === 'm' ? 1000 : 1;
  return <Num label={d.label} value={v as number} onChange={(x) => x !== undefined && onChange(x)} unit={{ m: "מ׳", mm: 'מ״מ', pct: '%', int: '' }[d.kind]} scale={sc} step={d.kind === 'm' ? 0.5 : d.kind === 'mm' ? 10 : 1} {...(d.min !== undefined ? { min: d.min } : {})} {...(d.max !== undefined ? { max: d.max } : {})} {...c} />;
}
const MORE = 'עוד';
function ObjPanel({ o }: { o: StructObj }) {
  const g = generatorOf(o.gen), def = defaultParams(g), P = { ...def, ...Object.fromEntries(g.params.flatMap((d) => (d.old === undefined ? [] : [[d.key, d.old]]))), ...o.params }, groups = [...new Set<string>(g.params.map((d) => d.group))], p = useStore((s) => s.p), hid = A.hiddenCount(p, o.id), kids = useMemo(() => buildStructure(o, p.settings.stockLength).elems.length, [o]), shownGroups = groups.filter((k) => g.params.some((d) => d.group === k && (!d.when || d.when(P)))), [tab0, setTab] = useState(''), tab = tab0 === MORE || shownGroups.includes(tab0) ? tab0 : shownGroups[0] ?? MORE;
  return <>
    <header className="ph back"><button type="button" onClick={() => select([])}>המודל</button><h2>{o.name}</h2><p>{g.desc}</p></header>
    {o.gen==='shed'&&<ShedSketch o={o}/>}{canStage(o) && <Btn kind="main" onClick={() => goStage('axes', o.id)}>הקמה ועריכה לפי שלבים</Btn>}<StartCard o={o} />
    <Tabs label="הגדרות המבנה" value={tab} onChange={setTab} options={[...shownGroups, MORE].map((k) => ({ v: k, label: k }))} />
    {groups.map((k, i) => { if (k !== tab) return null; const ds = g.params.filter((d) => d.group === k && (!d.when || d.when(P))); return ds.length ? <Fragment key={k}><Section title={k}>{ds.map((d) => { const v = P[d.key]!, ch = JSON.stringify(v) !== JSON.stringify(d.def); if(o.gen==='shed'&&d.key==='span'&&Number(P.nspan)>1)return <Fragment key="span">{dimensions18(o,true).filter(h=>h.key==='span'||h.key.startsWith('width')).map(h=><ParamField key={h.key} d={{...d,label:h.title}} v={h.value} onChange={x=>{const n=Number(x);if(!Number.isFinite(n)||n<h.min||n>h.max)return;const pair=parameter18(o,h,n);if(h.key==='span'){const next=dimensions18(o,true).find(v=>v.key==='width1')!;const [,layout]=parameter18(o,next,next.value);A.applyObject20(o,A.withParam({...o,params:{...o.params,layout}},'span',n,p.settings.stockLength))}else A.setParam(o.id,...pair)}}/>)}</Fragment>
 const f = <ParamField key={d.key} d={d} v={v} changed={ch} onReset={() => A.setParam(o.id, d.key, d.def)} onChange={(x) => A.setParam(o.id, d.key, x)} />; return ['bays', 'bx', 'by'].includes(d.key) ? <Fragment key={d.key}>{f}<div className="chips"><Btn small title="המסגרות הקיימות נשארות במקומן, עם ההגדרות שלהן" onClick={() => A.editFirst(o.id, d.key, true)}>הוספה בהתחלה</Btn><Btn small disabled={(v as number[]).length < 2} onClick={() => A.editFirst(o.id, d.key, false)}>הסרת הראשון</Btn></div></Fragment> : f; })}</Section>{i === 0 && o.gen==='shed' && <ShedLayoutPanel o={o}/>}{k === 'ייצוב' && marksFor(o.gen).length > 0 && <Btn kind="main" onClick={() => startMarking()}>סימון חיזוקים על המודל</Btn>}</Fragment> : null; })}
    {tab === MORE && <><Section title="שם ומיקום">
      <Text label="שם המבנה" value={o.name} onChange={(name) => A.patchObj(o.id, { name: name || g.name })} />
      {o.placement26?<p className="note">מיקום האגף נקבע לפי אגף מארח. לשינוי ההיסט או לניתוק פתחו ״אזורים״.</p>:<>
      {(['x', 'y', 'z'] as const).map((k) => <Num key={k} label={`ראשית ${k.toUpperCase()}`} unit="מ׳" scale={1000} step={0.5} value={o.origin[k]} onChange={(v) => v !== undefined && A.patchObj(o.id, { origin: { ...o.origin, [k]: v } }, `org-${o.id}-${k}`)} />)}
      <Num label="סיבוב" unit="°" step={15} min={-360} max={360} value={o.rot} onChange={(v) => v !== undefined && A.patchObj(o.id, { rot: v }, `rot-${o.id}`)} />
      <Btn onClick={() => setUi({ tool: { k: 'move', copy: false } })}>הזזה בשתי נקודות</Btn></>}
    </Section>
    <Section title="פעולות">
      <div className="row2"><Btn onClick={() => A.duplicateObj(o.id)}>שכפול</Btn><Btn onClick={() => A.explodeObj(o.id)} title="המבנה הופך לאלמנטים שאפשר לערוך אחד אחד">פירוק לאלמנטים</Btn></div>
      {hid > 0 && <Btn onClick={() => A.unhide(o.id)}>החזרת {hid} אלמנטים שנמחקו</Btn>}<Btn kind="danger" onClick={() => A.deleteObj(o.id)}>מחיקת המבנה</Btn>
      <p className="note">{kids} אלמנטים. אפשר ללחוץ על אלמנט בודד ולשנות לו פרופיל, גם בלי לפרק את המבנה.</p>
    </Section></>}
  </>;
}

// ───────── מיתר כפול ─────────
/** שני פרופילי U גב אל גב עם פסי קישור. מוצג רק כשכל הבחירה היא פרופיל U */
function TwinPanel({ ids, es }: { ids: string[]; es: Elem[] }) {
  if (!es.length || !es.every((e) => isU(e.profile))) return null;
  const on = es.filter((e) => e.twin), t = on[0]?.twin, set = (x: Twin | null) => A.editElements(ids, { twin: x }, `twin-${ids.join()}`), bad = t && twinError(t);
  const one = (k: keyof Twin, label: string, min: number, max: number, step: number, hint?: string) => <Num label={label} min={min} max={max} step={step} value={on.every((e) => e.twin![k] === t![k]) ? t![k] : undefined} onChange={(v) => v !== undefined && set({ ...t!, [k]: v })} {...(hint ? { hint } : {})} />;
  return <Section title="מיתר כפול" open={!!t}>
    <Check label="שני פרופילים גב אל גב" value={on.length === es.length} onChange={(v) => set(v ? t ?? defaultTwin() : null)} />
    {t && <>{one('gap', 'מרווח בין הגופים', 20, 400, 5, 'ברוחב מוט המסבך שנכנס ביניהם')}{one('a', 'מרווח מרבי בין פסים', 200, 6000, 50, 'לפחות 3 שדות בין תמיכות')}{one('l', 'אורך הפס', 50, 1000, 10)}{one('t', 'עובי הפס', 4, 40, 1)}{bad && <p className="note" role="alert">{bad}. עד לתיקון האלמנט מחושב כפרופיל אחד.</p>}</>}
  </Section>;
}

// ───────── חוזק אלמנט ─────────
/** תוצאות התכן של אלמנט אחד ואורכי הקריסה שלו. מוצג רק אחרי שהופעלה בדיקת האלמנטים. */
function Strength({ e }: { e: Elem }) {
  const m = useStore((s) => s.m), on = useStore(activeChecks), r = m.memberReports.get(e.id), b = e.buckling, [why, setWhy] = useState(b?.why ?? ''), [all, setAll] = useState(false);
  const set = (x: { y?: number | undefined; z?: number | undefined; lt?: number | undefined }) => { const n = { ...b, ...x }, c = Object.fromEntries(Object.entries(n).filter(([k, v]) => k !== 'why' && v !== undefined)); if (Object.keys(c).length && !(why.trim() || b?.why)) { toast('כותבים קודם על מה נשען האורך', true); return; } keepChecks(() => A.editElements([e.id], { buckling: Object.keys(c).length ? { ...c, why: why.trim() || b!.why } : undefined }, `buck-${e.id}`)); };
  // בזמן חישוב קצר נשארת התצוגה הקודמת, כדי שהשדות לא ייעלמו באמצע הקלדה
  const busy = useStore((s) => s.busy), last = useRef(false); if (!busy) last.current = on.has(sec(e.profile).cold ? 'thin' : 'members');
  if (!last.current || !r) return b ? <Section key="off" title="חוזק ויציבות" open={false}><p className="note">נקבעו אורכי קריסה: {b.why}. התוצאה תוצג אחרי הפעלת הבדיקה.</p></Section> : null;
  const len = (k: 'y' | 'z' | 'lt', l: string, v: number) => <Num label={l} unit="מ׳" scale={1000} step={0.5} min={100} max={60000} value={b?.[k] ?? Math.round(v)} changed={b?.[k] !== undefined} onReset={() => set({ [k]: undefined })} onChange={(x) => x !== undefined && set({ [k]: x })} />;
  return <Section title="חוזק ויציבות">
    <div className={`verdict ${r.status === 'fail' ? 'fail' : 'partial'}`}><b>{r.status === 'none' ? 'אין מסקנה' : `ניצול מרבי ${pct(r.util)}`}</b><span>{r.status === 'none' ? r.open[0] : `${r.rows[0]?.name}, צירוף ${r.rows[0]?.combo}`}</span></div>
    {r.rows.length > 0 && <ul className="chk28">{(all ? r.rows : r.rows.slice(0, 5)).map((x) => <li key={x.name} className={x.util > 1 ? 'bad' : x.util > 0.9 ? 'high' : ''}><details><summary title={x.ref}><span>{x.name}</span><b dir="ltr">{pct(x.util)}</b><i aria-hidden><u style={{ inlineSize: `${Math.min(100, x.util * 100)}%` }} /></i></summary><p><bdi dir="ltr">{x.combo}: {x.detail.split('. ')[0]}</bdi>{x.detail.includes('. ') && <><br />{x.detail.split('. ')[1]}</>}<br />{x.ref}</p></details></li>)}</ul>}
    {r.rows.length > 5 && <Btn small kind="ghost" onClick={() => setAll(!all)}>{all ? 'פחות' : 'כל הבדיקות'}</Btn>}
    {r.L && <><Text label="על מה נשענים האורכים" value={why} placeholder="לפי התמיכות במודל" onChange={(v) => { setWhy(v); if (b && v.trim()) keepChecks(() => A.editElements([e.id], { buckling: { ...b, why: v.trim() } })); }} />{len('y', 'אורך קריסה, ציר חזק', r.L.y)}{len('z', 'אורך קריסה, ציר חלש', r.L.z)}{len('lt', 'מרחק בין תמיכות צידיות', r.L.lt)}{r.L.lto !== null && <p className="note">כשהאגף של הפטות לחוץ, המרחק הוא {mtr(r.L.lto)} מ׳.</p>}</>}
    {r.open.length > (r.status === 'none' ? 1 : 0) && <details className="more28"><summary>הנחות ומה לא נבדק ({r.open.length - (r.status === 'none' ? 1 : 0)})</summary><ul className="dots">{r.open.slice(r.status === 'none' ? 1 : 0).map((x) => <li key={x}>{x}</li>)}</ul></details>}
  </Section>;
}

// ───────── אלמנטים נבחרים ─────────
/** כל הפעולות על הבחירה, בשורת אייקונים אחת. כלי עריכה נפתח מתחתיה, והידיות שלו על המודל */
function EditTools({ ids, one, joints }: { ids: string[]; one: Elem | null; joints: number }) {
  const on = useStore((s) => s.ui.inspect23), solo = useStore((s) => s.ui.solo), busy = useStore((s) => s.busy || !!s.failed), sized = useStore((s) => s.m.forcesValid), box = useRef<HTMLDivElement>(null);
  const T = (k: 'transform' | 'length' | 'links', icon: CadGlyph, name: string) => ({ icon, name, on: on === k, run: () => setUi({ inspect23: on === k ? undefined : k, slice22: undefined, ...(get().ui.view.k === '3d' ? {} : { view: { k: '3d' as const } }) }) });
  useEffect(() => { if (on) box.current?.scrollIntoView({ block: 'nearest' }); }, [on]);
  return <div className="etools"><ToolRow groups={[
    [{ icon: 'list', name: 'כל הזהים', run: () => pickLike('same') }, { icon: 'eye', name: solo ? 'הצגת הכול' : 'הצגה לבד', on: !!solo, run: () => setUi({ solo: solo ? null : ids }) }, { icon: 'focus', name: 'התמקדות', run: () => viewApi.zoom?.() }],
    [T('transform', 'move', 'הזזה, העתקה וסיבוב'), ...(one ? [T('length', 'ruler', 'אורך')] : []), ...(joints > 0 ? [T('links', 'graph', `צמתים (${joints})`)] : [])],
    [...(sized ? [{ icon: 'spark' as const, name: 'הצעת פרופיל', run: sizeNow }] : []), { icon: 'drawing', name: 'פירוט לייצור', off: busy, run: () => setUi({ dialog: 'one' }) }, { icon: 'trash', name: 'מחיקה', danger: true, run: () => A.deleteElements(ids) }],
  ]} /><div ref={box}><div ref={setEditSlot} /></div></div>;
}
/** האלמנט כקו, והחיבורים במקומם לאורכו */
function JointBar({ e, js, on }: { e: Elem; js: JointState[]; on: ReturnType<typeof activeChecks> }) {
  const L = dist(e.a, e.b), at = (j: JointState) => { const d = sub(e.b, e.a), q = sub(j.site.p, e.a); return L ? Math.min(1, Math.max(0, (d.x * q.x + d.y * q.y + d.z * q.z) / (L * L))) : 0; };
  return <svg className="bar28" viewBox="0 0 260 44" style={{ ['--role' as string]: roleTint(e.role) }} role="img" aria-label={`${js.length} חיבורים לאורך האלמנט`}><path className="m" d="M14 16H246" />{js.map((j) => <circle key={j.id} className={`n ${jointDot(j, on)}`} cx={14 + at(j) * 232} cy="16" r="7" onClick={() => openJoint(j.id)}><title>{jointName(j) || 'ללא מחבר'}</title></circle>)}<text x="14" y="40" textAnchor="start" direction="ltr">0</text><text x="246" y="40" textAnchor="end" direction="ltr">{mtr(L)} m</text></svg>;
}
type ElemTab = 'cut' | 'strong' | 'joints' | 'place';
const same = <T,>(a: T[]): T | undefined => (a.every((x) => x === a[0]) ? a[0] : undefined);
function ElemPanel({ ids }: { ids: string[] }) {
  const on = useStore(activeChecks), etab = useStore((s) => s.ui.etab ?? 'cut'), m = useStore((s) => s.m), p = useStore((s) => s.p), es = m.elems.filter((e) => ids.includes(e.id)), top = useUtil(es), one = es.length === 1 ? es[0]! : null, [d, setD] = useState({ x: 0, y: 0, z: 0 }), [n, setN] = useState(1), [at, setAt] = useState<number | undefined>();
  if (!es.length) return <Overview />;
  const pr = same(es.map((e) => e.profile)), mat = same(es.map((e) => e.material ?? p.settings.steel)), L = es.reduce((a, e) => a + dist(e.a, e.b), 0), kg = es.reduce((a, e) => { const q = tryProfile(e.profile); return a + (q ? (massPerMeter(q, 7850) * dist(e.a, e.b) * (twinOf(e) ? 2 : 1)) / 1000 : 0); }, 0);
  const objs = new Set(es.map((e) => e.objId)), obj = objs.size === 1 ? p.objects.find((o) => o.id === es[0]!.objId) : undefined, over = es.some((e) => p.overrides[e.id.replace(/~\d+$/, '')]);
  const roll = same(es.map((e) => (e.objId ? p.overrides[e.id]?.roll ?? 0 : e.roll ?? 0)));
  const like = (f: (e: typeof es[number]) => string) => { const k = new Set(es.map(f)); select(m.elems.filter((e) => k.has(f(e))).map((e) => e.id)); };
  const js = one ? [...m.joints.values()].filter((j) => j.site.sec.id === one.id || j.site.main?.id === one.id || j.site.sec2?.id === one.id) : [], bad = js.filter((j) => jointDot(j, on) === 'bad').length;
  const tab: ElemTab = (etab === 'strong' && !one) || (etab === 'joints' && !js.length) ? 'cut' : etab;
  return <>
    <header className="ph back hero28"><button type="button" onClick={() => select([])}>המודל</button><div><h2>{one ? ROLE_NAME[one.role] : `${es.length} אלמנטים`}</h2><p>{pr && <><b dir="ltr">{pr}</b>, </>}{he(kg, 1)} ק"ג{!one && `, ${mtr(L)} מ'`}{obj && <>, חלק מ<button type="button" className="lnk" onClick={() => select([], obj.id)}>{obj.name}</button></>}</p></div>{top && <button type="button" className="toGauge" disabled={!one} title={one ? 'פירוט הבדיקות' : undefined} onClick={() => setUi({ etab: 'strong' })}><Gauge v={top.util} name={top.rows[0]?.name} /></button>}</header>
    {one ? <Stage self={one.id} joints={js} length={String(Math.round(L))} onLength={() => setUi({ etab: 'place' })} /> : pr && <SectionDraw name={pr} turn={roll ?? 0} />}
    <Tabs<ElemTab> label="מידע על האלמנט" value={tab} onChange={(etab) => setUi({ etab })} options={[{ v: 'cut', label: 'חתך' }, ...(one ? [{ v: 'strong' as const, label: 'חוזק' }] : []), ...(js.length ? [{ v: 'joints' as const, label: 'חיבורים', n: bad || js.length, bad: bad > 0 }] : []), { v: 'place', label: 'מיקום' }]} />
    {tab === 'cut' && <>
    <Section title="חתך וחומר" className="cut28">
      <ProfilePick label="פרופיל" value={pr ?? ''} onChange={(v) => A.editElements(ids, { profile: v })} />
      {pr && <NearProfiles ids={ids} profile={pr} />}
      <div className="steel28"><span>פלדה</span><Scale28 label="פלדה" value={mat} options={(['S235', 'S275', 'S355'] as const).map((v) => ({ v, label: v }))} onChange={(v) => A.editElements(ids, { material: v as Steel })} /></div>
      {pr && <Field label="סיבוב החתך"><TurnPick name={pr} value={roll} onChange={(v) => A.editElements(ids, { roll: v })} /></Field>}
      {over && <Btn kind="ghost" onClick={() => A.resetElements(ids)}>חזרה להגדרת המבנה</Btn>}
    </Section>
    {one && obj?.gen === 'shed' && dimensions18(obj, true).length > 0 && <Section title="מידות המבנה באלמנט הזה"><div className="chips"><Context22 key={one.id} id={one.id} /></div></Section>}
    <LevelSection es={es} />
    <TwinPanel ids={ids} es={es} />
    <Section title="בחירת דומים"><div className="chips"><Btn small onClick={() => like((e) => e.profile)}>אותו פרופיל</Btn><Btn small onClick={() => like((e) => e.role)}>אותו תפקיד</Btn></div></Section>
    </>}
    {tab === 'strong' && one && <><Strength e={one} /><Deflection id={one.id} />{!m.memberReports.get(one.id) && <p className="note">התוצאות מוצגות כאן אחרי האנליזה והבדיקה.</p>}</>}
    {tab === 'joints' && <Section title={`מחברים (${js.length})`}>{one && <JointBar e={one} js={js} on={on} />}<ul className="list">{[...js.reduce((g, j) => { const o = j.site.main?.id === one?.id ? j.site.sec : j.site.main, k = `${jointName(j) || 'ללא מחבר'}|${o && o.id !== one?.id ? o.profile : ''}|${jointDot(j, on)}`; g.set(k, [...(g.get(k) ?? []), j]); return g; }, new Map<string, JointState[]>())].map(([k, l]) => { const [name, pr2] = k.split('|'); return <li key={k}><button type="button" onClick={() => openJoint(l[0]!.id)}><Status s={jointDot(l[0]!, on)} /><b>{name}</b><small dir="ltr">{pr2}</small>{l.length > 1 && <em>{l.length}</em>}</button></li>; })}</ul></Section>}
    {tab === 'place' && <><Section title="הזזה והעתקה">
      <div className="row2"><Btn onClick={() => setUi({ tool: { k: 'move', copy: false } })}>הזזה בין נקודות</Btn><Btn onClick={() => setUi({ tool: { k: 'move', copy: true } })}>העתקה בין נקודות</Btn></div>
      <div className="xyz">{(['x', 'y', 'z'] as const).map((k) => <Num key={k} label={k.toUpperCase()} unit="מ׳" scale={1000} step={0.5} value={d[k]} onChange={(v) => setD({ ...d, [k]: v ?? 0 })} />)}</div>
      <Num label="מספר עותקים" unit="" min={1} max={200} value={n} onChange={(v) => setN(Math.round(v ?? 1))} />
      <div className="row2"><Btn disabled={!(d.x || d.y || d.z)} onClick={() => A.moveElements(ids, d, false)}>הזזה</Btn><Btn disabled={!(d.x || d.y || d.z)} onClick={() => A.moveElements(ids, d, true, n)}>העתקה</Btn></div>
    </Section>
    {one && <Section title="קצוות ופיצול">
      {(['a', 'b'] as const).map((e) => <div className="xyz" key={e}><h4>{e === 'a' ? 'התחלה' : 'סוף'}</h4>{(['x', 'y', 'z'] as const).map((k) => <Num key={k} label={k.toUpperCase()} unit="מ׳" scale={1000} step={0.1} value={one[e][k]} onChange={(v) => v !== undefined && A.moveEnd(one.id, e, { ...one[e], [k]: v })} />)}</div>)}
      <Num label="מרחק מההתחלה" unit="מ׳" scale={1000} step={0.5} optional value={at} min={100} max={Math.max(100, L - 100)} onChange={setAt} />
      <div className="row2"><Btn disabled={at === undefined} onClick={() => at !== undefined && A.splitElement(one.id, at)} title="שני אלמנטים נפרדים">פיצול</Btn><Btn disabled={at === undefined} onClick={() => at !== undefined && A.addSplices(one.id, [at])} title="האלמנט נשאר אחד ומקבל מחבר המשך">חיבור המשך</Btn></div>
      {one.objId && <p className="note">שינוי מיקום של אלמנט ממבנה הופך אותו לאלמנט חופשי. שאר המבנה ממשיך להתעדכן.</p>}
    </Section>}</>}
    <EditTools ids={ids} one={one} joints={js.length} />
  </>;
}

/** מפלס הקורה: מה נשאר במקום כשמחליפים פרופיל */
function LevelSection({ es }: { es: Elem[] }) {
  const l = es.filter((e) => isFlat(e) && e.role !== 'brace' && e.role !== 'web'); if (!l.length || l.length !== es.length) return null;
  const free = l.every((e) => !e.objId), hold = same(l.map((e) => e.hold ?? 'axis')), ids = l.map((e) => e.id), one = same(l.map((e) => Math.round(levelOf(e, e.hold) * 10) / 10)), top = same(l.map((e) => Math.round(levelOf(e, 'top') * 10) / 10)), ax = same(l.map((e) => Math.round(e.a.z * 10) / 10)), low = same(l.map((e) => Math.round(levelOf(e, 'bottom') * 10) / 10)), m = (z: number | null | undefined) => (z === null || z === undefined ? 'שונה' : `+${(z / 1000).toFixed(3)}`);
  return <Section title="מפלס הקורה"><div className="lev30 col"><span>פנים עליונים</span><bdi dir="ltr">{m(top)}</bdi><span>ציר</span><bdi dir="ltr">{m(ax)}</bdi><span>תחתית</span><bdi dir="ltr">{m(low)}</bdi></div>
    {free ? <><Seg label="מה נשאר במפלס כשמחליפים פרופיל" value={hold ?? 'axis'} options={[{ v: 'top', label: 'פנים עליונים' }, { v: 'axis', label: 'ציר' }, { v: 'bottom', label: 'תחתית' }]} onChange={(v) => A.holdElements(ids, v === 'axis' ? undefined : (v as 'top' | 'bottom'))} /><Num label="מפלס" unit="מ׳" scale={1000} step={0.05} value={one ?? undefined} onChange={(v) => v !== undefined && A.levelElements(ids, v)} /></> : <p className="note">בקורות השלד של בניין ופלטפורמה הפנים העליונים נשארים במפלס גם אחרי החלפת פרופיל.</p>}</Section>;
}

// ───────── ציור ─────────
const DRAW: Record<string, { profile: string; vertical?: boolean }> = { beam: { profile: 'IPE200' }, column: { profile: 'HEA200', vertical: true }, rafter: { profile: 'IPE240' }, brace: { profile: 'SHS80x5' }, purlin: { profile: 'Z200x80x20x2' }, girt: { profile: 'Z200x80x20x2' }, chord: { profile: 'SHS100x5' }, web: { profile: 'SHS60x4' }, post: { profile: 'CHS42.4x3', vertical: true }, rail: { profile: 'CHS42.4x3' } };
const lastDraw: Record<string, string> = {};
export function startDraw(role: Role) { const d = DRAW[role] ?? DRAW.beam!, lv = Math.max(0, ...get().p.grid.levels.map((l) => l.z)); setUi({ ws: 'model', sel: [], objId: null, jointId: null, tool: { k: 'draw', role, profile: lastDraw[role] ?? d.profile, vertical: !!d.vertical, height: role === 'post' ? 1100 : lv || 4000 } }); }
function DrawPanel({ t }: { t: Extract<Tool, { k: 'draw' }> }) {
  const m = useStore((s) => s.m), ui = useStore((s) => s.ui), lv = [...new Set([0, ...m.elems.flatMap((e) => (e.role === 'column' ? [Math.round(e.a.z), Math.round(e.b.z)] : [])), ...get().p.grid.levels.map((l) => l.z)])].sort((a, b) => a - b).slice(0, 14), set = (x: Partial<typeof t>) => setUi({ tool: { ...t, ...x } });
  return <>
    <header className="ph"><h2>ציור חופשי</h2><p>האלמנטים מתחברים לבד במקום שבו הם נפגשים.</p></header>
    <Section title="מה מציירים">
      <Select<Role> label="תפקיד" value={t.role} options={(Object.keys(DRAW) as Role[]).map((r) => ({ v: r, label: ROLE_NAME[r] }))} onChange={startDraw} hint="קובע איזה מחבר ייבחר" />
      <ProfilePick label="פרופיל" value={t.profile} onChange={(v) => { lastDraw[t.role] = v; set({ profile: v }); }} />
      <Seg label="שיטת ציור" value={t.vertical ? 'v' : 'l'} options={[{ v: 'l', label: 'בין שתי נקודות' }, { v: 'v', label: 'אנכי בלחיצה' }]} onChange={(v) => set({ vertical: v === 'v' })} />
      {t.vertical && <Num label="גובה" unit="מ׳" scale={1000} step={0.5} min={100} max={60000} value={t.height} onChange={(v) => v && set({ height: v })} />}
    </Section>
    <Section title="מפלס העבודה"><Num label="גובה המישור" unit="מ׳" scale={1000} step={0.5} value={ui.level} onChange={(v) => setUi({ level: v ?? 0 })} /><div className="chips">{lv.map((z) => <Btn small key={z} on={ui.level === z} onClick={() => setUi({ level: z })}>{mtr(z)}</Btn>)}</div></Section>
    <Btn kind="main" onClick={() => setUi({ tool: null })}>סיום ציור</Btn>
    <p className="note">משקל {getProfile(t.profile).family ? he(massPerMeter(getProfile(t.profile), 7850), 1) : ''} ק"ג למטר. ההצמדה תופסת קצוות, אמצעים, מפגשי צירים ונקודות לאורך אלמנט.</p>
  </>;
}
