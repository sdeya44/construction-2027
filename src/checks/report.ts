/** דוח חוזק: כל מצב גבול שנבדק, וכל מה שלא נבדק. אין בו ערך "מאושר". */
export interface StrengthRow { name: string; Ed: number; Rd: number; unit: 'kN' | 'kNm' | ''; util: number; ref: string; note?: string }
export interface RuleRow { name: string; ok: boolean; detail: string; ref: string }
export type StrengthStatus = 'none' | 'fail' | 'partial';
export interface StrengthReport {
  status: StrengthStatus;
  rows: StrengthRow[];
  /** המלצות פירוט (משיכות, שיעורים): חריגה היא הערה ולא כשל חוזק */
  rules: RuleRow[];
  /** מה לא נבדק */
  open: string[];
  /** עומסים חסרים שבלעדיהם אין מסקנת חוזק */
  missing: string[];
  /** כוחות שהוזנו ואינם מכוסים בבדיקה של המחבר הזה. בלעדיהם אין מסקנה. */
  uncovered?: string[];
  maxUtil: number;
  governing?: string;
}

export class Report {
  private rows: StrengthRow[] = [];
  private rules: RuleRow[] = [];
  private openList: string[] = [];
  private missing: string[] = [];
  /** ערכים ב-N או ב-N·mm */
  add(name: string, Ed: number, Rd: number, ref: string, unit: 'kN' | 'kNm' | '' = 'kN', note?: string): this {
    const f = unit === 'kNm' ? 1e6 : unit === 'kN' ? 1e3 : 1, util = Rd > 0 && Number.isFinite(Ed) ? Ed / Rd : Infinity;
    this.rows.push({ name, Ed: Ed / f, Rd: Math.max(0, Rd) / f, unit, util, ref, ...(note ? { note } : {}) });
    return this;
  }
  rule(name: string, ok: boolean, detail: string, ref: string): this { this.rules.push({ name, ok, detail, ref }); return this; }
  open(...s: string[]): this { this.openList.push(...s); return this; }
  need(what: string): this { this.missing.push(what); return this; }
  done(): StrengthReport {
    const maxUtil = this.rows.reduce((m, r) => Math.max(m, r.util), 0);
    const gov = this.rows.reduce<StrengthRow | undefined>((a, r) => (!a || r.util > a.util ? r : a), undefined);
    const status: StrengthStatus = maxUtil > 1 + 1e-9 ? 'fail' : !this.rows.length || this.missing.length ? 'none' : 'partial';
    return {
      status, rows: this.rows, rules: this.rules, missing: this.missing, maxUtil,
      open: [...this.openList, 'הנספח הלאומי של ת"י 1225 לא היה זמין: נעשה שימוש בערכים המומלצים ב-EN'],
      ...(gov ? { governing: gov.name } : {}),
    };
  }
}
