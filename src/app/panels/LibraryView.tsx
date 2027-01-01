import {useCuration,changeCuration,isArchived,parseCuration} from '../catalog-curation';
import {updateCatalogPrefs} from '../catalog-management';
import {pickFile} from '../files';
import {useMemo,useState} from 'react';
import {KIND_LABEL,PROFILES,relation,relationAt,relationsOf,RELATIONS,sample,targetsOf,type Kind,type Target} from '../../connect/arrange';
import {aroundJoint,hasForces,usable} from '../../connect/design';
import {derive,type JointState} from '../../connect/engine';
import type {Project,ConnChoice} from '../../model/types';
import {get,setUi,useStore,openConnectionEditor,toast,type LibView} from '../store';
import {Btn,ProfilePick} from '../ui/kit';
import {CatalogDetail} from './CatalogDetail';
import {CatalogBrowser} from './CatalogBrowser';
import {connectionCatalog,mergeCompany} from '../connection-catalog';
import {useShared,exportLibrary,importLibrary,exportCuration} from '../library';
import {ownConnectors,loadOwnChoice,probeConnector,type OwnConnector} from '../connector';
import {connType} from '../../connect/registry';
import {saveDetail,deleteLibrary} from '../actions';
import {uid} from '../../core/ids';

/** פתיחת הספרייה. מצומת בפרויקט: כל הבחירות כבר מלאות, והפרטים נבדקים עם הכוחות שלו */
export function openLibrary(jointId: string | null = null) {
  const j = jointId ? get().m.joints.get(jointId) : undefined, r = j ? relationAt(j.site) : relation('beamColF'), like = j ?? [...get().m.joints.values()].find((x) => x.family === r.family && relationAt(x.site).key === r.key);
  setUi({ ws:'joints', connectionEditor:null, lib: { rel: r.key, pa: like?.site.sec.profile ?? r.pa, pb: like ? like.site.main?.profile ?? '' : r.pb, jointId: j?.id ?? null }, partId: null });
}
const ICON: Record<string, string> = {
  column: 'M16 3H28M16 29H28M22 3V29', beam: 'M4 10H40M4 22H40M4 10V22M40 10V22', purlin: 'M12 26H24V6H34', brace: 'M8 28L36 4', web: 'M4 6H40M4 28H40M8 28L22 6L36 28', fly: 'M6 6H38M22 6L10 28', hang: 'M6 6H38M6 26H38M22 6V26', found: 'M10 14H34V28H10ZM22 4V14', chord: 'M4 26H40M12 26L22 8L32 26',
  base: 'M22 2V24M12 24H32M6 30H38', cap: 'M4 9H40M22 9V30', colSplice: 'M22 2V14M22 18V30M16 14H28M16 18H28', beamColF: 'M12 2V30M18 2V30M18 16H40', beamColW: 'M6 4H38M6 28H38M22 4V28M22 16H40', beamBeam: 'M12 2V30M12 16H40', splice: 'M4 16H20M24 16H40M20 8V24M24 8V24', apex: 'M4 24L22 9L40 24M22 4V16', beamOver: 'M4 11H40M22 15V30M16 15H28',
  purlinBeam: 'M4 10H40M22 15V30M14 15H30', purlinBeam2: 'M4 10H20M24 10H40M22 15V30M14 15H30', girtCol: 'M14 2V30M20 2V30M26 10V22M26 10H32M26 22H32', purlinSplice: 'M4 16H26M18 20H40', braceCol: 'M10 2V30M10 26L38 4', braceBeam: 'M4 6H40M10 6L36 30', cross: 'M6 4L38 28M38 4L6 28', flyPurlin: 'M4 8H40M22 8L10 28', flyBeam: 'M6 24H38M14 24L34 4', hangPurlin: 'M4 8H40M22 8V30', hangBeam: 'M4 6H40M4 12H40M22 12V30',
};
const Icon = ({ k }: { k: string }) => <svg viewBox="0 0 44 32" aria-hidden><path d={ICON[k] ?? ''} /></svg>;
const KINDS = [...new Set(RELATIONS.map((r) => r.a))];

interface Base { local: Project; id: string | null; joint: JointState | null; loaded: boolean }
/** הצומת שעליו מוצגים הפרטים: הצומת עצמו מהפרויקט, או דוגמה עם הפרופילים שנבחרו */
function useBase(v: LibView): Base {
  const p = useStore((s) => s.p), m = useStore((s) => s.m), own = v.jointId ? m.joints.get(v.jointId) : undefined;
  return useMemo((): Base => {
    if (own) { const local = aroundJoint(usable(m, own) ? p : { ...p, forces: null }, own); return { local, id: own.id, joint: own, loaded: hasForces(p, own.id, usable(m, own)) }; }
    try { const s = sample(relation(v.rel), v.pa, v.pb, p); return { ...s, joint: s.id ? derive(s.local, true).joints.get(s.id) ?? null : null, loaded: false }; } catch { return { local: p, id: null, joint: null, loaded: false }; }
  }, [own, v.rel, v.pa, v.pb, p.settings, p.basis]);
}


export function LibraryView({v}:{v:LibView}){
 const prefs=useCuration(),p=useStore(s=>s.p),m=useStore(s=>s.m),shared=useShared(),company=useMemo(()=>mergeCompany(p.library,shared),[p.library,shared]),base=useBase(v),r=relation(v.rel);
 const [picked,P]=useState(''),[own,O]=useState<OwnConnector[]>([]),[loading,L]=useState(false),[error,E]=useState('');
 const entries=useMemo(()=>connectionCatalog(company),[company]);
 const cur=entries.find(e=>e.key===picked),j=base.joint,choice=cur&&j?cur.choiceAt(j.site):null,archived=!!cur&&isArchived(prefs,cur.key);
 const context=useMemo(()=>base.id&&j?{local:base.local,id:base.id,site:j.site}:undefined,[base,j]);
 /* הפרט שכבר מוחל בצומת: לפי שם ההגדרה, ואם אין לה שם לפי הסוג */
 const inUse=j?.type?(j.choice?.label&&entries.find(e=>e.name===j.choice!.label)?.key)||'type:'+j.type.key:undefined;
 const remove=()=>{if(!cur||cur.source!=='company')return;if(!window.confirm('למחוק את פרט החברה מהספרייה ומהפרויקט הנוכחי? הגדרות שכבר הוחלו בצמתים ועותקים בקובצי פרויקט קודמים לא יימחקו.'))return;updateCatalogPrefs(changeCuration(prefs,cur.key,'archive'),'הפרט הוסר מהספרייה');deleteLibrary(cur.key.slice(4));P('')};
 const duplicate=()=>{if(!cur||archived)return;const own=cur.source==='company'?company.find(x=>x.id===cur.key.slice(4)):undefined;if(own){const copy={...structuredClone(own),id:uid('lib'),name:own.name+' (עותק)'};saveDetail(copy);P('lib:'+copy.id);return}if(choice){open({...structuredClone(choice),label:cur.name+' (עותק)'})}};
 const backupPrefs=()=>exportCuration(prefs);
 const restorePrefs=async()=>{try{const f=await pickFile('.k27prefs,.json,application/json');if(!f)return;const q=JSON.parse(await f.text());if(q?.app!=='construction-2027'||q.kind!=='catalog-curation'||q.version!==1||!q.preferences||typeof q.preferences!=='object')throw Error('קובץ העדפות לא תקין');if(window.confirm('להחליף את העדפות הספרייה המקומיות בהעדפות מהגיבוי? צמתים קיימים לא ישתנו.'))updateCatalogPrefs({...parseCuration(q.preferences),autoConfigured:true},'העדפות הספרייה יובאו')}catch(e){E((e as Error).message)}};
 const set=(rel:string)=>{const q=relation(rel),had=[...m.joints.values()].find(x=>x.family===q.family&&relationAt(x.site).key===rel);P('');setUi({lib:{rel,pa:had?.site.sec.profile??q.pa,pb:had?had.site.main?.profile??'':q.pb,jointId:null}})};
 const prof=(x:Partial<LibView>)=>{P('');setUi({lib:{...v,...x,jointId:null}})};
 const open=(c:ConnChoice,templateId?:string)=>{if(!base.id||!j)return;openConnectionEditor(base.id,c,v.jointId?undefined:base.local,templateId)};
 const Pick=({k,on,f}:{k:Kind|Target;on:boolean;f:()=>void})=><button type="button" aria-pressed={on} onClick={f}><Icon k={k}/>{KIND_LABEL[k]}</button>;
 const loadPersonal=async()=>{L(true);E('');try{if(!await probeConnector())throw Error('שירות CAD אינו מחובר');O(await ownConnectors())}catch(e){E((e as Error).message)}finally{L(false)}};
 const importOwn=async(x:OwnConnector)=>{try{const c=await loadOwnChoice(x),t=connType(c.type);if(!t?.families[0])throw Error('אין מסלול שילוב במודל');saveDetail({...c,id:uid('lib'),name:x.name,family:t.families[0]});toast('הפרט הועתק לספרייה המאוחדת. נדרשת בדיקה לפני שימוש.')}catch(e){E((e as Error).message)}};
 return <section className="lib cs-library" aria-label="ספריית המחברים">
 <aside className="lib-q"><header><h2>ספריית מחברים</h2><Btn small onClick={()=>setUi({lib:null})}>סגירה</Btn></header>
 <label className="cs-project-target">צומת בפרויקט<select aria-label="צומת בפרויקט" value={v.jointId??""} onChange={e=>{P("");openLibrary(e.target.value||null)}}><option value="">דוגמה עצמאית</option>{[...m.joints.values()].map(q=><option key={q.id} value={q.id}>{q.id} · {relationAt(q.site).name} · {q.site.sec.profile}</option>)}</select></label><h3>האלמנט שמתחבר</h3><div className="kinds" role="group" aria-label="האלמנט שמתחבר">{KINDS.map(k=><Pick key={k} k={k} on={k===r.a} f={()=>set(relationsOf(k,targetsOf(k)[0]!)[0]!.key)}/>)}</div>
 <h3>מתחבר אל</h3><div className="kinds" role="group" aria-label="מתחבר אל">{targetsOf(r.a).map(k=><Pick key={k} k={k} on={k===r.b} f={()=>set(relationsOf(r.a,k)[0]!.key)}/>)}</div>
 <h3>צורת המפגש</h3><div className="rels" role="group" aria-label="צורת המפגש">{relationsOf(r.a,r.b).map(q=><button key={q.key} type="button" aria-pressed={q.key===r.key} onClick={()=>set(q.key)}><Icon k={q.key}/>{q.name}</button>)}</div>
 <h3>פרופילים</h3><ProfilePick label={KIND_LABEL[r.a]} value={v.pa} families={PROFILES[r.a]} onChange={pa=>prof({pa})}/>{r.b!=='found'&&<ProfilePick label={r.a===r.b?KIND_LABEL[r.b]+' שנייה':KIND_LABEL[r.b]} value={v.pb} families={PROFILES[r.b]} onChange={pb=>prof({pb})}/>}
 <div className="cs-company-tools"><h3>פרטי החברה</h3><Btn small disabled={!company.length} onClick={()=>exportLibrary(company)}>ייצוא ספרייה</Btn><Btn small onClick={()=>void importLibrary().then(a=>{if(a)toast('נוספו '+a.n+' הגדרות · נפסלו '+a.bad)}).catch(e=>E(e.message))}>ייבוא ספרייה</Btn><details><summary>גיבוי העדפות הספרייה</summary><div><Btn small onClick={backupPrefs}>ייצוא העדפות</Btn><Btn small onClick={()=>void restorePrefs()}>ייבוא העדפות</Btn></div><p className="note">העדפות נפרדות מהגדרות המחברים.</p></details><details><summary>ייבוא מהשירות הישן</summary><Btn small disabled={loading} onClick={()=>void loadPersonal()}>{loading?'טוען…':'טען פרטי משתמש'}</Btn>{own.map(o=><div key={o.id}><span>{o.name}</span><Btn small disabled={!connType('s.lib.'+o.base)} onClick={()=>void importOwn(o)}>ייבא</Btn></div>)}</details>{error&&<p className="bad-t">{error}</p>}</div>
 </aside>
 <main className="lib-m"><header className="cs-library-head"><div><h2>{KIND_LABEL[r.a]} אל {KIND_LABEL[r.b]}</h2><p>{r.name} · {v.jointId?'צומת בפרויקט':'סביבת ניסיון עצמאית, אינה משנה את הפרויקט'}</p></div><Btn kind="main" disabled={!j} onClick={()=>open({type:'custom',label:'מחבר חדש',params:{gap:10}})}>+ מחבר חדש</Btn></header>
 {j?<CatalogBrowser manage key={v.rel+'|'+v.pa+'|'+v.pb+'|'+v.jointId} company={company} site={j.site} preview={context} current={v.jointId?inUse:undefined} selected={picked} onPick={e=>P(e.key)}/>
 :<div className="alert" role="status"><b>אין עדיין פרט מוכן לסידור הזה</b><p>התוכנה אינה מזהה צומת בין האלמנטים האלה בפרופילים שנבחרו, ולכן אין למה להתאים מחבר. בחר סידור או פרופילים אחרים.</p></div>}
 </main>
 <aside className="lib-d"><div className="lib-b"><CatalogDetail entry={cur} context={context} choice={choice??null} onLoad={()=>{if(cur&&choice)open(choice,cur.source==='company'?cur.key.slice(4):undefined)}} onDuplicate={duplicate} onDelete={remove}/></div></aside>
 </section>
}
