import {manualDimension,validateAnchor,type Anchor} from './legacy77/manual-dimensions.mjs'
import type {Sheet,P,Ent} from './sheet'
import {auditSheet,textBox,approxMeasure,boxIsFree} from './layoutAudit'
export type ReviewDim={part:string;mark:string;a:string;b:string;axis:0|1;offset:number;value:number}
export type PlateView={part:string;mark:string;anchors:Anchor[]}
export function validDims(x:unknown):ReviewDim[]{
 if(x===undefined)return []
 if(!Array.isArray(x)||x.length>5000||!x.every(d=>d&&[d.part,d.mark,d.a,d.b].every(v=>typeof v==='string'&&v.length>0&&v.length<2048)&&[0,1].includes(d.axis)&&Number.isFinite(d.value)&&d.value>0&&Number.isFinite(d.offset)&&Math.abs(d.offset)<=120))throw Error('מידות הביקורת בקובץ אינן תקינות')
 return x
}
export function plateView(part:string,mark:string,g:{x0:number;x1:number;y0:number;y1:number;holes:(P&{id:string})[]},map:(x:number,y:number)=>P):PlateView{
 const anchors:Anchor[]=[]
 function add(id:string,label:string,x:number,y:number){
  const p=map(x,y)
  anchors.push(validateAnchor({id,label,view:part,paper:[p.x,p.y],refs:[x,y].map(value=>({unit:'mm',value}))}))
 }
 add('00','מעטפת שמאל למטה',g.x0,g.y0);add('10','מעטפת ימין למטה',g.x1,g.y0)
 add('01','מעטפת שמאל למעלה',g.x0,g.y1);add('11','מעטפת ימין למעלה',g.x1,g.y1)
 g.holes.forEach((h,i)=>add('h:'+h.id,'מרכז קדח '+(i+1),h.x,h.y))
 return {part,mark,anchors}
}
export function makeDim(v:PlateView,a:string,b:string,axis:0|1,offset:number):ReviewDim{
 const pair=[a,b].map(id=>{const z=v.anchors.filter(q=>q.id===id);if(z.length!==1)throw Error('נקודת ייחוס חסרה או כפולה');return z[0]})
 const {value}=manualDimension(pair[0],pair[1],axis)
 return {part:v.part,mark:v.mark,a,b,axis,offset,value}
}
export function renderDims(sh:Sheet,dims:ReviewDim[]){
 const view=sh.plateView,errors:string[]=[],extra:Ent[]=[],points:P[]=[]
 if(!view)return {errors:['אין מבט פלטה נתמך'],extra,points}
 dims.forEach((d,i)=>{
  try{
   if(view.part!==d.part||view.mark!==d.mark)throw Error('החלק או הסימון השתנו')
   const current=makeDim(view,d.a,d.b,d.axis,d.offset)
   if(Math.abs(current.value-d.value)>.000001)throw Error('המידה השתנתה ל־'+current.value+' מ״מ. נדרשת בחירה מחדש')
   const u=d.axis,w=1-u
   const [a,b]=[d.a,d.b].map(id=>view.anchors.find(q=>q.id===id)!.paper).sort((x,y)=>x[u]-y[u])
   const [lo,hi]=[a[u],b[u]],edges=view.anchors.map(z=>z.paper[w])
   const pos=d.offset+(d.offset>0?Math.max(...edges):Math.min(...edges))
   if(Math.abs(d.offset)<4||pos<(u?27:35)||pos>(u?sh.w:sh.h)-14)throw Error('בחרו מרחק גדול יותר מהחלק ובתוך הגיליון')
   const xy=(x:number,y:number):P=>u?{x:y,y:x}:{x,y}
   const ents:Ent[]=[]
   const line=(a:P,b:P)=>ents.push({k:'line',a,b,layer:'DIM'})
   line(xy(lo,pos),xy(hi,pos))
   for(const p of [a,b]){
    line(xy(p[u],p[w]+Math.sign(d.offset)),xy(p[u],pos+Math.sign(d.offset)))
    line(xy(p[u]-1,pos-.8),xy(p[u]+1,pos+.8))
   }
   const label=String(+current.value.toFixed(3))
   if(label==='0')throw Error('המרחק קטן מדי')
   const p=xy((lo+hi)/2,pos+(u?-1.4:1.4))
   const text:Ent={k:'text',p,h:3.2,bold:true,s:label,align:'center',rot:u?90:0,layer:'DIM'}
   const existing=[...sh.ents,...extra],box=textBox(text,approxMeasure)
   if(dims.slice(0,i).some(z=>z.axis===d.axis&&Math.abs(z.offset-d.offset)<4))throw Error('יש להפריד בין קווי המידה')
   if(!boxIsFree(existing,box)||auditSheet({...sh,ents:[...existing,...ents,text]}).length>auditSheet({...sh,ents:existing}).length)throw Error('התנגשות במיקום המידה. בחרו מיקום אחר')
   if(hi-lo<approxMeasure(label,3.2,true)+1)throw Error('אין די מקום למידה בקנה המידה הנוכחי')
   extra.push(...ents,text);points.push(p)
  }catch(e){errors.push((i+1)+' · '+(e as Error).message)}
 })
 return {errors,extra,points}
}
