import { useEffect, useMemo } from 'react';
import { gaps, itemOf, resolve } from '../../basis';
import type { AnalysisReport, ComboReport } from '../../model/types';
import * as A from '../actions';
import { analysisInput, cancelRun, probe, runAnalysis, take, useRun } from '../analysis';
import { download, pickFile } from '../files';
import { exportName } from '../name';
import { goto, select, setUi, shownInput, useStore } from '../store';
import { Btn, Section } from '../ui/kit';
import { PanelHead } from '../ui/inspector';
import { RibbonIcon } from '../shell/RibbonIcon';
import { FinishPanel } from './FinishPanel';
import { ResultBoard } from './ResultBoard';
import { SizePanel } from './SizePanel';
import { useFinish } from '../finish';


export function AnalysisPanel() {
  const p = useStore(shownInput), m = useStore((s) => s.m), busy = useStore((s) => s.busy), failed = useStore((s) => s.failed), run = useRun(), work = useFinish().on, a = resolve(p.basis).actions, open = gaps(p.basis).filter((g) => ['actions', 'applies'].includes(itemOf(g.id)!.group)).length;
  useEffect(() => { void probe(); }, []);
  const b = useMemo(() => analysisInput(p, m), [p, m]), { problems } = b, shapes = b.model?.shapes ?? [], can = !!b.model && !problems.length && !busy && !failed, on = run.state === 'running' && !work, report = run.report ?? (m.forcesValid ? p.forces?.report ?? null : null);
  const fl = [...new Set((b.model?.areas ?? []).flatMap((x) => (x.kind === 'floor' ? [`${x.g} + ${x.q}`] : [])))];
  if (!m.elems.length) return <><Head /><p className="note">אין עדיין מודל לחישוב.</p></>;
  return <><Head short={m.forcesValid} />
    {m.forcesValid && p.forces && !run.report && !work && <ResultBoard />}
    <Section title="עומסים">
      <dl className="loads27"><div><RibbonIcon name="material" size={26} /><dt>חיפוי ותוספות קבועות</dt><dd><bdi dir="ltr">{a.dead} kN/m²</bdi></dd></div><div><RibbonIcon name="loads" size={26} /><dt>שימושי בגג</dt><dd><bdi dir="ltr">{a.live} kN/m²</bdi></dd></div>{fl.length > 0 && <div style={{ gridColumn: '1 / -1' }}><RibbonIcon name="loads" size={26} /><dt>רצפות, קבוע ושימושי</dt><dd><bdi dir="ltr">{fl.join(', ')} kN/m²</bdi></dd></div>}<div><RibbonIcon name="wind" size={26} /><dt>רוח</dt><dd>{a.wind ? <><bdi dir="ltr">{a.vb} m/s</bdi> <small>שטח {a.terrain}</small></> : 'לא נכללה'}</dd></div><div><RibbonIcon name="snow" size={26} /><dt>שלג על הקרקע</dt><dd>{a.snow ? <bdi dir="ltr">{a.snow} kN/m²</bdi> : 'לא נכלל'}</dd></div></dl>
      <table><tbody>
        {a.wind && shapes.map((s) => (s.canopy || s.open) && <tr key={s.object}><td>{p.objects.find((o) => o.id === s.object)?.name}</td><td>{s.canopy ? <>גג פתוח, חסימה <b dir="ltr">φ={s.canopy.phi}</b>{s.canopy.walls.length > 0 && `, ${s.canopy.walls.length} קירות מחופים`}</> : <>סגור עם פתחים, <b dir="ltr">{Math.round(s.open!.list.reduce((x, o) => x + o.area, 0) / 1e6)} m²</b></>}</td></tr>)}
      </tbody></table>
      {open > 0 && <p className="note">{open === 1 ? 'ערך אחד עדיין לא נקבע' : `${open} ערכים עדיין לא נקבעו`} לאתר. האנליזה רצה עם ערכי ההתחלה.</p>}
      <Btn small onClick={() => setUi({ dialog: 'basis' })}>שינוי בהגדרות ההנדסיות</Btn>
      <p className="note">המשקל העצמי מחושב מהמודל.</p>
    </Section>
    <FinishPanel />
    <Section title="הרצה">
      {problems.length > 0 && <div className="alert bad"><b>אי אפשר להריץ עדיין</b><ul className="blocks">{b.blocks.map((x) => <li key={x.text}><p>{x.text}{x.list.length > 0 && <small>{x.list.join(', ')}</small>}</p>{x.fixes.length > 0 && <div className="chips">{x.fixes.map((f) => <Btn key={f.label} small onClick={f.run}>{f.label}</Btn>)}</div>}</li>)}</ul></div>}
      {on ? <div className="run" role="status"><b>{run.total ? `צירוף ${Math.min(run.done + 1, run.total)} מתוך ${run.total}` : 'מכין את החישוב'}</b><progress max={run.total || 1} value={run.done} aria-label="התקדמות האנליזה" /><Btn small onClick={cancelRun}>הפסקה</Btn></div>
        : run.service ? run.service !== 'checking' && <Btn disabled={!can || work} onClick={() => b.model && void runAnalysis(b.model)}>הרצת אנליזה</Btn>
          : <div className="alert"><b>מנוע החישוב אינו פועל</b><p>מפעילים את KAYAN 2027 מהסמל בשולחן העבודה. אפשר גם להוריד את המודל, לחשב בנפרד ולקלוט את הקובץ.</p><Btn small onClick={() => void probe()}>בדיקה חוזרת</Btn></div>}
      {run.error && <div className="alert bad" role="alert"><b>הכוחות לא נקלטו</b><p>{run.error}</p></div>}
      <div className="chips"><Btn small disabled={!can} onClick={() => b.model && download(`${exportName(p.meta.name)} - מודל חישובי.json`, JSON.stringify(b.model), 'application/json')}>הורדת המודל</Btn><Btn small disabled={on || busy} onClick={async () => { const f = await pickFile('.json,application/json'); if (f) take(await f.text()); }}>קליטת קובץ כוחות</Btn>{p.forces && <Btn small kind="ghost" onClick={A.clearForces}>מחיקת הכוחות</Btn>}</div>
    </Section>
    {p.forces && !m.forcesValid && !run.report && <div className="alert bad"><b>{m.forces.state === 'invalid' ? 'הכוחות אינם מתאימים למודל' : 'המודל או העומסים השתנו'}</b><p>הכוחות מההרצה הקודמת אינם בשימוש.{m.forces.state === 'invalid' && ` ${m.forces.reasons.join('. ')}`}</p></div>}
    {m.forces.state === 'partial' && !run.report && <div className="alert"><b>תוצאה חלקית, לטיוטה בלבד</b><ul className="dots">{m.forces.reasons.map((x) => <li key={x}>{x}</li>)}</ul><p>{p.forces?.report?.combos.some((c) => !c.ok) ? 'מה שנבדק למטה נכון לצירופים שהושלמו. ייצור ייפתח רק אחרי שכל הצירופים יושלמו.' : 'הרצה מחדש של האנליזה משלימה את החסר.'}</p></div>}
    {!work && <SizePanel />}
    {m.forcesValid && p.forces && !run.report && <Joints />}
    {report && <Results r={report} partial={!run.report && m.forces.state !== 'complete'} engine={run.report ? '' : `${p.forces!.engine} ${p.forces!.version}`} />}
    {b.notes.length > 0 && <Section title="הנחות במודל" open={false}><ul className="dots">{b.notes.map((x) => <li key={x}>{x}</li>)}</ul></Section>}
  </>;
}
const Head = ({ short }: { short?: boolean }) => <PanelHead icon="run" title="אנליזה" sub="כוחות בכל המחברים מתוך העומסים על המבנה. טרום-תכן, לאשר מול מהנדס." subHidden={!!short} />;

function Joints() {
  const m = useStore((s) => s.m), l = [...m.joints.values()].filter((j) => j.report), bad = l.filter((j) => j.report!.status === 'fail').length, open = l.filter((j) => j.report!.status === 'none').length;
  return <Section title="המחברים מול הכוחות"><div className="stats"><span><i className="dot ok" aria-hidden />{l.length - bad - open} עומדים במה שנבדק</span>{bad > 0 && <span><i className="dot bad" aria-hidden />{bad} לא עומדים</span>}{open > 0 && <span><i className="dot warn" aria-hidden />{open} בלי מסקנה</span>}</div><p className="note">כאן נספרים המחברים בלבד. העמודים, הקורות והפטות מופיעים בהצעת הפרופילים ובמסך הבדיקה.</p>{bad + open > 0 && <Btn small onClick={() => goto(bad ? 'check' : 'joints')}>{bad ? 'לרשימת הבעיות' : 'למחברים'}</Btn>}</Section>;
}

const cause = (c: ComboReport) => (c.why ?? 'לא הושלם').replace(/^מנוע ההשוואה לא השלים: /, '').replace(/ב-[\d.]+ kN, מעל/, 'בכוח שמעל');
const by = (x: number) => (x > 1e-5 ? `H/${Math.round(1 / x)}` : '0');
function Results({ r, engine, partial }: { r: AnalysisReport; engine: string; partial: boolean }) {
  const bad = r.combos.filter((c) => !c.ok), half = r.status === 'failed' && !!engine, /* סיבה אחת לכל הצירופים שנכשלו בגללה */ why = [...bad.reduce((a, c) => a.set(cause(c), [...(a.get(cause(c)) ?? []), c]), new Map<string, ComboReport[]>())], sls = r.combos.filter((c) => c.kind === 'sls' && c.ok), top = <K extends 'drift' | 'amp'>(l: ComboReport[], k: K) => l.reduce<ComboReport | null>((a, c) => (!a || c[k] > a[k] ? c : a), null), dr = top(sls, 'drift'), am = top(r.combos.filter((c) => c.kind === 'uls' && c.ok), 'amp'), df = r.combos.flatMap((c) => (c.diff ? [c.diff] : [])), mx = (k: 'N' | 'M' | 'd') => Math.max(0, ...df.map((d) => d[k]));
  return <Section title="תוצאות">
    <div className={`verdict ${r.status === 'ok' ? 'partial' : 'fail'}`}><b>{half ? `${r.combos.length - bad.length} מתוך ${r.combos.length} צירופים הושלמו` : r.status === 'ok' ? partial ? 'תוצאה חלקית' : `${r.combos.length} צירופים הושלמו, וכל הקצוות התקבלו` : r.status === 'mismatch' ? 'פער בין שני המנועים' : 'האנליזה לא הושלמה'}</b><span>{r.status === 'ok' ? `${engine}, בהשוואה ל-${r.check}` : r.reasons.join('. ')}</span></div>
    {why.length > 0 && <ul className="dots">{why.slice(0, 8).map(([t, l]) => <li key={t}>{t}<br /><small>{l.length === 1 ? 'צירוף' : `${l.length} צירופים:`} <bdi dir="ltr">{l.slice(0, 6).map((c) => c.id).join(', ')}</bdi>{l.length > 6 && ` ועוד ${l.length - 6}`}</small></li>)}{why.length > 8 && <li>ועוד {why.length - 8} סיבות</li>}</ul>}
    {bad.some((c) => c.member) && <Btn small onClick={() => select([...new Set(bad.flatMap((c) => c.member ?? []))])}>סימון האלמנטים שקרסו</Btn>}
    {(r.status === 'ok' || half) && <table><tbody>
      {dr && <tr><td>היסט מרבי של ראש עמוד, בשירות<br /><small>{dr.id}: {dr.text}</small></td><td><b dir="ltr">{by(dr.drift)}</b></td></tr>}
      {am && <tr><td>הגברת סדר שני מרבית, בתזוזה<br /><small>{am.id}: {am.text}</small></td><td><b dir="ltr">{am.amp.toFixed(2)}</b></td></tr>}
      <tr><td>פער מרבי בין המנועים</td><td style={{ whiteSpace: 'nowrap' }}><span dir="ltr">{mx('N').toFixed(2)} kN<br />{mx('M').toFixed(2)} kNm<br />{mx('d').toFixed(1)} mm</span></td></tr>
    </tbody></table>}
    <details><summary>כל הצירופים</summary><div className="scroll"><table><thead><tr><th>צירוף</th><th>תזוזה, מ״מ</th><th>היסט</th><th>הרכב</th></tr></thead><tbody>{r.combos.map((c) => <tr key={c.id} className={c.ok ? '' : 'bad'}><td><b dir="ltr">{c.id}</b></td><td>{c.ok ? c.d.toFixed(0) : 'נכשל'}</td><td dir="ltr">{c.ok && !c.only ? by(c.drift) : ''}</td><td>{c.text}</td></tr>)}</tbody></table></div></details>
    <details><summary>עומסים והנחות</summary><ul className="dots">{[...r.facts, ...r.notes].map((x) => <li key={x}>{x}</li>)}</ul></details>
  </Section>;
}
