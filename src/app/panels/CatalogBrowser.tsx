import {useCuration,isArchived,isFavorite,allowedForAutomatic} from '../catalog-curation';
import {useMemo,useState} from 'react';
import type {Site} from '../../connect/site';
import {connectionCatalog,matchesCatalog,sourceLabel,type CatalogEntry,type CatalogSource} from '../connection-catalog';
import {CatalogImage} from './CatalogImage';
import type {CatalogContext} from '../catalog-preview';
import type {LibraryItem} from '../../model/types';
/** Shared filtering/list for standalone library and in-editor template selection. */
export function CatalogBrowser({company,site,onPick,selected,allowAll=true,preview,manage=true,current}:{company:LibraryItem[];site?:Site;onPick:(e:CatalogEntry)=>void;selected?:string;allowAll?:boolean;manage?:boolean;preview?:CatalogContext;current?:string}){
 const prefs=useCuration(),[view,V]=useState<'active'|'favorites'|'archived'>('active');
 const [query,Q]=useState(''),[source,S]=useState<'all'|CatalogSource>('all'),[scope,C]=useState<'fit'|'all'>(site?'fit':'all'),[limit,L]=useState(24);
 const entries=useMemo(()=>connectionCatalog(company),[company]);
 const filtered=useMemo(()=>entries.filter(e=>(view==='archived'?isArchived(prefs,e.key):!isArchived(prefs,e.key)&&(view!=='favorites'||isFavorite(prefs,e.key)))&&matchesCatalog(e,query,source)&&(view==='archived'||scope==='all'||!!site&&!e.reasonAt(site))).sort((a,b)=>Number(isFavorite(prefs,b.key))-Number(isFavorite(prefs,a.key))),[entries,query,source,scope,site,prefs,view]);
 const activeCount=entries.filter(e=>!isArchived(prefs,e.key)).length,archivedCount=entries.length-activeCount,favoriteCount=entries.filter(e=>!isArchived(prefs,e.key)&&isFavorite(prefs,e.key)).length;
 return <section className="cs-catalog">
  <nav className="cs-curation-tabs" aria-label="מצב הספרייה"><button type="button" aria-pressed={view==='active'} onClick={()=>{V('active');L(24)}}>פעילים ({activeCount})</button><button type="button" aria-pressed={view==='favorites'} onClick={()=>{V('favorites');L(24)}}>מועדפים ({favoriteCount})</button>{manage&&<button type="button" aria-pressed={view==='archived'} onClick={()=>{V('archived');S('all');Q('');L(24)}}>ארכיון ({archivedCount})</button>}</nav>
  {view==='archived'&&<p className="cs-archive-note">מחברים שהוסרו מהספרייה הפעילה. בחר מחבר כדי לשחזר אותו. חיבורים שכבר הוחלו בפרויקט נשמרים.</p>}
  <div className="cs-catalog-tools"><input className="txt" type="search" aria-label="חיפוש מחבר מאוחד" placeholder="חפש שם מחבר, פרופיל או סוג…" value={query} onChange={e=>{Q(e.target.value);L(24)}}/>
   <select aria-label="מקור המחבר" value={source} onChange={e=>{S(e.target.value as typeof source);L(24)}}><option value="all">כל המקורות</option>{Object.entries(sourceLabel).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select>
   {site&&allowAll&&view!=='archived'&&<select aria-label="התאמה למפגש" value={scope} onChange={e=>{C(e.target.value as typeof scope);L(24)}}><option value="fit">מתאימים למפגש</option><option value="all">כל המחברים</option></select>}
  </div>
  <div className="cs-catalog-count"><b>{filtered.length} מחברים</b><span>מתוך {entries.length} הגדרות ורשומות · התאמה ראשונית בלבד</span></div>
  <div className="cs-catalog-grid">{filtered.slice(0,limit).map(e=>{const why=site?e.reasonAt(site):null;return <button className={'cs-catalog-card '+(selected===e.key?'active':'')} key={e.key} data-catalog-key={e.key} onClick={()=>onPick(e)} aria-pressed={selected===e.key} type="button">
    <CatalogImage entry={e} context={preview}/>
    <div><small>{sourceLabel[e.source]} {isFavorite(prefs,e.key)&&<span className="cs-star" aria-label="מועדף">★</span>}</small><b>{e.name}</b><span>{e.description}</span><em className={why?'cs-no-fit':'cs-fit'}>{why??(site?'מתאים ראשונית':'בחר מפגש לבדיקה')}</em>{current===e.key&&<small className="cs-state-current">בשימוש בצומת</small>}{isArchived(prefs,e.key)?<small className="cs-state-archive">בארכיון</small>:!allowedForAutomatic(prefs,e.key)&&<small className="cs-state-manual">בחירה ידנית בלבד</small>}{e.provider==='cad'&&<small>חישוב באמצעות שירות CAD</small>}</div>
   </button>})}</div>
  {!filtered.length&&<p className="note">{view==='archived'?'הארכיון ריק או שאין התאמה לחיפוש.':view==='favorites'?'אין מועדפים תואמים. סמן מחבר כמועדף בספרייה.':'לא נמצאו מחברים. ניתן לשנות סינון או לבחור מפגש אחר.'}</p>}
  {filtered.length>limit&&<button className="btn" onClick={()=>L(n=>n+24)}>הצג עוד ({filtered.length-limit})</button>}
 </section>
}
