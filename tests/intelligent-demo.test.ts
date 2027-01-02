import {it,expect} from 'vitest';
import {writeFileSync} from 'node:fs';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {TEMPLATES} from '../src/connect/templates';
import {surfaces} from '../src/connect/comps';
import {datumCatalog,relationSymbol,measureRelation,relationResult,type Datum} from '../src/connect/geometry-relations';
import {fitSymbol} from '../src/connect/end-fits';
import {dot,sub,v3} from '../src/core/vec';
import type {ConnChoice,GeometryConstraint,GeometryRelation,EndFit} from '../src/model/types';
it('builds the shipped demonstration at two real section sizes',()=>{
 const p=newProject();p.meta.name='KAYAN 2.0 | מחבר חכם - IPE300 ו-IPE330';p.elements=[
  {id:'C',role:'column',profile:'HEB300',a:v3(0,0,0),b:v3(0,0,5000)},{id:'B',role:'beam',profile:'IPE300',a:v3(0,0,2500),b:v3(5000,0,2500)},
  {id:'C2',role:'column',profile:'HEB300',a:v3(0,7000,0),b:v3(0,7000,5000)},{id:'B2',role:'beam',profile:'IPE330',a:v3(0,7000,2500),b:v3(5000,7000,2500)}];
 p.joints={'B:a':{type:'fin'},'B2:a':{type:'fin'}};
 const original=derive(p).joints.get('B:a')!,c=TEMPLATES.find(t=>t.key==='flangePlates')!.make(original.site);
 p.joints['B:a']=c;const j=derive(p).joints.get('B:a')!,ds=datumCatalog(j.b!,surfaces(j.b!)),source=ds.find(d=>d.ref.key==='sec.top')!,a=ds.find(d=>d.ref.kind==='surface'&&d.ref.key.startsWith('P1')&&Math.abs(dot(sub(d.o,source.o),source.dir))<.001)!;
 const bolt=ds.find(d=>d.ref.kind==='framePoint'&&d.ref.key==='B2')!,edge=ds.filter(d=>d.ref.kind==='plateEdge'&&d.ref.key==='P3').sort((a,b)=>Math.abs(dot(b.dir,j.b!.frames.B2!.frame.x))-Math.abs(dot(a.dir,j.b!.frames.B2!.frame.x)))[0]!;
 const measured=measureRelation({a:bolt.ref,b:edge.ref,type:'offset',offset:0,linearTol:.1,angleTol:.1},bolt,edge).distance!;
 const host=ds.find(d=>d.ref.kind==='surface'&&d.ref.key==='main.near')!,cut=j.b!.cuts.find(d=>d.memberId===j.site.sec.id)!;
 const sign=dot(sub(cut.plane.point,host.o),host.dir)/Number(j.params.gap);expect(Math.abs(sign)).toBeCloseTo(1);
 const r=(id:string,label:string,a:Datum,b:Datum,type:GeometryRelation['type'],offset:number,drive:string):GeometryConstraint=>({id,label,expr:relationSymbol(id,'mounted'),relation:{a:a.ref,b:b.ref,type,offset,linearTol:.1,angleTol:.1,drive,motion:'mounted'}});
 const fit:EndFit={id:'EndFit',owner:'sec',source:host.ref,offset:sign>0?'gap':'-gap'};
 const rule1=r('PlateTop','פלטת אגף עליון צמודה לאגף הקורה',a,source,'coincident',0,'P1');
 const rule2=r('BoltGroup','מרכז קבוצת ברגים במרחק משפת פלטת הגוף',bolt,edge,'offset',measured,'B2');
 const ch:ConnChoice={...c,label:'KAYAN 2.0 | פלטות אגף וגוף חכמות',endFits:[fit],constraints:[rule1,rule2,{id:fit.id,label:'חיתוך קצה לפי פאת העמוד ומרווח',expr:fitSymbol(fit.id)}]};
 p.joints['B:a']=ch;p.joints['B2:a']=structuredClone(ch);
 const m=derive(p);for(const id of ['B:a','B2:a']){const q=m.joints.get(id)!;expect(q.b!.compErrors,JSON.stringify(q.b!.compErrors)).toEqual({});expect(q.b!.poseEvidence.P1).toBeTruthy();expect(q.b!.poseEvidence.B2).toBeTruthy();expect(q.b!.fitEvidence.EndFit?.ok).toBe(true);for(const r of [rule1,rule2])expect(relationResult(q.b!,surfaces(q.b!),r).ok).toBe(true)}
 if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/intelligent.k27',JSON.stringify(p,null,2));
});
