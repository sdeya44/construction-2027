import {Compare235} from './More235'
import {useLayoutEffect,useMemo,useRef,useState} from 'react'
import {type StructObj} from '../model/types'
import {Reader} from '../structures/kit'
import {shed} from '../structures/shed'
import {get,useStore,viewApi} from './store'
import {applyObject20} from './actions'
import {choices,proposal} from './edit20'
import type {Handle18} from './control18'
import './direct20.css'

export function Preview20({obj,h,close,initial,preset}:{obj:StructObj;h:Handle18;close:()=>void;initial?:number;preset?:{side:number;op:string}}){
 const [val,V]=useState(String(initial??h.value)),[op,O]=useState(preset?.op??'edit'),[side,S]=useState(preset?.side??0)
 const busy=useStore(s=>s.busy||!!s.failed),stock=get().p.settings.stockLength
 const n=new Reader(obj,shed.params).spans('bays').length,options=choices(h,n).filter(([op])=>Number(obj.params.nspan??1)===1||op==='edit')
 const numeric=op==='edit'||op==='all',v=val.trim()?Number(val):NaN
 const result=useMemo(()=>{try{return {data:proposal(obj,h,v,op,side,stock)}}catch(e){return {error:(e as Error).message}}},[obj,h.key,v,op,side,stock])
 const ready=result.data,changed=op!=='edit'||v!==h.value
 const path=useRef<SVGPathElement>(null),removed=useRef<SVGPathElement>(null)
 useLayoutEffect(()=>{
  if(!ready||!changed)return

  const draw=()=>{
   const p=viewApi.screen
   if(!p)return
   for(const [el,lines] of [[path.current,ready.added],[removed.current,ready.removed]] as const)el?.setAttribute('d',lines.map(l=>{const a=p(l.a),b=p(l.b);return 'M'+a.x+' '+a.y+'L'+b.x+' '+b.y}).join(''))
  }
  viewApi.preview20=draw;draw()
  return ()=>{delete viewApi.preview20}
 },[ready,changed])
 return <>
 {ready&&changed&&<svg className="ghost20"><path ref={removed} stroke="#d33461" strokeDasharray="3 5"/><path ref={path}/></svg>}
 <form className="edit18 edit20" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')close()}} onSubmit={e=>{e.preventDefault();if(!ready||busy||!changed||get().p.objects.find(x=>x.id===obj.id)!==obj)return;applyObject20(obj,ready.next);close();setTimeout(()=>viewApi.fit?.(),120)}}>
 <header><strong>{h.title} · {h.key==='slope'?'%':'מ״מ'}</strong><button type="button" onClick={close} aria-label="סגירה">×</button></header>
 {(h.key==='left'||h.key==='right')&&<svg className="end21" viewBox="0 0 230 75"><g transform={h.key==='left'?'translate(230 0) scale(-1 1)':''}><path d="M66 70V34H86V70M10 33V19H209V33Z" stroke="currentColor" fill="#9db0c4"/><path d="M76 18V3M209 18V3M76 9H209" stroke="#f08c17" strokeWidth="2"/><path d="M76 9l8-4v8ZM209 9l-8-4v8Z" fill="#f08c17"/></g></svg>}
 {options.length>1&&<select aria-label="פעולה" value={op} onChange={e=>O(e.target.value)}>{options.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>}
 {(op.startsWith('wall')||['beam','truss','restore'].includes(op))&&<select aria-label="צד" value={side} onChange={e=>S(Number(e.target.value))}><option value="0">צד A</option><option value="1">צד B</option></select>}
 {numeric&&<><input aria-label="ערך מידה" autoFocus type="number" step="any" value={val} onFocus={e=>e.target.select()} onChange={e=>V(e.target.value)}/>
 <small dir="ltr">{h.value} → {val}　 Δ {+(v-h.value).toFixed(3)}</small></>}
 {ready&&changed&&<section className="impact23"><strong>השפעה על הסככה</strong><div>{ready.impact.moved} השתנו · {ready.impact.newCount} נוספו · {ready.impact.lost} הוסרו</div><div dir="ltr">Δ L = {ready.impact.delta>0?'+':''}{ready.impact.delta} mm</div><small>סך אורכי הצירים לפני עיבוד</small></section>}
 {ready&&changed&&<Compare235 key={JSON.stringify([op,side,v,obj.params])} o={obj} next={ready.next}/>}
 <span>{h.gap?(op==='auto'?'חזרה למרווח המרבי שהוגדר בגג':op==='all'?'הפטה הראשונה והכמות נשמרות. בדקו את השארית בקצה.':op==='edit'?'לאורך השיפוע. הפטה השנייה בזוג תזוז. גם המרווח הבא או מרחק הקצה ישתנה. חלוקה ידנית.':'שינוי מספר הפטות בשיפוע ומעבר לחלוקה ידנית'):h.run?'גובה פני הקורה. השיפוע יתעדכן.':h.key==='height'?'גובה פני הקורה. השיפוע נשמר.':op==='split'?'חיזוקי המפתח המותאמים יחולו על שני החצאים.':op==='merge'||op==='drop'?'הציר והגדרותיו המקומיות יוסרו. בדקו את החיזוקים.':h.bay!==undefined?(numeric?'כל הצירים הבאים יזוזו בהתאם.':['beam','truss','restore'].includes(op)?'עמוד בציר '+(h.bay+2):'מפתח בין צירים '+(h.bay+1)+' ו־'+(h.bay+2)):'השינוי חל על כל המסגרות'}</span>
 {result.error?<span role="alert">{result.error}</span>:changed&&<b>כתום · מיקום מוצע ({ready?.added.length})<br/>ורוד · מיקום קודם ({ready?.removed.length})</b>}
 <div><button type="submit" disabled={!ready||busy||!changed}>אישור שינוי</button><button type="button" onClick={close}>ביטול</button></div>
 </form></>
}
