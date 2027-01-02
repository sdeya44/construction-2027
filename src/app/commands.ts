import { VIEW_MODES } from './view-modes';
import type { GroupId } from '../basis';
import { GROUPS } from '../basis';
import { PICKS, statuses } from '../checks/centre';
import { FAMILY_NAME } from '../connect/registry';
import { KIND_NAME, type SheetKind } from '../drawing/set';
import { ROLE_NAME } from '../connect/engine';
import type { Family, Role } from '../model/types';
import { dist } from '../core/vec';
import * as A from './actions';
import { analysisInput, runAnalysis, take } from './analysis';
import { runChecks } from './checks';
import { runFinish, strengthenAll } from './finish';
import { pickFile } from './files';
import { importLibrary } from './library';
import { openLibrary } from './panels/LibraryView';
import { startDraw } from './panels/ModelPanel';
import { look } from './sizing';
import { enter, ENVS } from './shell/environments';
import { canStage, goStage, startStages } from './stages';
import { startMarking, toolsOf } from './marking';
import { keyFor } from './shell/keys';
import { toggleFocus, toggleQuad } from './shell/layout';
import { commit, get, goto, redo, select, setUi, toast, undo, viewApi, type Workspace } from './store';

/*
 * כל הפעולות של התוכנה במקום אחד, לפי נושא. החיפוש, רשימת הפעולות ותפריט הלחיצה הימנית קוראים מכאן.
 * רשומות רק פעולות שקיימות. off: למה הפעולה אינה זמינה עכשיו.
 */
export interface Command { id: string; name: string; topic: Topic; /** מילים נוספות לחיפוש */ words?: string; keys?: string; /** מהפעולות הנפוצות של הנושא */ top?: boolean; off?: () => string | null; run: () => void }
export const TOPICS = ['בנייה', 'עומסים וחישוב', 'מחברים', 'בדיקה', 'שרטוטים וייצור', 'תצוגה', 'קובץ'] as const;
export type Topic = (typeof TOPICS)[number];
/** המסך שכל נושא שייך אליו, כדי שהרשימה תיפתח במקום הנכון */
export const topicOf: Record<Workspace, Topic> = { model: 'בנייה', envelope: 'עומסים וחישוב', analysis: 'עומסים וחישוב', joints: 'מחברים', check: 'בדיקה', sheets: 'שרטוטים וייצור', make: 'שרטוטים וייצור' };

const empty = () => (get().m.elems.length ? null : 'אין עדיין מודל'), none = () => (get().ui.sel.length ? null : 'קודם בוחרים אלמנט במודל'), basis = (g: GroupId) => () => setUi({ dialog: 'basis', focus: `basis:${g}` }), sel = () => get().m.elems.filter((e) => get().ui.sel.includes(e.id));
export const like = (by: 'profile' | 'role' | 'same') => { const f = (e: ReturnType<typeof sel>[number]) => (by === 'profile' ? e.profile : by === 'role' ? e.role : `${e.role}|${e.profile}|${Math.round(dist(e.a, e.b))}`), k = new Set(sel().map(f)); select(get().m.elems.filter((e) => k.has(f(e))).map((e) => e.id)); };
export const runNow = () => { goto('analysis'); const { model, problems } = analysisInput(get().p, get().m); if (!model || problems.length) toast(problems[0] ?? 'אי אפשר להריץ עדיין', true); else void runAnalysis(model); };
export const sizeNow = () => { goto('analysis'); void look(); };
const forced = () => empty() ?? (get().m.forcesValid ? null : 'קודם מריצים אנליזה'), obj = () => get().p.objects.find((o) => o.id === get().ui.objId) ?? (get().p.objects.length === 1 ? get().p.objects[0] : undefined), noObj = () => (obj() ? null : 'קודם בוחרים מבנה בלחיצה כפולה');
const WORDS: Partial<Record<GroupId, string>> = { wind: 'רוח מהירות שטח חסימה', actions: 'שלג עומס קבוע שימושי', applies: 'רוח שלג רעידת אדמה אש', combos: 'צירופים מקדמים', ground: 'יסוד כלונס קרקע בטון', service: 'שקיעה היסט', resistance: 'פלדה בורג דרגה חומר', stability: 'קריסה אי-דיוק', thin: 'פטה דק דופן', tolerance: 'סבילות התנגשות' };
const ROLES: Role[] = ['column', 'beam', 'rafter', 'purlin', 'girt', 'brace', 'post'], FAMS: Family[] = ['base', 'beamColumn', 'beamBeam', 'apex', 'splice', 'cap', 'brace', 'seat'];

export function commands(file: { save: (as?: boolean) => void; open: () => void; fresh: () => void }): Command[] {
  const c: Command[] = [], add = (topic: Topic, id: string, name: string, run: () => void, more: Partial<Command> = {}) => { const keys = keyFor(id); c.push({ id, name, topic, run, ...more, ...(keys ? { keys } : {}) }); };
  add('בנייה', 'build', 'הקמת מבנה לפי שלבים', () => { const o = get().p.objects.find((x) => x.id === get().ui.objId && canStage(x)) ?? get().p.objects.find(canStage); if (o) goStage(get().ui.stage?.id ?? 'axes', o.id); else startStages(); }, { top: true, words: 'אשף צירים עמודים קורות רצפה שלד חדש הקמה' });
  add('בנייה', 'build-new', 'מבנה חדש לפי שלבים', startStages, { words: 'אשף צירים ריק' });
  add('בנייה', 'gallery', 'הוספת סככה או מבנה', () => setUi({ ws: 'model', dialog: 'gallery' }), { top: true, words: 'מבנה חדש בניין מדרגות מעקה מסבך' });
  add('בנייה', 'object', 'מידות המבנה', () => { goto('model'); select([], obj()!.id); }, { top: true, off: noObj, words: 'מפתח גובה שיפוע אורך סככה ציר' });
  add('בנייה', 'mark', 'סימון חיזוקים על המודל', () => startMarking(), { top: true, off: () => (toolsOf(get().p).length ? null : 'קודם מוסיפים סככה, בניין קומות או עמודים וקורות'), words: 'אלכסון קשירה אגד B מסבך פינה גג ייצוב משבצות' });
  for (const r of ROLES) add('בנייה', `draw-${r}`, `ציור ${ROLE_NAME[r]}`, () => startDraw(r), { top: r === 'column' || r === 'beam' || r === 'brace', words: 'אלמנט הוספה' });
  add('בנייה', 'grid', 'צירים ומפלסים', () => { goto('model'); select([]); }, { words: 'ציר מפלס רשת' });
  add('בנייה', 'move', 'הזזת הנבחר', () => setUi({ ws: 'model', tool: { k: 'move', copy: false } }), { off: () => (get().ui.objId ? null : none()) }); add('בנייה', 'copy', 'העתקת הנבחר', () => setUi({ ws: 'model', tool: { k: 'move', copy: true } }), { off: none, words: 'שכפול' });
  add('בנייה', 'like-profile', 'בחירת אותו פרופיל', () => like('profile'), { off: none, words: 'דומים' }); add('בנייה', 'like-role', 'בחירת אותו תפקיד', () => like('role'), { off: none, words: 'דומים' }); add('בנייה', 'like-same', 'בחירת הזהים לגמרי', () => like('same'), { off: none, words: 'דומים' });
  add('בנייה', 'all', 'בחירת כל האלמנטים', () => { goto('model'); setUi({ sel: get().m.elems.map((x) => x.id), objId: null }); }, { off: empty }); add('בנייה', 'delete', 'מחיקת הנבחר', () => A.deleteElements(get().ui.sel), { off: none });
  add('בנייה', 'dup', 'שכפול המבנה', () => A.duplicateObj(obj()!.id), { off: noObj, words: 'העתקה' }); add('בנייה', 'explode', 'פירוק המבנה לאלמנטים', () => A.explodeObj(obj()!.id), { off: noObj }); add('בנייה', 'measure', 'מדידה', () => setUi({ ws: 'model', tool: { k: 'measure' } }), { words: 'מרחק אורך' });

  add('עומסים וחישוב', 'clad', 'חיפוי, פתחים ומזחלות', () => goto('envelope'), { top: true, words: 'פח גג קיר שער חלון מרזב ניקוז מעטפת' });
  for (const g of GROUPS) add('עומסים וחישוב', `basis-${g.id}`, g.name, basis(g.id), { top: g.id === 'wind' || g.id === 'actions', ...(WORDS[g.id] ? { words: `${WORDS[g.id]} הגדרות הנדסיות` } : { words: 'הגדרות הנדסיות' }) });
  add('עומסים וחישוב', 'run', 'הרצת אנליזה', runNow, { top: true, off: empty, words: 'חישוב כוחות OpenSees' }); add('עומסים וחישוב', 'finish', 'השלמת התכן', () => { goto('analysis'); void runFinish({ members: true, joints: true }); }, { off: empty, words: 'אוטומטי לולאה חיזוק התאמה עד שעומד' }); add('עומסים וחישוב', 'size', 'הצעת פרופילים', sizeNow, { top: true, off: forced, words: 'חיסכון משקל ניצול תכן' }); add('עומסים וחישוב', 'results', 'תוצאות האנליזה', () => goto('analysis'), { off: empty, words: 'כוחות צירופים היסט' });
  add('עומסים וחישוב', 'import', 'קליטת קובץ כוחות', () => void pickFile('.json,application/json').then(async (f) => f && take(await f.text())), { off: empty }); add('עומסים וחישוב', 'clear', 'מחיקת כוחות האנליזה', A.clearForces, { off: () => (get().p.forces ? null : 'אין כוחות שמורים') });

  add('מחברים', 'joints', 'רשימת המחברים', () => goto('joints'), { top: true, off: empty, words: 'צומת' }); add('מחברים', 'library', 'ספריית המחברים', () => openLibrary(), { top: true, words: 'פרט תמונות קטלוג' });
  add('מחברים', 'auto', 'חיבור אוטומטי של כל הצמתים', () => { commit((q) => ({ ...q, autoConnect: !q.autoConnect })); toast(get().p.autoConnect ? 'חיבור אוטומטי פועל' : 'חיבור אוטומטי כבוי', false, true); }, { top: true });
  for (const f of FAMS) add('מחברים', `fam-${f}`, `מחבר ${FAMILY_NAME[f]}`, () => { goto('joints'); const j = [...get().m.joints.values()].find((x) => x.family === f); if (j) setUi({ jointId: j.id }); }, { off: () => ([...get().m.joints.values()].some((x) => x.family === f) ? null : 'אין צומת כזה במודל'), words: 'פלטה בורג ריתוך' });
  add('מחברים', 'lib-in', 'טעינת ספרייה מקובץ', () => void importLibrary().then((r) => r && toast(`${r.n} מחברים נוספו לספרייה`)).catch((e: Error) => toast(e.message, true))); add('מחברים', 'strong', 'חיזוק כל המחברים שנכשלו', () => { goto('check'); void strengthenAll(); }, { off: forced, words: 'ניצול כשל' });

  add('בדיקה', 'checks', 'הפעלת כל הבדיקות', () => { goto('check'); const l = statuses(get().p, get().m, get().env).filter((x) => PICKS.includes(x.id) && x.state !== 'na').map((x) => x.id); void runChecks(l); }, { top: true, off: empty }); add('בדיקה', 'issues', 'רשימת הבעיות', () => goto('check'), { top: true, off: empty, words: 'שגיאות חוסם' });
  for (const x of statuses(get().p, get().m, get().env)) if (PICKS.includes(x.id)) add('בדיקה', `check-${x.id}`, x.name, () => { goto('check'); void runChecks([x.id]); }, { off: () => empty() ?? (statuses(get().p, get().m, get().env).find((q) => q.id === x.id)?.state === 'na' ? 'לא רלוונטי במודל הזה' : null), words: 'בדיקה' });

  for (const k of Object.keys(KIND_NAME) as SheetKind[]) add('שרטוטים וייצור', `sheets-${k}`, `שרטוטי ${KIND_NAME[k]}`, () => { if (get().ui.ws !== 'sheets') enter('sheets'); setUi({ sheetId: null, focus: `sheets:${k}` }); }, { top: k === 'erection' || k === 'joint', off: empty, words: 'PDF DXF גיליון' });
  add('שרטוטים וייצור', 'lists', 'רשימת חומר, ברגים וריתוך', () => { goto('make'); setUi({ focus: 'make:lists' }); }, { top: true, off: empty, words: 'כמויות אקסל BOM משקל' }); add('שרטוטים וייצור', 'nest', 'חיתוך מוטות ופלטות', () => { goto('make'); setUi({ focus: 'make:nest' }); }, { top: true, off: empty, words: 'ניסטינג לייזר לוח פחת' });
  add('שרטוטים וייצור', 'detail', 'סטודיו מכלולים ופירוט', () => setUi({ dialog: 'one' }), { top: true, off: () => { const s = get(); return s.busy || s.failed ? 'המודל עדיין לא עודכן' : s.m.parts.length ? null : 'אין חלקים במודל'; }, words: 'פירוט מכלול חלק פעולות ייצור DSTV בקרה' });
  add('שרטוטים וייצור', 'pack', 'טיוטה למתכנן וחבילת ייצור', () => { goto('make'); setUi({ focus: 'make:pack' }); }, { top: true, off: empty, words: 'ZIP IFC DXF אישור הורדה' });

  for (const m of VIEW_MODES) add('תצוגה', `view-${m.id}`, `תצוגה: ${m.name}`, m.run, { off: () => { const s = get(); return s.ui.ws !== 'model' || !s.m.elems.length ? 'פועל במודל שיש בו אלמנטים' : m.off?.(s) ?? null; }, words: m.hint });
  add('תצוגה', 'quad', 'ארבעה מבטים', toggleQuad, { words: 'חזית תכנית צד פיצול מסך' });
  add('תצוגה', 'fit', 'התאמה למסך', () => viewApi.fit?.(), { top: true }); for (const [k, n] of [['iso', 'מבט איזומטרי'], ['front', 'מבט חזית'], ['side', 'מבט צד'], ['top', 'מבט על']] as const) add('תצוגה', `look-${k}`, n, () => viewApi.look?.(k), { top: k === 'iso' || k === 'front' });
  for (const [k, n] of [['clad', 'חיפוי'], ['plates', 'פלטות'], ['bolts', 'ברגים'], ['grid', 'צירים']] as const) add('תצוגה', `show-${k}`, `הצגה או הסתרה: ${n}`, () => setUi({ show: { ...get().ui.show, [k]: !get().ui.show[k] } }));
  add('תצוגה', 'solo', 'הצגת הנבחר לבד', () => setUi({ solo: get().ui.sel }), { off: none, words: 'בידוד' }); add('תצוגה', 'unsolo', 'הצגת הכול', () => setUi({ solo: null }), { off: () => (get().ui.solo ? null : 'הכול כבר מוצג') });

  for (const e of ENVS) add('תצוגה', `env-${e.id}`, `מעבר לסביבת ${e.name}`, () => { if (!e.tabs.some((t) => t.ws === get().ui.ws)) enter(e.id); }, { words: 'סביבה מסך' }); add('תצוגה', 'focus', 'מצב ממוקד', toggleFocus, { top: true, words: 'מסך מלא הסתרה חלוניות' }); add('תצוגה', 'find', 'חיפוש בפרויקט ובפעולות', () => setUi({ dialog: 'actions' }));

  add('קובץ', 'save', 'שמירה', () => file.save(), { top: true }); add('קובץ', 'saveas', 'שמירה בשם', () => file.save(true), { top: true }); add('קובץ', 'open', 'פתיחת פרויקט', file.open, { top: true }); add('קובץ', 'new', 'פרויקט חדש', file.fresh, { top: true });
  add('קובץ', 'undo', 'ביטול', undo, { off: () => (get().canUndo ? null : 'אין מה לבטל') }); add('קובץ', 'redo', 'חזרה', redo, { off: () => (get().canRedo ? null : 'אין מה להחזיר') });
  add('קובץ', 'settings', 'הגדרות הפרויקט והמפעל', () => setUi({ dialog: 'settings' }), { words: 'לוגו לקוח מוט גלם ערכת צבעים כהה' }); add('קובץ', 'help', 'קיצורים ועזרה', () => setUi({ dialog: 'help' }), {}); return c;
}
/** התאמה לחיפוש: כל המילים שהוקלדו, בשם או במילים הנרדפות. שם שמתחיל במילה קודם */
export function search(all: Command[], q: string): Command[] {
  const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return []; const rank = (c: Command) => { const n = c.name.toLowerCase(); return n.startsWith(w[0]!) ? 0 : n.includes(w[0]!) ? 1 : 2; };
  return all.filter((c) => { const t = `${c.name} ${c.words ?? ''} ${c.topic}`.toLowerCase(); return w.every((x) => t.includes(x)); }).sort((a, b) => rank(a) - rank(b)).slice(0, 14);
}
