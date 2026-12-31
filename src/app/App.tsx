import { Cube22, SliceBar22 } from './Cad22';
import { Overlay18 } from './Overlay18';
import shed15 from '../../examples/5x10.k27?raw';
import { Split19, Views19 } from './Atelier';
import { StatusBar } from './shell/StatusBar';
import { Welcome } from './Navigator';
import { OneStudio } from './panels/OneStudio';
import plateExample from '../../examples/geometry-core-plate.k27?raw';
import slotExample from '../../examples/geometry-core-slot.k27?raw';
import blindExample from '../../examples/fabrication-core-blind.k27?raw';
import { steps } from './steps';
import { useEffect, useRef, useState, useMemo, type CSSProperties } from 'react';
import { commands } from './commands';
import { ProjectTree } from './shell/ProjectTree';
import { ActionBar, Header, Mark } from './shell/Shell';
import { actionFor, comboOf, keyFor } from './shell/keys';
import { CTX_MAX, CTX_MIN, ctxOpen, setLayout, showCtx, toggleCtx, toggleQuad, treeOpen, useLayout } from './shell/layout';
import { SheetsPanel, SheetsStage } from './panels/Sheets';
import { CadIcon, Resizer } from './ui';
import * as A from './actions';
import { backups, download, forgetFile, openLinked, openProject, wasConverted, parseProject, restore, saveProject, EXT, type Backup } from './files';
import { AnalysisPanel } from './panels/AnalysisPanel';
import { CheckPanel } from './panels/CheckPanel';
import { BasisDialog } from './panels/BasisDialog';
import { applyTheme, savedTheme, Gallery, GenGrid, HelpDialog, SettingsDialog, SheetsDialog } from './panels/Dialogs';
import { EnvelopePanel } from './panels/EnvelopePanel';
import { ConnectionEditorHost } from './panels/ConnectionEditorHost';
import { JointPanel } from './panels/JointPanel';
import { ActionsDialog } from './panels/Actions';
import { AltStrip } from './panels/AltStrip';
import { LibraryView } from './panels/LibraryView';
import { PlateEditor } from './panels/PlateEditor';
import { MakePanel } from './panels/MakePanel';
import { ModelPanel, startDraw } from './panels/ModelPanel';
import { newProject } from '../model/defaults';
import { effectiveGrid } from '../model/grid';
import { ownerOf } from '../checks/centre';
import { activeChecks, get, goto, load, redo, saved, setUi, shownIssues, toast, undo, useStore, viewApi, type ViewKind } from './store';
import { Btn } from './ui/kit';
import { mtr } from './ui/text';
import { Viewport } from './view/Viewport';

const save = async (as = false) => { (document.activeElement as HTMLElement | null)?.blur(); try { const n = await saveProject(get().p, as); if (n) { saved(n); toast(`נשמר: ${n}`); } } catch (e) { toast(`השמירה נכשלה: ${(e as Error).message}`, true); } };
const guard = () => !get().dirty || !get().m.elems.length || window.confirm('יש שינויים שלא נשמרו לקובץ. להמשיך בלי לשמור?');
/** הפרויקט שהתוכנה הופעלה איתו. הכתובת מתנקה, כדי שרענון לא יחזיר גרסה ישנה על עבודה חדשה */
async function linked() {
  if (!location.protocol.startsWith('http')) return; const ping = () => void fetch('/api/alive', { cache: 'no-store' }).catch(() => {}); if (['127.0.0.1', 'localhost'].includes(location.hostname)) setInterval(ping, 30000);
  const id = new URLSearchParams(location.search).get('file'); if (!id) return; history.replaceState(null, '', location.pathname);
  try { const r = await openLinked(id); load(r.p, r.name); toast(`נפתח: ${r.name}`); } catch (e) { toast((e as Error).message, true); }
}
const open = async () => { if (!guard()) return; try { const r = await openProject(); if (r) { load(r.p, r.name); toast(wasConverted(r.p) ? `נפתח והומר לגרסה הנוכחית: ${r.name}. השמירה תבקש שם, כדי שהמקור יישאר` : `נפתח: ${r.name}`); } } catch (e) { toast((e as Error).message, true); } };
function tryDetail(data:string){
 if(!guard())return;
 try{const p=parseProject(data);forgetFile();load(p);goto(data===shed15?'model':'make')}
 catch(e){toast((e as Error).message,true)}
}
const fresh = () => { if (guard()) { forgetFile(); load({ ...newProject(), settings: { ...newProject().settings, plant: get().p.settings.plant } }); } };

const file = { save: (as?: boolean) => void save(as), open: () => void open(), fresh };

export function App() {
  const s = useStore((x) => x), { ui, p, m } = s, [ready, setReady] = useState(false), [phone, setPhone] = useState(matchMedia('(max-width: 760px)').matches), lay = useLayout(), [width, setWidth] = useState(innerWidth), tree = treeOpen(lay, width), ctx = ctxOpen(lay);
  useEffect(() => { const f = () => setWidth(innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => {
    applyTheme(savedTheme());
    void restore().then(({ p: r, broken }) => { if (r && (r.objects.length || r.elements.length)) { load(r); toast('הפרויקט האחרון שוחזר'); } else if (broken) toast('לא ניתן לקרוא את העותק האחרון. הוא נשמר ברשימת העותקים הקודמים.', true); return linked(); }).finally(() => setReady(true));
    const mq = matchMedia('(max-width: 760px)'), f = () => setPhone(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f);
  }, []);
  useEffect(() => { document.title = `${p.meta.name} | KAYAN STEEL ONE 26.0`; }, [p.meta.name]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if(get().ui.connectionEditor||document.querySelector('dialog[open]:not(.dlg)'))return;
      if (e.key === 'Escape' && !phone && get().ui.mode18 && !get().ui.dialog && !(e.target as HTMLElement).closest('input,select,textarea')) { setUi({ mode18: undefined }); return; }
      const el = e.target as HTMLElement, typing = !!el.closest('input,select,textarea'), u = get().ui, combo = comboOf(e), id = combo && actionFor(combo); if (!id) return;
      const run = (f: () => void) => { e.preventDefault(); f(); }, chord = e.ctrlKey || e.metaKey || e.altKey;
      // קובץ וחיפוש פועלים גם מתוך שדה ומתוך חלון
      if (id === 'save' && chord) return run(() => void save()); if (id === 'saveas' && chord) return run(() => void save(true)); if (id === 'open' && chord) return run(() => void open()); if (id === 'find' && chord && !phone) return run(() => setUi({ dialog: u.dialog === 'actions' ? null : 'actions' }));
      if (phone || typing) return; if (id === 'undo') return run(undo); if (id === 'redo') return run(redo); if (u.dialog) return;
      if (id === 'all') { if (u.ws === 'model') run(() => setUi({ sel: get().m.elems.map((x) => x.id), objId: null })); return; }
      if (id === 'delete') { if (u.ws === 'model') { if (u.sel.length) A.deleteElements(u.sel); else if (u.objId) A.deleteObj(u.objId); } return; }
      if (id === 'help') return setUi({ dialog: 'help' }); if (u.tool?.k === 'draw' && !chord) return;
      const c = commands(file).find((x) => x.id === id), why = c?.off?.(); if (!c) return; run(() => (why ? toast(why, true) : c.run()));
    };
    const leave = (e: BeforeUnloadEvent) => { if (get().dirty) e.preventDefault(); };
    const drop = async (e: DragEvent) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (!f || !guard()) return; try { const r = parseProject(await f.text()); forgetFile(); load(r, f.name); } catch (x) { toast((x as Error).message, true); } }, over = (e: DragEvent) => e.preventDefault();
    window.addEventListener('keydown', k); window.addEventListener('beforeunload', leave); window.addEventListener('drop', drop); window.addEventListener('dragover', over);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('beforeunload', leave); window.removeEventListener('drop', drop); window.removeEventListener('dragover', over); };
  }, [phone]);
  const empty = ready && !m.elems.length && !s.busy && !ui.tool && !p.objects.length && !p.elements.length, errs = shownIssues(s).filter((i) => i.severity === 'error' && ownerOf(i) !== 'build' && activeChecks(s).size > 0).length;
  const flow = useMemo(() => steps(s), [s.p, s.m, s.env, s.busy, s.failed, ui.ws]);
  // כלי המידול פועלים כשיש מודל על המסך. בלי מודל מוצגים כלי הציור הבסיסיים
  const canBrowse = ui.ws === 'model' && !!m.elems.length && !ui.lib, views = lay.quad && canBrowse && !lay.focus, was = useRef(views);
  useEffect(() => { if (was.current === views) return; was.current = views; const f = setTimeout(() => { if (!get().ui.jointId) viewApi.fit?.(); }, 90); return () => clearTimeout(f); }, [views]);
  useEffect(() => { if (ui.tool && ui.tool.k !== 'measure') showCtx(); }, [ui.tool]);
  useEffect(() => { if (ui.mode18 && (ui.tool || ui.ws !== 'model' || ui.view.k !== '3d' || ui.solo)) setUi({ mode18: undefined }); }, [ui.mode18, ui.tool, ui.ws, ui.view, ui.solo]);
  // חתך נע ו-4 מבטים אינם פועלים יחד. החתך נשמר במעבר בין סביבות
  useEffect(() => { if (ui.slice22 && (!m.elems.length || ui.tool || ui.mode18 || ui.view.k !== '3d')) setUi({ slice22: undefined }); }, [ui.slice22, m, ui.tool, ui.mode18, ui.view]);
  useEffect(() => { if (ui.slice22 && lay.quad) setLayout({ quad: false }); }, [!!ui.slice22]);
  useEffect(() => { if (views && get().ui.slice22) setUi({ slice22: undefined }); }, [views]);
  if (phone) return <Phone empty={empty} errs={errs} />;
  return <div className={canBrowse ? 'app cad17' : 'app'}>
    <Header errs={errs} flow={flow.state} /><ActionBar file={file} flow={flow.state} errs={errs} />
    <main className={`${tree ? 'has-tree' : ''} ${ctx ? 'has-ctx' : ''}`} style={{ '--w': `${lay.width}px` } as CSSProperties}>
      <ProjectTree open={tree} width={width} />
      <div className="board19" data-quad={views}><div className="stage"><Viewport readOnly={false} /><button type="button" className="fold" onClick={toggleCtx} aria-expanded={ctx} aria-label={ctx ? 'הסתרת החלונית' : 'הצגת החלונית'} title={ctx ? 'הסתרת החלונית' : 'הצגת החלונית'}><i className={ctx ? 'chev' : 'chev r'} /></button>
        {ui.ws === 'joints' && ui.return23 && m.elems.some((e) => e.id === ui.return23) && <button type="button" className="back23" onClick={() => { const id = ui.return23!; goto('model'); setUi({ sel: [id], objId: null, inspect23: 'links' }); }}>חזרה לאלמנט ↩</button>}
        <ViewBar />
        {canBrowse && <button type="button" className="quad19" aria-pressed={views} title={keyFor('quad')} onClick={toggleQuad}><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><rect x="2" y="2" width="16" height="16" rx="2" /><path d="M2 12h16M7 12v6m6-6v6" /></svg>{views ? 'מבט יחיד' : '4 מבטים'}</button>}
        {canBrowse && ui.roles18 && !ui.mode18 && !ui.tool && <div className="key18"><span>עמודים</span><span>קורות</span><span>פטות</span><span>אחר</span></div>}
        {canBrowse && <Overlay18 key={ui.mode18 || 'default'} />}{canBrowse ? <><Cube22 /><SliceBar22 /></> : <Tools />}
        {canBrowse && !!m.parts.length && !!ui.sel.length && !ui.mode18 && !ui.tool && <button type="button" className="oneLaunch" disabled={s.busy || !!s.failed} onClick={() => setUi({ dialog: 'one' })}>פירוט הבחירה　↖</button>}
        {ui.build !== 'move' && <PlateEditor />}{ui.jointId && !ui.partId && !ui.lib && !ui.build && <AltStrip id={ui.jointId} />}
        <Stale />
        {ui.solo && <div className="banner">מוצגים רק {ui.solo.length} אלמנטים<Btn small onClick={() => setUi({ solo: null })}>הצגת הכול</Btn></div>}
        {empty && <div className="start"><div><Welcome open={() => void open()} /><GenGrid /><div className="tryDetail"><span>פתיחת דוגמה</span><button type="button" className="shed15" onClick={() => tryDetail(shed15)}>סככה 5×10</button><button type="button" onClick={() => tryDetail(plateExample)}>פלטה עם פתחים</button><button type="button" onClick={() => tryDetail(slotExample)}>חריץ בפרופיל</button><button type="button" onClick={() => tryDetail(blindExample)}>כיס עיוור</button></div><Backups /></div></div>}
        {ui.ws === 'sheets' && !empty && <SheetsStage />}
      </div>
      {views && <div className="sub19"><Split19 /><Views19 /></div>}
      </div>
      {ctx && <div className="side"><Resizer label="רוחב החלונית" value={lay.width} min={CTX_MIN} max={CTX_MAX} onChange={(w) => setLayout({ width: w })} onReset={() => setLayout({ width: CTX_MIN })} />{(ui.ws === 'analysis' || ui.ws === 'check') && <p className="pre"><CadIcon name="review" size={15} />טרום-תכן – לאשר מול מהנדס</p>}<aside className="panel" aria-label="הגדרות">{ui.ws === 'model' ? <ModelPanel /> : ui.ws === 'joints' ? <JointPanel /> : ui.ws === 'analysis' ? <AnalysisPanel /> : ui.ws === 'envelope' ? <EnvelopePanel /> : ui.ws === 'check' ? <CheckPanel /> : ui.ws === 'sheets' ? <SheetsPanel /> : <MakePanel />}</aside>{!empty && flow.next && <div className="next" role="status"><small>הצעד הבא</small><p>{flow.next.text}</p>{flow.next.label && <Btn small kind="main" onClick={flow.next.go}>{flow.next.label}</Btn>}</div>}</div>}
      {ui.ws === 'joints' && ui.lib && <LibraryView v={ui.lib} />}
    </main>
    <StatusBar file={file} canBrowse={canBrowse} />
    {ui.dialog === 'gallery' && <Gallery />}{ui.dialog === 'settings' && <SettingsDialog />}{ui.dialog === 'basis' && <BasisDialog />}{ui.dialog === 'sheets' && <SheetsDialog />}{ui.dialog === 'help' && <HelpDialog />}{ui.dialog === 'actions' && <ActionsDialog file={file} />}
    {ui.dialog === 'one' && !s.busy && !s.failed && <OneStudio close={() => setUi({ dialog: null })} />}
    <ConnectionEditorHost />
    <Toast />
  </div>;
}
/** מצב קבוע, לא הודעה שנעלמת: התצוגה אינה של הקלט הנוכחי */
function Stale() {
  const failed = useStore((s) => s.failed), canUndo = useStore((s) => s.canUndo); if (!failed) return null;
  return <div className="stale" role="alert"><div><b>המודל המוצג אינו מעודכן</b><p>החישוב לא הושלם: {failed}. הנתונים לא נמחקו, ואי אפשר להפיק קבצים עד שהחישוב יושלם.</p></div>{canUndo && <Btn small onClick={undo}>ביטול הפעולה האחרונה</Btn>}</div>;
}
function Backups() {
  const [l, setL] = useState<Backup[]>([]); useEffect(() => { void backups().then(setL); }, []); if (!l.length) return null;
  const take = (b: Backup) => { try { const r = parseProject(b.json); forgetFile(); load(r); toast(`נפתח עותק של ${b.name}`); } catch { download(`${b.name}${EXT}`, b.json); toast('העותק אינו נקרא. הוא ירד כקובץ לבדיקה.', true); } };
  return <div className="copies"><h2>עותקים קודמים במחשב הזה</h2><ul>{l.map((b) => <li key={b.id}><button type="button" className="lnk" onClick={() => take(b)}>{b.name}</button><small>{new Date(b.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</small></li>)}</ul></div>;
}
function Toast() { const t = useStore((s) => s.ui.toast); return <div className={`toast ${t ? 'on' : ''} ${t?.bad ? 'bad' : ''}`} role="status" aria-live="polite">{t?.text}{t?.undo && <button type="button" onClick={() => { undo(); setUi({ toast: null }); }}>ביטול</button>}</div>; }

function ViewBar() {
  const ui = useStore((s) => s.ui), p = useStore((s) => s.p), g = effectiveGrid(p), v = ui.view, key = v.k === '3d' ? '3d' : v.k === 'plan' ? `p${v.z}` : `${v.k}${v.at}`, set = (k: string) => { const n = Number(k.slice(1)), w: ViewKind = k === '3d' ? { k: '3d' } : k[0] === 'p' ? { k: 'plan', z: n } : { k: k[0] as 'x' | 'y', at: n }; setUi({ view: w, ...(w.k === 'plan' ? { level: w.z } : {}) }); };
  if (ui.jointId) return <div className="bar view"><button type="button" onClick={() => viewApi.joint?.('iso')}>איזומטרי</button><button type="button" onClick={() => viewApi.joint?.('front')}>חזית</button><button type="button" onClick={() => viewApi.joint?.('end')}>לאורך האלמנט</button><button type="button" onClick={() => viewApi.joint?.('top')}>מלמעלה</button><i /><button type="button" aria-pressed={ui.dims} onClick={() => setUi({ dims: !ui.dims, pins: false, dim: null, linking: false, offer: null })}>מידות</button><button type="button" aria-pressed={ui.pins} onClick={() => setUi({ pins: !ui.pins, dims: false, dim: null, linking: false, offer: null })}>מספרי חלקים</button><button type="button" aria-pressed={ui.xray} onClick={() => setUi({ xray: !ui.xray })}>אלמנטים שקופים</button></div>; const show = (k: keyof typeof ui.show, l: string) => <button type="button" aria-pressed={ui.show[k]} onClick={() => setUi({ show: { ...ui.show, [k]: !ui.show[k] } })}>{l}</button>;
  return <div className="bar view"><select aria-label="מבט" value={key} onChange={(e) => set(e.target.value)}><option value="3d">תלת-ממד</option><optgroup label="תוכניות">{[0, ...g.levels.map((l) => l.z).filter((z) => z > 0)].map((z) => <option key={z} value={`p${z}`}>מפלס {mtr(z)}</option>)}</optgroup><optgroup label="חתכים בצירים">{g.y.map((a) => <option key={`y${a.label}`} value={`y${a.pos}`}>ציר {a.label}</option>)}{g.x.map((a) => <option key={`x${a.label}`} value={`x${a.pos}`}>ציר {a.label}</option>)}</optgroup></select>
    {!(ui.ws==='model'&&get().m.elems.length)&&<>{v.k === '3d' && <><button type="button" onClick={() => viewApi.look?.('iso')}>איזומטרי</button><button type="button" onClick={() => viewApi.look?.('front')}>חזית</button><button type="button" onClick={() => viewApi.look?.('side')}>צד</button><button type="button" onClick={() => viewApi.look?.('top')}>על</button></>}<button type="button" onClick={() => viewApi.fit?.()} title="F">התאמה למסך</button><i />{show('clad', 'חיפוי')}{show('plates', 'פלטות')}{show('bolts', 'ברגים')}{show('grid', 'צירים')}{show('axisDims','מידות צירים')}</>}</div>;
}
function Tools() {
  const ui = useStore((s) => s.ui); if (ui.ws !== 'model') return null; const t = ui.tool, role = t?.k === 'draw' ? t.role : '';
  const T = ({ on, l, k, d, f }: { on: boolean; l: string; k: string; d: string; f: () => void }) => <button type="button" aria-pressed={on} title={`${l}${k ? ` (${k})` : ''}`} onClick={f}><svg viewBox="0 0 24 24" aria-hidden><path d={d} /></svg><span>{l}</span></button>;
  return <div className="bar tools" role="toolbar" aria-label="כלים"><T on={!t} l="בחירה" k="Esc" d="M5 3L19 12L12.5 13.5L9.5 20Z" f={() => setUi({ tool: null })} /><T on={role === 'column'} l="עמוד" k="C" d="M8 3H16M8 21H16M12 3V21" f={() => startDraw('column')} /><T on={role === 'beam'} l="קורה" k="B" d="M3 8V16M21 8V16M3 12H21" f={() => startDraw('beam')} /><T on={role === 'brace'} l="אלכסון" k="D" d="M4 20L20 4M4 20H9M20 4V9" f={() => startDraw('brace')} /><T on={t?.k === 'measure'} l="מדידה" k="M" d="M3 15L15 3L21 9L9 21ZM7 11L10 14M11 7L14 10" f={() => setUi({ tool: { k: 'measure' } })} /></div>;
}
/** טלפון: צפייה בלבד */
function Phone({ empty, errs }: { empty: boolean; errs: number }) {
  const s = useStore((x) => x), { p, m, ui } = s;
  return <div className="app phone"><header className="top"><div className="brand"><Mark /><b>{p.meta.name}</b></div><Btn small onClick={open}>פתיחה</Btn></header><div className="stage"><Viewport readOnly /><Stale />{empty && <div className="start"><div><h1>צפייה בפרויקט</h1><p>בטלפון אפשר לפתוח קובץ, להסתובב במודל ולראות שרטוטים. עריכה נעשית במחשב.</p><Btn kind="main" onClick={open}>פתיחת קובץ פרויקט</Btn></div></div>}</div>
    {!empty && <footer className="pf"><span>{m.elems.length} אלמנטים{errs ? `, ${errs} בעיות` : ''}</span><Btn small on={ui.show.clad} onClick={() => setUi({ show: { ...ui.show, clad: !ui.show.clad } })}>חיפוי</Btn><Btn small onClick={() => viewApi.look?.('iso')}>מבט מלא</Btn><Btn small kind="main" onClick={() => setUi({ dialog: 'sheets' })}>שרטוטים</Btn></footer>}
    {ui.dialog === 'sheets' && <SheetsDialog />}<Toast /></div>;
}
