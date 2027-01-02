import type {ConnChoice,Project} from '../model/types';
import type {JointState} from '../connect/engine';
import {getProfile} from '../profiles/library';
import {faceJoint} from '../connect/conntype';
import {v3} from '../core/vec';
import {newProject} from '../model/defaults';
/** Synthetic geometry acceptance case. No loads, weld design or suitability claim. */
export function coreDemoProject():Project{
 const p=newProject();p.meta.name='KAYAN CORE | אלכסון חלול ופלטה חודרת';
 p.elements=[{id:'C',role:'column',profile:'HEB300',a:v3(0,0,0),b:v3(0,0,5000)},{id:'R',role:'brace',profile:'RHS80x80x4',a:v3(0,0,1500),b:v3(3200,0,3400)}];
 p.joints={'R:a':{type:'custom',params:{gap:75,square:false}}};return p;
}
export function slottedCoreExample(j:JointState):ConnChoice{
 const family=getProfile(j.site.sec.profile).family;
 if(!j.site.main||!['SHS','RHS'].includes(family)||!['brace','beamColumn'].includes(j.family))throw Error('דוגמת חריץ דורשת אלכסון או קורה חלולה מלבנית על נושא');
 const f=faceJoint(j.site);
 if(Math.abs(f.skew)>1||Math.abs(f.slope)>50)throw Error('הדוגמה מוגבלת למישור הנושא ובשיפוע עד 50°');
 return {type:'custom',label:'פלטה חודרת · חריץ מתוך מוצק',params:{gap:75,square:false},
  coreDimensions:{unknowns:[{name:'reach',seed:235,min:100,max:800},{name:'wing',seed:260,min:100,max:1200}],equations:[
   {id:'budget',left:'reach+wing/5',right:'gap+3*h',tolerance:.001},
   {id:'span',left:'wing-abs(tan(ang))*reach',right:'2*h',tolerance:.001}]},
  vars:[{name:'tongueT',label:'עובי פלטה לדוגמה',expr:10},{name:'fitGap',label:'מרווח ניסוי לכל צד',expr:1}],
  comps:[{id:'K1',k:'plate',name:'פלטה חודרת',on:'main.near',mode:'stand',shape:'rect',x:'tan(ang)*reach/2',y:0,w:'wing',h:'reach',t:'tongueT',rot:0,a:0}],
  coreCuts:[{id:'slot1',label:'חריץ נגזר מהפלטה בשתי הדפנות',target:'sec',family,datum:{kind:'plate',owner:'K1'},shape:{kind:'fit',gap:'fitGap',margin:1},pieces:2}]};
}
