/*
 * קטלוג הערכים ההנדסיים: המקום היחיד בתוכנה שבו כתוב ערך של תקן, עומס, סבולת או הנחת חישוב.
 * הקוד המחשב מקבל את הערכים דרך resolve ואינו מכיל אותם. הסריקה ב-tests/basis.test.ts שומרת על זה.
 *
 * evidence, על מה נשען ערך ברירת המחדל:
 *   read     נקרא מהתקן עצמו
 *   library  זהה לערך שבספרייה eurocodepy 2026. התקן עצמו לא נקרא
 *   memory   ערך מקובל שלא הוצלב מול מסמך
 *   software הנחה או סף של התוכנה, לא סעיף בתקן
 *   start    ערך התחלה בלבד. המתכנן קובע
 * value null: חסר. חסר אינו אפס, והבדיקה שזקוקה לו אינה יכולה להסתיים.
 */
export type Evidence = 'read' | 'library' | 'memory' | 'software' | 'start';
export type Value = number | string | boolean | null;
export type GroupId = 'applies' | 'actions' | 'wind' | 'combos' | 'resistance' | 'stability' | 'service' | 'tolerance' | 'engine' | 'thin' | 'ground';
/** מה מתבטל בשינוי: האנליזה וכל מה שאחריה, המחברים, בדיקת השירות או הגאומטריה */
export type Affects = 'analysis' | 'joints' | 'service' | 'geometry' | 'thin' | 'none';
export interface Item {
  id: string; group: GroupId; label: string; unit: string; value: Value; ref: string; evidence: Evidence; affects: Affects;
  min?: number; max?: number; step?: number; options?: { v: string; label: string }[];
  /** שינוי בלי מקור עוצר שחרור */ strict?: true;
  /** מוצג ואינו ניתן לשינוי: סף שמגן על התוצאה */ fixed?: true;
  /** נדרש רק במבנים מסוימים, ולכן ערך חסר אינו פער כללי. כשהוא נדרש החישוב נעצר ומבקש אותו */ only?: string;
  /** מותר להשאיר ריק: אז הערך מחושב, וזה מה שמוצג */ auto?: string;
  hint?: string;
}
export const GROUPS: { id: GroupId; name: string }[] = [
  { id: 'applies', name: 'מה חל על המבנה' }, { id: 'actions', name: 'עומסים באתר' }, { id: 'wind', name: 'רוח ושלג' }, { id: 'combos', name: 'צירופי עומסים' }, { id: 'resistance', name: 'חומרים ומקדמי ביטחון' }, { id: 'ground', name: 'יסודות וקרקע' },
  { id: 'service', name: 'גבולות שקיעה והיסט' }, { id: 'thin', name: 'פטות וחיפוי' }, { id: 'stability', name: 'הנחות יציבות וחישוב' }, { id: 'tolerance', name: 'סבולות גאומטריות' }, { id: 'engine', name: 'בקרת החישוב' },
];
export const STANDARDS = [
  { part: 'EN 1990:2002+A1', topic: 'צירופי עומסים' }, { part: 'EN 1991-1-1, 1991-1-3, 1991-1-4', topic: 'עומסים קבועים, שימושיים, שלג ורוח' },
  { part: 'EN 1993-1-1:2005', topic: 'יציבות, סטיות ומקדמי חתך' }, { part: 'EN 1993-1-3:2006, 1993-1-5:2006', topic: 'פטות דקות דופן' }, { part: 'EN 1993-1-8:2005', topic: 'מחברים' }, { part: 'EN 1992-1-1, 1992-4', topic: 'לחץ על הבטון ועיגון' }, { part: 'EN 1997-1:2004', topic: 'יסוד בודד' },
];
const YES = [{ v: 'open', label: 'לא הוחלט' }, { v: 'yes', label: 'חל' }, { v: 'no', label: 'לא חל' }];
const TERRAIN = [{ v: '0', label: '0: ים או חוף פתוח' }, { v: 'I', label: 'I: שטח מישורי חשוף' }, { v: 'II', label: 'II: שטח פתוח, מכשולים בודדים' }, { v: 'III', label: 'III: פרברים, יער, כפר' }, { v: 'IV', label: 'IV: עירוני צפוף' }];
const DOORS = [{ v: 'undecided', label: 'לא הוחלט' }, { v: 'closed', label: 'סגורים' }, { v: 'open', label: 'עלולים להיות פתוחים' }];
const site = (id: string, label: string, value: number, unit: string, max: number, step: number, ref: string): Item => ({ id, group: 'actions', label, unit, value, ref, evidence: 'start', affects: 'analysis', min: 0, max, step });
const applies = (id: string, label: string): Item => ({ id, group: 'applies', label, unit: '', value: 'open', options: YES, ref: 'החלטת המתכנן', evidence: 'start', affects: 'none' });
const gM = (id: string, label: string, value: number, ref: string, evidence: Evidence): Item => ({ id, group: 'resistance', label, unit: '', value, min: 1, max: 3, step: 0.05, ref, evidence, affects: 'joints', strict: true });
const comb = (id: string, label: string, value: number, min: number, max: number, ref: string): Item => ({ id, group: 'combos', label, unit: '', value, min, max, step: 0.05, ref, evidence: 'library', affects: 'analysis', strict: true });
const clad = (id: string, label: string, unit: string, max: number, step: number, ref: string, hint: string): Item => ({ id, group: 'thin', label, unit, value: null, min: 0, max, step, ref, hint, evidence: 'start', affects: 'thin', strict: true, auto: 'מחושב מהפח' });
const ground = (id: string, label: string, unit: string, value: number, min: number, max: number, step: number, ref: string, hint: string): Item => ({ id, group: 'ground', label, unit, value, min, max, step, ref, ...(hint ? { hint } : {}), evidence: 'start', affects: 'joints' });
const sheet = (id: string, label: string, unit: string, value: number, min: number, max: number, step: number, ref: string, hint = ''): Item => ({ id, group: 'thin', label, unit, value, min, max, step, ref, ...(hint ? { hint } : {}), evidence: 'start', affects: 'thin' });
const CS = 'EN 1993-1-3 10.1.1(6). מיצרן החיפוי, לפי ההברגה בפועל', CC = 'EN 1993-1-3 10.1.5.2. מיצרן החיפוי, מחישוב או מניסוי', HS = 'S, החלק ששייך לפטה אחת', HC = 'CD, מומנט למטר פטה ולרדיאן';
/** EN 1993-1-1 7.2 משאיר את הגבולות לנספח הלאומי וללקוח */
export const LIMIT_SOURCE = 'ערכי ההתחלה מהנספח הצרפתי ל-EN 1993-1-1, לצירוף אופייני, כפי שהוא מצוטט במדריך Steel Buildings in Europe חלק 4, נספח A. לגג תחת עומס משתנה בלבד המדריך מביא L/250. הנספח עצמו לא נקרא, והנספח של ת״י 1225 לא היה זמין. המתכנן קובע את הגבול מול הלקוח ויצרן החיפוי';
const limit = (id: string, label: string, unit: string, value: number, row: string, hint: string): Item => ({ id, group: 'service', label, unit, value, min: 50, max: 2000, step: 10, ref: `הנספח הצרפתי, ${row}. ${LIMIT_SOURCE}`, evidence: 'start', affects: 'service', hint });

export const ITEMS = [
  { id: 'wind', group: 'applies', label: 'רוח', unit: '', value: true, ref: 'EN 1991-1-4', evidence: 'start', affects: 'analysis', hint: 'אזורי לחץ לפי EN 1991-1-4, כל הכיוונים' },
  applies('snowOn', 'שלג'), applies('seismic', 'רעידת אדמה'), applies('temperature', 'טמפרטורה'), applies('cranes', 'עגורנים'), applies('floors', 'רצפות ומשטחי ציוד'),

  site('dead', 'חיפוי ותוספות קבועות', 0.12, 'kN/m²', 10, 0.05, 'ערך התחלה. לפי ת״י 412 ומפרט החיפוי'),
  site('live', 'שימושי בגג', 0.5, 'kN/m²', 10, 0.05, 'ערך התחלה. לפי ת״י 412'),
  { ...site('floorG', 'רצפות: קבוע, בלי משקל הקורות', 2.5, 'kN/m²', 50, 0.1, 'ערך התחלה: פח מורכב ובטון דק עם ריצוף קל. לפי מפרט הרצפה'), only: 'בשימוש רק כשיש רצפות' }, { ...site('floorQ', 'רצפות: שימושי', 3, 'kN/m²', 100, 0.25, 'ערך התחלה. לפי השימוש בת״י 412'), only: 'בשימוש רק כשיש רצפות' },
  site('snow', 'שלג על הקרקע', 0, 'kN/m²', 10, 0.05, 'ערך התחלה. לפי מיקום האתר וגובהו'),
  { ...site('vb', 'מהירות רוח בסיסית', 30, 'm/s', 80, 1, 'ערך מקובל. לפי מדריך משרד הבינוי לת״י 414, ברוב הארץ 24 עד 34. לקבוע לפי מפת התקן'), min: 10 },
  { id: 'terrain', group: 'actions', label: 'סוג שטח', unit: '', value: 'II', options: TERRAIN, ref: 'ערך התחלה. EN 1991-1-4 טבלה 4.1', evidence: 'start', affects: 'analysis' },

  { id: 'cdir', group: 'wind', label: 'מקדם כיוון', unit: '', value: 1, min: 0.5, max: 1.2, step: 0.05, ref: 'EN 1991-1-4 4.2(2)P, ערך מומלץ', evidence: 'library', affects: 'analysis', strict: true },
  { id: 'cseason', group: 'wind', label: 'מקדם עונה', unit: '', value: 1, min: 0.5, max: 1.2, step: 0.05, ref: 'EN 1991-1-4 4.2(2)P, ערך מומלץ', evidence: 'memory', affects: 'analysis', strict: true },
  { id: 'rho', group: 'wind', label: 'צפיפות האוויר', unit: 'kg/m³', value: 1.25, min: 0.9, max: 1.4, step: 0.01, ref: 'EN 1991-1-4 4.5(1), ערך מומלץ', evidence: 'library', affects: 'analysis', strict: true },
  { id: 'cpiP', group: 'wind', label: 'לחץ פנימי, הגבוה', unit: 'cpi', value: 0.2, min: -0.9, max: 0.9, step: 0.05, ref: 'EN 1991-1-4 7.2.9(6), הערה 2', evidence: 'read', affects: 'analysis', strict: true, hint: 'פתחים שבמודל נבדקים בנוסף, לפי 7.2.9(5)' },
  { id: 'cpiS', group: 'wind', label: 'לחץ פנימי, הנמוך', unit: 'cpi', value: -0.3, min: -0.9, max: 0.9, step: 0.05, ref: 'EN 1991-1-4 7.2.9(6), הערה 2', evidence: 'read', affects: 'analysis', strict: true },
  { id: 'doors', group: 'wind', label: 'שערים, דלתות וחלונות בסערה', unit: '', value: 'undecided', options: DOORS, ref: 'EN 1991-1-4 7.2.9(3). החלטת המתכנן', evidence: 'start', affects: 'analysis', only: 'נדרש כשיש שער או חלון', hint: 'סגורים: המצב הפתוח הוא מצב תאונתי שהתוכנה אינה מחשבת' },
  { id: 'leak', group: 'wind', label: 'חדירות הרקע של המעטפת', unit: '%', value: 0.01, min: 0, max: 1, step: 0.01, ref: 'EN 1991-1-4 7.2.9(2): בדרך כלל 0.01% עד 0.1%. נלקח הקצה המחמיר', evidence: 'read', affects: 'analysis', strict: true, only: 'בשימוש כשיש פתחים' },
  { id: 'phi', group: 'wind', label: 'חסימה מתחת לגג פתוח, φ', unit: '', value: null, min: 0, max: 1, step: 0.1, ref: 'EN 1991-1-4 7.3(2). החלטת המתכנן לפי השימוש', evidence: 'start', affects: 'analysis', only: 'נדרש רק בגג פתוח', hint: '0: ריק. 1: חסום בסחורה עד השפה' },
  { id: 'cfr', group: 'wind', label: 'מקדם חיכוך הרוח', unit: '', value: 0.04, min: 0, max: 0.1, step: 0.01, ref: 'EN 1991-1-4 טבלה 7.10: צלעות וגלים 0.04, מחוספס 0.02, חלק 0.01', evidence: 'read', affects: 'analysis', strict: true, only: 'בגג פתוח, ובמבנה סגור ארוך לפי 5.3(4)' },
  { id: 'cfm', group: 'wind', label: 'מקדם כוח על שלד חשוף', unit: '', value: 2, min: 0, max: 3, step: 0.1, ref: 'EN 1991-1-4 7.7(1), הערה 1. בלי הפחתה לקצה חופשי', evidence: 'read', affects: 'analysis', strict: true, only: 'בשימוש רק בגג פתוח' },
  { id: 'mu1', group: 'wind', label: 'מקדם צורה לשלג μ1', unit: '', value: 0.8, min: 0, max: 2, step: 0.05, ref: 'EN 1991-1-3 5.3, גג עד 30°', evidence: 'library', affects: 'analysis', strict: true },

  comb('Gsup', 'γG, קבוע מכביד', 1.35, 1, 2, 'EN 1990 טבלה A1.2(B), ערך מומלץ'), comb('Ginf', 'γG, קבוע מקל', 1, 0, 1, 'EN 1990 טבלה A1.2(B), ערך מומלץ'), comb('Q', 'γQ, עומס משתנה', 1.5, 1, 2, 'EN 1990 טבלה A1.2(B), ערך מומלץ'),
  comb('psiW', 'ψ0, רוח', 0.6, 0, 1, 'EN 1990 טבלה A1.1, ערך מומלץ'), { ...comb('psiP', 'ψ0, שימושי ברצפות', 0.7, 0, 1, 'EN 1990 טבלה A1.1, קטגוריות A עד D. באחסון: 1.0'), only: 'בשימוש רק כשיש רצפות' }, comb('psiS', 'ψ0, שלג', 0.5, 0, 1, 'EN 1990 טבלה A1.1, עד 1000 מ׳ מעל פני הים'),

  gM('M0', 'γM0, חתך', 1, 'EN 1993-1-1 6.1, ערך מומלץ', 'read'), gM('M1', 'γM1, יציבות', 1, 'EN 1993-1-1 6.1, ערך מומלץ', 'read'), gM('M2', 'γM2, ברגים וריתוך', 1.25, 'EN 1993-1-8 טבלה 2.1, ערך מומלץ', 'read'),
  gM('M5', 'γM5, צינורות', 1, 'EN 1993-1-8 טבלה 2.1, ערך מומלץ', 'read'), gM('c', 'γc, בטון', 1.5, 'EN 1992-1-1 2.4.2.4, ערך מומלץ', 'library'),
  { id: 'fck', group: 'resistance', label: 'חוזק בטון ליסודות, fck', unit: 'MPa', value: 25, min: 12, max: 90, step: 5, ref: 'ב-30: 30 MPa בקובייה, C25/30. נמסר לפרויקט', hint: 'חוזק גליל, ולא חוזק קובייה', evidence: 'start', affects: 'joints' },

  { id: 'baseKind', group: 'ground', label: 'בסיס העמוד', unit: '', value: 'pinned', options: [{ v: 'pinned', label: 'פרקי: פלטת מרכוז' }, { v: 'plate', label: 'פלטה עם ארבעה עוגנים' }], ref: 'נמסר לפרויקט: בלי העברת מומנט ליסוד', hint: 'פרקי: שני עוגנים על ציר העמוד ופלטת מרכוז צרה. לעמוד I או H אנכי', evidence: 'start', affects: 'analysis' },
  { id: 'footKind', group: 'ground', label: 'ביסוס', unit: '', value: 'pile', options: [{ v: 'pile', label: 'כלונס עם ראש' }, { v: 'pad', label: 'יסוד בודד' }], ref: 'נמסר לפרויקט: אין רצפת בטון', hint: 'בכלונס, מידות היסוד הן מידות הראש', evidence: 'start', affects: 'analysis' },
  ground('pileD', 'כלונס: קוטר', 'מ״מ', 700, 300, 1500, 50, 'ערך התחלה, נבדק מול הכוחות', ''), ground('pileL', 'כלונס: עומק התחתית', 'מ״מ', 9000, 3000, 30000, 500, 'עומק מינימלי של 9 מ׳ בדוח ביסוס בכפר מנחם 32227, סעיף 5.1. לפי דוח הקרקע', 'מפני ראש הכלונס'),
  ground('pileN', 'כלונס: מספר מוטות', '', 10, 5, 40, 1, 'ערך התחלה, נבדק מול הכוחות', ''), ground('pileB', 'כלונס: קוטר מוט', 'מ״מ', 16, 12, 40, 2, 'מינימום 16 בדוחות ביסוס בחרסית, לפי ת״י 940', ''),
  ground('pileA', 'כלונס: מקדם הידבקות α', '', 0.5, 0.2, 1, 0.05, 'מדריך LDSA 2017 לכלונסאות בחרסית, טבלה 2', 'חיכוך = α · cu'), ground('pileS', 'כלונס: עומק בלי חיכוך', 'מ״מ', 3000, 0, 10000, 250, 'דוח ביסוס בנס ציונה 5301-0, סעיף 4.3. לפי דוח הקרקע', 'השכבה שמתייבשת, מתכווצת ותופחת'),
  ground('pileFc', 'כלונס: מקדם ביטחון ללחיצה', '', 2.6, 1.5, 4, 0.1, 'מדריך LDSA 2017 לכלונסאות בחרסית, טבלה 3, בלי ניסוי העמסה', ''), ground('pileFt', 'כלונס: מקדם ביטחון לעקירה', '', 3, 1.5, 5, 0.1, 'מדריך LDSA 2017 לכלונסאות בחרסית, טבלה 3, בלי ניסוי העמסה', ''), ground('pileFh', 'כלונס: מקדם ביטחון לכוח אופקי', '', 2.5, 1.5, 4, 0.1, 'ערך מקובל 2 עד 3. לפי דוח הקרקע', ''),
  ground('pileK1', 'קרקע: קפיץ אופקי עד 3 מ׳', 'kN/m³', 5000, 500, 200000, 500, '0.5 ק״ג/סמ״ק: דוח ביסוס בנס ציונה 5301-0, סעיף 4.3. לפי דוח הקרקע', ''), ground('pileK2', 'קרקע: קפיץ אופקי מתחת ל-3 מ׳', 'kN/m³', 30000, 500, 500000, 1000, '3.0 ק״ג/סמ״ק: דוח ביסוס בנס ציונה 5301-0, סעיף 4.3. לפי דוח הקרקע', ''), ground('pileY', 'כלונס: תזוזה מותרת בראש', 'מ״מ', 10, 1, 50, 1, 'החלטת המתכנן', 'בעומס בלי מקדמים'),
  { id: 'swell', group: 'ground', label: 'חרסית תופחת', unit: '', value: 'yes', options: [{ v: 'yes', label: 'כן' }, { v: 'no', label: 'לא' }], ref: 'הנחה זהירה עד דוח הקרקע', hint: 'כן: זיון הכלונס נבדק גם למתיחה מתפיחה', evidence: 'start', affects: 'joints' },
  { ...ground('footL', 'יסוד: אורך', 'מ״מ', 1000, 0, 10000, 50, 'נמסר לפרויקט', 'בכיוון גובה העמוד. 0: לא ידוע'), affects: 'analysis' }, { ...ground('footW', 'יסוד: רוחב', 'מ״מ', 1000, 0, 10000, 50, 'נמסר לפרויקט', '0: לא ידוע'), affects: 'analysis' }, ground('footH', 'יסוד: גובה', 'מ״מ', 1000, 0, 5000, 50, 'נמסר לפרויקט', '0: לא ידוע'),
  { ...ground('soilE', 'קרקע: מודול אלסטיות', 'MPa', 25, 0, 500, 5, 'ערך מקובל לחרסית קשה, בצד הגבוה. לפי דוח הקרקע', '0: בסיס שאינו מסתובב, למשל על כלונסאות או רפסודה. ערך גבוה נותן מומנט גדול יותר בבסיס'), affects: 'analysis' }, { ...ground('soilNu', 'קרקע: מקדם פואסון', '', 0.5, 0, 0.5, 0.05, 'חרסית רוויה, עומס קצר', ''), affects: 'analysis' },
  ground('soilQ', 'קרקע: מאמץ מגע מותר', 'kPa', 100, 10, 2000, 5, 'ערך מקובל לחרסית: 50 עד 150. לפי דוח הקרקע', 'מותר, בלי מקדמים. 100 kPa הם 1 ק״ג לסמ״ר'), ground('soilC', 'קרקע: חוזק גזירה לא מנוקז, cu', 'kPa', 50, 5, 500, 5, 'ערך מקובל לחרסית בינונית. לפי דוח הקרקע', 'להחלקה'), ground('soilMu', 'קרקע: מקדם חיכוך מתחת ליסוד', '', 0.35, 0.1, 0.8, 0.05, 'ערך מקובל לחרסית. לפי דוח הקרקע', 'להחלקה'),
  { id: 'footTie', group: 'ground', label: 'רצפה או קורת קשר נושאת את הכוח האופקי', unit: '', value: 'no', options: [{ v: 'no', label: 'לא' }, { v: 'yes', label: 'כן' }], ref: 'החלטת המתכנן', hint: 'כן: בלי החלקה, ובלי המומנט של הכוח האופקי ביסוד. הקשר עצמו אינו נבדק', evidence: 'start', affects: 'joints' },
  { ...ground('rhoC', 'משקל מרחבי של בטון', 'kN/m³', 25, 20, 27, 0.5, 'EN 1991-1-1 טבלה A.1: 24, ועוד 1 לזיון', ''), evidence: 'memory', strict: true }, { ...ground('Gstb', 'γG,stb, קבוע מייצב', '', 0.9, 0.5, 1, 0.05, 'EN 1997-1 טבלה A.1, ערך מומלץ', ''), evidence: 'library', strict: true }, { ...ground('gRh', 'γR;h, החלקה', '', 1.1, 1, 2, 0.05, 'EN 1997-1 טבלה A.5, R2, ערך מומלץ', ''), evidence: 'library', strict: true },

  limit('driftLimit', 'היסט ראש עמוד', 'H /', 150, 'מסגרת בלי עגורן', 'יחסית לבסיס. קבוע ומשתנה יחד'), limit('beamLimit', 'שקיעת קורה', 'L /', 200, 'גגות', 'קורות וקורות גג. הרכיב האנכי, בין התמיכות'),
  limit('purlinLimit', 'שקיעת פטת גג', 'L /', 200, 'גגות', 'השקול בשני הצירים. יצרן החיפוי עשוי לדרוש גבול אחר'), limit('girtLimit', 'שקיעת פטת קיר', 'L /', 150, 'פטה שנושאת חיפוי מתכת', 'השקול בשני הצירים'), limit('postLimit', 'כיפוף עמוד', 'L /', 150, 'עמוד שנושא חיפוי מתכת', 'גם עמוד חזית. יחסית לקו שבין הבסיס לראש'),
  { id: 'sagPart', group: 'service', label: 'גבול השקיעה חל על', unit: '', value: 'total', options: [{ v: 'total', label: 'קבוע ומשתנה יחד' }, { v: 'variable', label: 'עומס משתנה בלבד' }], ref: 'EN 1990 A1.4.3: כל גבול נקבע יחד עם העומס שהוא חל עליו', evidence: 'software', affects: 'service' },

  sheet('sheetT', 'חיפוי: עובי הפח', 'מ״מ', 0.6, 0.4, 1.5, 0.05, 'פח טרפזי 0.6, נמסר לפרויקט', 'עובי נומינלי, כולל הציפוי'), sheet('sheetH', 'חיפוי: גובה הגל', 'מ״מ', 40, 10, 200, 1, 'איסכורית 5 גלים, קטלוג צינומטל. לאמת מול הפח שנקנה'), sheet('sheetP', 'חיפוי: פסיעת הגל', 'מ״מ', 225, 50, 400, 5, 'איסכורית 5 גלים, קטלוג צינומטל. ב-4 גלים: גובה 38, פסיעה 333'),
  { id: 'sheetZ', group: 'thin', label: 'חיפוי: עובי הציפוי', unit: 'מ״מ', value: 0.04, min: 0, max: 0.1, step: 0.01, ref: 'EN 1993-1-3 3.2.4, גלוון 275 g/m²', evidence: 'memory', affects: 'thin', strict: true },
  { id: 'sheetE', group: 'thin', label: 'חיפוי: בורג לפטה', unit: '', value: '1', options: [{ v: '1', label: 'בכל גל' }, { v: '2', label: 'בכל גל שני' }], ref: 'EN 1993-1-3 10.1.1(10), טבלה 10.3. לקבוע לפי ההברגה בפועל', hint: 'גל שני מוריד את S לחמישית', evidence: 'start', affects: 'thin' },
  { id: 'sheetA', group: 'thin', label: 'חיפוי: מקום הבורג', unit: '', value: 'trough', options: [{ v: 'trough', label: 'בתחתית הגל' }, { v: 'crest', label: 'בראש הגל' }], ref: 'EN 1993-1-3 טבלה 10.3. בעילוי אין בטבלה ערך לבורג בראש הגל', evidence: 'start', affects: 'thin' },
  clad('roofS', 'גג: קשיחות גזירה של החיפוי', 'kN', 1e6, 100, CS, HS), clad('roofC', 'גג: קשיחות סיבוב של החיפוי', 'Nm/m', 1e5, 50, CC, HC), clad('wallS', 'קיר: קשיחות גזירה של החיפוי', 'kN', 1e6, 100, CS, HS), clad('wallC', 'קיר: קשיחות סיבוב של החיפוי', 'Nm/m', 1e5, 50, CC, HC),
  { id: 'screw', group: 'thin', label: 'מקום הבורג על האגף', unit: 'מרוחב האגף', value: 0.5, min: 0.1, max: 0.9, step: 0.05, ref: 'הנחת תוכנה: הבורג באמצע האגף', hint: 'מרחק מהגוף', evidence: 'software', affects: 'thin', strict: true },
  { id: 'bendR', group: 'thin', label: 'רדיוס כיפוף פנימי', unit: 'מהעובי', value: 1.5, min: 0, max: 5, step: 0.25, ref: 'הנחת תוכנה. בקטלוג אין רדיוס. EN 1993-1-3 5.1(4)', evidence: 'software', affects: 'thin', strict: true },

  { id: 'phi0', group: 'stability', label: 'סטיית עמודים התחלתית φ0', unit: '1 /', value: 200, min: 100, max: 400, step: 10, ref: 'EN 1993-1-1 5.3.2(3)', evidence: 'memory', affects: 'analysis', strict: true },
  { id: 'am', group: 'stability', label: 'מקדם מספר העמודים αm', unit: '', value: 1, min: 0.7, max: 1, step: 0.05, ref: 'EN 1993-1-1 5.3.2(3). 1 הוא הערך המחמיר', evidence: 'software', affects: 'analysis', strict: true },
  { id: 'ties', group: 'stability', label: 'קווי הקשירה של פטות הגג מייצבים את השלד', unit: '', value: 'no', options: [{ v: 'no', label: 'לא' }, { v: 'yes', label: 'כן, ברגים דרוכים' }], ref: 'החלטת המתכנן', hint: 'כן: פטות הגג נתמכות לצד בזוויתנים שביניהן, ולא בחיפוי. דורש ברגים דרוכים בקווים ובאלכסוני העיגון, כדי שלא תהיה החלקה בקדחים. התוכנה אינה בודקת את כוח החיכוך', evidence: 'software', affects: 'analysis' },
  { id: 'minor', group: 'stability', label: 'סף לכוח משני שמותר להזניח', unit: '%', value: 5, min: 0, max: 10, step: 1, ref: 'הנחת תוכנה, בדומה ל-EN 1993-1-8 6.2.7.1. אינו סעיף בתקן', evidence: 'software', affects: 'joints', strict: true },

  { id: 'clash', group: 'tolerance', label: 'חדירה שאינה התנגשות', unit: 'מ״מ', value: 0.8, min: 0.2, max: 2, step: 0.1, ref: 'סף תוכנה', evidence: 'software', affects: 'geometry', strict: true },
  { id: 'contact', group: 'tolerance', label: 'מרווח מגע בריתוך ובברגים', unit: 'מ״מ', value: 1.5, min: 0.5, max: 3, step: 0.1, ref: 'סף תוכנה', evidence: 'software', affects: 'geometry', strict: true },

  { id: 'dN', group: 'engine', label: 'פער מותר בין המנועים, כוח', unit: 'kN', value: 0.5, ref: 'או 1% מהערך המרבי', evidence: 'software', affects: 'none', fixed: true },
  { id: 'dM', group: 'engine', label: 'פער מותר בין המנועים, מומנט', unit: 'kNm', value: 0.5, ref: 'או 1% מהערך המרבי', evidence: 'software', affects: 'none', fixed: true },
  { id: 'dd', group: 'engine', label: 'פער מותר בין המנועים, תזוזה', unit: 'מ״מ', value: 2, ref: 'או 3% מהערך המרבי', evidence: 'software', affects: 'none', fixed: true },
  { id: 'residual', group: 'engine', label: 'שארית מותרת בשיווי משקל', unit: 'kN', value: 0.1, ref: 'לכל צירוף', evidence: 'software', affects: 'none', fixed: true },
] satisfies Item[] as Item[];
export const itemOf = (id: string): Item | undefined => BY.get(id);
const BY = new Map(ITEMS.map((i) => [i.id, i]));
