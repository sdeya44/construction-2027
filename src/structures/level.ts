import type { Elem } from '../model/types';
import { sec } from '../profiles/sec';

/*
 * מפלס של קורה הוא מפלס הפנים העליונים שלה, ולא הציר. ראשית 200 ומשנה 100 באותו מפלס: הציר של המשנה גבוה ב-50 מ"מ.
 * כשמחליפים פרופיל הפנים נשארים במקום והציר זז.
 */
export type Hold = 'top' | 'bottom';
const flat = (e: Pick<Elem, 'a' | 'b' | 'roll'>) => Math.abs(e.a.z - e.b.z) < 1 && !(e.roll && e.roll % 180);
/** ההזזה של הציר, מ"מ, כשהגובה משתנה */
const lift = (from: string, to: string, hold: Hold) => ((sec(from).h - sec(to).h) / 2) * (hold === 'top' ? 1 : -1);
const moved = (e: Elem, dz: number): Pick<Elem, 'a' | 'b'> | object => (dz ? { a: { ...e.a, z: e.a.z + dz }, b: { ...e.b, z: e.b.z + dz } } : {});
/** קורה חופשית שמוחזקת לפי פנים */
export const refit = (e: Elem, profile: string | undefined) => (profile && e.hold && flat(e) ? moved(e, lift(e.profile, profile, e.hold)) : {});
/** קורת שלד ממחולל שקיבלה פרופיל אחר: הפנים העליונים נשארים במפלס */
export const reseat = (e: Elem, profile: string | undefined) => (profile && e.objId && e.role === 'beam' && flat(e) && /\/[XYJK]\w*(\.[\w-]+){2,3}$/.test(e.id) ? moved(e, lift(e.profile, profile, 'top')) : {});
/** המספר שמוצג כמפלס: ציר, פנים עליונים או תחתונים */
export const levelOf = (e: Elem, hold: Hold | undefined) => e.a.z + (hold ? (sec(e.profile).h / 2) * (hold === 'top' ? 1 : -1) : 0);
/** החלפת הייחוס שומרת על המפלס: הציר הופך לקו הפנים, ולהפך */
export const rehold = (e: Elem, hold: Hold | undefined): Elem => { if (!flat(e)) return e; const z = levelOf(e, e.hold), { hold: _, ...r } = e; return { ...r, ...moved(e, z - levelOf(e, hold)), ...(hold ? { hold } : {}) }; };
export const setLevel = (e: Elem, z: number): Elem => (flat(e) ? { ...e, ...moved(e, z - levelOf(e, e.hold)) } : e);
export const isFlat = flat;
