import { strengthenMany } from '../connect/design';
import { derive, type Model } from '../connect/engine';
import type { Project } from '../model/types';
import { applySizes, groupsOf, series, trouble, tryOne, type Suggestion } from './sizing';

/**
 * קורה שהמחבר שלה נכשל גם אחרי חיזוק, למשל לחץ דופן בגוף דק של קורת קשר: הפרופיל הקל ביותר בסדרה שבו כל המחברים האלה עומדים.
 * עמודים וקורות גג אינם כאן: הם קובעים את חלוקת הכוחות, ומטופלים בהתאמת האלמנטים. הכוחות מהאנליזה האחרונה, ולכן האנליזה הבאה מכריעה.
 */
export function* hostSizes(p: Project, m: Model, ids: string[], blocked: string[] = []): Generator<number, Suggestion[]> {
  const mine = ids.filter((id) => m.joints.get(id)?.site.sec.role === 'beam'), out: Suggestion[] = [], was = trouble(m); let n = 0; if (!mine.length) return out;
  for (const g of groupsOf(p, m)) {
    const has = new Set(g.members), l = mine.filter((id) => has.has(m.joints.get(id)!.site.sec.id)); if (!l.length) continue;
    const all = series(g.profile), at = all.indexOf(g.profile), why = m.joints.get(l[0]!)!.report?.governing ?? '';
    for (const to of all.slice(at + 1, at + 9)) {
      yield n++; let s; try { s = tryOne(p, m, g, to); } catch { continue; } if (!s || s.state === 'fail') continue;
      const x: Suggestion = { ...g, to, toUtil: s.util, toState: s.state, kg: 0, why: `מחבר: ${why}`, note: 'כדי שהמחבר יעמוד' }, q = applySizes(p, [x]), mm = derive(q, true); if ([...trouble(mm)].some((id) => !was.has(id))) continue;
      const gen = strengthenMany(q, mm, l, blocked); let r = gen.next(); while (!r.done) { yield n; r = gen.next(); }
      if (l.every((id) => r.value && typeof r.value === 'object' && r.value[id])) { out.push(x); break; }
    }
  }
  return out;
}
