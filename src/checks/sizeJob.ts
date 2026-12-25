import { derive } from '../connect/engine';
import type { Project } from '../model/types';
import { getUserCatalog, setUserCatalog, type UserCatalog } from '../profiles/userCatalog';
import { fit, groupsOf, suggest, type Suggestion } from './sizing';

/** הצעת פרופילים כמשימה לתהליכון נפרד. בסככה גדולה היא נמשכת עשרות שניות */
export interface SizeJob { p: Project; target: number; up: boolean; catalog: UserCatalog | null }
export type SizeStep = { done: number; total: number; label: string } | { list: Suggestion[] };
export function* runSize(j: SizeJob): Generator<SizeStep> {
  if (JSON.stringify(getUserCatalog()) !== JSON.stringify(j.catalog)) setUserCatalog(j.catalog);
  const m = derive(j.p), names = groupsOf(j.p, m).map((g) => g.label), list: Suggestion[] = []; yield { done: 0, total: names.length, label: names[0] ?? '' };
  for (const s of suggest(j.p, m, j.target, j.up)) { list.push(s); yield { done: list.length, total: names.length, label: names[list.length] ?? 'התאמה למחברים' }; }
  yield { list: fit(j.p, m, list, (q) => derive(q)) };
}
