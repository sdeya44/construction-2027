import { describe,it,expect,beforeAll,afterAll } from 'vitest';
import { spawn,type ChildProcess } from 'node:child_process';
import { newProject } from '../src/model/defaults';
import { derive } from '../src/connect/engine';
import { planUnifiedBatch,canCommitBatch,type StudioResolver } from '../src/app/batch';
import { standardChoice } from '../src/app/standard';
import { newIntent } from '../src/connect/studio';
import type { ConnChoice,Project } from '../src/model/types';
import { SCENES,libScenes,intentOf } from './connector/scenes';
import { LIBRARY } from '../src/connect/studioLibrary';
import { readFileSync } from 'node:fs';
import { parseLibrary } from '../src/app/library';
function fixture(){const p=newProject();p.elements=[0,8000,16000].map((x,i)=>({id:'c'+i,role:'column' as const,profile:'HEB300',a:{x,y:0,z:0},b:{x,y:0,z:4000}}));p.joints['c2:a']={type:'baseRibs'};return {p,m:derive(p)}}
const cad=(key='s.lib.base-plain'):ConnChoice=>({type:key,studio:newIntent(key)});
describe('PRO definition and transaction',()=>{
 it('parametric source does not freeze computed defaults or adaptive tuning, snapshot explicitly freezes base parameters',()=>{
  const {p}=fixture();p.joints['c0:a']={type:'base4',params:{t:20},links:{w:{s:'$b',f:1,c:60}},locked:['t']};const j=derive(p).joints.get('c0:a')!;
  const reusable=standardChoice(j,j.choice)!,q=standardChoice(j,j.choice,true)!;
  expect(reusable.params).toEqual({t:20});expect(reusable.links).toEqual(j.choice!.links);expect(reusable.locked).toEqual(['t']);
  expect(Object.keys(q.params!).length).toBeGreaterThan(1);expect(q.links).toBeUndefined();
 });
 it('parameter defaults regenerate for different column sizes',()=>{
  const {p}=fixture();p.joints['c0:a']={type:'base4'};const j=derive(p).joints.get('c0:a')!,std=standardChoice(j)!;
  const q:Project={...p,elements:p.elements.map(e=>e.id==='c1'?{...e,profile:'HEB400'}:e),joints:{...p.joints,'c1:a':std}};const k=derive(q).joints.get('c1:a')!;
  expect(k.params).not.toEqual(j.params);expect(k.type?.key).toBe('base4');
 });
 it('wrong family, unavailable CAD, incomplete definition and stale model all fail closed',async()=>{
  const {p,m}=fixture();for(const [base,ids,c]of [[p,['c0:a'],cad()], [p,['c0:a'],{type:'s.base'}],[p,['c0:a'],cad('s.fin')],[{...p},['c0:a'],cad()]] as const){
   const r=await planUnifiedBatch(base,m,[...ids],c);expect(r.blockers.length).toBeGreaterThan(0);expect(r.next).toBe(base);expect(canCommitBatch(r,base)).toBe(false);
  }
 });
 it('malformed reply and cancellation do not change project',async()=>{
  const {p,m}=fixture(),before=JSON.stringify(p);let calls=0;
  const r=await planUnifiedBatch(p,m,['c0:a'],cad(),async()=>{calls++;return {detail:{bad:true}}});expect(calls).toBe(1);expect(r.next).toBe(p);expect(r.blockers.length).toBeGreaterThan(0);
  const ac=new AbortController();ac.abort();const c=await planUnifiedBatch(p,m,['c0:a'],cad(),async()=>{throw new Error('not reached')},ac.signal);expect(c.next).toBe(p);expect(JSON.stringify(p)).toBe(before);
 });
 it('library rejects invalid family, malformed constraints and duplicate definitions',()=>{const base={id:'x',name:'A',family:'base',type:'base4'};const r=parseLibrary(JSON.stringify({app:'construction-2027',kind:'library',version:1,items:[base,base,{...base,id:'bad',family:'brace'},{...base,id:'bad2',links:{w:{s:'$b',f:'bad',c:0}}},{...base,id:'bad3',type:'s.base'}]}));expect(r.ok).toEqual([base]);expect(r.bad).toBe(4)});
 it('native plan commits only to original snapshot',async()=>{
  const {p,m}=fixture();const r=await planUnifiedBatch(p,m,['c0:a','c1:a'],{type:'base4'});expect(r.blockers).toEqual([]);expect(canCommitBatch(r,p)).toBe(true);expect(canCommitBatch(r,{...p})).toBe(false);
 });
});
describe.skipIf(!process.env.K27_LIVE)('real CAD unified adapter',()=>{
 let child:ChildProcess, port=0;
 beforeAll(async()=>{child=spawn('python3',['engine/connector/server.py','--port','0','--embedded'],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});port=await new Promise<number>((ok,no)=>{let s='';child.stdout!.on('data',b=>{s+=b;const m=/KAYAN-CONNECTOR (\d+)/.exec(s);if(m)ok(Number(m[1]))});child.on('exit',()=>no(Error('CAD startup failed')))});},60000);
 afterAll(()=>{child?.stdin!.end()});
 const solver:StudioResolver=async(req,signal)=>{const r=await fetch('http://127.0.0.1:'+port+'/api/node/k27',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});const x=await r.json() as {detail:unknown,error?:string};if(!r.ok)throw Error(x.error);return x};
 it('two same signature targets use one actual CAD call, leave third override, and preserve the original snapshot',async()=>{
  const {p,m}=fixture(),before=JSON.stringify(p);let calls=0;const result=await planUnifiedBatch(p,m,['c0:a','c1:a'],cad(),async(req,signal)=>{calls++;return solver(req,signal)});
  expect(result.blockers).toEqual([]);expect(calls).toBe(1);expect(result.rows.every(r=>r.parts!>0)).toBe(true);expect(result.next.joints['c2:a']).toEqual(p.joints['c2:a']);expect(JSON.stringify(p)).toBe(before);expect(canCommitBatch(result,p)).toBe(true);
  const actual=derive(result.next);expect(actual.joints.get('c1:a')?.type?.key).toBe('s.lib.base-plain');expect(actual.joints.get('c1:a')?.problems).toEqual([]);
 },120000);
 it('rejected response from real CAD leaves no changed data',async()=>{
  const {p,m}=fixture();const r=await planUnifiedBatch(p,m,['c0:a'],cad(),async(req,signal)=>{const x=await solver(req,signal);return {detail:{...x.detail as object,id:'wrong-joint'}}});
  expect(r.next).toBe(p);expect(r.blockers.join(' ')).toContain('אינה תואמת');
 },120000);
 it('different sections require separate signatures and a failure of the second job aborts the whole transaction',async()=>{
  const {p}=fixture();p.elements=p.elements.map(e=>e.id==='c1'?{...e,profile:'HEB400'}:e);const m=derive(p);let calls=0;
  const r=await planUnifiedBatch(p,m,['c0:a','c1:a'],cad(),async(req,signal)=>{calls++;return solver(req,signal)});expect(r.blockers).toEqual([]);expect(calls).toBe(2);expect(Object.keys(r.next.details??{}).length).toBe(2);
  calls=0;const failed=await planUnifiedBatch(p,m,['c0:a','c1:a'],cad(),async(req,signal)=>{if(++calls===2)throw Error('simulated CAD failure');return solver(req,signal)});expect(failed.next).toBe(p);expect(failed.blockers.length).toBeGreaterThan(0);
 },120000);
 it('real CAD tests applied manual loads and rejects failed or blocked resistance results',async()=>{
  const scene=SCENES.fin!, p={...scene.p,joints:{},loads:{[scene.id]:scene.loads}},m=derive(p);const good=await planUnifiedBatch(p,m,[scene.id],cad('s.fin'),solver);expect(good.blockers).toEqual([]);expect(good.rows[0]?.cases).toBe(1);expect(good.rows[0]?.strength).toBe('partial');
  for(const V of [2500,1000000]){const bad={...p,loads:{[scene.id]:{...scene.loads,V}}};const r=await planUnifiedBatch(bad,derive(bad),[scene.id],cad('s.fin'),solver);expect(r.next).toBe(bad);expect(r.blockers.length).toBeGreaterThan(0)}
 },120000);
 it('portable user recipe regenerates without an external personal library ID',async()=>{
   const {p,m}=fixture(),q=JSON.parse(readFileSync('engine/connector/library/connectors/base-plain.json','utf8'));
   const c:ConnChoice={type:'s.lib.base-plain',studio:{family:'lib:base-plain',model:q.model}};
   const r=await planUnifiedBatch(p,m,['c0:a'],c,solver);expect(r.blockers).toEqual([]);expect(r.next.joints['c0:a']?.studio?.model).toBeTruthy();
 },120000);
 for(const [name,scene]of Object.entries(SCENES))it('core CAD '+name+' regenerates on actual project',async()=>{
   const p={...scene.p,joints:{},loads:{}};const m=derive(p);const r=await planUnifiedBatch(p,m,[scene.id],{type:scene.type,studio:intentOf(name)},solver);
   expect(r.blockers).toEqual([]);expect(r.next.joints[scene.id]?.type).toBe(scene.type);
 },120000);
 const tests=LIBRARY.map(x=>x[0]);
 for(const id of tests)it('catalog '+id+' regenerates from actual model',async()=>{
  const scene=libScenes(id)[0]!,type='s.lib.'+id, p={...scene.p,joints:{},loads:{}};const m=derive(p);const r=await planUnifiedBatch(p,m,[scene.id],cad(type),solver);
  expect(r.blockers).toEqual([]);expect(r.next.joints[scene.id]?.type).toBe(type);
 },120000);
});
