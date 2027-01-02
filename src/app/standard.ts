import type { ConnChoice } from '../model/types';
import type { JointState } from '../connect/engine';
import { isStudio } from '../connect/studio';
/** A reusable definition stores intentional edits, not the evaluated defaults of a source profile.
 * A fixed base-parameter snapshot is an explicit opt-in; component expressions and limits remain. */
export function standardChoice(j:JointState,choice?:ConnChoice|null,fixed=false):ConnChoice|null{
  if(!j.type)return null;
  const c=structuredClone(choice??j.choice??{type:j.type.key});
  const {label:_,...def}=c;
  // A user CAD recipe carries its complete model. Bind to the verified built-in base
  // instead of demanding that another machine have the same personal-library record.
  if(def.type.startsWith('s.lib.')&&def.studio?.model&&def.studio.family.startsWith('lib:u-'))def.studio={...def.studio,family:'lib:'+def.type.slice(6)};
  if(!fixed||isStudio(c.type))return def;
  const {links:__,drives:___,...rest}=def;
  return {...rest,params:{...def.params,...j.params},locked:[...new Set([...def.locked??[],...Object.entries(j.params).filter(([,v])=>typeof v==='number').map(([k])=>k)])]};
}
