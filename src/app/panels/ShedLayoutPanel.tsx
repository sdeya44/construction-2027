import {useMemo,useState} from 'react';
import type {StructObj} from '../../model/types';
import {buildStructure,generatorOf} from '../../structures';
import {Reader,cum} from '../../structures/kit';
import {transverse,bayKey,cellKey,colKey,kneeKey,defaultLayout,parseLayout,oldBraced,trussDefault,type ShedLayout,type TrussSpec,type PurlinSpec,type WallMode} from '../../structures/shed-layout';
import {Btn,Modal,Num,Check,Select,ProfilePick,Text,Seg} from '../ui/kit';
import {get,toast} from '../store';
import {setParam} from '../actions';
const fs=(i:number)=>'ציר '+(i+1);
const colLabel=(i:number)=>String.fromCharCode(65+i);
const mm=(v:number)=>String(Math.round(v));
const modes:{v:WallMode;label:string}[]=[{v:'none',label:'ללא'},{v:'X',label:'X'},{v:'B',label:'אגד B'},{v:'truss',label:'מסבך'},{v:'beam',label:'קורת המשך'}];
type Tab='geometry'|'braces'|'truss'|'omit'|'purlins';
export function ShedLayoutPanel({o}:{o:StructObj}){
 const [open,setOpen]=useState(false),p=parseLayout(o.params.layout);
 const l=p.layout;
 const count=Object.values(l.knees).filter(Boolean).length+Object.keys(l.roofTrusses).length+Object.keys(l.omit).length+Object.values(l.walls).filter(v=>v!=='none').length;
 return <><div className="sl-entry"><div><b>ניהול סככה לפי צירים</b><small>קונזולות · קשירות · מסבכים · דילול · פטות</small></div><Btn kind="main" onClick={()=>setOpen(true)}>עריכת הסככה</Btn>{(count>0||p.error)&&<small>{p.error??count+' הגדרות ממוקדות'}</small>}</div>{open&&<Editor key={o.id} o={o} close={()=>setOpen(false)}/>}</>;
}
export function Editor({o,close,initialTab='geometry'}:{o:StructObj;close:()=>void;initialTab?:Tab}){
 const rd=new Reader(o,generatorOf('shed').params),spans=rd.spans('bays'),ys=cum(spans),fk=rd.keys('bays'),n=rd.num('nspan'),xs=cum(transverse(rd.num('span'),n,parseLayout(o.params.layout).layout)),N=fk.length-1,mono=rd.str('roof')==='mono';
 const parsed=parseLayout(o.params.layout),[draft,setDraft]=useState<ShedLayout>(parsed.layout),[tab,setTab]=useState<Tab>(initialTab),[frame,setFrame]=useState(fk[0]!),[side,setSide]=useState(0),[fix,setFix]=useState(false);
 const patch=(d:Partial<ShedLayout>)=>setDraft(a=>({...a,...d}));
 const old=oldBraced(rd.str('braced'),N);
 const enableCustom=()=>{if(draft.customBracing)return;patch({customBracing:true,walls:Object.fromEntries([0,n].flatMap(i=>Array.from({length:N},(_,f)=>[cellKey(i,fk[f]!,fk[f+1]!),old.includes(f)?'X':'none']))),roofs:Object.fromEntries(Array.from({length:N},(_,f)=>[bayKey(fk[f]!,fk[f+1]!),old.includes(f)]))});};
 const setWall=(i:number,f:number,v:WallMode)=>setDraft(a=>({...a,walls:{...a.walls,[cellKey(i,fk[f]!,fk[f+1]!)]:v}}));
 const setRoof=(f:number,on:boolean)=>setDraft(a=>({...a,roofs:{...a.roofs,[bayKey(fk[f]!,fk[f+1]!)]:on}}));
 const setOmit=(i:number,f:number,v:string)=>setDraft(a=>{const omit={...a.omit},k=colKey(i,fk[f]!);if(v==='none')delete omit[k];else omit[k]=v as 'beam'|'truss';return {...a,omit}});
 const setTruss=(k:string,v:boolean)=>setDraft(a=>{const roofTrusses={...a.roofTrusses};if(v)roofTrusses[k]=trussDefault();else delete roofTrusses[k];return {...a,roofTrusses}});
 const truss=draft.roofTrusses[frame];
 const stock=get().p.settings.stockLength;
 const clean=()=>setDraft(a=>({...a,walls:Object.fromEntries(Object.entries(a.walls).filter(([k])=>[0,n].some(i=>spans.some((_,f)=>k===cellKey(i,fk[f]!,fk[f+1]!))))),roofs:Object.fromEntries(Object.entries(a.roofs).filter(([k])=>spans.some((_,f)=>k===bayKey(fk[f]!,fk[f+1]!)))),roofTrusses:Object.fromEntries(Object.entries(a.roofTrusses).filter(([k])=>fk.includes(k))),knees:Object.fromEntries(Object.entries(a.knees).filter(([k])=>xs.some((_,i)=>fk.some(f=>[-1,1].some(d=>!(i===0&&d<0)&&!(i===n&&d>0)&&k===kneeKey(i,f,d)))))),omit:Object.fromEntries(Object.entries(a.omit).filter(([k])=>xs.some((_,i)=>fk.slice(1,-1).some(f=>k===colKey(i,f)))))}));
 const built=useMemo(()=>buildStructure({...o,origin:{x:0,y:0,z:0},rot:0,params:{...o.params,layout:JSON.stringify(draft)}},stock),[o,draft,stock]);
 const bad=built.issues.filter(i=>i.severity==='error'),stale=parsed.error&&!fix;
 const save=()=>{if(bad.length||stale)return;const now=get().p.objects.find(x=>x.id===o.id);if(now!==o){toast('הסככה השתנתה בזמן העריכה, יש לפתוח מחדש',true);return;}setParam(o.id,'layout',JSON.stringify(draft));close();};
 const dim=(label:string,k:'left'|'right'|'kneeDrop'|'kneeRun'|'bDrop'|'bGap'|'bAngle',max:number,min=0,unit='מ״מ')=><Num label={label} value={draft[k]} min={min} max={max} unit={unit} onChange={x=>x!==undefined&&patch({[k]:x})}/>;
 const spanHeader=<div className="sl-bay-head" style={{gridTemplateColumns:`110px repeat(${N}, minmax(95px,1fr))`}}><span>מפתח</span>{spans.map((s,i)=><div key={i}><b>{i+1}–{i+2}</b><small>{(s/1000).toFixed(2)} מ׳</small></div>)}</div>;
 const frameHeader=<div className="sl-bay-head" style={{gridTemplateColumns:`110px repeat(${N+1}, minmax(90px,1fr))`}}><span>מסגרת</span>{fk.map((k,i)=><div key={k}><b>{i+1}</b><small>{(ys[i]!/1000).toFixed(2)} מ׳</small></div>)}</div>;
 return <Modal title="עריכת סככה לפי צירים" wide onClose={close} foot={<div className="sl-footer"><span>{built.elems.length} אלמנטים במודל המוצע · {bad.length?bad.length+' בעיות בהגדרה':'הגדרות גאומטריות נקראו'}</span><Btn onClick={close}>ביטול</Btn><Btn kind="main" disabled={!!bad.length||!!stale} onClick={save}>החל על המבנה</Btn></div>}>
  <div className="sl-workspace">
   <div className="sl-heading"><div><div className="sl-kicker">KAYAN / STRUCTURE RESTORE</div><h3>{o.name}</h3><p>{xs.length} צירי רוחב · {fk.length} מסגרות · {mono?'חד-שיפועי':'דו-שיפועי'}</p></div><div className="sl-review">טיוטת גאומטריה בלבד</div></div>
   <Seg<Tab> label="עריכת רכיבי הסככה" value={tab} onChange={setTab} options={[{v:'geometry',label:'קונזולות'},{v:'braces',label:'קשירות ואגד B'},{v:'truss',label:'מסבך ואלכסונים'},{v:'omit',label:'דילול עמודים'},{v:'purlins',label:'חלוקת פטות'}]}/>
   {stale&&<div className="alert bad">{parsed.error}<Btn onClick={()=>{setDraft(defaultLayout());setFix(true)}}>אפס הגדרה פגומה</Btn></div>}
   <div className="sl-layout">
    <div className="sl-settings">
     {tab==='geometry'&&<><h4>קונזולות קורות גג ופטות</h4><p className="note">מרחק קורת הגג נמדד אופקית מציר העמוד. הפטות בולטות בנפרד לאורך Y.</p>
      {dim('קונזולה שמאלית','left',6000)}{dim('קונזולה ימנית','right',6000)}
      <Num label="בליטת פטות בתחילת המבנה" value={draft.front??rd.num('over')} min={0} max={3000} onChange={v=>v!==undefined&&patch({front:v})}/>
      <Num label="בליטת פטות בסוף המבנה" value={draft.back??rd.num('over')} min={0} max={3000} onChange={v=>v!==undefined&&patch({back:v})}/>
      <Btn small onClick={()=>patch({front:null,back:null})}>בליטת פטות לפי הגדרת הסככה המקורית</Btn>
     </>}
     {tab==='braces'&&<><h4>בחירת חיזוק לכל מפתח</h4><Check label="בחירה ידנית נפרדת לקירות ולגג" value={draft.customBracing} onChange={v=>v?enableCustom():patch({customBracing:false})}/>
      {!draft.customBracing?<p className="note">פעיל: {rd.str('braced')==='none'?'ללא קשירות':rd.str('braced')==='first'?'מפתח ראשון':'מפתחי קצה'}. הפעל בחירה ידנית כדי לערוך כל מפתח.</p>:<>
      <div className="sl-matrix">{spanHeader}{[0,n].map(i=><div key={i} className="sl-matrix-row" style={{gridTemplateColumns:`110px repeat(${N}, minmax(95px,1fr))`}}><b>קיר {colLabel(i)}</b>{spans.map((_,f)=><select aria-label={`קיר ${colLabel(i)} מפתח ${f+1}`} key={f} value={draft.walls[cellKey(i,fk[f]!,fk[f+1]!)]??'none'} onChange={e=>setWall(i,f,e.target.value as WallMode)}>{modes.map(m=><option key={m.v} value={m.v}>{m.label}</option>)}</select>)}</div>)}
      <div className="sl-matrix-row" style={{gridTemplateColumns:`110px repeat(${N}, minmax(95px,1fr))`}}><b>גג X</b>{spans.map((_,f)=><button key={f} aria-label={`קשירת גג מפתח ${f+1}`} aria-pressed={!!draft.roofs[bayKey(fk[f]!,fk[f+1]!)]} onClick={()=>setRoof(f,!draft.roofs[bayKey(fk[f]!,fk[f+1]!)])}>{draft.roofs[bayKey(fk[f]!,fk[f+1]!)]?'X':'—'}</button>)}</div></div>
      <h4>אגד B וחיזוק מסבך בקיר</h4><ProfilePick label="קורה אופקית / חגורה עליונה" value={draft.bBeam} onChange={v=>patch({bBeam:v})}/><ProfilePick label="אלכסון אגד B" value={draft.bBrace} onChange={v=>patch({bBrace:v})}/>
      {dim('ירידת אלכסון B','bDrop',4000,200)}{dim('מרווח מתחת לקורת הגג','bGap',1500)}{dim('זווית אלכסון','bAngle',70,20,'°')}
      <details className="sl-details"><summary>עריכת מסבך קשירה</summary><TrussFields v={draft.wallTruss} onChange={v=>patch({wallTruss:v})} shape={false}/></details></>}
     </>}
     {tab==='truss'&&<><h4>בחירת מסגרות למסבך גג</h4><div className="sl-chipline">{fk.map((k,i)=><button key={k} aria-pressed={!!draft.roofTrusses[k]} onClick={()=>{setTruss(k,!draft.roofTrusses[k]);setFrame(k)}}>{fs(i)}</button>)}</div><Select label="מסגרת לעריכה ותצוגה" value={frame} options={fk.map((k,i)=>({v:k,label:fs(i)}))} onChange={setFrame}/>
      {truss?<TrussFields v={truss} onChange={v=>setDraft(a=>({...a,roofTrusses:{...a.roofTrusses,[frame]:v}}))}/>:<><p className="note">מסגרת רגילה. ניתן להוסיף חיזוק עמוד–קורה בנפרד בכל צד של כל ציר.</p><div className="sl-knees">{xs.map((_,i)=><div key={i}><b>{colLabel(i)}</b>{[-1,1].filter(d=>!(i===0&&d<0)&&!(i===n&&d>0)).map(d=><button key={d} aria-label={`אלכסון ${colLabel(i)} ${d<0?'שמאל':'ימין'}`} aria-pressed={!!draft.knees[kneeKey(i,frame,d)]} onClick={()=>setDraft(a=>({...a,knees:{...a.knees,[kneeKey(i,frame,d)]:!a.knees[kneeKey(i,frame,d)]}}))}>{d<0?'↖':'↗'}</button>)}</div>)}</div>
      <ProfilePick label="פרופיל אלכסון עמוד–קורה" value={draft.kneeProfile} onChange={v=>patch({kneeProfile:v})}/>{dim('ירידה לאורך העמוד','kneeDrop',4000,200)}{dim('מרחק מהציר לאורך הגג (אופקי)','kneeRun',6000,200)}</>}
      <p className="note">קורת הגג הקיימת משמשת חגורה עליונה במסגרות מסבך. כל מסגרת ניתנת לעריכה בנפרד. לא נקבע תכן חתכים או פרטי חיבור.</p>
     </>}
     {tab==='omit'&&<><h4>דילול עמודים לפי נקודת ציר</h4><p className="note">בחר קורה נושאת או מסבך נושא במקום העמוד. העמודים הראשונים והאחרונים נשמרים. רצף דילול באותו ציר חייב להשתמש באותה שיטת תמיכה.</p>
      <div className="sl-matrix">{frameHeader}{xs.map((_,i)=><div className="sl-matrix-row" key={i} style={{gridTemplateColumns:`110px repeat(${N+1}, minmax(90px,1fr))`}}><b>ציר {colLabel(i)}</b>{fk.map((k,f)=><select key={k} aria-label={`עמוד ${colLabel(i)}-${f+1}`} disabled={f===0||f===N} value={draft.omit[colKey(i,k)]??'none'} onChange={e=>{setOmit(i,f,e.target.value);setSide(i)}}><option value="none">עמוד</option><option value="beam">קורה נושאת</option><option value="truss">מסבך נושא</option></select>)}</div>)}</div>
      <ProfilePick label="קורה נושאת / חגורה עליונה" value={draft.transferBeam} onChange={v=>patch({transferBeam:v})}/>
      <details className="sl-details" open><summary>עריכת מסבך נושא</summary><TrussFields v={draft.transferTruss} onChange={v=>patch({transferTruss:v})} shape={false}/></details>
     </>}
     {tab==='purlins'&&<><h4>חלוקת פטות על השיפועים</h4><Num label="אורך מוט גלם לפטות" value={draft.stock??stock} min={2000} max={18000} onChange={v=>v!==undefined&&patch({stock:v})}/><Btn small onClick={()=>patch({stock:null})}>לפי אורך הגלם בפרויקט</Btn>
       <PurlinFields title={mono?'שיפוע יחיד':'שיפוע שמאל'} v={draft.purlins.L} onChange={v=>patch({purlins:{...draft.purlins,L:v}})}/>
       {!mono&&<PurlinFields title="שיפוע ימין" v={draft.purlins.R} onChange={v=>patch({purlins:{...draft.purlins,R:v}})}/>}
      <p className="note">המידות הן למרכזי פטות מתחילת השיפוע שנבחרה. הגלם מתחלק על סמכי מסגרת בלבד. אין חיבור אוטומטי בתוך מפתח בלתי נתמך.</p>
     </>}
    </div>
    <div className="sl-live"><div className="sl-live-title"><div><b>תצוגה גאומטרית חיה</b><small>נגזרת מן המחולל עצמו, לפני החלה</small></div></div>
      {(tab==='braces'||tab==='omit')?<><Select label="ציר לתצוגת צד" value={String(side)} options={xs.map((_,i)=>({v:String(i),label:'ציר '+colLabel(i)}))} onChange={v=>setSide(Number(v))}/><Drawing built={built} o={o} kind="side" at={xs[side]??0} axes={ys}/></>:<><Select label="מסגרת לתצוגת חתך" value={frame} options={fk.map((k,i)=>({v:k,label:fs(i)}))} onChange={setFrame}/><Drawing built={built} o={o} kind="frame" at={ys[fk.indexOf(frame)]??0} axes={xs}/></>}
      <div className="sl-legend"><span><i/>שלד</span><span><i className="br"/>אלכסונים/מסבך</span><span><i className="pur"/>פטות</span></div>
      <div className="sl-stats"><div><b>{built.elems.filter(x=>x.role==='column').length}</b><small>עמודים</small></div><div><b>{built.elems.filter(x=>x.role==='brace'||x.role==='web').length}</b><small>אלכסונים</small></div><div><b>{built.elems.filter(x=>x.role==='purlin').length}</b><small>חלקי פטות</small></div></div>
      {bad.length>0&&<div className="alert bad"><b>החלה חסומה</b>{bad.map((v,i)=><p key={i}>{v.message}</p>)}{bad.some(v=>v.message.includes('ציר שאינו קיים'))&&<Btn small onClick={clean}>נקה בחירות שאינן שייכות לצירים הנוכחיים</Btn>}</div>}
      <p className="note">המחברים ותוצאות ההתנגשויות יחושבו מחדש לאחר החלה. לא ניתן לשחרר לייצור תצורה זו ללא תהליך אימות מתאים.</p>
    </div>
   </div>
  </div>
 </Modal>;
}
function TrussFields({v,onChange,shape=true}:{v:TrussSpec;onChange:(q:TrussSpec)=>void;shape?:boolean}){
 const p=(d:Partial<TrussSpec>)=>onChange({...v,...d});
 return <div className="sl-truss-fields"><Num label="גובה מסבך (ציר לציר)" value={v.depth} min={300} max={6000} onChange={x=>x!==undefined&&p({depth:x})}/><Num label="מספר תאים" value={v.panels} min={2} max={40} unit="" onChange={x=>x!==undefined&&p({panels:Math.round(x)})}/>
 <Select label="סידור אלכסונים" value={v.pattern} onChange={x=>p({pattern:x})} options={[{v:'warren',label:'וורן'},{v:'pratt',label:'פראט'},{v:'howe',label:'האו'}]}/>
 {shape&&<Select label="צורת חגורה תחתונה" value={v.shape} onChange={x=>p({shape:x})} options={[{v:'parallel',label:'מקבילה לגג'},{v:'level',label:'אופקית'},{v:'scissor',label:'מספריים'}]}/>}
 <ProfilePick label="חגורה תחתונה" value={v.bottom} onChange={x=>p({bottom:x})}/><ProfilePick label="אלכסונים" value={v.diag} onChange={x=>p({diag:x})}/>{v.pattern!=='warren'&&<ProfilePick label="זקפים" value={v.vert} onChange={x=>p({vert:x})}/>}</div>;
}
function PurlinFields({title,v,onChange}:{title:string;v:PurlinSpec;onChange:(q:PurlinSpec)=>void}){
 const p=(d:Partial<PurlinSpec>)=>onChange({...v,...d});return <details className="sl-details" open><summary>{title}</summary><Select label="שיטת חלוקה" value={v.mode} onChange={x=>p({mode:x})} options={[{v:'legacy',label:'לפי הגדרת הסככה'},{v:'even',label:'מרווחים שווים'},{v:'fixed',label:'צעד קבוע + יתרה בקצה'},{v:'manual',label:'תחנות ידניות'}]}/>
 {v.mode!=='legacy'&&<><Select label="מדידה" value={v.measure} onChange={x=>p({measure:x})} options={[{v:'slope',label:'לאורך השיפוע'},{v:'horizontal',label:'אופקית'}]}/><Select label="תחילת מדידה" value={v.start} onChange={x=>p({start:x})} options={[{v:'eave',label:'מקצה תחתון / שמאל'},{v:'ridge',label:'מהקצה השני / רכס'}]}/>
 {v.mode==='manual'?<Text label="תחנות ממקור המדידה, מ״מ" value={v.stations} placeholder="120 1300 2450 3700" onChange={x=>p({stations:x})}/>:<><Num label="היסט ראשון" value={v.first} min={0} max={3000} onChange={x=>x!==undefined&&p({first:x})}/><Num label="היסט מהקצה השני" value={v.last} min={0} max={3000} onChange={x=>x!==undefined&&p({last:x})}/><Num label={v.mode==='even'?'מרווח מרבי':'מרווח קבוע'} value={v.step} min={200} max={6000} onChange={x=>x!==undefined&&p({step:x})}/></>}</>}</details>;
}
function Drawing({built,kind,at,axes}:{built:ReturnType<typeof buildStructure>;o:StructObj;kind:'side'|'frame';at:number;axes:number[]}){
 const h=kind==='side'?'y':'x',w=kind==='side'?'x':'y';
 const e=built.elems.filter(e=>Math.abs(e.a[w]-at)<(e.role==='brace'?150:1e-2)&&Math.abs(e.b[w]-at)<(e.role==='brace'?150:1e-2)&&e.role!=='purlin'&&e.role!=='girt'&&e.role!=='fly'&&e.role!=='hang');
 const pur=kind==='frame'?built.elems.filter(e=>e.role==='purlin'&&Math.min(e.a.y,e.b.y)<=at+1&&Math.max(e.a.y,e.b.y)>=at-1):[];
 const xx=[...axes,...e.flatMap(e=>[e.a[h],e.b[h]]),...pur.map(e=>e.a.x)],zz=[0,...e.flatMap(e=>[e.a.z,e.b.z]),...pur.map(e=>e.a.z)],x0=Math.min(...xx),x1=Math.max(...xx),z1=Math.max(...zz,1000),k=Math.min(650/Math.max(100,x1-x0),265/z1),X=(x:number)=>45+(x-x0)*k,Z=(z:number)=>310-z*k;
 return <svg className="sl-drawing" viewBox="0 0 750 385" role="img" aria-label={kind==='side'?'חזית אורך מחושבת':'חתך מסגרת מחושב'}><rect width="750" height="385" fill="#f8fbfd"/>{axes.map((a,i)=><g key={i}><path d={`M${X(a)} 28V340`} stroke="#c2d5df" strokeDasharray="4 4"/><circle cx={X(a)} cy={23} r="11" stroke="#7f9cae" fill="white"/><text x={X(a)} y="27" textAnchor="middle" fontSize="10">{kind==='side'?i+1:colLabel(i)}</text>{i>0&&<><path d={`M${X(axes[i-1]!)} 342H${X(a)} M${X(axes[i-1]!)} 337v10 M${X(a)} 337v10`} stroke="#157b85"/><text x={(X(a)+X(axes[i-1]!))/2} y="361" textAnchor="middle" fontSize="11" fill="#155a65">{mm(a-axes[i-1]!)}</text></>}</g>)}<path d={`M24 310H726`} stroke="#8399aa"/>{e.map(q=><line key={q.id} x1={X(q.a[h])} y1={Z(q.a.z)} x2={X(q.b[h])} y2={Z(q.b.z)} stroke={['brace','web','chord'].includes(q.role)||q.id.includes('/TR')?'#16877c':'#274e67'} strokeWidth={q.role==='column'||q.role==='rafter'?5:q.role==='beam'||q.role==='chord'?3:2} strokeLinecap="round"/>)}
 {pur.map(q=><rect key={q.id} x={X(q.a.x)-2.5} y={Z(q.a.z)-2.5} width="5" height="5" fill="#d68a29"/>)}<text x="730" y="378" textAnchor="end" fill="#546f7e" fontSize="10">mm · axis-line preview</text></svg>;
}
