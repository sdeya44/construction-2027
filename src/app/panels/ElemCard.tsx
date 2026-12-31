import { useMemo } from 'react';
import type { Elem } from '../../model/types';
import { sec } from '../../profiles/sec';
import { catalogNames, massPerMeter, tryProfile } from '../../profiles/library';
import * as A from '../actions';
import { like, sizeNow } from '../commands';
import { activeChecks, setUi, useStore, viewApi } from '../store';
import { Btn } from '../ui/kit';
import { pct } from '../ui/text';

/** הפרופיל עם שני הקטנים ושני הגדולים ממנו באותה סדרה */
export function neighbours(name: string): string[] { const f = tryProfile(name)?.family, l = catalogNames().filter((g) => g.family === f).flatMap((g) => g.names), i = l.indexOf(name); return i < 0 ? [] : [...new Set(l.slice(Math.max(0, i - 2), i + 3))]; }

/** השורה הראשונה של אלמנט נבחר: מה מצבו, ומה עושים איתו בדרך כלל */
export function ElemCard({ ids, es }: { ids: string[]; es: Elem[] }) {
  const m = useStore((s) => s.m), on = useStore(activeChecks), solo = useStore((s) => s.ui.solo);
  const shown = es.filter((e) => on.has(sec(e.profile).cold ? 'thin' : 'members')).map((e) => m.memberReports.get(e.id)).filter((r) => r && r.status !== 'none'), top = shown.sort((a, b) => b!.util - a!.util)[0];
  return <div className="ecard">
    {top && <div className={`eutil ${top.util > 1 ? 'bad' : ''}`}><div><b>{pct(top.util)}</b><span>{top.rows[0]?.name}</span></div><i><u style={{ inlineSize: `${Math.min(100, top.util * 100)}%` }} /></i></div>}
    <div className="eacts"><Btn small onClick={() => like('same')}>כל הזהים</Btn><Btn small on={!!solo} onClick={() => setUi({ solo: solo ? null : ids })}>{solo ? 'הצגת הכול' : 'הצגה לבד'}</Btn><Btn small onClick={() => viewApi.zoom?.()}>התמקדות</Btn>{m.forcesValid && <Btn small onClick={sizeNow}>הצעת פרופיל</Btn>}</div>
  </div>;
}

/** צעד אחד למעלה או למטה בסדרת הפרופיל, מתחת לשדה הפרופיל */
export function NearProfiles({ ids, profile }: { ids: string[]; profile: string }) {
  const near = useMemo(() => neighbours(profile), [profile]); if (near.length < 2) return null;
  return <div className="enear" role="group" aria-label="פרופילים סמוכים" dir="ltr">{near.map((n) => <button type="button" key={n} aria-pressed={n === profile} title={`${n}, ${massPerMeter(tryProfile(n)!, 7850).toFixed(1)} kg/m`} onClick={() => n !== profile && A.editElements(ids, { profile: n })}>{n}</button>)}</div>;
}
