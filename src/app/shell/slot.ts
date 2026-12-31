import { useSyncExternalStore } from 'react';

/** מקום בעץ הימני שהמסך הפעיל ממלא בעצמו. כך רשימת הגיליונות והסינון שלה הם מצב אחד, לא שני עותקים */
let el: HTMLElement | null = null; const subs = new Set<() => void>();
export const setNavSlot = (x: HTMLElement | null) => { if (x === el) return; el = x; subs.forEach((f) => f()); };
export const useNavSlot = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => el);

/** מקום בחלונית ההקשר לכלי העריכה של הבחירה. הידיות וההדמיה שלהם נשארות על המודל */
let edit: HTMLElement | null = null; const editSubs = new Set<() => void>();
export const setEditSlot = (x: HTMLElement | null) => { if (x === edit) return; edit = x; editSubs.forEach((f) => f()); };
export const useEditSlot = () => useSyncExternalStore((f) => { editSubs.add(f); return () => editSubs.delete(f); }, () => edit);
