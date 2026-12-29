/** Semantic geometric constraints. Independent from the UI and evaluated on the rebuilt joint.
 * Plane equations refer to infinite construction planes; they do not certify bounded contact. */
import type {ConnChoice,GeometryRef,GeometryRelation,GeometryConstraint,CompPlate,JointComp} from '../model/types';
import type {JointBuilder,PlateRef,PlateSpec} from './builder';
import type {Surf} from './comps';
import {add,sub,scale,dot,cross,norm,len,v3,type Vec3} from '../core/vec';
import {view} from './site';
import {tryProfile} from '../profiles/library';
import {cutKey} from './feature-keys';
import {frame,solvePose,type RigidFrame,type PoseFreedom,type PoseEquation} from './pose-solver';
export type Datum={ref:GeometryRef;name:string;part:string;kind:'plane'|'axis'|'point';o:Vec3;dir:Vec3;span?:[Vec3,Vec3];u?:Vec3;v?:Vec3};
export type RelationResult={ok:boolean;detail:string;angle?:number;distance?:number;residual?:number;a?:Datum;b?:Datum};
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const bool=(n:unknown):n is Record<string,unknown>=>!!n&&typeof n==='object'&&!Array.isArray(n);
const validKey=(n:unknown):n is string=>typeof n==='string'&&n.length>0&&n.length<=200;
export const refKey=(r:GeometryRef)=>JSON.stringify(r.kind==='plateEdge'||r.kind==='plateVertex'?{kind:r.kind,key:r.key,index:r.index,vertices:r.vertices}:r.kind==='profileMid'||r.kind==='surface'?{kind:r.kind,key:r.key,...r.signature===undefined?{}:{signature:r.signature}}:r.kind==='plateAxis'||r.kind==='frameAxis'||r.kind==='framePlane'||r.kind==='framePoint'?{kind:r.kind,key:r.key,...r.axis===undefined?{}:{axis:r.axis}}:{kind:r.kind,key:r.key});
export const isAssemblyMotion=(m:GeometryRelation['motion'])=>m==='assemblyMounted'||m==='assemblyFree';
export const relationSymbol=(id:string,motion?:GeometryRelation['motion'])=>(isAssemblyMotion(motion)?'grel3.r':motion?'grel2.r':'grel.r')+Array.from(id).map(c=>/[A-Za-z0-9]/.test(c)?c:'_'+c.codePointAt(0)!.toString(16)+'_').join('')+'.ok';
export function validGeometryRef(r:unknown):r is GeometryRef{
 if(!bool(r)||!validKey(r.key))return false;
 switch(r.kind){
 case 'surface':return r.signature===undefined||validKey(r.signature);
 case 'profileMid':return ['sec.u','sec.v','main.u','main.v'].includes(r.key)&&validKey(r.signature);
 case 'plateEdge':case 'plateVertex':return Number.isInteger(r.index)&&Number.isInteger(r.vertices)&&Number(r.vertices)>=3&&Number(r.vertices)<=200&&Number(r.index)>=0&&Number(r.index)<Number(r.vertices);
 case 'plateAxis':return ['x','y'].includes(String(r.axis));
 case 'frameAxis':case 'framePlane':return ['x','y','n'].includes(String(r.axis));
 case 'framePoint':return r.axis===undefined;
 case 'jointPoint':return r.key==='joint';
 case 'worldPlane':return ['X','Y','Z'].includes(String(r.key));
 case 'plateCenter':case 'plateMid':case 'boltAxis':case 'weldAxis':case 'cutPlane':return true;
 default:return false;
 }
}
const validTargetExpr=(x:unknown)=>finite(x)||typeof x==='string'&&x.trim().length>0&&x.length<=4096;
export function validGeometryRelation(r:unknown):r is GeometryRelation{
 if(!bool(r)||!validGeometryRef(r.a)||!validGeometryRef(r.b)||refKey(r.a)===refKey(r.b)||!['parallel','perpendicular','offset','coincident','angle'].includes(String(r.type))||!finite(r.offset)||Math.abs(r.offset)>6000||!finite(r.linearTol)||r.linearTol<1e-6||r.linearTol>10||!finite(r.angleTol)||r.angleTol<1e-6||r.angleTol>2)return false;
 if(r.drive===undefined?r.motion!==undefined:!validKey(r.drive)||(r.motion===undefined?!['offset','coincident'].includes(String(r.type)):!['mounted','free','assemblyMounted','assemblyFree'].includes(String(r.motion))))return false;
 if(r.type==='coincident'&&r.offset!==0)return false;
 const coupled=r.motion==='assemblyMounted'||r.motion==='assemblyFree';
 if(r.offsetExpr!==undefined&&(r.type!=='offset'||!coupled||!validTargetExpr(r.offsetExpr)))return false;
 if(r.type==='angle')return r.offset===0&&finite(r.angleTarget)&&r.angleTarget>=0&&r.angleTarget<=90&&(r.angleExpr===undefined||coupled&&validTargetExpr(r.angleExpr));
 return r.angleTarget===undefined&&r.angleExpr===undefined;
}
/** Compatibility is independent of the current numerical position: an eligible
 * solver may rotate nonparallel geometry into the requested relationship. */
export function compatibleRelation(type:GeometryRelation['type'],a:Datum,b:Datum):boolean{
 if(refKey(a.ref)===refKey(b.ref)||a.part===b.part)return false;
 if(type==='parallel'||type==='perpendicular'||type==='angle')return a.kind!=='point'&&b.kind!=='point';
 return a.kind==='point'||b.kind==='plane'||a.kind==='axis'&&b.kind==='axis';
}
export function refOwner(r:GeometryRef):string{
 if(r.kind==='surface')return r.key.replace(/[+-]$/,'').replace(/^((sec|main)\..*)$/,'$2');
 if(r.kind==='profileMid')return r.key.split('.')[0]!;
 return r.key;
}
type PlateGeom=Pick<PlateRef,'key'|'id'|'desc'|'o'|'x'|'y'|'n'|'t'|'contour'>;
const point=(p:PlateGeom,x:number,y:number)=>add(p.o,add(scale(p.x,x),scale(p.y,y)));
const midpoint=(a:Vec3,b:Vec3)=>scale(add(a,b),.5);
function plateCenter(p:PlateGeom){
 const xs=p.contour.map(q=>q[0]),ys=p.contour.map(q=>q[1]);
 return point(p,(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2);
}
export function plateDatum(p:PlateGeom,r:GeometryRef):Datum|undefined{
 if(r.kind==='surface'&&(r.key===p.key+'+'||r.key===p.key+'-')){
  const sign=r.key.endsWith('+')?1:-1,n=scale(p.n,sign);return{ref:r,name:p.desc+(sign===1?' · פנים':' · גב'),part:p.id,kind:'plane',o:add(plateCenter(p),scale(n,p.t/2)),dir:n,u:p.x,v:p.y};
 }
 if(r.kind==='plateCenter'&&r.key===p.key)return{ref:r,name:p.desc+' · מרכז מתאר',part:p.id,kind:'point',o:plateCenter(p),dir:p.n};
 if(r.kind==='plateVertex'&&r.key===p.key&&r.vertices===p.contour.length&&p.contour[r.index])return{ref:r,name:p.desc+' · פינה '+(r.index+1),part:p.id,kind:'point',o:point(p,...p.contour[r.index]!),dir:p.n};
 if(r.kind==='plateAxis'&&r.key===p.key)return{ref:r,name:p.desc+' · ציר '+r.axis.toUpperCase(),part:p.id,kind:'axis',o:plateCenter(p),dir:p[r.axis]};
 if(r.kind==='plateMid'&&r.key===p.key)return{ref:r,name:p.desc+' · מישור אמצע',part:p.id,kind:'plane',o:plateCenter(p),dir:p.n,u:p.x,v:p.y};
 if(r.kind==='plateEdge'&&r.key===p.key&&r.vertices===p.contour.length&&r.index<p.contour.length){
  const a=p.contour[r.index]!,z=p.contour[(r.index+1)%p.contour.length]!,A=point(p,...a),B=point(p,...z);
  if(len(sub(B,A))<1e-6)return;
  const u=norm(sub(B,A)),area=p.contour.reduce((acc,q,i)=>{const z=p.contour[(i+1)%p.contour.length]!;return acc+q[0]*z[1]-q[1]*z[0]},0);
  if(Math.abs(area)<1e-6)return;
  // Outward side plane through the finite edge, with topology cardinality guard.
  return{ref:r,name:p.desc+' · שפה '+(r.index+1),part:p.id,kind:'plane',o:midpoint(A,B),dir:scale(norm(cross(u,p.n)),Math.sign(area)),span:[A,B],u,v:p.n};
 }
}
function profileSignature(b:JointBuilder,s:Surf):string|undefined{
 const role=s.key.split('.')[0],m=role==='main'?b.site.main:role==='sec'?b.site.sec:undefined;
 if(!m||view(m).s.round&&s.key!=='sec.end')return;
 const pr=tryProfile(m.profile);return pr?pr.family+'|'+s.name:undefined;
}
export function datumCatalog(b:JointBuilder,ss:Surf[]):Datum[]{
 const out:Datum[]=[];
 const O=b.site.p;
 out.push({ref:{kind:'jointPoint',key:'joint'},name:'נקודת הצומת',part:'joint',kind:'point',o:O,dir:v3(0,0,1)});
 for(const [key,n] of [['X',v3(1,0,0)],['Y',v3(0,1,0)],['Z',v3(0,0,1)]] as const)out.push({ref:{kind:'worldPlane',key},name:'מישור עולם '+key+' דרך הצומת',part:'joint',kind:'plane',o:O,dir:n});
 for(const [key,f] of Object.entries(b.frames))out.push(...frameDatums(key,f.name,f.part,f.frame));
 for(const p of b.plates){
  for(const ref of [{kind:'surface',key:p.key+'+'},{kind:'surface',key:p.key+'-'},{kind:'plateMid',key:p.key},{kind:'plateCenter',key:p.key},{kind:'plateAxis',key:p.key,axis:'x'},{kind:'plateAxis',key:p.key,axis:'y'},...p.contour.map((_,i)=>({kind:'plateVertex',key:p.key,index:i,vertices:p.contour.length})),...p.contour.map((_,i)=>({kind:'plateEdge',key:p.key,index:i,vertices:p.contour.length}))] as GeometryRef[]){
   const d=plateDatum(p,ref);if(d)out.push(d);
  }
 }
 for(const s of ss){
  if(b.plates.some(p=>s.part===p.id))continue;
  const signature=profileSignature(b,s);if(!signature)continue;
  out.push({ref:{kind:'surface',key:s.key,signature},name:s.name,part:s.part,kind:'plane',o:s.o,dir:norm(s.n),u:s.x,v:s.y});
 }
 for(const role of ['sec','main'] as const){
  const m=role==='sec'?b.site.sec:b.site.main;if(!m)continue;
  const w=view(m),pr=tryProfile(m.profile);if(!pr||w.s.round||(!w.s.isI&&w.s.open))continue;
  const list=ss.filter(s=>s.part===m.id&&!s.key.endsWith('.end'));
  for(const ax of ['u','v'] as const){
   // Use opposing semantic faces, not a guessed bounding-box center.
   const v=w.f[ax],a=list.find(s=>dot(s.n,v)>.999),z=list.find(s=>dot(s.n,v)<-.999);
   if(a&&z)out.push({ref:{kind:'profileMid',key:role+'.'+ax as 'sec.u'|'sec.v'|'main.u'|'main.v',signature:pr.family},name:(role==='sec'?'מחובר':'נושא')+' · מישור מרכז '+(ax==='u'?'גוף':'גובה'),part:m.id,kind:'plane',o:midpoint(a.o,z.o),dir:v,u:w.f.ex,v:ax==='u'?w.f.v:w.f.u});
  }
 }
 for(const p of b.parts.filter(m=>m.kind==='bolt'||m.kind==='anchor')){
  const key=p.id.slice(b.site.id.length+1),d=sub(p.end,p.start);if(len(d)>1e-6)out.push({ref:{kind:'boltAxis',key},name:'ציר '+(p.partDesc??p.label??key),part:p.id,kind:'axis',o:p.start,dir:norm(d),span:[p.start,p.end]});
 }
 for(const p of b.bolts){const key=p.id.slice(b.site.id.length+1);out.push({ref:{kind:'boltAxis',key},name:'ציר בורג '+key,part:p.id,kind:'axis',o:p.p,dir:norm(p.axis),span:[p.p,add(p.p,scale(p.axis,p.grip))]});}
 for(const w of b.welds){const d=sub(w.to,w.from);if(len(d)>1e-6)out.push({ref:{kind:'weldAxis',key:w.id.slice(b.site.id.length+1)},name:'ציר נתיב ריתוך '+w.id.slice(b.site.id.length+1),part:w.id,kind:'axis',o:w.from,dir:norm(d),span:[w.from,w.to]});}
 for(const c of b.cuts){
  if(c.saddle)continue;const key=cutKey(b,c);
  // Multiple equal keys are ambiguous; resolveDatum refuses these.
  out.push({ref:{kind:'cutPlane',key},name:'מישור חיתוך '+key,part:c.memberId,kind:'plane',o:c.plane.point,dir:norm(c.plane.normal)});
 }
 return out;
}
export function resolveDatum(b:JointBuilder,s:Surf[],r:GeometryRef):Datum|undefined{
 const hit=datumCatalog(b,s).filter(d=>refKey(d.ref)===refKey(r));
 return hit.length===1?hit[0]:undefined;
}
export function measureRelation(r:GeometryRelation,a:Datum,b:Datum):RelationResult{
 if(a.kind==='point'||b.kind==='point'){
  if(r.type==='parallel'||r.type==='perpendicular'||r.type==='angle')return{ok:false,detail:'נקודה אינה נושאת כיוון',a,b};
  let distance:number;
  if(a.kind==='point'&&b.kind==='point')distance=len(sub(a.o,b.o));
  else if(a.kind==='point'&&b.kind==='plane')distance=dot(sub(a.o,b.o),b.dir);
  else if(a.kind==='point'&&b.kind==='axis')distance=len(cross(sub(a.o,b.o),b.dir));
  else return{ok:false,detail:'בחר נקודה ב-A כאשר B הוא מישור או ציר',a,b};
  const residual=distance-r.offset;return{ok:Math.abs(residual)<=r.linearTol,a,b,distance,residual,detail:'נמדד '+distance.toFixed(3)+' מ״מ · יעד '+r.offset+' · שארית '+residual.toFixed(3)+' מ״מ'};
 }
 const d=Math.max(0,Math.min(1,Math.abs(dot(a.dir,b.dir)))),same=a.kind===b.kind;
 const angle=(same?Math.acos(d):Math.asin(d))*180/Math.PI;
 const result:RelationResult={ok:false,detail:'',angle,a,b};
 const ang=(v:number)=>Math.round(v*1000)/1000+'°';
 if(r.type==='parallel'||r.type==='perpendicular'||r.type==='angle'){
  const target=r.type==='angle'?r.angleTarget!:r.type==='parallel'?0:90,residual=Math.abs(angle-target);
  return {...result,ok:residual<=r.angleTol,residual,detail:'זווית '+ang(angle)+' · יעד '+target+'°'};
 }
 if(angle>r.angleTol)return {...result,detail:'מרחק בין עצמים לא מקבילים אינו אילוץ היסט אחיד · זווית '+ang(angle)};
 let distance:number;
 if(b.kind==='plane')distance=dot(sub(a.o,b.o),b.dir);
 else if(a.kind==='plane')return {...result,detail:'בחר מישור כמקור B להיסט חתום של ציר'};
 else distance=len(cross(sub(a.o,b.o),b.dir));
 const delta=distance-r.offset;
 return {...result,ok:Math.abs(delta)<=r.linearTol,distance,residual:delta,detail:'נמדד '+Math.round(distance*1000)/1000+' מ״מ · יעד '+r.offset+' · שארית '+Math.round(delta*1000)/1000+' מ״מ'};
}
export function relationResult(b:JointBuilder,ss:Surf[],q:GeometryConstraint):RelationResult{
 try{
  const r=q.relation;if(!r||!validGeometryRelation(r)||q.expr!==relationSymbol(q.id,r.motion))return {ok:false,detail:'הגדרת קשר אינה תקינה'};
  const a=resolveDatum(b,ss,r.a),z=resolveDatum(b,ss,r.b);
  if(!a||!z)return {ok:false,detail:'ייחוס חסר, לא חד-משמעי או שטופולוגייתו השתנתה',a,b:z};
  if(r.drive&&(refOwner(r.a)!==r.drive||refOwner(r.b)===r.drive||z.part===a.part))return {ok:false,detail:'בעלות האילוץ המניע אינה תקינה',a,b:z};
  if(r.offsetExpr!==undefined&&!Number.isFinite(b.assemblyOffsets[q.id]))return {ok:false,detail:'משוואת היסט לא חושבה בפועל',a,b:z};
  if(r.angleExpr!==undefined&&!Number.isFinite(b.assemblyAngles[q.id]))return {ok:false,detail:'משוואת זווית לא חושבה בפועל',a,b:z};
  return measureRelation({...r,...r.offsetExpr===undefined?{}:{offset:b.assemblyOffsets[q.id]!},...r.angleExpr===undefined?{}:{angleTarget:b.assemblyAngles[q.id]!}},a,z);
 }catch(e){return{ok:false,detail:(e as Error).message}}
}
/** Solve all translations together. Rank 1 preserves the unconstrained original location;
 * rank 2 fixes both local DOFs. Never drop dependent contradictory equations. */
export function solveTranslation(eq:{a:number;b:number;d:number;tol:number;id:string}[]):{x:number;y:number;rank:number}{
 if(!eq.length)return{x:0,y:0,rank:0};
 for(const e of eq)if(![e.a,e.b,e.d,e.tol].every(Number.isFinite)||e.tol<=0)throw Error('נתון אילוץ לא תקין '+e.id);
 const nonzero=eq.filter(e=>Math.hypot(e.a,e.b)>1e-7);
 if(!nonzero.length){if(eq.some(e=>Math.abs(e.d)>e.tol))throw Error('אין דרגת חופש לכיוון ההיסט המבוקש');return{x:0,y:0,rank:0}}
 const a=nonzero[0]!,c=nonzero.find(e=>Math.abs(a.a*e.b-a.b*e.a)>1e-7);
 let x:number,y:number,rank:number;
 if(c){const det=a.a*c.b-a.b*c.a;x=(a.d*c.b-a.b*c.d)/det;y=(a.a*c.d-a.d*c.a)/det;rank=2}
 else{const k=a.d/(a.a*a.a+a.b*a.b);x=a.a*k;y=a.b*k;rank=1}
 if(![x,y].every(Number.isFinite)||Math.hypot(x,y)>6000)throw Error('היסט מניע מחוץ לתחום');
 const bad=eq.find(e=>Math.abs(e.a*x+e.b*y-e.d)>e.tol);if(bad)throw Error('סתירת אילוצים או כיוון חסום: '+bad.id);
 return{x,y,rank};
}
export function eligibleDrive(c:ConnChoice,q:CompPlate):boolean{
 return q.shape==='rect'&&!q.both&&(q.n===undefined||q.n===1)&&q.snip===undefined&&!c.edits?.[q.id]&&!c.featureDrives?.some(f=>f.kind==='plate'&&f.key===q.id);
}
export function drivePlate(b:JointBuilder,ss:Surf[],c:ConnChoice,q:CompPlate,sp:PlateSpec,s:Surf):Vec3{
 const rs=(c.constraints??[]).filter(r=>r.relation?.drive===q.id);
 if(!rs.length)return sp.o;
 if(!eligibleDrive(c,q))throw Error('הנעת מיקום זמינה לפלטה מלבנית יחידה ללא עריכת מתאר');
 const p:PlateGeom={...sp,id:b.site.id+'#'+sp.key,n:norm(cross(sp.x,sp.y))};
 const eq=rs.map(rule=>{
  const r=rule.relation!;if(!validGeometryRelation(r)||rule.expr!==relationSymbol(rule.id,r.motion))throw Error('אילוץ מניע לא תקין '+rule.id);
  const a=plateDatum(p,r.a),z=resolveDatum(b,ss,r.b);
  if(!a||!z||z.part===p.id||a.kind!=='plane'||z.kind!=='plane')throw Error('מקור מניע חסר, מאוחר בסדר הבנייה או אינו מישור: '+rule.label);
  // Driving plane normals must be effectively parallel; no rotations are guessed.
  if(Math.abs(dot(a.dir,z.dir))<1-1e-8)throw Error('מישורים אינם מקבילים: '+rule.label);
  return {a:dot(s.x,z.dir),b:dot(s.y,z.dir),d:r.offset-dot(sub(a.o,z.o),z.dir),tol:r.linearTol,id:rule.label};
 });
 const x=solveTranslation(eq);return add(sp.o,add(scale(s.x,x.x),scale(s.y,x.y)));
}

/** Frames on authored physical components. For bolt patterns the frame is at
 * the intersection of the bolt axes with the selected mounting plane. */
export function frameDatums(key:string,name:string,part:string,f:RigidFrame):Datum[]{
 return [{ref:{kind:'framePoint',key},name:name+' · מרכז / ראשית',part,kind:'point',o:f.o,dir:f.n},...(['x','y','n'] as const).flatMap(axis=>[{ref:{kind:'frameAxis',key,axis} as GeometryRef,name:name+' · ציר '+axis.toUpperCase(),part,kind:'axis' as const,o:f.o,dir:f[axis]},{ref:{kind:'framePlane',key,axis} as GeometryRef,name:name+' · מישור '+axis.toUpperCase(),part,kind:'plane' as const,o:f.o,dir:f[axis]}])];
}
const comps=(a:Vec3)=>[a.x,a.y,a.z];
/** Smooth vector residuals for coincident points/axes, and plane distance.
 * Tolerances normalize residuals; final checks always use physical measurements. */
export function geometricResidual(r:GeometryRelation,a:Datum,b:Datum):number[]{
 const factor=180/Math.PI/r.angleTol,mm=1/r.linearTol;
 const diff=sub(a.o,b.o),arr=(q:Vec3)=>comps(scale(q,mm));
 if(a.kind==='point'){
  if(r.type==='parallel'||r.type==='perpendicular'||r.type==='angle')throw Error('לא ניתן לכוון נקודה');
  if(b.kind==='point')return r.offset===0?arr(diff):[(len(diff)-r.offset)*mm];
  if(b.kind==='plane')return[(dot(diff,b.dir)-r.offset)*mm];
  if(b.kind==='axis')return r.offset===0?arr(cross(diff,b.dir)):[(len(cross(diff,b.dir))-r.offset)*mm];
 }
 if(b.kind==='point')throw Error('נקודה B אינה מקור היסט מתאים');
 const same=a.kind===b.kind,par=r.type!=='perpendicular'&&(r.type!=='angle'||r.angleTarget!==90),crossResidual=()=>comps(scale(cross(a.dir,b.dir),factor)),dotResidual=()=>[dot(a.dir,b.dir)*factor];
 if(r.type==='angle'&&r.angleTarget!==0&&r.angleTarget!==90){
  const t=r.angleTarget!*Math.PI/180,goal=same?Math.cos(t):Math.sin(t),d=dot(a.dir,b.dir);
  // Squared dot is sign-invariant; scale by its derivative near target.
  return [(d*d-goal*goal)*factor/Math.max(.001,Math.sin(2*t))];
 }
 const angular=(same===par?crossResidual:dotResidual)();
 if(r.type==='parallel'||r.type==='perpendicular'||r.type==='angle')return angular;
 if(b.kind==='plane')return [...angular,(dot(diff,b.dir)-r.offset)*mm];
 if(a.kind==='plane')throw Error('בחר מישור כמקור B');
 return [...angular,...(r.offset===0?arr(cross(diff,b.dir)):[(len(cross(diff,b.dir))-r.offset)*mm])];
}
export function eligibleComponent(c:ConnChoice,q:JointComp,motion:GeometryRelation['motion']):boolean{
 if(!motion)return q.k==='plate'&&eligibleDrive(c,q);
 if(isAssemblyMotion(motion))return c.type==='custom'&&q.k==='plate'&&/^(sec|main)\./.test(q.on)&&!q.both&&(q.n===undefined||q.n===1)&&q.when===undefined&&!c.edits?.[q.id]&&!c.featureDrives?.some(f=>f.kind==='plate'&&f.key===q.id)&&(motion==='assemblyMounted'||q.a===0);
 if(q.k==='plate'){
  if(q.both||q.n!==undefined&&q.n!==1||c.edits?.[q.id]||c.featureDrives?.some(f=>f.kind==='plate'&&f.key===q.id))return false;
  return motion==='mounted'||q.a===0; // free body cannot use legacy automatic weld placement
 }
 if(motion==='free')return false;
 if(q.k==='bolts')return !q.both&&!Object.keys(c.bolts??{}).some(k=>k.startsWith(q.id+'.'))&&!c.featureDrives?.some(f=>f.kind==='bolt'&&f.key.startsWith(q.id+'.'));
 if(q.k==='angle')return !q.both;
 return q.k==='stiff';
}
export function driveComponent(b:JointBuilder,ss:Surf[],c:ConnChoice,q:JointComp,base:RigidFrame,freedom:PoseFreedom,datum:(f:RigidFrame,r:GeometryRef)=>Datum|undefined):RigidFrame{
 const rs=(c.constraints??[]).filter(r=>r.relation?.drive===q.id);if(!rs.length)return base;
 const modes=new Set(rs.map(r=>r.relation?.motion));if(modes.size!==1)throw Error('לא ניתן לערבב מצבי תנועה באותו רכיב');
 const motion=rs[0]!.relation!.motion;if(!motion||!eligibleComponent(c,q,motion))throw Error('מצב הנעת רכיב אינו נתמך');
 const eq:PoseEquation[]=rs.map(rule=>{
  const r=rule.relation!;if(!validGeometryRelation(r)||rule.expr!==relationSymbol(rule.id,r.motion))throw Error('אילוץ מניע לא תקין '+rule.id);
  const z=resolveDatum(b,ss,r.b);if(!z||refOwner(r.b)===q.id||refOwner(r.a)!==q.id)throw Error('מקור לא זמין או מעגל תלות: '+rule.label);
  const a=(f:RigidFrame)=>{const p=datum(f,r.a);if(!p)throw Error('ייחוס יעד אינו נתמך: '+rule.label);return p};
  return {id:rule.label,residual:f=>geometricResidual(r,a(f),z),valid:f=>measureRelation(r,a(f),z).ok};
 });
 const solved=solvePose(base,freedom,eq);b.poseEvidence[q.id]=solved.evidence;return solved.frame;
}
export function drivenPlateSpec(b:JointBuilder,ss:Surf[],c:ConnChoice,q:CompPlate,sp:PlateSpec,s:Surf):PlateSpec{
 const rs=(c.constraints??[]).filter(r=>r.relation?.drive===q.id);if(!rs.length)return sp;
 if(rs.every(r=>!r.relation?.motion))return{...sp,o:drivePlate(b,ss,c,q,sp,s)};
 const base=frame(sp.o,sp.x,sp.y),free=rs[0]?.relation?.motion==='free',freedom:PoseFreedom=free?{translate:[v3(1,0,0),v3(0,1,0),v3(0,0,1)],rotate:[v3(1,0,0),v3(0,1,0),v3(0,0,1)]}:{translate:[s.x,s.y],rotate:[s.n]};
 const f=driveComponent(b,ss,c,q,base,freedom,(f,r)=>plateDatum({...sp,...f,id:b.site.id+'#'+sp.key},r));
 return {...sp,o:f.o,x:f.x,y:f.y};
}
