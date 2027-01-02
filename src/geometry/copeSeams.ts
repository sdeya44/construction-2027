import {sub,dot,type Vec3} from '../core/vec';
// Join the long web edge on one side of a cope to the shorter, collinear
// segments on the other. Never project a vertex or fill an actual gap.
export function splitCopeSeams(tris:number[]){
 const vertices=new Map<string,Vec3>(),counts=new Map<string,number>();
 const key=(v:Vec3)=>[v.x,v.y,v.z].map(x=>Math.round(x*1e7)).join(',');
 const edge=(u:Vec3,v:Vec3)=>[key(u),key(v)].sort().join('|');
 const triangles:Vec3[][]=[];
 for(let i=0;i<tris.length;i+=9){
  const t=[i,i+3,i+6].map(j=>({x:tris[j],y:tris[j+1],z:tris[j+2]}));
  triangles.push(t);
  t.forEach((v,j)=>{vertices.set(key(v),v);const k=edge(v,t[(j+1)%3]);counts.set(k,(counts.get(k)??0)+1)})
 }
 const ends=new Set<Vec3>();
 for(const [k,n] of counts)if(n===1)for(const v of k.split('|'))ends.add(vertices.get(v)!);
 if(!ends.size)return tris;
 const out:number[]=[];
 for(const t of triangles){
  const boundary:Vec3[]=[];
  t.forEach((a,i)=>{
   boundary.push(a);
   const b=t[(i+1)%3];if(counts.get(edge(a,b))!==1)return;
   const d=sub(b,a),l=dot(d,d);if(l<1e-14)return;
   const cuts:{v:Vec3;u:number}[]=[];
   for(const v of ends){
    const q=sub(v,a),u=dot(d,q)/l;
    if(u<=0||u>=1||key(v)===key(a)||key(v)===key(b))continue;
    if(Math.hypot(q.x-u*d.x,q.y-u*d.y,q.z-u*d.z)<1e-7)cuts.push({v,u})
   }
   cuts.sort((x,y)=>x.u-y.u).forEach(c=>boundary.push(c.v))
  });
  if(boundary.length===3){for(const p of t)out.push(p.x,p.y,p.z);continue}
  const [a,b,c]=t,center=[(a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3,(a.z+b.z+c.z)/3];
  boundary.forEach((v,i)=>{const w=boundary[(i+1)%boundary.length];out.push(...center,v.x,v.y,v.z,w.x,w.y,w.z)})
 }
 return out
}
