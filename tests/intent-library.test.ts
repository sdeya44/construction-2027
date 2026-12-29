import {it,expect} from 'vitest';
import {readFileSync,writeFileSync} from 'node:fs';
import {derive} from '../src/connect/engine';
import {parseLibrary} from '../src/app/library';
import {runIntent,parseIntent,DEMO_INTENT,actualScenario} from '../src/app/intent';
import type {LibraryItem,Project} from '../src/model/types';
it('exports a real reusable library of generated definitions, not previews',async()=>{
 const p=JSON.parse(readFileSync('examples/design-intent.k27','utf-8')) as Project,m=derive(p);
 const s={...parseIntent(DEMO_INTENT),structure:'auto' as const,stiff:'yes' as const,thickness:[15],rows:[2],pitch:[55]};
 const r=await runIntent(p,m,'B:a',s,[actualScenario(m.joints.get('B:a')!),{sec:'IPE330',main:'HEB340',angle:20},{sec:'IPE270',main:'HEB300',angle:-15}]);
 const items:LibraryItem[]=r.rows.filter(q=>q.ok).map(q=>({...q.candidate.choice,id:'demo-'+q.candidate.id,family:'beamColumn',name:q.candidate.choice.label!}));
 expect(items).toHaveLength(3);
 const built=JSON.parse(readFileSync('examples/design-intent-built.k27','utf-8')) as Project,choice=built.joints['B0:a']!;
 items.push({...choice,id:'demo-complex-web2',name:'זוג פלטות גוף + שתי זוגות צלעות + 3 ברגים',family:'beamColumn'});
 const file=JSON.stringify({app:'construction-2027',kind:'library',version:1,items},null,2),parsed=parseLibrary(file);
 expect(parsed.bad).toBe(0);expect(parsed.ok.length).toBe(4);expect(parsed.ok.every(q=>q.endFits?.length===1&&q.constraints?.some(r=>String(r.expr).includes('intent.')))).toBe(true);
 if(process.env.KAYAN_WRITE_LIBRARY==='1')writeFileSync('examples/design-intent.k27lib',file);
},120000);
