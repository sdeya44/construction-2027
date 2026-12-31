import type {Release} from '../release';
import {verifyOutput} from '../release';
import {getProfile} from '../profiles/library';
import {plateFile} from './cutfiles';
import type {NestPart} from './nesting';
import {FAB_POLICY} from '../approval';

/** One row per occurrence. Counts are for marks, never per file instance. */
export function steelManifest(r:Release,want:{plates:boolean;profiles:boolean},plates:NestPart[],files:Record<string,Uint8Array>){
 verifyOutput(r);
 if(r.kind!=='production')throw Error('נדרש אישור ייצור');
 const counts=new Map<string,number>(), plateByMark=new Map(plates.map(x=>[x.mark,x]));
 const assemblyById=new Map(r.fab.assemblies.map(a=>[a.id,a.mark]));
 for(const p of r.fab.parts)counts.set(p.mark,(counts.get(p.mark)??0)+1);
 const parts=r.fab.parts.map(p=>{
  const qty=counts.get(p.mark)!;
  let dxf:string|null=null;
  if(getProfile(p.profile).family==='PL'){
   if(want.plates){
    const blank=plateByMark.get(p.mark);
    if(!blank||blank.qty!==qty)throw Error('חסרה פלטה או הכמות שגויה • '+p.id);
    dxf='01-plates-dxf/'+plateFile(blank);
   }
  }else if(want.profiles)dxf='02-profiles-dxf/'+p.mark+'_'+p.profile+'_x'+qty+'.dxf';
  if(dxf&&!files[dxf]?.length)throw Error('חסר קובץ DXF מבוקש לחלק '+p.id+' · '+dxf);
  return {partId:p.id,memberId:p.memberId,partMark:p.mark,assemblyId:p.assembly,assemblyMark:assemblyById.get(p.assembly),
   profile:p.profile,material:p.material,lengthMm:p.length,quantityForMark:qty,dxf};
 });
 return JSON.stringify({format:'kayan-steel-parts/1',policy:FAB_POLICY,revision:r.p.revision.current,
  approvedOutput:r.p.approval!.fabricationKey,scope:'Steel parts only. Null DXF = category not requested.',parts},null,2);
}
