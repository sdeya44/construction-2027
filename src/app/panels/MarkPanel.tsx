import type { ReactNode } from 'react';
import { markName, type Mark } from '../../structures/spots';
import { allSpots, change, fill, firstGroup, groupsOf, markedObj, MARKS, settingsOf, shownSpots, toolsOf, type Marking } from '../marking';
import { setUi, useStore } from '../store';
import { Btn, Check, Num, ProfilePick, Section } from '../ui/kit';
import './mark.css';

const PIC: Record<Mark, ReactNode> = {
  X: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 26 35 6M35 26 5 6" /></>,
  B: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 10h30M5 20l9-10M35 20l-9-10" /></>,
  beam: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 10h30" /></>,
  truss: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 7h30M5 16h30M5 7l6 9 6-9 6 9 6-9 6 9" /></>,
  knee: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="m5 15 10-10" /></>,
  roof: <><path className="s" d="M9 5h28l-6 22H3zM23 5l-6 22" /><path className="h" d="M9 5l8 22M23 5 3 27" /></>,
  rtruss: <><path className="s" d="M4 28V13M36 28V13" /><path className="h" d="M4 12 20 5l16 7v6H4zM4 18l8-9 8 9 8-9 8 9" /></>,
  omit: <><path className="s" d="M5 27V8h30v19" /><path className="h" d="M5 8h30" /><path className="d" d="M20 27V8" /></>,
};
const H = ['RHS', 'SHS', 'CHS', 'L'] as const, I = ['IPE', 'HEA', 'HEB', 'RHS', 'SHS'] as const;

/** החלונית בזמן סימון על המודל: איזה חיזוק, איפה להראות משבצות, ובאיזה פרופיל */
export function MarkPanel({ u }: { u: Marking }) {
  const p = useStore((s) => s.p), tools = toolsOf(p), all = allSpots(p, u), shown = shownSpots(p, u), groups = groupsOf(all), on = all.filter((s) => s.on).length, left = shown.filter((s) => !s.on && !s.why && !s.other).length, here = shown.filter((s) => s.on).length;
  const view = u.group === 'out' && !groups.some((g) => g.inner) ? 'all' : u.group, set = (d: Partial<Marking>) => setUi({ mark: { ...u, ...d } }), chip = (v: string, label: string) => <button type="button" key={v} aria-pressed={view === v} onClick={() => set({ group: v })}>{label}</button>;
  return <>
    <header className="ph back"><button type="button" onClick={() => setUi({ mark: null })}>סיום הסימון</button><h2>סימון על המודל</h2><p>בוחרים חיזוק ולוחצים על המשבצות במודל</p></header>
    <div className="mk30" role="radiogroup" aria-label="סוג החיזוק">{MARKS.filter((t) => tools.includes(t.k)).map((t) => <button type="button" role="radio" key={t.k} aria-checked={u.tool === t.k} title={t.hint} onClick={() => set({ tool: t.k, group: firstGroup(t.k) })}><svg viewBox="0 0 40 32" aria-hidden>{PIC[t.k]}</svg><span>{t.name}</span></button>)}</div>
    {all.length === 0 ? <p className="note">אין במבנה הזה מקום לחיזוק מהסוג הזה.</p> : <>
      <Section title="איפה להראות משבצות">
        {groups.length > 1 && <div className="mk30-g">{groups.some((g) => g.inner) && chip('out', u.tool === 'roof' ? 'העליון' : 'החוץ')}{chip('all', 'הכול')}{groups.map((g) => chip(g.name, g.name))}</div>}
        <ul className="mk30-l"><li data-k="on">{markName(u.tool)}</li><li data-k="free">פנוי</li>{all.some((s) => s.other) && <li data-k="other">חיזוק אחר</li>}{all.some((s) => s.why && !s.on) && <li data-k="why">לא אפשרי</li>}</ul>
        {['X', 'B', 'beam', 'truss', 'knee'].includes(u.tool) && groups.filter((g) => !g.inner).length > 1 && <Check label="לסמן גם בצד שממול" value={u.mirror} onChange={(mirror) => set({ mirror })} />}
        <div className="row2"><Btn disabled={!left} onClick={() => fill(true)}>מילוי {left} המוצגות</Btn><Btn disabled={!here} onClick={() => fill(false)}>ניקוי {here} המוצגות</Btn></div>
      </Section>
      <Section title={`${markName(u.tool)}: מידות ופרופיל`}><Settings u={u} /></Section>
      <p className="note" role="status">{on ? `מסומנים ${on} מתוך ${all.length}` : 'עדיין לא סומן דבר'}. חיזוק שסומן כאן משנה את הגאומטריה והמחברים. החוזק נקבע רק אחרי אנליזה ובדיקה.</p></>}
  </>;
}

function Settings({ u }: { u: Marking }) {
  const p = useStore((s) => s.p), t = u.tool, o = markedObj(p, t), q = o ? settingsOf(o) : null, put = (d: Parameters<typeof change>[1]) => change(t, d);
  const len = (label: string, k: string, v: number, min: number, max: number) => <Num key={k} label={label} value={v} min={min} max={max} step={50} onChange={(x) => x !== undefined && put({ [k]: x })} />;
  const prof = (label: string, k: string, v: string, families: readonly string[]) => <ProfilePick key={k} label={label} value={v} families={[...families] as never} onChange={(x) => put({ [k]: x })} />;
  if (o && !q) return <p className="note">הגדרות המבנה אינן תקינות.</p>;
  if (q && 'shed' in q) {
    const s = q.shed, brace = prof('אלכסון', 'brace', String(o!.params.brace ?? 'L70x7'), H);
    if (t === 'X' || t === 'roof') return <>{brace}<p className="note">אותו פרופיל בקירות ובגג.</p></>;
    if (t === 'B') return <>{prof('קורה', 'bBeam', s.bBeam, I)}{prof('אלכסון', 'bBrace', s.bBrace, H)}{len('ירידת האלכסון', 'bDrop', s.bDrop, 200, 4000)}{len('מרווח מתחת לקורת הגג', 'bGap', s.bGap, 0, 1500)}</>;
    if (t === 'beam') return <>{prof('קורה', 'bBeam', s.bBeam, I)}{len('מרווח מתחת לקורת הגג', 'bGap', s.bGap, 0, 1500)}</>;
    if (t === 'knee') return <>{prof('אלכסון', 'kneeProfile', s.kneeProfile, H)}{len('ירידה לאורך העמוד', 'kneeDrop', s.kneeDrop, 200, 4000)}{len('מרחק לאורך הקורה', 'kneeRun', s.kneeRun, 200, 6000)}<p className="note">המידות מצירי העמוד והקורה.</p></>;
    if (t === 'truss') return <>{prof('חגורה עליונה', 'bBeam', s.bBeam, I)}<Num label="גובה המסבך" value={s.wallTruss.depth} min={300} max={6000} step={50} onChange={(x) => x !== undefined && put({ wallTruss: { ...s.wallTruss, depth: x } })} /><ProfilePick label="חגורה תחתונה" value={s.wallTruss.bottom} onChange={(x) => put({ wallTruss: { ...s.wallTruss, bottom: x } })} /><ProfilePick label="אלכסונים" value={s.wallTruss.diag} onChange={(x) => put({ wallTruss: { ...s.wallTruss, diag: x } })} /></>;
    if (t === 'omit') return <>{prof('קורה נושאת', 'transferBeam', s.transferBeam, I)}</>;
    return <p className="note">גובה, תאים ופרופילים נקבעים לכל מסגרת ב״עריכת הסככה״, בלשונית ״מסבך ואלכסונים״.</p>;
  }
  const c = q && 'frame' in q ? q.frame : u.free, brace = prof('אלכסון', 'brace', q && 'frame' in q ? q.brace : u.free.brace, H);
  if (t === 'X') return brace; if (t === 'roof') return prof('אלכסון', 'floorProfile', c.floorProfile, ['L']);
  if (t === 'knee') return <>{prof('אלכסון', 'kneeProfile', c.kneeProfile, H)}{len('ירידה מתחתית הקורה', 'kneeDrop', c.kneeDrop, 200, 4000)}{len('מרחק מפני העמוד', 'kneeRun', c.kneeRun, 200, 6000)}</>;
  if (t === 'truss') return <><Num label="גובה המסבך" value={c.truss.depth} min={300} max={6000} step={50} onChange={(x) => x !== undefined && put({ truss: { ...c.truss, depth: x } })} /><ProfilePick label="חגורה תחתונה" value={c.truss.bottom} onChange={(x) => put({ truss: { ...c.truss, bottom: x } })} /><ProfilePick label="אלכסונים" value={c.truss.diag} onChange={(x) => put({ truss: { ...c.truss, diag: x } })} /></>;
  return <>{prof('קורה', 'bBeam', c.bBeam, I)}{t === 'B' && <>{prof('אלכסון', 'bBrace', c.bBrace, H)}{len('ירידת האלכסון', 'bDrop', c.bDrop, 200, 4000)}{len('מרחק לאורך הקורה', 'bRun', c.bRun, 200, 6000)}</>}{len('מרווח מתחת לקורה', 'bGap', c.bGap, 0, 1500)}</>;
}
