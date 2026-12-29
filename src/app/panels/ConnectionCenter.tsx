import {useCuration,isArchived} from '../catalog-curation';
import { useEffect,useMemo,useRef,useState } from 'react';
import { createPortal } from 'react-dom';
import { jointName, type JointState } from '../../connect/engine';
import { FAMILY_NAME,connType } from '../../connect/registry';
import { isStudio } from '../../connect/studio';
import type { ConnChoice } from '../../model/types';
import {connectionCatalog,mergeCompany} from '../connection-catalog';
import { groupKey,planUnifiedBatch,canCommitBatch,type BatchPlan } from '../batch';
import { commit,get,openConnectionEditor,toast,useStore } from '../store';
import { current,saveLibrary } from '../actions';
import { useShared } from '../library';
import { ask,probeConnector,useLink } from '../connector';
import { openLibrary } from './LibraryView';
import { Btn } from '../ui/kit';

const profilePair=(j:JointState)=>[j.site.sec.profile,j.site.main?.profile,j.site.mate?.profile].filter(Boolean).join(' / ');
const norm=(s:string)=>s.toLowerCase().trim();
const fit=(c:ConnChoice|null,j:JointState):string|null=>{const t=c&&connType(c.type);return !t?'בחר פרט מקור':!t.families.includes(j.family)?'משפחה לא מתאימה':t.fits(j.site)};
export function ConnectionCenter({close,initialJoint}:{close:()=>void;initialJoint?:string}){
 const m=useStore(s=>s.m),p=useStore(s=>s.p),busy=useStore(s=>s.busy),failed=useStore(s=>s.failed),link=useLink();
 const prefs=useCuration(),shared=useShared(),lib=useMemo(()=>mergeCompany(p.library,shared),[p.library,shared]),entries=useMemo(()=>connectionCatalog(lib).filter(e=>!isArchived(prefs,e.key)),[lib,prefs]);
 const groups=useMemo(()=>{const g=new Map<string,JointState[]>();for(const j of m.joints.values()){const k=groupKey(j);if(!g.has(k))g.set(k,[]);g.get(k)!.push(j)}return [...g.entries()]},[m]);
 const init=initialJoint?m.joints.get(initialJoint):undefined;
 const [query,Q]=useState('');
 const [group,G]=useState(init?groupKey(init):''),[source,S]=useState(init?.id??''),[selected,T]=useState<string[]>([]),[plan,P]=useState<BatchPlan|null>(null),[pending,B]=useState(false),[progress,PG]=useState(''),[standardName,N]=useState(''),[fixed,FX]=useState(false),[scopeAll,SA]=useState(false);
 const ctrl=useRef<AbortController|null>(null);
 const rows=groups.find(([k])=>k===group)?.[1]??[],reference=rows.find(x=>x.id===source);
 const selectedChoice:ConnChoice|null=reference?current(reference.id):rows[0]?entries.find(e=>e.key===source)?.choiceAt(rows[0].site)??null:null;
 const targetRows=scopeAll&&selectedChoice?[...m.joints.values()].filter(j=>!fit(selectedChoice,j)):rows;
 const standards=rows[0]?entries.filter(e=>!e.reasonAt(rows[0]!.site)):[];
 const candidateGroups=groups.filter(([,l])=>norm(FAMILY_NAME[l[0]!.family]+' '+profilePair(l[0]!)+' '+l.map(jointName).join(' ')).includes(norm(query)));
 const cancel=()=>{ctrl.current?.abort();ctrl.current=null;B(false);PG('');P(null)};
 const dismiss=()=>{cancel();close()};
 const pick=(k:string,l:JointState[])=>{cancel();SA(false);G(k);S((source.startsWith('lib:')||source.startsWith('type:')||source.startsWith('tpl:'))&&l.some(j=>!fit(selectedChoice,j))?source:l.find(x=>x.type)?.id??'');T([])};
 const chooseSource=(v:string)=>{cancel();SA(false);S(v);T([]);N('');FX(false)};
 const select=(id:string)=>{cancel();T(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])};
 useEffect(()=>{cancel()},[p,m,source,selected]);
 useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==='Escape')dismiss()};document.addEventListener('keydown',f);return()=>document.removeEventListener('keydown',f)},[close]);
 useEffect(()=>()=>ctrl.current?.abort(),[]);
 const open=(id:string)=>{dismiss();openConnectionEditor(id)};
 const editor=()=>{const id=reference?.id??rows[0]?.id;dismiss();if(id)openConnectionEditor(id,selectedChoice??undefined);else openLibrary(null)};
 const preview=async()=>{
  if(!selectedChoice||busy||failed||pending)return;
  const before=get(),ac=new AbortController();ctrl.current=ac;B(true);P(null);PG('בודק…');
  try{
   let resolver:typeof ask|undefined;
   if(isStudio(selectedChoice.type)){PG('בודק שירות CAD מקומי…');if(await probeConnector())resolver=ask;}
   if(ac.signal.aborted)return;
   const r=await planUnifiedBatch(before.p,before.m,selected,selectedChoice,resolver,ac.signal,(done,total)=>PG('חישוב CAD: '+done+' / '+total));
   if(ac.signal.aborted||ctrl.current!==ac)return;
   const now=get();if(now.busy||now.failed||now.p!==before.p||now.m!==before.m){toast('המודל השתנה. יש לחשב שוב',true);return}
   P(r);
  }catch(e){if(!ac.signal.aborted)toast((e as Error).message,true)}finally{if(ctrl.current===ac){ctrl.current=null;B(false);PG('')}}
 };
 const apply=()=>{const now=get();if(!canCommitBatch(plan,now.p)||now.busy||now.failed){P(null);toast('התצוגה המקדימה אינה תקפה. יש לחשב שוב',true);return}const count=plan.rows.length;commit(()=>plan.next);P(null);T([]);toast('הוחלו '+count+' מחברים במהלך אחד. יש לבדוק את החוזק והאנליזה מחדש.',false,true)};
 return createPortal(<div className="cc-overlay" dir="rtl"><section className="cc-window" role="dialog" aria-modal="true" aria-label="מרכז מחברים">
  <header className="cc-header"><div><h2>ניהול מחברים</h2><p>מקור פרט, צמתי יעד, בדיקה מקדימה ואישור</p></div><button className="btn" aria-label="סגור מרכז מחברים" onClick={dismiss}>סגירה ×</button></header>
  <nav className="cc-tabs"><b>{m.joints.size} צמתים במבנה</b><Btn onClick={()=>{dismiss();openLibrary()}}>ספריית מחברים</Btn><span className="cc-service">{link.state==='on'?'CAD מקומי מחובר':'CAD נבדק לפני החלה'}</span></nav>
  <div className="cc-tools"><input className="txt" type="search" value={query} onChange={e=>Q(e.target.value)} placeholder="חיפוש משפחה, פרופיל או פרט" aria-label="חיפוש במרכז מחברים"/></div><div className="cc-body">
  <div className="cc-split"><aside className="cc-groups"><h3>קבוצות לפי מפגש ופרופילים</h3>{candidateGroups.map(([k,l])=><button className={'cc-group '+(group===k?'chosen':'')} key={k} onClick={()=>pick(k,l)}><b>{FAMILY_NAME[l[0]!.family]}</b><span className="cc-count">{l.length}</span><small dir="ltr">{profilePair(l[0]!)}</small><small>{new Set(l.map(jointName)).size} סוגי פרט בקבוצה</small>{selectedChoice&&<small>{l.filter(j=>!fit(selectedChoice,j)).length} מתאימים ראשונית</small>}</button>)}{!candidateGroups.length&&<p>לא נמצאו קבוצות.</p>}</aside>
  <main className="cc-detail">{!rows.length?<div className="cc-empty"><h3>בחר קבוצת צמתים</h3><p>פתח צומת בודד לעריכה, או בחר מקור וצמתי יעד להחלה מבוקרת.</p><Btn onClick={()=>{dismiss();openLibrary()}}>עיון בספרייה</Btn></div>:<>
   <div className="cc-detail-head"><h3>{FAMILY_NAME[rows[0]!.family]} <small dir="ltr">{profilePair(rows[0]!)}</small></h3><Btn small onClick={editor}>פתיחת מחולל ועריכת פרט</Btn></div>
   <label className="cc-source">פרט מקור<select value={source} disabled={pending} onChange={e=>chooseSource(e.target.value)}><option value="">בחר פרט מקור</option><optgroup label="צמתים בקבוצה">{rows.filter(j=>j.type).map(j=><option key={j.id} value={j.id}>{jointName(j)} · {j.id}</option>)}</optgroup><optgroup label="ספריית המחברים">{standards.map(x=><option key={x.key} value={x.key}>{x.name}{x.provider==='cad'?' · CAD':''}</option>)}</optgroup></select></label>
   {selectedChoice&&<div className="cc-notice">{isStudio(selectedChoice.type)?'CAD מקומי: הפרט יחושב מחדש בכל חתימת צומת. ללא שירות פעיל לא יבוצע שינוי.':'רכיבים מקומיים: המידות והקשרים יחושבו מחדש לפי צומת היעד.'}</div>}
   {selectedChoice&&<details className="cc-definition"><summary>הגדרת הפרט: פרמטרים, קשרים ואילוצים</summary><div className="cc-def-grid">
   <div><b>מידות שנקבעו</b>{Object.entries(selectedChoice.params??selectedChoice.studio?.params??{}).map(([k,v])=><p key={k}><bdi>{k} = {String(v)}</bdi></p>)}{!Object.keys(selectedChoice.params??selectedChoice.studio?.params??{}).length&&<p>ברירות מחדל מחושבות בעת בנייה</p>}</div>
   <div><b>קשרים ומשתנים</b>{Object.entries(selectedChoice.links??{}).map(([k,l])=><p key={k}><bdi>{k} = {l.f} × {l.s} + {l.c}{l.r5?' (עיגול ל-5)':''}</bdi></p>)}{selectedChoice.vars?.map(v=><p key={v.name}><bdi>{v.name} = {v.expr}</bdi></p>)}{!Object.keys(selectedChoice.links??{}).length&&!selectedChoice.vars?.length&&<p>{isStudio(selectedChoice.type)?'נוסחאות המחולל נשמרות במתכון':'אין קשרים שהוגדרו ידנית'}</p>}</div>
   <div><b>אילוצים ונעילות</b>{Object.entries(selectedChoice.limits??{}).map(([k,l])=><p key={k}><bdi>{k}: {l.min?JSON.stringify(l.min):'–'} / {l.max?JSON.stringify(l.max):'–'}</bdi></p>)}{selectedChoice.locked?.map(k=><p key={k}>{k} נעול</p>)}{!Object.keys(selectedChoice.limits??{}).length&&!selectedChoice.locked?.length&&<p>אין נעילות ידניות</p>}</div>
   </div><Btn small onClick={editor}>פתח עורך פרמטרי</Btn></details>}
   {reference&&reference.type&&!reference.error&&!reference.problems.length&&<div className="cc-save"><label>שמירת פרט מקור כסטנדרט חברה<input className="txt" placeholder="שם הפרט החדש" value={standardName} onChange={e=>N(e.target.value)}/></label>{!isStudio(reference.type.key)&&<label><input type="checkbox" checked={fixed} onChange={e=>FX(e.target.checked)}/> קבע מידות בסיס נוכחיות (במקום חישוב תלוי פרופיל)</label>}<Btn small disabled={!standardName.trim()||pending||busy} onClick={()=>{saveLibrary(reference.id,standardName,fixed);N('');FX(false)}}>שמור פרט חברה</Btn></div>}
   <div className="cc-row"><label className="cc-scope"><input type="checkbox" disabled={pending||!selectedChoice} checked={scopeAll} onChange={e=>{cancel();SA(e.target.checked);T([])}}/> כל הצמתים המתאימים בפרויקט, גם בפרופילים שונים</label></div>
   <div className="cc-row"><Btn small disabled={pending} onClick={()=>{cancel();T(targetRows.filter(j=>j.id!==source&&!p.joints[j.id]&&!fit(selectedChoice,j)).map(j=>j.id))}}>בחר ללא עריכה פרטנית</Btn><Btn small disabled={pending} onClick={()=>{cancel();T([])}}>נקה בחירה</Btn><span>{selected.length} נבחרו</span></div>
   <div className="cc-table"><table><thead><tr><th>החלה</th><th>צומת / פרופילים</th><th>פרט נוכחי</th><th>מקור</th><th>התאמה</th><th></th></tr></thead><tbody>{targetRows.map(j=>{const why=fit(selectedChoice,j);return <tr key={j.id}><td><input aria-label={'בחר '+j.id} type="checkbox" disabled={j.id===source||!!why||pending} checked={selected.includes(j.id)} onChange={()=>select(j.id)}/></td><td><bdi>{j.id}</bdi><small dir="ltr">{profilePair(j)}</small></td><td>{jointName(j)||'ללא פרט'}</td><td>{p.joints[j.id]?'עריכה פרטנית':j.from==='rule'?'כלל':'אוטומטי'}</td><td>{why?<span className="cc-bad">{why}</span>:<span>ראשונית בלבד</span>}{(j.error||j.problems.length||j.report?.status==='fail')&&<small className="cc-bad"> · בעיה בפרט קיים</small>}</td><td><Btn small disabled={pending} onClick={()=>open(j.id)}>עריכה</Btn></td></tr>})}</tbody></table></div>
   <div className="cc-row"><Btn kind="main" disabled={!selectedChoice||!selected.length||pending||busy||!!failed} onClick={()=>void preview()}>{pending?progress:'בדיקה מקדימה'}</Btn>{pending&&<Btn onClick={cancel}>ביטול חישוב מקדים</Btn>}{plan&&!plan.blockers.length&&<Btn kind="main" onClick={apply}>אשר החלה על {plan.rows.length} צמתים</Btn>}</div>
   {plan&&<div className={'cc-result '+(plan.blockers.length?'blocked':'')}><b>{plan.blockers.length?'החלה נחסמה: לא שונה דבר':'ניתן להחיל את השינוי במודל'}</b><p>{plan.rows.length} צמתים נבדקו. אין אישור ייצור.</p>{plan.notices?.map(n=><p key={n}>{n}</p>)}{plan.blockers.length>0?<ul>{plan.blockers.map((x,i)=><li key={i}>{x}</li>)}</ul>:<div className="cc-preview-list">{plan.rows.map(r=><details key={r.id}><summary><bdi>{r.id}</bdi> : {r.before} ← {r.after} · {r.parts??0} חלקים · {r.strength==='partial'?'חוזק חלקי':r.strength==='fail'?'נכשל':'אין מסקנת חוזק'}</summary>{r.cases!==undefined&&<p>{r.cases} מצבי עומס נשלחו למחולל</p>}{r.warnings?.map((w,i)=><p key={i}>{w}</p>)}</details>)}</div>}</div>}
  </>}</main></div>
  </div>
 </section></div>,document.body)
}
