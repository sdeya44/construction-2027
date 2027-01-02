/** Scoped geometric interface audit for generated orthogonal I-section joints.
 * Re-traces material intervals on final builder members. Graph connectivity
 * is not a proof of strength, stability, weld seam continuity or access. */
import {dot} from '../core/vec';
import {spans} from '../geometry/walls';
import {withCut} from './comps';
import {faceJoint} from './conntype';
import type {JointBuilder} from './builder';
import type {Site} from './site';
import type {Vars} from '../core/expr';

export function topologyDomain(s:Site):string|null{
 if(s.family!=='beamColumn'||!s.main||s.sec.role!=='beam'||s.main.role!=='column'||s.mate||s.sec2)return 'נתמך: קורת I/H אופקית אל אגף עמוד I/H בלבד';
 const j=faceJoint(s);
 if(!j.s.s.isI||!j.m.s.isI||j.face.kind!=='flange'||Math.abs(j.skew)>.01||Math.abs(j.slope)>.01||Math.abs(dot(j.s.f.u,j.ax.Z))<.999||Math.abs(dot(j.m.f.ex,j.ax.Y))<.999)return 'נדרש מפגש ניצב, קורה עומדת ואגף עמוד ישר';
 return null;
}
export interface StackEvidence {id:string;owners:string[];measured:{part:string;from:number;to:number}[];grip:number;actualGrip?:number;ok:boolean;reason?:string}
export interface InterfaceEdge {a:string;b:string;mode:'bolt'|'weld';ids:string[]}
export interface TopologyAudit {domain:boolean;connected:boolean;orphan:string[];stacks:StackEvidence[];edges:InterfaceEdge[];invalidWelds:string[];metrics:Vars;problems:string[]}
export function auditTopology(b:JointBuilder,domainCheck:(site:Site)=>string|null=topologyDomain):TopologyAudit{
 const sec=b.site.sec.id,main=b.site.main?.id??'',parts=b.parts.filter(p=>p.kind==='plate'||p.kind==='cleat');
 const owners=new Set([sec,main,...parts.map(p=>p.id)]),bodies=[withCut(b,b.site.sec),...(b.site.main?[withCut(b,b.site.main)]:[]),...parts],edges:InterfaceEdge[]=[],stacks:StackEvidence[]=[],invalidWelds:string[]=[],problems:string[]=[];
 const label=(x:string)=>x===sec?'sec':x===main?'main':parts.find(p=>p.id===x)?.partKey??x;
 const insert=(a:string,c:string,mode:InterfaceEdge['mode'],id:string)=>{
  if(a===c)return;const [x,y]=[label(a),label(c)].sort(),old=edges.find(e=>e.a===x&&e.b===y&&e.mode===mode);
  if(old)old.ids.push(id);else edges.push({a:x!,b:y!,mode,ids:[id]});
 };
 const domain=!domainCheck(b.site);
 if(!domain)problems.push(domainCheck(b.site)!);
 for(const w of b.welds){
  if(w.between[0]===w.between[1]||w.between.some(x=>!owners.has(x))||!Number.isFinite(w.length)||w.length<=0||!Number.isFinite(w.a)||w.a<=0){invalidWelds.push(w.id);continue;}
  insert(w.between[0],w.between[1],'weld',w.id);
 }
 for(const bolt of b.bolts){
  const actual=bodies.flatMap(m=>spans(m,bolt.p,bolt.axis)).filter(s=>s.t1>.05&&s.t0<bolt.grip-.05).sort((a,c)=>a.t0-c.t0);
  const ids=[...new Set(actual.map(x=>x.id))],expected=[...new Set(bolt.holesIn)];
  const first=actual[0],last=actual.at(-1),actualGrip=first&&last?last.t1-first.t0:undefined;
  // The geometry generator produces normal, contiguous plate stacks. No
  // hollow through-bolt or intended gap is part of this synthesis grammar.
  const ok=ids.length>=2&&ids.length===expected.length&&ids.every(x=>expected.includes(x))&&expected.every(x=>owners.has(x))&&
   actual.length===ids.length&&!!first&&!!last&&Math.abs(first.t0)<=.75&&Math.abs(last.t1-bolt.grip)<=.75&&actual.every((q,i)=>!i||Math.abs(q.t0-actual[i-1]!.t1)<=.75);
  const e:StackEvidence={id:bolt.id,owners:expected.map(label),measured:actual.map(q=>({part:label(q.id),from:q.t0,to:q.t1})),grip:bolt.grip,actualGrip,ok,reason:ok?undefined:'שכבות בפועל, רציפות או אחיזה לא תואמות'};
  stacks.push(e);
  if(ok)for(let i=1;i<actual.length;i++)insert(actual[i-1]!.id,actual[i]!.id,'bolt',bolt.id);
 }
 const visited=new Set(['sec']);let change=true;
 while(change){change=false;for(const e of edges)if(visited.has(e.a)!==visited.has(e.b)){visited.add(e.a);visited.add(e.b);change=true;}}
 const connected=visited.has('main'),orphan=parts.map(p=>label(p.id)).filter(x=>!visited.has(x));
 if(!connected)problems.push('אין רצף חיבור מתועד מהקורה לעמוד');
 if(orphan.length)problems.push('רכיבים ללא רצף חיבור: '+orphan.join(', '));
 if(!stacks.length||stacks.some(x=>!x.ok))problems.push('לא כל קבוצות הברגים עברו עקיבת שכבות');
 if(invalidWelds.length)problems.push('מזהה או אורך ריתוך לא תקינים');
 const groupMetrics:Vars={};
 for(const a of stacks){const group=a.id.slice(b.site.id.length+1).split('.')[0];const base='topo.'+group+'.';const inc=(k:string,n:number)=>{groupMetrics[base+k]=(groupMetrics[base+k]??0)+n;};inc('count',1);inc('layers',a.owners.length);for(const o of a.owners)inc('own_'+o,1);}
 return {domain,connected,orphan,stacks,edges,invalidWelds,problems,metrics:{...groupMetrics,'topo.domain':+domain,'topo.connected':+connected,'topo.noOrphan':+(orphan.length===0),'topo.stackOk':+(stacks.length>0&&stacks.every(x=>x.ok)),'topo.weldIdsOk':+(invalidWelds.length===0)}};
}
