import { createHash } from 'node:crypto';
import { analysisInput } from '../../src/app/analysis';
import { parseProject } from '../../src/app/files';
import { parseLibrary } from '../../src/app/library';
import { statuses } from '../../src/checks/centre';
import { derive } from '../../src/connect/engine';
import { allTables, nesting, sheetSet } from '../../src/drawing/set';
import { sheetToSvg } from '../../src/drawing/svg';
import { buildEnvelope } from '../../src/envelope';
import { computeBom, cutPlans } from '../../src/fab/bom';
import { computeFabrication } from '../../src/fab/marks';

/** צורה קנונית: סדר המפתחות אינו משפיע, מספרים בדיוק מלא, ופונקציות נכנסות בשמן בלבד. */
function canon(x: unknown, seen: unknown[] = []): unknown {
  if (typeof x === 'number') return Object.is(x, -0) ? 0 : Number.isFinite(x) ? x : `#${x}`;
  if (typeof x === 'function') return '#fn';
  if (x === undefined) return '#undefined';
  if (x === null || typeof x !== 'object') return x;
  if (seen.includes(x)) return '#cycle';
  const s = [...seen, x], c = (v: unknown) => canon(v, s);
  if (x instanceof Map) return { '#map': [...x].map(([k, v]) => [c(k), c(v)]) };
  if (x instanceof Set) return { '#set': [...x].map(c) };
  if (ArrayBuffer.isView(x)) return Array.from(x as unknown as ArrayLike<number>, c);
  if (Array.isArray(x)) return x.map(c);
  return Object.fromEntries(Object.keys(x).sort().map((k) => [k, c((x as Record<string, unknown>)[k])]));
}
const sha = (x: unknown) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(canon(x))).digest('hex').slice(0, 32);
/** סירוב מפורש של התוכנה הוא תוצאה לכל דבר, ונשמר בנוסח שלו */
const attempt = (f: () => unknown) => { try { return f(); } catch (e) { return { '#refused': (e as Error).message }; } };
const tally = (l: string[]) => Object.fromEntries([...l.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())].sort(([a], [b]) => (a < b ? -1 : 1)));

/**
 * כל מה שהתוכנה מחשבת מקובץ פרויקט. המספרים הגלויים מסבירים מה השתנה, והחתימות תופסות כל הבדל, גם בספרה האחרונה.
 * השעון חייב להיות קפוא: התאריך מודפס בתיבת הכותרת.
 */
export function captureProject(text: string) {
  const p = parseProject(text), m = derive(p), env = buildEnvelope(p, m.surfaces), fab = computeFabrication(p, m), bom = computeBom(m, fab), sheets = sheetSet(p, m, fab);
  return {
    elements: m.elems.length, members: m.members.length, joints: m.joints.size, connections: tally([...m.joints.values()].map((j) => j.type?.key ?? 'none')),
    issues: tally([...m.issues, ...env.issues].map((i) => `${i.severity}:${i.code}`)), checks: Object.fromEntries(statuses(p, m, env).map((c) => [c.id, c.state])),
    weight: bom.totalWeight, parts: fab.parts.length, marks: new Set(fab.parts.map((x) => x.mark)).size, assemblies: new Set(fab.assemblies.map((x) => x.mark)).size, sheets: tally(sheets.map((x) => x.kind)),
    hash: {
      project: sha(p), elems: sha(m.elems), members: sha(m.members), joints: sha(m.joints), issues: sha([m.issues, env.issues]), model: sha(m), envelope: sha(env), analysis: sha(((i) => ({ model: i.model, problems: i.problems, notes: i.notes }))(analysisInput(p, m))),
      fabrication: sha(fab), bom: sha([bom, cutPlans(fab, p)]), nesting: sha(attempt(() => nesting(p, m, fab))), tables: sha(attempt(() => allTables(p, m, fab, env))), sheets: sha(sheets.map((x) => [x.id, x.title, x.sub, x.number, attempt(() => sheetToSvg(x.make()))])),
    },
  };
}
export function captureLibrary(text: string) { const { ok, bad } = parseLibrary(text); return { items: ok.length, bad, hash: sha(ok) }; }
export const NOW = new Date('2026-12-28T12:00:00Z');
