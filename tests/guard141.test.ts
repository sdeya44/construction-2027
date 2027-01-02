import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {v3} from '../src/core/vec';
import {computeFabrication,commitNumbering} from '../src/fab/marks';
import {auditParts} from '../src/fab/one';
import {approvalOf,makeApproval} from '../src/approval';
import {parseProject} from '../src/app/files';
import {buildEnvelope} from '../src/envelope';
import {openRelease,verifyOutput} from '../src/release';
import {closed,proj} from './results';
const who={by:'TEST ONLY',license:'',ref:'simulation'};
function blanks(){
 const p=newProject();p.settings.markTol=10;
 p.elements=[200,204,208].map((n,i)=>({id:'B'+i,role:'beam',profile:'PL100x10',a:v3(0,i*2000,3000),b:v3(n,i*2000,3000)}));
 return p;
}
function shed(){
 const p=proj('shed');p.objects[0].params.bays=[5000];return p;
}
function ready(){
 const p=closed(shed());p.approval=makeApproval(p,who,[]);
 const m=derive(p),fab=computeFabrication(p,m);
 return {kind:'production' as const,p,m,fab,current:()=>p,env:buildEnvelope(p,m.surfaces)};
}
describe('ONE 14.1 release invariants',()=>{
 it('ignores legacy tolerance and rejects old or missing output approvals even on re-open',()=>{
  const p=blanks(),a=makeApproval(p,who,[]);
  expect(computeFabrication(p,derive(p)).parts.map(x=>x.length)).toEqual([200,204,208]);
  for(const fabricationKey of [undefined,'one-14.0/old','one-14.1-w2/wrong']){
   const q=parseProject(JSON.stringify({...p,approval:{...a,fabricationKey}}));
   expect(approvalOf(q)).toBeNull();
  }
  expect(approvalOf(parseProject(JSON.stringify({...p,approval:a})))).toEqual(a);
 });
 it('finds a missing part even when the derived lists all agree',()=>{
  const p=blanks(),m=derive(p),f=computeFabrication(p,m),lost=f.parts.pop()!;
  f.byPart.delete(lost.id);f.assemblies=f.assemblies.filter(a=>a.id!==lost.assembly);
  m.parts=m.parts.filter(x=>x.id!==lost.id);
  expect(auditParts(f).join()).toContain(lost.id);
 });
 it('requires fresh approval even after all other checks were closed',()=>{
  const r=ready();r.p.approval={...r.p.approval!,fabricationKey:undefined};
  expect(()=>openRelease(r)).toThrow(/אישור/);
 });
 it('blocks changed hole content in a stamped output',()=>{
  const r=ready();r.fab.parts.find(p=>p.holes.length)!.holes[0].d+=1;
  expect(()=>openRelease(r)).toThrow(/תוצרי הייצור/);
 });
 it('blocks loss at handoff after initial release',()=>{
  const r=openRelease(ready());verifyOutput(r);
  const a=r.fab.assemblies.pop()!;
  for(const id of a.parts)r.fab.byPart.delete(id);
  r.fab.parts=r.fab.parts.filter(p=>p.assembly!==a.id);
  expect(()=>verifyOutput(r)).toThrow(/חסר/);
 });
 it('changes registered weld identity at 25mm, while a rigid translation leaves identity intact',()=>{
  const p=shed(),m=derive(p),f=computeFabrication(p,m);
  const w=m.connections.flatMap(c=>c.welds).find(w=>w.location==='shop'&&w.between.every(id=>f.parts.some(x=>x.memberId===id)))!;
  const a=f.assemblies.find(a=>a.parts.includes(f.parts.find(x=>x.memberId===w.between[0])!.id))!;
  const shifted=structuredClone(p);shifted.objects[0].origin=v3(1000,2000,0);
  expect(computeFabrication(shifted,derive(shifted)).assemblies.find(x=>x.id===a.id)?.signature).toBe(a.signature);
  p.marks=commitNumbering(p,f);
  w.from={...w.from,x:w.from.x+25};w.to={...w.to,x:w.to.x+25};
  const b=computeFabrication(p,m).assemblies.find(x=>x.id===a.id)!;
  expect(b.signature).not.toBe(a.signature);expect(b.mark).not.toBe(a.mark);
 });
});
import {steelManifest} from '../src/fab/manifest';
import {productionZip} from '../src/drawing/set';
import {unzipSync,strFromU8} from 'fflate';
it('tracks every occurrence to a DXF and rejects missing profile files',async()=>{
 const r=openRelease(ready());
 const z=unzipSync(await productionZip(r,{drawings:false,lists:false,nest:false,profiles:true,plates:true,gutters:false,ifc:false}));
 const a=JSON.parse(strFromU8(z['00-steel-parts.json']));
 expect(a.parts.length).toBe(r.fab.parts.length);
 expect(a.parts.every((x:{dxf:string})=>z[x.dxf]?.length)).toBe(true);
 expect(()=>steelManifest(r,{profiles:true,plates:false},[],{})).toThrow(/DXF/);
});
