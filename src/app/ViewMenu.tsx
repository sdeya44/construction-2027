import { useEffect, useRef, useState } from 'react';
import { setUi, useStore } from './store';
import { VIEW_MODES } from './view-modes';

const LAYERS = [['clad', 'חיפוי'], ['plates', 'פלטות'], ['bolts', 'ברגים'], ['grid', 'צירים'], ['axisDims', 'מידות צירים'], ['edges', 'קווי מתאר']] as const;
/** מה רואים על המודל: שכבות בכל הסביבות, ומצבי תצוגה בסביבת המודל. מספר המצבים הפעילים מוצג גם כשהתפריט סגור */
export function ViewMenu() {
  const s = useStore((x) => x), { ui } = s, [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  const modes = ui.ws === 'model' && s.m.elems.length > 0 ? VIEW_MODES : [], /* צבעי הרכיבים הם ברירת המחדל, ולכן אינם נספרים כמצב מיוחד */ on = modes.filter((m) => m.id !== 'roles' && m.on(s));
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopImmediatePropagation(); setOpen(false); btn.current?.focus(); };
    addEventListener('pointerdown', out, true); addEventListener('keydown', esc, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', esc, true); };
  }, [open]);
  return <div className="viewmenu" ref={box}>
    <button type="button" ref={btn} data-icon="layers" aria-expanded={open} title={on.length ? `פעיל: ${on.map((m) => m.name).join(', ')}` : undefined} onClick={() => setOpen(!open)}>שכבות{on.length > 0 && <b aria-label={`${on.length} מצבי תצוגה פעילים`}>{on.length}</b>}</button>
    {open && <div className="layerMenu17" role="group" aria-label="שכבות ותצוגה">
      {LAYERS.map(([k, l]) => <label key={k}><input type="checkbox" checked={ui.show[k]} onChange={() => setUi({ show: { ...ui.show, [k]: !ui.show[k] } })} />{l}</label>)}
      {modes.length > 0 && <><h3>מצבי תצוגה</h3>{modes.map((m) => { const why = m.off?.(s); return <label key={m.id} title={why ?? m.hint} data-off={!!why || undefined}><input type="checkbox" data-mode={m.id} disabled={!!why && !m.on(s)} checked={m.on(s)} onChange={() => { m.run(); if (m.opens) setOpen(false); }} />{m.name}{why && <small>{why}</small>}</label>; })}</>}
    </div>}
  </div>;
}
