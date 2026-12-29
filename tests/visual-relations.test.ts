import {describe,it,expect} from 'vitest';
import {simpleLink,makeLink,valueOf,describeFormula,closestHoleEdge,plateFrame,platePoint,projectedLength,coordinates,ownerOfPlate,sourcesFor} from '../src/app/visual-relations';
import {measurePlate} from '../src/connect/plate-metrics';
import type {PlateRef} from '../src/connect/builder';
import type {ConnChoice} from '../src/model/types';
import {v3} from '../src/core/vec';
const p:PlateRef={id:'B:a#P1',key:'P1',desc:'פלטה א',o:v3(10,20,30),x:v3(0,0,1),y:v3(1,0,0),n:v3(0,1,0),t:12,contour:[[-75,0],[75,0],[75,70],[-75,70]],holes:[{x:30,y:40,d:18},{x:-30,y:40,d:18}]};
const c:ConnChoice={type:'custom',vars:[{name:'tp',label:'עובי משותף',expr:12}],comps:[{id:'P1',k:'plate',name:p.desc,on:'main.near',mode:'stand',shape:'rect',x:0,y:'tw/2+tp/2',w:'h/2',h:'gap+60',t:'tp',rot:0,a:4}]};
describe('visual relationship authoring',()=>{
 it('passes reversible simple relations in the actual expression evaluator, without interpreting complex formulas as affine',()=>{
  for(const x of ['h','h/2','h*0.5','h/2+10','gap+60','gap-5','h*0','(h)*(0.5)','((h)*(0.5))+(10)','(gap)+(60)']){
   const link=simpleLink(x);expect(link,x).toBeTruthy();expect(valueOf(makeLink(link!),{h:300,gap:10})).toBeCloseTo(valueOf(x,{h:300,gap:10})!);
  }
  expect(simpleLink('max(120,h/2)')).toBeUndefined();expect(simpleLink('h/0')).toBeUndefined();
  expect(()=>makeLink({source:'alert()',factor:1,offset:0})).toThrow();
  expect(describeFormula('tp',c)).toBe('עובי משותף');
 });
 it('uses exact plate coordinate frame and identifies physical component ownership',()=>{
  const f=plateFrame(p);expect(coordinates(f,platePoint(p,45,12))).toEqual([12,45]);
  expect(projectedLength(f,platePoint(p,-75,0),platePoint(p,75,0))).toBe(150);
  expect(projectedLength(f,v3(0,0,0),v3(0,12,0))).toBe(0);
  expect(ownerOfPlate(p,c)?.id).toBe('P1');expect(ownerOfPlate({...p,key:"P1'.2"},c)?.id).toBe('P1');
  expect(sourcesFor({h:300,tp:12,'P1.w':150},c,'P1')).toEqual(['h','tp']);
 });
 it('the displayed nearest edge witness matches final measured geometric feature, including an outside hole',()=>{
  expect(closestHoleEdge(p)?.signed).toBe(30);expect(closestHoleEdge(p)?.signed).toBe(measurePlate(p).edgeMin);
  const q={...p,holes:[...p.holes,{x:85,y:40,d:18}]};expect(closestHoleEdge(q)?.signed).toBe(-10);expect(closestHoleEdge(q)?.signed).toBe(measurePlate(q).edgeMin);
  expect(closestHoleEdge({...p,holes:[]})).toBeUndefined();
 });
});
