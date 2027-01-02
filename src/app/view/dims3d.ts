/**
 * מידות על המודל בשיטת שרטוט: המספר על קו המידה ובזווית שלו, קווי עזר מקווקווים וסימוני קצה.
 * כאן רק הגאומטריה, בלי React. `buildDims` קובע מה מוצג, `placeDims` קובע איפה על המסך.
 */
import {add,scale,v3,type Vec3} from '../../core/vec'
import type {Grid,StructObj} from '../../model/types'
import {dimensions18,type Handle18} from '../control18'

export interface Dim{
 key:string
 /** שני הקצוות על הפלדה, והיסט קו המידה מהם בעולם */
 a:Vec3;b:Vec3;off:Vec3
 text:string
 /** הערך המלא, לריחוף ולקורא מסך */
 title:string
 /** מידה ניתנת לעריכה. חסר: מידה מחושבת, לקריאה בלבד */
 handle?:Handle18
 /** כמה מרווחים שווים קובצו למידה אחת, והאם הם כל המרווחים בצד */
 run?:{count:number;whole:boolean}
 /** שיפוע נכתב לאורך הקו, בלי קו מידה */
 bare?:boolean
 /** מידה כוללת: קו העזר מתחיל מעבר לסימון הציר */
 outer?:boolean
}
const CHAIN=.65,TOTAL=1.9,NEAR=.45,DROP=.3
export const mm=(n:number)=>String(Math.round(n))
const exact=(n:number)=>String(+n.toFixed(2))
/** אותו מרווח שבו נמצאים סימוני הצירים, כדי ששרשרת המידות תשב בין המבנה לסימון */
export const dimPad=(w:number,l:number)=>Math.max(900,Math.min(3500,(w+l)*.05))

/** מידות הסככה. grouped מקבץ מרווחי פטות שווים; במצב עריכה כל מרווח מוצג לבדו ובערכו המלא. */
export function buildDims(o:StructObj,grouped:boolean):Dim[]{
 const all=dimensions18(o,true);if(!all.length)return []
 const t=o.rot*Math.PI/180,X=v3(Math.cos(t),Math.sin(t),0),Y=v3(-Math.sin(t),Math.cos(t),0),Z=v3(0,0,1)
 const spans=all.filter(h=>h.key==='span'||h.key.startsWith('width')),bays=all.filter(h=>h.bay!==undefined)
 const W=spans.reduce((s,h)=>s+h.value,0),L=bays.reduce((s,h)=>s+h.value,0),pad=dimPad(W,L)
 const mono=o.params.roof==='mono',out:Dim[]=[],show=grouped?mm:exact
 if(spans.length>1)out.push({key:'total-x',a:spans[0]!.p,b:spans.at(-1)!.end,off:scale(Y,-TOTAL*pad),text:show(W),title:'רוחב כולל '+exact(W)+' מ״מ',outer:true})
 if(bays.length>1)out.push({key:'total-y',a:bays[0]!.p,b:bays.at(-1)!.end,off:scale(X,-TOTAL*pad),text:show(L),title:'אורך כולל '+exact(L)+' מ״מ',outer:true})
 for(const h of all){
  if(h.gap)continue
  const off=spans.includes(h)?scale(Y,-CHAIN*pad):h.bay!==undefined?scale(X,-CHAIN*pad):h.key==='height'?scale(X,-NEAR*pad):h.key==='high'?scale(X,mono?NEAR*pad:0):scale(Z,NEAR*pad)
  const slope=h.key==='slope'
  out.push({key:h.key,a:h.p,b:h.end,off,text:slope?exact(h.value)+'%':show(h.value),title:h.title+' '+exact(h.value)+(slope?'%':' מ״מ'),handle:h,bare:slope})
 }
 // הפטות נמדדות לפני המסגרת הקדמית ומתחת לקורה, כדי שהמספר לא ישב על הפלדה
 const front=scale(Y,-L),gaps=all.filter(h=>h.gap).map(h=>({...h,p:add(h.p,front),end:add(h.end,front)}))
 for(let i=0;i<gaps.length;){
  const h=gaps[i]!;let j=i+1
  if(grouped)while(j<gaps.length&&gaps[j]!.gap!.side===h.gap!.side&&Math.abs(gaps[j]!.value-h.value)<.02)j++
  const n=j-i,whole=n===gaps.filter(g=>g.gap!.side===h.gap!.side).length
  out.push({key:h.key,a:h.p,b:gaps[j-1]!.end,off:v3(-Y.x*CHAIN*pad,-Y.y*CHAIN*pad,-DROP*pad),text:(n>1?n+'×':'')+show(h.value),
   title:n>1?n+' מרווחי פטות של '+exact(h.value)+' מ״מ לאורך השיפוע':h.title+' · '+exact(h.value)+' מ״מ לאורך השיפוע',handle:h,run:n>1?{count:n,whole}:undefined})
  i=j
 }
 return out
}

/** שרשראות הצירים והמפלסים, למבנים שאינם נערכים דרך מידות הסככה. לקריאה בלבד. */
export function gridDims(g:Grid):Dim[]{
 const uniq=(v:number[])=>[...new Set(v)].sort((a,b)=>a-b).filter((n,i,a)=>!i||n-a[i-1]!>=1)
 const x=uniq(g.x.map(a=>a.pos)),y=uniq(g.y.map(a=>a.pos)),z=uniq([0,...g.levels.map(l=>l.z)]),x0=Math.min(0,...x),y0=Math.min(0,...y)
 const pad=dimPad((x.at(-1)??0)-x0,(y.at(-1)??0)-y0),out:Dim[]=[]
 const chain=(id:string,v:number[],at:(n:number)=>Vec3,dir:Vec3,name:string,near=CHAIN)=>{
  if(v.length>2&&id!=='z'){const n=v.at(-1)!-v[0]!;out.push({key:'total-'+id,a:at(v[0]!),b:at(v.at(-1)!),off:scale(dir,TOTAL*pad),text:mm(n),title:name+' כולל '+exact(n)+' מ״מ',outer:true})}
  for(let i=1;i<v.length;i++){const n=v[i]!-v[i-1]!;out.push({key:id+i,a:at(v[i-1]!),b:at(v[i]!),off:scale(dir,near*pad),text:mm(n),title:name+' '+exact(n)+' מ״מ'})}
 }
 chain('x',x,n=>v3(n,y0,0),v3(0,-1,0),'מרווח צירים')
 chain('y',y,n=>v3(x0,n,0),v3(-1,0,0),'מרווח צירים')
 // בלי גובה כולל: הקו שלו חוצה את שרשרת הצירים על המסך
 if(x.length||y.length)chain('z',z,n=>v3(x0,y0,n),v3(-1,0,0),'גובה מפלס',NEAR)
 return out
}
/** מרכזי סימוני הצירים, כפי שהסצנה מציירת אותם */
export function gridBubbles(g:Grid):Vec3[]{
 const x=g.x.map(a=>a.pos),y=g.y.map(a=>a.pos),x0=Math.min(0,...x),y0=Math.min(0,...y),e=1.25*dimPad(Math.max(...(x.length?x:[12000]))-x0,Math.max(...(y.length?y:[12000]))-y0)
 return [...x.map(n=>v3(n,y0-e,0)),...y.map(n=>v3(x0-e,n,0))]
}

type Pt={x:number;y:number;z?:number}
export interface Placed{line:string;ext:string;x:number;y:number;angle:number}
const f=(n:number)=>n.toFixed(1)
export const textWidth=(t:string)=>t.length*7.4+10
/**
 * מיקום על המסך. מחזיר null למידה שאין לה מקום קריא.
 * must: מצב עריכה, שבו כל מידה חייבת להישאר נגישה גם אם היא צפופה.
 */
export function placeDims(dims:Dim[],px:(p:Vec3)=>Pt,w:number,h:number,must:boolean,avoid:Vec3[]=[]):(Placed|null)[]{
 const used:[number,number][]=[],rings=avoid.map(px).filter(q=>Math.abs(q.z??0)<=1)
 return dims.map(d=>{
  const a=px(d.a),b=px(d.b),A=px(add(d.a,d.off)),B=px(add(d.b,d.off))
  if([a,b,A,B].some(q=>Math.abs(q.z??0)>1))return null
  const dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy),tw=textWidth(d.text)
  if(len<(must?4:16))return null
  const ux=dx/len,uy=dy/len
  let angle=Math.atan2(dy,dx)*180/Math.PI
  if(angle>=89.5)angle-=180;if(angle< -90.5)angle+=180
  // כיוון החוצה מהפלדה; בלי היסט: מעל הקו
  let nx=-uy,ny=ux;const ox=(A.x+B.x-a.x-b.x)/2,oy=(A.y+B.y-a.y-b.y)/2,side=nx*ox+ny*oy
  if(Math.abs(side)>1?side<0:ny>0){nx=-nx;ny=-ny}
  const beads=(x:number,y:number)=>{const n=Math.max(1,Math.ceil(tw/14)),step=(tw-14)/Math.max(1,n-1);return Array.from({length:n},(_,i):[number,number]=>{const k=n===1?0:i*step-(tw-14)/2;return [x+ux*k,y+uy*k]})}
  const clear=(c:[number,number][])=>c.every(([x,y])=>used.every(([u,v])=>Math.hypot(x-u,y-v)>17)&&rings.every(q=>Math.hypot(x-q.x,y-q.y)>20))
  const inside=len>=tw+16,spots:[number,number][]=[]
  if(inside&&!d.bare)for(const t of [.5,.36,.64])if(len*Math.min(t,1-t)>=tw/2+6)spots.push([t,0])
  if(must||!inside||d.bare)for(const n of must?[13,28,43,58,73]:[13,-13])spots.push([.5,n])
  if(!inside&&!must&&len<tw*.6)return null
  for(const [t,n] of spots){
   const x=A.x+dx*t+nx*n,y=A.y+dy*t+ny*n,c=beads(x,y)
   if(!clear(c))continue
   if(x<8||x>w-8||y<8||y>h-8)return null
   used.push(...c)
   const M=(p:Pt,q:Pt)=>`M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}`
   if(d.bare)return {line:'',ext:'',x,y,angle}
   const cut=tw/2+1,mid=len*t,at=(s:number)=>({x:A.x+ux*s,y:A.y+uy*s})
   // סימון קצה אלכסוני, כמו בשרטוט
   const tick=(p:Pt)=>{const c=5*Math.SQRT1_2,p1=(ux-uy)*c,p2=(ux+uy)*c;return M({x:p.x-p1,y:p.y-p2},{x:p.x+p1,y:p.y+p2})}
   const ext=(p:Pt,q:Pt)=>{const l=Math.hypot(q.x-p.x,q.y-p.y);if(l<6)return '';const s=d.outer?.8:Math.min(.5,5/l),e=1+5/l;return M({x:p.x+(q.x-p.x)*s,y:p.y+(q.y-p.y)*s},{x:p.x+(q.x-p.x)*e,y:p.y+(q.y-p.y)*e})}
   return {line:(n?M(A,B):M(A,at(mid-cut))+M(at(mid+cut),B))+tick(A)+tick(B)+(n>13?M(at(mid),{x:x-nx*9,y:y-ny*9}):''),ext:ext(a,A)+ext(b,B),x,y,angle}
  }
  return null
 })
}
