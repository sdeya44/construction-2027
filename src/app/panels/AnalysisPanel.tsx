import { useEffect, useMemo } from 'react';
import { buildAnalysisModel, type Built } from '../../analysis/model';
import type { ActionInput, AnalysisReport, ComboReport } from '../../model/types';
import * as A from '../actions';
import { cancelRun, probe, runAnalysis, take, useRun } from '../analysis';
import { download, pickFile } from '../files';
import { exportName } from '../name';
import { goto, shownInput, useStore } from '../store';
import { Btn, Check, Num, Section, Select, Text } from '../ui/kit';

const TERRAIN: { v: ActionInput['terrain']; label: string }[] = [{ v: '0', label: '0: ים או חוף פתוח' }, { v: 'I', label: 'I: שטח מישורי חשוף' }, { v: 'II', label: 'II: שטח פתוח, מכשולים בודדים' }, { v: 'III', label: 'III: פרברים, יער, כפר' }, { v: 'IV', label: 'IV: עירוני צפוף' }];

export function AnalysisPanel() {
  const p = useStore(shownInput), m = useStore((s) => s.m), busy = useStore((s) => s.busy), failed = useStore((s) => s.failed), run = useRun(), a = p.actions;
  useEffect(() => { void probe(); }, []);
  const b = useMemo((): Built | { problems: string[]; notes: string[]; model: null } => { try { return buildAnalysisModel(p, m); } catch (e) { return { model: null, problems: [(e as Error).message], notes: [] }; } }, [p, m]);
  const windOut = a.wind && !!b.model && (b.model.noWind.length > 0 || !b.model.shapes.length), problems = [...b.problems, ...(windOut ? ['למבנה הזה אין עדיין חישוב רוח. אפשר לכבות את הרוח ולקבל אנליזה בלעדיה'] : [])], can = !!b.model && !problems.length && !busy && !failed, on = run.state === 'running', report = run.report ?? (m.forcesValid ? p.forces?.report ?? null : null);
  if (!m.elems.length) return <><Head /><p className="note">אין עדיין מודל לחישוב.</p></>;
  return <><Head />
    <Section title="עומסים">
      <Text label="מקור הערכים" value={a.source} placeholder="למשל ת״י 414, אזור ותאריך" onChange={(v) => A.setAction('source', v)} />
      {!a.source.trim() && <p className="note">אלה ערכי התחלה, ולא ערכי תכן לאתר. קובעים לפי ת״י 412 ו-414.</p>}
      <Num label="חיפוי ותוספות קבועות" unit="kN/m²" min={0} max={10} step={0.05} value={a.dead} onChange={(v) => v !== undefined && A.setAction('dead', v)} />
      <Num label="שימושי בגג" unit="kN/m²" min={0} max={10} step={0.05} value={a.live} onChange={(v) => v !== undefined && A.setAction('live', v)} />
      <Num label="שלג על הקרקע" unit="kN/m²" min={0} max={10} step={0.05} value={a.snow} onChange={(v) => v !== undefined && A.setAction('snow', v)} />
      <Check label="רוח" hint="אזורי לחץ לפי EN 1991-1-4, כל הכיוונים" value={a.wind} onChange={(v) => A.setAction('wind', v)} />
      {a.wind && <><Num label="מהירות רוח בסיסית" unit="m/s" min={10} max={80} step={1} value={a.vb} onChange={(v) => v !== undefined && A.setAction('vb', v)} /><Select label="סוג שטח" value={a.terrain} options={TERRAIN} onChange={(v) => A.setAction('terrain', v)} /></>}
      <p className="note">המשקל העצמי מחושב מהמודל.</p>
    </Section>
    <Section title="הרצה">
      {problems.length > 0 && <div className="alert bad"><b>אי אפשר להריץ עדיין</b>{problems.map((x) => <p key={x}>{x}</p>)}{b.problems.some((x) => x.includes('מחברים')) && <Btn small onClick={() => goto('joints')}>למחברים</Btn>}</div>}
      {on ? <div className="run" role="status"><b>{run.total ? `צירוף ${Math.min(run.done + 1, run.total)} מתוך ${run.total}` : 'מכין את החישוב'}</b><progress max={run.total || 1} value={run.done} aria-label="התקדמות האנליזה" /><Btn small onClick={cancelRun}>הפסקה</Btn></div>
        : run.service ? run.service !== 'checking' && <Btn kind="main" disabled={!can} onClick={() => b.model && void runAnalysis(b.model)}>הרצת אנליזה</Btn>
          : <div className="alert"><b>מנוע החישוב אינו פועל</b><p>סוגרים את הדף ופותחים את התוכנה דרך הקובץ start בתיקייה engine. אפשר גם להוריד את המודל, לחשב בנפרד ולקלוט את הקובץ.</p><Btn small onClick={() => void probe()}>בדיקה חוזרת</Btn></div>}
      {run.error && <div className="alert bad" role="alert"><b>הכוחות לא נקלטו</b><p>{run.error}</p></div>}
      <div className="chips"><Btn small disabled={!can} onClick={() => b.model && download(`${exportName(p.meta.name)} - מודל חישובי.json`, JSON.stringify(b.model), 'application/json')}>הורדת המודל</Btn><Btn small disabled={on || busy} onClick={async () => { const f = await pickFile('.json,application/json'); if (f) take(await f.text()); }}>קליטת קובץ כוחות</Btn>{p.forces && <Btn small kind="ghost" onClick={A.clearForces}>מחיקת הכוחות</Btn>}</div>
    </Section>
    {p.forces && !m.forcesValid && !run.report && <div className="alert bad"><b>{m.forces.state === 'invalid' ? 'הכוחות אינם מתאימים למודל' : 'המודל או העומסים השתנו'}</b><p>הכוחות מההרצה הקודמת אינם בשימוש.{m.forces.state === 'invalid' && ` ${m.forces.reasons.join('. ')}`}</p></div>}
    {m.forces.state === 'partial' && !run.report && <div className="alert"><b>תוצאה חלקית, לטיוטה בלבד</b><ul className="dots">{m.forces.reasons.map((x) => <li key={x}>{x}</li>)}</ul><p>הרצה מחדש של האנליזה משלימה את החסר.</p></div>}
    {m.forcesValid && p.forces && !run.report && <Joints />}
    {report && <Results r={report} partial={!run.report && m.forces.state !== 'complete'} engine={run.report ? '' : `${p.forces!.engine} ${p.forces!.version}`} />}
    {b.notes.length > 0 && <Section title="הנחות במודל" open={false}><ul className="dots">{b.notes.map((x) => <li key={x}>{x}</li>)}</ul></Section>}
  </>;
}
const Head = () => <header className="ph"><h2>אנליזה</h2><p>כוחות בכל המחברים מתוך העומסים על המבנה. טרום-תכן, לאשר מול מהנדס.</p></header>;

function Joints() {
  const m = useStore((s) => s.m), l = [...m.joints.values()].filter((j) => j.report), bad = l.filter((j) => j.report!.status === 'fail').length, open = l.filter((j) => j.report!.status === 'none').length;
  return <Section title="המחברים מול הכוחות"><div className="stats"><span><i className="dot ok" aria-hidden />{l.length - bad - open} עומדים במה שנבדק</span>{bad > 0 && <span><i className="dot bad" aria-hidden />{bad} לא עומדים</span>}{open > 0 && <span><i className="dot warn" aria-hidden />{open} בלי מסקנה</span>}</div><p className="note">נבדקו המחברים בלבד. חוזק ויציבות של העמודים, הקורות והפטות עדיין אינם נבדקים.</p>{bad + open > 0 && <Btn small onClick={() => goto(bad ? 'check' : 'joints')}>{bad ? 'לרשימת הבעיות' : 'למחברים'}</Btn>}</Section>;
}

const by = (x: number) => (x > 1e-5 ? `H/${Math.round(1 / x)}` : '0');
function Results({ r, engine, partial }: { r: AnalysisReport; engine: string; partial: boolean }) {
  const bad = r.combos.filter((c) => !c.ok), sls = r.combos.filter((c) => c.kind === 'sls' && c.ok), top = <K extends 'drift' | 'amp'>(l: ComboReport[], k: K) => l.reduce<ComboReport | null>((a, c) => (!a || c[k] > a[k] ? c : a), null), dr = top(sls, 'drift'), am = top(r.combos.filter((c) => c.kind === 'uls' && c.ok), 'amp'), df = r.combos.flatMap((c) => (c.diff ? [c.diff] : [])), mx = (k: 'N' | 'M' | 'd') => Math.max(0, ...df.map((d) => d[k]));
  return <Section title="תוצאות">
    <div className={`verdict ${r.status === 'ok' ? 'partial' : 'fail'}`}><b>{r.status === 'ok' ? partial ? 'תוצאה חלקית' : `${r.combos.length} צירופים הושלמו, וכל הקצוות התקבלו` : r.status === 'mismatch' ? 'פער בין שני המנועים' : 'האנליזה לא הושלמה'}</b><span>{r.status === 'ok' ? `${engine}, בהשוואה ל-${r.check}` : r.reasons.join('. ')}</span></div>
    {bad.length > 0 && <ul className="dots">{bad.slice(0, 12).map((c) => <li key={c.id}><b>{c.id}</b> {c.text}: {c.why}</li>)}{bad.length > 12 && <li>ועוד {bad.length - 12}</li>}</ul>}
    {r.status === 'ok' && <table><tbody>
      {dr && <tr><td>היסט מרבי של ראש עמוד, בשירות<br /><small>{dr.id}: {dr.text}</small></td><td><b dir="ltr">{by(dr.drift)}</b></td></tr>}
      {am && <tr><td>הגברת סדר שני מרבית, בתזוזה<br /><small>{am.id}: {am.text}</small></td><td><b dir="ltr">{am.amp.toFixed(2)}</b></td></tr>}
      <tr><td>פער מרבי בין המנועים</td><td style={{ whiteSpace: 'nowrap' }}><span dir="ltr">{mx('N').toFixed(2)} kN<br />{mx('M').toFixed(2)} kNm<br />{mx('d').toFixed(1)} mm</span></td></tr>
    </tbody></table>}
    <details><summary>כל הצירופים</summary><div className="scroll"><table><thead><tr><th>צירוף</th><th>תזוזה, מ״מ</th><th>היסט</th><th>הרכב</th></tr></thead><tbody>{r.combos.map((c) => <tr key={c.id} className={c.ok ? '' : 'bad'}><td><b dir="ltr">{c.id}</b></td><td>{c.ok ? c.d.toFixed(0) : 'נכשל'}</td><td dir="ltr">{c.ok ? by(c.drift) : ''}</td><td>{c.text}</td></tr>)}</tbody></table></div></details>
    <details><summary>עומסים והנחות</summary><ul className="dots">{[...r.facts, ...r.notes].map((x) => <li key={x}>{x}</li>)}</ul></details>
  </Section>;
}
