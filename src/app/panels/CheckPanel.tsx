import { useEffect, useMemo, useState } from 'react';
import { needs, PICKS, statuses, type Status as State } from '../../checks/centre';
import { STATE_NAME, type CheckId } from '../../checks/coverage';
import type { ValidationIssue } from '../../model/types';
import { cancelRun, probe, useRun } from '../analysis';
import { deferCheck, fixAndCheck, runChecks, strengthenAll, undeferCheck, useCheckRun } from '../checks';
import { commit, focusIssue, issueKey, setUi, shownIssues, useStore } from '../store';
import { Btn, Section, Status } from '../ui/kit';

const DOT = { pass: 'ok', partial: 'warn', fail: 'bad', stale: 'warn', 'not-run': 'none', deferred: 'none', unavailable: 'none', na: 'none' } as const;
const LEFT = new Set(['not-run', 'stale']);
export function CheckPanel() {
  const s = useStore((x) => x), all = shownIssues(s), off = new Set(s.p.dismissed), is = all.filter((i) => i.severity === 'error' || !off.has(issueKey(i))), err = is.filter((i) => i.severity === 'error'), warn = is.filter((i) => i.severity === 'warning'), info = is.filter((i) => i.severity === 'info'), hidden = all.length - is.length;
  const l = useMemo(() => (s.failed ? [] : statuses(s.p, s.m, s.env)), [s.p, s.m, s.env, s.failed]), left = l.filter((c) => PICKS.includes(c.id) && LEFT.has(c.state)).length;
  const weak = err.filter((i) => i.code === 'STRENGTH').length, [fixing, setFixing] = useState(false);
  const title = s.failed ? 'החישוב לא הושלם' : !l.length ? 'בדיקות' : err.length ? `${err.length} בעיות חוסמות ייצור` : left ? left === PICKS.length ? 'טרם נבדק' : `${left} בדיקות טרם הושלמו` : 'אין בעיות חוסמות במה שנבדק';
  return <>
    <header className="ph"><h2>{title}</h2><p>בוחרים מה לבדוק ומפעילים. בדיקה שלא הופעלה, נדחתה או התיישנה אינה נחשבת כבדיקה שעברה.</p></header>
    {l.length > 0 && <Centre l={l} />}
    {weak > 1 && <Btn disabled={fixing} busy={fixing} onClick={() => { setFixing(true); void strengthenAll().finally(() => setFixing(false)); }}>חיזוק אוטומטי של {weak} מחברים שנכשלו</Btn>}
    {err.length > 0 && <List title="חוסם ייצור" l={err} s="bad" />}{warn.length > 0 && <List title="לשים לב" l={warn} s="warn" dismiss />}{info.length > 0 && <List title="מידע" l={info} s="none" />}
    {hidden > 0 && <Btn kind="ghost" onClick={() => commit((p) => ({ ...p, dismissed: [] }))}>הצגת {hidden} הערות שהוסתרו</Btn>}
    {!s.failed && !s.m.elems.length && <p className="note">אין עדיין מה לבדוק.</p>}
  </>;
}
function Centre({ l }: { l: State[] }) {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), busy = useStore((s) => s.busy), run = useRun(), { running, blocked } = useCheckRun(), [own, setOwn] = useState<Partial<Record<CheckId, boolean>>>({}), [ask, setAsk] = useState<CheckId | null>(null);
  useEffect(() => { void probe(); }, []);
  // ברירת המחדל: מה שעוד לא הושלם ולא נדחה
  const can = (c: State) => PICKS.includes(c.id) && c.state !== 'na', on = (c: State) => can(c) && (own[c.id] ?? LEFT.has(c.state)), pick = PICKS.filter((id) => l.some((c) => c.id === id && on(c))), also = needs(pick, p, m);
  const go = () => { setOwn({}); setAsk(null); void runChecks(pick); }, ana = run.state === 'running';
  return <Section title="הבדיקות">
    <ul className="chks">{l.map((c) => <li key={c.id}>
      <input type="checkbox" aria-label={`לבדוק: ${c.name}`} checked={on(c)} disabled={!can(c) || running} style={can(c) ? undefined : { visibility: 'hidden' }} onChange={(e) => setOwn({ ...own, [c.id]: e.target.checked })} />
      <div><p className="chk-h"><b>{c.name}</b><span className={`cst ${DOT[c.state]}`}><Status s={DOT[c.state]} />{STATE_NAME[c.state]}</span></p>
        {c.at && !['not-run', 'deferred'].includes(c.state) && <p className="note">{c.was ? `בהפעלה הקודמת: ${STATE_NAME[c.was]}. ` : ''}{new Date(c.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</p>}
        {blocked[c.id] && LEFT.has(c.state) && <p className="bad-t">{blocked[c.id]}</p>}
        {c.why.length > 0 && (c.state === 'pass' || c.why.join('').length > 160 ? <details><summary>פירוט</summary>{c.why.map((w) => <p className="note" key={w}>{w}</p>)}</details> : c.why.map((w) => <p className="note" key={w}>{w}</p>))}
        {c.id === 'basis' && c.state !== 'pass' && <button type="button" className="lnk" onClick={() => setUi({ dialog: 'basis' })}>להגדרות ההנדסיות</button>}
        {c.state === 'deferred' ? <button type="button" className="lnk" onClick={() => undeferCheck(c.id)}>ביטול הדחייה</button> : can(c) && LEFT.has(c.state) && ask !== c.id && <button type="button" className="lnk quiet" disabled={running || busy} onClick={() => setAsk(c.id)}>דחייה</button>}
        {ask === c.id && <Why onClose={() => setAsk(null)} onOk={(w) => { deferCheck(c.id, w); setAsk(null); setOwn({ ...own, [c.id]: false }); }} />}
      </div></li>)}</ul>
    {ana ? <div className="run" role="status"><b>{run.total ? `אנליזה: צירוף ${Math.min(run.done + 1, run.total)} מתוך ${run.total}` : 'מכין את האנליזה'}</b><progress max={run.total || 1} value={run.done} aria-label="התקדמות האנליזה" /><Btn small onClick={cancelRun}>הפסקה</Btn></div>
      : <>{also.length > 0 && <p className="note">ירוץ גם: {also.map((id) => l.find((c) => c.id === id)?.name).join(', ')}, כי הבדיקות שנבחרו צריכות את התוצאות שלה.</p>}
        <Btn kind="main" disabled={!pick.length || running || busy} busy={running} onClick={go}>{running ? 'בודק…' : !pick.length ? 'לא נבחרה בדיקה' : pick.length === 1 ? 'הפעלת בדיקה אחת' : `הפעלת ${pick.length} בדיקות`}</Btn></>}
  </Section>;
}
function Why({ onOk, onClose }: { onOk: (w: string) => void; onClose: () => void }) {
  const [t, setT] = useState('');
  return <form className="why" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onOk(t); }}><input className="txt" autoFocus aria-label="סיבת הדחייה" placeholder="למה דוחים" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }} /><button type="submit" className="btn small" disabled={!t.trim()}>דחייה</button><Btn small kind="ghost" onClick={onClose}>ביטול</Btn></form>;
}
function List({ title, l, s, dismiss }: { title: string; l: ValidationIssue[]; s: 'bad' | 'warn' | 'none'; dismiss?: boolean }) {
  const [n, setN] = useState(30);
  return <Section title={`${title} (${l.length})`}><ul className="issues">{l.slice(0, n).map((i, k) => <li key={issueKey(i) + k}><Status s={s} /><div>{i.jointId || i.elementId || i.surfaceId ? <button type="button" onClick={() => focusIssue(i)}>{i.message}</button> : <p>{i.message}</p>}{i.detail && <details><summary>עוד בצומת הזה</summary>{i.detail.split('\n').map((d) => <p key={d}>{d}</p>)}</details>}<div className="chips">{i.fix && <Btn small onClick={() => fixAndCheck(i.fix!)}>{i.fix.label}</Btn>}{dismiss && <Btn small kind="ghost" onClick={() => commit((p) => ({ ...p, dismissed: [...p.dismissed, issueKey(i)] }))}>הסתרה</Btn>}</div></div></li>)}</ul>{l.length > n && <Btn kind="ghost" onClick={() => setN(n + 60)}>עוד {l.length - n}</Btn>}</Section>;
}
