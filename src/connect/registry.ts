import type { ConnParams, Family } from '../model/types';
import { design } from '../checks/code';
import { sec } from '../profiles/sec';
import type { ConnType } from './conntype';
import { cleats, fin } from './types/fin';
import { apexPlate, cover, endplate, haunch, miter, platePair, shearPlate, splicePlate } from './types/endplates';
import { base4, baseIn, basePin, baseRibs, cap } from './types/bases';
import { weld } from './types/welds';
import { crossBolt, gussetBolt, gussetTongue } from './types/braces';
import { cornerBolt, cornerTongue } from './types/corner';
import { cleatAngle, cleatPlate, seatBolts, seatWeld } from './types/seats';
import { flyLug, flyWeb } from './types/fly';
import { hangBolt, hangLug } from './types/hang';
import { custom } from './types/custom';
import { STUDIO_TYPES } from './studio';
import { twinFits } from './twin';
import { twinWeld } from './types/twin-weld';
import type { Site } from './site';

/** כל סוגי המחברים. סוג חדש נכנס לתוכנה בהוספה לרשימה הזו בלבד. */
export const CONN_TYPES: ConnType[] = [
  basePin, base4, baseRibs, baseIn,
  haunch, endplate, fin, shearPlate, cleats, platePair,
  apexPlate, splicePlate, cover, miter,
  cap, gussetBolt, gussetTongue, cornerBolt, cornerTongue, weld, twinWeld,
  cleatPlate, cleatAngle, seatBolts, seatWeld, crossBolt, flyWeb, flyLug, hangBolt, hangLug, custom, ...STUDIO_TYPES,
].map((t) => ({ ...t, fits: (s: Site) => twinFits(t.key, s) ?? t.fits(s) }));
export const connType = (key: string): ConnType | undefined => CONN_TYPES.find((t) => t.key === key);
export const typesFor = (f: Family): ConnType[] => CONN_TYPES.filter((t) => t.families.includes(f));

export const FAMILY_NAME: Record<Family, string> = {
  base: 'בסיס עמוד', beamColumn: 'קורה לעמוד', beamBeam: 'קורה לקורה', apex: 'רכס או פינה', splice: 'המשך', cap: 'ראש עמוד', brace: 'אלכסון', web: 'מסבך, מעקה ומדרגה', seat: 'פטה על נושא', cross: 'הצטלבות', fly: 'מוט תמיכה לאגף', hang: 'מוט תלייה לפטות',
};

/** סדר ההעדפה בבחירה אוטומטית, לפי מה שמקובל בכל צומת */
export function preferred(s: Site): string[] {
  switch (s.family) {
    case 'base': return design().base === 'pinned' ? ['basePin', 'base4', 'baseIn'] : ['base4', 'baseIn'];
    case 'beamColumn': return s.sec.role === 'chord' ? ['weld', 'platePair', 'endplate', 'fin', 'gussetTongue'] : s.sec.role === 'rafter' ? ['haunch', 'endplate', 'platePair', 'fin', 'shearPlate', 'weld'] : ['fin', 'shearPlate', 'platePair', 'endplate', 'cleats', 'weld', 'gussetTongue'];
    case 'beamBeam': return s.main?.role === 'chord' ? ['fin', 'gussetTongue', 'shearPlate', 'cleats', 'weld'] : ['fin', 'shearPlate', 'cleats', 'weld', 'gussetTongue'];
    case 'apex': return s.sec.role === 'chord' ? ['miter', 'apexPlate'] : ['apexPlate', 'miter'];
    case 'splice': return s.sec.role === 'chord' && !['IPE', 'HEA', 'HEB', 'HEM', 'INP'].includes(sec(s.sec.profile).p.family) ? ['miter', 'splicePlate'] : ['cover', 'splicePlate', 'miter'];
    case 'cap': return ['cap', 'weld'];
    /* בפינה, כשפלטה על אלמנט אחד פוגעת בשני, פלטה פינתית קודמת לריתוך ישיר באתר */ case 'brace': return ['gussetBolt', 'gussetTongue', ...(s.mate ? ['cornerBolt', 'cornerTongue'] : []), 'weld'];
    case 'web': return [...(s.main?.twin ? ['twinWeld'] : []), 'weld', 'gussetBolt', 'gussetTongue'];
    case 'seat': return ['cleatPlate', 'cleatAngle', 'seatBolts', 'seatWeld'];
    case 'cross': return ['crossBolt'];
    case 'fly': return ['flyWeb', 'flyLug'];
    case 'hang': return ['hangBolt', 'hangLug'];
  }
}
/** מה לנסות כשהפרט הראשון מתנגש או לא נכנס: צעדים קטנים לפני החלפת סוג */
export const LADDER: Record<string, ConnParams[]> = {
  gussetBolt: [{ gap: 50 }, { gap: 90 }, { gap: 140 }, { gap: 200 }, { gap: 280 }, { gap: 380 }],
  gussetTongue: [{ gap: 50 }, { gap: 90 }, { gap: 140 }, { gap: 200 }, { gap: 280 }, { gap: 380 }],
  fin: [{ gap: 15 }, { cope: true }, { gap: 25 }, { inner: true }],
  cleatPlate: [{ rows: 1 }],
  cap: [{ stiff: false }],
};
