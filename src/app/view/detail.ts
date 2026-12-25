import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { cutout } from '../../connect/arrange';
import { derive } from '../../connect/engine';
import { partRows } from '../../connect/parts';
import type { Vec3 } from '../../core/vec';
import { memberSolid } from '../../geometry/solid';
import type { ConnChoice, Project } from '../../model/types';
import { pictureDir } from './angle';

/*
 * תמונה של פרט, מהגופים שהתוכנה בנתה. אין ציורים שמורים: פרט חדש או ערוך מקבל תמונה משלו.
 */
export interface Shot { url: string; /** מקום כל חלק בתמונה, 0 עד 1, לפי מספר השורה ברשימת החלקים */ pins: Record<number, [number, number]>; error: string | null }
const V = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z), COLD = new Set(['purlin', 'girt', 'fly', 'hang']);
let ren: THREE.WebGLRenderer | null = null, env: THREE.Texture | null = null, dead = false;
function renderer(): THREE.WebGLRenderer | null {
  if (ren || dead) return ren;
  try { ren = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { dead = true; return null; }
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.toneMapping = THREE.ACESFilmicToneMapping; ren.toneMappingExposure = 1.15; ren.setClearColor(0, 0);
  env = new THREE.PMREMGenerator(ren).fromScene(new RoomEnvironment(), 0.04).texture; return ren;
}
const cache = new Map<string, Shot | null>();
/** מפתח התמונה: הצומת, האלמנטים שלו והפרט */
export const shotKey = (local: Project, id: string, choice: ConnChoice | null) => JSON.stringify([id, local.elements.map((e) => [e.id, e.profile, e.a, e.b, e.roll, e.up]), choice, local.settings.steel, local.settings.boltGrade]);
export const cached = (k: string) => cache.get(k);

export function shoot(local: Project, id: string, choice: ConnChoice | null, w = 640, h = 480, k = shotKey(local, id, choice)): Shot | null {
  const old = cache.get(k); if (old !== undefined) return old; if (cache.size > 400) cache.clear();
  let out: Shot | null = null; try { out = draw(local, id, choice, w, h); } catch { out = null; } cache.set(k, out); return out;
}
function draw(local: Project, id: string, choice: ConnChoice | null, w: number, h: number): Shot | null {
  const R = renderer(), c = cutout(local, id, choice); if (!R || !c) return null;
  const m = derive(c.p, true), j = m.joints.get(id); if (!j) return null;
  const S = new THREE.Scene(), focus = new THREE.Box3(), junk: { dispose(): void }[] = []; S.environment = env; S.environmentIntensity = 0.6;
  const mats = new Map<string, THREE.MeshStandardMaterial>(), mat = (color: string, metal: number, rough: number) => { let q = mats.get(color); if (!q) { q = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, flatShading: true, side: THREE.DoubleSide }); mats.set(color, q); junk.push(q); } return q; };
  const open = j.site.sec2 && j.site.family === 'seat' ? j.site.sec2.id : '';
  for (const b of m.members) {
    // בפטות שנפגשות מציגים רק אחת, אחרת התושבת מוסתרת ביניהן
    if ((b.connId && b.connId !== id) || b.id === open) continue; const own = b.connId === id, bolt = b.kind === 'bolt' || b.kind === 'anchor', g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(memberSolid(b).tris), 3)); g.computeVertexNormals(); junk.push(g);
    const k = new THREE.Mesh(g, bolt ? mat('#c4ccd1', 0.8, 0.3) : own ? mat('#d9743c', 0.2, 0.5) : COLD.has(b.role ?? '') ? mat('#93a7b5', 0.3, 0.5) : mat('#4f7391', 0.22, 0.5)); k.castShadow = k.receiveShadow = true; S.add(k); if (own) { g.computeBoundingBox(); focus.union(g.boundingBox!); }
  }
  for (const q of j.b?.welds ?? []) { const a = V(q.from), b = V(q.to), l = a.distanceTo(b); if (l < 5) continue; const g = new THREE.CylinderGeometry(q.a * 1.1, q.a * 1.1, l, 8), k = new THREE.Mesh(g, mat('#f1d9a0', 0.2, 0.6)); junk.push(g); k.position.copy(a).add(b).multiplyScalar(0.5); k.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize()); S.add(k); if (focus.isEmpty()) focus.expandByPoint(k.position); }
  const at = focus.isEmpty() ? V(j.site.p) : focus.getCenter(new THREE.Vector3()), size = focus.isEmpty() ? 0 : focus.getSize(new THREE.Vector3()).length() / 2, rad = Math.max(170, size), d = V(pictureDir(j)), C = new THREE.PerspectiveCamera(26, w / h, 20, 60000);
  C.up.set(0, 0, 1); C.position.copy(at).addScaledVector(d, (rad * (size > 420 ? 1.25 : 1.5)) / Math.tan((13 * Math.PI) / 180)); C.lookAt(at); C.updateMatrixWorld();
  const rt = new THREE.Vector3().crossVectors(d, C.up).normalize(), sun = new THREE.DirectionalLight('#fff1dd', 3), rim = new THREE.DirectionalLight('#c9d6e6', 1);
  sun.position.copy(at).addScaledVector(d, rad * 3).addScaledVector(rt, rad * 2.5).add(new THREE.Vector3(0, 0, rad * 4)); sun.target.position.copy(at); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -rad * 3, right: rad * 3, top: rad * 3, bottom: -rad * 3, near: 1, far: rad * 14 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1;
  rim.position.copy(at).addScaledVector(d, -rad * 2).add(new THREE.Vector3(0, 0, rad)); rim.target.position.copy(at); S.add(sun, sun.target, rim, rim.target);
  R.setPixelRatio(1); R.setSize(w, h, false); R.render(S, C);
  const pins: Shot['pins'] = {}; for (const r of partRows(j)) if (r.at) { const q = V(r.at).project(C); pins[r.n] = [(q.x + 1) / 2, (1 - q.y) / 2]; }
  spread(pins);
  const url = R.domElement.toDataURL('image/webp', 0.9); sun.shadow.map?.dispose(); junk.forEach((q) => q.dispose()); return { url, pins, error: j.error ?? j.problems[0] ?? null };
}
/** סימונים שנופלים זה על זה מתרחקים, כדי שכל מספר ייקרא */
function spread(p: Shot['pins']) {
  const l = Object.values(p), need = 0.085;
  for (let k = 0; k < 40; k++) for (let i = 0; i < l.length; i++) for (let n = i + 1; n < l.length; n++) { const a = l[i]!, b = l[n]!, dx = b[0] - a[0], dy = (b[1] - a[1]) * 0.75, d = Math.hypot(dx, dy); if (d >= need) continue; const u = d > 1e-4 ? [dx / d, dy / d] : [1, 0], m = (need - d) / 2 + 1e-4; a[0] -= u[0]! * m; b[0] += u[0]! * m; a[1] -= (u[1]! * m) / 0.75; b[1] += (u[1]! * m) / 0.75; }
}
