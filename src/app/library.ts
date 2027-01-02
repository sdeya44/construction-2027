import {validCoreCuts} from '../connect/core-machining';
import {validCoreDimensions} from '../connect/core-dimensions';
import {validGeometryRelation,relationSymbol} from '../connect/geometry-relations';
import {validEndFit,fitSymbol} from '../connect/end-fits';
import { useSyncExternalStore } from 'react';
import { connType, FAMILY_NAME } from '../connect/registry';
import type { LibraryItem } from '../model/types';
import { isStudio, STUDIO_TYPES } from '../connect/studio';
import { uid } from '../core/ids';
import { download, pickFile } from './files';

/*
 * ספריית המחברים של המחשב, משותפת לכל הפרויקטים. אפשר להעביר אותה למחשב אחר כקובץ.
 */
const KEY = 'k27-library';
export const LIB_EXT = '.k27lib';
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const val=(x:unknown)=>finite(x)||typeof x==='string'||typeof x==='boolean';
const str=(x:unknown)=>typeof x==='string'&&x.trim().length>0;
const map=(x:unknown,fn:(y:unknown)=>boolean)=>x===undefined||obj(x)&&Object.keys(x).length<=400&&Object.values(x).every(fn);
const expr=(x:unknown)=>finite(x)||typeof x==='string'&&x.length>0&&x.length<=4096;
const drive=(x:unknown)=>obj(x)&&expr(x.expr)&&(x.min===undefined||expr(x.min))&&(x.max===undefined||expr(x.max))&&(x.locked===undefined||typeof x.locked==='boolean')&&(!x.locked||finite(x.expr));
const drives=(x:unknown)=>map(x,drive);
const feature=(x:unknown)=>obj(x)&&str(x.key)&&typeof x.kind==='string'&&typeof x.field==='string'&&({plate:['width','height'],bolt:['dx','dy'],weld:['throat'],cut:['offset']} as Record<string,string[]>)[x.kind]?.includes(x.field)&&drive(x.drive)&&(x.owner===undefined||typeof x.owner==='string');
const bound=(x:unknown)=>x===undefined||Array.isArray(x)&&x.length===2&&str(x[0])&&finite(x[1]);
export function validDefinition(x:unknown):x is LibraryItem{
  if(!obj(x)||!str(x.id)||!str(x.name)||(x.label!==undefined&&typeof x.label!=='string')||typeof x.type!=='string'||typeof x.family!=='string'||!Object.hasOwn(FAMILY_NAME,x.family))return false;
  const t=connType(x.type);if(!t||!t.families.some(f=>f===x.family))return false;
  if(!drives(x.drives)||(x.featureDrives!==undefined&&(!Array.isArray(x.featureDrives)||x.featureDrives.length>200||!x.featureDrives.every(feature)))||(x.constraints!==undefined&&(!Array.isArray(x.constraints)||x.constraints.length>100||!x.constraints.every(q=>obj(q)&&str(q.id)&&str(q.label)&&expr(q.expr)&&(q.relation===undefined||validGeometryRelation(q.relation)&&q.expr===relationSymbol(String(q.id),q.relation.motion))))))return false;
  if(x.endFits!==undefined&&(!Array.isArray(x.endFits)||x.type!=='custom'||x.endFits.length>2||!x.endFits.every(validEndFit)||new Set(x.endFits.map(f=>f.owner)).size!==x.endFits.length||!x.endFits.every(f=>Array.isArray(x.constraints)&&x.constraints.some(r=>obj(r)&&r.id===f.id&&r.expr===fitSymbol(f.id)&&r.relation===undefined))))return false;
  if(x.coreDimensions!==undefined&&(!validCoreDimensions(x.coreDimensions)||x.type!=='custom')||x.coreCuts!==undefined&&(!validCoreCuts(x.coreCuts)||x.type!=='custom'))return false;
  if(!map(x.params,val)||!map(x.links,q=>obj(q)&&str(q.s)&&finite(q.f)&&finite(q.c)&&(q.r5===undefined||typeof q.r5==='boolean'))||!map(x.limits,q=>obj(q)&&bound(q.min)&&bound(q.max)))return false;
  if(x.locked!==undefined&&(!Array.isArray(x.locked)||x.locked.length>400||!x.locked.every(str)))return false;
  if(Array.isArray(x.locked)&&obj(x.links)&&x.locked.some(k=>typeof k==='string'&&Object.hasOwn(x.links as object,k)))return false;
  if(x.vars!==undefined&&(!Array.isArray(x.vars)||x.vars.length>100||!x.vars.every(q=>obj(q)&&typeof q.name==='string'&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(q.name)&&typeof q.label==='string'&&(finite(q.expr)||typeof q.expr==='string'))||new Set(x.vars.map(q=>q.name)).size!==x.vars.length))return false;
  if(x.comps!==undefined&&(!Array.isArray(x.comps)||x.comps.length>150||!x.comps.every(q=>obj(q)&&['plate','angle','bolts','stiff'].includes(String(q.k))&&str(q.id)&&typeof q.name==='string')||new Set(x.comps.map(q=>q.id)).size!==x.comps.length))return false;
  if(!map(x.bolts,q=>obj(q)&&(q.dx===undefined||finite(q.dx))&&(q.dy===undefined||finite(q.dy))&&(q.off===undefined||typeof q.off==='boolean'))||!map(x.edits,q=>obj(q)&&['addW','addH','chamfer'].every(k=>q[k]===undefined||finite(q[k]))&&(q.holes===undefined||Array.isArray(q.holes)&&q.holes.length<=200&&q.holes.every(h=>obj(h)&&finite(h.x)&&finite(h.y)&&finite(h.d)&&h.d>0))&&map(q.corners,c=>Array.isArray(c)&&c.length===2&&c.every(finite))))return false;
  if(isStudio(x.type)){
    const q=x.studio,kind=STUDIO_TYPES.find(t=>t.key===x.type);if(!kind||!obj(q)||typeof q.family!=='string'||!(q.family===kind.studio||kind.studio.startsWith('lib:')&&q.family.startsWith('lib:u-')&&obj(q.model))||!drives(q.drives)||!map(q.options,val)||!map(q.params,val)||!map(q.design,val)||(q.model!==undefined&&!obj(q.model)))return false;
  }else if(x.studio!==undefined)return false;
  return true;
}
const valid=validDefinition;

let items: LibraryItem[] = [];
try { const s = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown; if (Array.isArray(s)) items = s.filter(valid); } catch { /* אין אחסון */ }
const subs = new Set<() => void>();
function put(n: LibraryItem[]): boolean { items = n; subs.forEach((f) => f()); try { localStorage.setItem(KEY, JSON.stringify(n)); return true; } catch { return false; } }

export const shared = () => items;
export const useShared = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, shared);
export const addShared = (x: LibraryItem[]) => put([...items.filter((q) => !x.some((n) => n.id === q.id)), ...x]);
export const dropShared = (id: string) => put(items.filter((x) => x.id !== id));

export const exportLibrary = (all: LibraryItem[]) => download(`ספריית מחברים${LIB_EXT}`, JSON.stringify({ app: 'construction-2027', kind: 'library', version: 1, items: all }, null, 1), 'application/json');
export function parseLibrary(text: string): { ok: LibraryItem[]; bad: number } {
  let o: { app?: string; kind?: string; items?: unknown };
  try { o = JSON.parse(text) as typeof o; } catch { throw new Error('הקובץ אינו קובץ ספרייה תקין'); }
  if (o?.app !== 'construction-2027' || o.kind !== 'library' || !Array.isArray(o.items)) throw new Error('הקובץ אינו ספריית מחברים של התוכנה הזו');
  const ids=new Set<string>(), ok=o.items.filter((x):x is LibraryItem=>{if(!valid(x)||ids.has(x.id))return false;ids.add(x.id);return true}); return { ok, bad: o.items.length - ok.length };
}
export async function importLibrary(): Promise<{ n: number; bad: number } | null> { const f = await pickFile(`${LIB_EXT},.json,application/json`); if (!f) return null; const { ok, bad } = parseLibrary(await f.text()); const added=ok.flatMap(x=>{const old=items.find(y=>y.id===x.id);return !old?[x]:JSON.stringify(old)===JSON.stringify(x)?[]:[{...x,id:uid('lib')}]}); addShared(added); return { n: added.length, bad }; }

/** Preferences backup follows the same approved download route as the library. */
export const exportCuration = (preferences: import('./catalog-curation').CatalogCuration) => download('העדפות ספריית מחברים.k27prefs', JSON.stringify({app:'construction-2027',kind:'catalog-curation',version:1,preferences},null,1),'application/json');
