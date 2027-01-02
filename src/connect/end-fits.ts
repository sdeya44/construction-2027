import type {ConnChoice,EndFit} from '../model/types';
import type {JointBuilder} from './builder';
import {surfaces} from './comps';
import {resolveDatum,validGeometryRef} from './geometry-relations';
import {add,dot,sub,scale,norm,linePlaneT,len} from '../core/vec';
import {localFrame} from '../geometry/frame';
import {evalExpr,type Vars} from '../core/expr';
import {cutKey} from './feature-keys';
export const fitSymbol=(id:string)=>'fit2.'+id+'.ok';
export const validEndFit=(f:unknown):f is EndFit=>{
 if(!f||typeof f!=='object')return false;const q=f as EndFit;
 return typeof q.id==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,90}$/.test(q.id)&&['sec','main'].includes(q.owner)&&validGeometryRef(q.source)&&['surface','profileMid','worldPlane'].includes(q.source.kind)&&!(q.source.kind==='surface'&&q.source.key.endsWith('.end'))&&(typeof q.offset==='number'?Number.isFinite(q.offset):typeof q.offset==='string'&&q.offset.length>0&&q.offset.length<4096);
};
export function applyEndFits(b:JointBuilder,c:ConnChoice,scope:Vars){
 const fits=c.endFits??[];if(!fits.length)return;
 if(c.type!=='custom'||fits.length>2||new Set(fits.map(f=>f.owner)).size!==fits.length){b.compErrors['endFits']='חיתוכים מונעים נתמכים רק בפרט חופשי, אחד לכל קצה קיים';return;}
 for(const f of fits)try{
  if(!validEndFit(f)||!(c.constraints??[]).some(r=>r.id===f.id&&r.expr===fitSymbol(f.id)&&!r.relation))throw Error('הגדרת חיתוך חסרה או לא תקינה');
  const m=f.owner==='sec'?b.site.sec:b.site.main,end=f.owner==='sec'?b.site.end:b.site.mainEnd;
  if(!m||!end)throw Error('לא קיים קצה בבעלות המחבר');
  const cs=b.cuts.filter(q=>q.memberId===m.id&&q.end===end);if(cs.length!==1||cs[0]!.saddle)throw Error('נדרש חיתוך מישורי יחיד קיים; אלמנט ממשיך אינו נחתך');
  const cut=cs[0]!,key=cutKey(b,cut);if(c.featureDrives?.some(q=>q.kind==='cut'&&q.key===key))throw Error('בחר מניע חיתוך אחד בלבד');
  if(f.source.kind==='surface'&&!/^(main|sec)\./.test(f.source.key))throw Error('מקור חיתוך חייב להיות ייחוס של אלמנט או מישור עולם');
  const source=resolveDatum(b,surfaces(b),f.source);if(!source||source.kind!=='plane')throw Error('מישור מקור אינו קיים או השתנה');
  const d=evalExpr(f.offset,scope);if(!Number.isFinite(d)||Math.abs(d)>1500)throw Error('היסט חיתוך מחוץ לתחום ±1500 מ״מ');
  const F=localFrame(m);if(Math.abs(dot(source.dir,F.ex))<.1)throw Error('מישור החיתוך כמעט מקביל לציר האלמנט');
  const point=add(source.o,scale(source.dir,d)),n=scale(norm(source.dir),dot(source.dir,cut.plane.normal)<0?-1:1),t=linePlaneT(m.start,F.ex,{point,normal:n});
  if(t===null||Math.abs(t-(end==='a'?0:F.length))>1500|| (end==='a'?F.length-t:t)<25)throw Error('תחנת החיתוך מחוץ לתחום או אורך שארית לא תקין');
  // Retain the original end ownership; test against line and source plane.
  const actual=add(m.start,scale(F.ex,t));if(Math.abs(dot(sub(actual,source.o),source.dir)-d)>1e-6||len(n)<.99)throw Error('שארית פתרון חיתוך');
  cut.plane={point:actual,normal:n};b.fitEvidence[f.id]={ok:true,offset:d,station:t,cut:key,detail:'מישור קצה חושב לפני רכיבים וקדחים'};
 }catch(e){b.compErrors['fit:'+f.id]=(e as Error).message;}
}
