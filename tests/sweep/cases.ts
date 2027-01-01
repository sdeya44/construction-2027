import { WEAK, withValues } from '../results';
import { newProject } from '../../src/model/defaults';
import type { Project } from '../../src/model/types';
import { defaultParams, generatorOf } from '../../src/structures';

/*
 * סככות עם ברירות המחדל של התוכנה, כל אחת עם שינוי אחד או שניים, כמו שמשתמש משנה.
 * full: נבדקת גם דרך המנועים, ב-npm run sweep. stop: חסימה ידועה. כשהיא נפתרת, הבדיקה נכשלת עד שמוחקים אותה מכאן.
 */
export interface Case { name: string; params: Record<string, unknown>; phi?: number; /** קירות בלי חיפוי */ bare?: boolean; full?: boolean; stop?: RegExp }
const bays = (n: number, l: number) => Array<number>(n).fill(l), MONO = /אין עדיין חישוב רוח/, mono = { roof: 'mono' };
export const CASES: Case[] = [
  { name: 'ברירת המחדל', params: {}, full: true },
  ...[10000, 12000, 15000, 18000, 20000, 24000, 30000].map((span): Case => ({ name: `מפתח ${span / 1000} מ'`, params: { span }, full: span === 12000 || span === 24000 })),
  ...[4000, 5000, 7000, 8000, 10000].map((height): Case => ({ name: `גובה ${height / 1000} מ'`, params: { height }, full: height === 8000 })),
  ...[1, 3, 5, 8, 12, 15, 18, 20, 25, 30].map((slope): Case => ({ name: `שיפוע ${slope}%`, params: { slope }, full: slope === 20 })),
  { name: 'שני מפתחים של 6', params: { bays: bays(2, 6000) }, full: true }, { name: 'חמישה מפתחים של 8', params: { bays: bays(5, 8000) }, full: true }, { name: 'מפתחים לא שווים', params: { bays: [5000, 7000, 6000] } }, { name: 'שמונה מפתחים של 5', params: { bays: bays(8, 5000) } },
  { name: 'קטנה', params: { span: 10000, height: 4000, bays: bays(3, 5000) }, full: true }, { name: 'גדולה ותלולה', params: { span: 24000, height: 8000, slope: 20 } }, { name: 'רחבה ושטוחה', params: { span: 30000, slope: 5 } },
  { name: 'בלי תמיכה לאגף ובלי קווי קשירה', params: { fly: 0, lines: 0 }, full: true }, { name: 'תמיכה לאגף בכל פטה', params: { fly: 1 } }, { name: 'תמיכה בכל פטה, 25%', params: { fly: 1, slope: 25 } }, { name: 'בלי עמודי חזית', params: { gable: false }, stop: /^חזית .*יש חיפוי ואין פטות/ }, { name: 'קירות מחופים בלי פטות', params: { girts: false }, stop: /יש חיפוי ואין פטות/ }, { name: 'בלי תלייה', params: { hang: false } }, { name: 'קשירה בכל המפתחים', params: { braced: 'all' } },
  { name: 'פתוחה דו-שיפועית', params: { girts: false, gable: false }, bare: true, phi: 0, full: true }, { name: 'פתוחה חסומה', params: { girts: false, gable: false }, bare: true, phi: 1 }, { name: 'פתוחה חד-שיפועית', params: { girts: false, gable: false, ...mono }, bare: true, phi: 0, full: true },
  // הפרופילים קטנים מדי בכוונה: חלק מהצירופים קורסים, והשאר חייבים להימסר
  { name: 'חלשה, 24 מ׳', params: { span: 24000, ...WEAK }, full: true },
  { name: 'סגורה חד-שיפועית', params: mono, stop: MONO }, { name: 'סגורה חד-שיפועית, 12 מ׳', params: { ...mono, span: 12000 }, stop: MONO },
];
export function caseProject(c: Case): Project {
  const p = newProject(), params = { ...defaultParams(generatorOf('shed')), ...c.params };
  return { ...p, objects: [{ id: 'S1', gen: 'shed', name: 'סככה', origin: { x: 0, y: 0, z: 0 }, rot: 0, params }] as Project['objects'], surfaces: c.bare ? Object.fromEntries(['L', 'R', 'F', 'B'].map((k) => [`S1/wall.${k}`, { on: false }])) : {}, ...(c.phi === undefined ? {} : { basis: withValues(p.basis, { phi: c.phi }) }) };
}
