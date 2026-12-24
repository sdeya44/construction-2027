import { useSyncExternalStore } from 'react';
import { connType, FAMILY_NAME } from '../connect/registry';
import type { LibraryItem } from '../model/types';
import { download, pickFile } from './files';

/*
 * ספריית המחברים של המחשב, משותפת לכל הפרויקטים. אפשר להעביר אותה למחשב אחר כקובץ.
 */
const KEY = 'k27-library';
export const LIB_EXT = '.k27lib';
const valid = (x: unknown): x is LibraryItem => { const q = x as Partial<LibraryItem> | null; return !!q && typeof q === 'object' && typeof q.id === 'string' && typeof q.name === 'string' && typeof q.type === 'string' && !!connType(q.type) && typeof q.family === 'string' && q.family in FAMILY_NAME && (q.comps === undefined || (Array.isArray(q.comps) && q.comps.every((c) => ['plate', 'angle', 'bolts', 'stiff'].includes(c?.k) && typeof c.id === 'string'))) && (q.vars === undefined || Array.isArray(q.vars)); };

let items: LibraryItem[] = [];
try { const s = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown; if (Array.isArray(s)) items = s.filter(valid); } catch { /* אין אחסון */ }
const subs = new Set<() => void>();
function put(n: LibraryItem[]): boolean { items = n; subs.forEach((f) => f()); try { localStorage.setItem(KEY, JSON.stringify(n)); return true; } catch { return false; } }

export const shared = () => items;
export const useShared = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, shared);
export const addShared = (x: LibraryItem[]) => put([...items.filter((q) => !x.some((n) => n.id === q.id)), ...x]);
export const dropShared = (id: string) => put(items.filter((x) => x.id !== id));

export const exportLibrary = (all: LibraryItem[]) => download(`ספריית מחברים${LIB_EXT}`, JSON.stringify({ app: 'construction-2027', kind: 'library', version: 1, items: all }, null, 1), 'application/json');
export function parseLibrary(text: string): { ok: LibraryItem[]; bad: number } {
  let o: { app?: string; kind?: string; items?: unknown };
  try { o = JSON.parse(text) as typeof o; } catch { throw new Error('הקובץ אינו קובץ ספרייה תקין'); }
  if (o?.app !== 'construction-2027' || o.kind !== 'library' || !Array.isArray(o.items)) throw new Error('הקובץ אינו ספריית מחברים של התוכנה הזו');
  const ok = o.items.filter(valid); return { ok, bad: o.items.length - ok.length };
}
export async function importLibrary(): Promise<{ n: number; bad: number } | null> { const f = await pickFile(`${LIB_EXT},.json,application/json`); if (!f) return null; const { ok, bad } = parseLibrary(await f.text()); addShared(ok); return { n: ok.length, bad }; }
