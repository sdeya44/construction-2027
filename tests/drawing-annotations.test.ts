import {describe,it,expect} from 'vitest';
import {annotationLayout,changeExpression,intervalChain,branch,nodeAt} from '../src/app/drawing-annotations';
import {evalExpr} from '../src/core/expr';
import {parseLanguage,compileLanguage} from '../src/app/engineering-language';
describe('drawing sheet annotation and editing',()=>{
 it('changes precisely the clicked leaf of a conditional with no changes to other values',()=>{
  const original='if(h>400,h+80+80,455)';
  const updated=changeExpression(original,['0','R'],{kind:'number',value:250});
  expect(evalExpr(updated,{h:300})).toBe(460);
  expect(evalExpr(original,{h:300})).toBe(455);
  const x=changeExpression(updated,['1','R'],{kind:'number',value:90});
  expect(evalExpr(x,{h:300})).toBe(470);
  expect(evalExpr(x,{h:200})).toBe(455);
  expect(nodeAt(parseLanguage(x)!,['2'])).toEqual({kind:'number',value:455});
 });
 it('edits a literal dimension without creating a formula string',()=>expect(changeExpression(455,[],{kind:'number',value:460})).toBe(460));
 it('changes a selected token to a source and preserves all other operations',()=>expect(evalExpr(changeExpression('300+80+80',['L','L'],{kind:'source',name:'h'}),{h:400})).toBe(560));
 it('rejects invalid paths',()=>expect(()=>changeExpression(300,['R'],{kind:'number',value:400})).toThrow());
 it('selects only the active conditional branch for a geometry witness',()=>{expect(compileLanguage(branch('if(h>400,h+80,455)',{h:300})!)).toBe('455');expect(branch('if(h>400,h+80,455)',{})).toBeUndefined()});
 it('splits a genuinely aligned source interval into measured extensions',()=>{expect(intervalChain([[100,0],[100,460]],[[50,80],[50,380]],1)?.map(x=>x.value)).toEqual([80,300,80])});
 it('allows asymmetry and reverse orientation without assuming equal additions',()=>{expect(intervalChain([[100,460],[100,0]],[[50,60],[50,360]],1)?.map(x=>x.value)).toEqual([100,300,60])});
 it('rejects oblique or outside source spans instead of inventing physical distances',()=>{
  expect(intervalChain([[0,0],[0,460]],[[0,80],[10,380]],1)).toBeUndefined();
  expect(intervalChain([[0,0],[0,460]],[[0,-10],[0,290]],1)).toBeUndefined();
 });
 it('does not drop any of 100 annotations or overlap annotations in the same margin',()=>{
  const rows=Array.from({length:100},(_,i)=>({id:String(i),anchor:[i%2?700:400,220] as [number,number],height:42+i%5*20}));
  const r=annotationLayout(rows);expect(r.items.length).toBe(100);expect(r.height).toBeGreaterThan(540);
  for(const side of ['left','right']){const a=r.items.filter(x=>x.side===side);for(let i=1;i<a.length;i++)expect(a[i]!.y).toBeGreaterThanOrEqual(a[i-1]!.y+a[i-1]!.height)}
 });
});
