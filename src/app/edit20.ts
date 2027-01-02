import {dist} from '../core/vec'
import {axisIds} from '../structures/axes'
import {buildStructure,keepIds} from '../structures'
import {Reader} from '../structures/kit'
import {shed} from '../structures/shed'
import {transverse,bayKey,cellKey,colKey,kneeKey,customize,parseLayout,type WallMode} from '../structures/shed-layout'
import {parameter18,type Handle18} from './control18'
import {withParam} from './actions'
import type {StructObj} from '../model/types'

export function proposal(o:StructObj,h:Handle18,v:number,op:string,side:number,stock:number){
 const r=new Reader(o,shed.params),cfg=parseLayout(o.params.layout).layout
 const bays=[...r.spans('bays')],keys=r.keys('bays'),i=h.bay??0
 if(r.num('nspan')>1&&op!=='edit')throw Error('יש לערוך דרך ניהול סככה לפי צירים')
 const gap=h.gap
 function change():ReturnType<typeof parameter18>{
  if(op==='edit'||op==='all'){
   if(!Number.isFinite(v))throw Error('יש להזין מספר')
   return parameter18(o,h,v,op==='all')
  }
  if(op==='merge'||op==='split'||op==='copy'||op==='drop'){
   if(op==='merge')bays.splice(i,2,bays[i]!+bays[i+1]!)
   if(op==='split')bays.splice(i,1,h.value/2,h.value/2)
   if(op==='copy')bays.push(h.value)
   if(op==='drop')bays.pop()
   if(!bays.length||bays.some(b=>b<1500||b>12000))throw Error('נדרש לפחות מפתח אחד ומרווח של 1500 עד 12000 מ״מ')
   return ['bays',bays]
  }
  if(gap){
   const ps=cfg.purlins[gap.side],a=[...gap.rows]
   if(op==='auto')ps.mode='legacy'
   else{
    if(op==='insert')a.splice(gap.index,0,(a[gap.index]!+a[gap.index-1]!)/2)
    if(op==='remove')a.splice(gap.index,1)
    if(op==='first')a.shift()
    if(a.length<2)throw Error('יש להשאיר לפחות שתי פטות')
    Object.assign(ps,{mode:'manual',measure:'slope',start:'eave',first:0,last:0,stations:a.map(n=>+n.toFixed(6)).join(' ')})
   }
  }else if(op.startsWith('wall')||op==='roof'){
   Object.assign(cfg,customize(cfg,r.str('braced'),keys,1))
   const k=bayKey(keys[i]!,keys[i+1]!)
   if(op==='roof')cfg.roofs[k]=!cfg.roofs[k]
   else cfg.walls[cellKey(side,keys[i]!,keys[i+1]!)]=op.slice(4) as WallMode
  }else{
   if(i+1>=bays.length)throw Error('דילול אפשרי בציר פנימי בלבד')
   const key=colKey(side,keys[i+1]!)
   if(op==='restore')delete cfg.omit[key]
   else cfg.omit[key]=op==='beam'?'beam':'truss'
  }
  return ['layout',JSON.stringify(cfg)]
 }
 const pair=change()
 let next:StructObj
 if(op==='split'||op==='merge'||op==='drop'){
  const axis=axisIds(o,'bays',keys.length-1),ids=[...keys]
  if(op==='split')ids.splice(i+1,0,String(axis.next))
  else ids.splice(i+1,1)
  const from=keys[i]!,mid=keys[i+1]!,end=keys[i+2]!
  function transfer<T>(record:Record<string,T>,key:(a:string,b:string)=>string,empty:T){
   const old=key(from,mid),value=record[old]??empty
   delete record[old]
   if(op==='split'){
    record[key(from,ids[i+1]!)]=value
    record[key(ids[i+1]!,mid)]=value
   }else if(op==='merge'){
    const second=key(mid,end)
    if((record[second]??empty)!==value)throw Error('יש להתאים את החיזוקים בשני המפתחים לפני איחוד')
    delete record[second]
    record[key(from,end)]=value
   }
  }
  for(const x of [0,1]){
   transfer(cfg.walls,(a,b)=>cellKey(x,a,b),'none')
   if(op!=='split'){
    delete cfg.knees[kneeKey(x,mid,x===0?1:-1)]
    delete cfg.omit[colKey(x,mid)]
   }
  }
  transfer(cfg.roofs,bayKey,false)
  // חיפוי ומקטעים: לשני המפתחים החדשים, ובאיחוד לפי המפתח הראשון
  for(const rec of [cfg.open,cfg.skip,cfg.inner])for(const k of Object.keys(rec)){
   const swap=(a:string,b:string,to:string)=>k.includes(':'+bayKey(a,b)+':')?k.replace(':'+bayKey(a,b)+':',':'+to+':'):null
   if(op==='split'){const x=swap(from,mid,bayKey(from,ids[i+1]!));if(x){delete rec[k];rec[x]=true;rec[swap(from,mid,bayKey(ids[i+1]!,mid))!]=true}}
   else{const x=op==='merge'?swap(from,mid,bayKey(from,end)):null;if(x||swap(from,mid,'')||(end&&swap(mid,end,''))||k.startsWith('T:'+mid+':'))delete rec[k];if(x)rec[x]=true}
  }
  // פתחים: נשארים במקומם במבנה, ולכן עוברים למפתח שבו הם נמצאים
  const half=h.value/2
  for(const [id,g] of Object.entries(cfg.gaps)){
   const tail=(a:string,b:string)=>g.cell.endsWith(':'+bayKey(a,b)),pre=g.cell.split(':').slice(0,-2).join(':')
   if(g.cell.startsWith('T:')){if(op!=='split'&&g.cell.startsWith('T:'+mid+':'))delete cfg.gaps[id];continue}
   if(op==='split'&&tail(from,mid)){
    if(g.x<half&&g.x+g.w>half)throw Error('יש פתח במקום הציר החדש. מזיזים או מסירים אותו קודם')
    cfg.gaps[id]={...g,cell:pre+':'+(g.x<half?bayKey(from,ids[i+1]!):bayKey(ids[i+1]!,mid)),x:g.x<half?g.x:g.x-half}
   }else if(op==='merge'&&tail(from,mid))cfg.gaps[id]={...g,cell:pre+':'+bayKey(from,end)}
   else if(op==='merge'&&tail(mid,end))cfg.gaps[id]={...g,cell:pre+':'+bayKey(from,end),x:g.x+r.spans('bays')[i]!}
   else if(op==='drop'&&tail(from,mid))delete cfg.gaps[id]
  }
  if(op!=='split')delete cfg.roofTrusses[mid]
  next=keepIds(o,{...o,params:{...o.params,bays,layout:JSON.stringify(cfg)},axes:{...o.axes,bays:{ids,next:axis.next+(op==='split'?1:0)}}},stock)
 }else if(h.key==='span'&&r.num('nspan')>1){
  cfg.widths=transverse(r.num('span'),r.num('nspan'),cfg).slice(1)
  next=withParam({...o,params:{...o.params,layout:JSON.stringify(cfg)}},...pair,stock)
 }else next=withParam(o,...pair,stock)
 const built=buildStructure(next,stock),prev=buildStructure(o,stock)
 const errors=built.issues.filter(x=>x.severity==='error')
 const err=errors.find(x=>x.code==='SHED_LAYOUT'||!buildStructure(o,stock).issues.some(y=>y.code===x.code&&y.message===x.message))
 if(err)throw Error(err.message)
 const signature=(e:typeof prev.elems[number])=>JSON.stringify([e.a,e.b,e.profile,e.role])
 const before=new Set(prev.elems.map(signature)),after=new Set(built.elems.map(signature))
 const prior=new Map(prev.elems.map(e=>[e.id,signature(e)])),current=new Set(built.elems.map(e=>e.id))
 const sum=(es:typeof prev.elems)=>es.reduce((a,e)=>a+dist(e.a,e.b),0)
 const impact={moved:built.elems.filter(e=>prior.has(e.id)&&prior.get(e.id)!==signature(e)).length,newCount:built.elems.filter(e=>!prior.has(e.id)).length,lost:prev.elems.filter(e=>!current.has(e.id)).length,delta:+(sum(built.elems)-sum(prev.elems)).toFixed(1)}
 return {next,built,impact,added:built.elems.filter(e=>!before.has(signature(e))),removed:prev.elems.filter(e=>!after.has(signature(e)))}
}

export function choices(h:Handle18,count:number){
 const a=[['edit','שינוי מידה']]
 if(h.gap){
  a.push(['all','כל המרווחים בשיפוע'],['insert','הוספת פטה באמצע המרווח'],['remove','מחיקת פטה '+(h.gap.index+1)])
  if(h.gap.index===1)a.push(['first','מחיקת הפטה הראשונה'])
  a.push(['auto','חזרה לחלוקה אוטומטית'])
 }
 if(h.bay!==undefined){
  a.push(['split','הוספת ציר באמצע המפתח'],['copy','שכפול המרווח בסוף המבנה'])
  if(h.bay===count-1&&count>1)a.push(['drop','מחיקת הציר האחרון'])
  a.push(['wallX','חיזוק X'],['wallB','אגד B'],['walltruss','מסבך קיר'],['wallbeam','קורת המשך בלבד'],['wallnone','הסרת חיזוק קיר'],['roof','החלפת מצב קשירת הגג'])
  if(h.bay<count-1)a.push(['merge','מחיקת הציר הפנימי ואיחוד המפתחים'],['beam','דילול עם קורה'],['truss','דילול עם מסבך'],['restore','החזרת עמוד'])
 }
 return a
}

export function column20(o:StructObj,id:string){
 const m=id.match(/\/F(\w+)\.C([01])$/)
 if(!m)return
 const axes=new Reader(o,shed.params).keys('bays'),i=axes.indexOf(m[1]!)
 if(i>0&&i<axes.length-1)return {key:'bay'+(i-1),side:Number(m[2])}
}
