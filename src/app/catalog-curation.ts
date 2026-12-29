import {useSyncExternalStore} from 'react';
/** Local curation metadata, never deletes a provider definition or a placed connection. */
export interface CatalogCuration { archived:string[]; favorites:string[]; excluded:string[]; autoConfigured:boolean }
export const emptyCuration=():CatalogCuration=>({archived:[],favorites:[],excluded:[],autoConfigured:false});
const clean=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'&&/^(type|tpl|lib|cad):[^\s]+$/.test(x)&&x.length<=250))].sort():[];
export function parseCuration(v:unknown):CatalogCuration {
 const q=v&&typeof v==='object'?v as Partial<CatalogCuration>:{};
 return {archived:clean(q.archived),favorites:clean(q.favorites),excluded:clean(q.excluded),autoConfigured:q.autoConfigured===true};
}
export const isArchived=(p:CatalogCuration,key:string)=>p.archived.includes(key);
export const isFavorite=(p:CatalogCuration,key:string)=>p.favorites.includes(key);
export const allowedForAutomatic=(p:CatalogCuration,key:string)=>!isArchived(p,key)&&!p.excluded.includes(key);
export const blockedTypes=(p:CatalogCuration)=>[...new Set([...p.archived,...p.excluded].filter(k=>k.startsWith('type:')).map(k=>k.slice(5)))].sort();
export function changeCuration(p:CatalogCuration,key:string,action:'archive'|'restore'|'favorite'|'automatic'|'forget'):CatalogCuration{
 const toggle=(a:string[])=>a.includes(key)?a.filter(x=>x!==key):[...a,key];
 if(action==='archive')return parseCuration({...p,archived:[...p.archived,key],autoConfigured:true});
 if(action==='restore')return parseCuration({...p,archived:p.archived.filter(x=>x!==key),autoConfigured:true});
 if(action==='favorite')return parseCuration({...p,favorites:toggle(p.favorites)});
 if(action==='automatic')return parseCuration({...p,excluded:toggle(p.excluded),autoConfigured:true});
 return parseCuration({...p,archived:p.archived.filter(x=>x!==key),favorites:p.favorites.filter(x=>x!==key),excluded:p.excluded.filter(x=>x!==key)});
}
const KEY='k27-catalog-curation-v1';
let state=emptyCuration();
try{state=parseCuration(JSON.parse(localStorage.getItem(KEY)??'{}'))}catch{}
const subs=new Set<()=>void>();
export const getCuration=()=>state;
export const useCuration=()=>useSyncExternalStore(f=>{subs.add(f);return()=>subs.delete(f)},getCuration);
export function putCuration(p:CatalogCuration):boolean{
 state=parseCuration(p);const result=(()=>{try{localStorage.setItem(KEY,JSON.stringify(state));return true}catch{return false}})();
 subs.forEach(f=>f());return result;
}
