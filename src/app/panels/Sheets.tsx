import { Blocked } from './Blocked';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { approvalOf } from '../../approval';
import { sheetToDxf } from '../../drawing/dxf';
import { inspectPlates, reviewPdf, scan } from '../../drawing/review15';
import { KIND_NAME, setPdf, sheetSet, type SheetKind, type SheetRef } from '../../drawing/set';
import { sheetToSvg } from '../../drawing/svg';
import { getProfile } from '../../profiles/library';
import { deliver } from '../deliver';
import { parseProject, pickFile } from '../files';
import { useNavSlot } from '../shell/slot';
import { commit, fabrication, openJoint, setUi, shownInput, toast, useStore, useWhy } from '../store';
import { Btn, EmptyState, Section, StatusTag } from '../ui';
import { usePlateMeasure } from './PlateMeasure';

/*
 * תצוגת השרטוטים. אותו מסך משמש גם את סביבת השרטוטים וגם את החלון שנפתח מהייצור ומהטלפון,
 * ורק רשימת הגיליונות נמצאת במקום אחר: בעץ או בתוך החלון.
 */
export function useSheets() {
  const p = useStore(shownInput), m = useStore((s) => s.m), id = useStore((s) => s.ui.sheetId), focus = useStore((s) => s.ui.focus), refs = useMemo(() => sheetSet(p, m, fabrication()), [p, m]);
  const i = Math.max(0, refs.findIndex((r) => (id ? r.id === id : r.kind === focus?.slice(7)))); return { p, refs, i, r: refs[i] as SheetRef | undefined };
}
export const sheetName = (x: SheetRef) => (x.kind === 'erection' || x.kind === 'joint' ? x.title : x.number);

/** מרכז השרטוטים: גיליונות, בקרת איכות, פלטות ומהדורות. אותו מסך בסביבת השרטוטים ובחלון, ובסביבה הרשימה יושבת בעץ */
export function SheetsBody({ env = false }: { env?: boolean }) {
  const slot = useNavSlot();
  const p = useStore(shownInput), m = useStore((s) => s.m), ui = useStore((s) => s.ui), calcBusy = useStore((s) => s.busy), why = useWhy('draft'), draft = useWhy('production'), refs = useMemo(() => sheetSet(p, m, fabrication()), [p, m]), i = Math.max(0, refs.findIndex((r) => (ui.sheetId ? r.id === ui.sheetId : r.kind === ui.focus?.slice(7)))), r = refs[i], [q, setQ] = useState(''), [busy, setBusy] = useState(false), [z, setZ] = useState({ k: 1, x: 0, y: 0 }), drag = useRef<number[] | null>(null), pane = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => { try { return r ? sheetToSvg(r.make()) : ''; } catch (e) { return `<p>השרטוט לא נוצר: ${(e as Error).message}</p>`; } }, [r]);

  const [mode,modeTo]=useState(0),[progress,step]=useState(0),[baseline,baseTo]=useState(''),[overlay,toggle]=useState(true)
  const [review,report]=useState<Awaited<ReturnType<typeof scan>>>()
  const [err,problem]=useState('')
  const [filter,filterTo]=useState(ui.focus?.startsWith('sheets:')?ui.focus.slice(7):'')
  // פקודה מהסרגל או מהייצור מבקשת סוג גיליון גם כשהמסך כבר פתוח
  useEffect(()=>{if(ui.focus?.startsWith('sheets:')){modeTo(0);filterTo(ui.focus.slice(7))}},[ui.focus])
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
  const list = <nav><div className="head15"><small>מרכז שרטוטים</small><strong>{refs.length} גיליונות</strong><div>{['גיליונות','בקרת איכות','פלטות','מהדורות'].map((v,k)=><button type="button" key={v} disabled={busy} aria-pressed={mode===k} onClick={()=>change(k)}>{v}</button>)}</div></div>
    {mode===0&&<div className="chips15"><button aria-pressed={!filter} onClick={()=>filterTo('')}>הכול</button>{(Object.keys(KIND_NAME) as SheetKind[]).map(k=><button key={k} aria-pressed={filter===k} onClick={()=>filterTo(filter===k?'':k)}>{KIND_NAME[k]} · {refs.filter(t=>t.kind===k).length}</button>)}</div>}
    {mode===1&&<div className="card15"><b>בדיקת קריאות ומלאי</b><p>חפיפות טקסט, גבולות ומידות שחוצות קו.</p><button disabled={busy} onClick={()=>run('audit')}>סריקת כל הגיליונות</button>{review&&<p>{review.warnings.size} גיליונות עם התרעות מתוך {refs.length}</p>}
    <b>מלאי עד {stock} מ״מ • {long.length} חריגות</b>{grouped.map(({part:t,qty})=><button key={t.id} onClick={()=>{change(0);choose('P-'+t.mark)}}>{t.mark} · {t.profile} · {+t.length.toFixed(2)} מ״מ × {qty}</button>)}</div>}
    {mode===2&&<div className="card15"><b>קריאה חוזרת NC1</b><p>{plates.filter(t=>!t.issue).length} מתוך {plates.length} טיפוסים תואמים בבדיקה פנימית של מעטפת, עובי וקדחים. אין אישור מכונה.</p>{!!p.reviewDims?.length&&<p>מידות ביקורת בפרויקט · {p.reviewDims.length}</p>}{missing.map((d,j)=><button key={j} disabled={shut||busy} onClick={()=>{if(confirm('להסיר את המידה שנותקה?'))commit(x=>({...x,reviewDims:x.reviewDims?.filter(t=>t!==d)}))}}>ייחוס חסר · {d.mark} · {d.value} מ״מ · הסרה</button>)}</div>}
    {mode===3&&<div className="card15"><b>השוואה לפי מזהה גיליון</b><p>שומרים בסיס, עורכים את המודל ומשווים. אפשר לבחור גם קובץ קודם מאותו פרויקט.</p>
    <button disabled={busy||shut} onClick={()=>run('save')}>שמירת בסיס בדפדפן</button><button disabled={busy} onClick={()=>run('local')}>השוואה לבסיס השמור</button><button disabled={busy} onClick={()=>run('file')}>השוואה לקובץ K27</button>
    {baseline&&review&&<><p>{baseline} · {review.deltas.length} שינויים גרפיים או שינויי תוכן. אין להסיק מהם לבדם על שינוי בייצור.</p><details className="length15"><summary>שינויי אורך במופעים תואמים · {review.lengths.length}</summary>{review.lengths.map(v=><p key={v.id} dir="ltr">{v.id} · {v.mark}<br/>{v.from} → {v.to} mm</p>)}</details>{review.deltas.filter(t=>!t.svg).map(x=><div key={x.id}>בוטל · {x.id}</div>)}<button disabled={busy||shut||!review.deltas.length} onClick={changes}>PDF שינויים בלבד</button></>}</div>}
    {busy&&<progress max={refs.length||1} value={progress||undefined}/>}{err&&<p role="status">{err}</p>}
    <input className="txt" placeholder="חיפוש סימון או פרופיל" aria-label="חיפוש שרטוט" value={q} onChange={(e) => setQ(e.target.value)} />{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => { const l = show.filter((x) => x.kind === k); return l.length ? <div key={k}><h4>{KIND_NAME[k]} ({l.length})</h4>{l.map((x) => <button type="button" key={x.id} aria-current={x === r} onClick={() => { setUi({ sheetId: x.id }); setZ({ k: 1, x: 0, y: 0 }); }}><b>{x.kind === 'erection' || x.kind === 'joint' ? x.title : x.number}</b><small>{x.sub}</small>{mode===3&&baseline&&<em>{review?.deltas.find(t=>t.id===x.id)?.state}</em>}{mode===2&&<em>{plates.find(t=>t.id===x.id)?.issue?'לבדיקה':'תואם'}</em>}</button>)}</div> : null; })}{!show.length&&<p>אין גיליונות לסינון הנוכחי</p>}</nav>;
  return <div className={env ? 'sheets s15 env' : 'sheets s15'}>{env ? slot && createPortal(<div className="sheets s15">{list}</div>, slot) : list}
    <div className="sheet-m"><div><div className="sheet-t"><b dir="ltr">{r?.id}</b><Btn small onClick={() => go(-1)} title="הקודם">הקודם</Btn><Btn small onClick={() => go(1)} title="הבא">הבא</Btn><span>{r ? `${i + 1} מתוך ${refs.length}` : ''}</span><i /><Btn small kind="ghost" onClick={() => setZ({ k: 1, x: 0, y: 0 })}>גיליון מלא</Btn><Btn small disabled={shut} onClick={dxf}>DXF</Btn><Btn small disabled={shut} busy={busy} onClick={() => pdf(false)}>PDF</Btn><Btn small kind="main" disabled={shut} busy={busy} onClick={() => pdf(true)}>PDF של כל ה{r ? KIND_NAME[r.kind] : ''}</Btn></div>{why ? <Blocked why={why} /> : draft && <p className="shut">הקבצים יורדים כטיוטה. {draft}</p>}
      {mode===3&&delta&&<div className="status15"><b>{delta.state} • {delta.note}</b><button onClick={()=>toggle(!overlay)}>{overlay?'הצגת הנוכחי':'סימון שינויים באדום'}</button><span>ההדגשה מופיעה בקובץ השינויים בלבד</span></div>}
      {mode===2&&plate&&<div className="status15"><b>{plate.desc} · {plate.qty} יח׳</b><span>{plate.issue||'מידות וקדחים תואמים'}</span>{plate.holes.map((h,i)=><code dir="ltr" key={i}>Ø{h.d} ({+h.x.toFixed(3)}, {+h.y.toFixed(3)})</code>)}</div>}
      {measure?.tools}
      {mode===1&&warnings&&<div className="status15">{warnings.map((w,i)=><span key={i}>{w.kind==='text-overlap'?'חפיפה':w.kind==='text-outside'?'מחוץ לגבול':'מידה על קו'} · {w.a} {w.b}</span>)}</div>}</div>
      <div className={"sheet-p"+(measure?.active?" choosing151":"")} ref={pane} onPointerDown={(e) => { if(measure?.down(e))return;drag.current = [e.clientX - z.x, e.clientY - z.y]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { measure?.hover(e);if (drag.current && z.k > 1) setZ({ ...z, x: e.clientX - drag.current[0]!, y: e.clientY - drag.current[1]! }); }} onPointerUp={() => { drag.current = null; }} onDoubleClick={() => !measure?.active&&setZ(z.k > 1 ? { k: 1, x: 0, y: 0 } : { k: 2.5, x: 0, y: 0 })}><div style={{ transform: `translate(${z.x}px,${z.y}px) scale(${z.k})` }} dangerouslySetInnerHTML={{ __html: mode===3&&overlay&&delta?.svg?delta.svg:measure?.svg??svg }} /></div></div>
  </div>;
}

/** סביבת השרטוטים: הגיליון על כל שטח המודל. המודל נשאר טעון מתחת, עם אותה מצלמה */
export function SheetsStage() {
  const s = useSheets(); return <div className="sheets-env">{s.refs.length ? <SheetsBody env /> : <EmptyState icon="drawing" title="אין עדיין שרטוטים">השרטוטים נוצרים מהמודל. מוסיפים מבנה או מציירים אלמנטים, והם מופיעים כאן.</EmptyState>}</div>;
}

/** חלונית ההקשר של השרטוטים: על מה הגיליון, ומה מצב המהדורה */
export function SheetsPanel() {
  const { p, refs, r } = useSheets(), ok = approvalOf(p), all = p.meta;
  return <><header className="ph"><h2>{r ? sheetName(r) : 'שרטוטים'}</h2><p>{r ? r.sub : 'השרטוטים נוצרים ישירות מהמודל.'}</p></header>
    {r && <><Section title="הגיליון"><dl className="facts"><dt>סוג</dt><dd>{KIND_NAME[r.kind]}</dd><dt>מספר</dt><dd><bdi dir="ltr">{r.number}</bdi></dd><dt>פרויקט</dt><dd>{all.name}</dd><dt>מהדורה</dt><dd><bdi dir="ltr">{p.revision.current}</bdi></dd></dl>{ok ? <StatusTag tone="ok">המהדורה מאושרת</StatusTag> : <StatusTag tone="review">טיוטה, טרם אושרה</StatusTag>}</Section>
      {r.joints?.length ? <Section title={`צמתים בשרטוט (${r.joints.length})`}><Btn onClick={() => openJoint(r.joints![0]!)}>פתיחת הצומת במודל</Btn></Section> : null}
      <Section title="בפרויקט"><dl className="facts">{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => <div key={k}><dt>{KIND_NAME[k]}</dt><dd>{refs.filter((x) => x.kind === k).length}</dd></div>)}</dl></Section></>}</>;
}
