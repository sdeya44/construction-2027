import {describe,it,expect} from 'vitest';
import {connectionCatalog,mergeCompany,matchesCatalog} from '../src/app/connection-catalog';
import {catalog} from '../src/app/catalogSnapshot';
import {CONN_TYPES} from '../src/connect/registry';
import {TEMPLATES} from '../src/connect/templates';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {draftResult} from '../src/app/connection-session';
import {planBatch} from '../src/app/batch';
import type {LibraryItem} from '../src/model/types';
describe('unified connection workspace',()=>{
 it('indexes all existing entries once without pretending unmapped CAD is applicable',()=>{
  const c=connectionCatalog([]);
  expect(new Set(c.map(e=>e.key)).size).toBe(c.length);
  expect(c.filter(e=>e.cadId).map(e=>e.cadId).sort()).toEqual(catalog.items.map(x=>x.id).sort());
  for(const t of CONN_TYPES.filter(t=>t.key!=='custom'))expect(c.some(e=>e.key==='type:'+t.key)).toBe(true);
  for(const t of TEMPLATES)expect(c.some(e=>e.key==='tpl:'+t.key)).toBe(true);
  expect(c.filter(e=>matchesCatalog(e,'','cad')).length).toBeGreaterThanOrEqual(catalog.items.length);
 });
 it('merges matching company IDs and evaluates real joint compatibility',()=>{
  const a:LibraryItem={id:'id',name:'Test company',family:'beamColumn',type:'fin'},b={...a,name:'shared'};
  const c=connectionCatalog(mergeCompany([a],[b]));
  expect(c.filter(e=>e.key==='lib:id')).toHaveLength(1);
  const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}},{id:'B',role:'beam',profile:'IPE300',a:{x:0,y:0,z:2500},b:{x:5000,y:0,z:2500}}];
  const m=derive(p),j=m.joints.get('B:a')!,e=c.find(e=>e.key==='lib:id')!;
  expect(e.choiceAt(j.site)?.type).toBe('fin');expect(e.name).toBe('Test company');
  const standalone=c.find(e=>e.key.startsWith('cad:'))!;
  expect(standalone.choiceAt(j.site)).toBeNull(); expect(standalone.reasonAt(j.site)).not.toBeNull();
 });
 it('only accepts one exact validated row into a private draft',()=>{
  const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}},{id:'B',role:'beam',profile:'IPE300',a:{x:0,y:0,z:2500},b:{x:5000,y:0,z:2500}}];
  const m=derive(p),before=JSON.stringify(p),plan=planBatch(p,m,['B:a'],{type:'fin'});
  expect(draftResult(plan,p,'B:a').type).toBe('fin');expect(JSON.stringify(p)).toBe(before);
  expect(()=>draftResult(plan,{...p},'B:a')).toThrow();
  expect(()=>draftResult(plan,p,'B:b')).toThrow();
  expect(()=>draftResult({...plan,blockers:['failed']},p,'B:a')).toThrow();
 });
});
