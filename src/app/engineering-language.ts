/** Pure presentation/authoring adapter. The existing expression evaluator is the only numeric authority. */
import {lex,evalExpr,type Tok,type Vars} from '../core/expr';
import type {ConnChoice,Val} from '../model/types';
import {canonicalDatum,measureLabel,refsOf} from './visual-relations';
export const comparisons=[['>','גדול מ'],['>=','גדול או שווה ל'],['<','קטן מ'],['<=','קטן או שווה ל'],['==','שווה ל'],['!=','שונה מ']] as const;
export type Relation=typeof comparisons[number][0];
export const operators=[['+','ועוד'],['-','פחות'],['*','כפול'],['/','חלקי'],['^','בחזקת']] as const;
export type Arithmetic=typeof operators[number][0];
export type Node={kind:'number';value:number}|{kind:'source';name:string}|{kind:'binary';op:Arithmetic|Relation;left:Node;right:Node}|{kind:'neg';value:Node}|{kind:'call';name:string;args:Node[]};
const match=(v:unknown,list:readonly (readonly string[])[])=>list.some(([k])=>k===v);
const namePattern=/^[A-Za-z_֐-׿][A-Za-z0-9_.֐-׿]*$/;
const binary=(op:Arithmetic|Relation,left:Node,right:Node):Node=>({kind:'binary',op,left,right});
export const numeric=(value:number):Node=>({kind:'number',value});
export function sourceName(id:string,draft:ConnChoice):string{
 const key=canonicalDatum(id.toLowerCase()),v=draft.vars?.find(q=>q.name.toLowerCase()===id.toLowerCase());
 if(v)return v.label;
 const named=measureLabel(key,draft);if(named!==key)return named;
 const m=/^(.+)\.(\w+)$/.exec(id),comp=m&&draft.comps?.find(c=>c.id.toLowerCase()===m[1]!.toLowerCase());
 const fields:Record<string,string>={w:'מידת X',h:'מידת Y',t:'עובי',x:'מיקום X',y:'מיקום Y',rot:'סיבוב',nx:'כמות ברגים ב-X',ny:'כמות ברגים ב-Y',px:'פסיעת ברגים ב-X',py:'פסיעת ברגים ב-Y',d:'קוטר בורג',a:'גרון ריתוך',len:'אורך',edge:'מרחק שפה'};
 if(comp&&m&&fields[m[2]!])return comp.name+' · '+fields[m[2]!];
 if(id.toLowerCase()==='pi')return 'פאי';
 return 'משתנה '+id;
}
export function evaluated(expr:Val,scope:Vars):number|undefined{try{return evalExpr(expr,scope)}catch{return undefined}}
export const formatValue=(n:number|undefined)=>n===undefined?'לא מחושב':Math.abs(n)>1e8||Math.abs(n)>0&&Math.abs(n)<1e-4?String(Number(n.toPrecision(7))):String(Math.round(n*1e4)/1e4);
export function sourceUnit(id:string,draft:ConnChoice){const key=canonicalDatum(id.toLowerCase());if(key==='ang')return '°';if(['h','b','tw','tf','r','mh','mb','mtw','mtf','mr','gap','d','d0'].includes(key))return 'מ״מ';const m=/^(.+)\.(\w+)$/.exec(id);if(m&&draft.comps?.some(c=>c.id.toLowerCase()===m[1]!.toLowerCase())){if(m[2]==='rot')return '°';if(['nx','ny','n'].includes(m[2]!))return 'יח׳';if(['w','h','t','x','y','px','py','d','len','a','edge'].includes(m[2]!))return 'מ״מ'}return ''}
export function parseLanguage(e:Val):Node|undefined{
 try{
 if(typeof e==='number')return Number.isFinite(e)?numeric(e):undefined;
 if(e.length>4096)return;const t=lex(e);if(t.length>512)return;let p=0;const peek=()=>t[p],eat=(v?:string):Tok=>{const x=t[p++];if(!x||v!==undefined&&x.v!==v)throw Error('syntax');return x};
 const cmp=():Node=>{let a=sum();while(match(peek()?.v,comparisons))a=binary(eat().v as Relation,a,sum());return a};
 const sum=():Node=>{let a=prod();while(peek()?.v==='+'||peek()?.v==='-')a=binary(eat().v as Arithmetic,a,prod());return a};
 const prod=():Node=>{let a=power();while(peek()?.v==='*'||peek()?.v==='/')a=binary(eat().v as Arithmetic,a,power());return a};
 const power=():Node=>{const a=unary();return peek()?.v==='^'?(eat(),binary('^',a,power())):a};
 const unary=():Node=>peek()?.v==='-'?(eat(),{kind:'neg',value:unary()}):peek()?.v==='+'?(eat(),unary()):atom();
 const atom=():Node=>{const x=eat();if(x.k==='n')return numeric(x.v);if(x.v==='('){const a=cmp();eat(')');return a}
 if(x.k==='id'){if(peek()?.v!=='(')return{kind:'source',name:x.v};eat('(');const args:Node[]=[];if(peek()?.v!==')'){args.push(cmp());while(peek()?.v===','){eat();args.push(cmp())}}eat(')');return{kind:'call',name:x.v,args}}throw Error('syntax')};
 const a=cmp();return p===t.length?a:undefined;
 }catch{return undefined}
}
export function compileLanguage(n:Node):string{
 switch(n.kind){
 case 'number':if(!Number.isFinite(n.value))throw Error('ערך לא תקין');return String(n.value);
 case 'source':if(!namePattern.test(n.name))throw Error('מקור לא תקין');return n.name;
 case 'neg':return '-('+compileLanguage(n.value)+')';
 case 'binary':return '('+compileLanguage(n.left)+')'+n.op+'('+compileLanguage(n.right)+')';
 case 'call':if(!namePattern.test(n.name))throw Error('פונקציה לא תקינה');return n.name+'('+n.args.map(compileLanguage).join(',')+')';
 }
}
export const isComparison=(n:Node):n is Extract<Node,{kind:'binary'}>&{op:Relation}=>n.kind==='binary'&&match(n.op,comparisons);
export const isConditional=(n:Node):n is Extract<Node,{kind:'call'}>&{args:[Node,Node,Node]}=>n.kind==='call'&&n.name.toLowerCase()==='if'&&n.args.length===3&&!!n.args[0]&&isComparison(n.args[0]);
const fnNames:Record<string,string>={min:'הקטן מבין',max:'הגדול מבין',abs:'ערך מוחלט',sqrt:'שורש',round:'עיגול',ceil:'עיגול כלפי מעלה',floor:'עיגול כלפי מטה',r5:'עיגול מעלה לכפולת 5',sin:'סינוס',cos:'קוסינוס',tan:'טנגנס',if:'תנאי'};
export function meaning(n:Node,draft:ConnChoice,scope:Vars,values=false):string{
 switch(n.kind){
 case 'number':return formatValue(n.value);
 case 'source':return values?formatValue(evaluated(n.name,scope)):sourceName(n.name,draft);
 case 'neg':return 'מינוס ('+meaning(n.value,draft,scope,values)+')';
 case 'binary':return '('+meaning(n.left,draft,scope,values)+' '+([...comparisons,...operators].find(([k])=>k===n.op)?.[1]??n.op)+' '+meaning(n.right,draft,scope,values)+')';
 case 'call':if(isConditional(n))return 'אם '+meaning(n.args[0]!,draft,scope,values)+' אז '+meaning(n.args[1]!,draft,scope,values)+' אחרת '+meaning(n.args[2]!,draft,scope,values);return (fnNames[n.name.toLowerCase()]??n.name)+' ('+n.args.map(x=>meaning(x,draft,scope,values)).join(' ; ')+')';
 }
}
export function expressionInfo(expr:Val,draft:ConnChoice,scope:Vars){
 const tree=parseLanguage(expr),value=evaluated(expr,scope);
 const sources=refsOf(expr).map(id=>({id,label:sourceName(id,draft),value:evaluated(id,scope),unit:sourceUnit(id,draft)}));
 const condition=tree&&isConditional(tree)?evaluated(compileLanguage(tree.args[0]!),scope):tree&&isComparison(tree)?value:undefined;
 return {tree,value,sources,condition,conditional:!!tree&&isConditional(tree),predicate:!!tree&&isComparison(tree),sentence:tree?meaning(tree,draft,scope):'לא ניתן לפרש את הביטוי',substitution:tree?meaning(tree,draft,scope,true):undefined};
}
/** Editable visual nodes are deliberately bounded; advanced calls stay exact in raw mode. */
export function visualEditable(n:Node,depth=0):boolean{
 if(depth>4)return false;
 if(n.kind==='number'||n.kind==='source')return true;
 if(n.kind==='neg')return visualEditable(n.value,depth+1);
 if(n.kind==='binary')return visualEditable(n.left,depth+1)&&visualEditable(n.right,depth+1);
 return isConditional(n)&&n.args.every(x=>visualEditable(x,depth+1));
}
