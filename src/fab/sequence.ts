import type { DerivedModel, MemberKind } from '../model/types';
import type { Fabrication } from './marks';

export interface ErectionStep { n: number; title: string; note: string; items: { mark: string; qty: number; unit: number }[]; maxLift: number; weight: number; cum: number }

const STEPS: { title: string; kinds: MemberKind[]; note: string }[] = [
  { title: 'עמודים', kinds: ['column'], note: 'פילוס על הבסיסים וייצוב זמני עד סגירת קשירה' },
  { title: 'קורות ראשיות ואגדים', kinds: ['rafter', 'beam'], note: 'לא לשחרר מהעגורן לפני הידוק ראשוני של כל הברגים' },
  { title: 'קשירות', kinds: ['brace'], note: 'להתחיל מהמפתח המקושר; יישור לפני הידוק סופי' },
  { title: 'פטות', kinds: ['purlin', 'girt'], note: 'אחרי יישור השלד. מוטות התמיכה לאגף ומוטות התלייה מיד אחרי הפטות' },
  { title: 'חלקים בודדים', kinds: ['plate', 'cleat'], note: 'פלטות וזוויתנים שמורכבים באתר' },
];

/** סדר הקמה מוצע לפי סוג האלמנט הראשי במכלול. הצעה לתכנון ההקמה, לא תכנית הקמה מאושרת. */
export function erectionSequence(d: DerivedModel, fab: Fabrication): ErectionStep[] {
  let cum = 0;
  const out: ErectionStep[] = [];
  for (const st of STEPS) {
    const by = new Map<string, { mark: string; qty: number; unit: number }>();
    for (const a of fab.assemblies) {
      const m = d.byId.get(fab.byPart.get(a.main)?.memberId ?? ''), kind = m?.role === 'fly' || m?.role === 'hang' ? 'purlin' : m?.kind;
      if (!kind || !st.kinds.includes(kind)) continue;
      const r = by.get(a.mark) ?? { mark: a.mark, qty: 0, unit: a.weight };
      r.qty++; by.set(a.mark, r);
    }
    if (!by.size) continue;
    const items = [...by.values()].sort((a, b) => b.unit - a.unit);
    const weight = items.reduce((s, x) => s + x.qty * x.unit, 0);
    cum += weight;
    out.push({ n: out.length + 1, title: st.title, note: st.note, items, maxLift: items[0]!.unit, weight, cum });
  }
  return out;
}
