import {workshopReview,sheetPreview} from './workshop-review';
import { PDFDocument,StandardFonts,rgb,type PDFPage,type PDFFont } from 'pdf-lib';
import { strToU8,zipSync } from 'fflate';
import { assertCoreReview,REVIEW_STATUS,type CoreReview,type PartReview,type ReviewSection } from './core-review';
import {dot,sub,type Vec3} from '../core/vec';

const clean=(s:string)=>s.replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,100);
const ascii=(s:string)=>s.replace(/[^\x20-\x7e]/g,'_').slice(0,120);
const num=(v:number,d=3)=>Number(v.toFixed(d)).toString();
export const loopArea=(p:[number,number][])=>p.reduce((a,q,i)=>{const r=p[(i+1)%p.length]!;return a+q[0]*r[1]-q[1]*r[0]},0)/2;
export const loopBounds=(p:[number,number][])=>({x0:Math.min(...p.map(q=>q[0])),x1:Math.max(...p.map(q=>q[0])),y0:Math.min(...p.map(q=>q[1])),y1:Math.max(...p.map(q=>q[1]))});
export type Bounds={x0:number;x1:number;y0:number;y1:number};
export function sectionBounds(s:ReviewSection):Bounds{const p=s.loops.flat();return loopBounds(p)}
/** A common coordinate system for review only. Detail zoom chooses the
 * closest end for a long part, driven by actual material geometry/datum. */
export function sectionDetail(q:PartReview,s:ReviewSection):Bounds|undefined{
 const b=sectionBounds(s),span=b.x1-b.x0;if(span<400||s.kind==='verified-flat'||s.kind==='unverified-flat'||s.id==='cross')return;
 // The physical tool origins are encoded in the local operation key; use
 // resolved operation geometry (not the projected bbox) only to frame a view.
 const meta=JSON.parse(q.geometryKey) as {ops:{origin:number[];x:number[];y:number[];n:number[];contour:[number,number][];depth:number}[]};
 const transform=(v:number[],axis:Vec3)=>v[0]!*dot(q.frame.x,axis)+v[1]!*dot(q.frame.y,axis)+v[2]!*dot(q.frame.n,axis);
 const offset=dot(sub(q.frame.origin,s.axes.origin),s.axes.x);
 const points=meta.ops.flatMap(o=>o.contour.flatMap(([x,y])=>[-o.depth/2,o.depth/2].map(z=>offset+transform(o.origin,s.axes.x)+x*transform(o.x,s.axes.x)+y*transform(o.y,s.axes.x)+z*transform(o.n,s.axes.x))));
 const lo=Math.max(b.x0,Math.min(...points)-40),hi=Math.min(b.x1,Math.max(...points)+40);
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi-lo<1||hi-lo>=span*.95)return;
 return {x0:lo,x1:hi,y0:b.y0,y1:b.y1};
}
const guard=(r:CoreReview,q:PartReview)=>{assertCoreReview(r);if(!r.parts.includes(q))throw Error('חלק אינו שייך לתיק המאומת')};
function safeLabel(r:CoreReview,q:PartReview){const item=workshopReview(r).parts.find(t=>t.member===q.id)!;return ascii(item.mark+' / '+item.assembly+(item.provisional?' (temp)':'')+' | '+q.id+' | '+q.profile+' | '+q.material+' | Rev '+r.revision)}
/** Data-only review: all mesh points and loops retain mm and their frame.
 * No implicitly converted center coordinate, kerf or circular approximation. */
export function reviewJson(r:CoreReview):string{
 assertCoreReview(r);return JSON.stringify({schema:'kayan-core-review/1',units:{length:'mm',area:'mm2',volume:'mm3',mass:'kg'},...r,parts:r.parts.map(q=>({...q,sections:q.sections.map(s=>({...s,loops:s.loops.map((vertices,i)=>({index:i+1,signedArea:loopArea(vertices),bounds:loopBounds(vertices),vertices}))}))}))},null,2)
}
export function reviewObj(r:CoreReview,q:PartReview):string{
 guard(r,q);const v=q.mesh.verts,t=q.mesh.faces,out=['# '+REVIEW_STATUS,'# mm, part local X U N','# '+safeLabel(r,q),'o '+clean(q.id)];
 for(let i=0;i<v.length;i+=3)out.push('v '+v.slice(i,i+3).map(n=>num(n,9)).join(' '));
 for(let i=0;i<t.length;i+=3)out.push('f '+t.slice(i,i+3).map(n=>n+1).join(' '));return out.join('\n')+'\n';
}
/** Geometric review DXF only for a proven constant-thickness extrusion. No
 * code path writes it from an unverified plate or profile; no machine layer. */
export function reviewFlatDxf(r:CoreReview,q:PartReview):string{
 guard(r,q);const f=q.flat;if(!f?.ok)throw Error('אין מתאר שטוח שהוכח ביחס לגוף המלא');
 const out:string[]=[],g=(k:number,v:string|number)=>out.push(String(k),typeof v==='number'?num(v,9):v);
 const loops=f.loops,b=loopBounds(loops.flat()),layers=['REVIEW_OUTLINE','REVIEW_OPENING','REVIEW_WARNING'];
 g(0,'SECTION');g(2,'HEADER');g(9,'$ACADVER');g(1,'AC1009');g(9,'$INSUNITS');g(70,4);g(0,'ENDSEC');
 g(0,'SECTION');g(2,'TABLES');g(0,'TABLE');g(2,'LAYER');g(70,3);for(const l of layers){g(0,'LAYER');g(2,l);g(70,0);g(62,l==='REVIEW_WARNING'?1:7);g(6,'CONTINUOUS')}g(0,'ENDTAB');g(0,'ENDSEC');
 g(0,'SECTION');g(2,'ENTITIES');
 for(const p of loops){const l=loopArea(p)>0?'REVIEW_OUTLINE':'REVIEW_OPENING';g(0,'POLYLINE');g(8,l);g(66,1);g(10,0);g(20,0);g(30,0);g(70,1);for(const a of p){g(0,'VERTEX');g(8,l);g(10,a[0]);g(20,a[1]);g(30,0)}g(0,'SEQEND');g(8,l)}
 for(const [i,s] of [REVIEW_STATUS,safeLabel(r,q),'LOCAL MM | NO KERF OR TOOLPATH | T='+num(f.thickness)].entries()){g(0,'TEXT');g(8,'REVIEW_WARNING');g(10,b.x0);g(20,b.y1+10+i*8);g(30,0);g(40,4);g(1,s)}
 g(0,'ENDSEC');g(0,'EOF');const data=out.join('\r\n')+'\r\n';checkReviewDxf(data,q);return data;
}
const csvCell=(v:unknown)=>'"'+(typeof v==='string'&&/^[=+@-]/.test(v)?"'"+v:String(v)).replaceAll('"','""')+'"';
function rowsCsv(a:unknown[][]):string{return a.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'}
export function reviewCsv(r:CoreReview):string{assertCoreReview(r);return rowsCsv([['STATUS','revision','part','profile','material','stock_mm3','removed_mm3','net_mm3','density_kg_m3','stock_kg','net_kg','finished_X_mm','finished_U_mm','finished_N_mm','flat_proof'],...r.parts.map(q=>[REVIEW_STATUS,r.revision,q.id,q.profile,q.material,q.stockVolume,q.removed,q.netVolume,q.density,q.stockKg,q.netKg,...q.finished,q.flat?.ok?'PROVEN_GEOMETRIC_PRISM':q.flat?'FAIL_NOT_PRISM':'NOT_APPLICABLE'])])}
export function reviewCoordinates(r:CoreReview,q:PartReview):string{guard(r,q);return rowsCsv([['status','part','section','plane_mm','loop','vertex','x_mm','y_mm'],...q.sections.flatMap(s=>s.loops.flatMap((loop,i)=>loop.map((p,j)=>[REVIEW_STATUS,q.id,s.id,s.plane,i+1,j+1,...p])))])}
const C={ink:rgb(.10,.20,.29),muted:rgb(.30,.42,.52),teal:rgb(.04,.43,.42),pale:rgb(.91,.96,.96),red:rgb(.67,.16,.14),line:rgb(.70,.79,.83)};
const text=(p:PDFPage,font:PDFFont,s:string,x:number,y:number,size=9,color=C.ink)=>p.drawText(ascii(s),{x,y,size,font,color});
const line=(p:PDFPage,x:number,y:number,X:number,Y:number,color=C.line,w=.5)=>p.drawLine({start:{x,y},end:{x:X,y:Y},color,thickness:w});
function fit(s:Bounds,box:{x:number;y:number;w:number;h:number}){
 const w=Math.max(1e-3,s.x1-s.x0),h=Math.max(1e-3,s.y1-s.y0),k=Math.min((box.w-44)/w,(box.h-39)/h),x=box.x+(box.w-w*k)/2,y=box.y+(box.h-h*k)/2;
 return {k,pt:(a:number,b:number)=>[x+(a-s.x0)*k,y+(b-s.y0)*k] as [number,number]};
}
// Clip every boundary line to detail window; no fake closing edge.
export function clipSegment(a:[number,number],b:[number,number],r:Bounds):[[number,number],[number,number]]|undefined{
 const dx=b[0]-a[0],dy=b[1]-a[1];let lo=0,hi=1;
 for(const [p,q] of [[-dx,a[0]-r.x0],[dx,r.x1-a[0]],[-dy,a[1]-r.y0],[dy,r.y1-a[1]]] as const){if(Math.abs(p)<1e-12){if(q<0)return;continue}const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return}
 return [[a[0]+lo*dx,a[1]+lo*dy],[a[0]+hi*dx,a[1]+hi*dy]]
}
function drawSection(p:PDFPage,font:PDFFont,s:ReviewSection,b:Bounds,box:{x:number;y:number;w:number;h:number},name:string){
 p.drawRectangle({x:box.x,y:box.y,width:box.w,height:box.h,borderColor:C.line,borderWidth:.7});text(p,font,name,box.x+9,box.y+box.h-14,10,C.teal);
 const f=fit(b,{x:box.x,y:box.y+7,w:box.w,h:box.h-19});
 for(const loop of s.loops)for(let j=0;j<loop.length;j++){
  const cl=clipSegment(loop[j]!,loop[(j+1)%loop.length]!,b);if(!cl)continue;const a=f.pt(...cl[0]),d=f.pt(...cl[1]);line(p,...a,...d,C.ink,.8)
 }
 const [x,y]=f.pt(b.x0,b.y0),[X,Y]=f.pt(b.x1,b.y1);
 line(p,x,y-8,X,y-8,C.teal);line(p,x-7,y,x-7,Y,C.teal);
 text(p,font,num(b.x0,2),x,y-18,7,C.muted);const t=num(b.x1,2);text(p,font,t,X-font.widthOfTextAtSize(t,7),y-18,7,C.muted);
 text(p,font,num(b.y1,2),x-22,Y+3,7,C.muted);text(p,font,'mm',box.x+7,box.y+3,7,C.muted);
}
function header(p:PDFPage,reg:PDFFont,bold:PDFFont,r:CoreReview,q:PartReview,subtitle:string){
 p.drawRectangle({x:0,y:548,width:842,height:47,color:C.ink});
 text(p,bold,'KAYAN | FABRICATION CORE',30,570,17,rgb(1,1,1));
 text(p,reg,'GEOMETRY INSPECTION',600,571,10,rgb(.7,.9,.9));
 text(p,bold,safeLabel(r,q),30,524,12);text(p,reg,subtitle,30,508,9,C.muted);
 p.drawRectangle({x:30,y:18,width:782,height:23,color:rgb(1,.94,.93)});
 text(p,bold,REVIEW_STATUS,40,26,10,C.red);text(p,reg,'Rev '+ascii(r.revision)+' | mm / kg',665,26,9,C.red)
}
function drawOverview(p:PDFPage,reg:PDFFont,q:PartReview,box:{x:number;y:number;w:number;h:number},a:number,b:number,name:string){
 p.drawRectangle({x:box.x,y:box.y,width:box.w,height:box.h,borderColor:C.line,borderWidth:.6});text(p,reg,name,box.x+8,box.y+box.h-14,9,C.teal);
 const mm=q.mesh.bounds,F=fit({x0:mm.min[a]!,x1:mm.max[a]!,y0:mm.min[b]!,y1:mm.max[b]!},{x:box.x,y:box.y,w:box.w,h:box.h-18});
 for(let i=0;i<q.edges.length;i+=6){const x=F.pt(q.edges[i+a]!,q.edges[i+b]!),y=F.pt(q.edges[i+a+3]!,q.edges[i+b+3]!);line(p,...x,...y,C.ink,.5)}
}
export async function coreReviewPdf(r:CoreReview):Promise<Uint8Array>{
 assertCoreReview(r);const doc=await PDFDocument.create();doc.setTitle('KAYAN | geometry review ONLY');doc.setAuthor('KAYAN');const reg=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 for(const q of r.parts){
  const p=doc.addPage([842,595]);header(p,reg,bold,r,q,'Actual retained solid | local axes | engineering review, not a shop drawing');
  const stats=[['STOCK VOLUME',num(q.stockVolume,1)+' mm3'],['REMOVED',num(q.removed,1)+' mm3'],['NET MASS',num(q.netKg,4)+' kg'],['FINISHED X / U / N',q.finished.map(n=>num(n,1)).join(' / ')+' mm']];
  stats.forEach(([a,b],i)=>{const x=30+i*197;p.drawRectangle({x,y:452,width:190,height:42,color:C.pale});text(p,reg,a!,x+8,480,8,C.muted);text(p,bold,b!,x+8,462,12,C.ink)});
  drawOverview(p,reg,q,{x:30,y:298,w:510,h:142},0,1,'X / U | sharp edges (incl. hidden)');
  drawOverview(p,reg,q,{x:30,y:148,w:510,h:142},0,2,'X / N | sharp edges (incl. hidden)');
  drawOverview(p,reg,q,{x:550,y:298,w:262,h:142},1,2,'U / N | sharp edges (incl. hidden)');
  text(p,bold,'MEASURED GEOMETRY',550,281,11,C.teal);
  const state=q.flat?q.flat.ok?'2D equivalent: verified':'2D equivalent: rejected':'Profile: section review only';
  text(p,bold,state,550,264,10,q.flat?.ok?C.teal:C.red);if(q.flat){text(p,reg,'Reconstruction difference: '+num(q.flat.extra+q.flat.missing,6)+' mm3',550,249,9);text(p,reg,'Numerical tolerance: '+num(q.flat.tolerance,6)+' mm3',550,234,9);text(p,reg,'Thickness: '+num(q.flat.thickness)+' mm',550,219,9)}
  text(p,reg,'Kernel volume balance: '+num(q.stockVolume-q.removed-q.netVolume,6)+' mm3',550,200,9);text(p,reg,'No strength or execution approval',550,184,9,C.red);
  text(p,bold,'CUT OPERATIONS | measured removal',30,133,10,C.teal);
  for(const [i,c] of q.cuts.slice(0,4).entries())text(p,reg,ascii(c.id)+' | '+num(c.removed)+' mm3 | '+c.fragments+' fragment(s) | '+c.retained+' retained',30,116-i*15,9);
  if(q.cuts.length>4)text(p,reg,'Additional operations: see JSON and CSV',30,53,8,C.muted);
  for(const s of q.sections){
   const page=doc.addPage([842,595]);header(page,reg,bold,r,q,'Actual section '+s.id+' | station '+num(s.plane)+' mm in recorded local frame | area '+num(s.area)+' mm2');
   const b=sectionBounds(s),d=sectionDetail(q,s);
   drawSection(page,reg,s,b,{x:30,y:d?312:126,w:782,h:d?190:370},'FULL SECTION | '+s.id);
   if(d)drawSection(page,reg,s,d,{x:30,y:99,w:782,h:202},'DETAIL | clipped view, not a cut contour');
   text(page,reg,'X range: '+num(b.x0)+' to '+num(b.x1)+' mm | Y range: '+num(b.y0)+' to '+num(b.y1)+' mm | '+s.loops.length+' closed boundary loop(s)',30,79,9);
   text(page,reg,s.kind==='verified-flat'?'Verified constant-thickness reconstruction (mesh geometry). No manufacturing approval.':s.kind==='unverified-flat'?'Not equivalent to a full 3D extrusion; no flat DXF.':'Measured planar section only. Not an unfolded surface or CNC profile.',30,63,9,s.kind==='verified-flat'?C.teal:C.red);
  }
 }
 const bytes=await doc.save();assertCoreReview(r);return bytes;
}
export async function coreReviewZip(r:CoreReview):Promise<Uint8Array>{
 assertCoreReview(r);const entries:Record<string,Uint8Array>={'README-REVIEW-ONLY.txt':strToU8(REVIEW_STATUS+'\nAll geometry in mm; mass from retained mesh and declared material density.\nDXF provided only for verified constant-thickness plate, annotated review layers; no CAM/toolpath, tolerances or engineering approval.\nProfile walls are measured plane sections only, not developed surfaces. JSON includes reference frames.\n'), 'geometry-review.json':strToU8(reviewJson(r)),'net-material.csv':strToU8(reviewCsv(r)),'geometry-review.pdf':await coreReviewPdf(r)};
 const data=workshopReview(r);
 entries['workshop-review.json']=strToU8(JSON.stringify(data,null,2));
 const csv=(key:string,rows:unknown[][])=>{entries[key+'-REVIEW.csv']=strToU8('\uFEFF'+rowsCsv(rows))};
 csv('parts',[['review only','member','mark','assembly','temporary','profile','material','length mm','kg'],...data.index.map(t=>[t.id,t.member,t.mark,t.assembly,t.provisional,t.profile,t.material,t.length,t.kg])]);
 csv('stock',[['profile','material','bar','stock mm','mark','length mm','waste per bar mm','status'],...data.cuts.flatMap(c=>[
  ...c.bars.flatMap((b,i)=>b.cuts.map(x=>[c.profile,c.material,i+1,b.stock,x.mark,x.length,b.waste,'REVIEW'])),
  ...c.tooLong.map(x=>[c.profile,c.material,'','',x.mark,x.length,'','TOO LONG'])
 ])]);
 csv('walls',[['mark','member','wall','removed region','vertex','X from part origin mm','transverse local mm'],...data.parts.flatMap(t=>t.walls.flatMap(w=>w.slots.flatMap((loop,i)=>loop.map((pt,j)=>[t.mark,t.member,w.key,i+1,j+1,pt.x,pt.y]))))]);
 csv('plates',[['sheet','mark','copy','thickness','material','rotation','area mm2','openings','status'],...data.nest.sheets.flatMap(s=>s.items.map(x=>[s.id,x.mark,x.copy,s.t,s.material,x.rot,x.area,x.holes.length+(x.openings?.length??0),'REVIEW'])),
 ...data.excluded.map(([mark,why])=>['',mark,'','','','','','',why]),...data.nest.unplaced.map(x=>['',x.mark,x.qty,'','','','', '',x.reason])]);
 for(const sheet of data.nest.sheets)entries['review-sheets/'+sheet.id+'.svg']=strToU8(sheetPreview(sheet));
 for(const [i,q] of r.parts.entries()){
  const stem=String(i+1).padStart(2,'0')+'-'+clean(q.id);
  entries[stem+'-review.obj']=strToU8(reviewObj(r,q));entries[stem+'-coordinates.csv']=strToU8(reviewCoordinates(r,q));
  if(q.flat?.ok)entries[stem+'-FLAT-REVIEW-NOT-FOR-CAM.dxf']=strToU8(reviewFlatDxf(r,q));
 }
 assertCoreReview(r);return zipSync(entries,{level:6});
}

/** Round-trip only our own review DXF dialect, including layer, closure and every local vertex. */
export function checkReviewDxf(data:string,q:PartReview){
 if(!q.flat?.ok)throw Error('אין מישור מאומת');
 const lines=data.replaceAll('\r','').split('\n');
 const paths:{layer:string;points:number[][]}[]=[];
 const fail=()=>{throw Error('אי התאמה בקריאה חוזרת של DXF · '+q.id)};
 let active=false;
 for(let i=0;i<lines.length;i+=2){
  if(lines[i]!=='0')continue;
  const type=lines[i+1];
  if(type==='POLYLINE'){
   if(active||lines[i+2]!=='8'||lines[i+12]!=='70'||lines[i+13]!=='1')fail();
   paths.push({layer:lines[i+3]!,points:[]});active=true;
  }else if(type==='VERTEX'){
   const path=paths.at(-1);
   if(!active||!path||lines[i+3]!==path.layer||lines[i+4]!=='10'||lines[i+6]!=='20')fail();
   path!.points.push([Number(lines[i+5]),Number(lines[i+7])]);
  }else if(type==='SEQEND'){if(!active)fail();active=false}
 }
 if(active||paths.length!==q.flat.loops.length)fail();
 q.flat.loops.forEach((loop,i)=>{
  const path=paths[i]!;
  if(path.layer!==(loopArea(loop)>0?'REVIEW_OUTLINE':'REVIEW_OPENING')||loop.length!==path.points.length||
   loop.some(([x,y],j)=>!(Math.hypot(path.points[j]![0]!-x,path.points[j]![1]!-y)<1e-6)))fail();
 });
}
