import { useMemo, useState } from 'react';
import type { Plan } from '../../checks/advice';
import { reasonsOf, type Outcome } from '../../checks/finish';
import { analysisInput, useRun } from '../analysis';
import { acceptPlans, dismissFinish, revertFinish, runFinish, stopFinish, useFinish } from '../finish';
import { sameInput, useSizing } from '../sizing';
import { goto, select, useStore } from '../store';
import { Btn, Section } from '../ui/kit';
import { StartCard } from './StartCard';

const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
/** השלמת התכן: כפתור אחד שמריץ אנליזה, מגדיל אלמנטים, מחזק מחברים וחוזר עד שהכול עומד במה שנבדק */
export function FinishPanel() {
  const w = useFinish(), p = useStore((s) => s.p), m = useStore((s) => s.m), busy = useStore((s) => s.busy), run = useRun(), size = useSizing(), stop = useMemo(() => analysisInput(p, m).problems.length > 0, [p, m]);
  if (!w.on && !w.result && (stop || !run.service || run.service === 'checking')) return null;
  if (w.on) {
    const [done, total, text] = w.phase === 'analysis' ? [run.done, run.total, run.total ? `צירוף ${Math.min(run.done + 1, run.total)} מתוך ${run.total}` : w.text] : w.phase === 'members' ? [size.done, size.total, size.label ? `בודק: ${size.label}` : w.text] : [w.done, w.total, w.text];
    return <Section title="השלמת התכן"><div className="run" role="status"><b>{w.run > 0 && `אנליזה ${w.run}. `}{text}</b><progress max={total || 1} value={done} aria-label="התקדמות השלמת התכן" /><Btn small onClick={stopFinish}>עצירה</Btn></div></Section>;
  }
  return <Section title="השלמת התכן">{p.objects.map((o) => <StartCard key={o.id} o={o} />)}{w.result ? <Done r={w.result} same={!w.after || sameInput(w.after, p)} /> : <><p className="note">מריץ אנליזה, מגדיל אלמנטים ומחזק מחברים, וחוזר עד שהכול עומד במה שנבדק. שום דבר אינו מוקטן, והכול ניתן לביטול.</p><Btn kind="main" disabled={busy || run.state === 'running'} onClick={() => void runFinish({ members: true, joints: true })}>השלמה אוטומטית</Btn></>}</Section>;
}
function Done({ r, same }: { r: Outcome; same: boolean }) {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), w = useFinish(), l = r.left, frame = l.members.length + l.service;
  const why = useMemo(() => (r.ok || !same ? [] : reasonsOf(p, m, r.frame.length ? { ...l, joints: [] } : l)), [r, same, p, m, l]);
  return <>
    <div className={`verdict ${r.ok ? 'partial' : 'fail'}`}><b>{r.ok ? (l.open ? 'אין כשלים, ויש חלקים בלי מסקנה' : 'הכול עומד במה שנבדק') : r.why ? 'ההשלמה נעצרה' : 'נשארו חלקים שאינם עומדים'}</b><span>{r.why || `${count(r.runs, 'אנליזה אחת', 'אנליזות')}${l.open ? `. ל-${l.open} אין מסקנה, והם דורשים בדיקה` : ''}${l.clash ? `. ${count(l.clash, 'התנגשות אחת', 'התנגשויות')} בין אלמנטים, ברשימת הבדיקה` : ''}`}</span></div>
    {(r.members.length > 0 || r.joints.length > 0) && <table><tbody>{r.members.map((c) => <tr key={c.label}><td>{c.label}</td><td><bdi dir="ltr">{c.from} → {c.to}</bdi></td></tr>)}{r.joints.length > 0 && <tr><td>מחברים שחוזקו</td><td><b>{r.joints.length}</b></td></tr>}</tbody></table>}
    {r.frame.length > 0 && <p className="note">ל{r.frame.map((x, i) => <span key={x}>{i > 0 && ', '}<bdi>{x}</bdi></span>)} אין באותה סדרה פרופיל שעומד ומתאים למחברים. משנים מפתח, מרווח, תמיכה או סוג פרופיל, ומשלימים שוב. המחברים ושאר האלמנטים לא טופלו, כי השינוי הזה ישנה את הכוחות בהם.</p>}
    {!r.ok && !r.why && !r.frame.length && <ul className="dots">{l.members.length > 0 && <li>{count(l.members.length, 'אלמנט אחד', 'אלמנטים')} בלי פרופיל מתאים באותה סדרה</li>}{l.service > 0 && <li>{count(l.service, 'חריגה אחת', 'חריגות')} משקיעה או היסט</li>}{l.joints.length > 0 && <li>{count(l.joints.length, 'מחבר אחד', 'מחברים')} בלי פרט שעומד</li>}</ul>}
    {why.length > 0 && <table><thead><tr><th>מה נכשל</th><th>כמות</th><th>ניצול</th></tr></thead><tbody>{why.slice(0, 8).map((x) => <tr key={x.label + x.why}><td><Btn small kind="ghost" title="סימון במודל" onClick={() => select(x.elems)}><bdi>{x.label}</bdi></Btn>{x.why && <><br /><small>{x.why}</small></>}</td><td>{x.n}</td><td>{Number.isFinite(x.util) && x.util > 0 ? `${Math.round(x.util * 100)}%` : ''}</td></tr>)}</tbody></table>}
    {why.length > 8 && <p className="note">ועוד {why.length - 8} קבוצות, ברשימת הבעיות.</p>}
    {same && w.plans.length > 0 && <Plans key={w.plans.map((x) => x.id).join()} l={w.plans} />}
    <div className="chips">{l.members.length > 0 && <Btn small onClick={() => select(l.members)}>סימון האלמנטים</Btn>}{l.joints.length + frame > 0 && <Btn small onClick={() => goto('check')}>לרשימת הבעיות</Btn>}{w.before && same && <Btn small onClick={revertFinish}>חזרה למצב שלפני</Btn>}<Btn small kind="ghost" onClick={dismissFinish}>סגירה</Btn></div>
  </>;
}
/** שינויים במבנה או ביסוד שמחכים לאישור. הלולאה אינה עושה אותם לבד */
function Plans({ l }: { l: Plan[] }) {
  const [off, setOff] = useState<string[]>(() => l.filter((x) => x.alt).map((x) => x.id)), go = l.filter((x) => !off.includes(x.id));
  return <div className="alert"><b>הצעות לאישורך</b><p>השינויים האלה משנים את המבנה או את היסוד, ולכן אינם נעשים לבד.</p>
    {l.map((x) => <div key={x.id}><label><input type="checkbox" checked={!off.includes(x.id)} onChange={() => setOff((o) => (o.includes(x.id) ? o.filter((k) => k !== x.id) : [...o, x.id]))} /> <b>{x.title}</b></label><p className="note">{x.why}</p><table><tbody>{x.rows.map((r) => <tr key={r.label}><td>{r.label}</td><td><bdi dir="ltr" style={{ whiteSpace: 'nowrap' }}>{r.from} → {r.to}</bdi></td></tr>)}</tbody></table></div>)}
    <Btn small kind="main" disabled={!go.length} onClick={() => void acceptPlans(go)}>אישור והשלמה מחדש</Btn></div>;
}
