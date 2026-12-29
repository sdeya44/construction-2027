import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {featureSymbol} from '../src/connect/recipe';
import {measurePlate} from '../src/connect/plate-metrics';
import {searchCount,searchConnections,planSynthesisApply,defineCandidate,evaluateGoal,grid,goalRule,type SearchSpec,type Goal} from '../src/app/synthesis';
import {canCommitBatch} from '../src/app/batch';
import type {ConnChoice,Project} from '../src/model/types';
function fixture(c:ConnChoice={type:'base4'}):Project{const p=newProject();p.elements=[{id:'c',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:4000}}];p.joints={'c:a':c};return p}
const goal=(id:string,metric:string,relation:Goal['relation'],right:string):Goal=>({id,label:id,left:featureSymbol('plate','bp',metric),relation,right,tolerance:0});
const demo:SearchSpec={adjustments:[{target:{kind:'parameter',key:'m'},pattern:'?',min:60,max:100,step:20},{target:{kind:'parameter',key:'g'},pattern:'r5(sec.b*0.75+?)',min:-20,max:20,step:20}],scenarios:[{sec:'HEB300',main:''},{sec:'HEB400',main:''}],goals:[goal('width','width','>=','sec.h+160'),goal('edge','edgeMin','>=','50'),goal('pitch','pitchMin','>=','sec.b*0.75')],objective:'sum'};
describe('inverse geometry search',()=>{
 it('independently measures signed centre distances, round-hole clearance, pitch and gross plate mass',()=>{
  const p={contour:[[0,0],[100,0],[100,100],[0,100]] as [number,number][],holes:[{x:20,y:50,d:10},{x:70,y:50,d:12}],t:10};
  expect(measurePlate(p)).toMatchObject({grossArea:10000,edgeMin:20,clearMin:15,pitchMin:50});expect(measurePlate(p).grossKg).toBeCloseTo(0.785,10);
  expect(measurePlate({...p,holes:[{x:-5,y:50,d:10}]}).edgeMin).toBe(-5);
  expect(measurePlate({...p,holes:[]}).edgeMin).toBeUndefined();
 });
 it('rejects invalid grid, duplicate targets, locked dims and unbounded search',()=>{
  expect(()=>grid({...demo.adjustments[0]!,step:0})).toThrow();
  expect(()=>searchCount({type:'base4'},{...demo,adjustments:[demo.adjustments[0]!,demo.adjustments[0]!]})).toThrow();
  expect(()=>searchCount({type:'base4',locked:['m']},demo)).toThrow();
  expect(()=>searchCount({type:'base4'},{...demo,adjustments:[{...demo.adjustments[0]!,max:200,step:1},demo.adjustments[1]!]})).toThrow();
  expect(()=>searchCount({type:'base4'},{...demo,adjustments:[{...demo.adjustments[0]!,pattern:'100'}]})).toThrow();
  expect(()=>searchCount({type:'base4'},{...demo,goals:[{...demo.goals[0]!,left:'1>0'}]})).toThrow();
  expect(()=>defineCandidate({type:'base4',drives:{m:{expr:50,locked:true}}},demo.adjustments,[60,0])).toThrow();
 });
 it('keeps earlier drive bounds, replacements are parametric and values are not forced',()=>{
  const c={type:'base4',drives:{g:{expr:225,min:100,max:300}}};
  const next=defineCandidate(c,demo.adjustments,[80,-20]);expect(next.drives?.g).toEqual({expr:'r5(sec.b*0.75+(-20))',min:100,max:300});expect(c.drives.g.expr).toBe(225);
  const equal:Goal={id:'eq',label:'eq',left:'x',relation:'=',right:'y',tolerance:0.5};
  expect(evaluateGoal(equal,{x:100.5,y:100}).ok).toBe(true);
  expect(evaluateGoal(equal,{x:100.51,y:100}).ok).toBe(false);
  expect(evaluateGoal(equal,{}).ok).toBe(false);
  expect(goalRule(equal).expr).toBe('abs((x)-(y))<=0.5');
 });
 it('searches actual builds on both section scenarios, returns a globally minimal score within grid, persists constraints, then verifies full project',async()=>{
  const p=fixture(),m=derive(p),before=JSON.stringify(p),progress:number[]=[];
  const r=await searchConnections(p,m,'c:a',p.joints['c:a']!,demo,undefined,undefined,x=>progress.push(x.done));
  console.log(JSON.stringify(r.rows.map(x=>({v:x.values,ok:x.ok,score:x.score,trial:x.trials.map(t=>({checks:t.checks.map(c=>[c.id,c.actual,c.required,c.ok]),problems:t.problems}))}))));
  expect(r.complete).toBe(true);expect(r.tested).toBe(18);expect(r.rows).toHaveLength(9);expect(progress.at(-1)).toBe(18);
  expect(r.rows.some(x=>x.ok)).toBe(true);expect(r.rows.some(x=>!x.ok)).toBe(true);
  const best=r.rows.find(x=>x.id===r.winner)!;
  expect(best.score).toBe(Math.min(...r.rows.filter(x=>x.ok).map(x=>x.score!)));
  expect(best.trials.every(t=>t.checks.every(c=>c.ok))).toBe(true);
  expect(JSON.stringify(p)).toBe(before);
  const plan=await planSynthesisApply(r,best.id,p,m);
  expect(plan.blockers).toEqual([]);expect(canCommitBatch(plan,p)).toBe(true);
  expect(plan.next.joints['c:a']?.constraints).toHaveLength(3);
  expect(derive(plan.next).joints.get('c:a')?.problems).toEqual([]);
  expect(derive({...plan.next,elements:plan.next.elements.map(e=>({...e,profile:'HEB400'}))}).joints.get('c:a')?.problems).toEqual([]);
  await expect(planSynthesisApply(r,best.id,{...p},m)).rejects.toThrow();
 },120000);
 it('infeasible system reports measured conflicts; cancellation leaves no applicable winner',async()=>{
  const p=fixture(),m=derive(p),c=p.joints['c:a']!,s={...demo,adjustments:[{...demo.adjustments[0]!,min:60,max:80}],scenarios:[demo.scenarios[0]!],goals:[goal('impossible','width','>=','9999')]};
  const r=await searchConnections(p,m,'c:a',c,s);
  expect(r.winner).toBeUndefined();expect(r.complete).toBe(true);expect(r.rows.every(x=>!x.ok&&x.trials[0]?.checks[0]?.actual!==undefined)).toBe(true);
  const ctrl=new AbortController(),cancel=await searchConnections(p,m,'c:a',c,s,undefined,ctrl.signal,x=>{if(x.done===1)ctrl.abort();});
  expect(cancel.complete).toBe(false);expect(cancel.winner).toBeUndefined();
  await expect(planSynthesisApply(r,1,p,m)).rejects.toThrow();
 });
 it('preserves earlier predicates; feasibility is not inferred from new goals alone',async()=>{
  const c:ConnChoice={type:'base4',constraints:[{id:'prior',label:'prior',expr:'plate.count>99'}]},p=fixture(c),m=derive(p);
  const r=await searchConnections(p,m,'c:a',c,{...demo,adjustments:[{...demo.adjustments[0]!,min:80,max:80}],scenarios:[demo.scenarios[0]!],goals:[goal('width','width','>=','1')]});
  expect(r.complete).toBe(true);expect(r.winner).toBeUndefined();expect(r.rows[0]?.trials[0]?.checks.find(x=>x.id==='prior')?.ok).toBe(false);
 });
});

describe('other design variables and application gate',()=>{
 it('changes a user variable driving a real feature, ranks by worst profile and keeps the feature expression',async()=>{
  const c:ConnChoice={type:'base4',vars:[{name:'edgeOffset',label:'offset',expr:0}],featureDrives:[{kind:'plate',key:'bp',field:'width',drive:{expr:'raw+edgeOffset'}}]};
  const p=fixture(c),m=derive(p),spec:SearchSpec={adjustments:[{target:{kind:'var',key:'edgeOffset'},pattern:'?',min:0,max:40,step:20}],goals:[goal('width','width','>=','sec.h+170')],scenarios:demo.scenarios,objective:'max'};
  const r=await searchConnections(p,m,'c:a',c,spec);
  expect(r.complete).toBe(true);const best=r.rows.find(x=>x.id===r.winner)!;
  expect(best.values).toEqual([20]);expect(best.score).toBe(Math.max(...best.trials.map(t=>t.grossKg!)));
  expect(best.choice.featureDrives?.[0]?.drive.expr).toBe('raw+edgeOffset');
  const plan=await planSynthesisApply(r,best.id,p,m);expect(plan.blockers).toEqual([]);expect(plan.next.joints['c:a']?.vars?.[0]?.expr).toBe(20);
 });
 it('direct feature search does not bypass missing strength on an actually loaded project',async()=>{
  const p=fixture();p.loads={'c:a':{C:100,V:0,T:0,M:0,Mr:0}};const m=derive(p),c=p.joints['c:a']!;
  const spec:SearchSpec={adjustments:[{target:{kind:'feature',key:'bp',field:'width'},pattern:'raw+?',min:20,max:40,step:20}],goals:[goal('width','width','>=','460')],scenarios:[demo.scenarios[0]!],objective:'sum'};
  const r=await searchConnections(p,m,'c:a',c,spec);expect(r.winner).toBeDefined();
  const plan=await planSynthesisApply(r,r.winner!,p,m);expect(plan.blockers.length).toBeGreaterThan(0);expect(plan.next).toBe(p);expect(canCommitBatch(plan,p)).toBe(false);
 });
});

describe.skipIf(!process.env.K27_LIVE)('inverse search with real CAD geometry',()=>{
 it('evaluates the same formula over two actual OCP CAD profiles, saves and rebuilds',async()=>{
  const {spawn}=await import('node:child_process');
  const {newIntent}=await import('../src/connect/studio');
  const {planUnifiedBatch}=await import('../src/app/batch');
  const cp=spawn('python3',['engine/connector/server.py','--port','0','--embedded']);
  try{
   const port=await new Promise<number>((ok,no)=>{let s='';cp.stdout!.on('data',d=>{s+=d;const m=/KAYAN-CONNECTOR (\d+)/.exec(s);if(m)ok(+m[1]!)});cp.on('exit',()=>no(Error('CAD startup')));setTimeout(()=>no(Error('CAD start timeout')),60000).unref();});
   const ask:import('../src/app/batch').StudioResolver=async(req,signal)=>{const res=await fetch('http://127.0.0.1:'+port+'/api/node/k27',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});const x=await res.json() as {detail:unknown;error?:string};if(!res.ok)throw Error(x.error);return x;};
   const p=fixture(),c:ConnChoice={type:'s.lib.base-plain',studio:newIntent('s.lib.base-plain')},initial=await planUnifiedBatch(p,derive(p),['c:a'],c,ask);
   expect(initial.blockers).toEqual([]);
   const m=derive(initial.next),key=m.joints.get('c:a')!.plates[0]!.key;
   const spec:SearchSpec={adjustments:[{target:{kind:'cad',key:'tb'},pattern:'r5(sec.h/20)+?',min:5,max:15,step:5}],goals:[{id:'thick',label:'test geometry only',left:featureSymbol('plate',key,'t'),relation:'>=',right:'r5(sec.h/20)+10',tolerance:0}],scenarios:demo.scenarios,objective:'sum'};
   const result=await searchConnections(initial.next,m,'c:a',c,spec,ask);
   expect(result.tested).toBe(6);
   const best=result.rows.find(r=>r.id===result.winner);
   expect(best?.values).toEqual([10]);expect(best?.trials.map(t=>t.plates[0]?.t)).toEqual([25,30]);expect(result.rows[0]?.ok).toBe(false);
   const plan=await planSynthesisApply(result,best!.id,initial.next,m,ask);expect(plan.blockers).toEqual([]);
   expect(derive(plan.next).joints.get('c:a')?.plates[0]?.t).toBe(25);
   expect(plan.next.joints['c:a']?.studio?.drives?.tb?.expr).toBe('r5(sec.h/20)+(10)');
  }finally{cp.stdin!.end();cp.kill();}
 },180000);
});
