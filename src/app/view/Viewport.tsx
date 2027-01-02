import { twinOwner } from '../../connect/twin';
import {projectAxis} from './axis17'
import { useEffect, useRef, useState } from 'react';
import { jointName, type JointState } from '../../connect/engine';
import { partRows } from '../../connect/parts';
import { apart } from './angle';
import { compVars, surfaces } from '../../connect/comps';
import { coords, freeId, ghostOf, moved, newComp, surfAt } from '../../connect/place';
import { evalExpr, type Vars } from '../../core/expr';
import type { Val } from '../../model/types';
import { memberStates } from '../../checks/sizing';
import * as A from '../actions';
import { setFresh } from './fresh';
import { addElement, moveElements, patchObj } from '../actions';
import { dist, norm, scale, sub, add, v3, type Vec3 } from '../../core/vec';
import { activeChecks, resultOn, get, goto, openJoint, select, setUi, toast, useStore, viewApi, type State } from '../store';
import { fmt, evalNumber, mtr, pct } from '../ui/text';
import { ElementMenu, menuAt } from '../panels/Actions';
import { DimLayer, dimFrame } from './DimLayer';
import { Scene3, type Palette, type Snap } from './scene';
import { allSpots, marking, press, shownSpots } from '../marking';
import { isGap, markName } from '../../structures/spots';

const palette = (): Palette => { const s = getComputedStyle(document.documentElement), c = (k: string) => s.getPropertyValue(`--v-${k}`).trim(); return { bg: c('bg'), bg2: c('bg2'), grid: c('grid'), edge: c('edge'), steel: c('steel'), light: c('light'), second: c('second'), plate: c('plate'), bolt: c('bolt'), select: c('select'), ok: c('ok'), warn: c('warn'), bad: c('bad'), none: c('none') }; };

/** בסביבת ההנדסה הרמז כולל את הניצול ואת מה שקובע */
const tip = (id: string) => { const s = get(), r = resultOn(s) ? memberStates(s.p, s.m).get(id) : undefined; return !r ? '' : r.state === 'open' ? ' | בלי מסקנה' : ` | ניצול ${pct(r.util)}, ${r.why}`; };
/** חלון התצוגה: בחירה, ציור, הזזה ומדידה */
import {livePlan,gridPlan} from '../control18'
function displayUi(p:ReturnType<typeof get>['p'],u:ReturnType<typeof get>['ui'],ro:boolean){return !ro&&(!!resultOn(get())||livePlan(p,u)||gridPlan(p,u))?{...u,show:{...u.show,axisDims:false}}:u}
export function Viewport({ readOnly }: { readOnly: boolean }) {
  const axis17=useRef<SVGSVGElement>(null)
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), pins = useRef<HTMLDivElement>(null), sc = useRef<Scene3 | null>(null);
  const s = useStore((x) => x), { ui, m, env, p } = s, [fail, setFail] = useState(false);
  const pts = useRef<Vec3[]>([]), [snap, setSnap] = useState<(Snap & { x: number; y: number }) | null>(null), [typed, setTyped] = useState(''), typedR = useRef(''), snapR = useRef<Snap | null>(null), [rect, setRect] = useState<number[] | null>(null), [hover, setHover] = useState(''), lastFit = useRef('');
  const right = useRef<{ x: number; y: number } | null>(null), [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  /** התפריט נפתח בשחרור הכפתור: בלינוקס אירוע contextmenu מגיע כבר בלחיצה, לפני שיודעים אם זו גרירה */
  const context = (e: React.PointerEvent) => { const r0 = right.current; right.current = null; if (!r0 || mk || ui.tool || readOnly || ui.jointId || ui.put || Math.hypot(r0.x - e.clientX, r0.y - e.clientY) > 5) return; const r = cv.current!.getBoundingClientRect(), h = sc.current?.pick(e.clientX - r.left, e.clientY - r.top, false), q = h?.kind === 'member' ? m.byId.get(h.id) : null; if (q?.role) { menuAt(q.id); setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, id: q.id }); } };
  const type = (t: string) => { typedR.current = t; setTyped(t); };

  useEffect(() => {
    let S: Scene3; try { S = new Scene3(cv.current!, palette()); } catch { setFail(true); return; } sc.current = S;
    const ro = new ResizeObserver(() => S.resize(box.current!.clientWidth, box.current!.clientHeight)); ro.observe(box.current!); S.resize(box.current!.clientWidth, box.current!.clientHeight);
    S.onFrame = () => { viewApi.pointer23?.();viewApi.project18?.();viewApi.preview20?.();viewApi.labels27?.(S.labels.map((l)=>({...l,...S.px(l.p)}))); if(axis17.current){const st=get();projectAxis(axis17.current,S,st.m.elems.find(e=>e.id===st.ui.sel[0]))} const el = tags.current; if (!el) return; const t = get().ui.show.grid && !get().ui.jointId ? S.tags() : []; while (el.children.length < t.length) el.append(document.createElement('span')); [...el.children].forEach((c, i) => { const h = c as HTMLElement, q = t[i]; if (!q) { h.style.display = 'none'; return; } const k = S.px(q.p); h.style.display = k.z > 1 ? 'none' : ''; if (h.textContent !== q.t) h.textContent = q.t; h.className = q.dim?'axis-dim':q.lvl?'lvl':''; h.style.transform = `translate(${k.x.toFixed(1)}px,${k.y.toFixed(1)}px) translate(-50%,-50%)`; }); mark(S, pins.current); dimFrame(S); };
    viewApi.snap20=(x,y,face)=>{
     if(face){const hit=S.hitAt(x,y);return hit?{p:hit.p,name:'פאה'}:null}
     const hit=S.snap(x,y);return hit&&!hit.name.startsWith('חופשי')?hit:null
    }
    viewApi.views19=panes=>S.projections(panes);viewApi.hit19=(c,x,y)=>S.pickProjection(c,x,y);
    viewApi.pose = () => S.pose(); viewApi.fit = () => S.fit(); viewApi.look = (d) => { setUi({ view: { k: '3d' } }); S.look(d); }; viewApi.zoom = () => setTimeout(() => { const u = get().ui; S.fit(new Set(u.objId ? get().m.members.filter((x) => x.objId === u.objId).map((x) => x.id) : u.sel)); }, 40); viewApi.shot = () => { S.now(); return cv.current!.toDataURL('image/png'); }; viewApi.screen = (q) => S.px(q); viewApi.joint = (d) => { const id = get().ui.jointId; if (id) S.focusJoint(id, d); };
    const mq = matchMedia('(prefers-color-scheme: dark)'), th = () => { S.palette(palette()); const x = get(); S.update(x.p, x.m, x.env, displayUi(x.p,x.ui,readOnly)); }; mq.addEventListener('change', th); window.addEventListener('themechange', th);
    return () => { ro.disconnect(); delete viewApi.range22;delete viewApi.snap20;delete viewApi.views19;delete viewApi.hit19; mq.removeEventListener('change', th); window.removeEventListener('themechange', th); S.dispose(); sc.current = null; };
  }, []);
  useEffect(() => {
    const S = sc.current; if (!S) return; S.update(p, m, env, displayUi(p,ui,readOnly));
    // התאמה למסך כשנכנס מבנה ראשון, או כשהמבט משתנה
    const k = `${p.id}|${m.members.length ? 1 : 0}|${JSON.stringify(ui.view)}`; if (k !== lastFit.current) { const was = lastFit.current.split('|')[2]; lastFit.current = k; S.setView(ui.view, !ui.jointId || was !== JSON.stringify(ui.view)); if (ui.view.k === '3d' && !ui.jointId && was !== JSON.stringify(ui.view)) S.look('iso'); }
  }, [m, env, p.checks, ui.ws, ui.sel, ui.objId, ui.surfaceId, ui.jointId, ui.partId, ui.xray, !!ui.slice22, ui.transparent22,ui.weld22,ui.family, ui.show, ui.mode18, ui.lib, ui.roles18, ui.solo, ui.view, ui.level, !!ui.tool, ui.result]);
  const mk = readOnly ? null : marking(ui);
  useEffect(() => { sc.current?.marks(mk ? shownSpots(p, mk) : []); }, [p, mk]);
  const wasJoint = useRef<string | null>(null);
  useEffect(() => { const S = sc.current; if (!S) return; if (ui.jointId) S.focusJoint(ui.jointId); else if (wasJoint.current && !viewApi.hold) S.look('iso'); wasJoint.current = ui.jointId; }, [ui.jointId]);
  useEffect(()=>{const S=sc.current;if(S){viewApi.range22=a=>S.range22(a);S.setSection(ui.ws==='model'?ui.slice22:undefined)}},[ui.slice22,ui.ws])
  // אחרון: תנוחה ששמורה לסביבה גוברת על מבט ברירת המחדל
  useEffect(() => { const q = viewApi.hold; if (q) { viewApi.hold = null; sc.current?.setPose(q); } });
  useEffect(() => { sc.current?.setLift(document.querySelector<HTMLElement>('.ped, .strip, .rdock')?.offsetHeight ?? 0); }, [ui.partId, ui.jointId, ui.strip, m,ui.sel,ui.result,ui.mode18,ui.ws,ui.tool]);
  useEffect(() => { sc.current?.draw(); }, [ui.pins, ui.partId]);
  useEffect(() => { pts.current = []; type(''); setSnap(null); snapR.current = null; sc.current?.ghost([]); }, [ui.tool]);

  /** הנקודה שתיקבע בלחיצה, כולל אורך שהוקלד */
  const target = (): Vec3 | null => { const q = snapR.current?.p; if (!q) return null; const a = pts.current[pts.current.length - 1], L = evalNumber(typedR.current); if (!a || !typedR.current || L === null) return q; const d = sub(q, a); return dist(q, a) < 1 ? null : add(a, scale(norm(d), L * 1000)); };
  const place = (q: Vec3) => {
    const t = get().ui.tool; if (!t) return;
    if (t.k === 'draw') {
      if (t.vertical) { addElement(t.role, t.profile, q, v3(q.x, q.y, q.z + t.height)); return; }
      const a = pts.current[0]; if (!a) { pts.current = [q]; return; } if (addElement(t.role, t.profile, a, q)) { pts.current = [q]; type(''); }
    } else if (t.k === 'move') { const a = pts.current[0]; if (!a) { pts.current = [q]; return; } const u = get().ui; setUi({ tool: null }); if (u.objId) { const o = get().p.objects.find((x) => x.id === u.objId)!; patchObj(o.id, { origin: add(o.origin, sub(q, a)) }); } else moveElements(u.sel, sub(q, a), t.copy); }
    else if (t.k === 'place') { patchObj(t.objId, { origin: q }); setUi({ tool: null }); }
    else { pts.current = pts.current.length === 1 ? [pts.current[0]!, q] : [q]; }
    draw();
  };
  const draw = () => { const t = get().ui.tool, a = pts.current, q = target(); sc.current?.ghost(t?.k === 'draw' && t.vertical && q ? [q, v3(q.x, q.y, q.z + t.height)] : a.length === 2 ? a : a.length === 1 && q ? [a[0]!, q] : []); };

  useEffect(() => {
    if (readOnly) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (el.closest('input,select,textarea,dialog')) return; const u = get().ui;
      if (e.key === 'Escape') { if (u.lib) setUi({ lib: null }); else if (marking(u)?.pick) setUi({ mark: { ...u.mark!, pick: undefined } }); else if (u.stage && u.ws === 'model' && !u.sel.length) setUi({ stage: null, mark: null }); else if (marking(u)) setUi({ mark: null }); else if (u.put) setUi({ put: null }); else if (u.tool) { if (pts.current.length) { pts.current = []; type(''); draw(); } else setUi({ tool: null }); } else if (u.partId) setUi({ partId: null }); else if (u.jointId) setUi({ jointId: null }); else if (u.solo) setUi({ solo: null }); else select([]); return; }
      if (!u.tool) return;
      if (/^[\d.*+/()-]$/.test(e.key) && pts.current.length === 1) { type(typedR.current + e.key); draw(); e.preventDefault(); } else if (e.key === 'Backspace') { type(typedR.current.slice(0, -1)); draw(); e.preventDefault(); } else if (e.key === 'Enter' && !el.closest('button')) { const q = target(); if (q) place(q); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [readOnly]);

  /** הנחת חלק חדש בצומת, וגרירה של חלק שנבחר */
  const drag = useRef<{ id: string; part: string; dx: number; dy: number; at: { x: number; y: number } | null } | null>(null);
  const joint = () => { const u = get().ui, j = u.jointId && !u.lib ? get().m.joints.get(u.jointId) : undefined, c = j ? A.current(j.id) : null; return j?.b && c && !get().busy ? { j, c } : null; };
  const spot = (S: Scene3, x: number, y: number) => { const q = joint(), h = q && S.hitAt(x, y), s = h ? surfAt(q.j, h.id, h.p, h.dir) : null; return q && h && s ? { ...q, s, at: coords(s, h.p) } : null; };
  const preview = (S: Scene3, x: number, y: number) => {
    const u = get().ui; if (u.put) { const t = spot(S, x, y); if (!t) { S.ghost([]); setHover('מצביעים על המשטח שעליו יושב החלק'); return; } const v = compVars(t.j.site, t.j.params, t.c), n = newComp(u.put, 'X1', t.j, t.c, t.s, t.at.x, t.at.y), px = 'x' in n ? num(n.x, v) : 0, py = 'y' in n ? num(n.y, v) : 0; S.ghost(ghostOf(n, t.s, px, py, v)); setHover(`${t.s.name}. ${px === 0 && py === 0 ? 'במרכז' : `${Math.round(px)}, ${Math.round(py)} מ״מ מהמרכז`}`); return; }
    const d = drag.current, q = joint(); if (!d || !q) return; const c = q.c.comps?.find((k) => k.id === d.id), s = c && surfaces(q.j.b!).find((k) => k.key === (c.k === 'stiff' ? `${c.on}.a` : c.on)), p = s && S.onPlane(x, y, s.o, s.n); if (!c || !s || !p) return;
    const w = coords(s, p), v = compVars(q.j.site, q.j.params, q.c), n = moved(c, w.x - d.dx, w.y - d.dy, v, q.c.comps), px = num(n.x, v), py = 'y' in n ? num(n.y, v) : 0; d.at = { x: px, y: py }; S.ghost(ghostOf(n, s, px, py, v)); setHover(`${c.name}: ${Math.round(px)}, ${Math.round(py)} מ״מ מהמרכז`);
  };
  const grab = (S: Scene3, x: number, y: number): boolean => {
    const u = get().ui, q = !u.put && u.build ? joint() : null, h = q && S.hitAt(x, y); if (!q || !h) return false; const m = get().m.byId.get(h.id), key = m?.partKey?.replace(/['.].*$/, '') ?? (m?.kind === 'bolt' ? h.id.split('#')[1]?.split('.')[0] : undefined), c = q.c.comps?.find((k) => k.id === key || (k.k === 'stiff' && `${k.id}a` === key) || (k.k === 'stiff' && `${k.id}b` === key)); if (!c) return false;
    const s = surfaces(q.j.b!).find((k) => k.key === (c.k === 'stiff' ? `${c.on}.a` : c.on)), p = s && S.onPlane(x, y, s.o, s.n); if (!s || !p) return false; const w = coords(s, p), v = compVars(q.j.site, q.j.params, q.c); drag.current = { id: c.id, part: h.id, dx: w.x - num(c.x, v), dy: w.y - ('y' in c ? num(c.y, v) : 0), at: null }; S.ctl.enabled = false; return true;
  };
  const drop = (S: Scene3) => { const d = drag.current, q = joint(); drag.current = null; S.ghost([]); if (!d?.at || !q) return; setUi({ partId: d.part }); const c = q.c.comps?.find((k) => k.id === d.id); if (c) A.patchJoint(q.j.id, (k) => A.withComp(k, moved(c, d.at!.x, d.at!.y, compVars(q.j.site, q.j.params, q.c), q.c.comps))); };
  const add1 = (S: Scene3, x: number, y: number) => { const u = get().ui, t = u.put && spot(S, x, y); if (!t) { toast('לוחצים על אחד החלקים של הצומת'); return; } const n = newComp(u.put!, freeId(u.put!, t.j, t.c), t.j, t.c, t.s, t.at.x, t.at.y); S.ghost([]); A.patchJoint(t.j.id, (c) => A.withComp(c, n)); setUi({ put: null, partId: n.k === 'bolts' ? `${t.j.id}#${n.id}` : null }); setFresh(n.id); };
  useEffect(() => { if (!ui.put) sc.current?.ghost([]); }, [ui.put]);

  const down = useRef<{ x: number; y: number; box: boolean } | null>(null), xy = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }, busy = useRef(0);
  const move = (e: React.PointerEvent) => {
    const S = sc.current; if (!S) return; const q = xy(e), d = down.current; if (drag.current || (ui.put && !d)) { preview(S, q.x, q.y); cv.current!.style.cursor = drag.current ? 'grabbing' : 'crosshair'; return; }
    if (d?.box) { setRect([Math.min(d.x, q.x), Math.min(d.y, q.y), Math.abs(q.x - d.x), Math.abs(q.y - d.y)]); return; } if (d && Math.hypot(d.x - q.x, d.y - q.y) > 5) return;
    if (ui.tool) { const a = pts.current.length === 1 ? pts.current[0] : undefined, r = S.snap(q.x, q.y, a, e.shiftKey); snapR.current = r; const k = r && S.px(r.p); setSnap(r && k ? { ...r, x: k.x, y: k.y } : null); draw(); return; }
    const t = performance.now(); if (t - busy.current < 45 || e.pointerType === 'touch') return; busy.current = t;
    if (mk) { const id = S.pickMark(q.x, q.y), c = id ? allSpots(p, mk).find((k) => k.id === id) : undefined; S.hover(null); S.hoverMark(id); cv.current!.style.cursor = c ? 'pointer' : ''; setHover(c ? `${c.name}. ${c.on ? (mk.tool === 'clad' ? 'לחיצה פותחת' : isGap(mk.tool) || mk.tool === 'rows' ? 'לחיצה פותחת לעריכה' : 'לחיצה מסירה') : c.why ?? (c.other === mk.tool ? 'קיים בהגדרה אחרת, לחיצה מעדכנת' : c.other ? `יש כאן ${markName(c.other)}, לחיצה מחליפה` : mk.tool === 'rows' ? 'לחיצה מוסיפה פטה באמצע' : mk.tool === 'clad' ? 'לחיצה סוגרת בחיפוי' : `לחיצה מוסיפה ${markName(mk.tool)}`)}` : ''); return; }
    const h = S.pick(q.x, q.y, ui.ws === 'envelope'); S.hover(h?.kind === 'member' ? h.id : null); cv.current!.style.cursor = h ? 'pointer' : '';
    const x = h?.kind === 'member' ? m.byId.get(h.id) : null; setHover(h?.kind === 'joint' ? title(s, h.id) : h?.kind === 'surface' ? env.surfaces.find((c) => c.s.id === h.id)?.s.name ?? '' : x ? x.partDesc ?? `${x.label} ${x.profile}, ${mtr(dist(x.start, x.end))} מ'` + tip(x.id) : '');
  };
  const up = (e: React.PointerEvent) => {
    const S = sc.current, d = down.current; down.current = null; if (!S || !d) return; const q = xy(e); S.ctl.enabled = true; if (drag.current) { const went = Math.hypot(d.x - q.x, d.y - q.y) > 4; if (!went) drag.current.at = null; drop(S); if (went) return; }
    if (d.box) { setRect(null); if (Math.hypot(d.x - q.x, d.y - q.y) > 6) { select([...new Set([...ui.sel, ...S.inBox(Math.min(d.x, q.x), Math.min(d.y, q.y), Math.max(d.x, q.x), Math.max(d.y, q.y))])]); return; } }
    if (Math.hypot(d.x - q.x, d.y - q.y) > 5 || e.button) return;
    if (ui.put) { add1(S, q.x, q.y); return; }
    if (ui.tool) { if (e.pointerType === 'touch') snapR.current = S.snap(q.x, q.y, pts.current[0]); const t = target(); if (t) place(t); return; }
    if (mk) { const id = S.pickMark(q.x, q.y); if (id) press(id); return; }
    const h = S.pick(q.x, q.y, ui.ws === 'envelope');
    if (!h) { if (ui.jointId) { if (ui.partId) setUi({ partId: null }); } else if (ui.ws === 'envelope') setUi({ surfaceId: null }); else if (!ui.jointId && !e.shiftKey && !e.ctrlKey) select([]); return; }
    if (h.kind === 'joint') { openJoint(h.id); return; } if (h.kind === 'surface') { setUi({ surfaceId: h.id }); return; }
    const x = m.byId.get(ui.jointId ? h.id : twinOwner(h.id, m.byId))!; if (ui.jointId) { if (x.connId === ui.jointId) setUi({ partId: x.kind === 'bolt' || x.kind === 'anchor' ? x.id.slice(0, x.id.lastIndexOf('.')) : x.id }); return; }
    if (x.connId) { openJoint(x.connId); return; }
    // בתוצאות הבחירה נשארת במקום: היא פותחת את מהלכי הכוחות של האלמנט
    if (ui.ws !== 'model' && !resultOn(get())) goto('model');
    if (e.shiftKey || e.ctrlKey || e.metaKey) select(ui.sel.includes(x.id) ? ui.sel.filter((i) => i !== x.id) : [...ui.sel, x.id]); else select([x.id]);
  };
  const dbl = () => { const x = m.byId.get(ui.sel[0] ?? ''); if (x?.objId && !mk && !ui.tool && ui.ws === 'model') select([], x.objId); };
  const a = pts.current[0], b = pts.current[1] ?? target(), delta = a && b ? sub(b, a) : null;
  return <div className={`vp ${ui.tool ? 'tooling' : ''}`} ref={box}>
    <canvas ref={cv} aria-label="תצוגת המודל" onPointerDown={(e) => { if (e.button === 2) right.current = { x: e.clientX, y: e.clientY }; const q = xy(e), bx = e.shiftKey && e.button === 0 && !mk && !ui.tool && ui.ws === 'model' && !readOnly; down.current = { ...q, box: bx }; if (bx) sc.current!.ctl.enabled = false; else if (e.button === 0 && !readOnly && sc.current && grab(sc.current, q.x, q.y)) e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerUp={(e) => { if (e.button === 2) context(e); up(e); }} onPointerLeave={() => { sc.current?.hover(null); setHover(''); }} onDoubleClick={dbl} onContextMenu={(e) => { e.preventDefault(); if (ui.tool && !pts.current.length) setUi({ tool: null }); else { pts.current = []; draw(); } }} />
    {!readOnly&&!ui.mode18&&ui.ws==='model'&&!ui.tool&&ui.view.k==='3d'&&ui.sel.length===1&&ui.show.axisDims&&<svg className="axis17" ref={axis17}><path fill="none" stroke="#007773" strokeWidth="1.6"/><g role="button" tabIndex={0} aria-label="עריכת אורך ציר" style={{pointerEvents:'auto',cursor:'pointer'}} onClick={()=>setUi({inspect23:'length'})} onKeyDown={e=>{if(e.key==='Enter')setUi({inspect23:'length'})}}><rect x="-79"  y="-11" width="60" height="22" rx="3"/><text textAnchor="middle" direction="ltr" y="5" fill="white" fontWeight="600" fontSize="14"/></g></svg>}
    <div className="tags" ref={tags} aria-hidden dir="ltr" /><div className="pins" ref={pins} aria-hidden dir="ltr" />{ui.jointId && ui.dims && !ui.partId && !ui.lib && !ui.put && <DimLayer id={ui.jointId} readOnly={readOnly} redraw={() => sc.current?.draw()} />}
    {menu && <ElementMenu key={`${menu.id}${menu.x}`} {...menu} onClose={() => setMenu(null)} />}
    {rect && <div className="lasso" style={{ left: rect[0], top: rect[1], width: rect[2], height: rect[3] }} />}
    {ui.tool && snap && <div className={`snap ${snap.x > (box.current?.clientWidth ?? 0) - 230 ? 'flip' : ''}`} style={{ left: snap.x, top: snap.y }}><i /><span>{snap.name}{delta && <b dir="ltr">{typed ? `${typed} m` : `${(dist(a!, b!) / 1000).toFixed(3)} m`}</b>}</span></div>}
    <div className="vp-info">{ui.tool ? <><b>{hint(s, pts.current.length)}</b>{delta && <span dir="ltr">{`X ${fmt(delta.x / 1000)}  Y ${fmt(delta.y / 1000)}  Z ${fmt(delta.z / 1000)}`}</span>}<span>Shift נועל לציר, Esc יוצא</span></> : <span>{hover || (mk ? 'לחיצה על משבצת מוסיפה או מסירה, גרירה מסובבת, Esc מסיים' : ui.ws === 'model' && !readOnly && m.elems.length ? 'לחיצה בוחרת אלמנט, לחיצה כפולה את כל המבנה, Shift וגרירה בוחרים אזור' : ui.ws === 'joints' && !ui.jointId && m.elems.length ? 'לחיצה על נקודה פותחת את המחבר' : ui.ws === 'envelope' && m.elems.length ? 'לחיצה על משטח פותחת את הגדרותיו' : '')}</span>}</div>
    {fail && <div className="nogl"><h2>התצוגה התלת-ממדית אינה זמינה</h2><p>הדפדפן חוסם האצה גרפית (WebGL). אפשר להפעיל אותה בהגדרות הדפדפן או לפתוח בדפדפן אחר. הנתונים, הרשימות והשרטוטים זמינים גם כך.</p></div>}
    {s.busy && <div className="busy" role="status">מחשב…</div>}
  </div>;
}
/** מספרי החלקים על הצומת, אותם מספרים כמו ברשימה */
const num = (x: Val, v: Vars): number => { try { return evalExpr(x, v); } catch { return 0; } };
let rowsOf: { j: JointState; r: ReturnType<typeof partRows> } | null = null;
function mark(S: Scene3, el: HTMLElement | null) {
  if (!el) return; const { ui, m } = get(), j = ui.jointId && ui.pins && !ui.lib ? m.joints.get(ui.jointId) : undefined; if (!j) { el.replaceChildren(); return; }
  if (rowsOf?.j !== j) rowsOf = { j, r: partRows(j) }; const l = rowsOf.r.filter((r) => r.at), at = l.map((r): [number, number] => { const q = r.spots.map((x) => S.px(x)).reduce((a, b) => (b.z < a.z ? b : a)); return [q.x, q.y]; }); apart(at, 30);
  while (el.children.length > l.length) el.lastChild!.remove(); while (el.children.length < l.length) el.append(document.createElement('i'));
  l.forEach((r, i) => { const h = el.children[i] as HTMLElement; h.textContent = String(r.n); h.className = ui.partId && r.ids.includes(ui.partId) ? 'pin on' : 'pin'; h.style.left = `${at[i]![0].toFixed(1)}px`; h.style.top = `${at[i]![1].toFixed(1)}px`; });
}
const title = (s: State, id: string) => { const j = s.m.joints.get(id); return j ? `${jointName(j) || 'ללא מחבר'}: ${j.site.sec.profile}${j.site.main ? ` אל ${j.site.main.profile}` : ''}${j.problems[0] && (j.error || activeChecks(s).has('geometry')) ? ` | ${j.problems[0]}` : ''}` : ''; };
const hint = (s: State, n: number) => { const t = s.ui.tool!; return t.k === 'draw' ? (t.vertical ? 'לחצו על נקודת הבסיס של העמוד' : n ? 'לחצו על הקצה השני, או הקלידו אורך במטרים ו-Enter' : 'לחצו על נקודת ההתחלה') : t.k === 'move' ? (n ? 'לחצו לאן להזיז' : 'לחצו על נקודת אחיזה') : t.k === 'place' ? 'לחצו על המקום החדש של ראשית המבנה' : n === 2 ? 'לחצו למדידה חדשה' : n ? 'לחצו על הנקודה השנייה' : 'לחצו על הנקודה הראשונה'; };
