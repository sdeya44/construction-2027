import { useEffect, useId, useMemo, useRef, useState, useLayoutEffect, type ReactNode, type KeyboardEvent } from 'react';
import { FAMILY_LABEL, massPerMeter, tryProfile } from '../../profiles/library';
import {createPortal} from 'react-dom';
import {profileGroups,sectionSizes,scopedNames,customProfile,nearProfiles,familyOf} from './profile-selection';
import type { Family } from '../../profiles/library';
import { evalNumber, fmt } from './text';

/** רכיבי הטופס של התוכנה. כולם פועלים במקלדת, ומציגים יחידה ותחום. */
export const Btn = ({ children, onClick, kind = '', disabled, title, on, small, busy }: { children: ReactNode; onClick?: () => void; kind?: '' | 'main' | 'ghost' | 'danger'; disabled?: boolean; title?: string; on?: boolean; small?: boolean; busy?: boolean }) =>
  <button type="button" className={`btn ${kind} ${small ? 'small' : ''} ${on ? 'on' : ''}`} onClick={onClick} disabled={disabled || busy} title={title} aria-pressed={on}>{children}</button>;

export function Section({ title, children, open = true, extra, className = '' }: { title: ReactNode; children: ReactNode; open?: boolean; extra?: ReactNode; className?: string }) {
  const [o, setO] = useState(open);
  return <section className={`sec ${className}`}><header><button type="button" className="sec-t" aria-expanded={o} onClick={() => setO(!o)}><i className={o ? 'chev open' : 'chev'} aria-hidden />{title}</button>{extra}</header>{o && <div className="sec-b">{children}</div>}</section>;
}
export const Field = ({ label, children, hint, changed, onReset, id, bare }: { bare?: boolean; label: string; children: ReactNode; hint?: string; changed?: boolean; onReset?: () => void; id?: string }) =>
  <div className={`fld ${changed ? 'changed' : ''} ${bare ? 'bare' : ''}`}><label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label><div className="ctl">{changed && onReset && <button type="button" className="reset" title="חזרה לערך האוטומטי" aria-label={`${label}: חזרה לערך האוטומטי`} onClick={onReset}>↺</button>}{children}</div></div>;

/** שדה מספר. scale: יחס בין הערך השמור לערך המוצג. מקבל גם ביטוי כמו 3*6+0.2 */
export function Num({ label, value, onChange, unit = 'מ״מ', scale = 1, min, max, step = 1, hint, changed, onReset, optional, disabled, bare }: { /** בלי תווית גלויה, כשהשם מופיע ליד השדה */ bare?: boolean; label: string; value: number | undefined; onChange: (v: number | undefined) => void; unit?: string; scale?: number; min?: number; max?: number; step?: number; hint?: string; changed?: boolean; onReset?: () => void; optional?: boolean; disabled?: boolean }) {
  const show = value === undefined ? '' : fmt(value / scale), id = useId(), [t, setT] = useState(show), [bad, setBad] = useState(''), focus = useRef(false);
  useEffect(() => { if (!focus.current) { setT(show); setBad(''); } }, [show]);
  const put = (s: string): boolean => {
    if (!s.trim() && optional) { setBad(''); if (value !== undefined) onChange(undefined); return true; }
    const n = evalNumber(s); if (n === null) { setBad('מספר לא תקין'); return false; }
    const v = Math.round(n * scale * 1000) / 1000;
    if (min !== undefined && v < min) { setBad(`לפחות ${fmt(min / scale)}`); return false; }
    if (max !== undefined && v > max) { setBad(`לכל היותר ${fmt(max / scale)}`); return false; }
    setBad(''); if (v !== value) onChange(v); return true;
  };
  return <Field label={label} id={id} {...(bare ? { bare } : {})} {...(hint ? { hint } : {})} {...(changed ? { changed } : {})} {...(onReset ? { onReset } : {})}>
    <span className={`num ${bad ? 'bad' : ''}`} data-bad={bad}>
      <input id={id} inputMode="decimal" dir="ltr" value={t} disabled={disabled} placeholder={optional ? 'לא הוזן' : ''} aria-invalid={!!bad} onFocus={(e) => { focus.current = true; e.target.select(); }} onChange={(e) => { setT(e.target.value); setBad(''); }}
        onBlur={() => { focus.current = false; if (!put(t)) { setT(show); setTimeout(() => setBad(''), 2500); } }}
        onKeyDown={(e) => { if (e.key === 'Enter') { put(t); (e.target as HTMLInputElement).select(); } else if (e.key === 'Escape') { setT(show); setBad(''); (e.target as HTMLInputElement).blur(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const n = (evalNumber(t) ?? 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1), c = Math.min((max ?? Infinity) / scale, Math.max((min ?? -Infinity) / scale, n)), s = fmt(c); setT(s); put(s); } }} />
      {unit && <em>{unit}</em>}{bad && <b role="alert">{bad}</b>}
    </span></Field>;
}
export function Text({ label, value, onChange, placeholder, area }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; area?: boolean }) {
  const id = useId(), [t, setT] = useState(value); useEffect(() => setT(value), [value]); const p = { id, value: t, placeholder: placeholder ?? '', onChange: (e: { target: { value: string } }) => setT(e.target.value), onBlur: () => { if (t !== value) onChange(t); } };
  return <Field label={label} id={id}>{area ? <textarea rows={2} {...p} /> : <input className="txt" {...p} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />}</Field>;
}
export function Select<T extends string>({ label, value, options, onChange, hint, changed, onReset }: { label: string; value: T; options: { v: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void; hint?: string; changed?: boolean; onReset?: () => void }) {
  const id = useId(); return <Field label={label} id={id} {...(hint ? { hint } : {})} {...(changed ? { changed } : {})} {...(onReset ? { onReset } : {})}><select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o.v} value={o.v} disabled={o.disabled}>{o.label}</option>)}</select></Field>;
}
export const Check = ({ label, value, onChange, hint, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) =>
  <label className="chk"><input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><i aria-hidden /><span>{label}{hint && <small>{hint}</small>}</span></label>;
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; label: string }) { return <div className="seg" role="group" aria-label={label}>{options.map((o) => <button type="button" key={o.v} aria-pressed={o.v === value} title={o.title} onClick={() => onChange(o.v)}>{o.label}</button>)}</div>; }

type ProfileControlProps={label:string;value:string;onChange:(v:string)=>void;families?:Family[];only?:string[];disabled?:boolean;id?:string};
/** A single reusable chooser for forms, tables and scenario controls. */
export function ProfileControl({label,value,onChange,families,only,disabled,id}:ProfileControlProps){
 const ownId=useId(),controlId=id??ownId, listId=ownId+'list', titleId=ownId+'title';
 const trigger=useRef<HTMLButtonElement>(null),pop=useRef<HTMLDivElement>(null),search=useRef<HTMLInputElement>(null);
 const gs=useMemo(()=>profileGroups(value,families,only),[value,families,only]);
 const [open,O]=useState(false),[fam,F]=useState<Family|undefined>(),[q,Q]=useState(''),[size,S]=useState(''),[limit,L]=useState(70),[pos,P]=useState({left:0,top:0,width:410,maxHeight:510});
 const group=gs.find(g=>g.family===fam),sizes=useMemo(()=>sectionSizes(group),[group]),names=useMemo(()=>scopedNames(group,q,size),[group,q,size]),free=useMemo(()=>customProfile(group,q,size,!!only),[group,q,size,only]),near=useMemo(()=>names.length||free?[]:nearProfiles(group,q),[group,q,names,free]);
 const target=trigger.current?.closest('dialog:modal')??document.body;
 const close=(focus=false)=>{O(false);if(focus)trigger.current?.focus()};
 const openPicker=()=>{if(disabled)return;const cur=tryProfile(value)?.family??familyOf(value);F(gs.some(g=>g.family===cur)?cur:gs.length===1?gs[0]!.family:undefined);S('');Q('');L(70);O(true)};
 const changeFamily=(f:Family)=>{F(f);Q('');S('');L(70);requestAnimationFrame(()=>search.current?.focus())};
 const pick=(n:string)=>{if(!group||disabled||!(names.includes(n)||free?.name===n))return;onChange(n);close(true)};
 const move=()=>{const r=trigger.current?.getBoundingClientRect();if(!r)return;const width=Math.min(440,window.innerWidth-24),maxHeight=Math.min(560,window.innerHeight-24),left=Math.max(12,Math.min(r.right-width,window.innerWidth-width-12));const down=window.innerHeight-r.bottom-10,up=r.top-10;const top=down>=Math.min(420,maxHeight)?r.bottom+5:up>=Math.min(420,maxHeight)?r.top-Math.min(up,maxHeight):Math.max(12,Math.min(r.bottom+5,window.innerHeight-maxHeight-12));P({left,top,width,maxHeight:Math.min(maxHeight,window.innerHeight-top-12)})};
 useLayoutEffect(()=>{if(open)move()},[open,fam]);
 useEffect(()=>{if(!open)return;const pointer=(e:PointerEvent)=>{const node=e.target as Node;if(!trigger.current?.contains(node)&&!pop.current?.contains(node))close()};const reposition=()=>move();document.addEventListener('pointerdown',pointer,true);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);return()=>{document.removeEventListener('pointerdown',pointer,true);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true)}},[open]);
 useEffect(()=>{if(disabled&&open)close()},[disabled,open]);
 const kg=(n:string)=>{const p=tryProfile(n);return p?massPerMeter(p,7850).toFixed(1)+' kg/m':''};
 const keydown=(e:KeyboardEvent)=>{if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();close(true)}};
 return <div className="pp" onKeyDown={keydown}>
  <button type="button" ref={trigger} id={controlId} className="pp-b" dir="ltr" aria-label={label} aria-expanded={open} aria-haspopup="dialog" disabled={disabled} onClick={()=>open?close():openPicker()}><i className="chev open" aria-hidden/><span>{value||'בחר פרופיל'}</span></button>
  {open&&createPortal(<div ref={pop} className="pp-pop pp-floating" role="dialog" aria-modal="false" aria-labelledby={titleId} style={pos} dir="rtl" onKeyDown={keydown}>
   <div className="pp-head"><div><b id={titleId}>{label}</b><small>נוכחי: <bdi>{value||'טרם נבחר'}</bdi></small></div><button type="button" className="pp-close" aria-label="סגור בחירת פרופיל" onClick={()=>close(true)}>×</button></div>
   <div className="pp-caption">1. משפחת פרופילים</div>
   <div className="pp-f" dir="ltr" role="group" aria-label="משפחת פרופילים">{gs.map(g=><button type="button" key={g.family} title={FAMILY_LABEL[g.family]} aria-label={'משפחת '+g.family} aria-pressed={g.family===fam} onClick={()=>changeFamily(g.family)}><svg viewBox="0 0 24 24" aria-hidden>{g.family==='CHS'||g.family==='RD'?<circle cx="12" cy="12" r="9" fill={g.family==='RD'?'currentColor':'none'}/>:<path d={({'RHS':'M2 5H22V19H2Z','SHS':'M3 3H21V21H3Z','L':'M4 3V20H21','Z':'M3 3H12V21H21','C':'M19 7V3H5V21H19V17','UPN':'M19 3H5V21H19','UPE':'M19 3H5V21H19','PL':'M2 10H22V14H2Z'} as Record<string,string>)[g.family]||'M4 3H20M12 3V21M4 21H20'}/>}</svg>{g.family}</button>)}</div>
   {!group?<p className="pp-message">{gs.length?'בחר משפחה כדי להציג את המידות שלה.':'אין פרופילים מותרים לבחירה.'}</p>:<>
    <div className="pp-caption pp-size-head"><span>2. מידות {group.family}</span><span className="pp-count">{names.length}{free?' + 1 מותאם':''} חתכים</span></div>
    {sizes.length>1&&<label className="pp-envelope">מידת חתך (ללא עובי)<select aria-label="מידת חתך" dir="ltr" value={size} onChange={e=>{S(e.target.value);L(70)}}><option value="">כל המידות</option>{sizes.map(s=><option key={s} value={s}>{s}</option>)}</select></label>}
    <input ref={search} className="pp-search" type="search" dir="ltr" placeholder={group.family+' …'} aria-label="חיפוש פרופיל" value={q} onChange={e=>{Q(e.target.value);L(70)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const n=free?.name??names[0];if(n)pick(n)}else if(e.key==='ArrowDown'){e.preventDefault();pop.current?.querySelector<HTMLButtonElement>('[role=option]')?.focus()}}}/>
    <div className="pp-list-head"><span>חתך</span><span>משקל למטר</span></div>
    <div className="pp-l" id={listId} role="listbox" aria-label={'מידות '+group.family} dir="ltr" onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const bs=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=option]')],i=bs.indexOf(document.activeElement as HTMLButtonElement),next=bs[i+(e.key==='ArrowDown'?1:-1)];if(next)next.focus();else if(e.key==='ArrowUp')search.current?.focus()}}}>
     {names.slice(0,limit).map(n=><button type="button" role="option" aria-selected={n===value} key={n} onClick={()=>pick(n)}><b>{n}</b><span>{kg(n)}</span></button>)}
     {free&&<button type="button" role="option" aria-selected={false} onClick={()=>pick(free.name)}><b>{free.name} <small dir="rtl">מידה מיוחדת</small></b><span>{massPerMeter(free,7850).toFixed(1)} kg/m</span></button>}
     {!names.length&&!free&&near.map(n=><button type="button" role="option" aria-selected={false} key={n} onClick={()=>{onChange(n);close(true)}}><b>{n} <small dir="rtl">מידה קרובה</small></b><span>{kg(n)}</span></button>)}
     {!names.length&&!free&&<p dir="rtl">{near.length?'המידה שהוקלדה אינה קיימת בסדרה. אלה הקרובות אליה.':only?'אין מידות מתאימות במשפחה זו.':'אין מידה תואמת במשפחה זו. אפשר להקליד שם חתך מלא תקין.'}</p>}
    </div>
    {names.length>limit&&<button className="pp-more" type="button" onClick={()=>L(v=>v+70)}>הצג עוד {Math.min(70,names.length-limit)} מידות</button>}
    {size&&<button className="pp-clear" type="button" onClick={()=>{S('');L(70)}}>הצג את כל מידות {group.family}</button>}
   </>}
  </div>,target)}
 </div>
}
export function ProfilePick({label,value,onChange,families,only,changed,onReset,hint,disabled}:{label:string;value:string;onChange:(v:string)=>void;families?:Family[];only?:string[];changed?:boolean;onReset?:()=>void;hint?:string;disabled?:boolean}){
 const id=useId();return <Field label={label} id={id} hint={hint} changed={changed} onReset={onReset}><ProfileControl id={id} label={label} value={value} onChange={onChange} families={families} only={only} disabled={disabled}/></Field>
}
export function Modal({ title, children, onClose, wide, foot }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; foot?: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null); useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('[data-first]')?.focus(); return () => d.close(); }, []);
  return <dialog ref={r} className={wide ? 'dlg wide' : 'dlg'} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === r.current) onClose(); }}><div className="dlg-in"><header><h2>{title}</h2><button type="button" className="x" aria-label="סגירה" onClick={onClose}>✕</button></header><div className="dlg-b">{children}</div>{foot && <footer>{foot}</footer>}</div></dialog>;
}
export const Status = ({ s }: { s: 'ok' | 'warn' | 'bad' | 'none' }) => <i className={`dot ${s}`} aria-hidden />;
