import { useEffect, useMemo, useRef, useState } from 'react';
import type { ConnParamDef } from '../../connect/conntype';
import { aroundJoint } from '../../connect/design';
import { derive, type JointState } from '../../connect/engine';
import { BOLT_SIZES } from '../../connect/builder';
import { apply, boundOf, boundText, broken, brokenText, fed, follows, given, linkText, mend, nameOf, sources, suggest } from '../../connect/links';
import type { ParamBound } from '../../model/types';
import { catalogNames, tryProfile } from '../../profiles/library';
import * as A from '../actions';
import { get, setUi, toast, useStore } from '../store';
import { Btn, Num, Section, Seg, Select } from '../ui/kit';
import { DetailPic } from './DetailPic';

const n2 = (x: number) => String(Math.round(x * 100) / 100);
/** בוחר את המקור של הקשר, או אומר למה אי אפשר */
export function offerLink(j: JointState, key: string, s: string, links = A.current(j.id)?.links): boolean {
  if (key === s || !j.type) return false;
  if (follows(links, s, key)) { toast(`אי אפשר: ${nameOf(j.type, j.site, s)} כבר נקבע לפי ${nameOf(j.type, j.site, key)}, ונוצר מעגל`, true); return false; }
  setUi({ offer: { key, s }, linking: false, dim: key }); return true;
}
const Icon = ({ k }: { k: 'link' | 'lock' }) => <svg className="di" viewBox="0 0 16 16" aria-hidden><path d={k === 'link' ? 'M7 9.500l-1.800 1.800a2.300 2.300 0 0 1-3.200-3.200l2.300-2.300a2.300 2.300 0 0 1 3.200 0M9 6.500l1.800-1.800a2.300 2.300 0 0 1 3.200 3.200l-2.300 2.300a2.300 2.300 0 0 1-3.200 0' : 'M4 7.500h8v6H4zM5.500 7.500V5a2.500 2.500 0 0 1 5 0v2.500'} /></svg>;

/** מידה אחת: מה קובע אותה, על מה היא משפיעה, ומה מותר לה */
export function DimRow({ j, ed, d, value, changed, onReset, hint }: { j: JointState; ed: A.Editor; d: ConnParamDef; value: number; changed: boolean; onReset: () => void; hint?: string }) {
  const ui = useStore((s) => s.ui), t = j.type!, s = j.site, c = ed.c, link = c?.links?.[d.key], lock = !!c?.locked?.includes(d.key), open = ui.dim === d.key, box = useRef<HTMLDivElement>(null), bad = broken(t, s, j.params, c?.limits).filter((x) => x.key === d.key), offer = ui.offer?.key === d.key ? ui.offer : null, key = `jp-${j.id}-${d.key}`;
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }); }, [open, ui.linking, !!offer]);
  const env = given(s, j.params), src = (k: string) => env[k] ?? Number(j.params[k]), set = (by: Parameters<typeof A.drive>[2]) => ed.patch((q) => A.drive(q, d.key, by), 'link' in by ? '' : key), next = fed(c?.links, d.key);
  const toggle = () => setUi(open ? { dim: null, linking: false, offer: null } : { dim: d.key, linking: false, offer: null });
  return <div className={`dimrow ${open ? 'open' : ''} ${bad.length ? 'bad' : ''}`} ref={box}>
    <div className="dimtop"><button type="button" className="dimname" aria-expanded={open} onClick={toggle}>{(link || lock) && <Icon k={lock ? 'lock' : 'link'} />}<span>{d.label}{link ? <small>{linkText(t, s, link)}</small> : lock ? <small>נעולה</small> : hint ? <small>{hint}</small> : null}</span></button>
      {link || lock ? <output dir="ltr">{n2(value)} מ״מ</output> : <Num bare label={d.label} value={value} step={d.step ?? 1} {...(d.min !== undefined ? { min: d.min } : {})} {...(d.max !== undefined ? { max: d.max } : {})} changed={changed} onReset={onReset} onChange={(x) => x !== undefined && set({ v: x })} />}</div>
    {bad.map((b) => <div className="dimbad" role="alert" key={b.side}><p>{brokenText(t, s, b)}</p><div className="chips">{mend(b) >= (d.min ?? 0) && mend(b) <= (d.max ?? 1e6) && <Btn small onClick={() => set({ v: mend(b) })}>לקבוע {mend(b)}</Btn>}{b.rule[0] !== 'num' && !follows(c?.links, b.rule[0], d.key) && <Btn small onClick={() => set({ link: { s: b.rule[0], f: b.rule[1], c: 0, r5: b.side === 'min' } })}>לקשור ל{nameOf(t, s, b.rule[0])}</Btn>}</div></div>)}
    {open && (offer ? <div className="dimcard"><p className="say"><b>{offer.snap ? 'המידה נצמדה. לשמור את זה כקשר?' : `איך ${d.label} קשור ל${nameOf(t, s, offer.s)}?`}</b></p><div className="col">{suggest(value, src(offer.s), offer.s).map((l, i) => <button type="button" key={`${l.f}|${l.c}`} className={`btn pick ${i ? '' : 'main'}`} onClick={() => { set({ link: l }); setUi({ offer: null }); }}><span>{linkText(t, s, l)}</span><bdi dir="ltr">{n2(apply(l, src(offer.s), d))} מ״מ</bdi></button>)}<Btn kind="ghost" small onClick={() => setUi({ offer: null })}>{offer.snap ? 'לא, להשאיר מספר' : 'ביטול'}</Btn></div></div>
      : ui.linking ? <div className="dimcard"><p className="say"><b>איזו מידה קובעת אותה?</b> לוחצים על מידה במודל, או בוחרים כאן.</p><ul className="srcs">{sources(t, s).filter((x) => x.key !== d.key && !follows(c?.links, x.key, d.key) && src(x.key) > 0).map((x) => <li key={x.key}><button type="button" onClick={() => offerLink(j, d.key, x.key, c?.links)}><span>{x.name}</span><bdi dir="ltr">{n2(src(x.key))}</bdi></button></li>)}</ul><Btn kind="ghost" small onClick={() => setUi({ linking: false })}>ביטול</Btn></div>
      : <div className="dimcard">
        <p className="say">{link ? <><b>{linkText(t, s, link)}</b> {meaning(j, d, link)}</> : lock ? <>המידה נעולה. גם החיזוק האוטומטי לא ישנה אותה.</> : <>מספר קבוע. הוא לא משתנה כשמחליפים פרופיל או בורג.</>}{next.length > 0 && <small>קובעת את: {next.map((x) => nameOf(t, s, x)).join(', ')}</small>}</p>
        <Seg label="מה קובע את המידה" value={lock ? 'lock' : link ? 'link' : 'num'} options={[{ v: 'num', label: 'מספר' }, { v: 'link', label: 'קשר' }, { v: 'lock', label: 'נעולה' }]} onChange={(x) => { if (x === 'num') set({ v: value }); else if (x === 'lock') set({ lock: value }); else setUi({ linking: true, offer: null }); }} />
        {link && <><Num label="כפול" unit="" step={0.05} min={0.05} max={20} value={link.f} onChange={(x) => x && set({ link: { ...link, f: x } })} /><Num label="ועוד" step={5} min={-1000} max={1000} value={link.c} onChange={(x) => x !== undefined && set({ link: { ...link, c: x } })} /><div className="chips"><Btn small on={!!link.r5} onClick={() => set({ link: { ...link, r5: !link.r5 } })}>עיגול כלפי מעלה ל-5</Btn><Btn small onClick={() => setUi({ linking: true })}>מידה אחרת</Btn></div></>}
        <Limits j={j} ed={ed} d={d} value={value} /></div>)}
  </div>;
}
/** מה הקשר אומר, במספרים של הפרט הזה */
function meaning(j: JointState, d: ConnParamDef, l: { s: string; f: number; c: number; r5?: boolean }): string {
  const v = given(j.site, j.params)[l.s] ?? Number(j.params[l.s]), step = l.s === '$d0' ? 4 : 20, k = apply(l, v + step, d) - apply(l, v, d); return `אם ${nameOf(j.type!, j.site, l.s)} יגדל ב-${step} מ״מ, המידה תגדל ב-${n2(k)}.`;
}
function Limits({ j, ed, d, value }: { j: JointState; ed: A.Editor; d: ConnParamDef; value: number }) {
  const t = j.type!, s = j.site, l = ed.c?.limits?.[d.key] ?? {}, list = sources(t, s).filter((x) => x.key !== d.key), put = (side: 'min' | 'max', b: ParamBound | null) => ed.patch((c) => A.withLimit(c, d.key, side, b), `lim-${j.id}-${d.key}-${side}`);
  return <details className="limits" open={!!l.min || !!l.max}><summary>כללים</summary>{(['min', 'max'] as const).map((side) => { const b = l[side]; return <div key={side} className="limit"><Select label={side === 'min' ? 'לא פחות מ' : 'לא יותר מ'} value={b?.[0] ?? ''} options={[{ v: '', label: 'ללא' }, { v: 'num', label: 'מספר' }, ...list.map((x) => ({ v: x.key, label: x.name }))]} onChange={(k) => put(side, k ? [k, k === 'num' ? value : 1] : null)} />{b && <Num label={b[0] === 'num' ? 'ערך' : 'כפול'} unit={b[0] === 'num' ? 'מ״מ' : ''} step={b[0] === 'num' ? 5 : 0.1} min={0.05} max={5000} value={b[1]} onChange={(x) => x && put(side, [b[0], x])} />}{b && b[0] !== 'num' && <p className="note">עכשיו {n2(boundOf(b, s, j.params))} מ״מ ({boundText(t, s, b)})</p>}</div>; })}{!l.min && !l.max && <p className="note">כלל אינו משנה את המידה. הוא מתריע כשהיא חורגת, גם אחרי שמחליפים פרופיל.</p>}</details>;
}

/** מה יקרה לפרט בפרופיל או בבורג אחר. הבדיקה בצד, והפרויקט אינו משתנה */
export function Flex({ j }: { j: JointState }) {
  const p = useStore((s) => s.p), [sec, setSec] = useState<string | null>(null), [main, setMain] = useState<string | null>(null), [d, setD] = useState<number | null>(null), t = j.type!, c = A.current(j.id);
  const series = (name: string) => { const f = tryProfile(name)?.family, l = catalogNames().find((g) => g.family === f)?.names ?? []; return l.includes(name) ? l : [name, ...l]; };
  const local = useMemo(() => { const q = aroundJoint({ ...p, forces: null }, j); return { ...q, elements: q.elements.map((e) => (e.id === j.site.sec.id && sec ? { ...e, profile: sec } : e.id === j.site.main?.id && main ? { ...e, profile: main } : e)) }; }, [p, j.id, sec, main]);
  const choice = c && d ? { ...c, params: { ...c.params, d } } : c, r = useMemo(() => (sec || main || d ? derive({ ...local, joints: { ...local.joints, ...(choice ? { [j.id]: choice } : {}) } }, true).joints.get(j.id) : undefined), [local, d]);
  const diff = r ? t.params.filter((x) => x.kind === 'mm' && r.params[x.key] !== j.params[x.key]) : [], hasD = t.params.some((x) => x.kind === 'bolt' && x.key === 'd'), opt = (name: string) => series(name).map((x) => ({ v: x, label: x }));
  return <Section title="בדיקת הקשרים"><p className="note">מחליפים פרופיל או בורג ורואים מה זז. הפרויקט לא משתנה.</p>
    <Select label="האלמנט המחובר" value={sec ?? j.site.sec.profile} options={opt(j.site.sec.profile)} onChange={(x) => setSec(x === j.site.sec.profile ? null : x)} />
    {j.site.main && <Select label="הנושא" value={main ?? j.site.main.profile} options={opt(j.site.main.profile)} onChange={(x) => setMain(x === j.site.main!.profile ? null : x)} />}
    {hasD && <Select label="בורג" value={String(d ?? j.params.d)} options={BOLT_SIZES.map((b) => ({ v: String(b), label: `M${b}` }))} onChange={(x) => setD(Number(x) === j.params.d ? null : Number(x))} />}
    {r === undefined ? (sec || main || d) && <p className="bad-t">בפרופילים האלה הצומת אינו מזוהה כאותו חיבור.</p> : <div className="flex"><DetailPic local={local} id={j.id} choice={choice} alt="הפרט בפרופילים שנבחרו" />
      {diff.length ? <ul>{diff.map((x) => <li key={x.key}><span>{x.label}</span><bdi dir="ltr">{n2(Number(j.params[x.key]))} → <b>{n2(Number(r.params[x.key]))}</b></bdi></li>)}</ul> : <p className="note">אף מידה לא השתנתה.</p>}
      {r.problems.length ? <div className="alert bad"><b>הפרט לא מתאים בפרופילים האלה</b>{r.problems.slice(0, 4).map((x) => <p key={x}>{x}</p>)}</div> : <p className="good">הגאומטריה והכללים תקינים. החוזק לא נבדק כאן.</p>}
      <Btn small kind="ghost" onClick={() => { setSec(null); setMain(null); setD(null); }}>איפוס</Btn></div>}
  </Section>;
}
export const currentLinks = () => { const id = get().ui.jointId; return id ? A.current(id)?.links : undefined; };
