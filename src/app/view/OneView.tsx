import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {memberSolid} from '../../geometry/solid';
import {shopPart} from '../../fab/shop16';
import type {DerivedModel} from '../../model/types';
import type {traceAssembly} from '../../fab/one';
import type {Vec3} from '../../core/vec';
const v=(p:Vec3)=>new T.Vector3(p.x,p.y,p.z);
type Pack=ReturnType<typeof traceAssembly>;
export function OneView({model,pack,active,pick}:{model:DerivedModel;pack:Pack;active:string;pick:(id:string)=>void}){
 const [hardware,setHardware]=useState(true),[pins,setPins]=useState(false);
 const focus=useRef<(id:string,end:number)=>void>()
 const ref=useRef<HTMLDivElement>(null),update=useRef<(id:string,x:number,solo:boolean,weld:boolean)=>void>(),home=useRef<(angle?:number)=>void>(),layers=useRef<(on:boolean,holes:boolean)=>void>();
 const [x,setX]=useState(0),[solo,isolate]=useState(false),[weld,seams]=useState(true),[bad,error]=useState(false);
 useEffect(()=>{
  const el=ref.current!,scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,1e7);
  let r:T.WebGLRenderer;
  try{r=new T.WebGLRenderer({antialias:true,alpha:true})}catch{error(true);return}
  el.appendChild(r.domElement);r.setPixelRatio(Math.min(2,devicePixelRatio));cam.up.set(0,0,1);
  const c=new OrbitControls(cam,r.domElement),draw=()=>r.render(scene,cam);
  const parts=new Map<string,T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>>(),centers=new Map<string,T.Vector3>();
  const aux=new T.Group(),fasteners=new T.Group(),dots=new T.Group();scene.add(aux,fasteners,dots);
  let isolated=false,spread=0,showHardware=true,showPins=false
  const refresh=()=>{
   fasteners.visible=showHardware&&!isolated&&!spread
   dots.visible=showPins
   dots.children.forEach(d=>{const part=parts.get(d.name)!;d.visible=part.visible;d.position.copy(part.position)})
  }
  layers.current=(on,holes)=>{showHardware=on;showPins=holes;refresh();draw()}
  const sun=new T.DirectionalLight(0xffffff,2.1);sun.position.set(6,-4,8);scene.add(sun,new T.HemisphereLight(0xffffff,0x829bb2,1.8));
  let size=1,center=new T.Vector3();
  try{
   for(const p of pack.parts){
    const data=shopPart(model,p),s=data.solid
    const markers=new T.Group();markers.name=p.id;dots.add(markers)
    for(const h of data.bores){
     const ring=new T.Mesh(new T.TorusGeometry(h.d*.6,Math.max(.8,h.d*.065),6,40),new T.MeshBasicMaterial({color:0xe77519,depthTest:false,transparent:true,opacity:.9}))
     ring.position.copy(v(h.at));ring.renderOrder=4;ring.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),v(h.axis));markers.add(ring)
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(s.tris,3));g.computeVertexNormals();g.computeBoundingBox();
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.65,metalness:.18}));
    mesh.name=p.id;parts.set(p.id,mesh);centers.set(p.id,g.boundingBox!.getCenter(new T.Vector3()));
    const eg=new T.BufferGeometry();eg.setAttribute('position',new T.Float32BufferAttribute(s.edges,3));
    mesh.add(new T.LineSegments(eg,new T.LineBasicMaterial({color:0x233d50,transparent:true,opacity:.67})));scene.add(mesh);
   }
   const bounds=new T.Box3().setFromObject(scene);size=Math.max(1,bounds.getSize(new T.Vector3()).length());center=bounds.getCenter(new T.Vector3());
   const ids=new Set(pack.bolts.flatMap(b=>['H','N','S','M'].map(k=>b.id+'.'+k)))
   for(const q of model.members){
    if(!ids.has(q.id)||!['bolt','anchor'].includes(q.kind)||pack.parts.some(t=>t.memberId===q.id))continue
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(memberSolid(q).tris,3));g.computeVertexNormals()
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:q.kind==='anchor'?0x596977:0x46556a,metalness:.35,roughness:.48,side:T.DoubleSide}))
    fasteners.add(mesh)
   }
   for(const w of pack.welds){
    const a=v(w.from),b=v(w.to),dir=b.clone().sub(a);if(!dir.length())continue;
    const tube=new T.Mesh(new T.CylinderGeometry(Math.max(2,w.a*.6),Math.max(2,w.a*.6),dir.length(),10),new T.MeshBasicMaterial({color:w.location==='shop'?0xe78727:0x8654c5}));
    tube.position.copy(a).lerp(b,.5);tube.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());aux.add(tube);
   }
  }catch{error(true)}
  const resize=()=>{const W=el.clientWidth||1,H=el.clientHeight||1,d=size*.61/Math.min(W,H);cam.left=-W*d;cam.right=W*d;cam.top=H*d;cam.bottom=-H*d;cam.updateProjectionMatrix();r.setSize(W,H);draw()};
  let angle=0;const fit=(next=angle)=>{const box=new T.Box3();for(const obj of parts.values())if(obj.visible)box.expandByObject(obj);if(!box.isEmpty()){center=box.getCenter(new T.Vector3());size=Math.max(1,box.getSize(new T.Vector3()).length())}
   angle=next;const wide=box.getSize(new T.Vector3());const direction=[wide.y>wide.x?new T.Vector3(2,-.88,.92):new T.Vector3(.88,-2,.92),new T.Vector3(0,-2,0),new T.Vector3(0,0,2),new T.Vector3(2,0,0)][angle]
   cam.up.set(0,angle===2?1:0,angle===2?0:1)
   cam.position.copy(center).add(direction.multiplyScalar(size));cam.zoom=1;c.target.copy(center);c.update();resize();
   cam.updateMatrixWorld();const screen=new T.Box3();
   for(const mesh of parts.values())if(mesh.visible)screen.union(mesh.geometry.boundingBox!.clone().translate(mesh.position).applyMatrix4(cam.matrixWorldInverse));
   const span2=screen.getSize(new T.Vector3());
   cam.zoom=Math.min(2*cam.right/Math.max(1,span2.x),2*cam.top/Math.max(1,span2.y))*.88;
   cam.updateProjectionMatrix();draw()};
  home.current=fit;
  focus.current=(id,end)=>{
   const target=parts.get(id),part=pack.parts.find(t=>t.id===id)
   if(!target||!part)return
   const member=model.byId.get(part.memberId)!
   const pt=end?v(end===1?member.start:member.end):centers.get(id)!.clone()
   pt.add(target.position)
   const bound=target.geometry.boundingBox!.getSize(new T.Vector3()).length()
   const dist=Math.max(size,1000)
   const dir=cam.position.clone().sub(c.target).normalize()
   cam.position.copy(pt).addScaledVector(dir,dist*2)
   c.target.copy(pt);cam.zoom=2*Math.min(cam.right,cam.top)/(end?Math.max(850,Math.min(1700,bound/7)):Math.max(360,bound*1.65))
   cam.updateProjectionMatrix();c.update();draw()
  };
  const span=size;
  update.current=(id,f,only,show)=>{
   aux.visible=!only&&!f&&show;isolated=only;spread=f;
   let i=0;
   for(const [k,obj] of parts){
    const main=k===pack.assembly.main;
    obj.material.color.setHex(k===id?0x338d98:main?0x889cac:0xbac8d4);
    obj.visible=!only||k===id;
    const direction=centers.get(k)!.clone().sub(centers.get(pack.assembly.main)!);
    if(direction.length()<1)direction.set(1,0,0);
    obj.position.copy(direction.normalize()).multiplyScalar(main||only?0:span*f*.002).add(new T.Vector3(main||only?0:span*f*.0006*(++i%3-1),0,0));
   }
   refresh();draw();
  };
  const ray=new T.Raycaster();let down=[0,0];
  const start=(e:PointerEvent)=>{down=[e.clientX,e.clientY]};
  const end=(e:PointerEvent)=>{if(Math.hypot(e.clientX-down[0],e.clientY-down[1])>4)return;
   const b=el.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2),cam);
   const hit=ray.intersectObjects([...parts.values()].filter(o=>o.visible),false)[0];if(hit)pick(hit.object.name)};
  el.addEventListener('pointerdown',start);el.addEventListener('pointerup',end);
  c.addEventListener('change',draw);const ro=new ResizeObserver(()=>fit());ro.observe(el);fit();
  return ()=>{ro.disconnect();el.removeEventListener('pointerdown',start);el.removeEventListener('pointerup',end);c.dispose();scene.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.LineSegments){o.geometry.dispose();o.material.dispose()}});r.dispose();r.domElement.remove()};
 },[model,pack,pick]);
 useEffect(()=>{update.current?.(active,x,solo,weld)},[active,x,solo,weld,pack]);
 useEffect(()=>{layers.current?.(hardware,pins)},[hardware,pins,pack])
 useEffect(()=>{home.current?.()},[solo,solo?active:'',pack,x===0]);
 return <div className="oneStage"><div className="oneCanvas" ref={ref}/>{bad&&<strong>התצוגה אינה זמינה. יש לעיין בגיליון.</strong>}
 <div className="orient16"><button onClick={()=>focus.current?.(active,0)}>תקריב</button>{active===pack.assembly.main&&<><button onClick={()=>focus.current?.(active,1)}>קצה א</button><button onClick={()=>focus.current?.(active,2)}>קצה ב</button></>}{['איזומטרי','חזית','על','צד'].map((name,k)=><button key={k} onClick={()=>home.current?.(k)}>{name}</button>)}</div>
 <div className="oneTools"><button onClick={()=>home.current?.()}>מרכוז</button><button aria-pressed={solo} onClick={()=>isolate(!solo)}>{solo?'כל המכלול':'בידוד חלק'}</button>
 <button disabled={solo||x>0} aria-pressed={weld} onClick={()=>seams(!weld)}>תפרים</button>
 <button disabled={solo||x>0||!pack.bolts.length} aria-pressed={hardware} onClick={()=>setHardware(!hardware)}>ברגים</button>
 <button aria-pressed={pins} onClick={()=>setPins(!pins)}>סימון קדחים</button>
 <label>פירוק <input type="range" min="0" max="100" value={x} disabled={solo||pack.parts.length===1} onChange={e=>setX(+e.target.value)}/></label></div>
 <small>{solo?'חלק בודד':x?'הפרדה להמחשה בלבד':weld?'תפרים סכמטיים • כתום מפעל · סגול שטח':'מכלול'}{pins?" · טבעות כתומות מסמנות קדחים גם מאחור":""}</small></div>
}
