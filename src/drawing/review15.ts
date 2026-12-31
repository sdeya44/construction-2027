import {nc1DraftBatch} from './legacy77/nc1-draft.mjs'
import {plateGeom} from './part'
import {nestParts} from '../fab/nesting'
import {computeFabrication} from '../fab/marks'
import {getProfile} from '../profiles/library'
import {derive,type Model} from '../connect/engine'
import {sheetSet,type SheetRef} from './set'
import {sheetToSvg} from './svg'
import {compareSheets} from './legacy77/revision-diff.mjs'
import {auditSheet} from './layoutAudit'
import type {Project} from '../model/types'
import {assertRelease,type Release} from '../release'
import {PDFDocument} from 'pdf-lib'
type Hole={x:number;y:number;d:number}
export function sameDrills(a:Hole[],b:Hole[]){
 const left=b.slice()
 return a.length===b.length&&a.every(h=>{const i=left.findIndex(t=>Math.max(Math.abs(h.x-t.x),Math.abs(h.y-t.y),Math.abs(h.d-t.d))<.001);if(i<0)return false;left.splice(i,1);return true})
}
export function inspectPlates(m:Model,f:ReturnType<typeof computeFabrication>){
 const list=nestParts(m,f)
 return [...new Set(f.parts.filter(t=>getProfile(t.profile).family==='PL').map(t=>t.mark))].map(mark=>{
 const n=list.find(t=>t.mark===mark),parts=f.parts.filter(t=>t.mark===mark)
 const row={id:'P-'+mark,mark,qty:parts.length,desc:parts[0].desc,holes:n?.holes??[],poly:n?.poly??[]}
 try{
 if(!n||n.qty!==parts.length||n.openings?.length)throw Error('נדרשת ביקורת מתאר או כמות')
 const p=parts[0]
 if(parts.some(t=>{const b=m.byId.get(t.memberId)!;return b.machining?.length||b.startCut||b.endCut||t.slots.length||t.holes.some(h=>h.slot)||b.cope||b.saddle||b.snip||t.holes.length!==n.holes.length}))throw Error('עיבוד מורכב מחוץ לכיסוי')
 const piece={id:mark,mark,material:n.material,plate:{frame:{x:[1,0,0],y:[0,1,0]},thickness:n.t,outline:n.poly.map(t=>[t.x,t.y]),holes:n.holes.map((h,i)=>({id:p.holes[i].boltId,x:h.x,y:h.y,diameter:h.d}))},drills:p.holes.map(h=>({id:h.boltId,diameter:h.d,slotAxis:[1,0,0]}))}
 const result=nc1DraftBatch([piece]),r=result.files[0]?.parsed
 if(!r)throw Error(result.blocked[0]?.reason||'קריאה נכשלה')
 if(!sameDrills(n.holes,r.holes))throw Error('הקדחים שונים מהפריסה')
 for(const t of parts){
 const g=plateGeom(t,m),w=g.x1-g.x0,h=g.y1-g.y0
 if(![w,h,r.w,r.h,g.T,r.t].every(Number.isFinite)||Math.max(Math.abs(w-Math.max(r.w,r.h)),Math.abs(h-Math.min(r.w,r.h)),Math.abs(g.T-r.t))>=.001)throw Error('מידות שונות במופע '+t.id)
 const direct=Math.abs(w-r.w)<.001&&sameDrills(g.holes,r.holes)
 const swapped=Math.abs(w-r.h)<.001&&sameDrills(g.holes,r.holes.map(o=>({...o,x:o.y,y:o.x})))
 if(!direct&&!swapped)throw Error('לבדוק כיוון או מיקום קדחים במופע '+t.id)
 }
 return {...row,issue:''}
 }catch(e){return {...row,issue:(e as Error).message}}
 })
}
export type Delta={id:string;title:string;state:string;svg:string;note:string}
type Parts=ReturnType<typeof computeFabrication>['parts']
export function lengthChanges(before:Parts,after:Parts){
 const index=new Map(before.map(x=>[x.id,x]))
 return after.flatMap(t=>{
 const a=index.get(t.id)
 if(!a||Math.abs(a.length-t.length)<.001)return []
 return [{id:t.id,mark:t.mark,from:+a.length.toFixed(3),to:+t.length.toFixed(3)}]
 })
}
export async function scan(refs:SheetRef[],current:Parts,old?:Project,onProgress?:(v:number)=>void){
 const m=old&&derive(old),fab=m&&old?computeFabrication(old,m):undefined,prev=old&&m&&fab?sheetSet(old,m,fab):[],base=new Map(prev.map(x=>[x.id,x]))
 const deltas:Delta[]=[],warnings=new Map<string,ReturnType<typeof auditSheet>>()
 for(const [i,x] of refs.entries()){
 if(i%3===0){onProgress?.(i);await new Promise(f=>setTimeout(f,0))}
 const s=x.make(),issues=auditSheet(s)
 if(issues.length)warnings.set(x.id,issues)
 if(!old)continue
 const a=base.get(x.id),svg=sheetToSvg(s)
 base.delete(x.id)
 let state='חדש',view=svg,note=''
 if(a){
 const before=sheetToSvg(a.make())
 if(before===svg&&a.sub===x.sub&&a.title===x.title)continue
 const diff=compareSheets(before,svg)
 if(!diff.compatible)state='גודל השתנה'
 else if(diff.added+diff.removed){state='שינוי גרפי';view=diff.svg||svg;note='נוספו '+diff.added+' • הוסרו '+diff.removed+(diff.omitted?' • לא מוצגים '+diff.omitted:'')}
 else if(a.sub!==x.sub||a.title!==x.title)state='פרטים השתנו'
 else state='שינוי בתוכן הקובץ'
 }
 deltas.push({id:x.id,title:x.title,state,svg:view,note})
 }
 for(const a of base.values())deltas.push({id:a.id,title:a.title,state:'בוטל',svg:'',note:''})
 return {deltas,warnings,lengths:fab?lengthChanges(fab.parts,current):[]}
}
// Raster review copy only. The production drawing writer stays separate.
export async function reviewPdf(rel:Release,refs:SheetRef[],rows:Delta[],name:string){
 assertRelease(rel,...refs)
 if(rel.kind!=='draft'||!rows.length)throw Error('נדרשת טיוטת שינויים')
 const doc=await PDFDocument.create()
 const canvas=document.createElement('canvas'),c=canvas.getContext('2d')!
 async function add(){
 const img=await doc.embedJpg(canvas.toDataURL('image/jpeg',.96)),page=doc.addPage([842,595]);page.drawImage(img,{x:0,y:0,width:842,height:595})
 }
 function start(){
 canvas.width=2526;canvas.height=1785;c.fillStyle='white';c.fillRect(0,0,2526,1785);c.textAlign='right';c.direction='rtl';c.fillStyle='#922638';c.font='bold 38px Arial';c.fillText('טיוטה לביקורת בלבד   •   ללא קנה מידה   •   '+name,2440,67,2300)
 }
 for(let i=0;i<rows.length;i+=24){
 start();c.fillStyle='#143652';c.font='bold 56px Arial';c.fillText('סיכום מהדורה   /   '+rows.length+' גיליונות שנוספו, השתנו או בוטלו',2440,173)
 c.font='36px Arial';c.fillText('השוואה גרפית לפי מזהה גיליון. תוספות באדום, הסרות בקו מקווקו או מחוק. ביטולים מופיעים בסיכום בלבד.',2440,244)
 rows.slice(i,i+24).forEach((r,k)=>{c.fillStyle=k%2?'#eef4f6':'#f8fafa';c.fillRect(80,280+k*60,2360,58);c.fillStyle='#173954';c.fillText(r.id+'    |    '+r.state+'    |    '+r.title+'    '+r.note,2410,321+k*60,2290)})
 await add()
 }
 for(const r of rows){
 if(!r.svg)continue
 start();const im=new Image(),url=URL.createObjectURL(new Blob([r.svg],{type:'image/svg+xml'}))
 try{im.src=url;await im.decode();const k=Math.min(2420/im.width,1580/im.height);c.drawImage(im,(2526-im.width*k)/2,100+(1580-im.height*k)/2,im.width*k,im.height*k)}finally{URL.revokeObjectURL(url)}
 c.fillText(r.id+'   •   '+r.state+'   '+r.note,2440,1750);await add()
 }
 assertRelease(rel,...refs);return doc.save()
}
