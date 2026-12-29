import {describe,it,expect} from 'vitest';
import {compileLanguage,expressionInfo,parseLanguage,visualEditable,sourceName} from '../src/app/engineering-language';
import {evalExpr} from '../src/core/expr';
import type {ConnChoice} from '../src/model/types';
const draft={type:'custom',comps:[],vars:[{name:'top',label:'תוספת עליונה',expr:50},{name:'bottom',label:'תוספת תחתונה',expr:50}]} as ConnChoice;
describe('visual engineering language is a faithful adapter to the existing evaluator',()=>{
 it('exposes actual source values and labels, then recomputes when a profile changes',()=>{
  const text='h+top+bottom',x=expressionInfo(text,draft,{h:300,top:50,bottom:50});
  expect(x.value).toBe(400);expect(x.sentence).toContain('גובה הפרופיל המחובר');
  expect(x.sources.map(q=>[q.label,q.value])).toEqual([['גובה הפרופיל המחובר',300],['תוספת עליונה',50],['תוספת תחתונה',50]]);
  expect(expressionInfo(text,draft,{h:450,top:50,bottom:50}).value).toBe(550);
 });
 it('shows both condition branches and real current result at threshold',()=>{
  for(const [h,result,condition] of [[399,2,0],[400,2,0],[401,3,1]]){
   const x=expressionInfo('if(h>400,3,2)',draft,{h:h!});expect(x.value).toBe(result);expect(x.condition).toBe(condition);expect(x.conditional).toBe(true);
   expect(x.sentence).toContain('אחרת');
  }
 });
 it.each(['h+50+50','(h+top)*(bottom-4)','h/3+top','-h^2','h^2^3','if(h>400,3,2)','if(h>=400,h/2,top+bottom)','min(max(h,200),400)','sec.h+2*top','h>=400','h!=400','-(-h)','h+(-3)','h/3/2','2e-2*h','h<400<500','ROUND(h/5)*5'])('round trip preserves engine meaning: %s',expr=>{
  const tree=parseLanguage(expr);expect(tree).toBeDefined();
  for(const h of [2,300,400,500]){const vars={h,'sec.h':h,top:50,bottom:50};expect(evalExpr(compileLanguage(tree!),vars)).toBe(evalExpr(expr,vars))}
 });
 it('does not imply a missing source or invalid if branch is valid',()=>{
  expect(expressionInfo('if(h>400,3,unknown)',draft,{h:450}).value).toBeUndefined();
  expect(expressionInfo('h/0',draft,{h:300}).value).toBeUndefined();
  expect(expressionInfo('unknown+10',draft,{}).sources[0]?.value).toBeUndefined();
  expect(parseLanguage('h+')).toBeUndefined();
 });
 it('preserves advanced expressions with explanation but without automatic simplification',()=>{
  const t=parseLanguage('max(h,top)+ceil(bottom/3)')!;
  expect(visualEditable(t)).toBe(false);expect(sourceName('top',draft)).toBe('תוספת עליונה');
  expect(sourceName('unlisted',draft)).toBe('משתנה unlisted');
  expect(expressionInfo('max(h,top)+ceil(bottom/3)',draft,{h:300,top:50,bottom:50}).value).toBe(317);
 });
});
