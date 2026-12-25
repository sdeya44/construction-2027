import { useEffect, useMemo, useState } from 'react';
import { fitsAt, KIND_LABEL, PROFILES, relation, relationAt, relationsOf, RELATIONS, sameAs, sample, targetsOf, type Fit, type Kind, type Target } from '../../connect/arrange';
import { aroundJoint, hasForces, onSite, quantities, usable, type Alternative } from '../../connect/design';
import { derive, type JointState } from '../../connect/engine';
import { partRows } from '../../connect/parts';
import { uid } from '../../core/ids';
import type { ConnChoice, LibraryItem, Project } from '../../model/types';
import * as A from '../actions';
import { get, openJoint, setUi, useStore, type LibView } from '../store';
import { Btn, ProfilePick, Seg } from '../ui/kit';
import { pct } from '../ui/text';
import { ParamFields, useLibrary } from './JointPanel';
import { DetailPic } from './DetailPic';
import { CompsTab, useAlternatives } from './StudioTabs';

/** פתיחת הספרייה. מצומת בפרויקט: כל הבחירות כבר מלאות, והפרטים נבדקים עם הכוחות שלו */
export function openLibrary(jointId: string | null = null) {
  const j = jointId ? get().m.joints.get(jointId) : undefined, r = j ? relationAt(j.site) : relation('beamColF'), like = j ?? [...get().m.joints.values()].find((x) => x.family === r.family && relationAt(x.site).key === r.key);
  setUi({ lib: { rel: r.key, pa: like?.site.sec.profile ?? r.pa, pb: like ? like.site.main?.profile ?? '' : r.pb, jointId: j?.id ?? null }, partId: null });
}
const ICON: Record<string, string> = {
  column: 'M16 3H28M16 29H28M22 3V29', beam: 'M4 10H40M4 22H40M4 10V22M40 10V22', purlin: 'M12 26H24V6H34', brace: 'M8 28L36 4', web: 'M4 6H40M4 28H40M8 28L22 6L36 28', fly: 'M6 6H38M22 6L10 28', hang: 'M6 6H38M6 26H38M22 6V26', found: 'M10 14H34V28H10ZM22 4V14', chord: 'M4 26H40M12 26L22 8L32 26',
  base: 'M22 2V24M12 24H32M6 30H38', cap: 'M4 9H40M22 9V30', colSplice: 'M22 2V14M22 18V30M16 14H28M16 18H28', beamColF: 'M12 2V30M18 2V30M18 16H40', beamColW: 'M6 4H38M6 28H38M22 4V28M22 16H40', beamBeam: 'M12 2V30M12 16H40', splice: 'M4 16H20M24 16H40M20 8V24M24 8V24', apex: 'M4 24L22 9L40 24M22 4V16', beamOver: 'M4 11H40M22 15V30M16 15H28',
  purlinBeam: 'M4 10H40M22 15V30M14 15H30', purlinBeam2: 'M4 10H20M24 10H40M22 15V30M14 15H30', girtCol: 'M14 2V30M20 2V30M26 10V22M26 10H32M26 22H32', purlinSplice: 'M4 16H26M18 20H40', braceCol: 'M10 2V30M10 26L38 4', braceBeam: 'M4 6H40M10 6L36 30', cross: 'M6 4L38 28M38 4L6 28', flyPurlin: 'M4 8H40M22 8L10 28', flyBeam: 'M6 24H38M14 24L34 4', hangPurlin: 'M4 8H40M22 8V30', hangBeam: 'M4 6H40M4 12H40M22 12V30',
};
const Icon = ({ k }: { k: string }) => <svg viewBox="0 0 44 32" aria-hidden><path d={ICON[k] ?? ''} /></svg>;
const KINDS = [...new Set(RELATIONS.map((r) => r.a))];

interface Base { local: Project; id: string | null; joint: JointState | null; loaded: boolean }
/** הצומת שעליו מוצגים הפרטים: הצומת עצמו מהפרויקט, או דוגמה עם הפרופילים שנבחרו */
function useBase(v: LibView): Base {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), own = v.jointId ? m.joints.get(v.jointId) : undefined;
  return useMemo((): Base => {
    if (own) { const local = aroundJoint(usable(m, own) ? p : { ...p, forces: null }, own); return { local, id: own.id, joint: own, loaded: hasForces(p, own.id, usable(m, own)) }; }
    try { const s = sample(relation(v.rel), v.pa, v.pb, p); return { ...s, joint: s.id ? derive(s.local, true).joints.get(s.id) ?? null : null, loaded: false }; } catch { return { local: p, id: null, joint: null, loaded: false }; }
  }, [own, v.rel, v.pa, v.pb, p.settings, p.basis]);
}

export function LibraryView({ v }: { v: LibView }) {
  const m = useStore((s) => s.m), library = useLibrary(), base = useBase(v), own = v.jointId ? m.joints.get(v.jointId) : undefined, { local, id, joint } = base, r = relation(v.rel), [sel, setSel] = useState<string | null>(null), [drafts, setDrafts] = useState<Record<string, ConnChoice>>({});
  const fits = useMemo(() => (joint ? fitsAt(joint.site, library) : []), [joint, library]), good = fits.filter((x) => !x.why), bad = fits.filter((x) => x.why), { rows } = useAlternatives(own, base.loaded), alts = useMemo(() => new Map(own ? rows.map((x) => [x.key, x]) : []), [rows, own]), scope = `${v.rel}|${v.pa}|${v.pb}|${v.jointId ?? ''}`;
  useEffect(() => { setSel(null); setDrafts({}); }, [scope]);
  /** מה שבצומת עכשיו מוצג ראשון כשנכנסים ממנו */
  const now = v.jointId && joint?.type ? (joint.choice?.label ? good.find((x) => x.name === joint.choice!.label) : good.find((x) => x.key === joint.type!.key))?.key : undefined;
  const cur = good.find((x) => x.key === sel) ?? good.find((x) => x.key === now) ?? good[0], choiceOf = (x: Fit): ConnChoice => drafts[x.key] ?? (x.key === now && joint?.choice ? joint.choice : alts.get(x.key)?.choice ?? x.choice);
  /** הפרופילים הראשונים הם אלה שכבר נמצאים בפרויקט, כדי שאפשר יהיה להחיל מיד */
  const set = (rel: string) => { const q = relation(rel), had = [...m.joints.values()].find((x) => x.family === q.family && relationAt(x.site).key === rel); setUi({ lib: { rel, pa: had?.site.sec.profile ?? q.pa, pb: had ? had.site.main?.profile ?? '' : q.pb, jointId: null } }); }, prof = (x: Partial<LibView>) => setUi({ lib: { ...v, ...x, jointId: null } });
  const Pick = ({ k, on, f }: { k: Kind | Target; on: boolean; f: () => void }) => <button type="button" aria-pressed={on} onClick={f}><Icon k={k} />{KIND_LABEL[k]}</button>;
  return <section className="lib" aria-label="ספריית המחברים">
    <aside className="lib-q"><header><h2>מה מחברים?</h2><Btn small onClick={() => setUi({ lib: null })}>{v.jointId ? 'חזרה לסטודיו' : 'סגירה'}</Btn></header>
      <h3>האלמנט שמתחבר</h3><div className="kinds" role="group" aria-label="האלמנט שמתחבר">{KINDS.map((k) => <Pick key={k} k={k} on={k === r.a} f={() => set(relationsOf(k, targetsOf(k)[0]!)[0]!.key)} />)}</div>
      <h3>מתחבר אל</h3><div className="kinds" role="group" aria-label="מתחבר אל">{targetsOf(r.a).map((k) => <Pick key={k} k={k} on={k === r.b} f={() => set(relationsOf(r.a, k)[0]!.key)} />)}</div>
      <h3>צורת המפגש</h3><div className="rels" role="group" aria-label="צורת המפגש">{relationsOf(r.a, r.b).map((q) => <button type="button" key={q.key} aria-pressed={q.key === r.key} onClick={() => set(q.key)}><Icon k={q.key} />{q.name}</button>)}</div>
      <h3>פרופילים</h3><ProfilePick label={KIND_LABEL[r.a]} value={v.pa} families={PROFILES[r.a]} onChange={(pa) => prof({ pa })} />{r.b !== 'found' && <ProfilePick label={r.a === r.b ? `${KIND_LABEL[r.b]} שנייה` : KIND_LABEL[r.b]} value={v.pb} families={PROFILES[r.b]} onChange={(pb) => prof({ pb })} />}
    </aside>
    <div className="lib-m">
      <header><h2>{good.length === 0 ? 'אין פרטים מתאימים' : good.length === 1 ? 'פרט אחד מתאים' : `${good.length} פרטים מתאימים`}</h2><p>{KIND_LABEL[r.a]} אל {KIND_LABEL[r.b]}, {r.name}{v.jointId ? base.loaded ? '. הניצול לפי הכוחות של הצומת שנבחר' : '. לצומת הזה אין עדיין כוחות' : ''}</p></header>
      {good.length > 0 ? <div className="cards">{good.map((x) => <Card key={x.key} x={x} local={local} id={id!} choice={choiceOf(x)} on={x.key === cur?.key} now={x.key === now} alt={drafts[x.key] ? undefined : alts.get(x.key)} loaded={base.loaded} edited={!!drafts[x.key]} pick={() => setSel(x.key)} />)}</div>
        : <div className="lib-none"><b>{r.family && joint ? 'אף פרט אינו מתאים לפרופילים האלה' : 'אין עדיין פרט מוכן לסידור הזה'}</b><p>{r.family && joint ? 'הסיבות מופיעות למטה. אפשר להחליף פרופיל או צורת מפגש.' : r.family ? 'עם הפרופילים האלה התוכנה אינה מזהה חיבור. אפשר להחליף פרופיל.' : 'הסידור הזה עוד לא נבנה בתוכנה.'}</p></div>}
      {joint && <NewDetail v={v} at={v.jointId ?? sameAs(m.joints.values(), r, v.pa, v.pb)[0] ?? null} cur={cur} choice={cur ? choiceOf(cur) : null} />}
      {bad.length > 0 && <><h3>לא מתאימים כאן</h3><ul className="unfits">{bad.map((x) => <li key={x.key}><b>{x.name}</b><span>{x.why}</span></li>)}</ul></>}
    </div>
    {cur && id && joint ? <Detail key={`${scope}|${cur.key}`} x={cur} v={v} local={local} id={id} choice={choiceOf(cur)} draft={!!drafts[cur.key]} library={library} same={v.jointId ? [] : sameAs(m.joints.values(), r, v.pa, v.pb)} setDraft={(c) => setDrafts((d) => { const n = { ...d }; if (c) n[cur.key] = c; else delete n[cur.key]; return n; })} /> : <aside className="lib-d" />}
  </section>;
}

/** התחלה של פרט חדש: מפרט דומה, או מאלמנטים נקיים */
function NewDetail({ v, at, cur, choice }: { v: LibView; at: string | null; cur: Fit | undefined; choice: ConnChoice | null }) {
  const start = (c: ConnChoice) => { const before = get().p.joints[at!] ?? null, q = get().m.joints.get(at!), { label: _, ...clean } = structuredClone(c); A.setJoint([at!], q ? onSite(q, clean) : clean); openJoint(at!); setUi({ making: { id: at!, before } }); };
  return <section className="lib-new" aria-label="פרט חדש"><div><h3>אין פרט שמתאים בדיוק?</h3><p>{at ? 'בונים אחד: בוחרים חלק, לוחצים על המודל, וגוררים למקום. בלי נוסחאות.' : `פרט חדש נבנה על חיבור אמיתי, ואין בפרויקט חיבור כזה עם ${v.pa}${v.pb ? ` ו-${v.pb}` : ''}.`}</p></div>
    {cur && choice && <Btn disabled={!at} onClick={() => start(choice)}>שינוי של {cur.name}</Btn>}<Btn disabled={!at} onClick={() => start({ type: 'custom' })}>פרט חדש מאפס</Btn></section>;
}

function Card({ x, local, id, choice, on, now, alt, loaded, edited, pick }: { x: Fit; local: Project; id: string; choice: ConnChoice; on: boolean; now: boolean; alt: Alternative | undefined; loaded: boolean; edited: boolean; pick: () => void }) {
  const q = useMemo(() => { const j = build(local, id, choice); return j ? { ...quantities(j), word: j.family === 'base' ? ['עוגן', 'עוגנים'] as const : ['בורג', 'ברגים'] as const } : null; }, [local, id, choice]);
  const util = loaded && alt ? (alt.util !== null && !(alt.state === 'fail' && alt.util <= 1) ? <em className={alt.util > 1 ? 'bad' : ''}>{pct(alt.util)}</em> : <em className="na">{alt.state === 'fail' ? (alt.util !== null ? 'לא נכנס' : 'לא עומד') : 'אין מסקנה'}</em>) : loaded && !edited ? <em className="na">מחשב…</em> : null;
  return <button type="button" className="card-d" aria-pressed={on} onClick={pick}><DetailPic local={local} id={id} choice={choice} alt={x.name} /><span className="cap"><b>{x.name}{util}</b><small>{q ? [q.parts ? (q.parts === 1 ? 'חלק אחד' : `${q.parts} חלקים`) : '', q.bolts ? `${q.bolts === 1 ? q.word[0] : `${q.bolts} ${q.word[1]}`} \u2066${q.sizes}\u2069` : ''].filter(Boolean).join(', ') || 'ריתוך בלבד' : ''}</small>
    <small className="tag">{edited ? 'נערך' : now ? 'בשימוש בצומת' : x.kind === 'library' ? 'של החברה' : x.auto ? 'ברירת המחדל' : ''}</small></span></button>;
}
const build = (local: Project, id: string, c: ConnChoice): JointState | null => { try { return derive({ ...local, joints: { ...local.joints, [id]: c } }, true).joints.get(id) ?? null; } catch { return null; } };

function Detail({ x, v, local, id, choice, draft, setDraft, library, same }: { x: Fit; v: LibView; local: Project; id: string; choice: ConnChoice; draft: boolean; setDraft: (c: ConnChoice | null) => void; library: LibraryItem[]; same: string[] }) {
  const [tab, setTab] = useState<'parts' | 'edit'>('parts'), [name, setName] = useState<string | null>(null), [hot, setHot] = useState<number | null>(null), j = useMemo(() => build(local, id, choice), [local, id, choice]), rows = useMemo(() => (j ? partRows(j) : []), [j]), mine = x.kind === 'library' ? library.find((q) => q.id === x.key.slice(4)) : undefined, err = !j ? 'הפרט לא נבנה' : j.error ?? j.problems[0] ?? null;
  const ed: A.Editor = { c: choice, patch: (f) => setDraft(A.cleanChoice(f({ ...choice, params: { ...choice.params } }))) };
  const item = (id2: string, n: string): LibraryItem => { const { label: _, ...c } = structuredClone(choice); return { ...c, ...(j ? { params: { ...j.params, ...c.params } } : {}), id: id2, name: n, family: j!.family }; };
  const use = () => { const c: ConnChoice = x.kind === 'type' && !draft ? choice : x.kind === 'type' ? choice : { ...choice, label: choice.label ?? x.name }; if (v.jointId) { const q = get().m.joints.get(v.jointId); A.setJoint([v.jointId], q ? onSite(q, structuredClone(c)) : c); openJoint(v.jointId); } else if (A.applyTo(same, c)) openJoint(same[0]!); };
  return <aside className="lib-d" aria-label="הפרט שנבחר">
    <DetailPic local={local} id={id} choice={choice} alt={x.name} pins={tab === 'parts'} hot={hot} big />
    <div className="lib-b"><h2>{x.name}</h2><p>{x.desc}</p>
      {err && <div className="alert bad" role="alert"><b>הפרט אינו תקין</b><p>{err}</p></div>}
      {!err && v.jointId && j?.report && <p className={j.report.status === 'fail' ? 'bad-t' : 'note'}>{j.report.status === 'none' ? 'אין מסקנת חוזק לכוחות האלה' : `ניצול ${Number.isFinite(j.report.maxUtil) ? pct(j.report.maxUtil) : '∞'} במה שנבדק: ${j.report.governing}`}</p>}
      <Seg label="תצוגת הפרט" value={tab} onChange={setTab} options={[{ v: 'parts', label: 'הרכב' }, { v: 'edit', label: 'עריכה' }]} />
      {tab === 'parts' ? <ul className="parts">{rows.map((q) => <li key={q.n} onPointerEnter={() => setHot(q.n)} onPointerLeave={() => setHot(null)}><i className={q.at ? 'pin' : 'pin off'}>{q.at ? q.n : ''}</i><b>{q.kind === 'weld' ? q.name : `${q.count > 1 ? `${q.count} × ` : ''}${q.name}`}</b><bdi dir="ltr">{q.dim}</bdi></li>)}</ul>
        : j && <div className="lib-e">{j.type && j.type.params.length > 0 && <div className="col"><ParamFields j={j} ed={ed} own={choice} /></div>}<CompsTab j={j} ed={ed} /></div>}
      <div className="lib-a">
        {v.jointId ? <Btn kind="main" disabled={!!err} onClick={use}>שימוש בצומת</Btn> : <Btn kind="main" disabled={!!err || !same.length} onClick={use} title={same.length ? '' : 'אין בפרויקט חיבור עם הפרופילים האלה'}>{same.length ? `החלה על ${same.length} צמתים בפרויקט` : 'אין חיבור כזה בפרויקט'}</Btn>}
        {name === null ? <Btn disabled={!!err} onClick={() => setName(mine ? `${mine.name} (2)` : x.name)}>שמירה כפרט חדש</Btn> : <form className="inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { A.saveDetail(item(uid('lib'), name.trim())); setName(null); setDraft(null); } }}><input className="txt" autoFocus aria-label="שם הפרט החדש" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn main small">שמירה</button></form>}
        {draft && mine && <Btn disabled={!!err} onClick={() => { A.saveDetail(item(mine.id, mine.name)); setDraft(null); }}>עדכון הפרט בספרייה</Btn>}{draft && <Btn kind="ghost" onClick={() => setDraft(null)}>ביטול העריכה</Btn>}
        {mine && !draft && <Btn kind="danger" onClick={() => A.deleteLibrary(mine.id)}>מחיקה מהספרייה</Btn>}
      </div></div>
  </aside>;
}
