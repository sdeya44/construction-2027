import { steel } from './ec3';
import { allElems, derive, type Model } from '../connect/engine';
import type { Project } from '../model/types';
import { catalogNames, getProfile, massPerMeter, tryProfile } from '../profiles/library';
import { sec } from '../profiles/sec';
import { generatorOf } from '../structures';
import { applySizes, FELL, series, serviceOf, trouble, tryOne, type Suggestion } from './sizing';

/** עמוד וקורה מסוג I או H מוחלפים רק ביניהם. צינור או INP משנים את כל החיבורים */
const ROLLED = ['IPE', 'HEA', 'HEB', 'HEM'];
const mass = (n: string) => massPerMeter(getProfile(n), 7850);
/** הסדרות האחרות שהמבנה מקבל במקום הזה */
export function otherFamilies(p: Project, g: Suggestion): string[] {
  if (!('obj' in g.at)) return []; const at = g.at, o = p.objects.find((x) => x.id === at.obj), own = tryProfile(g.profile)?.family, d = o && generatorOf(o.gen).params.find((x) => x.key === at.key); return (d?.families ?? []).filter((f) => f !== own && (!ROLLED.includes(own ?? '') || at.key === 'purlin' || at.key === 'girt' || ROLLED.includes(f)));
}
/** מוטות שתומכים באגף של קורת הגג או העמוד. הם מתחברים רק לפטה מסוג C או Z */
const flies = (p: Project) => allElems(p).filter((e) => e.role === 'fly').length;
/**
 * הפרופיל הקל ביותר שעומד, מכל סדרה אחרת שהמבנה מקבל. הכוחות מהאנליזה האחרונה, ולכן זו הצעה, והאנליזה הבאה מכריעה.
 * נבדק גם שהמבנה נבנה איתו, בלי התנגשות ובלי מחבר שאינו נבנה. lost: כמה תמיכות לאגף מתבטלות
 */
export function* otherSeries(p: Project, m: Model, g: Suggestion, target = 0.9): Generator<number, (Suggestion & { lost: number }) | null> {
  // לצירוף שקרס אין כוחות אמיתיים, ולכן אין לפי מה לבחור
  const F = p.forces?.members; if (g.why === FELL || !m.forcesValid || !F) return null;
  const was = trouble(m), had = flies(p), A = getProfile(g.profile).props, M = g.members.reduce((a, id) => { const f = F[id]?.f; if (!f) return a; for (const l of Object.values(f)) for (let i = 4; i < l.length; i += 6) a = Math.max(a, Math.abs(l[i]!)); return a; }, 0) * 1e6;
  let best: (Suggestion & { lost: number }) | null = null, n = 0;
  for (const f of otherFamilies(p, g)) {
    const first = catalogNames().find((x) => x.family === f)?.names[0]; if (!first) continue; let bad = 0;
    for (const to of series(first)) {
      // סינון מהיר לפני הבדיקה המלאה: כפיפה פלסטית (פי 1.3 לכל היותר מהאלסטית) ושקיעה
      if (best && mass(to) >= mass(best.to!)) break; const B = getProfile(to).props; let fy = 355; try { fy = steel(p.settings.steel, sec(to).tf || sec(to).tw).fy; } catch { /* הבדיקה המלאה תדווח */ }
      if (M > 1.3 * B.Wy * fy * target || serviceOf(p, m, g.members, B.Iy / A.Iy, B.Iz / A.Iz).util > 1) continue; yield n++;
      let s; try { s = tryOne(p, m, g, to); } catch { continue; } if (!s || s.state !== 'ok' || s.util > target) continue;
      const q = { ...applySizes(p, [{ ...g, to }]), forces: null }; if ([...trouble(derive(q))].some((id) => !was.has(id))) { if (++bad > 4) break; continue; }
      best = { ...g, to, toUtil: s.util, toState: s.state, note: s.why, lost: Math.max(0, had - flies(q)) }; break;
    }
  }
  return best;
}
