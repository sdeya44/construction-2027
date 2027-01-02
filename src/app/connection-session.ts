import type { ConnChoice,Project } from '../model/types';
import type { Model } from '../connect/engine';
import { canCommitBatch,type BatchPlan } from './batch';
/** A lab may only return an exact, validated single-joint definition to the enclosing draft.
 * It may never commit a transient preview to the project. */
export interface DraftContext {p:Project;m:Model;origin:Project;accept:(c:ConnChoice)=>void}
export function draftResult(plan:BatchPlan,base:Project,id:string):ConnChoice{
 if(!canCommitBatch(plan,base)||plan.rows.length!==1||plan.rows[0]?.id!==id||!plan.next.joints[id])throw Error(plan.blockers.join(' · ')||'התוצאה אינה שייכת לטיוטה הנוכחית');
 return structuredClone(plan.next.joints[id]!);
}
