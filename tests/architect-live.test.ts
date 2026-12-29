import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {runArchitect,type Proposal} from '../src/app/architect';
import {newIntent} from '../src/connect/studio';
describe.skipIf(!process.env.K27_LIVE)('Architect dual provider live contract',()=>{
 it('builds native and OCP CAD choices with identical project transaction and measured evidence',async()=>{
 const {spawn}=await import('node:child_process');const cp=spawn('python3',['engine/connector/server.py','--port','0','--embedded']);
 try{
 const port=await new Promise<number>((ok,no)=>{let o='';cp.stdout!.on('data',d=>{o+=d;const m=/KAYAN-CONNECTOR (\d+)/.exec(o);if(m)ok(+m[1]!)});cp.on('exit',()=>no(Error('CAD startup')));setTimeout(()=>no(Error('CAD timeout')),60000).unref()});
 const ask:import('../src/app/batch').StudioResolver=async(req,signal)=>{const res=await fetch('http://127.0.0.1:'+port+'/api/node/k27',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req),signal});const x=await res.json() as {detail:unknown;error?:string};if(!res.ok)throw Error(x.error);return x};
 const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:4500}}];p.joints={'C:a':{type:'base4'}};const m=derive(p);
 const pool:Proposal[]=[{id:'native',label:'Native',source:'native',choice:{type:'base4'}},{id:'CAD',label:'CAD',source:'cad',choice:{type:'s.lib.base-plain',studio:newIntent('s.lib.base-plain')}}];
 const r=await runArchitect(p,m,{id:'C:a',targets:['C:a'],scenarios:[],goals:[]},pool,ask);
 console.log('DUAL',JSON.stringify(r.rows.map(q=>({source:q.proposal.source,ok:q.ok,trials:q.trials.map(t=>({problems:t.problems,counts:t.counts,strength:t.strength}))}))));
 expect(r.complete).toBe(true);expect(r.rows.every(q=>q.ok)).toBe(true);expect(r.rows[1]?.plan?.next.joints['C:a']?.studio).toBeDefined();expect(r.rows[1]?.trials[0]?.counts?.plates).toBeGreaterThan(0);
 }finally{cp.stdin!.end();cp.kill()}
 },180000);
})
