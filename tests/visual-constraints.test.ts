import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {v3,add,scale} from '../src/core/vec';
import {datumCatalog,refKey,relationResult,measureRelation,relationSymbol,validGeometryRelation,} from '../src/connect/geometry-relations';
import {surfaces} from '../src/connect/comps';
import {validDefinition} from '../src/app/library';
import {testRelation,upsertRelation,surfaceDatumAt,relationChoices} from '../src/app/visual-constraints';
import {recipeGraph} from '../src/app/architect';
import {flangeClosureExample} from '../src/app/assembly-demo';
import type {GeometryConstraint,ConnChoice} from '../src/model/types';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column' as const,profile:'HEB300',a:v3(0,0,0),b:v3(0,0,5000)},{id:'B',role:'beam' as const,profile:'IPE300',a:v3(0,0,2500),b:v3(4500,0,2500)}];p.joints={'B:a':{type:'fin'}};return p;};
const build=(p:ReturnType<typeof fixture>,c:ConnChoice)=>derive({...p,joints:{...p.joints,'B:a':c}},true).joints.get('B:a')!;
const angleChoice=():ConnChoice=>({type:'custom',label:'Visual angle fixture',params:{gap:10},comps:[{id:'PL',k:'plate',name:'test plate',shape:'rect',on:'sec.top',mode:'flat',w:100,h:100,t:10,a:0,x:0,y:0,rot:15}],vars:[{name:'theta',label:'angle',expr:'h/10'}],constraints:[]});
const angleRule=(c:ConnChoice,p:ReturnType<typeof fixture>):GeometryConstraint=>{
 const b=build(p,c).b!,ds=datumCatalog(b,surfaces(b)),a=ds.find(x=>x.ref.kind==='plateAxis'&&x.ref.key==='PL'&&x.ref.axis==='x')!,z=ds.find(x=>x.ref.kind==='worldPlane'&&x.ref.key==='Y')!;
 return{id:'ang1',label:'Parameterized angular relation',expr:relationSymbol('ang1','assemblyMounted'),relation:{a:a.ref,b:z.ref,type:'angle',angleTarget:30,angleExpr:'theta',offset:0,linearTol:.1,angleTol:.05,drive:'PL',motion:'assemblyMounted'}};
};
describe('Visual constraint authoring 11.0',()=>{
 it('uses exact semantic surface hits; ambiguous and offset hits fail closed',()=>{
  const p=fixture(),j=build(p,angleChoice()),ds=datumCatalog(j.b!,surfaces(j.b!)),d=ds.find(d=>d.ref.kind==='surface'&&d.ref.key==='PL+')!;
  const hit={part:d.part,point:d.o,normal:d.dir};expect(refKey(surfaceDatumAt(ds,hit)!.ref)).toBe(refKey(d.ref));expect(surfaceDatumAt([...ds,d],hit)).toBeUndefined();expect(surfaceDatumAt(ds,{...hit,point:add(d.o,scale(d.dir,1))})).toBeUndefined();
  const point=ds.find(d=>d.ref.kind==='plateCenter')!;expect(relationChoices(point,d)).toEqual([]);expect(relationChoices(point,ds.find(d=>d.ref.kind==='worldPlane')!)).toEqual(['offset','coincident']);
 });
 it('measures true acute angles and rejects point directions or invalid schema',()=>{
  const p=fixture(),c=angleChoice(),r=angleRule(c,p).relation!,b=build(p,c).b!,ds=datumCatalog(b,surfaces(b)),a=ds.find(d=>refKey(d.ref)===refKey(r.a))!,z=ds.find(d=>refKey(d.ref)===refKey(r.b))!;
  const measured=measureRelation(r,a,z);expect(measured.angle).toBeDefined();expect(measured.angle).toBeGreaterThanOrEqual(0);expect(measured.angle).toBeLessThanOrEqual(90);
  expect(validGeometryRelation(r)).toBe(true);expect(validGeometryRelation({...r,angleTarget:91})).toBe(false);expect(validGeometryRelation({...r,type:'offset'})).toBe(false);expect(validGeometryRelation({...r,motion:'mounted'})).toBe(false);
  expect(measureRelation(r,{...a,kind:'point'},z).ok).toBe(false);
 });
 it('solves parametric angle and reconstructs physical positions for changed section depths',()=>{
  const p=fixture(),c=angleChoice(),q=upsertRelation(c,angleRule(c,p));
  for(const name of ['IPE270','IPE300','IPE330']){
   const pp=structuredClone(p);pp.elements[1]!.profile=name;
   const j=build(pp,q),b=j.b!,r=relationResult(b,surfaces(b),q.constraints![0]!);
   expect(b.compErrors,name).toEqual({});expect(b.assemblyEvidence?.status,name).toBe('solved');expect(b.assemblyAngles.ang1,name).toBe(Number(name.slice(3))/10);expect(r.ok,name).toBe(true);expect(r.angle,name).toBeCloseTo(Number(name.slice(3))/10,2);
  }
  expect(validDefinition({...q,id:'angle_test',name:'test',family:'beamColumn'})).toBe(true);
  expect(recipeGraph(q).nodes.find(n=>n.id==='rule:ang1')?.deps).toContain('theta');
 });
 it('rejects invalid angle expressions, conflicting rules and exact duplicate input without rewriting original',()=>{
  const p=fixture(),c=angleChoice(),r=angleRule(c,p),q=upsertRelation(c,r);expect(c.constraints).toEqual([]);
  expect(()=>upsertRelation(q,{...r,id:'copy',expr:relationSymbol('copy','assemblyMounted')})).toThrow('זהה');
  const bad={...r,relation:{...r.relation!,angleExpr:'h'}};expect(build(p,upsertRelation(q,bad)).b!.assemblyEvidence?.status).toBe('blocked');
  const conflict={...r,id:'conflict',expr:relationSymbol('conflict','assemblyMounted'),relation:{...r.relation!,angleTarget:60,angleExpr:undefined}};
  expect(build(p,upsertRelation(q,conflict)).b!.assemblyEvidence?.status).toBe('blocked');
  expect(q.constraints![0]!.relation?.angleExpr).toBe('theta');
 });
 it('runs real draft trial without mutating source; accepts same measured rule, blocks conflicting rule',async()=>{
  const p=fixture(),m=derive(p),j=m.joints.get('B:a')!,c=flangeClosureExample(p,j),r=c.constraints!.find(r=>r.id==='cl_pair1')!,before=JSON.stringify(c),project=JSON.stringify(p);
  const successful=await testRelation(p,m,j.id,c,r);expect(successful.ok,successful.reason.join(' · ')).toBe(true);expect(successful.j?.b?.assemblyEvidence?.solve?.rank).toBe(6);
  const conflict={...r,relation:{...r.relation!,offsetExpr:'h+40'}};
  const failed=await testRelation(p,m,j.id,c,conflict);expect(failed.ok).toBe(false);expect(failed.reason.length).toBeGreaterThan(0);
  expect(JSON.stringify(c)).toBe(before);expect(JSON.stringify(p)).toBe(project);
 });
});
