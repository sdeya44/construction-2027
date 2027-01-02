import type { Member, Project } from '../model/types';
import type { Model } from '../connect/engine';
import { cross,dot,len,norm,sub, type Vec3 } from '../core/vec';
import { sourceOf } from '../core/source';
import { localFrame } from '../geometry/frame';
import { inspectSolid,actualSection,proveFlatPlate,machiningMeasures,type BodyReviewMesh,type LocalAxes,type SectionLoop,type CutMeasure } from '../geometry/kernel';
import { getProfile } from '../profiles/library';
import { getMaterial } from '../profiles/materials';

export const REVIEW_STATUS='GEOMETRY REVIEW ONLY | NOT FOR FABRICATION';
export type ReviewSection={id:string;label:string;axes:LocalAxes;plane:number;loops:SectionLoop[];area:number;kind:'wall-section'|'section'|'verified-flat'|'unverified-flat'};
export interface PartReview{
 id:string;profile:string;material:string;kind:string;frame:LocalAxes;mesh:BodyReviewMesh;
 stockVolume:number;removed:number;netVolume:number;density:number;netKg:number;stockKg:number;cuts:CutMeasure[];
 sections:ReviewSection[];flat?:ReturnType<typeof proveFlatPlate>;unverified:string[];stockLength:number;
 finished:[number,number,number];edges:number[];geometryKey:string;
}
const cache=new WeakMap<Member,PartReview>();
function immutable<T>(v:T):T{if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const q of Object.values(v))immutable(q);Object.freeze(v)}return v}
const F=(m:Member,x:Vec3,y:Vec3):LocalAxes=>({origin:m.start,x,y,n:norm(cross(x,y))});
const coord=(p:Vec3,f:LocalAxes):[number,number,number]=>{const d=sub(p,f.origin);return [dot(d,f.x),dot(d,f.y),dot(d,f.n)]};
const dimensions=(m:BodyReviewMesh):[number,number,number]=>[m.bounds.max[0]-m.bounds.min[0],m.bounds.max[1]-m.bounds.min[1],m.bounds.max[2]-m.bounds.min[2]];
const finite=(n:number)=>Number.isFinite(n);
const faceEdges=(mesh:BodyReviewMesh)=>{
 const e=new Map<string,{a:number;b:number;normals:Vec3[]}>(),{verts:v,faces:t}=mesh;
 const p=(i:number):Vec3=>({x:v[3*i]!,y:v[3*i+1]!,z:v[3*i+2]!});
 for(let i=0;i<t.length;i+=3){
  const a=t[i]!,b=t[i+1]!,c=t[i+2]!,normal=cross(sub(p(b),p(a)),sub(p(c),p(a)));if(len(normal)<1e-12)continue;
  const n=norm(normal);for(const [i,j] of [[a,b],[b,c],[c,a]] as const){const k=[Math.min(i,j),Math.max(i,j)].join(':'),old=e.get(k);if(old)old.normals.push(n);else e.set(k,{a:i,b:j,normals:[n]})}
 }
 const out:number[]=[];for(const item of e.values())if(item.normals.length!==2||dot(item.normals[0]!,item.normals[1]!)<.96){const a=p(item.a),b=p(item.b);out.push(a.x,a.y,a.z,b.x,b.y,b.z)}
 return out;
};
/** Conservative geometry mark: include ownership + exact resolved local operation data,
 * not a rounded hole signature or a lossy hash. No tolerance-merging of different parts. */
export function coreMarkKey(m:Member):string{
 const f=localFrame(m),frame=F(m,f.ex,f.u),ops=m.machining??[];
 const direction=(q:Vec3)=>[dot(q,frame.x),dot(q,frame.y),dot(q,frame.n)];
 return JSON.stringify({id:m.id,profile:m.profile,material:m.material,length:f.length,anchor:m.anchor,mirror:m.mirror,contour:m.contour,startCut:m.startCut?{p:coord(m.startCut.point,frame),n:direction(m.startCut.normal)}:null,endCut:m.endCut?{p:coord(m.endCut.point,frame),n:direction(m.endCut.normal)}:null,
 ops:ops.map(q=>({kind:q.kind,origin:coord(q.origin,frame),x:direction(q.x),y:direction(q.y),n:direction(q.n),contour:q.contour,depth:q.depth,pieces:q.pieces}))});
}
/** Actual machined-part review. For flat stock only, certify geometric prism
 * equivalence. For tube walls, show immutable sections, never CAM unfoldings. */
export function reviewCorePart(m:Member):PartReview{
 if(!m.machining?.length)throw Error('אין עיבוד ליבה בחלק');
 const old=cache.get(m);if(old)return old;
 const f=localFrame(m),frame=F(m,f.ex,f.u),mesh=inspectSolid(m,frame),cuts=machiningMeasures(m);
 const stockVolume=cuts[0]!.before,netVolume=mesh.volume,removed=cuts.reduce((s,c)=>s+c.removed,0),density=getMaterial(m.material).density;
 if(![stockVolume,netVolume,removed,density].every(finite)||stockVolume<=0||density<=0||Math.abs(stockVolume-removed-netVolume)>Math.max(.01,stockVolume*1e-8))throw Error('מאזן נפח חלק אינו נסגר');
 const sections:ReviewSection[]=[],add=(id:string,label:string,axes:LocalAxes,plane:number,kind:ReviewSection['kind'])=>{
  const s=actualSection(m,axes,plane);if(s.loops.length&&s.area>0)sections.push({id,label,axes,plane,kind,...s});
 };
 const unverified=['Strength, weld/bolt interaction, tooling, tolerances, assembly, execution and approval','Legacy fastener / weld features are not represented as new core machining; no CAM file issued'];
 let flat:PartReview['flat'];
 if(m.kind==='plate'){
  flat=proveFlatPlate(m,frame);
  sections.push({id:'flat',label:'חתך מישור מרכזי של הפלטה',axes:frame,plane:flat.plane,loops:flat.loops,area:flat.area,kind:flat.ok?'verified-flat':'unverified-flat'});
  if(!flat.ok){unverified.push('Nonconstant through thickness: 2D profile is not an equivalent solid');const lo=mesh.bounds.min[2],hi=mesh.bounds.max[2];add('lower','חתך קרוב לפאה תחתונה',frame,lo+(hi-lo)*.05,'section');add('upper','חתך קרוב לפאה עליונה',frame,hi-(hi-lo)*.05,'section')}
 }else{
  const profile=getProfile(m.profile),b=mesh.bounds;
  if(['SHS','RHS'].includes(profile.family)){
   const t=profile.dims.t,loU=b.min[1],hiU=b.max[1],loV=b.min[2],hiV=b.max[2];
   if(t&&t>0&&hiU-loU>t*2&&hiV-loV>t*2){
    add('wall-v+','דופן V+ · חתך אמצע עובי',frame,hiV-t/2,'wall-section');
    add('wall-v-','דופן V- · חתך אמצע עובי',frame,loV+t/2,'wall-section');
    const g=F(m,f.ex,frame.n); // x, v, -u
    add('wall-u+','דופן U+ · חתך אמצע עובי',g,-hiU+t/2,'wall-section');
    add('wall-u-','דופן U- · חתך אמצע עובי',g,-loU-t/2,'wall-section');
   }
  }
  if(!sections.length){add('longitudinal-v','חתך לאורך X–U',frame,(b.min[2]+b.max[2])/2,'section');const g=F(m,f.ex,frame.n);add('longitudinal-u','חתך לאורך X–V',g,-(b.min[1]+b.max[1])/2,'section')}
  // Choose a useful actual affected cross section from bounded samples
  // across the first tool envelope. Do not interpret any sample as a full
  // capacity/section check. Include its exact station in every output.
  const g=F(m,f.u,frame.n),min=b.min[0],max=b.max[0],tool=m.machining[0]!;
  const xm=dot(sub(tool.origin,m.start),f.ex),a=dot(tool.x,f.ex),y=dot(tool.y,f.ex),z=Math.abs(dot(tool.n,f.ex))*tool.depth/2;
  const stations=tool.contour.map(([u,v])=>xm+u*a+v*y),lo=Math.max(min+.001,Math.min(...stations)-z),hi=Math.min(max-.001,Math.max(...stations)+z);
  let location=(lo+hi)/2,best=-1;
  const stock={...m,machining:undefined};
  if(hi>lo)for(let i=1;i<=11;i++){
   const t=lo+(hi-lo)*i/12,raw=actualSection(stock,g,t),now=actualSection(m,g,t);
   if(raw.area>1&&now.area>1){const score=raw.area-now.area;if(score>best){best=score;location=t}}
  }
  if(location>min&&location<max)add('cross','חתך רוחבי מדוגם באזור החיתוך',g,location,'section');
  unverified.push('Profile sections are not tool paths or a developed tube wall contour; no unfolding claim');
 }
 const out:PartReview={id:m.id,profile:m.profile,material:m.material,kind:m.kind,frame,mesh,stockVolume,removed,netVolume,density,netKg:netVolume*density/1e9,stockKg:stockVolume*density/1e9,cuts,sections,flat,unverified,stockLength:f.length,finished:dimensions(mesh),edges:faceEdges(mesh),geometryKey:coreMarkKey(m)};
 cache.set(m,immutable(out));return out;
}
/** Exact input identity and authorship guard, separate from legacy production
 * Release. Only machined parts of a current, unblocked project are exported. */
export interface CoreReview{projectName:string;revision:string;parts:PartReview[];status:typeof REVIEW_STATUS}
interface ReviewInput{p:Project;m:Model;current:()=>Project;failed?:string|null}
const issued=new WeakMap<CoreReview,ReviewInput>();
export function assertCoreReview(r:CoreReview){const s=issued.get(r);if(!s||s.current()!==s.p)throw Error('תיק גאומטריה לא תקף או לא עדכני');}
export function openCoreReview({p,m,current,failed}:ReviewInput):CoreReview{
 if(failed||current()!==p||sourceOf(m)!==p)throw Error('מודל לא עדכני או חישוב חסום');
 const authored=Object.entries(p.joints).flatMap(([j,c])=>(c.coreCuts??[]).map(q=>({j,id:q.id})));
 if(!authored.length)throw Error('אין פעולות ליבה');
 const members=m.members.filter(q=>q.machining?.length);
 const resolved=members.flatMap(q=>q.machining!.map(x=>({j:x.jointId,id:x.id})));
 if(authored.length!==resolved.length||authored.some(q=>resolved.filter(z=>z.j===q.j&&z.id===q.id).length!==1))throw Error('לא כל הפעולות הוחלו בדיוק פעם אחת');
 const errors=m.issues.filter(q=>q.severity==='error');
 // Structural checks are intentionally not considered geometry approval;
 // no bypass of any model error is made for export.
 if(errors.length)throw Error('קיימות בעיות במודל: '+errors.slice(0,3).map(q=>q.message).join(' · '));
 const parts=members.map(reviewCorePart);
 const r:CoreReview={projectName:p.meta.name,revision:p.revision.current,parts,status:REVIEW_STATUS};
 issued.set(r,{p,m,current});return immutable(r);
}

export function reviewContext(r:CoreReview){assertCoreReview(r);return issued.get(r)!}
