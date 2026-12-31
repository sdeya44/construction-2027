import {buildParts} from '../geometry/parts';
import type {DerivedModel,FabPart} from '../model/types';
import type {Fabrication} from './marks';

// Never infer the expected inventory from the lists being audited.
const origin=new WeakMap<Fabrication,DerivedModel>();
export function bindModel(f:Fabrication,m:DerivedModel){
 origin.set(f,m);
 return f;
}
export function auditParts(f:Fabrication,m=origin.get(f)) {
 const errors:string[]=[];
 if(!m)return ['לא נמצא מודל להשוואת חלקי הייצור'];
 const expected=new Map<string,FabPart>();
 for(const p of buildParts(m.members)){
  if(expected.has(p.id))errors.push(p.id+' • מזהה כפול במודל');
  expected.set(p.id,p);
 }
 function compare(rows:FabPart[],label:string){
  const found=new Set<string>();
  for(const p of rows){
   const b=expected.get(p.id);
   if(found.has(p.id))errors.push(p.id+' • כפילות ב'+label);
   found.add(p.id);
   if(!b)errors.push(p.id+' • חלק עודף ב'+label);
   else if(p.memberId!==b.memberId||p.index!==b.index||p.profile!==b.profile||p.material!==b.material||
     !(['length','t0','t1'] as const).every(k=>Math.abs(p[k]-b[k])<=1e-6))
     errors.push(p.id+' • נתוני החלק שונים מהמודל ב'+label);
  }
  for(const id of expected.keys())if(!found.has(id))errors.push(id+' • חסר ב'+label);
 }
 compare(m.parts,'רשימת המודל');
 compare(f.parts,'רשימת הייצור');
 compare([...f.byPart.values()],'מפת החלקים');
 const seen=new Set<string>(),assemblies=new Set<string>(),marks=new Map<string,string>();
 for(const a of f.assemblies){
  if(assemblies.has(a.id))errors.push(a.id+' • מכלול כפול');
  assemblies.add(a.id);
  if(!a.parts.includes(a.main))errors.push(a.id+' • חסר חלק ראשי');
  if(marks.has(a.mark)&&marks.get(a.mark)!==a.signature)errors.push(a.mark+' • סימון משותף למכלולים שונים');
  marks.set(a.mark,a.signature);
  for(const id of a.parts){
   if(seen.has(id)||f.byPart.get(id)?.assembly!==a.id)errors.push(id+' • שיוך שגוי או כפול');
   seen.add(id);
  }
 }
 for(const p of f.parts)if(f.byPart.get(p.id)!==p||!(p.length>0&&Number.isFinite(p.length)&&Number.isFinite(p.weight)&&p.weight>0))errors.push(p.id+' • נתוני חלק חסרים או לא תקינים');
 for(const id of expected.keys())if(!seen.has(id))errors.push(id+' • חסר במכלולים');
 return errors;
}
