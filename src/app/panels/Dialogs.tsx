import {usePlateMeasure} from './PlateMeasure'
import {scan,inspectPlates,reviewPdf} from '../../drawing/review15'
import {parseProject,pickFile} from '../files'
import {getProfile} from '../../profiles/library'
import { useEffect, useMemo, useRef, useState } from 'react';
import { sheetToDxf } from '../../drawing/dxf';
import { deliver } from '../deliver';
import { KIND_NAME, setPdf, sheetSet, type SheetKind } from '../../drawing/set';
import { sheetToSvg } from '../../drawing/svg';
import type { Settings } from '../../model/types';
import { buildStructure, defaultParams, GENERATORS } from '../../structures';
import * as A from '../actions';
import { readLogo } from '../files';
import { commit, fabrication, setUi, shownInput, toast, useStore, useWhy } from '../store';
import { Btn, Field, Modal, Num, Section, Select, Text } from '../ui/kit';
import { parseSpans, showSpans } from '../ui/text';
import { startDraw } from './ModelPanel';

const close = () => setUi({ dialog: null, focus: null });

// ───────── בחירת מבנה ─────────
const icons = new Map<string, string[]>();
/** איור המבנה נוצר מאותו מודל שייכנס לפרויקט */
export function GenIcon({ gen }: { gen: string }) {
  const g = GENERATORS.find((x) => x.key === gen)!;
  if (!icons.has(gen)) {
    const el = buildStructure({ id: 'i', gen, name: '', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: defaultParams(g) }).elems, pr = (q: { x: number; y: number; z: number }) => [q.x * 0.87 - q.y * 0.62, -q.z * 1.05 - q.x * 0.24 - q.y * 0.34], l = el.map((e) => ({ r: e.role, a: pr(e.a), b: pr(e.b) })), xs = l.flatMap((e) => [e.a[0]!, e.b[0]!]), ys = l.flatMap((e) => [e.a[1]!, e.b[1]!]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = Math.min(150 / (Math.max(...xs) - x0 || 1), 86 / (Math.max(...ys) - y0 || 1)), dx = (160 - k * (Math.max(...xs) - x0)) / 2, dy = 92 - k * (Math.max(...ys) - y0);
    const d = (f: (r: string) => boolean) => l.filter((e) => f(e.r)).map((e) => `M${(dx + (e.a[0]! - x0) * k).toFixed(1)} ${(dy + (e.a[1]! - y0) * k).toFixed(1)}L${(dx + (e.b[0]! - x0) * k).toFixed(1)} ${(dy + (e.b[1]! - y0) * k).toFixed(1)}`).join(''), thin = (r: string) => ['purlin', 'girt', 'brace', 'web', 'tread', 'rail', 'post'].includes(r); icons.set(gen, [d(thin), d((r) => !thin(r))]);
  }
  const [t, m] = icons.get(gen)!; return <svg viewBox="0 0 160 96" aria-hidden><path className="thin" d={t} /><path d={m} /></svg>;
}
export function Gallery() { return <Modal wide title="הוספת מבנה" onClose={close}><GenGrid /></Modal>; }
export const GenGrid = () => <div className="gens">{GENERATORS.map((g) => <button type="button" key={g.key} onClick={() => A.addStructure(g.key)}><GenIcon gen={g.key} /><b>{g.name}</b><small>{g.desc}</small></button>)}<button type="button" className="free" onClick={() => { setUi({ dialog: null }); startDraw('column'); }}><svg viewBox="0 0 160 96" aria-hidden><path className="thin" d="M20 84H140M20 60H140M50 92V30M110 92V30" /><path d="M50 84V26H110" /><circle cx="110" cy="26" r="5" /></svg><b>ציור חופשי</b><small>עמודים, קורות ואלכסונים בכל צורה, על צירים שקובעים</small></button></div>;

// ───────── הגדרות ─────────
export function SettingsDialog() {
  const p = useStore((s) => s.p), s = p.settings, set = (x: Partial<Settings>, key = '') => commit((q) => ({ ...q, settings: { ...q.settings, ...x } }), key), meta = (k: keyof typeof p.meta) => (v: string) => commit((q) => ({ ...q, meta: { ...q.meta, [k]: v } })), [stock, setStock] = useState<string | null>(null), [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'auto');
  return <Modal wide title="הגדרות" onClose={close}><div className="cols">
    <div><Section title="פרויקט"><Text label="שם" value={p.meta.name} onChange={meta('name')} /><Text label="מספר" value={p.meta.number} onChange={meta('number')} /><Text label="לקוח" value={p.meta.client} onChange={meta('client')} /><Text label="כתובת" value={p.meta.address} onChange={meta('address')} /></Section>
      <Section title="המפעל, כפי שיופיע בשרטוטים"><Text label="שם המפעל" value={s.plant.name} onChange={(name) => set({ plant: { ...s.plant, name } })} /><Text label="פרטים" value={s.plant.details} placeholder="טלפון, כתובת" onChange={(details) => set({ plant: { ...s.plant, details } })} /><Field label="לוגו"><div className="logo">{s.plant.logo && <img src={s.plant.logo} alt="לוגו המפעל" />}<Btn small onClick={async () => { try { const l = await readLogo(); if (l) set({ plant: { ...s.plant, logo: l } }); } catch (e) { toast((e as Error).message, true); } }}>{s.plant.logo ? 'החלפה' : 'בחירת תמונה'}</Btn>{s.plant.logo && <Btn small kind="ghost" onClick={() => { const { logo: _, ...r } = s.plant; set({ plant: r }); }}>הסרה</Btn>}</div></Field><Text label="שרטט" value={p.meta.drawnBy} onChange={meta('drawnBy')} /><Text label="בדק" value={s.checkedBy} onChange={(checkedBy) => set({ checkedBy })} /><Text label="מתכנן מאשר" value={s.approvedBy} onChange={(approvedBy) => set({ approvedBy })} /></Section></div>
    <div><Section title="גימור"><Text label="גימור" value={s.finish} onChange={(finish) => set({ finish })} /></Section>
      <Section title="חומר גלם"><Field label="אורכי מוטות"><span className="num wide"><input dir="ltr" aria-label="אורכי מוטות" value={stock ?? showSpans(s.stockLengths)} onChange={(e) => setStock(e.target.value)} onBlur={() => { const a = stock === null ? null : parseSpans(stock); if (a) A.setStock([...new Set(a)].sort((x, y) => x - y)); setStock(null); }} /><em>מ׳</em></span></Field><Num label="עובי מסור" min={0} max={10} step={0.5} value={s.kerf} onChange={(v) => v !== undefined && set({ kerf: v }, 'kerf')} /><Num label="אורך לוח פלדה" min={500} max={12000} step={500} value={s.sheetW} onChange={(v) => v && set({ sheetW: v }, 'sw')} /><Num label="רוחב לוח פלדה" min={300} max={3000} step={250} value={s.sheetH} onChange={(v) => v && set({ sheetH: v }, 'sh')} /><Num label="שוליים ומרווח" min={0} max={50} value={s.nestMargin} onChange={(v) => v !== undefined && set({ nestMargin: v }, 'nm')} /></Section>
      <Section title="תצוגה"><Select label="גיליון הרכבה" value={s.paper} options={[{ v: 'A3', label: 'A3' }, { v: 'A4', label: 'A4' }]} onChange={(paper) => set({ paper })} /><Select label="ערכת צבעים" value={theme} options={[{ v: 'auto', label: 'לפי המחשב' }, { v: 'light', label: 'בהירה' }, { v: 'dark', label: 'כהה' }]} onChange={(v) => { setTheme(v); applyTheme(v); }} /></Section></div>
  </div></Modal>;
}
/** ברירת המחדל היא רקע לבן. מפתח חדש: הקודם נשמר בכל הפעלה גם בלי שמישהו בחר */
const THEME = 'k27-look';
export const savedTheme = (): string => { try { const t = localStorage.getItem(THEME); return t && ['auto', 'light', 'dark'].includes(t) ? t : 'light'; } catch { return 'light'; } };
export function applyTheme(v: string) { if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; try { localStorage.setItem(THEME, v); } catch { /* אין אחסון */ } window.dispatchEvent(new Event('themechange')); }

// ───────── שרטוטים ─────────
export function SheetsDialog() {
  const p = useStore(shownInput), m = useStore((s) => s.m), ui = useStore((s) => s.ui), calcBusy = useStore((s) => s.busy), why = useWhy('draft'), draft = useWhy('production'), refs = useMemo(() => sheetSet(p, m, fabrication()), [p, m]), i = Math.max(0, refs.findIndex((r) => (ui.sheetId ? r.id === ui.sheetId : r.kind === ui.focus?.slice(7)))), r = refs[i], [q, setQ] = useState(''), [busy, setBusy] = useState(false), [z, setZ] = useState({ k: 1, x: 0, y: 0 }), drag = useRef<number[] | null>(null), pane = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => { try { return r ? sheetToSvg(r.make()) : ''; } catch (e) { return `<p>השרטוט לא נוצר: ${(e as Error).message}</p>`; } }, [r]);

  const [mode,modeTo]=useState(0),[progress,step]=useState(0),[baseline,baseTo]=useState(''),[overlay,toggle]=useState(true)
  const [review,report]=useState<Awaited<ReturnType<typeof scan>>>()
  const [err,problem]=useState('')
  const [filter,filterTo]=useState(ui.focus?.startsWith('sheets:')?ui.focus.slice(7):'')
  const key='kayan15.base.'+p.id
  const plates=useMemo(()=>{if(mode!==2)return [];try{return inspectPlates(m,fabrication())}catch{return []}},[mode,m])
  const stock=Math.max(p.settings.stockLength,...p.settings.stockLengths)
  const long=fabrication().parts.filter(t=>getProfile(t.profile).family!=='PL'&&t.length>stock+.001)
  const grouped=Array.from(new Set(long.map(t=>t.mark))).map(mark=>({part:long.find(t=>t.mark===mark)!,qty:long.filter(t=>t.mark===mark).length}))
  const delta=review?.deltas.find(t=>t.id===r?.id)
  const plate=plates.find(t=>t.id===r?.id)
  const warnings=r&&review?.warnings.get(r.id)
  const choose=(id:string)=>{setUi({sheetId:id});setZ({k:1,x:0,y:0})}
  const show=refs.filter(x=>(!filter||x.kind===filter)&&(!q||[x.number,x.id,x.title,x.sub].join(' ').toLowerCase().includes(q.toLowerCase()))&&
    (mode===0||(mode===1&&(!review||review.warnings.has(x.id)))||(mode===2&&plates.some(t=>t.id===x.id))||(mode===3&&(!baseline||review?.deltas.some(t=>t.id===x.id)))))
  const go=(d:number)=>{const n=show.indexOf(r);const x=show[n<0?0:(n+d+show.length)%show.length];if(x)choose(x.id)}
  const change=(n:number)=>{modeTo(n);filterTo('');setQ('');problem('');toggle(true);if(n===2){const x=refs.find(x=>x.kind==='part'&&fabrication().parts.some(y=>'P-'+y.mark===x.id&&getProfile(y.profile).family==='PL'));if(x)choose(x.id)}}
  useEffect(()=>{report(undefined);baseTo('')},[p,m])
  const run=async(kind:string)=>{
    setBusy(true);step(0);problem('')
    try{
     if(kind==='save'){if(localStorage.getItem(key)&&!confirm('להחליף את מהדורת הייחוס השמורה בדפדפן?'))return
      localStorage.setItem(key,JSON.stringify({p,at:new Date().toLocaleString('he-IL')}));report(undefined);baseTo('');problem('מהדורת הייחוס נשמרה בדפדפן זה');return}
     let label='',old
     if(kind==='file'){const file=await pickFile('.k27');if(!file)return;old=parseProject(await file.text());label=file.name}
     if(kind==='local'){const raw=localStorage.getItem(key);if(!raw)throw Error('טרם נשמרה מהדורת ייחוס לפרויקט זה');const data=JSON.parse(raw);old=parseProject(JSON.stringify(data.p));label=data.at}
     if(old&&old.id!==p.id)throw Error('קובץ הייחוס שייך לפרויקט אחר')
     const data=await scan(refs,fabrication().parts,old,step);report(data);baseTo(label)
     const first=old?data.deltas.find(t=>t.svg)?.id:[...data.warnings.keys()][0];if(first)choose(first)
    }catch(e){problem((e as Error).message)}finally{setBusy(false);step(0)}
  }
  const changes=async()=>{if(!review||!baseline)return;setBusy(true);try{await deliver('draft',()=> 'Changes.pdf','application/pdf',rel=>reviewPdf(rel,refs,review.deltas,p.meta.name+' / '+baseline))}catch(e){problem((e as Error).message)}finally{setBusy(false)}}
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; if (e.key === 'ArrowLeft' || e.key === 'PageDown') go(1); else if (e.key === 'ArrowRight' || e.key === 'PageUp') go(-1); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  useEffect(() => { document.querySelector('.sheets [aria-current=true]')?.scrollIntoView({ block: 'nearest' }); }, [r]);
  useEffect(() => { const el = pane.current; if (!el) return; const w = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(), mx = e.clientX - b.left - b.width / 2, my = e.clientY - b.top - b.height / 2; setZ((s) => { const k = Math.min(12, Math.max(1, s.k * Math.exp(-e.deltaY * 0.0016))), f = k / s.k; return k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: mx - (mx - s.x) * f, y: my - (my - s.y) * f }; }); }; el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w); }, []);
  const pdf = async (all: boolean) => { if (!r) return; setBusy(true); await new Promise((f) => setTimeout(f, 30)); try { const l = all ? refs.filter((x) => x.kind === r.kind) : [r]; await deliver('best', () => (all ? `${p.meta.name} - ${KIND_NAME[r.kind]}.pdf` : `${r.number}.pdf`), 'application/pdf', (rel) => setPdf(rel, l)); } catch (e) { toast(`הקובץ לא הופק: ${(e as Error).message}`, true); } setBusy(false); };
  const dxf = () => { if (r) void deliver('best', () => `${r.number}.dxf`, 'application/dxf', (rel) => sheetToDxf(rel, r.make())).catch((e: Error) => toast(`הקובץ לא הופק: ${e.message}`, true)); }, shut = !!why || calcBusy;
  const missing=mode===2?(p.reviewDims??[]).filter(d=>!plates.some(t=>t.mark===d.mark)&&!fabrication().parts.some(t=>t.id===d.part)):[]
  const measure=usePlateMeasure(p,r,mode===2,shut||busy)
  return <Modal wide title={'מרכז שרטוטים   /   '+p.meta.name} onClose={close}><div className="sheets s15">
    <nav><div className="head15"><small>DRAWING STUDIO　 /　 16.0</small><strong>{refs.length} גיליונות</strong><div>{['גיליונות','בקרת איכות','פלטות','מהדורות'].map((v,k)=><button type="button" key={v} disabled={busy} aria-pressed={mode===k} onClick={()=>change(k)}>{v}</button>)}</div></div>
    {mode===0&&<div className="chips15"><button aria-pressed={!filter} onClick={()=>filterTo('')}>הכול</button>{(Object.keys(KIND_NAME) as SheetKind[]).map(k=><button key={k} aria-pressed={filter===k} onClick={()=>filterTo(filter===k?'':k)}>{KIND_NAME[k]} · {refs.filter(t=>t.kind===k).length}</button>)}</div>}
    {mode===1&&<div className="card15"><b>בדיקת קריאות ומלאי</b><p>חפיפות טקסט, גבולות ומידות שחוצות קו.</p><button disabled={busy} onClick={()=>run('audit')}>סריקת כל הגיליונות</button>{review&&<p>{review.warnings.size} גיליונות עם התרעות מתוך {refs.length}</p>}
    <b>מלאי עד {stock} מ״מ • {long.length} חריגות</b>{grouped.map(({part:t,qty})=><button key={t.id} onClick={()=>{change(0);choose('P-'+t.mark)}}>{t.mark} · {t.profile} · {+t.length.toFixed(2)} מ״מ × {qty}</button>)}</div>}
    {mode===2&&<div className="card15"><b>קריאה חוזרת NC1</b><p>{plates.filter(t=>!t.issue).length} מתוך {plates.length} טיפוסים תואמים בבדיקה פנימית של מעטפת, עובי וקדחים. אין אישור מכונה.</p>{!!p.reviewDims?.length&&<p>מידות ביקורת בפרויקט · {p.reviewDims.length}</p>}{missing.map((d,j)=><button key={j} disabled={shut||busy} onClick={()=>{if(confirm('להסיר את המידה שנותקה?'))commit(x=>({...x,reviewDims:x.reviewDims?.filter(t=>t!==d)}))}}>ייחוס חסר · {d.mark} · {d.value} מ״מ · הסרה</button>)}</div>}
    {mode===3&&<div className="card15"><b>השוואה לפי מזהה גיליון</b><p>שומרים בסיס, עורכים את המודל ומשווים. אפשר לבחור גם קובץ קודם מאותו פרויקט.</p>
    <button disabled={busy||shut} onClick={()=>run('save')}>שמירת בסיס בדפדפן</button><button disabled={busy} onClick={()=>run('local')}>השוואה לבסיס השמור</button><button disabled={busy} onClick={()=>run('file')}>השוואה לקובץ K27</button>
    {baseline&&review&&<><p>{baseline} · {review.deltas.length} שינויים גרפיים או שינויי תוכן. אין להסיק מהם לבדם על שינוי בייצור.</p><details className="length15"><summary>שינויי אורך במופעים תואמים · {review.lengths.length}</summary>{review.lengths.map(v=><p key={v.id} dir="ltr">{v.id} · {v.mark}<br/>{v.from} → {v.to} mm</p>)}</details>{review.deltas.filter(t=>!t.svg).map(x=><div key={x.id}>בוטל · {x.id}</div>)}<button disabled={busy||shut||!review.deltas.length} onClick={changes}>PDF שינויים בלבד</button></>}</div>}
    {busy&&<progress max={refs.length||1} value={progress||undefined}/>}{err&&<p role="status">{err}</p>}
    <input className="txt" placeholder="חיפוש סימון או פרופיל" aria-label="חיפוש שרטוט" value={q} onChange={(e) => setQ(e.target.value)} />{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => { const l = show.filter((x) => x.kind === k); return l.length ? <div key={k}><h4>{KIND_NAME[k]} ({l.length})</h4>{l.map((x) => <button type="button" key={x.id} aria-current={x === r} onClick={() => { setUi({ sheetId: x.id }); setZ({ k: 1, x: 0, y: 0 }); }}><b>{x.kind === 'erection' || x.kind === 'joint' ? x.title : x.number}</b><small>{x.sub}</small>{mode===3&&baseline&&<em>{review?.deltas.find(t=>t.id===x.id)?.state}</em>}{mode===2&&<em>{plates.find(t=>t.id===x.id)?.issue?'לבדיקה':'תואם'}</em>}</button>)}</div> : null; })}{!show.length&&<p>אין גיליונות לסינון הנוכחי</p>}</nav>
    <div className="sheet-m"><div><div className="sheet-t"><b dir="ltr">{r?.id}</b><Btn small onClick={() => go(-1)} title="הקודם">הקודם</Btn><Btn small onClick={() => go(1)} title="הבא">הבא</Btn><span>{r ? `${i + 1} מתוך ${refs.length}` : ''}</span><i /><Btn small kind="ghost" onClick={() => setZ({ k: 1, x: 0, y: 0 })}>גיליון מלא</Btn><Btn small disabled={shut} onClick={dxf}>DXF</Btn><Btn small disabled={shut} busy={busy} onClick={() => pdf(false)}>PDF</Btn><Btn small kind="main" disabled={shut} busy={busy} onClick={() => pdf(true)}>PDF של כל ה{r ? KIND_NAME[r.kind] : ''}</Btn></div>{why ? <p className="shut">צפייה בלבד. {why}</p> : draft && <p className="shut">הקבצים יורדים כטיוטה. {draft}</p>}
      {mode===3&&delta&&<div className="status15"><b>{delta.state} • {delta.note}</b><button onClick={()=>toggle(!overlay)}>{overlay?'הצגת הנוכחי':'סימון שינויים באדום'}</button><span>ההדגשה מופיעה בקובץ השינויים בלבד</span></div>}
      {mode===2&&plate&&<div className="status15"><b>{plate.desc} · {plate.qty} יח׳</b><span>{plate.issue||'מידות וקדחים תואמים'}</span>{plate.holes.map((h,i)=><code dir="ltr" key={i}>Ø{h.d} ({+h.x.toFixed(3)}, {+h.y.toFixed(3)})</code>)}</div>}
      {measure?.tools}
      {mode===1&&warnings&&<div className="status15">{warnings.map((w,i)=><span key={i}>{w.kind==='text-overlap'?'חפיפה':w.kind==='text-outside'?'מחוץ לגבול':'מידה על קו'} · {w.a} {w.b}</span>)}</div>}</div>
      <div className={"sheet-p"+(measure?.active?" choosing151":"")} ref={pane} onPointerDown={(e) => { if(measure?.down(e))return;drag.current = [e.clientX - z.x, e.clientY - z.y]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { measure?.hover(e);if (drag.current && z.k > 1) setZ({ ...z, x: e.clientX - drag.current[0]!, y: e.clientY - drag.current[1]! }); }} onPointerUp={() => { drag.current = null; }} onDoubleClick={() => !measure?.active&&setZ(z.k > 1 ? { k: 1, x: 0, y: 0 } : { k: 2.5, x: 0, y: 0 })}><div style={{ transform: `translate(${z.x}px,${z.y}px) scale(${z.k})` }} dangerouslySetInnerHTML={{ __html: mode===3&&overlay&&delta?.svg?delta.svg:measure?.svg??svg }} /></div></div>
  </div></Modal>;
}
export const HelpDialog = () => <Modal title="קיצורים ועזרה" onClose={close}><table className="keys"><tbody>{[['לחיצה', 'בחירת אלמנט, מחבר או משטח'], ['לחיצה כפולה', 'בחירת כל המבנה'], ['Shift + לחיצה', 'הוספה לבחירה'], ['Shift + גרירה', 'בחירת אזור'], ['גרירה שמאלית', 'סיבוב המבט'], ['גרירה ימנית', 'הזזת המבט'], ['גלגלת', 'קירוב אל הסמן'], ['Ctrl+Z / Ctrl+Y', 'ביטול וחזרה'], ['Ctrl+S / Ctrl+O', 'שמירה ופתיחה'], ['C / B / D / M', 'ציור עמוד, קורה, אלכסון, מדידה'], ['F', 'התאמה למסך'], ['Delete', 'מחיקה'], ['Esc', 'יציאה צעד אחד אחורה']].map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table><p className="note">בכל שדה מספר אפשר לכתוב חישוב, למשל 3*6+0.2. חץ מעלה ומטה משנה בצעד, עם Shift פי עשרה.</p><p className="note">החישובים הם טרום-תכן לפי EN 1993-1-8 בערכים המומלצים, ויש לאשר אותם מול מהנדס. הנספח הלאומי של ת"י 1225 לא היה זמין.</p></Modal>;
