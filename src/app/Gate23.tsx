import {useState} from 'react'
import {fabrication,focusIssue,goto,releaseRefusals,useStore,allIssues} from './store'
import {Modal} from './ui/kit'
export function Gate23(){
 const [show,S]=useState(false)
 return <><button className="gate23" onClick={()=>S(true)}>בקרת הפקה　↗</button>{show&&<Review close={()=>S(false)}/>}</>
}
function Review({close}:{close:()=>void}){
 const s=useStore(v=>v),ready=!s.busy&&!s.failed,errors=allIssues(s).filter(x=>x.severity==='error')
 const f=ready?fabrication():null
 return <Modal title="בקרת הפקה לפי המודל הנוכחי" onClose={close}><div className="report23">
 {!ready?<p>{s.failed||'המודל מתעדכן'}</p>:<>
 <div className="totals23">{[s.m.elems.length,s.m.joints.size,f!.assemblies.length,f!.parts.length].map((n,i)=><span key={i}><strong>{n}</strong>{['אלמנטים','צמתים','מכלולים','חלקים'][i]}</span>)}</div>
 {(['draft','production'] as const).map(k=>{const reasons=releaseRefusals(s,k);return <section key={k} data-block={!!reasons.length}><strong>{k==='draft'?'טיוטת שרטוטים':'שחרור לייצור'} · {reasons.length?'חסום':'זמין'}</strong>
 {reasons.map(r=><p key={r.code}>{r.message}</p>)}</section>})}
 {!!errors.length&&<details><summary>{errors.length} שגיאות במודל ובבדיקות</summary>{errors.map((x,i)=><button key={i} disabled={!x.jointId&&!x.elementId&&!x.surfaceId} onClick={()=>{close();focusIssue(x)}}>{x.message}</button>)}</details>}
 <small>המצב משקף את כללי ההפקה בתוכנה. נדרש אישור מהנדס למהדורה לפני ביצוע.</small>
 <footer><button onClick={()=>{close();goto('check')}}>בדיקות הנדסיות</button><button onClick={()=>{close();goto('make')}}>מרכז הייצור</button></footer></>}
 </div></Modal>
}
