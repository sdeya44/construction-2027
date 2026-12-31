import { useEffect, useMemo, useRef, useState } from 'react';
import { sheetToDxf } from '../../drawing/dxf';
import { KIND_NAME, setPdf, sheetSet, type SheetKind, type SheetRef } from '../../drawing/set';
import { sheetToSvg } from '../../drawing/svg';
import { approvalOf } from '../../approval';
import { deliver } from '../deliver';
import { fabrication, openJoint, setUi, shownInput, toast, useStore, useWhy } from '../store';
import { Btn, EmptyState, Section, StatusTag } from '../ui';

/*
 * תצוגת השרטוטים. אותו מסך משמש גם את סביבת השרטוטים וגם את החלון שנפתח מהייצור ומהטלפון,
 * ורק רשימת הגיליונות נמצאת במקום אחר: בעץ או בתוך החלון.
 */
export function useSheets() {
  const p = useStore(shownInput), m = useStore((s) => s.m), id = useStore((s) => s.ui.sheetId), focus = useStore((s) => s.ui.focus), refs = useMemo(() => sheetSet(p, m, fabrication()), [p, m]);
  const i = Math.max(0, refs.findIndex((r) => (id ? r.id === id : r.kind === focus?.slice(7)))); return { p, refs, i, r: refs[i] as SheetRef | undefined };
}
export const sheetName = (x: SheetRef) => (x.kind === 'erection' || x.kind === 'joint' ? x.title : x.number);

export function SheetPane({ refs, i, r }: Pick<ReturnType<typeof useSheets>, 'refs' | 'i' | 'r'>) {
  const p = useStore(shownInput), calcBusy = useStore((s) => s.busy), why = useWhy('draft'), draft = useWhy('production'), [busy, setBusy] = useState(false), [z, setZ] = useState({ k: 1, x: 0, y: 0 }), drag = useRef<number[] | null>(null), pane = useRef<HTMLDivElement>(null);
  const svg = useMemo(() => { try { return r ? sheetToSvg(r.make()) : ''; } catch (e) { return `<p>השרטוט לא נוצר: ${(e as Error).message}</p>`; } }, [r]);
  const go = (d: number) => { const n = refs[(i + d + refs.length) % refs.length]; if (n) setUi({ sheetId: n.id }); };
  useEffect(() => { setZ({ k: 1, x: 0, y: 0 }); }, [r?.id]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,select,textarea,[role=separator]')) return; if (e.key === 'ArrowLeft' || e.key === 'PageDown') go(1); else if (e.key === 'ArrowRight' || e.key === 'PageUp') go(-1); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  useEffect(() => { const el = pane.current; if (!el) return; const w = (e: WheelEvent) => { e.preventDefault(); const b = el.getBoundingClientRect(), mx = e.clientX - b.left - b.width / 2, my = e.clientY - b.top - b.height / 2; setZ((s) => { const k = Math.min(12, Math.max(1, s.k * Math.exp(-e.deltaY * 0.0016))), f = k / s.k; return k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: mx - (mx - s.x) * f, y: my - (my - s.y) * f }; }); }; el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w); }, []);
  const pdf = async (all: boolean) => { if (!r) return; setBusy(true); await new Promise((f) => setTimeout(f, 30)); try { const l = all ? refs.filter((x) => x.kind === r.kind) : [r]; await deliver('best', () => (all ? `${p.meta.name} - ${KIND_NAME[r.kind]}.pdf` : `${r.number}.pdf`), 'application/pdf', (rel) => setPdf(rel, l)); } catch (e) { toast(`הקובץ לא הופק: ${(e as Error).message}`, true); } setBusy(false); };
  const dxf = () => { if (r) void deliver('best', () => `${r.number}.dxf`, 'application/dxf', (rel) => sheetToDxf(rel, r.make())).catch((e: Error) => toast(`הקובץ לא הופק: ${e.message}`, true)); }, shut = !!why || calcBusy;
  return <div className="sheet-m"><div className="sheet-t"><Btn small onClick={() => go(-1)} title="הקודם">הקודם</Btn><Btn small onClick={() => go(1)} title="הבא">הבא</Btn><span>{r ? `${i + 1} מתוך ${refs.length}` : ''}</span><i /><Btn small kind="ghost" onClick={() => setZ({ k: 1, x: 0, y: 0 })}>גיליון מלא</Btn><Btn small disabled={shut} onClick={dxf}>DXF</Btn><Btn small disabled={shut} busy={busy} onClick={() => pdf(false)}>PDF</Btn><Btn small kind="main" disabled={shut} busy={busy} onClick={() => pdf(true)}>PDF של כל ה{r ? KIND_NAME[r.kind] : ''}</Btn></div>{why ? <p className="shut">צפייה בלבד. {why}</p> : draft && <p className="shut">הקבצים יורדים כטיוטה. {draft}</p>}
    <div className="sheet-p" ref={pane} onPointerDown={(e) => { drag.current = [e.clientX - z.x, e.clientY - z.y]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (drag.current && z.k > 1) setZ({ ...z, x: e.clientX - drag.current[0]!, y: e.clientY - drag.current[1]! }); }} onPointerUp={() => { drag.current = null; }} onDoubleClick={() => setZ(z.k > 1 ? { k: 1, x: 0, y: 0 } : { k: 2.5, x: 0, y: 0 })}><div style={{ transform: `translate(${z.x}px,${z.y}px) scale(${z.k})` }} dangerouslySetInnerHTML={{ __html: svg }} /></div></div>;
}

/** גוף החלון: רשימת הגיליונות בצד, והגיליון */
export function SheetsBody() {
  const { refs, i, r } = useSheets(), [q, setQ] = useState(''), show = refs.filter((x) => !q || `${x.number} ${x.title} ${x.sub}`.toLowerCase().includes(q.toLowerCase()));
  useEffect(() => { document.querySelector('.sheets [aria-current=true]')?.scrollIntoView({ block: 'nearest' }); }, [r]);
  return <div className="sheets">
    <nav><input className="txt" placeholder="חיפוש סימון או פרופיל" aria-label="חיפוש שרטוט" value={q} onChange={(e) => setQ(e.target.value)} />{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => { const l = show.filter((x) => x.kind === k); return l.length ? <div key={k}><h4>{KIND_NAME[k]} ({l.length})</h4>{l.map((x) => <button type="button" key={x.id} aria-current={x === r} onClick={() => setUi({ sheetId: x.id })}><b>{sheetName(x)}</b><small>{x.sub}</small></button>)}</div> : null; })}</nav>
    <SheetPane refs={refs} i={i} r={r} />
  </div>;
}

/** סביבת השרטוטים: הגיליון על כל שטח המודל. המודל נשאר טעון מתחת, עם אותה מצלמה */
export function SheetsStage() {
  const s = useSheets(); return <div className="sheets-env">{s.refs.length ? <SheetPane {...s} /> : <EmptyState icon="drawing" title="אין עדיין שרטוטים">השרטוטים נוצרים מהמודל. מוסיפים מבנה או מציירים אלמנטים, והם מופיעים כאן.</EmptyState>}</div>;
}

/** חלונית ההקשר של השרטוטים: על מה הגיליון, ומה מצב המהדורה */
export function SheetsPanel() {
  const { p, refs, r } = useSheets(), ok = approvalOf(p), all = p.meta;
  return <><header className="ph"><h2>{r ? sheetName(r) : 'שרטוטים'}</h2><p>{r ? r.sub : 'השרטוטים נוצרים ישירות מהמודל.'}</p></header>
    {r && <><Section title="הגיליון"><dl className="facts"><dt>סוג</dt><dd>{KIND_NAME[r.kind]}</dd><dt>מספר</dt><dd><bdi dir="ltr">{r.number}</bdi></dd><dt>פרויקט</dt><dd>{all.name}</dd><dt>מהדורה</dt><dd><bdi dir="ltr">{p.revision.current}</bdi></dd></dl>{ok ? <StatusTag tone="ok">המהדורה מאושרת</StatusTag> : <StatusTag tone="review">טיוטה, טרם אושרה</StatusTag>}</Section>
      {r.joints?.length ? <Section title={`צמתים בשרטוט (${r.joints.length})`}><Btn onClick={() => openJoint(r.joints![0]!)}>פתיחת הצומת במודל</Btn></Section> : null}
      <Section title="בפרויקט"><dl className="facts">{(Object.keys(KIND_NAME) as SheetKind[]).map((k) => <div key={k}><dt>{KIND_NAME[k]}</dt><dd>{refs.filter((x) => x.kind === k).length}</dd></div>)}</dl></Section></>}</>;
}
