import { useSyncExternalStore } from 'react';

/** מקום בעץ הימני שהמסך הפעיל ממלא בעצמו. כך רשימת הגיליונות והסינון שלה הם מצב אחד, לא שני עותקים */
let el: HTMLElement | null = null; const subs = new Set<() => void>();
export const setNavSlot = (x: HTMLElement | null) => { if (x === el) return; el = x; subs.forEach((f) => f()); };
export const useNavSlot = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => el);
