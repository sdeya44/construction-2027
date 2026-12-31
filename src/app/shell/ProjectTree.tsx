import { useMemo } from 'react';
import { jointDot } from '../../checks/centre';
import { jointName, ROLE_NAME } from '../../connect/engine';
import { FAMILY_NAME } from '../../connect/registry';
import { KIND_NAME, type SheetKind } from '../../drawing/set';
import type { Elem } from '../../model/types';
import { sheetName, useSheets } from '../panels/Sheets';
import { activeChecks, openJoint, setUi, shownIssues, useStore, viewApi } from '../store';
import { CadIcon, IconBtn, Tree, type CadGlyph, type Tone, type TreeNode } from '../ui';
import { enter } from './environments';
import { setLayout, toggleTree } from './layout';

const TONE = { ok: 'ok', warn: 'review', bad: 'block', none: 'none' } as const, SAY: Record<Tone, string> = { ok: 'עומד במה שנבדק', review: 'בלי מסקנה', block: 'עם בעיה', info: '', none: '' };
const group = <T, K extends string>(a: T[], k: (x: T) => K) => { const g = new Map<K, T[]>(); for (const x of a) { const q = g.get(k(x)); if (q) q.push(x); else g.set(k(x), [x]); } return g; };
/** בחירה מהעץ נשארת במודל אחד: מסמנת את האלמנטים ומתמקדת בהם */
const pick = (sel: string[], objId: string | null = null) => { setUi({ ws: 'model', jointId: null, partId: null, lib: null, tool: null, sel, objId }); viewApi.zoom?.(); };

function useModelNodes(): TreeNode[] {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), env = useStore((s) => s.env), ui = useStore((s) => s.ui), on = useStore(activeChecks), s = useStore((x) => x), issues = useMemo(() => shownIssues(s), [s.m, s.env, s.p, s.failed, s.busy]);
  return useMemo(() => {
    const sel = new Set(ui.sel), roles = (l: Elem[], id: string): TreeNode[] => [...group(l, (e) => e.role)].map(([r, e]) => ({ id: `${id}/${r}`, label: ROLE_NAME[r], count: e.length, current: ui.ws === 'model' && sel.size > 0 && e.length === sel.size && e.every((x) => sel.has(x.id)), onSelect: () => pick(e.map((x) => x.id)) }));
    const own = m.elems.filter((e) => !e.objId), out: TreeNode[] = [];
    out.push({ id: 'objects', label: 'מבנים', icon: 'model', count: p.objects.length, open: true, children: p.objects.map((o) => ({ id: `o:${o.id}`, label: o.name, current: ui.ws === 'model' && ui.objId === o.id, onSelect: () => pick([], o.id), children: roles(m.elems.filter((e) => e.objId === o.id), o.id) })) });
    if (own.length) out.push({ id: 'free', label: 'אלמנטים חופשיים', icon: 'column', count: own.length, open: true, children: roles(own, 'free') });
    out.push({ id: 'joints', label: 'מחברים', icon: 'bolts', count: m.joints.size, open: true, children: [...group([...m.joints.values()], (j) => j.family)].map(([f, l]) => ({ id: `f:${f}`, label: FAMILY_NAME[f], count: l.length, open: l.some((j) => j.id === ui.jointId), children: [...group(l, (j) => `${jointName(j) || 'ללא מחבר'}|${j.site.sec.profile}|${j.site.main?.profile ?? ''}`)].map(([k, js]) => { const [name, a, b] = k.split('|'), dots = js.map((j) => jointDot(j, on)), tone = TONE[dots.includes('bad') ? 'bad' : dots.includes('warn') ? 'warn' : dots.includes('none') ? 'none' : 'ok']; return { id: `j:${f}:${k}`, label: name!, code: `${a}${b ? ` / ${b}` : ''}`, count: js.length, tone, toneName: SAY[tone], current: js.some((j) => j.id === ui.jointId), onSelect: () => openJoint((js.find((j) => jointDot(j, on) === 'bad') ?? js[0]!).id) }; }) })) });
    out.push({ id: 'env', label: 'מעטפת', icon: 'envelope', count: env.surfaces.length, children: env.surfaces.map((x) => ({ id: `s:${x.s.id}`, label: x.s.name, current: ui.ws === 'envelope' && ui.surfaceId === x.s.id, onSelect: () => { enterEnvelope(); setUi({ surfaceId: x.s.id }); } })) });
    const n = (v: string) => issues.filter((i) => i.severity === v).length, bad = n('error'), warn = n('warning');
    out.push({ id: 'issues', label: 'בעיות', icon: 'review', count: bad + warn, ...(bad ? { tone: 'block' as const, toneName: `${bad} חוסמות` } : warn ? { tone: 'review' as const, toneName: `${warn} לבדיקה` } : {}), current: ui.ws === 'check', onSelect: () => enter('eng', 'check') });
    return out;
  }, [p, m, env, on, issues, ui.ws, ui.sel, ui.objId, ui.jointId, ui.surfaceId]);
}
const enterEnvelope = () => enter('model', 'envelope');
const ModelTree = () => <Tree label="עץ הפרויקט" nodes={useModelNodes()} />;
function SheetTree() {
  const { refs, r } = useSheets(), nodes = useMemo(() => (Object.keys(KIND_NAME) as SheetKind[]).flatMap((k): TreeNode[] => { const l = refs.filter((x) => x.kind === k); return l.length ? [{ id: k, label: KIND_NAME[k], icon: 'drawing', count: l.length, open: k === 'erection' || r?.kind === k, children: l.map((x) => ({ id: x.id, label: x.kind === 'erection' || x.kind === 'joint' ? sheetName(x) : '', ...(x.kind === 'erection' || x.kind === 'joint' ? {} : { code: x.number }), current: x === r, onSelect: () => setUi({ sheetId: x.id }) })) }] : []; }), [refs, r]);
  return <Tree label="עץ השרטוטים" nodes={nodes} />;
}

const RAIL: [CadGlyph, string, () => void][] = [['model', 'למודל', () => enter('model', 'model')], ['envelope', 'למעטפת', enterEnvelope], ['bolts', 'למחברים', () => enter('joints')], ['review', 'לבעיות', () => enter('eng', 'check')], ['drawing', 'לשרטוטים', () => enter('sheets')]];
/** העץ מימין: 240 פתוח, 48 מצומצם */
export function ProjectTree({ open, width }: { open: boolean; width: number }) {
  const ws = useStore((s) => s.ui.ws);
  if (!open) return <aside className="treebar rail" aria-label="עץ הפרויקט, מצומצם"><IconBtn icon="tree" name="הצגת העץ" expanded={false} onClick={() => toggleTree(width)} /><hr />{RAIL.map(([i, n, f]) => <IconBtn key={n} icon={i} name={n} onClick={f} />)}</aside>;
  return <aside className="treebar" aria-label="עץ הפרויקט"><header><CadIcon name="tree" size={16} /><h2>{ws === 'sheets' ? 'שרטוטים' : 'פרויקט'}</h2><IconBtn icon="panel" name="צמצום העץ" expanded onClick={() => setLayout({ tree: false })} /></header>{ws === 'sheets' ? <SheetTree /> : <ModelTree />}</aside>;
}
