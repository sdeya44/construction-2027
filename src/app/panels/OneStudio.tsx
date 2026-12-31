import {approvalOf} from '../../approval';
import {useEffect,useMemo,useRef,useState} from 'react';
import {auditParts,compareBlanks,traceAssembly} from '../../fab/one';
import {fabrication,goto,openConnectionEditor,releaseRefusals,setUi,useStore,viewApi} from '../store';
import {Workshop16} from './Workshop16';
import {shopPart} from '../../fab/shop16';
const fmt=(n:number)=>Number(n.toFixed(2));
export function OneStudio({close}:{close:()=>void}){
 const s=useStore(t=>t),{m,ui}=s,f=useMemo(fabrication,[m]);
 const list=useMemo(()=>[...f.assemblies].sort((a,b)=>b.parts.length-a.parts.length||b.weight-a.weight),[f]);
 const initial=f.parts.find(t=>ui.sel.includes(t.memberId))??f.parts.find(t=>t.id===ui.partId||t.memberId===ui.partId)
 const [id,choose]=useState(initial?.assembly||list[0]?.id),[part,pick]=useState(initial?.id??''),[q,search]=useState(''),[limit,setLimit]=useState(5),[mode,tab]=useState(0);
 const a=list.find(v=>v.id===id)??list[0];
 const pack=useMemo(()=>a?traceAssembly(m,f,a.id):null,[m,f,a]);
 const check=useMemo(()=>auditParts(f,m),[f,m]);
 const blanks=useMemo(()=>compareBlanks(m,f,limit),[m,f,limit]);
 const dlg=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=dlg.current!;d.showModal();return ()=>d.close()},[]);
 if(!pack||!a)return <button onClick={close}>אין מכלולים · חזרה</button>;
 const item=pack.parts.find(p=>p.id===part)??f.byPart.get(a.main)!;
 const exact=new Set(f.parts.filter(t=>t.mark.toLowerCase()===q.trim().toLowerCase()).map(t=>t.id))
 const results=exact.size?list.filter(x=>x.parts.some(k=>exact.has(k))):list.filter(x=>!q||[x.mark,x.id,...x.parts.flatMap(k=>{const p=f.byPart.get(k)!;return [p.mark,p.profile,m.byId.get(p.memberId)?.label]})].join(' ').toLowerCase().includes(q.toLowerCase()));
 const sheet=(sheetId:string)=>{close();setUi({dialog:'sheets',sheetId,sel:[item.memberId],objId:null})};
 const go=(key:string,p='')=>{choose(key);pick(p);tab(0)};
 const blocked=releaseRefusals(s,'production');
 const main=f.byPart.get(a.main)!;const detail=shopPart(m,item);
 return <dialog ref={dlg} onCancel={close} className="one" aria-label="סטודיו מכלולים">
 <div className="oneTop"><strong dir="ltr">KAYAN <em>ONE 16</em></strong><b>{s.p.meta.name}</b><span>{list.length} מכלולים　 /　 {f.parts.length} חלקים</span><button onClick={close}>חזרה למודל ×</button></div>
 <div className="oneGrid"><div className="oneList">
 <h3>מכלולי הפרויקט</h3><input type="search" value={q} placeholder="חיפוש סימון, חתך או מזהה" onChange={e=>search(e.target.value)}/>
 <small>{results.length} תוצאות · המורכבים תחילה</small>
 {results.map(x=>{const p=f.byPart.get(x.main)!;return <button key={x.id} aria-pressed={x===a} onClick={()=>go(x.id,exact.size?x.parts.find(k=>exact.has(k)):q?x.parts.find(k=>{const y=f.byPart.get(k)!;return [y.mark,y.profile,y.id].join(" ").toLowerCase().includes(q.toLowerCase())}):undefined)}><b dir="ltr">{x.mark}　{p.profile}</b><span>{x.parts.length} חלקים · {fmt(x.weight)} ק״ג</span><small dir="ltr">{x.id}</small></button>})}
 {!results.length&&<p>אין תוצאות. <button onClick={()=>search('')}>ניקוי חיפוש</button></p>}</div>
 <div className="oneMiddle"><div className="oneTabs">{['סביבת פירוט','השוואת פלטות','בקרת הפקה'].map((l,i)=><button key={i} aria-pressed={i===mode} onClick={()=>tab(i)}>{l}</button>)}</div>
 {mode===0?<><div className="oneTitle"><div><h2 dir="ltr">{a.mark}　/　{main.profile}</h2><small>{a.provisional?'סימון זמני':'סימון רשום'} · משקל רשימה {fmt(a.weight)} ק״ג · {pack.parts.length} חלקים</small></div><button onClick={()=>{close();goto('model');setUi({view:{k:'3d'},sel:pack.parts.map(p=>p.memberId),objId:null});setTimeout(()=>viewApi.zoom?.(),100)}}>איתור במבנה ↗</button></div>
 <Workshop16 key={a.id} item={item} pack={pack} pick={pick} sheet={sheet}/>
 </>:mode===1?
 <div className="oneReview"><h2>השוואת אורכי גלם</h2><p>פלטות מלבניות באותו חתך וחומר, ללא קדחים ועיבודים מזוהים. השוואה בלבד, ללא שינוי במודל או בקובצי החיתוך.</p>
 <label>הפרש מרבי　<b>{limit} מ״מ</b><input type="range" min="0" max="50" value={limit} onChange={e=>setLimit(+e.target.value)}/></label>
 <h3>{blanks.eligible} מתוך {blanks.total} פלטות נכללו · {blanks.groups.length} קבוצות דומות</h3>
 {!blanks.groups.length&&<p>לא נמצאו אורכים שונים מתאימים בטווח הנבחר. פלטות מעובדות דורשות בדיקה נפרדת.</p>}
 {blanks.groups.map(g=><article key={g.items[0].id}><b>{g.items[0].profile} · {g.items[0].material} · {g.items.length} יח׳</b><p>אורך מוצע לבדיקת התאמה {fmt(g.target)} מ״מ · תוספת משוערת {g.extra.toFixed(3)} ק״ג</p>
 {g.items.map(p=><button key={p.id} onClick={()=>go(p.assembly,p.id)}><i style={{width:p.length/g.target*100+'%'}}/>{p.mark} · {fmt(p.length)} מ״מ ↗</button>)}</article>)}</div>:
 <div className="oneReview"><h2>בקרת המהדורה</h2><article><b>שיוך חלקים</b><p>{check.length?check.join(' · '):'כל חלק פלדה צפוי נמצא ברשימות ומשויך פעם אחת למכלול. ההשוואה אינה כוללת ברגים ועוגנים.'}</p></article>
 <article><b>שער הפקה</b>{blocked.map(r=><p key={r.message}>{r.message}</p>)}{!blocked.length&&<p>אין חסימה ראשונית בשער ההפקה. תידרש בדיקה חוזרת בעת יצירת הקובץ.</p>}</article>
 <article><b>אישור תוצרי פלדה</b><p>{!s.p.approval?'טרם נרשם אישור':approvalOf(s.p)?'התוצרים המחושבים תואמים לאישור. הבדיקה תבוצע שוב בהפקה.':'אישור קודם אינו תקף. יש לבדוק את המידות והסימונים ולאשר מחדש.'}</p></article><p>בחבילת ייצור מאושרת מצורף קובץ <bdi>00-steel-parts.json</bdi> למעקב בין החלקים לקובצי DXF שנבחרו.</p><p>סבולת המספור הישנה אינה משנה עוד מידות בין חלקים. יש לבדוק מחדש סימונים ישנים לפני שימוש במפעל.</p><button onClick={()=>{close();goto('check')}}>פתיחת מרכז הבדיקות</button></div>}
 </div>
 <div className="oneList oneInfo"><h3>רכיבי המכלול</h3><div className="oneQuick"><button onClick={()=>document.getElementById('onePart')?.scrollIntoView()}>מידות וקדחים</button><button onClick={()=>document.getElementById('oneJoint')?.scrollIntoView()}>מחברים ({pack.joints.length})</button></div>
 {pack.parts.map(p=><button key={p.id} aria-pressed={p===item} onClick={()=>{pick(p.id);tab(0)}}><b dir="ltr">{p.mark}　{p.profile}</b><span>{p===main?'ראשי · ':''}{fmt(p.length)} מ״מ · {p.material}</span></button>)}
 <h3 id="onePart">פרטי החלק · {item.mark}</h3><small dir="ltr">{item.id}</small>
 <p>משקל רשימה {fmt(item.weight)} ק״ג<br/>זוויות קצה מהניצב <bdi>{fmt(item.cutStart)}° / {fmt(item.cutEnd)}°</bdi><br/>{item.holes.length} קדחים · {item.slots.length} חריצים</p>
 {item.holes.map((h,i)=><small key={i}>Ø{h.d} · {h.face==='web'?'דופן':h.face==='flange'?'אגף':'חתך'} · מרחק מהתחלה {fmt(h.t)} מ״מ</small>)}
 <div className="net16"><b>בקרת גוף מעובד</b><p>{detail.issue||('נטו גאומטרי '+detail.net!.toFixed(3)+' ק״ג')}</p><small>לפי נפח המודל וצפיפות החומר. קדחים בקירוב מעגלי. נתון הביקורת אינו מחליף את משקל הרכש.</small></div>
 <button onClick={()=>{close();goto('model');setUi({sel:[item.memberId],objId:null,view:{k:'3d'}});setTimeout(()=>viewApi.zoom?.(),100)}}>איתור החלק במבנה ↗</button>
 <button onClick={()=>{close();goto('make')}}>מרכז ייצור ↗</button><h3 id="oneJoint">ממשקי חיבור</h3><p>{pack.welds.filter(w=>w.location==='shop').length} תפרי מפעל · {pack.welds.filter(w=>w.location==='site').length} תפרי שטח<br/>{pack.bolts.length} ברגים ועוגנים משויכים</p>
 {pack.joints.map(j=><button key={j.id} disabled={!m.joints.has(j.id)} onClick={()=>{close();openConnectionEditor(j.id)}}><b>{j.label} ↗</b><small dir="ltr">{j.id}</small></button>)}
 {pack.welds.map((w,i)=><small key={i}>{w.location==='shop'?'מפעל':'שטח'} · {w.type==='butt'?'השקה':'פילה'} · {fmt(w.length)} מ״מ · a={w.a}</small>)}
 </div></div></dialog>
}
