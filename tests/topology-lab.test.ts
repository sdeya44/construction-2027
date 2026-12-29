import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {BRANCHES,synthesizeTopology,planTopologyApply,topologyApplyBlock,type TopologySpec} from '../src/app/topology-lab';
import {auditTopology} from '../src/connect/topology-audit';
import {canCommitBatch} from '../src/app/batch';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column' as const,profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}},{id:'B',role:'beam' as const,profile:'IPE300',a:{x:0,y:0,z:2500},b:{x:5000,y:0,z:2500}}];p.joints={'B:a':{type:'fin'}};return p;};
const demo:TopologySpec={branches:BRANCHES.map(b=>b.key),thicknesses:[8,12],rows:[2,3],diameter:16,edge:30,pitch:60,gap:15,minBolts:2,maxPlates:6,maxKg:100,scenarios:[{sec:'IPE300',main:'HEB300'},{sec:'IPE240',main:'HEB300'},{sec:'IPE330',main:'HEB340'}]};
describe('topology generation',()=>{
 it('composes and replays distinct definitions',async()=>{
 const p=fixture(),m=derive(p),before=JSON.stringify(p);
 const r=await synthesizeTopology(p,m,'B:a',demo);
 console.log('TOPO',JSON.stringify(r.rows.map(x=>({b:x.blueprint.id,ok:x.ok,score:x.score,trials:x.trials.map(q=>({scenario:q.scenario,ok:q.ok,problems:q.problems,stack:q.audit?.stacks[0]}))}))));
 expect(r.complete).toBe(true);expect(r.done).toBe(60);expect(JSON.stringify(p)).toBe(before);
 expect(r.rows.filter(x=>x.ok)).toHaveLength(16);expect(new Set(r.rows.filter(x=>x.ok).map(x=>x.blueprint.branch)).size).toBe(4);expect(r.rows.filter(x=>x.blueprint.branch==='web-seat').every(x=>!x.ok&&x.trials[0]?.ok&&!x.trials[1]?.ok)).toBe(true);expect(r.rows.filter(x=>x.pareto)).toHaveLength(1);
 const win=r.rows.find(x=>x.ok)!;const plan=planTopologyApply(r,win.blueprint.id,p,m);
 expect(plan.blockers).toEqual([]);expect(canCommitBatch(plan,p)).toBe(true);
 const j=derive(plan.next).joints.get('B:a')!;expect(j.b?.topologyAudit?.connected).toBe(true);
 expect(j.choice?.type).toBe('custom');expect(j.b?.topologyAudit?.stacks.every(q=>q.ok)).toBe(true);
 expect(auditTopology({...j.b!,welds:[]} as unknown as NonNullable<typeof j.b>).connected).toBe(false);
 const badBolts=j.b!.bolts.map((q,i)=>i? q:{...q,holesIn:[...q.holesIn.slice(0,1)]});expect(auditTopology({...j.b!,bolts:badBolts} as unknown as NonNullable<typeof j.b>).stacks[0]?.ok).toBe(false);
 expect(()=>planTopologyApply(r,win.blueprint.id,{...p},m)).toThrow();
 },120000);
 it('seat is a distinct feasible topology for current profile alone',async()=>{
 const p=fixture(),m=derive(p),r=await synthesizeTopology(p,m,'B:a',{...demo,branches:['web-seat'],thicknesses:[8],rows:[2],scenarios:[demo.scenarios[0]!]});
 expect(r.rows[0]?.ok).toBe(true);expect(r.rows[0]?.trials[0]?.audit?.edges.some(e=>e.a==='FS'||e.b==='FS')).toBe(true);
 });
 it('rejects partial runs and changes to authored or loaded joints',async()=>{
 const p=fixture(),m=derive(p),a=new AbortController();const r=await synthesizeTopology(p,m,'B:a',demo,a.signal,(d)=>{if(d===1)a.abort();});expect(r.complete).toBe(false);
 expect(()=>planTopologyApply(r,'web1-8-2',p,m)).toThrow();
 p.loads['B:a']={C:0,T:0,V:20,M:0,Mr:0};expect(topologyApplyBlock(p,derive(p).joints.get('B:a')!)).toBeTruthy();
 const q=fixture();q.joints['B:a']!.params={t:12};expect(topologyApplyBlock(q,derive(q).joints.get('B:a')!)).toBeTruthy();
 },120000);
});
