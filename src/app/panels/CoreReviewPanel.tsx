import {workshopReview} from '../../fab/workshop-review';
import {commitNumbering} from '../../fab/marks';
import {commit,fabrication} from '../store';
import {useMemo,useState,useId} from 'react';
import type {Member} from '../../model/types';
import { openCoreReview,reviewCorePart,type PartReview,type ReviewSection } from '../../fab/core-review';
import { sectionBounds,sectionDetail,loopArea,loopBounds,type Bounds } from '../../fab/core-review-output';
import {deliverCoreReview} from '../deliver';
import {get,shownInput,toast,useStore} from '../store';
const n=(x:number,d=3)=>Number(x.toFixed(d)).toLocaleString('en-US',{maximumFractionDigits:d,useGrouping:false});
const labels:Record<string,string>={'verified-flat':'מתאר אחיד בעובי · הוכח גאומטרית','unverified-flat':'לא אחיד בעובי · אין DXF שטוח','wall-section':'חתך מדוד בדופן · לא פריסה','section':'חתך מדוד במישור'};
function sectionPath(s:ReviewSection){return s.loops.map(loop=>loop.map(([x,y],i)=>(i?'L':'M')+x+' '+(-y)).join(' ')+' Z').join(' ')}
function SectionSvg({s,b,loopIndex,detail}:{s:ReviewSection;b:Bounds;loopIndex:number;detail:boolean}){
 const id=useId().replaceAll(':',''),w=Math.max(.01,b.x1-b.x0),h=Math.max(.01,b.y1-b.y0),pad=Math.max(w,h)*.075,p=Math.max(h,w)/95;
 const vb=[b.x0-pad,-b.y1-pad,w+2*pad,h+2*pad].join(' '),path=sectionPath(s);
 const loop=s.loops[loopIndex];
 const x0=b.x0,y0=-b.y0,x1=b.x1,y1=-b.y1,base=y0+pad*.45;
 return <svg role="img" aria-label={detail?'תקריב חתך בפועל':'מתאר החתך בפועל'} viewBox={vb} className="cr-section-svg">
  <defs><clipPath id={id}><rect x={x0} y={y1} width={w} height={h}/></clipPath><pattern id={id+'grid'} width={p*8} height={p*8} patternUnits="userSpaceOnUse"><path d={`M ${p*8} 0 L 0 0 0 ${p*8}`} fill="none" stroke="#e2eaf0" strokeWidth={p*.12}/></pattern></defs>
  <rect x={b.x0-pad} y={-b.y1-pad} width={w+2*pad} height={h+2*pad} fill={'url(#'+id+'grid)'}/>
  <g clipPath={'url(#'+id+')'}><path d={path} fill="#c5dce8" fillRule="evenodd" stroke="#183e51" strokeWidth={1.2} vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
   {loop&&<path d={loop.map(([x,y],i)=>(i?'L':'M')+x+' '+(-y)).join(' ')+' Z'} fill="none" stroke="#dc841f" strokeWidth={1.8} vectorEffect="non-scaling-stroke"/>}
  </g>
  <g stroke="#157982" strokeWidth={p*.15} fill="none"><path d={`M ${x0} ${base} H ${x1} M ${x0} ${base-p*.7} v ${p*1.4} M ${x1} ${base-p*.7} v ${p*1.4}`}/><path d={`M ${x0-pad*.35} ${y1} V ${y0} M ${x0-pad*.35-p*.7} ${y1} h ${p*1.4} M ${x0-pad*.35-p*.7} ${y0} h ${p*1.4}`}/></g>
  <g fill="#1b5967" fontSize={p*1.4} fontFamily="ui-monospace,monospace" stroke="white" strokeWidth={p*.18} paintOrder="stroke" direction="ltr"><text x={x0} y={base+p*1.65}>{n(x0,2)}</text><text x={x1} y={base+p*1.65} textAnchor="end">{n(x1,2)}</text><text x={(x0+x1)/2} y={base-p*.6} textAnchor="middle">{n(w,2)} mm</text><text x={x0-pad*.35-p*.7} y={y1+p*.4} textAnchor="end">{n(b.y1,2)}</text><text x={x0-pad*.35-p*.7} y={y0} textAnchor="end">{n(b.y0,2)}</text></g>
 </svg>
}
function Overview({q}:{q:PartReview}){
 const P=(a:number,b:number,label:string)=>{const min=q.mesh.bounds.min,max=q.mesh.bounds.max,w=Math.max(1,max[a]!-min[a]!),h=Math.max(1,max[b]!-min[b]!),pad=Math.max(w,h)*.05;let path='';
  for(let i=0;i<q.edges.length;i+=6)path+=`M ${q.edges[i+a]} ${-q.edges[i+b]!} L ${q.edges[i+3+a]} ${-q.edges[i+3+b]!} `;
  return <div className="cr-overview-card"><span>{label}</span><svg viewBox={`${min[a]!-pad} ${-max[b]!-pad} ${w+pad*2} ${h+pad*2}`} aria-label={label}><path d={path} stroke="#244b61" strokeWidth=".9" vectorEffect="non-scaling-stroke" fill="none"/></svg></div>
 };
 return <div className="cr-overviews">{P(0,1,'X / U')}{P(0,2,'X / N')}{P(1,2,'U / N')}</div>
}
export function PartReviewView({q,compact=false}:{q:PartReview;compact?:boolean}){
 const [sid,setSid]=useState(q.sections[0]?.id??''),[loopIndex,setLoop]=useState(-1),[coords,setCoords]=useState(false),[showOverview,setOverview]=useState(false);
 const s=q.sections.find(v=>v.id===sid)??q.sections[0],b=s?sectionBounds(s):undefined,d=s?sectionDetail(q,s):undefined;
 const verified=q.flat?.ok;
 return <section className={'cr-workspace'+(compact?' compact':'')}>
 <div className="cr-title"><div><span>KAYAN / FABRICATION CORE</span><h3>תיק חלק · <bdi>{q.id}</bdi></h3><small dir="ltr">{q.profile} · {q.material}</small></div><div className={'cr-state '+(verified?'ok':q.flat?'bad':'')}>{verified?'מוצק שטוח הוכח':q.flat?'מתאר שטוח נדחה':'חתכי פרופיל מדודים'}<small>ביקורת בלבד</small></div></div>
 <div className="cr-metrics"><div><span>חומר גלם</span><b>{n(q.stockVolume/1000,3)} <small>סמ״ק</small></b></div><div><span>חומר הוסר</span><b>{n(q.removed/1000,3)} <small>סמ״ק</small></b></div><div><span>משקל נטו</span><b>{n(q.netKg,4)} <small>ק״ג</small></b></div><div><span>מידות גוף נמדדות</span><b dir="ltr">{q.finished.map(x=>n(x,1)).join(' × ')}</b><small>mm · X / U / N</small></div></div>
 <div className="cr-proofline"><b>{q.flat?(q.flat.ok?'החתך שוחזר לגוף המלא':'החתך אינו משחזר את הגוף המלא'):'החתך מחושב מהמוצק המעובד'}</b>{q.flat&&<span dir="ltr">ΔV = {n(q.flat.extra+q.flat.missing,6)} mm³ / tol {n(q.flat.tolerance,6)}</span>}<small>{q.flat?'סבולת מספרית בלבד, לא סבולת ייצור':'חתך מישורי, לא פריסת דופן לחיתוך'}</small></div>
 {s&&b&&<><div className="cr-section-tabs" role="group" aria-label="חתכי חומר">{q.sections.map(v=><button key={v.id} aria-pressed={v.id===s.id} title={v.label} onClick={()=>{setSid(v.id);setLoop(-1);setCoords(false)}}>{v.id==='flat'?'פלטה':v.id==='wall-v+'?'V+':v.id==='wall-v-'?'V−':v.id==='wall-u+'?'U+':v.id==='wall-u-'?'U−':v.id==='cross'?'חתך רוחבי':v.id}</button>)}<button aria-pressed={showOverview} onClick={()=>setOverview(v=>!v)}>מבטים</button></div>
 <div className="cr-section-head"><div><b>{s.label}</b><span>{labels[s.kind]}</span></div><div dir="ltr">z = {n(s.plane)} mm · A = {n(s.area,2)} mm²</div></div>
 <div className={'cr-drawings'+(d?' has-detail':'')}><div className="cr-drawing"><b>חתך מלא</b><SectionSvg s={s} b={b} loopIndex={loopIndex} detail={false}/></div>{d&&<div className="cr-drawing"><b>תקריב לאזור העיבוד</b><SectionSvg s={s} b={d} loopIndex={loopIndex} detail/></div>}</div>
 {showOverview&&<><p className="cr-note">קווי גוף מוקרנים, כולל שפות נסתרות. המידות בחתכים לעיל.</p><Overview q={q}/></>}
 <div className="cr-table-wrap"><table className="cr-table"><thead><tr><th>לולאה</th><th>סוג</th><th>שטח mm²</th><th dir="ltr">X min…max</th><th dir="ltr">Y min…max</th><th>נקודות</th></tr></thead><tbody>{s.loops.map((loop,i)=>{const a=loopArea(loop),b=loopBounds(loop);return <tr key={i} aria-selected={loopIndex===i} onClick={()=>{setLoop(i);setCoords(true)}}><td><button aria-label={'בחר לולאה '+(i+1)} onClick={e=>{e.stopPropagation();setLoop(i);setCoords(true)}}>{i+1}</button></td><td>{a>0?'חומר':'פתח'}</td><td dir="ltr">{n(Math.abs(a))}</td><td dir="ltr">{n(b.x0)} … {n(b.x1)}</td><td dir="ltr">{n(b.y0)} … {n(b.y1)}</td><td>{loop.length}</td></tr>})}</tbody></table></div>
 {coords&&loopIndex>=0&&s.loops[loopIndex]&&<div className="cr-coordinates"><div><b>קואורדינטות לולאה {loopIndex+1} (מ״מ, ביחס לייחוס)</b><button onClick={()=>{setCoords(false);setLoop(-1)}}>סגור</button></div><div className="cr-table-wrap"><table className="cr-table" dir="ltr"><thead><tr><th>Pt</th><th>X</th><th>Y</th></tr></thead><tbody>{s.loops[loopIndex]!.map((p,i)=><tr key={i}><td>{i+1}</td><td>{n(p[0],5)}</td><td>{n(p[1],5)}</td></tr>)}</tbody></table></div></div>}
 </>}
 <div className="cr-cut-schedule"><h4>פעולות חומר נמדדות</h4>{q.cuts.map(c=><div key={c.id}><bdi>{c.id}</bdi><span>{n(c.removed,2)} mm³</span><span>{c.fragments} גושים</span><span>{c.retained} גוף נותר</span></div>)}</div>
 <p className="cr-disclaimer">ביקורת גאומטרית בלבד. אין אימות חוזק נטו, כלי עבודה, ריתוכים, ברגים, סבולות ייצור או אישור הנדסי. קדח עגול בליבה מיוצג בפוליגון בן 128 צלעות.</p>
 </section>
}
export function PreviewPartReview({member}:{member:Member}){
 const q=useMemo(()=>{try{return {part:reviewCorePart(member)}}catch(e){return {error:(e as Error).message}}},[member]);
 return q.part?<PartReviewView key={q.part.geometryKey} q={q.part} compact/>:<p className="bad-t">{q.error}</p>
}
export function CoreReviewPanel(){
 const p=useStore(shownInput),m=useStore(s=>s.m),busy=useStore(s=>s.busy),failed=useStore(s=>s.failed),[selected,setSelected]=useState(''),[exporting,setExporting]=useState('');
 const result=useMemo(()=>{try{return {r:openCoreReview({p,m,current:()=>get().p,failed})}}catch(e){return {error:(e as Error).message}}},[p,m,failed]);
 const r=result.r;
 const report=useMemo(()=>{try{return r?{data:workshopReview(r)}:{}}catch(e){return {error:(e as Error).message}}},[r]);
 const q=r?.parts.find(q=>q.id===selected)??r?.parts[0];
 const data=report.data,part=data?.parts.find(x=>x.member===q?.id);
 function fixMarks(){
  if(!r||get().p!==p||busy||exporting)return;
  try{const marks=commitNumbering(p,fabrication());commit(x=>({...x,marks}));toast('המספור קובע בפרויקט',false,true)}
  catch(e){toast((e as Error).message,true)}
 }
 async function run(kind:'zip'|'pdf'|'dxf'){
  if(!r||!q||busy||exporting)return;setExporting(kind);
  try{await deliverCoreReview(r,q,kind);toast('תיק ביקורת הופק, אינו קובץ ייצור',false,true)}
  catch(e){toast('הפקה חסומה: '+(e as Error).message,true)}finally{setExporting('')}
 }
 return <div className="cr-panel"><div className="cr-panel-intro"><h3>מרכז תיקי חלקים</h3><p>נתוני הליבה מתוך הגוף המעובד בלבד. ההפקה הרגילה נשארת חסומה.</p></div>
 {result.error&&<div className="alert bad">{result.error}</div>}{r&&q&&<><div className="cr-section-tabs">{r.parts.map(v=><button key={v.id} aria-pressed={q.id===v.id} onClick={()=>setSelected(v.id)}>{v.id} · {v.profile}</button>)}</div>{report.error&&<div className="alert bad">{report.error}</div>}
 {part&&data&&<div className="part142">
 <header><b dir="ltr">{part.mark}　/　{part.assembly}</b><span>{part.provisional?'מספור זמני':'מספור מקובע'}</span>
 {data.index.some(x=>x.provisional)&&<button disabled={busy||!!exporting} onClick={fixMarks}>קיבוע מספור</button>}</header>
 <div><span>משקל נטו <b>{n(q.netKg,4)} ק״ג</b></span>
 {part.area!==undefined&&<><span>פתחים בפריסה <b>{part.openings}</b></span><span>שטח נטו <b>{n(part.area,2)} ממ״ר</b></span><span>לוח <b>{part.sheet??'לא שובץ'}</b></span></>}
 {part.walls.length>0&&<><span>אזורי הסרה <b>{part.slotCount}</b></span>{part.walls.map(w=><span key={w.key} dir="ltr">{w.key.toUpperCase()} <b>{w.slots.length}</b></span>)}</>}
 </div>
 {part.excluded&&<p>לא שובץ בלוח · {part.excluded}</p>}
 {!!part.auxiliaryHoles&&<p>יש לבדוק בנפרד {part.auxiliaryHoles} קדחים שאינם פעולות ליבה.</p>}
 <small>בפרויקט {data.index.length} חלקים · {data.bom.assemblies.length} טיפוסי מכלולים · {data.nest.sheets.length} לוחות · {data.excluded.length+data.nest.unplaced.length} סימונים מחוץ לפריסה</small>
 </div>}
 <div className="cr-export"><button className="cr-primary" disabled={busy||!!exporting} onClick={()=>void run('zip')}>תיק פרויקט לביקורת ZIP</button><button disabled={busy||!!exporting} onClick={()=>void run('pdf')}>PDF חתכים</button><button disabled={busy||!!exporting||!q.flat?.ok} onClick={()=>void run('dxf')}>DXF ביקורת בלבד</button>{exporting&&<small>מפיק…</small>}</div><small className="cr-note">התיק כולל רשימת חלקים, חיתוך מוטות מוצע, חתכי דפנות ותצוגת פריסה. DXF רק לפלטה שעברה שחזור נפח. אין שכבת CAM, מסלול כלי או פיצוי קרף.</small><PartReviewView key={q.geometryKey} q={q}/></>}
 </div>
}
