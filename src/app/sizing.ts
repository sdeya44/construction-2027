import { useSyncExternalStore } from 'react';
import { type Suggestion } from '../checks/sizing';
import { getUserCatalog } from '../profiles/userCatalog';
import type { Project } from '../model/types';
import { startSize } from './altRun';
import { get, toast } from './store';

/*
 * הצעת פרופילים לפי האנליזה האחרונה. ההחלה והאנליזה החוזרת הן ב-finish.ts.
 */
export interface Sizing { state: 'idle' | 'looking'; done: number; total: number; label: string; list: Suggestion[] | null; /** הפרויקט שההצעה חושבה עליו */ for: Project | null }
let S: Sizing = { state: 'idle', done: 0, total: 0, label: '', list: null, for: null }, stop: (() => void) | null = null;
const subs = new Set<() => void>(), set = (n: Partial<Sizing>) => { S = { ...S, ...n }; subs.forEach((f) => f()); };
export const useSizing = (): Sizing => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => S);
export const RESERVE = 0.9;

/** רק מה שמשפיע על החישוב. כך שינוי שם או סימון אינו מוחק הצעה */
export const sameInput = (a: Project | null, b: Project): boolean => !!a && a.objects === b.objects && a.elements === b.elements && a.overrides === b.overrides && a.forces === b.forces && a.basis === b.basis && a.joints === b.joints && a.settings === b.settings && a.surfaces === b.surfaces;
export function look(target = RESERVE, up = false): Promise<Suggestion[] | null> {
  cancelSizing(); const p = get().p; set({ state: 'looking', done: 0, total: 0, label: '', list: null, for: p });
  return new Promise((ok) => {
    let list: Suggestion[] | null = null;
    const end = startSize({ p, target, up, catalog: getUserCatalog() }, (x) => { if (!x) { stop = null; set({ state: 'idle', list }); if (!list) toast('החיפוש לא הושלם', true); ok(list); } else if ('list' in x) list = x.list; else set(x); });
    stop = () => { end(); stop = null; ok(null); };
  });
}
export function cancelSizing() { stop?.(); set({ state: 'idle', list: null }); }
