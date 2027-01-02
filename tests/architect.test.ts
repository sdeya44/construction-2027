import {describe,it,expect} from 'vitest';
import {derive} from '../src/connect/engine';
import {newProject} from '../src/model/defaults';
import {currentDraft,recipeGraph,downstream,orderComponents,deleteComponent,setParameter,proposals,runArchitect,replacementIssues,selectPlan,type PortfolioSpec} from '../src/app/architect';
import {compose,type TopologySpec} from '../src/app/topology-lab';
import {canCommitBatch} from '../src/app/batch';
import {parseLibrary,validDefinition} from '../src/app/library';
import {resolveSurfaceHit,placeOnOffer} from '../src/app/architect-placement';
import {surfaces} from '../src/connect/comps';
import {add,scale} from '../src/core/vec';
import type {ConnChoice} from '../src/model/types';
const fixture=(double=false)=>{const p=newProject();p.elements=[{id:'C',role:'column' as const,profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}},{id:'B',role:'beam' as const,profile:'IPE300',a:{x:0,y:0,z:2500},b:{x:5000,y:0,z:2500}},...(double?[{id:'C2',role:'column' as const,profile:'HEB300',a:{x:0,y:10000,z:0},b:{x:0,y:10000,z:5000}},{id:'B2',role:'beam' as const,profile:'IPE270',a:{x:0,y:10000,z:2500},b:{x:5000,y:10000,z:2500}}]:[])];p.joints={'B:a':{type:'fin'},...(double?{'B2:a':{type:'fin'}}:{})};return p};
const spec:PortfolioSpec={native:true,recipes:true,library:true,cad:false,generated:true,goals:[],scenarios:[],axes:[]};
const topo:TopologySpec={branches:['web2'],thicknesses:[8],rows:[2],diameter:16,edge:30,pitch:60,gap:15,minBolts:2,maxPlates:6,maxKg:100,scenarios:[{sec:'IPE300',main:'HEB300'}]};
const choice=()=>compose(topo,'web2',8,2).choice;
const prop=(c:ConnChoice)=>[{id:'draft',source:'draft' as const,label:'טיוטה',choice:c}];
describe('Architect exact recipe graph',()=>{
 it('detects cycle, identifies dependent components/constraints and refuses unsafe delete',()=>{
 const c=choice(),g=recipeGraph(c);
 expect(g.cycles).toEqual([]);expect(g.ordering).toEqual([]);expect(downstream(g,'tp')).toContain('comp:FW1');expect(downstream(g,'comp:FW1')).toContain('comp:BW');
 expect(()=>deleteComponent(c,'FW1')).toThrow();
 const inverted={...c,comps:[c.comps![2]!,...c.comps!.slice(0,2)]};expect(recipeGraph(inverted).ordering.length).toBeGreaterThan(0);
 expect(orderComponents(inverted).comps?.at(-1)?.id).toBe('BW');
 const cyclic={...c,vars:[...c.vars!,{name:'cycle1',label:'cyc',expr:'cycle2+1'},{name:'cycle2',label:'cyc',expr:'cycle1+1'}]};
 expect(recipeGraph(cyclic).cycles.length).toBeGreaterThan(0);expect(()=>orderComponents(cyclic)).toThrow();
 expect(()=>setParameter({...c,locked:['gap'],params:{gap:10}},'gap',{expr:20})).toThrow();
 });
 it('resolves a picked real member face to semantic coordinates without replacing formulas unless explicitly requested',()=>{
 const p=fixture(),m=derive(p),b=m.joints.get('B:a')!.b!,c=choice().comps![0]!,s=surfaces(b).find(q=>q.key==='main.near')!;
 const point=add(s.o,add(scale(s.x,20),scale(s.y,10))),offer=resolveSurfaceHit(b,c,{part:s.part,point,normal:s.n});
 expect(offer?.key).toBe('main.near');expect(offer?.x).toBeCloseTo(20);expect(offer?.y).toBeCloseTo(10);
 expect(placeOnOffer(c,offer!,false)).toEqual({...c,on:'main.near'});
 expect(placeOnOffer(c,offer!,true)).toMatchObject({on:'main.near',x:20,y:10});
 expect(resolveSurfaceHit(b,c,{part:s.part,point:add(point,scale(s.n,25)),normal:s.n})).toBeNull();
 });
 it('runs multiple candidate sources in one batch and exact scenario evidence, preserves input',async()=>{
 const p=fixture(true),m=derive(p),before=JSON.stringify(p),j=m.joints.get('B:a')!,draft=currentDraft(j);
 const library={...choice(),id:'test-item',name:'Twin fin',family:'beamColumn' as const};
 expect(validDefinition(library)).toBe(true);
 const pool=proposals(j,draft,[library],{...spec,scenarios:[{sec:'IPE240',main:'HEB300'}]});
 const result=await runArchitect(p,m,{id:j.id,targets:[j.id,'B2:a'],scenarios:[{sec:'IPE240',main:'HEB300'}],goals:[]},pool);
 console.log('PORTFOLIO',JSON.stringify({done:result.done,total:result.total,results:result.rows.map(r=>({id:r.proposal.id,source:r.proposal.source,ok:r.ok,reason:r.reason,problems:r.trials.filter(q=>!q.ok).map(q=>q.problems[0]),score:r.score}))}));
 expect(result.complete).toBe(true);expect(result.done).toBe(pool.length*3);expect(new Set(result.rows.map(r=>r.proposal.source)).size).toBeGreaterThanOrEqual(4);expect(result.rows.filter(r=>r.ok).length).toBeGreaterThanOrEqual(8);
 const row=result.rows.find(r=>r.proposal.source==='library'&&r.ok)!;expect(row).toBeTruthy();expect(row.trials).toHaveLength(3);expect(row.trials.every(t=>t.ok)).toBe(true);expect(JSON.stringify(p)).toBe(before);
 const plan=selectPlan(p,m,result,row,false);expect(canCommitBatch(plan,p)).toBe(true);expect(plan.next.joints['B:a']?.comps).toHaveLength(3);expect(plan.next.joints['B2:a']?.comps).toHaveLength(3);expect(derive(plan.next).joints.get('B2:a')?.b?.topologyAudit?.stacks.every(t=>t.ok)).toBe(true);
 expect(()=>selectPlan({...p},m,result,row,true)).toThrow();
 },120000);
 it('searches allowed combinations, retains rejected ones and checks a changed constraint',async()=>{
 const p=fixture(),m=derive(p),j=m.joints.get('B:a')!,c=choice();
 const pool=proposals(j,c,[],{...spec,native:false,recipes:false,generated:false,library:false,axes:[{target:{kind:'var',key:'tp'},values:[1,8,12]},{target:{kind:'var',key:'er'},values:[25,30]}]});
 const r=await runArchitect(p,m,{id:j.id,targets:[j.id],scenarios:[],goals:[{id:'req',label:'mass',left:'plate.grossKg',right:'1.5',relation:'<=',tolerance:0}]},pool);
 expect(r.rows.some(x=>x.proposal.source==='variant'&&!x.ok)).toBe(true);expect(r.rows.some(x=>x.proposal.source==='variant'&&x.ok)).toBe(true);
 const q=r.rows.find(x=>x.ok)!;expect(q.choice.constraints?.find(x=>x.id==='req')).toBeTruthy();expect(q.trials[0]?.counts?.kg).toBeLessThanOrEqual(1.5);expect(r.rows.some(x=>x.trials.some(t=>t.diagnostic&&t.measures?.some(q=>!q.ok)))).toBeTruthy();
 const stop=new AbortController();const a=await runArchitect(p,m,{id:j.id,targets:[j.id],scenarios:[],goals:[]},pool,undefined,stop.signal,n=>{if(n===1)stop.abort()});expect(a.complete).toBe(false);expect(replacementIssues(p,m,a,a.rows[0]!,true).length).toBeGreaterThan(0);
 },120000);
 it('prevents silent authored and locked replacement, load-limited geometry and stale changes',async()=>{
 const p=fixture();p.joints['B:a']={type:'fin',params:{gap:15},locked:['gap']};const m=derive(p),r=await runArchitect(p,m,{id:'B:a',targets:['B:a'],scenarios:[],goals:[]},prop(choice()));const row=r.rows[0]!;
 expect(row.ok).toBe(true);expect(replacementIssues(p,m,r,row,false).some(s=>s.includes('החלפה'))).toBe(true);expect(replacementIssues(p,m,r,row,true).some(s=>s.includes('נעולה'))).toBe(true);
 const q=fixture();q.loads['B:a']={V:50};const qm=derive(q),bad=await runArchitect(q,qm,{id:'B:a',targets:['B:a'],scenarios:[],goals:[]},prop(choice()));expect(bad.rows[0]?.ok).toBe(false);
 const cad=proposals(m.joints.get('B:a')!,currentDraft(m.joints.get('B:a')!),[],{...spec,cad:true}).find(x=>x.source==='cad');if(cad){const res=await runArchitect(p,m,{id:'B:a',targets:['B:a'],scenarios:[],goals:[]},[cad]);expect(res.rows[0]?.ok).toBe(false);expect(res.rows[0]?.trials[0]?.problems.join(' ')).toContain('אינו מחובר')}
 },120000);
 it('uses the exact same contract for a non-beam-column joint',async()=>{
 const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:4500}}];p.joints={'C:a':{type:'base4'}};const m=derive(p),j=m.joints.get('C:a')!,r=await runArchitect(p,m,{id:j.id,targets:[j.id],scenarios:[{sec:'HEB240',main:''}],goals:[]},proposals(j,currentDraft(j),[],{...spec,generated:false}));
 expect(r.rows.some(q=>q.ok)).toBe(true);expect(r.rows.some(q=>q.proposal.source==='native')).toBe(true);
 const passed=r.rows.find(q=>q.ok)!;const item={...passed.choice,id:'base-architect',name:'Base architect',family:'base'};expect(parseLibrary(JSON.stringify({app:'construction-2027',kind:'library',items:[item]})).ok).toHaveLength(1);
 },120000);
})
