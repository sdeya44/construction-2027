import { describe, expect, it } from 'vitest';
import { newBasis, resolve } from '../src/basis';
import { broms, bromsFactor, pileRows, pileUtil, roundSection, sizePile, winkler } from '../src/checks/pile';
import { derive } from '../src/connect/engine';
import { newProject } from '../src/model/defaults';
import type { JointLoads, Project } from '../src/model/types';
import { withValues } from './results';

const row = (l: { name: string }[], n: string) => l.find((x) => x.name.includes(n)) as { Ed: number; Rd: number } | undefined;
describe('כלונס בחרסית', () => {
  it('Broms: הדוגמה הפתורה ב-SunCam 132, רגל וקיפ', () => {
    const q = broms(9, 9 * 1, 0.719, 1, 1.5 * 0.719); expect(q.f).toBeCloseTo(1.39, 2); expect(q.g).toBeCloseTo(3.93, 2); expect(q.M).toBeCloseTo(24.96, 1); expect(q.L).toBeCloseTo(6.4, 2);
    expect(bromsFactor(9, 9, 0.719, 1, 1.5 * 0.719, q.L)).toBeCloseTo(1, 6); expect(bromsFactor(9, 9, 0.719, 1, 1.0785, 1)).toBe(0);
  });
  it('קורה ארוכה על קפיצים: הפתרון הסגור של Hetényi', () => {
    const D = 600, EI = 1e14, k = 0.03, K = k * D, b = (K / (4 * EI)) ** 0.25, L = 8 / b, w = winkler(L, D, EI, () => k);
    expect(w.yH / ((2 * b) / K)).toBeCloseTo(1, 1); expect(w.yM / ((2 * b * b) / K)).toBeCloseTo(1, 1); expect(Math.max(...w.mH.map(Math.abs)) / (0.3224 / b)).toBeCloseTo(1, 1);
  });
  it('חתך עגול: סכימה ישירה של רצועות, ומתיחה צירית מלאה', () => {
    const D = 600, n = 8, db = 16, c = 75, As = (n * Math.PI * db * db) / 4, fyd = 500 / 1.15; expect(roundSection(D, n, db, c, 25, 1.5, -1.001 * As * fyd)).toBe(0);
    for (const N of [-300e3, 0, 400e3]) {
      const at = (x: number, a0: number) => { let F = 0, M = 0; const m = 6000; for (let i = 0; i < m; i++) { const y = ((i + 0.5) * D) / m; if (y > 0.8 * x) break; const z = D / 2 - y, dA = (2 * Math.sqrt((D / 2) ** 2 - z * z) * D) / m; F += (dA * 25) / 1.5; M += (dA * z * 25) / 1.5; } for (let i = 0; i < n; i++) { const z = (D / 2 - c - db / 2) * Math.cos(a0 + (i * 2 * Math.PI) / n), e = (0.0035 * (x - D / 2 + z)) / x, s = Math.max(-fyd, Math.min(fyd, 2e5 * e)), a = (Math.PI * db * db) / 4; F += a * s; M += a * s * z; } return [F, M] as const; };
      const best = Math.min(...[0, Math.PI / n].map((a0) => { let lo = 1, hi = 5000; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(m, a0)[0] < N) lo = m; else hi = m; } return at(hi, a0)[1]; })); expect(roundSection(D, n, db, c, 25, 1.5, N) / best).toBeCloseTo(1, 2);
    }
  });
  const D = resolve(withValues(newBasis(), { pileD: 600, pileN: 8 })), cap = { L: 1000, W: 1000, H: 1000 };
  it('חיכוך ביד: 0.5·50·π·0.6·6 = 283 kN', () => {
    const l = pileRows(cap, { N: -79e3, M: 0, Hx: 40e3, Hy: 10e3, dN: 0 }, D); expect(row(l, 'עקירה')!.Rd).toBeCloseTo(282743 / 3, -1); expect(row(l, 'עקירה')!.Ed).toBeCloseTo(79e3 / 1.35, -1); expect(row(l, 'לחיצה')!.Rd).toBeCloseTo(282743 / 2.6, -1);
  });
  it('כלונס מוצע עומד, וקצר ממנו בחצי מטר נכשל', () => {
    const l = [{ N: -79e3, M: 0, Hx: 56e3, Hy: 0, dN: 2e3 }, { N: 93e3, M: 4.6e6, Hx: 30e3, Hy: 0, dN: 0 }], q = sizePile(cap, l, D)!; expect(q).toBeTruthy(); const u = (L: number) => Math.max(...l.map((x) => pileUtil(pileRows(cap, x, { ...D, pile: { ...q, L } })))); expect(u(q.L)).toBeLessThanOrEqual(1); if (q.L > 6000) expect(u(q.L - 500)).toBeGreaterThan(1);
  });
});
describe('בסיס פרקי עם פלטת מרכוז', () => {
  const id = 'E0:a', one = (loads: JointLoads, v = {}): Project => { const p = newProject(); return { ...p, basis: withValues(p.basis, v), elements: [{ id: 'E0', role: 'column', kind: 'column', label: 'עמוד', profile: 'IPE550', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 5000 }, rot: 0 } as unknown as Project['elements'][number]], loads: { [id]: loads } }; };
  const J = (p: Project) => { const m = derive(p); return { j: m.joints.get(id)!, m }; };
  it('ברירת המחדל לעמוד IPE550, בלי קפיץ, והעוגנים עוברים בשתי הפלטות', () => {
    const { j, m } = J(one({ C: 93, V: 56, T: 0 })); expect(j.type!.key).toBe('basePin'); expect(j.stiff).toBeUndefined(); expect(j.fixity).toBe('pinned'); expect(j.plates.length).toBe(2); expect(j.plates.map((x) => x.holes.length)).toEqual([2, 2]); expect(j.problems).toEqual([]); expect(m.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);
    expect(j.report!.rows.some((r) => r.name.startsWith('כלונס'))).toBe(true); const c = row(j.report!.rows, 'גוף העמוד')!; expect(c.Rd).toBeCloseTo((11.1 * (100 + 2 * Number(j.params.t)) * 275) / 1e3, 0);
  });
  it('מומנט בבסיס פרקי הוא כשל', () => expect(J(one({ C: 50, V: 10, T: 0, M: 20 })).j.report!.status).toBe('fail'));
  it('לחיצה בשפת פלטת המרכוז נכנסת ליסוד', () => { const u = (C: number) => row(J(one({ C, V: 0, T: 0 })).j.report!.rows, 'כפיפה עם')!.Ed; expect(u(200) / u(100)).toBeCloseTo(2, 1); expect(u(100)).toBeGreaterThanOrEqual(5); });
  it('הבחירה בהגדרות: פלטה רגילה ויסוד בודד', () => { const { j } = J(one({ C: 50, V: 10, T: 0 }, { baseKind: 'plate', footKind: 'pad' })); expect(j.type!.key).toBe('base4'); expect(j.stiff).toBeTruthy(); expect(j.report!.rows.some((r) => r.name.startsWith('כלונס'))).toBe(false); });
});
