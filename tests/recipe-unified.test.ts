import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/files';
import {spawn,type ChildProcess} from 'node:child_process';
import {evaluateGraph} from '../src/core/equations';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {featureMetrics,plateSize,featureSymbol} from '../src/connect/recipe';
import {request,newIntent} from '../src/connect/studio';
import {planUnifiedBatch,canCommitBatch,type StudioResolver} from '../src/app/batch';
import {validDefinition} from '../src/app/library';
import type {ConnChoice,Project,DimensionDrive,FeatureDrive,PlateEdit} from '../src/model/types';
const native=(extra:Partial<ConnChoice>={}):ConnChoice=>({type:'base4',...extra});
function fixture(c:ConnChoice=native()){const p=newProject();p.elements=[{id:'c',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:4000}}];p.joints={'c:a':c};return p}
const joint=(p:Project)=>derive(p).joints.get('c:a')!;
const wider=(p:Project)=>({...p,elements:p.elements.map(e=>({...e,profile:'HEB400'}))});
describe('shared parametric engine',()=>{
 it('resolves forward dependencies without reordering, preserves case-exact legacy references',()=>{
  const r=evaluateGraph({h:300},{a:{expr:'b+10'},B:{expr:'h+20'},b:{expr:'B/2'}});
  // Duplicate case-insensitive declarations are rejected instead of ambiguous fallback.
  expect(Object.keys(r.errors).length).toBeGreaterThan(0);
  const q=evaluateGraph({h:300,b:200},{a:{expr:'B+10'},B:{expr:'b+20'}});
  expect(q.errors).toEqual({});expect(q.values.a).toBe(230);
 });
 it('blocks cyclic, unknown, nonfinite, contradictory bound and nonliteral lock',()=>{
  for(const eq of [{a:{expr:'b'},b:{expr:'a'}},{a:{expr:'missing+1'}},{a:{expr:'1/0'}},{a:{expr:'1/0>3'}},{a:{expr:10,min:20}},{a:{expr:'4+4',locked:true}}] as Record<string,DimensionDrive>[])expect(Object.keys(evaluateGraph({},eq).errors).length).toBeGreaterThan(0);
  expect(evaluateGraph({x:5},{a:{expr:'x+3',min:'a-1',max:8}}).errors).toEqual({});
 });
 it('bundled demo opens and produces two valid section-driven details',()=>{
  const p=parseProject(readFileSync('examples/parametric-workbench.k27','utf8')),m=derive(p);
  expect(m.joints.get('col1:a')?.params.t).toBe(15);expect(m.joints.get('col2:a')?.params.t).toBe(20);
  expect(m.joints.get('col1:a')?.problems).toEqual([]);expect(m.joints.get('col2:a')?.problems).toEqual([]);
 });
 it('native equation regenerates from the actual section and drives the plate thickness',()=>{
  const p=fixture(native({drives:{t:{expr:'r5(sec.h/20)',min:10,max:40}}})),j=joint(p),k=joint(wider(p));
  expect(j.params.t).toBe(15);expect(j.plates[0]?.t).toBe(15);expect(k.params.t).toBe(20);expect(k.plates[0]?.t).toBe(20);
 });
 it('legacy relation consumes newly driven parameter in the same DAG',()=>{
  const p=fixture(native({drives:{m:{expr:'sec.h/10'}},links:{g:{s:'m',f:2,c:100}}})),j=joint(p);
  expect(j.params.m).toBe(30);expect(j.params.g).toBe(160);
 });
 it('native locked literal persists on section perturbation',()=>{
  const p=fixture(native({drives:{t:{expr:25,locked:true}}}));expect(joint(p).params.t).toBe(25);expect(joint(wider(p)).params.t).toBe(25);
 });
 it('invalid native equations and failed limits do not produce a valid joint',()=>{
  for(const drives of [{t:{expr:'p.t+1'}},{t:{expr:15,min:25}},{unknown:{expr:20}}] as Record<string,DimensionDrive>[]){
   const j=joint(fixture(native({drives})));expect(j.error||j.problems.length).toBeTruthy();
  }
 });
 it('direct plate equation applies to actual geometry and re-evaluates; predicate gates geometry',()=>{
  const c=native({featureDrives:[{kind:'plate',key:'bp',field:'width',drive:{expr:'raw+40'}}],constraints:[{id:'width',label:'minimum width',expr:featureSymbol('plate','bp','width')+'>=sec.h+50'}]});
  const p=fixture(c),j=joint(p),orig=joint(fixture());
  expect(plateSize(j.plates[0]!).width).toBeCloseTo(plateSize(orig.plates[0]!).width+40,6);
  expect(j.b?.featureRaw['plate:bp:width']).toBeCloseTo(plateSize(orig.plates[0]!).width);
  expect(j.problems).toEqual([]);expect(joint(wider(p)).problems).toEqual([]);
  const bad=joint(fixture({...c,constraints:[{id:'bad',label:'impossible',expr:'plate.count>100'}]}));expect(bad.problems.join(' ')).toContain('impossible');
 });
 it('missing feature key, conflicting legacy edit, or invalid weld ownership blocks the detail',()=>{
  for(const [features,edits]of [
   [[{kind:'plate',key:'MISSING',field:'width',drive:{expr:500}}],undefined],
   [[{kind:'plate',key:'bp',field:'width',drive:{expr:500}}],{bp:{addW:20}}],
   [[{kind:'weld',key:'W1',field:'throat',owner:'wrong',drive:{expr:5}}],undefined],
  ] as [FeatureDrive[],Record<string,PlateEdit>|undefined][]){const j=joint(fixture(native({featureDrives:structuredClone(features),...(edits?{edits}:{})})));expect(j.error||j.problems.length).toBeTruthy();}
 });
 it('common dimensions become site-specific numeric CAD request, authored graph remains unchanged',()=>{
  const p=fixture(),i={...newIntent('s.lib.base-plain'),drives:{tb:{expr:'r5(sec.h/20)+10'}}},j=joint(p),k=joint(wider(p));
  const a=request(p,j.site,i,[]),b=request(p,k.site,i,[]);
  expect(a.intent.params?.tb).toBe(25);expect(b.intent.params?.tb).toBe(30);expect(a.driven).toEqual(['tb']);expect(i.drives.tb.expr).toBe('r5(sec.h/20)+10');expect(a.key).not.toBe(b.key);
 });
 it('portable library validates graph schema and retains full definition',()=>{
  const q={...native({drives:{t:{expr:'r5(sec.h/20)'}},constraints:[{id:'x',label:'has plate',expr:'plate.count>=1'}]}),id:'a',name:'recipe',family:'base'};
  expect(validDefinition(q)).toBe(true);expect(validDefinition({...q,drives:{t:{expr:'t',locked:true}}})).toBe(false);
 });
 it('user variables resolve forward dependencies in both component editor and construction',()=>{
  const p=fixture({type:'custom',vars:[{name:'clearance',label:'clearance',expr:'k1+20'},{name:'k1',label:'base',expr:10}],comps:[{id:'P1',name:'plate',k:'plate',on:'sec.end',mode:'flat',shape:'rect',x:0,y:0,w:'sec.h+clearance',h:'sec.b+clearance',t:20,rot:0,a:0}]});const j=joint(p);
  expect(j.plates.length).toBe(1);expect(plateSize(j.plates[0]!).width).toBe(330);expect(j.b?.compErrors['$clearance']).toBeUndefined();
 });
});
describe.skipIf(!process.env.K27_LIVE)('actual OCP adapter with shared drives',()=>{
 let cp:ChildProcess,port:number;
 beforeAll(async()=>{cp=spawn('python3',['engine/connector/server.py','--port','0','--embedded']);port=await new Promise<number>((ok,no)=>{let s='';cp.stdout!.on('data',d=>{s+=d;const m=/KAYAN-CONNECTOR (\d+)/.exec(s);if(m)ok(+m[1]!)});cp.on('exit',()=>no(Error('CAD startup')));})},60000);
 afterAll(()=>cp?.stdin!.end());
 const ask:StudioResolver=async req=>{const res=await fetch('http://127.0.0.1:'+port+'/api/node/k27',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(req)});const x=await res.json() as {detail:unknown,error?:string};if(!res.ok)throw Error(x.error);return x};
 it('CAD formula produces different thicknesses on two profiles and shared final feature metrics',async()=>{
  const p=fixture(),q=wider(p),c:ConnChoice={type:'s.lib.base-plain',studio:{...newIntent('s.lib.base-plain'),drives:{tb:{expr:'r5(sec.h/20)+10'}}},constraints:[{id:'plate',label:'plate exists',expr:'plate.count>=1'}]};
  for(const [model,t]of [[p,25],[q,30]] as const){const r=await planUnifiedBatch(model,derive(model),['c:a'],c,ask);expect(r.blockers).toEqual([]);expect(canCommitBatch(r,model)).toBe(true);const j=joint(r.next);expect(j.plates[0]?.t).toBe(t);expect(featureMetrics(j.b!)['plate.count']).toBeGreaterThan(0);expect(r.next.joints['c:a']?.studio?.drives).toEqual(c.studio!.drives);}
 },120000);
 it('CAD unknown/invalid driven key fails instead of using defaults',async()=>{
  const p=fixture(),c:ConnChoice={type:'s.lib.base-plain',studio:{...newIntent('s.lib.base-plain'),drives:{not_a_param:{expr:40}}}};const r=await planUnifiedBatch(p,derive(p),['c:a'],c,ask);expect(r.next).toBe(p);expect(r.blockers.length).toBeGreaterThan(0);
 },120000);
 it('same feature edit works on a real CAD supplied plate as on a native supplied plate',async()=>{
  const p=fixture(),c:ConnChoice={type:'s.lib.base-plain',studio:newIntent('s.lib.base-plain')};const r=await planUnifiedBatch(p,derive(p),['c:a'],c,ask);expect(r.blockers).toEqual([]);const j=joint(r.next),pl=j.plates[0]!;
  const q={...r.next,joints:{'c:a':{...c,featureDrives:[{kind:'plate' as const,key:pl.key,field:'width' as const,drive:{expr:'raw+40'}}]}}},k=joint(q);expect(k.error).toBeUndefined();expect(plateSize(k.plates[0]!).width).toBeCloseTo(plateSize(pl).width+40);
 },120000);
});
