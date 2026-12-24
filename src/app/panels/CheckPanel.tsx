import { useMemo, useState } from 'react';
import { coverage, STATE_NAME } from '../../checks/coverage';
import type { ValidationIssue } from '../../model/types';
import * as A from '../actions';
import { allIssues, commit, focusIssue, issueKey, useStore } from '../store';
import { Btn, Section, Status } from '../ui/kit';

export function CheckPanel() {
  const s = useStore((x) => x), all = allIssues(s), off = new Set(s.p.dismissed), is = all.filter((i) => i.severity === 'error' || !off.has(issueKey(i)));
  const err = is.filter((i) => i.severity === 'error'), warn = is.filter((i) => i.severity === 'warning'), info = is.filter((i) => i.severity === 'info'), hidden = all.length - is.length;
  return <>
    <header className="ph"><h2>{s.failed ? 'החישוב לא הושלם' : err.length ? `${err.length} בעיות חוסמות ייצור` : warn.length ? 'אין בעיות חוסמות' : 'אין בעיות במה שנבדק'}</h2><p>מה נבדק, מה נכשל ומה טרם נבדק. בדיקה שלא הושלמה אינה נחשבת כבדיקה שעברה.</p></header>
    {!s.failed && <Checks />}
    {err.length > 0 && <List title="חוסם ייצור" l={err} s="bad" />}{warn.length > 0 && <List title="לשים לב" l={warn} s="warn" dismiss />}{info.length > 0 && <List title="מידע" l={info} s="none" />}
    {hidden > 0 && <Btn kind="ghost" onClick={() => commit((p) => ({ ...p, dismissed: [] }))}>הצגת {hidden} הערות שהוסתרו</Btn>}
    {!s.failed && !s.m.elems.length && <p className="note">אין עדיין מה לבדוק.</p>}
  </>;
}
const DOT = { pass: 'ok', partial: 'warn', fail: 'bad', stale: 'warn', 'not-run': 'none', unavailable: 'none' } as const;
function Checks() {
  const m = useStore((x) => x.m), env = useStore((x) => x.env), l = useMemo(() => coverage(m, env), [m, env]); if (!l.length) return null;
  return <Section title="מצב הבדיקות"><ul className="issues">{l.map((c) => <li key={c.id}><Status s={DOT[c.state]} /><div><p><b>{c.name}: {STATE_NAME[c.state]}</b></p>{c.why.map((w) => <p className="note" key={w}>{w}</p>)}</div></li>)}</ul></Section>;
}
function List({ title, l, s, dismiss }: { title: string; l: ValidationIssue[]; s: 'bad' | 'warn' | 'none'; dismiss?: boolean }) {
  const [n, setN] = useState(30);
  return <Section title={`${title} (${l.length})`}><ul className="issues">{l.slice(0, n).map((i, k) => <li key={issueKey(i) + k}><Status s={s} /><div>{i.jointId || i.elementId || i.surfaceId ? <button type="button" onClick={() => focusIssue(i)}>{i.message}</button> : <p>{i.message}</p>}{i.detail && <details><summary>עוד בצומת הזה</summary>{i.detail.split('\n').map((d) => <p key={d}>{d}</p>)}</details>}<div className="chips">{i.fix && <Btn small onClick={() => A.applyFix(i.fix!)}>{i.fix.label}</Btn>}{dismiss && <Btn small kind="ghost" onClick={() => commit((p) => ({ ...p, dismissed: [...p.dismissed, issueKey(i)] }))}>הסתרה</Btn>}</div></div></li>)}</ul>{l.length > n && <Btn kind="ghost" onClick={() => setN(n + 60)}>עוד {l.length - n}</Btn>}</Section>;
}
