import { add, dot, scale, sub, type Vec3 } from '../core/vec';
import { modules } from '../checks/member/builtup';
import { localFrame } from '../geometry/frame';
import type { Connection, Elem, Member, Twin, WeldInfo } from '../model/types';
import { sec as secOf } from '../profiles/sec';
import type { JointState } from './engine';
import { faceOf, type Site } from './site';

/*
 * מיתר כפול: האלמנט הוא הפרופיל הראשון, מוסט לצד. כאן נוספים הפרופיל השני ופסי הקישור, כחלקים אמיתיים במודל, בכמויות ובשרטוט.
 * הפס שוכב בין שני הגופים, במרכז הגובה. ליד צומת שבו מוט מסבך מרותך לשני הגופים, המוט הוא הקישור ואין שם פס.
 */
export const isU = (profile: string) => ['UPN', 'UPE'].includes(secOf(profile).p.family);
/** הגדרה שאינה חלה על הפרופיל אינה בשימוש */
export const twinOf = (e: Pick<Elem, 'profile' | 'twin'>): Twin | undefined => (e.twin && isU(e.profile) && !twinError(e.twin) ? e.twin : undefined);
export function twinError(t: Twin): string | null {
  for (const [k, lo, hi, name] of [['gap', 20, 400, 'המרווח בין הגופים'], ['a', 200, 6000, 'המרווח בין הפסים'], ['l', 50, 1000, 'אורך הפס'], ['t', 4, 40, 'עובי הפס']] as const) if (!(Number.isFinite(t[k]) && t[k] >= lo && t[k] <= hi)) return `${name}: ${lo} עד ${hi} מ"מ`;
  return t.l >= t.a ? 'אורך הפס גדול מהמרווח בין הפסים' : null;
}
export const defaultTwin = (gap = 80): Twin => ({ gap, a: 1000, l: 200, t: 8 });
/** הסטת הפרופיל מהציר. מראה הופכת את כיוון u, ולכן שני הפרופילים מוסטים לכיוון האגפים שלהם */
export const shiftOf = (profile: string, t: Twin) => t.gap / 2 + secOf(profile).b / 2;
/** לא ~2: כך נקרא החלק השני של אלמנט מפוצל */
export const mateId = (id: string) => `${id}~m`;

/** הפרופיל השני ופסי הקישור שייכים לאלמנט: בחירה בהם במודל בוחרת אותו */
export const twinOwner = (id: string, byId: Map<string, Member>) => { const k = id.replace(/~(m|p\d+)$/, ''); return k !== id && byId.get(k)?.twin ? k : id; };

/** מחברים שמכירים מיתר כפול. השאר נבנים לפרופיל אחד על הציר, ושם במיתר כפול יש מרווח */
const KNOWS = ['twinWeld', 'weld', 'miter', 'cleatPlate', 'custom'], SIDE = ['gussetBolt', 'gussetTongue', 'fin'];
export function twinFits(key: string, s: Site): string | null {
  const a = s.sec.twin, b = s.main?.twin; if (!a && !b) return key === 'twinWeld' ? 'מיועד למיתר כפול' : null;
  // מהצד: פלטה שמרותכת לגוף, בין האגפים
  if (!a && SIDE.includes(key)) return faceOf(s.main!, s.dir).kind === 'web' ? null : 'לא מתאים למיתר כפול מלמעלה או מלמטה';
  if (!KNOWS.includes(key)) return 'לא מתאים למיתר כפול';
  if (key === 'miter') return a && b && a.gap === b.gap && s.sec.profile === s.main!.profile ? null : 'שני הצדדים צריכים להיות אותו מיתר כפול';
  if (key === 'weld' && b) return 'במיתר כפול אין חומר על הציר';
  return null;
}

export function twinParts(members: Member[], joints: Iterable<JointState>): { parts: Member[]; conns: Connection[] } {
  const parts: Member[] = [], conns: Connection[] = [], held = new Map<string, number[]>(), ms = members.filter((m) => m.twin); if (!ms.length) return { parts, conns };
  for (const j of joints) if (j.type?.key === 'twinWeld' && !j.error && j.site.main) (held.get(j.site.main.id) ?? held.set(j.site.main.id, []).get(j.site.main.id)!).push(j.site.t);
  for (const m of ms) {
    const t = m.twin!, f = localFrame(m), n = modules(f.length, t.a), step = f.length / n, id = mateId(m.id), cid = `${m.id}~tw`, { role: _, twin: _t, ...r } = m;
    parts.push({ ...r, id, mirror: !m.mirror, partDesc: `${m.label} ${m.profile}, פרופיל שני` });
    const own = [id], welds: Connection['welds'] = [], cut = (p: Member['startCut'], e: number) => { if (!p) return e; const k = dot(f.ex, p.normal); return Math.abs(k) < 1e-6 ? e : dot(sub(p.point, m.start), p.normal) / k; }, lo = Math.max(0, cut(m.startCut, 0)), hi = Math.min(f.length, cut(m.endCut, f.length));
    for (let i = 0; i <= n; i++) {
      // פס בקצה נשאר כולו בתוך המיתר, 50 מ"מ מהחיתוך
      const x = Math.min(hi - t.l / 2 - 50, Math.max(lo + t.l / 2 + 50, i * step)); if ((held.get(m.id) ?? []).some((q) => Math.abs(q - x) < t.l / 2 + 130)) continue;
      const c = add(m.start, scale(f.ex, x)), pid = `${m.id}~p${i + 1}`, half = t.gap / 2, W = Math.round(t.l * 10) / 10;
      parts.push({ id: pid, kind: 'plate', label: 'פס קישור', start: add(c, scale(f.u, -half)), end: add(c, scale(f.u, half)), profile: `PL${W}x${t.t}`, material: m.material, rollDeg: 0, mirror: false, anchor: 'center', refUp: f.v, contour: [{ s: 0, u: -W / 2 }, { s: t.gap, u: -W / 2 }, { s: t.gap, u: W / 2 }, { s: 0, u: W / 2 }], source: 'generated', manualPlacement: false, partKey: 'bat', partDesc: `פס קישור PL${t.t}×${W}×${t.gap}` });
      own.push(pid); for (const [k, side] of [[m.id, 1], [id, -1]] as const) welds.push(seam(`${pid}.W${side > 0 ? 1 : 2}`, [pid, k], cid, add(c, scale(f.u, side * half)), scale(f.ex, t.l / 2), t.l));
    }
    conns.push({ id: cid, type: 'splice', label: 'מיתר כפול', members: [m.id], parts: own, bolts: [], welds });
  }
  return { parts, conns };
}
/** שני ריתוכי פינה לאורך הפס, מעליו ומתחתיו. הגרון הנדרש נכתב בבדיקת האלמנט */
const seam = (id: string, between: [string, string], connId: string, c: Vec3, d: Vec3, l: number): WeldInfo => ({ id, connId, type: 'fillet', a: 4, length: 2 * l, location: 'shop', between, from: sub(c, d), to: add(c, d) });
