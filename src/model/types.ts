import type { DesignBasis } from '../basis';
import type { CheckId, CheckState } from '../checks/coverage';
import type { Mm } from '../core/units';
import type { Plane, Vec3 } from '../core/vec';

/*
 * שלושה עולמות של נתונים, בכיוון אחד בלבד:
 *   Project (מה שהמשתמש קבע ונשמר בקובץ)  →  DerivedModel (גאומטריה מחושבת)  →  תוצרי ייצור.
 * שום דבר מחושב אינו נשמר ב-Project, ולכן אין תוצאה ישנה בקובץ.
 */

// ───────────────────────── הפרויקט ─────────────────────────

export type Role =
  | 'column' | 'rafter' | 'beam' | 'chord' | 'web' | 'brace' | 'purlin' | 'girt'
  | 'stringer' | 'tread' | 'post' | 'rail' | 'crane'
  /** מוט תמיכה מפטה לאגף הפנימי של הקורה או העמוד */ | 'fly'
  /** מוט תלייה בין פטות קיר, ואלכסון שמעביר את המשקל שלהן לעמודים */ | 'hang';

export type Steel = 'S235' | 'S275' | 'S355';

/** אלמנט במודל: קו ציר, חתך וכיוון. אינו יודע מאיזה סוג מבנה הגיע. יחידות מ"מ, Z למעלה. */
export interface Elem {
  id: string;
  role: Role;
  profile: string;
  a: Vec3;
  b: Vec3;
  /** כיוון גובה החתך (ברירת מחדל: מעלה; לאלמנט אנכי ציר X) */
  up?: Vec3;
  roll?: number;
  mirror?: boolean;
  material?: Steel;
  buckling?: BucklingInput;
  twin?: Twin;
  /** קורה חופשית: מה נשאר במפלס כשהפרופיל משתנה. ריק: הציר */ hold?: 'top' | 'bottom';
  /** מזהה המבנה שיצר את האלמנט; ריק = אלמנט חופשי */
  objId?: string;
}

/** מבנה פרמטרי: מחולל + מידות. האלמנטים נגזרים ממנו בכל חישוב. */
export interface StructObj {
  placement26?: import("../structures/placement").Binding;
  id: string;
  gen: string;
  name: string;
  origin: Vec3;
  /** סיבוב סביב ציר Z, במעלות */
  rot: number;
  params: Record<string, number | string | boolean | number[]>;
  /**
   * זהות קבועה לכל ציר בפרמטר של מרווחים (מסגרות, קומות): מסגרת שומרת על מזהה האלמנטים שלה גם כשמוסיפים או מוחקים מסגרת לפניה.
   * חסר = הצירים מזוהים לפי הסדר, 0 עד n.
   * מפתח שמתחיל ב-~ הוא קבוצת קווים שמספרם נגזר ממרווח.
   */
  axes?: Record<string, AxisIds>;
}
/** next: המספר הבא. מספר של ציר שנמחק אינו חוזר לשימוש. */
export interface AxisIds { ids: string[]; next: number; /** קווים שנעלמו והמקום שבו היו, כדי שחזרה לאותו מרווח תחזיר אותם */ gone?: [string, number][] }

/** שינוי שהמשתמש עשה לאלמנט שנוצר במחולל, בלי לפרק את המבנה */
/** אורכי קריסה שקבע המתכנן, מ"מ. חסר: לפי התמיכות שבמודל. why: ההצדקה */
/** מיתר כפול: שני פרופילי U גב אל גב. gap: המרווח נטו בין הגופים. a: מרווח מרבי בין פסי הקישור. l, t: אורך ועובי הפס. מ"מ */
export interface Twin { gap: Mm; a: Mm; l: Mm; t: Mm }
export interface BucklingInput { y?: Mm; z?: Mm; lt?: Mm; why: string }
export interface ElemOverride {
  profile?: string;
  material?: Steel;
  roll?: number;
  buckling?: BucklingInput;
  /** null: ביטול */ twin?: Twin | null;
  hidden?: boolean;
}

/** משפחת צומת: איזה אלמנט פוגש איזה אלמנט, ולא איזה מבנה */
export type Family = 'base' | 'beamColumn' | 'beamBeam' | 'apex' | 'splice' | 'cap' | 'brace' | 'web' | 'seat' | 'cross' | 'fly' | 'hang';

export type ParamValue = number | string | boolean;
export type ConnParams = Record<string, ParamValue>;

export interface ExtraHole { x: Mm; y: Mm; d: Mm }
/** עריכה חופשית של פלטה בסטודיו, מעל הפרמטרים */
export interface PlateEdit {
  addW?: Mm; addH?: Mm;
  /** קיטום פינות */
  chamfer?: Mm;
  holes?: ExtraHole[];
  /** הזזת פינות המתאר, לפי מספר הפינה. נשמר כהפרש, ולכן שורד שינוי מידות */
  corners?: Record<string, [Mm, Mm]>;
}
/** הזזה או מחיקה של בורג יחיד, במערכת הפלטה הראשונה שהוא עובר בה */
export interface BoltEdit { dx?: Mm; dy?: Mm; off?: boolean }

/** מידה: מספר, או נוסחה במשתני הצומת (h, tw, mh, d…) */
export type Val = number | string;
interface CompBase {
  id: string; name: string;
  /** תנאי קיום: נוסחה שערכה 0 מבטלת את הרכיב */
  when?: Val;
}
export type PlateShape = 'rect' | 'tri' | 'rib' | 'round' | 'free';
/** פלטה על משטח: שוכבת (flat) או ניצבת לו (stand) */
export interface CompPlate extends CompBase {
  k: 'plate'; on: string; mode: 'flat' | 'stand'; shape: PlateShape;
  x: Val; y: Val; w: Val; h: Val; t: Val; rot: Val;
  /** מתאר חופשי, יחסית למרכז הפלטה (בניצבת: למרכז הבסיס) */
  pts?: [Val, Val][];
  /** קיטום הפינה הפנימית, לפינוי ריתוך או רדיוס */
  snip?: Val;
  /** גרון הריתוך; 0 = בלי ריתוך */
  a: Val;
  /** גם על המשטח הנגדי */
  both?: boolean;
  n?: Val; step?: Val;
}
export interface CompAngle extends CompBase { k: 'angle'; on: string; profile: string; len: Val; x: Val; y: Val; rot: Val; a: Val; both?: boolean }
export interface CompBolts extends CompBase {
  k: 'bolts'; on: string; x: Val; y: Val; nx: Val; ny: Val; px: Val; py: Val; d: Val; loc: 'site' | 'shop';
  /** בורג ארוך שעובר גם דרך חלל (שני דפנות צינור) */
  through?: boolean; both?: boolean;
}
/** צלעות בין אגפי I, במרחק x מהצומת */
export interface CompStiff extends CompBase { k: 'stiff'; on: 'sec' | 'main'; x: Val; t: Val; a: Val; sides: 'both' | 'a' | 'b' }
export type JointComp = CompPlate | CompAngle | CompBolts | CompStiff;
/** פרמטר של המשתמש, זמין בנוסחאות של הפרט */
export interface JointVar { name: string; label: string; expr: Val }

/** קשר בין מידות: f × s + c, מעוגל לצעד של המידה. r5: מעוגל כלפי מעלה ל-5 */
export interface ParamLink { s: string; f: number; c: Mm; r5?: boolean }
/** גבול: [מידה, כפולה], או ['num', מ"מ]. הגבול אינו משנה את המידה, אלא מתריע */
export type ParamBound = [string, number];
export interface ParamLimit { min?: ParamBound; max?: ParamBound }

/** בחירת מחבר: סוג + פרמטרים ששונו + עריכות פלטה */
/** A one-way driving equation. A locked value is a literal, never an equation. */
export interface DimensionDrive { expr: Val; min?: Val; max?: Val; locked?: boolean }
/** A check on regenerated feature geometry; nonzero means satisfied. */
/** Semantic, regenerable reference to a planar face, mid-plane, contour edge or real axis. */
export type GeometryRef =
 | {kind:'surface';key:string;signature?:string}
 | {kind:'plateMid'|'plateCenter';key:string}
 | {kind:'plateVertex';key:string;index:number;vertices:number}
 | {kind:'plateAxis';key:string;axis:'x'|'y'}
 | {kind:'framePoint'|'frameAxis'|'framePlane';key:string;axis?:'x'|'y'|'n'}
 | {kind:'jointPoint';key:'joint'}
 | {kind:'worldPlane';key:'X'|'Y'|'Z'}
 | {kind:'plateEdge';key:string;index:number;vertices:number}
 | {kind:'profileMid';key:'sec.u'|'sec.v'|'main.u'|'main.v';signature:string}
 | {kind:'boltAxis'|'weldAxis'|'cutPlane';key:string};
export interface GeometryRelation {
 a:GeometryRef; b:GeometryRef; type:'parallel'|'perpendicular'|'offset'|'coincident'|'angle';
 /** Signed perpendicular offset along B normal, mm (distance of parallel axes is unsigned). */
 offset:number;
 /** Optional evaluated signed offset expression, only in the common solver. */
 offsetExpr?:Val;
 /** Acute undirected angle between semantic planes/axes, degrees (0–90). */
 angleTarget?:number;
 /** Optional pre-assembly expression for the angle target. */
 angleExpr?:Val;
 /** Explicit numerical comparison tolerances, not fabrication tolerances. */
 linearTol:number; angleTol:number;
 /** The owner of the moving datum; references of the source must already exist. */
 drive?:string;
 /** Legacy slide is translation only; mounted preserves the mounting condition
  * and permits only component-specific DOFs; free permits 6 plate DOFs without auto weld. */
 motion?:'mounted'|'free'|'assemblyMounted'|'assemblyFree';
}
/** Explicit replacement of an existing custom-recipe end cut; never creates an
 * unowned cut on a continuous supporting member. */
export interface EndFit {id:string;owner:'sec'|'main';source:GeometryRef;offset:Val}
export interface GeometryConstraint { id: string; label: string; expr: Val; relation?:GeometryRelation }
/** Shared geometry overrides: stable generated keys, local axes, expressions in mm. */
export interface FeatureDrive { kind: 'plate' | 'bolt' | 'weld' | 'cut'; key: string; field: 'width' | 'height' | 'dx' | 'dy' | 'throat' | 'offset'; drive: DimensionDrive; owner?: string }
/** Explicit adjustable dimensions, not an implicit change to approved parameters. */
export interface CoreUnknown { name:string; seed:Val; min:Val; max:Val }
export interface CoreEquation { id:string; left:Val; right:Val; tolerance:number }
export interface CoreDimensions { unknowns:CoreUnknown[]; equations:CoreEquation[] }
/** References resolve afresh before the operation. Member axes: X along stock, U width, V height.
 * The datum plane at a trimmed end passes through the cut/axis intersection. */
export type CoreDatum = {kind:'memberStart'|'memberEnd';owner:'sec'|'main';plane:'uv'|'xu'|'xv'} | {kind:'plate';owner:string};
export type CutPrimitive = {kind:'box';w:Val;h:Val;depth:Val} | {kind:'round';d:Val;depth:Val} | {kind:'polygon';pts:[Val,Val][];depth:Val};
export type CoreCut =
 | {id:string;label:string;target:string;family?:string;datum:CoreDatum;offset:[Val,Val,Val];rotation:Val;shape:CutPrimitive;pieces?:number}
 | {id:string;label:string;target:string;family?:string;datum:{kind:'plate';owner:string};shape:{kind:'fit';gap:Val;margin:Val};pieces: number};
/** Runtime-only, explicitly owned removal volume. Shared by display, boolean checks, and material tracing. */
export interface ResolvedCoreCut { id:string; jointId:string; target:string; kind:'box'|'round'|'polygon'|'fit'; origin:Vec3; x:Vec3; y:Vec3; n:Vec3; contour:[number,number][]; depth:number; pieces?:number; source?:string; gap?:number; margin?:number }
export interface ConnChoice {
  type: string;
  /** מידות שנקבעות לפי מידה אחרת, גבולות, ומידות נעולות שאף התאמה אוטומטית אינה משנה */
  links?: Record<string, ParamLink>;
  limits?: Record<string, ParamLimit>;
  locked?: string[];
  /** שם הפרט, כשנבנה מתבנית או מהספרייה */
  label?: string;
  params?: ConnParams;
  edits?: Record<string, PlateEdit>;
  bolts?: Record<string, BoltEdit>;
  /** רכיבים שהמשתמש הוסיף מעל הסוג */
  comps?: JointComp[];
  vars?: JointVar[];
  /** פרט ממחולל המחברים: מה המשתמש קבע. התוצאה המחושבת נמצאת ב-details */
  studio?: StudioIntent;
  drives?: Record<string, DimensionDrive>;
  featureDrives?: FeatureDrive[];
  constraints?: GeometryConstraint[];
  endFits?:EndFit[];
  coreDimensions?:CoreDimensions;
  coreCuts?:CoreCut[];
}
/** options, params: רק מה ששונה מברירת המחדל. model: מבנה שנערך ידנית במחולל. design: נתונים לחישוב, כמו מקדם קריסה */
export interface StudioIntent { family: string; drives?: Record<string, DimensionDrive>; options?: Record<string, ParamValue>; params?: Record<string, ParamValue>; design?: Record<string, ParamValue>; model?: Record<string, unknown> }
type V3 = [number, number, number];
/** r: [בדיקה, Ed, Rd]. b: חסמים. x: המלצות שלא מתקיימות. m: כוחות חסרים */
export type StudioCases = Record<string, { r?: [number, number, number][]; b?: number[]; x?: number[]; m?: string[] }>;
/** פרט שחושב במחולל, בצירי הצומת, מ"מ. המפתח ב-details הוא חתימת הצומת והכוונה */
export interface StudioDetail {
  format: 'k27-detail/1'; engine: string; skill: string; id: string; family: string; name: string; problems: string[]; warnings: string[]; notes: string[]; offset: number;
  /** מידות לקשיחות ולבדיקת ההאנץ׳ */ num: Record<string, number>;
  plates: { k: string; d: string; o: V3; x: V3; y: V3; t: Mm; c: number[][] }[];
  /** פרופילים קצרים שהם חלק מהפרט: זוויתנים, זיזים. a,b: קצות הציר, v,n: כיווני הגובה והרוחב */ profs?: { k: string; d: string; p: string; a: V3; b: V3; v: V3; n: V3 }[];
  bolts: { k: string; p: V3; x: V3; d: Mm; h: Mm; g: Mm; on: string[]; emb?: Mm; grout?: Mm; gr?: string }[];
  welds: { a: string; b: string; t: Mm; L: Mm; f: V3; e: V3; butt?: 1; flare?: 1 }[];
  cuts: { m: 'sec' | 'main'; p: V3; n: V3 }[]; slots: { m: 'sec' | 'main'; p: V3; a: V3; n: V3; L: Mm; w: Mm }[]; copes: { m: 'sec' | 'main'; up: V3; c: Mm; d: Mm }[];
  strength: { names: [string, string, string, string][]; blocks: string[]; rules: [string, string, string][]; open: string[]; cases: StudioCases };
}

/** כוחות תכן בצומת, ערכים חיוביים. חסר = לא נבדק חוזק (לעולם לא מניחים 0). */
export interface JointLoads {
  /** גזירה, kN */ V?: number;
  /** מתיחה בציר האלמנט (בבסיס: עקירה), kN */ T?: number;
  /** לחיצה בציר האלמנט, kN */ C?: number;
  /** מומנט בכיוון הרגיל, kNm: מתיחה בצד העליון, וברכס בצד התחתון */ M?: number;
  /** מומנט בכיוון ההפוך (עילוי רוח), kNm */ Mr?: number;
  // רכיבים משניים, רק מאנליזה. סימנם אינו משנה: נבדק הצירוף המחמיר.
  /** גזירה מחוץ למישור; בפטה: כוח לאורך השיפוע */ Vy?: number;
  /** פיתול סביב ציר האלמנט */ Mx?: number;
  /** בסיס: ההפחתה של העומס הקבוע במצב EQU, kN */ dN?: number;
  /** בסיס: צירוף שבו הבסיס הוא קפיץ. היסוד רשאי להתרומם בקצה, והמומנט מוגבל למה שהוא מסוגל להחזיר */ rocks?: boolean;
  /** מומנט סביב הציר החלש */ Mz?: number;
  /** פטה: כוח לאורכה, ומומנט בקצה שלה */ A?: number; Me?: number;
}
export type SideForce = 'Vy' | 'Mx' | 'Mz' | 'A' | 'Me';

/**
 * כוחות פנימיים בקצה האלמנט, מצירוף עומסים אחד. ששת הרכיבים פועלים יחד.
 * צירי האלמנט: x מהקצה a לקצה b, z לכיוון הגב העליון של החתך, y משלים. kN, kNm.
 */
export interface EndForces {
  /** האלמנט שהמחבר בקצה שלו */
  member: string;
  combo: string;
  /** מתיחה חיובית */ N: number;
  /** הכוח שהאלמנט מפעיל על הצומת: Vz חיובי לכיוון גב החתך (פטה בעילוי), Vy מחוץ למישור */ Vz: number; Vy: number;
  /** מומנט סביב הציר החזק: חיובי = מתיחה בצד העליון */ My: number;
  Mz: number;
  /** פיתול */ Mx: number;
}
/** תוצאות אנליזה שנקלטו לפרויקט, עם חתימת המודל שממנו חושבו */
export interface ForceSet {
  engine: string; version: string; at: string; modelKey: string; joints: Record<string, EndForces[]>;
  /** כוחות פנימיים לאורך האלמנט. x: מרחק מתחילתו, f: שישה ערכים לכל תחנה בכל צירוף [N, Vy, Vz, Mx, My, Mz], kN ו-kNm. My חיובי: מתיחה בגב החתך */ members?: Record<string, { x: number[]; f: Record<string, number[]> }>;
  /** שקיעה מרבית בכל מפתח, מצירופי השירות. חסר בתוצאות מגרסה קודמת */ defl?: Record<string, Sag>;
  /** חתימת העומסים. חסר בקובץ כוחות חיצוני. */ loadsKey?: string;
  /** חתימת כל נתוני החישוב. חסר בקובץ חיצוני ובתוצאות מגרסה קודמת. */ inputKey?: string;
  /** חתימת כל מה שהשפיע על הכוחות מלבד פרטי המחברים. חסרה בתוצאות מגרסה קודמת */ frameKey?: string;
  report?: AnalysisReport;
  /** בזיכרון בלבד, בסביבת צומת אחד: כוח התמיכה באגף שהצומת מעביר. הוא נגזר מבדיקת האלמנטים, שאינה רצה שם */ holds?: Record<string, Hold>;
}
/** N בניוטון. pull: המוט נושא מתיחה בלבד */
export interface Hold { N: number; combo: string; pull?: boolean }
/** [מ"מ, צירוף, מרחק מתחילת המפתח] */
export type SagValue = [number, string, number];
/** v: הרכיב האנכי, שלילי מטה. r: השקול בניצב למפתח. vv, vr: אותו דבר מהעומס המשתנה בלבד */
export interface Sag { role: string; members: string[]; L: number; tip: 'a' | 'b' | null; v: SagValue; r: SagValue; vv: SagValue; vr: SagValue; /** עמוד: ההיסט האופקי של הראש יחסית לבסיס */ top?: SagValue }
export interface ComboReport {
  id: string; kind: 'uls' | 'sls'; text: string; ok: boolean; why?: string; /** לחץ מקומי: התוצאה תקפה לאלמנטים מהתפקיד הזה בלבד */ only?: 'purlin' | 'clad' | 'line'; /** התמיכות באגפים הלחוצים אינן מספיקות בצירוף הזה, EN 1993-1-1 5.3.3. שאר התוצאות חושבו בלי הכוח שלהן */ stay?: string;
  /** האלמנט שקרס בצירוף שנכשל. פרופיל חזק יותר עוזר */ member?: string;
  /** תזוזה מרבית, מ"מ */ d: number;
  /** היסט ראש עמוד חלקי גובהו */ drift: number;
  /** אלכסונים רפויים */ slack: number;
  /** יחס בין סדר שני לסדר ראשון, בתזוזה */ amp: number;
  /** שארית שיווי המשקל, kN */ residual: number;
  /** הפער מהמנוע השני: kN, kNm, מ"מ */ diff: { N: number; M: number; d: number } | null;
}
export interface AnalysisReport { status: 'ok' | 'failed' | 'mismatch'; check: string; combos: ComboReport[]; facts: string[]; notes: string[]; reasons: string[] }

/** התנהגות הצומת במודל החישובי. sj: קשיחות סיבובית, kNm/rad */
export type Fixity = 'rigid' | 'pinned' | { sj: number };

export interface LibraryItem extends ConnChoice { id: string; name: string; family: Family }

export interface Opening { id: string; kind: 'door' | 'window' | 'opening'; x: Mm; z: Mm; w: Mm; h: Mm }
/** הגדרות משטח מעטפת לפי מזהה המשטח */
export interface SurfaceSetting {
  on?: boolean;
  system?: string;
  color?: string;
  openings?: Opening[];
  /** מזחלת בקצה הנמוך */
  gutter?: boolean;
}

export interface GutterSettings {
  /** רוחב תחתית, גובה דופן פנימית, גובה דופן חיצונית, כיפוף שפה */
  width: Mm; back: Mm; front: Mm; lip: Mm; t: Mm;
  /** אורך יחידה מרבי וחפיפה */
  pieceLength: Mm; overlap: Mm;
  downD: Mm;
  /** מ"ר גג לכל מרזב */
  areaPerDown: number;
  hangerStep: Mm;
}

export interface PlantInfo { name: string; details: string; logo?: string }

export interface ProjectMeta {
  name: string; number: string; client: string; address: string;
  designer: string; drawnBy: string;
}

export interface Settings {
  steel: Steel;
  boltGrade: string;
  stockLength: Mm; stockLengths: Mm[]; kerf: Mm; markTol?: Mm;
  sheetW: Mm; sheetH: Mm; nestMargin: Mm;
  checkedBy: string; approvedBy: string;
  execClass: 'EXC1' | 'EXC2' | 'EXC3';
  finish: string;
  paper: 'A4' | 'A3';
  /** חוזק בטון לבדיקת לחיצה מתחת לפלטת בסיס, MPa */
  /** מקדמי ביטחון, מהדורה ונספח */
  gutter: GutterSettings;
  plant: PlantInfo;
}

/** רישום מספור יציב: חתימת חלק ⇒ סימון. נכתב רק בפקודת "קיבוע מספור". */
export interface MarkRegistry {
  parts: Record<string, string>;
  assemblies: Record<string, string>;
  counters: Record<string, number>;
  lastByPart: Record<string, string>;
  history: { date: string; id: string; from: string; to: string }[];
  numberedAt?: string;
}

export interface RevisionEntry { rev: string; date: string; note: string; status: 'approved' | 'draft' }
/** אישור הנדסי מרוכז למהדורה. open: מה שהתוכנה לא השלימה ברגע האישור, והמאשר לקח על עצמו לפי האסמכתא. */
export interface Approval { fabricationKey?: string; rev: string; key: string; by: string; license: string; ref: string; at: string; open: { id: string; name: string; state: string }[] }
/** חישוב של מתכנן מחוץ לתוכנה. group: סוגר קבוצות בדיקה (checks). אחרת: אלמנטים ומחברים (items) */
export interface ExternalCalc {
  id: string; rev: string; group: boolean; checks: string[]; items: string[];
  combos: string; clause: string; edition: string; by: string; license: string; ref: string; at: string;
  /** data: תוכן הקובץ, base64 */ file: { name: string; size: number; sha256: string; data: string };
  /** חתימת הקלט שעליו נעשה החישוב */ key: string;
}
export interface RevisionState { current: string; locked: boolean; log: RevisionEntry[] }

export interface GridAxis { label: string; pos: Mm }
export interface Grid { x: GridAxis[]; y: GridAxis[]; levels: { label: string; z: Mm }[] }

/** הפעלה של בדיקה. key: חתימת מה שנבדק, state: התוצאה באותו רגע */
export interface CheckRun { key: string; at: string; state: CheckState }
export interface Deferral { why: string; by: string; at: string }
export interface Checks { runs: Partial<Record<CheckId, CheckRun>>; defer: Partial<Record<CheckId, Deferral>> }

export interface Project {
  modular24?: {version:1|2; cells:number[][];rules?:import("../structures/storeys").FloorRules};
  reviewDims?: import("../drawing/manual151").ReviewDim[];
  schemaVersion: 2;
  app: 'construction-2027';
  id: string;
  meta: ProjectMeta;
  settings: Settings;
  /** צירים שהמשתמש הוסיף, בנוסף לצירים הנגזרים מהמבנים */
  grid: Grid;
  objects: StructObj[];
  elements: Elem[];
  overrides: Record<string, ElemOverride>;
  /** מחברים מופעלים בפרויקט */
  autoConnect: boolean;
  /** מדיניות סוגי מחברים אוטומטיים לצמתים חדשים, עם שימור הצמתים הקיימים. */
  autoConnectionPolicy?: import('./auto-connection-policy').AutoConnectionPolicy;
  /** כלל לכל המשפחה */
  rules: Partial<Record<Family, ConnChoice>>;
  /** חריג לצומת יחיד */
  joints: Record<string, ConnChoice>;
  /** כוחות שהוזנו ביד */
  loads: Record<string, JointLoads>;
  /** כוחות מאנליזה. נבדקים בנוסף להזנה הידנית ולא במקומה. */
  forces: ForceSet | null;
  /** עומסים לאנליזה */
  /** הערכים ההנדסיים שקבע המתכנן */ basis: DesignBasis;
  /** התנהגות שהמשתמש קבע לצומת. חסר = לפי סוג המחבר */
  fixity: Record<string, Fixity>;
  /** פרטים שחושבו במחולל, לפי חתימה */ details?: Record<string, StudioDetail>;
  library: LibraryItem[];
  surfaces: Record<string, SurfaceSetting>;
  /** חיבורי המשך יזומים באלמנט: מרחקים מתחילתו */
  splices: Record<string, Mm[]>;
  marks: MarkRegistry;
  revision: RevisionState;
  dismissed: string[];
  approval: Approval | null;
  external: ExternalCalc[];
  /** אילו בדיקות הופעלו ואילו נדחו. אינו חלק מתוכן המוצר, ולכן אינו מבטל אישור */ checks: Checks;
}

// ───────────────────────── המודל הנגזר ─────────────────────────

export type MemberKind = 'column' | 'rafter' | 'beam' | 'brace' | 'purlin' | 'girt' | 'cleat' | 'plate' | 'bolt' | 'anchor';
export type Anchor = 'center' | 'top' | 'purlin' | 'corner';

export interface CopeNotchD { c: Mm; d: Mm }
export interface CopeEnd { top?: CopeNotchD; bottom?: CopeNotchD; r?: Mm }
/** חיתוך אוכף: קצה צינור עגול שיושב על צינור עגול אחר */
export interface Saddle { p: Vec3; axis: Vec3; r: Mm }

export interface Member {
  id: string;
  kind: MemberKind;
  role?: Role;
  label: string;
  objId?: string;
  start: Vec3;
  end: Vec3;
  profile: string;
  material: string;
  rollDeg: number;
  mirror: boolean;
  anchor: Anchor;
  twin?: Twin;
  /** היסט החתך לאורך u: פרופיל אחד מתוך מיתר כפול */ shiftU?: Mm;
  refUp: Vec3;
  startCut?: Plane;
  endCut?: Plane;
  saddle?: { start?: Saddle; end?: Saddle };
  /** פלטה בצורה חופשית: מתאר (s לאורך ex מנקודת ההתחלה, u לרוחב); העובי לאורך v */
  contour?: { s: number; u: number }[];
  cope?: { start?: CopeEnd; end?: CopeEnd };
  snip?: { side: -1 | 1; c: number };
  machining?:ResolvedCoreCut[];
  source: 'generated' | 'manual';
  manualPlacement: boolean;
  /** לחלקי חיבור: מזהה הצומת ומפתח החלק בתוך המחבר */
  connId?: string;
  partKey?: string;
  partDesc?: string;
}

export interface BoltInfo {
  id: string;
  connId: string;
  p: Vec3;
  axis: Vec3;
  d: Mm;
  hole: Mm;
  grade: string;
  standard: string;
  grip: Mm;
  length: Mm;
  location: 'site' | 'shop';
  /** פלטת הראש של עוגן יצוק */ head?: { dh: Mm; t: Mm };
  holesIn: string[];
  slots?: Record<string, Mm>;
  rod?: boolean;
}

export interface WeldInfo {
  id: string;
  connId: string;
  type: 'fillet' | 'butt';
  a: Mm;
  length: Mm;
  location: 'shop' | 'site';
  between: [string, string];
  from: Vec3;
  to: Vec3;
  seam?: { a: Vec3; b: Vec3; gap: number }[];
}

export interface SlotCut { memberId: string; p: Vec3; axis: Vec3; nrm: Vec3; L: Mm; w: Mm }

export interface Connection {
  id: string;
  type: Family;
  label: string;
  members: string[];
  parts: string[];
  bolts: BoltInfo[];
  welds: WeldInfo[];
  vents?: { memberId: string; p: Vec3; axis: Vec3; d: Mm }[];
  slots?: SlotCut[];
  holes?: { id: string; memberId: string; p: Vec3; axis: Vec3; d: Mm; slot?: Mm }[];
}

export interface FabPart {
  id: string;
  memberId: string;
  index: number;
  t0: Mm;
  t1: Mm;
  length: Mm;
  profile: string;
  material: string;
}

export type Severity = 'error' | 'warning' | 'info';
export interface ValidationIssue {
  code: string;
  severity: Severity;
  message: string;
  detail?: string;
  elementId?: string;
  jointId?: string;
  jointIds?: string[];
  surfaceId?: string;
  relatedIds?: string[];
  fix?: IssueFix;
}
/** תיקון בלחיצה: מתואר כנתונים, מבוצע במקום אחד */
export type IssueFix =
  | { kind: 'joint'; label: string; jointIds: string[]; type?: string; params?: ConnParams }
  /** at: מרחקים מתחילת האלמנט או הקטע elementId */
  | { kind: 'splice'; label: string; elementId: string; at: Mm[] }
  | { kind: 'connect'; label: string }
  | { kind: 'purge'; label: string }
  | { kind: 'forces'; label: string }
  | { kind: 'studio'; label: string; jointIds: string[] }
  | { kind: 'split'; label: string; elementId: string; at: Mm };

export interface GridLine { dir: 'X' | 'Y'; label: string; pos: Mm }

export interface DerivedModel {
  grid: GridLine[];
  members: Member[];
  byId: Map<string, Member>;
  parts: FabPart[];
  connections: Connection[];
  connById: Map<string, Connection>;
  issues: ValidationIssue[];
}
