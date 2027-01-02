import type {Elem,Project} from '../model/types'
import type {Layout} from './modular'
import {getProfile} from '../profiles/library'

export type Opening={width:number;length:number;dx:number;dy:number}
export type FloorRules=Record<string,'skip'|Opening>
export const cell=(x:number,y:number,k:number)=>[x,y,k].join(':')
export const defaultOpening=():Opening=>({width:2200,length:2600,dx:0,dy:0})
export function bounds(w:number,h:number,o:Opening){
 const a=(w-o.width)/2+o.dx,b=(h-o.length)/2+o.dy
 return {a,b,c:a+o.width,d:b+o.length}
}
export function checkRules(l:Layout){
 for(const [id,r] of Object.entries(l.rules??{})){
  const [x,y,k]=id.split(':').map(Number)
  const height=l.cells[y]?.[x]
  if(![x,y,k].every(n=>Number.isInteger(n)&&n>=0)||cell(x,y,k)!==id||!height||k>=height)throw Error('הגדרת קומה מחוץ לרשת')
  if(r==='skip'){
   if(k===height-1)throw Error('קומה עליונה ריקה')
   continue
  }
  if(!r||![r.width,r.length,r.dx,r.dy].every(Number.isFinite)||r.width<500||r.length<500)throw Error('מידת פתח מינימלית בין צירים 500 מ״מ')
  const {a,b,c,d}=bounds(l.x[x],l.y[y],r)
  if(Math.min(a,b,l.x[x]-c,l.y[y]-d)<400)throw Error('פתח בקומה '+(k+1)+' חורג מהתא. נדרשים 400 מ״מ מצירי הגבול במודל')
 }
}
// A missing floor keeps column segments below every supported upper bay.
export function editCell(l:Layout,x:number,y:number,first:number,last:number,op:number|'add'|'remove'|Opening):Layout{
 const cells=l.cells.map(row=>row.slice()),rules={...l.rules}
 const old=cells[y]?.[x]
 if(old===undefined||![first,last].every(Number.isInteger)||first<0||first>last||last>=l.z.length)throw Error('טווח קומות לא תקין')
 const at=(k:number)=>cell(x,y,k)
 let h=old
 if(typeof op==='number'){
  if(!Number.isInteger(op)||op<0||op>l.z.length)throw Error('גובה לא חוקי')
  h=op
  for(let k=0;k<l.z.length;k++)delete rules[at(k)]
 }else{
  for(let k=first;k<=last;k++){
   if(op==='remove'){
    if(k<h)rules[at(k)]='skip'
   }else if(op==='add'){
    for(let n=h;n<k;n++)rules[at(n)]='skip'
    h=Math.max(h,k+1)
    delete rules[at(k)]
   }else{
    if(k>=h||rules[at(k)]==='skip')throw Error('אין קורות בתא בקומה '+(k+1)+'. יש להוסיף קודם את המפלס.')
    rules[at(k)]={...op}
   }
  }
  while(h&&rules[at(h-1)]==='skip'){delete rules[at(h-1)];h--}
 }
 cells[y][x]=h
 const next={...l,cells,rules}
 checkRules(next)
 return next
}
export function trimmers(elems:Elem[],opening:Opening,x:number,y:number,w:number,h:number,z:number):Elem[]{
 const {a,b,c,d}=bounds(w,h,opening)
 const out:Elem[]=[]
 const profile='IPE300',height=z-getProfile(profile).props.h/2
 function beam(id:string,x1:number,y1:number,x2:number,y2:number){
  out.push({id,role:'beam',profile,a:{x:x+x1,y:y+y1,z:height},b:{x:x+x2,y:y+y2,z:height}})
 }
 let n=0
 for(const e of elems){
  if(e.role!=='beam'||e.a.x!==e.b.x||e.a.x===x||e.a.x===x+w)continue
  const u=e.a.x-x
  n++
  if(Math.abs(u-a)<.01||Math.abs(u-c)<.01)continue
  if(u<a||u>c){
   if(Math.min(Math.abs(u-a),Math.abs(u-c))<250)throw Error('קורת מסגרת קרובה מדי לקורת משנה. הזיזו את הפתח או שנו רוחב.')
   out.push({...e,id:'J'+n})
  }else{
   beam('S'+n+'a',u,0,u,b)
   beam('S'+n+'b',u,d,u,h)
  }
 }
 beam('OL',a,0,a,h);beam('OR',c,0,c,h)
 beam('OB',a,b,c,b);beam('OT',a,d,c,d)
 return out
}
type SiteRef={id:string;sec:{id:string};main?:{id:string};sec2?:{id:string};mate?:{id:string}}
export function impact(p:Project,next:Elem[],sites:Iterable<SiteRef>=[]){
 const keep=new Set(next.map(e=>e.id)),removed=p.elements.filter(e=>!keep.has(e.id))
 const blocks:string[]=[],affected:string[]=[]
 if(removed.length){
  const ids=new Set(removed.map(e=>e.id))
  for(const site of sites){
   if(![site.sec,site.main,site.mate,site.sec2].some(m=>m&&ids.has(m.id)))continue
   affected.push(site.id)
   if(p.joints[site.id]||p.loads[site.id]||p.fixity[site.id]||p.details?.[site.id])blocks.push(site.id+' • צומת עם הגדרה ידנית')
  }
  if(p.revision.locked)blocks.push('מהדורה נעולה')
  const refs=JSON.stringify([p.overrides,p.splices,p.joints,p.loads,p.fixity,p.details,p.reviewDims,p.basis,p.external])
  for(const e of removed)if(refs.includes(e.id))blocks.push(e.id+' • הפניה ידנית')
 }
 return {removed,blocks,affected}
}
