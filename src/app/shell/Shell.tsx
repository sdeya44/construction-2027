import { approvalOf } from '../../approval';
import { exportName } from '../name';
import type { StepState } from '../steps';
import { commit, setUi, useStore, type Workspace } from '../store';
import { CadIcon, StatusTag } from '../ui';
import { enter, ENVS, envOf, type EnvId } from './environments';
import { keyFor, useKeys } from './keys';

export { ActionBar, RIBBON_IDS, type FileActions } from './Ribbon';
export const Mark = () => <svg className="mark" viewBox="0 0 32 32" aria-hidden><path d="M4 5H28V10H19V22H28V27H4V22H13V10H4Z" /></svg>;
type Flow = Partial<Record<Workspace, StepState>>;
const Dot = ({ s }: { s: StepState | undefined }) => (s === 'done' ? <i className="st done" role="img" aria-label="הושלם" /> : s === 'bad' ? <i className="st bad" role="img" aria-label="דורש טיפול" /> : null);
const envState = (id: EnvId, flow: Flow): StepState | undefined => { const l = ENVS.find((e) => e.id === id)!.tabs.map((t) => flow[t.ws]); return l.includes('bad') ? 'bad' : l.every((x) => x === 'done') ? 'done' : undefined; };

/** תמיד גלויים: הפרויקט, המהדורה ומצב השמירה. ובמרכז חמש הסביבות */
export function Header({ errs, flow }: { errs: number; flow: Flow }) {
  const p = useStore((s) => s.p), ws = useStore((s) => s.ui.ws), dirty = useStore((s) => s.dirty), fileName = useStore((s) => s.fileName), some = useStore((s) => s.m.elems.length > 0), ok = approvalOf(p), cur = envOf(ws).id; useKeys();
  return <header className="top">
    <div className="brand"><Mark /><input aria-label="שם הפרויקט" key={p.id + p.meta.name} defaultValue={p.meta.name} onBlur={(e) => { const name = exportName(e.target.value); if (name !== p.meta.name) commit((q) => ({ ...q, meta: { ...q.meta, name } })); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <span className="rev" title={ok ? `אושרה על ידי ${ok.by}` : 'המהדורה טרם אושרה'}>מהדורה <bdi dir="ltr">{p.revision.current}</bdi>{ok && <CadIcon name="ok" size={14} />}</span>
      {dirty ? <StatusTag tone="review" title={fileName ? `יש שינויים שלא נשמרו ל-${fileName}` : 'עותק אוטומטי קיים במחשב הזה. לשמירה לקובץ: Ctrl+S'}>לא נשמר לקובץ</StatusTag> : fileName ? <StatusTag tone="ok" title={fileName}>נשמר</StatusTag> : <StatusTag tone="none" title="אין קובץ פרויקט">{some ? 'עותק אוטומטי בלבד' : 'פרויקט חדש'}</StatusTag>}</div>
    <nav aria-label="סביבות עבודה">{ENVS.map((e) => <button type="button" key={e.id} aria-current={cur === e.id ? 'page' : undefined} title={keyFor(`env-${e.id}`)} onClick={() => enter(e.id)}><CadIcon name={e.icon} size={17} />{e.name}{e.id === 'eng' && errs > 0 ? <b className="badge">{errs}</b> : <Dot s={envState(e.id, flow)} />}</button>)}</nav>
    <button type="button" className="ask" onClick={() => setUi({ dialog: 'actions' })}><CadIcon name="search" size={17} /><span>חיפוש חלק, ציר, מחבר או פעולה</span><kbd dir="ltr">{keyFor('find')}</kbd></button>
  </header>;
}
