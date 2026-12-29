import {describe,it,expect} from 'vitest';
import {discoverRule,fitPrograms,planRuleApply,ruleCount,type RuleSpec,type Sample} from '../src/app/rule-foundry';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {featureSymbol} from '../src/connect/recipe';
import {evalExpr} from '../src/core/expr';
import {canCommitBatch} from '../src/app/batch';
import type {ConnChoice,Project} from '../src/model/types';
const fixture=(choice:ConnChoice={type:'base4'}):Project=>{const p=newProject();p.elements=[{id:'c',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:4000}}];p.joints={'c:a':choice};return p;};
const s=(sec:string)=>({sec,main:''});
const width='plate.fbp.width';
const demo:RuleSpec={target:{kind:'feature',key:'bp',field:'width'},min:400,max:650,step:25,goals:[{id:'width',label:'width',left:width,relation:'>=',right:'sec.h+200',tolerance:0}],training:[s('HEB200'),s('HEB300'),s('HEB400')],validation:[s('HEB240'),s('HEB340'),s('HEB450')],reference:'auto',objective:'sum'};
describe('symbolic parametric rule discovery',()=>{
 it('fits only provided measured samples, scoring exact cells and retaining competitor constant',()=>{
  const samples:Sample[]=[200,300,400].map(h=>({scenario:s('HEB'+h),scope:{'sec.h':h},feasible:[h+200,650].map(v=>({value:v,kg:v/10}))}));
  const fit=fitPrograms(samples,demo);
  expect(fit.tested).toBeGreaterThan(10);expect(fit.best?.reference).toBe('sec.h');expect(fit.best?.coefficient).toBe(1);expect(fit.best?.offset).toBe(200);
  expect(fit.best?.values).toEqual([400,500,600]);expect(fit.best?.score).toBe(150);expect(fit.ideal).toBe(150);expect(fit.constant?.score).toBe(195);
  expect(evalExpr(fit.best!.expression,{'sec.h':350})).toBe(550);
  expect(fitPrograms(samples.map((x,i)=>i===0?{...x,feasible:[]}:x),demo).best).toBeUndefined();
 });
 it('rejects overlapping holdout, locked targets, excessive grids and absent training',()=>{
  const c:ConnChoice={type:'base4'};
  expect(()=>ruleCount(c,{...demo,validation:[demo.training[0]!]})).toThrow();
  expect(()=>ruleCount(c,{...demo,step:1})).toThrow();
  expect(()=>ruleCount(c,{...demo,training:demo.training.slice(0,2)})).toThrow();
  expect(()=>ruleCount({...c,featureDrives:[{kind:'plate',key:'bp',field:'width',drive:{expr:500,locked:true}}]},demo)).toThrow();
 });
 it('discovers actual width rule, freezes before holdout and saves checks for future use',async()=>{
  const p=fixture(),m=derive(p),before=JSON.stringify(p);
  const r=await discoverRule(p,m,'c:a',p.joints['c:a']!,demo);
  console.log('FOUND',JSON.stringify({best:r.fit?.best,constant:r.fit?.constant,ideal:r.fit?.ideal,tested:r.fit?.tested,accepted:r.fit?.accepted,samples:r.samples,replays:r.replays.map(x=>({scenario:x.scenario,phase:x.phase,predicted:x.predicted,measured:x.measured,ok:x.ok,reason:x.reason}))}));
  expect(r.complete).toBe(true);expect(r.applicable).toBe(true);expect(r.fit?.best?.reference).toBe('sec.h');expect(r.fit?.best?.coefficient).toBe(1);expect(r.fit?.best?.offset).toBe(200);
  expect(r.replays.map(x=>x.measured)).toEqual([400,500,600,450,550,650]);expect(r.guards).toHaveLength(5);expect(r.replays.every(x=>x.ok)).toBe(true);
  expect(JSON.stringify(p)).toBe(before);
  const plan=await planRuleApply(r,p,m);expect(plan.blockers).toEqual([]);expect(canCommitBatch(plan,p)).toBe(true);
  expect(plan.next.joints['c:a']?.constraints).toHaveLength(6);
  const next=derive({...plan.next,elements:plan.next.elements.map(e=>({...e,profile:'HEB500'}))}).joints.get('c:a')!;
  expect(next.problems.length||next.error).toBeTruthy();
  await expect(planRuleApply(r,{...p},m)).rejects.toThrow();
 },120000);
 it('infers hidden native template margin from final measured plate dimensions',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!;
  const spec:RuleSpec={...demo,target:{kind:'parameter',key:'m'},min:90,max:140,step:5,goals:[{id:'inv',label:'test only',left:width,relation:'>=',right:'sec.h+sec.b/2+100',tolerance:0}]};
  const r=await discoverRule(p,m,'c:a',c,spec);
  console.log('INVERSE',JSON.stringify({fit:r.fit,reason:r.reason,replays:r.replays.map(q=>({scenario:q.scenario,p:q.predicted,m:q.measured,ok:q.ok,reason:q.reason}))}));
  expect(r.applicable).toBe(true);expect(r.fit?.best?.reference).toBe('sec.b');expect(r.replays.map(q=>q.measured)).toEqual([100,125,125,110,125,125]);
  expect(r.fit!.best!.score).toBeLessThan(r.fit!.constant!.score);
  expect((await planRuleApply(r,p,m)).blockers).toEqual([]);
 },120000);
 it('failed holdout cannot cause retraining or application; same training produces same formula',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!,one=await discoverRule(p,m,'c:a',c,{...demo,validation:[s('HEB500')]}),two=await discoverRule(p,m,'c:a',c,{...demo,validation:[s('HEB240')]});
  expect(one.fit?.best?.expression).toBe(two.fit?.best?.expression);expect(one.complete).toBe(true);expect(one.applicable).toBe(false);expect(one.replays.at(-1)?.ok).toBe(false);expect(one.choice).toBeUndefined();
  expect(two.applicable).toBe(true);await expect(planRuleApply(one,p,m)).rejects.toThrow();
 },120000);
 it('infeasible training and cancellation cannot yield a usable rule',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!;
  const impossible=await discoverRule(p,m,'c:a',c,{...demo,goals:[{...demo.goals[0]!,right:'9999'}]});
  expect(impossible.complete).toBe(true);expect(impossible.fit?.best).toBeUndefined();expect(impossible.applicable).toBe(false);
  const ctrl=new AbortController(),stopped=await discoverRule(p,m,'c:a',c,demo,undefined,ctrl.signal,q=>{if(q.done===1)ctrl.abort()});
  expect(stopped.complete).toBe(false);expect(stopped.applicable).toBe(false);
 });
 it('a loaded joint with no strength result cannot use geometric rule to bypass application gate',async()=>{
  const p=fixture(),c=p.joints['c:a']!;p.loads={'c:a':{C:100,T:0,V:0,M:0,Mr:0}};const m=derive(p),r=await discoverRule(p,m,'c:a',c,demo);
  expect(r.applicable).toBe(true);const plan=await planRuleApply(r,p,m);expect(plan.blockers.length).toBeGreaterThan(0);expect(plan.next).toBe(p);
 },120000);
});
describe.skipIf(!process.env.K27_LIVE)('actual CAD formula learning',()=>{
 it('learns one CAD definition from three profiles and rebuilds a withheld size',async()=>{
  const {spawn}=await import('node:child_process'),{newIntent}=await import('../src/connect/studio'),{planUnifiedBatch}=await import('../src/app/batch');
  const cp=spawn('python3',['engine/connector/server.py','--port','0','--embedded']);
  try{
   const port=await new Promise<number>((ok,no)=>{let o='';cp.stdout!.on('data',d=>{o+=d;const m=/KAYAN-CONNECTOR (\d+)/.exec(o);if(m)ok(+m[1]!)});cp.on('exit',()=>no(Error('CAD startup')));setTimeout(()=>no(Error('CAD timeout')),60000).unref();});
   const ask:import('../src/app/batch').StudioResolver=async(req,signal)=>{const res=await fetch('http://127.0.0.1:'+port+'/api/node/k27',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});const x=await res.json() as {detail:unknown;error?:string};if(!res.ok)throw Error(x.error);return x;};
   const p=fixture(),c:ConnChoice={type:'s.lib.base-plain',studio:newIntent('s.lib.base-plain')},initial=await planUnifiedBatch(p,derive(p),['c:a'],c,ask);
   expect(initial.blockers).toEqual([]);
   const m=derive(initial.next),pl=m.joints.get('c:a')!.plates[0]!;
   const spec:RuleSpec={target:{kind:'cad',key:'tb'},min:15,max:30,step:5,goals:[{id:'tgt',label:'test only',left:featureSymbol('plate',pl.key,'t'),relation:'>=',right:'sec.h/20+10',tolerance:0}],training:[s('HEB200'),s('HEB300'),s('HEB400')],validation:[s('HEB240')],reference:'sec.h',objective:'sum'};
   const r=await discoverRule(initial.next,m,'c:a',c,spec,ask);
   console.log('CAD RULE',JSON.stringify({fit:r.fit,reason:r.reason,replays:r.replays.map(x=>({scenario:x.scenario,p:x.predicted,m:x.measured,ok:x.ok,reason:x.reason}))}));
   expect(r.applicable).toBe(true);expect(r.replays.map(x=>x.measured)).toEqual([20,25,30,25]);
   expect(r.fit?.best?.reference).toBe('sec.h');
   const plan=await planRuleApply(r,initial.next,m,ask);expect(plan.blockers).toEqual([]);
  }finally{cp.stdin!.end();cp.kill();}
 },180000);
});
