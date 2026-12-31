import {auditSheet,approxMeasure,textBox,boxIsFree} from './layoutAudit'
import type {Sheet} from './sheet'
// Move only dimension values, never the geometry or extension lines.
export function placeValues(sh:Sheet){
 const issues=auditSheet(sh)
 for(const issue of issues){
  const e=sh.ents.find(t=>{
   if(t.k!=='text'||t.layer!=='DIM'||t.s!==(issue.b??issue.a))return false
   const b=textBox(t,approxMeasure)
   return Math.abs(b.x-issue.at.x)<.001&&Math.abs(b.y-issue.at.y)<.001
  })
  if(!e||e.k!=='text')continue
  const a=e.p
  for(const delta of [4,-4,8,-8,12,-12,16,-16]){
   const p=e.rot?{x:a.x+delta,y:a.y}:{x:a.x,y:a.y+delta}
   const box=textBox({...e,p},approxMeasure)
   if(box.x<6||box.r>sh.w-6||box.y<6||box.t>sh.h-6||!boxIsFree(sh.ents,box))continue
   const end={x:a.x+(p.x-a.x)*.65,y:a.y+(p.y-a.y)*.65}
   e.p=p
   sh.ents.push({k:'line',a,b:end,layer:'THIN'})
   break
  }
 }
 return sh
}
