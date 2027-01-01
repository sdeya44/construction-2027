import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {DrawingExpression} from './DrawingExpression';
import {annotationLayout,branch,changeExpression,intervalChain,type NodePath} from '../drawing-annotations';
import {parseLanguage,compileLanguage,expressionInfo,isConditional,formatValue,sourceName,type Node} from '../engineering-language';
import {datumCatalog,refKey,relationResult,measureRelation,relationSymbol,isAssemblyMotion,validGeometryRelation,type Datum} from '../../connect/geometry-relations';
import {componentExpressions,setParameter} from '../architect';
import {LanguageReadout,LanguageEditor} from './EngineeringLanguage';
import type {Model,JointState} from '../../connect/engine';
import type {ConnChoice,JointComp,Val,GeometryConstraint,GeometryRelation} from '../../model/types';
import type {PlateRef} from '../../connect/builder';
import {featureSymbol} from '../../connect/recipe';
import {surfaces,refPoint} from '../../connect/comps';
import {memberSolid} from '../../geometry/solid';
import {localFrame} from '../../geometry/frame';
import {view} from '../../connect/site';
import {add,cross,dot,len,norm,scale,sub,v3,type Vec3} from '../../core/vec';
import type {Vars} from '../../core/expr';
import {jointDir} from './angle';
import {canonicalDatum,closestHoleEdge,coordinates,describeFormula,makeLink,measureLabel,ownerOfPlate,plateBounds,plateFrame,platePoint,projectedLength,refsOf,simpleLink,sourcesFor,valueOf,type SketchFrame} from '../visual-relations';

type Point=[number,number];
type Field={id:string;title:string;expr:Val;actual?:number;unit:string;disabled?:boolean;guard?:string;keepContact?:boolean;set?:(v:Val,keepContact?:boolean)=>void;dimension?:[Point,Point,Point];anchor?:Point};
type DrawingNote={id:string;title:string;subtitle?:string;expr?:Val;unit?:string;anchor?:Point;other?:Point;kind:'dimension'|'condition'|'constraint'|'expression'|'symbol';status?:'ok'|'bad'|'unknown';set?:(v:Val)=>void;remove?:()=>void;advanced?:()=>void;numericOnly?:boolean;field?:Field;symbolic?:boolean};
type Source={id:string;label:string;value?:number;segment?:[Point,Point];anchor?:Point};
type Props={model:Model;j:JointState;draft:ConnChoice;scope:Vars;component?:JointComp;selectedPhysical?:string;editable:boolean;onPick:(id:string)=>void;onComp:(q:JointComp)=>void;onFeature:(p:PlateRef,field:'width'|'height',v:Val)=>void;onVariable:(id:string)=>void;onSurface:(q:JointComp)=>void;onRule:(label:string,expr:string)=>void;onSelectRule:(id:string)=>void;onEditDraft:(fn:(c:ConnChoice)=>ConnChoice)=>void;onGeometryRule:(q:GeometryConstraint)=>void};
const W=1120,H=520;
const fmt=(v:number|undefined)=>v===undefined?'?':String(Math.round(v*100)/100);
const at=(p:Point,q:Point,t=.5):Point=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
const cl=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
const owns=(q:JointComp|undefined,k:string)=>!!q&&(k===q.id||k.startsWith(q.id+'.')||k.startsWith(q.id+"'"));
const txt=(v:Val)=>String(v);
function frameFor(j:JointState,p?:PlateRef):SketchFrame{
 if(p)return plateFrame(p);
 const n=jointDir(j,'front'),up0=sub(v3(0,0,1),scale(n,n.z)),up=len(up0)>.01?norm(up0):norm(sub(j.site.dir,scale(n,dot(j.site.dir,n)))),right=norm(cross(up,n));
 return {origin:refPoint(j.site),right,up,normal:n};
}
function dimLine(a:Point,b:Point,c:Point):{a:Point;b:Point;mid:Point}{
 const d:Point=[b[0]-a[0],b[1]-a[1]],l=Math.hypot(...d)||1,n:Point=[-d[1]/l,d[0]/l],t=(c[0]-a[0])*n[0]+(c[1]-a[1])*n[1],u:Point=[a[0]+n[0]*t,a[1]+n[1]*t],v:Point=[b[0]+n[0]*t,b[1]+n[1]*t];return{a:u,b:v,mid:at(u,v)};
}
function Dimension({f,active,onPick,position}:{f:Field;active:boolean;onPick:()=>void;position?:Point}){
 const d=f.dimension&&dimLine(...f.dimension),p=d?.mid??f.anchor??[450,460],lx=position?.[0]??cl(p[0],85,W-85),ly=position?.[1]??cl(p[1],31,420),linked=refsOf(f.expr).length>0,ink=active?'#086f99':linked?'#087e80':'#455d70';
 return <g className={'vs-dimension '+(active?'active':'')} role="button" tabIndex={0} aria-label={'ערוך '+f.title} onClick={onPick} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick()}}}>
 {d&&<><path d={`M${f.dimension![0]} L${d.a} M${f.dimension![1]} L${d.b}`} stroke={ink} strokeWidth=".9" fill="none"/><line x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} stroke={ink} strokeWidth={active?2:1.2} markerStart="url(#vs-arrow)" markerEnd="url(#vs-arrow)"/></>}
 {Math.hypot(lx-p[0],ly-p[1])>3&&<path d={`M${p} L${lx},${ly}`} stroke={ink} strokeWidth=".9" strokeDasharray="3 3" fill="none"/>}
 <rect x={lx-72} y={ly-15} width="144" height="30" rx="6" fill={active?'#e3f4fb':'white'} stroke={ink} strokeWidth={active?2:1}/>
 <text x={lx} y={ly+4.3} textAnchor="middle" fontSize="13" fontWeight={active?700:600} fill={ink}>{f.title} · {fmt(f.actual??undefined)}{f.unit==='מ״מ'?'':''}{linked?' ↗':''}</text>
 </g>
}
function SourceMark({s,active,linking,onPick}:{s:Source;active:boolean;linking:boolean;onPick:()=>void}){
 if(!s.segment||!s.anchor)return null;const [a,b]=s.segment,l=s.anchor;
 return <g className={"vs-source "+(active?"eng-active-source":"")} data-source={s.id} data-linked={active?"true":"false"} role="button" tabIndex={0} aria-label={'מקור '+s.label} onClick={onPick} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick()}}}>
 <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#0a8c8b" strokeWidth={active?3:1.8} markerStart="url(#vs-source-arrow)" markerEnd="url(#vs-source-arrow)"/>
 <path d={`M${at(a,b)} L${l}`} stroke="#0a8c8b" strokeWidth=".9" fill="none"/>
 <circle cx={a[0]} cy={a[1]} r="3" fill="#0a8c8b"/><circle cx={b[0]} cy={b[1]} r="3" fill="#0a8c8b"/>
 <rect x={l[0]-74} y={l[1]-14} width="148" height="28" rx="5" fill={active?'#d6f2ed':'white'} stroke="#0a8c8b" strokeWidth={linking?2:1}/>
 <text x={l[0]} y={l[1]+4} textAnchor="middle" fontSize="12" fontWeight="600" fill="#087b7b">{s.label} · {fmt(s.value)}</text></g>
}
function FieldEditor({f,draft,scope,component,editable,sourcePick,setSourcePick,onVariable,onRule}:{f:Field;draft:ConnChoice;scope:Vars;component?:JointComp;editable:boolean;sourcePick?:string;setSourcePick:(v:string|undefined)=>void;onVariable:(id:string)=>void;onRule:(label:string,expr:string)=>void}){
 const initial=simpleLink(f.expr),[mode,setMode]=useState<'fixed'|'linked'|'formula'>(typeof f.expr==='number'?'fixed':initial?'linked':'formula');
 const [literal,setLiteral]=useState(String(f.actual??valueOf(f.expr,scope)??'')),[source,setSource]=useState(initial?.source??''),[factor,setFactor]=useState(String(initial?.factor??1)),[offset,setOffset]=useState(String(initial?.offset??0)),[formula,setFormula]=useState(txt(f.expr));
 const [error,setError]=useState(''),[limit,setLimit]=useState(''),[keepContact,setKeepContact]=useState(true);
 const options=sourcesFor(scope,draft,component?.id);if(source&&!options.includes(source))options.push(source);
 useEffect(()=>{if(sourcePick){setMode('linked');setSource(sourcePick);setSourcePick(undefined)}},[sourcePick,setSourcePick]);
 let pending:Val|undefined;try{pending=mode==='fixed'?(literal.trim()!==''&&Number.isFinite(Number(literal))?Number(literal):undefined):mode==='linked'?(source&&factor.trim()!==''&&offset.trim()!==''?makeLink({source,factor:Number(factor),offset:Number(offset)}):undefined):formula.trim()&&Number.isFinite(Number(formula))?Number(formula):formula.trim()||undefined}catch{}
 const value=pending===undefined?undefined:valueOf(pending,scope),unresolved=value===undefined;
 function save(){if(pending===undefined||unresolved||!f.set)return;try{f.set(pending,keepContact);setError('')}catch(e){setError((e as Error).message)}}
 const existing=f.guard?draft.constraints?.filter(r=>String(r.expr).startsWith(f.guard+'>='))??[]:[];
 const ref=refsOf(f.expr),vars=ref.filter(r=>draft.vars?.some(q=>q.name===r));
 return <div className="vs-editor" aria-label="עריכת מידה על השרטוט">
 <div className="vs-editor-title"><div><b>{f.title} <bdi>{fmt(f.actual??valueOf(f.expr,scope))} {f.unit}</bdi></b><small>{f.guard?'מדידה מהמתאר והקדחים בפועל':describeFormula(f.expr,draft)}</small></div><span className={ref.length?'vs-pill linked':'vs-pill'}>{f.guard?'מדידה':ref.length?'מקושרת':'קבועה'}</span></div>
 {f.guard&&editable?<div className="vs-guard"><div><b>הגבל את המידה בפועל</b>{existing.map(r=><strong key={r.id} className={valueOf(r.expr,scope)===1?'arc-ok':'arc-bad'}> · {valueOf(r.expr,scope)===1?'✓ עומד בדרישה':valueOf(r.expr,scope)===undefined?'ממתין לבדיקה':'× חריגה'} {String(r.expr).slice(f.guard!.length+2)} מ״מ</strong>)}<small>מרחק ממרכז הקדח לשפה. הבדיקה חוסמת חריגה ואינה מזיזה קדחים.</small></div><label>מינימום במ״מ<input aria-label="מרחק שפה מזערי נדרש" type="number" min="0" value={limit} onChange={e=>setLimit(e.target.value)}/></label><button className="arc-primary" disabled={limit.trim()===''||!Number.isFinite(Number(limit))||Number(limit)<0} onClick={()=>{onRule(f.title+' ≥ '+Number(limit)+' מ״מ',f.guard+'>='+Number(limit));setLimit('')}}>הוסף אילוץ</button></div>:f.disabled||!f.set||!editable?<p className="vs-muted">המידה נמדדת מהמודל ואינה ניתנת לשינוי כאן, או שהטיוטה עדיין אינה עדכנית.</p>:<>
 <div className="vs-mode"><button aria-pressed={mode==='fixed'} onClick={()=>setMode('fixed')}>מידה קבועה</button><button aria-pressed={mode==='linked'} onClick={()=>setMode('linked')}>קישור למידה אחרת</button><button aria-pressed={mode==='formula'} onClick={()=>setMode('formula')}>חיבור מקורות ותנאים</button></div>
 <div className="vs-form">{mode==='fixed'?<label>ערך {f.unit}<input aria-label="ערך מידה בשרטוט" type="number" value={literal} onChange={e=>setLiteral(e.target.value)}/></label>:mode==='linked'?<><label>מידת מקור<select aria-label="מידת מקור בשרטוט" value={source} onChange={e=>setSource(e.target.value)}><option value="">בחר מידה בשרטוט או ברשימה</option>{options.map(s=><option key={s} value={s}>{measureLabel(s,draft)} · {fmt(scope[s])}</option>)}</select></label><label>כפולה<input aria-label="כפולת קשר" type="number" step="any" value={factor} onChange={e=>setFactor(e.target.value)}/></label><label>תוספת<input aria-label="תוספת קשר" type="number" step="any" value={offset} onChange={e=>setOffset(e.target.value)}/></label></>:<LanguageEditor value={formula} draft={draft} scope={scope} unit={f.unit} onChange={setFormula} rawLabel="משוואה בשרטוט" initialExpanded={typeof f.expr==='number'||!!initial}/>}<div className="vs-computed"><small>{pending!==f.expr?'ערך צפוי אחרי החלה':'ערך מחושב'}</small><strong>{fmt(value)} <small>{f.unit}</small></strong></div><button className="arc-primary" disabled={unresolved||pending===f.expr} onClick={save}>{mode==='fixed'&&ref.length?'נתק קשר וקבע מידה':'החל מידה'}</button></div>
 {pending!==undefined&&pending!==f.expr&&value!==undefined&&Math.abs(value-(f.actual??valueOf(f.expr,scope)??value))>1e-6&&<small className="eng-pending">השרטוט מציג את המידה האחרונה שנבנתה. לחץ החל מידה כדי לבנות את הערך החדש.</small>}
 {mode==='linked'&&pending!==undefined&&<LanguageReadout value={pending} draft={draft} scope={scope} unit={f.unit}/>}
 {f.keepContact&&mode==='fixed'&&<label className="vs-keep"><input type="checkbox" checked={keepContact} onChange={e=>setKeepContact(e.target.checked)}/> שמור את ההצמדה לגוף הקורה בעת שינוי העובי</label>}
 {unresolved&&<small className="arc-bad">בחר מקור וערכים תקינים לפני החלה.</small>}
 {mode==='linked'&&<small>בחר את מקור הקשר בירוק על השרטוט, או ברשימה. השינוי ייבנה מחדש ויעבור בדיקה.</small>}
 {error&&<small className="arc-bad">{error}</small>}
 </>}
 {!!vars.length&&<div className="vs-shared">{vars.map(v=><button key={v} onClick={()=>onVariable(v)}>ערוך {measureLabel(v,draft)} לכל הרכיבים המקושרים</button>)}</div>}
 </div>
}
export function ArchitectSketch({model,j,draft,scope,component,selectedPhysical,editable,onPick,onComp,onFeature,onVariable,onSurface,onRule,onSelectRule,onEditDraft,onGeometryRule}:Props){
 const b=j.b,plates=j.plates;
 const [selectedId,setSelectedId]=useState(''),[activeId,setActiveId]=useState(''),[sourcePick,setSourcePick]=useState<string>();
 const sheetRef=useRef<SVGSVGElement>(null),[noteHeights,setNoteHeights]=useState<Record<string,number>>({});
 const [canvas,setCanvas]=useState(true),[noteId,setNoteId]=useState(''),[pending,setPending]=useState<{id:string;expr:Val}>(),[sourcePath,setSourcePath]=useState<NodePath>(),[pickingMeasure,setPickingMeasure]=useState(false),[measureRefs,setMeasureRefs]=useState<string[]>([]),[measureTarget,setMeasureTarget]=useState(''),[message,setMessage]=useState('');
 const compPlate=component?.k==='plate'?plates.find(p=>owns(component,p.key)):component?.k==='bolts'?plates.find(p=>component.on===p.key+'+'||component.on===p.key+'-'):undefined;
 const physical=plates.find(p=>p.id===selectedPhysical||p.key===selectedPhysical);
 const p=compPlate??physical??plates.find(q=>q.id===selectedId)??plates[0],owner=ownerOfPlate(p,draft),plateComp=owner?.k==='plate'?owner:undefined,boltComp=component?.k==='bolts'?component:undefined;
 useEffect(()=>{setNoteId('');setPending(undefined);setSourcePath(undefined);/* אחרי הוספת אילוץ נבחר האילוץ, והמידה שעליה הוא חל נשארת מוצגת */setActiveId(id=>!component&&p&&id.startsWith(p.key+':')?id:'')},[component?.id,p?.key]);
 const f=useMemo(()=>frameFor(j,p),[j,p]);
 const bounds=p&&plateBounds(p),sView=view(j.site.sec);
 const half=Math.max(1,bounds?bounds.x1-bounds.x0:150,bounds?bounds.y1-bounds.y0:150);
 const k=Math.min(2.5,235/half,300/Math.max(190,Math.abs(dot(sView.f.v,f.up))>.9?sView.s.h:190));
 const center=p&&bounds?[(bounds.y0+bounds.y1)/2,(bounds.x0+bounds.x1)/2]:[0,0];
 const P=(v:Vec3):Point=>{const [x,y]=coordinates(f,v);return[560+(x-center[0]!)*k,222-(y-center[1]!)*k]};
 const pp=(x:number,y:number)=>P(platePoint(p!,x,y));
 const worlds=useMemo(()=>{const ids=new Set([j.site.sec.id,j.site.main?.id,j.site.sec2?.id,j.site.mate?.id]);return model.members.filter(m=>ids.has(m.id)||m.connId===j.id).flatMap(m=>{if(m.kind==='bolt'||m.kind==='anchor')return [];try{return[{id:m.id,own:m.connId===j.id,edges:memberSolid(m).edges}]}catch{return []}})},[model,j.id,j.site]);
 const fields:Field[]=[];
 const compField=(q:JointComp,key:string,title:string,unit='מ״מ',actual?:number,dimension?:[Point,Point,Point],anchor?:Point):Field=>{
  const expr=(q as unknown as Record<string,Val>)[key];return {id:q.id+':'+key,title,expr,actual:actual??valueOf(expr,scope),unit,dimension,anchor,set:v=>onComp({...q,[key]:v})};
 };
 if(p&&bounds){
  const {x0,x1,y0,y1}=bounds,top=pp(x1,y0),right=pp(x1,y1),bottom=pp(x0,y1);
  const dW:[Point,Point,Point]=[right,bottom,[right[0]+48,(right[1]+bottom[1])/2]],dH:[Point,Point,Point]=[top,right,[(top[0]+right[0])/2,top[1]-42]];
  const create=(field:'width'|'height',key:'w'|'h',title:string,actual:number,dimension:[Point,Point,Point]):Field=>{
   const drive=draft.featureDrives?.find(q=>q.kind==='plate'&&q.key===p.key&&q.field===field);
   if(plateComp&&plateComp.shape!=='free'&&!(plateComp.shape==='round'&&key==='h')&&!drive)return compField(plateComp,key,title,'מ״מ',actual,dimension);
   return {id:p.key+':'+key,title,expr:drive?.drive.expr??actual,actual,dimension,unit:'מ״מ',disabled:!!drive?.drive.locked||!!plateComp&&plateComp.shape==='free'||!!plateComp&&plateComp.shape==='round',set:v=>onFeature(p,field,v)};
  };
  fields.push(create('width','w','גובה פלטה',x1-x0,dW),create('height','h','רוחב פלטה',y1-y0,dH));
  if(plateComp){
   const thickness=compField(plateComp,'t','עובי פלטה','מ״מ',p.t,undefined,[165,463]),yl=simpleLink(plateComp.y);
   if(plateComp.mode==='stand'&&plateComp.on==='main.near'&&plateComp.rot===0&&!plateComp.both&&yl?.source==='tw'&&yl.factor===.5&&Math.abs(yl.offset-p.t/2)<.001){
    thickness.keepContact=true;thickness.set=(v,keep)=>onComp({...plateComp,t:v,...(keep&&typeof v==='number'?{y:makeLink({source:'tw',factor:.5,offset:v/2})}:{})});
   }
   fields.push(thickness,...(draft.constraints?.some(r=>r.relation?.drive===plateComp.id)?[]:[compField(plateComp,'x','היסט X','מ״מ'),compField(plateComp,'y','היסט Y','מ״מ')]),compField(plateComp,'a','גרון ריתוך','מ״מ'));
  }else fields.push({id:p.key+':t',title:'עובי פלטה',expr:p.t,actual:p.t,unit:'מ״מ',disabled:true,anchor:[165,463]});
  const witness=closestHoleEdge(p);if(witness){const a=pp(...witness.hole),z=pp(...witness.edge),mid=at(a,z);fields.push({id:p.key+':edgeMin',title:'מרחק קדח לשפה',expr:witness.signed,actual:witness.signed,unit:'מ״מ',guard:featureSymbol('plate',p.key,'edgeMin'),dimension:[a,z,[mid[0]+42,mid[1]+32]]})}
 }
 if(boltComp){
  const refs=b?.boltRefs.filter(r=>owns(boltComp,r.key))??[],s=b&&surfaces(b).find(r=>r.key===boltComp.on);
  const counts=[valueOf(boltComp.nx,scope),valueOf(boltComp.ny,scope)];const pitch=(ax:'x'|'y')=>{if(!s||!refs[0])return;const a=refs[0].p,dir=s[ax],r=refs.find(q=>Math.abs(dot(sub(q.p,a),dir))>1&&Math.abs(dot(sub(q.p,a),s[ax==='x'?'y':'x']))<.05);if(!r)return;const A=P(a),B=P(r.p);if(Math.hypot(B[0]-A[0],B[1]-A[1])<8)return;return[A,B,[(A[0]+B[0])/2+35,(A[1]+B[1])/2+35]] as [Point,Point,Point]};
  fields.push(compField(boltComp,'px','פסיעה X','מ״מ',undefined,counts[0]!>1?pitch('x'):undefined),compField(boltComp,'py','פסיעה Y','מ״מ',undefined,counts[1]!>1?pitch('y'):undefined),compField(boltComp,'d','קוטר בורג','מ״מ',undefined,undefined,refs[0]?P(refs[0].p):undefined),compField(boltComp,'nx','כמות X','יח׳'),compField(boltComp,'ny','כמות Y','יח׳'),compField(boltComp,'x','היסט X'),compField(boltComp,'y','היסט Y'));
 }
 const relevant=boltComp?fields.filter(q=>q.id.startsWith(boltComp.id+':')||!!q.guard):fields;
 if(canvas&&component)for(const [key] of componentExpressions(component))if(key!=='when'&&!key.startsWith('pts')&&!relevant.some(q=>q.id===component.id+':'+key)&&!(['x','y','rot'].includes(key)&&draft.constraints?.some(r=>r.relation?.drive===component.id)))relevant.push(compField(component,key,({w:'מידת X',h:'מידת Y',x:'היסט X',y:'היסט Y',nx:'כמות X',ny:'כמות Y',rot:'סיבוב',n:'כמות חזרות',step:'פסיעת חזרה',snip:'קיטום',len:'אורך',t:'עובי',a:'גרון ריתוך'} as Record<string,string>)[key]??key,['nx','ny','n'].includes(key)?'יח׳':key==='rot'?'°':'מ״מ'));
 const active=relevant.find(q=>q.id===activeId)??relevant.find(q=>refsOf(q.expr).length>0)??relevant[0];
 const activeGuard=active?.guard&&draft.constraints?.find(r=>String(r.expr).startsWith(active.guard!+'>='));
 const activeRefs=active?refsOf(pending?.id===active.id?pending.expr:active.expr):[],allRefs=canvas?[...relevant.flatMap(q=>refsOf(q.expr)),...draft.constraints?.flatMap(q=>refsOf(q.expr))??[],...draft.comps?.flatMap(q=>componentExpressions(q).flatMap(([,v])=>refsOf(v)))??[],...draft.vars?.flatMap(q=>refsOf(q.expr))??[]]:activeRefs,sourceKeys=[...new Set([...allRefs,...activeRefs,...sourcesFor(scope,draft,plateComp?.id).filter(q=>sourcePath!==undefined||['h','gap','mh','b','tw'].includes(q))])];
 // A source segment is shown only when the actual geometric distance projects
 // without foreshortening into this particular view. No invented datum arrows.
 function sourceData(id:string):Source{
  const sym=canonicalDatum(id),label=measureLabel(id,draft),value=scope[id]??scope[sym],result:Source={id,label,value};
  if(value===undefined||!Number.isFinite(value))return result;
  let A:Vec3|undefined,B:Vec3|undefined;
  if(['h','b','tw','tf','mh','mb','mtw','mtf'].includes(sym)){
   const main=sym.startsWith('m'),m=main?j.site.main:j.site.sec;if(!m)return result;
   const f0=localFrame(m),ss=view(m).s,key=main?sym.slice(1):sym,axis=key==='h'||key==='tf'?f0.v:f0.u;
   if(Math.abs(dot(axis,f.normal))>.02)return result;
   // Section station on actual member axis near the chosen joint, shifted away
   // from the selected plate for readability without changing the datum length.
   const t0=dot(sub(refPoint(j.site),m.start),f0.ex),dir=dot(j.site.dir,f0.ex)>=0?1:-1;
   const along=main?cl(t0+Math.min(200,f0.length/4),0,f0.length):cl(t0+dir*Math.min(220,f0.length/3),0,f0.length);
   const o=add(m.start,scale(f0.ex,along)),solid=memberSolid(m),c=add(o,add(scale(f0.u,solid.du),scale(f0.v,solid.dv)));
   const middle=key==='tf'?add(c,scale(f0.v,ss.h/2-ss.tf/2)):c;
   A=add(middle,scale(axis,-value/2));B=add(middle,scale(axis,value/2));
  }else if(sym==='gap'&&b){
   const a=surfaces(b).find(q=>q.key==='main.near'),z=surfaces(b).find(q=>q.key==='sec.end');if(a&&z){A=a.o;B=add(a.o,scale(a.n,dot(sub(z.o,a.o),a.n)));if(Math.abs(len(sub(B,A))-Math.abs(value))>.1)return result}
  }else{
   const m=/^(.+)\.(w|h|t)$/.exec(id),q=m&&plates.find(q=>q.key===m[1]);if(q&&m){const bb=plateBounds(q);if(m[2]==='w'){A=platePoint(q,bb.x0,bb.y1);B=platePoint(q,bb.x1,bb.y1)}else if(m[2]==='h'){A=platePoint(q,bb.x1,bb.y0);B=platePoint(q,bb.x1,bb.y1)}else{A=add(q.o,scale(q.n,-q.t/2));B=add(q.o,scale(q.n,q.t/2))}}
  }
  if(A&&B&&Math.abs(projectedLength(f,A,B)-Math.abs(value))<Math.max(.05,Math.abs(value)*.005)){
   const a=P(A),z=P(B);if([a,z].every(q=>q[0]>25&&q[0]<W-25&&q[1]>22&&q[1]<405)&&Math.hypot(z[0]-a[0],z[1]-a[1])>4){const l=at(a,z);result.segment=[a,z];result.anchor=sym==='gap'?[cl(l[0]-104,90,W-90),cl(l[1]+55,22,404)]:[cl(l[0]+(Math.abs(a[0]-z[0])<10?83:0),80,W-80),cl(l[1]-(Math.abs(a[1]-z[1])<10?23:0),22,404)]}
  }
  return result;
 }
 const sdata=sourceKeys.map(id=>{try{return sourceData(id)}catch{return {id,label:measureLabel(id,draft),value:scope[id]} as Source}}),showSources=sdata.filter(s=>s.segment),linked=sdata.filter(s=>activeRefs.some(r=>canonicalDatum(r.toLowerCase())===canonicalDatum(s.id.toLowerCase())));
 const relationAnchor=active?.dimension?dimLine(...active.dimension).mid:active?.anchor;
 const symbolic=(canvas?[]:linked.filter(s=>!s.segment).slice(0,3)).map((s,i)=>({...s,at:[132+i*210,382] as Point}));
 // Preserve physical measurement endpoints. Only label centres move to avoid overlap.
 const visibleDimensions=relevant.filter(q=>(q.dimension||q.anchor&&q.anchor[1]<410)&&(!q.guard||canvas||q.id===active?.id));
 const labelPositions=new Map<string,Point>(),occupied:{p:Point;w:number;h:number}[]=symbolic.map(x=>({p:x.at,w:206,h:34}));
 const reserve=(id:string,base:Point,w:number,h:number)=>{const offsets:Point[]=[[0,0],[0,-38],[0,38],[-82,0],[82,0],[-160,0],[160,0],[0,-76],[0,76],[-82,-38],[82,-38],[-82,38],[82,38],[-160,-38],[160,38],[-240,0],[240,0]];const tries=offsets.map(([dx,dy]):Point=>[cl(base[0]+dx,canvas?345+w/2:w/2+15,canvas?775-w/2:W-w/2-15),cl(base[1]+dy,h/2+16,411-h/2)]);const fits=(p:Point)=>occupied.every(q=>Math.abs(p[0]-q.p[0])>=(w+q.w)/2+5||Math.abs(p[1]-q.p[1])>=(h+q.h)/2+4);let pos=tries.find(fits);if(!pos){const all:Point[]=[];for(let y=33;y<=391;y+=36)for(let x=canvas?420:100;x<=(canvas?700:W-100);x+=25)all.push([x,y]);pos=all.filter(fits).sort((a,b)=>Math.hypot(a[0]-base[0],a[1]-base[1])-Math.hypot(b[0]-base[0],b[1]-base[1]))[0]??tries[0]!}occupied.push({p:pos,w,h});labelPositions.set(id,pos);return pos};
 const sorted=[...visibleDimensions].sort((a,b)=>Number(b.id===active?.id)-Number(a.id===active?.id));
 for(const q of sorted)reserve('d:'+q.id,q.dimension?dimLine(...q.dimension).mid:q.anchor!,144,30);
 const visibleSources=showSources.filter(s=>(canvas&&(sourcePath!==undefined||allRefs.some(r=>canonicalDatum(r.toLowerCase())===canonicalDatum(s.id.toLowerCase()))))||activeRefs.some(r=>canonicalDatum(r.toLowerCase())===canonicalDatum(s.id.toLowerCase()))||(active?.title==='גובה פלטה'&&canonicalDatum(s.id)==='h')||(active?.title==='רוחב פלטה'&&canonicalDatum(s.id)==='gap')).map(s=>s.anchor?{...s,anchor:reserve('s:'+s.id,s.anchor,148,28)}:s);
 const selectPlate=(q:PlateRef)=>{if(pickingMeasure)return;setSelectedId(q.id);setActiveId('');setNoteId('');setPending(undefined);setSourcePath(undefined);onPick(q.id)};
 const section=p?plates.filter(q=>Math.abs(dot(p.n,q.n))>.995).map(q=>({p:q,z:dot(sub(q.o,p.o),p.n),t:q.t})):[],z0=Math.min(0,...section.map(q=>q.z-q.t/2)),z1=Math.max(1,...section.map(q=>q.z+q.t/2)),sk=Math.min(4,180/(z1-z0));
 const ss=plateComp&&b?surfaces(b).find(q=>q.key===plateComp.on):undefined,ref=ss?P(ss.o):undefined;

 // All display values derive from the existing draft and regenerated model.
 // Actual physical dimensions stay in the centre; annotations occupy the paper
 // margins with leaders, rather than a separate property form.
 const onSheet:DrawingNote[]=[];
 const pointOf=(id:string):Point|undefined=>{
  const q=plates.find(z=>z.key===id||z.key.startsWith(id+'.')||z.key.startsWith(id+"'")||z.key===id+'a'||z.key===id+'b');
  if(q){const bb=plateBounds(q);return P(platePoint(q,(bb.x0+bb.x1)/2,(bb.y0+bb.y1)/2))}
  const br=b?.boltRefs.find(z=>z.key===id||z.key.startsWith(id+'.'));
  if(br)return P(br.p);return undefined
 };
 const names:Record<string,string>={w:'מידת X',h:'מידת Y',t:'עובי',x:'היסט X',y:'היסט Y',rot:'סיבוב',nx:'כמות X',ny:'כמות Y',px:'פסיעה X',py:'פסיעה Y',d:'קוטר',a:'גרון ריתוך',len:'אורך',when:'תנאי קיום',n:'כמות חזרות',step:'פסיעת חזרה',snip:'קיטום'};
 const activeNoteId=noteId||active?.id||'';
 const anchorOf=(q:Field):Point|undefined=>q.dimension?labelPositions.get('d:'+q.id)??dimLine(...q.dimension).mid:q.anchor&&q.anchor[1]<410?q.anchor:p?P(p.o):undefined;
 const constraintStatus=(v:number|undefined,strict=true)=>v===undefined?'unknown' as const:(strict?v===1:v!==0)?'ok' as const:'bad' as const;
 if(canvas){
  for(const q of relevant){
   // A fixed physical dimension already has an editable label on the drawing.
   // Its explanatory note is added when selected; non-geometric values and
   // every expression always have a visible note.
   if(q.id!==activeNoteId&&q.dimension&&typeof q.expr==='number'&&!q.guard)continue;
   if(q.id!==activeNoteId&&q.title==='עובי פלטה'&&typeof q.expr==='number')continue;
   onSheet.push({id:q.id,title:q.title,subtitle:q.guard?'מדידה בפועל · דרישת מינימום':q.dimension||q.title==='עובי פלטה'?'מידה גאומטרית · נמדד '+fmt(q.actual)+' '+q.unit:'ערך רכיב · סמלי',expr:q.expr,unit:q.unit,anchor:anchorOf(q),kind:'dimension',field:q,set:q.disabled||!q.set?undefined:v=>q.set!(v,true),symbolic:!q.dimension&&q.title!=='עובי פלטה'});
  }
  for(const c of draft.comps??[]){
   for(const [key,val] of componentExpressions(c)){
    const id=c.id+':'+key;if(onSheet.some(q=>q.id===id)||relevant.some(q=>q.id===id)||key!=='when'&&typeof val==='number')continue;
    const a=pointOf(c.id);onSheet.push({id,title:c.name+' · '+(names[key]??key),expr:val,kind:key==='when'?'condition':'expression',anchor:a,symbolic:!a,unit:key==='rot'?'°':['nx','ny','n','when'].includes(key)?'':undefined,status:key==='when'?constraintStatus(valueOf(val,scope),false):undefined,set:['x','y','rot'].includes(key)&&draft.constraints?.some(r=>r.relation?.drive===c.id)?undefined:v=>onComp({...c,[key]:v}),remove:key==='when'?()=>onComp({...c,when:undefined}):undefined});
   }
   if(c.id===component?.id&&c.when===undefined)onSheet.push({id:c.id+':when',title:c.name+' · תנאי קיום',kind:'condition',anchor:pointOf(c.id),symbolic:!pointOf(c.id),subtitle:'הרכיב קיים ללא תנאי',set:v=>onComp({...c,when:v})});
  }
  for(const v of draft.vars??[])onSheet.push({id:'var:'+v.name,title:v.label,expr:v.expr,kind:'expression',symbolic:true,subtitle:'משתנה משותף',set:expr=>onEditDraft(c=>({...c,vars:c.vars?.map(q=>q.name===v.name?{...q,expr}:q)}))});
  for(const d of draft.featureDrives??[]){
   if(!(p?.key===d.key&&['width','height'].includes(d.field)))onSheet.push({id:'drive:'+d.kind+':'+d.key+':'+d.field,title:d.key+' · '+d.field,expr:d.drive.expr,kind:'expression',anchor:pointOf(d.key),symbolic:!pointOf(d.key),set:d.drive.locked?undefined:expr=>onEditDraft(c=>({...c,featureDrives:c.featureDrives?.map(x=>x.kind===d.kind&&x.key===d.key&&x.field===d.field?{...x,drive:{...x.drive,expr}}:x)}))});
   for(const bound of ['min','max'] as const)if(d.drive[bound]!==undefined)onSheet.push({id:'bound:'+d.kind+':'+d.key+':'+d.field+':'+bound,title:d.key+' · '+d.field+' · '+(bound==='min'?'מינימום':'מקסימום'),expr:d.drive[bound],kind:'constraint',anchor:pointOf(d.key),symbolic:!pointOf(d.key),set:d.drive.locked?undefined:expr=>onEditDraft(c=>({...c,featureDrives:c.featureDrives?.map(x=>x.kind===d.kind&&x.key===d.key&&x.field===d.field?{...x,drive:{...x.drive,[bound]:expr}}:x)}))});
  }
  // Existing named parameter drives and bounds remain the same recipe entries.
  for(const [key,d] of Object.entries(draft.studio?.drives??draft.drives??{})){
   onSheet.push({id:'param:'+key,title:'פרמטר '+key,expr:d.expr,kind:'expression',symbolic:true,set:d.locked?undefined:expr=>onEditDraft(c=>setParameter(c,key,{...d,expr}))});
   for(const t of ['min','max'] as const)if(d[t]!==undefined)onSheet.push({id:'param:'+key+':'+t,title:key+' · '+(t==='min'?'מינימום':'מקסימום'),expr:d[t],kind:'constraint',symbolic:true,set:d.locked?undefined:expr=>onEditDraft(c=>setParameter(c,key,{...d,[t]:expr}))});
  }
  for(const [key,l] of Object.entries(draft.links??{}))if(!onSheet.some(q=>q.id==='param:'+key))onSheet.push({id:'link:'+key,title:'קישור פרמטר '+key,expr:(l.r5?'r5(':'')+'('+l.s+')*('+l.f+')+('+l.c+')'+(l.r5?')':''),subtitle:l.r5?'כולל עיגול ל-5 מ״מ':'קישור פרמטר קיים',kind:'expression',symbolic:true,advanced:()=>onVariable('p.'+key)});
  for(const [key,x] of Object.entries(draft.limits??{}))for(const t of ['min','max'] as const)if(x[t]!==undefined)onSheet.push({id:'limit:'+key+':'+t,title:key+' · '+(t==='min'?'מינימום':'מקסימום'),subtitle:typeof x[t]==='object'?JSON.stringify(x[t]):String(x[t]),kind:'constraint',symbolic:true,advanced:()=>onVariable('p.'+key)});
  for(const r of draft.constraints??[]){
   const rel=r.relation,rr=rel&&b?relationResult(b,surfaces(b),r):undefined,da=rr?.a,db=rr?.b,expr=rel?(rel.type==='angle'?rel.angleExpr??rel.angleTarget:rel.type==='offset'||rel.type==='coincident'?rel.offsetExpr??rel.offset:undefined):r.expr;
   const targets=refsOf(r.expr),pRef=plates.find(q=>targets.some(t=>t.startsWith(featureSymbol('plate',q.key,'').slice(0,-1)+'.')));
   const ruleAnchor=da?P(da.o):pRef?pointOf(pRef.key):undefined;
   const typ=rel?({parallel:'מקביליות',perpendicular:'ניצבות',angle:'זווית',coincident:'הצמדה',offset:'מרחק'} as const)[rel.type]:'אילוץ בקרה';
   const canTarget=!!rel&&['offset','angle'].includes(rel.type);
   const fit=draft.endFits?.find(x=>x.id===r.id);
   onSheet.push({id:'rule:'+r.id,title:r.label,kind:'constraint',expr:fit?fit.offset:expr,unit:rel?.type==='angle'?'°':rel||fit?'מ״מ':'',anchor:ruleAnchor,other:db?P(db.o):undefined,symbolic:!ruleAnchor,subtitle:rel?typ+' · '+(rel.drive?'מניע':'בקרה בלבד')+(rr?.distance!==undefined?' · נמדד '+fmt(rr.distance):rr?.angle!==undefined?' · נמדד '+fmt(rr.angle)+'°':''):fit?'חיתוך קצה':typ,status:rr?(rr.ok?'ok':'bad'):constraintStatus(valueOf(r.expr,scope)),numericOnly:canTarget&&!isAssemblyMotion(rel!.motion),set:fit?undefined:!rel?v=>onEditDraft(c=>({...c,constraints:c.constraints?.map(x=>x.id===r.id?{...x,expr:v}:x)})):canTarget?v=>{
    let next:GeometryRelation={...rel};if(typeof v==='number'){if(rel.type==='angle'){next.angleTarget=v;delete next.angleExpr}else{next.offset=v;delete next.offsetExpr}}else if(isAssemblyMotion(rel.motion)){if(rel.type==='angle')next.angleExpr=v;else next.offsetExpr=v}else throw Error('קשר בקרה זה מקבל יעד מספרי בלבד');
    if(!validGeometryRelation(next))throw Error('ערך הקשר מחוץ לתחום');onGeometryRule({...r,relation:next});
   }:undefined,advanced:()=>onSelectRule(r.id),remove:fit?undefined:()=>onEditDraft(c=>({...c,constraints:c.constraints?.filter(x=>x.id!==r.id)}))});
  }
  for(const q of draft.coreDimensions?.equations??[])onSheet.push({id:'core:'+q.id,title:'משוואת עיבוד · '+q.id,subtitle:String(q.left)+' = '+String(q.right)+' · סף '+q.tolerance,kind:'constraint',symbolic:true});
 }
 // When another annotation is picked, keep the draft expression local until
 // the explicit Apply. Cancelling leaves the recipe completely unchanged.
 for(const q of onSheet)if(q.anchor&&(q.anchor[0]<337||q.anchor[0]>783||q.anchor[1]<20||q.anchor[1]>418)){q.symbolic=true;q.subtitle=(q.subtitle?q.subtitle+" · ":"")+"ייחוס מחוץ למבט";q.anchor=undefined;}
 for(const q of onSheet)if(q.other&&(q.other[0]<337||q.other[0]>783||q.other[1]<20||q.other[1]>418)){q.other=undefined;q.subtitle=(q.subtitle?q.subtitle+" · ":"")+"ייחוס שני מחוץ למבט";}
 const note=onSheet.find(q=>q.id===activeNoteId);
 const localValue=(q:DrawingNote)=>pending?.id===q.id?pending.expr:q.expr;
 function selectNote(id:string){if(activeNoteId!==id){setPending(undefined);setSourcePath(undefined)}setNoteId(id);if(relevant.some(q=>q.id===id))setActiveId(id);setMessage('')}
 function setLocal(id:string,v:Val){setPending({id,expr:v});setMessage('')}
 function chooseSource(id:string){
  if(!canvas){setSourcePick(id);return}
  if(!note||!note.set||!editable||sourcePath===undefined)return;
  const old=localValue(note),path=sourcePath??[];
  try{setLocal(note.id,old!==undefined?changeExpression(old,path,{kind:'source',name:id}):id);setSourcePath(undefined)}catch(e){setMessage((e as Error).message)}
 }
 function setCondition(q:DrawingNote){
  const old=localValue(q),n=old===undefined?undefined:parseLanguage(old),src=Object.hasOwn(scope,'h')?{kind:'source',name:'h'} as Node:{kind:'number',value:1} as Node,condition:Node={kind:'binary',op:'>',left:src,right:{kind:'number',value:0}};
  if(q.kind==='condition'&&old===undefined){setLocal(q.id,compileLanguage(condition));return}
  if(!n){setMessage('הביטוי הקיים דורש עריכה מתקדמת');return}
  setLocal(q.id,compileLanguage({kind:'call',name:'if',args:[condition,n,{kind:'number',value:old===undefined?0:valueOf(old,scope)??0}]}));
 }
 function append(q:DrawingNote,op:'+'|'-'){const v=localValue(q),n=v===undefined?undefined:parseLanguage(v);if(!n)return;setLocal(q.id,compileLanguage({kind:'binary',op,left:n,right:{kind:'number',value:0}}))}
 function applyNote(q:DrawingNote){const v=localValue(q);if(v===undefined||!q.set||!editable)return;if(valueOf(v,scope)===undefined){setMessage('הערך לא מחושב. בדוק את המקורות.');return}if(q.numericOnly&&typeof v!=='number'){setMessage('הקשר מקבל ערך מספרי בלבד.');return}try{q.set(v);setPending(undefined);setSourcePath(undefined);setMessage('')}catch(e){setMessage((e as Error).message)}}
 const catalog=canvas&&b&&pickingMeasure?datumCatalog(b,surfaces(b)):[],ds=catalog.filter(d=>catalog.filter(x=>refKey(x.ref)===refKey(d.ref)).length===1&&(d.kind==='point'||d.ref.kind==='boltAxis'&&Math.abs(dot(d.dir,f.normal))>.999));
 const pickable=ds.filter(d=>d.ref.kind==='plateVertex'&&d.ref.key===p?.key||d.ref.kind==='plateCenter'&&d.ref.key===p?.key||d.ref.kind==='jointPoint'||d.ref.kind==='boltAxis'&&p?.holes.some(h=>{const a=pp(h.x,h.y),z=P(d.o);return Math.hypot(a[0]-z[0],a[1]-z[1])<.2}));
 const distancePair=(a:Datum,b:Datum)=>{const [u,v]=a.kind!=='point'&&b.kind==='point'?[b,a]:[a,b];if(u.kind==='axis'&&v.kind==='axis'&&Math.abs(dot(u.dir,v.dir))<.9999)return;const r:GeometryRelation={a:u.ref,b:v.ref,type:'offset',offset:0,linearTol:.1,angleTol:.1};const q=measureRelation(r,u,v);return q.distance===undefined?undefined:{a:u,b:v,distance:q.distance}};
 const da=ds.find(d=>refKey(d.ref)===measureRefs[0]),db=ds.find(d=>refKey(d.ref)===measureRefs[1]),pair=da&&db?distancePair(da,db):undefined,measured=pair?.distance;
 function pickPoint(d:Datum){const key=refKey(d.ref);if(measureRefs.length!==1){setMeasureRefs([key]);setMeasureTarget('');return}if(measureRefs[0]===key){setMessage('בחר נקודה אחרת');return}const a=ds.find(x=>refKey(x.ref)===measureRefs[0]);if(!a)return;const pair=distancePair(a,d);if(!pair){setMessage('לא ניתן למדוד בין הייחוסים הללו');return};setMeasureRefs([measureRefs[0]!,key]);setMeasureTarget(String(Math.round(pair.distance*1000)/1000));setMessage('')}
 function saveMeasurement(){if(!da||!db||!pair||measured===undefined||!measureTarget.trim()||!Number.isFinite(Number(measureTarget))||Number(measureTarget)<0)return;
  const id='dim_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);
  const rel:GeometryRelation={a:pair.a.ref,b:pair.b.ref,type:'offset',offset:Number(measureTarget),linearTol:.1,angleTol:.1};
  if(!validGeometryRelation(rel)){setMessage('מידת הבקרה מחוץ לתחום הנתמך');return}
  try{onGeometryRule({id,label:'מידת בקרה · '+da.name+' / '+db.name,expr:relationSymbol(id),relation:rel});setPickingMeasure(false);setMeasureRefs([]);selectNote('rule:'+id)}catch(e){setMessage((e as Error).message)}
 }
 const chooseOptions=sourcesFor(scope,draft,plateComp?.id);
 // For actual matched spans, show the measured overhang segments, not guessed
 // "left/right" assignments from the two constants of a formula.
 const actualChain=canvas&&active?.dimension&&typeof active.expr==='string'?(()=>{const n=branch(active.expr,scope);if(!n)return;const refs=refsOf(compileLanguage(n));if(refs.length!==1)return;const source=sdata.find(s=>canonicalDatum(s.id)===canonicalDatum(refs[0]!));if(!source?.segment)return;const chain=intervalChain([active.dimension![0],active.dimension![1]],source.segment,1/k);return chain&&chain.length>1?chain:undefined})():undefined;
 const noteIds=onSheet.map(q=>q.id).join('|');
 useLayoutEffect(()=>{
  if(!canvas||!sheetRef.current)return;
  const nodes=Array.from(sheetRef.current.querySelectorAll<HTMLElement>('.dc-note'));
  const update=()=>{const next:Record<string,number>={};for(const e of nodes){const id=e.parentElement?.getAttribute('data-note');if(id)next[id]=Math.ceil(e.offsetHeight)+3}
   setNoteHeights(old=>Object.keys(old).length===Object.keys(next).length&&Object.keys(next).every(k=>old[k]===next[k])?old:next)};
  update();const observer=new ResizeObserver(update);nodes.forEach(e=>observer.observe(e));return ()=>observer.disconnect();
 },[canvas,noteIds]);
 const noteLayout=annotationLayout(onSheet.map(q=>{
  const v=localValue(q),n=v===undefined?undefined:parseLanguage(v),info=v===undefined?undefined:expressionInfo(v,draft,scope),chosen=q.id===activeNoteId;
  const conditional=n&&isConditional(n),complex=v!==undefined&&typeof v==='string';
  const base=conditional?158:complex?Math.max(76,54+Math.ceil((info?.sentence.length??String(v).length)/34)*21):55;
  return {id:q.id,anchor:q.anchor,height:noteHeights[q.id]??(base+(chosen?(q.field?.guard?94:104)+(sourcePath!==undefined?100:0):0)+(q.subtitle&&q.subtitle.length>45?20:0))}
 }),W,545);
 const paperH=canvas?noteLayout.height+30:H;
 const clipPoint=(a:Point):Point=>[cl(a[0],340,780),cl(a[1],22,410)];
 const signedStatus=(q:DrawingNote)=>q.status==='ok'?'✓ מתקיים':q.status==='bad'?(q.kind==='condition'?'לא מתקיים':'× חריגה'):q.status==='unknown'?'… לא מחושב':'';
 return <div className={"vs-work "+(canvas?"dc-work":"")} aria-label="שרטוט קשרים ישיר">
 <div className="vs-head"><div><h3>{p?.desc??'פרט החיבור'}</h3><small>{p?'היטל ניצב לפלטה · מידות אמיתיות':'היטל חזית של הצומת'} · {j.site.sec.profile}{j.site.main?' / '+j.site.main.profile:''}</small></div><div className="vs-legend"><span><i className="vs-dot fixed"/> מידה קבועה</span><span><i className="vs-dot linked"/> תלויה במקור</span></div><div className="dc-view-actions">{canvas&&<button type="button" className={pickingMeasure?'dc-tool-active':''} disabled={!editable||!p} onClick={()=>{setPickingMeasure(v=>!v);setMeasureRefs([]);setMeasureTarget('');setMessage('')}}>{pickingMeasure?'בטל הוספת מידה':'+ מידה על השרטוט'}</button>}<button type="button" onClick={()=>{setCanvas(v=>!v);setPending(undefined);setSourcePath(undefined)}}>{canvas?'עריכה מתקדמת':'חזור לעריכה על השרטוט'}</button></div></div>
 {!canvas&&active&&<FieldEditor key={active.id+':'+String(active.expr)} f={active} draft={draft} scope={scope} component={boltComp??plateComp} editable={editable} sourcePick={sourcePick} setSourcePick={setSourcePick} onVariable={onVariable} onRule={onRule}/>}
 <div className={"vs-paper "+(canvas?"dc-paper":"")}>
 <svg ref={sheetRef} viewBox={`0 0 ${W} ${paperH}`} xmlns="http://www.w3.org/2000/svg" className={"vs-svg "+(canvas&&sourcePath!==undefined?"dc-picking-source":"")} role="img" aria-label="היטל המחבר עם מידות וקשרים ניתנים לעריכה">
 <defs><pattern id="vs-paper-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#eef1f4" strokeWidth="1"/></pattern><clipPath id="vs-viewclip"><rect x={canvas?337:12} y="10" width={canvas?446:W-24} height="408" rx="6"/></clipPath><marker id="vs-arrow" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="4" refY="4" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8" fill="#48667a"/></marker><marker id="vs-source-arrow" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="4" refY="4" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8" fill="#0a8c8b"/></marker><marker id="vs-relation-arrow" viewBox="0 0 8 8" markerWidth="7" markerHeight="7" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="#0a8c8b"/></marker></defs>
 <rect x="12" y="10" width={W-24} height={paperH-20} rx="6" fill="url(#vs-paper-grid)" stroke="#e0e8ee"/>
 {canvas&&<rect x="337" y="20" width="446" height="398" rx="5" fill="#fbfdff" fillOpacity=".45" stroke="#d7e6ec"/>}
 <g clipPath="url(#vs-viewclip)">
 {worlds.filter(m=>m.id!==p?.id).map(m=>{let d='';for(let i=0;i+5<m.edges.length;i+=6){const a=P(v3(m.edges[i],m.edges[i+1],m.edges[i+2])),z=P(v3(m.edges[i+3],m.edges[i+4],m.edges[i+5]));d+=`M${a[0].toFixed(2)},${a[1].toFixed(2)}L${z[0].toFixed(2)},${z[1].toFixed(2)}`}return <path key={m.id} d={d} stroke={m.own?'#7e9caf':'#72899a'} strokeWidth={m.own?1.3:1} strokeOpacity={m.own?.8:.60} fill="none"/>})}
 {plates.filter(q=>q!==p).map(q=><polygon key={q.id} role="button" tabIndex={0} aria-label={'בחר '+q.desc} points={q.contour.map(([x,y])=>P(platePoint(q,x,y)).join(',')).join(' ')} fill="#f0f6f9" fillOpacity=".35" stroke="#7899af" strokeDasharray="5 4" onClick={()=>selectPlate(q)} onKeyDown={e=>{if(e.key==='Enter')selectPlate(q)}}/>)}
 {p&&<g><polygon points={p.contour.map(([x,y])=>pp(x,y).join(',')).join(' ')} fill="#d5eaf4" stroke="#1c658c" strokeWidth="2" onClick={()=>selectPlate(p)}/>{p.holes.map((q,i)=>{const c=pp(q.x,q.y),r=q.d*k/2,key=q.bolt,bb=key&&b?.boltRefs.find(z=>z.key===key);return <g key={i} role={bb?'button':undefined} aria-label={bb?'בחר בורג '+(i+1):'קדח'} tabIndex={bb?0:undefined} onClick={()=>{if(bb)onPick(j.id+'#'+bb.key)}} onKeyDown={e=>{if(bb&&e.key==='Enter')onPick(j.id+'#'+bb.key)}}><circle cx={c[0]} cy={c[1]} r={r} fill="#fff" stroke="#1c658c" strokeWidth="1.4"/><path d={`M${c[0]-r-4},${c[1]}h${2*r+8} M${c[0]},${c[1]-r-4}v${2*r+8}`} stroke="#7dabc1" strokeWidth=".7" strokeDasharray="3 2"/></g>})}</g>}
 {ref&&p&&<g><line x1={ref[0]} y1={ref[1]} x2={P(p.o)[0]} y2={P(p.o)[1]} stroke="#9a7b38" strokeWidth="1.4" strokeDasharray="4 3"/><circle cx={ref[0]} cy={ref[1]} r="5" fill="#fff" stroke="#9a7b38" strokeWidth="2"/><path d={`M${ref[0]-9},${ref[1]}h18 M${ref[0]},${ref[1]-9}v18`} stroke="#9a7b38"/><text x={cl(ref[0]-12,90,810)} y={cl(ref[1]+22,20,404)} textAnchor="end" fontSize="11" fill="#946b26">ייחוס המיקום</text></g>}
 {p&&<>{visibleSources.map(s=><SourceMark key={s.id} s={s} active={activeRefs.some(r=>canonicalDatum(r.toLowerCase())===canonicalDatum(s.id.toLowerCase()))} linking={!active?.guard} onPick={()=>chooseSource(s.id)}/>)}
 {relationAnchor&&visibleSources.filter(s=>s.anchor&&activeRefs.some(r=>canonicalDatum(r.toLowerCase())===canonicalDatum(s.id.toLowerCase()))).map(s=><path key={s.id} d={`M${s.anchor} Q${(s.anchor![0]+relationAnchor[0])/2},${Math.min(s.anchor![1],relationAnchor[1])-45} ${relationAnchor}`} stroke="#0a8c8b" strokeWidth="2" strokeDasharray="5 4" markerEnd="url(#vs-relation-arrow)" fill="none" pointerEvents="none"/>)}
 {symbolic.map(s=><g key={s.id} data-source={s.id} data-linked="true" data-symbolic="true" role="button" tabIndex={0} aria-label={'מקור סמלי '+s.label} onClick={()=>chooseSource(s.id)} onKeyDown={e=>{if(e.key==='Enter')chooseSource(s.id)}}>{relationAnchor&&relationAnchor[1]<420&&<path d={`M${s.at} Q${s.at[0]},${relationAnchor[1]+30} ${relationAnchor}`} stroke="#0a8c8b" strokeWidth="1.6" strokeDasharray="4 4" markerEnd="url(#vs-relation-arrow)" fill="none"/>}<rect x={s.at[0]-100} y={s.at[1]-14} width="200" height="28" rx="5" fill="#e8f5f2" stroke="#9bcfc7"/><text x={s.at[0]} y={s.at[1]+4} textAnchor="middle" fontSize="11" fill="#087e80">{s.label} · {fmt(s.value)}</text></g>)}
 {visibleDimensions.map(q=><Dimension key={q.id} f={q} position={labelPositions.get('d:'+q.id)} active={q.id===active?.id} onPick={()=>{setActiveId(q.id);if(canvas)selectNote(q.id)}}/>)}</>}
 </g>
 <text x={canvas?345:25} y="432" fill="#607486" fontSize="10">היטל קווי · קווים מוסתרים מוצגים בהיר · אינו שרטוט ייצור</text>
 {section.length>0&&<g transform={canvas?"translate(340 0)":undefined}><text x="180" y="449" textAnchor="middle" fontSize="11" fill="#50677b">מבט עובי לפלטות מקבילות</text>{section.map(q=>{const x=70+(q.z-q.t/2-z0)*sk;return <g key={q.p.id} role="button" aria-label={'בחר פלטה במבט עובי '+q.p.desc} tabIndex={0} onClick={()=>selectPlate(q.p)} onKeyDown={e=>{if(e.key==='Enter')selectPlate(q.p)}}><rect x={x} y="464" width={Math.max(q.t*sk,2)} height="35" fill={q.p===p?'#d5eaf4':'#ebf0f4'} stroke={q.p===p?'#176b8b':'#829bad'} strokeWidth={q.p===p?2:1}/><text x={x+q.t*sk/2} y="513" textAnchor="middle" fontSize="11" fill="#31576e">{fmt(q.t)}</text></g>})}{p&&<g role="button" tabIndex={0} aria-label="ערוך עובי פלטה בשרטוט" onClick={()=>{const t=fields.find(q=>q.title==='עובי פלטה');if(t){setActiveId(t.id);if(canvas)selectNote(t.id)}}} onKeyDown={e=>{if(e.key==='Enter'){const t=fields.find(q=>q.title==='עובי פלטה');if(t){setActiveId(t.id);if(canvas)selectNote(t.id)}}}}><rect x="266" y="463" width="138" height="27" rx="5" fill="white" stroke="#176b8b"/><text x="335" y="480" textAnchor="middle" fontSize="11" fill="#176b8b">עובי פלטה · {fmt(p.t)} מ״מ</text></g>}</g>}
 {!canvas&&active&&<g><rect x="415" y="445" width="470" height="60" rx="7" fill={activeGuard?(valueOf(activeGuard.expr,scope)===1?'#e7f6e9':'#fff0ec'):activeRefs.length?'#e8f5f2':'#f3f6f8'} stroke={activeGuard?(valueOf(activeGuard.expr,scope)===1?'#a4c9af':'#cf9a8b'):activeRefs.length?'#9bcfc7':'#d3e0e8'}/><text x="867" y="465" textAnchor="end" fill="#28566d" fontSize="12" fontWeight="700">{active.title} · {fmt(active.actual??valueOf(active.expr,scope))} {active.unit}</text><text x="867" y="485" textAnchor="end" fill="#087e80" fontSize="11.5">{activeGuard?(valueOf(activeGuard.expr,scope)===1?'✓ עומד בדרישה · מינימום ':valueOf(activeGuard.expr,scope)===undefined?'ממתין לבדיקה · מינימום ':'× חריגה · מינימום ')+String(activeGuard.expr).slice(active.guard!.length+2)+' מ״מ':active.guard?'מדידה ממרכז קדח עד השפה הקרובה':describeFormula(active.expr,draft)}</text>{linked.some(s=>!s.segment)&&<text x="867" y="498" textAnchor="end" fill="#647988" fontSize="9.2">מקור שאינו במישור ההיטל מוצג כאן בערך סמלי, לא כחץ מדידה.</text>}</g>}
 {!p&&<text x="450" y="210" textAnchor="middle" fontSize="18" fill="#617b8c">הוסף פלטה או בחר מחבר קיים</text>}

 {canvas&&<>
 {/* Exact geometric interval chain on the measured span, not a fictional
     split of parameters. Every label is a real projected length. */}
 {actualChain&&active?.dimension&&(()=>{const [a,z]=active.dimension,dx=z[0]-a[0],dy=z[1]-a[1],l=Math.hypot(dx,dy),n:[number,number]=[-dy/l,dx/l],ctr=p&&bounds?P(platePoint(p,(bounds.x0+bounds.x1)/2,(bounds.y0+bounds.y1)/2)):at(a,z),along=(ctr[0]-a[0])*n[0]+(ctr[1]-a[1])*n[1],offset=2*along+Math.sign(along||1)*40,o=(x:Point):Point=>[x[0]+n[0]*offset,x[1]+n[1]*offset];return <g className="dc-measured-chain" aria-label="שרשרת מידות נמדדות">{actualChain.map((q,i)=>{const a=o(q.from),z=o(q.to),m=at(a,z);return <g key={i} role="button" tabIndex={0} aria-label={'מידה נמדדת '+fmt(q.value)} onClick={()=>selectNote(active.id)}><path d={`M${q.from} L${a} M${q.to} L${z}`} stroke="#b37c32" strokeWidth="1" fill="none"/><line x1={a[0]} y1={a[1]} x2={z[0]} y2={z[1]} stroke="#b37c32" strokeWidth="1.5" markerStart="url(#vs-arrow)" markerEnd="url(#vs-arrow)"/><rect x={m[0]-21} y={m[1]-10} width="42" height="20" rx="3" fill="#fff5df" stroke="#e6c58e"/><text x={m[0]} y={m[1]+4} textAnchor="middle" fill="#885c21" fontSize="12" fontWeight="700">{fmt(q.value)}</text></g>})}</g>})()}

 {b&&draft.constraints?.filter(r=>r.relation?.type==='offset'&&!r.relation.drive&&['plateVertex','plateCenter','jointPoint','boltAxis'].includes(r.relation.a.kind)&&['plateVertex','plateCenter','jointPoint','boltAxis'].includes(r.relation.b.kind)).map(r=>{
  const rr=relationResult(b,surfaces(b),r);if(!rr.a||!rr.b||rr.distance===undefined)return null;const a=P(rr.a.o),z=P(rr.b.o);
  if([a,z].some(q=>q[0]<337||q[0]>783||q[1]<20||q[1]>418)||Math.abs(projectedLength(f,rr.a.o,rr.b.o)-rr.distance)>.05)return null;
  const dx=z[0]-a[0],dy=z[1]-a[1],L=Math.hypot(dx,dy);if(L<2)return null;const n:Point=[-dy/L,dx/L],u:Point=[a[0]+n[0]*24,a[1]+n[1]*24],v:Point=[z[0]+n[0]*24,z[1]+n[1]*24],mid=at(u,v);
  const c=rr.ok?'#a56f31':'#bc5642';
  return <g key={r.id} className="dc-saved-dimension" data-rule={r.id} role="button" tabIndex={0} aria-label={r.label+' · נמדד '+fmt(rr.distance)} onClick={()=>selectNote('rule:'+r.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectNote('rule:'+r.id)}}}><path d={`M${a} L${u} M${z} L${v}`} stroke={c} strokeWidth="1" strokeDasharray="3 2" fill="none"/><line x1={u[0]} y1={u[1]} x2={v[0]} y2={v[1]} stroke={c} strokeWidth="1.5" markerStart="url(#vs-arrow)" markerEnd="url(#vs-arrow)"/><rect x={mid[0]-38} y={mid[1]-10} width="76" height="20" rx="3" fill="#fff5df" stroke={c}/><text x={mid[0]} y={mid[1]+4} fontWeight="650" fontSize="11" textAnchor="middle" fill={c}>{fmt(rr.distance)} · בקרה</text></g>
 })}
 {pickingMeasure&&<g className="dc-point-pick">{pickable.map(d=>{const a=P(d.o),key=refKey(d.ref),chosen=measureRefs.includes(key);return <g key={key} role="button" tabIndex={0} aria-label={'נקודת מידה '+d.name} onClick={()=>pickPoint(d)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pickPoint(d)}}}><circle cx={a[0]} cy={a[1]} r="13" fill="white" fillOpacity=".85" stroke={chosen?'#c16a24':'#15849a'} strokeWidth={chosen?3:2}/><circle cx={a[0]} cy={a[1]} r="3" fill={chosen?'#c16a24':'#15849a'}/></g>})}{da&&db&&<g><line x1={P(da.o)[0]} y1={P(da.o)[1]} x2={P(db.o)[0]} y2={P(db.o)[1]} stroke="#c16a24" strokeWidth="2.5" strokeDasharray="5 3" markerStart="url(#vs-arrow)" markerEnd="url(#vs-arrow)"/><text x={at(P(da.o),P(db.o))[0]} y={at(P(da.o),P(db.o))[1]-10} fill="#935b24" fontSize="14" fontWeight="700">{fmt(measured)} מ״מ</text></g>}</g>}
 {/* Connect notes to real reference locations where present. Symbolic
     values are explicitly labelled and deliberately have no false leader. */}
 <g className="dc-leaders" pointerEvents="none">{noteLayout.items.map(pos=>{const q=onSheet.find(n=>n.id===pos.id)!;if(q.symbolic||!q.anchor)return null;const a=clipPoint(q.anchor),tip:Point=[pos.side==='left'?pos.x+pos.width:pos.x,pos.y+24],midX=pos.side==='left'?333:787,color=q.status==='bad'?'#be6255':q.kind==='constraint'?'#a56f31':q.kind==='condition'?'#8057a2':'#4a8f8c',sel=q.id===activeNoteId;return <g key={q.id}><path d={`M${a} L${midX},${a[1]} L${midX},${tip[1]} L${tip}`} stroke={color} strokeWidth={sel?1.8:1} strokeOpacity={sel?1:.55} strokeDasharray={q.kind==='constraint'?'4 3':undefined} fill="none"/><circle cx={a[0]} cy={a[1]} r={sel?3.5:2.5} fill={color}/>{q.other&&<path d={`M${clipPoint(q.other)} L${midX},${clipPoint(q.other)[1]} L${midX},${tip[1]}`} stroke={color} strokeWidth="1" strokeOpacity=".6" fill="none"/>}</g>})}</g>
 {noteLayout.items.map(pos=>{
  const q=onSheet.find(n=>n.id===pos.id)!,selected=q.id===activeNoteId,v=localValue(q),changed=pending?.id===q.id,can=editable&&!!q.set,err=changed&&v!==undefined&&valueOf(v,scope)===undefined;
  const computed=v===undefined?undefined:valueOf(v,scope);
  const n=v===undefined?undefined:parseLanguage(v),conditional=n&&isConditional(n);
  return <foreignObject key={q.id} x={pos.x} y={pos.y} width={pos.width} height={pos.height} className="dc-note-object" data-note={q.id}>
    <div dir="rtl" className={'dc-note '+q.kind+(selected?' selected':'')} onClick={()=>{if(!selected)selectNote(q.id)}} role="group" aria-label={q.title+' על השרטוט'}>
      <div className="dc-note-head"><button type="button" className="dc-note-title" onClick={()=>selectNote(q.id)}>{q.title}</button><strong className={q.status??''}>{signedStatus(q)||((q.kind==='constraint'&&!q.unit)||q.kind==='condition'?'':formatValue(computed??q.field?.actual)+' '+(q.unit??''))}</strong></div>
      {(q.subtitle||q.symbolic)&&<small className="dc-note-caption">{q.subtitle??'מקור סמלי · לא באותו היטל'}{q.symbolic&&q.subtitle?' · סמלי':''}</small>}
      {v!==undefined&&<DrawingExpression value={v} scope={scope} draft={draft} enabled={selected&&can} onChange={x=>setLocal(q.id,x)} onSource={path=>setSourcePath(path)} pickPath={selected?sourcePath:undefined} unit={q.unit}/>}
      {conditional&&q.kind!=='condition'&&<small className="dc-dim-result">תוצאה: <bdi>{formatValue(computed)} {q.unit}</bdi></small>}
      {selected&&<div className="dc-note-tools">
       {q.field?.guard&&editable&&<div className="dc-minimum"><label>מינימום קדח לשפה <input aria-label="מינימום קדח לשפה על השרטוט" inputMode="decimal" type="number" min="0" value={measureTarget} onChange={e=>setMeasureTarget(e.target.value)}/></label><button type="button" disabled={!measureTarget.trim()||!Number.isFinite(Number(measureTarget))||Number(measureTarget)<0} onClick={()=>{onRule(q.title+' ≥ '+measureTarget,q.field!.guard+'>='+Number(measureTarget));setMeasureTarget('')}}>הוסף אילוץ</button></div>}
       {can&&<div className="dc-edit-actions">
        {v===undefined?<button type="button" onClick={()=>setCondition(q)}>+ הגדר תנאי</button>:!q.numericOnly&&q.kind!=='condition'&&!(q.kind==='constraint'&&!q.unit)?<><button type="button" onClick={()=>setSourcePath([])}>קשר למידה</button><button type="button" onClick={()=>append(q,'+')}>+ תוספת</button><button type="button" onClick={()=>append(q,'-')}>− הפחתה</button>{!conditional?<button type="button" onClick={()=>setCondition(q)}>+ אם / אחרת</button>:<button type="button" onClick={()=>{const x=branch(v,scope);if(x)setLocal(q.id,x.kind==='number'?x.value:compileLanguage(x))}}>הסר תנאי · השאר ענף פעיל</button>}</>:null}
        {q.remove&&<button type="button" onClick={()=>{q.remove!();setPending(undefined);setNoteId('')}}>הסר</button>}
       </div>}
       {sourcePath!==undefined&&can&&<div className="dc-source-choices"><small>בחר מידה בירוק על השרטוט או מקור סמלי:</small><div>{chooseOptions.map(k=><button type="button" key={k} aria-label={'בחר מקור סמלי '+k} onClick={()=>chooseSource(k)}>{sourceName(k,draft)} <bdi>{fmt(scope[k])}</bdi></button>)}</div><button type="button" onClick={()=>setSourcePath(undefined)}>בטל בחירה</button></div>}
       {changed&&<div className="dc-apply"><span>{err?'לא מחושב':q.kind==='condition'?'ערך צפוי '+fmt(computed):'צפוי '+formatValue(computed)+' '+(q.unit??'')}</span><button type="button" disabled={!can||err} className="dc-primary" onClick={()=>applyNote(q)}>החל על השרטוט</button><button type="button" onClick={()=>{setPending(undefined);setSourcePath(undefined);setMessage('')}}>בטל</button></div>}
       {!changed&&q.advanced&&<button type="button" onClick={q.advanced}>קשר מתקדם</button>}
       {!changed&&q.field&&!q.field.guard&&q.field.set&&can&&<small>לחץ על ערך מספרי וערוך בתוך השרטוט.</small>}
       {message&&<small className="dc-warning">{message}</small>}
      </div>}
    </div>
  </foreignObject>
 })}
 {pickingMeasure&&<foreignObject x="355" y="425" width="410" height="110"><div dir="rtl" className="dc-measure-overlay"><b>{measureRefs.length===0?'בחר נקודה ראשונה':measureRefs.length===1?'בחר נקודה שנייה':'מידת בקרה · לא מניעה'}</b>{measured!==undefined&&<><label>יעד מ״מ <input aria-label="יעד מידת בקרה" inputMode="decimal" value={measureTarget} onChange={e=>setMeasureTarget(e.target.value)}/></label><button type="button" className="dc-primary" onClick={saveMeasurement}>קבע מידת בקרה</button></>}<small>{message||'המידה תימדד מחדש לאחר שינוי הגאומטריה.'}</small></div></foreignObject>}
 </>}
 </svg></div>
 {!canvas&&<div className="vs-fields" aria-label="מידות הרכיב">{relevant.map(q=><button key={q.id} aria-pressed={active?.id===q.id} className={'vs-field '+(refsOf(q.expr).length?'linked':'')} onClick={()=>setActiveId(q.id)}><span>{q.title}</span><bdi>{fmt(q.actual??valueOf(q.expr,scope))} {q.unit}</bdi>{refsOf(q.expr).length>0&&<small>⇢ {refsOf(q.expr).map(r=>measureLabel(r,draft)).join(' · ')}</small>}</button>)}{plateComp&&<button className="vs-field" onClick={()=>onSurface(plateComp)}><span>משטח הייחוס</span><small>{ss?.name??plateComp.on}</small><b>בחר פאה במודל</b></button>}</div>}
 {!canvas&&!!draft.constraints?.length&&<div className="vs-rule-strip"><b>אילוצים בפרט</b>{draft.constraints.map(r=>{const v=valueOf(r.expr,scope);return <button key={r.id} onClick={()=>onSelectRule(r.id)} className={v===1?'ok':v===undefined?'unknown':'bad'}>{v===1?'✓':v===undefined?'…':'×'} {r.label}</button>})}</div>}
 {!p&&<div className="vs-editor">לחץ על + פלטה בסרגל הרכיבים. כשתיבנה, המידות יופיעו כאן על השרטוט.</div>}
 </div>
}
