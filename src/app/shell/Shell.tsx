import { useMemo } from 'react';
import { approvalOf } from '../../approval';
import { commands, type Command } from '../commands';
import { exportName } from '../name';
import type { StepState } from '../steps';
import { commit, redo, setUi, toast, undo, useStore, type Workspace } from '../store';
import { Ribbon17 } from '../Desk17';
import { Modular24 } from '../Modular24';
import { CadIcon, IconBtn, StatusTag, type CadGlyph } from '../ui';
import { enter, ENVS, envOf, type EnvId } from './environments';
import { keyFor, useKeys } from './keys';
import { showCtx, toggleFocus, useLayout } from './layout';

export type FileActions = Parameters<typeof commands>[0];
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

/** הפקודות של כל סביבה, בקבוצות. השם הקצר מוצג, והשם המלא ברמז */
const RIBBON: Record<Workspace, [string, CadGlyph, string][][]> = {
  model: [[['gallery', 'plus', 'מבנה'], ['object', 'ruler', 'מידות'], ['grid', 'grid', 'צירים']], [['move', 'move', 'הזזה'], ['copy', 'copy', 'העתקה'], ['delete', 'trash', 'מחיקה']], [['like-same', 'list', 'זהים'], ['solo', 'eye', 'הצגה לבד'], ['unsolo', 'refresh', 'הכול']]],
  envelope: [[['basis-wind', 'wind', 'רוח'], ['basis-actions', 'basis', 'עומסים']]],
  joints: [[['joints', 'list', 'רשימה'], ['library', 'library', 'ספרייה'], ['lib-in', 'open', 'טעינה']], [['auto', 'constraint', 'אוטומטי'], ['strong', 'stiff', 'חיזוק']]],
  analysis: [[['basis-wind', 'wind', 'רוח'], ['basis-actions', 'basis', 'עומסים'], ['basis-combos', 'variable', 'צירופים']], [['run', 'play', 'אנליזה'], ['size', 'angle', 'פרופילים'], ['import', 'open', 'קליטה']]],
  check: [[['checks', 'check', 'כל הבדיקות'], ['strong', 'stiff', 'חיזוק']], [['basis-service', 'ruler', 'שקיעה'], ['basis-resistance', 'basis', 'חומרים']]],
  sheets: [[['sheets-erection', 'drawing', 'הרכבה'], ['sheets-assembly', 'assembly', 'מכלולים'], ['sheets-joint', 'bolts', 'מחברים'], ['sheets-part', 'plate', 'חלקים']]],
  make: [[['detail', 'assembly', 'פירוט'], ['pack', 'package', 'חבילה'], ['lists', 'list', 'רשימות'], ['nest', 'cut', 'חיתוך']]],
};
export const RIBBON_IDS = [...new Set(Object.values(RIBBON).flat(2).map(([id]) => id))];

/** סרגל הפעולה בגובה 52: קובץ, המסכים של הסביבה והפקודות שלה */
export function ActionBar({ file, flow, errs }: { file: FileActions; flow: Flow; errs: number }) {
  const s = useStore((x) => x), { ws } = s.ui, env = envOf(ws), lay = useLayout(), all = useMemo(() => new Map(commands(file).map((c) => [c.id, c])), []); useKeys();
  const run = (c: Command) => { const why = c.off?.(); if (why) toast(why, true); else c.run(); };
  return <div className="actbar">
    <div className="acts" role="group" aria-label="קובץ"><IconBtn icon="new" name="חדש" onClick={file.fresh} /><IconBtn icon="open" name="פתיחה" keys={keyFor('open')} onClick={file.open} /><IconBtn icon="save" name="שמירה" keys={keyFor('save')} onClick={() => file.save()} /><IconBtn icon="undo" name="ביטול" keys={keyFor('undo')} onClick={undo} disabled={!s.canUndo} /><IconBtn icon="redo" name="חזרה" keys={keyFor('redo')} onClick={redo} disabled={!s.canRedo} /></div>
    {env.tabs.length > 1 && <nav className="subnav" aria-label={`מסכי ${env.name}`}>{env.tabs.map((t) => <button type="button" key={t.ws} aria-current={t.ws === ws ? 'page' : undefined} onClick={() => enter(env.id, t.ws)}>{t.name}{t.ws === 'check' && errs > 0 ? <b className="badge">{errs}</b> : <Dot s={flow[t.ws]} />}</button>)}</nav>}
    {ws === 'model' && <div className="zones"><Modular24 /></div>}
    {ws === 'model' && s.m.elems.length > 0 && !s.ui.lib ? <Ribbon17 showPanel={showCtx} /> : <div className="ribbon" role="toolbar" aria-label={`פקודות: ${env.name}`}>{RIBBON[ws].map((g, i) => <div key={i} className="rgroup">{g.map(([id, icon, short]) => { const c = all.get(id); if (!c) return null; const why = c.off?.(), k = keyFor(id); return <button type="button" key={id} className="rcmd" aria-disabled={!!why} aria-label={`פקודה: ${c.name}`} title={why ? `${c.name}. ${why}` : k ? `${c.name} (${k})` : c.name} onClick={() => run(c)}><CadIcon name={icon} size={19} /><span>{short}</span></button>; })}</div>)}</div>}
    <div className="acts" role="group" aria-label="תצוגה והגדרות"><IconBtn icon="focus" name="מצב ממוקד" keys={keyFor('focus')} pressed={lay.focus} onClick={toggleFocus} /><button type="button" className="ibtn said" title="תקנים, עומסים, מקדמים וגבולות" onClick={() => setUi({ dialog: 'basis' })}><CadIcon name="basis" /><span>הגדרות הנדסיות</span></button><IconBtn icon="settings" name="הגדרות" onClick={() => setUi({ dialog: 'settings' })} /><button type="button" className="ibtn" title="קיצורים ועזרה" onClick={() => setUi({ dialog: 'help' })}>?</button></div>
  </div>;
}
