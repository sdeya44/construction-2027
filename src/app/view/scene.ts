import type { Spot } from '../../structures/spots';
import { twinOwner } from '../../connect/twin';
import {caps235} from './caps235'
import {hardware22,section22,type Slice22} from './detail22'
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Model } from '../../connect/engine';
import { add, dist, dot, norm, scale, sub, v3, type Vec3 } from '../../core/vec';
import { CLAD_COLORS, gutterSection, type Envelope } from '../../envelope';
import { memberSolid } from '../../geometry/solid';
import { effectiveGrid } from '../../model/grid';
import type { Grid, Member, Project } from '../../model/types';
import { jointDir, pictureDir, type JointView } from './angle';
import { jointDot } from '../../checks/centre';
import { activeChecks, get } from '../store';
import { axisDimensions } from './axis-dimensions';
import type { Pose, Show, Ui, ViewKind } from '../store';
import { memberStates } from '../../checks/sizing';
import { resultOn } from '../store';
import { diagramOf, memberBand, NONE, type Diagram } from '../results';

/** צבעי התצוגה, לפי ערכת הנושא */
export interface Palette { bg: string; bg2: string; grid: string; edge: string; steel: string; light: string; second: string; plate: string; bolt: string; select: string; ok: string; warn: string; bad: string; none: string }
export type Pick = { kind: 'member'; id: string } | { kind: 'joint'; id: string } | { kind: 'surface'; id: string };
export interface Snap { p: Vec3; name: string }
interface Range { m: Member; start: number; count: number; box: THREE.Box3; color: THREE.Color }

const V = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
const LIGHT = new Set(['purlin', 'girt', 'tread']), SECOND = new Set(['brace', 'web', 'rail', 'post', 'fly', 'hang']);

/** מנוע התצוגה. קורא את המודל ואינו משנה אותו. */
export class Scene3 {
  readonly ren: THREE.WebGLRenderer;
  readonly persp = new THREE.PerspectiveCamera(35, 1, 50, 5e5);
  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -5e5, 5e5);
  cam: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.persp;
  readonly ctl: OrbitControls;
  private scene = new THREE.Scene();
  private grp = new THREE.Group();
  private temp = new THREE.Group();
  private steel: THREE.Mesh | null = null;
  private ranges: Range[] = [];
  private surfaces: THREE.Mesh[] = [];
  private jointPts: { id: string; p: THREE.Vector3 }[] = [];
  private raf = 0;
  private readonly key = new THREE.DirectionalLight(0xfff6e8, 2.6);
  private readonly fillLight = new THREE.DirectionalLight(0xdfe9f5, 0.7);
  private readonly ambient = new THREE.HemisphereLight(0xffffff, 0xb4bcc4, 1.35);
  private env: THREE.Texture | null = null;
  private capTimer?:ReturnType<typeof setTimeout>
  private sectionLayer=new THREE.Group()
  private activeCut?:Slice22
  private detailEdge?:THREE.LineBasicMaterial
  range22(axis:Slice22['axis']){const b=this.bounds();return [Math.floor(b.min[axis]),Math.ceil(b.max[axis])] as const}
  setSection(cut?:Slice22){
    clearTimeout(this.capTimer);this.activeCut=cut
    this.clear(this.sectionLayer)
    if(this.view.k!=='3d')return
    this.planes.length=0
    this.ren.localClippingEnabled=!!cut
    if(cut)this.planes.push(section22(this.sectionLayer,this.bounds(),cut,this.steel))
    if(cut)this.capTimer=setTimeout(()=>{
      const failed=caps235(this.sectionLayer,this.ranges,cut)
      window.dispatchEvent(new CustomEvent('caps235',{detail:failed}))
      this.draw()
    },100)
    this.draw()
  }
  private planes: THREE.Plane[] = [];
  private showAxisDims=true;
  private grid: Grid = { x: [], y: [], levels: [] };
  private model: Model | null = null;
  private pal!: Palette;
  private hov: string | null = null;
  /** אלמנטים שקופים אינם חוסמים בחירה */
  private ghosted = false;
  view: ViewKind = { k: '3d' };
  level = 0;
  onFrame: () => void = () => {};

  constructor(private canvas: HTMLCanvasElement, pal: Palette) {
    this.ren = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.ren.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.persp.up.set(0, 0, 1);
    this.ctl = new OrbitControls(this.persp, canvas);
    Object.assign(this.ctl, { screenSpacePanning: true, zoomToCursor: true, zoomSpeed: 1.6, minDistance: 150, maxDistance: 4e5 });
    this.ctl.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    this.ctl.addEventListener('change', () => this.draw());
    // הצללים מחושבים רק כשהמודל משתנה ולא בכל תנועה של המצלמה, ולכן הסיבוב נשאר מהיר
    Object.assign(this.ren.shadowMap, { enabled: true, type: THREE.PCFSoftShadowMap, autoUpdate: false });
    this.fillLight.position.set(1, 0.7, 0.4); this.key.castShadow = false; this.key.shadow.mapSize.set(4096, 4096);
    this.scene.add(this.sectionLayer,this.ambient, this.key, this.key.target, this.fillLight, this.grp, this.marksG, this.temp);
    this.palette(pal);
  }
  palette(p: Palette) { this.pal = p; const c = document.createElement('canvas'); c.width = 2; c.height = 256; const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, p.bg); g.addColorStop(0.55, p.bg); g.addColorStop(1, p.bg2); x.fillStyle = g; x.fillRect(0, 0, 2, 256); this.sky?.dispose(); this.sky = new THREE.CanvasTexture(c); this.sky.colorSpace = THREE.SRGBColorSpace; this.scene.background = this.sky; }
  private sky: THREE.CanvasTexture | null = null;
  dispose() { clearTimeout(this.capTimer);cancelAnimationFrame(this.raf); this.ctl.dispose();this.clear(this.sectionLayer); this.clear(this.grp); this.clear(this.temp); this.clear(this.marksG); this.env?.dispose(); this.sky?.dispose(); this.key.shadow.map?.dispose(); this.ren.dispose(); }
  private lift = 0;
  /** מרים את מרכז התצוגה מעל עורך הפלטה, כדי שהצומת לא יוסתר */
  setLift(px: number) { if (px === this.lift) return; this.lift = px; this.offset(); this.draw(); }
  private offset() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (this.lift && w && h) this.persp.setViewOffset(w, h, 0, this.lift / 2, w, h); else this.persp.clearViewOffset(); this.persp.updateProjectionMatrix(); }
  resize(w: number, h: number) {
    if (!w || !h) return;
    this.ren.setSize(w, h, false); this.persp.aspect = w / h; this.offset();
    const s = (this.ortho.top - this.ortho.bottom) / 2; this.ortho.left = (-s * w) / h; this.ortho.right = (s * w) / h; this.ortho.updateProjectionMatrix(); this.draw();
  }
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.now(); }); }
  now() { if (this.cam === this.persp) { const d = this.persp.position.distanceTo(this.ctl.target), n = Math.max(10, d / 60), f = Math.max(3e5, d * 6); if (Math.abs(this.persp.near / n - 1) > 0.2) { this.persp.near = n; this.persp.far = f; this.persp.updateProjectionMatrix(); } } if(this.detailEdge)this.detailEdge.opacity=this.cam===this.persp?THREE.MathUtils.clamp(5200/this.persp.position.distanceTo(this.ctl.target),.19,.48):.38;this.ren.render(this.scene, this.cam); this.onFrame(); }
  private clear(g: THREE.Group) { g.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) { if(m instanceof THREE.InstancedMesh)m.dispose(); m.geometry.dispose(); const x = m.material; (Array.isArray(x) ? x : [x]).forEach((y) => y.dispose()); } }); g.clear(); }

  // ───────── בניית התצוגה ─────────
  update(p: Project, m: Model, env: Envelope, ui: Ui) {
    this.model = m; this.grid = effectiveGrid(p); this.level = ui.level; this.showAxisDims=ui.show.axisDims!==false;
    this.clear(this.grp); this.surfaces = []; this.ranges = []; this.jointPts = []; this.steel = null;
    const joint = ui.jointId ? m.joints.get(ui.jointId) : undefined, conn = joint ? m.connById.get(joint.id) : undefined;
    const only = joint ? new Set([joint.site.sec.id, joint.site.main?.id, joint.site.sec2?.id, joint.type?.corner ? joint.site.mate?.id : undefined, ...(conn?.parts ?? [])]) : ui.solo ? new Set(ui.solo) : null;
    const visible = m.members.filter((x) => (!only || only.has(x.id) || (!joint && x.connId && only.has(m.joints.get(x.connId)?.site.sec.id ?? ''))) && this.shown(x, ui.show, !!joint));
    this.detailEdge=undefined; this.shownResult = joint ? null : resultOn({ p, m, ui }); this.labels = []; this.states = this.shownResult?.k === 'util' ? memberStates(p, m) : new Map();
    this.steelMesh(visible, ui, joint?.id ?? null);
    hardware22(this.grp,this.planes,m,visible,!!ui.weld22)
    this.setSection(ui.ws==='model'?ui.slice22:undefined)
    if (ui.show.clad && !joint) this.clad(env, ui, p);
    if (ui.show.grid && !joint) this.gridLines(ui);
    if (this.shownResult && this.shownResult.k !== 'util') this.diagram(diagramOf(m, p.forces!, this.shownResult.k, this.shownResult.combo, ui.sel, this.bounds().getSize(new THREE.Vector3()).length()));
    if (!joint && (ui.ws === 'joints' || ui.ws === 'check' || (ui.ws === 'analysis' && this.shownResult?.k === 'util'))) this.markers(m, ui);
    /* Ground shadows disturb the model and dimension chains. Keep local joint lighting only. */ this.ren.shadowMap.enabled=!!joint; this.sun(!!joint, visible.length > 0 || this.surfaces.length > 0); this.draw();
  }
  /** האור מכסה בדיוק את מה שמוצג, כדי שהצל יהיה חד גם בצומת וגם בסככה שלמה */
  private sun(joint: boolean, any: boolean) {
    // מסך הפתיחה ריק. התאורה והצל מוכנים רק כשיש מה להאיר, אחרת הם מאטים את העלייה
    this.key.castShadow = joint && any; if (!any) return;
    if (!this.env) { const g = new THREE.PMREMGenerator(this.ren); this.env = g.fromScene(new RoomEnvironment(), 0.04).texture; g.dispose(); this.scene.environment = this.env; }
    // Neutral studio illumination with reflections from a procedural room, not a visible floor.
    // Keep the connection editor's original lighting and semantic colors.
    this.key.color.set(joint ? 0xfff6e8 : 0xffffff); this.key.intensity = joint ? 2.6 : 2.1;
    this.fillLight.color.set(joint ? 0xdfe9f5 : 0xe9eef3); this.fillLight.intensity = joint ? 0.7 : 0.65;
    this.ambient.intensity = joint ? 1.35 : 0.85; this.scene.environmentIntensity = joint ? 0.45 : 0.92;
    const b = this.bounds(), c = b.getCenter(new THREE.Vector3()), r = Math.max(400, b.getSize(new THREE.Vector3()).length() / 2), k = this.key.shadow, cam = k.camera; this.key.position.copy(c).add(new THREE.Vector3(-0.45, -0.75, 1.1).normalize().multiplyScalar(r * 2)); this.key.target.position.copy(c);
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: r * 0.5, far: r * 3.5 }); cam.updateProjectionMatrix(); k.bias = -0.0004; k.normalBias = joint ? 1.5 : Math.max(2, r / 1600); this.ren.shadowMap.needsUpdate = true;
  }
  private shown(x: Member, s: Show, joint: boolean) { if (joint) return true; if (x.kind === 'bolt' || x.kind === 'anchor') return s.bolts; if (x.kind === 'plate' || x.kind === 'cleat') return s.plates || !!x.role; return true; }
  private states: ReturnType<typeof memberStates> = new Map();
  private shownResult: ReturnType<typeof resultOn> = null;
  /** ערכי הקיצון שמוצגים ליד המהלך */
  labels: Diagram['labels'] = [];
  private diagram(d: Diagram) {
    this.labels = d.labels; const blue = this.shownResult?.k === 'N' ? '#2169c4' : '#6a4bc4', red = this.shownResult?.k === 'N' ? '#c9372c' : '#6a4bc4';
    for (const [l, color] of [[d.pos, blue], [d.neg, red]] as const) { if (!l.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })); q.frustumCulled = false; q.renderOrder = 6; this.grp.add(q); }
    if (d.edge.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.edge, 3)); const q = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: this.shownResult?.k === 'N' ? '#33424e' : '#4a2fa0', transparent: true, opacity: 0.9 })); q.frustumCulled = false; q.renderOrder = 7; this.grp.add(q); }
  }
  private colorOf(x: Member, joint: boolean): string {
    if (!joint && this.shownResult && this.model) return this.shownResult.k === 'util' ? memberBand(this.states, this.model, x)?.color ?? NONE : x.role ? '#c3cbd2' : '#aeb7bf';
    // These are visual finishes, not material grades or fabrication/coating specifications.
    if (!joint) {
      if (x.kind === 'bolt' || x.kind === 'anchor') return '#666a6d';
      if ((x.kind === 'plate' || x.kind === 'cleat') && !x.role) return '#777b7e';
      if (x.role && LIGHT.has(x.role)) return '#c0c6ce';
      if (x.role && SECOND.has(x.role)) return '#8398aa';
      return '#a3acb7';
    }
    const p = this.pal; return x.kind === 'bolt' || x.kind === 'anchor' ? p.bolt : (x.kind === 'plate' || x.kind === 'cleat') && !x.role ? p.plate : x.role && LIGHT.has(x.role) ? p.light : x.role && SECOND.has(x.role) ? p.second : p.steel; }
  private steelMesh(ms: Member[], ui: Ui, joint: string | null) {
    const ghost = joint ? ui.xray : ui.ws==="model"&&!!ui.transparent22, order = ghost ? [...ms.filter((x) => !x.role), ...ms.filter((x) => x.role)] : ms, chosen = (x: Member) => !!ui.partId && (x.id === ui.partId || x.id.startsWith(`${ui.partId}.`) && (x.kind === 'bolt' || x.kind === 'anchor'));
    const parts = order.map((x) => ({ x, s: memberSolid(x) })), n = parts.reduce((a, q) => a + q.s.tris.length, 0), pos = new Float32Array(n), col = new Uint8Array(n), sel = new Set(ui.sel);
    let o = 0; const lines: number[] = [], selectedLines: number[] = [];
    const by = new Map(ms.map((x) => [x.id, x])), picked = (x: Member) => sel.size > 0 && sel.has(x.role ? x.id : twinOwner(x.id, by));
    const selected = (x: Member) => picked(x) || (!!ui.objId && x.objId === ui.objId);
    for (const { x, s } of parts) {
      const c = new THREE.Color(!joint && ui.roles18 && ui.ws==='model' ? (x.role==='column'?'#4075ac':x.role==='rafter'||x.role==='beam'?'#df9a39':x.role==='purlin'||x.role==='girt'?'#299b96':x.role?'#976ab5':'#576472') : this.colorOf(x, !!joint)); if (this.shownResult && sel.size) { if (!picked(x)) c.lerp(new THREE.Color(this.pal.bg2), 0.8); else if (this.shownResult.k !== 'util') c.set(this.pal.select); } else if (picked(x) || chosen(x)) c.set(this.pal.select); else if (selected(x) && (joint || !ui.show.edges)) c.lerp(new THREE.Color(joint ? this.pal.plate : this.pal.select), joint ? 0.2 : 0.20); if (joint && x.role) c.lerp(new THREE.Color(this.pal.bg), 0.18);
      const box = new THREE.Box3(); pos.set(s.tris, o);
      for (let i = 0; i < s.tris.length; i += 3) box.expandByPoint(new THREE.Vector3(s.tris[i], s.tris[i + 1], s.tris[i + 2]));
      this.ranges.push({ m: x, start: o / 3, count: s.tris.length / 3, box, color: c }); this.fill(col, o, s.tris.length, c); o += s.tris.length;
      if (ui.show.edges && (joint || (x.kind !== 'bolt' && x.kind !== 'anchor'))) for (const e of s.edges) (!joint && ui.objId && x.objId === ui.objId ? selectedLines : lines).push(e);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: joint ? 0.49 : this.shownResult ? 0.72 : 0.34, metalness: joint ? 0.35 : this.shownResult ? 0.04 : 0.72, envMapIntensity:joint?1:this.shownResult?0.75:1.13, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    mat.clippingPlanes = this.planes;
    const solid = parts.filter((q) => !q.x.role).reduce((a, q) => a + q.s.tris.length / 3, 0), pale = ghost ? new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, transparent: true, opacity: 0.24, depthWrite: false }) : null; if (pale) {pale.clippingPlanes=this.planes; g.addGroup(0, solid, 0); g.addGroup(solid, n / 3 - solid, 1); }
    this.ghosted = ghost&&!!joint; this.steel = new THREE.Mesh(g, pale ? [mat, pale] : mat); this.steel.frustumCulled = false; this.steel.castShadow = !ghost; this.steel.receiveShadow = true; this.grp.add(this.steel);
    if (lines.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); const lm = new THREE.LineBasicMaterial({ color: this.pal.edge, transparent: true, opacity: joint ? 0.5 : 0.34 }); if(!joint)this.detailEdge=lm;lm.clippingPlanes = this.planes; const l = new THREE.LineSegments(lg, lm); l.frustumCulled = false; this.grp.add(l); }
    // Object selection keeps the neutral steel finish; highlight the outline instead.
    if (selectedLines.length) {
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(selectedLines, 3));
      const lm = new THREE.LineBasicMaterial({ color: this.pal.select, transparent: true, opacity: 0.68 });
      lm.clippingPlanes = this.planes;
      const ls = new THREE.LineSegments(lg, lm); ls.frustumCulled = false; this.grp.add(ls);
    }
  }
  private fill(col: Uint8Array, o: number, n: number, c: THREE.Color) { const r = Math.round(c.r * 255), g = Math.round(c.g * 255), b = Math.round(c.b * 255); for (let i = o; i < o + n; i += 3) { col[i] = r; col[i + 1] = g; col[i + 2] = b; } }
  hover(id: string | null) {
    if (id === this.hov || !this.steel) return;
    const a = this.steel.geometry.getAttribute('color') as THREE.BufferAttribute, col = a.array as Uint8Array;
    for (const r of this.ranges) { if (r.m.id === this.hov) this.fill(col, r.start * 3, r.count * 3, r.color); if (r.m.id === id) this.fill(col, r.start * 3, r.count * 3, r.color.clone().lerp(new THREE.Color(this.pal.select), 0.45)); }
    this.hov = id; a.needsUpdate = true; this.draw();
  }
  private clad(env: Envelope, ui: Ui, p: Project) {
    for (const c of env.surfaces) {
      const active = ui.surfaceId === c.s.id; if (!c.on && ui.ws !== 'envelope') continue;
      const off = scale(c.s.n, c.sys.kind === 'panel' ? c.sys.t / 2 : 12), pos: number[] = [], uv: number[] = [], line: number[] = [];
      const face = (pts: Vec3[], poly: [number, number][]) => { for (const t of THREE.ShapeUtils.triangulateShape(poly.map(([x, y]) => new THREE.Vector2(x, y)), [])) for (const i of t) { const q = add(pts[i]!, off); pos.push(q.x, q.y, q.z); uv.push(poly[i]![0] / (c.sys.kind === 'panel' ? c.sys.cover : 200), 0); } pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]!, u = add(a, off), w = add(b, off); line.push(u.x, u.y, u.z, w.x, w.y, w.z); }); };
      if (c.on) for (const s of c.sheets) face(s.pts, s.poly); else face(c.poly.map(([x, y]) => add(c.O, add(scale(c.X, x), scale(c.Y, y)))), c.poly);
      if (!pos.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      const hex = CLAD_COLORS.find((x) => x.key === c.color)?.hex ?? '#ddd';
      const mat = new THREE.MeshStandardMaterial({ color: active ? new THREE.Color(c.on ? hex : this.pal.none).lerp(new THREE.Color(this.pal.select), 0.5) : c.on ? hex : this.pal.none, side: THREE.DoubleSide, roughness: 0.8, transparent: !c.on, opacity: c.on ? 1 : active ? 0.4 : 0.12, depthWrite: c.on, ...(c.on ? { map: this.ribs(c.sys.kind === 'panel') } : {}) });
      mat.clippingPlanes = this.planes; const mesh = new THREE.Mesh(g, mat); mesh.userData.id = c.s.id; mesh.renderOrder = c.on ? 0 : 3; mesh.castShadow = mesh.receiveShadow = c.on; this.surfaces.push(mesh); this.grp.add(mesh);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); const lm = new THREE.LineBasicMaterial({ color: this.pal.edge, transparent: true, opacity: c.on ? 0.25 : 0.5 }); lm.clippingPlanes = this.planes; this.grp.add(new THREE.LineSegments(lg, lm));
    }
    const sec = gutterSection(p.settings.gutter), pos: number[] = [], W = p.settings.gutter.width;
    for (const k of env.gutters) {
      const o = k.out, shift = k.valley ? -W / 2 : 0, at = (e: Vec3, [x, y]: [number, number]) => add(e, add(scale(o, x + shift), v3(0, 0, y))), quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => { for (const q of [a, b, c, a, c, d]) pos.push(q.x, q.y, q.z); };
      for (let i = 1; i < sec.length; i++) quad(at(k.a, sec[i - 1]!), at(k.b, sec[i - 1]!), at(k.b, sec[i]!), at(k.a, sec[i]!));
      const r = p.settings.gutter.downD / 2; for (const d of k.downs) for (let i = 0; i < 16; i++) { const c = (j: number, z: number) => v3(d.top.x + r * Math.cos((j * Math.PI) / 8), d.top.y + r * Math.sin((j * Math.PI) / 8), z); quad(c(i, d.foot.z), c(i + 1, d.foot.z), c(i + 1, d.top.z), c(i, d.top.z)); }
    }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const mt = new THREE.MeshStandardMaterial({ color: '#8fa0a8', side: THREE.DoubleSide, roughness: 0.5 }); mt.clippingPlanes = this.planes; this.grp.add(new THREE.Mesh(g, mt)); }
  }
  private ribs(panel: boolean) { const c = document.createElement('canvas'); c.width = 64; c.height = 4; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 4); const g = x.createLinearGradient(0, 0, 64, 0); if (panel) { x.fillStyle = '#a9adb0'; x.fillRect(0, 0, 1, 4); for (let i = 1; i < 4; i++) { x.fillStyle = '#e6e8e9'; x.fillRect(i * 16, 0, 1, 4); } } else { g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#fff'); g.addColorStop(0.6, '#aeb4b8'); g.addColorStop(0.75, '#d3d7da'); g.addColorStop(0.9, '#f4f5f6'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, 0, 64, 4); } const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  private gridBox() { const xs = this.grid.x.map((a) => a.pos), ys = this.grid.y.map((a) => a.pos), zs = this.grid.levels.map((a) => a.z); return { x0: Math.min(0, ...xs), x1: Math.max(...(xs.length ? xs : [12000])), y0: Math.min(0, ...ys), y1: Math.max(...(ys.length ? ys : [12000])), z1: Math.max(3000, ...zs) }; }
  private pad() { const b = this.gridBox(); return Math.max(900, Math.min(3500, (b.x1 - b.x0 + b.y1 - b.y0) * 0.05)); }
  private gridLines(ui: Ui) {
    const b = this.gridBox(), e = this.pad(), pts: number[] = [], L = (a: number[], c: number[]) => pts.push(...a, ...c), w = ui.view, z = w.k === 'plan' ? w.z : ui.tool ? ui.level : 0;
    if (w.k === '3d' || w.k === 'plan') { for (const a of this.grid.x) L([a.pos, b.y0 - e, z], [a.pos, b.y1 + e, z]); for (const a of this.grid.y) L([b.x0 - e, a.pos, z], [b.x1 + e, a.pos, z]); }
    else { const at = (h: number, v: number) => (w.k === 'x' ? [w.at, h, v] : [h, w.at, v]), ax = w.k === 'x' ? this.grid.y : this.grid.x, h0 = w.k === 'x' ? b.y0 : b.x0, h1 = w.k === 'x' ? b.y1 : b.x1; for (const a of ax) L(at(a.pos, -e), at(a.pos, b.z1 + e)); for (const l of [0, ...this.grid.levels.map((x) => x.z)]) L(at(h0 - e, l), at(h1 + e, l)); }
    if (!pts.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); this.grp.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: this.pal.grid })));
    if(this.showAxisDims){const data:number[]=[];const put=(a:Vec3,b:Vec3)=>data.push(a.x,a.y,a.z,b.x,b.y,b.z);
      for(const d of axisDimensions(this.grid,w,e)){put(d.a,d.b);for(const p of [d.a,d.b])put(sub(p,d.tick),add(p,d.tick));}
      const q=new THREE.BufferGeometry();q.setAttribute('position',new THREE.Float32BufferAttribute(data,3));const ls=new THREE.LineSegments(q,new THREE.LineBasicMaterial({color:0x25828c,depthTest:false}));ls.renderOrder=3;this.grp.add(ls);
    }
  }
  /** שמות הצירים, למיקום מעל הקנבס */
  tags(): { t: string; p: Vec3; lvl?: boolean; dim?:boolean }[] {
    const b = this.gridBox(), e = this.pad() * 1.25, w = this.view, o: { t: string; p: Vec3; lvl?: boolean; dim?:boolean }[] = [];
    if (w.k === '3d' || w.k === 'plan') { const z = w.k === 'plan' ? w.z : 0; for (const a of this.grid.x) o.push({ t: a.label, p: v3(a.pos, b.y0 - e, z) }); for (const a of this.grid.y) o.push({ t: a.label, p: v3(b.x0 - e, a.pos, z) }); }
    else { const at = (h: number, v: number) => (w.k === 'x' ? v3(w.at, h, v) : v3(h, w.at, v)); for (const a of w.k === 'x' ? this.grid.y : this.grid.x) o.push({ t: a.label, p: at(a.pos, -e) }); for (const l of [0, ...this.grid.levels.map((x) => x.z)]) o.push({ t: `${l >= 0 ? '+' : ''}${(l / 1000).toFixed(2)}`, p: at((w.k === 'x' ? b.y1 : b.x1) + e, l), lvl: true }); }
    if(this.showAxisDims)for(const d of axisDimensions(this.grid,w,this.pad()))o.push({t:d.text,p:d.label,dim:true});
    return o;
  }
  private markers(m: Model, ui: Ui) {
    const on = activeChecks(get());
    const loud = { pos: [] as number[], col: [] as number[], size: 11 }, quiet = { pos: [] as number[], col: [] as number[], size: 6.5 };
    for (const j of m.joints.values()) {
      if (ui.family && j.family !== ui.family) continue;
      const s = jointDot(j, on); if (ui.ws !== 'joints' && s !== 'bad') continue;
      const c = new THREE.Color(s === 'warn' ? '#ffffff' : this.pal[s]); /* תקין או טרם נבדק: נקודה קטנה. מה שדורש טיפול בולט */ const q = s === 'bad' || s === 'warn' || ui.family ? loud : quiet; q.pos.push(j.site.p.x, j.site.p.y, j.site.p.z); q.col.push(c.r, c.g, c.b); this.jointPts.push({ id: j.id, p: V(j.site.p) });
    }
    for (const { pos, col, size } of [quiet, loud]) { if (!pos.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.fillStyle = '#26333d'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 23, 0, 7); x.fill();
    const mt = new THREE.PointsMaterial({ size: size * this.ren.getPixelRatio(), sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true, map: new THREE.CanvasTexture(c), alphaTest: 0.3 }); mt.clippingPlanes = this.planes;
    const pts = new THREE.Points(g, mt); pts.renderOrder = size > 8 ? 9 : 8; pts.frustumCulled = false; this.grp.add(pts); }
  }
  /** קו עזר בזמן ציור */
  ghost(pts: Vec3[], color?: string) {
    this.clear(this.temp);
    if (pts.length > 1) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(V)), new THREE.LineBasicMaterial({ color: color ?? this.pal.select, depthTest: false })); l.renderOrder = 10; l.frustumCulled = false; this.temp.add(l); }
    this.draw();
  }

  // ───────── משבצות לסימון חיזוקים ─────────
  private marksG = new THREE.Group(); private tiles: THREE.Mesh[] = []; private markHov = '';
  marks(l: Spot[]) {
    this.clear(this.marksG); this.tiles = []; this.markHov = '';
    for (const s of l) for (const q of s.polys) {
      const g = new THREE.BufferGeometry().setFromPoints(q.map(V)); g.setIndex(q.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
      const color = s.on ? '#f08c17' : s.other ? '#8a5cc8' : s.why ? '#7d8a96' : s.shade ? '#1fa79b' : '#3b82d0', opacity = s.on ? 0.42 : s.why ? 0.1 : 0.2;
      const t = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })); t.userData = { id: s.id, opacity }; t.renderOrder = 6; t.frustumCulled = false; this.tiles.push(t);
      const e = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(q.map(V)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 })); e.renderOrder = 7; e.frustumCulled = false; this.marksG.add(t, e);
    }
    this.draw();
  }
  hoverMark(id: string) { if (id === this.markHov) return; this.markHov = id; for (const t of this.tiles) (t.material as THREE.MeshBasicMaterial).opacity = (t.userData.opacity as number) + (t.userData.id === id ? 0.3 : 0); this.draw(); }
  /** המשבצת הקרובה שמתחת לסמן */
  pickMark(x: number, y: number): string { const h = this.ray(x, y).intersectObjects(this.tiles, false)[0]; return h ? (h.object.userData.id as string) : ''; }

  // ───────── מצלמה ─────────
  private auxCameras=new WeakMap<HTMLCanvasElement,THREE.OrthographicCamera>();
  projections(panes:HTMLCanvasElement[]){
    if(!this.canvas.clientWidth||!this.canvas.clientHeight)return;
    const box=this.bounds(),center=box.getCenter(new THREE.Vector3()),span=box.getSize(new THREE.Vector3());
    const ren=this.ren,vp=ren.getViewport(new THREE.Vector4()),sc=ren.getScissor(new THREE.Vector4()),clip=ren.localClippingEnabled,test=ren.getScissorTest(),prev=this.temp.visible;
    try{
      this.sectionLayer.visible=false;this.temp.visible=false;ren.localClippingEnabled=false;ren.setScissorTest(true);
      for(const pane of panes){
        const w=Math.min(pane.clientWidth,this.canvas.clientWidth),h=Math.min(pane.clientHeight,this.canvas.clientHeight);
        if(w<2||h<2)continue;
        const mode=pane.dataset.projection,top=mode==='top',side=mode==='side',ratio=w/h;
        const half=Math.max(100,(side?span.y:span.x)/ratio,top?span.y:span.z)*.59;
        const far=Math.max(1e5,span.length()*3),cam=new THREE.OrthographicCamera(-half*ratio,half*ratio,half,-half,1,far*2);
        cam.position.copy(center).addScaledVector(new THREE.Vector3(side?-1:0,top||side?0:-1,top?1:0),far);
        cam.up.set(0,top?1:0,top?0:1);cam.lookAt(center)
        const joint=pane.dataset.joint&&this.model?.joints.get(pane.dataset.joint)
        if(joint){
          const c=V(joint.site.p),size=700/Number(pane.dataset.scale||1)
          cam.left=-size*ratio;cam.right=size*ratio;cam.top=size;cam.bottom=-size
          cam.near=200;cam.far=4200;cam.position.copy(c).addScaledVector(new THREE.Vector3(.65,-1,.58).normalize(),2200)
          cam.up.set(0,0,1);cam.lookAt(c);cam.updateProjectionMatrix()
        }
        cam.updateMatrixWorld();
        ren.setViewport(0,0,w,h);ren.setScissor(0,0,w,h);ren.render(this.scene,cam);
        const d=ren.getPixelRatio();pane.width=Math.floor(w*d);pane.height=Math.floor(h*d);
        pane.getContext('2d')?.drawImage(this.canvas,0,this.canvas.height-pane.height,pane.width,pane.height,0,0,pane.width,pane.height);
        this.auxCameras.set(pane,cam);
      }
    }finally{
      ren.setViewport(vp);ren.setScissor(sc);ren.setScissorTest(test);ren.localClippingEnabled=clip;this.sectionLayer.visible=true;this.temp.visible=prev;this.now();
    }
  }
  pickProjection(pane:HTMLCanvasElement,x:number,y:number){
    const cam=this.auxCameras.get(pane);if(!cam||!this.steel)return null;
    const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),hit=new THREE.Vector3();
    const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),pos=this.steel.geometry.getAttribute('position').array;
    // Hit the exact ray before allowing a two-pixel tolerance for thin profiles.
    for(const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]] as const){
      ray.setFromCamera(ndc.set((x+dx/pane.clientWidth)*2-1,1-(y+dy/pane.clientHeight)*2),cam);
      let id:string|null=null,best=Infinity;
      for(const r of this.ranges){
        if(!r.m.role||!ray.ray.intersectBox(r.box,hit))continue;
        for(let i=3*r.start;i<3*(r.start+r.count);i+=9){
          a.fromArray(pos,i);b.fromArray(pos,i+3);c.fromArray(pos,i+6);
          if(ray.ray.intersectTriangle(a,b,c,false,hit)){
            const d=ray.ray.origin.distanceToSquared(hit);
            if(d<best){best=d;id=r.m.id}
          }
        }
      }
      if(id)return id;
    }
    return null;
  }
  private bounds(ids?: Set<string>): THREE.Box3 {
    const b = new THREE.Box3(); for (const r of this.ranges) if (!ids || ids.has(r.m.id)) b.union(r.box);
    if (b.isEmpty()) { const g = this.gridBox(); b.set(new THREE.Vector3(g.x0, g.y0, 0), new THREE.Vector3(g.x1, g.y1, g.z1)); } return b;
  }
  setView(v: ViewKind, fit = true) {
    this.view = v; this.planes.length = 0; this.ren.localClippingEnabled = v.k !== '3d';
    const P = (n: number[], c: number) => this.planes.push(new THREE.Plane(new THREE.Vector3(...(n as [number, number, number])), c));
    if (v.k === 'plan') { P([0, 0, 1], -(v.z - 900)); P([0, 0, -1], v.z + 700); } else if (v.k === 'x') { P([1, 0, 0], -(v.at - 450)); P([-1, 0, 0], v.at + 450); } else if (v.k === 'y') { P([0, 1, 0], -(v.at - 450)); P([0, -1, 0], v.at + 450); }
    this.cam = v.k === '3d' ? this.persp : this.ortho; this.ctl.object = this.cam; this.ctl.enableRotate = v.k === '3d';
    this.ctl.mouseButtons.LEFT = v.k === '3d' ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN; this.ctl.touches.ONE = v.k === '3d' ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
    this.setSection(this.activeCut);if (fit) this.fit();
  }
  pose(): Pose { const o = this.ortho; return { view: this.view, pos: this.cam.position.toArray(), target: this.ctl.target.toArray(), up: this.cam.up.toArray(), zoom: this.cam.zoom, box: [o.top, o.bottom, o.left, o.right] }; }
  /** מחזיר מבט ומצלמה בדיוק כפי שהיו */
  setPose(q: Pose) {
    this.setView(q.view, false); this.ctl.target.fromArray(q.target); this.cam.position.fromArray(q.pos); this.cam.up.fromArray(q.up); this.cam.zoom = q.zoom;
    if (this.cam === this.ortho) { const r = this.persp.aspect || 1.6, [top, bottom] = q.box as [number, number]; Object.assign(this.ortho, { top, bottom, left: -top * r, right: top * r, near: 0, far: 4e5 }); }
    this.cam.lookAt(this.ctl.target); this.cam.updateProjectionMatrix(); this.ctl.update(); this.draw();
  }
  fit(ids?: Set<string>, dir?: THREE.Vector3) {
    const b = this.bounds(ids);
    // בתוכנית ובחתך רואים תמיד את כל הצירים
    if (this.view.k !== '3d' && !ids) { const g = this.gridBox(), n = this.grid.x.length + this.grid.y.length; if (n) { b.expandByPoint(new THREE.Vector3(g.x0, g.y0, 0)); b.expandByPoint(new THREE.Vector3(g.x1, g.y1, this.grid.levels.length ? g.z1 : 0)); } }
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), v = this.view, r = this.persp.aspect || 1.6;
    if (v.k === '3d') {
      const d = (dir ?? this.persp.position.clone().sub(this.ctl.target)).normalize(); if (!Number.isFinite(d.x) || d.lengthSq() < 0.5) d.set(-0.55, -0.9, 0.5).normalize();
      // המרחק הקטן ביותר שבו כל פינות התיבה בתוך המסך
      const up = new THREE.Vector3(0, 0, 1), rt = up.clone().cross(d); if (rt.lengthSq() < 1e-4) rt.set(1, 0, 0); rt.normalize(); const u = d.clone().cross(rt), tv = Math.tan((this.persp.fov * Math.PI) / 360) * 0.86; let D = 300;
      const need = (q: THREE.Vector3) => { const z = q.sub(c).dot(d); D = Math.max(D, z + Math.abs(q.dot(u)) / tv, z + Math.abs(q.dot(rt)) / (tv * r)); };
      for (let i = 0; i < 8; i++) need(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
      // גם שרשראות המידות שלפני המבנה נכנסות למסך
      const st = get().ui; if (!ids && st.ws === 'model' && st.show.grid && st.show.axisDims !== false && this.grid.x.length + this.grid.y.length > 1) { const g = this.gridBox(), e = this.pad() * 2; for (const [x, y] of [[g.x0 - e, g.y0], [g.x0 - e, g.y1], [g.x0, g.y0 - e], [g.x1, g.y0 - e]] as const) need(new THREE.Vector3(x, y, 0)); }
      this.ctl.target.copy(c); this.persp.position.copy(c).addScaledVector(d, D);
    } else {
      const pl = v.k === 'plan', w = v.k === 'x' ? s.y : s.x, h = pl ? s.y : s.z, k = Math.max(h / 2, w / 2 / r) * 1.22 + this.pad() * 1.3; Object.assign(this.ortho, { top: k, bottom: -k, left: -k * r, right: k * r, zoom: 1 });
      const t = pl ? new THREE.Vector3(c.x, c.y, v.z) : v.k === 'x' ? new THREE.Vector3(v.at, c.y, c.z) : new THREE.Vector3(c.x, v.at, c.z), e = 2e5; this.ctl.target.copy(t); this.ortho.up.set(0, pl ? 1 : 0, pl ? 0 : 1); this.ortho.position.copy(t).add(pl ? new THREE.Vector3(0, 0, e) : v.k === 'x' ? new THREE.Vector3(e, 0, 0) : new THREE.Vector3(0, -e, 0)); this.ortho.near = 0; this.ortho.far = 2 * e; this.ortho.lookAt(t); this.ortho.updateProjectionMatrix();
    }
    this.ctl.update(); this.draw();
  }
  look(k: 'iso' | 'front' | 'side' | 'top') { this.view = { k: '3d' }; this.setView({ k: '3d' }, false); this.fit(undefined, { iso: new THREE.Vector3(-0.55, -0.9, 0.5), front: new THREE.Vector3(0, -1, 0.02), side: new THREE.Vector3(1, 0, 0.02), top: new THREE.Vector3(0, -0.001, 1) }[k]); }
  focusJoint(id: string, view: JointView = 'iso') {
    const j = this.model?.joints.get(id); if (!j) return; this.setView({ k: '3d' }, false);
    const c = this.model!.connById.get(id), b = new THREE.Box3().expandByPoint(V(j.site.p)); for (const r of this.ranges) if (c?.parts.includes(r.m.id)) b.union(r.box);
    const R = Math.max(230, b.getSize(new THREE.Vector3()).length() / 2), t = b.getCenter(new THREE.Vector3());
    this.ctl.target.copy(t); this.persp.position.copy(t).addScaledVector(V(view === 'iso' ? pictureDir(j) : jointDir(j, view)), R * 4.4); this.ctl.update(); this.draw();
  }
  px(p: Vec3): { x: number; y: number; z: number } { const q = V(p).project(this.cam), r = this.canvas; return { x: ((q.x + 1) / 2) * r.clientWidth, y: ((1 - q.y) / 2) * r.clientHeight, z: q.z }; }

  // ───────── בחירה והצמדה ─────────
  private ray(x: number, y: number) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2), this.cam); return r; }
  pick(x: number, y: number, surf = false): Pick | null {
    let best: string | null = null, bd = 13;
    for (const j of this.jointPts) { if (!this.visible(j.p)) continue; const q = this.px(j.p), d = Math.hypot(q.x - x, q.y - y); if (q.z < 1 && d < bd) { bd = d; best = j.id; } }
    if (best) return { kind: 'joint', id: best };
    const rc = this.ray(x, y);
    if (surf) { const h = rc.intersectObjects(this.surfaces, false).find((q) => this.visible(q.point)); return h ? { kind: 'surface', id: h.object.userData.id as string } : null; }
    if (!this.steel) return null;
    const pos = this.steel.geometry.getAttribute('position').array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3(); let id: string | null = null, D = Infinity;
    for (const r of this.ranges) {
      if ((this.ghosted && r.m.role) || !rc.ray.intersectBox(r.box, hit)) continue;
      for (let i = r.start * 3; i < (r.start + r.count) * 3; i += 9) { a.fromArray(pos, i); b.fromArray(pos, i + 3); c.fromArray(pos, i + 6); if (rc.ray.intersectTriangle(a, b, c, false, hit)) { const d = hit.distanceTo(rc.ray.origin); if (d < D && this.visible(hit)) { D = d; id = r.m.id; } } }
    }
    return id ? { kind: 'member', id } : null;
  }
  /** החלק והנקודה שמתחת לסמן, וכיוון המבט */
  hitAt(x: number, y: number): { id: string; p: Vec3; dir: Vec3 } | null {
    if (!this.steel) return null; const rc = this.ray(x, y), pos = this.steel.geometry.getAttribute('position').array, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), h = new THREE.Vector3(); let id = '', D = Infinity, p: Vec3 | null = null;
    for (const r of this.ranges) { if (!rc.ray.intersectBox(r.box, h)) continue; for (let i = r.start * 3; i < (r.start + r.count) * 3; i += 9) { a.fromArray(pos, i); b.fromArray(pos, i + 3); c.fromArray(pos, i + 6); if (rc.ray.intersectTriangle(a, b, c, false, h)) { const d = h.distanceTo(rc.ray.origin); if (d < D && this.visible(h)) { D = d; id = r.m.id; p = v3(h.x, h.y, h.z); } } } }
    const d = rc.ray.direction; return p ? { id, p, dir: v3(d.x, d.y, d.z) } : null;
  }
  /** הנקודה במישור שמתחת לסמן */
  onPlane(x: number, y: number, o: Vec3, n: Vec3): Vec3 | null { const r = this.ray(x, y).ray, k = dot(r.direction, n); if (Math.abs(k) < 0.02) return null; const t = dot(sub(o, r.origin), n) / k; return t > 0 ? add(r.origin, scale(r.direction, t)) : null; }
  private visible(p: THREE.Vector3) { return this.planes.every((q) => q.distanceToPoint(p) > -1); }
  /** כל האלמנטים שבתוך מלבן על המסך */
  inBox(x0: number, y0: number, x1: number, y1: number): string[] { return this.ranges.filter((r) => { if (!r.m.role) return false; const q = this.px(scale(add(r.m.start, r.m.end), 0.5)); return q.z < 1 && q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1 && this.visible(V(scale(add(r.m.start, r.m.end), 0.5))); }).map((r) => r.m.id); }
  /** הצמדה: קצה, אמצע, מפגש צירים, על אלמנט, ואחר כך מישור העבודה */
  snap(x: number, y: number, from?: Vec3, lock = false): Snap | null {
    let best: Snap | null = null, bd = 14; const w = this.view, z = w.k === 'plan' ? w.z : this.level;
    const at = (p: Vec3, name: string, pen = 0) => { if (!this.visible(V(p))) return; const q = this.px(p); if (q.z > 1) return; const d = Math.hypot(q.x - x, q.y - y) + pen; if (d < bd) { bd = d; best = { p, name }; } };
    const el = this.model?.elems ?? [];
    if(this.model)for(const j of this.model.joints.values())at(j.site.p,'צומת',2)
    if(from)for(const e of el){
      const u=norm(sub(e.b,e.a)),s=dot(sub(from,e.a),u)
      if(s>0&&s<dist(e.a,e.b))at(add(e.a,scale(u,s)),'ניצב',1)
    }
    for (const e of el) { at(e.a, 'קצה'); at(e.b, 'קצה'); at(scale(add(e.a, e.b), 0.5), 'אמצע', 3); }
    if (w.k === '3d' || w.k === 'plan') for (const gx of this.grid.x) for (const gy of this.grid.y) at(v3(gx.pos, gy.pos, z), 'מפגש צירים', 1);
    else { const l = [0, ...this.grid.levels.map((q) => q.z)]; for (const a of w.k === 'x' ? this.grid.y : this.grid.x) for (const q of l) at(w.k === 'x' ? v3(w.at, a.pos, q) : v3(a.pos, w.at, q), 'ציר ומפלס', 1); }
    if (!best) {
      bd = 9; const rc = this.ray(x, y).ray, o: Vec3 = rc.origin, d: Vec3 = rc.direction;
      for (const e of el) {
        const ex = norm(sub(e.b, e.a)), L = dist(e.a, e.b), w0 = sub(e.a, o), bb = dot(ex, d), den = 1 - bb * bb; if (den < 1e-4) continue;
        let s = (bb * dot(w0, d) - dot(w0, ex)) / den; if (s < 0 || s > L) continue; s = Math.round(s / 50) * 50; at(add(e.a, scale(ex, s)), `על האלמנט, ${(s / 1000).toFixed(2)} מ' מהקצה`);
      }
    }
    if (!best) {
      const n = w.k === 'x' ? new THREE.Vector3(1, 0, 0) : w.k === 'y' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1), c = w.k === 'x' || w.k === 'y' ? w.at : z, h = this.ray(x, y).ray.intersectPlane(new THREE.Plane(n, -c), new THREE.Vector3()); if (!h || h.length() > 5e5) return null;
      const r = (q: number) => Math.round(q / 100) * 100, p = v3(r(h.x), r(h.y), r(h.z)); if (w.k === 'x') p.x = c; else if (w.k === 'y') p.y = c; else p.z = c; best = { p, name: 'חופשי, צעד 10 ס"מ' };
    }
    if (from && lock) {
      // נעילה לציר הקרוב ביותר על המסך
      const s = this.px(from); let k: 'x' | 'y' | 'z' = 'x', m = Infinity;
      for (const a of ['x', 'y', 'z'] as const) { const q = this.px({ ...from, [a]: from[a] + 1000 }), dx = q.x - s.x, dy = q.y - s.y, l = Math.hypot(dx, dy); if (l < 1e-3) continue; const e = Math.abs((x - s.x) * dy - (y - s.y) * dx) / l; if (e < m) { m = e; k = a; } }
      const b = (best as Snap).p; let val = b[k]; if (k === 'z' && w.k === '3d') { const q = this.px({ ...from, z: from.z + 1000 }), l2 = (q.x - s.x) ** 2 + (q.y - s.y) ** 2; val = from.z + Math.round((((x - s.x) * (q.x - s.x) + (y - s.y) * (q.y - s.y)) / l2) * 10) * 100; }
      best = { p: { ...from, [k]: val }, name: `נעול לציר ${k.toUpperCase()}` };
    }
    return best;
  }
}
