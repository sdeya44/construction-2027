import {useMemo} from 'react';
import {derive} from '../../connect/engine';
import {useStore,setUi,syncCatalogPolicy} from '../store';
import {ArchitectStudio} from './ArchitectStudio';
/** All editor routes use one transactional workbench; sample projects never enter app state. */
export function ConnectionEditorHost(){
 const request=useStore(s=>s.ui.connectionEditor),p=useStore(s=>s.p),m=useStore(s=>s.m);
 const model=useMemo(()=>request?.sample?derive(request.sample,true):null,[request?.sample]);
 if(!request)return null;
 const j=(model??m).joints.get(request.id);
 if(!j)return <div className="alert bad" role="alert">הצומת אינו קיים. <button onClick={()=>setUi({connectionEditor:null})}>סגירה</button></div>;
 return <ArchitectStudio key={request.id+(request.sample?'sample':'project')} j={j} initialChoice={request.choice} templateId={request.templateId} sample={request.sample&&model?{p:request.sample,m:model}:undefined} origin={p} onClose={()=>{setUi({connectionEditor:null});syncCatalogPolicy()}}/>;
}
