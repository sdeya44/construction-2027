import {describe,it,expect} from 'vitest';
import {emptyCuration,changeCuration,isArchived,isFavorite,allowedForAutomatic,blockedTypes,parseCuration} from '../src/app/catalog-curation';
import {adoptAutoPolicy,excludedAt} from '../src/model/auto-connection-policy';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {connectionCatalog} from '../src/app/connection-catalog';
import {proposals,currentDraft,type PortfolioSpec} from '../src/app/architect';
import {parseProject} from '../src/app/files';
import {preferred} from '../src/connect/registry';
import type {LibraryItem} from '../src/model/types';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}},{id:'B',role:'beam',profile:'IPE300',a:{x:0,y:0,z:2500},b:{x:5000,y:0,z:2500}}];return p};
const addBeam=(p:ReturnType<typeof fixture>)=>({...p,elements:[...p.elements,{id:'B2',role:'beam' as const,profile:'IPE300',a:{x:0,y:0,z:4000},b:{x:5000,y:0,z:4000}}]});
const spec:PortfolioSpec={native:true,recipes:true,library:true,cad:true,generated:false,goals:[],scenarios:[],axes:[]};
describe('library curation and safe automatic type exclusion',()=>{
 it('uses independent favorite, archive and automatic-exclusion state',()=>{
  let p=changeCuration(emptyCuration(),'type:fin','favorite');
  p=changeCuration(p,'type:fin','automatic');expect(isFavorite(p,'type:fin')).toBe(true);expect(allowedForAutomatic(p,'type:fin')).toBe(false);
  p=changeCuration(p,'type:fin','archive');expect(isArchived(p,'type:fin')).toBe(true);
  p=changeCuration(p,'type:fin','restore');expect(isArchived(p,'type:fin')).toBe(false);expect(allowedForAutomatic(p,'type:fin')).toBe(false);
  p=changeCuration(p,'type:fin','automatic');expect(allowedForAutomatic(p,'type:fin')).toBe(true);
  expect(isFavorite(p,'type:fin')).toBe(true);expect(parseCuration(JSON.parse(JSON.stringify(p)))).toEqual(p);
 });
 it('preserves all existing geometry and only excludes the type from new sites; round trip keeps policy',()=>{
  const p=fixture(),m=derive(p),id='B:a',t=m.joints.get(id)!.type!.key,blocked=[t];
  const q=adoptAutoPolicy(p,m.sites.keys(),blocked);expect(q.joints).toBe(p.joints);expect(q.elements).toBe(p.elements);
  expect(excludedAt(q,id)).toEqual([]);expect(excludedAt(q,'B2:a')).toEqual(blocked);
  const a=derive(q),prior=m.joints.get(id)!;expect(a.joints.get(id)!.type!.key).toBe(t);expect(a.joints.get(id)!.params).toEqual(prior.params);expect(a.joints.get(id)!.plates).toEqual(prior.plates);
  const next=addBeam(q),r=derive(next);expect(r.joints.get(id)!.type!.key).toBe(t);expect(r.joints.get('B2:a')!.type?.key).not.toBe(t);
  expect(parseProject(JSON.stringify(next)).autoConnectionPolicy).toEqual(next.autoConnectionPolicy);
  const restored=adoptAutoPolicy(next,r.sites.keys(),[]);
  expect(derive(restored).joints.get('B2:a')!.type?.key).toBe(r.joints.get('B2:a')!.type?.key);
 });
 it('does not silently choose an excluded type when every preferred type is disabled; explicit choice still works',()=>{
  const p=fixture(),j=derive(p).joints.get('B:a')!,blocked=preferred(j.site),q=adoptAutoPolicy(p,[],blocked);
  expect(derive(q).joints.get(j.id)!.type).toBeNull();
  expect(derive(q).joints.get(j.id)!.error).toContain('מדיניות הספרייה');
  const manual={...q,joints:{[j.id]:{type:j.type!.key}}};
  expect(derive(manual).joints.get(j.id)!.type?.key).toBe(j.type!.key);
 });
 it('archives all catalog sources without deleting registry and removes archived and excluded company entries from proposals',()=>{
  const p=fixture(),m=derive(p),j=m.joints.get('B:a')!,company:LibraryItem[]=[{id:'a',name:'Allowed A',family:'beamColumn',type:'fin',params:{gap:14}},{id:'b',name:'Blocked B',family:'beamColumn',type:'fin',params:{gap:17}}];
  const entries=connectionCatalog(company),recipe=entries.find(e=>e.source==='recipe'&&!e.reasonAt(j.site))!,native=entries.find(e=>e.source==='builtin'&&e.key==='type:fin')!;
  let cur=changeCuration(emptyCuration(),native.key,'archive');
  cur=changeCuration(cur,recipe.key,'archive');cur=changeCuration(cur,'lib:b','automatic');const cad=entries.find(e=>e.source==='cad')!;cur=changeCuration(cur,cad.key,'archive');
  const baseline=proposals(j,currentDraft(j),company,spec,emptyCuration()),after=proposals(j,currentDraft(j),company,spec,cur);
  expect(baseline.some(x=>x.label==='Blocked B')).toBe(true);expect(after.some(x=>x.label==='Blocked B')).toBe(false);
  expect(after.some(x=>x.label==='Allowed A')).toBe(true);expect(after.some(x=>x.label===recipe.name)).toBe(false);expect(after[0]!.source).toBe('draft');
  expect(connectionCatalog(company).map(e=>e.key)).toEqual(entries.map(e=>e.key));expect(blockedTypes(cur)).toContain('fin');
 });
});
