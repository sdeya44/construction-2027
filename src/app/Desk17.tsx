export {Cut19 as Section17} from './Atelier'
import {viewApi} from './store'

export function Orient17(){
 return <div className="orient17" dir="ltr" aria-label="מבטים">
 {(['iso','front','side','top'] as const).map((k,i)=><button key={k} title={['מבט איזומטרי','חזית','צד','מבט על'][i]} onClick={()=>viewApi.look?.(k)}>
 <svg viewBox="0 0 32 32"><path className={i===0||i===3?'lit':''} d="M2 9 16 2 30 9 16 16Z"/><path className={i===0||i===1?'lit':''} d="M2 9 16 16V31L2 24Z"/><path className={i===0||i===2?'lit':''} d="M16 16 30 9V24L16 31Z"/></svg>{['3D','חזית','צד','על'][i]}</button>)}
 </div>
}
