import type {PlateRef} from './builder';

/** Measurements of the generated 2D plate (mm), not a design-code check.
 * Signed centre/edge distance is negative for a centre outside the contour. */
export function measurePlate(p:Pick<PlateRef,'contour'|'holes'|'t'>){
 const c=p.contour;
 let area=0;
 for(let i=0;i<c.length;i++){const a=c[i]!,b=c[(i+1)%c.length]!;area+=a[0]*b[1]-a[1]*b[0];}
 area=Math.abs(area)/2;
 let edgeMin=Infinity,clearMin=Infinity,pitchMin=Infinity;
 for(let i=0;i<p.holes.length;i++){
  const h=p.holes[i]!;
  let inside=false,edge=Infinity;
  for(let j=0;j<c.length;j++){
   const a=c[j]!,b=c[(j+1)%c.length]!,dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((h.x-a[0])*dx+(h.y-a[1])*dy)/(dx*dx+dy*dy||1)));
   edge=Math.min(edge,Math.hypot(h.x-a[0]-dx*t,h.y-a[1]-dy*t));
   if((a[1]>h.y)!==(b[1]>h.y)&&h.x<(b[0]-a[0])*(h.y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  const signed=inside?edge:-edge;
  edgeMin=Math.min(edgeMin,signed);clearMin=Math.min(clearMin,signed-h.d/2);
  for(const q of p.holes.slice(i+1))pitchMin=Math.min(pitchMin,Math.hypot(q.x-h.x,q.y-h.y));
 }
 return {grossArea:area,grossKg:area*p.t*7.85e-6,
  ...(Number.isFinite(edgeMin)?{edgeMin,clearMin}:{}),...(Number.isFinite(pitchMin)?{pitchMin}:{})};
}
