import type { Family } from '../../model/types';
import { get, goto, setUi, viewApi, type Pose, type Workspace } from '../store';
import type { CadGlyph } from '../ui/CadIcon';

/*
 * חמש סביבות העבודה. סביבה אחת מחזיקה מסך אחד או שניים, והמודל שמתחתיהן אחד.
 * מעבר בין סביבות אינו פעולה על המודל: המצלמה, הבחירה והמסננים נשארים, ומה שהיה פתוח בסביבה נפתח שוב בחזרה אליה.
 */
export type EnvId = 'model' | 'joints' | 'eng' | 'sheets' | 'make';
export interface Env { id: EnvId; name: string; icon: CadGlyph; tabs: { ws: Workspace; name: string }[] }
export const ENVS: Env[] = [
  { id: 'model', name: 'מודל', icon: 'model', tabs: [{ ws: 'model', name: 'שלד' }, { ws: 'envelope', name: 'מעטפת' }] },
  { id: 'joints', name: 'מחברים', icon: 'bolts', tabs: [{ ws: 'joints', name: 'מחברים' }] },
  { id: 'eng', name: 'הנדסה', icon: 'graph', tabs: [{ ws: 'analysis', name: 'אנליזה' }, { ws: 'check', name: 'בדיקה' }] },
  { id: 'sheets', name: 'שרטוטים', icon: 'drawing', tabs: [{ ws: 'sheets', name: 'שרטוטים' }] },
  { id: 'make', name: 'ייצור', icon: 'assembly', tabs: [{ ws: 'make', name: 'ייצור' }] },
];
export const envOf = (ws: Workspace): Env => ENVS.find((e) => e.tabs.some((t) => t.ws === ws))!;

interface Kept { ws: Workspace; jointId: string | null; partId: string | null; surfaceId: string | null; family: Family | null; pose: Pose | null }
let project = '', kept: Partial<Record<EnvId, Kept>> = {}, /** מצלמת המבנה השלם, משותפת לכל הסביבות */ whole: Pose | null = null, /** חיפוי שהודלק רק בגלל מסך המעטפת */ cladBefore: boolean | null = null;

/** לחיצה על הסביבה הפעילה חוזרת לתחילת המסך שלה. מעבר לסביבה אחרת משחזר את מצבה. */
export function enter(id: EnvId, ws?: Workspace) {
  const s = get(), u = s.ui, from = envOf(u.ws), env = ENVS.find((e) => e.id === id)!;
  if (project !== s.p.id) { project = s.p.id; kept = {}; whole = null; cladBefore = null; }
  if (from.id === id && (!ws || ws === u.ws)) { goto(u.ws); return; }
  const pose = viewApi.pose?.() ?? null; if (!u.jointId) whole = pose;
  kept[from.id] = { ws: u.ws, jointId: u.jointId, partId: u.partId, surfaceId: u.surfaceId, family: u.family, pose: u.jointId ? pose : null };
  const back = kept[id], next = ws ?? back?.ws ?? env.tabs[0]!.ws, jointId = back?.ws === next && back.jointId && s.m.joints.has(back.jointId) ? back.jointId : null;
  const hold = jointId === u.jointId ? null : jointId ? back!.pose : whole;
  if (next === 'envelope' && u.ws !== 'envelope') cladBefore = u.show.clad;
  const clad = next === 'envelope' ? true : u.ws === 'envelope' && cladBefore !== null ? cladBefore : u.show.clad;
  viewApi.hold = hold;
  setUi({
    ws: next, lib: null, connectionEditor: null, tool: null, mode18: undefined, inspect23: undefined, return23: undefined, put: null, making: null, dim: null, linking: false, offer: null,
    jointId, partId: jointId ? back!.partId : null, family: back?.family ?? null, surfaceId: next === 'envelope' ? back?.surfaceId ?? null : null,
    show: { ...u.show, clad }, ...(hold ? { view: hold.view } : jointId ? { view: { k: '3d' as const } } : {}),
  });
}
