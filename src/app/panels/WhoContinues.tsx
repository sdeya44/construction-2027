import type { ReactNode } from 'react';
import type { JointState } from '../../connect/engine';
import { freeSet, mark, overAt } from '../../structures/spots';
import { commit, setUi, toast, useStore } from '../store';
import { Section } from '../ui/kit';

const PICS: Record<'col' | 'X' | 'Y', ReactNode> = {
  col: <><path className="h" d="M19 2v40M29 2v40" /><path className="s" d="M29 13h17M29 27h17M19 13H2M19 27H2" /></>,
  X: <><path className="h" d="M2 6h44M2 19h44" /><path className="s" d="M19 42V23M29 42V23M13 23h22" /></>,
  Y: <><path className="h" d="M15 6h18M15 19h18M24 6v13" /><path className="s" d="M19 42V23M29 42V23M13 23h22" /></>,
};
/** בצומת של השלד: העמוד רציף והקורות נעצרות, או שקורה עוברת מעל ראש העמוד */
export function WhoContinues({ j }: { j: JointState }) {
  const p = useStore((s) => s.p), s = j.site, col = s.sec.role === 'column' ? s.sec : s.main?.role === 'column' ? s.main : null; if (!col || !['beamColumn', 'cap'].includes(j.family)) return null;
  const o = p.objects.find((x) => x.id === col.objId), at = o && overAt(o, s.p); if (!o || !at) return null;
  const set = (v: 'col' | 'X' | 'Y') => { if (v === at.now) return; const q = v === 'col' ? at.can.find((x) => x.d === at.now)! : at.can.find((x) => x.d === v)!; if (q.spot.why) { toast(q.spot.why, true); return; } const r = mark(p, 'over', [q.spot], v !== 'col', freeSet()); if (r.why) { toast(r.why, true); return; } commit(() => r.p); setUi({ jointId: null, partId: null }); toast(v === 'col' ? 'העמוד ממשיך, והקורות מתחברות לצדו' : 'הקורה ממשיכה מעל העמוד. הצומת אינו מעביר מומנט, ולכן המבנה צריך חיזוקי קיר', false, true); };
  const b = (v: 'col' | 'X' | 'Y', t: string, why?: string) => <button type="button" key={v} aria-pressed={at.now === v} aria-disabled={!!why} title={why} onClick={() => set(v)}><svg viewBox="0 0 48 44" aria-hidden>{PICS[v]}</svg><span>{t}</span></button>;
  return <Section title="מי ממשיך בצומת"><div className="ways30" role="group" aria-label="מי ממשיך בצומת">{b('col', 'העמוד')}{at.can.map((x) => b(x.d, x.d === 'X' ? 'הקורה לרוחב' : 'הקורה לאורך', x.spot.why))}</div></Section>;
}
