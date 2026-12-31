import {Art21,Menu21} from './Menu21'
import {SteelIcon} from './SteelIcon'
import {Mode18} from './Overlay18'
export {Cut19 as Section17} from './Atelier'
import {setUi, useStore, viewApi} from './store'
import {Visual22} from './Cad22'
import {like} from './commands'
import {useState} from 'react'

const icons={
 gallery:'M2 21V8L12 3l10 5v13M2 8l8 4 12-4M10 12v9M5 16h4M7 14v4',
 pointer:'M5 3l15 9-7 1-4 7z',
 column:'M5 5l8-3 6 3-8 3zM5 5v14l6 3 8-3V5M11 8v14',
 beam:'M2 9l15-6 5 3-15 6zM2 9v7l5 3 15-6V6M7 12v7',
 brace:'M4 4v16h16V4H4M4 20 20 4M4 4l16 16',
 purlin:'M3 10l13-7 5 2-13 7zM8 12v6l13-7V5M8 18l-5 3',
 ruler:'M2 15 15 2l7 7L9 22zM6 11l4 4m0-8 2 2m2-6 3 3',
 fit:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M8 8h8v8H8z',
 zoom:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6M6 10h8m-4-4v8',
 solo:'M2 12Q12-3 22 12 12 27 2 12zM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
 same:'M3 3h12v12H3zM15 9h6v12H9v-6',
 screen:'M2 4h20v16H2zM7 4v16M17 4v16',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
}
export function Ribbon17({focus,flip,showPanel}:{focus:boolean;flip:()=>void;showPanel:()=>void}){
 const ui=useStore(s=>s.ui), t=ui.tool, selected=!!ui.sel.length
 const [layers,toggle]=useState(false)
 function cmd(icon:keyof typeof icons,label:string,go:()=>void,on=false,disabled=false,hint=''){
 return <button key={icon} type="button" title={label+(hint?' · '+hint:'')} data-icon={icon} disabled={disabled} aria-pressed={on} onClick={go}>{['column','beam','purlin','brace'].includes(icon)?<Art21 name={icon==='beam'?'IPE':icon}/>:icon==='gallery'?<SteelIcon part={icon}/>:<svg viewBox="0 0 24 24"><path d={icons[icon]}/></svg>}{label}</button>
 }
 return <div className="strip17" role="toolbar" aria-label="כלי מידול">
 <div><Menu21 show={showPanel}/></div>
 <div>{cmd('gallery','מבנה',()=>{showPanel();setUi({dialog:'gallery'})})}
 {cmd('pointer','בחירה',()=>setUi({tool:null,mode18:undefined}),!t&&!ui.mode18,false,'Esc')}
 </div>
 <div>{cmd('ruler','מדידה',()=>setUi({tool:{k:'measure'}}),t?.k==='measure',false,'M')}
 {cmd('same','זהים',()=>{setUi({solo:null});like('same')},false,!selected,'תפקיד, פרופיל ואורך')}
 {cmd('solo',ui.solo?'הצג הכל':'בידוד',()=>{if(ui.solo){setUi({solo:null});viewApi.fit?.()}else{setUi({solo:ui.sel});viewApi.zoom?.()}},!!ui.solo,!selected&&!ui.solo)}
 {cmd('zoom','תקריב',()=>viewApi.zoom?.(),false,!selected)}
 {cmd('fit','התאמה',()=>viewApi.fit?.(),false,false,'F')}</div>
 <Mode18/><Visual22/><div className="layer17">{cmd('layers','שכבות',()=>toggle(!layers),layers)}

 </div>
 <div>{cmd('screen',focus?'חלוניות':'מיקוד',flip,focus,false,'F8')}</div>
 {layers&&<div className="layerMenu17"><b>תצוגת שכבות</b>{(['clad','plates','bolts','grid','axisDims','edges'] as const).map((k,i)=><label key={k}><input type="checkbox" checked={ui.show[k]} onChange={()=>setUi({show:{...ui.show,[k]:!ui.show[k]}})}/>{['חיפוי','פלטות','ברגים','צירים','מידות צירים','קווי מתאר'][i]}</label>)}<button onClick={()=>toggle(false)}>סגירה</button></div>}
 </div>
}
export function Orient17(){
 return <div className="orient17" dir="ltr" aria-label="מבטים">
 {(['iso','front','side','top'] as const).map((k,i)=><button key={k} title={['מבט איזומטרי','חזית','צד','מבט על'][i]} onClick={()=>viewApi.look?.(k)}>
 <svg viewBox="0 0 32 32"><path className={i===0||i===3?'lit':''} d="M2 9 16 2 30 9 16 16Z"/><path className={i===0||i===1?'lit':''} d="M2 9 16 16V31L2 24Z"/><path className={i===0||i===2?'lit':''} d="M16 16 30 9V24L16 31Z"/></svg>{['3D','חזית','צד','על'][i]}</button>)}
 </div>
}
