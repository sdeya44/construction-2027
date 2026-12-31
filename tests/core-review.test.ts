import {describe,it,expect} from 'vitest';
import {derive} from '../src/connect/engine';
import {coreDemoProject,slottedCoreExample} from '../src/app/core-demo';
import type {Project,CoreCut,Member} from '../src/model/types';
import {readFileSync} from 'node:fs';
import {openCoreReview,reviewCorePart,assertCoreReview,coreMarkKey} from '../src/fab/core-review';
import {computeFabrication} from '../src/fab/marks';
import {machiningMeasures,inspectSolid} from '../src/geometry/kernel';
import {v3,cross,dot,sub} from '../src/core/vec';
import {refusals} from '../src/release';
import {buildEnvelope} from '../src/envelope';
const plateProject=()=>JSON.parse(readFileSync('examples/geometry-core-plate.k27','utf8')) as Project;
const slotProject=()=>{const p=coreDemoProject();p.joints['R:a']=slottedCoreExample(derive(p,true).joints.get('R:a')!);return p};
const open=(p:Project)=>{const m=derive(p,true);return {m,r:openCoreReview({p,m,current:()=>p})}};
const signedVol=(v:number[],t:number[])=>{let vol=0;const p=(i:number)=>v3(v[i*3],v[i*3+1],v[i*3+2]);const o=p(0);for(let i=0;i<t.length;i+=3)vol+=dot(sub(p(t[i]!),o),cross(sub(p(t[i+1]!),o),sub(p(t[i+2]!),o)))/6;return vol};
describe('Fabrication core review',()=>{
 it('proves the three-hole plate by re-extrusion with two-sided volume difference and actual contours',()=>{
  const p=plateProject(),{m,r}=open(p),q=r.parts[0]!,f=q.flat!;
  expect(r.parts.length).toBe(1);expect(f.ok).toBe(true);expect(f.loops.length).toBe(4);expect(f.thickness).toBeCloseTo(10,7);expect(f.area).toBeCloseTo((100000-2800-1130.5192165-2000)/10,5);
  expect(f.extra+f.missing).toBeLessThan(f.tolerance);expect(signedVol(q.mesh.verts,q.mesh.faces)).toBeCloseTo(q.netVolume,4);
  expect(computeFabrication(p,m).byPart.get(q.id+'.P1')!.weight).toBeCloseTo(q.netKg,9);expect(q.sections[0]!.kind).toBe('verified-flat');
  console.log('FLAT',JSON.stringify({volume:q.netVolume,netKg:q.netKg,holes:f.loops.length-1,error:f.extra+f.missing,tolerance:f.tolerance,area:f.area}));
 });
 it('recognizes a blind pocket as nonflat instead of exporting its midplane as a cut file',()=>{
  const p=plateProject(),c=p.joints['R:a']!,q:CoreCut={id:'blind',label:'blind pocket',target:'K1',datum:{kind:'plate',owner:'K1'},offset:[35,25,4],rotation:0,shape:{kind:'box',w:8,h:8,depth:4},pieces:1};c.coreCuts!.push(q);
  const {r}=open(p),s=r.parts[0]!,f=s.flat!;expect(f.ok).toBe(false);expect(f.extra+f.missing).toBeGreaterThan(100);expect(s.sections.length).toBe(3);expect(s.sections[0]!.kind).toBe('unverified-flat');console.log('BLIND',f.extra,f.missing,f.tolerance);
 });
 it('extracts four actual wall sections and one cross section for slotted RHS; no flattening claim',()=>{
  const p=slotProject(),{m,r}=open(p),s=r.parts[0]!;
  expect(s.flat).toBeUndefined();expect(s.sections.filter(q=>q.kind==='wall-section')).toHaveLength(4);expect(s.sections.every(q=>q.area>0)).toBe(true);expect(s.netVolume).toBeCloseTo(machiningMeasures(m.byId.get('R')!).at(-1)!.after,4);expect(s.stockVolume-s.netVolume).toBeCloseTo(s.removed,4);
  expect(signedVol(s.mesh.verts,s.mesh.faces)).toBeCloseTo(s.netVolume,3);console.log('SLOT',s.sections.map(q=>({id:q.id,area:q.area,loops:q.loops.length,plane:q.plane})),s.netKg);
 });
 it('mark changes on cut size; tolerance grouping cannot reuse the pre-cut mark',()=>{
  const p=plateProject(),q=structuredClone(p),m=derive(p,true);const a=computeFabrication(p,m).byPart.get('R:a#K1.P1')!;
  const first=q.joints['R:a']!.coreCuts![0]!;if(first.shape.kind==='box')first.shape.w=24;q.settings.markTol=20;
  const b=computeFabrication(q,derive(q,true)).byPart.get('R:a#K1.P1')!;
  expect(a.signature).not.toBe(b.signature);expect(a.legacySignature).toBeUndefined();expect(b.weight).toBeLessThan(a.weight);
  const member=m.byId.get('R:a#K1')!;expect(coreMarkKey({...member,id:'other'} as Member)).not.toBe(coreMarkKey(member));
 });
 it('blocks stale/rejected model, legacy and production output; validates actual source object',()=>{
  const p=slotProject(),m=derive(p,true);let current=p;
  const r=openCoreReview({p,m,current:()=>current});assertCoreReview(r);current=structuredClone(p);expect(()=>assertCoreReview(r)).toThrow();
  expect(()=>openCoreReview({p:current,m,current:()=>current})).toThrow();
  for(const kind of ['draft','production'] as const)expect(refusals({kind,p,m,env:buildEnvelope(p,m.surfaces),current:()=>p})).not.toHaveLength(0);
  p.joints['R:a']!.coreCuts![0]!.target='missing';const bad=derive(p,true);expect(()=>openCoreReview({p,m:bad,current:()=>p})).toThrow();
 });
 it('uses a true local right-hand coordinate system and preserves volume under rigid frame projection',()=>{
  const p=slotProject(),m=derive(p,true).byId.get('R')!,r=reviewCorePart(m),q=inspectSolid(m,{origin:m.start,x:r.frame.y,y:r.frame.n,n:r.frame.x});
  expect(q.volume).toBeCloseTo(r.netVolume,5);
  expect(()=>inspectSolid(m,{origin:m.start,x:r.frame.y,y:r.frame.n,n:v3(0,0,0)})).toThrow();
 });
});

import { coreReviewPdf,coreReviewZip,reviewFlatDxf,reviewObj,reviewCsv,reviewJson,clipSegment,loopArea } from '../src/fab/core-review-output';
import { unzipSync,strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import DxfParser from 'dxf-parser';
import {writeFileSync} from 'node:fs';
describe('Review file evidence',()=>{
 it('writes an actual 1:1 polygonal DXF only for proven flat material, with explicit review layers',()=>{
  const {r}=open(plateProject()),q=r.parts[0]!,d=reviewFlatDxf(r,q),parsed=new DxfParser().parseSync(d)!;
  const polys=parsed.entities!.filter(e=>e.type==='POLYLINE') as unknown as {vertices:{x:number;y:number}[];layer:string;shape:boolean}[];
  expect(polys).toHaveLength(4);expect(polys.filter(p=>p.layer==='REVIEW_OPENING')).toHaveLength(3);expect(polys.filter(p=>p.layer==='REVIEW_OUTLINE')).toHaveLength(1);
  const area=polys.reduce((sum,p)=>sum+loopArea(p.vertices.map(v=>[v.x,v.y])),0);expect(area).toBeCloseTo(q.flat!.area,5);
  expect(d).toContain('NOT FOR FABRICATION');expect(q.flat!.ok).toBe(true);
  expect(()=>reviewFlatDxf(r,open(slotProject()).r.parts[0]!)).toThrow();
  const p=plateProject();p.joints['R:a']!.coreCuts!.push({id:'blind',label:'blind',target:'K1',datum:{kind:'plate',owner:'K1'},offset:[35,25,4],rotation:0,shape:{kind:'box',w:8,h:8,depth:4},pieces:1});
  const blind=open(p).r;expect(()=>reviewFlatDxf(blind,blind.parts[0]!)).toThrow();
 });
 it('creates actual PDF sections, OBJ and JSON, CSV, DXF from the same immutable review',async()=>{
  for(const [name,p] of [['plate',plateProject()],['slot',slotProject()]] as const){
   const {r}=open(p),q=r.parts[0]!,file=await coreReviewZip(r),entries=unzipSync(file);
   const pdf=await PDFDocument.load(entries['geometry-review.pdf']!);expect(pdf.getPageCount()).toBe(1+q.sections.length);
   expect(Object.keys(entries).some(k=>k.endsWith('.dxf'))).toBe(!!q.flat?.ok);
   expect(strFromU8(entries['geometry-review.json']!)).toEqual(reviewJson(r));expect(strFromU8(entries['net-material.csv']!)).toEqual(reviewCsv(r));
   const obj=Object.keys(entries).find(k=>k.endsWith('.obj'))!;expect(strFromU8(entries[obj]!)).toEqual(reviewObj(r,q));expect(strFromU8(entries[obj]!).split('\n').filter(l=>l.startsWith('v '))).toHaveLength(q.mesh.verts.length/3);
   expect(Object.isFrozen(r.parts[0]!.mesh.verts)).toBe(true);
   expect(await coreReviewPdf(r)).toBeInstanceOf(Uint8Array);
   if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('docs/fabrication-core/'+name+'-review.zip',file);if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('docs/fabrication-core/'+name+'-review.pdf',entries['geometry-review.pdf']!);
   console.log('REVIEW',name,'pages',pdf.getPageCount(),'files',Object.keys(entries));
  }
 });
 it('clips detail lines rather than inventing closing edges',()=>{
  expect(clipSegment([-1,1],[3,1],{x0:0,x1:2,y0:0,y1:2})).toEqual([[0,1],[2,1]]);
  expect(clipSegment([-2,-1],[-1,3],{x0:0,x1:2,y0:0,y1:2})).toBeUndefined();
 });
});
