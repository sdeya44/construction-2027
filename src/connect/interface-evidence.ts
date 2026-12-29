/** Diagnostic geometry evidence, distinct from structural design and installation. */
import {spans} from '../geometry/walls';
import {withCut} from './comps';
import {localOwner} from './feature-keys';
import type {JointBuilder} from './builder';
export interface InterfaceTrace {
 id:string;status:'match'|'mismatch'|'not-tested';expected:string[];measured:{part:string;from:number;to:number}[];grip:number;span?:number;reason?:string;
}
export interface InterfaceEvidence {bolts:InterfaceTrace[];welds:{id:string;a:string;b:string;length:number;throat:number;seamSamples:number;status:'record-only'|'invalid'}[];limitations:string[]}
export function interfaceEvidence(b:JointBuilder):InterfaceEvidence{
 const ms=[b.site.sec,b.site.main,b.site.sec2,b.site.mate].flatMap(m=>m?[withCut(b,m)]:[]).concat(b.parts.filter(p=>p.kind==='plate'||p.kind==='cleat'));
 const bodies=[...new Map(ms.map(m=>[m.id,m])).values()],ids=new Set(bodies.map(m=>m.id)),own=(id:string)=>localOwner(b,id);
 const bolts:InterfaceTrace[]=b.bolts.map(q=>{
  const expected=[...new Set(q.holesIn)].map(own),out:InterfaceTrace={id:q.id,status:'not-tested',expected,measured:[],grip:q.grip};
  if(q.standard==='עוגן'||q.head||q.rod){out.reason='עוגן או מוט: מודל אחיזה נפרד';return out;}
  if(b.slots.length||b.copes.length||b.cuts.some(c=>c.saddle)){out.reason='נדרשת עקיבה במוצק לאחר חריץ/חיתוך מורכב';return out;}
  try{
   const actual=bodies.flatMap(m=>spans(m,q.p,q.axis)).filter(s=>s.t1>.05&&s.t0<q.grip-.05).sort((a,c)=>a.t0-c.t0);
   const first=actual[0],last=actual.at(-1),measured=actual.map(s=>({part:own(s.id),from:s.t0,to:s.t1})),owners=[...new Set(measured.map(s=>s.part))];
   out.measured=measured;if(first&&last)out.span=last.t1-first.t0;
   // Hollow profiles can provide two intervals and approved gaps; do not
   // silently collapse layers, or label a void as steel.
   const same=owners.length===expected.length&&owners.every(x=>expected.includes(x)),ends=!!first&&!!last&&Math.abs(first.t0)<=.75&&Math.abs(last.t1-q.grip)<=.75,overlap=actual.some((s,i)=>i>0&&s.t0<actual[i-1]!.t1-.75);
   out.status=same&&ends&&!overlap?'match':'mismatch';if(out.status==='mismatch')out.reason='אי התאמת בעלות, היקף אחיזה או חפיפה בעקיבת קו; בדיקת אבחון בלבד';return out;
  }catch(e){out.reason=(e as Error).message;return out;}
 });
 const welds=b.welds.map(w=>({id:w.id,a:own(w.between[0]),b:own(w.between[1]),length:w.length,throat:w.a,seamSamples:w.seam?.length??0,status:(w.between[0]!==w.between[1]&&w.between.every(x=>ids.has(x))&&Number.isFinite(w.length)&&w.length>0&&Number.isFinite(w.a)&&w.a>0?'record-only':'invalid') as 'record-only'|'invalid'}));
 return {bolts,welds,limitations:['עקיבת ציר אנליטית לפני חיסור הקדח, לאחר חיתוכים מישוריים של הצומת. אינה בדיקת מרווח כלי או קוטר קדח אמיתי.','פער בין שכבות נשמר במדידה ואינו מאושר אוטומטית.','רשומות ריתוך אינן הוכחת רציפות תפר, רווח שורש או חוזק.']};
}
