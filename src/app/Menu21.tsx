import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {get,goto,openJoint,setUi,useStore,viewApi} from './store'
import {addStructure} from './actions'
import {keyFor} from './shell/keys'
import {startDraw} from './panels/ModelPanel'
import {familyOf,profileGroups,scopedNames,sectionSizes} from './ui/profile-selection'
import {RibbonIcon} from './shell/RibbonIcon'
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
const labels={add:'הוספה למודל',profile:'ציור לפי פרופיל',joint:'בחירת חיבור',out:'הפקת קבצים'}
export type Menu=keyof typeof labels
// תפריט אחד פתוח לכל היותר. הכפתור והחלונית קוראים מאותו מקום
let now:Menu|undefined;const subs=new Set<()=>void>()
const open=(m?:Menu)=>{now=m;subs.forEach(f=>f())}
const useMenu=()=>useSyncExternalStore(f=>{subs.add(f);return()=>subs.delete(f)},()=>now)
export function MenuButton({menu,icon,name}:{menu:Menu;icon:ReactNode;name:string}){
 const on=useMenu()===menu,{m,busy,failed}=useStore(s=>s)
 return <button type="button" className="m21trigger rbig27" data-menu={menu} aria-haspopup="dialog" aria-expanded={on} disabled={busy||!!failed||(menu==='joint'&&!m.joints.size)} title={labels[menu]} onClick={()=>open(on?undefined:menu)}>{icon}<span>{name}<i className="drop27" aria-hidden/></span></button>
}
const adds=[['column','עמוד','ניצב, מבסיס עד גובה'],['beam','קורה','בין שתי נקודות'],['brace','אלכסון','קשירה בין צמתים'],['purlin','פטה','נשענת על קורת הגג'],['truss','גג אגדים','מסבך שלם, לפי מידות'],['plate','פלח PL','פס פלדה, \u2066200×15\u2069'],['ready','מבנה מוכן','סככה, בניין, מדרגות, מעקה']] as const
export function Menu21({show}:{show:()=>void}){
 const menu=useMenu(),ui=useStore(s=>s.ui),box=useRef<HTMLElement>(null),[at,setAt]=useState<{top:number;right:number}>()
 // החלונית נפתחת מתחת לסרגל, בקו הכפתור שלה, ונשארת בתוך המסך
 useLayoutEffect(()=>{
  if(!menu){setAt(undefined);return}
  const put=()=>{const b=document.querySelector(`.m21trigger[data-menu=${menu}]`)?.getBoundingClientRect(),w=box.current?.offsetWidth??0;if(b)setAt({top:(document.querySelector('.actbar')?.getBoundingClientRect().bottom??b.bottom)+2,right:Math.max(8,Math.min(innerWidth-b.right,innerWidth-w-8))})}
  put();window.addEventListener('resize',put);return()=>window.removeEventListener('resize',put)
 },[menu])
 useEffect(()=>()=>open(),[])
 useEffect(()=>{
  if(!menu)return
  const down=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node)&&!(e.target as Element).closest('.m21trigger'))open()}
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();open();document.querySelector<HTMLElement>(`.m21trigger[data-menu=${menu}]`)?.focus()}
   if((e.key==='ArrowDown'||e.key==='ArrowUp')&&menu==='add'){const l=[...box.current!.querySelectorAll<HTMLElement>('.row21')],i=l.indexOf(document.activeElement as HTMLElement);e.preventDefault();l[i<0?(e.key==='ArrowDown'?0:l.length-1):(i+(e.key==='ArrowDown'?1:-1)+l.length)%l.length]?.focus()}
  }
  document.addEventListener('pointerdown',down,true);window.addEventListener('keydown',key,true)
  return()=>{document.removeEventListener('pointerdown',down,true);window.removeEventListener('keydown',key,true)}
 },[menu])
 const close=()=>open()
 const run=(fn:()=>void)=>{close();show();fn()}
 if(!menu)return null
 return createPortal(<section role="dialog" aria-label={labels[menu]} dir="rtl" ref={box} className={'fly21 '+menu+'21'} style={at} onKeyDown={e=>e.stopPropagation()}><header><strong>{labels[menu]}</strong><button onClick={close} aria-label="סגירת תפריט">×</button></header>
 {menu==='add'&&<div className="rows21">{adds.map(([k,name,hint])=>{const key=keyFor('draw-'+k);return <button className="row21" key={k} data-add={k} onClick={()=>run(()=>{
 setUi({mode18:undefined,tool:null,solo:null})
 if(k==='ready'){setUi({ws:'model',dialog:'gallery'});return}
 if(k==='truss'){addStructure('truss');setTimeout(()=>viewApi.fit?.(),150)}
 else if(k==='plate'){startDraw('beam');const tool=get().ui.tool;if(tool?.k==='draw')setUi({tool:{...tool,profile:'PL200x15'}})}
 else startDraw(k)
 })}>{k==='ready'?<i aria-hidden className="art21 ready21"><RibbonIcon name="structure"/></i>:<Art21 name={k==='beam'?'IPE':k}/>}<span><b>{name}</b><small>{hint}</small></span>{key&&<kbd dir="ltr">{key}</kbd>}</button>})}</div>}
 {menu==='profile'&&<Profiles key={ui.sel.join()} close={close} show={show}/>}
 {menu==='joint'&&<Joints run={run}/>}
 {menu==='out'&&<Output run={run}/>}
 </section>,document.body)
}
function Profiles({close,show}:{close:()=>void;show:()=>void}){
 const {ui,m}=useStore(s=>s),value=m.elems.find(e=>ui.sel.includes(e.id))?.profile??(ui.tool?.k==='draw'?ui.tool.profile:'IPE300')
 const [fam,F]=useState<Family>(familyOf(value)??'IPE'),[q,Q]=useState(''),[size,S]=useState(''),[name,N]=useState(value)
 const gs=profileGroups(value).filter(g=>g.names.length).sort((a,b)=>rank(a.family)-rank(b.family))
 function rank(f:string){const k=['IPE','HEA','UPN','RHS','L','Z'].indexOf(f);return k<0?8:k}
 const g=gs.find(a=>a.family===fam),sizes=sectionSizes(g),names=scopedNames(g,q,size)
 const valid=names.includes(name)&&!!tryProfile(name)
 return <><div className="family21" dir="ltr">{gs.map(x=><button key={x.family} aria-pressed={x.family===fam} onClick={()=>{F(x.family);Q('');S('');N(x.family===familyOf(value)?value:'')}}><Cut19 name={x.names[Math.floor(x.names.length/2)]!} mini/>{x.family}</button>)}</div>
 <div className="size21"><b>מידות {fam}</b><input placeholder="חיפוש מידה" value={q} onChange={e=>Q(e.target.value)}/>{sizes.length>1&&<select dir="ltr" value={size} onChange={e=>S(e.target.value)}><option value="">כל המידות</option>{sizes.map(x=><option key={x}>{x}</option>)}</select>}<span>ציור חופשי</span></div>
 <div className="names21" dir="ltr">{names.map(n=><button key={n} aria-pressed={n===name} ref={el=>{if(el&&n===name)el.scrollIntoView({block:'nearest',inline:'nearest'})}} onClick={()=>N(n)}>{n}</button>)}</div>
 <footer><b dir="ltr">{valid?name:'בחרו מידה'}</b><button className="go21" disabled={!valid} onClick={()=>{close();{show();if(ui.tool?.k!=='draw')startDraw('beam');const t=get().ui.tool;if(t?.k==='draw')setUi({tool:{...t,profile:name},mode18:undefined})}}}>ציור בפרופיל זה</button></footer></>
}
/** התמונה של כל משפחת מחברים */
export const FAMILY_ART:Record<string,string>={beamColumn:'beamColumn',base:'base',cap:'beamColumn',brace:'braceJ',beamBeam:'beamBeam',splice:'beamBeam',seat:'joint',apex:'beamBeam',web:'truss',fly:'braceJ',hang:'bolt',cross:'braceJ'}
function Joints({run}:{run:(fn:()=>void)=>void}){
 const {m,ui}=useStore(s=>s),all=[...m.joints.values()]
 const first=all.find(j=>[j.site.main,j.site.sec].some(x=>x&&ui.sel.includes(x.id)))??all[0]!
 const [idx,I]=useState(()=>all.filter(j=>j.family===first.family).indexOf(first)),[family,F]=useState(first.family)
 const families=[...new Set(all.map(j=>j.family))],list=all.filter(j=>j.family===family),j=list[idx]
 const cv=useRef<HTMLCanvasElement>(null),[zoom,Z]=useState(1)
 useEffect(()=>{const c=cv.current;if(!c||!j)return;const draw=()=>viewApi.views19?.([c]);draw();window.addEventListener('resize',draw);return()=>window.removeEventListener('resize',draw)},[j,zoom])
 return <><div className="jointgrid21"><div className="cards21">{families.map(f=><button key={f} onClick={()=>{F(f);I(0)}} aria-pressed={family===f}><Art21 name={FAMILY_ART[f]??'joint'}/><span><b>{FAMILY_NAME[f]}</b><small>{all.filter(j=>j.family===f).length}</small></span></button>)}</div>
 {j&&<div className="lens21"><canvas data-joint={j.id} data-scale={zoom} ref={cv}/><button onClick={()=>Z(zoom===1?2:1)}>×{zoom===1?2:1}</button><b dir="ltr">{[j.site.main?.profile,j.site.sec.profile].filter(Boolean).join(' + ')}</b></div>}</div>
 <footer><select aria-label="צומת במודל" value={idx} onChange={e=>I(+e.target.value)}>{list.map((j,i)=><option key={j.id} value={i}>צומת {i+1} מתוך {list.length}{j.site.main?`, \u2066${j.site.main.profile}\u2069`:''}</option>)}</select><button className="go21" disabled={!j} onClick={()=>j&&run(()=>openJoint(j.id))}>עריכת פרט</button></footer></>
}
function Output({run}:{run:(fn:()=>void)=>void}){
 const [k,K]=useState('erection')
 return <>{['erection','part','plates','profiles'].map((v,i)=><button className="row21" key={v} data-output={v} aria-pressed={v===k} onClick={()=>K(v)}><Art21 name={v}/><span><b>{['תוכנית הרכבה','שרטוט חלק','חיתוך פלטות','חיתוך פרופילים'][i]}</b><small>{['מבטים, צירים וסימון אלמנטים','מידות, קדחים וריתוך','לייזר, קנה מידה 1:1','קובץ לכל פאה'][i]}</small></span><em>{i<2?'PDF':'DXF'}</em></button>)}
 <footer><span>{k==='part'||k==='erection'?'נפתח במרכז השרטוטים':'נפתח בסביבת הייצור'}</span><button className="go21" onClick={()=>run(()=>{if(k==='part'||k==='erection')setUi({dialog:'sheets',focus:'sheets:'+k,sheetId:null});else{goto('make');setUi({focus:'make:pack',pack21:k==='plates'?'plates':'profiles'})}})}>{k==='part'||k==='erection'?'תצוגה מקדימה':'הגדרת חבילת ייצור'}</button></footer></>
}
