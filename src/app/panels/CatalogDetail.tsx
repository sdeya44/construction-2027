import type {ConnChoice} from '../../model/types';
import {useCuration,isArchived,isFavorite} from '../catalog-curation';
import {manageCatalog} from '../catalog-management';
import {sourceLabel,type CatalogEntry} from '../connection-catalog';
import type {CatalogContext} from '../catalog-preview';
import {Btn} from '../ui/kit';
import {openFullLibrary} from '../connector';
import {CatalogImage} from './CatalogImage';

/** One detail inspector for browsing in the main library and in the generator. */
export function CatalogDetail({entry,context,choice,onLoad,onDuplicate,onDelete,editor=false,embedded=false,disabled=false}:{entry?:CatalogEntry;context?:CatalogContext;choice:ConnChoice|null;onLoad:()=>void;onDuplicate:()=>void;onDelete:()=>void;editor?:boolean;embedded?:boolean;disabled?:boolean}){
 const prefs=useCuration();
 if(!entry)return <div className="cs-catalog-empty"><h3>בחר מחבר</h3><p>לחץ על פרט כדי להציג תמונה מוגדלת ופעולות.</p></div>;
 const archived=isArchived(prefs,entry.key),favorite=isFavorite(prefs,entry.key),company=entry.source==='company';
 const remove=<Btn kind="danger" disabled={editor&&embedded} title={editor&&embedded?'יש לסגור את הטיוטה לפני מחיקה קבועה של פרט השמור בפרויקט':undefined} onClick={onDelete}>מחק לצמיתות מהספרייה</Btn>;
 return <section className="cs-detail-inspector" aria-label="פרט נבחר">
 <small className="tag">{sourceLabel[entry.source]}</small><h2>{entry.name}</h2><p>{entry.description}</p>
 <CatalogImage key={entry.key} entry={entry} context={context} big/>
 {context&&!choice&&<div className="alert"><b>לא ניתן לטעון למפגש הזה</b><p>{entry.reasonAt(context.site)}</p></div>}
 {entry.provider==='cad'&&<p className="note">נדרש שירות CAD מקומי לחישוב. תמונת קטלוג אינה גאומטריה מחושבת לצומת.</p>}
 {archived?<div className="cs-curation-box"><p className="cs-state-archive">מחבר זה נמצא בארכיון ואינו מוצע לבחירה.</p><Btn kind="main" onClick={()=>manageCatalog(entry.key,'restore')}>שחזר לספרייה הפעילה</Btn>{company&&remove}</div>:<div className="cs-curation-box">
 <Btn kind="main" disabled={!choice||disabled} onClick={onLoad}>{editor?'טען לטיוטה':'עריכה במחולל'}</Btn>
 <div className="cs-curation-actions"><Btn disabled={(!choice&&!company)||disabled} onClick={onDuplicate}>שכפל</Btn><Btn on={favorite} onClick={()=>manageCatalog(entry.key,'favorite')}>{favorite?'★ הסר ממועדפים':'☆ הוסף למועדפים'}</Btn></div>
 <label className="cs-auto-check"><input type="checkbox" checked={!prefs.excluded.includes(entry.key)} onChange={()=>manageCatalog(entry.key,'automatic')}/> כלול בהצעות ובבחירה אוטומטית</label>
 <small className="note">שינוי זה משפיע על מחברים חדשים והצעות, לא על צמתים קיימים.</small>
 <Btn onClick={()=>manageCatalog(entry.key,'archive')}>{company?'העבר לארכיון':'הסר מהספרייה (העבר לארכיון)'}</Btn>
 {company&&remove}
 </div>}
 {editor&&company&&embedded&&<p className="note">מחיקה לצמיתות של פרט משובץ בפרויקט זמינה בספרייה הראשית, לאחר סגירת הטיוטה.</p>}
 {entry.cadId&&!choice&&!archived&&!editor&&<details><summary>תבנית עצמאית שאינה זמינה למודל</summary><Btn small onClick={()=>void openFullLibrary(entry.cadId)}>פתח בתצוגת התאימות של CAD</Btn></details>}
 </section>
}
