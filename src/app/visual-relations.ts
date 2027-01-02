/** Human-readable labels and exact recipe references. No geometry or recipe is
 * modified merely by showing/choosing a relationship. */
import {references} from '../core/equations';
import {evalExpr,type Vars} from '../core/expr';
import type {ConnChoice,JointComp,Val} from '../model/types';
import type {PlateRef} from '../connect/builder';
import {add,scale,dot,sub,type Vec3} from '../core/vec';

export const datumNames:Record<string,string>={h:'גובה הפרופיל המחובר',b:'רוחב הפרופיל המחובר',tw:'עובי גוף המחובר',tf:'עובי אגף המחובר',r:'רדיוס המחובר',mh:'גובה הפרופיל הנושא',mb:'רוחב הפרופיל הנושא',mtw:'עובי גוף הנושא',mtf:'עובי אגף הנושא',mr:'רדיוס הנושא',gap:'מרווח קצה',d:'קוטר בורג',ang:'זווית חיבור'};
const aliases:Record<string,string>={'sec.h':'h','sec.b':'b','sec.tw':'tw','sec.tf':'tf','sec.r':'r','main.h':'mh','main.b':'mb','main.tw':'mtw','main.tf':'mtf','main.r':'mr','p.gap':'gap'};
export const canonicalDatum=(id:string)=>aliases[id]??id;
export function refsOf(expr:Val|undefined){try{return expr===undefined?[]:references(expr)}catch{return []}}
export function measureLabel(id:string,draft:ConnChoice):string{
 const sym=canonicalDatum(id),v=draft.vars?.find(q=>q.name===id);if(v)return v.label;
 if(datumNames[sym])return datumNames[sym]!;
 const match=/^(.+)\.(w|h|t)$/.exec(id),q=match&&draft.comps?.find(c=>c.id===match[1]);if(q)return q.name+' · '+({w:'מידת X',h:'מידת Y',t:'עובי'} as Record<string,string>)[match![2]!];
 return id;
}
export const ownerOfPlate=(p:PlateRef|undefined,draft:ConnChoice):JointComp|undefined=>p&&draft.comps?.find(q=>q.k==='plate'&&(p.key===q.id||p.key.startsWith(q.id+'.')||p.key.startsWith(q.id+"'"))||q.k==='stiff'&&(p.key===q.id+'a'||p.key===q.id+'b'));
export function sourcesFor(scope:Vars,draft:ConnChoice,own?:string):string[]{
 const ids=[...Object.keys(datumNames),...(draft.vars??[]).map(q=>q.name),...(draft.comps??[]).filter(q=>q.k==='plate'&&q.id!==own).flatMap(q=>['w','h','t'].map(k=>q.id+'.'+k))];
 return [...new Set(ids)].filter(q=>Number.isFinite(scope[q])&&!q.startsWith((own??'\u0000')+'.'));
}
export const valueOf=(e:Val,scope:Vars):number|undefined=>{try{const v=evalExpr(e,scope);return Number.isFinite(v)?v:undefined}catch{return undefined}};
export interface AffineLink{source:string;factor:number;offset:number}
export function makeLink(s:AffineLink):string{
 if(!/^[A-Za-z_]\w*(?:\.\w+)*$/.test(s.source)||![s.factor,s.offset].every(Number.isFinite))throw new Error('מקור או ערך לא תקין');
 const core=s.factor===1?s.source:`(${s.source})*(${s.factor})`;return s.offset===0?core:`(${core})+(${s.offset})`;
}
/** Only recognize known syntactic forms; a complex existing expression is
 * never silently simplified or overwritten by a new form. */
export function simpleLink(e:Val):AffineLink|undefined{
 if(typeof e!=='string')return;
 const m=e.replace(/\s+/g,'');
 const src='([A-Za-z_]\\w*(?:\\.\\w+)*)',num='(-?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?)';
 let a=new RegExp('^'+src+'$').exec(m);if(a)return {source:a[1]!,factor:1,offset:0};
 a=new RegExp('^'+src+'([*/])'+num+'$').exec(m);if(a&&(a[2]==='*'||Number(a[3])!==0))return {source:a[1]!,factor:a[2]==='/'?1/Number(a[3]):Number(a[3]),offset:0};
 a=new RegExp('^'+src+'([+-])'+num+'$').exec(m);if(a)return {source:a[1]!,factor:1,offset:(a[2]==='-'?-1:1)*Number(a[3])};
 a=new RegExp('^'+src+'([*/])'+num+'([+-])'+num+'$').exec(m);if(a&&(a[2]==='*'||Number(a[3])!==0))return {source:a[1]!,factor:a[2]==='/'?1/Number(a[3]):Number(a[3]),offset:(a[4]==='-'?-1:1)*Number(a[5])};
 a=new RegExp('^\\('+src+'\\)\\*\\('+num+'\\)$').exec(m);if(a)return {source:a[1]!,factor:Number(a[2]),offset:0};
 a=new RegExp('^\\(\\('+src+'\\)\\*\\('+num+'\\)\\)\\+\\('+num+'\\)$').exec(m);if(a)return {source:a[1]!,factor:Number(a[2]),offset:Number(a[3])};
 a=new RegExp('^\\('+src+'\\)\\+\\('+num+'\\)$').exec(m);if(a)return {source:a[1]!,factor:1,offset:Number(a[2])};
 return;
}
export function describeFormula(e:Val,draft:ConnChoice):string{
 if(typeof e==='number')return 'מידה קבועה';
 const l=simpleLink(e);if(l)return measureLabel(l.source,draft)+(l.factor===1?'':' × '+l.factor)+(l.offset===0?'':(l.offset>0?' + ':' − ')+Math.abs(l.offset));
 const r=refsOf(e);return r.length?'תלוי ב'+r.map(x=>measureLabel(x,draft)).join(' וב'):'נוסחה';
}
export function platePoint(p:PlateRef,x:number,y:number):Vec3{return add(p.o,add(scale(p.x,x),scale(p.y,y)))}
export function plateBounds(p:PlateRef){const x=p.contour.map(q=>q[0]),y=p.contour.map(q=>q[1]);return {x0:Math.min(...x),x1:Math.max(...x),y0:Math.min(...y),y1:Math.max(...y)}}
export interface SketchFrame{origin:Vec3;right:Vec3;up:Vec3;normal:Vec3}
export function plateFrame(p:PlateRef):SketchFrame{return{origin:p.o,right:p.y,up:p.x,normal:p.n}}
export function coordinates(f:SketchFrame,p:Vec3):[number,number]{const q=sub(p,f.origin);return[dot(q,f.right),dot(q,f.up)]}
export function projectedLength(f:SketchFrame,a:Vec3,b:Vec3){const x=coordinates(f,a),y=coordinates(f,b);return Math.hypot(x[0]-y[0],x[1]-y[1])}

/** Witness for the exact signed minimum used by measurePlate. */
export function closestHoleEdge(p:Pick<PlateRef,'holes'|'contour'>):{hole:[number,number];edge:[number,number];signed:number}|undefined{
 let best:{hole:[number,number];edge:[number,number];signed:number}|undefined;
 for(const h of p.holes){let inside=false,dist=Infinity,foot:[number,number]=[0,0];
  for(let i=0;i<p.contour.length;i++){const a=p.contour[i]!,b=p.contour[(i+1)%p.contour.length]!,dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((h.x-a[0])*dx+(h.y-a[1])*dy)/(dx*dx+dy*dy||1))),q:[number,number]=[a[0]+t*dx,a[1]+t*dy],d=Math.hypot(h.x-q[0],h.y-q[1]);if(d<dist){dist=d;foot=q}if((a[1]>h.y)!==(b[1]>h.y)&&h.x<(b[0]-a[0])*(h.y-a[1])/(b[1]-a[1])+a[0])inside=!inside}
  const signed=inside?dist:-dist;if(!best||signed<best.signed)best={hole:[h.x,h.y],edge:foot,signed};
 }
 return best
}
