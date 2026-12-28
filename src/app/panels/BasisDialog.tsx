import { useEffect, useState } from 'react';
import { entryOf, gaps, GROUPS, invalid, isChanged, itemOf, ITEMS, LIMIT_SOURCE, note, problems, STANDARDS, unused, valueOf, type Evidence, type GroupId, type Item, type Value } from '../../basis';
import type { Project, Steel } from '../../model/types';
import * as A from '../actions';
import { commit, get, setUi, useStore } from '../store';
import { Check, Modal, Num, Seg, Select, Text } from '../ui/kit';

/** על מה נשען הערך המוצג. "נקרא מהתקן" נאמר רק על ערך שנקרא מהמסמך עצמו. */
const EVIDENCE: Record<Evidence, string> = { read: 'נקרא מהתקן', library: 'הוצלב עם ספרייה', memory: 'לא הוצלב מול מסמך', software: 'הנחת תוכנה', start: 'ערך התחלה' };
const EFFECT = { analysis: 'שינוי מחייב הרצה חדשה של האנליזה', joints: 'שינוי מחשב מחדש את המחברים. האנליזה נשארת', service: 'שינוי משפיע על בדיקת השירות בלבד', geometry: 'שינוי בודק מחדש את ההתנגשויות', thin: 'שינוי מחשב מחדש את בדיקת הפטות. האנליזה נשארת', none: '' } as const;
type Tab = GroupId | 'standards' | 'log';
type Filter = 'all' | 'gaps' | 'changed';
const show = (i: Item | undefined, v: Value): string => (v === null ? 'חסר' : typeof v === 'boolean' ? (v ? 'כן' : 'לא') : i?.options?.find((o) => o.v === v)?.label ?? `${v}`);

export function BasisDialog() {
  const p = useStore((s) => s.p), ran = useStore((s) => !!s.p.forces), b = p.basis, [tab, setTab] = useState<Tab>(() => (get().ui.focus?.startsWith('basis:') ? (get().ui.focus!.slice(6) as Tab) : 'applies')), [filter, setFilter] = useState<Filter>('all');
  const gap = new Map(gaps(b).map((g) => [g.id, g.text])), bad = problems(b), ch = ITEMS.filter((i) => isChanged(b, i)), rows = filter === 'gaps' ? ITEMS.filter((i) => gap.has(i.id)) : filter === 'changed' ? ch : ITEMS.filter((i) => i.group === tab && !unused(b, i.id));
  const eff = [...new Set(rows.filter((i) => !i.fixed).map((i) => i.affects))].filter((e) => e !== 'none' && (e !== 'analysis' || ran)), pick = (t: Tab) => { setTab(t); setFilter('all'); };
  return <Modal wide title="הגדרות הנדסיות" onClose={() => setUi({ dialog: null, focus: null })}><div className="basis">
    <nav aria-label="קבוצות"><button type="button" aria-current={filter === 'all' && tab === 'standards'} onClick={() => pick('standards')}>תקנים ומסמכים</button>
      {GROUPS.map((g) => { const n = ITEMS.filter((i) => i.group === g.id && gap.has(i.id)).length; return <button type="button" key={g.id} aria-current={filter === 'all' && tab === g.id} onClick={() => pick(g.id)}>{g.name}{n > 0 && <b title={`${n} עדיין פתוחים`}>{n}</b>}</button>; })}
      <button type="button" aria-current={filter === 'all' && tab === 'log'} onClick={() => pick('log')}>יומן שינויים{b.log.length > 0 && <small>{b.log.length}</small>}</button></nav>
    <div className="bmain">
      <Seg<Filter> label="סינון" value={filter} onChange={setFilter} options={[{ v: 'all', label: 'לפי קבוצה' }, { v: 'gaps', label: `מה חסר (${gap.size})` }, { v: 'changed', label: `מה שונה מברירת המחדל (${ch.length})` }]} />
      {bad.length > 0 && <div className="alert bad" role="alert"><b>חוסם ייצור</b>{bad.map((x) => <p key={x}>{x}</p>)}</div>}
      {filter === 'all' && tab === 'standards' ? <Standards p={p} /> : filter === 'all' && tab === 'log' ? <Log p={p} /> : <>
        {filter === 'all' && tab === 'resistance' && <Materials p={p} />}
        {rows.length ? <div className="brows"><div className="brow head" aria-hidden><span>ערך</span><span /><span>מקור או נימוק</span><span>מצב</span></div>{rows.map((i) => <Row key={i.id} p={p} i={i} gap={gap.get(i.id)} />)}</div> : <p className="note">{filter === 'gaps' ? 'כל הערכים נקבעו.' : 'לא שונה אף ערך.'}</p>}
        {filter === 'all' && tab === 'resistance' && <p className="note">{note(b)}</p>}{filter === 'all' && tab === 'engine' && <p className="note">הספים האלה מגינים על התוצאה, ולכן אינם ניתנים לשינוי.</p>}
        {filter === 'all' && tab === 'service' && <p className="note">{LIMIT_SOURCE}.</p>}
        {eff.map((e) => <p className="note" key={e}>{EFFECT[e]}.</p>)}
      </>}
    </div>
  </div></Modal>;
}

function Row({ p, i, gap }: { p: Project; i: Item; gap: string | undefined }) {
  const b = p.basis, e = entryOf(b, i.id), v = valueOf(b, i.id), changed = isChanged(b, i), set = (x: Value) => A.setBasis(i.id, x), back = { changed, onReset: () => A.setBasis(i.id, null, '') }, wrong = !i.fixed && v !== null && !!invalid(i, v), hint = i.hint ? { hint: i.hint } : {};
  const src = i.strict && changed && !e?.source.trim(), state = wrong ? 'ערך לא תקין' : src ? 'חסר מקור' : i.auto && v === null ? i.auto : gap ?? (changed || (i.evidence === 'start' && e?.source) ? 'נקבע לפרויקט' : i.only && i.evidence === 'start' ? i.only : EVIDENCE[i.evidence]);
  return <div className="brow">
    {i.fixed ? <div className="fld"><label>{i.label}</label><div className="ctl"><b dir="ltr">{String(v)} {i.unit}</b></div></div>
      : typeof i.value === 'boolean' ? <div className="fld"><label>{i.label}{i.hint && <small>{i.hint}</small>}</label><div className="ctl"><Check label={v ? 'חלה' : 'לא חלה'} value={v === true} onChange={set} /></div></div>
        : i.options ? <Select label={i.label} value={String(v)} options={i.options} onChange={set} {...back} {...hint} />
          : <Num label={i.label} unit={i.unit} value={typeof v === 'number' ? v : undefined} {...(i.min !== undefined ? { min: i.min } : {})} {...(i.max !== undefined ? { max: i.max } : {})} step={i.step ?? 1} optional={i.value === null} onChange={(x) => (x !== undefined || i.value === null) && set(x ?? null)} {...back} {...hint} />}
    {i.fixed ? <span className="ref">{i.ref}</span> : <Source i={i} value={e?.source ?? ''} v={v} />}
    <span className={`bst ${wrong || src ? 'bad' : gap ? 'warn' : ''}`}><i className={`dot ${wrong || src ? 'bad' : gap ? 'warn' : changed || i.evidence === 'read' || (i.evidence === 'start' && e?.source) ? 'ok' : 'none'}`} aria-hidden />{state}</span>
  </div>;
}
function Source({ i, value, v }: { i: Item; value: string; v: Value }) {
  const [t, setT] = useState(value); useEffect(() => setT(value), [value]);
  return <input className="txt" aria-label={`${i.label}: מקור או נימוק`} title={i.ref} value={t} placeholder={i.group === 'applies' && (v === 'no' || v === false) ? 'למה לא חל' : i.ref} onChange={(e) => setT(e.target.value)} onBlur={() => t !== value && A.setSource([i.id], t)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}
function Standards({ p }: { p: Project }) {
  const loads = ['dead', 'live', 'vb', 'terrain', ...(valueOf(p.basis, 'snowOn') === 'yes' ? ['snow'] : [])], [src, setSrc] = useState('');
  return <div className="bform"><table><tbody>{STANDARDS.map((s) => <tr key={s.part}><td>{s.topic}</td><td><b dir="ltr">{s.part}</b></td></tr>)}</tbody></table>
    <p className="note">הנוסחאות בתוכנה כתובות למהדורות האלה, ולכן אי אפשר להחליף מהדורה. הנספח הלאומי של ת״י 1225 אינו בתוכנה. ערך שונה מתוכו מזינים בשורה שלו, עם המקור.</p>
    <Text label="נספח לאומי או מסמך בסיס" value={p.basis.annex} placeholder="שם ומהדורה" onChange={A.setAnnex} />
    <Text label="שם המתכנן, לרישום שינויים" value={p.meta.designer} onChange={(designer) => commit((q) => ({ ...q, meta: { ...q.meta, designer } }))} />
    <Text label="מקור אחד לכל עומסי האתר" value={src} placeholder="למשל ת״י 414, אזור ותאריך" onChange={(v) => { setSrc(''); if (v.trim()) A.setSource(loads, v); }} /></div>;
}
function Materials({ p }: { p: Project }) {
  const s = p.settings, set = (x: Partial<Project['settings']>) => commit((q) => ({ ...q, settings: { ...q.settings, ...x } }));
  return <div className="bform"><Select<Steel> label="פלדה" value={s.steel} options={(['S235', 'S275', 'S355'] as const).map((v) => ({ v, label: v }))} onChange={(steel) => set({ steel })} /><Select label="דרגת ברגים" value={s.boltGrade} options={['4.6', '5.6', '8.8', '10.9'].map((v) => ({ v, label: v }))} onChange={(boltGrade) => set({ boltGrade })} /><Select label="דרגת ביצוע" value={s.execClass} options={(['EXC1', 'EXC2', 'EXC3'] as const).map((v) => ({ v, label: v }))} onChange={(execClass) => set({ execClass })} /></div>;
}
function Log({ p }: { p: Project }) {
  const l = [...p.basis.log].reverse(); if (!l.length) return <p className="note">עדיין לא שונה אף ערך.</p>;
  return <div className="scroll"><table><thead><tr><th>ערך</th><th>היה</th><th>נקבע</th><th>מקור</th><th>מי ומתי</th></tr></thead><tbody>{l.map((c, k) => { const i = itemOf(c.id); return <tr key={k}><td>{i?.label ?? c.id}</td><td>{show(i, c.from)}</td><td><b>{show(i, c.to)}</b></td><td>{c.source || 'לא נרשם'}</td><td>{c.by || 'לא נרשם'}<br /><small>{c.at && new Date(c.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</small></td></tr>; })}</tbody></table></div>;
}
