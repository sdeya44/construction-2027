import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureLibrary, captureProject, NOW } from './capture';

/*
 * שער שלב 0: פרויקטי הדוגמה נפתחים עם אותן תוצאות בדיוק כמו ב-KAYAN STEEL ONE 26.0.
 * הקובץ baseline-26.0.0.json נוצר מהקוד המקורי של 26.0 כפי שנמסר, לפני המיזוג עם שלב 0.
 * עודכן פעם אחת: shed5, פירוט תכן קורות הגג בקטע הברך (docs/decisions.md, A50.4 ו-A50.5).
 * פעם שנייה: קשיחות הברך נכנסה לאנליזה, והכוחות של shed5 חושבו מחדש (A54.3). הגאומטריה, החלקים והגיליונות לא השתנו.
 * פעם שלישית: חוזק הפלדה לפי EN 10025-2 (A55). השתנו הניצולים במחברים, ובגיליונות של shed5 רק המספר "ניצול מרבי", מ-79% ל-83%.
 * פעם רביעית: גג אגדים (A61). בכל הקבצים השתנו רק חתימות joints ו-model, כי הגדרת סוגי המחברים כוללת כוחות שנוספו. בשני קבצים השתנתה גם תוצאה:
 *   shed5, פלטת הגוף: Vy שלא היה מכוסה נבדק עכשיו, מ"אין מסקנה" ל-21%, והאזהרה ירדה גם מהגיליונות. structure-restore-demo: לצומתי המסבך נקבעה התנהגות.
 * פעם חמישית: אזהרה אחת נוספה ב-structure-restore-demo, כשפלטות הקצה ברכס לא נכנסות ומוחלפות בפרט אחר (A63.4). הגאומטריה, הכוחות והגיליונות לא השתנו.
 * פעם שישית: תושבת פטה בקצה קיבלה את רוחב תושבת הביניים, 130 מ"מ במקום 60 (A64). המשקל, הרשימות והגיליונות השתנו בהתאם, והכוחות לא.
 * רק שינוי מכוון ומאושר בתוצאות מצדיק עדכון: BASELINE_WRITE=1 npx vitest run tests/baseline
 */
const FILE = 'tests/baseline/baseline-26.0.0.json', write = process.env.BASELINE_WRITE === '1';
const dir = (d: string, ext: string) => readdirSync(d).filter((f) => f.endsWith(ext)).sort().map((f) => `${d}/${f}`);
const projects = [...dir('examples', '.k27'), 'tests/fixtures/shed5.json'], libraries = dir('examples', '.k27lib');
const base: Record<string, unknown> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}, got: Record<string, unknown> = {};

describe('תוצאות פרויקטי הדוגמה זהות ל-26.0', () => {
  beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); }); afterEach(() => { vi.useRealTimers(); });
  if (!write) it('כל קובצי הדוגמה מכוסים', () => { expect(Object.keys(base).sort()).toEqual([...projects, ...libraries].sort()); });
  for (const f of projects) it(f, () => { got[f] = JSON.parse(JSON.stringify(captureProject(readFileSync(f, 'utf8')))); if (!write) expect(got[f]).toEqual(base[f]); }, 120000);
  for (const f of libraries) it(f, () => { got[f] = captureLibrary(readFileSync(f, 'utf8')); if (!write) expect(got[f]).toEqual(base[f]); });
  afterAll(() => { if (write) writeFileSync(FILE, `${JSON.stringify(got, null, 1)}\n`); });
});
