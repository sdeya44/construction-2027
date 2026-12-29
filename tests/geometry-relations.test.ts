import {describe,it,expect} from 'vitest';
import {derive} from '../src/connect/engine';
import {newProject} from '../src/model/defaults';
import {TEMPLATES} from '../src/connect/templates';
import {surfaces} from '../src/connect/comps';
import {datumCatalog,relationResult,relationSymbol,measureRelation,solveTranslation,refKey} from '../src/connect/geometry-relations';
import {constraintResults} from '../src/connect/recipe';
import {validDefinition,parseLibrary} from '../src/app/library';
import {recipeGraph,deleteComponent} from '../src/app/architect';
import {dist} from '../src/core/vec';
import type {ConnChoice,GeometryConstraint,GeometryRelation} from '../src/model/types';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column' as const,profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}},{id:'B',role:'beam' as const,profile:'IPE300',a:{x:0,y:0,z:2500},b:{x:5000,y:0,z:2500}}];p.joints={'B:a':{type:'fin'}};return p};
const build=(p:ReturnType<typeof fixture>,c:ConnChoice)=>{p.joints['B:a']=c;return derive(p).joints.get('B:a')!};
function setup(){
 const p=fixture(),j=derive(p).joints.get('B:a')!,c=TEMPLATES.find(t=>t.key==='flangePlates')!.make(j.site),q=build(p,c),ds=datumCatalog(q.b!,surfaces(q.b!)),b=ds.find(d=>d.ref.key==='sec.top')!,ps=ds.filter(d=>d.ref.kind==='surface'&&d.ref.key.startsWith('P1'));
 const a=ps.find(a=>{const r:GeometryRelation={a:a.ref,b:b.ref,type:'coincident',offset:0,linearTol:.1,angleTol:.1};return measureRelation(r,a,b).ok})!;
 expect(a).toBeTruthy();expect(q.plates.length).toBe(7);expect(q.b!.bolts).toHaveLength(16);
 const rule:GeometryConstraint={id:'g1',label:'top plate contact plane',expr:relationSymbol('g1'),relation:{a:a.ref,b:b.ref,type:'coincident',offset:0,linearTol:.1,angleTol:.1,drive:'P1'}};
 return {p,c,q,rule,ds};
}
describe('Geometry relations',()=>{
 it('solves a rank-one translation, full rank, and rejects contradictions and zero DOF',()=>{
  const e=(a:number,b:number,d:number)=>({a,b,d,tol:.001,id:'t'});
  expect(solveTranslation([e(1,0,5)])).toEqual({x:5,y:0,rank:1});
  expect(solveTranslation([e(1,0,5),e(0,1,-4),e(2,1,6)])).toEqual({x:5,y:-4,rank:2});
  expect(()=>solveTranslation([e(1,0,5),e(1,0,6)])).toThrow();
  expect(()=>solveTranslation([e(0,0,1)])).toThrow();
 });
 it('resolves real geometry, restores moved top plate before bolt/weld generation, and adapts to larger profile',()=>{
  const {p,c,q,rule}=setup(),orig=q.plates.find(p=>p.key==='P1')!;
  const altered={...c,comps:c.comps!.map(q=>q.id==='P1'&&q.k==='plate'?{...q,x:'h/2+t/2+12'}:q)};
  const displaced=build(p,altered),displacedPlate=displaced.plates.find(p=>p.key==='P1')!;
  expect(dist(orig.o,displacedPlate.o)).toBeCloseTo(12);
  const fixed={...altered,constraints:[rule]},back=build(p,fixed);
  expect(dist(orig.o,back.plates.find(p=>p.key==='P1')!.o)).toBeCloseTo(0,6);
  expect(relationResult(back.b!,surfaces(back.b!),rule).ok).toBe(true);
  expect(back.b!.bolts).toHaveLength(16);
  expect(Object.keys(back.b!.compErrors)).not.toContain('constraint:g1');
  p.elements[1]!.profile='IPE330';const changed=build(p,fixed);
  expect(relationResult(changed.b!,surfaces(changed.b!),rule).ok).toBe(true);
  expect(dist(orig.o,changed.plates.find(p=>p.key==='P1')!.o)).toBeGreaterThan(10);
 });
 it('fails missing topology, contradictory drivers, non-driving failed checks, and invalid driver owner',()=>{
  const {p,c,rule}=setup();
  const check={...rule,relation:{...rule.relation!,type:'offset' as const,drive:undefined,offset:17}};
  const j=build(p,{...c,constraints:[check]});expect(j.b!.compErrors['constraint:g1']).toBeTruthy();
  const impossible={...rule,id:'g2',expr:relationSymbol('g2'),relation:{...rule.relation!,type:'offset' as const,offset:5}};
  const conflict=build(p,{...c,constraints:[rule,impossible]});expect(Object.keys(conflict.b!.compErrors).length).toBeGreaterThan(0);
  const missing={...rule,relation:{...rule.relation!,b:{kind:'surface' as const,key:'sec.nonexistent'}}};
  expect(build(p,{...c,constraints:[missing]}).b!.compErrors['constraint:g1']).toBeTruthy();
  const bogus={...rule,relation:{...rule.relation!,drive:'ghost'}};
  const wrong=build(p,{...c,constraints:[bogus]});expect(constraintResults(wrong.b!,wrong.params,{...c,constraints:[bogus]})[0]!.ok).toBe(false);
 });
 it('serializes typed refs with the library and refuses deletion of a depended-on plate',()=>{
  const {c,rule,ds}=setup(),def={...c,constraints:[rule],id:'geo',name:'Geometry',family:'beamColumn' as const};
  expect(validDefinition(def)).toBe(true);
  expect(parseLibrary(JSON.stringify({app:'construction-2027',kind:'library',items:[def]})).ok[0]?.constraints?.[0]).toEqual(rule);
  expect(validDefinition({...def,constraints:[{...rule,expr:1}]})).toBe(false);
  expect(new Set(ds.map(d=>refKey(d.ref))).size).toBe(ds.length);
  expect(recipeGraph(def).nodes.some(n=>n.id==='rule:g1')).toBe(true);
  expect(()=>deleteComponent(def,'P1')).toThrow();
 });
});
