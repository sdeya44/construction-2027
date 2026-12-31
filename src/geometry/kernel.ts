import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import type { Member, ResolvedCoreCut } from '../model/types';
import { add, cross, dot, len, norm, scale, sub, type Vec3 } from '../core/vec';
import { localFrame } from './frame';
import { memberSolid, slotsRegisteredOf, type Solid } from './solid';

/*
 * חיתוך גופים בספריית Manifold (Apache-2.0). זה הקובץ היחיד שמכיר אותה.
 * הספרייה נטענת פעם אחת לפני הפעלת התוכנה. בלעדיה אין בדיקת התנגשות, וכל קריאה נכשלת במפורש.
 */
let K: ManifoldToplevel | null = null;
export async function loadKernel(wasm: ArrayBuffer | Uint8Array): Promise<void> { if (K) return; const k = await Module({ wasmBinary: wasm } as never); k.setup(); K = k; }
export const kernelReady = (): boolean => !!K;

/** איחוד קודקודים קרובים, כדי שהמעטפת תהיה סגורה */
const SNAP = 1e-3;
interface Body { m: Manifold; at: Vec3 }
/** גוף שהאלמנט שלו נזרק משתחרר גם מזיכרון הספרייה */
const drop = new FinalizationRegistry<Manifold>((m) => m.delete());
const plain = new WeakMap<Member, Body>(), slotted = new WeakMap<Member, { key: string; b: Body }>();
/** החריצים של האלמנט כטקסט. הם נרשמים בנפרד ממנו, ולכן אותו אלמנט יכול לקבל חריץ אחר. */
export const slotKey = (q: Member): string => { const s = slotsRegisteredOf(q); return q.machining?.length?JSON.stringify([s??[],q.machining]):s?.length?JSON.stringify(s):''; };
/** הגוף של האלמנט אחרי חיתוכים, קיטומים וחריצים, בקואורדינטות יחסיות לתחילתו. קדחים אינם נחתכים. */
function body(q: Member): Body {
  if(q.machining?.length)return machined(q).body;
  const key = slotKey(q), base = plain.get(q) ?? make(q); plain.set(q, base); if (!key) return base;
  const old = slotted.get(q); if (old?.key === key) return old.b;
  const f = localFrame(q); let m = base.m;
  for (const s of slotsRegisteredOf(q)!) {
    // תיבה ברוחב החריץ, מעומק החריץ ועד מעבר לקצה
    const r = sub(s.p, q.start), out = dot(r, f.ex) < f.length / 2 ? -1 : 1, W = cross(f.ex, s.nrm), far = 1e4, L = s.L + far, c = add(add(r, scale(f.ex, out * (far - s.L) / 2)), { x: 0, y: 0, z: 0 });
    const box = K!.Manifold.cube([L, far, s.w], true), put = box.transform([f.ex.x, f.ex.y, f.ex.z, 0, W.x, W.y, W.z, 0, s.nrm.x, s.nrm.y, s.nrm.z, 0, c.x, c.y, c.z, 1]), n = m.subtract(put);
    box.delete(); put.delete(); if (m !== base.m) m.delete(); m = n;
  }
  const b = { m, at: q.start }; drop.register(q, m); slotted.set(q, { key, b }); return b;
}
function make(q: Member): Body { if (!K) throw new Error('ספריית הגופים לא נטענה');
  const t = memberSolid(q, []).tris, at = q.start, ids = new Map<string, number>(), v: number[] = [], f: number[] = [];
  let vol = 0;
  for (let i = 0; i < t.length; i += 9) {
    const id = [0, 3, 6].map((k) => { const p = [t[i + k]! - at.x, t[i + k + 1]! - at.y, t[i + k + 2]! - at.z], s = p.map((x) => Math.round(x / SNAP)).join(); let n = ids.get(s); if (n === undefined) { n = v.length / 3; ids.set(s, n); v.push(...p); } return n; });
    if (id[0] === id[1] || id[1] === id[2] || id[0] === id[2]) continue; f.push(...id);
    const P = (n: number): Vec3 => ({ x: v[3 * n]!, y: v[3 * n + 1]!, z: v[3 * n + 2]! }); vol += dot(P(id[0]!), cross(P(id[1]!), P(id[2]!)));
  }
  if (vol < 0) for (let i = 0; i < f.length; i += 3) [f[i], f[i + 1]] = [f[i + 1]!, f[i]!];
  const m = new K.Manifold(new K.Mesh64({ numProp: 3, vertProperties: new Float64Array(v), triVerts: new Uint32Array(f) as never }) as never);
  if (m.status() !== 'NoError' || m.volume() < 1e-3) throw new Error(`הגוף של ${q.profile} אינו סגור: ${m.status()}`);
  drop.register(q, m); return { m, at };
}

export interface Overlap { /** רוחב החדירה בכיוון הצר שלה, מ"מ */ width: number; /** עובי ממוצע, 2V/A */ thick: number; volume: number }
/** כל גושי החומר המשותפים לשני אלמנטים. ריק: אין חומר משותף. */
export function overlaps(a: Member, b: Member): Overlap[] {
  const A = body(a), B = body(b), d = sub(B.at, A.at), moved = B.m.translate([d.x, d.y, d.z]), I = A.m.intersect(moved), out: Overlap[] = [];
  if (!I.isEmpty()) for (const c of I.decompose()) { const V = c.volume(); out.push({ width: width(c), thick: (2 * V) / Math.max(1e-9, c.surfaceArea()), volume: V }); c.delete(); }
  I.delete(); moved.delete(); return out;
}
/** הרוחב הקטן ביותר של הגוש, בכיווני הניצב לפאות שלו */
function width(c: Manifold): number {
  const g = c.getMesh(), n = g.numProp, v = g.vertProperties, t = g.triVerts, P = (i: number): Vec3 => ({ x: v[n * i]!, y: v[n * i + 1]!, z: v[n * i + 2]! }), seen = new Set<string>(); let w = Infinity;
  for (let i = 0; i < t.length; i += 3) {
    const a = P(t[i]!), k = cross(sub(P(t[i + 1]!), a), sub(P(t[i + 2]!), a)), l = len(k); if (l < 1e-6) continue;
    let q = [k.x / l, k.y / l, k.z / l]; const s = q.find((x) => Math.abs(x) > 1e-3)! < 0 ? -1 : 1; q = q.map((x) => x * s); const key = q.map((x) => Math.round(x * 100)).join(); if (seen.has(key)) continue; seen.add(key);
    let lo = Infinity, hi = -Infinity; for (let j = 0; j < v.length; j += n) { const x = v[j]! * q[0]! + v[j + 1]! * q[1]! + v[j + 2]! * q[2]!; if (x < lo) lo = x; if (x > hi) hi = x; } w = Math.min(w, hi - lo);
  }
  return w;
}

/** Actual 3D subtraction evidence from the same manifold used for rendering
 * and overlap queries. Not a tolerance for manufacturing. */
export interface CutMeasure {id:string;target:string;before:number;after:number;removed:number;fragments:number;retained:number;fragmentVolumes:number[]}
interface Machined {body:Body; rows:CutMeasure[]; solid?:Solid}
const machCache=new WeakMap<Member,Machined>();
const xyz=(v:Vec3):[number,number,number]=>[v.x,v.y,v.z];
function cutter(q:ResolvedCoreCut,at:Vec3):Manifold{
 const d=sub(q.origin,at);
 const raw=K!.Manifold.extrude([q.contour],q.depth,0,0,[1,1],true);
 try{
  const out=raw.transform([q.x.x,q.x.y,q.x.z,0,q.y.x,q.y.y,q.y.z,0,q.n.x,q.n.y,q.n.z,0,d.x,d.y,d.z,1]);
  if(out.status()!=='NoError'||out.volume()<.001){out.delete();throw Error('גוף חיסור לא תקין: '+q.id)}
  return out;
 }finally{raw.delete()}
}
function machined(q:Member):Machined{
 if(!K)throw Error('ליבת הגופים לא נטענה');
 const cached=machCache.get(q);if(cached)return cached;
 if(slotsRegisteredOf(q)?.length)throw Error('אין ערבוב חריץ ישן ופעולת ליבה על אותו חלק');
 const base=plain.get(q)??make(q);plain.set(q,base);
 let current=base.m;const rows:CutMeasure[]=[];
 try{
  for(const op of q.machining??[]){
   if(op.target!==q.id)throw Error('בעלות חיסור אינה תואמת: '+op.id);
   const box=cutter(op,base.at);let removed:Manifold|undefined,next:Manifold|undefined;
   try{
    const before=current.volume();removed=current.intersect(box);next=current.subtract(box);
    if(removed.status()!=='NoError'||next.status()!=='NoError')throw Error('כשל בוליאני: '+op.id);
    const V=removed.volume(),after=next.volume(),parts=removed.decompose(),retained=next.decompose();
    const fragmentVolumes=parts.map(p=>p.volume()).filter(v=>v>.01);const count=retained.filter(p=>p.volume()>.01).length;
    parts.forEach(p=>p.delete());retained.forEach(p=>p.delete());
    if(V<=.01)throw Error('כלי החיתוך אינו פוגע בחומר: '+op.id);
    if(after<=.01||count!==1)throw Error('חיתוך מבטל/מפריד את החלק: '+op.id);
    if(op.pieces!==undefined&&fragmentVolumes.length!==op.pieces)throw Error('נדרשו '+op.pieces+' אזורי חומר נפרדים, נמדדו '+fragmentVolumes.length+': '+op.id);
    if(Math.abs(before-after-V)>Math.max(.01,before*1e-8))throw Error('מאזן נפח אינו נסגר: '+op.id);
    rows.push({id:op.id,target:q.id,before,after,removed:V,fragments:fragmentVolumes.length,retained:count,fragmentVolumes});
    if(current!==base.m)current.delete();current=next;next=undefined;
   }finally{box.delete();removed?.delete();next?.delete()}
  }
  const r={body:{m:current,at:base.at},rows};if(current!==base.m)drop.register(q,current);machCache.set(q,r);return r;
 }catch(e){if(current!==base.m)current.delete();throw e}
}
export const machiningMeasures=(m:Member):CutMeasure[]=>machined(m).rows;
/** One exact mesh source for four CAD views and boolean overlap. Start/end
 * rings remain the stock end envelope (not a final cut contour). */
export function machinedSolid(m:Member):Solid{
 const r=machined(m);if(r.solid)return r.solid;
 const base=memberSolid(m,[]),mesh=r.body.m.getMesh(),v=mesh.vertProperties,n=mesh.numProp,t=mesh.triVerts,at=r.body.at;
 const point=(i:number)=>add(at,{x:v[i*n]!,y:v[i*n+1]!,z:v[i*n+2]!});
 const tris:number[]=[],edges:number[]=[],adj=new Map<string,{a:number;b:number;n:Vec3[]}>(),seg=(a:number,b:number,normal:Vec3)=>{const key=[Math.min(a,b),Math.max(a,b)].join(':'),old=adj.get(key);if(old)old.n.push(normal);else adj.set(key,{a,b,n:[normal]})};
 for(let k=0;k<t.length;k+=3){const ids=[t[k]!,t[k+1]!,t[k+2]!],p=ids.map(point);tris.push(...xyz(p[0]!),...xyz(p[1]!),...xyz(p[2]!));const normal=norm(cross(sub(p[1]!,p[0]!),sub(p[2]!,p[0]!)));for(let i=0;i<3;i++)seg(ids[i]!,ids[(i+1)%3]!,normal);}
 for(const q of adj.values())if(q.n.length!==2||dot(q.n[0]!,q.n[1]!)<.96)edges.push(...xyz(point(q.a)),...xyz(point(q.b)));
 return r.solid={...base,tris,edges};
}
export function machinedInside(m:Member,p:Vec3):boolean{const b=machined(m).body;return b.m.windingNumber([xyz(sub(p,b.at))])[0]===1;}
/** All finite material intervals on p+t*a, not a section projection. */
export function machinedSpans(m:Member,p:Vec3,a:Vec3):{id:string;t0:number;t1:number}[]{
 const b=machined(m).body,dir=norm(a),L=len(a);if(L<1e-9)return [];
 const p0=sub(p,b.at),box=b.m.boundingBox(),corners=[box.min[0],box.max[0]].flatMap(x=>[box.min[1],box.max[1]].flatMap(y=>[box.min[2],box.max[2]].map(z=>dot(sub({x,y,z},p0),dir))));
 const lo=Math.min(...corners)-1,hi=Math.max(...corners)+1,start=add(p0,scale(dir,lo)),end=add(p0,scale(dir,hi));
 const hits=b.m.rayCast(xyz(start),xyz(end)),groups:{t:number;cross:number}[]=[];
 for(const h of hits){const t=lo+h.distance*(hi-lo),last=groups.at(-1);if(last&&Math.abs(last.t-t)<1e-5)last.cross+=h.crossing;else groups.push({t,cross:h.crossing})}
 const out:{id:string;t0:number;t1:number}[]= [];let winding=0,enter=0;
 for(const h of groups){const prior=winding;winding+=h.cross;if(prior===0&&winding>0)enter=h.t;if(prior>0&&winding===0&&h.t-enter>1e-5)out.push({id:m.id,t0:enter/L,t1:h.t/L});}
 if(winding!==0)throw Error('עקיבה במוצק לא נסגרה: '+m.id);
 return out;
}
export function coreOverlapVolume(a:Member,b:Member):number{return overlaps(a,b).reduce((sum,p)=>sum+p.volume,0);}

/** Local inspection geometry. All numbers come from the retained manifold,
 * not from the authoring outline or the cutter envelope. */
export type LocalAxes={origin:Vec3;x:Vec3;y:Vec3;n:Vec3};
export type SectionLoop=[number,number][];
export interface BodyReviewMesh{verts:number[];faces:number[];volume:number;area:number;bounds:{min:[number,number,number];max:[number,number,number]}}
function localBody(m:Member,frame:LocalAxes):Manifold{
 const b=body(m),{x,y,n}=frame,d=sub(b.at,frame.origin);
 if([x,y,n].some(q=>Math.abs(len(q)-1)>1e-6)||dot(cross(x,y),n)<.999999)throw Error('מערכת ייחוס אינה ימנית ואורתונורמלית');
 const a=b.m.transform([x.x,y.x,n.x,0,x.y,y.y,n.y,0,x.z,y.z,n.z,0,dot(d,x),dot(d,y),dot(d,n),1]);
 if(a.status()!=='NoError'){a.delete();throw Error('המרת גוף למערכת מקומית נכשלה')}
 return a;
}
export function inspectSolid(m:Member,frame:LocalAxes):BodyReviewMesh{
 const a=localBody(m,frame);
 try{
  const mesh=a.getMesh64(),verts:number[]=[],stride=mesh.numProp;
  for(let i=0;i<mesh.vertProperties.length;i+=stride)verts.push(mesh.vertProperties[i]!,mesh.vertProperties[i+1]!,mesh.vertProperties[i+2]!);
  const box=a.boundingBox(),volume=a.volume();
  if(!Number.isFinite(volume)||volume<=.01||!verts.every(Number.isFinite))throw Error('מוצק לא תקין למדידה');
  return {verts,faces:Array.from(mesh.triVerts),volume,area:a.surfaceArea(),bounds:{min:[...box.min],max:[...box.max]}};
 }finally{a.delete()}
}
export function actualSection(m:Member,frame:LocalAxes,height:number):{loops:SectionLoop[];area:number}{
 if(!Number.isFinite(height))throw Error('מיקום חתך שגוי');
 const a=localBody(m,frame);
 try{const s=a.slice(height);try{return {loops:s.toPolygons().map(p=>p.map(q=>[q[0],q[1]])),area:s.area()}}finally{s.delete()}}
 finally{a.delete()}
}
/** A mid-plane alone cannot prove a flat cutting contour: re-extrude exactly
 * that section through the measured thickness and compare BOTH differences. */
export function proveFlatPlate(m:Member,frame:LocalAxes):{loops:SectionLoop[];area:number;thickness:number;plane:number;missing:number;extra:number;tolerance:number;ok:boolean;volume:number}{
 const a=localBody(m,frame);
 try{
  const box=a.boundingBox(),lo=box.min[2],hi=box.max[2],t=hi-lo,plane=(lo+hi)/2,vol=a.volume(),tol=Math.max(.001,vol*1e-9);
  if(t<.1||!Number.isFinite(t))throw Error('עובי נמדד שגוי');
  const sec=a.slice(plane);let extruded:Manifold|undefined,rebuilt:Manifold|undefined,minus:Manifold|undefined,plus:Manifold|undefined;
  try{
   const loops=sec.toPolygons().map(p=>p.map(q=>[q[0],q[1]] as [number,number])),area=sec.area();
   if(!loops.length||area<=.01)throw Error('אין חתך חומר במישור המרכזי');
   extruded=sec.extrude(t);rebuilt=extruded.translate([0,0,lo]);minus=a.subtract(rebuilt);plus=rebuilt.subtract(a);
   if([rebuilt,minus,plus].some(q=>q.status()!=='NoError'))throw Error('כשל בהשוואת המוצקים');
   const missing=Math.max(0,minus.volume()),extra=Math.max(0,plus.volume());
   return {loops,area,thickness:t,plane,missing,extra,tolerance:tol,ok:missing+extra<=tol&&Math.abs(area*t-vol)<=tol,volume:vol};
  }finally{sec.delete();extruded?.delete();rebuilt?.delete();minus?.delete();plus?.delete()}
 }finally{a.delete()}
}

/** Actual stock minus retained body, sampled on the same local wall plane. */
export function removedSection(m:Member,axes:LocalAxes,height:number):SectionLoop[]{
 const stock=localBody({...m,machining:undefined},axes);
 try{
  const result=localBody(m,axes);
  try{
   const delta=stock.subtract(result);
   try{
    if(delta.status()!=='NoError')throw Error('שגיאת הפרש גופים בדופן');
    const slice=delta.slice(height);
    try{return slice.toPolygons().map(loop=>loop.map(([x,y])=>[x,y] as [number,number]))}
    finally{slice.delete()}
   }finally{delta.delete()}
  }finally{result.delete()}
 }finally{stock.delete()}
}

/** Volume of the current member with its registered machining, before shop drilling. */
export function shopVolume(q:Member){return body(q).m.volume()}
