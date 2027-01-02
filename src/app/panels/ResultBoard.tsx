import { useMemo } from 'react';
import { groupsOf, memberStates } from '../../checks/sizing';
import { dist } from '../../core/vec';
import { massPerMeter, tryProfile } from '../../profiles/library';
import { BANDS, bandOf, memberBand, OPEN } from '../results';
import { select, useStore } from '../store';
import { he, pct } from '../ui/text';

/** לוח התוצאות: מצב המבנה במבט אחד, ומה קובע בכל קבוצה. לחיצה מסמנת על המודל */
export function ResultBoard() {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), sel = useStore((s) => s.ui.sel);
  const d = useMemo(() => {
    const by = new Map<string, string[]>(); const st = memberStates(p, m); for (const e of m.elems) { const b = memberBand(st, m, { id: e.id, role: e.role }); if (b) by.set(b.k, [...(by.get(b.k) ?? []), e.id]); }
    const g = groupsOf(p, m).sort((a, b) => Number(b.state === 'fail') - Number(a.state === 'fail') || b.util - a.util), kg = m.elems.reduce((a, e) => { const q = tryProfile(e.profile); return a + (q ? (massPerMeter(q, 7850) * dist(e.a, e.b) * (e.twin ? 2 : 1)) / 1000 : 0); }, 0);
    const js = [...m.joints.values()].filter((j) => j.report), combos = p.forces?.report?.combos ?? [], drift = Math.max(0, ...combos.filter((c) => c.kind === 'sls' && c.ok && !c.only).map((c) => c.drift));
    return { by, g, kg, drift, lim: m.design.limits.drift, n: [...by.values()].reduce((a, l) => a + l.length, 0), jb: js.filter((j) => j.report!.status === 'fail').length, jo: js.filter((j) => j.report!.status === 'none').length, jn: js.length, done: combos.filter((c) => c.ok).length, all: combos.length };
  }, [p, m]);
  if (!d.n) return null; const bad = d.by.get('b4')?.length ?? 0, open = d.by.get('open')?.length ?? 0, over = d.drift > 1 / d.lim + 1e-9;
  return <section className="board27" aria-label="לוח תוצאות">
    <header className={bad || d.jb || over ? 'bad' : open || d.jo ? 'warn' : 'ok'}><b>{bad || d.jb ? [bad && `${bad} אלמנטים`, d.jb && `${d.jb} מחברים`].filter(Boolean).join(' ו-') + ' לא עומדים' : over ? 'ההיסט מעל הגבול' : open || d.jo ? `אין כשלים. ${open + d.jo} חלקים בלי מסקנה` : 'כל מה שנבדק עומד'}</b><small>{he(d.n)} אלמנטים, {he(d.jn)} מחברים, {d.done} מתוך {d.all} צירופים</small></header>
    <div className="stack27" role="img" aria-label="התפלגות הניצול">{[...BANDS, OPEN].map((b) => { const n = d.by.get(b.k)?.length ?? 0; return n > 0 && <i key={b.k} style={{ flexGrow: n, background: b.color }} title={`${b.name}: ${n}`} />; })}</div>
    <dl className="kpi27">
      <div><dt>היסט מרבי</dt><dd className={over ? 'bad' : ''} dir="ltr">{d.drift > 1e-5 ? `H/${Math.round(1 / d.drift)}` : '0'}</dd><small>גבול <bdi dir="ltr">H/{d.lim}</bdi></small></div>
      <div><dt>מחברים</dt><dd className={d.jb ? 'bad' : ''}>{d.jb || d.jo || d.jn}</dd><small>{d.jb ? 'לא עומדים' : d.jo ? 'בלי מסקנה' : 'עומדים'}{d.jb + d.jo > 0 && `, מתוך ${he(d.jn)}`}</small></div>
      <div><dt>משקל השלד</dt><dd>{he(d.kg / 1000, 1)}<em>טון</em></dd><small>בלי פלטות וברגים</small></div>
    </dl>
    <h3>מה קובע בכל קבוצה</h3>
    <ul className="gov27">{d.g.slice(0, 14).map((g) => { const c = g.state === 'open' ? OPEN : bandOf(g.state === 'fail' ? Math.max(g.util, 1.001) : g.util), on = g.members.length === sel.length && g.members.every((x) => sel.includes(x)); return <li key={g.id}><button type="button" aria-pressed={on} title="סימון במודל" onClick={() => select(on ? [] : g.members)}>
      <span className="g1"><b>{g.label}</b><bdi dir="ltr">{g.profile}</bdi><strong className={g.state === 'fail' ? 'bad' : ''}>{g.state === 'open' ? OPEN.name : pct(g.util)}</strong></span><i><u style={{ inlineSize: `${g.state === 'open' ? 100 : Math.min(100, g.util * 100)}%`, background: c.color }} /></i><small>{g.why}</small></button></li>; })}</ul>
  </section>;
}
