import {changeCuration,getCuration,putCuration,type CatalogCuration} from './catalog-curation';
import {get,toast,syncCatalogPolicy} from './store';
export type CatalogAction='archive'|'restore'|'favorite'|'automatic';
export function updateCatalogPrefs(next:CatalogCuration,message:string){
 const saved=putCuration(next);
 if(!get().ui.connectionEditor)syncCatalogPolicy();
 toast(saved?message:message+' · האחסון חסום, ההעדפה נשמרה להפעלה הנוכחית בלבד',!saved);
}
export function manageCatalog(key:string,action:CatalogAction){
 updateCatalogPrefs(changeCuration(getCuration(),key,action),action==='archive'?'המחבר הועבר לארכיון, הצמתים הקיימים לא שונו':action==='restore'?'המחבר שוחזר לספרייה הפעילה':action==='favorite'?'המועדפים עודכנו':'העדפת הבחירה האוטומטית עודכנה');
}
