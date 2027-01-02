import { PanelHead } from '../ui/inspector';
import { RibbonIcon, type RibbonGlyph } from '../shell/RibbonIcon';
import { Blocked } from './Blocked';
import { useEffect, useMemo, useState } from 'react';
import { allTables, KIND_NAME, nesting, productionZip, sheetSet, type PackParts, type SheetKind } from '../../drawing/set';
import { commitNumbering } from '../../fab/marks';
import { toXlsx, type Table } from '../../fab/export';
import type { NestSheet } from '../../fab/nesting';
import { cutPlans } from '../../fab/bom';
import { nestSheetDxf } from '../../fab/nesting';
import { approvalOf } from '../../approval';
import { statuses } from '../../checks/centre';
import { STATE_NAME } from '../../checks/coverage';
import { approve, revokeApproval } from '../actions';
import { deliver } from '../deliver';
import { commit, fabrication, get, releaseRefusals, setUi, shownInput, toast, useStore, useWhy } from '../store';
import { Btn, Check, Section, Seg, Text } from '../ui/kit';
import { he } from '../ui/text';
import {CoreReviewPanel} from './CoreReviewPanel';
import { ExternalBox } from './ExternalBox';

const KIND_ICON: Record<SheetKind, RibbonGlyph> = { erection: 'erection', assembly: 'assembly', part: 'part', joint: 'bolts' };
type Tab = 'pack' | 'lists' | 'nest';
export function MakePanel() {
  const [tab, setTab] = useState<Tab>('pack'), focus = useStore((s) => s.ui.focus), m = useStore((s) => s.m), hasCore=useStore(s=>Object.values(s.p.joints).some(c=>c.coreCuts?.length)), has = m.elems.length > 0; useEffect(() => { if (focus?.startsWith('make:')) { setTab(focus.slice(5) as Tab); setUi({ focus: null }); } }, [focus]);
  if(hasCore)return <><header className="ph"><h2>ייצור · ביקורת גאומטרית</h2><p>פעולות ליבה מאותה גאומטריה.</p></header><CoreReviewPanel/></>;
  return <><PanelHead icon="pack" title="ייצור" sub="שרטוטים, קובצי חיתוך ורשימות, ישירות מהמודל." />
    {!has ? <p className="note">אין עדיין מודל להפיק ממנו.</p> : <><Seg<Tab> label="תוצרים" value={tab} options={[{ v: 'pack', label: 'חבילה' }, { v: 'lists', label: 'רשימות' }, { v: 'nest', label: 'חיתוך' }]} onChange={setTab} />{tab === 'pack' ? <Pack /> : tab === 'lists' ? <Lists /> : <Nest />}</>}</>;
}
const PACK: [keyof PackParts, string, string][] = [['drawings', 'שרטוטים', 'PDF של הרכבה, מכלולים, חלקים ומחברים'], ['plates', 'פלטות ללייזר', 'DXF ביחס 1:1 לכל סימון'], ['profiles', 'פרופילים', 'DXF של כל פאה עם הקדחים והחיתוכים'], ['nest', 'סידור על לוחות', 'DXF לכל לוח גלם'], ['gutters', 'מזחלות', 'פריסה וקווי כיפוף'], ['lists', 'רשימות באקסל', 'חומר, ברגים, ריתוך וחיתוך מוטות'], ['ifc', 'מודל IFC', 'להעברה לתוכנות אחרות']];
function Pack() {
 const pick21=get().ui.pack21
 useEffect(()=>{if(pick21)setUi({pack21:undefined})},[])
  const p = useStore(shownInput), m = useStore((s) => s.m), env = useStore((s) => s.env), busy = useStore((s) => s.busy), [want, setWant] = useState<PackParts>(pick21?{drawings:false,plates:pick21==='plates',profiles:pick21==='profiles',nest:false,gutters:false,lists:false,ifc:false}:{ drawings: true, plates: true, profiles: true, nest: true, gutters: true, lists: true, ifc: false }), [step, setStep] = useState(''), why = useWhy('production'), soft = useWhy('draft');
  const fab = useMemo(fabrication, [m, p]), refs = useMemo(() => sheetSet(p, m, fab), [m, p]), count = (k: SheetKind) => refs.filter((r) => r.kind === k).length, prov = fab.parts.some((x) => x.provisional);
  const run = async (kind: 'draft' | 'production') => { setStep('מתחיל'); try { await deliver(kind, (r) => `${r.p.meta.name} - ${kind === 'draft' ? '' : 'ייצור '}מהדורה ${r.p.revision.current}.zip`, 'application/zip', (r) => productionZip(r, kind === 'draft' ? { ...want, drawings: true, lists: true, ifc: true } : want, setStep)); toast(kind === 'draft' ? 'הטיוטה ירדה' : 'חבילת הייצור ירדה'); } catch (e) { toast(`ההפקה נכשלה: ${(e as Error).message}`, true); } setStep(''); };
  return <>
    <Section title="שרטוטים"><div className="tiles">{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => { const n = count(k); return <button type="button" key={k} disabled={!n} onClick={() => setUi({ dialog: 'sheets', sheetId: refs.find((r) => r.kind === k)?.id ?? null })}><RibbonIcon name={KIND_ICON[k]} size={28} /><b>{n}</b>{KIND_NAME[k]}</button>; })}</div></Section>
    <Section title="טיוטה למתכנן">
      {soft ? <Blocked why={soft} lead="" /> : <p className="note">שרטוטים, רשימות ומודל IFC, מסומנים כטיוטה. בלי קובצי חיתוך.</p>}
      <Btn kind={why ? 'main' : undefined} disabled={!!soft || busy || !!step} busy={!!step} onClick={() => run('draft')}>הורדת טיוטה</Btn>
    </Section>
    <ExternalBox />
    <ApprovalBox />
    <Section title="חבילת ייצור">
      {why && <div className="alert bad"><Blocked why={why} lead="" /></div>}
      {PACK.filter(([k]) => k !== 'gutters' || env.gutters.length).map(([k, l, h]) => <Check key={k} label={l} hint={h} value={want[k]} onChange={(v) => setWant({ ...want, [k]: v })} />)}
      <Btn kind="main" disabled={!!why || busy || !!step || !Object.values(want).some(Boolean)} busy={!!step} onClick={() => run('production')}>{step ? `${step}…` : 'הורדת חבילת ZIP'}</Btn>
      <p className="note">בודקים קובץ DXF ראשון בתוכנת המכונה לפני חיתוך סדרה.</p>
    </Section>
    <Section title="מספור ומהדורה"><p className="note">{prov ? 'הסימונים זמניים ועשויים להשתנות עם המודל. קיבוע שומר אותם גם אחרי שינויים.' : 'הסימונים מקובעים. חלק שהשתנה מקבל סימון חדש.'}</p><div className="row2"><Btn on={!prov} disabled={busy || !!get().failed} onClick={() => { const q = get(), f = fabrication(); commit((x) => ({ ...x, marks: commitNumbering(q.p, f) })); toast('המספור קובע', false, true); }}>קיבוע מספור</Btn><Btn onClick={() => { const next = String.fromCharCode(p.revision.current.charCodeAt(0) + 1); commit((x) => ({ ...x, revision: { ...x.revision, current: next, log: [...x.revision.log, { rev: next, date: new Date().toLocaleDateString('he-IL').replace(/\./g, '.'), note: 'עדכון', status: 'draft' }] } })); toast(`מהדורה ${next}`, false, true); }} disabled={p.revision.current >= 'Z'}>מהדורה חדשה ({p.revision.current})</Btn></div></Section>
  </>;
}
/** אישור אחד לכל המהדורה. מוצג גם מה התוכנה לא השלימה, כדי שהמאשר יידע על מה הוא חותם. */
function ApprovalBox() {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), env = useStore((s) => s.env), busy = useStore((s) => s.busy), hard = useStore((s) => releaseRefusals(s, 'production').some((r) => r.code !== 'NOT_APPROVED')), a = approvalOf(p), open = useMemo(() => statuses(p, m, env).filter((c) => c.id !== 'geometry' && c.state !== 'pass' && c.state !== 'na'), [p, m, env]);
  const [by, setBy] = useState(p.approval?.by ?? p.settings.approvedBy), [license, setLicense] = useState(p.approval?.license ?? ''), [ref, setRef] = useState('');
  if (a) return <Section title={`אישור מהדורה ${a.rev}`}><p><b>{a.by}</b>{a.license && `, רישיון ${a.license}`}</p><p className="note">{a.ref}. {new Date(a.at).toLocaleDateString('he-IL')}. כל שינוי במודל או בנתונים מבטל את האישור.</p><Btn small kind="ghost" onClick={revokeApproval}>ביטול האישור</Btn></Section>;
  return <Section title={`אישור מהדורה ${p.revision.current}`}>
    {p.approval&&!a&&<p role="alert" className="alert bad">האישור הקודם אינו תקף לגרסת הייצור הנוכחית. לפני אישור מחדש יש להשוות את רשימות החיתוך, סימוני המכלולים ומיקום התפרים.</p>}
    {hard ? <p className="note">אפשר לרשום אישור אחרי שאין בעיות חוסמות, ואחרי שלכל בדיקה פתוחה צורף חישוב.</p> : <>
      <p>התוכנה לא השלימה את הבדיקות האלה. הן נסגרו בחישובים שצורפו:</p><ul className="dots">{open.map((c) => <li key={c.id}>{c.name}: {STATE_NAME[c.state]}</li>)}</ul>
      <Text label="שם המתכנן" value={by} onChange={setBy} /><Text label="מספר רישיון" value={license} onChange={setLicense} /><Text label="אסמכתא" value={ref} placeholder="מסמך החישובים ותאריך" onChange={setRef} />
      <Btn disabled={busy} onClick={() => { try { approve({ by, license, ref }); toast(`האישור למהדורה ${p.revision.current} נרשם`, false, true); } catch (e) { toast((e as Error).message, true); } }}>רישום אישור המתכנן</Btn>
    </>}
  </Section>;
}
function Lists() {
  const p = useStore(shownInput), busy = useStore((s) => s.busy), why = useWhy('draft'), draft = useWhy('production'), m = useStore((s) => s.m), env = useStore((s) => s.env), ts = useMemo(() => allTables(p, m, fabrication(), env).filter((t) => t.rows.length), [p, m, env]);
  return <><Btn kind="main" disabled={!!why || busy} onClick={() => deliver('best', (r) => `${r.p.meta.name} - רשימות.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', (r) => toXlsx(r, ts, r.p.meta.name)).catch(refused)}>הורדה לאקסל</Btn>{why ? <Blocked why={why} /> : draft && <p className="shut">הקובץ יורד כטיוטה. {draft}</p>}{ts.map((t, i) => <Section key={t.name} title={`${t.name} (${t.rows.length})`} open={i === 0}><TableView t={t} /></Section>)}</>;
}
const TableView = ({ t }: { t: Table }) => <div className="scroll"><table><thead><tr>{t.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{t.rows.slice(0, 200).map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}><bdi>{typeof c === 'number' ? he(c, 2) : c}</bdi></td>)}</tr>)}</tbody></table>{t.rows.length > 200 && <p className="note">מוצגות 200 שורות. הקובץ כולל את כולן.</p>}</div>;
function Nest() {
  const p = useStore(shownInput), busy = useStore((s) => s.busy), why = useWhy('production'), m = useStore((s) => s.m), [r, setR] = useState<{ m: unknown; p: unknown; n: ReturnType<typeof nesting> } | null>(null), [run, setRun] = useState(false), bars = useMemo(() => cutPlans(fabrication(), p), [p, m]), fresh = r && r.m === m && r.p === p ? r.n : null;
  const go = () => { setRun(true); setTimeout(() => { const n = nesting(p, m, fabrication()); setR({ m, p, n }); setRun(false); }, 30); };
  return <>
    <Section title="פלטות על לוחות">{!fresh ? <Btn kind="main" busy={run} onClick={go}>{run ? 'מסדר…' : `סידור על לוחות ${p.settings.sheetW}×${p.settings.sheetH}`}</Btn> : <><p className="note">{fresh.sheets.length} לוחות, ניצול ממוצע {Math.round((fresh.sheets.reduce((a, s) => a + s.util, 0) / (fresh.sheets.length || 1)) * 100)}%.{fresh.unplaced.length ? ` ${fresh.unplaced.length} סימונים לא הונחו: ${fresh.unplaced.map((u) => `${u.mark} (${u.reason})`).join(', ')}` : ''}</p>{fresh.sheets.map((s) => <NestSvg key={s.id} s={s} margin={fresh.opts.margin} name={p.meta.name} shut={!!why || busy} />)}{why && <Blocked why={why} />}</>}</Section>
    <Section title="חיתוך מוטות">{bars.map((b) => <div className="bars" key={b.profile + b.material}><h4><bdi>{b.profile}</bdi><small>{b.bars.length} מוטות, ניצול {Math.round(b.utilization * (b.utilization <= 1 ? 100 : 1))}%</small></h4>{b.tooLong.length > 0 && <p className="bad-t">{b.tooLong.map((t) => t.mark).join(', ')} ארוכים ממוט הגלם</p>}{b.bars.slice(0, 12).map((q, i) => <div className="barr" key={i} dir="ltr" title={`${q.stock} מ"מ, שארית ${Math.round(q.waste)}`}>{q.cuts.map((c, k) => <i key={k} style={{ width: `${(c.length / q.stock) * 100}%` }}><span>{c.mark}</span></i>)}</div>)}{b.bars.length > 12 && <p className="note">ועוד {b.bars.length - 12} מוטות. הפירוט המלא באקסל.</p>}</div>)}</Section>
  </>;
}
const refused = (e: Error) => toast(`הקובץ לא הופק: ${e.message}`, true);
const NestSvg = ({ s, margin, name, shut }: { s: NestSheet; margin: number; name: string; shut: boolean }) => <figure className="nest"><svg viewBox={`0 0 ${s.w} ${s.h}`} role="img" aria-label={`לוח ${s.id}`}><rect width={s.w} height={s.h} />{s.items.map((it, i) => <g key={i}><polygon points={it.poly.map((q) => `${q.x},${s.h - q.y}`).join(' ')} />{it.holes.map((h, k) => <circle key={k} cx={h.x} cy={s.h - h.y} r={h.d / 2} />)}<title>{it.mark}</title></g>)}</svg><figcaption>לוח {s.id}: {s.material}, {s.t} מ"מ, {Math.round(s.util * 100)}%<button type="button" className="lnk" disabled={shut} onClick={() => deliver('production', () => `${name} לוח ${s.id}.dxf`, 'application/dxf', (r) => nestSheetDxf(r, s, margin)).catch(refused)}>DXF</button></figcaption></figure>;
