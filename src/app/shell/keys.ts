import { useSyncExternalStore } from 'react';

/*
 * קיצורי המקלדת. ברירות המחדל כאן, והשינויים של המשתמש נשמרים במחשב הזה בלבד.
 * המפתח הוא מזהה הפעולה שב-commands.ts, ולכן אפשר לתת קיצור לכל פעולה.
 */
export const DEFAULT_KEYS: Record<string, string> = {
  save: 'Ctrl+S', saveas: 'Ctrl+Shift+S', open: 'Ctrl+O', find: 'Ctrl+K', undo: 'Ctrl+Z', redo: 'Ctrl+Y', all: 'Ctrl+A', delete: 'Delete', help: '?',
  'draw-column': 'C', 'draw-beam': 'B', 'draw-brace': 'D', measure: 'M', fit: 'F', focus: 'Shift+F', quad: 'F9',
  'env-model': 'Alt+1', 'env-joints': 'Alt+2', 'env-eng': 'Alt+3', 'env-sheets': 'Alt+4', 'env-make': 'Alt+5',
};
/** קיצור נוסף וקבוע, כמו בכל תוכנה */
const ALSO: Record<string, string> = { 'Ctrl+Shift+Z': 'redo', F8: 'focus' };
/** מקשים שיש להם תפקיד קבוע בציור, בטפסים או בדפדפן */
const TAKEN = new Set(['Escape', 'Enter', 'Tab', 'Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+R', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'F5', 'F11', 'F12']);
const KEY = 'k27-keys', NAME: Record<string, string> = { ' ': 'Space', Del: 'Delete', Esc: 'Escape' };

type Press = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;
/** לפי המקש הפיזי, ולכן עובד גם כשהמקלדת בעברית. null: לחיצה על מקש עזר בלבד */
export function comboOf(e: Press): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return null;
  if (e.key === '?') return '?';
  const m = /^(?:Key|Digit)(.)$/.exec(e.code), k = m ? m[1]! : NAME[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${k}`;
}
/** למה אי אפשר להשתמש בצירוף. null: אפשר */
export function badCombo(c: string): string | null {
  if (TAKEN.has(c) || /^(Shift\+)?[\d.*+/()-]$/.test(c)) return 'המקש שמור לציור, לטפסים או לדפדפן';
  return null;
}

function read(): Record<string, string> { try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown; return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string' && (v === '' || !badCombo(v)))) as Record<string, string> : {}; } catch { return {}; } }
let own = read(); const subs = new Set<() => void>();
const put = (x: Record<string, string>) => { own = x; try { localStorage.setItem(KEY, JSON.stringify(own)); } catch { /* אין אחסון */ } subs.forEach((f) => f()); };
export const ownKeys = () => own;
export const useKeys = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, ownKeys);
export const keyFor = (id: string): string | undefined => (Object.hasOwn(own, id) ? own[id] || undefined : DEFAULT_KEYS[id]);
export const actionFor = (combo: string): string | null => { for (const id of new Set([...Object.keys(own), ...Object.keys(DEFAULT_KEYS)])) if (keyFor(id) === combo) return id; return ALSO[combo] ?? null; };
/** קובע קיצור. צירוף תפוס נדחה, כדי שפעולה אחרת לא תאבד את שלה בלי שהמשתמש יידע */
export function setKey(id: string, combo: string): { taken: string } | { bad: string } | null {
  const bad = combo ? badCombo(combo) : null; if (bad) return { bad };
  const who = combo ? actionFor(combo) : null; if (who && who !== id) return { taken: who };
  const next = { ...own }; if (combo === (DEFAULT_KEYS[id] ?? '')) delete next[id]; else next[id] = combo; put(next); return null;
}
/** חזרה לברירת המחדל. אם הצירוף נתפס בינתיים, נאמר על ידי מה */
export const resetKey = (id: string) => setKey(id, DEFAULT_KEYS[id] ?? '');
export const resetKeys = () => put({});
