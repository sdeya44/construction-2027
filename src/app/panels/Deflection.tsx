import { LIMIT_ID, memberSag, over, PART_NAME, perL, ratio, sagKind, sagOf } from '../../checks/service';
import { activeChecks, useStore } from '../store';
import { Section } from '../ui/kit';
import { mtr } from '../ui/text';

/** שקיעות של אלמנט אחד, לכל מפתח. מוצג רק אחרי שהופעלה בדיקת השקיעות. */
export function Deflection({ id }: { id: string }) {
  const m = useStore((s) => s.m), on = useStore(activeChecks), l = on.has('deflection') ? memberSag(m, id) : []; if (!l.length) return null;
  const L = m.design.limits, a = l[0]!, kind = sagKind(a), lim = L[kind], other = L.part === 'total' ? 'variable' as const : 'total' as const, mm = (x: number) => `${Math.abs(x).toFixed(1)} mm`, open = (k: keyof typeof LIMIT_ID) => m.gaps.some((g) => g.id === LIMIT_ID[k]);
  const tops = l.filter((s) => s.top), bad = over(ratio(a, L.part), lim), post = kind === 'post', sway = Math.max(0, ...tops.map((s) => s.top![0] / s.L));
  // בכותרת מופיע מה שקובע ביחס לגבול שלו: ההיסט או הכיפוף
  const head = tops.length > 0 && sway * L.drift >= ratio(a, L.part) * lim, fail = head ? over(sway, L.drift) : bad;
  return <Section title={post ? 'כיפוף והיסט' : 'שקיעה'}>
    <div className={`verdict ${fail ? 'fail' : 'partial'}`}><b>{head ? 'היסט הראש' : post ? 'כיפוף' : 'שקיעה'} <bdi dir="ltr">{head ? perL(sway, 'H') : perL(ratio(a, L.part))}</bdi></b><span>הגבול <bdi dir="ltr">{head ? `H/${L.drift}` : `L/${lim}`}</bdi>{open(head ? 'drift' : kind) && ', ערך התחלה שעוד לא אושר לפרויקט'}</span></div>
    <table><tbody>
      {tops.map((s, i) => <tr key={`t${i}`} className={over(s.top![0] / s.L, L.drift) ? 'bad' : ''}><td>היסט הראש יחסית לבסיס<br /><small>{s.top![1]}, קבוע ומשתנה. הגבול <bdi dir="ltr">H/{L.drift}</bdi>{open('drift') && ', ערך התחלה'}</small></td><td style={{ whiteSpace: 'nowrap' }}><b dir="ltr">{perL(s.top![0] / s.L, 'H')}</b><br /><small dir="ltr">{mm(s.top![0])}</small></td></tr>)}
      {l.slice(0, 6).map((s, i) => { const [x, c, at] = sagOf(s, L.part); return <tr key={i} className={over(ratio(s, L.part), lim) ? 'bad' : ''}>
        <td>{post ? 'כיפוף, אורך' : s.tip ? 'זיז' : 'מפתח'} {mtr(s.L)} מ׳{kind === 'beam' && x > 0.05 ? ', כלפי מעלה' : ''}<br /><small>{c}, במרחק {mtr(at)} מ׳. {kind === 'beam' ? <>שקול עם האופקי <bdi dir="ltr">{mm((L.part === 'total' ? s.r : s.vr)[0])}</bdi>. </> : post ? <>הגבול <bdi dir="ltr">L/{lim}</bdi>. </> : <>אנכי <bdi dir="ltr">{mm((L.part === 'total' ? s.v : s.vv)[0])}</bdi>. </>}{PART_NAME[other]}: <bdi dir="ltr">{perL(ratio(s, other))}</bdi></small></td><td style={{ whiteSpace: 'nowrap' }}><b dir="ltr">{perL(ratio(s, L.part))}</b><br /><small dir="ltr">{mm(x)}</small></td></tr>; })}</tbody></table>
    {l.length > 6 && <p className="note">ועוד {l.length - 6} מפתחים, קטנים יותר.</p>}
    <p className="note">{kind === 'beam' ? 'הרכיב האנכי' : 'השקול בשני הצירים'}, {PART_NAME[L.part]}, יחסית לקו שבין {post ? 'הבסיס לראש' : 'התמיכות'}.{l.some((s) => s.members.length > 1) && (post ? ' נמדד דרך חיבורי ההמשך.' : ' המפתח נמשך דרך הרכס או חיבור ההמשך.')}</p>
  </Section>;
}
