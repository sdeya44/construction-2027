import type { LibraryItem, Project } from '../model/types';
import { getUserCatalog, setUserCatalog, type UserCatalog } from '../profiles/userCatalog';
import { candidatesFor, evaluateAll, PLACE, placesOf, type Alternative } from './design';
import { derive, type JointState } from './engine';
import { isStudio } from './studio';

/*
 * חישוב החלופות לצומת כמשימה שאפשר לשלוח לתהליכון נפרד: נתונים בלבד, בלי פונקציות.
 * התאמת פרטים לכוחות נמשכת שניות, ובמסך הראשי היא הייתה עוצרת כל לחיצה.
 */
export type Alt = Alternative & { at?: string };
export type Candidate = ReturnType<typeof candidatesFor>[number];
export interface AltJob { places: { local: Project; id: string }[]; list: Candidate[]; catalog: UserCatalog | null }
/** env מזהה את כל מה שמשפיע על התוצאה מלבד הפרט עצמו. כך עריכה של פרט מחשבת מחדש רק אותו */
export function altJob(p: Project, joints: ReadonlyMap<string, JointState>, id: string, same: string[], valid: boolean, library: LibraryItem[]): { job: AltJob; env: string } {
  // רק הכוחות של הצומת עצמו נשלחים. הטבלה המלאה של הפרויקט גדולה, ואין בה צורך
  const slim = (q: Project, x: string): Project => ({ ...q, library: [], ...(q.forces ? { forces: { ...q.forces, members: undefined, joints: q.forces.joints[x] ? { [x]: q.forces.joints[x]! } : {} } } : {}) } as Project);
  const at = placesOf(p, joints, id, same, valid), places = at.map((q) => ({ local: slim(q.local, q.j.id), id: q.j.id })), catalog = getUserCatalog(), mine = new Set([id, ...same]);
  const env = JSON.stringify([catalog, at.map((q, i) => { const { meta: _, joints: all, details, ...rest } = places[i]!.local, by = new Set(rest.elements.map((e) => e.id)); return [q.j.id, rest, isStudio(q.j.type?.key) ? details : 0, PLACE.map((k) => q.j.params[k] ?? null), Object.entries(all).filter(([x]) => !mine.has(x) && by.has(x.split(':')[0]!))]; })]);
  return { job: { places, list: at[0] ? candidatesFor(p, at[0].j, library) : [], catalog }, env };
}
export const altId = (c: Candidate): string => `${c.key}|${JSON.stringify(c.choice)}`;
/** כל חלופה כשהיא מוכנה, לפי הסדר ברשימה */
export function* runAlt(job: AltJob): Generator<Alt> {
  if (JSON.stringify(getUserCatalog()) !== JSON.stringify(job.catalog)) setUserCatalog(job.catalog);
  const at = job.places.flatMap(({ local, id }) => { const j = derive(local, true).joints.get(id); return j ? [{ local, j }] : []; });
  for (const c of job.list) {
    try { yield evaluateAll(at, c); }
    catch (e) { yield { ...c, state: 'fail', util: null, note: `לא חושב: ${(e as Error).message}`, bolts: 0, sizes: '', plateKg: 0, weldM: 0, parts: 0, current: false }; }
  }
}
