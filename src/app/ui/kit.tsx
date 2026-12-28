import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { catalogNames, getProfile, massPerMeter, tryProfile } from '../../profiles/library';
import type { Family } from '../../profiles/library';
import { evalNumber, fmt } from './text';

/** רכיבי הטופס של התוכנה. כולם פועלים במקלדת, ומציגים יחידה ותחום. */
export const Btn = ({ children, onClick, kind = '', disabled, title, on, small, busy }: { children: ReactNode; onClick?: () => void; kind?: '' | 'main' | 'ghost' | 'danger'; disabled?: boolean; title?: string; on?: boolean; small?: boolean; busy?: boolean }) =>
  <button type="button" className={`btn ${kind} ${small ? 'small' : ''} ${on ? 'on' : ''}`} onClick={onClick} disabled={disabled || busy} title={title} aria-pressed={on}>{children}</button>;

export function Section({ title, children, open = true, extra }: { title: string; children: ReactNode; open?: boolean; extra?: ReactNode }) {
  const [o, setO] = useState(open);
  return <section className="sec"><header><button type="button" className="sec-t" aria-expanded={o} onClick={() => setO(!o)}><i className={o ? 'chev open' : 'chev'} aria-hidden />{title}</button>{extra}</header>{o && <div className="sec-b">{children}</div>}</section>;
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

let groups: { family: Family; names: string[] }[] | null = null;
const GROUPS = () => (groups ??= catalogNames().map((g) => ({ family: g.family, names: [...new Set(g.names)] })));
/** בחירת פרופיל: סדרות, חיפוש, משקל, וגם שם חופשי שהתוכנה יודעת לפענח */
export function ProfilePick({ label, value, onChange, families, only, changed, onReset, hint }: { label: string; value: string; onChange: (v: string) => void; families?: Family[]; only?: string[]; changed?: boolean; onReset?: () => void; hint?: string }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), box = useRef<HTMLDivElement>(null), cur = tryProfile(value)?.family, gs = useMemo(() => GROUPS().filter((g) => !families?.length || families.includes(g.family)), [families]);
  const [fam, setFam] = useState<Family>(cur && gs.some((g) => g.family === cur) ? cur : gs[0]?.family ?? 'IPE'), id = useId();
  useEffect(() => { if (!open) return; if (cur && gs.some((g) => g.family === cur)) setFam(cur); const f = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f); }, [open]);
  const key = (s: string) => s.toUpperCase().replace(/[\s×*]/g, (c) => (c === ' ' ? '' : 'X')), k = key(q);
  const list = only ?? (k ? gs.flatMap((g) => g.names).filter((n) => key(n).includes(k)).slice(0, 80) : gs.find((g) => g.family === fam)?.names ?? []), free = k && !only ? tryProfile(q.trim()) : null, okFree = free && (!families?.length || families.includes(free.family)) && !list.includes(free.name) ? free : null;
  const kg = (n: string) => { const p = tryProfile(n); return p ? `${massPerMeter(p, 7850).toFixed(1)}` : ''; }, pickIt = (n: string) => { onChange(n); setOpen(false); setQ(''); };
  return <Field label={label} id={id} {...(hint ? { hint } : {})} {...(changed ? { changed } : {})} {...(onReset ? { onReset } : {})}><div className="pp" ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
    <button type="button" id={id} className="pp-b" dir="ltr" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen(!open)}><i className="chev open" aria-hidden />{value || 'שונים'}</button>
    {open && <div className="pp-pop">
      {!only && <input autoFocus dir="ltr" placeholder="IPE300, SHS100x5…" aria-label="חיפוש פרופיל" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { const n = okFree?.name ?? list[0]; if (n) pickIt(n); } }} />}
      {!only && !k && <div className="pp-f" dir="ltr">{gs.map((g) => <button type="button" key={g.family} aria-pressed={g.family === fam} onClick={() => setFam(g.family)}>{g.family}</button>)}</div>}
      <div className="pp-l" role="listbox" dir="ltr">{okFree && <button type="button" role="option" aria-selected={false} onClick={() => pickIt(okFree.name)}><b>{okFree.name}</b><span>{massPerMeter(getProfile(okFree.name), 7850).toFixed(1)} kg/m</span></button>}{list.map((n) => <button type="button" role="option" aria-selected={n === value} key={n} onClick={() => pickIt(n)}><b>{n}</b><span>{kg(n)} kg/m</span></button>)}{!list.length && !okFree && <p dir="rtl">אין פרופיל כזה</p>}</div>
    </div>}</div></Field>;
}
export function Modal({ title, children, onClose, wide, foot }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; foot?: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null); useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('[data-first]')?.focus(); return () => d.close(); }, []);
  return <dialog ref={r} className={wide ? 'dlg wide' : 'dlg'} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === r.current) onClose(); }}><div className="dlg-in"><header><h2>{title}</h2><button type="button" className="x" aria-label="סגירה" onClick={onClose}>✕</button></header><div className="dlg-b">{children}</div>{foot && <footer>{foot}</footer>}</div></dialog>;
}
export const Status = ({ s }: { s: 'ok' | 'warn' | 'bad' | 'none' }) => <i className={`dot ${s}`} aria-hidden />;
