import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {v3,dist} from '../src/core/vec';
import {flangeClosureExample} from '../src/app/assembly-demo';
import {recipeGraph} from '../src/app/architect';
import {relationResult,relationSymbol} from '../src/connect/geometry-relations';
import {surfaces} from '../src/connect/comps';
import {validDefinition} from '../src/app/library';
import type {ConnChoice} from '../src/model/types';
import {writeFileSync} from 'node:fs';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column' as const,profile:'HEB300',a:v3(0,0,0),b:v3(0,0,5000)},{id:'B',role:'beam' as const,profile:'IPE300',a:v3(0,0,2500),b:v3(4500,0,2500)}];p.joints={'B:a':{type:'fin'}};return p};
const build=(p:ReturnType<typeof fixture>,c:ConnChoice)=>derive({...p,joints:{...p.joints,'B:a':c}},true);
describe('Common assembly pose closure',()=>{
 it('solves two mutually dependent actual welded plates and all six live constraints',()=>{
  const p=fixture(),c=flangeClosureExample(p,derive(p).joints.get('B:a')!),m=build(p,c),j=m.joints.get('B:a')!,e=j.b!.assemblyEvidence;
  console.log('EVIDENCE',JSON.stringify(e),j.problems,m.issues.filter(x=>x.severity==='error'));
  expect(j.b!.compErrors).toEqual({});expect(e?.status).toBe('solved');expect(e?.solve?.dof).toBe(6);expect(e?.solve?.rank).toBe(6);
  expect(e?.bodies.every(b=>b.shift>10&&b.angle>5)).toBe(true);
  expect(c.constraints!.every(r=>relationResult(j.b!,surfaces(j.b!),r).ok)).toBe(true);
  expect(j.b!.bolts.length).toBe(16);expect(j.b!.plates.length).toBe(7);expect(recipeGraph(c,j).cycles).toEqual([]);
  expect(m.issues.filter(x=>x.severity==='error')).toEqual([]);
  expect(validDefinition({...c,id:'example',name:'global assembly',family:'beamColumn'})).toBe(true);
  if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/assembly-pro.k27',JSON.stringify({...p,meta:{...p.meta,name:'KAYAN 4.0 | הרכבה משותפת'},joints:{...p.joints,'B:a':c}},null,2));
  if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/assembly-pro-start.k27',JSON.stringify({...p,meta:{...p.meta,name:'KAYAN 4.0 | התחלת עבודה'}},null,2));
 });
 it('recalculates offsets from h after profile revision, not seed positions or literal distances',()=>{
  const p=fixture(),c=flangeClosureExample(p,derive(p).joints.get('B:a')!),a=build(p,c).joints.get('B:a')!,q=structuredClone(p);q.elements[1]!.profile='IPE330';
  const b=build(q,c).joints.get('B:a')!;expect(b.b!.compErrors).toEqual({});expect(b.b!.assemblyEvidence?.status).toBe('solved');
  expect(Math.abs(b.b!.assemblyOffsets.cl_pair1!)).toBe(330);expect(dist(a.plates.find(x=>x.key==='P1')!.o,b.plates.find(x=>x.key==='P1')!.o)).toBeGreaterThan(10);
  // Swap order: the source on the later plate still resolves.
  const rev={...c,comps:[c.comps![1]!,c.comps![0]!,...c.comps!.slice(2)]},r=build(p,rev).joints.get('B:a')!;
  expect(r.b!.compErrors).toEqual({});expect(r.b!.assemblyEvidence?.status).toBe('solved');
  expect(dist(r.plates.find(x=>x.key==='P1')!.o,a.plates.find(x=>x.key==='P1')!.o)).toBeLessThan(.001);
 });
 it('blocks contradictory, missing references and mixed modes without changing authored inputs',()=>{
  const p=fixture(),c=flangeClosureExample(p,derive(p).joints.get('B:a')!),bad=structuredClone(c);bad.constraints!.find(r=>r.id==='cl_pair1')!.relation!.offsetExpr='h+40';
  const j=build(p,bad).joints.get('B:a')!;expect(j.b!.assemblyEvidence?.status).toBe('blocked');expect(j.b!.compErrors.assembly).toBeTruthy();expect(j.problems.length).toBeGreaterThan(0);expect(bad.constraints![2]!.relation!.offsetExpr).toBe('h+40');
  const absent={...c,comps:c.comps!.filter(q=>q.id!=='P2')},a=build(p,absent).joints.get('B:a')!;expect(a.b!.assemblyEvidence?.status).toBe('blocked');
  const mix=structuredClone(c);mix.constraints![2]!.relation!.motion='mounted';expect(build(p,mix).joints.get('B:a')!.b!.assemblyEvidence?.status).toBe('blocked');
 });
 it('reports underdetermined assembly as local rank, with fixed base and untouched contour',()=>{
  const p=fixture(),c=flangeClosureExample(p,derive(p).joints.get('B:a')!),q={...c,constraints:[c.constraints![0]!]},r=build(p,q).joints.get('B:a')!;
  expect(r.b!.assemblyEvidence?.status).toBe('solved');expect(r.b!.assemblyEvidence!.solve!.free).toBeGreaterThan(0);
 });
 it('rebuilds the same measured flange relationships on three beam depths',()=>{
  const p=fixture(),c=flangeClosureExample(p,derive(p).joints.get('B:a')!);
  for(const profile of ['IPE270','IPE300','IPE330']){
   const q=structuredClone(p);q.elements[1]!.profile=profile;
   const j=build(q,c).joints.get('B:a')!;
   expect(j.b!.compErrors,profile).toEqual({});expect(j.b!.assemblyEvidence?.solve?.rank,profile).toBe(6);
   expect(c.constraints!.every(r=>relationResult(j.b!,surfaces(j.b!),r).ok),profile).toBe(true);
   expect(Math.abs(j.b!.assemblyOffsets.cl_pair1!),profile).toBe(Number(profile.slice(3)));
  }
 });
 it('solves two unwelded free plates in a common twelve-DOF system and discloses remaining freedom',()=>{
  const p=fixture(),c=flangeClosureExample(p,derive(p).joints.get('B:a')!);
  const q:ConnChoice={...c,comps:c.comps!.map(x=>x.k==='plate'&&['P1','P2'].includes(x.id)?{...x,a:0}:x),
   constraints:c.constraints!.map(x=>({...x,expr:relationSymbol(x.id,'assemblyFree'),relation:{...x.relation!,motion:'assemblyFree'}}))};
  const b=build(p,q).joints.get('B:a')!.b!;
  expect(b.assemblyEvidence?.status).toBe('solved');expect(b.assemblyEvidence?.solve?.dof).toBe(12);
  expect(b.assemblyEvidence?.solve?.free).toBeGreaterThan(0);expect(q.constraints!.every(r=>relationResult(b,surfaces(b),r).ok)).toBe(true);
 });

});
