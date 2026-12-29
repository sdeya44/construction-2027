import {useEffect,useState} from 'react';
import type {ConnChoice,Val} from '../../model/types';
import type {Vars} from '../../core/expr';
import {compileLanguage,parseLanguage,isConditional,formatValue,sourceName,sourceUnit,evaluated,type Node,type Arithmetic,type Relation} from '../engineering-language';
import {changeExpression,type NodePath} from '../drawing-annotations';
type Props={value:Val;scope:Vars;draft:ConnChoice;enabled:boolean;onChange:(v:Val)=>void;onSource:(path:NodePath)=>void;pickPath?:NodePath;unit?:string};
const opLabel:Record<string,string>={'+':'+','-':'−','*':'×','/':'÷','^':'^','>':'>','>=':'≥','<':'<','<=':'≤','==':'=','!=':'≠'};
const pkey=(path:NodePath)=>path.join('.');
function ValueToken({n,path,enabled,edit}:{n:number;path:NodePath;enabled:boolean;edit:(n:number)=>void}){
 const [open,setOpen]=useState(false),[v,setV]=useState(String(n));
 useEffect(()=>{setV(String(n));setOpen(false)},[n]);
 const valid=v.trim()!==''&&Number.isFinite(Number(v));
 if(!open)return <button type="button" className="dc-value" disabled={!enabled} aria-label={'ערוך ערך '+(pkey(path)||'root')+' '+formatValue(n)} onClick={()=>{setV(String(n));setOpen(true)}}><bdi>{formatValue(n)}</bdi></button>;
 return <span className="dc-input-wrap"><input autoFocus aria-label={'ערך על השרטוט '+(pkey(path)||'root')} value={v} inputMode="decimal" dir="ltr" onChange={e=>setV(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false)}if(e.key==='Enter'&&valid){e.preventDefault();edit(Number(v));setOpen(false)}}}/><button type="button" aria-label="אשר ערך" disabled={!valid} onClick={()=>{edit(Number(v));setOpen(false)}}>✓</button><button type="button" aria-label="בטל ערך" onClick={()=>setOpen(false)}>×</button></span>
}
function Tokens({n,path,props}:{n:Node;path:NodePath;props:Props}){
 const {draft,scope,enabled,onChange,onSource,pickPath,value}=props;
 const change=(x:Node)=>onChange(changeExpression(value,path,x));
 if(n.kind==='number')return <ValueToken n={n.value} path={path} enabled={enabled} edit={x=>change({kind:'number',value:x})}/>;
 if(n.kind==='source')return <button type="button" disabled={!enabled} className={'dc-source-token '+(pickPath&&pkey(path)===pkey(pickPath)?'picking':'')} aria-label={'בחר מקור '+sourceName(n.name,draft)} title={n.name} onClick={()=>onSource(path)}><span>{sourceName(n.name,draft)}</span><bdi>{formatValue(evaluated(n.name,scope))} {sourceUnit(n.name,draft)}</bdi></button>;
 if(n.kind==='neg')return <span className="dc-token-run"><b>−</b><Tokens n={n.value} path={[...path,'N']} props={props}/></span>;
 if(n.kind==='binary'){
  const basic=['+','-','*','/','^'].includes(n.op),choices=basic?['+','-','*','/','^']:['>','>=','<','<=','==','!='];
  const grouped=path.length>0&&basic;
  return <span className="dc-token-run">{grouped&&<b>(</b>}<Tokens n={n.left} path={[...path,'L']} props={props}/><select disabled={!enabled} aria-label={'ערוך פעולה '+(pkey(path)||'root')} dir="ltr" className="dc-operator" value={n.op} onChange={e=>change({...n,op:e.target.value as Arithmetic|Relation})}>{choices.map(o=><option key={o} value={o}>{opLabel[o]}</option>)}</select><Tokens n={n.right} path={[...path,'R']} props={props}/>{enabled&&basic&&<button type="button" className="dc-remove-op" title="הסר את הפעולה ואת הערך שמימינה" aria-label={'הסר פעולה '+(pkey(path)||'root')} onClick={()=>change(n.left)}>×</button>}{grouped&&<b>)</b>}</span>
 }
 // Function calls stay syntactically explicit; branches are shown separately below.
 return <span className="dc-token-run"><b>{n.name}(</b>{n.args.map((a,i)=><span className="dc-token-run" key={i}>{i>0&&<b>,</b>}<Tokens n={a} path={[...path,String(i)]} props={props}/></span>)}<b>)</b></span>
}
export function DrawingExpression(props:Props){
 const n=parseLanguage(props.value);if(!n)return <span className="dc-warning">ביטוי לא ניתן לחישוב · {String(props.value)}</span>;
 if(isConditional(n)){
  const v=evaluated(compileLanguage(n.args[0]),props.scope);
  return <div className="dc-branches">
    {n.args.map((a,i)=><div className={'dc-branch '+(i>0&&v!==undefined&&(v?i===1:i===2)?'chosen':'')} key={i}><b>{['אם','אז','אחרת'][i]}</b><span><Tokens n={a} path={[String(i)]} props={props}/></span>{i>0&&<small>← <bdi>{formatValue(evaluated(compileLanguage(a),props.scope))} {props.unit}</bdi></small>}</div>)}
    <small className={v===undefined?'dc-warning':'dc-state'}>{v===undefined?'תנאי לא מחושב':v?'התנאי מתקיים · אז':'התנאי לא מתקיים · אחרת'}</small>
  </div>
 }
 return <div className="dc-expression"><Tokens n={n} path={[]} props={props}/></div>
}
