import { itemOf, ITEMS, type Item, type Value } from './catalog';

/*
 * בסיס התכן של הפרויקט. הפרויקט שומר רק את מה שהמתכנן קבע, וכל השאר בא מהקטלוג.
 * סדר הקדימות: ערך המתכנן (כולל ערך מנספח לאומי, עם המקור), הערך המומלץ בקטלוג, חסר.
 */
export interface Entry { /** null: הערך אושר כמו שהוא, ונרשם לו מקור בלבד */ value: Exclude<Value, null> | null; source: string }
export interface Change { id: string; from: Value; to: Value; source: string; by: string; at: string }
export interface DesignBasis { /** שם הנספח הלאומי או מסמך הבסיס */ annex: string; set: Record<string, Entry>; log: Change[] }
export const newBasis = (): DesignBasis => ({ annex: '', set: {}, log: [] });

export interface Gamma { M0: number; M1: number; M2: number; M5: number; c: number }
/** הערכים שהחישוב מקבל, ביחידות החישוב */
export interface Design {
  actions: { dead: number; live: number; snow: number; wind: boolean; vb: number; terrain: '0' | 'I' | 'II' | 'III' | 'IV' };
  /** מה שנשלח למנוע עם העומסים */
  factors: { Gsup: number; Ginf: number; Q: number; psiW: number; psiS: number; cdir: number; cseason: number; rho: number; cpiP: number; cpiS: number; mu1: number; phi0: number; am: number };
  /** רוח על מבנה פתוח או פתוח בחלקו. נשלח למנוע רק כשהוא נדרש. leak: חלק משטח הפאה */
  open: { doors: 'undecided' | 'closed' | 'open'; leak: number; phi: number | null; cfr: number; cfm: number };
  /** קווי הקשירה של פטות הגג נספרים בשלד */ ties?: true; gamma: Gamma; fck: number; /** חלק מחוזק החתך */ minor: number; clash: number; contact: number;
  limits: { drift: number; beam: number; purlin: number; girt: number; post: number; /** על איזה חלק מהעומס חל גבול השקיעה */ part: 'total' | 'variable' };
  /** פטות דקות דופן. S: N. C: N, כלומר Nmm למ"מ ולרדיאן. null: לא נמסר, ולכן אין ריסון */ thin: { roof: Cladding; wall: Cladding; screw: number; bendR: number; /** הפח, לחישוב S ו-CD כשלא נמסרו */ sheet: Sheet };
  /** יסוד בודד. 0: מידה לא ידועה */ foot: { L: number; W: number; H: number };
  /** pinned: פלטת מרכוז ושני עוגנים על הציר. pile: היסוד הוא ראש של כלונס */ base: 'pinned' | 'plate'; found: 'pad' | 'pile';
  /** D, L, skip, db, y: mm. k: kN/m³. F: מקדמי ביטחון כוללים */ pile: { D: number; L: number; n: number; db: number; alpha: number; skip: number; Fc: number; Ft: number; Fh: number; k1: number; k2: number; y: number; swell: boolean };
  /** E, MPa. qa, cu: kPa. rho: kN/m³. tie: הכוח האופקי נישא מחוץ ליסוד */ ground: { E: number; nu: number; qa: number; cu: number; mu: number; tie: boolean; rho: number; Gstb: number; gRh: number };
}
export interface Sheet { /** עובי נומינלי */ t: number; zinc: number; h: number; pitch: number; every: 1 | 2; at: 'trough' | 'crest' }
export interface Cladding { S: number | null; C: number | null }

/** ערך תקין לפי הקטלוג, או הסבר */
export function invalid(i: Item, v: unknown): string | null {
  if (typeof i.value === 'boolean') return typeof v === 'boolean' ? null : 'נדרש כן או לא';
  if (i.options) return i.options.some((o) => o.v === v) ? null : 'ערך לא מוכר';
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'אינו מספר';
  return (i.min !== undefined && v < i.min) || (i.max !== undefined && v > i.max) ? `מחוץ לתחום ${i.min} עד ${i.max}` : null;
}
export const entryOf = (b: DesignBasis, id: string): Entry | undefined => (Object.hasOwn(b.set, id) ? b.set[id] : undefined);
export function valueOf(b: DesignBasis, id: string): Value {
  const i = itemOf(id); if (!i) throw new Error(`ערך לא מוכר: ${id}`);
  const e = entryOf(b, id); return !i.fixed && e && e.value !== null ? e.value : i.value;
}
export const isChanged = (b: DesignBasis, i: Item): boolean => { const e = entryOf(b, i.id); return !!e && e.value !== null && e.value !== i.value; };

const memo = new WeakMap<DesignBasis, Design>();
/** ערך פגום נשאר כמו שהוא ונרשם ב-problems. הוא אינו מוחלף בערך אחר. */
/** רצפות, kN/m². psi: ψ0. בנפרד, כדי שמודל בלי רצפה לא ישתנה */
export const floorBasis = (b: DesignBasis) => ({ g: valueOf(b, 'floorG') as number, q: valueOf(b, 'floorQ') as number, psi: valueOf(b, 'psiP') as number });
export function resolve(b: DesignBasis): Design {
  let d = memo.get(b); if (d) return d;
  const n = (id: string) => valueOf(b, id) as number, l = (id: string) => valueOf(b, id) as number | null, k1 = (v: number | null) => (v === null ? null : v * 1e3);
  d = {
    actions: { dead: n('dead'), live: n('live'), snow: valueOf(b, 'snowOn') === 'no' ? 0 : n('snow'), wind: valueOf(b, 'wind') as boolean, vb: n('vb'), terrain: valueOf(b, 'terrain') as Design['actions']['terrain'] },
    factors: { Gsup: n('Gsup'), Ginf: n('Ginf'), Q: n('Q'), psiW: n('psiW'), psiS: n('psiS'), cdir: n('cdir'), cseason: n('cseason'), rho: n('rho'), cpiP: n('cpiP'), cpiS: n('cpiS'), mu1: n('mu1'), phi0: 1 / n('phi0'), am: n('am') },
    open: { doors: valueOf(b, 'doors') as Design['open']['doors'], leak: n('leak') / 100, phi: l('phi'), cfr: n('cfr'), cfm: n('cfm') },
    ...(valueOf(b, 'ties') === 'yes' ? { ties: true as const } : {}), gamma: { M0: n('M0'), M1: n('M1'), M2: n('M2'), M5: n('M5'), c: n('c') }, fck: n('fck'), minor: n('minor') / 100, clash: n('clash'), contact: n('contact'),
    limits: { drift: n('driftLimit'), beam: n('beamLimit'), purlin: n('purlinLimit'), girt: n('girtLimit'), post: n('postLimit'), part: valueOf(b, 'sagPart') as Design['limits']['part'] },
    thin: { roof: { S: k1(l('roofS')), C: l('roofC') }, wall: { S: k1(l('wallS')), C: l('wallC') }, screw: n('screw'), bendR: n('bendR'), sheet: { t: n('sheetT'), zinc: n('sheetZ'), h: n('sheetH'), pitch: n('sheetP'), every: valueOf(b, 'sheetE') === '1' ? 1 : 2, at: valueOf(b, 'sheetA') as Sheet['at'] } },
    base: valueOf(b, 'baseKind') as Design['base'], found: valueOf(b, 'footKind') as Design['found'],
    pile: { D: n('pileD'), L: n('pileL'), n: n('pileN'), db: n('pileB'), alpha: n('pileA'), skip: n('pileS'), Fc: n('pileFc'), Ft: n('pileFt'), Fh: n('pileFh'), k1: n('pileK1'), k2: n('pileK2'), y: n('pileY'), swell: valueOf(b, 'swell') === 'yes' },
    foot: { L: n('footL'), W: n('footW'), H: n('footH') },
    ground: { E: n('soilE'), nu: n('soilNu'), qa: n('soilQ'), cu: n('soilC'), mu: n('soilMu'), tie: valueOf(b, 'footTie') === 'yes', rho: n('rhoC'), Gstb: n('Gstb'), gRh: n('gRh') },
  };
  memo.set(b, d); return d;
}

/** מה מונע הסתמכות על הערכים: ערך מחוץ לתחום, או שינוי של ערך תקני בלי מקור */
export function problems(b: DesignBasis): string[] {
  const out: string[] = [];
  for (const [id, e] of Object.entries(b.set)) {
    const i = itemOf(id); if (!i) { out.push(`בהגדרות ההנדסיות יש ערך לא מוכר: ${id}`); continue; }
    if (i.fixed) { out.push(`${i.label}: ערך קבוע שאי אפשר לשנות`); continue; }
    if (e.value === null) continue;
    const bad = invalid(i, e.value); if (bad) out.push(`${i.label}: הערך ${String(e.value)} ${bad}`);
    else if (i.strict && e.value !== i.value && !e.source.trim()) out.push(i.value === null ? `${i.label} נקבע בלי לציין מקור` : `${i.label} שונה מ-${String(i.value)} ל-${String(e.value)} בלי לציין מקור`);
  }
  const cp = valueOf(b, 'cpiP'), cs = valueOf(b, 'cpiS'); if (typeof cp === 'number' && typeof cs === 'number' && cp < cs) out.push('הלחץ הפנימי הגבוה קטן מהנמוך');
  return out;
}

const G = ['M0', 'M1', 'M2', 'M5', 'c'] as const;
/** מה לומר בדוח המחבר על מקור מקדמי הביטחון */
export function note(b: DesignBasis): string {
  const ch = G.filter((k) => isChanged(b, itemOf(k)!)), ed = 'EN 1993-1-8:2005';
  if (!ch.length) return `${ed}, ערכים מומלצים.${b.annex.trim() ? ` נרשם: ${b.annex.trim()}` : ' הנספח הלאומי של ת"י 1225 לא היה זמין'}`;
  return `${ed}, מקדמים שהוזנו ידנית ולא אומתו: ${ch.map((k) => `γ${k}=${String(valueOf(b, k))} (${entryOf(b, k)!.source.trim() || 'בלי מקור'})`).join(', ')}`;
}

/** קביעת ערך. value null: חזרה לברירת המחדל. source לבדו: תיעוד בלי שינוי ערך. כל שינוי ערך נרשם ביומן. */
export function setValue(b: DesignBasis, id: string, value: Value, source: string | undefined, by: string, at: string): DesignBasis {
  const i = itemOf(id); if (!i || i.fixed) throw new Error(`אי אפשר לשנות את ${i?.label ?? id}`);
  const bad = value === null ? null : invalid(i, value); if (bad) throw new Error(`${i.label}: ${bad}`);
  const from = valueOf(b, id), old = entryOf(b, id), src = (source ?? old?.source ?? '').trim(), v = value === i.value ? null : value, set = { ...b.set };
  if (v === null && !src) delete set[id]; else set[id] = { value: v, source: src };
  const next = { ...b, set }, to = valueOf(next, id), last = b.log[b.log.length - 1];
  // מקור שנוסף אחרי השינוי משלים את הרישום האחרון של אותו ערך
  if (to === from) { const k = b.log.map((c) => c.id).lastIndexOf(id); return { ...next, log: k >= 0 && src && !b.log[k]!.source ? b.log.map((c, n) => (n === k ? { ...c, source: src } : c)) : b.log }; }
  return { ...next, log: last?.id === id && last.by === by && at.slice(0, 16) === last.at.slice(0, 16) ? [...b.log.slice(0, -1), { ...last, to, source: src, at }].filter((c) => c.from !== c.to) : [...b.log, { id, from, to, source: src, by, at }] };
}
export { GROUPS, ITEMS, itemOf, LIMIT_SOURCE, STANDARDS } from './catalog';
export type { Affects, Evidence, GroupId, Item, Value } from './catalog';

/** קריאה מקובץ. שדות פגומים נזרקים, וערך לא חוקי נשמר כדי ש-problems ידווח עליו. */
export function parseBasis(o: unknown): DesignBasis {
  const r = (o && typeof o === 'object' && !Array.isArray(o) ? o : {}) as Partial<DesignBasis>, set: DesignBasis['set'] = {};
  for (const [k, e] of Object.entries(r.set && typeof r.set === 'object' ? r.set : {})) if (e && typeof e === 'object') set[k] = { value: (['number', 'string', 'boolean'].includes(typeof e.value) ? e.value : null) as Entry['value'], source: typeof e.source === 'string' ? e.source : '' };
  return { annex: typeof r.annex === 'string' ? r.annex : '', set, log: Array.isArray(r.log) ? r.log.filter((c) => c && typeof c === 'object' && typeof c.id === 'string') : [] };
}
/** קובץ שנשמר לפני מרכז ההגדרות: העומסים, המקדמים ו-fck עוברים כמו שהם */
export function fromLegacy(actions: unknown, settings: unknown): DesignBasis {
  const a = (actions ?? {}) as Record<string, unknown>, s = (settings ?? {}) as { fck?: unknown; code?: { annex?: unknown; gamma?: Record<string, unknown> } }, b = newBasis(), src = typeof a.source === 'string' ? a.source.trim() : '', annex = typeof s.code?.annex === 'string' ? s.code.annex.trim() : '';
  b.annex = annex;
  const put = (id: string, v: unknown, source: string) => { const i = itemOf(id)!; if (v === undefined || (v === i.value && !source)) return; b.set[id] = { value: v === i.value ? null : (v as Entry['value']), source }; };
  for (const k of ['dead', 'live', 'snow', 'wind', 'vb', 'terrain']) put(k, a[k], src);
  for (const k of G) { const v = s.code?.gamma?.[k]; if (v !== itemOf(k)!.value) put(k, v, annex); }
  put('fck', s.fck, ''); return b;
}

/** מה עוד לא הוכרע. אינו עוצר מידול או אנליזה, ונרשם במצב הבדיקות ובאישור. */
export type GapKind = 'value' | 'site' | 'decide' | 'reason' | 'uncovered';
export interface Gap { id: string; kind: GapKind; text: string }
export const GAP_TEXT: Record<GapKind, string> = { value: 'חסר ערך', site: 'עדיין לא נקבע', decide: 'לא הוחלט אם חל', reason: 'לא חל, בלי נימוק', uncovered: 'חל, ואינו מחושב בתוכנה' };
const COVERED = new Set(['wind', 'snowOn']);
/** ערך של סוג הביסוס שלא נבחר: אינו נכנס לחישוב, ולכן אינו מוצג ואינו פער */
export const unused = (b: DesignBasis, id: string): boolean => { const pile = valueOf(b, 'footKind') === 'pile'; return pile ? ['soilQ', 'soilMu', 'gRh', 'soilE', 'soilNu', 'Gstb'].includes(id) : id === 'swell' || id.startsWith('pile') || ((id === 'soilE' || id === 'soilNu') && valueOf(b, 'baseKind') === 'pinned'); };
export function gaps(b: DesignBasis): Gap[] {
  const out: Gap[] = [], put = (id: string, kind: GapKind) => out.push({ id, kind, text: GAP_TEXT[kind] }), wind = valueOf(b, 'wind'), snow = valueOf(b, 'snowOn');
  for (const i of ITEMS) {
    if (i.fixed) continue;
    const v = valueOf(b, i.id), src = !!entryOf(b, i.id)?.source.trim();
    if (i.group === 'applies') { if (v === 'open') put(i.id, 'decide'); else if ((v === 'no' || v === false) && !src) put(i.id, 'reason'); else if (v === 'yes' && !COVERED.has(i.id)) put(i.id, 'uncovered'); continue; }
    if (i.only || (i.auto && v === null) || unused(b, i.id)) continue;
    if (v === null) { put(i.id, 'value'); continue; }
    if ((!wind && (i.id === 'vb' || i.id === 'terrain')) || (i.id === 'snow' && snow !== 'yes')) continue;
    if (i.id === 'snow' && v === 0) put(i.id, 'value'); else if (i.evidence === 'start' && !src && !isChanged(b, i)) put(i.id, 'site');
  }
  return out;
}
