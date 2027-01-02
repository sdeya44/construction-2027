import type { ReactNode } from 'react';
import { markName, type Mark } from '../../structures/spots';
import { allSpots, change, fill, firstGroup, groupsOf, markedObj, MARKS, MIRROR, settingsOf, shownSpots, toolsOf, type Marking } from '../marking';
import { setUi, useStore } from '../store';
import { Btn, Check, Num, ProfilePick, Section, Select } from '../ui/kit';
import './mark.css';

const PIC: Record<Mark, ReactNode> = {
  X: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 26 35 6M35 26 5 6" /></>,
  B: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 10h30M5 20l9-10M35 20l-9-10" /></>,
  beam: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 10h30" /></>,
  truss: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M5 7h30M5 16h30M5 7l6 9 6-9 6 9 6-9 6 9" /></>,
  knee: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="m5 15 10-10" /></>,
  roof: <><path className="s" d="M9 5h28l-6 22H3zM23 5l-6 22" /><path className="h" d="M9 5l8 22M23 5 3 27" /></>,
  rtruss: <><path className="s" d="M4 28V13M36 28V13" /><path className="h" d="M4 12 20 5l16 7v6H4zM4 18l8-9 8 9 8-9 8 9" /></>,
  clad: <><path className="s" d="M5 27V5h30v22" /><path className="h" d="M8 27V16M13 27V16M18 27V16M23 27V16M28 27V16M32 27V16M5 16h30" /></>,
  omit: <><path className="s" d="M5 27V8h30v19" /><path className="h" d="M5 8h30" /><path className="d" d="M20 27V8" /></>,
};
const CLAD = <p className="note">סוג הלוח, הצבע, דלתות וחלונות נקבעים בלשונית מעטפת.</p>;
const H = ['RHS', 'SHS', 'CHS', 'L'] as const, I = ['IPE', 'HEA', 'HEB', 'RHS', 'SHS'] as const;

/** החלונית בזמן סימון על המודל: איזה חיזוק, איפה להראות משבצות, ובאיזה פרופיל */
export function MarkPanel({ u }: { u: Marking }) {
  const p = useStore((s) => s.p), tools = toolsOf(p), all = allSpots(p, u), shown = shownSpots(p, u), groups = groupsOf(all), on = all.filter((s) => s.on).length, left = shown.filter((s) => !s.on && !s.why && !s.other).length, here = shown.filter((s) => s.on).length, o = markedObj(p, u.tool)?.gen === 'shed', broken = o && u.tool === 'roof' && all.some((s) => !s.on && all.some((x) => x.on && x.obj === s.obj && x.cell === s.cell));
  const view = u.group === 'out' && !groups.some((g) => g.inner) ? 'all' : u.group, set = (d: Partial<Marking>) => setUi({ mark: { ...u, ...d } }), chip = (v: string, label: string) => <button type="button" key={v} aria-pressed={view === v} onClick={() => set({ group: v })}>{label}</button>;
  return <>
    <header className="ph back"><button type="button" onClick={() => setUi({ mark: null })}>סיום הסימון</button><h2>סימון על המודל</h2><p>בוחרים סוג ולוחצים על המשבצות במודל</p></header>
    <div className="mk30" role="radiogroup" aria-label="מה לסמן">{MARKS.filter((t) => tools.includes(t.k)).map((t) => <button type="button" role="radio" key={t.k} aria-checked={u.tool === t.k} title={t.hint} onClick={() => set({ tool: t.k, group: firstGroup(t.k) })}><svg viewBox="0 0 40 32" aria-hidden>{PIC[t.k]}</svg><span>{t.name}</span></button>)}</div>
    {all.length === 0 ? <p className="note">אין במבנה הזה מקום לסוג הזה.</p> : <>
      {PARTED.includes(u.tool) && <Section title="חלוקה למשבצות"><Parts u={u} />{all.some((s) => s.part[1] > 1 || s.strip !== s.cell) && <Check label="לחיצה אחת על כל המפתח" value={!!u.whole} onChange={(whole) => set({ whole })} />}</Section>}
      <Section title="איפה להראות משבצות">
        {groups.length > 1 && <div className="mk30-g">{groups.some((g) => g.inner) && chip('out', u.tool === 'roof' ? 'העליון' : 'החוץ')}{chip('all', 'הכול')}{groups.map((g) => chip(g.name, g.name))}</div>}
        <ul className="mk30-l"><li data-k="on">{u.tool === 'clad' ? 'סגור' : markName(u.tool)}</li><li data-k="free">{u.tool === 'clad' ? 'פתוח' : 'פנוי'}</li>{all.some((s) => s.other) && <li data-k="other">חיזוק אחר</li>}{all.some((s) => s.why && !s.on) && <li data-k="why">לא אפשרי</li>}</ul>
        {MIRROR.includes(u.tool) && !(u.tool === 'roof' && !o) && groups.filter((g) => !g.inner).length > 1 && <Check label="לסמן גם בצד שממול" value={u.mirror} onChange={(mirror) => set({ mirror })} />}
        {u.tool === 'roof' && broken && <p className="alert">קשירת הגג חלקית באחד המפתחים. קשירה שאינה רצופה מקיר לקיר לא מעבירה את הרוח מהחזית אל הקירות.</p>}
        <div className="row2"><Btn disabled={!left} onClick={() => fill(true)}>מילוי {left} המוצגות</Btn><Btn disabled={!here} onClick={() => fill(false)}>ניקוי {here} המוצגות</Btn></div>
      </Section>
      <Section title={`${markName(u.tool)}: מידות ופרופיל`}><Settings u={u} /></Section>
      <p className="note" role="status">{on ? `מסומנים ${on} מתוך ${all.length}` : 'עדיין לא סומן דבר'}. הסימון משנה את הגאומטריה והמחברים. החוזק נקבע רק אחרי אנליזה ובדיקה.</p></>}
  </>;
}

const PARTED: readonly Mark[] = ['X', 'roof', 'clad'];
/** לכמה חלקים מתחלק כל מפתח */
function Parts({ u }: { u: Marking }) {
  const p = useStore((s) => s.p), t = u.tool, o = markedObj(p, t), q = o ? settingsOf(o) : null; if (!o || !q) return null; const shed = 'shed' in q ? q.shed : null, c = 'frame' in q ? q.frame : null;
  const pick = (label: string, v: number, l: [number, string][], f: (n: number) => void) => <Select label={label} value={String(v)} options={l.map(([n, s]) => ({ v: String(n), label: s }))} onChange={(x) => f(Number(x))} />, n = (a: number, b: number): [number, string][] => Array.from({ length: b - a + 1 }, (_, i) => [a + i, String(a + i)]);
  if (t === 'X') return shed ? <>{pick('מקטעים לגובה', Number(o.params.tiers ?? 0), [[0, 'אוטומטי'], ...n(1, 4)], (tiers) => change(t, { tiers }))}<p className="note">מ-2 מקטעים ומעלה עובר מוט לחיצה בין המקטעים, לכל אורך הקיר.</p></> : <p className="note">כל קומה היא משבצת נפרדת.</p>;
  if (t === 'roof') return shed ? pick('חלקים בכל שיפוע', shed.roofParts, [[0, 'לפי עמודי החזית'], ...n(1, 6)], (roofParts) => change(t, { roofParts })) : pick('חלקים בכל שדה', c!.floorParts, n(1, 4), (floorParts) => change(t, { floorParts }));
  const k = (shed ?? c)!; return <>{pick('חלקים לגובה', k.cladParts, n(1, 4), (cladParts) => change(t, { cladParts }))}{k.cladParts === 2 && <Num label="גובה החלק התחתון" unit="מ׳" scale={1000} step={0.1} min={400} max={shed ? 20000 : 9000} value={k.cladLow} onChange={(x) => x !== undefined && change(t, { cladLow: x })} />}</>;
}

function Settings({ u }: { u: Marking }) {
  const p = useStore((s) => s.p), t = u.tool, o = markedObj(p, t), q = o ? settingsOf(o) : null, put = (d: Parameters<typeof change>[1]) => change(t, d);
  const len = (label: string, k: string, v: number, min: number, max: number) => <Num key={k} label={label} value={v} min={min} max={max} step={50} onChange={(x) => x !== undefined && put({ [k]: x })} />;
  const prof = (label: string, k: string, v: string, families: readonly string[]) => <ProfilePick key={k} label={label} value={v} families={[...families] as never} onChange={(x) => put({ [k]: x })} />;
  if (o && !q) return <p className="note">הגדרות המבנה אינן תקינות.</p>;
  if (q && 'shed' in q) {
    const s = q.shed, brace = prof('אלכסון', 'brace', String(o!.params.brace ?? 'L70x7'), H);
    if (t === 'X' || t === 'roof') return <>{brace}<p className="note">אותו פרופיל בקירות ובגג.</p></>;
    if (t === 'clad') return <>{prof('פטת קיר בהיקף', 'girt', String(o!.params.girt ?? 'Z260x67x24x3'), ['C', 'Z', 'RHS'])}{prof('קורת רכב בקיר פנימי', 'rail', s.rail, ['RHS', 'SHS'])}{len('מרווח פטות', 'girtStep', Number(o!.params.girtStep ?? 1500), 400, 3000)}{CLAD}</>;
    if (t === 'B') return <>{prof('קורה', 'bBeam', s.bBeam, I)}{prof('אלכסון', 'bBrace', s.bBrace, H)}{len('ירידת האלכסון', 'bDrop', s.bDrop, 200, 4000)}{len('מרווח מתחת לקורת הגג', 'bGap', s.bGap, 0, 1500)}</>;
    if (t === 'beam') return <>{prof('קורה', 'bBeam', s.bBeam, I)}{len('מרווח מתחת לקורת הגג', 'bGap', s.bGap, 0, 1500)}</>;
    if (t === 'knee') return <>{prof('אלכסון', 'kneeProfile', s.kneeProfile, H)}{len('ירידה לאורך העמוד', 'kneeDrop', s.kneeDrop, 200, 4000)}{len('מרחק לאורך הקורה', 'kneeRun', s.kneeRun, 200, 6000)}<p className="note">המידות מצירי העמוד והקורה.</p></>;
    if (t === 'truss') return <>{prof('חגורה עליונה', 'bBeam', s.bBeam, I)}<Num label="גובה המסבך" value={s.wallTruss.depth} min={300} max={6000} step={50} onChange={(x) => x !== undefined && put({ wallTruss: { ...s.wallTruss, depth: x } })} /><ProfilePick label="חגורה תחתונה" value={s.wallTruss.bottom} onChange={(x) => put({ wallTruss: { ...s.wallTruss, bottom: x } })} /><ProfilePick label="אלכסונים" value={s.wallTruss.diag} onChange={(x) => put({ wallTruss: { ...s.wallTruss, diag: x } })} /></>;
    if (t === 'omit') return <>{prof('קורה נושאת', 'transferBeam', s.transferBeam, I)}</>;
    return <p className="note">גובה, תאים ופרופילים נקבעים לכל מסגרת ב״עריכת הסככה״, בלשונית ״מסבך ואלכסונים״.</p>;
  }
  const c = q && 'frame' in q ? q.frame : u.free, brace = prof('אלכסון', 'brace', q && 'frame' in q ? q.brace : u.free.brace, H);
  if (t === 'clad') return <>{prof('פטת קיר בהיקף', 'girt', c.girt, ['C', 'Z', 'RHS'])}{prof('קורת רכב בקיר פנימי', 'rail', c.rail, ['RHS', 'SHS'])}{len('מרווח פטות', 'girtStep', c.girtStep, 400, 3000)}{CLAD}</>;
  if (t === 'X') return brace; if (t === 'roof') return prof('אלכסון', 'floorProfile', c.floorProfile, ['L']);
  if (t === 'knee') return <>{prof('אלכסון', 'kneeProfile', c.kneeProfile, H)}{len('ירידה מתחתית הקורה', 'kneeDrop', c.kneeDrop, 200, 4000)}{len('מרחק מפני העמוד', 'kneeRun', c.kneeRun, 200, 6000)}</>;
  if (t === 'truss') return <><Num label="גובה המסבך" value={c.truss.depth} min={300} max={6000} step={50} onChange={(x) => x !== undefined && put({ truss: { ...c.truss, depth: x } })} /><ProfilePick label="חגורה תחתונה" value={c.truss.bottom} onChange={(x) => put({ truss: { ...c.truss, bottom: x } })} /><ProfilePick label="אלכסונים" value={c.truss.diag} onChange={(x) => put({ truss: { ...c.truss, diag: x } })} /></>;
  return <>{prof('קורה', 'bBeam', c.bBeam, I)}{t === 'B' && <>{prof('אלכסון', 'bBrace', c.bBrace, H)}{len('ירידת האלכסון', 'bDrop', c.bDrop, 200, 4000)}{len('מרחק לאורך הקורה', 'bRun', c.bRun, 200, 6000)}</>}{len('מרווח מתחת לקורה', 'bGap', c.bGap, 0, 1500)}</>;
}
