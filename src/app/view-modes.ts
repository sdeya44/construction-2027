import { dimensions18 } from './control18';
import { get, setUi, viewApi, type State } from './store';
import type { Slice22 } from './view/detail22';

/** חותך את המודל באמצע הציר שנבחר */
export function slice(axis: Slice22['axis']) {
  const [a, b] = viewApi.range22?.(axis) ?? [0, 1];
  setUi({ view: { k: '3d' }, tool: null, mode18: undefined, slice22: { axis, at: Math.round((a + b) / 2), flip: false, sheet: true } });
}
export const cut = () => { if (get().ui.slice22) setUi({ slice22: undefined }); else slice('y'); };
function marks(mode18: 'dims' | 'nodes') {
  const off = get().ui.mode18 === mode18; setUi({ mode18: off ? undefined : mode18, tool: null, solo: null, view: { k: '3d' } });
  if (!off) setTimeout(() => viewApi.fit?.(), 60);
}
const shed = ({ ui, p, m }: State) => {
  const owner = ui.objId || m.elems.find((e) => ui.sel.includes(e.id))?.objId, o = p.objects.find((x) => x.id === owner) || (p.objects.length === 1 ? p.objects[0] : undefined);
  return !!o && dimensions18(o, true).length > 0;
};
export interface ViewMode { id: string; name: string; hint: string; on: (s: State) => boolean; run: () => void; /** למה אי אפשר עכשיו */ off?: (s: State) => string | undefined; /** פותח כלי על המודל, ולכן התפריט נסגר */ opens?: boolean }
/** מצבי התצוגה של המודל. מוצגים בתפריט השכבות ובחיפוש הפקודות, ופועלים רק בסביבת המודל */
export const VIEW_MODES: ViewMode[] = [
  { id: 'dims', name: 'מידות וגרירה', hint: 'עריכת מידות המבנה על המודל', on: (s) => s.ui.mode18 === 'dims', run: () => marks('dims'), off: (s) => (shed(s) ? undefined : 'יש לבחור סככה'), opens: true },
  { id: 'nodes', name: 'צמתים', hint: 'מספור הצמתים על המודל', on: (s) => s.ui.mode18 === 'nodes', run: () => marks('nodes'), opens: true },
  { id: 'cut', name: 'חתך נע', hint: 'חיתוך המודל במישור שזז', on: (s) => !!s.ui.slice22, run: cut, opens: true },
  { id: 'roles', name: 'צבעי רכיבים', hint: 'צבע לפי תפקיד האלמנט', on: (s) => !!s.ui.roles18, run: () => setUi({ roles18: !get().ui.roles18 }) },
  { id: 'xray', name: 'שקיפות', hint: 'אלמנטים שקופים', on: (s) => !!s.ui.transparent22, run: () => setUi({ transparent22: !get().ui.transparent22 }) },
  { id: 'weld', name: 'ריתוכים', hint: 'המחשת תפרים מוגדרים בלבד', on: (s) => !!s.ui.weld22, run: () => setUi({ weld22: !get().ui.weld22 }) },
];
