/** Unified transaction: local component builder and remote CAD solver use the same preview and commit contract.
 * Neither adapter writes to the active project. A plan is a snapshot, not an engineering authorization. */
import { derive, type JointState, type Model } from '../connect/engine';
import { connType } from '../connect/registry';
import { isStudio, request, parseDetail, mergeDetail, type StudioRequest, STUDIO_TYPES } from '../connect/studio';
import { onSite, usable } from '../connect/design';
import { casesOf } from '../connect/forces';
import { withBasis } from '../checks/code';
import { kernelReady } from '../geometry/kernel';
import { sourceOf } from '../core/source';
import type { ConnChoice, Project, ValidationIssue, StudioDetail } from '../model/types';

export function groupKey(j: JointState): string {
  return JSON.stringify([j.family, j.site.sec.profile, j.site.main?.profile ?? '', j.site.sec.role, j.site.main?.role ?? '', j.site.mate?.profile ?? '']);
}
export interface BatchRow { id: string; before: string; after: string; problems: string[]; warnings?:string[]; strength?:'none'|'partial'|'fail'; parts?:number; cases?:number }
export interface BatchPlan { base: Project; next: Project; rows: BatchRow[]; blockers: string[]; notices?:string[]; analysisChanged?:boolean }
export type StudioResolver=(req:StudioRequest,signal?:AbortSignal)=>Promise<{detail:unknown}>;
const issueKey=(i:ValidationIssue)=>JSON.stringify([i.code,i.message,i.elementId,i.jointId,i.jointIds,i.relatedIds]);
const reject=(p:Project,reason:string,rows:BatchRow[]=[]):BatchPlan=>({base:p,next:p,rows,blockers:[reason]});
const selected=(ids:string[])=>[...new Set(ids)];
function prepare(p:Project,m:Model,ids:string[],c:ConnChoice):BatchPlan {
  if(sourceOf(m)!==p)return reject(p,'המודל אינו עדכני. יש לחשב מחדש.');
  if(!ids.length)return reject(p,'לא נבחרו צמתים.');
  if(!kernelReady())return reject(p,'גרעין בדיקת הגאומטריה אינו טעון.');
  const type=connType(c.type);
  if(!type)return reject(p,'סוג מחבר אינו מוכר.');
  if(c.locked?.some(k=>c.links?.[k]))return reject(p,'מידה נעולה אינה יכולה להיות מוגדרת גם באמצעות קשר.');
  if(isStudio(c.type)&&(!c.studio||!STUDIO_TYPES.some(t=>t.key===c.type&&(t.studio===c.studio!.family||t.studio.startsWith('lib:')&&!!c.studio!.model&&c.studio!.family.startsWith('lib:u-')))))return reject(p,'הגדרת המחולל אינה תואמת לסוג המחבר.');
  const rows:BatchRow[]=[],blockers:string[]=[],joints={...p.joints};
  for(const id of selected(ids)){
    const j=m.joints.get(id);
    if(!j){blockers.push(id+': הצומת לא נמצא');continue;}
    const why=!type.families.includes(j.family)?'משפחת צומת לא מתאימה':type.fits(j.site);
    rows.push({id,before:j.choice?.label??j.type?.name??'ללא פרט',after:c.label??type.name,problems:why?[why]:[]});
    if(why)blockers.push(id+': '+why);
    else joints[id]=onSite(j,structuredClone(c));
  }
  return{base:p,next:blockers.length?p:{...p,joints},rows,blockers};
}
function validate(plan:BatchPlan,m:Model,c:ConnChoice):BatchPlan {
  const {base:p,next,rows}=plan,blockers=[...plan.blockers],notices:string[]=[];
  if(blockers.length)return plan;
  const wanted=new Set(rows.map(r=>r.id));
  try{
    const trial=derive(next);
    // If stiffness changed, also screen against the previous (not re-solved) forces.
    const analysisChanged=m.analysisKey!==trial.analysisKey;
    const usePrevious=!!p.forces&&rows.some(r=>{const j=m.joints.get(r.id);return !!j&&usable(m,j);})&&!trial.forcesValid;
    const forceTrial=usePrevious?derive(next,true):trial;
    for(const row of rows){
      const j=trial.joints.get(row.id),old=m.joints.get(row.id),r=old&&usable(m,old)?forceTrial.joints.get(row.id)?.report:j?.report;
      if(!j||j.type?.key!==c.type||!j.b)row.problems.push('הפרט לא נבנה כפי שנבחר');
      if(j?.error)row.problems.push(j.error);
      if(j?.b&&!j.b.parts.length&&!j.b.bolts.length&&!j.b.welds.length)row.problems.push('הפרט ריק מרכיבים, ברגים וריתוכים.');
      if(j?.problems.length)row.problems.push(...j.problems);
      if(r?.status==='fail')row.problems.push('בדיקת החוזק הזמינה נכשלת');
      const loaded=Object.values(p.loads[row.id]??{}).some(v=>typeof v==='number'&&v!==0)||!!(old&&usable(m,old)&&p.forces?.joints[row.id]?.length);
      if(loaded&&(!r||r.status==='none'))row.problems.push('נמסרו כוחות אך לא התקבלה מסקנת חוזק. לא ניתן להחיל במסלול המבוקר.');
      row.strength=r?.status??'none';row.parts=j?.b?.parts.length??0;
      row.warnings=[...new Set([...(row.warnings??[]),...(r?.open??[]),...(r?.missing??[]),...(row.strength==='none'?['לא התקבלה מסקנת חוזק']:[])])];
      if(row.problems.length)blockers.push(row.id+': '+row.problems.join('; '));
    }
    const old=new Set(m.issues.filter(i=>i.severity==='error').map(issueKey));
    for(const i of trial.issues.filter(i=>i.severity==='error'))if(!old.has(issueKey(i)))blockers.push('בעיה חדשה במודל: '+i.message);
    for(const[id,j]of trial.joints)if(!wanted.has(id)){
      const before=m.joints.get(id);
      if(before&&(j.error&&j.error!==before.error||j.problems.some(x=>!before.problems.includes(x))))blockers.push('צומת סמוך '+id+': בעיה חדשה');
    }
    if(analysisChanged||usePrevious)notices.push('נדרש חישוב אנליזה מחדש; תוצאות קודמות אינן אישור לפרט שהשתנה.');
    if(rows.some(r=>r.strength!=='fail'&&r.strength!=='partial'))notices.push('קיימים צמתים ללא מסקנת חוזק. החלה היא גאומטרית בלבד.');
    return{base:p,next:blockers.length?p:next,rows,blockers:[...new Set(blockers)],notices,analysisChanged};
  }catch(e){return{base:p,next:p,rows,blockers:[...blockers,'חישוב מקדים נכשל: '+(e as Error).message]};}
}
/** Backward-compatible synchronous adapter for native geometry. */
export function planBatch(p:Project,m:Model,ids:string[],c:ConnChoice):BatchPlan {
  if(isStudio(c.type))return reject(p,'דרוש חישוב המחולל במסלול האסינכרוני.');
  return validate(prepare(p,m,ids,c),m,c);
}
const shape=(d:StudioDetail)=>JSON.stringify([d.plates,d.profs??[],d.bolts,d.welds,d.cuts,d.slots,d.copes,d.offset,d.num]);
/** Calculate fresh CAD details for all target signatures before modifying any active state.
 * If a shared cache entry is already used outside the selection, its geometry must not change. */
export async function planUnifiedBatch(p:Project,m:Model,ids:string[],c:ConnChoice,resolve?:StudioResolver,signal?:AbortSignal,progress?:(done:number,total:number)=>void):Promise<BatchPlan>{
  if(signal?.aborted)return reject(p,'הבדיקה בוטלה.');
  if(!isStudio(c.type))return planBatch(p,m,ids,c);
  const plan=prepare(p,m,ids,c);if(plan.blockers.length)return plan;
  if(!resolve)return reject(p,'מחולל המחברים המקומי אינו מחובר. לא בוצע שינוי.',plan.rows);
  const type=connType(c.type)!,intent=c.studio!,targets=new Set(plan.rows.map(r=>r.id));
  try{
    const jobs=new Map<string,{req:StudioRequest;ids:string[];outside:boolean}>();
    withBasis(p.basis,()=>{
      for(const row of plan.rows){const j=m.joints.get(row.id)!,choice=plan.next.joints[row.id]!,req=request(p,j.site,choice.studio!,casesOf(p,j.site,type,choice,usable(m,j)));
        row.cases=req.cases.length;
        const old=jobs.get(req.key);if(old){old.ids.push(row.id);const keys=new Set(old.req.cases.map(x=>x.key));old.req.cases.push(...req.cases.filter(x=>!keys.has(x.key)));}else jobs.set(req.key,{req,ids:[row.id],outside:false});
      }
      for(const [id,j]of m.joints){if(targets.has(id)||!j.choice?.studio||!j.type||!isStudio(j.type.key))continue;
        const req=request(p,j.site,j.choice.studio,casesOf(p,j.site,j.type,j.choice,usable(m,j))),job=jobs.get(req.key);if(!job)continue;
        job.outside=true;const keys=new Set(job.req.cases.map(x=>x.key));job.req.cases.push(...req.cases.filter(x=>!keys.has(x.key)));
      }
    });
    const details={...p.details};
    let done=0;progress?.(0,jobs.size);
    for(const[key,job]of jobs){
      if(signal?.aborted)return reject(p,'הבדיקה בוטלה.',plan.rows);
      const reply=await resolve(job.req,signal),d=parseDetail(reply.detail);
      if(signal?.aborted)return reject(p,'הבדיקה בוטלה.',plan.rows);
      if(job.req.driven&&d.engine!=='0.14.0')throw new Error('דרוש מנוע 0.14 למשוואות');
      if(d.id!==job.req.id||d.family!==intent.family)throw new Error('תשובת המחולל אינה תואמת לבקשת הצומת.');
      if(d.problems.length)throw new Error(job.ids.join(', ')+': '+d.problems.join('; '));
      const S=d.strength;
      for(const q of job.req.cases){
        const r=S.cases[q.key];if(!r)throw new Error('המחולל לא החזיר את כל מצבי העומס המבוקשים.');
        if(r.b?.length||r.m?.length)throw new Error(job.ids.join(', ')+': מצב עומס חסום או חסר: '+[...(r.b??[]).map(i=>S.blocks[i]??'חסם לא מזוהה'),...(r.m??[])].join('; '));
        if(Object.values(q.loads).some(v=>typeof v==='number'&&v!==0)&&!r.r?.length)throw new Error(job.ids.join(', ')+': נמסרו כוחות ללא תוצאות חוזק.');
        if(r.r?.some(([,ed,rd])=>ed<0||rd<=0||ed/rd>1+1e-9))throw new Error(job.ids.join(', ')+': בדיקת חוזק נכשלה במצב עומס '+q.key);
      }
      const prior=p.details?.[key];
      if(job.outside&&(!prior||shape(prior)!==shape(d)))throw new Error('הפרט משותף לצומת שלא נבחר; שינוי גאומטריה ידרוש בחירתו במפורש.');
      details[key]=job.outside&&prior?mergeDetail(prior,d):d;
      for(const row of plan.rows.filter(r=>job.ids.includes(r.id)))row.warnings=[...d.warnings,...S.open];
      progress?.(++done,jobs.size);
    }
    if(signal?.aborted)return reject(p,'הבדיקה בוטלה.',plan.rows);
    return validate({...plan,next:{...plan.next,details}},m,c);
  }catch(e){return reject(p,signal?.aborted?'הבדיקה בוטלה.':'המחולל: '+(e as Error).message,plan.rows);}
}
/** Apply only the exact project snapshot, never a plan produced for another state. */
export function canCommitBatch(plan:BatchPlan|null,p:Project):plan is BatchPlan{return !!plan&&!plan.blockers.length&&plan.base===p&&plan.next!==p&&plan.rows.length>0;}
