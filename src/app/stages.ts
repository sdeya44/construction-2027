import { defaultBracing } from '../structures/bracing';
import { emptyPlan } from '../structures/plan';
import { defaultParams, generatorOf } from '../structures';
import { freeSet, marksFor, newBrush, planOf, settingsOf, type Mark } from '../structures/spots';
import type { Project, StructObj } from '../model/types';
import { uid } from '../core/ids';
import { firstGroup } from './marking';
import { commit, get, setUi, viewApi, type Ui } from './store';

/*
 * הקמת מבנה לפי סדר העבודה בשטח: צירים, מפלסים, עמודים, קורות, קורות משנה, רצפה, חיזוקים, מעטפת, חיבורים וחישוב.
 * שלב אינו נועל דבר: אפשר לחזור לכל שלב, והכול נשמר באותו מבנה פרמטרי.
 */
export type StageId = 'axes' | 'levels' | 'col' | 'main' | 'infill' | 'deck' | 'brace' | 'roof' | 'skin' | 'gaps' | 'rows' | 'joints' | 'calc';
export interface Stage { id: StageId; name: string; say: string; tools: Mark[] }
const ALL: readonly Stage[] = [
  { id: 'axes', name: 'צירים', say: 'המרחק בין הציר לציר, בכל כיוון. כל מפתח יכול להיות במידה אחרת.', tools: [] },
  { id: 'levels', name: 'מפלסים', say: 'גובה כל קומה. כל מפלס הוא פני הקורות הראשיות.', tools: [] },
  { id: 'col', name: 'עמודים', say: 'לוחצים על מפגש צירים כדי להעמיד עמוד. קודם בוחרים פרופיל, ומאיזה מפלס עד איזה מפלס.', tools: ['col', 'omit'] },
  { id: 'main', name: 'קורות ראשיות', say: 'לוחצים בין שני עמודים. במקום בלי עמוד הקורה נמשכת עד התמיכה הבאה.', tools: ['main', 'rtruss'] },
  { id: 'infill', name: 'קורות משנה', say: 'לוחצים על שדה. בוחרים כיוון, מרווח, וכמה הן נמוכות מהקורות הראשיות.', tools: ['infill'] },
  { id: 'deck', name: 'רצפה', say: 'לוחצים על השדות המכוסים. שדה פתוח הוא פיר או חדר מדרגות.', tools: ['deck'] },
  { id: 'brace', name: 'חיזוקי קיר', say: 'מה מחזיק את המבנה לצדדים: אלכסון X, אגד B, מסבך או אלכסון פינה.', tools: ['X', 'B', 'beam', 'truss', 'knee'] },
  { id: 'roof', name: 'קשירת גג', say: 'אלכסונים במישור הגג והתקרות. הם מעבירים את הכוח האופקי אל חיזוקי הקיר.', tools: ['roof'] },
  { id: 'skin', name: 'חיפוי', say: 'סוגרים קירות, כולם או חלקם, בהיקף ובפנים.', tools: ['clad'] },
  { id: 'gaps', name: 'דלתות וחלונות', say: 'לוחצים על קיר מחופה כדי לפתוח. לוחצים על פתח קיים כדי לשנות מידה ומקום.', tools: ['door', 'window', 'opening'] },
  { id: 'rows', name: 'פטות', say: 'גוררים פטה על הסרגל, או כותבים את הגובה שלה.', tools: ['rows'] },
  { id: 'joints', name: 'חיבורים', say: 'קודם מי ממשיך בצומת, העמוד או הקורה. אחר כך סוג הפרט לכל משפחת חיבור.', tools: ['over'] },
  { id: 'calc', name: 'חישוב', say: '', tools: [] },
];
/** השלבים שיש להם משמעות במבנה הזה */
export function stagesOf(o: StructObj): Stage[] { const own = new Set(marksFor(o.gen)); return ALL.flatMap((s): Stage[] => { if (s.id === 'levels' && o.gen !== 'building' && o.gen !== 'rack') return []; if (!s.tools.length || s.id === 'joints') return [{ ...s, tools: s.tools.filter((t) => own.has(t)) }]; const tools = s.tools.filter((t) => own.has(t)); return tools.length ? [{ ...s, tools, ...(o.gen === 'shed' && s.id === 'main' ? { name: 'קורות גג', say: 'אפשר להפוך מסגרת שלמה למסבך גג.' } : {}), ...(o.gen === 'shed' && s.id === 'col' ? { say: 'ביטול עמוד פנימי, עם קורה נושאת במקומו.' } : {}) }] : []; }); }
export const canStage = (o: StructObj) => marksFor(o.gen).length > 0;
export const stageObj = (p: Project, id: string | undefined): StructObj | undefined => p.objects.find((o) => o.id === id);

/** כמה יש בכל שלב. בשלב בלי מספר: undefined */
export function countOf(o: StructObj, id: StageId): number | undefined {
  const q = settingsOf(o), c = q && ('shed' in q ? q.shed : q.frame), n = (x: object | undefined) => Object.keys(x ?? {}).length; if (!c) return undefined; const pl = planOf(o);
  if (id === 'col') return pl ? n(pl.cols) : undefined; if (id === 'main') return pl ? n(pl.beams) : undefined; if (id === 'infill') return pl ? n(pl.cells) : undefined; if (id === 'deck') return pl ? n(pl.deck) : undefined;
  if (id === 'brace') return Object.values(c.walls).filter((v) => v !== 'none').length + n(c.knees); if (id === 'roof') return 'floors' in c ? n(c.floors) : undefined; if (id === 'skin') return 'clad' in c ? n(c.clad) : undefined; if (id === 'gaps') return n(c.gaps); return undefined;
}

export function goStage(id: StageId, obj = get().ui.stage?.obj) {
  const s = get(), o = stageObj(s.p, obj), g = o && stagesOf(o).find((x) => x.id === id); if (!o || !g) return; const base = { stage: { id, obj: o.id }, sel: [], objId: null, jointId: null, partId: null, lib: null, tool: null, mode18: undefined, solo: null, surfaceId: null } satisfies Partial<Ui>;
  if (id === 'calc') { setUi({ ...base, ws: 'analysis', mark: null }); return; }
  const was = s.ui.mark, tool = g.tools[0]; setUi({ ...base, ws: 'model', view: { k: '3d' }, mark: tool ? { mirror: false, ...was, tool, group: firstGroup(tool), free: { ...(was?.free ?? freeSet()), brush: was?.free.brush ?? newBrush() }, pick: undefined } : null });
}
export const endStages = () => setUi({ stage: null, mark: null, ws: 'model' });
/** מבנה חדש: רשת צירים ריקה, ומתחילים מהשלב הראשון */
export function startStages() {
  const p = get().p, g = generatorOf('building'), id = uid('s'), n = p.objects.length, x = n ? Math.max(0, ...get().m.elems.flatMap((e) => [e.a.x, e.b.x])) + 6000 : 0;
  const o: StructObj = { id, gen: 'building', name: n ? `מבנה ${n + 1}` : 'מבנה', origin: { x: Math.ceil(x / 1000) * 1000, y: 0, z: 0 }, rot: 0, params: { ...defaultParams(g), bx: [6000, 6000, 6000], by: [6000, 6000, 6000], levels: [4000], braced: false, bracing: JSON.stringify({ ...defaultBracing(), plan: emptyPlan() }) } };
  commit((q) => ({ ...q, objects: [...q.objects, o] })); setUi({ dialog: null }); goStage('axes', id); setTimeout(() => viewApi.fit?.(), 120);
}
