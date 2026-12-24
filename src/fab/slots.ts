/**
 * T118 — מידות מלאות לחיתוך חריצי קצה במסגרייה: מקור יחיד לגיליון החלק (SVG/PDF/DXF) ולרשימות (XLSX/CSV).
 * נגזר מ-`MarkedPart.slots`; המוצק, החיבור, `SlotCut` והחתימה לא משתנים, ו-NC1 נשאר לפלטות בלבד.
 * קצה החריץ מעוגל ברדיוס רוחב/2 מעבר לעומק (overcut), כדי שהלשונית תיכנס במלואה.
 */
import { getProfile } from '../profiles/library';
import type { MarkedPart } from './marks';

export interface SlotSpec {
  /** A = תחילת החלק (שמאל בגיליון), B = סופו */
  end: 'A' | 'B';
  view: 'u' | 'v';
  faces: string;
  /** אורך כולל = עומק + רדיוס */
  length: number;
  depth: number;
  width: number;
  radius: number;
  /** מקצה החלק עד תחתית הקשת */
  fromEnd: number;
  /** מצלע הייחוס עד ציר החריץ */
  fromRef: number;
  /** מספר החיתוכים: בחתך חלול — שתי דפנות נגדיות לכל חריץ; בחתך פתוח — חיתוך אחד דרך החתך */
  qty: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function slotSpecs(part: Pick<MarkedPart, 'slots' | 'profile' | 'length'>): SlotSpec[] {
  if (!part.slots.length) return [];
  const pr = getProfile(part.profile), hollow = pr.outline.holes.length > 0;
  const groups = new Map<string, SlotSpec>();
  for (const x of part.slots) {
    const end: 'A' | 'B' = x.t1 > x.t0 ? 'A' : 'B'; // החריץ נכנס פנימה מהקצה שלו
    const depth = Math.abs(x.t1 - x.t0), radius = x.w / 2, step = hollow ? 2 : 1;
    const faces = !hollow ? 'דרך כל החתך' : pr.family === 'CHS' ? 'שני צדדים נגדיים' : x.view === 'u' ? 'פאות עליונה+תחתונה' : 'שתי פאות הצד';
    const s: SlotSpec = {
      end, view: x.view, faces, length: r1(depth + radius), depth: r1(depth), width: r1(x.w), radius: r1(radius),
      fromEnd: r1((end === 'A' ? x.t1 : part.length - x.t1) + radius), fromRef: r1(x.c - x.ref), qty: step,
    };
    const k = [s.end, s.view, s.length, s.width, s.fromEnd, s.fromRef].join('|'), g = groups.get(k);
    if (g) g.qty += step; else groups.set(k, s);
  }
  return [...groups.values()].sort((a, b) => a.end.localeCompare(b.end) || a.view.localeCompare(b.view) || a.fromRef - b.fromRef);
}

/** מחרוזת אחת לגיליון ולרשימות */
export function slotText(s: SlotSpec): string {
  return `קצה ${s.end} · ${s.faces} · אורך ${s.length} (עומק ${s.depth} + R${s.radius}) · רוחב ${s.width} · מקצה ${s.end} ${s.fromEnd} · מצלע ייחוס ${s.fromRef} · ×${s.qty}`;
}
