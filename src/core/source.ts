import type { Project } from '../model/types';

/** מאיזה קלט בדיוק חושבה כל תוצאה. פרויקט אינו משתנה במקום, ולכן זהות ההפניה היא זהות המהדורה. */
const from = new WeakMap<object, Project>();
/** מסמן תוצאה בקלט שלה, רק אם כל מה שממנו חושבה מגיע מאותו קלט. ערבוב של שתי מהדורות נשאר בלי סימון, ולכן לא ישוחרר. */
export const stamp = <T extends object>(result: T, p: Project, ...parts: object[]): T => { if (parts.every((x) => from.get(x) === p)) from.set(result, p); return result; };
export const sourceOf = (result: object): Project | undefined => from.get(result);
