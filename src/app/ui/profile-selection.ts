import {catalogNames,FAMILY_LABEL,normalizeName,tryProfile,type Family} from '../../profiles/library';

export type ProfileGroup={family:Family;names:string[]};
const known=Object.keys(FAMILY_LABEL) as Family[];
const prefix=[...known].sort((a,b)=>b.length-a.length);
const order:Family[]=['IPE','HEA','HEB','HEM','INP','UPN','UPE','RHS','SHS','CHS','L','C','Z','PL','RD','HX'];
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const sorted=(names:string[])=>[...new Set(names)].sort(collator.compare);
const catalog=catalogNames();
export function familyOf(name:string):Family|undefined {
 const n=normalizeName(name);
 return prefix.find(f=>n.startsWith(f)&&/^\d/.test(n.slice(f.length)));
}
/** Never broaden an explicit list of allowed profiles. An unlisted current value remains visible
 * on the trigger; it does not become an allowed choice when the caller provided an exact list. */
export function profileGroups(value:string,families?:Family[],only?:string[]):ProfileGroup[]{
 const allowed=(f:Family)=>!families?.length||families.includes(f);
 const cur=tryProfile(value);
 return order.filter(allowed).flatMap(f=>{
  if(only){const names=sorted(only.filter(n=>familyOf(n)===f));return names.length?[{family:f,names}]:[]}
  const names=sorted([...(catalog.find(g=>g.family===f)?.names??[]),...(cur?.family===f?[value]:[])]);
  return [{family:f,names}];
 });
}
const wallFamilies:Family[]=['RHS','SHS','CHS','L','C','Z','PL'];
/** Section envelope dimensions, separate from the final wall/plate thickness. */
export function sectionSize(name:string,family:Family):string|undefined {
 if(!wallFamilies.includes(family))return undefined;
 const n=normalizeName(name).slice(family.length);
 if(!/^\d+(\.\d+)?(x\d+(\.\d+)?)+$/.test(n))return undefined;
 const p=n.split('x');
 if(family==='SHS'&&p.length===3&&p[0]===p[1])return p[0];
 return p.slice(0,-1).join('x');
}
export function sectionSizes(group:ProfileGroup|undefined):string[]{
 if(!group)return [];
 return sorted(group.names.flatMap(n=>sectionSize(n,group.family)??[]));
}
export function scopedNames(group:ProfileGroup|undefined,query:string,size=''):string[]{
 if(!group)return [];
 const q=normalizeName(query).toLowerCase();
 return group.names.filter(n=>(!size||sectionSize(n,group.family)===size)&&normalizeName(n).toLowerCase().includes(q));
}
/** A typed size is interpreted exclusively inside the selected family. Custom profiles still use
 * the actual library parser, and are forbidden for exact allow-lists. */
export function customProfile(group:ProfileGroup|undefined,query:string,size='',restricted=false){
 const q=normalizeName(query);if(!group||!q||restricted)return null;
 const raw=/^\d/.test(q)?group.family+q:q;
 const p=tryProfile(raw);
 if(!p||p.family!==group.family||size&&sectionSize(p.name,group.family)!==size)return null;
 if(group.names.some(n=>normalizeName(n)===normalizeName(p.name)))return null;
 return p;
}
/** המידות הקרובות כשהמידה שהוקלדה אינה קיימת: בסדרה עם מידה אחת, זו שמתחת וזו שמעל. הצעה בלבד, אינה נבחרת לבד */
export function nearProfiles(group:ProfileGroup|undefined,query:string):string[]{
 if(!group)return [];
 const nums=(s:string)=>(normalizeName(s).replace(group.family,'').match(/\d+(\.\d+)?/g)??[]).map(Number),q=nums(query);
 if(!q.length)return [];
 const all=group.names.map(n=>({n,v:nums(n)})).filter(x=>x.v.length);
 if(all.every(x=>x.v.length===1)){const s=all.sort((a,b)=>a.v[0]!-b.v[0]!),up=s.find(x=>x.v[0]!>q[0]!),down=s.filter(x=>x.v[0]!<q[0]!).at(-1);return [down,up].flatMap(x=>x?[x.n]:[])}
 const far=(v:number[])=>q.reduce((d,x,i)=>d+Math.abs((v[i]??0)-x)/x/(i+1),0);
 return all.map(x=>({n:x.n,d:far(x.v)})).sort((a,b)=>a.d-b.d).slice(0,3).map(x=>x.n);
}
