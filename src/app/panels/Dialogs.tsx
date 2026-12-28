import { useEffect, useMemo, useRef, useState } from 'react';
import { sheetToDxf } from '../../drawing/dxf';
import { deliver } from '../deliver';
import { KIND_NAME, setPdf, sheetSet, type SheetKind } from '../../drawing/set';
import { sheetToSvg } from '../../drawing/svg';
import type { Settings } from '../../model/types';
import { buildStructure, defaultParams, GENERATORS } from '../../structures';
import * as A from '../actions';
import { readLogo } from '../files';
import { commit, fabrication, setUi, shownInput, toast, useStore, useWhy } from '../store';
import { Btn, Field, Modal, Num, Section, Select, Text } from '../ui/kit';
import { parseSpans, showSpans } from '../ui/text';
import { startDraw } from './ModelPanel';

const close = () => setUi({ dialog: null, focus: null });

// ───────── בחירת מבנה ─────────
const icons = new Map<string, string[]>();
/** איור המבנה נוצר מאותו מודל שייכנס לפרויקט */
export function GenIcon({ gen }: { gen: string }) {
  const g = GENERATORS.find((x) => x.key === gen)!;
  if (!icons.has(gen)) {
    const el = buildStructure({ id: 'i', gen, name: '', origin: { x: 0, y: 0, z: 0 }, rot: 0, params: defaultParams(g) }).elems, pr = (q: { x: number; y: number; z: number }) => [q.x * 0.87 - q.y * 0.62, -q.z * 1.05 - q.x * 0.24 - q.y * 0.34], l = el.map((e) => ({ r: e.role, a: pr(e.a), b: pr(e.b) })), xs = l.flatMap((e) => [e.a[0]!, e.b[0]!]), ys = l.flatMap((e) => [e.a[1]!, e.b[1]!]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = Math.min(150 / (Math.max(...xs) - x0 || 1), 86 / (Math.max(...ys) - y0 || 1)), dx = (160 - k * (Math.max(...xs) - x0)) / 2, dy = 92 - k * (Math.max(...ys) - y0);
    const d = (f: (r: string) => boolean) => l.filter((e) => f(e.r)).map((e) => `M${(dx + (e.a[0]! - x0) * k).toFixed(1)} ${(dy + (e.a[1]! - y0) * k).toFixed(1)}L${(dx + (e.b[0]! - x0) * k).toFixed(1)} ${(dy + (e.b[1]! - y0) * k).toFixed(1)}`).join(''), thin = (r: string) => ['purlin', 'girt', 'brace', 'web', 'tread', 'rail', 'post'].includes(r); icons.set(gen, [d(thin), d((r) => !thin(r))]);
  }
  const [t, m] = icons.get(gen)!; return <svg viewBox="0 0 160 96" aria-hidden><path className="thin" d={t} /><path d={m} /></svg>;
}
export function Gallery() { return <Modal wide title="הוספת מבנה" onClose={close}><GenGrid /></Modal>; }
export const GenGrid = () => <div className="gens">{GENERATORS.map((g) => <button type="button" key={g.key} onClick={() => A.addStructure(g.key)}><GenIcon gen={g.key} /><b>{g.name}</b><small>{g.desc}</small></button>)}<button type="button" className="free" onClick={() => { setUi({ dialog: null }); startDraw('column'); }}><svg viewBox="0 0 160 96" aria-hidden><path className="thin" d="M20 84H140M20 60H140M50 92V30M110 92V30" /><path d="M50 84V26H110" /><circle cx="110" cy="26" r="5" /></svg><b>ציור חופשי</b><small>עמודים, קורות ואלכסונים בכל צורה, על צירים שקובעים</small></button></div>;

// ───────── הגדרות ─────────
export function SettingsDialog() {
  const p = useStore((s) => s.p), s = p.settings, set = (x: Partial<Settings>, key = '') => commit((q) => ({ ...q, settings: { ...q.settings, ...x } }), key), meta = (k: keyof typeof p.meta) => (v: string) => commit((q) => ({ ...q, meta: { ...q.meta, [k]: v } })), [stock, setStock] = useState<string | null>(null), [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'auto');
  return <Modal wide title="הגדרות" onClose={close}><div className="cols">
    <div><Section title="פרויקט"><Text label="שם" value={p.meta.name} onChange={meta('name')} /><Text label="מספר" value={p.meta.number} onChange={meta('number')} /><Text label="לקוח" value={p.meta.client} onChange={meta('client')} /><Text label="כתובת" value={p.meta.address} onChange={meta('address')} /></Section>
      <Section title="המפעל, כפי שיופיע בשרטוטים"><Text label="שם המפעל" value={s.plant.name} onChange={(name) => set({ plant: { ...s.plant, name } })} /><Text label="פרטים" value={s.plant.details} placeholder="טלפון, כתובת" onChange={(details) => set({ plant: { ...s.plant, details } })} /><Field label="לוגו"><div className="logo">{s.plant.logo && <img src={s.plant.logo} alt="לוגו המפעל" />}<Btn small onClick={async () => { try { const l = await readLogo(); if (l) set({ plant: { ...s.plant, logo: l } }); } catch (e) { toast((e as Error).message, true); } }}>{s.plant.logo ? 'החלפה' : 'בחירת תמונה'}</Btn>{s.plant.logo && <Btn small kind="ghost" onClick={() => { const { logo: _, ...r } = s.plant; set({ plant: r }); }}>הסרה</Btn>}</div></Field><Text label="שרטט" value={p.meta.drawnBy} onChange={meta('drawnBy')} /><Text label="בדק" value={s.checkedBy} onChange={(checkedBy) => set({ checkedBy })} /><Text label="מתכנן מאשר" value={s.approvedBy} onChange={(approvedBy) => set({ approvedBy })} /></Section></div>
    <div><Section title="גימור"><Text label="גימור" value={s.finish} onChange={(finish) => set({ finish })} /></Section>
      <Section title="חומר גלם"><Field label="אורכי מוטות"><span className="num wide"><input dir="ltr" aria-label="אורכי מוטות" value={stock ?? showSpans(s.stockLengths)} onChange={(e) => setStock(e.target.value)} onBlur={() => { const a = stock === null ? null : parseSpans(stock); if (a) A.setStock([...new Set(a)].sort((x, y) => x - y)); setStock(null); }} /><em>מ׳</em></span></Field><Num label="עובי מסור" min={0} max={10} step={0.5} value={s.kerf} onChange={(v) => v !== undefined && set({ kerf: v }, 'kerf')} /><Num label="אורך לוח פלדה" min={500} max={12000} step={500} value={s.sheetW} onChange={(v) => v && set({ sheetW: v }, 'sw')} /><Num label="רוחב לוח פלדה" min={300} max={3000} step={250} value={s.sheetH} onChange={(v) => v && set({ sheetH: v }, 'sh')} /><Num label="שוליים ומרווח" min={0} max={50} value={s.nestMargin} onChange={(v) => v !== undefined && set({ nestMargin: v }, 'nm')} /></Section>
      <Section title="תצוגה"><Select label="גיליון הרכבה" value={s.paper} options={[{ v: 'A3', label: 'A3' }, { v: 'A4', label: 'A4' }]} onChange={(paper) => set({ paper })} /><Select label="ערכת צבעים" value={theme} options={[{ v: 'auto', label: 'לפי המחשב' }, { v: 'light', label: 'בהירה' }, { v: 'dark', label: 'כהה' }]} onChange={(v) => { setTheme(v); applyTheme(v); }} /></Section></div>
  </div></Modal>;
}
/** ברירת המחדל היא רקע לבן. מפתח חדש: הקודם נשמר בכל הפעלה גם בלי שמישהו בחר */
const THEME = 'k27-look';
export const savedTheme = (): string => { try { const t = localStorage.getItem(THEME); return t && ['auto', 'light', 'dark'].includes(t) ? t : 'light'; } catch { return 'light'; } };
export function applyTheme(v: string) { if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v; try { localStorage.setItem(THEME, v); } catch { /* אין אחסון */ } window.dispatchEvent(new Event('themechange')); }

// ───────── שרטוטים ─────────
export function SheetsDialog() {
  const p = useStore(shownInput), m = useStore((s) => s.m), ui = useStore((s) => s.ui), calcBusy = useStore((s) => s.busy), why = useWhy('draft'), draft = useWhy('production'), refs = useMemo(() => sheetSet(p, m, fabrication()), [p, m]), i = Math.max(0, refs.findIndex((r) => (ui.sheetId ? r.id === ui.sheetId : r.kind === ui.focus?.slice(7)))), r = refs[i], [q, setQ] = useState(''), [busy, setBusy] = useState(false), [z, setZ] = useState({ k: 1, x: 0, y: 0 }), drag = useRef<number[] | null>(null), pane = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => { try { return r ? sheetToSvg(r.make()) : ''; } catch (e) { return `<p>השרטוט לא נוצר: ${(e as Error).message}</p>`; } }, [r]);
  const go = (d: number) => { const n = refs[(i + d + refs.length) % refs.length]; if (n) { setUi({ sheetId: n.id }); setZ({ k: 1, x: 0, y: 0 }); } };
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; if (e.key === 'ArrowLeft' || e.key === 'PageDown') go(1); else if (e.key === 'ArrowRight' || e.key === 'PageUp') go(-1); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  useEffect(() => { document.querySelector('.sheets [aria-current=true]')?.scrollIntoView({ block: 'nearest' }); }, [r]);
  useEffect(() => { const el = pane.current; if (!el) return; const w = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(), mx = e.clientX - b.left - b.width / 2, my = e.clientY - b.top - b.height / 2; setZ((s) => { const k = Math.min(12, Math.max(1, s.k * Math.exp(-e.deltaY * 0.0016))), f = k / s.k; return k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: mx - (mx - s.x) * f, y: my - (my - s.y) * f }; }); }; el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w); }, []);
  const pdf = async (all: boolean) => { if (!r) return; setBusy(true); await new Promise((f) => setTimeout(f, 30)); try { const l = all ? refs.filter((x) => x.kind === r.kind) : [r]; await deliver('best', () => (all ? `${p.meta.name} - ${KIND_NAME[r.kind]}.pdf` : `${r.number}.pdf`), 'application/pdf', (rel) => setPdf(rel, l)); } catch (e) { toast(`הקובץ לא הופק: ${(e as Error).message}`, true); } setBusy(false); };
  const dxf = () => { if (r) void deliver('best', () => `${r.number}.dxf`, 'application/dxf', (rel) => sheetToDxf(rel, r.make())).catch((e: Error) => toast(`הקובץ לא הופק: ${e.message}`, true)); }, shut = !!why || calcBusy;
  const show = refs.filter((x) => !q || `${x.number} ${x.title} ${x.sub}`.toLowerCase().includes(q.toLowerCase()));
  return <Modal wide title="שרטוטים" onClose={close}><div className="sheets">
    <nav><input className="txt" placeholder="חיפוש סימון או פרופיל" aria-label="חיפוש שרטוט" value={q} onChange={(e) => setQ(e.target.value)} />{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => { const l = show.filter((x) => x.kind === k); return l.length ? <div key={k}><h4>{KIND_NAME[k]} ({l.length})</h4>{l.map((x) => <button type="button" key={x.id} aria-current={x === r} onClick={() => { setUi({ sheetId: x.id }); setZ({ k: 1, x: 0, y: 0 }); }}><b>{x.kind === 'erection' || x.kind === 'joint' ? x.title : x.number}</b><small>{x.sub}</small></button>)}</div> : null; })}</nav>
    <div className="sheet-m"><div className="sheet-t"><Btn small onClick={() => go(-1)} title="הקודם">הקודם</Btn><Btn small onClick={() => go(1)} title="הבא">הבא</Btn><span>{r ? `${i + 1} מתוך ${refs.length}` : ''}</span><i /><Btn small kind="ghost" onClick={() => setZ({ k: 1, x: 0, y: 0 })}>גיליון מלא</Btn><Btn small disabled={shut} onClick={dxf}>DXF</Btn><Btn small disabled={shut} busy={busy} onClick={() => pdf(false)}>PDF</Btn><Btn small kind="main" disabled={shut} busy={busy} onClick={() => pdf(true)}>PDF של כל ה{r ? KIND_NAME[r.kind] : ''}</Btn></div>{why ? <p className="shut">צפייה בלבד. {why}</p> : draft && <p className="shut">הקבצים יורדים כטיוטה. {draft}</p>}
      <div className="sheet-p" ref={pane} onPointerDown={(e) => { drag.current = [e.clientX - z.x, e.clientY - z.y]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (drag.current && z.k > 1) setZ({ ...z, x: e.clientX - drag.current[0]!, y: e.clientY - drag.current[1]! }); }} onPointerUp={() => { drag.current = null; }} onDoubleClick={() => setZ(z.k > 1 ? { k: 1, x: 0, y: 0 } : { k: 2.5, x: 0, y: 0 })}><div style={{ transform: `translate(${z.x}px,${z.y}px) scale(${z.k})` }} dangerouslySetInnerHTML={{ __html: svg }} /></div></div>
  </div></Modal>;
}
export const HelpDialog = () => <Modal title="קיצורים ועזרה" onClose={close}><table className="keys"><tbody>{[['לחיצה', 'בחירת אלמנט, מחבר או משטח'], ['לחיצה כפולה', 'בחירת כל המבנה'], ['Shift + לחיצה', 'הוספה לבחירה'], ['Shift + גרירה', 'בחירת אזור'], ['גרירה שמאלית', 'סיבוב המבט'], ['גרירה ימנית', 'הזזת המבט'], ['גלגלת', 'קירוב אל הסמן'], ['Ctrl+Z / Ctrl+Y', 'ביטול וחזרה'], ['Ctrl+S / Ctrl+O', 'שמירה ופתיחה'], ['C / B / D / M', 'ציור עמוד, קורה, אלכסון, מדידה'], ['F', 'התאמה למסך'], ['Delete', 'מחיקה'], ['Esc', 'יציאה צעד אחד אחורה']].map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table><p className="note">בכל שדה מספר אפשר לכתוב חישוב, למשל 3*6+0.2. חץ מעלה ומטה משנה בצעד, עם Shift פי עשרה.</p><p className="note">החישובים הם טרום-תכן לפי EN 1993-1-8 בערכים המומלצים, ויש לאשר אותם מול מהנדס. הנספח הלאומי של ת"י 1225 לא היה זמין.</p></Modal>;
