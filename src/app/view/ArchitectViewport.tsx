import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import type {Model,JointState} from '../../connect/engine';
import {memberSolid} from '../../geometry/solid';
import {jointDir,type JointView} from './angle';
import type {Vec3} from '../../core/vec';
import type {ResolvedCoreCut} from '../../model/types';
import type {SurfaceHit} from '../architect-placement';
const as3=(q:Vec3)=>new THREE.Vector3(q.x,q.y,q.z);
type ViewState={setView:(q:JointView)=>void;select:(s:string)=>void;setXray:(on:boolean)=>void};
export function ArchitectViewport({model,j,selected,onPick,isolate,focus,compact=false}:{compact?:boolean;focus?:ResolvedCoreCut;isolate?:string;model:Model;j:JointState;selected:string;onPick:(id:string,hit?:SurfaceHit)=>void}){
 const root=useRef<HTMLDivElement>(null),api=useRef<ViewState>(),callback=useRef(onPick);callback.current=onPick;
 const [xray,setXray]=useState(false),[error,setError]=useState(''),[view,setView]=useState<JointView>('iso');
 useEffect(()=>{
  const el=root.current;if(!el)return;let renderer:THREE.WebGLRenderer;
  setError('');
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});}catch{setError('WebGL אינו זמין במחשב הזה');return}
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.setClearColor('#eaf0f5');renderer.outputColorSpace=THREE.SRGBColorSpace;el.appendChild(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,0.5,1000000);camera.up.set(0,0,1);
  const sun=new THREE.DirectionalLight('#fff3dd',2.2);sun.position.set(1,-2,3);scene.add(sun,new THREE.HemisphereLight('#ecf7ff','#8796a2',2.3));
  const ctr=as3(j.site.p),size=new THREE.Box3(),pickables:THREE.Mesh[]=[],mats:THREE.MeshStandardMaterial[]=[],resources:{dispose:()=>void}[]=[];
  const participants=new Set([j.site.sec.id,j.site.main?.id,j.site.sec2?.id,j.site.mate?.id]);
  const show=model.members.filter(q=>isolate?q.id===isolate:q.connId===j.id||participants.has(q.id));
  const add=(id:string,g:THREE.BufferGeometry,color:string,own:boolean)=>{
   g.computeVertexNormals();g.computeBoundingBox();resources.push(g);
   const material=new THREE.MeshStandardMaterial({color,metalness:.15,roughness:.56,flatShading:true,side:THREE.DoubleSide});mats.push(material);resources.push(material);
   const mesh=new THREE.Mesh(g,material);mesh.userData={id,color,own};scene.add(mesh);pickables.push(mesh);if(own&&g.boundingBox)size.union(g.boundingBox);
   const edges=new THREE.EdgesGeometry(g,20),lineMat=new THREE.LineBasicMaterial({color:'#485a70',transparent:true,opacity:.26}),line=new THREE.LineSegments(edges,lineMat);resources.push(edges,lineMat);mesh.add(line);
  };
  try{for(const b of show){const solid=memberSolid(b);if(!solid.tris.length)continue;const g=new THREE.BufferGeometry();const arr=new Float32Array(solid.tris.length);for(let i=0;i<arr.length;i+=3){arr[i]=solid.tris[i]!-ctr.x;arr[i+1]=solid.tris[i+1]!-ctr.y;arr[i+2]=solid.tris[i+2]!-ctr.z;}g.setAttribute('position',new THREE.BufferAttribute(arr,3));add(b.id,g,b.kind==='bolt'||b.kind==='anchor'?'#6c7c91':b.connId===j.id?'#176caa':'#9aabb9',b.connId===j.id);}
   for(const w of isolate?[]:j.b?.welds??[]){const a=as3(w.from).sub(ctr),b=as3(w.to).sub(ctr),len=a.distanceTo(b);if(len<=.01)continue;const g=new THREE.CylinderGeometry(Math.max(1,w.a),Math.max(1,w.a),len,8);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).normalize()));g.translate(...a.add(b).multiplyScalar(.5).toArray());add(w.id,g,'#b78b42',true);}
  }catch(e){setError('שגיאת תצוגה: '+(e as Error).message)}
  const focusBox=new THREE.Box3();
  if(focus){for(const [x,y] of focus.contour)for(const z of [-focus.depth/2,focus.depth/2])focusBox.expandByPoint(as3(focus.origin).sub(ctr).addScaledVector(as3(focus.x),x).addScaledVector(as3(focus.y),y).addScaledVector(as3(focus.n),z))}
  const center=!focusBox.isEmpty()?focusBox.getCenter(new THREE.Vector3()):size.isEmpty()?new THREE.Vector3():size.getCenter(new THREE.Vector3()),radius=!focusBox.isEmpty()?Math.max(100,focusBox.getSize(new THREE.Vector3()).length()*.53):Math.max(180,size.isEmpty()?250:size.getSize(new THREE.Vector3()).length()*.57);
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(center);controls.minDistance=radius*.22;controls.maxDistance=radius*20;controls.enableDamping=false;
  const draw=()=>renderer.render(scene,camera);
  const set=(v:JointView)=>{const d=as3(jointDir(j,v));camera.position.copy(center).addScaledVector(d,radius/Math.tan(18*Math.PI/180)*1.15/(compact?Math.min(1,Math.max(.45,camera.aspect)):1));controls.target.copy(center);controls.update();draw()};
  const select=(id:string)=>{for(const q of pickables){const m=q.material as THREE.MeshStandardMaterial;const yes=!isolate&&(q.userData.id===id||q.userData.id.startsWith(id+'.')||q.userData.id.startsWith(id+"'"));m.color.set(yes?'#e18b27':q.userData.color);m.emissive.set(yes?'#3d2300':'#000000');}draw()};
  const xr=(on:boolean)=>{for(const q of pickables){const m=q.material as THREE.MeshStandardMaterial;m.transparent=on&&!q.userData.own;m.opacity=m.transparent?.22:1;m.depthWrite=!m.transparent;}draw()};
  api.current={setView:set,select,setXray:xr};controls.addEventListener('change',draw);camera.aspect=Math.max(.1,el.clientWidth/Math.max(1,el.clientHeight));camera.updateProjectionMatrix();set('iso');select(selected);xr(xray);
  const resize=()=>{const w=el.clientWidth,h=el.clientHeight;if(w>0&&h>0){renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();draw()}};const ob=new ResizeObserver(resize);ob.observe(el);resize();
  const ray=new THREE.Raycaster();let start=[0,0];const down=(e:PointerEvent)=>{start=[e.clientX,e.clientY]};const up=(e:PointerEvent)=>{if(Math.hypot(e.clientX-start[0]!,e.clientY-start[1]!)>5)return;const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height*2-1)),camera);const hit=ray.intersectObjects(pickables,false)[0];if(hit){const part=String(hit.object.userData.id),point=hit.point.clone().add(ctr),normal=hit.face?.normal.clone().transformDirection(hit.object.matrixWorld);callback.current(part,normal?{part,point:{x:point.x,y:point.y,z:point.z},normal:{x:normal.x,y:normal.y,z:normal.z}}:undefined);}};
  renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',up);
  return()=>{api.current=undefined;ob.disconnect();controls.dispose();renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',up);resources.forEach(q=>q.dispose());renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()};
 },[model,j,isolate,focus,compact]);
 useEffect(()=>api.current?.select(selected),[selected]);useEffect(()=>api.current?.setXray(xray),[xray]);useEffect(()=>api.current?.setView(view),[view,model,j,isolate,focus]);
 return <div className="arc-viewport"><div className="arc-vtoolbar"><div>{([['iso','תלת־ממד'],['front','חזית'],['end','צד'],['top','על']] as const).map(([k,t])=><button key={k} type="button" aria-label={compact?'מבט מודל: '+t:undefined} aria-pressed={view===k} onClick={()=>setView(k)}>{t}</button>)}</div><button type="button" aria-pressed={xray} onClick={()=>setXray(v=>!v)}>שקיפות</button></div><div ref={root} className="arc-canvas" aria-label="מודל מחבר תלת ממדי אינטראקטיבי"/>{error&&<div className="arc-alert">{error}</div>}<small>גרירה לסיבוב · גלגל לזום · לחיצה לבחירת רכיב</small></div>;
}
