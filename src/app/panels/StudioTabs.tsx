import {useCuration,allowedForAutomatic} from '../catalog-curation';
import { useEffect, useId, useMemo, useState } from 'react';
import { BOLT_SIZES } from '../../connect/builder';
import { allVars, compVars, surfaces, VAR_HELP } from '../../connect/comps';
import { altId, altJob, type Alt } from '../../connect/alternatives';
import { hasForces, usable, type Alternative } from '../../connect/design';
import type { JointState } from '../../connect/engine';
import { anchor, PUT_NAME, type PutKind } from '../../connect/place';
import { evalExpr, type Vars } from '../../core/expr';
import { takeFresh } from '../view/fresh';
import type { CompBolts, CompPlate, ConnChoice, JointComp, JointVar, Val } from '../../model/types';
import * as A from '../actions';
import { startAlt } from '../altRun';
import { shared } from '../library';
import { setUi, useStore } from '../store';
import { pct } from '../ui/text';
import { Btn, Check, Field, ProfilePick, Section, Select, Text } from '../ui/kit';

/** שדה מידה שמקבל מספר או נוסחה, ומציג את התוצאה */
export function Formula({ label, value, vars, onChange, unit = 'מ״מ', simple = false }: { label: string; value: Val; vars: Vars; onChange: (v: Val) => void; unit?: string; /** מציג מספר בלבד, גם כשמאחוריו נוסחה */ simple?: boolean }) {
  if (simple && typeof value === 'string') { try { value = Math.round(evalExpr(value, vars) * 10) / 10; } catch { /* נוסחה שבורה מוצגת כמו שהיא */ } }
  const id = useId(), [t, setT] = useState(String(value)); useEffect(() => setT(String(value)), [value]);
  const s = t.trim(), plain = /^-?\d+(\.\d+)?$/.test(s); let shown = '', bad = '';
  try { const x = evalExpr(plain ? Number(s) : s, vars); shown = plain ? unit : `= ${Math.round(x * 10) / 10}`; } catch (e) { bad = (e as Error).message; }
  const put = () => { if (!bad && s !== String(value)) onChange(plain ? Number(s) : s); };
  return <Field label={label} id={id}><span className={`num fx ${bad ? 'bad' : ''}`}><input id={id} dir="ltr" value={t} spellCheck={false} aria-invalid={!!bad} onChange={(e) => setT(e.target.value)} onBlur={() => (bad ? setT(String(value)) : put())} onKeyDown={(e) => { if (e.key === 'Enter') put(); else if (e.key === 'Escape') { e.stopPropagation(); setT(String(value)); } }} /><em dir="ltr">{bad ? '' : shown}</em>{bad && <b role="alert">{bad}</b>}</span></Field>;
}

const KIND = { plate: 'פלטה', angle: 'זוויתן', bolts: 'ברגים', stiff: 'צלעות בין אגפים' } as const;
const NEW: { label: string; make: (id: string, j: JointState, c: ConnChoice) => JointComp }[] = [
  { label: 'פלטה', make: (id, j) => ({ id, name: 'פלטה', k: 'plate', on: j.site.main && near(j) ? 'main.near' : 'sec.a', mode: near(j) ? 'stand' : 'flat', shape: 'rect', x: 0, y: near(j) ? 'tw/2+5' : 0, w: 160, h: near(j) ? 'gap+100' : 100, t: 10, rot: 0, a: 5 }) },
  { label: 'צלע', make: (id, _, c) => ({ id, name: 'צלע', k: 'plate', on: 'sec.top', mode: 'stand', shape: 'rib', x: c.type === 'custom' && !c.comps?.length ? 'gap+50' : 'h', y: 0, w: 100, h: 80, t: 8, rot: 0, snip: 12, a: 4 }) },
  { label: 'ברגים', make: (id, _, c) => { const p = c.comps?.filter((q) => q.k === 'plate').pop(); return { id, name: 'ברגים', k: 'bolts', on: p ? `${p.id}+` : 'sec.a', x: 0, y: p && p.k === 'plate' && p.mode === 'stand' ? `${p.id}.h-50` : 0, nx: 2, ny: 1, px: 'r5(3*d0)', py: 'r5(3*d0)', d: 'd', loc: 'site' }; } },
  { label: 'זוויתן', make: (id, j) => ({ id, name: 'זוויתן', k: 'angle', on: near(j) ? 'main.near' : 'sec.a', profile: 'L80x8', len: 100, x: 0, y: 0, rot: 0, a: 4 }) },
  { label: 'צלעות בין אגפים', make: (id, j) => ({ id, name: 'צלעות', k: 'stiff', on: j.site.main ? 'main' : 'sec', x: 0, t: 8, a: 4, sides: 'both' }) },
];
const near = (j: JointState) => !!j.site.main && !['apex', 'splice'].includes(j.family);
const SHAPE = [{ v: 'rect', label: 'מלבן' }, { v: 'tri', label: 'משולש' }, { v: 'rib', label: 'צלע עם אף' }, { v: 'round', label: 'עיגול' }, { v: 'free', label: 'מתאר חופשי' }] as const;

const TOOL: { k: PutKind; d: string }[] = [{ k: 'stand', d: 'M3 27H37M20 27V6M17 27V6H23V27' }, { k: 'flat', d: 'M3 27H37M10 27V22H30V27' }, { k: 'rib', d: 'M3 27H37M12 27V6H16L32 23V27' }, { k: 'bolts', d: 'M13 8a4 4 0 1 0 .1 0M27 8a4 4 0 1 0 .1 0M13 20a4 4 0 1 0 .1 0M27 20a4 4 0 1 0 .1 0' }, { k: 'angle', d: 'M10 5V27H32V22H15V5Z' }, { k: 'stiff', d: 'M6 5H34M6 27H34M20 5V27M12 5V27M28 5V27' }];
const OLD: Record<PutKind, string> = { stand: 'פלטה', flat: 'פלטה', rib: 'צלע', bolts: 'ברגים', angle: 'זוויתן', stiff: 'צלעות בין אגפים' };
const HOW: Record<PutKind, string> = { stand: 'לוחצים על המשטח שהפלטה מרותכת אליו.', flat: 'לוחצים על המשטח שהפלטה מונחת עליו.', rib: 'לוחצים על המשטח שהצלע מרותכת אליו.', bolts: 'לוחצים על הפלטה או על הפרופיל שהברגים עוברים בו.', angle: 'לוחצים על המשטח שהזוויתן מחובר אליו.', stiff: 'לוחצים על האלמנט, במקום שבו נדרש מקשח.' };
/** הנחה בלחיצה על המודל. במקום שבו אין מודל ללחוץ עליו, החלק מתווסף במקום המוצע */
export function CompsTab({ j, ed, place = false }: { j: JointState; ed: A.Editor; place?: boolean }) {
  const tool = useStore((s) => s.ui.put); useEffect(() => { if (!place) return; setUi({ build: 'move' }); return () => setUi({ build: false, put: null }); }, [place, j.id]);
  const partId = useStore((s) => s.ui.partId), c = ed.c, comps = c?.comps ?? [], vars = c?.vars ?? [], [sel, setSel] = useState<string | null>(null);
  const v = useMemo(() => compVars(j.site, j.params, c ?? undefined), [j, c]), surf = useMemo(() => (j.b ? surfaces(j.b) : []), [j]), errs = j.b?.compErrors ?? {}, vErr = allVars(j.site, j.params, c ?? undefined).err;
  // בחירה בתלת-ממד פותחת את הרכיב
  useEffect(() => { const k = partId?.split('#')[1]?.replace(/['.].*$/, ''); if (k && comps.some((q) => q.id === k)) setSel(k); }, [partId]);
  useEffect(() => { const k = takeFresh(); if (k) setSel(k); }, [comps.length]);
  if (!c) return <p className="note">בוחרים קודם סוג מחבר.</p>;
  const free = (l: string) => { const used = new Set([...comps.map((q) => q.id), ...j.plates.map((q) => q.key), ...(j.b?.boltRefs ?? []).map((q) => q.key.split('.')[0]!)]); let n = 1; while (used.has(`${l}${n}`)) n++; return `${l}${n}`; };
  const addKind = (k: PutKind) => { add(NEW.find((n) => n.label === OLD[k])!, k); setUi({ put: null }); }, add = (n: (typeof NEW)[number], k: PutKind) => { const id = free({ פלטה: 'P', צלע: 'R', ברגים: 'K', זוויתן: 'A' }[n.label] ?? 'S'); const made = n.make(id, j, c), q = made.k === 'plate' && k === 'flat' && made.mode !== 'flat' ? { ...made, on: 'sec.a', mode: 'flat' as const, y: 0, h: 100 } : made; ed.patch((x) => A.withComp(x, q)); setSel(id); }, cur = comps.find((q) => q.id === sel);
  const setVar = (i: number, q: JointVar | null) => ed.patch((x) => ({ ...x, vars: q ? (i < vars.length ? vars.map((z, n) => (n === i ? q : z)) : [...vars, q]) : vars.filter((_, n) => n !== i) }), q ? `var-${j.id}-${i}` : '');
  const freeVar = () => { for (const l of 'uvwxyzkqs') if (v[l] === undefined) return l; let n = 1; while (v[`k${n}`] !== undefined) n++; return `k${n}`; };
  return <>
    <Section title="הוספת חלק">
      <div className="tools6" role="group" aria-label="הוספת חלק">{TOOL.map((t) => <button type="button" key={t.k} aria-pressed={tool === t.k} onClick={() => (place ? setUi({ put: tool === t.k ? null : t.k }) : addKind(t.k))}><svg viewBox="0 0 40 32" aria-hidden><path d={t.d} /></svg>{PUT_NAME[t.k]}</button>)}</div>
      {place && tool ? <div className="put" role="status"><p>{HOW[tool]}</p><Btn small onClick={() => addKind(tool)}>הנחה במקום המוצע</Btn><Btn small kind="ghost" onClick={() => setUi({ put: null })}>ביטול</Btn></div>
        : place && comps.length > 0 && <p className="note">גוררים חלק על המודל כדי להזיז אותו. המיקום נצמד ל-5 מ״מ.</p>}
    </Section>
    {comps.length > 0 && <Section title={`חלקים שהוספו (${comps.length})`}>
      <ul className="list">{comps.map((q) => <li key={q.id} className={sel === q.id ? 'cur' : ''}><button type="button" onClick={() => { setSel(sel === q.id ? null : q.id); const m = j.b?.parts.find((x) => x.partKey?.replace(/['.].*$/, '') === q.id); setUi({ partId: sel === q.id ? null : m?.id ?? null }); }}><b>{q.name}</b><small>{KIND[q.k]} {q.id}</small>{errs[q.id] && <em className="bad-t">שגיאה</em>}</button><button type="button" className="x" aria-label={`מחיקת ${q.name} ${q.id}`} onClick={() => ed.patch((x) => A.withoutComp(x, q.id))}>✕</button></li>)}</ul>
    </Section>}
    {cur && <CompForm key={cur.id} j={j} ed={ed} q={cur} v={v} surf={surf.filter((s) => !s.key.startsWith(`${cur.id}+`) && !s.key.startsWith(`${cur.id}-`))} err={errs[cur.id]} holes={place} onDone={() => setSel(null)} onCopy={() => { const id = free(cur.id.replace(/\d+$/, '')); const s = cur.k === 'stiff' ? `${cur.on}.a` : cur.on; ed.patch((x) => A.withComp(x, { ...structuredClone(cur), id, x: anchor(s, 'x', num(cur.x, v) + 50, v, comps) } as JointComp)); setSel(id); }} onDelete={() => { ed.patch((x) => A.withoutComp(x, cur.id)); setSel(null); setUi({ partId: null }); }} />}
    <Section title={vars.length ? `נוסחאות ופרמטרים (${vars.length})` : 'נוסחאות ופרמטרים, למתקדמים'} open={false}>
      {vars.map((q, i) => <div className="var" key={i}><Formula label={`${q.label || 'פרמטר'} (${q.name})`} value={q.expr} vars={v} unit="" onChange={(x) => setVar(i, { ...q, expr: x })} /><button type="button" className="x" aria-label={`מחיקת הפרמטר ${q.name}`} onClick={() => setVar(i, null)}>✕</button>{vErr[q.name] && <p className="bad-t">{vErr[q.name]}</p>}</div>)}
      <NewVar used={v} suggest={freeVar()} onAdd={(q) => setVar(vars.length, q)} />
      <details><summary>מה אפשר לכתוב בנוסחה</summary><dl className="help">{VAR_HELP.map(([k, t]) => <div key={k}><dt dir="ltr">{k}</dt><dd>{t}</dd></div>)}</dl></details>
    </Section>
  </>;
}
function NewVar({ used, suggest, onAdd }: { used: Vars; suggest: string; onAdd: (q: JointVar) => void }) {
  const [open, setOpen] = useState(false), [n, setN] = useState(''), [l, setL] = useState(''), name = n.trim() || suggest, bad = !/^[A-Za-z][A-Za-z0-9_]*$/.test(name) ? 'שם באותיות אנגליות וספרות' : used[name] !== undefined && name !== 'gap' ? 'השם תפוס' : '';
  if (!open) return <div className="chips"><Btn small onClick={() => setOpen(true)}>+ פרמטר</Btn></div>;
  return <form className="newvar" onSubmit={(e) => { e.preventDefault(); if (bad) return; onAdd({ name, label: l.trim(), expr: 100 }); setOpen(false); setN(''); setL(''); }}><input className="txt" autoFocus placeholder="תיאור, למשל אורך הצלע" aria-label="תיאור הפרמטר" value={l} onChange={(e) => setL(e.target.value)} /><input className="txt" dir="ltr" placeholder={suggest} aria-label="שם הפרמטר בנוסחה" value={n} onChange={(e) => setN(e.target.value)} /><button className="btn main small" disabled={!!bad}>הוספה</button>{bad && <p className="bad-t">{bad}</p>}</form>;
}

let advanced = false;
const num = (x: Val, v: Vars): number => { try { return evalExpr(x, v); } catch { return 0; } };
function CompForm({ j, ed, q, v, surf, err, holes, onDone, onCopy, onDelete }: { j: JointState; ed: A.Editor; q: JointComp; v: Vars; surf: { key: string; name: string }[]; err: string | undefined; holes: boolean; onDone: () => void; onCopy: () => void; onDelete: () => void }) {
  const build = useStore((s) => s.ui.build);
  const put = (x: Partial<JointComp>, k = '') => ed.patch((c) => A.withComp(c, { ...q, ...x } as JointComp), k ? `cp-${j.id}-${q.id}-${k}` : ''), [adv, setAdvState] = useState(advanced), setAdv = (x: boolean) => { advanced = x; setAdvState(x); }, comps = ed.c?.comps ?? [];
  const F = (k: string, label: string, unit?: string) => <Formula key={k} label={label} simple={!adv} value={(q as unknown as Record<string, Val>)[k] ?? 0} vars={v} {...(unit !== undefined ? { unit } : {})} onChange={(x) => put({ [k]: (k === 'x' || k === 'y') && typeof x === 'number' && !adv ? anchor(q.k === 'stiff' ? `${q.on}.a` : q.on, k, x, v, comps, true) : x } as Partial<JointComp>, k)} />;
  const on = q.k !== 'stiff' && <Select label="על המשטח" value={q.on} options={[...(surf.some((s) => s.key === q.on) ? [] : [{ v: q.on, label: `${q.on} (לא קיים כאן)` }]), ...surf.map((s) => ({ v: s.key, label: s.name }))]} onChange={(x) => put({ on: x } as Partial<JointComp>)} />;
  const both = q.k !== 'stiff' && <Check label="גם על המשטח הנגדי" value={!!q.both} onChange={(x) => put({ both: x } as Partial<JointComp>)} />;
  const plate = (c: CompPlate) => <>
    <Select label="הנחה" value={c.mode} options={[{ v: 'stand', label: 'ניצבת למשטח' }, { v: 'flat', label: 'שוכבת על המשטח' }]} onChange={(x) => put({ mode: x })} />
    <Select label="צורה" value={c.shape} options={[...SHAPE]} onChange={(x) => put({ shape: x, ...(x==='free'&&!c.pts?{pts:[[-num(c.w,v)/2,c.mode==='stand'?0:-num(c.h,v)/2],[num(c.w,v)/2,c.mode==='stand'?0:-num(c.h,v)/2],[num(c.w,v)/2,c.mode==='stand'?num(c.h,v):num(c.h,v)/2],[-num(c.w,v)/2,c.mode==='stand'?num(c.h,v):num(c.h,v)/2]]}: {}) })} />
    <div className="grid2">{F('w', c.shape === 'round' ? 'קוטר' : c.mode === 'stand' ? 'אורך הבסיס' : 'רוחב')}{c.shape !== 'round' && F('h', c.mode === 'stand' ? 'בליטה' : 'גובה')}{F('t', 'עובי')}{F('a', 'גרון ריתוך')}{F('x', 'מיקום לאורך')}{F('y', 'מיקום לרוחב')}{F('rot', 'סיבוב', '°')}{c.shape !== 'round' && F('snip', 'קיטום פינה')}{F('n', 'כמות', '')}{F('step', 'מרווח')}</div>{c.shape==='free'&&<ContourForm points={c.pts??[]} vars={v} onChange={pts=>put({pts})}/>}</>;
  const bolts = (c: CompBolts) => <><div className="grid2">{F('nx', 'ברגים לאורך', '')}{F('ny', 'ברגים לרוחב', '')}{F('px', 'מרווח לאורך')}{F('py', 'מרווח לרוחב')}{F('x', 'מיקום לאורך')}{F('y', 'מיקום לרוחב')}</div>
    <Select label="בורג" value={BOLT_SIZES.map(String).includes(String(c.d)) ? String(c.d) : 'd'} options={[{ v: 'd', label: `לפי הפרט (M${v.d ?? ''})` }, ...BOLT_SIZES.map((b) => ({ v: String(b), label: `M${b}` }))]} onChange={(x) => put({ d: x === 'd' ? 'd' : Number(x) })} />
    <Select label="הרכבה" value={c.loc} options={[{ v: 'site', label: 'באתר' }, { v: 'shop', label: 'במפעל' }]} onChange={(x) => put({ loc: x })} /><Check label="בורג עובר דרך צינור" value={!!c.through} onChange={(x) => put({ through: x })} /></>;
  return <Section title={`${q.name} ${q.id}`} extra={<button type="button" className="lnk" onClick={onDone}>סגירה</button>}>
    {err && <p className="bad-t">{err}</p>}
    <div className="chips">{'rot' in q && <Btn small onClick={() => put({ rot: (num(q.rot, v) + 90) % 360 } as Partial<JointComp>)}>סיבוב 90°</Btn>}<Btn small onClick={onCopy}>שכפול</Btn>{q.k === 'plate' && holes && <Btn small on={build === 'holes'} onClick={() => setUi({ build: build === 'holes' ? 'move' : 'holes' })}>קדחים ופינות</Btn>}<Btn small kind="danger" onClick={onDelete}>מחיקה</Btn></div>
    <Text label="שם" value={q.name} onChange={(x) => put({ name: x.trim() || KIND[q.k] })} />{on}
    {q.k === 'plate' ? plate({ ...q, snip: q.snip ?? 0, n: q.n ?? 1, step: q.step ?? 0 }) : q.k === 'bolts' ? bolts(q) : q.k === 'angle' ? <><ProfilePick label="פרופיל" value={q.profile} families={['L']} onChange={(x) => put({ profile: x })} /><div className="grid2">{F('len', 'אורך')}{F('a', 'גרון ריתוך')}{F('x', 'מיקום לאורך')}{F('y', 'מיקום לרוחב')}{F('rot', 'סיבוב', '°')}</div></>
      : <><Select label="באלמנט" value={q.on} options={[...(j.site.main ? [{ v: 'main' as const, label: 'הנושא' }] : []), { v: 'sec' as const, label: 'האלמנט המחובר' }]} onChange={(x) => put({ on: x })} /><Select label="צד" value={q.sides} options={[{ v: 'both', label: 'שני הצדדים' }, { v: 'a', label: 'צד א' }, { v: 'b', label: 'צד ב' }]} onChange={(x) => put({ sides: x })} /><div className="grid2">{F('x', 'מיקום לאורך האלמנט')}{F('t', 'עובי')}{F('a', 'גרון ריתוך')}</div></>}
    {both}
    {adv&&<Formula label="תנאי קיום (0=מוסתר, 1=פעיל)" value={q.when??1} vars={v} unit="" onChange={x=>put({when:x})}/>}
    <Check label="הצגת נוסחאות" value={adv} onChange={setAdv} hint="לפרט שמידותיו נגזרות מהפרופיל" />
  </Section>;
}

const SORT = [{ v: 'util', label: 'ניצול' }, { v: 'plateKg', label: 'משקל פלטות' }, { v: 'bolts', label: 'מספר ברגים' }, { v: 'weldM', label: 'אורך ריתוך' }] as const;
/** חלופות שכבר חושבו, לפי סביבת הצומת ולפי הפרט. החזרה לצומת מיידית, ועריכה מחשבת רק את מה שהשתנה */
const seen = new Map<string, Map<string, Alt>>();
/** כל החלופות לצומת, מותאמות לכוחות שלו ושל הצמתים הזהים. מחושבות ברקע אחת אחת, והמסך נשאר פעיל. */
export function useAlternatives(j: JointState | undefined, on = true): { rows: Alt[]; left: number; loaded: boolean; group: number } {
  const prefs=useCuration(),p = useStore((s) => s.p), m = useStore((s) => s.m), valid = !!j && usable(m, j), id = j?.id ?? '', same = useMemo(() => (id ? A.similar(id) : []), [m, id]), loaded = !!j && hasForces(p, id, valid), [out, setOut] = useState<{ id: string; rows: Alt[]; left: number }>({ id: '', rows: [], left: 1 });
  useEffect(() => {
    if (!on || !j) return; let stop = () => {};
    const t = setTimeout(() => {
      const { job, env } = altJob(p, m.joints, id, same, valid, shared()), done = seen.get(env) ?? new Map<string, Alt>(), allowed=job.list.filter(c=>allowedForAutomatic(prefs,c.kind==='type'?'type:'+c.key:c.key)), all = allowed.map(altId), todo = allowed.filter((_, i) => !done.has(all[i]!));
      seen.delete(env); seen.set(env, done); if (seen.size > 24) seen.delete(seen.keys().next().value!);
      const show = (end = false) => { const rows = all.flatMap((k) => done.get(k) ?? []); setOut({ id, rows, left: end ? 0 : all.length - rows.length }); }; show();
      let i = 0; if (todo.length) stop = startAlt({ ...job, list: todo }, (x) => { if (x) done.set(altId(todo[i++]!), x); show(!x); });
    }, 30);
    return () => { clearTimeout(t); stop(); };
  }, [p, m, id, on,prefs]);
  const mine = out.id === id ? out : { rows: [], left: 1 }, isNow = (x: Alt) => (x.kind === 'type' ? j?.type?.key === x.key && !j.choice?.label : !!j?.choice?.label && j.choice.label === x.name);
  return { rows: useMemo(() => mine.rows.map((x) => ({ ...x, current: isNow(x) })), [out, id, j]), left: mine.left, loaded, group: same.filter((x) => hasForces(p, x, valid)).length };
}
export function CompareTab({ j }: { j: JointState }) {
  const { rows, left, loaded, group } = useAlternatives(j), [sort, setSort] = useState<(typeof SORT)[number]['v']>('plateKg'), [bad, setBad] = useState(false);
  const rank = { ok: 0, open: 1, fail: 2 }, num = (r: Alternative) => (sort === 'util' ? -(r.util ?? -1) : r[sort]), good = rows.filter((r) => r.state !== 'fail').sort((a, b) => rank[a.state] - rank[b.state] || num(a) - num(b)), fail = rows.filter((r) => r.state === 'fail');
  return <Section title="השוואת חלופות">
    {!loaded && <p className="note">בלי כוחות משווים כמויות בלבד. אחרי הזנת כוחות בלשונית חוזק כל חלופה מותאמת אליהם.</p>}
    {loaded && group > 0 && <p className="note">כל חלופה מותאמת גם לכוחות של {group} הצמתים הזהים, והניצול הוא הגבוה מביניהם.</p>}
    <Select label="מיון לפי" value={sort} options={[...SORT]} onChange={setSort} />
    {left > 0 && <p className="note" role="status">מחשב, נותרו {left}…</p>}
    <ul className="alts">{good.map((r) => <li key={r.key} className={r.current ? 'cur' : ''}><div><b>{r.name}</b>{r.current && <span className="tag">הנוכחי</span>}{r.util !== null ? <em className={r.util > 0.9 ? 'hot' : ''}>{pct(r.util)}</em> : <em className="na">{loaded ? 'אין מסקנה' : ''}</em>}</div>
      <p>{[r.bolts ? `${r.bolts} ברגים ${r.sizes}` : 'בלי ברגים', `פלטות ${r.plateKg} ק״ג`, `ריתוך ${r.weldM} מ׳`].join(' · ')}</p>{r.state === 'open' && loaded && <p>{r.note}</p>}
      <Btn small onClick={() => A.setJoint([j.id], structuredClone(r.choice))}>{r.current ? 'החלת ההתאמה' : 'בחירה'}</Btn></li>)}</ul>
    {fail.length > 0 && <><button type="button" className="lnk" aria-expanded={bad} onClick={() => setBad(!bad)}>{fail.length} חלופות לא מתאימות</button>{bad && <ul className="alts">{fail.map((r) => <li key={r.key}><div><b>{r.name}</b></div><p>{r.note}</p></li>)}</ul>}</>}
    {loaded && <p className="note">הניצול הוא במה שנבדק בכל סוג. טרום-תכן, לאשר מול מהנדס.</p>}
  </Section>;
}

/** Formula-driven polygon coordinates. The same points are consumed by outline() and the production model. */
function ContourForm({points,vars,onChange}:{points:[Val,Val][];vars:Vars;onChange:(p:[Val,Val][])=>void}){
 const [selected,setSelected]=useState(0);
 const out=points.map(q=>[num(q[0],vars),num(q[1],vars)] as const),xs=out.map(q=>q[0]),ys=out.map(q=>q[1]),x0=Math.min(...xs,0),x1=Math.max(...xs,0),y0=Math.min(...ys,0),y1=Math.max(...ys,0),d=Math.max(x1-x0,y1-y0,1),pad=d*.12,at=(x:number,y:number)=>[x,-y];
 const cur=points[selected];
 return <div className="rw-contour"><svg viewBox={`${x0-pad} ${-y1-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`} role="img" aria-label="תצוגת מתאר הפלטה"><path d={`M ${x0-pad} 0 H ${x1+pad} M 0 ${-y1-pad} V ${-y0+pad}`} className="axis"/><polygon points={out.map(q=>at(q[0],q[1]).join(',')).join(' ')}/>{out.map((q,i)=><g key={i} onClick={()=>setSelected(i)} role="button" aria-label={`נקודה ${i+1}`} tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')setSelected(i)}}><circle cx={q[0]} cy={-q[1]} r={d*.025} className={selected===i?'selected':''}/><text x={q[0]+d*.04} y={-q[1]-d*.035} fontSize={d*.05}>{i+1}</text></g>)}</svg>
 <div className="chips">{points.map((_,i)=><Btn small key={i} on={i===selected} onClick={()=>setSelected(i)}>{i+1}</Btn>)}</div>{cur&&<div className="grid2"><Formula key={selected+'x'} label="X" value={cur[0]} vars={vars} onChange={x=>onChange(points.map((p,i)=>i===selected?[x,p[1]]:p))}/><Formula key={selected+'y'} label="Y" value={cur[1]} vars={vars} onChange={y=>onChange(points.map((p,i)=>i===selected?[p[0],y]:p))}/></div>}
 <div className="chips"><Btn small disabled={points.length>=60} onClick={()=>{const a=out[selected]??[0,0],b=out[(selected+1)%out.length]??[20,20];onChange([...points.slice(0,selected+1),[Math.round((a[0]+b[0])/2),Math.round((a[1]+b[1])/2)],...points.slice(selected+1)]);setSelected(selected+1)}}>+ נקודה בין קודקודים</Btn><Btn small disabled={points.length<=3} onClick={()=>{onChange(points.filter((_,i)=>i!==selected));setSelected(Math.max(0,selected-1))}}>מחק נקודה</Btn></div></div>;
}
