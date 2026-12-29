import { steps } from './steps';
import { useEffect, useState, useMemo } from 'react';
import { exportName } from './name';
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
import { activeChecks, commit, get, goto, load, redo, saved, setUi, shownIssues, toast, undo, useStore, viewApi, type ViewKind, type Workspace } from './store';
import { Btn } from './ui/kit';
import { mtr } from './ui/text';
import { Viewport } from './view/Viewport';

const TABS: [Workspace, string][] = [['model', 'מודל'], ['envelope', 'מעטפת'], ['analysis', 'אנליזה'], ['joints', 'מחברים'], ['check', 'בדיקה'], ['make', 'ייצור']];
const save = async (as = false) => { (document.activeElement as HTMLElement | null)?.blur(); try { const n = await saveProject(get().p, as); if (n) { saved(n); toast(`נשמר: ${n}`); } } catch (e) { toast(`השמירה נכשלה: ${(e as Error).message}`, true); } };
const guard = () => !get().dirty || !get().m.elems.length || window.confirm('יש שינויים שלא נשמרו לקובץ. להמשיך בלי לשמור?');
/** הפרויקט שהתוכנה הופעלה איתו. הכתובת מתנקה, כדי שרענון לא יחזיר גרסה ישנה על עבודה חדשה */
async function linked() {
  if (!location.protocol.startsWith('http')) return; const ping = () => void fetch('/api/alive', { cache: 'no-store' }).catch(() => {}); if (['127.0.0.1', 'localhost'].includes(location.hostname)) setInterval(ping, 30000);
  const id = new URLSearchParams(location.search).get('file'); if (!id) return; history.replaceState(null, '', location.pathname);
  try { const r = await openLinked(id); load(r.p, r.name); toast(`נפתח: ${r.name}`); } catch (e) { toast((e as Error).message, true); }
}
const open = async () => { if (!guard()) return; try { const r = await openProject(); if (r) { load(r.p, r.name); toast(wasConverted(r.p) ? `נפתח והומר לגרסה הנוכחית: ${r.name}. השמירה תבקש שם, כדי שהמקור יישאר` : `נפתח: ${r.name}`); } } catch (e) { toast((e as Error).message, true); } };
const fresh = () => { if (guard()) { forgetFile(); load({ ...newProject(), settings: { ...newProject().settings, plant: get().p.settings.plant } }); } };

export function App() {
  const s = useStore((x) => x), { ui, p, m } = s, [ready, setReady] = useState(false), [phone, setPhone] = useState(matchMedia('(max-width: 760px)').matches), [panel, setPanel] = useState(true);
  useEffect(() => {
    applyTheme(savedTheme());
    void restore().then(({ p: r, broken }) => { if (r && (r.objects.length || r.elements.length)) { load(r); toast('הפרויקט האחרון שוחזר'); } else if (broken) toast('לא ניתן לקרוא את העותק האחרון. הוא נשמר ברשימת העותקים הקודמים.', true); return linked(); }).finally(() => setReady(true));
    const mq = matchMedia('(max-width: 760px)'), f = () => setPhone(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f);
  }, []);
  useEffect(() => { document.title = `${p.meta.name} | KAYAN Development Studio 13.0.0`; }, [p.meta.name]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if(get().ui.connectionEditor)return;
      const el = e.target as HTMLElement, typing = !!el.closest('input,select,textarea'), c = e.ctrlKey || e.metaKey, u = get().ui;
      if (c && e.code === 'KeyS') { e.preventDefault(); void save(e.shiftKey); return; } if (c && e.code === 'KeyK' && !phone) { e.preventDefault(); setUi({ dialog: get().ui.dialog === 'actions' ? null : 'actions' }); return; } if (c && e.code === 'KeyO') { e.preventDefault(); void open(); return; }
      if (phone) return;
      if (c && e.code === 'KeyZ' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; } if (c && e.code === 'KeyY' && !typing) { e.preventDefault(); redo(); return; }
      if (c && e.code === 'KeyA' && !typing && u.ws === 'model' && !u.dialog) { e.preventDefault(); setUi({ sel: get().m.elems.map((x) => x.id), objId: null }); return; }
      if (typing || u.dialog || c || e.altKey) return;
      if (e.key === 'Delete' && u.ws === 'model') { if (u.sel.length) A.deleteElements(u.sel); else if (u.objId) A.deleteObj(u.objId); } else if (e.key === '?') setUi({ dialog: 'help' });
      else if (!u.tool || u.tool.k !== 'draw') { if (e.code === 'KeyC') startDraw('column'); else if (e.code === 'KeyB') startDraw('beam'); else if (e.code === 'KeyD') startDraw('brace'); else if (e.code === 'KeyM') setUi({ tool: { k: 'measure' } }); else if (e.code === 'KeyF') viewApi.fit?.(); }
    };
    const leave = (e: BeforeUnloadEvent) => { if (get().dirty) e.preventDefault(); };
    const drop = async (e: DragEvent) => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (!f || !guard()) return; try { const r = parseProject(await f.text()); forgetFile(); load(r, f.name); } catch (x) { toast((x as Error).message, true); } }, over = (e: DragEvent) => e.preventDefault();
    window.addEventListener('keydown', k); window.addEventListener('beforeunload', leave); window.addEventListener('drop', drop); window.addEventListener('dragover', over);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('beforeunload', leave); window.removeEventListener('drop', drop); window.removeEventListener('dragover', over); };
  }, [phone]);
  const empty = ready && !m.elems.length && !s.busy && !ui.tool && !p.objects.length && !p.elements.length, errs = shownIssues(s).filter((i) => i.severity === 'error' && ownerOf(i) !== 'build' && activeChecks(s).size > 0).length;
  const flow = useMemo(() => steps(s), [s.p, s.m, s.env, s.busy, s.failed, ui.ws]);
  if (phone) return <Phone empty={empty} errs={errs} />;
  return <div className="app">
    <header className="top">
      <div className="brand"><Mark /><input aria-label="שם הפרויקט" key={p.id + p.meta.name} defaultValue={p.meta.name} onBlur={(e) => { const name = exportName(e.target.value); if (name !== p.meta.name) commit((q) => ({ ...q, meta: { ...q.meta, name } })); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} /><small title={s.fileName ?? ''}>{s.dirty ? 'לא נשמר לקובץ' : s.fileName ? 'נשמר' : ''}</small></div>
      <nav aria-label="שלבי עבודה">{TABS.map(([k, l]) => <button type="button" key={k} aria-current={ui.ws === k ? 'page' : undefined} onClick={() => goto(k)}>{l}{k === 'check' && errs > 0 ? <b className="badge">{errs}</b> : flow.state[k] === 'done' ? <i className="st done" role="img" aria-label="הושלם" /> : flow.state[k] === 'bad' ? <i className="st bad" role="img" aria-label="דורש טיפול" /> : null}</button>)}</nav>
      <div className="acts"><button type="button" className="ask" onClick={() => setUi({ dialog: 'actions' })}><svg viewBox="0 0 20 20" aria-hidden><path d="M9 3.500a5.500 5.500 0 1 0 .1 0M13 13L17.500 17.500" /></svg><span>כל הפעולות</span><kbd dir="ltr">Ctrl+K</kbd></button><Btn kind="ghost" onClick={undo} disabled={!s.canUndo} title="ביטול (Ctrl+Z)"><svg className="ic" viewBox="0 0 20 20" aria-hidden><path d="M7 4L3.500 7.500L7 11M3.500 7.500H11.500a4.500 4.500 0 0 1 0 9H8" /></svg><span className="vh">ביטול</span></Btn><Btn kind="ghost" onClick={redo} disabled={!s.canRedo} title="חזרה (Ctrl+Y)"><svg className="ic" viewBox="0 0 20 20" aria-hidden><path d="M13 4L16.500 7.500L13 11M16.500 7.500H8.500a4.500 4.500 0 0 0 0 9H12" /></svg><span className="vh">חזרה</span></Btn><i /><Btn kind="ghost" onClick={fresh}>חדש</Btn><Btn kind="ghost" onClick={open} title="Ctrl+O">פתיחה</Btn><Btn onClick={() => save()} title="Ctrl+S">שמירה</Btn><i /><Btn kind="ghost" onClick={() => setUi({ dialog: 'basis' })} title="תקנים, עומסים, מקדמים וגבולות">הגדרות הנדסיות</Btn><Btn kind="ghost" onClick={() => setUi({ dialog: 'settings' })}>הגדרות</Btn><Btn kind="ghost" onClick={() => setUi({ dialog: 'help' })} title="קיצורים ועזרה">?</Btn></div>
    </header>
    <main className={panel ? '' : 'wide'}>
      {panel && <div className="side"><aside className="panel" aria-label="הגדרות">{ui.ws === 'model' ? <ModelPanel /> : ui.ws === 'joints' ? <JointPanel /> : ui.ws === 'analysis' ? <AnalysisPanel /> : ui.ws === 'envelope' ? <EnvelopePanel /> : ui.ws === 'check' ? <CheckPanel /> : <MakePanel />}</aside>{!empty && flow.next && <div className="next" role="status"><small>הצעד הבא</small><p>{flow.next.text}</p>{flow.next.label && <Btn small kind="main" onClick={flow.next.go}>{flow.next.label}</Btn>}</div>}</div>}
      <div className="stage"><Viewport readOnly={false} /><button type="button" className="fold" onClick={() => setPanel(!panel)} aria-label={panel ? 'הסתרת החלונית' : 'הצגת החלונית'} title={panel ? 'הסתרת החלונית' : 'הצגת החלונית'}><i className={panel ? 'chev r' : 'chev'} /></button>
        <ViewBar /><Tools />{ui.build !== 'move' && <PlateEditor />}{ui.jointId && !ui.partId && !ui.lib && !ui.build && <AltStrip id={ui.jointId} />}
        <Stale />
        {ui.solo && <div className="banner">מוצגים רק {ui.solo.length} אלמנטים<Btn small onClick={() => setUi({ solo: null })}>הצגת הכול</Btn></div>}
        {empty && <div className="start"><div><h1>מה בונים?</h1><p>בוחרים מבנה ומשנים מידות, או מציירים חופשי. המחברים, השרטוטים וקובצי החיתוך נוצרים מהמודל.</p><GenGrid /><p className="alt"><button type="button" className="lnk" onClick={open}>פתיחת פרויקט קיים</button></p><Backups /></div></div>}
      </div>
      {ui.ws === 'joints' && ui.lib && <LibraryView v={ui.lib} />}
    </main>
    {ui.dialog === 'gallery' && <Gallery />}{ui.dialog === 'settings' && <SettingsDialog />}{ui.dialog === 'basis' && <BasisDialog />}{ui.dialog === 'sheets' && <SheetsDialog />}{ui.dialog === 'help' && <HelpDialog />}{ui.dialog === 'actions' && <ActionsDialog file={{ save: (as) => void save(as), open: () => void open(), fresh }} />}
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
const Mark = () => <svg className="mark" viewBox="0 0 32 32" aria-hidden><path d="M4 5H28V10H19V22H28V27H4V22H13V10H4Z" /></svg>;

function ViewBar() {
  const ui = useStore((s) => s.ui), p = useStore((s) => s.p), g = effectiveGrid(p), v = ui.view, key = v.k === '3d' ? '3d' : v.k === 'plan' ? `p${v.z}` : `${v.k}${v.at}`, set = (k: string) => { const n = Number(k.slice(1)), w: ViewKind = k === '3d' ? { k: '3d' } : k[0] === 'p' ? { k: 'plan', z: n } : { k: k[0] as 'x' | 'y', at: n }; setUi({ view: w, ...(w.k === 'plan' ? { level: w.z } : {}) }); };
  if (ui.jointId) return <div className="bar view"><button type="button" onClick={() => viewApi.joint?.('iso')}>איזומטרי</button><button type="button" onClick={() => viewApi.joint?.('front')}>חזית</button><button type="button" onClick={() => viewApi.joint?.('end')}>לאורך האלמנט</button><button type="button" onClick={() => viewApi.joint?.('top')}>מלמעלה</button><i /><button type="button" aria-pressed={ui.dims} onClick={() => setUi({ dims: !ui.dims, pins: false, dim: null, linking: false, offer: null })}>מידות</button><button type="button" aria-pressed={ui.pins} onClick={() => setUi({ pins: !ui.pins, dims: false, dim: null, linking: false, offer: null })}>מספרי חלקים</button><button type="button" aria-pressed={ui.xray} onClick={() => setUi({ xray: !ui.xray })}>אלמנטים שקופים</button></div>; const show = (k: keyof typeof ui.show, l: string) => <button type="button" aria-pressed={ui.show[k]} onClick={() => setUi({ show: { ...ui.show, [k]: !ui.show[k] } })}>{l}</button>;
  return <div className="bar view"><select aria-label="מבט" value={key} onChange={(e) => set(e.target.value)}><option value="3d">תלת-ממד</option><optgroup label="תוכניות">{[0, ...g.levels.map((l) => l.z).filter((z) => z > 0)].map((z) => <option key={z} value={`p${z}`}>מפלס {mtr(z)}</option>)}</optgroup><optgroup label="חתכים בצירים">{g.y.map((a) => <option key={`y${a.label}`} value={`y${a.pos}`}>ציר {a.label}</option>)}{g.x.map((a) => <option key={`x${a.label}`} value={`x${a.pos}`}>ציר {a.label}</option>)}</optgroup></select>
    {v.k === '3d' && <><button type="button" onClick={() => viewApi.look?.('iso')}>איזומטרי</button><button type="button" onClick={() => viewApi.look?.('front')}>חזית</button><button type="button" onClick={() => viewApi.look?.('side')}>צד</button><button type="button" onClick={() => viewApi.look?.('top')}>על</button></>}<button type="button" onClick={() => viewApi.fit?.()} title="F">התאמה למסך</button><i />{show('clad', 'חיפוי')}{show('plates', 'פלטות')}{show('bolts', 'ברגים')}{show('grid', 'צירים')}{show('axisDims','מידות צירים')}</div>;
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
