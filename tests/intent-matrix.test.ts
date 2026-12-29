import {it,expect} from 'vitest';
import {writeFileSync} from 'node:fs';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {runIntent,parseIntent,DEMO_INTENT,actualScenario,type IntentScenario} from '../src/app/intent';
it('samples 4 independent angle/profile portfolios and checks both acceptance and negative evidence',async()=>{
 const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:6500}},{id:'B',role:'beam',profile:'IPE300',a:{x:0,y:0,z:3000},b:{x:5000,y:0,z:3000}}];p.joints={'B:a':{type:'fin'}};
 const m=derive(p),actual=actualScenario(m.joints.get('B:a')!),spec={...parseIntent(DEMO_INTENT),structure:'auto' as const,stiff:'auto' as const,thickness:[15],rows:[2,3],pitch:[55]};
 const groups:IntentScenario[][]=[
  [actual,{sec:'IPE330',main:'HEB340',angle:30},{sec:'IPE330',main:'HEB340',angle:-30},{sec:'IPE270',main:'HEB300',angle:0.01},{sec:'IPE270',main:'HEB300',angle:-0.01}],
  [actual,{sec:'IPE240',main:'HEB280',angle:10},{sec:'IPE240',main:'HEB280',angle:-10},{sec:'IPE200',main:'HEB240',angle:20},{sec:'IPE200',main:'HEB240',angle:-20}],
  [actual,{sec:'IPE400',main:'HEB400',angle:25},{sec:'IPE400',main:'HEB400',angle:-25},{sec:'IPE360',main:'HEB340',angle:15},{sec:'IPE360',main:'HEB340',angle:-15}],
  [actual,{sec:'IPE100',main:'HEB200',angle:5},{sec:'IPE100',main:'HEB200',angle:-5},{sec:'IPE160',main:'HEB200',angle:29.9},{sec:'IPE160',main:'HEB200',angle:-29.9}]
 ];
 const results=[];for(const scenes of groups){const r=await runIntent(p,m,'B:a',spec,scenes);expect(r.complete).toBe(true);expect(r.done).toBe(60);
  results.push({scenarios:scenes,total:r.done,passedTrials:r.rows.flatMap(x=>x.trials).filter(t=>t.ok).length,passedCandidates:r.rows.filter(x=>x.ok).length,rows:r.rows.map(x=>({id:x.candidate.id,ok:x.ok,trials:x.trials.map(t=>({scenario:t.scenario,ok:t.ok,issues:t.issues,mass:t.mass,bounds:t.bounds}))}))});
 }
 const total=results.reduce((sum,r)=>sum+r.total,0),passed=results.reduce((sum,r)=>sum+r.passedTrials,0),failed=total-passed;
 expect(total).toBe(240);expect(passed).toBeGreaterThan(0);expect(failed).toBeGreaterThan(0);
 expect(results[0]!.passedCandidates).toBeGreaterThan(0);expect(results[3]!.passedCandidates).toBeLessThan(results[0]!.passedCandidates);
 console.log('MATRIX',JSON.stringify({total,passed,failed,groups:results.map(q=>({passedTrials:q.passedTrials,passedCandidates:q.passedCandidates}))}));
 if(process.env.KAYAN_MATRIX_EVIDENCE==='1')writeFileSync('docs/intent/matrix-evidence.json',JSON.stringify({scope:'finite geometry checks, not structural or fabrication authorization',spec,total,passed,failed,results},null,2));
},120000);
