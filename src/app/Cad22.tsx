import {useEffect,useRef,useState} from 'react'
import {setUi,useStore,viewApi,get,toast} from './store'
import {commands,search,type Command} from './commands'
import type {Slice22} from './view/detail22'
import {Editor} from './panels/ShedLayoutPanel'
import {column20} from './edit20'
import {dimensions18} from './control18'
import {openJoint} from './store'
function slice(axis:Slice22['axis']){
 const [a,b]=viewApi.range22?.(axis)??[0,1]
 setUi({view:{k:'3d'},tool:null,mode18:undefined,slice22:{axis,at:Math.round((a+b)/2),flip:false,sheet:true}})
}
function cut(){if(get().ui.slice22)setUi({slice22:undefined});else slice('y')}
function xray(){setUi({transparent22:!get().ui.transparent22})}
function weld(){setUi({weld22:!get().ui.weld22})}
export function Visual22(){
 const u=useStore(s=>s.ui)
 return <div>{[
 {id:'cut',name:'חתך נע',f:cut,on:u.slice22,d:'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9M7 2v14l10 5V7Z'},
 {id:'xray',name:'שקיפות',f:xray,on:u.transparent22,d:'M2 3h13v13H2zM9 9h13v13H9zM9 14l5-5m-2 7 3-3'},
 {id:'weld',name:'ריתוכים',f:weld,on:u.weld22,d:'M3 18h18v3H3zM7 3h3v15H7zM10 10l8 8m-8-4 4 4'}].map(v=><button key={v.id} data-icon={v.id} aria-pressed={!!v.on} onClick={v.f} title={v.id==='weld'?'המחשת תפרים מוגדרים בלבד':v.name}><svg viewBox="0 0 24 24"><path d={v.d}/></svg>{v.name}</button>)}</div>
}
export function SliceBar22(){
 const {ui,m}=useStore(s=>s),c=ui.slice22
 const [bad,B]=useState(0)
 useEffect(()=>{B(0);const f=(e:Event)=>B((e as CustomEvent<number>).detail);window.addEventListener('caps235',f);return()=>window.removeEventListener('caps235',f)},[c])
 const [r,R]=useState<readonly [number,number]>([0,1])
 useEffect(()=>{if(!c)return;const id=requestAnimationFrame(()=>{const range=viewApi.range22?.(c.axis);if(range){R(range);if(c.at<range[0]||c.at>range[1])slice(c.axis)}});return()=>cancelAnimationFrame(id)},[m,ui.solo,c?.axis,ui.show])
 if(!c)return null
 const change=(x:Partial<Slice22>)=>setUi({slice22:{...c,...x}})
 return <div className="slice22" dir="ltr"><b>חתך</b>{bad>0&&<small>לא מולאו {bad} חתכים</small>}{(['x','y','z'] as const).map(a=><button key={a} aria-pressed={c.axis===a} onClick={()=>slice(a)}>{a.toUpperCase()}</button>)}
 <input aria-label="מיקום החתך" type="range" min={r[0]} max={r[1]} value={c.at} onChange={e=>change({at:+e.target.value})}/>
 <input type="number" key={c.at} aria-label="חתך במילימטרים" defaultValue={c.at} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const n=e.target.valueAsNumber;if(Number.isFinite(n))change({at:Math.max(r[0],Math.min(r[1],n))});else e.target.value=String(c.at)}}/>mm
 <button onClick={()=>change({flip:!c.flip})} aria-pressed={c.flip}>היפוך</button><button onClick={()=>change({sheet:!c.sheet})} aria-pressed={c.sheet}>מישור</button><button onClick={cut} aria-label="סגירת חתך">✕</button></div>
}
export function Cube22(){
 return <div className="cube22"><svg viewBox="0 0 96 96">
 {(['top','front','side'] as const).map((k,i)=>{const go=()=>viewApi.look?.(k),name=['על','חזית','צד'][i];return <g key={k} role="button" aria-label={name} tabIndex={0} onClick={go} onKeyDown={e=>{if(e.key==='Enter')go()}}><path d={['M48 4 91 25 48 46 5 25Z','M5 25 48 46V91L5 70Z','M91 25 48 46V91L91 70Z'][i]}/><text textAnchor="middle" transform={['translate(48 29)','translate(26 63) skewY(26)','translate(70 63) skewY(-26)'][i]}>{name}</text></g>})}</svg><button onClick={()=>viewApi.look?.('iso')}>ISO</button></div>
}
export function Command22({file}:{file:Parameters<typeof commands>[0]}){
 const ref=useRef<HTMLInputElement>(null),[q,Q]=useState(''),[i,I]=useState(0),[open,O]=useState(false)
 useEffect(()=>{function focus(e:KeyboardEvent){if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target as Element)?.closest('input,textarea,select,[contenteditable]')&&!document.querySelector('dialog[open],.modal')){e.preventDefault();ref.current?.focus()}}window.addEventListener('keydown',focus);return()=>window.removeEventListener('keydown',focus)},[])
 const local:Command[]=[['CUT','חתך נע',cut],['XRAY','שקיפות',xray],['FIT','התאמת המודל',()=>viewApi.fit?.()],['ISO','איזומטריה',()=>viewApi.look?.('iso')],['TOP','מבט על',()=>viewApi.look?.('top')],['WELD','ריתוכים',weld]].map(([id,name,run])=>({id,words:id,name,run,topic:'תצוגה'} as Command))
 const list=open&&q.trim()?search([...local,...commands(file)],q).slice(0,7):local
 function run(c?:Command){if(!c)return;const issue=c.off?.();if(issue){toast(issue,true);return}ref.current?.blur();Q('');I(0);c.run()}
 return <div className="cmd22"><input ref={ref} value={q} aria-label="שורת פקודה" placeholder="/   הקלדת פקודה" onFocus={()=>O(true)} onBlur={()=>O(false)} onChange={e=>{I(0);Q(e.target.value)}} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){Q('');I(0);e.currentTarget.blur()}if(e.key==='Enter')run(list[i]);if(list.length&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();I((i+list.length+(e.key==='ArrowDown'?1:-1))%list.length)}}}/>
 {open&&<div>{!list.length&&'אין פקודה מתאימה'}{list.map((c,j)=><button key={c.id} aria-pressed={i===j} onMouseDown={e=>e.preventDefault()} onClick={()=>run(c)}>{c.name}<small>{local.includes(c)?c.id:c.keys||c.topic}</small></button>)}</div>}</div>
}
export function Context22({id}:{id:string}){
 const {m,p}=useStore(s=>s),e=m.elems.find(v=>v.id===id),o=p.objects.find(v=>v.id===e?.objId)
 const [tab,T]=useState<'geometry'|'purlins'|'braces'|'omit'|'truss'>()
 if(!e||!o||o.gen!=='shed')return null
 const h=dimensions18(o,true),thin=column20(o,id),base=[...m.joints.values()].find(j=>j.family==='base'&&(j.site.sec.id===id||j.site.main?.id===id))
 function edit(key:string,side=0,op='edit'){setUi({objId:o!.id,mode18:'dims',request20:{key,side,op},tool:null,solo:null,view:{k:'3d'},slice22:undefined})}
 const gap=e.role==='purlin'?h.filter(v=>v.gap).sort((a,b)=>Math.min(Math.abs(a.p.x-e.a.x),Math.abs(a.end.x-e.a.x))-Math.min(Math.abs(b.p.x-e.a.x),Math.abs(b.end.x-e.a.x)))[0]:undefined
 const dim=(key:string,label:string)=>h.some(a=>a.key===key)&&<button type="button" className="btn small" onClick={()=>edit(key)}>{label}</button>
 return <>{e.role==='column'?<>{dim('height','גובה ציר')}{dim('high','גובה עליון')}{base&&<button type="button" className="btn small" onClick={()=>openJoint(base.id)}>בסיס</button>}{thin&&Number(o.params.nspan??1)===1&&h.length>0&&<button type="button" className="btn small" onClick={()=>edit(thin.key,thin.side,'beam')}>דילול</button>}</>:e.role==='rafter'?<>{dim('slope','שיפוע')}{dim('left','קונזולה שמאל')}{dim('right','קונזולה ימין')}<button type="button" className="btn small" onClick={()=>T('truss')}>מסבך</button></>:e.role==='purlin'?<>{gap&&dim(gap.key,gap.title)}<button type="button" className="btn small" onClick={()=>T('purlins')}>חלוקת פטות</button></>:null}
 <button type="button" className="btn small" onClick={()=>T('braces')}>חיזוקים לפי ציר</button>
 <button type="button" className="btn small" onClick={()=>T('geometry')}>סככה</button>
 {tab&&<Editor o={o} initialTab={tab} close={()=>T(undefined)}/>}</>
}
