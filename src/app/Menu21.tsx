import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {get,goto,openJoint,setUi,useStore,viewApi} from './store'
import {addStructure,editElements} from './actions'
import {startDraw} from './panels/ModelPanel'
import {familyOf,profileGroups,scopedNames,sectionSizes} from './ui/profile-selection'
import {Cut19} from './Atelier'
import {FAMILY_NAME} from '../connect/registry'
import {tryProfile,type Family} from '../profiles/library'
import './menu21.css'
const src=['b48','cef','a5d','45b']
// Illustration coordinates within the four concept sheets. Text and controls are native.
const tiles:Record<string,number[]>={
 column:[0,1390,320,246,258],beam:[0,1090,324,245,250],brace:[0,810,323,235,255],purlin:[0,1385,645,250,195],truss:[0,1090,645,250,190],plate:[0,803,641,237,204],
 IPE:[1,87,530,215,217],HEA:[1,341,530,226,217],UPN:[1,605,529,212,218],RHS:[1,852,530,218,218],L:[1,1140,533,203,215],Z:[1,1355,533,220,215],
 base:[2,930,303,295,181],beamColumn:[2,1295,306,330,179],braceJ:[2,904,580,358,201],beamBeam:[2,1280,580,355,201],
 erection:[3,1200,278,410,151],part:[3,1200,428,405,126],plates:[3,1200,558,405,126],profiles:[3,1200,694,408,132],
 add:[0,842,81,120,88],profile:[1,1510,58,98,93],joint:[2,780,62,99,77],out:[3,32,63,107,79],bolt:[0,1032,80,113,95],measure:[0,675,82,117,87]
}
export function Art21({name}:{name:string}){
 const [i=0,x=0,y=0,w=1,h=1]=tiles[name]??[]
 return <i aria-hidden className={'art21 pic'+src[i]} style={{aspectRatio:w+'/'+h,backgroundSize:167200/w+'% '+94100/h+'%',backgroundPosition:100*x/(1672-w)+'% '+100*y/(941-h)+'%'}}/>
}
const labels={add:'הוספת אלמנט',profile:'בחירת פרופיל',joint:'בחירת חיבור',out:'הפקת קבצים'}
type Menu=keyof typeof labels
export function launch21(menu:Menu){window.dispatchEvent(new CustomEvent('kayanmenu',{detail:menu}))}
export function Menu21({show}:{show:()=>void}){
 const [menu,M]=useState<Menu>(),{ui,m,busy,failed}=useStore(s=>s),box=useRef<HTMLElement>(null)
 useEffect(()=>{const run=(e:Event)=>M((e as CustomEvent).detail);window.addEventListener('kayanmenu',run);return()=>window.removeEventListener('kayanmenu',run)},[])
 useEffect(()=>{
  if(!menu)return
  const down=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node)&&!(e.target as Element).closest('.m21trigger'))M(undefined)}
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();M(undefined)}}
  document.addEventListener('pointerdown',down,true);window.addEventListener('keydown',key,true)
  return()=>{document.removeEventListener('pointerdown',down,true);window.removeEventListener('keydown',key,true)}
 },[menu])
 const close=()=>M(undefined)
 const run=(fn:()=>void)=>{close();show();fn()}
 return <>{(Object.keys(labels) as Menu[]).map((k,i)=><button type="button" className="m21trigger" key={k} data-menu={k} aria-expanded={menu===k} disabled={busy||!!failed||(k==='joint'&&!m.joints.size)} onClick={()=>M(menu===k?undefined:k)}> {k==='out'?<svg viewBox="0 0 32 32"><path d="M5 2H19L26 9V16M5 2V30H26V25M19 2V9H26M10 12H16" strokeWidth="2"/><path d="M10 20H30M24 14L30 20L24 26" stroke="#f08b0a" strokeWidth="3"/></svg>:<Art21 name={k}/>}<span>{['אלמנט','פרופיל','חיבור','הפקה'][i]} ﹀</span></button>)}
 {menu&&createPortal(<section role="dialog" aria-label={labels[menu]} dir="rtl" ref={box} className={'fly21 '+menu+'21'} onKeyDown={e=>e.stopPropagation()}><header><strong>{labels[menu]}</strong><button onClick={close} aria-label="סגירת תפריט">×</button></header>
 {menu==='add'&&<div className="cards21">{(['column','beam','brace','purlin','truss','plate'] as const).map((k,i)=><button key={k} data-add={k} onClick={()=>run(()=>{
 setUi({mode18:undefined,tool:null,solo:null})
 if(k==='truss'){addStructure('truss');setTimeout(()=>viewApi.fit?.(),150)}
 else if(k==='plate'){startDraw('beam');const tool=get().ui.tool;if(tool?.k==='draw')setUi({tool:{...tool,profile:'PL200x15'}})}
 else startDraw(k)
 })}><Art21 name={k==='beam'?'IPE':k}/><b>{['עמוד','קורה','אלכסון','פטה','גג אגדים','פלח PL'][i]}</b></button>)}</div>}
 {menu==='profile'&&<Profiles key={ui.sel.join()} close={close} show={show}/>}
 {menu==='joint'&&<Joints run={run}/>}
 {menu==='out'&&<Output run={run}/>}
 </section>,document.body)}</>
}
function Profiles({close,show}:{close:()=>void;show:()=>void}){
 const {ui,m}=useStore(s=>s),sel=m.elems.filter(e=>ui.sel.includes(e.id)),value=sel[0]?.profile??(ui.tool?.k==='draw'?ui.tool.profile:'IPE300')
 const [fam,F]=useState<Family>(familyOf(value)??'IPE'),[q,Q]=useState(''),[size,S]=useState(''),[name,N]=useState(value)
 const gs=profileGroups(value).filter(g=>g.names.length).sort((a,b)=>rank(a.family)-rank(b.family))
 function rank(f:string){const k=['IPE','HEA','UPN','RHS','L','Z'].indexOf(f);return k<0?8:k}
 const g=gs.find(a=>a.family===fam),sizes=sectionSizes(g),names=scopedNames(g,q,size)
 const valid=names.includes(name)&&!!tryProfile(name)
 return <><div className="family21" dir="ltr">{gs.map(x=><button key={x.family} aria-pressed={x.family===fam} onClick={()=>{F(x.family);Q('');S('');N(x.family===familyOf(value)?value:'')}}>{tiles[x.family]?<Art21 name={x.family}/>:<Cut19 name={x.names[0]!} mini/>}{x.family}</button>)}</div>
 <div className="size21"><b>מידות {fam}</b><input placeholder="חיפוש מידה" value={q} onChange={e=>Q(e.target.value)}/>{sizes.length>1&&<select dir="ltr" value={size} onChange={e=>S(e.target.value)}><option value="">כל המידות</option>{sizes.map(x=><option key={x}>{x}</option>)}</select>}<span>{sel.length?sel.length+' נבחרו':'ציור חופשי'}</span></div>
 <div className="names21" dir="ltr">{names.map(n=><button key={n} aria-pressed={n===name} ref={el=>{if(el&&n===name)el.scrollIntoView({block:'nearest',inline:'nearest'})}} onClick={()=>N(n)}>{n}</button>)}</div>
 <footer><b dir="ltr">{valid?name:'בחרו מידה'}</b><button className="go21" disabled={!valid} onClick={()=>{close();if(sel.length)editElements(ui.sel,{profile:name});else{show();if(ui.tool?.k!=='draw')startDraw('beam');const t=get().ui.tool;if(t?.k==='draw')setUi({tool:{...t,profile:name},mode18:undefined})}}}>{sel.length?'החל על הבחירה':'ציור בפרופיל זה'}</button></footer></>
}
function Joints({run}:{run:(fn:()=>void)=>void}){
 const {m,ui}=useStore(s=>s),all=[...m.joints.values()]
 const first=all.find(j=>[j.site.main,j.site.sec].some(x=>x&&ui.sel.includes(x.id)))??all[0]!
 const [idx,I]=useState(()=>all.filter(j=>j.family===first.family).indexOf(first)),[family,F]=useState(first.family)
 const families=[...new Set(all.map(j=>j.family))],list=all.filter(j=>j.family===family),j=list[idx]
 const cv=useRef<HTMLCanvasElement>(null),[zoom,Z]=useState(1)
 useEffect(()=>{const c=cv.current;if(!c||!j)return;const draw=()=>viewApi.views19?.([c]);draw();window.addEventListener('resize',draw);return()=>window.removeEventListener('resize',draw)},[j,zoom])
 const art:Record<string,string>={beamColumn:'beamColumn',base:'base',cap:'beamColumn',brace:'braceJ',beamBeam:'beamBeam',splice:'beamBeam',seat:'joint',apex:'beamBeam',web:'truss',fly:'braceJ',hang:'bolt',cross:'braceJ'}
 return <><div className="jointgrid21"><div className="cards21">{families.map(f=><button key={f} onClick={()=>{F(f);I(0)}} aria-pressed={family===f}><Art21 name={art[f]??'joint'}/><b>{FAMILY_NAME[f]} · {all.filter(j=>j.family===f).length}</b></button>)}</div>
 {j&&<div className="lens21"><canvas data-joint={j.id} data-scale={zoom} ref={cv}/><button onClick={()=>Z(zoom===1?2:1)}>×{zoom===1?2:1}</button><b dir="ltr">{j.site.main?.profile} · {j.site.sec.profile}</b></div>}</div>
 <footer><select aria-label="צומת במודל" value={idx} onChange={e=>I(+e.target.value)}>{list.map((j,i)=><option key={j.id} value={i}>{i+1} · {j.id}</option>)}</select><button className="go21" disabled={!j} onClick={()=>j&&run(()=>openJoint(j.id))}>עריכת פרט</button></footer></>
}
function Output({run}:{run:(fn:()=>void)=>void}){
 const [k,K]=useState('erection')
 return <>{['erection','part','plates','profiles'].map((v,i)=><button className="row21" key={v} data-output={v} aria-pressed={v===k} onClick={()=>K(v)}><Art21 name={v}/><b>{['תוכנית הרכבה','שרטוט חלק','חיתוך פלטות','חיתוך פרופילים'][i]}</b><em>{i<2?'PDF':'DXF'}</em></button>)}
 <footer><span>{k==='profiles'?'קובץ לכל פאה':k==='plates'?'לייזר · קנה מידה 1:1':'פתיחה במרכז השרטוטים'}</span><button className="go21" onClick={()=>run(()=>{if(k==='part'||k==='erection')setUi({dialog:'sheets',focus:'sheets:'+k,sheetId:null});else{goto('make');setUi({focus:'make:pack',pack21:k==='plates'?'plates':'profiles'})}})}>{k==='part'||k==='erection'?'תצוגה מקדימה':'הגדרת חבילת ייצור'}</button></footer></>
}
