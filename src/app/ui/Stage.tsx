import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import * as THREE from 'three';
import { partScene, type Body } from '../view/part';
import { jointDot } from '../../checks/centre';
import { jointName, ROLE_NAME, type JointState } from '../../connect/engine';
import { FAMILY_NAME } from '../../connect/registry';
import { activeChecks, openJoint, select, setUi, useStore } from '../store';
import { roleTint } from './inspector';

/* האלמנט או הצומת בתלת-ממד בתוך החלונית. גוררים לסיבוב, לוחצים על חלק כדי לפתוח אותו. מצויר רק כשמשהו משתנה */

let ren: THREE.WebGLRenderer | null = null, dead = false;
const renderer = () => { if (ren || dead) return ren; try { ren = new THREE.WebGLRenderer({ antialias: true, alpha: true }); ren.setClearColor(0, 0); } catch { dead = true; } return ren; };
const V = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z), UP = new THREE.Vector3(0, 0, 1);
interface Spot { ids: string[]; x: number; y: number; s: 'ok' | 'warn' | 'bad' | 'none'; label: string; title: string; end: boolean }
interface Tag { x: number; y: number; right: boolean; spot: Spot }
interface Lay { tags: Tag[]; spots: Spot[]; dim: { a: [number, number]; b: [number, number]; n: [number, number] } | null }
const RANK = { bad: 3, warn: 2, none: 1, ok: 0 };

export function Stage({ self, joints, length, onLength, children }: { self: string | null; joints: JointState[]; /** המידה האמיתית, גם כשהציור מקוצר */ length?: string; onLength?: () => void; children?: ReactNode }) {
  const m = useStore((s) => s.m), on = useStore(activeChecks), partId = useStore((s) => s.ui.partId), box = useRef<HTMLDivElement>(null), turn = useRef({ yaw: 0, pitch: 0 }), drag = useRef<{ x: number; y: number; yaw: number; pitch: number; far: boolean } | null>(null), [lay, setLay] = useState<Lay>({ tags: [], spots: [], dim: null }), [tip, setTip] = useState(''), [broken, setBroken] = useState(false);
  const key = `${self}|${joints.map((j) => j.id).join()}`, sc = useMemo(() => { const st = new Map(joints.map((j) => [j.id, RANK[jointDot(j, on)]])); return partScene(m, self, [...joints].sort((a, b) => st.get(b.id)! - st.get(a.id)!)); }, [m, key, on]), H = sc && self && Math.abs(sc.ends[1].z - sc.ends[0].z) < 0.7 * Math.hypot(sc.ends[1].x - sc.ends[0].x, sc.ends[1].y - sc.ends[0].y) ? 250 : 318;
  const live = useRef<{ draw: () => void; hit: (x: number, y: number) => Body | null } | null>(null);
  useEffect(() => { turn.current = { yaw: 0, pitch: 0 }; }, [key]);
  useEffect(() => {
    const el = box.current, R = renderer(); if (!el || !sc) return; if (!R) { setBroken(true); return; }
    el.prepend(R.domElement); R.domElement.setAttribute('aria-hidden', 'true');
    const S = new THREE.Scene(), C = new THREE.PerspectiveCamera(22, 1, 10, 200000), meshes: THREE.Mesh[] = [], junk: { dispose(): void }[] = [], hull = new THREE.Box3(), corners: THREE.Vector3[] = [];
    const state = new Map(joints.map((j) => [j.id, jointDot(j, on)]));
    const paint = (b: Body) => { const c = new THREE.Color(b.kind === 'bolt' ? '#4c5a66' : b.kind === 'part' ? (state.get(b.joint!) === 'bad' ? '#e0685c' : '#dfe8ef') : roleTint(b.role ?? 'beam')); if (b.id === partId) c.set('#7db4f5'); else if (b.kind === 'self') c.lerp(new THREE.Color('#ffffff'), 0.2); else if (b.kind === 'near') c.lerp(new THREE.Color('#5b7186'), 0.35); return c; };
    for (const b of sc.bodies) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.tris, 3)); g.computeVertexNormals(); const q = new THREE.MeshStandardMaterial({ color: paint(b), metalness: 0.12, roughness: 0.58, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), k = new THREE.Mesh(g, q); k.userData.b = b; meshes.push(k); S.add(k); junk.push(g, q);
      const e = new THREE.BufferGeometry(), w = new THREE.LineBasicMaterial({ color: '#0a1a29', transparent: true, opacity: b.kind === 'bolt' ? 0.35 : 0.6 }); e.setAttribute('position', new THREE.BufferAttribute(b.edges, 3)); S.add(new THREE.LineSegments(e, w)); junk.push(e, w);
      g.computeBoundingBox(); hull.union(g.boundingBox!); for (let i = 0; i < 8; i++) { const a = g.boundingBox!; corners.push(new THREE.Vector3(i & 1 ? a.max.x : a.min.x, i & 2 ? a.max.y : a.min.y, i & 4 ? a.max.z : a.min.z)); }
    }
    const key3 = new THREE.DirectionalLight('#fff4e4', 3.4), fill = new THREE.DirectionalLight('#cfe4ff', 1.8); S.add(key3, key3.target, fill, fill.target, new THREE.HemisphereLight('#dcecff', '#6b8299', 2.1));
    const mid = hull.getCenter(new THREE.Vector3()), base = V(sc.dir), ray = new THREE.Raycaster();
    const draw = () => {
      const w = el.clientWidth, h = H; if (!w) return; if (R.domElement.parentElement !== el) el.prepend(R.domElement);
      const yaw0 = Math.atan2(base.y, base.x) + turn.current.yaw, p0 = Math.max(-1.35, Math.min(1.35, Math.asin(base.z) + turn.current.pitch)), d = new THREE.Vector3(Math.cos(yaw0) * Math.cos(p0), Math.sin(yaw0) * Math.cos(p0), Math.sin(p0)), rt = new THREE.Vector3().crossVectors(UP, d).normalize(), up = new THREE.Vector3().crossVectors(d, rt), at = mid.clone();
      C.aspect = w / h; C.up.copy(UP); const ty = Math.tan((11 * Math.PI) / 180), tx = ty * C.aspect, mx = (w - 64) / w, my = (h - (self ? 76 : 24)) / h; let far = 100;
      // התאמה למסגרת לפי פינות הגופים, עם מקום למידה ולתוויות
      for (let n = 0; n < 4; n++) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; far = 100; for (const q of corners) { const v = q.clone().sub(at), z = v.dot(d); far = Math.max(far, z + Math.abs(v.dot(rt)) / (tx * mx), z + Math.abs(v.dot(up)) / (ty * my)); } for (const q of corners) { const v = q.clone().sub(at), k = far - v.dot(d); x0 = Math.min(x0, v.dot(rt) / k); x1 = Math.max(x1, v.dot(rt) / k); y0 = Math.min(y0, v.dot(up) / k); y1 = Math.max(y1, v.dot(up) / k); } at.addScaledVector(rt, ((x0 + x1) / 2) * far).addScaledVector(up, ((y0 + y1) / 2) * far); }
      C.position.copy(at).addScaledVector(d, far); C.near = far / 50; C.far = far * 4; C.lookAt(at); C.updateProjectionMatrix(); C.updateMatrixWorld();
      key3.position.copy(at).addScaledVector(d, far).addScaledVector(rt, -far * 0.9).addScaledVector(UP, far * 1.1); key3.target.position.copy(at); fill.position.copy(at).addScaledVector(rt, far).addScaledVector(d, far * 0.3); fill.target.position.copy(at); key3.target.updateMatrixWorld(); fill.target.updateMatrixWorld();
      R.setPixelRatio(Math.min(2, devicePixelRatio || 1)); R.setSize(w, h); R.render(S, C);
      const px = (p: THREE.Vector3): [number, number] => { const q = p.clone().project(C); return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h]; };
      const by = new Map(joints.map((j) => [j.id, j])), spots: Spot[] = [];
      for (const q of sc.joints) { const j = by.get(q.id); if (!j) continue; const [x, y] = px(V(q.at)), s = state.get(q.id)!, near = spots.find((o) => Math.hypot(o.x - x, o.y - y) < 27), name = `${FAMILY_NAME[j.family]}, ${jointName(j) || 'ללא מחבר'}`; if (near) { near.ids.push(q.id); if (RANK[s] > RANK[near.s]) { near.s = s; near.ids.unshift(near.ids.pop()!); near.title = name; } near.end ||= !!q.end; } else spots.push({ ids: [q.id], x, y, s, label: FAMILY_NAME[j.family], title: name, end: !!q.end }); }
      const named = new Set<string>(); const main = (o: Spot) => +['hang', 'fly', 'seat'].includes(by.get(o.ids[0]!)!.family); for (const o of [...spots].sort((a, b) => main(a) - main(b))) { const e = sc.joints.find((q) => q.id === o.ids[0])?.end; if (!o.end || !e || named.has(e)) o.end = false; else named.add(e); }
      let dim: Lay['dim'] = null; if (self) { const a = px(V(sc.ends[0])), b = px(V(sc.ends[1])), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 40) { const pick = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]) ? 1 : 0; let n: [number, number] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; if (pick ? n[0] > 0 : n[1] < 0) n = [-n[0], -n[1]]; const me = meshes.filter((k) => k.userData.b.kind === 'self'); let out = 0; for (const k of me) { const arr = (k.userData.b as Body).edges; for (let i = 0; i < arr.length; i += 3) { const q = px(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2])); out = Math.max(out, (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1]); } } const o = out + 15; dim = { a: [a[0] + n[0] * o, a[1] + n[1] * o], b: [b[0] + n[0] * o, b[1] + n[1] * o], n }; } }
      // תווית לכל קצה, בשוליים ועם קו אל הנקודה, כדי שלא תכסה את האלמנט
      const ends = spots.filter((o) => o.end).sort((a, b) => a.y - b.y), tall = dim && Math.abs(dim.b[1] - dim.a[1]) > Math.abs(dim.b[0] - dim.a[0]), tags = ends.map((o, i): Tag => { const two = ends.length > 1 && !tall ? o.x >= ends[1 - i]!.x : tall ? true : o.x > w / 2; return { right: two, x: two ? w - 8 : 8, y: tall && i ? h - 18 : 18, spot: o }; });
      setLay({ tags, spots, dim });
    };
    const hit = (x: number, y: number): Body | null => { const r = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / H) * 2), C); return (ray.intersectObjects(meshes, false)[0]?.object.userData.b as Body | undefined) ?? null; };
    live.current = { draw, hit }; draw(); const ro = new ResizeObserver(() => draw()); ro.observe(el);
    return () => { ro.disconnect(); live.current = null; junk.forEach((q) => q.dispose()); if (R.domElement.parentElement === el) R.domElement.remove(); };
  }, [sc, on, partId]);
  if (!sc || broken) return null;
  const say = (b: Body | null) => !b || (b.kind === 'self' && !!self) ? '' : b.kind === 'near' || b.kind === 'self' ? `${ROLE_NAME[b.role ?? 'beam']} ${m.byId.get(b.id)?.profile ?? ''}` : self ? 'פתיחת המחבר' : m.byId.get(b.id)?.partDesc ?? m.byId.get(b.id)?.label ?? '';
  const act = (b: Body | null) => { if (!b) return; if (b.joint) { if (self) openJoint(b.joint); else if (b.kind === 'part') setUi({ partId: b.id }); } else if (b.id !== self) select([b.id]); };
  const down = (e: PointerEvent<HTMLDivElement>) => { if (e.button || (e.target as HTMLElement).closest('button, input')) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ...turn.current, far: false }; };
  const move = (e: PointerEvent<HTMLDivElement>) => { const d = drag.current; if (!d) { if (!(e.target as HTMLElement).closest('button')) setTip(say(live.current?.hit(e.clientX, e.clientY) ?? null)); return; } const x = e.clientX - d.x, y = e.clientY - d.y; if (!d.far && Math.hypot(x, y) < 4) return; d.far = true; turn.current = { yaw: d.yaw - x * 0.011, pitch: d.pitch + y * 0.009 }; live.current?.draw(); };
  const upTo = (e: PointerEvent<HTMLDivElement>) => { const d = drag.current; drag.current = null; if (d && !d.far) act(live.current?.hit(e.clientX, e.clientY) ?? null); };
  const spin = (yaw: number, pitch: number) => { turn.current = { yaw: turn.current.yaw + yaw, pitch: turn.current.pitch + pitch }; live.current?.draw(); }, d = lay.dim, mid = d && [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], ang = d ? (Math.atan2(d.b[1] - d.a[1], d.b[0] - d.a[0]) * 180) / Math.PI : 0, flat = Math.abs(ang) > 90 ? ang + 180 : ang;
  const tick = (p: [number, number]) => `M${p[0] - 4} ${p[1] + 4}l8 -8M${p[0] - d!.n[0] * 11} ${p[1] - d!.n[1] * 11}L${p[0] + d!.n[0] * 5} ${p[1] + d!.n[1] * 5}`;
  return <div className="stage28" ref={box} style={{ ['--h' as string]: `${H}px` } as CSSProperties} role="group" aria-label={self ? 'האלמנט בתלת-ממד. חיצים מסובבים' : 'הצומת בתלת-ממד. חיצים מסובבים'} tabIndex={0} title={tip || undefined} data-tip={tip ? '' : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={upTo} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setTip('')} onDoubleClick={() => { turn.current = { yaw: 0, pitch: 0 }; live.current?.draw(); }}
    onKeyDown={(e) => { if (e.target !== e.currentTarget) return; const k = ({ ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] } as Record<string, [number, number]>)[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); spin(...k); }}>
    <svg aria-hidden>{d && length && <path d={`M${d.a}L${d.b}${tick(d.a)}${tick(d.b)}`} />}{lay.tags.map((g) => <path key={g.spot.ids.join()} className="ld" d={`M${g.spot.x} ${g.spot.y}L${g.right ? Math.max(g.spot.x, g.x - 50) : Math.min(g.spot.x, g.x + 50)} ${g.y}`} />)}</svg>{d && length && <><button type="button" className="len28" dir="ltr" aria-label={`אורך ${length} מ״מ. למיקום ולאורך`} title={sc.cut ? 'האורך האמיתי. הציור מקוצר בין החיבורים' : 'מיקום ואורך'} style={{ left: mid![0], top: mid![1], transform: `translate(-50%, -50%) rotate(${flat}deg)` }} onClick={onLength}>{length}</button></>}
    {self && lay.spots.map((s) => <button type="button" key={s.ids.join()} className={`spot28 ${s.s}`} style={{ left: s.x, top: s.y }} aria-label={`${s.title}${s.ids.length > 1 ? `, ועוד ${s.ids.length - 1}` : ''}`} title={`${s.title}${s.ids.length > 1 ? `, ועוד ${s.ids.length - 1}` : ''}`} onClick={() => openJoint(s.ids[0]!)}><i /></button>)}{self && lay.tags.map((g) => <button type="button" key={g.spot.ids.join()} className={`tag28 ${g.spot.s}`} style={{ top: g.y, [g.right ? 'right' : 'left']: 8 }} title={g.spot.title} onClick={() => openJoint(g.spot.ids[0]!)}><i />{g.spot.label}</button>)}
    {sc.joints.length < joints.length && <p className="more-j">{`מוצגים ${sc.joints.length} מתוך ${joints.length} חיבורים`}</p>}{children}{tip && <p className="tip28" aria-hidden>{tip}</p>}
  </div>;
}
