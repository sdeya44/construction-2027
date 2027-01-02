import { useMemo } from 'react';
import type { Elem } from '../../model/types';
import { sec } from '../../profiles/sec';
import { catalogNames, massPerMeter, tryProfile } from '../../profiles/library';
import { Scale28 } from '../ui/inspector';
import * as A from '../actions';
import { activeChecks, useStore } from '../store';

/** הפרופיל עם שני הקטנים ושני הגדולים ממנו באותה סדרה. מידה שאינה ברשימה, כמו Z לפי הזמנה, נכנסת במקומה לפי המשקל */
export function neighbours(name: string): string[] {
  const own = tryProfile(name); if (!own) return []; const f = own.family, l = catalogNames().filter((g) => g.family === f).flatMap((g) => g.names), i = l.indexOf(name); if (i >= 0) return [...new Set(l.slice(Math.max(0, i - 2), i + 3))];
  const kg = (n: string) => massPerMeter(tryProfile(n)!, 7850), me = kg(name), all = l.filter((n) => tryProfile(n)).map((n) => [n, kg(n)] as const).sort((a, b) => a[1] - b[1]), low = all.filter((x) => x[1] < me).slice(-2), up = all.filter((x) => x[1] >= me).slice(0, 2);
  return all.length ? [...low.map((x) => x[0]), name, ...up.map((x) => x[0])] : [];
}

/** הבדיקה הקובעת בין האלמנטים הנבחרים, אחרי שהופעלה */
export function useUtil(es: Elem[]) {
  const m = useStore((s) => s.m), on = useStore(activeChecks);
  return es.filter((e) => on.has(sec(e.profile).cold ? 'thin' : 'members')).map((e) => m.memberReports.get(e.id)).filter((r) => r && r.status !== 'none').sort((a, b) => b!.util - a!.util)[0];
}

/** צעד אחד למעלה או למטה בסדרת הפרופיל, מתחת לשדה הפרופיל */
export function NearProfiles({ ids, profile }: { ids: string[]; profile: string }) {
  const near = useMemo(() => neighbours(profile), [profile]); if (near.length < 2) return null;
  const short = (n: string) => n.replace(/^[A-Z]+/, '').replace(/^(\d+x[\d.]+)x.*x([\d.]+)$/, '$1x$2'), full = new Set(near.map(short)).size < near.length;
  return <Scale28 className="enear" label="פרופילים סמוכים" value={profile} options={near.map((n) => ({ v: n, label: full ? n.replace(/^[A-Z]+/, '') : short(n), title: `${n}, ${massPerMeter(tryProfile(n)!, 7850).toFixed(1)} kg/m` }))} onChange={(v) => A.editElements(ids, { profile: v })} />;
}
