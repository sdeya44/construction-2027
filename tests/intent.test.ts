import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {parseIntent,DEMO_INTENT,runIntent,acceptedIntent,actualScenario} from '../src/app/intent';
import {auditIntent} from '../src/connect/intent-audit';
const fixture=()=>{const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:6000}},{id:'B',role:'beam',profile:'IPE300',a:{x:0,y:0,z:2600},b:{x:4500,y:0,z:2600}}];p.joints={'B:a':{type:'fin'}};return p};
describe('intent compiler',()=>{
 it('parses every clause and rejects omitted, conflicting or unsupported intent',()=>{
  const s=parseIntent(DEMO_INTENT);expect(s.structure).toBe('web2');expect(s.pitch).toEqual([55,65]);expect(()=>parseIntent(DEMO_INTENT+'; ללא ריתוך')).toThrow();expect(()=>parseIntent(DEMO_INTENT+'; עובי 12')).toThrow();expect(()=>parseIntent('זוג פלטות גוף')).toThrow();expect(()=>parseIntent(DEMO_INTENT.replace('ברגים M16','ברגים M99'))).toThrow();
 });
 it('constructs and measures identical parametric choice over profile and angle changes',async()=>{
  const p=fixture(),m=derive(p),s={...parseIntent(DEMO_INTENT),stiff:'no' as const,thickness:[8],rows:[3],pitch:[55]};
  const scenes=[actualScenario(m.joints.get('B:a')!),{sec:'IPE330',main:'HEB340',angle:20},{sec:'IPE270',main:'HEB300',angle:-15}];
  const before=JSON.stringify(p);const r=await runIntent(p,m,'B:a',s,scenes);
  console.log('RESULT',JSON.stringify(r.rows.map(x=>({id:x.candidate.id,trials:x.trials.map(t=>({scenario:t.scenario,ok:t.ok,issues:t.issues,mass:t.mass,bolts:t.bolts,rules:t.rules?.filter(q=>!q.ok)}))}))));
  expect(r.complete).toBe(true);expect(r.done).toBe(3);expect(JSON.stringify(p)).toBe(before);expect(r.rows[0]?.ok).toBe(true);
  const c=acceptedIntent(r,r.rows[0]!.candidate.id,p,m);expect(c.comps?.length).toBe(3);expect(c.endFits).toHaveLength(1);expect(c.constraints?.some(r=>!!r.relation)).toBe(true);
  expect(()=>acceptedIntent(r,r.rows[0]!.candidate.id,{...p},m)).toThrow();
  const changed=structuredClone(p);changed.joints['B:a']=c;const b=derive(changed).joints.get('B:a')!.b!;
  expect(auditIntent(b).issues).toEqual([]);
  const q={...b,bolts:b.bolts.map((bolt,i)=>i?bolt:{...bolt,holesIn:bolt.holesIn.slice(0,1)})} as typeof b;expect(auditIntent(q).metrics['intent.stackOk']).toBe(0);
  const wrong={...b,plates:b.plates.map(pl=>pl.key==='IW2'?{...pl,contour:pl.contour.map(([x,y]):[number,number]=>[x+2,y])}:pl)} as typeof b;expect(auditIntent(wrong).metrics['intent.symmetry']).toBe(0);
  const hole={...b,plates:b.plates.map(pl=>pl.key==='IW1'?{...pl,holes:pl.holes.map((h,i)=>i?h:{...h,x:h.x+2})}:pl)} as typeof b;expect(auditIntent(hole).metrics['intent.holes']).toBe(0);
 },120000);
});

describe('candidate search, rejection and persistence',()=>{
 it('composes independent interface branches under fixed requirements, rejecting impossible choices',async()=>{
  const p=fixture(),m=derive(p),s={...parseIntent(DEMO_INTENT),structure:'auto' as const,stiff:'auto' as const,thickness:[8,15],rows:[2],pitch:[55]};
  const scenes=[actualScenario(m.joints.get('B:a')!),{sec:'IPE330',main:'HEB340',angle:20}];
  const r=await runIntent(p,m,'B:a',s,scenes);
  console.log('PORT',JSON.stringify(r.rows.map(x=>({id:x.candidate.id,ok:x.ok,problems:x.trials.map(t=>t.issues)}))));
  expect(r.complete).toBe(true);expect(r.done).toBe(24);expect(r.rows.some(q=>q.candidate.layout==='web1'&&q.ok)).toBe(true);expect(r.rows.some(q=>q.candidate.layout==='web2'&&q.candidate.stiff&&q.ok)).toBe(true);
  expect(r.rows.filter(q=>q.candidate.layout==='end'&&q.candidate.t===8).every(q=>!q.ok)).toBe(true);
  expect(r.rows.some(q=>q.candidate.layout==='end'&&q.candidate.t===15&&q.ok)).toBe(true);
  const a=new AbortController(),partial=await runIntent(p,m,'B:a',s,scenes,a.signal,d=>{if(d===1)a.abort()});expect(partial.complete).toBe(false);expect(()=>acceptedIntent(partial,'anything',p,m)).toThrow();
 },120000);
 it('blocks an impossible profile/angle scenario and excessive minimum bolt demand',async()=>{
  const p=fixture(),m=derive(p),s={...parseIntent(DEMO_INTENT),stiff:'no' as const,thickness:[8],rows:[2],pitch:[55],minBolts:5};
  const scenes=[actualScenario(m.joints.get('B:a')!),{sec:'RHS100x50x4',main:'HEB300',angle:25}];
  const r=await runIntent(p,m,'B:a',s,scenes);
  expect(r.rows[0]?.ok).toBe(false);expect(r.rows[0]?.trials.every(q=>!q.ok)).toBe(true);
  expect(()=>acceptedIntent(r,r.rows[0]!.candidate.id,p,m)).toThrow();
 });
 it('requires a fresh, no-force project before loading a verified proposal',async()=>{
  const p=fixture();p.loads['B:a']={C:0,T:0,V:20,M:0,Mr:0};const m=derive(p),s={...parseIntent(DEMO_INTENT),stiff:'no' as const,thickness:[8],rows:[2],pitch:[55]};
  const r=await runIntent(p,m,'B:a',s,[actualScenario(m.joints.get('B:a')!)]);
  expect(r.rows[0]?.ok).toBe(true);expect(()=>acceptedIntent(r,r.rows[0]!.candidate.id,p,m)).toThrow();
 });
});
import {writeFileSync} from 'node:fs';
it('verifies reusable complex definition over 3 real joints and exports demonstration',async()=>{
 const p=fixture(),m=derive(p),s={...parseIntent(DEMO_INTENT),stiff:'yes' as const,thickness:[10],rows:[3],pitch:[55]};
 const scenes=[actualScenario(m.joints.get('B:a')!),{sec:'IPE330',main:'HEB340',angle:20},{sec:'IPE270',main:'HEB300',angle:-15}];
 const result=await runIntent(p,m,'B:a',s,scenes);
 expect(result.rows[0]?.ok,JSON.stringify(result.rows[0]?.trials.map(t=>t.issues))).toBe(true);
 const choice=acceptedIntent(result,result.rows[0]!.candidate.id,p,m),starter=structuredClone(p);starter.meta.name='KAYAN 3.0 | מחולל כוונת תכנון';
 const built=newProject();built.meta.name='KAYAN 3.0 | אותה הגדרה בשלושה חתכים ושיפועים';
 for(const [i,sc] of scenes.entries()){
  const C='C'+i,B='B'+i,y=i*7000,r=sc.angle*Math.PI/180;
  built.elements.push({id:C,role:'column',profile:sc.main,a:{x:0,y,z:0},b:{x:0,y,z:6000}},{id:B,role:'beam',profile:sc.sec,a:{x:0,y,z:2600},b:{x:4500*Math.cos(r),y,z:2600+4500*Math.sin(r)}});
  built.joints[B+':a']=structuredClone(choice);
 }
 const mm=derive(built);
 for(const i of [0,1,2]){const j=mm.joints.get('B'+i+':a');expect(j?.b).toBeTruthy();expect(j?.problems).toEqual([]);expect(j?.b?.plates).toHaveLength(6);expect(j?.b?.bolts).toHaveLength(3);expect(auditIntent(j!.b!).issues).toEqual([])}
 if(process.env.KAYAN_WRITE_DEMO==='1'){writeFileSync('examples/design-intent.k27',JSON.stringify(starter,null,2));writeFileSync('examples/design-intent-built.k27',JSON.stringify(built,null,2));}
},120000);
