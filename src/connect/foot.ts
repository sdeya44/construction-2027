import { design, withBasis } from '../checks/code';
import { sizePad, type Pad } from '../checks/footing';
import type { Project } from '../model/types';
import { P } from './conntype';
import type { Model } from './engine';
import { casesOf } from './forces';
import { footLoad } from './types/bases';
import { sizePile, type Pile } from '../checks/pile';

/**
 * היסוד הריבועי הקטן, אחיד לכל העמודים, שעומד בבדיקות היסוד בכוחות הנוכחיים. בגובה שבהגדרות, ובלעדיו 1 מ'.
 * יסוד גדול יותר גם קשיח יותר ומושך מומנט, ולכן אחרי השינוי האנליזה רצה שוב והבדיקה חוזרת.
 */
export const suggestPad = (p: Project, m: Model, H = 0): (Pad & { joint: string }) | null => withBasis(p.basis, () => {
  const D = design(), h = H || D.foot.H || 1000; let out: (Pad & { joint: string }) | null = null; if (!m.forcesValid) return null;
  for (const j of m.joints.values()) {
    if (j.family !== 'base' || !j.type || j.type.key === 'custom') continue; const v = new P(j.params), plate = j.b?.plates[0]?.contour ?? [], min = Math.max(500, ...plate.flat().map((x) => 2 * Math.abs(x) + 200)); if (v.n('fL') || v.n('fW')) continue;
    const l = casesOf(p, j.site, j.type, j.choice, true).filter((c) => !c.loads.rocks).map((c) => footLoad(v, c.loads)), s = sizePad(h, min, l, D.ground, D.factors.Gsup); if (!s) return null; if (!out || s.L > out.L) out = { ...s, joint: j.id };
  }
  return out;
});

/** כלונס אחיד לכל העמודים שעומד בכוחות הנוכחיים, מתחת לראש שמידותיו בהגדרות */
export const suggestPile = (p: Project, m: Model): Pile | null => withBasis(p.basis, () => {
  const D = design(), F = D.foot; if (!m.forcesValid || !(F.L && F.W && F.H)) return null;
  const l = [...m.joints.values()].flatMap((j) => (j.family !== 'base' || !j.type || j.type.key === 'custom' ? [] : casesOf(p, j.site, j.type, j.choice, true).filter((c) => !c.loads.rocks).map((c) => footLoad(new P(j.params), c.loads))));
  return l.length ? sizePile(F, l, D) : null;
});
