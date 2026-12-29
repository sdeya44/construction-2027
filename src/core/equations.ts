import { evalExpr, lex, type Vars } from './expr';
import type { DimensionDrive, Val } from '../model/types';

/** Dependency graph, independent of CAD backend. No implicit clamping or retries. */
export const references = (x: Val): string[] => typeof x === 'number' ? [] : [...new Set(lex(x).flatMap((t,i,a)=>t.k==='id'&&a[i+1]?.v!=='('&&t.v.toLowerCase()!=='pi'?[t.v]:[]))];
export interface EquationResult { values: Vars; errors: Record<string,string>; edges: { from:string; to:string }[] }
export function evaluateGraph(base:Vars, equations:Record<string,DimensionDrive>):EquationResult{
 const values:Vars=Object.assign(Object.create(null),base), errors:Record<string,string>=Object.create(null), edges:EquationResult['edges']=[], names=new Map<string,string>(), done=new Set<string>(), active:string[]=[];
 for(const k of Object.keys(equations)){
  if(!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(k)||k.toLowerCase()==='pi'||names.has(k.toLowerCase()))errors[k]='שם כפול או לא תקין';
  names.set(k.toLowerCase(),k); delete values[k];
 }
 const find=(n:string)=>Object.hasOwn(equations,n)?n:Object.hasOwn(base,n)?undefined:names.get(n.toLowerCase());
 function deps(k:string,x:Val,range=false){for(const ref of references(x)){const d=find(ref);edges.push({from:d??ref,to:k});if(d&&!(range&&d===k))run(d);}}
 function run(k:string):number{
  if(errors[k])throw new Error(k+': '+errors[k]);
  if(done.has(k))return values[k]!;
  if(active.includes(k))throw new Error('מעגל תלות: '+[...active,k].join(' → '));
  active.push(k);
  try{
   const q=equations[k]!;
   if(q.locked&&typeof q.expr!=='number')throw new Error('נעילה מחייבת מספר קבוע');
   deps(k,q.expr); const n=evalExpr(q.expr,values);
   values[k]=n;done.add(k);return n;
  }catch(e){errors[k]=(e as Error).message;delete values[k];throw e;}finally{active.pop();}
 }
 for(const k of Object.keys(equations))try{run(k)}catch{/* per-node error */}
 // Bounds are predicates on the computed graph, not extra driving equations.
 for(const[k,q]of Object.entries(equations)){
  if(errors[k])continue;
  try{for(const side of ['min','max'] as const){const x=q[side];if(x===undefined)continue;deps(k,x,true);const v=evalExpr(x,values);if(side==='min'?values[k]!<v-1e-8:values[k]!>v+1e-8)throw new Error(`${side==='min'?'קטן מהמינימום':'גדול מהמקסימום'} ${v}`);}}catch(e){errors[k]=(e as Error).message;}
 }
 return {values,errors,edges};
}
export function requireGraph(base:Vars, eq:Record<string,DimensionDrive>):Vars{
 const r=evaluateGraph(base,eq);if(Object.keys(r.errors).length)throw new Error(Object.entries(r.errors).map(([k,e])=>k+': '+e).join('; '));return r.values;
}
