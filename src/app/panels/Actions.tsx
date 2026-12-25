import { useEffect, useMemo, useRef, useState } from 'react';
import { jointName, ROLE_NAME } from '../../connect/engine';
import { jointDot } from '../../checks/centre';
import { massPerMeter, tryProfile } from '../../profiles/library';
import * as A from '../actions';
import { commands, like, search, sizeNow, topicOf, TOPICS, type Command, type Topic } from '../commands';
import { activeChecks, get, openJoint, select, setUi, toast, useStore, viewApi } from '../store';
import { Modal, Status } from '../ui/kit';
import { neighbours } from './ElemCard';

type File = Parameters<typeof commands>[0];
const go = (c: Command) => { const why = c.off?.(); if (why) { toast(why, true); return; } setUi({ dialog: null }); c.run(); };
/** כל הפעולות: חיפוש אחד, ונושאים בצד. בלי חיפוש מוצגות קודם הפעולות הנפוצות של הנושא */
export function ActionsDialog({ file }: { file: File }) {
  const ws = useStore((s) => s.ui.ws), all = useMemo(() => commands(file), []), [q, setQ] = useState(''), [topic, setTopic] = useState<Topic>(topicOf[ws]), [at, setAt] = useState(0), list = q.trim() ? search(all, q) : [...all.filter((c) => c.topic === topic && c.top), ...all.filter((c) => c.topic === topic && !c.top)], box = useRef<HTMLUListElement>(null), more = q.trim() ? -1 : list.findIndex((c) => !c.top);
  useEffect(() => setAt(0), [q, topic]); useEffect(() => { box.current?.querySelector('[data-on=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return <Modal title="כל הפעולות" wide onClose={() => setUi({ dialog: null })}><div className="cmds" onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((x) => Math.max(0, Math.min(list.length - 1, x + (e.key === 'ArrowDown' ? 1 : -1)))); } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && list[at]) { e.preventDefault(); go(list[at]!); } }}>
    <input className="txt" data-first aria-label="חיפוש פעולה" placeholder="מה לעשות? למשל: רוח, חיתוך, פטה" value={q} onChange={(e) => setQ(e.target.value)} />
    <nav aria-label="נושאים">{TOPICS.map((t) => <button type="button" key={t} aria-current={!q.trim() && t === topic} onClick={() => { setQ(''); setTopic(t); }}>{t}</button>)}</nav>
    <ul ref={box}>{list.map((c, i) => { const why = c.off?.(); return <li key={c.id} className={i === more ? 'more' : ''}><button type="button" data-on={i === at} className={why ? 'off' : ''} title={why ?? ''} onPointerMove={() => at !== i && setAt(i)} onClick={() => go(c)}><span>{c.name}</span><small>{why ?? (q.trim() ? c.topic : c.keys ? <kbd dir="ltr">{c.keys}</kbd> : '')}</small></button></li>; })}{!list.length && <li className="note">לא נמצאה פעולה. אפשר לנסות מילה אחרת, או לבחור נושא.</li>}</ul>
  </div></Modal>;
}

/** תפריט לחיצה ימנית: רק מה ששייך לאלמנט שלחצו עליו */
export function ElementMenu({ x, y, id, onClose }: { x: number; y: number; id: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), m = useStore((s) => s.m), on = useStore(activeChecks), [pos, setPos] = useState({ x, y }), e = m.elems.find((q) => q.id === id), sel = useStore((s) => s.ui.sel), ids = sel.includes(id) ? sel : [id];
  useEffect(() => { const b = box.current!, r = b.offsetParent!.getBoundingClientRect(); setPos({ x: Math.max(6, Math.min(x, r.width - b.offsetWidth - 6)), y: Math.max(6, Math.min(y, r.height - b.offsetHeight - 6)) }); b.querySelector('button')?.focus(); const f = (ev: Event) => { if (!b.contains(ev.target as Node)) onClose(); }, k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); onClose(); } }; document.addEventListener('pointerdown', f, true); document.addEventListener('keydown', k, true); return () => { document.removeEventListener('pointerdown', f, true); document.removeEventListener('keydown', k, true); }; }, []);
  if (!e) return null; const act = (f: () => void) => () => { onClose(); f(); }, js = [...m.joints.values()].filter((j) => j.site.sec.id === id || j.site.main?.id === id).slice(0, 4), near = neighbours(e.profile), kg = (n: string) => massPerMeter(tryProfile(n)!, 7850).toFixed(1), nav = (ev: React.KeyboardEvent) => { if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return; ev.preventDefault(); const l = [...box.current!.querySelectorAll('button')], i = l.indexOf(document.activeElement as HTMLButtonElement); l[(i + (ev.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus(); };
  return <div className="menu" role="menu" aria-label={`פעולות על ${ROLE_NAME[e.role]}`} ref={box} style={{ left: pos.x, top: pos.y }} onKeyDown={nav} onContextMenu={(ev) => ev.preventDefault()}>
    <header><b>{ids.length > 1 ? `${ids.length} אלמנטים` : ROLE_NAME[e.role]}</b><bdi dir="ltr">{e.profile}</bdi></header>
    {near.length > 1 && <div className="menu-p" role="group" aria-label="החלפת פרופיל">{near.map((n) => <button type="button" role="menuitem" key={n} aria-pressed={n === e.profile} onClick={act(() => n !== e.profile && A.editElements(ids, { profile: n }))}><b dir="ltr">{n}</b><small>{kg(n)} ק״ג/מ׳</small></button>)}</div>}
    <button type="button" role="menuitem" onClick={act(() => like('same'))}>בחירת הזהים</button><button type="button" role="menuitem" onClick={act(() => setUi({ solo: ids }))}>הצגה לבד</button><button type="button" role="menuitem" onClick={act(() => viewApi.zoom?.())}>התמקדות</button>
    {js.length > 0 && <hr />}{js.map((j) => <button type="button" role="menuitem" key={j.id} onClick={act(() => openJoint(j.id))}><Status s={jointDot(j, on)} />{jointName(j) || 'ללא מחבר'}</button>)}<hr />
    <button type="button" role="menuitem" onClick={act(() => setUi({ tool: { k: 'move', copy: false } }))}>הזזה</button><button type="button" role="menuitem" onClick={act(() => setUi({ tool: { k: 'move', copy: true } }))}>העתקה</button>{m.forcesValid && <button type="button" role="menuitem" onClick={act(sizeNow)}>הצעת פרופילים</button>}<button type="button" role="menuitem" className="danger" onClick={act(() => A.deleteElements(ids))}>מחיקה</button>
  </div>;
}
/** לחיצה ימנית על אלמנט שלא נבחר בוחרת אותו קודם */
export const menuAt = (id: string) => { const { ui } = get(); if (!ui.sel.includes(id)) select([id]); if (ui.ws !== 'model') setUi({ ws: 'model', jointId: null }); };
