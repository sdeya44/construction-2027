import { CLAD_COLORS, SYSTEMS, flatWidth, type CladSurface } from '../../envelope';
import type { GutterSettings, Opening } from '../../model/types';
import { uid } from '../../core/ids';
import * as A from '../actions';
import { commit, setUi, useStore } from '../store';
import { Btn, Check, Field, Num, Section, Select } from '../ui/kit';
import { he, mtr } from '../ui/text';

const KIND = { roof: 'גגות', wall: 'קירות', floor: 'רצפות' } as const;
export function EnvelopePanel() {
  const env = useStore((s) => s.env), ui = useStore((s) => s.ui), c = env.surfaces.find((x) => x.s.id === ui.surfaceId);
  if (c) return <SurfacePanel c={c} key={c.s.id} />;
  const on = env.surfaces.filter((x) => x.on), sum = (k: string) => on.filter((x) => x.s.kind === k).reduce((a, x) => a + x.net, 0) / 1e6;
  return <>
    <header className="ph"><h2>מעטפת וניקוז</h2><p>{env.surfaces.length ? `${he(sum('roof'))} מ"ר גג, ${he(sum('wall'))} מ"ר קירות` : 'המעטפת נוצרת ממבנים עם גג או קירות, כמו סככה או בניין.'}</p></header>
    {(['roof', 'wall', 'floor'] as const).map((k) => { const l = env.surfaces.filter((x) => x.s.kind === k); if (!l.length) return null; const ids = l.map((x) => x.s.id), all = l.every((x) => x.on), sys = l.every((x) => x.sys.key === l[0]!.sys.key) ? l[0]!.sys.key : ''; return <Section key={k} title={KIND[k]} extra={<button type="button" className="lnk" onClick={() => A.patchSurface(ids, { on: !all })}>{all ? 'הסרת הכול' : 'חיפוי הכול'}</button>}>
      {k !== 'floor' && <Select label="מערכת" value={sys} options={[...(sys ? [] : [{ v: '', label: 'שונות' }]), ...SYSTEMS.map((x) => ({ v: x.key, label: x.name }))]} onChange={(v) => v && A.patchSurface(ids, { system: v })} />}
      <ul className="list">{l.map((x) => <li key={x.s.id} className="with-c"><button type="button" onClick={() => setUi({ surfaceId: x.s.id })}><i className="sw" style={{ background: x.on ? CLAD_COLORS.find((q) => q.key === x.color)?.hex : 'transparent' }} /><b>{x.s.name}</b><small>{he(x.net / 1e6, 1)} מ"ר{x.openings.length ? `, ${x.openings.length} פתחים` : ''}</small></button><Check label="" value={x.on} onChange={(v) => A.patchSurface([x.s.id], { on: v })} /></li>)}</ul></Section>; })}
    {env.gutters.length > 0 && <Section title="מזחלות ומרזבים"><table><thead><tr><th>מזחלת</th><th>אורך</th><th>מרזבים</th><th>מ"ר למרזב</th></tr></thead><tbody>{env.gutters.map((g) => <tr key={g.id}><td>{g.name}</td><td>{mtr(g.length)}</td><td>{g.downs.length}</td><td>{he(g.areaPer)}</td></tr>)}</tbody></table><p className="note">החלוקה לפי שטח גג למרזב. אין כאן חישוב הידראולי של עוצמת גשם.</p></Section>}
    {env.surfaces.some((x) => x.s.kind === 'roof') && <GutterSettingsForm />}
  </>;
}
function GutterSettingsForm() {
  const g = useStore((s) => s.p.settings.gutter), set = (k: keyof GutterSettings, v: number | undefined) => v !== undefined && commit((p) => ({ ...p, settings: { ...p.settings, gutter: { ...p.settings.gutter, [k]: v } } }), `gut-${k}`);
  const f: [keyof GutterSettings, string, number, number, number, string?][] = [['width', 'רוחב תחתית', 80, 600, 10], ['back', 'דופן פנימית', 60, 500, 10], ['front', 'דופן חיצונית', 60, 500, 10], ['lip', 'כיפוף שפה', 0, 50, 1], ['t', 'עובי פח', 0.5, 4, 0.1], ['pieceLength', 'אורך יחידה', 1000, 12000, 500], ['overlap', 'חפיפה', 0, 200, 10], ['downD', 'קוטר מרזב', 60, 315, 5], ['areaPerDown', 'גג למרזב', 20, 600, 10, 'מ"ר'], ['hangerStep', 'מרווח מתלים', 300, 2000, 50]];
  return <Section title="חתך המזחלת" open={false}><GutterSvg g={g} />{f.map(([k, l, a, b, s, u]) => <Num key={k} label={l} value={g[k]} min={a} max={b} step={s} {...(u ? { unit: u } : {})} onChange={(v) => set(k, v)} />)}<p className="note">רוחב פריסה לחיתוך: {flatWidth([g.lip, g.front, g.width, g.back], g.t)} מ"מ, אחרי קיזוז כיפופים.</p></Section>;
}
const GutterSvg = ({ g }: { g: GutterSettings }) => { const k = Math.max(g.width, g.back) / 120, p = [[0, 0], [0, g.back], [g.width, g.back], [g.width, g.back - g.front], [g.width - g.lip, g.back - g.front]]; return <svg className="plate" viewBox={`${-40 * k} ${-14 * k} ${g.width + 80 * k} ${g.back + 40 * k}`} role="img" aria-label="חתך המזחלת"><polyline points={p.map((q) => q.join()).join(' ')} fill="none" vectorEffect="non-scaling-stroke" /><g fontSize={11 * k} textAnchor="middle"><text x={g.width / 2} y={g.back + 16 * k}>{g.width}</text><text x={-18 * k} y={g.back / 2}>{g.back}</text><text x={g.width + 18 * k} y={g.back - g.front / 2}>{g.front}</text></g></svg>; };

const KINDS: Record<Opening['kind'], { label: string; w: number; h: number; z: number }> = { door: { label: 'שער או דלת', w: 4000, h: 4000, z: 0 }, window: { label: 'חלון', w: 1500, h: 1000, z: 1200 }, opening: { label: 'פתח חופשי', w: 1000, h: 1000, z: 1000 } };
function SurfacePanel({ c }: { c: CladSurface }) {
  const id = c.s.id, set = (o: Opening[], key = '') => A.patchSurface([id], { openings: o }, key), issues = useStore((s) => s.env.issues).filter((i) => i.surfaceId === id);
  const addOp = (kind: Opening['kind']) => { const k = KINDS[kind], w = Math.min(k.w, c.L * 0.8), h = Math.min(k.h, c.H * 0.8); let x = Math.round((c.L - w) / 200) * 100; for (let i = 0; i < 60 && c.openings.some((o) => o.x < x + w && o.x + o.w > x); i++) x = (x + 500) % Math.max(500, c.L - w); set([...c.openings, { id: uid('op'), kind, x, z: k.z, w, h }]); };
  return <>
    <header className="ph back"><button type="button" onClick={() => setUi({ surfaceId: null })}>כל המשטחים</button><h2>{c.s.name}</h2><p>{mtr(c.L)} על {mtr(c.H)} מ', {he(c.net / 1e6, 1)} מ"ר נטו</p></header>
    {issues.map((i) => <div className={`alert ${i.severity === 'error' ? 'bad' : ''}`} key={i.message}><b>{i.message}</b></div>)}
    <Section title="חיפוי"><Check label="המשטח מחופה" value={c.on} onChange={(on) => A.patchSurface([id], { on })} />{!c.on && c.s.kind === 'wall' && <p className="note">הקיר פתוח לרוח. כשיותר מקיר אחד פתוח, המבנה מחושב כגג פתוח.</p>}
      {c.on && <><Select label="מערכת" value={c.sys.key} options={SYSTEMS.map((x) => ({ v: x.key, label: x.name }))} onChange={(system) => A.patchSurface([id], { system })} /><Field label="צבע"><div className="sws">{CLAD_COLORS.map((x) => <button type="button" key={x.key} title={x.name} aria-label={x.name} aria-pressed={x.key === c.color} style={{ background: x.hex }} onClick={() => A.patchSurface([id], { color: x.key })} />)}</div></Field>
        {c.s.kind === 'roof' && <Check label="מזחלת בשפה הנמוכה" value={c.gutter} onChange={(gutter) => A.patchSurface([id], { gutter })} />}<p className="note">{c.sheets.length} לוחות ברוחב כיסוי {c.sys.cover} מ"מ.</p></>}
    </Section>
    {c.s.kind === 'wall' && c.on && <Section title={`פתחים (${c.openings.length})`}><div className="chips">{(Object.keys(KINDS) as Opening['kind'][]).map((k) => <Btn small key={k} onClick={() => addOp(k)}>+ {KINDS[k].label}</Btn>)}</div>
      {c.openings.map((o) => { const put = (k: 'x' | 'z' | 'w' | 'h', v: number | undefined) => v !== undefined && set(c.openings.map((q) => (q.id === o.id ? { ...q, [k]: v } : q)), `op-${o.id}-${k}`); return <div className="card" key={o.id}><header><b>{KINDS[o.kind].label}</b><button type="button" className="x" aria-label="מחיקת הפתח" onClick={() => set(c.openings.filter((q) => q.id !== o.id))}>✕</button></header><div className="grid2"><Num label="מהקצה" unit="מ׳" scale={1000} step={0.1} min={0} value={o.x} onChange={(v) => put('x', v)} /><Num label="סף" unit="מ׳" scale={1000} step={0.1} min={0} value={o.z} onChange={(v) => put('z', v)} /><Num label="רוחב" unit="מ׳" scale={1000} step={0.1} min={200} value={o.w} onChange={(v) => put('w', v)} /><Num label="גובה" unit="מ׳" scale={1000} step={0.1} min={200} value={o.h} onChange={(v) => put('h', v)} /></div></div>; })}
      {c.openings.length > 0 && <p className="note">הפתח חותך את החיפוי ומוסיף פחי מסגרת. פטות ומשקופי פלדה סביב הפתח מוסיפים בציור חופשי. ברוח, פתח חופשי תמיד פתוח. אם שער נחשב סגור בסערה קובעים בהגדרות הנדסיות, רוח ושלג.</p>}
    </Section>}
  </>;
}
