import { useMemo } from 'react';
import type { Alt } from '../../connect/alternatives';
import { aroundJoint, tried, usable } from '../../connect/design';
import { isStudio } from '../../connect/studio';
import * as A from '../actions';
import { setUi, useStore } from '../store';
import { Btn } from '../ui/kit';
import { pct } from '../ui/text';
import { DetailPic } from './DetailPic';
import { openLibrary } from './LibraryView';
import { useAlternatives } from './StudioTabs';

const RANK = { ok: 0, open: 1, fail: 2 };
/** רצועת החלופות מתחת לצומת: תמונה, ניצול ובחירה בלחיצה */
export function AltStrip({ id }: { id: string }) {
  const m = useStore((s) => s.m), p = useStore((s) => s.p), open = useStore((s) => s.ui.strip), raw = m.joints.get(id), j = useMemo(() => raw && tried(p, m, raw).j, [p, m, raw]), { rows, left, loaded, group } = useAlternatives(j, open), local = useMemo(() => (j ? aroundJoint(usable(m, j) ? p : { ...p, forces: null }, j) : null), [j?.site.sec.profile, j?.site.main?.profile, id, p.settings, p.details, m.forcesValid]), same = useMemo(() => A.similar(id), [m, id]);
  if (!j || !local) return null; const now = (x: Alt) => (j.choice?.label ? x.name === j.choice.label : x.kind === 'type' && x.key === j.type?.key), util = j.report && j.report.status !== 'none' ? j.report.maxUtil : null;
  const list = [...rows].sort((a, b) => Number(now(b)) - Number(now(a)) || RANK[a.state] - RANK[b.state] || (a.state === 'fail' ? (a.util ?? 99) - (b.util ?? 99) : a.plateKg - b.plateKg));
  /** הפרט הנוכחי, אחרי התאמה לכוחות של כל הזהים. בלעדיה פרט של מסגרת קצה היה מוחל גם על מסגרת עמוסה */
  const mine = rows.find(now), fit = loaded ? (mine && mine.state !== 'fail' ? mine.choice : null) : A.current(id), wait = loaded && !mine && left > 0;
  const gen = isStudio(j.type?.key);
  return <section className={open ? 'strip' : 'strip shut-s'} aria-label="חלופות לצומת">
    <header><button type="button" className="sec-t" aria-expanded={open} onClick={() => setUi({ strip: !open })}><i className={open ? 'chev open' : 'chev'} aria-hidden />חלופות מהספרייה{loaded ? group ? `, לפי הכוחות של ${group + 1} הצמתים הזהים` : ', לפי הכוחות של הצומת' : ''}</button>{open && left > 0 && <span className="note" role="status">מחשב, נותרו {left}</span>}{same.length > 0 && open && <Btn small disabled={!j.type || (!gen && (wait || !fit))} title={gen ? 'כל צומת מחושב במחולל לפי הגאומטריה והכוחות שלו' : loaded ? 'המידות מותאמות לכוחות של כל הצמתים הזהים' : ''} onClick={() => (gen ? A.applySimilar(id) : fit && A.applyTo([id, ...same], structuredClone(fit)))}>{loaded && !gen && !wait && !fit ? 'הפרט הנוכחי אינו מתאים לכל הזהים' : `החלה על כל ${same.length + 1} הזהים`}</Btn>}<Btn small onClick={() => openLibrary(id)}>כל הספרייה</Btn></header>
    {open && <div className="alts-s">{list.map((x) => { const on = now(x), u = on ? util : x.state === 'fail' && (x.util ?? 2) <= 1 ? null : x.util; return <button type="button" key={x.key} className="card-d" aria-pressed={on} title={x.note || undefined} onClick={() => !on && A.setJoint([id], structuredClone(x.choice))}><DetailPic local={local} id={id} choice={on ? A.current(id) : x.choice} alt={x.name} /><span className="cap"><b>{x.name}{loaded && (u !== null ? <em className={u > 1 ? 'bad' : ''}>{pct(u)}</em> : <em className="na">{x.state === 'fail' ? (x.util !== null && x.util <= 1 ? 'לא נכנס' : 'לא עומד') : 'אין מסקנה'}</em>)}</b><small>{on ? (group ? 'בשימוש. הניצול בצומת הזה' : 'בשימוש') : [x.bolts ? `${x.bolts === 1 ? 'בורג' : `${x.bolts} ${j.family === 'base' ? 'עוגנים' : 'ברגים'}`} \u2066${x.sizes}\u2069` : '', x.plateKg ? `${x.plateKg} ק״ג` : ''].filter(Boolean).join(', ') || 'ריתוך בלבד'}</small></span></button>; })}</div>}
  </section>;
}
