import {useMemo} from 'react';
import {catalogPicture,type CatalogContext} from '../catalog-preview';
import type {CatalogEntry} from '../connection-catalog';
import {DetailPic} from './DetailPic';

/** Same visual in the catalog card and the selection inspector. */
export function CatalogImage({entry,context,big=false}:{entry:CatalogEntry;context?:CatalogContext;big?:boolean}){
 const picture=useMemo(()=>catalogPicture(entry,context),[entry,context]);
 const caption=picture.kind==='snapshot'?(entry.imageReference?'תמונת דוגמה של תבנית המקור':'תמונת קטלוג'):picture.kind==='geometry'?picture.example?'דוגמה על חתכים מתאימים':'הדמיה לפי המפגש הנבחר':'תמונה אינה זמינה';
 return <div className={'cs-preview '+(big?'cs-preview-big':'')} data-preview-kind={picture.kind} data-preview-example={picture.kind==='geometry'&&picture.example?'true':'false'}>
 {picture.kind==='snapshot'?<img loading={big?'eager':'lazy'} src={picture.url} alt={entry.name}/>:picture.kind==='geometry'?<DetailPic key={entry.key} local={picture.context.local} id={picture.context.id} choice={picture.choice} alt={entry.name} big={big} exact/>:<div className="cs-catalog-symbol">{entry.provider==='cad'?'נדרש שירות CAD':'אין דוגמה זמינה'}</div>}
 <small className="cs-preview-caption">{caption}</small>
 </div>
}
