import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { commands, type Command } from '../commands';
import { Modular24 } from '../Modular24';
import { Menu21, MenuButton, type Menu } from '../Menu21';
import type { StepState } from '../steps';
import { redo, setUi, toast, undo, useStore, type Workspace } from '../store';
import { CadIcon, IconBtn, type CadGlyph } from '../ui';
import { enter, envOf } from './environments';
import { keyFor, useKeys } from './keys';
import { setLayout, showCtx, toggleFocus, useLayout } from './layout';
import { RibbonIcon, type RibbonGlyph } from './RibbonIcon';

export type FileActions = Parameters<typeof commands>[0];
type Flow = Partial<Record<Workspace, StepState>>;
/** big: פקודה ראשית, או תפריט (menu). small: פקודות משנה, שתיים בטור. extra: כלי שמצייר את עצמו */
interface Group { t: string; big: ([string, RibbonGlyph, string] | { menu: Menu; icon: RibbonGlyph; name: string })[]; small?: [string, CadGlyph, string][]; zones?: true }
const RIBBON: Record<Workspace, Group[]> = {
  model: [
    { t: 'בנייה', big: [['build', 'build', 'הקמה'], ['gallery', 'structure', 'מבנה'], { menu: 'add', icon: 'element', name: 'אלמנט' }, { menu: 'profile', icon: 'profile', name: 'פרופיל' }], small: [['object', 'ruler', 'מידות']], zones: true },
    { t: 'חיבורים', big: [{ menu: 'joint', icon: 'joint', name: 'חיבור' }, ['mark', 'mark', 'חיזוקים']] },
    { t: 'עריכה', big: [['pointer', 'pointer', 'בחירה']], small: [['move', 'move', 'הזזה'], ['copy', 'copy', 'העתקה'], ['like-same', 'list', 'זהים'], ['delete', 'trash', 'מחיקה']] },
    { t: 'כלים', big: [['measure', 'measure', 'מדידה']], small: [['solo', 'eye', 'לבד'], ['unsolo', 'refresh', 'הכול']] },
    { t: 'מסמכים', big: [{ menu: 'out', icon: 'output', name: 'הפקה' }] },
  ],
  envelope: [{ t: 'עומסים', big: [['basis-wind', 'wind', 'רוח'], ['basis-actions', 'loads', 'עומסים']] }],
  joints: [{ t: 'פרטים', big: [['joints', 'list', 'רשימה'], ['library', 'library', 'ספרייה']], small: [['lib-in', 'open', 'טעינה']] }, { t: 'תכן', big: [['strong', 'strong', 'חיזוק']], small: [['auto', 'constraint', 'אוטומטי']] }],
  analysis: [{ t: 'עומסים', big: [['basis-actions', 'loads', 'עומסים'], ['basis-wind', 'wind', 'רוח']], small: [['basis-combos', 'list', 'צירופים']] }, { t: 'חישוב', big: [['run', 'run', 'אנליזה']], small: [['import', 'open', 'קליטה']] }, { t: 'תכן', big: [['finish', 'finish', 'השלמה'], ['size', 'size', 'פרופילים']] }],
  check: [{ t: 'בדיקה', big: [['checks', 'checks', 'כל הבדיקות']] }, { t: 'תיקון', big: [['strong', 'strong', 'חיזוק']] }, { t: 'גבולות', big: [['basis-service', 'sag', 'שקיעה'], ['basis-resistance', 'material', 'חומרים']] }],
  sheets: [{ t: 'גיליונות', big: [['sheets-erection', 'erection', 'הרכבה'], ['sheets-assembly', 'assembly', 'מכלולים'], ['sheets-joint', 'bolts', 'מחברים'], ['sheets-part', 'part', 'חלקים']] }],
  make: [{ t: 'פירוט', big: [['detail', 'detail', 'סטודיו']] }, { t: 'הפקה', big: [['pack', 'pack', 'חבילה'], ['lists', 'list', 'רשימות'], ['nest', 'nest', 'חיתוך']] }],
};
/** כלים שמצב הלחיצה שלהם נראה על הכפתור, ולכן אינם פקודה רגילה */
const TOOLS = ['pointer'];
export const RIBBON_IDS = [...new Set(Object.values(RIBBON).flat().flatMap((g) => [...g.big.flatMap((x) => (Array.isArray(x) ? [x[0]] : [])), ...(g.small ?? []).map(([id]) => id)]))].filter((id) => !TOOLS.includes(id));

/** פקודות שההמשך שלהן בחלונית */
const toPanel = (c: Command) => c.id === 'gallery' || c.id === 'object' || c.id === 'mark' || c.id === 'build';
const Dot = ({ s }: { s: StepState | undefined }) => (s === 'done' ? <i className="st done" role="img" aria-label="הושלם" /> : s === 'bad' ? <i className="st bad" role="img" aria-label="דורש טיפול" /> : null);
const Box = ({ t, children, className = '' }: { t: string; children: ReactNode; className?: string }) => <div className={`rgroup ${className}`} role="group" aria-label={t}><div className="rbody">{children}</div><span className="rtitle" aria-hidden>{t}</span></div>;

/** הסרגל: קובץ, מסכי הסביבה, קבוצות הפקודות שלה, והגדרות. מבנה אחד לכל הסביבות */
export function ActionBar({ file, flow, errs }: { file: FileActions; flow: Flow; errs: number }) {
  const s = useStore((x) => x), { ui } = s, { ws } = ui, env = envOf(ws), lay = useLayout(), all = useMemo(() => new Map(commands(file).map((c) => [c.id, c])), []); useKeys();
  const act = (c: Command) => { const why = c.off?.(); if (why) toast(why, true); else { if (toPanel(c)) showCtx(); c.run(); } };
  const cmd = ([id, icon, short]: [string, RibbonGlyph | CadGlyph, string], big: boolean) => {
    if (id === 'pointer') { const on = !ui.tool && !ui.mode18; return <button type="button" key={id} className="rbig27" data-icon="pointer" aria-pressed={on} title="בחירה (Esc)" onClick={() => setUi({ tool: null, mode18: undefined })}><RibbonIcon name="pointer" /><span>{short}</span></button>; }
    const c = all.get(id); if (!c) return null; const why = c.off?.(), k = keyFor(id), ruler = id === 'measure', pressed = ruler ? ui.tool?.k === 'measure' : id === 'auto' ? s.p.autoConnect : undefined;
    return <button type="button" key={id} className={big ? 'rbig27' : 'rsmall'} {...(ruler ? { 'data-icon': 'ruler' } : { 'aria-label': `פקודה: ${c.name}` })} aria-disabled={!!why} aria-pressed={pressed} title={why ? `${c.name}. ${why}` : k ? `${c.name} (${k})` : c.name} onClick={() => act(c)}>{big ? <RibbonIcon name={icon as RibbonGlyph} /> : <CadIcon name={icon as CadGlyph} size={17} />}<span>{short}</span></button>;
  };
  return <div className="actbar" data-slim={lay.slim || undefined}>
    <Box t="קובץ" className="ricons"><IconBtn icon="new" name="חדש" onClick={file.fresh} /><IconBtn icon="open" name="פתיחה" keys={keyFor('open')} onClick={file.open} /><IconBtn icon="save" name="שמירה" keys={keyFor('save')} onClick={() => file.save()} /><IconBtn icon="undo" name="ביטול" keys={keyFor('undo')} onClick={undo} disabled={!s.canUndo} /><IconBtn icon="redo" name="חזרה" keys={keyFor('redo')} onClick={redo} disabled={!s.canRedo} /></Box>
    {env.tabs.length > 1 && <div className="rgroup"><nav className="rbody subnav" aria-label={`מסכי ${env.name}`}>{env.tabs.map((t) => <button type="button" key={t.ws} aria-current={t.ws === ws ? 'page' : undefined} onClick={() => enter(env.id, t.ws)}>{t.name}{t.ws === 'check' && errs > 0 ? <b className="badge">{errs}</b> : <Dot s={flow[t.ws]} />}</button>)}</nav><span className="rtitle" aria-hidden>מסך</span></div>}
    <div className={`ribbon ${ws === 'model' ? 'strip17' : ''}`} role="toolbar" aria-label={ws === 'model' ? 'כלי מידול' : `פקודות: ${env.name}`}>{RIBBON[ws].map((g) => <Box t={g.t} key={g.t}>
      {g.big.map((x) => (Array.isArray(x) ? cmd(x, true) : <MenuButton key={x.menu} menu={x.menu} icon={<RibbonIcon name={x.icon} />} name={x.name} />))}
      {(g.small || g.zones) && <div className="rstack">{g.zones && <Modular24 />}{g.small?.map((x) => cmd(x, false))}</div>}
    </Box>)}</div>
    <Box t="הגדרות" className="ricons end"><button type="button" className="rbig27 basis27" title="תקנים, עומסים, מקדמים וגבולות" onClick={() => setUi({ dialog: 'basis' })}><RibbonIcon name="basis" /><span>הגדרות הנדסיות</span></button><IconBtn icon="settings" name="הגדרות" onClick={() => setUi({ dialog: 'settings' })} /><IconBtn icon="focus" name="מצב ממוקד" keys={keyFor('focus')} pressed={lay.focus} onClick={toggleFocus} /><button type="button" className="ibtn" title="קיצורים ועזרה" onClick={() => setUi({ dialog: 'help' })}>?</button><button type="button" className="ibtn slimbtn" aria-label={lay.slim ? 'סרגל מלא' : 'סרגל מצומצם'} title={lay.slim ? 'סרגל מלא' : 'סרגל מצומצם'} aria-pressed={lay.slim} onClick={() => setLayout({ slim: !lay.slim })}><i className="chev27" aria-hidden /></button></Box>
    <Menu21 show={showCtx} />
  </div>;
}
