import type {ConnChoice,CoreCut,CoreDatum,Member,ResolvedCoreCut,Val} from '../model/types';
import type {JointBuilder,PlateRef,Pt} from './builder';
import {coreExpr,coreId} from './core-dimensions';
import {add,cross,dot,len,linePlaneT,norm,scale,type Vec3} from '../core/vec';
import {localFrame} from '../geometry/frame';
import {getProfile} from '../profiles/library';
import {coreOverlapVolume,machiningMeasures,type CutMeasure} from '../geometry/kernel';
import {evalExpr,type Vars} from '../core/expr';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const count=(x:unknown)=>typeof x==='number'&&Number.isInteger(x)&&x>=1&&x<=12;
const family=(x:unknown)=>x===undefined||typeof x==='string'&&/^[A-Z]{1,4}$/.test(x);
const owner=(x:unknown)=>coreId(x);
const datum=(x:unknown):x is CoreDatum=>obj(x)&&owner(x.owner)&&(x.kind==='plate'||(x.kind==='memberStart'||x.kind==='memberEnd')&&['sec','main'].includes(String(x.owner))&&['uv','xu','xv'].includes(String(x.plane)));
export function validCoreCuts(x:unknown):x is CoreCut[]{
 return Array.isArray(x)&&x.length<=32&&new Set(x.map(q=>obj(q)?q.id:undefined)).size===x.length&&x.every(q=>{
  if(!obj(q)||!coreId(q.id)||typeof q.label!=='string'||!q.label.trim()||q.label.length>200||!owner(q.target)||!family(q.family)||!datum(q.datum)||!obj(q.shape))return false;
  const s=q.shape;if(s.kind==='fit')return q.datum.kind==='plate'&&q.target!==q.datum.owner&&coreExpr(s.gap)&&coreExpr(s.margin)&&count(q.pieces);
  if(!Array.isArray(q.offset)||q.offset.length!==3||!q.offset.every(coreExpr)||!coreExpr(q.rotation)||q.pieces!==undefined&&!count(q.pieces)||!coreExpr(s.depth))return false;
  return s.kind==='box'?coreExpr(s.w)&&coreExpr(s.h):s.kind==='round'?coreExpr(s.d):s.kind==='polygon'&&Array.isArray(s.pts)&&s.pts.length>=3&&s.pts.length<=100&&s.pts.every(p=>Array.isArray(p)&&p.length===2&&p.every(coreExpr));
 });
}
export interface MachiningEvidence {id:string;label:string;target:string;status:'solved'|'blocked';message:string;resolution?:ResolvedCoreCut;measure?:CutMeasure;fit?:{before:number;after:number}}
const signedArea=(p:Pt[])=>p.reduce((a,q,i)=>{const r=p[(i+1)%p.length]!;return a+q[0]*r[1]-q[1]*r[0]},0)/2;
const orient=(a:Pt,b:Pt,c:Pt)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function contour(pts:Pt[]):Pt[]{
 if(pts.length<3||pts.length>200||pts.some(p=>p.some(q=>!Number.isFinite(q)||Math.abs(q)>6000)))throw Error('מתאר כלי החיתוך מחוץ לתחום');
 const near=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.001;
 const on=(a:Pt,b:Pt,p:Pt)=>Math.abs(orient(a,b,p))<1e-7&&p[0]>=Math.min(a[0],b[0])-.00001&&p[0]<=Math.max(a[0],b[0])+.00001&&p[1]>=Math.min(a[1],b[1])-.00001&&p[1]<=Math.max(a[1],b[1])+.00001;
 for(let i=0;i<pts.length;i++){
  const a=pts[i]!,b=pts[(i+1)%pts.length]!;if(near(a,b))throw Error('כלי חיתוך עם קודקוד כפול');
  for(let j=i+2;j<pts.length;j++){if(i===0&&j===pts.length-1)continue;const c=pts[j]!,d=pts[(j+1)%pts.length]!;
   if(orient(a,b,c)*orient(a,b,d)<0&&orient(c,d,a)*orient(c,d,b)<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))throw Error('מתאר כלי החיתוך נחתך בעצמו');}
 }
 const A=signedArea(pts);if(Math.abs(A)<.01)throw Error('מתאר כלי החיתוך מנוון');return A<0?[...pts].reverse():pts;
}
/** Expand a convex plate polygon by a true normal-to-edge margin; zero uses
 * the actual polygon (also nonconvex). No guessed bounding rectangle. */
function expanded(pts:Pt[],margin:number):Pt[]{
 const p=contour(pts);if(margin===0)return p;
 const lines=p.map((a,i)=>{const b=p[(i+1)%p.length]!,L=Math.hypot(b[0]-a[0],b[1]-a[1]),x=(b[1]-a[1])/L,y=-(b[0]-a[0])/L;return{x,y,c:x*a[0]+y*a[1]+margin}});
 if(p.some((q,i)=>orient(q,p[(i+1)%p.length]!,p[(i+2)%p.length]!)<=1e-7))throw Error('תוספת סביב מתאר דורשת פוליגון קמור ללא קודקודים ישרים');
 return contour(lines.map((z,i)=>{const a=lines[(i+p.length-1)%p.length]!,d=a.x*z.y-a.y*z.x;if(Math.abs(d)<1e-8)throw Error('היסט מתאר מנוון');return [(a.c*z.y-a.y*z.c)/d,(a.x*z.c-a.c*z.x)/d]}));
}
type Frame={o:Vec3;x:Vec3;y:Vec3;n:Vec3;plate?:PlateRef};
const part=(b:JointBuilder,k:string)=>k==='sec'?b.site.sec:k==='main'?b.site.main:b.parts.find(m=>m.partKey===k&&(m.kind==='plate'||m.kind==='cleat'));
function reference(b:JointBuilder,d:CoreDatum,member:(m:Member)=>Member):Frame{
 if(d.kind==='plate'){
  const p=b.plates.find(q=>q.key===d.owner);if(!p)throw Error('פלטת ייחוס חסרה: '+d.owner);
  return {o:p.o,x:p.x,y:p.y,n:p.n,plate:p};
 }
 const raw=part(b,d.owner);if(!raw)throw Error('אלמנט ייחוס חסר');
 const m=member(raw),f=localFrame(m),start=d.kind==='memberStart',plane=start?m.startCut:m.endCut,origin=start?m.start:m.end,t=plane?linePlaneT(origin,f.ex,plane):0;
 if(t===null)throw Error('מישור קצה אינו פוגש את ציר האלמנט');
 const o=add(origin,scale(f.ex,t)),[x,y]=d.plane==='uv'?[f.u,f.v]:d.plane==='xu'?[f.ex,f.u]:[f.ex,f.v];
 return {o,x,y,n:norm(cross(x,y))};
}
const num=(v:Val,scope:Vars,lo=-6000,hi=6000)=>{const n=evalExpr(v,scope);if(!Number.isFinite(n)||n<lo||n>hi)throw Error('ערך חיתוך מחוץ לתחום '+lo+'…'+hi+': '+v);return n;};
export function buildCoreCuts(b:JointBuilder,c:ConnChoice,scope:Vars,member:(m:Member)=>Member):void{
 if(c.coreCuts===undefined)return;
 if(c.type!=='custom'||!validCoreCuts(c.coreCuts)){b.compErrors.coreCuts='הגדרת פעולות ליבה לא תקינה / נדרש מחבר חופשי';return}
 if(b.slots.length||b.copes.length||b.cuts.some(q=>q.saddle)){b.compErrors.coreCuts='אין לשלב חיתוך ליבה עם חריץ/קיטום/אוכף ישן באותו מחבר';return}
 if(Object.keys(b.compErrors).length){b.compErrors.coreCuts='חיתוכים לא הופעלו עקב הגדרה חסומה';return}
 const vars={...scope};
 for(const p of b.plates){const xs=p.contour.map(q=>q[0]),ys=p.contour.map(q=>q[1]);for(const[k,v]of Object.entries({w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys),t:p.t}))vars[p.key+'.actual.'+k]=v;}
 const cutTargets=new Set(c.coreCuts.map(q=>q.target));
 const staged=new Map<string,ResolvedCoreCut[]>();
 const rows:MachiningEvidence[]=[];
 for(const op of c.coreCuts){
  const evidence:MachiningEvidence={id:op.id,label:op.label,target:op.target,status:'blocked',message:'טרם חושב'};rows.push(evidence);
  try{
   const m=part(b,op.target);if(!m)throw Error('חלק יעד חסר או לא יחיד: '+op.target);
   if(op.family&&getProfile(m.profile).family!==op.family)throw Error('משפחת חתך שונה מהיעד המוצהר: '+op.family);
   if(m.saddle||m.cope||m.snip)throw Error('אין חיתוך ליבה על חלק שכבר מכיל עיבוד מורכב ישן');
   if(op.datum.kind==='plate'&&cutTargets.has(op.datum.owner)&&op.datum.owner!==op.target)throw Error('ייחוס לפלטה שנחתכת בעצמה אינו נתמך (ייחוס לפני/אחרי לא הוגדר)');
   const f=reference(b,op.datum,member),base=member(m);
   let o=f.o,x=f.x,y=f.y,n=f.n,pts:Pt[],depth:number,gap:number|undefined,margin:number|undefined;
   const shape=op.shape;
   if(shape.kind==='fit'){
    if(!f.plate||m.id===f.plate.id)throw Error('יש לבחור פלטת מקור נפרדת');
    gap=num(shape.gap,vars,0,30);margin=num(shape.margin,vars,0,30);pts=expanded(f.plate.contour,margin);depth=f.plate.t+2*gap;
    if(op.pieces===2&&!['SHS','RHS','CHS'].includes(getProfile(m.profile).family))throw Error('חריץ שתי דפנות דורש חתך חלול');
   }else{
    if(!('offset'in op))throw Error('היסט חסר');const [a,d,e]=op.offset.map(q=>num(q,vars)),angle=num(op.rotation,vars,-360,360)*Math.PI/180;o=add(o,add(scale(x,a!),add(scale(y,d!),scale(n,e!))));
    const cx=Math.cos(angle),sx=Math.sin(angle),xx=add(scale(x,cx),scale(y,sx));y=add(scale(x,-sx),scale(y,cx));x=xx;
    depth=num(shape.depth,vars,.1,6000);
    if(shape.kind==='box'){const w=num(shape.w,vars,.1,6000)/2,h=num(shape.h,vars,.1,6000)/2;pts=[[-w,-h],[w,-h],[w,h],[-w,h]];}
    else if(shape.kind==='round'){const r=num(shape.d,vars,.1,1200)/2;pts=Array.from({length:128},(_,i)=>[r*Math.cos(i*Math.PI/64),r*Math.sin(i*Math.PI/64)]);}
    else pts=shape.pts.map(q=>[num(q[0],vars),num(q[1],vars)]);
    pts=contour(pts);
   }
   if([x,y,n].some(v=>Math.abs(len(v)-1)>1e-5)||dot(cross(x,y),n)<.99999)throw Error('בסיס ייחוס לא אורתונורמלי');
   const resolved:ResolvedCoreCut={id:op.id,jointId:b.site.id,target:m.id,kind:shape.kind,origin:o,x,y,n,contour:pts,depth,pieces:op.pieces,...(shape.kind==='fit'?{source:f.plate!.id,gap,margin}:{})};
   const old=staged.get(m.id)??[],pre={...base,machining:[...old]},next={...base,machining:[...old,resolved]};
   const measures=machiningMeasures(next),measure=measures.at(-1)!;
   if(shape.kind==='fit'){
    const source=b.parts.find(q=>q.id===f.plate!.id)!;
    const before=coreOverlapVolume(pre,source),after=coreOverlapVolume(next,source);
    if(before<.01||after>Math.max(.01,before*1e-7))throw Error('הפלטה אינה חודרת ליעד או נשאר חומר משותף: '+after.toFixed(3)+' ממ״ק');
    evidence.fit={before,after};
   }
   staged.set(m.id,[...old,resolved]);evidence.resolution=resolved;evidence.measure=measure;evidence.status='solved';evidence.message='נמדד חיסור חומר; נשאר גוף מחובר אחד';
  }catch(e){evidence.message=(e as Error).message;b.compErrors['machining:'+op.id]=op.label+': '+evidence.message;}
 }
 b.machiningEvidence.push(...rows);
 // Atomic: one failed feature invalidates all staged cuts.
 if(rows.some(q=>q.status==='blocked')){for(const q of rows)if(q.status==='solved'){q.status='blocked';q.message='לא הוחל: פעולה אחרת באותה מערכת חסומה'}return;}
 b.machining.push(...c.coreCuts.flatMap(q=>[...staged.values()].flat().filter(s=>s.id===q.id)));
 for(const m of b.parts){const ops=staged.get(m.id);if(ops)m.machining=ops;}
}
