import {describe,it,expect} from 'vitest';
import {derive} from '../src/connect/engine';
import {coreDemoProject,slottedCoreExample} from '../src/app/core-demo';
import {memberSolid} from '../src/geometry/solid';
import {coreOverlapVolume,machiningMeasures,machinedSpans} from '../src/geometry/kernel';
import {v3,add,sub,scale,dot,cross} from '../src/core/vec';
import {refusals} from '../src/release';
import {buildEnvelope} from '../src/envelope';
import {parseLibrary,validDefinition} from '../src/app/library';
import type {ConnChoice,CoreCut,Member} from '../src/model/types';
import {writeFileSync} from 'node:fs';
const fixture=()=>{const p=coreDemoProject(),j=derive(p,true).joints.get('R:a')!;expect(j).toBeDefined();return {p,c:slottedCoreExample(j)}};
const build=(p:ReturnType<typeof coreDemoProject>,c:ConnChoice)=>derive({...p,joints:{...p.joints,'R:a':c}},true);
function volume(m:Member){
 const a=memberSolid(m).tris,origin=v3(a[0],a[1],a[2]);let v=0;
 for(let i=0;i<a.length;i+=9){const x=sub(v3(a[i],a[i+1],a[i+2]),origin),y=sub(v3(a[i+3],a[i+4],a[i+5]),origin),z=sub(v3(a[i+6],a[i+7],a[i+8]),origin);v+=dot(x,cross(y,z))/6}
 return Math.abs(v);
}
function verifySlot(p:ReturnType<typeof coreDemoProject>,c:ConnChoice){
 const m=build(p,c),j=m.joints.get('R:a')!,b=j.b!,r=b.machiningEvidence[0],sec=m.byId.get('R')!,plate=m.byId.get('R:a#K1')!;
 expect(b.compErrors).toEqual({});expect(b.dimensionEvidence?.solve?.rank).toBe(2);expect(r?.status).toBe('solved');expect(r?.measure?.fragments).toBe(2);expect(r?.measure?.retained).toBe(1);expect(r?.fit?.before).toBeGreaterThan(10);expect(coreOverlapVolume(sec,plate)).toBeLessThan(.01);
 expect(sec.machining?.length).toBe(1);expect(memberSolid(sec).tris).not.toEqual(memberSolid(sec,[]).tris);expect(machiningMeasures(sec)[0]?.removed).toBeCloseTo(r!.measure!.removed,3);
 expect(j.problems).toEqual([]);expect(Math.abs(volume(sec)-r!.measure!.after)/r!.measure!.after).toBeLessThan(1e-5);
 const op=r!.resolution!,stroke={...sec,machining:undefined},before=(pt:ReturnType<typeof v3>)=>machinedSpans(stroke,pt,op.n),after=(pt:ReturnType<typeof v3>)=>machinedSpans(sec,pt,op.n);
 let count=0;
 for(let x=-150;x<=150;x+=4)for(let y=5;y<250;y+=5){const pt=add(op.origin,add(scale(op.x,x),scale(op.y,y)));if(before(pt).some(q=>q.t0<-.1&&q.t1>.1)&&!after(pt).some(q=>q.t0<-.1&&q.t1>.1))count++}
 expect(count).toBeGreaterThan(4);
 return {m,j,r:r!,sec,plate};
}
function plateFixture(){
 const {p}=fixture();const base={target:'K1',datum:{kind:'plate' as const,owner:'K1'},rotation:0,pieces:1};
 const ops:CoreCut[]=[
 {id:'box1',label:'box',...base,offset:[0,25,0],shape:{kind:'box',w:20,h:14,depth:20}},
 {id:'hole1',label:'round',...base,offset:[-60,25,0],shape:{kind:'round',d:12,depth:20}},
 {id:'poly1',label:'polygon',...base,offset:[60,25,0],shape:{kind:'polygon',depth:20,pts:[[-10,-10],[10,-10],[0,10]]}},
 ];
 const c:ConnChoice={type:'custom',params:{gap:75,square:false},comps:[{id:'K1',k:'plate',name:'פלטת בדיקה',on:'main.near',mode:'stand',shape:'rect',x:0,y:0,w:200,h:50,t:10,rot:0,a:0}],coreCuts:ops};
 return {p,c,ops};
}
describe('Geometry core: owned actual subtraction and dimensional solve',()=>{
 it('cuts two actual wall volumes, clears the inserted plate, and measures a closed retained solid',()=>{
  const {p,c}=fixture(),{j,r}=verifySlot(p,c);
  console.log('DEMO',JSON.stringify({dimensions:j.b!.dimensionEvidence,measures:r.measure,overlap:r.fit,depth:r.resolution?.depth}));
  expect(validDefinition({...c,id:'core-demo',name:'חריץ נגזר',family:'brace'})).toBe(true);
  if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/geometry-core-start.k27',JSON.stringify(p,null,2));if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/geometry-core-slot.k27',JSON.stringify({...p,joints:{...p.joints,'R:a':c}},null,2));
 });
 it.each([['RHS100x100x5',20],['RHS120x80x5',40],['RHS80x80x4',25]] as const)('rebuilds at %s and %s degrees using the same definition',(profile,ang)=>{
  const {p,c}=fixture();p.elements[1]!.profile=profile;p.elements[1]!.b=v3(3200,0,1500+3200*Math.tan(ang*Math.PI/180));
  const old=JSON.stringify(c),{j,r}=verifySlot(p,c);
  expect(JSON.stringify(c)).toBe(old);expect(r.resolution?.depth).toBe(12);expect(j.b?.dimensionEvidence?.variables.every(q=>q.value>=q.min&&q.value<=q.max)).toBe(true);
  console.log('PROFILE',profile,ang,j.b?.dimensionEvidence?.variables,r.measure?.removed);
 });
 it('preserves serialized ownership and refuses fabrication/draft release',()=>{
  const {p,c}=fixture();p.joints['R:a']=c;const m=derive(p,true),env=buildEnvelope(p,m.surfaces);
  for(const kind of ['draft','production'] as const)expect(refusals({kind,p,m,env,current:()=>p}).some(q=>q.code==='OPEN_CHECKS'&&q.message.includes('פעולות הליבה'))).toBe(true);
  const item={...c,id:'core-demo',name:'חריץ נגזר',family:'brace'},data={app:'construction-2027',kind:'library',version:1,items:[item]};
  expect(parseLibrary(JSON.stringify(data)).ok[0]).toEqual(item);
  const broken=structuredClone(item);broken.coreCuts![0]!.id='';expect(parseLibrary(JSON.stringify({...data,items:[broken]})).bad).toBe(1);
  if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/geometry-core.k27lib',JSON.stringify(data,null,2));
 });
 it('recomputes from actual changed plate thickness and gap',()=>{
  const {p,c}=fixture();c.vars!.find(q=>q.name==='tongueT')!.expr=12;c.vars!.find(q=>q.name==='fitGap')!.expr=2;
  const {r}=verifySlot(p,c);expect(r.resolution?.depth).toBe(16);
 });
 it.each(['contradiction','rank','shadow','bounds'] as const)('blocks invalid dimension system: %s',kind=>{
  const {p,c}=fixture();const d=c.coreDimensions!;
  if(kind==='contradiction')d.equations.push({id:'bad',left:'reach',right:700,tolerance:.001});
  if(kind==='rank')d.equations.pop();
  if(kind==='shadow')d.unknowns[0]!.name='h';
  if(kind==='bounds'){d.unknowns[0]!.min=800;d.unknowns[0]!.max=900;d.unknowns[0]!.seed=850}
  const m=build(p,c),b=m.joints.get('R:a')!.b!;
  expect(b.dimensionEvidence?.status).toBe('blocked');expect(m.byId.get('R')?.machining).toBeUndefined();expect(Object.keys(b.compErrors).length).toBeGreaterThan(0);
 });
 it('subtracts box, round and triangle on the owned plate; exact traces and independent mesh volume',()=>{
  const {p,c}=plateFixture(),m=build(p,c),j=m.joints.get('R:a')!,b=j.b!,plate=m.byId.get('R:a#K1')!;
  expect(b.compErrors).toEqual({});expect(j.problems).toEqual([]);const rows=b.machiningEvidence;expect(rows.every(q=>q.status==='solved')).toBe(true);expect(plate.machining?.length).toBe(3);
  expect(rows[0]!.measure!.removed).toBeCloseTo(2800,3);
  expect(rows[1]!.measure!.removed).toBeCloseTo(64*36*Math.sin(Math.PI/64)*10,3);
  expect(rows[2]!.measure!.removed).toBeCloseTo(2000,3);
  for(const row of rows){const r=row.resolution!;expect(machinedSpans(plate,r.origin,r.n)).toEqual([])}
  const r=rows[0]!.resolution!;expect(machinedSpans(plate,add(r.origin,scale(r.x,35)),r.n).map(q=>q.t1-q.t0)[0]).toBeCloseTo(10,5);
  expect(volume(plate)).toBeCloseTo(rows[2]!.measure!.after,2);expect(m.byId.get('R')?.machining).toBeUndefined();expect(validDefinition({...c,id:'cuts',name:'cut plate',family:'brace'})).toBe(true);
  console.log('PLATE',rows.map(q=>q.measure));
  if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/geometry-core-plate.k27',JSON.stringify({...p,joints:{...p.joints,'R:a':c}},null,2));
 });
 it.each(['missing','wrong-family','bad-contour','outside','entire','repeat'] as const)('blocks invalid machining atomically: %s',kind=>{
  const {p,c,ops}=plateFixture(),q=structuredClone(ops[0]!);
  if(!('offset'in q)||q.shape.kind!=='box')throw Error('fixture');
  const bad:CoreCut={...q,id:'bad'};if(!('offset'in bad)||bad.shape.kind!=='box')throw Error('fixture');
  if(kind==='missing')bad.target='missing';
  if(kind==='wrong-family')bad.family='CHS';
  if(kind==='outside')bad.offset=[0,500,0];
  if(kind==='entire'){bad.shape.w=1000;bad.shape.h=1000}
  if(kind==='bad-contour')Object.assign(bad,{shape:{kind:'polygon',pts:[[-10,-10],[10,10],[-10,10],[10,-10]],depth:20}});
  c.coreCuts=[q,bad];const m=build(p,c),b=m.joints.get('R:a')!.b!;expect(b.machiningEvidence.some(e=>e.status==='blocked')).toBe(true);expect(b.machiningEvidence.every(e=>e.status==='blocked')).toBe(true);expect(m.byId.get('R:a#K1')?.machining).toBeUndefined();
 });
});
