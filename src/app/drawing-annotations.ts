/** Drawing-space presentation helpers, independent of geometry generation. */
import type {Node} from './engineering-language';
import {compileLanguage,parseLanguage,isConditional,evaluated} from './engineering-language';
import type {Vars} from '../core/expr';
import type {Val} from '../model/types';
export type Point=[number,number];
export type NodePath=string[];
export function nodeAt(n:Node,path:NodePath):Node|undefined{let v:Node|undefined=n;for(const k of path){if(!v)return;v=v.kind==='binary'?(k==='L'?v.left:k==='R'?v.right:undefined):v.kind==='call'?v.args[Number(k)]:v.kind==='neg'&&k==='N'?v.value:undefined;}return v}
export function replaceNode(n:Node,path:NodePath,value:Node):Node{
 if(!path.length)return value;const [k,...rest]=path;
 if(n.kind==='binary'&&k==='L')return {...n,left:replaceNode(n.left,rest,value)};
 if(n.kind==='binary'&&k==='R')return {...n,right:replaceNode(n.right,rest,value)};
 if(n.kind==='call'&&/^[0-9]+$/.test(k!)&&n.args[Number(k)])return {...n,args:n.args.map((x,i)=>i===Number(k)?replaceNode(x,rest,value):x)};
 if(n.kind==='neg'&&k==='N')return {...n,value:replaceNode(n.value,rest,value)};
 throw Error('מסלול ביטוי לא תקין');
}
export function changeExpression(expr:Val,path:NodePath,node:Node):Val{
 const n=parseLanguage(expr);if(!n)throw Error('ביטוי לא תקין');
 const r=replaceNode(n,path,node);return r.kind==='number'?r.value:compileLanguage(r)
}
export function branch(expr:Val,scope:Vars):Node|undefined{const n=parseLanguage(expr);if(!n)return;if(isConditional(n)){const v=evaluated(compileLanguage(n.args[0]),scope);return v===undefined?undefined:branch(compileLanguage(n.args[v?1:2]),scope)}return n;}
/** True geometry witness: endpoints must describe parallel interval spans in the
 * same projection. It is not a decomposition of arbitrary formula constants. */
export function intervalChain(target:[Point,Point],source:[Point,Point],mmPerPixel:number):{from:Point;to:Point;value:number}[]|undefined{
 const [a,b]=target,[s,t]=source,dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy),l=Math.hypot(t[0]-s[0],t[1]-s[1]);
 if(L<1||l<1||mmPerPixel<=0)return;const u:[number,number]=[dx/L,dy/L];
 if(Math.abs((t[0]-s[0])*u[1]-(t[1]-s[1])*u[0])>Math.max(.15,l*.002))return;
 const proj=(p:Point)=>(p[0]-a[0])*u[0]+(p[1]-a[1])*u[1],lo=Math.min(proj(s),proj(t)),hi=Math.max(proj(s),proj(t));
 if(lo<-.1||hi>L+.1||Math.abs(hi-lo-l)>.2)return;
 const at=(d:number):Point=>[a[0]+u[0]*d,a[1]+u[1]*d],vals=[0,Math.max(0,lo),Math.min(L,hi),L];
 return vals.slice(1).map((v,i)=>({from:at(vals[i]!),to:at(v),value:(v-vals[i]!)*mmPerPixel})).filter(x=>x.value>.01)
}
export type AnnotationSize={id:string;anchor?:Point;height:number};
export function annotationLayout(rows:AnnotationSize[],width=1120,minHeight=540):{items:{id:string;x:number;y:number;width:number;height:number;side:'left'|'right'}[];height:number}{
 const margin=20,w=310,gap=12,top=44,mid=width/2;
 // Keep genuine near-side preferences. Spread centred and symbolic notes to
 // balance volume. No silent truncation; the drawing sheet grows as needed.
 let yl=top,yr=top;const out:{id:string;x:number;y:number;width:number;height:number;side:'left'|'right'}[]=[];
 for(const a of rows){let side:'left'|'right'=a.anchor&&a.anchor[0]<mid-80?'left':a.anchor&&a.anchor[0]>mid+80?'right':yl<=yr?'left':'right';
 const h=Math.max(42,a.height),y=side==='left'?yl:yr;out.push({id:a.id,x:side==='left'?margin:width-margin-w,y,width:w,height:h,side});if(side==='left')yl+=h+gap;else yr+=h+gap;}
 return {items:out,height:Math.max(minHeight,Math.max(yl,yr)+25)};
}
