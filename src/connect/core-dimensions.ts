import type {CoreDimensions,DimensionDrive,Val} from '../model/types';
import {evalExpr,type Vars} from '../core/expr';
import {evaluateGraph,requireGraph} from '../core/equations';
import {solveSystem,type SystemEvidence} from './pose-solver';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export const coreExpr=(x:unknown):x is Val=>typeof x==='number'&&Number.isFinite(x)||typeof x==='string'&&x.trim().length>0&&x.length<=4096;
export const coreId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z_][A-Za-z0-9_.-]{0,95}$/.test(x);
export function validCoreDimensions(x:unknown):x is CoreDimensions{
 return obj(x)&&Array.isArray(x.unknowns)&&x.unknowns.length>0&&x.unknowns.length<=12&&x.unknowns.every(q=>obj(q)&&typeof q.name==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(q.name)&&q.name.toLowerCase()!=='pi'&&coreExpr(q.seed)&&coreExpr(q.min)&&coreExpr(q.max))&&new Set(x.unknowns.map(q=>q.name.toLowerCase())).size===x.unknowns.length&&Array.isArray(x.equations)&&x.equations.length>0&&x.equations.length<=40&&x.equations.every(q=>obj(q)&&coreId(q.id)&&coreExpr(q.left)&&coreExpr(q.right)&&typeof q.tolerance==='number'&&Number.isFinite(q.tolerance)&&q.tolerance>=1e-6&&q.tolerance<=1)&&new Set(x.equations.map(q=>q.id)).size===x.equations.length;
}
export interface DimensionEvidence {status:'solved'|'blocked';message:string;solve?:SystemEvidence;variables:{name:string;seed:number;min:number;max:number;value:number}[];equations:{id:string;left:number;right:number;residual:number;tolerance:number}[]}
/** Local simultaneous equality solve. Bounds are hard; no silent clamping or
 * presuming uniqueness. Fixed/derived values are evaluated afresh at every trial. */
export function solveDimensions(base:Vars,defs:Record<string,DimensionDrive>,input:CoreDimensions):{v:Vars;err:Record<string,string>;evidence:DimensionEvidence}{
 const evidence:DimensionEvidence={status:'blocked',message:'טרם חושב',variables:[],equations:[]};
 try{
  if(!validCoreDimensions(input))throw Error('הגדרת מערכת מידות לא תקינה');
  const reserved=new Set([...Object.keys(base),...Object.keys(defs)].map(x=>x.toLowerCase()));
  if(input.unknowns.some(q=>reserved.has(q.name.toLowerCase())))throw Error('משתנה חופשי מתנגש עם משתנה קבוע/נגזר');
  const independent=evaluateGraph(base,defs).values;
  const dims=input.unknowns.map(q=>{
   const seed=evalExpr(q.seed,independent),min=evalExpr(q.min,independent),max=evalExpr(q.max,independent);
   if(![seed,min,max].every(Number.isFinite)||Math.max(Math.abs(min),Math.abs(max))>10000||max-min<1e-4||seed<min||seed>max)throw Error('גבולות/נקודת בסיס לא תקינים: '+q.name);
   return {name:q.name,seed,min,max,value:seed};
  });
  evidence.variables=dims;
  const scope=(p:number[])=>requireGraph({...base,...Object.fromEntries(dims.map((d,i)=>[d.name,d.seed+p[i]!*(d.max-d.min)]))},defs);
  const rows=(p:number[])=>{const v=scope(p);return input.equations.map(q=>{const left=evalExpr(q.left,v),right=evalExpr(q.right,v);return {id:q.id,left,right,residual:left-right,tolerance:q.tolerance}})};
  const bounds=(p:number[])=>p.every((x,i)=>Number.isFinite(x)&&dims[i]!.seed+x*(dims[i]!.max-dims[i]!.min)>=dims[i]!.min&&dims[i]!.seed+x*(dims[i]!.max-dims[i]!.min)<=dims[i]!.max);
  const n=dims.length,seed=[.25,.75].map(k=>dims.map(d=>k-(d.seed-d.min)/(d.max-d.min)));
  const result=solveSystem(n,p=>rows(p).map(r=>r.residual/r.tolerance),p=>rows(p).filter(r=>Math.abs(r.residual)>r.tolerance).map(r=>r.id),bounds,seed);
  const v=scope(result.q);evidence.solve=result.evidence;evidence.equations=rows(result.q);evidence.variables=dims.map(d=>({...d,value:v[d.name]!}));
  if(result.evidence.rank<n)throw Error('מערכת מידות חסרת דרגה מלאה: '+result.evidence.rank+'/'+n);
  evidence.status='solved';evidence.message='כל משוואות המידה התקיימו; דרגה מקומית מלאה';return {v,err:{},evidence};
 }catch(e){evidence.message=(e as Error).message;return {v:{...base},err:{coreDimensions:evidence.message},evidence};}
}
