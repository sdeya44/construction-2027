import { useMemo } from 'react';
import type { StructObj } from '../../model/types';
import { applyStart, outside, startRows, type StartRow } from '../../structures/start';
import { useFinish } from '../finish';
import { commit, toast, useStore } from '../store';
import { Btn } from '../ui/kit';

const List = ({ l }: { l: StartRow[] }) => <table><tbody>{l.map((r) => <tr key={r.key}><td>{r.label}</td><td><bdi dir="ltr" style={{ whiteSpace: 'nowrap' }}>{r.from} → {r.to}</bdi></td></tr>)}</tbody></table>;
/** מחוץ לטווח: מה לא נבדק. בתוך הטווח, לפני אנליזה: המידות שכדאי להתחיל מהן */
export function StartCard({ o }: { o: StructObj }) {
  const p = useStore((s) => s.p), ready = useStore((s) => s.m.forcesValid), busy = useStore((s) => s.busy), w = useFinish(), out = useMemo(() => outside(p, o), [p, o]), rows = useMemo(() => startRows(p, o), [p, o]);
  if (o.gen !== 'shed') return null;
  if (out.length) return <div className="alert" role="status" data-start="outside"><b>לא נתמך עדיין</b><p>החישוב פועל, אבל התוכנה לא נבדקה עד הסוף על סככה כזו. התוצאה דורשת בדיקה של מהנדס:</p><ul className="dots">{out.slice(0, 6).map((x) => <li key={x}>{x}</li>)}{out.length > 6 && <li>ועוד {out.length - 6}</li>}</ul></div>;
  if (ready || !rows.length || w.on) return null;
  const MAIN = ['column', 'rafter', 'post'], main = rows.filter((r) => MAIN.includes(r.key)), rest = rows.filter((r) => !MAIN.includes(r.key));
  const go = () => { commit((q) => applyStart(q, o.id, new Date().toISOString(), q.meta.designer || q.meta.drawnBy)); toast('המידות הוחלו. אפשר להריץ השלמה אוטומטית', false, true); };
  return <div className="alert" data-start="table"><b>מידות מומלצות להתחלה</b><p>לפי המפתח והגובה. האנליזה והבדיקות מכריעות, ולכן המידות עוד יכולות להשתנות.</p>
    <List l={main.length ? main : rows} />{main.length > 0 && rest.length > 0 && <details><summary>{rest.length === 1 ? 'ועוד שינוי אחד' : `ועוד ${rest.length} שינויים`}</summary><List l={rest} /></details>}
    <Btn small kind="main" disabled={busy} onClick={go}>החלת המידות</Btn></div>;
}
