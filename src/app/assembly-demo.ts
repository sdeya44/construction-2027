import type {ConnChoice,GeometryConstraint,GeometryRef,Val,Project} from '../model/types';
import {derive,type JointState} from '../connect/engine';
import {datumCatalog,relationSymbol,measureRelation,type Datum} from '../connect/geometry-relations';
import {TEMPLATES} from '../connect/templates';
import {faceJoint} from '../connect/conntype';
import {surfaces} from '../connect/comps';
/** A deliberately displaced start configuration. The common solver must
 * place the two flange plates simultaneously against the actual beam faces.
 * The two inter-plate constraints form a real cycle; measured spacing is h. */
export function flangeClosureExample(p:Project,j:JointState):ConnChoice{
 const t=TEMPLATES.find(q=>q.key==='flangePlates')!,why=t.fits(j.site);if(why)throw Error(why);
 if(Math.abs(faceJoint(j.site).slope)>.001)throw Error('דוגמת אגפים מיועדת לצומת אופקי');
 const c=t.make(j.site),model=derive({...p,joints:{...p.joints,[j.id]:c}},true),b=model.joints.get(j.id)?.b;
 if(!b)throw Error('דוגמת אגפים לא נבנתה');
 const ds=datumCatalog(b,surfaces(b)),get=(kind:string,key:string)=>{const d=ds.find(d=>d.ref.kind===kind&&d.ref.key===key);if(!d)throw Error('ייחוס חסר '+key);return d;};
 const choose=(id:string,source:Datum)=>{const r=ds.filter(d=>d.ref.kind==='surface'&&[id+'+',id+'-'].includes(d.ref.key)).find(d=>measureRelation({a:d.ref,b:source.ref,type:'coincident',offset:0,linearTol:.05,angleTol:.05},d,source).ok);if(!r)throw Error('אין פאת מגע בדוגמה');return r;};
 const top=get('surface','sec.top'),bot=get('surface','sec.bot'),a=choose('P1',top),z=choose('P2',bot),Y=get('worldPlane','Y');
 function spacing(m:Datum,n:Datum){const v=measureRelation({a:m.ref,b:n.ref,type:'offset',offset:0,linearTol:.05,angleTol:.05},m,n).distance;if(v===undefined)throw Error('פאות אגף אינן מקבילות');return v>0?'h':'-h'}
 const constraints=[assemblyRule('cl_top','הצמדת פלטה לאגף עליון',a.ref,top.ref,'P1','coincident'),assemblyRule('cl_bot','הצמדת פלטה לאגף תחתון',z.ref,bot.ref,'P2','coincident'),
 assemblyRule('cl_pair1','מרווח פלטות לפי גובה הקורה',a.ref,z.ref,'P1','offset',spacing(a,z)),assemblyRule('cl_pair2','מרווח הדדי לפי גובה הקורה',z.ref,a.ref,'P2','offset',spacing(z,a)),
 assemblyRule('cl_center1','מירכוז פלטה עליונה לרוחב',get('plateCenter','P1').ref,Y.ref,'P1','coincident'),assemblyRule('cl_center2','מירכוז פלטה תחתונה לרוחב',get('plateCenter','P2').ref,Y.ref,'P2','coincident')];
 return {...c,label:'מחבר אגפים וגוף · פתרון משותף',constraints,comps:c.comps!.map(q=>q.k==='plate'&&q.id==='P1'?{...q,x:'h/2+t/2+22',y:14,rot:83}:q.k==='plate'&&q.id==='P2'?{...q,x:'-h/2-t/2-18',y:-12,rot:97}:q)};
}
export function assemblyRule(id:string,label:string,a:GeometryRef,b:GeometryRef,drive:string,type:'offset'|'coincident'|'parallel'|'perpendicular',offset:Val=0):GeometryConstraint{
 const motion='assemblyMounted' as const;return {id,label,expr:relationSymbol(id,motion),relation:{a,b,drive,motion,type,offset:typeof offset==='number'?offset:0,...typeof offset==='string'?{offsetExpr:offset}:{},linearTol:.05,angleTol:.05}};
}
