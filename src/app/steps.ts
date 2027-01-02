import { analysisInput } from './analysis';
import { activeChecks, goto, releaseRefusals, setUi, type State, type Workspace } from './store';
import { runChecks } from './checks';
import { PICKS, statuses } from '../checks/centre';
import { applyFix } from './actions';

/*
 * סדר העבודה. כל שלב יודע אם הושלם, והצעד הבא הוא הדבר הראשון שחוסם את ההמשך.
 * תוצאה של בדיקה שלא הופעלה אינה נחשבת, ואינה נאמרת כאן.
 */
export type StepState = 'done' | 'bad' | 'todo';
export interface Next { text: string; label: string; go: () => void }
const PATH: Workspace[] = ['model', 'envelope', 'analysis', 'joints', 'check', 'make'];
export function steps(s: State): { state: Partial<Record<Workspace, StepState>>; next: Next | null } {
  const { p, m } = s; if (s.busy || s.failed) return { state: {}, next: null };
  const state: Partial<Record<Workspace, StepState>> = {}, to = (ws: Workspace) => () => goto(ws), at = (ws: Workspace, text: string, label: string, go: () => void = to(ws)): { state: typeof state; next: Next } => { for (const w of PATH) if (!state[w]) state[w] = 'todo'; return { state, next: { text, label, go } }; };
  if (!m.elems.length) return at('model', 'מוסיפים מבנה או מציירים אלמנטים', 'הוספת מבנה', () => setUi({ ws: 'model', dialog: 'gallery' }));
  state.model = 'done';
  const input = analysisInput(p, m), phi = input.problems.find((x) => /φ|חסימה/.test(x)); state.envelope = phi ? 'bad' : 'done';
  if (phi) return at('envelope', 'סככה פתוחה: קובעים כמה חסום המעבר מתחת לגג (φ)', 'להגדרות', () => setUi({ dialog: 'basis' }));
  if (m.forces.state !== 'complete') {
    if (input.problems.length) { state.analysis = 'bad'; return at('analysis', input.blocks[0]?.text ?? input.problems[0]!, s.ui.ws === 'analysis' ? '' : 'לפירוט'); }
    const lost = m.forces.state === 'partial' ? p.forces?.report?.combos.filter((c) => !c.ok).length ?? 0 : 0;
    if (lost) { state.analysis = 'bad'; return at('analysis', `${lost} צירופים לא הושלמו, וצריך לטפל בשלד. שאר התוצאות הן טיוטה`, s.ui.ws === 'analysis' ? '' : 'לפירוט'); }
    if (p.forces) state.analysis = 'bad'; return at('analysis', p.forces ? 'המודל השתנה, ולכן צריך להריץ אנליזה שוב' : 'מחשבים את הכוחות במבנה', s.ui.ws === 'analysis' ? '' : 'לאנליזה');
  }
  state.analysis = 'done';
  const on = activeChecks(s), left = statuses(p, m, s.env).filter((c) => PICKS.includes(c.id) && (c.state === 'not-run' || c.state === 'stale')).map((c) => c.id);
  const fails = (id: 'members' | 'thin' | 'deflection' | 'connections') => on.has(id) && statuses(p, m, s.env).some((c) => c.id === id && c.state === 'fail');
  if (fails('members') || fails('thin') || fails('deflection')) { state.analysis = 'bad'; return at('analysis', 'יש אלמנטים שאינם עומדים. משלימים את התכן אוטומטית, או משנים מידות ותמיכות', s.ui.ws === 'analysis' ? '' : 'להשלמת התכן'); }
  const loose = m.issues.find((i) => i.code === 'STUDIO' && i.fix); if (loose) { state.joints = 'bad'; return at('joints', 'יש פרטים מהמחולל שצריך לחשב לפי הכוחות', 'חישוב', () => applyFix(loose.fix!)); }
  if (fails('connections')) { state.joints = 'bad'; return at('analysis', 'יש מחברים שאינם עומדים. ההשלמה האוטומטית מחזקת אותם', s.ui.ws === 'analysis' ? '' : 'להשלמת התכן'); }
  if (on.has('connections')) state.joints = 'done';
  if (left.length) return at('check', left.length === 1 ? 'נשארה בדיקה אחת להפעיל' : `נשארו ${left.length} בדיקות להפעיל`, 'הפעלת הבדיקות', () => { goto('check'); void runChecks(left); });
  if (releaseRefusals(s, 'production').length) { state.check = [...on].length && s.p.checks && statuses(p, m, s.env).some((c) => c.state === 'fail') ? 'bad' : 'done'; if (state.check === 'bad') return at('check', 'יש בעיות שחוסמות ייצור', s.ui.ws === 'check' ? '' : 'לרשימה'); return at('make', 'הבדיקות הופעלו. מורידים טיוטה למתכנן, או משלימים מה שחסר לייצור', s.ui.ws === 'make' ? '' : 'לייצור'); }
  state.check = 'done'; state.make = 'done'; return { state, next: { text: 'המהדורה מאושרת לייצור', label: s.ui.ws === 'make' ? '' : 'לייצור', go: to('make') } };
}
