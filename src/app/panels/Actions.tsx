import {Art21,launch21} from '../Menu21'
import {column20} from '../edit20'
import {dimensions18} from '../control18'
import { useEffect, useMemo, useRef, useState } from 'react';
import { jointName, ROLE_NAME } from '../../connect/engine';
import { jointDot } from '../../checks/centre';
import { massPerMeter, tryProfile } from '../../profiles/library';
import * as A from '../actions';
import { commands, like, search, sizeNow, topicOf, TOPICS, type Command, type Topic } from '../commands';
import { find, type Hit } from '../shell/find';
import { activeChecks, get, openJoint, select, setUi, toast, useStore, viewApi } from '../store';
import { Modal, Status } from '../ui/kit';
import { neighbours } from './ElemCard';

type File = Parameters<typeof commands>[0];
const go = (c: Command) => { const why = c.off?.(); if (why) { toast(why, true); return; } setUi({ dialog: null }); c.run(); };
type Row = { c: Command; h?: undefined } | { h: Hit; c?: undefined };
/** החיפוש המרכזי: פעולות, ומה שיש בפרויקט: חלק, ציר, פרופיל, קוד מחבר ושרטוט. בלי חיפוש מוצגות קודם הפעולות הנפוצות של הנושא */
export function ActionsDialog({ file }: { file: File }) {
  const s = useStore((x) => x), all = useMemo(() => commands(file), []), [q, setQ] = useState(''), [topic, setTopic] = useState<Topic>(topicOf[s.ui.ws]), [at, setAt] = useState(0), box = useRef<HTMLUListElement>(null), typed = !!q.trim();
  const hits = useMemo(() => find(s, q), [s.m, s.busy, s.failed, q]), rows: Row[] = typed ? [...hits.filter((h) => h.exact).map((h) => ({ h })), ...search(all, q).map((c) => ({ c })), ...hits.filter((h) => !h.exact).map((h) => ({ h }))] : [...all.filter((c) => c.topic === topic && c.top), ...all.filter((c) => c.topic === topic && !c.top)].map((c) => ({ c })), more = typed ? -1 : rows.findIndex((r) => !r.c?.top);
  const run = (r: Row) => { if (r.c) go(r.c); else { setUi({ dialog: null }); r.h.run(); } };
  useEffect(() => setAt(0), [q, topic]); useEffect(() => { box.current?.querySelector('[data-on=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return <Modal title="חיפוש ופעולות" wide onClose={() => setUi({ dialog: null })}><div className="cmds" onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((x) => Math.max(0, Math.min(rows.length - 1, x + (e.key === 'ArrowDown' ? 1 : -1)))); } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && rows[at]) { e.preventDefault(); run(rows[at]!); } }}>
    <input className="txt" data-first aria-label="חיפוש פעולה" placeholder="מספר חלק, ציר, פרופיל, קוד מחבר או פעולה. למשל: IPE300, ציר A, J-01, רוח" value={q} onChange={(e) => setQ(e.target.value)} />
    <nav aria-label="נושאים">{TOPICS.map((t) => <button type="button" key={t} aria-current={!typed && t === topic} onClick={() => { setQ(''); setTopic(t); }}>{t}</button>)}</nav>
    <ul ref={box}>{rows.map((r, i) => { const why = r.c?.off?.(); return <li key={r.c?.id ?? r.h!.id} className={i === more ? 'more' : ''}><button type="button" data-on={i === at} className={why ? 'off' : ''} title={why ?? ''} onPointerMove={() => at !== i && setAt(i)} onClick={() => run(r)}>{r.c ? <><span>{r.c.name}</span><small>{why ?? (typed ? r.c.topic : r.c.keys ? <kbd dir="ltr">{r.c.keys}</kbd> : '')}</small></> : <><span><bdi>{r.h!.name}</bdi> <small>{r.h!.sub}</small></span><small>{r.h!.group}</small></>}</button></li>; })}{!rows.length && <li className="note">{s.busy ? 'המודל מחושב. החיפוש בפרויקט יחזור בעוד רגע.' : 'לא נמצא. אפשר לנסות מילה אחרת, או לבחור נושא.'}</li>}</ul>
  </div></Modal>;
}

/** תפריט לחיצה ימנית: רק מה ששייך לאלמנט שלחצו עליו */
export function ElementMenu({ x, y, id, onClose }: { x: number; y: number; id: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), m = useStore((s) => s.m), on = useStore(activeChecks), [pos, setPos] = useState({ x, y }), e = m.elems.find((q) => q.id === id), sel = useStore((s) => s.ui.sel), ids = sel.includes(id) ? sel : [id];
  useEffect(() => { const b = box.current!, r = b.offsetParent!.getBoundingClientRect(); setPos({ x: Math.max(6, Math.min(x, r.width - b.offsetWidth - 6)), y: Math.max(6, Math.min(y, r.height - b.offsetHeight - 6)) }); b.querySelector('button')?.focus(); const f = (ev: Event) => { if (!b.contains(ev.target as Node)) onClose(); }, k = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.stopPropagation(); onClose(); } }; document.addEventListener('pointerdown', f, true); document.addEventListener('keydown', k, true); return () => { document.removeEventListener('pointerdown', f, true); document.removeEventListener('keydown', k, true); }; }, []);
  const shed20=get().p.objects.find(o=>o.id===e?.objId&&o.gen==='shed')
  const column=shed20&&column20(shed20,id)
  if (!e) return null; const act = (f: () => void) => () => { onClose(); f(); }, js = [...m.joints.values()].filter((j) => j.site.sec.id === id || j.site.main?.id === id).slice(0, 4), near = neighbours(e.profile), kg = (n: string) => massPerMeter(tryProfile(n)!, 7850).toFixed(1), nav = (ev: React.KeyboardEvent) => { if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return; ev.preventDefault(); const l = [...box.current!.querySelectorAll('button')], i = l.indexOf(document.activeElement as HTMLButtonElement); l[(i + (ev.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus(); };
  return <div className="menu" role="menu" aria-label={`פעולות על ${ROLE_NAME[e.role]}`} ref={box} style={{ left: pos.x, top: pos.y }} onKeyDown={nav} onContextMenu={(ev) => ev.preventDefault()}>
    <header><b>{ids.length > 1 ? `${ids.length} אלמנטים` : ROLE_NAME[e.role]}</b><bdi dir="ltr">{e.profile}</bdi></header>
    <div className="act21">    <button type="button" role="menuitem" onClick={act(() => setUi({ tool: { k: 'move', copy: false } }))}>הזזה</button><button type="button" role="menuitem" onClick={act(() => setUi({ tool: { k: 'move', copy: true } }))}>העתקה</button>{m.forcesValid && <button type="button" role="menuitem" onClick={act(sizeNow)}>הצעת פרופילים</button>}<button type="button" role="menuitem" className="danger" onClick={act(() => A.deleteElements(ids))}>מחיקה</button></div>
    {shed20&&e.role==='rafter'&&dimensions18(shed20).length>0&&<div className="ends21">{(['left','right'] as const).map((key,i)=><button type="button" role="menuitem" key={key} onClick={act(()=>setUi({objId:shed20.id,mode18:'dims',request20:{key,side:0,op:'edit'},solo:null,tool:null,view:{k:'3d'}}))}>{i?'קונזולה ימנית':'קונזולה שמאלית'}<b>{dimensions18(shed20).find(x=>x.key===key)?.value} מ״מ</b></button>)}</div>}
    <button role="menuitem" onClick={act(()=>launch21('profile'))}><Art21 name="IPE"/>החלפת פרופיל</button>
    {js.length>0&&<button role="menuitem" onClick={act(()=>launch21('joint'))}><Art21 name="beamColumn"/>בחירת חיבור במודל</button>}
    {shed20&&dimensions18(shed20).length>0&&<button type="button" role="menuitem" onClick={act(()=>setUi({objId:shed20.id,mode18:'dims',solo:null,tool:null,view:{k:'3d'}}))}><Art21 name="measure"/>{e.role==='purlin'?'עריכת חלוקת פטות':e.role==='column'?'צירים, גבהים ודילול':'עריכה בידיות ומידות'}</button>}
    {shed20&&column&&dimensions18(shed20).length>0&&<button type="button" role="menuitem" onClick={act(()=>setUi({objId:shed20.id,mode18:'dims',request20:{...column,op:'beam'},solo:null,tool:null,view:{k:'3d'}}))}>דילול העמוד · קורה או מסבך</button>}
    {near.length > 1 && <div className="menu-p" role="group" aria-label="החלפת פרופיל">{near.map((n) => <button type="button" role="menuitem" key={n} aria-pressed={n === e.profile} onClick={act(() => n !== e.profile && A.editElements(ids, { profile: n }))}><b dir="ltr">{n}</b><small>{kg(n)} ק״ג/מ׳</small></button>)}</div>}
    <button type="button" role="menuitem" onClick={act(() => like('same'))}>בחירת הזהים</button><button type="button" role="menuitem" onClick={act(() => setUi({ solo: ids }))}>הצגה לבד</button><button type="button" role="menuitem" onClick={act(() => viewApi.zoom?.())}>התמקדות</button>
    {js.length > 0 && <hr />}{js.map((j) => <button type="button" role="menuitem" key={j.id} title={j.id} onClick={act(() => openJoint(j.id))}><Status s={jointDot(j, on)} />{jointName(j) || 'ללא מחבר'}<small dir="ltr">{j.id.split('/').pop()?.slice(-13)}</small></button>)}

  </div>;
}
/** לחיצה ימנית על אלמנט שלא נבחר בוחרת אותו קודם */
export const menuAt = (id: string) => { const { ui } = get(); if (!ui.sel.includes(id)) select([id]); if (ui.ws !== 'model') setUi({ ws: 'model', jointId: null }); };
