import { useMemo, useState } from 'react';
import type { Suggestion } from '../../checks/sizing';
import { applyAndRun, cancelSizing, look, sameInput, useSizing } from '../sizing';
import { select, setUi, useStore } from '../store';
import { Btn, Check, Section } from '../ui/kit';
import { he, pct } from '../ui/text';

const BADGE = { ok: 'עומד', fail: 'לא עומד', open: 'אין מסקנה' } as const;
/** הצעת פרופילים אחרי אנליזה: מה עומד, מה גדול מדי, ומה להחליף */
export function SizePanel() {
  const z = useSizing(), p = useStore((s) => s.p), m = useStore((s) => s.m), busy = useStore((s) => s.busy), [skip, setSkip] = useState<Set<string>>(new Set()), list = z.list && sameInput(z.for, p) ? z.list : null;
  const go = useMemo(() => (list ?? []).filter((x) => x.to && !skip.has(x.id)), [list, skip]), kg = go.reduce((a, x) => a + x.kg, 0), has = m.memberReports.size > 0; if (!has && z.state === 'idle') return null;
  const row = (x: Suggestion) => <li key={x.id} className={x.state === 'fail' ? 'bad' : ''}>
    <button type="button" className="sz-m" title="סימון במודל" onClick={() => { select(x.members); setUi({ ws: 'analysis' }); }}><b>{x.label}</b><small>{x.members.length === 1 ? 'אלמנט אחד' : `${x.members.length} אלמנטים`}</small></button>
    <span className="sz-p"><bdi dir="ltr">{x.profile}</bdi><em className={x.state === 'fail' ? 'bad' : x.state === 'open' ? 'na' : ''}>{x.state === 'open' ? BADGE.open : pct(x.util)}</em></span>
    {x.to ? <span className="sz-t"><Check label={x.to} value={!skip.has(x.id)} onChange={(v) => setSkip((o) => { const n = new Set(o); if (v) n.delete(x.id); else n.add(x.id); return n; })} /><em>{pct(x.toUtil)}</em></span> : <span className="sz-t none">{x.note ? '' : 'מתאים'}</span>}
    <small className="sz-w">{x.to ? `${x.kg > 0 ? 'תוספת' : 'חיסכון'} ${he(Math.abs(x.kg))} ק״ג. ${x.state === 'fail' ? `היום קובע: ${x.why}` : `יקבע: ${x.note}`}` : x.note || x.why}</small>
  </li>;
  return <Section title="הפרופילים מול הכוחות">
    {z.state !== 'idle' ? <div className="run" role="status"><b>{z.state === 'looking' ? `${z.round ? `סבב ${z.round + 1}. ` : ''}בודק: ${z.label || 'מכין'}` : `סבב ${z.round}: מחיל ומריץ אנליזה`}</b><progress max={z.total || 1} value={z.done} aria-label="התקדמות ההתאמה" />{z.state === 'looking' && <Btn small onClick={cancelSizing}>הפסקה</Btn>}</div>
      : !list ? <><p className="note">התוכנה בודקת בכל מקום את הפרופילים מאותה סדרה, {p.forces?.report?.combos.some((c) => !c.ok) ? 'ומציעה חיזוק למה שלא עומד. כל עוד חסרים צירופים, שום פרופיל אינו מוקטן.' : 'ומציעה את הקל ביותר שעומד. פרופיל שכבר מתאים נשאר.'}</p><Btn disabled={busy || !m.forcesValid} onClick={() => { setSkip(new Set()); void look(); }}>הצעת פרופילים</Btn></>
        : <><ul className="sz">{[...list].sort((a, b) => Number(b.state === 'fail') - Number(a.state === 'fail') || Number(!!b.to) - Number(!!a.to)).map(row)}</ul>
          {go.length > 0 ? <><p className="note">{go.length === 1 ? 'החלפה אחת' : `${go.length} החלפות`}, {kg > 0 ? 'תוספת' : 'חיסכון'} של {he(Math.abs(kg))} ק״ג. זו הערכה לפי הכוחות הנוכחיים. פרופיל אחר משנה את הכוחות, ולכן ההחלה מריצה אנליזה ובודקת שוב.</p><Btn kind="main" disabled={busy} onClick={() => void applyAndRun(go)}>החלה והרצת אנליזה</Btn></> : <p className="note">{list.some((x) => x.state === 'fail') ? 'אין החלפה בתוך אותה סדרה. ההסבר ליד כל שורה.' : 'אין מה לשנות.'}</p>}</>}
  </Section>;
}
