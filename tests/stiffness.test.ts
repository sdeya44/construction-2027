import { describe, expect, it } from 'vitest';
import { iSec } from '../src/checks/ec3';
import { classify, endPlateStiffness } from '../src/checks/stiffness';

describe('קשיחות סיבובית, מול הדוגמה הפתורה של SCIA (Design example of a joint with extended end plate)', () => {
  const beam = iSec({ h: 220, b: 110, tw: 5.9, tf: 9.2, r: 12 }), col = iSec({ h: 140, b: 140, tw: 7, tf: 12, r: 12 });
  const s = endPlateStiffness({ beam, col, steel: 'S235', rowsY: [245.4, 175.4], d: 16, grade: '8.8', tp: 12, bp: 140, gauge: 80, ex: 40, aFlange: 5, aWeb: 1, shearRows: 1, stiffened: false }), k = (n: string) => s.parts.find((x) => x.name.includes(n))!.k;
  it('זרוע, גזירת הגוף ולחיצתו', () => { expect(s.z).toBeCloseTo(216.4, -1); expect(k('k1') / 2.3).toBeCloseTo(1, 1); expect(k('k2') / 8.7).toBeCloseTo(1, 1); });
  // האורך האפקטיבי ליד האגף נלקח כאן מחסם תחתון (α=4.45), ולכן התוצאה מעט נמוכה
  it('Sj,ini: 11.60 MNm/rad, עד 6% לצד הבטוח', () => { expect(s.S / 11.6e9).toBeLessThan(1.005); expect(s.S / 11.6e9).toBeGreaterThan(0.94); });
  it('סיווג: חצי-קשיח, כמו בדוגמה (גבול 23.28 במסגרת קשורה)', () => { expect(classify(s.S, 2772e4, 2000, 8)).toBe('semi'); expect(classify(24e9, 2772e4, 2000, 8)).toBe('rigid'); expect(classify(1.4e9, 2772e4, 2000, 8)).toBe('pinned'); });
});
