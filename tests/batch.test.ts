import { describe,it,expect } from 'vitest';
import { newProject } from '../src/model/defaults';
import { derive } from '../src/connect/engine';
import { planBatch,groupKey } from '../src/app/batch';
import { catalog } from '../src/app/catalogSnapshot';
import { STUDIO_TYPES } from '../src/connect/studio';

function fixture(){
 const p=newProject();
 p.elements=[0,8000,16000].map((x,i)=>({id:'c'+i,role:'column' as const,profile:'HEB300',a:{x,y:0,z:0},b:{x,y:0,z:4000}}));
 return {p,m:derive(p)};
}
describe('PRO connection center',()=>{
 it('catalog includes 133 actual details and 50 model-enabled routes',()=>{
  expect(catalog.items.length).toBe(133);
  expect(new Set(catalog.items.map(x=>x.id)).size).toBe(133);
  expect(catalog.items.filter(x=>STUDIO_TYPES.some(t=>t.key==='s.lib.'+x.id)).length).toBe(50);
  expect(catalog.items.every(x=>'image' in x && x.image?.startsWith('data:image/webp;base64,'))).toBe(true);
 });
 it('planning is atomic and preserves unselected existing overrides',()=>{
  const {p}=fixture();p.joints['c2:a']={type:'baseRibs'};
  const m=derive(p), original=JSON.stringify(p);
  expect(groupKey(m.joints.get('c0:a')!)).toBe(groupKey(m.joints.get('c1:a')!));
  const plan=planBatch(p,m,['c0:a','c1:a'],{type:'base4',label:'STD A'});
  expect(plan.blockers).toEqual([]);expect(plan.next).not.toBe(p);
  expect(plan.next.joints['c0:a']?.label).toBe('STD A');
  expect(plan.next.joints['c1:a']?.type).toBe('base4');
  expect(plan.next.joints['c2:a']).toEqual(p.joints['c2:a']);
  expect(JSON.stringify(p)).toBe(original);
 });
 it('blocks incompatible type, missing site and stale model',()=>{
  const {p,m}=fixture();
  for(const r of [planBatch(p,m,['c0:a'],{type:'fin'}),planBatch(p,m,['missing'],{type:'base4'}),planBatch({...p},m,['c0:a'],{type:'base4'}),planBatch(p,m,['c0:a'],{type:'s.base'}),planBatch(p,m,[],{type:'base4'})]){
   expect(r.blockers.length).toBeGreaterThan(0);expect(r.next).toBe(r.base);
  }
 });
 it('rejects invalid dimensions with no partial application',()=>{
  const {p,m}=fixture();
  const r=planBatch(p,m,['c0:a','c1:a'],{type:'base4',params:{t:-1}});
  expect(r.blockers.length).toBeGreaterThan(0);expect(r.next).toBe(p);
 });
});
