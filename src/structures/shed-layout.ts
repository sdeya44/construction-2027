import { norm, v3, type Vec3 } from '../core/vec';
import { sec } from '../profiles/sec';
import { tryProfile } from '../profiles/library';
import { divide, type Builder } from './kit';
import { GAP_SIZE, gapsOk, rowsOk, sizesOk, type Gap, type GapSize } from './gaps';

export type WallMode = 'none'|'X'|'B'|'truss'|'beam';
export type Pattern = 'pratt'|'howe'|'warren';
export type TrussSpec = {depth:number;panels:number;pattern:Pattern;bottom:string;diag:string;vert:string;shape:'parallel'|'level'|'scissor'};
export type PurlinSpec = {mode:'legacy'|'even'|'fixed'|'manual';measure:'slope'|'horizontal';start:'eave'|'ridge';first:number;last:number;step:number;stations:string};
export type ShedLayout = {version:1;widths?:number[];customBracing:boolean; walls:Record<string,WallMode>; roofs:Record<string,boolean>;knees:Record<string,boolean>;roofTrusses:Record<string,TrussSpec>;omit:Record<string,'beam'|'truss'>;left:number;right:number;front:number|null;back:number|null;stock:number|null; purlins:{L:PurlinSpec;R:PurlinSpec}; kneeDrop:number;kneeRun:number;kneeProfile:string;bDrop:number;bGap:number;bAngle:number;bBeam:string;bBrace:string;wallTruss:TrussSpec;transferBeam:string;transferTruss:TrussSpec;
 /** חלקי קיר פתוחים בהיקף, וחלקים סגורים של קירות פנימיים */open:Record<string,true>;inner:Record<string,true>;/** מספר החלקים לגובה, וגובה הקו כשיש שניים */cladParts:number;cladLow:number;rail:string;
 /** מקטעים בלי אלכסון, בתוך מפתח קיר או גג שסומן */skip:Record<string,true>;/** חלקים בכל שיפוע. 0: לפי עמודי החזית */roofParts:number;/** החלוקה לפי כל המפתחים, כדי שלא תשתנה מסימון לסימון */roofEven:boolean;
 /** פתחים שסומנו על המודל, מידות ברירת המחדל שלהם, ועמודון. ריק: לפי עומק העמוד */gaps:Record<string,Gap>;gapSize:Record<Gap['kind'],GapSize>;/** מקומות לפתח בכל משבצת */gapCols:number;jamb:string;/** גובהי פטות שנקבעו ידנית, לכל קיר */rows:Record<string,number[]>};
export const trussDefault=():TrussSpec=>({depth:1200,panels:6,pattern:'warren',bottom:'RHS120x80x5',diag:'SHS80x5',vert:'SHS80x5',shape:'parallel'});
export const purlinDefault=():PurlinSpec=>({mode:'legacy',measure:'slope',start:'eave',first:120,last:120,step:1500,stations:''});
export const defaultLayout=():ShedLayout=>({version:1,customBracing:false,walls:{},roofs:{},knees:{},roofTrusses:{},omit:{},left:0,right:0,front:null,back:null,stock:null,purlins:{L:purlinDefault(),R:purlinDefault()},kneeDrop:1000,kneeRun:1500,kneeProfile:'RHS80x80x4',bDrop:1000,bGap:150,bAngle:45,bBeam:'RHS120x80x5',bBrace:'RHS80x80x4',wallTruss:trussDefault(),transferBeam:'IPE450',transferTruss:trussDefault(),open:{},inner:{},cladParts:1,cladLow:2000,rail:'SHS80x4',skip:{},roofParts:0,roofEven:false,gaps:{},gapSize:structuredClone(GAP_SIZE),gapCols:1,jamb:'',rows:{}});
const finite=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const profile=(v:unknown)=>typeof v==='string'&&!!tryProfile(v);
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const dict=(v:unknown,check:(v:unknown)=>boolean)=>obj(v)&&Object.keys(v).length<=4000&&Object.entries(v).every(([k,x])=>/^[\w.:-]+$/.test(k)&&check(x));
const trussValid=(v:unknown):v is TrussSpec=>obj(v)&&finite(v.depth,300,6000)&&finite(v.panels,2,40)&&Number.isInteger(v.panels)&&['pratt','howe','warren'].includes(String(v.pattern))&&['parallel','level','scissor'].includes(String(v.shape))&&profile(v.bottom)&&profile(v.diag)&&profile(v.vert);
const purValid=(v:unknown)=>obj(v)&&['legacy','even','fixed','manual'].includes(String(v.mode))&&['slope','horizontal'].includes(String(v.measure))&&['eave','ridge'].includes(String(v.start))&&finite(v.first,0,3000)&&finite(v.last,0,3000)&&finite(v.step,200,6000)&&typeof v.stations==='string'&&v.stations.length<2000;
export function parseLayout(s:unknown):{layout:ShedLayout;error?:string}{
 if(s===undefined||s==='')return {layout:defaultLayout()};
 try{if(typeof s!=='string'||s.length>200000)throw Error();const a:unknown=JSON.parse(s);if(!obj(a)||a.version!==1)throw Error();const d={...defaultLayout(),...a} as ShedLayout;
 if(typeof d.customBracing!=='boolean'||!dict(d.walls,v=>['none','X','B','truss','beam'].includes(String(v)))||!dict(d.roofs,v=>typeof v==='boolean')||!dict(d.knees,v=>typeof v==='boolean')||!dict(d.roofTrusses,trussValid)||!dict(d.omit,v=>v==='beam'||v==='truss'))throw Error();
 if(![d.left,d.right].every(v=>finite(v,0,6000))||![d.front,d.back].every(v=>v===null||finite(v,0,3000))||!(d.stock===null||finite(d.stock,2000,18000))||!obj(d.purlins)||!purValid(d.purlins.L)||!purValid(d.purlins.R))throw Error();
 if(!finite(d.kneeDrop,200,4000)||!finite(d.kneeRun,200,6000)||!finite(d.bDrop,200,4000)||!finite(d.bGap,0,1500)||!finite(d.bAngle,20,70)||![d.kneeProfile,d.bBeam,d.bBrace,d.transferBeam].every(profile)||!trussValid(d.wallTruss)||!trussValid(d.transferTruss))throw Error();
 if(![d.open,d.inner,d.skip].every(x=>dict(x,v=>v===true))||!finite(d.cladParts,1,4)||!Number.isInteger(d.cladParts)||!finite(d.cladLow,400,20000)||!profile(d.rail)||!finite(d.roofParts,0,6)||!Number.isInteger(d.roofParts)||typeof d.roofEven!=='boolean'||!gapsOk(d.gaps)||!sizesOk(d.gapSize)||!rowsOk(d.rows)||!finite(d.gapCols,1,6)||!Number.isInteger(d.gapCols)||(d.jamb!==''&&!profile(d.jamb)))throw Error();
 if(d.widths!==undefined&&(!Array.isArray(d.widths)||d.widths.length>5||!d.widths.every(w=>finite(w,3000,60000))))throw Error()
 return {layout:d};
 }catch{return {layout:defaultLayout(),error:'הגדרת סככה מורחבת אינה תקינה. לא הופעלה הגדרה פגומה; יש לתקן או לאפס אותה.'}}
}
export const bayKey=(a:string,b:string)=>a+':'+b;
export const cellKey=(axis:number,a:string,b:string)=>axis+':'+bayKey(a,b);
export const colKey=(axis:number,f:string)=>axis+':'+f;
export const kneeKey=(axis:number,f:string,side:number)=>axis+':'+f+':'+(side<0?'L':'R');
export const layoutActive=(l:ShedLayout)=>!!l.widths?.length||l.customBracing||l.left>0||l.right>0||l.front!==null||l.back!==null||l.stock!==null||l.purlins.L.mode!=='legacy'||l.purlins.R.mode!=='legacy'||Object.values(l.knees).some(Boolean)||Object.keys(l.roofTrusses).length>0||Object.keys(l.omit).length>0||Object.keys(l.open).length>0||Object.keys(l.inner).length>0||Object.keys(l.gaps).length>0||Object.keys(l.rows).length>0;
/** גבולות החלקים לגובה, בלי הקרקע ובלי הראש */
export const splitsOf=(parts:number,low:number,h:number)=>parts<2?[]:parts===2?[Math.min(low,h-600)]:Array.from({length:parts-1},(_,i)=>h*(i+1)/parts);
/** גבול סמוך לפטה קיימת עובר אליה, כדי ששפת החיפוי תיתמך ולא יהיו שתי פטות צמודות */
export const snapTo=(z:number,l:number[])=>{const c=l.reduce((a,b)=>Math.abs(b-z)<Math.abs(a-z)?b:a,Infinity);return Math.abs(c-z)<=300?c:z};
export function oldBraced(mode:string,n:number):number[]{return mode==='none'?[]:mode==='first'?[0]:mode==='second'&&n>3?[1,n-2]:[...new Set([0,n-1])]}
/** מעבר לבחירה לפי מפתח, עם מה שכבר היה במבנה */
export function customize(l:ShedLayout,mode:string,keys:string[],n:number):ShedLayout{
 if(l.customBracing)return l
 const was=oldBraced(mode,keys.length-1),walls:Record<string,WallMode>={},roofs:Record<string,boolean>={}
 keys.slice(1).forEach((k,f)=>{for(const i of [0,n])walls[cellKey(i,keys[f]!,k)]=was.includes(f)?'X':'none';roofs[bayKey(keys[f]!,k)]=was.includes(f)})
 return {...l,customBracing:true,walls,roofs}
}
export function purlinDistances(spec:PurlinSpec,length:number,cos:number,minGap:number):{stations:number[];error?:string}{
 const L=spec.measure==='horizontal'?length*cos:length;
 const f=spec.first,last=L-spec.last;let s:number[];
 if(f>last||L<=0)return {stations:[],error:'מרחקי הקצה גדולים מאורך השיפוע'};
 if(spec.mode==='manual'){
  const tokens=spec.stations.trim().split(/[\s,;]+/).filter(Boolean);
  if(!tokens.length||tokens.length>300||tokens.some(t=>!/^\d+(\.\d+)?$/.test(t)))return {stations:[],error:'הזן תחנות במ״מ, מופרדות ברווח או פסיק'};
  s=tokens.map(Number);
 }else if(spec.mode==='fixed'){
  const n=Math.floor((last-f)/spec.step+1e-8);
  s=Array.from({length:n+1},(_,i)=>f+i*spec.step);
  if(last-s[s.length-1]!>1e-5)s.push(last);
 }else s=last-f<1e-6?[f]:divide(f,last,spec.step);
 if(spec.start==='ridge')s=s.map(x=>L-x).reverse();
 if(spec.measure==='horizontal')s=s.map(x=>x/cos);
 if(s.some(x=>x<minGap/2-1e-5||x>length-minGap/2+1e-5)||s.some((x,i)=>i>0&&x-s[i-1]!<minGap-1e-5))return {stations:[],error:'תחנות פטות מחוץ לגג או קרובות מדי זו לזו/לקצה'};
 return {stations:s};
}
export type TrussLine={key:string;a:Vec3;b:Vec3;top:(t:number)=>number;bottom:(t:number)=>number;topProfile:string;spec:TrussSpec;existingTop?:boolean;up?:Vec3;breaks?:number[]};
/** All webs end on chord axes. The shared connection solver owns trimming and joins.
 * Not a strength design, do not silently change profiles, shape or panel count. */
export function trussLine(b:Builder,q:TrussLine){
 const S=q.spec,L=Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y);if(L<1000){b.problem('SHED_LAYOUT','מפתח מסבך קצר מדי');return;}
 let panels=S.panels;if(q.breaks?.length&&panels%2)panels++;
 const t=Array.from({length:panels+1},(_,i)=>i/panels),at=(r:number,z:number)=>v3(q.a.x+(q.b.x-q.a.x)*r,q.a.y+(q.b.y-q.a.y)*r,z);
 if(t.some(x=>q.top(x)-q.bottom(x)<Math.max(sec(S.bottom).h,sec(q.topProfile).h)+sec(S.diag).h)){b.problem('SHED_LAYOUT','עומק מסבך קטן ביחס לחתכים שנבחרו');return;}
 const cuts=[0,...(q.breaks??[]),1].sort((a,c)=>a-c);
 const chord=(name:string,prof:string,z:(t:number)=>number)=>{
  for(let j=1;j<cuts.length;j++){const l=cuts[j-1]!,r=cuts[j]!,len=Math.hypot((r-l)*L,z(r)-z(l)),n=Math.max(1,Math.ceil(len/b.stock));for(let i=0;i<n;i++){const a=l+(r-l)*i/n,c=l+(r-l)*(i+1)/n;b.el(q.key+'.'+name+j+'.'+i,'chord',prof,at(a,z(a)),at(c,z(c)));}}
 };
 if(!q.existingTop)chord('T',q.topProfile,q.top);
 chord('B',S.bottom,q.bottom);
 // Keep webs clear of the column axes at the ends; geometry solver cuts to chord faces.
 const up=q.up??norm(v3(-(q.b.y-q.a.y),q.b.x-q.a.x,0));
 for(let i=1;i<panels;i++)if(S.pattern!=='warren')b.el(q.key+'.V'+i,'web',S.vert,at(t[i]!,q.bottom(t[i]!)),at(t[i]!,q.top(t[i]!)),up);
 for(let i=0;i<panels;i++){let a=t[i]!,c=t[i+1]!;const e=Math.min(.22/panels,Math.max(100,sec(S.diag).h)/L);if(!i)a+=e;if(i===panels-1)c-=e;const dn=S.pattern==='warren'?i%2===0:S.pattern==='pratt'?i<panels/2:i>=panels/2;b.el(q.key+'.D'+i,'web',S.diag,at(a,dn?q.top(a):q.bottom(a)),at(c,dn?q.bottom(c):q.top(c)),up);}
}

export const transverse=(span:number,n:number,l:ShedLayout)=>Array.from({length:n},(_,i)=>i===0?span:l.widths?.[i-1]??span)
