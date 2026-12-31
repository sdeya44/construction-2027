import {writeFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {buildStructure,defaultParams,generatorOf} from '../src/structures';
import {defaultLayout,cellKey,bayKey,colKey,kneeKey,trussDefault,purlinDistances,purlinDefault,parseLayout,type ShedLayout} from '../src/structures/shed-layout';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {refusals} from '../src/release';
import {buildEnvelope} from '../src/envelope';
import {axisDimensions} from '../src/app/view/axis-dimensions';
import {v3,dist} from '../src/core/vec';
import type {StructObj} from '../src/model/types';
import {shiftFirst} from '../src/app/actions';
const obj=(layout?:ShedLayout,params:StructObj['params']={}):StructObj=>({id:'S',gen:'shed',name:'Test shed',origin:v3(0,0,0),rot:0,params:{...defaultParams(generatorOf('shed')),span:10000,bays:[4000,5000,6000],height:6000,braced:'none',gable:false,girts:false,fly:0,flyCol:0,lines:0,hang:false,...params,...(layout?{layout:JSON.stringify(layout)}:{})}});
const built=(l?:ShedLayout,p:StructObj['params']={})=>buildStructure(obj(l,p));
const ids=(b:ReturnType<typeof built>,s:string)=>b.elems.filter(e=>e.id.includes(s));
describe('Structure Restore 8: actual native model, not an overlay',()=>{
 it('default/legacy layouts are identical in geometry and IDs; no warning',()=>{
  const a=built(),b=built(defaultLayout());expect(b.elems).toEqual(a.elems);expect(b.surfaces).toEqual(a.surfaces);expect(b.issues).toEqual([]);
 });
 it('asymmetric rafter cantilevers preserve column axes and extend the actual roof and purlins',()=>{
  const l=defaultLayout();l.left=1000;l.right=700;l.front=300;l.back=550;
  for(const roof of ['gable','mono']){
   const b=built(l,{roof}),r=b.elems.filter(e=>e.role==='rafter');const x=r.flatMap(q=>[q.a.x,q.b.x]);expect(Math.min(...x)).toBe(-1000);expect(Math.max(...x)).toBe(10700);
   expect(b.grid.x).toEqual([0,10000]);const p=b.elems.filter(e=>e.role==='purlin'),y=p.flatMap(q=>[q.a.y,q.b.y]);expect(Math.min(...y)).toBe(-300);expect(Math.max(...y)).toBe(15550);
   expect(Math.min(...b.surfaces.filter(s=>s.kind==='roof').flatMap(s=>s.q.map(q=>q.x)))).toBeLessThan(-1000);
  }
 });
 it('selects wall X, B, and truss per individual bay and selects roof X separately',()=>{
  const l=defaultLayout();l.customBracing=true;l.walls[cellKey(0,'0','1')]='B';l.walls[cellKey(1,'1','2')]='truss';l.walls[cellKey(0,'2','3')]='X';l.roofs[bayKey('1','2')]=true;
  const b=built(l);expect(ids(b,'/BW0.0.B')).toHaveLength(1);expect(ids(b,'/BW0.0.K')).toHaveLength(2);expect(ids(b,'/BW1.1.T.')).not.toHaveLength(0);expect(ids(b,'/BW0.2.')).toHaveLength(2);expect(ids(b,'/BW1.0.')).toHaveLength(0);
  expect(b.elems.filter(e=>e.id.startsWith('S/BR')).every(e=>e.a.y>=4000-100&&e.b.y<=9000+100)).toBe(true);expect(b.issues.filter(i=>i.severity==='error')).toEqual([]);
 });
 it('adds separately selected actual knee diagonals and per-frame editable truss',()=>{
  const l=defaultLayout();l.knees[kneeKey(0,'0',1)]=true;l.knees[kneeKey(1,'1',-1)]=true;l.roofTrusses['2']={...trussDefault(),depth:1300,panels:8,pattern:'pratt'};
  const b=built(l);expect(ids(b,'/KB')).toHaveLength(2);const a=ids(b,'/RT2.0.');expect(a.filter(e=>e.id.includes('.D'))).toHaveLength(8);expect(a.filter(e=>e.id.includes('.V'))).toHaveLength(7);expect(ids(b,'/RT1')).toHaveLength(0);
  const l2=structuredClone(l);l2.roofTrusses['2']!.panels=4;l2.roofTrusses['2']!.bottom='SHS100x5';const c=built(l2);expect(ids(c,'/RT2.0.D')).toHaveLength(4);expect(ids(c,'/RT2.0.B').every(e=>e.profile==='SHS100x5')).toBe(true);l2.roofTrusses['2']!.panels=5;expect(built(l2).issues.some(x=>x.code==='SHED_LAYOUT')).toBe(true);
 });
 it('omits the specified columns only and inserts a real support member or truss over surviving columns',()=>{
  const l=defaultLayout();l.omit[colKey(0,'1')]='beam';l.omit[colKey(1,'2')]='truss';const b=built(l);
  expect(ids(b,'/F1.C0')).toHaveLength(0);expect(ids(b,'/F2.C1')).toHaveLength(0);expect(ids(b,'/F0.C0')).toHaveLength(1);expect(ids(b,'/F3.C1')).toHaveLength(1);
  const T=ids(b,'/TR0.0.2')[0]!;expect(T.role).toBe('beam');expect(T.a.y).toBe(0);expect(T.b.y).toBe(9000);expect(ids(b,'/TR1.1.3.')).not.toHaveLength(0);expect(ids(b,'/E0.0')).toHaveLength(0);expect(ids(b,'/E0.1')).toHaveLength(0);expect(b.issues.filter(i=>i.severity==='error')).toEqual([]);
 });
 it('refuses wall bracing supported by omitted column and mixed transfer methods',()=>{
  const l=defaultLayout();l.customBracing=true;l.omit[colKey(0,'1')]='beam';l.omit[colKey(0,'2')]='truss';l.walls[cellKey(0,'0','1')]='X';const b=built(l);expect(b.issues.filter(i=>i.severity==='error')).toHaveLength(2);
 });
 it('validates equal, fixed and manual purlin distances; reverse datum and horizontal measurement',()=>{
  const p=purlinDefault();p.first=100;p.last=100;p.step=1400;p.mode='even';const r=purlinDistances(p,4400,1,80);expect(r.error).toBeUndefined();expect(r.stations).toEqual([100,1500,2900,4300]);
  p.mode='fixed';p.step=1200;expect(purlinDistances(p,4400,1,80).stations).toEqual([100,1300,2500,3700,4300]);p.mode='manual';p.stations='100 1100 1800';p.measure='horizontal';p.start='ridge';expect(purlinDistances(p,4400,.8,80).stations).toEqual([2150,3025,4275]);p.stations='100 110';expect(purlinDistances(p,4400,1,80).error).toBeDefined();
 });
 it('actually changes purlin stations and stock members, including independent start/end projection',()=>{
  const l=defaultLayout();l.stock=10000;l.front=200;l.back=500;l.purlins.L={...purlinDefault(),mode:'manual',measure:'horizontal',stations:'200 1500 3300 4700'};l.purlins.R={...purlinDefault(),mode:'manual',measure:'horizontal',stations:'200 2200 4600'};
  const b=built(l),L=ids(b,'/PL0.'),R=ids(b,'/PR0.');expect(new Set(L.map(x=>x.a.x)).size).toBe(4);expect(new Set(R.map(x=>x.a.x)).size).toBe(3);expect([...L,...R].every(x=>dist(x.a,x.b)<=10000.1)).toBe(true);expect(b.issues.filter(i=>i.severity==='error')).toEqual([]);
  l.stock=3000;expect(built(l).issues.some(i=>i.code==='SHED_STOCK')).toBe(true);
 });
 it('keys choices to stable frame ids instead of indexed position on add first',()=>{
  const l=defaultLayout();l.knees[kneeKey(0,'1',1)]=true;const O=obj(l),B=buildStructure(O);const a=ids(B,'/KB1.0.R')[0]!;const q=shiftFirst(O,'bays',true);const c=ids(buildStructure(q),'/KB1.0.R')[0]!;expect(c.a).toEqual(a.a);
 });
 it('rejects malformed or obsolete options without silent production release',()=>{
  expect(parseLayout('{"version":1,"left":-3}').error).toBeDefined();const l=defaultLayout();l.omit[colKey(0,'nope')]='beam';expect(built(l).issues.some(x=>x.severity==='error')).toBe(true);
  const p=newProject('restore');l.omit={};l.left=500;p.objects=[obj(l,{bays:[4000],braced:'none'})];p.autoConnect=false;const m=derive(p,true);expect(m.elems.some(e=>e.a.x===-500)).toBe(true);expect(m.issues.some(e=>e.code==='SHED_REVIEW')).toBe(true);expect(refusals({kind:'production',p,m,env:buildEnvelope(p,m.surfaces),current:()=>p})[0]?.code).toBe('OPEN_CHECKS');
 });
 it('reports actual consecutive grid dimensions in 3D and elevation, independent of names or order',()=>{
  const g={x:[{label:'B',pos:5000},{label:'A',pos:0},{label:'C',pos:12000}],y:[{label:'2',pos:6400},{label:'1',pos:0}],levels:[]};
  expect(axisDimensions(g,{k:'3d'},1000).map(d=>d.text)).toEqual(['5.00 m','7.00 m','6.40 m']);expect(axisDimensions(g,{k:'y',at:0},1000).map(d=>d.text)).toEqual(['5.00 m','7.00 m']);expect(axisDimensions({...g,x:[{label:'A',pos:0},{label:'B',pos:5005}]},{k:'y',at:0},1000)[0]!.text).toBe('5.005 m');
 });
});

it('writes valid native start and restored example projects',()=>{
 const p=newProject('סככה - עריכה לפי צירים');
 p.objects=[{...obj(undefined,{span:10000,bays:[4000,5000,6000],height:6000,column:'HEA240',rafter:'IPE300',purlin:'Z200x80x20x2',eave:'RHS120x80x5'}),name:'סככה 10 × 15 מ׳'}];
 if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/structure-restore-start.k27',JSON.stringify(p,null,2));
 const q=structuredClone(p),l=defaultLayout();l.left=900;l.right=600;l.front=300;l.back=450;l.customBracing=true;l.walls[cellKey(0,'0','1')]='B';l.walls[cellKey(1,'1','2')]='truss';l.roofs[bayKey('0','1')]=true;l.knees[kneeKey(0,'0',1)]=true;l.roofTrusses['3']={...trussDefault(),depth:1500,pattern:'pratt',panels:8};l.omit[colKey(0,'2')]='beam';l.transferBeam='IPE450';l.purlins.L={...purlinDefault(),mode:'even',first:200,last:200};l.purlins.R={...purlinDefault(),mode:'fixed',first:180,last:180,step:1100};
 q.meta.name='סככה מורחבת - ביקורת גאומטריה';q.objects[0]!.params.layout=JSON.stringify(l);
 const b=buildStructure(q.objects[0]!); expect(b.issues.filter(i=>i.severity==='error')).toEqual([]);if(process.env.KAYAN_WRITE_DEMO==='1')writeFileSync('examples/structure-restore-demo.k27',JSON.stringify(q,null,2));
});
