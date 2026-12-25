import { useEffect, useMemo, useState } from 'react';
import { withBasis } from '../../checks/code';
import type { JointState } from '../../connect/engine';
import { detailKey, isStudio, STUDIO_TYPES } from '../../connect/studio';
import { chooseStudio, compute, loadForm, openEditor, probeConnector, patchIntent, setIntentOption, setIntentParam, sizeStudio, stale, computeStale, useLink, type FormParam } from '../connector';
import { useStore } from '../store';
import { TypeIcon } from './JointPanel';
import { Btn, Check, Num, Section, Select } from '../ui/kit';

const ICON: Record<string, string> = { 's.knee': 'haunch', 's.fin': 'fin', 's.beam': 'shearPlate', 's.ridge': 'apexPlate', 's.splice': 'splicePlate', 's.base': 'base4', 's.diagonal': 'gussetTongue', 's.bframe': 'gussetTongue', 's.purlin': 'cleatPlate', 's.purlinrhs': 'cleatPlate' };
/** פרטים מהמחולל שהגאומטריה או הכוחות שלהם השתנו */
export function StudioStale() {
  const m = useStore((s) => s.m), link = useLink(), [busy, setBusy] = useState(false), ids = useMemo(() => stale(), [m]), n = ids.length, why = [...new Set(ids.flatMap((id) => link.errors[id] ?? []))]; if (!n) return null;
  return <div className="alert"><b>{n === 1 ? 'פרט אחד מהמחולל דורש חישוב' : `${n} פרטים מהמחולל דורשים חישוב`}</b><p>הגאומטריה, הכוחות או החומר השתנו מאז החישוב הקודם.{link.state === 'off' ? ` ${link.why}` : ''}</p>{why.length > 0 && <ul className="refused">{why.slice(0, 4).map((w) => <li key={w}>{w}</li>)}</ul>}<Btn small kind="main" busy={busy} disabled={busy} onClick={() => { setBusy(true); void computeStale().finally(() => setBusy(false)); }}>חישוב כולם במחולל</Btn></div>;
}
/** פרטים ממחולל המחברים, בתוך הסטודיו של הצומת */
export function ConnectorBox({ j }: { j: JointState }) {
  const link = useLink(), p = useStore((s) => s.p), types = STUDIO_TYPES.filter((t) => t.families.includes(j.family)), choice = p.joints[j.id] ?? p.rules[j.family], on = isStudio(choice?.type) ? choice : undefined;
  const key = on?.studio ? withBasis(p.basis, () => { try { return detailKey(j.site, on.studio!); } catch { return ''; } }) : '', d = key ? p.details?.[key] : undefined, form = key ? link.forms[key] : undefined, busy = link.busy.includes(j.id), err = link.errors[j.id];
  useEffect(() => { void probeConnector(); }, []);
  useEffect(() => { if (on && d && !form && link.state === 'on') void loadForm(j.id); }, [key, !!d, !!form, link.state]);
  if (!types.length) return null; const fit = types.filter((t) => !t.fits(j.site)), no = types.filter((t) => t.fits(j.site)), groups = new Map<string, FormParam[]>(); for (const q of form?.params ?? []) groups.set(q.g, [...(groups.get(q.g) ?? []), q]);
  const mine = on?.studio?.params ?? {};
  return <Section title="ממחולל המחברים" open={!!on} extra={<span className="tag">{link.state === 'on' ? 'מחובר' : link.state === 'off' ? 'לא מחובר' : 'בודק'}</span>}>
    {link.state === 'off' && <p className="note">{link.why}</p>}
    <div className="types">{fit.map((t) => <button type="button" key={t.key} aria-pressed={on?.type === t.key} disabled={busy || (link.state !== 'on' && on?.type !== t.key)} title={t.desc} onClick={() => on?.type !== t.key && void chooseStudio(j.id, t.key)}><TypeIcon k={ICON[t.key] ?? ''} /><b>{t.name}</b><small>{t.desc}</small></button>)}</div>
    {no.length > 0 && <details className="unfit"><summary>לא מתאימים לצומת הזה ({no.length})</summary><ul>{no.map((t) => <li key={t.key}><b>{t.name}</b> {t.fits(j.site)}</li>)}</ul></details>}
    {busy && <p className="note" role="status">המחולל מחשב את הפרט…</p>}{err && <div className="alert bad" role="alert"><b>המחולל לא קיבל את הצומת</b><p>{err}</p></div>}
    {on && <><div className="chips"><Btn small kind="main" disabled={busy || link.state !== 'on'} onClick={() => openEditor(j.id)}>עריכה מלאה במחולל</Btn><Btn small disabled={busy || link.state !== 'on'} onClick={() => void compute([j.id])}>חישוב מחדש</Btn><Btn small disabled={busy || link.state !== 'on' || !j.report || !!on.studio?.model} onClick={() => void sizeStudio(j.id)}>התאמה לכוחות</Btn></div>
      {on.studio?.model && <p className="note">מבנה הפרט נערך ידנית. הגאומטריה מועברת, והחוזק אינו מסוכם כאן.</p>}
      {form && !on.studio?.model && form.options.map((o) => <Select key={o.k} label={o.l} value={JSON.stringify(o.v)} options={o.choices.map(([v, l]) => ({ v: JSON.stringify(v), label: l }))} onChange={(v) => void setIntentOption(j.id, o.k, JSON.parse(v) as never)} />)}
      {form && [...groups].map(([g, l]) => <div key={g}><h4 className="sub">{g}</h4>{l.map((q) => q.choices ? <Select key={q.k} label={q.l} value={String(q.v)} options={q.choices.map((c) => ({ v: String(c), label: `${q.unit === 'M' ? 'M' : ''}${c}` }))} onChange={(v) => void setIntentParam(j.id, q.k, Number(v))} changed={q.k in mine} onReset={() => void setIntentParam(j.id, q.k, undefined)} />
        : <Num key={q.k} label={q.l} unit={q.unit === 'מ"מ' ? 'מ״מ' : q.unit} value={q.v} {...(q.min !== undefined ? { min: q.min } : {})} {...(q.max !== undefined ? { max: q.max } : {})} onChange={(v) => v !== undefined && void setIntentParam(j.id, q.k, v)} changed={q.k in mine} onReset={() => void setIntentParam(j.id, q.k, undefined)} />)}</div>)}
      {j.family === 'base' && <Check label="דסקיות מרותכות, העוגנים נושאים גזירה" value={on.studio?.design?.washers === true} onChange={(v) => void patchIntent(j.id, (i) => ({ ...i, design: { ...i.design, washers: v } }))} hint="ריתוך באתר אחרי הפילוס. בלי זה הגזירה נישאת בחיכוך בלבד" />}
      {on.type === 's.purlinrhs' && <Num label="גרון אפקטיבי בפינה מעוגלת, מניסוי ריתוך" optional min={3} max={15} step={0.5} value={on.studio?.design?.a_flare as number | undefined} onChange={(v) => void patchIntent(j.id, (i) => { const { a_flare: _, ...r } = i.design ?? {}; return { ...i, design: { ...r, ...(v !== undefined ? { a_flare: v } : {}) } }; })} />}
      {j.family === 'brace' && <><Num label="מקדם קריסה K לסכין, בלחיצה" unit="" optional min={0.5} max={3} step={0.05} value={on.studio?.design?.K as number | undefined} onChange={(v) => void patchIntent(j.id, (i) => { const { K: _, ...r } = i.design ?? {}; return { ...i, design: { ...r, ...(v !== undefined ? { K: v } : {}) } }; })} />
        <Check label="מרווחים בין הפלטות נסגרים בהידוק" value={on.studio?.design?.closed === true} onChange={(v) => void patchIntent(j.id, (i) => ({ ...i, design: { ...i.design, closed: v } }))} hint="באחריות המתכנן" /></>}
    </>}
  </Section>;
}
