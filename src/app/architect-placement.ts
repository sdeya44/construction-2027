import {dot,sub,type Vec3} from '../core/vec';
import {surfaces} from '../connect/comps';
import type {JointBuilder} from '../connect/builder';
import type {JointComp} from '../model/types';
export interface SurfaceHit{part:string;point:Vec3;normal:Vec3}
export interface PlacementOffer{key:string;name:string;x:number;y:number;planeResidual:number;normalMatch:number}
function owns(id:string,owner:string,joint:string){const k=joint+'#'+id;return owner===k||owner.startsWith(k+'.')||owner.startsWith(k+"'")||owner===k+'a'||owner===k+'b'}
/** Match actual picked mesh point/normal to semantic placement planes.
 * Does not guess a face if selection is oblique, ambiguous, missing or on
 * the component itself. 2 mm is a numerical selection threshold, not a manufacturing tolerance. */
export function resolveSurfaceHit(b:JointBuilder,c:JointComp,hit:SurfaceHit):PlacementOffer|null{
 if(c.k==='stiff'||owns(c.id,hit.part,b.site.id))return null;
 const possible=surfaces(b).filter(s=>s.part===hit.part).map(s=>{const d=sub(hit.point,s.o);return {key:s.key,name:s.name,x:dot(d,s.x),y:dot(d,s.y),planeResidual:Math.abs(dot(d,s.n)),normalMatch:Math.abs(dot(hit.normal,s.n))}}).filter(s=>s.planeResidual<=2&&s.normalMatch>=.97).sort((a,b)=>a.planeResidual-b.planeResidual);
 if(!possible.length||possible.length>1&&Math.abs(possible[0]!.planeResidual-possible[1]!.planeResidual)<.05)return null;
 return possible[0]!;
}
export function placeOnOffer(c:JointComp,offer:PlacementOffer,move:boolean):JointComp{
 if(c.k==='stiff')throw Error('צלעות בין אגפים משתמשות בציר האלמנט');
 return {...c,on:offer.key,...(move?{x:offer.x,y:offer.y}:{})};
}
