import {drivenPlateSpec,driveComponent,frameDatums,isAssemblyMotion} from './geometry-relations';
import {assemblyRules,closeAssembly,type AssemblySeed} from './assembly-closure';
import {solveDimensions,type DimensionEvidence} from './core-dimensions';
import {buildCoreCuts} from './core-machining';
import {frame,type RigidFrame} from './pose-solver';
import { evaluateGraph } from '../core/equations';
import { parameterScope } from './parametric';
import { evalExpr, type Vars } from '../core/expr';
import { add, cross, dot, linePlaneT, norm, scale, sub, type Vec3 } from '../core/vec';
import { localFrame } from '../geometry/frame';
import { inside, insidePoly, spans, wallAt, type Span } from '../geometry/walls';
import type { CompBolts, CompPlate, CompStiff, CompAngle, ConnChoice, ConnParams, JointComp, Member, Val } from '../model/types';
import { tryProfile } from '../profiles/library';
import { sec as secOf } from '../profiles/sec';
import { BOLT_SIZES, holeD, type JointBuilder, type PlateRef, type PlateSpec, type Pt } from './builder';
import { faceJoint } from './conntype';
import { endPoint, faceOf, view, type Site } from './site';
import { nearEnd, pairOf } from './types/endplates';

/*
 * רכיבים שהמשתמש מרכיב בעצמו: פלטות, זוויתנים, צלעות וברגים, על משטחים של האלמנטים או של פלטות אחרות.
 * המידות הן נוסחאות, ולכן פרט אחד מתאים את עצמו לפרופיל, לזווית ולצומת אחר.
 */
export interface Surf {
  key: string; name: string;
  /** מרכז המשטח בצומת, שני צירים במשטח, וניצב כלפי חוץ */
  o: Vec3; x: Vec3; y: Vec3; n: Vec3;
  /** החלק שהמשטח שייך לו */
  part: string;
}

const up = (a: Vec3): Vec3 => (a.z > 0.02 || (Math.abs(a.z) <= 0.02 && (a.x > 0.02 || (Math.abs(a.x) <= 0.02 && a.y > 0))) ? a : scale(a, -1));
/** נקודת הייחוס של הצומת, ממנה נמדדות כל המידות של הרכיבים */
export function refPoint(s: Site): Vec3 {
  if (s.family === 'apex' || s.family === 'splice') return pairOf(s).O;
  if (s.main && s.family !== 'seat' && s.family !== 'cross' && s.family !== 'fly' && s.family !== 'hang') return faceJoint(s).O;
  if (s.family === 'seat') { const f = localFrame(s.sec); return add(s.sec.start, scale(f.ex, dot(sub(s.p, s.sec.start), f.ex))); }
  return endPoint(s.sec, s.end);
}
const FACE = { flange: 'אגף', web: 'גוף', side: 'דופן', round: 'דופן' } as const;
function memberSurfs(m: Member, who: 'sec' | 'main', c: Vec3, x: Vec3, face: Vec3 | null, tall?: Vec3): Surf[] {
  const v = view(m), q = add(m.start, scale(v.f.ex, dot(sub(c, m.start), v.f.ex))), out: Surf[] = [], nm = who === 'sec' ? 'האלמנט המחובר' : 'הנושא';
  const put = (key: string, dir: Vec3, y: Vec3, word: string, ax = x) => { const f = faceOf(m, dir); out.push({ key: `${who}.${key}`, name: `${nm}: ${FACE[f.kind]} ${word}`, o: add(q, scale(f.N, f.off)), x: ax, y, n: f.N, part: m.id }); };
  if (face) {
    // הנושא: הפאה שמולה מגיע האלמנט, הנגדית לה, ושני הצדדים
    const N = faceOf(m, face).N, S = up(norm(cross(N, x)));
    // X של פאת החיבור הוא לאורך גובה האלמנט המחובר, ולכן פלטה לאורך הגוף נשארת לאורך הגוף בכל כיוון של הנושא
    const T = tall ?? x, W = up(norm(cross(N, T)));
    put('near', N, W, 'בצד החיבור', T); put('far', scale(N, -1), W, 'בצד הנגדי', T); put('a', S, up(N), 'צד א'); put('b', scale(S, -1), up(N), 'צד ב');
  } else {
    const V = up(v.f.v), U = up(v.f.u);
    put('top', V, U, 'עליון'); put('bot', scale(V, -1), U, 'תחתון'); put('a', U, V, 'צד א'); put('b', scale(U, -1), V, 'צד ב');
  }
  return out;
}
const plateSurfs = (p: PlateRef): Surf[] => ([1, -1] as const).map((s) => ({ key: `${p.key}${s > 0 ? '+' : '-'}`, name: `${p.desc} (${p.key}), ${s > 0 ? 'פנים' : 'גב'}`, o: add(p.o, scale(p.n, (s * p.t) / 2)), x: p.x, y: p.y, n: scale(p.n, s), part: p.id }));

/** כל המשטחים שאפשר להניח עליהם רכיב, במצב הנוכחי של הבנייה */
export function surfaces(b: JointBuilder): Surf[] {
  const s = b.site, c = refPoint(s), out: Surf[] = [], pair = s.family === 'apex' || s.family === 'splice', f = localFrame(s.sec);
  out.push(...memberSurfs(s.sec, 'sec', c, s.family === 'seat' ? up(f.ex) : s.dir, null));
  const cut = b.cuts.filter((q) => q.memberId === s.sec.id && q.end === s.end).pop();
  if (cut && s.family !== 'seat') {
    const n = scale(cut.plane.normal, dot(cut.plane.normal, s.dir) > 0 ? -1 : 1), o = add(s.sec.start, scale(f.ex, linePlaneT(s.sec.start, f.ex, cut.plane) ?? 0));
    let h = sub(f.v, scale(n, dot(f.v, n))); if (Math.hypot(h.x, h.y, h.z) < 0.1) h = sub(f.u, scale(n, dot(f.u, n)));
    const x = up(norm(h)); out.push({ key: 'sec.end', name: 'האלמנט המחובר: קצה', o, x, y: up(cross(n, x)), n, part: s.sec.id });
  }
  if (s.main) {
    const g = localFrame(s.main);
    if (pair) out.push(...memberSurfs(s.main, 'main', c, scale(g.ex, s.mainEnd === 'a' ? 1 : -1), null));
    else out.push(...memberSurfs(s.main, 'main', c, up(g.ex), s.family === 'cross' ? g.v : s.dir, s.family === 'cross' || s.family === 'seat' ? undefined : faceJoint(s).ax.Y));
  }
  for (const p of b.plates) out.push(...plateSurfs(p));
  return [...out, ...b.legs];
}

/** משתני הנוסחאות. m בתחילת שם = מידות הנושא. */
export const VAR_HELP: [string, string][] = [
  ['h, b, tw, tf, r', 'מידות האלמנט המחובר'], ['mh, mb, mtw, mtf, mr', 'מידות הנושא'], ['ang', 'שיפוע האלמנט ביחס לניצב לפאה, במעלות'], ['d, d0', 'קוטר הבורג והקדח'],
  ['gap', 'מרווח הקצה, וכל פרמטר אחר של הסוג'], ['top', 'פרמטר בשם הזה מאריך עמוד שנגמר ליד הצומת, עד הגובה הזה מעל ציר הקורה'], ['P1.w, P1.h, P1.t', 'מידות פלטה קודמת'], ['min max r5 sin cos tan if', 'פונקציות. r5 מעגל כלפי מעלה ל-5'],
];
export function siteVars(s: Site, params: ConnParams): Vars {
  const a = secOf(s.sec.profile), m = s.main ? secOf(s.main.profile) : null, v: Vars = { h: a.h, b: a.b, tw: a.tw, tf: a.tf, r: a.r };
  if (m) Object.assign(v, { mh: m.h, mb: m.b, mtw: m.tw, mtf: m.tf, mr: m.r });
  v.ang = s.main && !['apex', 'splice', 'cross', 'seat'].includes(s.family) ? Math.round(faceJoint(s).slope * 100) / 100 : 0;
  for (const [k, x] of Object.entries(params)) if (typeof x === 'number') v[k] = x; else if (typeof x === 'boolean') v[k] = +x;
  v.d ??= a.h < 130 ? 12 : a.h < 230 ? 16 : 20; v.d0 = holeD(v.d);
  return v;
}
/** המשתנים כולל אלה של המשתמש; שגיאה בנוסחה נרשמת ליד השם */
export function allVars(s: Site, params: ConnParams, c: ConnChoice | undefined): { v: Vars; err: Record<string, string>; evidence?:DimensionEvidence } {
  const base = { ...siteVars(s, params), ...parameterScope(s,params) };
  const defs = Object.fromEntries((c?.vars??[]).map(q=>[q.name,{expr:q.expr}]));
  const solved=c?.coreDimensions!==undefined?solveDimensions(base,defs,c.coreDimensions):undefined;
  const {values:v,errors:err}=solved?{values:solved.v,errors:solved.err}:evaluateGraph(base,defs);
  if (typeof v.d === 'number' && BOLT_SIZES.includes(v.d)) v.d0 = holeD(v.d);
  return { v, err, evidence:solved?.evidence };
}

/** המשתנים כפי שרכיב רואה אותם, כולל מידות הפלטות, להצגת הערך ליד הנוסחה */
export function compVars(s: Site, params: ConnParams, c: ConnChoice | undefined): Vars {
  const { v } = allVars(s, params, c);
  for (const q of c?.comps ?? []) if (q.k === 'plate') for (const k of ['w', 'h', 't'] as const) try { v[`${q.id}.${k}`] = evalExpr(q[k], v); } catch { /* הנוסחה עצמה מדווחת ליד הרכיב */ }
  return v;
}

function outline(c: CompPlate, V: (x: Val, n: string) => number): Pt[] {
  const w = V(c.w, 'רוחב'), h = c.shape === 'round' ? w : V(c.h, 'גובה'), k = c.snip === undefined ? 0 : V(c.snip, 'קיטום'), st = c.mode === 'stand';
  if (!(w >= 10 && h >= 10)) throw new Error(`מידות ${Math.round(w)}×${Math.round(h)} קטנות מדי`);
  if (w > 6000 || h > 6000) throw new Error('פלטה גדולה מ-6 מטר');
  if (k < 0 || k > Math.min(w, h) * 0.45) throw new Error('הקיטום גדול ביחס לפלטה');
  const y0 = st ? 0 : -h / 2, y1 = y0 + h, x0 = -w / 2, x1 = w / 2, nose = Math.min(25, w / 3, h / 3), inner: Pt[] = k > 0 ? [[x0, y0 + k], [x0 + k, y0]] : [[x0, y0]];
  switch (c.shape) {
    case 'rect': return k > 0 && !st ? [[x0, y0 + k], [x0 + k, y0], [x1 - k, y0], [x1, y0 + k], [x1, y1 - k], [x1 - k, y1], [x0 + k, y1], [x0, y1 - k]] : [...inner, [x1, y0], [x1, y1], [x0, y1]];
    case 'tri': return [...inner, [x1, y0], [x0, y1]];
    case 'rib': return [...inner, [x1, y0], [x1, y0 + nose], [x0 + nose, y1], [x0, y1]];
    case 'round': return Array.from({ length: 36 }, (_, i): Pt => [(w / 2) * Math.cos((i * Math.PI) / 18), (st ? w / 2 : 0) + (w / 2) * Math.sin((i * Math.PI) / 18)]);
    case 'free': { const p = (c.pts ?? []).map((q): Pt => [V(q[0], 'X'), V(q[1], 'Y')]); if (p.length < 3||p.length>200) throw new Error('מתאר חופשי דורש 3 עד 200 נקודות');
      const area=Math.abs(p.reduce((a,q,i)=>{const z=p[(i+1)%p.length]!;return a+q[0]*z[1]-q[1]*z[0]},0))/2;
      if(area<1||p.some((q,i)=>Math.hypot(q[0]-p[(i+1)%p.length]![0],q[1]-p[(i+1)%p.length]![1])<0.01))throw Error('מתאר פלטה מנוון או נקודות כפולות');
      const orient=(a:Pt,b:Pt,c:Pt)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const on=(a:Pt,b:Pt,c:Pt)=>Math.abs(orient(a,b,c))<1e-7&&c[0]>=Math.min(a[0],b[0])-1e-7&&c[0]<=Math.max(a[0],b[0])+1e-7&&c[1]>=Math.min(a[1],b[1])-1e-7&&c[1]<=Math.max(a[1],b[1])+1e-7;
      for(let i=0;i<p.length;i++)for(let j=i+2;j<p.length;j++){if(i===0&&j===p.length-1)continue;const a=p[i]!,b=p[(i+1)%p.length]!,c=p[j]!,d=p[(j+1)%p.length]!;if(orient(a,b,c)*orient(a,b,d)<0&&orient(c,d,a)*orient(c,d,b)<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))throw Error('מתאר הפלטה חוצה את עצמו');}
      return p; }
  }
}
const opposite = (k: string) => k.replace(/\.(top|bot|near|far|a|b)$/, (_, x: string) => `.${{ top: 'bot', bot: 'top', near: 'far', far: 'near', a: 'b', b: 'a' }[x]}`).replace(/([+-])$/, (x) => (x === '+' ? '-' : '+'));

/** מוסיף את רכיבי המשתמש למחבר. רכיב שגוי נרשם כשגיאה ואינו מפיל את השאר. */
export function buildComps(b: JointBuilder, params: ConnParams, c: ConnChoice): void {
  const { v, err, evidence } = allVars(b.site, params, c);
  b.dimensionEvidence=evidence;
  for (const [k, e] of Object.entries(err)) b.compErrors[`$${k}`] = `הפרמטר ${k}: ${e}`;
  if (typeof v.top === 'number' && v.top > 0 && b.site.main && b.site.family === 'beamColumn') { const j = faceJoint(b.site), e = nearEnd(b.site, 700); if (e && Math.abs(dot(j.m.f.ex, j.ax.Y)) > 0.9) b.reach(b.site.main, e, add(j.O, scale(j.ax.Y, v.top))); }
  const plates: { ref: PlateRef; base: string; a: number; stand: boolean; end: boolean }[] = [];
  const bodies = () => [b.site.sec, ...(b.site.main ? [b.site.main] : []), ...(b.site.sec2 ? [b.site.sec2] : [])].map((m) => withCut(b, m));
  const V = (x: Val, n: string): number => { try { return evalExpr(x, v); } catch (e) { throw new Error(`${n}: ${(e as Error).message}`); } };
  const surf = (k: string): Surf => { const s = surfaces(b).find((q) => q.key === k); if (!s) throw new Error(k.startsWith('main') && !b.site.main ? 'אין אלמנט נושא בצומת הזה' : `המשטח ${k} אינו קיים`); return s; };
  const at = (s: Surf, x: number, y: number) => add(s.o, add(scale(s.x, x), scale(s.y, y)));

  const motion=(id:string)=>c.constraints?.some(r=>r.relation?.drive===id);
  const solveFrame=(q:JointComp,f:RigidFrame,translate:Vec3[],rotate:Vec3[])=>motion(q.id)?driveComponent(b,surfaces(b),c,q,f,{translate,rotate},(f,r)=>frameDatums(q.id,q.name,b.site.id+'#'+q.id,f).find(d=>d.ref.kind===r.kind&&d.ref.key===r.key&&('axis'in d.ref?d.ref.axis:undefined)===('axis'in r?r.axis:undefined))):f;
  const record=(key:string,name:string,f:RigidFrame)=>{b.frames[key]={frame:f,name,part:b.site.id+'#'+key}};
  function plateData(q:CompPlate,scope:Vars){
    const E=(x:Val,name:string)=>{try{return evalExpr(x,scope)}catch(e){throw Error(name+': '+(e as Error).message)}};
    const n=q.n===undefined?1:E(q.n,'כמות'),step=q.step===undefined?0:E(q.step,'מרווח');
    if(!Number.isInteger(n)||n<1||n>20)throw Error('כמות: נדרש מספר שלם מ-1 עד 20');
    const t=Math.round(E(q.t,'עובי')*10)/10,a=E(q.a,'ריתוך'),rot=E(q.rot,'סיבוב')*Math.PI/180,X=E(q.x,'X'),Y=E(q.y,'Y'),con=outline(q,E);
    if(!(t>=3&&t<=80))throw Error('עובי מחוץ לתחום 3–80');if(a!==0&&!(a>=3&&a<=20))throw Error('גרון ריתוך: 3 עד 20, או 0 בלי ריתוך');
    scope[q.id+'.w']=E(q.w,'רוחב');scope[q.id+'.h']=E(q.h,'גובה');scope[q.id+'.t']=t;
    return {n,step,t,a,rot,X,Y,con};
  }
  function plateSpec(q:CompPlate,d:ReturnType<typeof plateData>,s:Surf,i=0,side=0):PlateSpec{
    const {n,step,t,rot,X,Y,con}=d,p=at(s,X+(i-(n-1)/2)*step,Y),e=add(scale(s.x,Math.cos(rot)),scale(s.y,Math.sin(rot))),w=add(scale(s.x,-Math.sin(rot)),scale(s.y,Math.cos(rot))),key=q.id+(side?"'":'')+(n>1?'.'+(i+1):'');
    return q.mode==='flat'?{key,desc:q.name,o:add(p,scale(s.n,t/2)),x:e,y:w,t,contour:con}:{key,desc:q.name,o:p,x:e,y:s.n,t,contour:con};
  }
  let solved=new Map<string,PlateSpec>();
  if(assemblyRules(c).length){
    const seedVars={...v},seeds=new Map<string,AssemblySeed>();
    for(const q of c.comps??[])if(q.k==='plate')try{
      if(q.when!==undefined&&q.when!==''&&!evalExpr(q.when,seedVars))continue;
      const d=plateData(q,seedVars);
      // Fixed reference plate and moving plate share the exact same seed math.
      if(/^(sec|main)\./.test(q.on)&&!q.both&&d.n===1&&q.when===undefined&&!c.edits?.[q.id]&&!c.featureDrives?.some(f=>f.kind==='plate'&&f.key===q.id)){
        const host=surf(q.on);seeds.set(q.id,{spec:plateSpec(q,d,host),host});
      }
    }catch{/* if referenced, missing seed is a hard assembly failure */}
    try{solved=closeAssembly(b,c,surfaces(b),seeds,seedVars)}catch(e){b.compErrors['assembly']=(e as Error).message}
  }
  const plate = (q: CompPlate) => {
    const d=plateData(q,v),on=q.both?[q.on,opposite(q.on)]:[q.on];
    on.forEach((k,side)=>{const s=surf(k);for(let i=0;i<d.n;i++){
      const spec=plateSpec(q,d,s,i,side),rs=c.constraints?.filter(r=>r.relation?.drive===q.id)??[],assembly=rs.some(r=>isAssemblyMotion(r.relation?.motion));
      const actual=assembly?solved.get(q.id)??spec:rs.length?drivenPlateSpec(b,surfaces(b),c,q,spec,s):spec;
      const ref=b.plate(actual);
      if(d.a>0)plates.push({ref,base:s.part,a:d.a,stand:q.mode==='stand',end:s.key==='sec.end'});
    }});
  };
  const angle = (q: CompAngle) => {
    const pr = tryProfile(q.profile); if (!pr || pr.family !== 'L') throw new Error(`${q.profile} אינו זוויתן`);
    const L = secOf(q.profile), len = V(q.len, 'אורך'), rot = (V(q.rot, 'סיבוב') * Math.PI) / 180, a = V(q.a, 'ריתוך'), X = V(q.x, 'X'), Y = V(q.y, 'Y'); if (!(len >= 20 && len < 3000)) throw new Error('אורך הזוויתן מחוץ לתחום');
    (q.both ? [q.on, opposite(q.on)] : [q.on]).forEach((k, side) => {
      const s = surf(k), f=solveFrame(q,frame(at(s,X,Y),add(scale(s.x,Math.cos(rot)),scale(s.y,Math.sin(rot))),add(scale(s.x,-Math.sin(rot)),scale(s.y,Math.cos(rot)))),[s.x,s.y],[s.n]),e=f.x,w=f.y,p=f.o,ce=add(p,add(scale(s.n,L.h/2),scale(w,L.b/2)));
      const m0 = { start: add(ce, scale(e, -len / 2)), end: add(ce, scale(e, len / 2)), refUp: s.n, rollDeg: 0, mirror: false }, key = `${q.id}${side ? "'" : ''}`;
      const m = b.cleat(key, q.name, q.profile, m0.start, m0.end, s.n, dot(localFrame(m0).u, w) < 0);
      if (a > 0) for (const o of [0, L.b]) b.weld(m.id, s.part, a, add(p, add(scale(w, o), scale(e, -len / 2))), add(p, add(scale(w, o), scale(e, len / 2))));
      record(key,q.name,f);
      b.legs.push({ key: `${key}.1`, name: `${q.name} (${key}), רגל שוכבת`, o: add(p, scale(s.n, L.tw)), x: e, y: w, n: s.n, part: m.id }, { key: `${key}.2`, name: `${q.name} (${key}), רגל ניצבת`, o: p, x: e, y: s.n, n: scale(w, -1), part: m.id });
    });
  };
  const bolts = (q: CompBolts) => {
    const nx = V(q.nx, 'טורים'), ny = V(q.ny, 'שורות'), px = V(q.px, 'מרווח טורים'), py = V(q.py, 'מרווח שורות'), d = V(q.d, 'קוטר'), X = V(q.x, 'X'), Y = V(q.y, 'Y');
    if (![nx, ny].every((n) => Number.isInteger(n) && n >= 1 && n <= 12)) throw new Error('כמות ברגים: מספר שלם מ-1 עד 12 בכל כיוון'); if (!BOLT_SIZES.includes(d)) throw new Error(`M${d} אינו קוטר נתמך`);
    (q.both ? [q.on, opposite(q.on)] : [q.on]).forEach((k, side) => {
      const s = surf(k), ax = scale(s.n, -1), f=solveFrame(q,frame(at(s,X,Y),s.x,s.y),[s.x,s.y],[s.n]),start=b.bolts.length;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const p = add(f.o,add(scale(f.x,(i-(nx-1)/2)*px),scale(f.y,(j-(ny-1)/2)*py))), hit = [...bodies(), ...b.parts.filter((m) => m.kind === 'plate' || m.kind === 'cleat')].flatMap((m) => spans(m, p, ax)).sort((a, c) => a.t0 - c.t0);
        const l = stack(hit, q.through === true); if (!l.length) throw new Error('הבורג לא פוגע בחומר');
        const ids = [...new Set(l.map((x) => x.id))]; if (ids.length < 2) throw new Error('הבורג עובר בחלק אחד בלבד ואינו מחבר דבר');
        const last = l[l.length - 1]!, first = l[0]!, shut = (z: Span, out: number) => hit.some((h) => h.id === z.id && (out > 0 ? h.t0 > z.t1 + 5 : h.t1 < z.t0 - 5)) && [b.site.sec, b.site.main].some((m) => m?.id === z.id && secOf(m.profile).hollow);
        if (shut(last, 1) || shut(first, -1)) throw new Error('אין גישה לאום בתוך הצינור. אפשר לבחור בורג עובר');
        b.bolt(`${q.id}${side ? "'" : ''}.${i * ny + j + 1}`, add(p, scale(ax, first.t0)), ax, d, Math.round((last.t1 - first.t0) * 10) / 10, ids, q.loc);
      }
      // Expose a pattern datum only if every real bolt intersects the mounting
      // plane at its commanded point; individual overrides must not masquerade as a pattern.
      const actual=b.bolts.slice(start),verified=actual.length===nx*ny&&actual.every((bolt,i)=>{
       const p=add(f.o,add(scale(f.x,(Math.floor(i/ny)-(nx-1)/2)*px),scale(f.y,(i%ny-(ny-1)/2)*py)));
       const t=linePlaneT(bolt.p,bolt.axis,{point:s.o,normal:s.n});return t!==null&&Math.hypot(...Object.values(sub(add(bolt.p,scale(bolt.axis,t)),p)))<.001;
      });
      if(verified)record(q.id+(side?"'":''),q.name,f);
      else if(motion(q.id))throw Error('דפוס הברגים בפועל שונה מהדפוס המחושב');
    });
  };
  const stiff = (q: CompStiff) => {
    const m = q.on === 'sec' ? b.site.sec : b.site.main; if (!m) throw new Error('אין אלמנט נושא בצומת הזה');
    const w = view(m), S = w.s; if (!S.isI) throw new Error('צלעות בין אגפים מתאימות לפרופיל I או H');
    const x = V(q.x, 'X'), t = V(q.t, 'עובי'), a = V(q.a, 'ריתוך'); if (!(t >= 3 && t <= 60)) throw new Error('עובי הצלע מחוץ לתחום'); if (!(a >= 3 && a <= 20)) throw new Error('גרון ריתוך: 3 עד 20');
    const s = surf(`${q.on}.a`), f=solveFrame(q,frame(add(sub(s.o,scale(s.n,S.tw/2)),scale(s.x,x)),w.f.ex,w.f.u),[s.x],[]),mid=f.o,D = S.h - 2 * S.tf, W = Math.floor((S.b - S.tw) / 2 - 2), k = Math.ceil(S.r + 2);
    for (const g of (q.sides === 'both' ? ['a', 'b'] : [q.sides]) as ('a' | 'b')[]) {
      const n = scale(w.f.u, (dot(w.f.u, s.n) > 0 ? 1 : -1) * (g === 'a' ? 1 : -1)), pl = b.plate({ key: `${q.id}${g}`, desc: q.name, o: add(mid, scale(n, S.tw / 2)), x: w.f.v, y: n, t, contour: [[-D / 2 + k, 0], [D / 2 - k, 0], [D / 2, k], [D / 2, W], [-D / 2, W], [-D / 2, k]] });
      b.weld(m.id, pl.id, a, b.at(pl, -D / 2 + k, 0), b.at(pl, D / 2 - k, 0), 2 * (D - 2 * k));
      for (const e of [1, -1]) b.weld(m.id, pl.id, a, b.at(pl, (e * D) / 2, k), b.at(pl, (e * D) / 2, W), 2 * (W - k));
    }
    record(q.id,q.name,f);
  };
  const buildOne=(q:JointComp)=>{try {
    if (q.when !== undefined && q.when !== '' && !V(q.when, 'תנאי')) return;
    if (q.k === 'plate') plate(q); else if (q.k === 'angle') angle(q); else if (q.k === 'bolts') bolts(q); else stiff(q);
  } catch (e) { b.compErrors[q.id] = `${q.name}: ${(e as Error).message}`; }};
  if(c.coreCuts?.length){
    for(const q of c.comps??[])if(q.k!=='bolts')buildOne(q);
    buildCoreCuts(b,c,v,m=>withCut(b,m));
    for(const q of c.comps??[])if(q.k==='bolts')buildOne(q);
  }else{for(const q of c.comps??[])buildOne(q);if(c.coreCuts!==undefined)buildCoreCuts(b,c,v,m=>withCut(b,m));}

  // ריתוך בכל מקום שבו שפת הפלטה נוגעת בחלק אחר
  const all = [...bodies(), ...b.parts.filter((m) => m.kind === 'plate' || m.kind === 'cleat')];
  for (const { ref: p, base, a, stand, end } of plates) {
    let done = false; const c2 = p.contour, seen = new Set<string>();
    if (end && !stand) {
      // פלטת קצה: ריתוך סביב החתך של האלמנט
      const S = secOf(b.site.sec.profile), s = surf('sec.end'), k = S.h / 2 / Math.max(0.3, Math.abs(dot(s.x, localFrame(b.site.sec).v)));
      b.weld(b.site.sec.id, p.id, a, at(s, -k, 0), at(s, k, 0), S.round ? Math.PI * S.h : 2 * S.h + (S.isI ? 4 : 2) * S.b); continue;
    }
    c2.forEach((q, i) => {
      const r = c2[(i + 1) % c2.length]!, L = Math.hypot(r[0] - q[0], r[1] - q[1]); if (L < 12) return;
      const mx = (q[0] + r[0]) / 2, my = (q[1] + r[1]) / 2; let nx = (r[1] - q[1]) / L, ny = -(r[0] - q[0]) / L; if (insidePoly(c2, mx + nx, my + ny)) { nx = -nx; ny = -ny; }
      const from = b.at(p, q[0], q[1]), to = b.at(p, r[0], r[1]);
      if (stand) for (const m of all) { if (m.id === p.id || seen.has(`${m.id}${i}`)) continue; // הריתוך רק לאורך המגע בפועל
        const N = Math.max(8, Math.min(200, Math.ceil(L / 5))), hit = Array.from({ length: N }, (_, z) => inside(m, b.at(p, q[0] + ((r[0] - q[0]) * (z + 0.5)) / N + nx * 0.8, q[1] + ((r[1] - q[1]) * (z + 0.5)) / N + ny * 0.8)));
        for (let z = 0; z < N; z++) if (hit[z]) { let w = z; while (w + 1 < N && hit[w + 1]) w++; const l = ((w + 1 - z) * L) / N; if (l >= 12) { seen.add(`${m.id}${i}`); b.weld(m.id, p.id, a, add(from, scale(sub(to, from), z / N)), add(from, scale(sub(to, from), (w + 1) / N)), 2 * l); if (m.id === base) done = true; } z = w; } }
      else { const m = all.find((z) => z.id === base), side = m ? [1, -1].find((g) => inside(m, add(b.at(p, mx - nx * 2, my - ny * 2), scale(p.n, g * (p.t / 2 + 0.8))))) : undefined; if (m && side) { b.weld(m.id, p.id, a, add(from, scale(p.n, (side * p.t) / 2)), add(to, scale(p.n, (side * p.t) / 2))); done = true; } }
    });
    // פלטה רחבה מהמשטח: ריתוך לאורך שפת האלמנט
    const host = stand ? undefined : bodies().find((z) => z.id === base);
    if (host) {
      const near = (z: Span) => Math.min(Math.abs(z.t0), Math.abs(z.t1)), hit = spans(host, p.o, p.n).sort((x, y) => near(x) - near(y))[0];
      if (hit) {
        const w = wallAt(host, p.o, p.n, hit), sd = hit.t0 + hit.t1 > 0 ? 1 : -1, ys = w.contour.map((q) => q[1]), s0 = dot(sub(p.o, w.o), w.x);
        for (const y of [Math.min(...ys), Math.max(...ys)]) {
          const line = (k: number) => add(w.o, add(scale(w.x, s0 + k), scale(w.y, y))), on: number[] = [];
          for (let k = -3000; k <= 3000; k += 2) { const r = sub(line(k), p.o); if (insidePoly(c2, dot(r, p.x), dot(r, p.y))) on.push(k); }
          if (on.length < 8) continue;
          const face = (k: number) => { const q = line(k); return add(q, scale(p.n, (sd * p.t) / 2 - dot(sub(q, p.o), p.n))); };
          b.weld(base, p.id, a, face(on[0]!), face(on[on.length - 1]!)); done = true;
        }
      }
    }
    if (!done) b.compErrors[p.key] = `${p.desc} (${p.key}): הפלטה לא נוגעת בחלק שעליו היא מרותכת`;
  }
  if(b.machining.length){
    const affected=new Set(b.machining.map(q=>q.target));
    for(const w of b.welds)if(w.between.some(q=>affected.has(q)))b.compErrors['coreWeld:'+w.id]='ריתוך על חלק מעובד דורש הגדרת תפר על המוצק הסופי; אין אישור לריתוך אוטומטי זה';
    for(const bolt of b.bolts)if(bolt.holesIn.some(q=>affected.has(q)))b.compErrors['coreBolt:'+bolt.id]='עקיבת ציר לאחר חיסור חושבה, אך מרחקי קדח לשפה המעובדת טרם מאומתים; אין אישור לבורג זה';
    for(const hole of b.holes)if(affected.has(hole.memberId))b.compErrors['coreHole:'+hole.id]='קדח ישן על חלק מעובד אינו מאומת';
  }
}
/** רצף השכבות סביב פני המשטח; בבורג עובר נכללות גם שכבות אחרי חלל */
function stack(h: Span[], through: boolean): Span[] {
  if (!h.length) return []; if (through) return h;
  const i = h.findIndex((x) => x.t0 <= 1.5 && x.t1 >= -1.5); if (i < 0) return [];
  const out = [h[i]!]; let lo = h[i]!.t0, hi = h[i]!.t1;
  for (let k = i + 1; k < h.length && h[k]!.t0 <= hi + 1.5; k++) { out.push(h[k]!); hi = Math.max(hi, h[k]!.t1); }
  for (let k = i - 1; k >= 0 && h[k]!.t1 >= lo - 1.5; k--) { out.unshift(h[k]!); lo = Math.min(lo, h[k]!.t0); }
  return out;
}
/** האלמנט כפי שהמחבר הזה חותך אותו */
export function withCut(b: JointBuilder, m: Member): Member {
  const out = { ...m }, f = localFrame(m);
  for (const r of b.reaches) if (r.memberId === m.id) { const t = dot(sub(r.point, m.start), f.ex); if (r.end === 'b' && t > f.length) out.end = add(m.start, scale(f.ex, t)); else if (r.end === 'a' && t < 0) out.start = add(m.start, scale(f.ex, t)); }
  for (const c of b.cuts) if (c.memberId === m.id) { if (c.end === 'a') out.startCut = c.plane; else out.endCut = c.plane; }
  const ops=b.machining.filter(q=>q.target===m.id);if(ops.length)out.machining=ops;
  return out;
}
export type { JointComp };
