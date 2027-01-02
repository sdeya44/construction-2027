import {describe,it,expect} from 'vitest';
import {discoverCoupled,fitCoupled,planCoupledApply,coupledCount,type CoupledSpec,type VectorSample} from '../src/app/coupled-foundry';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {canCommitBatch} from '../src/app/batch';
import type {ConnChoice,Project} from '../src/model/types';
const fixture=(choice:ConnChoice={type:'base4'}):Project=>{const p=newProject();p.elements=[{id:'c',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:4000}}];p.joints={'c:a':choice};return p;};
const s=(sec:string)=>({sec,main:''});
const width='plate.fbp.width',height='plate.fbp.height';
const demo:CoupledSpec={axes:[{target:{kind:'feature',key:'bp',field:'width'},min:400,max:650,step:50,reference:'auto'},{target:{kind:'feature',key:'bp',field:'height'},min:300,max:500,step:50,reference:'auto'}],goals:[{id:'w',label:'test width',left:width,relation:'>=',right:'sec.h+200',tolerance:0},{id:'h',label:'test height',left:height,relation:'>=',right:'sec.b+100',tolerance:0},{id:'a',label:'coupled test',left:width+'*'+height,relation:'>=',right:'(sec.h+200)*(sec.b+150)',tolerance:0}],training:[s('HEB300'),s('HEB200'),s('HEB400')],validation:[s('HEB240'),s('HEB340'),s('HEB450')],objective:'sum'};
describe('coupled symbolic fit',()=>{
 it('refuses an impossible mix of individually optimal projections and finds joint feasible vectors',()=>{
  const samples:VectorSample[]=[200,300,400].map((h,i)=>({scenario:s('HEB'+h),scope:{'sec.h':h},cells:[{values:[400,450],kg:10+i,row:1},{values:[450,400],kg:10+i,row:2}]}));
  // For either coordinate, its smallest value exists but the joint pair does not.
  const f=fitCoupled(samples,demo);
  expect(f.complete&&f.best).toBeTruthy();expect(f.independentConflicts).toBe(3);expect(f.minCoordinateConflicts).toBe(3);expect(f.best?.score).toBe(33);
  expect(f.best!.values.every((v,i)=>samples[i]!.cells.some(c=>JSON.stringify(c.values)===JSON.stringify(v)))).toBe(true);
  expect(fitCoupled(samples,demo,0).complete).toBe(false);
  expect(fitCoupled(samples,demo,0).best).toBeUndefined();
 });
 it('finds two coupled laws from actual models and tests held out profiles',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!,before=JSON.stringify(p);
  const r=await discoverCoupled(p,m,'c:a',c,demo);
  console.log('COUPLED',JSON.stringify({fit:r.fit,reason:r.reason,replays:r.replays.map(q=>({scenario:q.scenario,p:q.predicted,m:q.measured,ok:q.ok,reason:q.reason}))}));
  expect(r.applicable).toBe(true);expect(r.done).toBe(96);
  expect(r.replays.every(q=>q.ok)).toBe(true);
  expect(r.fit!.best!.score).toBeLessThan(r.fit!.constant!.score);
  expect(r.fit!.minCoordinateConflicts).toBeGreaterThan(0);expect(r.fit!.best!.laws).toHaveLength(2);expect(r.guards).toHaveLength(10);expect(JSON.stringify(p)).toBe(before);
  const plan=await planCoupledApply(r,p,m);expect(plan.blockers).toEqual([]);expect(canCommitBatch(plan,p)).toBe(true);
  expect(plan.next.joints['c:a']?.constraints).toHaveLength(13);expect(plan.next.joints['c:a']?.featureDrives).toHaveLength(2);
  await expect(planCoupledApply(r,{...p},m)).rejects.toThrow();
 },120000);
 it('blocks held-out failures with frozen joint law, cancellation and locks',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!;
  const good=await discoverCoupled(p,m,'c:a',c,demo),bad=await discoverCoupled(p,m,'c:a',c,{...demo,validation:[s('HEB500')]});
  expect(good.applicable).toBe(true);expect(bad.fit?.best?.laws.map(q=>q.expression)).toEqual(good.fit?.best?.laws.map(q=>q.expression));
  expect(bad.applicable).toBe(false);expect(bad.choice).toBeUndefined();await expect(planCoupledApply(bad,p,m)).rejects.toThrow();
  expect(()=>coupledCount({...c,featureDrives:[{kind:'plate',key:'bp',field:'width',drive:{expr:500,locked:true}}]},demo)).toThrow();
  const ctrl=new AbortController(),aborted=await discoverCoupled(p,m,'c:a',c,demo,undefined,ctrl.signal,q=>{if(q.done===1)ctrl.abort()});
  expect(aborted.complete).toBe(false);expect(aborted.applicable).toBe(false);
 },120000);
 it('synthesizes three simultaneous targets, including template thickness',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!;
  const spec:CoupledSpec={...demo,axes:[{...demo.axes[0]!,min:450,max:650,step:100},{...demo.axes[1]!,min:350,max:450,step:100},{target:{kind:'parameter',key:'t'},min:20,max:30,step:5,reference:'auto'}],validation:[s('HEB240')],goals:[...demo.goals,{id:'th',label:'thickness test only',left:'plate.fbp.t',relation:'>=',right:'sec.h/20+10',tolerance:0}]};
  const r=await discoverCoupled(p,m,'c:a',c,spec);
  console.log('THREE',JSON.stringify({fit:r.fit,reason:r.reason,replays:r.replays.map(q=>({scenario:q.scenario,p:q.predicted,m:q.measured,ok:q.ok,reason:q.reason}))}));
  expect(r.applicable).toBe(true);expect(r.fit!.best!.laws).toHaveLength(3);expect(r.replays.every(q=>q.measured?.length===3&&q.ok)).toBe(true);expect((await planCoupledApply(r,p,m)).blockers).toEqual([]);
 },120000);
 it('retains full model load gate',async()=>{
  const p=fixture(),c=p.joints['c:a']!;p.loads={'c:a':{C:100,T:0,V:0,M:0,Mr:0}};const m=derive(p),r=await discoverCoupled(p,m,'c:a',c,demo);
  expect(r.applicable).toBe(true);const plan=await planCoupledApply(r,p,m);expect(plan.blockers.length).toBeGreaterThan(0);expect(plan.next).toBe(p);
 },120000);
});

describe.skipIf(!process.env.K27_LIVE)('real CAD coupled synthesis',()=>{
 it('discovers two CAD parameters and rebuilds withheld profile through OCP',async()=>{
  const {spawn}=await import('node:child_process'),{newIntent}=await import('../src/connect/studio'),{planUnifiedBatch}=await import('../src/app/batch'),{featureSymbol}=await import('../src/connect/recipe');
  const cp=spawn('python3',['engine/connector/server.py','--port','0','--embedded']);
  try{
   const port=await new Promise<number>((ok,no)=>{let o='';cp.stdout!.on('data',d=>{o+=d;const m=/KAYAN-CONNECTOR (\d+)/.exec(o);if(m)ok(+m[1]!)});cp.on('exit',()=>no(Error('CAD startup')));setTimeout(()=>no(Error('CAD timeout')),60000).unref();});
   const ask:import('../src/app/batch').StudioResolver=async(req,signal)=>{const res=await fetch('http://127.0.0.1:'+port+'/api/node/k27',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});const x=await res.json() as {detail:unknown;error?:string};if(!res.ok)throw Error(x.error);return x;};
   const p=fixture(),c:ConnChoice={type:'s.lib.base-plain',studio:newIntent('s.lib.base-plain')},initial=await planUnifiedBatch(p,derive(p),['c:a'],c,ask);expect(initial.blockers).toEqual([]);
   const m=derive(initial.next),pl=m.joints.get('c:a')!.plates[0]!;
   const spec:CoupledSpec={axes:[{target:{kind:'cad',key:'tb'},min:20,max:30,step:5,reference:'sec.h'},{target:{kind:'cad',key:'e2'},min:45,max:65,step:10,reference:'sec.b'}],goals:[{id:'thick',label:'test only',left:featureSymbol('plate',pl.key,'t'),relation:'>=',right:'sec.h/20+10',tolerance:0},{id:'edge',label:'test only',left:'p.e2',relation:'>=',right:'sec.b/10+25',tolerance:0},{id:'couple',label:'test only',left:featureSymbol('plate',pl.key,'t')+'*p.e2',relation:'>=',right:'(sec.h/20+10)*(sec.b/10+25)',tolerance:0}],training:[s('HEB200'),s('HEB300'),s('HEB400')],validation:[s('HEB240')],objective:'sum'};
   const r=await discoverCoupled(initial.next,m,'c:a',c,spec,ask);
   console.log('CAD COUPLED',JSON.stringify({fit:r.fit,reason:r.reason,replays:r.replays.map(q=>({scenario:q.scenario,p:q.predicted,m:q.measured,ok:q.ok,reason:q.reason}))}));
   expect(r.applicable).toBe(true);expect(r.replays.map(q=>q.measured)).toEqual([[20,45],[25,55],[30,55],[25,55]]);
   expect((await planCoupledApply(r,initial.next,m,ask)).blockers).toEqual([]);
  }finally{cp.stdin!.end();cp.kill();}
 },180000);
});
