/** Small deterministic, bounded nonlinear least-squares solver for explicitly
 * enabled rigid-body DOFs. Units: translation coordinates in 100 mm, rotation
 * coordinates in radians. Solves each dependency-ordered component; never
 * modifies dimensions, topology, or the fixed reference component. */
import {add,sub,scale,dot,cross,norm,len,v3,type Vec3} from '../core/vec';
export interface RigidFrame{ o:Vec3;x:Vec3;y:Vec3;n:Vec3 }
export interface PoseFreedom{translate:Vec3[];rotate:Vec3[]}
export interface PoseEvidence{rank:number;dof:number;free:number;translation:number;rotation:number;iterations:number;residual:number}
export interface PoseEquation{ id:string; residual:(f:RigidFrame)=>number[]; valid:(f:RigidFrame)=>boolean }
export const frame=(o:Vec3,x:Vec3,y:Vec3):RigidFrame=>{const X=norm(x),Y=norm(sub(y,scale(X,dot(X,y))));return {o,x:X,y:Y,n:norm(cross(X,Y))};};
const lenN=(a:number[])=>Math.hypot(...a);
const S=100;
function rotate(p:Vec3,w:Vec3):Vec3{const a=len(w);if(a<1e-12)return p;const u=scale(w,1/a);return add(add(scale(p,Math.cos(a)),scale(cross(u,p),Math.sin(a))),scale(u,dot(u,p)*(1-Math.cos(a))))}
export function moved(f:RigidFrame,freedom:PoseFreedom,q:number[]):RigidFrame{
 let d=v3(),w=v3();freedom.translate.forEach((a,i)=>d=add(d,scale(a,S*q[i]!)));freedom.rotate.forEach((a,i)=>w=add(w,scale(a,q[i+freedom.translate.length]!)));
 return frame(add(f.o,d),rotate(f.x,w),rotate(f.y,w));
}
/** Jacobi eigensystem of small symmetric positive semidefinite JᵀJ.
 * Relative rank threshold uses singular values, rather than row count. */
function eigen(a:number[][]){
 const n=a.length,u=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>+(i===j))),b=a.map(r=>[...r]);
 for(let k=0;k<100*n*n;k++){let p=0,q=0,m=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(b[i]![j]!)>m){p=i;q=j;m=Math.abs(b[i]![j]!)}
 if(m<1e-12*Math.max(1,...b.map((r,i)=>Math.abs(r[i]!))))break;
 const t=.5*Math.atan2(2*b[p]![q]!,b[q]![q]!-b[p]![p]!),c=Math.cos(t),s=Math.sin(t);
 for(let i=0;i<n;i++){const x=b[i]![p]!,y=b[i]![q]!;b[i]![p]=c*x-s*y;b[i]![q]=s*x+c*y}
 for(let j=0;j<n;j++){const x=b[p]![j]!,y=b[q]![j]!;b[p]![j]=c*x-s*y;b[q]![j]=s*x+c*y}
 for(let i=0;i<n;i++){const x=u[i]![p]!,y=u[i]![q]!;u[i]![p]=c*x-s*y;u[i]![q]=s*x+c*y}
 }
 return {values:b.map((r,i)=>Math.max(0,r[i]!)),vectors:u};
}
function jac(fn:(q:number[])=>number[],q:number[],r:number[]){const h=1e-5;const cols=q.map((_,i)=>{const a=[...q],b=[...q];a[i]!+=h;b[i]!-=h;const p=fn(a),m=fn(b);return p.map((x,j)=>(x-m[j]!)/(2*h))});return r.map((_,i)=>cols.map(c=>c[i]!))}
function linear(j:number[][],r:number[],n:number,lambda:number){const a=Array.from({length:n},(_,i)=>Array.from({length:n},(_,k)=>j.reduce((s,row)=>s+row[i]!*row[k]!,0))),b=Array.from({length:n},(_,i)=>-j.reduce((s,row,k)=>s+row[i]!*r[k]!,0)); const e=eigen(a),max=Math.max(1,...e.values),rank=e.values.filter(x=>x>max*1e-10).length;
 const d=Array(n).fill(0) as number[];for(let k=0;k<n;k++){const v=e.vectors.map(x=>x[k]!),l=e.values[k]!;if(l<=max*1e-12)continue;const t=v.reduce((s,x,i)=>s+x*b[i]!,0)/(l+lambda*max);v.forEach((x,i)=>d[i]!+=x*t)}return{d,rank};
}
export function solvePose(base:RigidFrame,freedom:PoseFreedom,eq:PoseEquation[]):{frame:RigidFrame;evidence:PoseEvidence}{
 const n=freedom.translate.length+freedom.rotate.length;if(n<1||n>6||eq.length>100)throw Error('דרגות חופש או כמות אילוצים מחוץ לתחום');
 const fn=(q:number[])=>{const f=moved(base,freedom,q),v=eq.flatMap(e=>e.residual(f));if(!v.every(Number.isFinite))throw Error('אילוץ לא ניתן לחישוב');return v};
 const seeds=[Array(n).fill(0) as number[]];for(let i=freedom.translate.length;i<n;i++)for(const k of [-Math.PI/3,Math.PI/3]){const a=Array(n).fill(0) as number[];a[i]=k;seeds.push(a)}
 const maxShift=60,maxTurn=Math.PI*1.01;let best:{q:number[];error:number;iter:number;rank:number}|undefined,closest:{q:number[];error:number}|undefined;
 for(const seed of seeds){
  let q=seed,r=fn(q),cost=lenN(r),lambda=1e-5,iter=0;
  for(;iter<70&&cost>1e-5;iter++){
   const J=jac(fn,q,r),{d}=linear(J,r,n,lambda),L=lenN(d);if(!Number.isFinite(L)||L<1e-10)break;
   let accepted=false;
   for(const k of [1,.5,.25,.125,.0625]){const step=Math.min(1,1.5/Math.max(1e-8,L))*k,z=q.map((x,i)=>x+d[i]!*step);if(lenN(z.slice(0,freedom.translate.length))>maxShift||lenN(z.slice(freedom.translate.length))>maxTurn)continue;const nr=fn(z),nc=lenN(nr);if(nc<cost-1e-10){q=z;r=nr;cost=nc;lambda=Math.max(1e-9,lambda*.25);accepted=true;break}}
   if(!accepted){lambda*=10;if(lambda>1e3)break}
  }
  if(!closest||cost<closest.error)closest={q,error:cost};
  const f=moved(base,freedom,q);if(!eq.every(e=>e.valid(f)))continue;
  const R=linear(jac(fn,q,r),r,n,0).rank;
  if(!best||lenN(q)<lenN(best.q)-1e-7)best={q,error:cost,iter,rank:R};
  if(best&&lenN(best.q)<1e-8)break;
 }
 if(!best){const f=moved(base,freedom,closest?.q??seeds[0]!);throw Error('אילוצים סותרים / מחוץ לתחום הפתרון: '+eq.filter(e=>!e.valid(f)).map(e=>e.id).join(', '))}
 return {frame:moved(base,freedom,best.q),evidence:{rank:best.rank,dof:n,free:n-best.rank,translation:S*lenN(best.q.slice(0,freedom.translate.length)),rotation:lenN(best.q.slice(freedom.translate.length))*180/Math.PI,iterations:best.iter,residual:best.error}};
}

/** Solve a bounded assembly as one numerical system. q remains a vector of
 * offsets to the declared per-body starting frame. Local rank is diagnostic,
 * not a proof of global uniqueness. No dimensions or topology are varied. */
export interface SystemEvidence{rank:number;dof:number;free:number;iterations:number;residual:number;attempts:number}
export function solveSystem(n:number,fn:(q:number[])=>number[],valid:(q:number[])=>string[],bounded:(q:number[])=>boolean,seeds:number[][]=[]):{q:number[];evidence:SystemEvidence}{
 if(n<1||n>24)throw Error('פתרון משותף: עד 24 דרגות חופש');
 const evalR=(q:number[])=>{const r=fn(q);if(!r.length||r.length>600||!r.every(Number.isFinite))throw Error('משוואות הרכבה לא תקינות');return r;};
 const tries=[Array(n).fill(0) as number[],...seeds.slice(0,4)];
 let best:{q:number[];r:number[];it:number;rank:number}|undefined,closest:{q:number[];cost:number}|undefined,attempts=0;
 for(const seed of tries){
  if(seed.length!==n||!bounded(seed))continue;
  attempts++;let q=[...seed],r=evalR(q),cost=lenN(r),lambda=1e-5,it=0;
  for(;it<70&&cost>1e-6;it++){
   const J=jac(evalR,q,r),{d}=linear(J,r,n,lambda),L=lenN(d);
   if(!Number.isFinite(L)||L<1e-11)break;
   let accepted=false;
   for(const k of [1,.5,.25,.125,.0625]){
    const step=Math.min(1,2/Math.max(1e-8,L))*k,z=q.map((x,i)=>x+d[i]!*step);
    if(!bounded(z))continue;
    const nr=evalR(z),nc=lenN(nr);
    if(nc<cost-1e-11){q=z;r=nr;cost=nc;lambda=Math.max(1e-10,lambda*.25);accepted=true;break;}
   }
   if(!accepted){lambda*=10;if(lambda>1e3)break;}
  }
  if(!closest||cost<closest.cost)closest={q,cost};
  if(valid(q).length)continue;
  const rank=linear(jac(evalR,q,r),r,n,0).rank;
  if(!best||lenN(q)<lenN(best.q)-1e-8)best={q,r,it,rank};
  // An exact near-base branch is sufficient; no global optimum is claimed.
  if(best&&cost<1e-5)break;
 }
 if(!best){const ids=valid(closest?.q??tries[0]!);throw Error('אין פתרון משותף בתחום החיפוש · '+ids.join(' · '));}
 return {q:best.q,evidence:{rank:best.rank,dof:n,free:n-best.rank,iterations:best.it,residual:lenN(best.r),attempts}};
}
