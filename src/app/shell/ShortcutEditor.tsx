import { useMemo, useState } from 'react';
import { commands } from '../commands';
import { useStore } from '../store';
import { Btn } from '../ui/kit';
import { comboOf, DEFAULT_KEYS, keyFor, ownKeys, resetKey, resetKeys, setKey, useKeys } from './keys';

const none = { save: () => {}, open: () => {}, fresh: () => {} };
/** שינוי קיצורי המקלדת. מוצגות הפעולות שיש להן קיצור, ואפשר להוסיף קיצור לכל פעולה אחרת */
export function ShortcutEditor() {
  useKeys(); const id0 = useStore((s) => s.p.id), all = useMemo(() => commands(none), [id0]), [edit, setEdit] = useState<string | null>(null), [msg, setMsg] = useState(''), [add, setAdd] = useState('');
  const name = (id: string) => all.find((c) => c.id === id)?.name ?? id, ids = [...new Set([...Object.keys(DEFAULT_KEYS), ...Object.keys(ownKeys()), ...(add ? [add] : [])])].filter((id) => all.some((c) => c.id === id));
  const told = (r: ReturnType<typeof setKey>) => { setMsg(!r ? '' : 'bad' in r ? r.bad : `הצירוף כבר משמש את "${name(r.taken)}". קודם משנים שם.`); return !r; };
  const press = (id: string) => (e: React.KeyboardEvent) => { if (e.key === 'Tab') return; e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { setEdit(null); setMsg(''); return; } if (e.key === 'Backspace') { told(setKey(id, '')); setEdit(null); return; } const c = comboOf(e.nativeEvent); if (c && told(setKey(id, c))) setEdit(null); };
  return <section className="keyset" aria-label="קיצורי מקלדת"><header><h3>קיצורי מקלדת</h3>{Object.keys(ownKeys()).length > 0 && <Btn small kind="ghost" onClick={() => { resetKeys(); setMsg(''); }}>חזרה לכל ברירות המחדל</Btn>}</header>
    <p className="note">לוחצים על קיצור ואז על הצירוף החדש. Backspace מסיר, Esc מבטל. השינוי נשמר במחשב הזה.</p>
    {msg && <p className="bad-t" role="alert">{msg}</p>}
    <ul>{ids.map((id) => <li key={id}><span>{name(id)}</span>{Object.hasOwn(ownKeys(), id) && <button type="button" className="lnk" onClick={() => told(resetKey(id))}>ברירת מחדל</button>}<button type="button" className="keybtn" aria-label={`קיצור עבור ${name(id)}: ${keyFor(id) ?? 'ללא'}`} aria-pressed={edit === id} onClick={() => { setEdit(id); setMsg(''); }} onBlur={() => setEdit((x) => (x === id ? null : x))} onKeyDown={edit === id ? press(id) : undefined}>{edit === id ? 'לחצו על הצירוף' : <kbd dir="ltr">{keyFor(id) ?? 'ללא'}</kbd>}</button></li>)}</ul>
    <label className="keyadd"><span>קיצור לפעולה נוספת</span><select value="" onChange={(e) => { setAdd(e.target.value); setEdit(null); }}><option value="">בחירה…</option>{all.filter((c) => !ids.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
  </section>;
}
