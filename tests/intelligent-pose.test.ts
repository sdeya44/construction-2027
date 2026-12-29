import {describe,it,expect} from 'vitest';
import {derive} from '../src/connect/engine';
import {newProject} from '../src/model/defaults';
import {TEMPLATES} from '../src/connect/templates';
import {surfaces} from '../src/connect/comps';
import {frame,moved,solvePose,type RigidFrame,type PoseFreedom} from '../src/connect/pose-solver';
import {datumCatalog,relationResult,relationSymbol,measureRelation,geometricResidual,refKey,type Datum} from '../src/connect/geometry-relations';
import {v3,dist,dot,sub,len} from '../src/core/vec';
import type {ConnChoice,GeometryRelation,GeometryConstraint} from '../src/model/types';
import {validDefinition} from '../src/app/library';
import {recipeGraph,deleteComponent} from '../src/app/architect';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column' as const,profile:'HEB300',a:v3(0,0,0),b:v3(0,0,5000)},{id:'B',role:'beam' as const,profile:'IPE300',a:v3(0,0,2500),b:v3(5000,0,2500)}];p.joints={'B:a':{type:'fin'}};return p};
const build=(p:ReturnType<typeof fixture>,c:ConnChoice)=>{p.joints['B:a']=c;return derive(p).joints.get('B:a')!};
const datums=(j:ReturnType<typeof build>)=>datumCatalog(j.b!,surfaces(j.b!));
const setup=()=>{const p=fixture(),j=derive(p).joints.get('B:a')!,c=TEMPLATES.find(t=>t.key==='flangePlates')!.make(j.site),q=build(p,c);return{p,c,q,ds:datums(q)}};
const rule=(id:string,a:Datum,b:Datum,type:GeometryRelation['type'],offset:number,drive:string,motion:'mounted'|'free'='mounted'):GeometryConstraint=>({id,label:id,expr:relationSymbol(id,motion),relation:{a:a.ref,b:b.ref,type,offset,linearTol:.01,angleTol:.01,drive,motion}});
const find=(ds:Datum[],kind:string,key:string,axis?:string)=>{const q=ds.find(d=>d.ref.kind===kind&&d.ref.key===key&&(!axis||'axis'in d.ref&&d.ref.axis===axis));if(!q)throw Error('missing datum '+kind+' '+key+' '+axis);return q};
const check=(j:ReturnType<typeof build>,rs:GeometryConstraint[])=>{for(const r of rs){const res=relationResult(j.b!,surfaces(j.b!),r);expect(res.ok,res.detail+' '+r.id).toBe(true)};expect(Object.keys(j.b!.compErrors),JSON.stringify(j.b!.compErrors)).toEqual([])};
describe('Intelligent solver: rigid freedoms and actual component rebuild',()=>{
 it('recovers a full six-coordinate rigid frame and rejects inconsistent equations',()=>{
  const base=frame(v3(),v3(1,0,0),v3(0,1,0)),freedom:PoseFreedom={translate:[v3(1,0,0),v3(0,1,0),v3(0,0,1)],rotate:[v3(1,0,0),v3(0,1,0),v3(0,0,1)]},target=moved(base,freedom,[.74,-.32,1.1,.26,-.39,.48]);
  const residual=(f:RigidFrame)=>[...Object.values(sub(f.o,target.o)).map(n=>n/10),...Object.values(sub(f.x,target.x)),...Object.values(sub(f.y,target.y))];
  const eq={id:'pose',residual,valid:(f:RigidFrame)=>dist(f.o,target.o)<1e-4&&dist(f.x,target.x)<1e-5&&dist(f.y,target.y)<1e-5};
  const s=solvePose(base,freedom,[eq]);expect(s.evidence.rank).toBe(6);expect(s.evidence.free).toBe(0);expect(eq.valid(s.frame)).toBe(true);
  expect(()=>solvePose(base,freedom,[eq,{id:'conflict',residual:f=>[(f.o.x-target.o.x-20)/10],valid:f=>Math.abs(f.o.x-target.o.x-20)<.001}])).toThrow(/conflict|pose/);
 });
 it('solves translation and spin of real flange plate, then rebuilds bolts, welds and profile variation',()=>{
  const {p,c,q,ds}=setup(),source=find(ds,'surface','sec.top'),target=ds.filter(d=>d.ref.kind==='surface'&&['P1+','P1-'].includes(d.ref.key)).find(a=>Math.abs(dot(sub(a.o,source.o),source.dir))<.01)!;expect(target).toBeTruthy();
  const r=rule('face',target,source,'coincident',0,'P1');
  const changed={...c,comps:c.comps!.map(k=>k.id==='P1'&&k.k==='plate'?{...k,x:'h/2+t/2+12',rot:85}:k),constraints:[r]};
  const fixed=build(p,changed);check(fixed,[r]);expect(fixed.b!.poseEvidence.P1!.rank).toBeGreaterThanOrEqual(2);
  expect(dist(q.plates.find(k=>k.key==='P1')!.o,fixed.plates.find(k=>k.key==='P1')!.o)).toBeLessThan(.001);
  expect(fixed.b!.bolts.length).toBe(16);expect(fixed.b!.welds.length).toBe(15);
  p.elements[1]!.profile='IPE330';const bigger=build(p,changed);check(bigger,[r]);expect(dist(fixed.plates.find(k=>k.key==='P1')!.o,bigger.plates.find(k=>k.key==='P1')!.o)).toBeGreaterThan(10);
  expect(validDefinition({...changed,id:'test',name:'test',family:'beamColumn'})).toBe(true);
  expect(validDefinition({...changed,constraints:[{...r,expr:relationSymbol(r.id)}],id:'test',name:'test',family:'beamColumn'})).toBe(false);
 });
 it('drives center of actual bolt pattern and recomputes all bolts/holes, without changing pitch/count',()=>{
  const {p,c,q,ds}=setup(),a=find(ds,'framePoint','B2'),source=ds.filter(d=>d.ref.kind==='plateEdge'&&d.ref.key==='P3').sort((a,b)=>Math.abs(dot(b.dir,q.b!.frames.B2!.frame.x))-Math.abs(dot(a.dir,q.b!.frames.B2!.frame.x)))[0]!;
  const m=measureRelation({a:a.ref,b:source.ref,type:'offset',offset:0,linearTol:.01,angleTol:.01},a,source);
  const r=rule('pattern center',a,source,'offset',m.distance!,'B2');
  const shifted={...c,comps:c.comps!.map(k=>k.id==='B2'&&k.k==='bolts'?{...k,x:5}:k),constraints:[r]};
  const j=build(p,shifted);check(j,[r]);expect(dist(q.b!.frames.B2!.frame.o,j.b!.frames.B2!.frame.o)).toBeLessThan(.001);
  const original=q.b!.bolts.filter(x=>x.id.includes('#B2.')),fresh=j.b!.bolts.filter(x=>x.id.includes('#B2.'));expect(fresh.length).toBe(original.length);expect(fresh.every((x,i)=>dist(x.p,original[i]!.p)<.001)).toBe(true);
  expect(recipeGraph(shifted).nodes.find(n=>n.id==='comp:B2')?.deps).toContain('comp:P3');expect(()=>deleteComponent(shifted,'P3')).toThrow();
 });
 it('moves actual paired stiffeners through 1 declared DOF; open free-body weld is blocked',()=>{
  const {p,c,q,ds}=setup(),a=find(ds,'framePoint','S1'),b=find(ds,'surface','sec.top'),m=measureRelation({a:a.ref,b:b.ref,type:'offset',offset:0,linearTol:.01,angleTol:.01},a,b);
  const r=rule('stiffener station',a,b,'offset',m.distance!,'S1');
  const ch={...c,comps:c.comps!.map(k=>k.id==='S1'&&k.k==='stiff'?{...k,x:'h/2+t/2+14'}:k),constraints:[r]},j=build(p,ch);check(j,[r]);expect(j.b!.poseEvidence.S1!.dof).toBe(1);
  expect(dist(q.b!.frames.S1!.frame.o,j.b!.frames.S1!.frame.o)).toBeLessThan(.001);
  const p1=find(ds,'plateCenter','P1'),world=find(ds,'worldPlane','Z'),rf=rule('free welded',p1,world,'offset',0,'P1','free');
  const bad=build(p,{...c,constraints:[rf]});expect(Object.keys(bad.b!.compErrors).length).toBeGreaterThan(0);
 });
 it('point coincidence and orientation math use actual dimensions; new refs are canonical',()=>{
  const {ds}=setup(),a=find(ds,'plateCenter','P1'),b=find(ds,'worldPlane','Z');
  const rel:GeometryRelation={a:a.ref,b:b.ref,type:'offset',offset:dot(sub(a.o,b.o),b.dir),linearTol:.01,angleTol:.01};
  expect(len(v3(...geometricResidual(rel,a,b) as [number,number,number]))).toBeCloseTo(0);
  expect(refKey({kind:'plateVertex',key:'P1',index:0,vertices:4})).toBe(refKey({vertices:4,index:0,key:'P1',kind:'plateVertex'}));
 });
});

import {fitSymbol} from '../src/connect/end-fits';
describe('End fit: parametric cut before parts',()=>{
 it('replaces only an owned existing cut and recomputes signed offset from a live expression and profile changes',()=>{
  const p=fixture(),c:ConnChoice={type:'custom',params:{gap:15,d:16}},j=build(p,c),ds=datums(j),b=find(ds,'worldPlane','X');
  const f={id:'fit1',owner:'sec' as const,source:b.ref,offset:'gap+5'},r={id:'fit1',label:'cut',expr:fitSymbol('fit1')};
  const next={...c,endFits:[f],constraints:[r]},q=build(p,next);
  expect(q.b!.fitEvidence.fit1?.offset).toBe(20);expect(q.b!.fitEvidence.fit1?.ok).toBe(true);
  expect(dot(sub(q.b!.cuts.find(x=>x.memberId===p.elements[1]!.id)!.plane.point,b.o),b.dir)).toBeCloseTo(20);
  const changed=build(p,{...next,params:{...c.params,gap:25}});expect(changed.b!.fitEvidence.fit1?.offset).toBe(30);
  expect(validDefinition({...next,id:'cut-library',name:'cut test',family:'beamColumn'})).toBe(true);
  expect(validDefinition({...next,constraints:[],id:'cut-library',name:'cut test',family:'beamColumn'})).toBe(false);
  const bad=build(p,{...next,endFits:[{...f,owner:'main'}]});expect(Object.keys(bad.b!.compErrors).length).toBeGreaterThan(0);
  const parallel=build(p,{...next,endFits:[{...f,source:{kind:'worldPlane',key:'Z'}}]});expect(parallel.b!.compErrors['fit:fit1']).toContain('מקביל');
 });
});

describe('Real free plate and mounted angle',()=>{
 it('resolves a free unwelded plate in 3D and preserves its world alignment after beam inclination change',()=>{
  const p=fixture(),c:ConnChoice={type:'custom',comps:[{id:'F1',name:'datum plate',k:'plate',on:'sec.top',mode:'flat',shape:'rect',x:450,y:120,w:100,h:80,t:10,rot:21,a:0}]};
  const orig=build(p,c),ds=datums(orig),a=find(ds,'plateCenter','F1'),mid=find(ds,'plateMid','F1'),axis=find(ds,'plateAxis','F1','x'),X=find(ds,'worldPlane','X'),Y=find(ds,'worldPlane','Y'),Z=find(ds,'worldPlane','Z');
  const rs=[rule('x',a,X,'offset',500,'F1','free'),rule('y',a,Y,'offset',230,'F1','free'),rule('z',a,Z,'offset',290,'F1','free'),rule('level',mid,Z,'parallel',0,'F1','free'),rule('axis',axis,X,'perpendicular',0,'F1','free')];
  const ch={...c,constraints:rs};
  const j=build(p,ch);check(j,rs);expect(j.b!.poseEvidence.F1!.dof).toBe(6);expect(j.b!.poseEvidence.F1!.rank).toBe(6);
  p.elements[1]!.b=v3(5000,0,3100);const angled=build(p,ch);check(angled,rs);expect(angled.b!.poseEvidence.F1!.rank).toBe(6);
  // This is deliberately an unwelded construction body; passing its geometric
  // relations is not a claim of connection or fabrication readiness.
 });
 it('drives a single angle root and spin within the mounting surface',()=>{
  const p=fixture(),c:ConnChoice={type:'custom',comps:[{id:'A1',name:'angle',k:'angle',on:'main.near',profile:'L80x8',len:100,x:0,y:20,rot:0,a:0}]},j=build(p,c),ds=datums(j),a=find(ds,'framePoint','A1'),axis=find(ds,'frameAxis','A1','x'),source=find(ds,'worldPlane','Z');
  const m=measureRelation({a:a.ref,b:source.ref,type:'offset',offset:0,linearTol:.01,angleTol:.01},a,source);
  const r1=rule('angle root',a,source,'offset',m.distance!,'A1'),r2=rule('angle axis',axis,source,'perpendicular',0,'A1');
  const q=build(p,{...c,comps:c.comps!.map(q=>q.k==='angle'?{...q,x:13,rot:23}:q),constraints:[r1,r2]});
  check(q,[r1,r2]);expect(q.b!.poseEvidence.A1!.rank).toBeGreaterThanOrEqual(2);expect(q.b!.parts.some(p=>p.kind==='cleat')).toBe(true);
 });
});
