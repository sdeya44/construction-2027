import { newBasis, note, resolve, type Design, type DesignBasis, type Gamma } from '../basis';

/*
 * בסיס התכן שבתוקף בזמן החישוב. כל חישוב נכנס דרך withBasis, ולכן אי אפשר לערבב ערכים של שני פרויקטים.
 * מחוץ ל-withBasis פועלים ערכי הקטלוג.
 */
let active: DesignBasis = newBasis();
export const design = (): Readonly<Design> => resolve(active);
export const gamma = (): Readonly<Gamma> => resolve(active).gamma;
export const activeNote = (): string => note(active);
export function withBasis<T>(basis: DesignBasis, run: () => T): T {
  const prev = active; active = basis;
  try { return run(); } finally { active = prev; }
}
