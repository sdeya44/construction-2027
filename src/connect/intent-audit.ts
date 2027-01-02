/** Independent measurements on built geometry, not candidate equations. No structural release. */
import {dot,sub,add,scale,len,linePlaneT} from '../core/vec';
import {faceJoint} from './conntype';
import {auditTopology} from './topology-audit';
import {measurePlate} from './plate-metrics';
import {localFrame} from '../geometry/frame';
import type {Site} from './site';
import type {JointBuilder} from './builder';
import type {Vars} from '../core/expr';
export function intentDomain(s:Site):string|null{
 if(!s.main||s.main.role!=='column'||!['beamColumn','brace'].includes(s.family)||s.mate||s.sec2)return 'נתמך כעת: אלמנט I/H יחיד לאגף עמוד I/H';
 const j=faceJoint(s);
 if(!j.s.s.isI||!j.m.s.isI||j.face.kind!=='flange'||Math.abs(j.skew)>.01||Math.abs(j.slope)>30.00001||Math.abs(dot(j.s.f.u,j.ax.Z))<.9999||Math.abs(dot(j.m.f.ex,j.ax.Y))<.9999||Math.abs(j.m.f.ex.z)<.9999)return 'נדרש מפגש במישור אגף עמוד אנכי, I/H עומד, שיפוע עד ±30°';
 return null;
}
export interface IntentAudit {metrics:Vars;issues:string[];checks:{label:string;ok:boolean;detail:string}[]}
export function auditIntent(b:JointBuilder):IntentAudit{
 const base=auditTopology(b,intentDomain),metrics:Vars={},issues=[...base.problems],checks:IntentAudit['checks']=[];
 for(const[k,v]of Object.entries(base.metrics))metrics[k.replace(/^topo\./,'intent.')]=v;
 const row=(key:string,label:string,ok:boolean,detail:string)=>{metrics['intent.'+key]=+ok;checks.push({label,ok,detail});if(!ok)issues.push(label+': '+detail)};
 row('domain','תחום גאומטרי',base.domain,base.domain?'I/H במישור אגף עמוד, ±30°':intentDomain(b.site)??'');
 row('connected','רצף חיבור מתועד',base.connected&&!base.orphan.length,base.edges.map(e=>e.a+' ↔ '+e.b+' ('+e.mode+')').join(' · '));
 row('stackOk','עקיבת שכבות ואחיזה',base.stacks.length>0&&base.stacks.every(s=>s.ok),base.stacks.length+' צירי ברגים');
 const member=b.site.main,fg=member?faceJoint(b.site):undefined;
 let openings=true,webRoot=true,weldOwners=true,rootCount=0,endContact=true;
 const fit=b.cuts.filter(c=>c.memberId===b.site.sec.id&&c.end===b.site.end&&!c.saddle);
 const faceGap=fg&&fit.length===1?dot(sub(fit[0]!.plane.point,fg.O),fg.face.N):NaN;
 if(Number.isFinite(faceGap))metrics['intent.cutGap']=faceGap;
 row('cutPlane','חיתוך קצה בבעלות המחבר',!!fg&&fit.length===1&&Math.abs(dot(fit[0]!.plane.normal,fg.face.N))>0.999999,'מרחק ניצב מהפאה '+(Number.isFinite(faceGap)?faceGap.toFixed(3):'לא זוהה')+' מ״מ');
 for(const p of b.plates){
  const pp=measurePlate(p),points=b.bolts.filter(q=>q.holesIn.includes(p.id));
  if(points.length!==p.holes.length)openings=false;
  for(const q of points){
   const t=linePlaneT(q.p,q.axis,{point:p.o,normal:p.n});if(t===null){openings=false;continue}
   const d=sub(add(q.p,scale(q.axis,t)),p.o),x=dot(d,p.x),y=dot(d,p.y);
   if(p.holes.filter(h=>Math.hypot(x-h.x,y-h.y)<.1&&Math.abs(h.d-q.hole)<.1).length!==1)openings=false;
  }
  if(p.holes.length&&(pp.clearMin===undefined||pp.clearMin<-.000001))openings=false;
  if(p.key==='IW1'||p.key==='IW2'){
   rootCount++;
   if(!fg||!member||p.contour.length!==4){webRoot=false;continue}
   const f=localFrame(member),a=p.contour[0]!,z=p.contour[1]!;
   // Generated vertical root is the first edge of the polygon. Verify the
   // endpoints on the actual finite host face, including both thickness sides.
   for(const v of [a,z])for(const d of [-p.t/2,p.t/2]){
    const P=add(p.o,add(scale(p.x,v[0]),add(scale(p.y,v[1]),scale(p.n,d)))),loc=sub(P,member.start);
    if(Math.abs(dot(sub(P,fg.O),fg.face.N))>.1||Math.abs(dot(loc,f.u))>fg.m.s.b/2+.1||dot(loc,f.ex)<-.1||dot(loc,f.ex)>f.length+.1)webRoot=false;
   }
   const ws=b.welds.filter(w=>w.between.includes(p.id));
   if(!ws.some(w=>w.between.includes(member.id))||ws.some(w=>!w.between.includes(member.id)))weldOwners=false;
  }
  if(p.key==='IE'){
   if(!fg||!member)endContact=false;
   else{
    const f=localFrame(member),faces=[-1,1].map(sign=>dot(sub(add(p.o,scale(p.n,sign*p.t/2)),fg.O),fg.face.N)).sort((a,b)=>a-b);
    if(Math.abs(faces[0]!)>.1||Math.abs(faces[1]!-p.t)>.1)endContact=false;
    for(const a of p.contour){const P=add(p.o,add(scale(p.x,a[0]),scale(p.y,a[1]))),loc=sub(P,member.start);
     if(Math.abs(dot(loc,f.u))>fg.m.s.b/2+.1||dot(loc,f.ex)<-.1||dot(loc,f.ex)>f.length+.1)endContact=false;}
   }
   const ws=b.welds.filter(w=>w.between.includes(p.id));
   if(!ws.some(w=>w.between.includes(b.site.sec.id))||ws.some(w=>!w.between.includes(b.site.sec.id)))weldOwners=false;
  }
 }
 // A double-sided connection has a physical symmetry requirement, not
 // merely a matching variable name. Reflect every vertex about the web plane.
 const pa=b.plates.find(p=>p.key==='IW1'),pb=b.plates.find(p=>p.key==='IW2');
 let symmetric=true;
 if(pa&&pb){
  const f=localFrame(b.site.sec),mirror=(P:typeof pa.o)=>sub(P,scale(f.u,2*dot(sub(P,b.site.sec.start),f.u)));
  symmetric=Math.abs(pa.t-pb.t)<.1&&pa.contour.length===pb.contour.length&&pa.contour.every((q,i)=>{
   const z=pb.contour[i];if(!z)return false;
   const a=add(pa.o,add(scale(pa.x,q[0]),scale(pa.y,q[1]))),d=add(pb.o,add(scale(pb.x,z[0]),scale(pb.y,z[1])));
   return len(sub(mirror(a),d))<.1;
  });
 }
 row('symmetry','סימטריה פיזית של זוג פלטות גוף',symmetric,pa&&pb?'השתקפות כל קודקודי המתאר והעובי ביחס למישור גוף':'לא ישים לפלטה יחידה או פלטת קצה');
 row('endContact','פלטת קצה תואמת לפאת העמוד',endContact,b.plates.some(p=>p.key==='IE')?'מגע מישורי וצלעות בתוך גבולות הפאה':'לא ישים לפלטות גוף');
 if(fg&&fit.length===1){
  const web=b.bolts.filter(q=>q.id.startsWith(b.site.id+'#IB.'));
  if(web.length)metrics['intent.webCutClear']=Math.min(...web.map(q=>dot(sub(q.p,fit[0]!.plane.point),fg.face.N)));
 }
 if(b.bolts.length){metrics['intent.dMin']=Math.min(...b.bolts.map(q=>q.d));metrics['intent.dMax']=Math.max(...b.bolts.map(q=>q.d))}
 if(b.welds.length){metrics['intent.aMin']=Math.min(...b.welds.map(q=>q.a));metrics['intent.aMax']=Math.max(...b.welds.map(q=>q.a))}
 row('holes','התאמת ציר בורג לקדח בפלטה',openings,'מספר, קוטר, מרכז וגבול חומר בפלטות');
 row('root','התאמת קצה פלטת גוף לפאה סופית',webRoot,rootCount?rootCount+' שפות, נקודות קצה בשני צדי העובי':'לא ישים לפלטת קצה');
 row('weldOwners','בעלות רשומות ריתוך',weldOwners,'ריתוך פלטת גוף לנושא / פלטת קצה למחובר בלבד; לא בדיקת רציפות פיזית או גישה');
 return{metrics,issues,checks};
}
