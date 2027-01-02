import type { Vec3 } from '../core/vec';
import type { JointState } from './engine';

/** ממה הפרט מורכב: שורה לכל סוג חלק, עם כמות ומקום לסימון במודל */
export interface PartRow { n: number; name: string; dim: string; count: number; kind: 'plate' | 'cleat' | 'bolt' | 'weld'; /** המזהים לבחירה בתלת-ממד */ ids: string[]; at: Vec3 | null; /** כל המקומות של אותו חלק. המספר מוצג על הקרוב למצלמה, כדי שלא יסמן בורג שמאחורי הפרופיל */ spots: Vec3[] }
const mid = (a: Vec3, b: Vec3): Vec3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
export function partRows(j: JointState): PartRow[] {
  const b = j.b, rows = new Map<string, Omit<PartRow, 'n'>>(); if (!b) return [];
  const put = (k: string, x: Omit<PartRow, 'n' | 'count' | 'ids' | 'spots'>, id: string) => { const r = rows.get(k); if (r) { r.count++; r.ids.push(id); if (x.at) r.spots.push(x.at); } else rows.set(k, { ...x, count: 1, ids: [id], spots: x.at ? [x.at] : [] }); };
  for (const m of b.parts) if (m.kind === 'plate' || m.kind === 'cleat') {
    // הפלטה ניצבת לציר ההרכבה שלה, ולכן המרכז הוא אמצע קו הציר
    const dim = (m.partDesc ?? m.profile).slice(m.label.length).trim() || m.profile;
    put(`${m.label}|${dim}`, { name: m.label, dim, kind: m.kind, at: mid(m.start, m.end) }, m.id);
  }
  for (const q of b.bolts) { const anchor = q.standard === 'עוגן', dim = `M${q.d}×${q.length} ${q.grade}`; put(`b|${dim}|${anchor}`, { name: anchor ? 'עוגן' : 'בורג', dim, kind: 'bolt', at: q.p }, q.id); }
  const w = b.welds.reduce((a, x) => a + x.length, 0);
  if (w) rows.set('w', { name: 'ריתוך', dim: `a${[...new Set(b.welds.map((x) => x.a))].sort((x, y) => x - y).join(', a')}, ${(w / 1000).toFixed(1)} m`, kind: 'weld', count: b.welds.length, ids: [], at: null, spots: [] });
  return [...rows.values()].map((r, i) => ({ n: i + 1, ...r }));
}
