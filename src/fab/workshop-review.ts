import {computeFabrication} from './marks';
import {computeBom,cutPlans} from './bom';
import {faceViews} from './cutfiles';
import {auditParts} from './coverage';
import {reviewContext,REVIEW_STATUS,type CoreReview} from './core-review';
import {nestParts,nestPlates,type NestSheet,type Pt} from './nesting';
import {erectionSequence} from './sequence';

function build(r:CoreReview){
 const {m,p}=reviewContext(r),fab=computeFabrication(p,m);
 const errors=auditParts(fab,m);
 if(errors.length)throw Error(errors.slice(0,4).join(' • '));
 const skipped=new Map<string,string>();
 const plates=nestParts(m,fab,skipped);
 const {sheetW,sheetH,nestMargin}=p.settings;
 if(![sheetW,sheetH,nestMargin].every(Number.isFinite)||sheetW<=0||sheetH<=0||sheetW*sheetH>5e8||Math.max(sheetW,sheetH)>50000||nestMargin<0)throw Error('יש לבדוק את מידות הלוח והשוליים');
 const nest=nestPlates(plates,{sheetW,sheetH,margin:nestMargin,kerf:2,rotate:true,cell:5});
 const items=nest.sheets.flatMap(s=>s.items);
 for(const a of plates){
  const placed=items.filter(t=>t.mark===a.mark);
  if(placed.length+nest.unplaced.filter(q=>q.mark===a.mark).reduce((n,x)=>n+x.qty,0)!==a.qty)throw Error(a.mark+' • כמות פריסה שגויה');
  for(const x of placed){
   if(x.openings?.length!==a.openings?.length||x.holes.length!==a.holes.length)throw Error(a.mark+' • חסר פתח בפריסה');
   if(a.openings){
    const area=(pts:Pt[])=>Math.abs(pts.reduce((v,t,i)=>{const u=pts[(i+1)%pts.length]!;return v+t.x*u.y-t.y*u.x},0)/2);
    if(Math.abs(area(x.poly)-x.openings!.reduce((v,l)=>v+area(l),0)-a.area)>.001)throw Error(a.mark+' • שטח הפריסה אינו תואם');
   }
  }
 }
 const assemblies=new Map(fab.assemblies.map(a=>[a.id,a.mark]));
 const index=fab.parts.map(t=>({id:t.id,member:t.memberId,mark:t.mark,assembly:assemblies.get(t.assembly),provisional:t.provisional,profile:t.profile,material:t.material,length:t.length,kg:t.weight}));
 const parts=r.parts.map(q=>{
  const hits=fab.parts.filter(t=>t.memberId===q.id);
  if(hits.length!==1)throw Error(q.id+' • נדרש שיוך יחיד לעיבוד');
  const t=hits[0]!,plate=plates.find(a=>a.mark===t.mark);
  const walls=q.flat?[]:faceViews(t,m);
  const sheet=nest.sheets.find(s=>s.items.some(x=>x.mark===t.mark))?.id;
  return {member:q.id,mark:t.mark,assembly:assemblies.get(t.assembly),provisional:t.provisional,
   walls,openings:plate?.openings?.length,area:plate?.area,sheet,excluded:skipped.get(t.mark)??nest.unplaced.find(x=>x.mark===t.mark)?.reason,
   auxiliaryHoles:t.holes.length,slotCount:walls.reduce((n,x)=>n+x.slots.length,0)};
 });
 return {status:REVIEW_STATUS,revision:r.revision,index,parts,nest,excluded:[...skipped],bom:computeBom(m,fab),cuts:cutPlans(fab,p),sequence:erectionSequence(m,fab)};
}
const cache=new WeakMap<CoreReview,ReturnType<typeof build>>();
export function workshopReview(r:CoreReview){
 reviewContext(r);
 const old=cache.get(r);if(old)return old;
 const result=build(r);cache.set(r,result);return result;
}
export function sheetPreview(s:NestSheet){
 const vertices=(pts:Pt[])=>pts.map(q=>q.x+','+q.y).join(' ');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+s.w+' '+(s.h+80)+'"><rect fill="#edf4f7" width="100%" height="100%"/><g transform="translate(0 '+s.h+') scale(1 -1)" stroke="#0f455a" stroke-width="0.6">'+s.items.map(t=>'<polygon fill="#70c3ba" points="'+vertices(t.poly)+'"/>'+(t.openings??[]).map(l=>'<polygon fill="white" points="'+vertices(l)+'"/>').join('')+t.holes.map(h=>'<circle fill="white" cx="'+h.x+'" cy="'+h.y+'" r="'+h.d/2+'"/>').join('')).join('')+'</g><text x="10" y="'+(s.h+48)+'" font-size="'+Math.min(32,s.w/40)+'">REVIEW ONLY | SHEET '+s.id+' | '+s.w+' x '+s.h+' mm</text></svg>';
}
