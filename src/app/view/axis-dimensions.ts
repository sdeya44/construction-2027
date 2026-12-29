import {v3,type Vec3} from '../../core/vec';
import type {Grid} from '../../model/types';
import type {ViewKind} from '../store';
export type AxisDimension={a:Vec3;b:Vec3;label:Vec3;text:string;tick:Vec3};
export function axisDimensions(g:Grid,w:ViewKind,pad:number):AxisDimension[]{
 const out:AxisDimension[]=[],x=[...new Set(g.x.map(a=>a.pos))].sort((a,b)=>a-b),y=[...new Set(g.y.map(a=>a.pos))].sort((a,b)=>a-b),minX=Math.min(0,...x),minY=Math.min(0,...y),z=w.k==='plan'?w.z:0;
 const chain=(v:number[],at:(q:number)=>Vec3,tick:Vec3)=>{
  for(let i=1;i<v.length;i++){const a=v[i-1]!,b=v[i]!;if(b-a<1)continue;out.push({a:at(a),b:at(b),label:at((a+b)/2),text:((b-a)/1000).toFixed(Math.abs((b-a)/10-Math.round((b-a)/10))<1e-6?2:3)+' m',tick});}
 };
 if(w.k==='3d'||w.k==='plan'){
  chain(x,t=>v3(t,minY-pad*.65,z),v3(0,pad*.08,0));
  chain(y,t=>v3(minX-pad*.65,t,z),v3(pad*.08,0,0));
 }else if(w.k==='x')chain(y,t=>v3(w.at,t,-pad*.65),v3(0,0,pad*.08));else chain(x,t=>v3(t,w.at,-pad*.65),v3(0,0,pad*.08));
 return out;
}
