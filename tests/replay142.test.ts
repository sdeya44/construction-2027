import {mkdirSync} from 'node:fs';mkdirSync('verify/one142',{recursive:true});
import {appendFileSync,writeFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {derive} from '../src/connect/engine';
import {coreDemoProject,slottedCoreExample} from '../src/app/core-demo';
import type {Project} from '../src/model/types';
import {readFileSync} from 'node:fs';
import {openCoreReview} from '../src/fab/core-review';
import {commitNumbering,computeFabrication} from '../src/fab/marks';
import {refusals} from '../src/release';
import {buildEnvelope} from '../src/envelope';
const plateProject=()=>JSON.parse(readFileSync('examples/geometry-core-plate.k27','utf8')) as Project;
const slotProject=()=>{const p=coreDemoProject();p.joints['R:a']=slottedCoreExample(derive(p,true).joints.get('R:a')!);return p};
const open=(p:Project)=>{const m=derive(p,true);return {m,r:openCoreReview({p,m,current:()=>p})}};
import {DEFAULT_NEST,nestPlates,nestParts} from '../src/fab/nesting';
import {faceViews} from '../src/fab/cutfiles';
import {checkReviewDxf,coreReviewZip} from '../src/fab/core-review-output';
import {unzipSync} from 'fflate';
import {parseProject} from '../src/app/files';
for(const [name,project] of [['plate',plateProject()],['slot',slotProject()]] as const)it(name,async()=>{
const p=parseProject(JSON.stringify(project)),{m,r}=open(p),q=r.parts[0]!,f=computeFabrication(p,m),b=f.byPart.get(q.id+'.P1')!,z=unzipSync(await coreReviewZip(r));
let raw;try{raw=name==='plate'?nestParts(m,f).filter(t=>t.mark===b.mark).map(t=>[t.poly.length,t.holes.length+(t.openings?.length??0),t.area]):faceViews(b,m).map(t=>[t.name,t.slots.length,t.holes.length])}catch(e){raw=String(e)}
writeFileSync('verify/one142/'+name+'-review.zip',await coreReviewZip(r));
const rawDxf=Object.keys(z).find(k=>k.endsWith('.dxf'));
const dxf=rawDxf?new TextDecoder().decode(z[rawDxf]).replaceAll('\r',''):'';
const openings=dxf.split('POLYLINE\n8\nREVIEW_OPENING\n').length-1;
expect(b.weight).toBeCloseTo(q.netKg,8);
expect(refusals({p,m,env:buildEnvelope(p,m.surfaces),kind:'production',current:()=>p})[0]?.code).toBe('OPEN_CHECKS');
expect(b.mark).toMatch(name==='plate'?/^pl[0-9]+$/:/^br[0-9]+$/);
const again=parseProject(JSON.stringify({...p,marks:commitNumbering(p,f)}));
const saved=computeFabrication(again,derive(again,true)).byPart.get(b.id)!;
expect(saved.mark).toBe(b.mark);expect(saved.provisional).toBe(false);
expect(z['workshop-review.json']).toBeTruthy();
if(name==='plate'){
 expect(openings).toBe(3);
 expect(()=>checkReviewDxf(dxf.replace('REVIEW_OPENING\n66','REVIEW_OUTLINE\n66'),q)).toThrow();
 const n=nestParts(m,f).find(t=>t.mark===b.mark)!;
 expect(n.openings).toHaveLength(3);expect(n.area).toBeCloseTo(9406.948,3);
 const item=nestPlates([n],{...DEFAULT_NEST,sheetW:100,sheetH:280}).sheets[0]!.items[0]!;
 expect(item.openings).toHaveLength(3);expect(item.rot%180).toBe(90);
}else{
 const v=faceViews(b,m);expect(v).toHaveLength(4);
 expect(v.map(t=>t.slots.length)).toEqual([1,1,0,0]);expect(rawDxf).toBeUndefined();
}

appendFileSync('verify/one142/out.ndjson',JSON.stringify({name,openings,kind:b.kind,signaturePrefix:b.signature.split("|")[0],id:q.id,sections:q.sections.map(s=>s.kind),flat:q.flat?.loops.length,flatArea:q.flat?.area,raw,mark:b.mark,weight:b.weight,kg:q.netKg,files:Object.keys(z),gate:refusals({p,m,env:buildEnvelope(p,m.surfaces),kind:'production',current:()=>p})})+'\n');
})

it('does not silently flatten a blind pocket',async()=>{
 const p=parseProject(readFileSync('examples/fabrication-core-blind.k27','utf8')), {m,r}=open(p);
 expect(()=>nestParts(m,computeFabrication(p,m))).toThrow();
 const z=unzipSync(await coreReviewZip(r));expect(Object.keys(z).some(k=>k.endsWith('.dxf'))).toBe(false);
 expect(JSON.parse(new TextDecoder().decode(z['workshop-review.json'])).excluded.length).toBeGreaterThan(0);
});
