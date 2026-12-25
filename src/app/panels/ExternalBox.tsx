import { useMemo, useRef, useState } from 'react';
import { coverage, STATE_NAME } from '../../checks/coverage';
import { CLOSABLE, externalState, itemOfIssue, openChecks, STATE_TEXT } from '../../external';
import { addExternal, dropExternal } from '../actions';
import { toast, useStore } from '../store';
import { Btn, Check, Section, Text } from '../ui/kit';

/** מה שהתוכנה לא השלימה או פסלה, והמסמכים שסוגרים אותו */
export function ExternalBox() {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), env = useStore((s) => s.env), busy = useStore((s) => s.busy), [add, setAdd] = useState(false);
  const all = useMemo(() => coverage(m, env), [m, env]), open = useMemo(() => openChecks(p, m, all), [p, m, all]), bad = useMemo(() => m.issues.flatMap((i) => { const id = itemOfIssue(i); return id ? [{ id, text: i.message }] : []; }), [m]);
  return <Section title={`חישובים חיצוניים (${p.external.length})`}>
    {open.length > 0 ? <><p>הבדיקות האלה לא הושלמו בתוכנה. ייצור נפתח אחרי שמצרפים להן חישוב של המתכנן:</p><ul className="dots">{open.map((c) => <li key={c.id}>{c.name}: {STATE_NAME[c.state]}{!CLOSABLE.has(c.state) && '. כשל נסגר לפי פריט, או מתוקן במודל'}</li>)}</ul></> : <p className="note">לכל בדיקה פתוחה יש חישוב בתוקף.</p>}
    {p.external.map((x) => { const s = externalState(p, m, x); return <div key={x.id} className={`ext ${s === 'valid' ? '' : 'bad-t'}`}><b>{x.id}: {x.ref}</b><p className="note">{x.by}. {x.edition}, {x.clause}. צירוף {x.combos}. {x.group ? x.checks.map((c) => all.find((a) => a.id === c)?.name ?? c).join(', ') : `${x.items.length} פריטים`}. <bdi dir="ltr">{x.file.name}</bdi></p><p className="note">{STATE_TEXT[s]}</p><Btn small kind="ghost" onClick={() => dropExternal(x.id)}>הסרה</Btn></div>; })}
    {add ? <Form groups={open.filter((c) => CLOSABLE.has(c.state)).map((c) => ({ id: c.id, text: c.name }))} items={bad} done={() => setAdd(false)} /> : <Btn disabled={busy || (!open.length && !bad.length)} onClick={() => setAdd(true)}>צירוף חישוב חיצוני</Btn>}
  </Section>;
}
interface Pick { id: string; text: string }
function Form({ groups, items, done }: { groups: Pick[]; items: Pick[]; done: () => void }) {
  const p = useStore((s) => s.p), last = p.external[p.external.length - 1], [kind, setKind] = useState<'group' | 'item'>(groups.length ? 'group' : 'item'), [on, setOn] = useState<Set<string>>(new Set(kind === 'group' ? groups.map((g) => g.id) : [])), [v, setV] = useState({ by: last?.by ?? p.settings.approvedBy, license: last?.license ?? '', ref: '', clause: '', edition: '', combos: '' }), [file, setFile] = useState<File | null>(null), [wait, setWait] = useState(false), pick = useRef<HTMLInputElement>(null);
  const list = kind === 'group' ? groups : items, f = (k: keyof typeof v, label: string, placeholder = '') => <Text label={label} value={v[k]} placeholder={placeholder} onChange={(x) => setV((o) => ({ ...o, [k]: x }))} />;
  const save = async () => { setWait(true); try { await addExternal({ ...v, group: kind === 'group', checks: kind === 'group' ? [...on] : [], items: kind === 'item' ? [...on] : [] }, file!); toast('החישוב נרשם. כל שינוי בקלט שלו יבטל אותו', false, true); done(); } catch (e) { toast((e as Error).message, true); } setWait(false); };
  return <div className="col">
    {groups.length > 0 && items.length > 0 && <div className="chips"><Btn small on={kind === 'group'} onClick={() => { setKind('group'); setOn(new Set(groups.map((g) => g.id))); }}>בדיקות שלא הושלמו</Btn><Btn small on={kind === 'item'} onClick={() => { setKind('item'); setOn(new Set()); }}>פריטים שנכשלו</Btn></div>}
    {list.map((g) => <Check key={g.id} label={g.text} value={on.has(g.id)} onChange={(x) => setOn((o) => { const n = new Set(o); if (x) n.add(g.id); else n.delete(g.id); return n; })} />)}
    {f('by', 'שם המתכנן')}{f('license', 'מספר רישיון')}{f('ref', 'אסמכתא', 'שם המסמך ותאריך')}{f('edition', 'תקן ומהדורה', 'EN 1992-4:2018')}{f('clause', 'סעיפים')}{f('combos', 'צירופים', 'כל הצירופים, או U33')}
    <input ref={pick} type="file" hidden aria-label="קובץ החישוב" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><Btn onClick={() => pick.current?.click()}>{file ? file.name : 'בחירת קובץ החישוב'}</Btn>
    <div className="row2"><Btn kind="main" disabled={!file || !on.size || wait} busy={wait} onClick={() => void save()}>רישום החישוב</Btn><Btn kind="ghost" onClick={done}>ביטול</Btn></div>
    <p className="note">הקובץ נשמר בתוך הפרויקט ונכנס לחבילת הייצור. התוכנה אינה בודקת את תוכנו.</p>
  </div>;
}
