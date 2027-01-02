import { flangeAt } from '../connect/types/hang';
import { add, cross, norm, scale, sub, v3, type Vec3 } from '../core/vec';
import { localFrame } from '../geometry/frame';
import { freeSide, sec, type Sec } from '../profiles/sec';
import { between, cum, divide, type Generator } from './kit';
import { LIP, type Bare } from './cover';
import { blocked, frameRows, halfOf, jambFor, jambs, runsOf, type GapList, type Node } from './gaps';
import type { Opening } from '../model/types';
import { snapTo, splitsOf, transverse,parseLayout, layoutActive, bayKey, cellKey, colKey, kneeKey, oldBraced, purlinDistances, trussLine } from './shed-layout';

const I = ['IPE', 'HEA', 'HEB', 'HEM', 'INP'] as const, H = ['RHS', 'SHS', 'CHS'] as const;

const cold = (n: unknown) => /^[CZ]\d/.test(String(n));

/** סככה או האנגר: מסגרות פורטל, מפתח אחד או יותר, גג דו-שיפועי או חד-שיפועי */
export const shed: Generator = {
  key: 'shed', name: 'סככה / האנגר', desc: 'מסגרות פורטל במפתח אחד או יותר, עם פטות, קשירות וחזיתות',
  params: [
    { key: 'layout', label: 'פריסת מבנה מורחבת', kind: 'select', def: '', options:[], group: 'מידות', when: () => false },
    { key: 'span', label: 'מפתח', kind: 'm', def: 18000, min: 3000, max: 60000, group: 'מידות' },
    { key: 'nspan', label: 'מספר מפתחים', kind: 'int', def: 1, min: 1, max: 6, group: 'מידות' },
    { key: 'bays', label: 'מרווחי מסגרות', kind: 'spans', def: [6000, 6000, 6000, 6000], min: 1500, max: 12000, group: 'מידות' },
    { key: 'height', label: 'גובה בציר העמוד (פני קורה)', kind: 'm', def: 6000, min: 2200, max: 20000, group: 'מידות' },
    { key: 'roof', label: 'צורת גג', kind: 'select', def: 'gable', options: [{ v: 'gable', label: 'דו-שיפועי' }, { v: 'mono', label: 'חד-שיפועי' }], group: 'מידות' },
    { key: 'slope', label: 'שיפוע', kind: 'pct', def: 10, min: 2, max: 60, group: 'מידות' },
    { key: 'column', label: 'עמוד', kind: 'profile', def: 'IPE550', families: [...I, ...H], group: 'שלד' },
    { key: 'rafter', label: 'קורת גג', kind: 'profile', def: 'IPE450', families: [...I, ...H], group: 'שלד' },
    { key: 'eave', label: 'קורת קשר בראש העמודים', kind: 'profile', def: 'HEA140', families: [...I, ...H], group: 'שלד' },
    { key: 'purlin', label: 'פטת גג', kind: 'profile', def: 'Z300x80x25x3', families: ['Z', 'C', 'IPE', 'RHS'], group: 'גג וקירות' },
    { key: 'purlinStep', label: 'מרווח פטות גג', kind: 'm', def: 1500, min: 400, max: 3000, group: 'גג וקירות' },
    { key: 'girts', label: 'פטות קיר', kind: 'bool', def: true, group: 'גג וקירות' },
    { key: 'girt', label: 'פטת קיר', kind: 'profile', def: 'Z260x67x24x3', families: ['C', 'Z', 'RHS'], group: 'גג וקירות', when: (p) => p.girts !== false },
    { key: 'girtStep', label: 'מרווח פטות קיר', kind: 'm', def: 1500, min: 400, max: 3000, group: 'גג וקירות', when: (p) => p.girts !== false },
    { key: 'girtTop', label: 'פטת קיר עליונה, ליד השפה', kind: 'bool', def: true, old: false, group: 'גג וקירות', hint: 'מחזיקה את הקצה העליון של החיפוי בקירות האורך. בלעדיה הפטה שמתחתיה נושאת גם את הרצועה שמעליה', when: (p) => p.girts !== false },
    { key: 'gable', label: 'עמודי חזית', kind: 'bool', def: true, group: 'גג וקירות' },
    { key: 'post', label: 'עמוד חזית', kind: 'profile', def: 'HEA200', families: [...I, ...H], group: 'גג וקירות', when: (p) => p.gable !== false },
    { key: 'postStep', label: 'מרווח מרבי בין עמודי חזית', kind: 'm', def: 6000, min: 1500, max: 12000, group: 'גג וקירות', when: (p) => p.gable !== false },
    { key: 'over', label: 'בליטת גג בחזיתות', kind: 'mm', def: 150, min: 0, max: 1500, group: 'גג וקירות' },
    { key: 'braced', label: 'קשירות', kind: 'select', def: 'ends', options: [{ v: 'none', label: 'ללא' }, { v: 'first', label: 'מפתח ראשון' }, { v: 'ends', label: 'שני מפתחי הקצה' }, { v: 'second', label: 'המפתח השני מכל קצה' }], group: 'ייצוב' },
    { key: 'brace', label: 'אלכסון', kind: 'profile', def: 'L70x7', families: ['L', 'RHS', 'SHS', 'CHS'], group: 'ייצוב', when: (p) => p.braced !== 'none' },
    { key: 'braceTop', label: 'ראש אלכסון הקיר', kind: 'select', def: 'below', options: [{ v: 'below', label: 'על העמוד, מתחת לקורה' }, { v: 'corner', label: 'בפינת העמוד והקורה' }], group: 'ייצוב', when: (p) => p.braced !== 'none' },
    { key: 'tiers', label: 'קומות בקשירת הקיר', kind: 'int', def: 0, min: 0, max: 6, group: 'ייצוב', when: (p) => p.braced !== 'none', hint: '2 ומעלה: בין הקומות עובר מוט לחיצה לכל אורך המבנה, בגובה פטת קיר. שם נכנס לקשירה הכוח שמייצב את העמודים, EN 1993-1-1 5.3.3. החיפוי אינו נחשב כמייצב. 0: לפי גובה המפתח, בלי מוט ביניים' },
    { key: 'strut', label: 'מוט לחיצה בגג', kind: 'profile', def: 'HEA140', families: [...I, ...H], group: 'ייצוב', when: (p) => p.braced !== 'none', hint: 'ממשיך את עמודי החזית אל קשירת הגג' },
    { key: 'fly', label: 'תמיכה לאגף הפנימי בקורת הגג, כל כמה פטות', kind: 'int', def: 2, old: 0, min: 0, max: 12, group: 'ייצוב', hint: '0: ללא. מוט אלכסוני מהפטה לאגף הפנימי. דורש פטות C או Z וקורה מסוג I', when: (p) => cold(p.purlin ?? 'Z260') },
    { key: 'flyCol', label: 'תמיכה לאגף הפנימי בעמודים, כל כמה פטות קיר', kind: 'int', def: 0, min: 0, max: 12, group: 'ייצוב', hint: '0: ללא. גם בעמודי החזית. המוט מעביר לחיצה לפטת הקיר, ופטה חלשה כמו C150x50 אינה עומדת בה', when: (p) => p.girts !== false && cold(p.girt ?? 'C200') },
    { key: 'flyPost', label: 'תמיכה לאגף הפנימי בעמודי החזית', kind: 'select', def: 'yes', options: [{ v: 'yes', label: 'כמו בעמודים' }, { v: 'no', label: 'ללא' }], group: 'ייצוב', hint: 'מוט קצר וקשיח ליד עמוד נמוך תופס את מומנט הסמך של פטת הקיר, והכוח בו עלול להיות גדול. ללא: עמוד החזית נבדק באורך המלא בין הסמכים', when: (p) => p.gable !== false && p.girts !== false && Number(p.flyCol) > 0 },
    { key: 'flyP', label: 'זוויתן התמיכה', kind: 'profile', def: 'L60x6', families: ['L'], group: 'ייצוב', when: (p) => Number(p.fly) > 0 || Number(p.flyCol) > 0 },
    { key: 'hang', label: 'מוטות תלייה לפטות הקיר', kind: 'bool', def: true, old: false, group: 'ייצוב', hint: 'זוויתן באמצע כל מרווח, מפטה לפטה, ובמרווח העליון שני אלכסונים אל העמודים. בחזית המוט נתלה על קורת הגג. דורש פטות C או Z', when: (p) => p.girts !== false && cold(p.girt ?? 'C200') },
    { key: 'lines', label: 'קווי קשירה לאגף החופשי של הפטות, בכל מרווח', kind: 'int', def: 2, old: 0, min: 0, max: 2, group: 'ייצוב', hint: 'זוויתנים מפטה לפטה על האגף הפנימי, בגג ובקיר, עם אלכסון עיגון לכל כיוון. מונעים מהאגף שהחיפוי אינו מחזיק לקרוס לצד. 0: בלי, ובקיר נשאר מוט תלייה אחד' },
    { key: 'hangP', label: 'זוויתן התלייה והקשירה', kind: 'profile', def: 'L60x6', families: ['L'], group: 'ייצוב', when: (p) => p.hang === true || Number(p.lines) > 0 },
    { key: 'hangTip', label: 'מרחק בורג האלכסון מהקורה או מהעמוד', kind: 'mm', def: 50, min: 50, max: 150, group: 'ייצוב', hint: 'לאורך הפטה. אותה תוספת ניתנת גם בקצה השני של האלכסון, מול הזוויתן האנכי. שני ברגים באלכסון עמוס דורשים יותר מקום', when: (p) => p.hang === true || Number(p.lines) > 0 },
  ],
  build(b, p) {
    const span = p.num('span'), n = p.num('nspan'), ys = cum(p.spans('bays')), fk = p.keys('bays'), Hh = p.num('height'), sl = p.num('slope') / 100;
    const mono = p.str('roof') === 'mono', col = p.str('column'), raf = p.str('rafter');
    const sc = sec(col), sr = sec(raf), cos = 1 / Math.hypot(1, sl), parsed=parseLayout(p.str('layout')), cfg=parsed.layout,widths=transverse(span,n,cfg),xs=cum(widths);
    const W = xs[n]!, L = ys.length-1;
    if(parsed.error)b.problem('SHED_LAYOUT',parsed.error);
    if(layoutActive(cfg))b.problem('SHED_REVIEW','תצורה מורחבת: גאומטריה בלבד; יש לאמת מסלול עומסים, סמכים, חיבורי מסבך ועמוד, סבולות והפקה לפני ביצוע','warning');
    const oldB=oldBraced(p.str('braced'),L);
    const isRoof=(f:number)=>cfg.customBracing?!!cfg.roofs[bayKey(fk[f]!,fk[f+1]!)]:oldB.includes(f);
    const wallMode=(i:number,f:number)=>cfg.customBracing?(cfg.walls[cellKey(i,fk[f]!,fk[f+1]!)]??'none'):oldB.includes(f)?'X':'none';
    const gone=(i:number,f:number)=>f>0&&f<L&&!!cfg.omit[colKey(i,fk[f]!)];
    const overA=cfg.front??p.num('over'),overB=cfg.back??p.num('over');
    const stale=(keys:string[],valid:string[])=>{for(const k of keys)if(!valid.includes(k))b.problem('SHED_LAYOUT','בחירה '+k+' מתייחסת לציר שאינו קיים');};
    stale(Object.keys(cfg.omit),xs.flatMap((_,i)=>fk.slice(1,-1).map(f=>colKey(i,f))));
    stale(Object.keys(cfg.roofTrusses),fk);
    stale(Object.keys(cfg.knees),xs.flatMap((_,i)=>fk.flatMap(f=>[-1,1].filter(d=>!(i===0&&d<0)&&!(i===n&&d>0)).map(d=>kneeKey(i,f,d)))));
    if(cfg.customBracing){stale(Object.keys(cfg.walls),[0,n].flatMap(i=>ys.slice(0,-1).map((_,f)=>cellKey(i,fk[f]!,fk[f+1]!))));stale(Object.keys(cfg.roofs),ys.slice(0,-1).map((_,f)=>bayKey(fk[f]!,fk[f+1]!)));}
    for(let i=0;i<=n;i++)for(let f=1;f<L;f++)if(gone(i,f)&&cfg.roofTrusses[fk[f]!])b.problem('SHED_LAYOUT','דילול ומסבך גג באותה מסגרת דורשים תכנון תמיכה ייעודי: מסגרת '+(f+1));
    
    // פני עליון של קורת הגג כפונקציה של x
    const top = roofLine(mono, Hh, sl, xs);
    const drop = sr.h / 2 / cos;
    // המקום שתופסת הברך: פלטת הקצה שלה מול הפטה הראשונה, והמקשח בתחתיתה מול אלכסון הקיר. אחרת הברך נדחית בגלל התנגשות
    /** בצד הגבוה של גג חד-שיפועי הקורה נמוכה יותר בפני העמוד מאשר בצירו */ const knee = (x: number) => kneeRoom(sr.h, mono && x > 0 ? (sc.h / 2) * sl : 0);
    const planes: { key: string; name: string; a: number; b: number }[] = mono
      ? [{ key: 'S', name: 'שיפוע', a: 0, b: W }]
      : xs.slice(0, -1).flatMap((x, i) => [{ key: `L${i}`, name: n > 1 ? `שיפוע שמאל ${i + 1}` : 'שיפוע שמאל', a: x, b: x + widths[i]! / 2 }, { key: `R${i}`, name: n > 1 ? `שיפוע ימין ${i + 1}` : 'שיפוע ימין', a: xs[i+1]!, b: x + widths[i]! / 2 }]);

    const extension=(q:{a:number;b:number})=>({a:q.a===0?q.a-cfg.left:q.a===W?q.a+cfg.right:q.a,b:mono&&q.b===W?q.b+cfg.right:q.b});
    ys.forEach((y, f) => {
      xs.forEach((x, i) => {if(!gone(i,f))b.el(`F${fk[f]!}.C${i}`, 'column', col, v3(x, y, 0), v3(x, y, top(x) - drop));});
      if (mono) xs.slice(0, -1).forEach((x, i) => {const a=i===0?x-cfg.left:x,c=xs[i+1]!+(i===n-1?cfg.right:0);b.el(`F${fk[f]!}.R${i}`, 'rafter', raf, v3(a,y,top(a)-drop),v3(c,y,top(c)-drop));});
      else planes.forEach((q) => {const X=extension(q);b.el(`F${fk[f]!}.R${q.key}`, 'rafter', raf, v3(X.a,y,top(X.a)-drop),v3(X.b,y,top(X.b)-drop));});
      const spec=cfg.roofTrusses[fk[f]!];
      if(spec&&xs.some((_,i)=>[-1,1].some(d=>cfg.knees[kneeKey(i,fk[f]!,d)])))b.problem('SHED_LAYOUT','מסבך גג מבטל אפשרות אלכסון עמוד–קורה באותה מסגרת; הסר את האלכסונים או בטל את המסבך');
      if(spec&&!mono&&spec.panels%2)b.problem('SHED_LAYOUT','מסבך גג דו-שיפועי דורש מספר תאים זוגי כדי לשמור צומת ברכס');
      if(spec&&(mono||spec.panels%2===0))xs.slice(0,-1).forEach((x,i)=>{
        if(gone(i,f)||gone(i+1,f))return;
        const span=widths[i]!,z=(t:number)=>top(x+t*span)-drop,lo=Math.min(z(0),z(1))-spec.depth;
        const bottom=(t:number)=>spec.shape==='level'?lo:spec.shape==='scissor'?lo+Math.min(t,1-t)*span*sl*.5:z(t)-spec.depth;
        trussLine(b,{key:`RT${fk[f]!}.${i}`,a:v3(x,y,0),b:v3(x+span,y,0),top:z,bottom,topProfile:raf,spec,existingTop:true,...(!mono?{breaks:[.5]}:{})});
      });
      if(!spec)xs.forEach((x,i)=>{if(gone(i,f))return;for(const dir of [-1,1]){
        if((i===0&&dir<0)||(i===n&&dir>0)||!cfg.knees[kneeKey(i,fk[f]!,dir)])continue;
        const z=top(x)-drop,run=cfg.kneeRun,down=cfg.kneeDrop;
        if(run>widths[dir<0?i-1:i]!*(mono?1:.5)-sc.h/2||z-down<500){b.problem('SHED_LAYOUT','אלכסון עמוד–קורה מחוץ למפתח או לעמוד: מסגרת '+(f+1));continue;}
        b.el(`KB${fk[f]!}.${i}.${dir<0?'L':'R'}`,'brace',cfg.kneeProfile,v3(x,y,z-down),v3(x+dir*run,y,top(x+dir*run)-drop));
      }});
    });

    // מוט תמיכה לאגף הפנימי: מגוף הפטה אל הפינה שבין הגוף לאגף הפנימי של הנושא, ב-45 מעלות. באותו צד של גוף הפטה שבו עומדת התושבת.
    // at: ציר הנושא מול הפטה. n: מהנושא אל הפטה. T: כיוון הפטה. to: הצד שאליו המוט פונה
    const flyP = p.str('flyP'), sf = sec(flyP), late: (() => void)[] = [], ties: { f: number; a: Vec3; b: Vec3 }[] = [], struts: { f: number; at: Vec3 }[] = [], fly = (key: string, at: Vec3, n: Vec3, T: Vec3, to: 1 | -1, main: string, pur: string) => {
      const M = sec(main), Q = sec(pur); if (!M.isI || !Q.cold || !sf.angle) return;
      const w = freeSide(pur, 1), u = cross(n, T), m = scale(u, w.side), k = (25 + sf.h / 2) / Math.SQRT2 + 6, up = M.h - M.tf - k + Q.h / 2;
      const low = add(at, add(scale(n, k + M.tf - M.h / 2), add(scale(T, to * (M.tw / 2 + k)), scale(u, w.web + w.side * (w.t / 2 + sf.b / 2))))), high = add(low, add(scale(n, up), scale(T, to * up)));
      b.el(key, 'fly', flyP, high, low, cross(norm(add(scale(n, -1), scale(T, -to))), m));
    };
    /** מוט לחיצה שמגיע לקורה באותו מקום תופס את המקום ומחזיק את הקורה בעצמו */
    const taken = (bay: number, at: Vec3) => struts.some((q) => q.f === bay && Math.hypot(q.at.x - at.x, q.at.z - at.z) < 180);
    /** אלכסון גג שעובר במקום שהמוט תופס, מהקורה ועד כמטר ממנה בגובה המוט */
    const tied2 = (bay: number, at: Vec3, to: 1 | -1) => ties.some((q) => q.f === bay && Array.from({ length: 13 }, (_, i) => add(at, v3(0, to * (60 + i * 35), -sr.h / 2 + 40 + i * 35))).some((c) => { const d = sub(q.b, q.a), t = ((c.x - q.a.x) * d.x + (c.y - q.a.y) * d.y + (c.z - q.a.z) * d.z) / (d.x ** 2 + d.y ** 2 + d.z ** 2); return Math.hypot(c.x - q.a.x - d.x * t, c.y - q.a.y - d.y * t, c.z - q.a.z - d.z * t) < 95; }));
    /** הצד שאליו פונה המוט: לתוך המבנה, ולמפתח בלי קשירה כשאפשר */
    const tied = ys.slice(0,-1).map((_,f)=>f).filter(isRoof), side = (f: number): 1 | -1 => (f === ys.length - 1 || (f > 0 && tied.includes(f) && !tied.includes(f - 1)) ? -1 : 1);

    // קורות קשר בראש העמודים
    xs.forEach((x, i) => ys.slice(0, -1).forEach((y, f) => {
      if(gone(i,f)||gone(i,f+1))return;
      const z = top(x) - drop;
      b.el(`E${i}.${fk[f]!}`, 'beam', p.str('eave'), v3(x, y, z), v3(x, ys[f + 1]!, z));
    }));

    // Transfer members span actual surviving columns. No eave beam or wall brace
    // is generated into an omitted column; roof frames remain on their transfer support.
    xs.forEach((x,i)=>{
      let a=0;while(a<L){let c=a+1;while(c<L&&gone(i,c))c++;
      if(c>a+1){const modes=new Set(ys.slice(a+1,c).map((_,k)=>cfg.omit[colKey(i,fk[a+1+k]!)]));
        if(modes.size!==1){b.problem('SHED_LAYOUT','לא ניתן לערב קורה ומסבך באותו רצף דילול');a=c;continue;}
        const kind=[...modes][0],prof=cfg.transferBeam,z=top(x)-drop-sr.h/2/cos-sec(prof).h/2;
        const K=`TR${i}.${fk[a]}.${fk[c]}`;
        if(z-cfg.transferTruss.depth<500&&kind==='truss'){b.problem('SHED_LAYOUT','אין גובה פנוי למסבך נושא במפתח הדילול');a=c;continue;}
        if(kind==='truss')trussLine(b,{key:K,a:v3(x,ys[a]!,0),b:v3(x,ys[c]!,0),top:()=>z,bottom:()=>z-cfg.transferTruss.depth,topProfile:prof,spec:cfg.transferTruss});
        else{b.el(K,'beam',prof,v3(x,ys[a]!,z),v3(x,ys[c]!,z));if(ys[c]!-ys[a]!>b.stock)b.problem('SHED_STOCK','קורה נושאת '+K+' ארוכה מחומר הגלם: נדרש פרט המשך');}
      }a=c;}
    });
    const sh = sec(p.str('hangP')), NL = p.num('lines'), TIP = p.num('hangTip'), /** אותה תוספת גם בקצה השני, מול הזוויתן האנכי */ MORE = TIP - 50;
    /**
     * קווי זוויתנים על האגף הפנימי של פטות, במרווח אחד. l: אורך המרווח. zs: הפטות לפי הסדר. at: הנקודה על ציר הפטה. half: חצי רוחב הנושא בכל צד.
     * roof: בחזית, תחתית קורת הגג. busy: פטות שמוט תמיכה תופס בהן את המקום ליד הנושא.
     */
    const hang = (Q: Sec, key: string, zs: number[], zk: string[], l: number, at: (s: number, z: number) => Vec3, out: Vec3, half: [number, number], roof?: (s: number) => number, busy: (k: number) => boolean = () => false, stay: (k: number) => boolean = busy) => {
      if (!Q.cold || !sh.angle || zs.length < 2 || l < 2000) return; const f = localFrame({ start: at(0, 0), end: at(l, 0), refUp: out, rollDeg: 0, mirror: false }), [u0, u1] = flangeAt(Q, -1), n = scale(out, -1);
      // הבורג קרוב לגוף הפטה ולא באמצע האגף: 30 מ"מ מספיקים לדסקית ולמפתח, והמרחק לשפה החופשית גדל. בלי קווי קשירה הוא נשאר באמצע, כמו בפרויקטים קיימים
      const mid = (u0 + u1) / 2, web = Math.abs(u0) < Math.abs(u1) ? u0 : u1, in30 = Math.min((u1 - u0) / 2, Math.max(30, u1 - u0 - 50)), uB = NL && Q.p.family === 'Z' ? web + Math.sign(mid - web) * in30 : mid;
      const pt = (s: number, z: number) => add(at(s, z), add(scale(n, (Q.h + sh.b) / 2), scale(f.u, uB))), put = (k: string, a: Vec3, c: Vec3) => b.el(k, 'hang', p.str('hangP'), a, c, cross(norm(sub(c, a)), n)), top = zs.length - 1;
      /** עד איפה מגיע מוט התמיכה במישור התלייה, מפני הנושא */ const reach = 420 + Math.max(0, sf.h - 60) * 8;
      const ridge = !!roof && roof(l / 2) > roof(l / 2 - 300) + 1 && roof(l / 2) > roof(l / 2 + 300) + 1;
      /** קו אחד. name: סיומת למזהה, כדי ששמות הקו היחיד לא ישתנו. sides: לאיזה נושא פונים האלכסונים */
      const line = (c0: number, name: string, sides: (0 | 1)[]) => {
        const gap = roof ? roof(c0) - 45 - zs[top]! : 0, tip = (k: 0 | 1, i: number) => { const d = busy(i) ? 620 + Math.max(0, sf.h - 60) * 8 : TIP; return k ? l - half[1] - d : half[0] + d; }, off = (k: 0 | 1, d: number) => c0 + (k ? d : -d);
        zs.slice(1, roof && gap <= 160 ? -1 : undefined).forEach((z, k) => { const s = c0 + (k % 2 ? 30 : -30); put(`${key}${name}.${zk[k]!}`, pt(s, zs[k]!), pt(s, z)); });
        // בחזית: עד קורת הגג. אלכסון שם היה פועל כקשירה כשהמסגרת זזה לצד. פטה שצמודה לקורה אינה נתלית
        if (roof) { const c = c0 + (top % 2 ? 30 : -30); put(`${key}${name}.T`, pt(c, gap > 160 ? zs[top]! : zs[top - 1]!), add(at(c, roof(c) - 45), scale(n, (Q.h + sh.b) / 2))); return; }
        // האלכסון מתחיל בפטה רחוקה מספיק, כדי שלא יהיה שטוח
        let hi = top; while (hi > 1 && busy(hi)) hi--; if (busy(hi)) hi = top; let low = hi - 1; while (low > 0 && zs[hi]! - zs[low]! < 0.15 * l) low--;
        // קיר נמוך: האלכסון היורד מתחיל מעל תחילת העולה, והם היו מצטלבים. שניהם יוצאים מאותה פטה, כל עוד העולה משופע מספיק (3:10)
        let up = 1; while (up < top && zs[up]! - zs[0]! < 0.15 * l) up++; const flat = !!NL && up > low && up < hi && zs[hi]! - zs[up]! >= 0.3 * Math.min(c0, l - c0); if (flat) low = up;
        for (const k of sides) {
          // פטה שהאלכסון מדלג עליה ויש בה מוט תמיכה: הקצה זז מהנושא עד שהאלכסון עובר מחוץ למוט
          const e = tip(k, hi), rest = (s: number) => (k ? l - half[1] - s : s - half[0]), A = rest(off(k, 110 + MORE)); let d = rest(e);
          for (let j = low + 1; j < hi; j++) if (stay(j)) { const t = Math.min(1, (zs[j]! + sf.h - zs[low]!) / (zs[hi]! - zs[low]!)); d = Math.max(d, A - (A - reach) / t); }
          put(`${key}${name}.D${'AB'[k]!}`, pt(off(k, 110 + MORE), zs[low]!), pt(k ? l - half[1] - d : half[0] + d, zs[hi]!));
        }
        // לכיוון השני: עד הפטה הראשונה
        if (NL) { for (const k of sides) {
          // מוט תמיכה בפטה הראשונה: אלכסון משופע מספיק עובר מעליו. אלכסון שטוח מתחיל מעבר לו
          const from = off(k, (flat ? 320 : up === low ? 200 : 110) + MORE), side = half[k]!, d0 = k ? l - side - tip(k, 0) : tip(k, 0) - side, A = k ? l - side - from : from - side, over = stay(0) && !busy(0) && ((250 - d0) / (A - d0)) * (zs[up]! - zs[0]!) < 75 + sf.h / 2 + 0.65 * sh.b, d = over ? reach : d0;
          put(`${key}${name}.D${'CD'[k]!}`, pt(from, zs[up]!), pt(k ? l - side - d : side + d, zs[0]!));
        } }
      };
      // אמצע המרווח מתחת לרכס: פלטות הרכס תופסות את המקום, ולכן המוט זז הצידה
      if (NL < 2) line(ridge ? l / 2 - 500 : l / 2, '', [0, 1]); else { line(l / 3, '.1', [0]); line((2 * l) / 3, '.2', [1]); }
    };
    const inPosts = xs.slice(0, -1).flatMap((x,i) => divide(x, xs[i+1]!, p.num('postStep')).slice(1, -1)), innerAt = new Set(Object.keys(cfg.inner).filter((k) => k.startsWith('T:')).map((k) => k.split(':')[1]!));
    const posts = p.bool('gable') ? xs.slice(0, -1).flatMap((x,i) => divide(x, xs[i+1]!, p.num('postStep')).slice(1, -1)) : [];
    // פטות גג
    const pur = p.str('purlin'), sp = sec(pur), over = p.num('over');
    for (const q of planes) {
      const dir = Math.sign(q.b - q.a), nrm = norm(v3(-dir * sl, 0, 1));
      // הפטה הראשונה על קורת הגג עצמה, אחרי פלטת הקצה שבפני העמוד
      const X=extension(q),{px,error}=roofRows(p,cfg,q,X,posts)
      if(error){b.problem('SHED_LAYOUT',q.name+': '+error);continue}
      const pk = b.ids(`P${q.key}`, px.map((x) => Math.abs(x - X.a)), 'both');
      px.forEach((x, k) => {
        const c = add(v3(x, 0, top(x)), scale(nrm, sp.h / 2));
        b.line(`P${q.key}.${pk[k]!}`, 'purlin', pur, ys.map((y) => v3(c.x, y, c.z)), nrm, over, fk, cfg.front!==null||cfg.back!==null||cfg.stock!==null?{start:overA,end:overB,stock:cfg.stock??b.stock}:undefined);
        /** בפטה הזו יש מוט תמיכה ליד כל נושא */ const held = (k: number) => { const n = p.num('fly'); return !!n && k > 0 && !(mono && k === px.length - 1) && (px.length - 1 - k) % n === 0; };
        if (NL && !k) { const s0 = 1 / cos; ys.slice(0, -1).forEach((y, f) => hang(sp, `HR${q.key}.${fk[f]!}`, px.map((x) => Math.abs(x - px[0]!) * s0), pk, ys[f + 1]! - y, (s, d) => v3(c.x + dir * d * cos, y + s, c.z + d * cos * sl), nrm, [sr.b / 2, sr.b / 2], undefined, held)); }
        // נספר מהרכס: שם האגף הפנימי לחוץ ביותר בעילוי. הפטה שליד עמוד צמודה לברך, ואין בה מוט
        if (held(k)) late.push(() => ys.forEach((y, f) => {
          const at = add(v3(c.x, y, c.z), scale(nrm, -(sp.h + sr.h) / 2)), to = [side(f), -side(f) as 1 | -1].find((s) => (s > 0 ? f < ys.length - 1 : f > 0) && !taken(s > 0 ? f : f - 1, at) && !tied2(s > 0 ? f : f - 1, at, s)); if (to && !((f === 0 || f === ys.length - 1 || innerAt.has(fk[f]!)) && (f === 0 || f === ys.length - 1 ? posts : inPosts).some((x) => Math.abs(x - at.x) < 300))) fly(`FB${q.key}.${pk[k]!}.${fk[f]!}`, at, nrm, v3(0, 1, 0), to, raf, pur);
        }));
      });
    }

    // עמודי חזית
    const last = ys.length - 1, sg = sec(p.str('girt')); let gk: string[] = [];
    if (p.bool('gable')) {
      const ps = sec(p.str('post'));
      gk = b.ids('G', posts, 'none');
      for (const [e, y, out] of [[0, 0, -1], [1, ys[last]!, 1]] as const) {
        const yc = y + out * (sc.b / 2 - ps.h / 2);
        posts.forEach((x, i) => b.el(`G${e}.C${gk[i]!}`, 'column', p.str('post'), v3(x, yc, 0), v3(x, yc, top(x) - drop), v3(0, 1, 0)));
      }
    }
    // פטות קיר
    const wz: [number[], number[]] = [[], []];
    // חיפוי לפי חלקים. בלי חלקים פתוחים הקיר נבנה כמו קודם
    const splits = splitsOf(cfg.cladParts, cfg.cladLow, Hh), anyOpen = Object.keys(cfg.open).length > 0, cellwise = anyOpen || Object.values(cfg.gaps).some((g) => !/^[TA]:/.test(g.cell)), rows = splits.length + 1, shutAt = (cell: string) => (r: number) => r >= 0 && r < rows && !cfg.open[`${cell}:${r}`];
    /** גבולות החלקים בכל קיר, אחרי התאמה לפטות */ const lineOf: Record<string, number[]> = {}, supKey = (x: number) => (x === 0 ? 'L' : gk[posts.indexOf(x)] ?? `C${xs.indexOf(x)}`);
    /** אילו פטות יש במרווח הזה: הרגילות שבתוך חלק סגור, ועוד אחת בשפה שאין לידה פטה. קבוצות רצופות */
    const rowsAt = (marks: number[], zs: number[], zk: string[], cell: string) => { const shut = shutAt(cell), all = [...zs.map((z, k) => ({ z, k: zk[k]! })), ...marks.flatMap((z, r) => (zs.includes(z) ? [] : [{ z, k: `S${r}` }]))].sort((a, c) => a.z - c.z), row = (z: number) => marks.filter((m) => m <= z).length;
      const has = all.filter((q) => (q.k[0] === 'S' ? shut(row(q.z - 1)) !== shut(row(q.z + 1)) : shut(row(q.z - 1)) || shut(row(q.z + 1)))), groups: (typeof has)[] = []; has.forEach((q, i) => { const a = has[i - 1]; if (a && shut(row((a.z + q.z) / 2))) groups[groups.length - 1]!.push(q); else groups.push([q]); }); return { has: new Set(has.map((q) => q.k)), groups, all }; };
    /** הפתחים של משבצת אחת. פתח בחלק שאינו מחופה ממתין, ואין לו שלד */
    const gapsOf = (cell: string, m: number[], shut: (r: number) => boolean): GapList => Object.entries(cfg.gaps).filter(([, g]) => g.cell === cell && Array.from({ length: m.length + 1 }, (_, r) => r).every((r) => shut(r) || g.z >= (m[r] ?? Infinity) || g.z + g.h <= (r ? m[r - 1]! : 0))).sort((a, c) => a[1].x - c[1].x);
    /** עמודונים, משקוף וסף לפתח בהיקף: מהקרקע או מהפטה שמתחת, עד הפטה שמעל */
    const trim = (nodes: Node[], rowsIn: (bay: number) => number[], jp: string, at: (s: number, z: number, jamb?: boolean) => Vec3, out: Vec3) => nodes.forEach((a) => {
      if (a.jamb?.side !== 'a') return; const { g, id } = a.jamb, c = nodes.find((q) => q.key === `${id}b`)!, gw = p.str('girt'), bw = sec(gw).b, l = rowsIn(a.bay), free = l.filter((z) => z - bw / 2 >= g.z + g.h - 1 || z + bw / 2 <= g.z + 1), up = free.filter((z) => z > g.z + g.h)[0], low = free.filter((z) => z < g.z + 1).at(-1);
      if (up === undefined) { b.problem('OPENING', 'אין פטת קיר מעל פתח, ולכן אין לעמודונים שלו סמך עליון. מנמיכים את הפתח או מוסיפים פטה'); return; }
      for (const q of [a, c]) b.el(`JB${id}.${q.jamb!.side}`, 'column', jp, at(q.s, g.z > 50 && low !== undefined ? low - 80 : 0, true), at(q.s, up + 80, true), out);
      const half = halfOf(jp); for (const f of frameRows(g, 0, l, bw)) b.line(`G${f.k}${id}`, 'girt', gw, [at(a.s, f.z), at(c.s, f.z)], out, half, ['0']);
    });
    /** הפתחים של קיר במערכת של המשטח. x: מיקום שפת הפתח במשטח */
    const openings = (l: GapList, x: (g: GapList[number][1]) => number): Opening[] => l.map(([id, g]) => ({ id, kind: g.kind, x: x(g), z: g.z, w: g.w, h: g.h }));
    const jo = jambFor(cfg.jamb, 120);
    /** קטעי המפתח שבין עמוד לעמודון, ובכל אחד קבוצות הפטות הרצופות */
    const bare = (nodes: Node[], bay: number, groups: { z: number; k: string }[][], f: (a: Node, c: Node, l: { z: number; k: string }[], key: string, last: boolean) => void) => nodes.forEach((a, i) => { if (a.bay !== bay || !nodes[i + 1]) return; let n = 0; groups.forEach((l, gi) => { let cur: typeof l = []; const end = (last: boolean) => { if (cur.length > 1) f(a, nodes[i + 1]!, cur, `.${a.key}${n++ ? `.g${n}` : ''}`, last); cur = []; }; l.forEach((q) => { if (blocked(a, q.z, sg.b)) end(false); else cur.push(q); }); end(gi === groups.length - 1); }); });
    if (p.bool('girts')) {
      const nf = p.num('flyCol'), step = p.num('girtStep'), g = p.str('girt'), zMax = Math.max(...xs.map(top), mono ? 0 : Hh + Math.max(...widths)*sl/2);
            const levels = (lim: number) => { const l: number[] = []; for (let z = Math.min(step, 1200); z < lim; z += step) l.push(z); return l; };
      for (const [e, x, out] of [[0, 0, -1], [1, W, 1]] as const) {
        const xf = x + out * (sc.h / 2 + sg.h / 2);
        const lim = top(x) - drop - sr.h / 2 - 150, own = cfg.rows[e ? 'R' : 'L'], zs = own ? [...own] : levels(lim); if (own?.some((z) => z > lim + 60)) b.problem('ROWS', 'פטת קיר שנקבעה ידנית נמצאת מעל ראש הקיר'); if (!own && p.bool('girtTop') && lim - (zs[zs.length - 1] ?? 0) > 400) zs.push(lim); wz[e as 0 | 1] = zs; const wk = b.ids(`W${e}`, zs, 'start');
        const marks = (lineOf[e ? 'R' : 'L'] = splits.map((z) => snapTo(z, zs))), axis = e === 0 ? 0 : n, per = cellwise ? ys.slice(1).map((_, f) => rowsAt(marks, zs, wk, cellKey(axis, fk[f]!, fk[f + 1]!))) : [], rowZ = (f: number) => per[f]!.all.filter((q) => per[f]!.has.has(q.k)).map((q) => q.z);
        const nodes: Node[] = ys.flatMap((y, f) => [{ s: y, key: fk[f]!, bay: f }, ...(f < L && cellwise && !gone(axis, f) && !gone(axis, f + 1) ? jambs(gapsOf(cellKey(axis, fk[f]!, fk[f + 1]!), marks, shutAt(cellKey(axis, fk[f]!, fk[f + 1]!))), y, f, sec(jo).b) : [])]), framed = nodes.length > ys.length;
        if (framed) trim(nodes, rowZ, jo, (s, z, j) => v3(j ? x + out * (sc.h - sec(jo).h) / 2 : xf, s, z), v3(out, 0, 0));
        if (cellwise) for (const { z, k } of per[0]!.all) {
          if (framed) { const on = nodes.filter((q) => q.jamb || !gone(axis, q.bay)), edge = (q: Node) => (q.jamb ? halfOf(jo) : q.bay === 0 || q.bay === L ? over : 150); runsOf(on, (i) => { const q = on[i]!, e = on[i + 1]!.jamb ? q.bay : on[i + 1]!.bay - 1; for (let f = q.bay; f <= e; f++) if (!per[f]!.has.has(k)) return false; return !blocked(q, z, sg.b); }).forEach((r) => b.line(`W${e}.${k}`, 'girt', g, r.map((q) => v3(xf, q.s, z)), v3(out, 0, 0), over, r.map((q) => q.key), { start: edge(r[0]!), end: edge(r.at(-1)!), stock: b.stock })); }
          else for (let f = 0; f < L; f++) { if (!per[f]!.has.has(k)) continue; let c = f; while (c < L && per[c]!.has.has(k)) c++; const sf = ys.map((_, j) => j).filter((j) => j >= f && j <= c && !gone(axis, j)); b.line(`W${e}.${k}`, 'girt', g, sf.map((j) => v3(xf, ys[j]!, z)), v3(out, 0, 0), over, sf.map((j) => fk[j]!), sf.length === ys.length ? undefined : { start: f ? 150 : over, end: c < L ? 150 : over, stock: b.stock }); f = c; }
          const i = wk.indexOf(k); if (nf && i >= 0 && (i + 1) % nf === 0) ys.forEach((y, f) => { const to = [side(f), -side(f) as 1 | -1].find((s) => per[s > 0 ? f : f - 1]?.has.has(k)); if (to && !gone(axis, f) && z < top(x) - drop - sr.h / 2 - knee(x)) fly(`FC${e}.${k}.${fk[f]!}`, v3(x, y, z), v3(out, 0, 0), v3(0, 1, 0), to, col, g); });
        } else zs.forEach((z, k) => {
          const sf=ys.map((_,f)=>f).filter(f=>!gone(e===0?0:n,f));
          b.line(`W${e}.${wk[k]!}`, 'girt', g, sf.map(f=>v3(xf,ys[f]!,z)), v3(out,0,0),over,sf.map(f=>fk[f]!),sf.length!==ys.length?{start:over,end:over,stock:b.stock}:undefined);
          if (nf && (k + 1) % nf === 0) ys.forEach((y, f) => {if(!gone(e===0?0:n,f)&&z<top(x)-drop-sr.h/2-knee(x))fly(`FC${e}.${wk[k]!}.${fk[f]!}`, v3(x, y, z), v3(out, 0, 0), v3(0, 1, 0), side(f), col, g);});
        });
        if (cellwise) { if (p.bool('hang') || NL) ys.slice(0, -1).forEach((y, f) => { if (nodes.some((q) => q.jamb && q.bay === f)) return bare(nodes, f, per[f]!.groups, (a, c, l, key) => hang(sg, `HW${e}.${fk[f]!}${key}`, l.map((q) => q.z), l.map((q) => q.k), c.s - a.s, (s, z) => v3(xf, a.s + s, z), v3(out, 0, 0), [a, c].map((q) => (q.jamb ? sec(jo).b : sc.b) / 2) as [number, number], undefined, undefined, (k) => { const i = wk.indexOf(l[k]!.k); return !!nf && i >= 0 && (i + 1) % nf === 0; })); if (!gone(axis, f) && !gone(axis, f + 1)) per[f]!.groups.forEach((l, j) => hang(sg, `HW${e}.${fk[f]!}${j ? `.g${j}` : ''}`, l.map((q) => q.z), l.map((q) => q.k), ys[f + 1]! - y, (s, z) => v3(xf, y + s, z), v3(out, 0, 0), [sc.b / 2, sc.b / 2], undefined, undefined, (k) => { const i = wk.indexOf(l[k]!.k); return !!nf && i >= 0 && (i + 1) % nf === 0; })); }); }
        else if (p.bool('hang') || NL) ys.slice(0, -1).forEach((y, f) => {if(!gone(e===0?0:n,f)&&!gone(e===0?0:n,f+1))hang(sg, `HW${e}.${fk[f]!}`, zs, wk, ys[f + 1]! - y, (s, z) => v3(xf, y + s, z), v3(out, 0, 0), [sc.b / 2, sc.b / 2], undefined, undefined, (k) => !!nf && (k + 1) % nf === 0);});
      }
      if (p.bool('gable')) for (const [e, y, out] of [[0, 0, -1], [1, ys[last]!, 1]] as const) {
        const yf = y + out * (sc.b / 2 + sg.h / 2), sup = [...xs, ...posts].sort((a, c) => a - c);
        const mine = cfg.rows[e ? 'B' : 'F'], zs = mine ? [...mine] : levels(zMax), hk = b.ids(`H${e}`, zs, 'start'), w = (x: number) => (posts.includes(x) ? sec(p.str('post')).b : sc.h) / 2;
        const gs = e ? 'B' : 'F', marks = (lineOf[gs] = splits.map((z) => snapTo(z, zs))), tall = (x: number, z: number) => top(x) - drop - sr.h / 2 > z + sg.b, per = cellwise ? sup.slice(1).map((_, i) => rowsAt(marks, zs, hk, `${gs}:${supKey(sup[i]!)}`)) : [];
        const js = sec(jo), nodes: Node[] = sup.flatMap((x, i) => [{ s: x, key: supKey(x), bay: i }, ...(i < sup.length - 1 && cellwise ? jambs(gapsOf(`${gs}:${supKey(x)}`, marks, shutAt(`${gs}:${supKey(x)}`)), x, i, js.b) : [])]), framed = nodes.length > sup.length, under = (x: number) => top(x) - drop - sr.h / 2 / cos;
        if (framed) trim(nodes, (i) => per[i]!.all.filter((q) => per[i]!.has.has(q.k) && tall(sup[i]!, q.z) && tall(sup[i + 1]!, q.z)).map((q) => q.z), jo, (s, z, j) => v3(s, j ? y + out * (sc.b - js.h) / 2 : yf, z), v3(0, out, 0));
        if (cellwise) {
          if (p.bool('hang') || NL) sup.slice(1).forEach((x1, i) => { const x0 = sup[i]!; if (nodes.some((q) => q.jamb && q.bay === i)) return bare(nodes, i, per[i]!.groups, (a, c, l, key, last) => { const q = l.filter((r) => tall(a.s, r.z) && tall(c.s, r.z)); hang(sg, `HH${e}.${supKey(x0)}${key}`, q.map((r) => r.z), q.map((r) => r.k), c.s - a.s, (s, z) => v3(a.s + s, yf, z), v3(0, out, 0), [a, c].map((r) => (r.jamb ? js.b / 2 : w(r.s))) as [number, number], last && shutAt(`${gs}:${supKey(x0)}`)(rows - 1) ? (s) => under(a.s + s) : undefined); }); per[i]!.groups.forEach((l, j) => { const q = l.filter((r) => tall(x0, r.z) && tall(x1, r.z)), roofed = l === per[i]!.groups.at(-1) && shutAt(`${gs}:${supKey(x0)}`)(rows - 1); hang(sg, `HH${e}.${supKey(x0)}${j ? `.g${j}` : ''}`, q.map((r) => r.z), q.map((r) => r.k), x1 - x0, (s, z) => v3(x0 + s, yf, z), v3(0, out, 0), [w(x0), w(x1)], roofed ? (s) => top(x0 + s) - drop - sr.h / 2 / cos : undefined); }); });
          for (const { z, k } of per[0]!.all) {
            if (framed) { const on = nodes.filter((q) => q.jamb || tall(q.s, z)), edge = (q: Node) => (q.jamb ? halfOf(jo) : 60); runsOf(on, (i) => { const q = on[i]!, n = on[i + 1]!, next = n.jamb ? q.bay : n.bay - 1; return next === q.bay && per[q.bay]!.has.has(k) && (!n.jamb && !q.jamb ? true : tall(sup[q.bay]!, z) && tall(sup[q.bay + 1]!, z)) && !blocked(q, z, sg.b); }).forEach((r) => { b.line(`H${e}.${k}`, 'girt', g, r.map((q) => v3(q.s, yf, z)), v3(0, out, 0), 60, r.map((q) => q.key), { start: edge(r[0]!), end: edge(r.at(-1)!), stock: b.stock }); const t = hk.indexOf(k); if (nf && p.str('flyPost') !== 'no' && t >= 0 && (t + 1) % nf === 0) r.forEach((q, i) => { const m = posts.indexOf(q.s); if (m >= 0) fly(`FP${e}.${k}.${gk[m]!}`, v3(q.s, y + out * (sc.b / 2 - sec(p.str('post')).h / 2), z), v3(0, out, 0), v3(1, 0, 0), i < r.length - 1 ? 1 : -1, p.str('post'), g); }); }); continue; }
            const runs: number[][] = []; sup.forEach((x, i) => { if (!tall(x, z)) return; const last = runs[runs.length - 1]; if (last && last[last.length - 1] === i - 1 && per[i - 1]!.has.has(k)) last.push(i); else runs.push([i]); });
            const real = runs.filter((r) => r.length > 1); if (!real.length) continue; const rk = b.ids(`H${e}.${k}:r`, real.map((r) => (sup[r[0]!]! + sup[r[r.length - 1]!]!) / 2), 'none');
            real.forEach((r, j) => { b.line(`H${e}.${k}.${rk[j]!}`, 'girt', g, r.map((i) => v3(sup[i]!, yf, z)), v3(0, out, 0), 60); const q = hk.indexOf(k); if (nf && p.str('flyPost') !== 'no' && q >= 0 && (q + 1) % nf === 0) r.forEach((i, t) => { const x = sup[i]!, m = posts.indexOf(x); if (m >= 0) fly(`FP${e}.${k}.${gk[m]!}`, v3(x, y + out * (sc.b / 2 - sec(p.str('post')).h / 2), z), v3(0, out, 0), v3(1, 0, 0), t < r.length - 1 ? 1 : -1, p.str('post'), g); }); });
          }
          continue;
        }
        if (p.bool('hang') || NL) sup.slice(1).forEach((x1, i) => { const x0 = sup[i]!, k = zs.filter((z) => [x0, x1].every((x) => top(x) - drop - sr.h / 2 > z + sg.b)).length; hang(sg, `HH${e}.${x0 === 0 ? 'L' : gk[posts.indexOf(x0)] ?? `C${xs.indexOf(x0)}`}`, zs.slice(0, k), hk, x1 - x0, (s, z) => v3(x0 + s, yf, z), v3(0, out, 0), [w(x0), w(x1)], (s) => top(x0 + s) - drop - sr.h / 2 / cos); });
        zs.forEach((z, k) => {
          // רק בין סמכים שמגיעים לגובה הזה
          let run: Vec3[] = []; const runs: Vec3[][] = [];
          const flush = () => { if (run.length > 1) runs.push(run); run = []; };
          for (const x of sup) { if (top(x) - drop - sr.h / 2 > z + sg.b) run.push(v3(x, yf, z)); else flush(); }
          flush();
          const rk = b.ids(`H${e}.${hk[k]!}:r`, runs.map((l) => (l[0]!.x + l[l.length - 1]!.x) / 2), 'none');
          runs.forEach((l, r) => {
            b.line(`H${e}.${hk[k]!}.${rk[r]!}`, 'girt', g, l, v3(0, out, 0), 60);
            if (nf && p.str('flyPost') !== 'no' && (k + 1) % nf === 0) l.forEach((c, i) => { const n = posts.indexOf(c.x); if (n >= 0) fly(`FP${e}.${hk[k]!}.${gk[n]!}`, v3(c.x, y + out * (sc.b / 2 - sec(p.str('post')).h / 2), z), v3(0, out, 0), v3(1, 0, 0), i < l.length - 1 ? 1 : -1, p.str('post'), g); });
          });
        });
      }
    }
    // קשירות: קיר בין עמודים חיצוניים, וגג בין קורות
    const br = p.str('braced'), prof=p.str('brace'), mid: [Set<number>, Set<number>] = [new Set(), new Set()];
    for(let f=0;f<L;f++)for(const [i,x] of [[0,0],[n,W]] as const){
      const mode=wallMode(i,f);if(mode==='none')continue;
      if(gone(i,f)||gone(i,f+1)){b.problem('SHED_LAYOUT','קשירת קיר במפתח '+(f+1)+' בציר '+(i+1)+' נשענת על עמוד מבוטל. שנה את הבחירה');continue;}
      const y0=ys[f]!,y1=ys[f+1]!,z0=X_FOOT,z1=p.str('braceTop')==='corner'?top(x)-drop:top(x)-drop-sr.h/2-knee(x);
      const key=`BW${i}.${fk[f]!}`;
      if(mode==='X'){
        const T=p.num('tiers'),m=wallTiers(T,z1,y1-y0);
        if(!T&&m>1)b.problem('BRACE_TIERS','קשירת הקיר גבוהה ומחולקת ל-'+m+' קומות בלי מוט לחיצה ביניהן: האלכסונים מכופפים את העמודים. אפשר לבחור "קומות בקשירת הקיר": '+m,'warning');
        // הצמתים ליד פטות הקיר הקרובות לחלוקה שווה, כדי שכוח הייצוב ייכנס לקשירה ולא יכופף את העמוד. מתחת לפטה, כי בגובה שלה עובר מוט התמיכה לאגף הפנימי, ורחוק יותר כשמוט הלחיצה גבוה
        const under=Math.max(170,80+sec(p.str('strut')).h/2);
        const near=(z:number)=>{const l=wz[i?1:0].filter(q=>q-z0>900&&z1-q>900);return l.length?l.reduce((c,q)=>Math.abs(q-z)<Math.abs(c-z)?q:c)-under:z;};
        const cuts=[z0,...(T?[...new Set(Array.from({length:m-1},(_,k)=>near(z0+(z1-z0)*(k+1)/m)))]:Array.from({length:m-1},(_,k)=>z0+(z1-z0)*(k+1)/m)),z1],gap=T?230:160,up=T?400:160,last=cuts.length-2;
        const bk=b.ids(key,cuts.slice(1).map((c,k)=>(c+cuts[k]!)/2),'none');
        for(let k=0;k<=last;k++){if(cfg.skip[`w:${cellKey(i,fk[f]!,fk[f+1]!)}:${k}`])continue;const a=cuts[k]!+(k?up:0),c=cuts[k+1]!-(k<last?gap:0);b.cross(key+'.'+bk[k]!,prof,v3(x,y0,a),v3(x,y1,c),v3(x,y0,c),v3(x,y1,a));}
        if(T)for(const z of cuts.slice(1,-1))mid[i?1:0].add(z);
      }else if(mode==='beam'){
        // המשך קורת האגד במפתח שכן: אותו מפלס, בלי אלכסונים
        b.el(key+'.B','beam',cfg.bBeam,v3(x,y0,top(x)-drop-sr.h/2-cfg.bGap-sec(cfg.bBeam).h/2),v3(x,y1,top(x)-drop-sr.h/2-cfg.bGap-sec(cfg.bBeam).h/2));
      }else if(mode==='B'){
        const bh=sec(cfg.bBeam).h,z=top(x)-drop-sr.h/2-cfg.bGap-bh/2,run=cfg.bDrop/Math.tan(cfg.bAngle*Math.PI/180);
        if(2*run+300>=y1-y0||z-cfg.bDrop<500){b.problem('SHED_LAYOUT','אגד B אינו נכנס במפתח '+(f+1));continue;}
        b.el(key+'.B','beam',cfg.bBeam,v3(x,y0,z),v3(x,y1,z));
        b.el(key+'.K1','brace',cfg.bBrace,v3(x,y0,z-cfg.bDrop),v3(x,y0+run,z));
        b.el(key+'.K2','brace',cfg.bBrace,v3(x,y1,z-cfg.bDrop),v3(x,y1-run,z));
      }else{
        const z=top(x)-drop-sr.h/2-cfg.bGap-sec(cfg.bBeam).h/2;
        if(z-cfg.wallTruss.depth<500){b.problem('SHED_LAYOUT','גובה לא מספיק למסבך קשירה במפתח '+(f+1));continue;}
        trussLine(b,{key:key+'.T',a:v3(x,y0,0),b:v3(x,y1,0),top:()=>z,bottom:()=>z-cfg.wallTruss.depth,topProfile:cfg.bBeam,spec:cfg.wallTruss});
      }
    }
    // מוט הלחיצה ממשיך בכל המפתחים, כמו קורת הקשר שבראש העמודים: כך כל עמוד נתמך בצירו ולא רק דרך הפטה
    for(const [k,i,x] of [[0,0,0],[1,n,W]] as const){const zs=[...mid[k]].sort((a,c)=>a-c),zk=b.ids(`BS${i}`,zs,'none');zs.forEach((z,j)=>{for(let f=0;f<L;f++)if(!gone(i,f)&&!gone(i,f+1))b.el(`BS${i}.${zk[j]!}.${fk[f]!}`,'beam',p.str('strut'),v3(x,ys[f]!,z),v3(x,ys[f+1]!,z));});}
    const bays=ys.slice(0,-1).map((_,f)=>f).filter(isRoof);
    if(bays.length){
      // קשירת גג: צומת בכל עמוד חזית, כדי שהרוח על החזית תעבור ישר לקשירה ולא תכופף ותפתל את קורת הגג
      const strut = p.str('strut'), far = !cfg.customBracing&&br === 'first' ? ys.slice(1).map((_, f) => f) : cfg.customBracing?ys.slice(1).map((_,f)=>f):br==='second'?[...new Set([0,...bays,L-1])]:bays;
      for (const q of planes) {
        const dir = Math.sign(q.b - q.a), z = (x: number) => Hh + Math.abs(x - q.a) * sl - drop, w = Math.min(...(cfg.roofEven ? ys.slice(1).map((_, f) => f) : bays).map((f) => ys[f + 1]! - ys[f]!));
        const nodes = roofNodes(cfg.roofParts, sc.h / 2, Math.abs(q.b - q.a), posts.map((x) => (x - q.a) * dir), w);
        const nk = b.ids(`N${q.key}`, nodes, 'both'), bk = b.ids(`BR${q.key}`, between(nodes), 'none');
        for (const f of bays) nodes.slice(1).forEach((c, k) => {
          if (cfg.skip[`r:${bayKey(fk[f]!, fk[f + 1]!)}:${q.key}:${k}`]) return;
          const y0 = ys[f]!, y1 = ys[f + 1]!, u = q.a + dir * (nodes[k]! + (k ? 200 : 0)), v = q.a + dir * (c - 200);
          ties.push({ f, a: v3(u, y0, z(u)), b: v3(v, y1, z(v)) }, { f, a: v3(v, y0, z(v)), b: v3(u, y1, z(u)) });
          b.cross(`BR${q.key}.${fk[f]!}.${bk[k]!}`, prof, v3(u, y0, z(u)), v3(v, y1, z(v)), v3(v, y0, z(v)), v3(u, y1, z(u)));
        });
        // מוט לחיצה בכל צומת. בצומת הנמוך זו קורת הקשר שבראש העמודים.
        for (const f of far) nodes.slice(1).forEach((c, k) => { const x = q.a + dir * c; struts.push({ f, at: v3(x, 0, z(x)) }); b.el(`ST${q.key}.${nk[k + 1]!}.${fk[f]!}`, 'beam', strut, v3(x, ys[f]!, z(x)), v3(x, ys[f + 1]!, z(x))); });
      }
    }

    late.forEach((g) => g());

    // מעטפת
    const ph = sp.h, yA = -overA, yB = ys[last]! + overB, wx = sc.h / 2 + (p.bool('girts') ? sg.h : 0);
    for (const q of planes) {
      const dir = Math.sign(q.b - q.a), edge = (mono || q.a === 0 || q.a === W) ? wx + 60 : 0;
      const nrm = norm(v3(-dir * sl, 0, 1)), at = (x: number, y: number) => add(v3(x, y, Hh + (x - q.a) * dir * sl), scale(nrm, ph));
      const X=extension(q),xl = X.a - dir * (Math.abs(X.a-q.a)>0?0:edge), xh = X.b + (mono&&cfg.right===0 ? wx + 60 : 0);
      const lo: [Vec3, Vec3] = dir > 0 ? [at(xl, yB), at(xl, yA)] : [at(xl, yA), at(xl, yB)];
      const hi: [Vec3, Vec3] = dir > 0 ? [at(xh, yA), at(xh, yB)] : [at(xh, yB), at(xh, yA)];
      b.surface(`roof.${q.key}`, 'roof', `גג, ${q.name}`, [...lo, ...hi], nrm);
    }
    const zt = (x: number) => top(x) + ph / cos, wy = sc.b / 2 + (p.bool('girts') ? sg.h : 0);
    const x0 = -wx, x1 = W + wx, y0 = -wy, y1 = ys[last]! + wy;
    /** החלקים הפתוחים של קיר אחד. cells: מפתח המשבצת והקצוות שלה, לאורך q0→q1. התא הראשון והאחרון עד קצות הקיר */
    const openOf = (side: string, cells: { cell: string; a: number; b: number }[]): [Bare[], boolean] => {
      if (!anyOpen) return [[], false]; const m = lineOf[side] ?? splits, lo = Math.min(...cells.map((c) => c.a)), hi = Math.max(...cells.map((c) => c.b));
      const out = cells.flatMap((c) => { const shut = shutAt(c.cell); return Array.from({ length: rows }, (_, r) => r).filter((r) => !shut(r)).map((r): Bare => ({ x0: c.a === lo ? -1e6 : c.a, x1: c.b === hi ? 1e6 : c.b, z0: r ? m[r - 1]! + (shut(r - 1) ? LIP : 0) : -1e6, z1: r < rows - 1 ? m[r]! - (shut(r + 1) ? LIP : 0) : 1e6 })); });
      return [out, out.length === cells.length * rows];
    };
    const sideCells = (i: number, flip: boolean) => ys.slice(1).map((y, f) => ({ cell: cellKey(i, fk[f]!, fk[f + 1]!), a: flip ? y1 - y : ys[f]! - y0, b: flip ? y1 - ys[f]! : y - y0 }));
    const gableCells = (s: string, flip: boolean) => { const l = [...xs, ...posts].sort((a, c) => a - c); return l.slice(1).map((x, i) => ({ cell: `${s}:${supKey(l[i]!)}`, a: flip ? W - x : l[i]!, b: flip ? W - l[i]! : x })); };
    const sideGaps = (s: 'L' | 'R', i: number) => ys.slice(1).flatMap((_, f) => { const c = cellKey(i, fk[f]!, fk[f + 1]!); return gone(i, f) || gone(i, f + 1) ? [] : openings(gapsOf(c, lineOf[s] ?? splits, shutAt(c)), (g) => (s === 'L' ? y1 - ys[f]! - g.x - g.w : ys[f]! + g.x - y0)); }), endGaps = (s: 'F' | 'B') => { const l = [...xs, ...posts].sort((a, c) => a - c); return l.slice(1).flatMap((_, i) => { const c = `${s}:${supKey(l[i]!)}`; return openings(gapsOf(c, lineOf[s] ?? splits, shutAt(c)), (g) => (s === 'B' ? W - l[i]! - g.x - g.w : l[i]! + g.x)); }); };
    b.surface('wall.L', 'wall', 'קיר שמאל', [v3(x0, y1, 0), v3(x0, y0, 0), v3(x0, y0, zt(0) - wx * sl), v3(x0, y1, zt(0) - wx * sl)], v3(-1, 0, 0), ...openOf('L', sideCells(0, true)), sideGaps('L', 0));
    b.surface('wall.R', 'wall', 'קיר ימין', [v3(x1, y0, 0), v3(x1, y1, 0), v3(x1, y1, zt(W) + (mono ? wx : -wx) * sl), v3(x1, y0, zt(W) + (mono ? wx : -wx) * sl)], v3(1, 0, 0), ...openOf('R', sideCells(n, false)), sideGaps('R', n));
    const roofContour = mono ? [0, W] : xs.flatMap((x, i) => (i < n ? [x, x + widths[i]! / 2] : [x]));
    const ridge = [...roofContour].reverse().map(x=>({x,z:zt(x)}));
    b.surface('wall.F', 'wall', 'חזית קדמית', [v3(0, y0, 0), v3(W, y0, 0), ...ridge.map((q) => v3(q.x, y0, q.z))], v3(0, -1, 0), ...openOf('F', gableCells('F', false)), endGaps('F'));
    b.surface('wall.B', 'wall', 'חזית אחורית', [v3(W, y1, 0), v3(0, y1, 0), ...[...ridge].reverse().map((q) => v3(q.x, y1, q.z))], v3(0, 1, 0), ...openOf('B', gableCells('B', true)), endGaps('B'));
    // קירות פנימיים: קורות רכב בין העמודים, במישור הצירים, וחיפוי על פניהן. אינם סמך לגג חוץ מעמודי הביניים שלהם
    if (Object.keys(cfg.inner).length) {
      const rail = cfg.rail, rs = sec(rail), pc = p.str('post'), ps = sec(pc), ik = p.bool('gable') ? gk : b.ids('GI', inPosts, 'none'), hL = 3 * sr.h;
      /** תחתית קורת הגג, עם הברך שליד העמוד */ const und = (x: number) => { const d = Math.min(...xs.map((v) => Math.abs(x - v))) - sc.h / 2; return top(x) - sr.h / cos - 15 - (d < hL ? sr.h * 0.9 * (1 - Math.max(0, d) / hL) : 0); };
      const fill = (key: string, cell: string, name: string, at: (s: number, z: number) => Vec3, L0: number, half: [number, number], roof: (s: number) => number, marksX: number[], nrm: Vec3, lim: number, back: boolean, axis: (s: number) => number) => {
        const shut = (r: number) => r >= 0 && r < rows && !!cfg.inner[`${cell}:${r}`]; if (!Array.from({ length: rows }, (_, r) => r).some(shut)) return;
        const m = splits.filter((z) => z < lim - 300), row = (z: number) => m.filter((v) => v <= z).length, lv = [150, ...m, lim], gl = gapsOf(cell, m, shut), level: number[] = [], nodes: Node[] = [{ s: 0, key: '0', bay: 0 }, ...jambs(back ? gl.map(([id, g]): GapList[number] => [id, { ...g, x: L0 - g.x - g.w }]) : gl, 0, 0, rs.b), { s: L0, key: '1', bay: 1 }];
        lv.slice(1).forEach((z, j) => divide(lv[j]!, z, p.num('girtStep')).forEach((q, k, l) => { if ((k === l.length - 1 && j < lv.length - 2) || !(shut(row(q - 1)) || shut(row(q + 1)))) return; level.push(q); runsOf(nodes, (i) => !blocked(nodes[i]!, q, rs.b)).forEach((r) => r.slice(1).forEach((c, i) => b.el(`${key}.${j}.${k}${nodes.length > 2 ? `.${r[i]!.key}` : ''}`, 'beam', rail, at(r[i]!.s, q), at(c.s, q)))); }));
        nodes.forEach((q) => { if (!q.jamb) return; b.el(`JB${q.key}`, 'column', rail, at(q.s, 0), at(q.s, axis(q.s)), nrm); if (q.jamb.side === 'a') { const e = nodes[nodes.indexOf(q) + 1]!; for (const f of frameRows(q.jamb.g, 0, level, rs.b)) b.el(`G${f.k}${q.jamb.id}`, 'beam', rail, at(q.s, f.z), at(e.s, f.z)); } });
        const a = half[0] + 10, c = L0 - half[1] - 10, off = scale(nrm, rs.b / 2), pts = [a, ...marksX.filter((s) => s > a + 1 && s < c - 1).sort((u, v) => u - v), c];
        b.surface(key, 'inner', name, [at(a, 0), at(c, 0), ...[...pts].reverse().map((s) => at(s, roof(s)))].map((q) => add(q, off)), nrm, Array.from({ length: m.length + 1 }, (_, r) => r).filter((r) => !shut(r)).map((r) => ({ x0: -1e6, x1: 1e6, z0: r ? m[r - 1]! + (shut(r - 1) ? LIP : 0) : -1e6, z1: r < m.length ? m[r]! - (shut(r + 1) ? LIP : 0) : 1e6 })), false, openings(gl, (g) => (back ? L0 - g.x - g.w : g.x) - a));
      };
      for (let f = 1; f < L; f++) {
        const sup = [...xs, ...inPosts].sort((a, c) => a - c), key = (x: number) => (x === 0 ? 'L' : ik[inPosts.indexOf(x)] ?? `C${xs.indexOf(x)}`), y = ys[f]!, cells = sup.slice(1).map((_, i) => `T:${fk[f]!}:${key(sup[i]!)}`), used = (i: number) => i >= 0 && i < cells.length && Array.from({ length: rows }, (_, r) => r).some((r) => cfg.inner[`${cells[i]!}:${r}`]);
        if (!cells.some((_, i) => used(i))) continue;
        if (cfg.roofTrusses[fk[f]!] || xs.some((_, i) => gone(i, f) || [-1, 1].some((d) => cfg.knees[kneeKey(i, fk[f]!, d)]))) { b.problem('SHED_LAYOUT', `קיר פנימי במסגרת ${f + 1}: יש שם מסבך גג, אלכסוני פינה או עמוד מבוטל`); continue; }
        sup.forEach((x, i) => { if (inPosts.includes(x) && (used(i - 1) || used(i))) b.el(`PT${fk[f]!}.C${key(x)}`, 'column', pc, v3(x, y, 0), v3(x, y, top(x) - drop), v3(0, 1, 0)); });
        cells.forEach((cell, i) => { const a = sup[i]!, c = sup[i + 1]!, h = (x: number) => (xs.includes(x) ? sc.h : ps.b) / 2; fill(`in.T.${fk[f]!}.${key(a)}`, cell, `קיר פנימי, מסגרת ${f + 1}, חלק ${i + 1}`, (s, z) => v3(c - s, y, z), c - a, [h(c), h(a)], (s) => und(c - s), [...xs.flatMap((x) => [x - sc.h / 2 - hL, x + sc.h / 2 + hL]), ...(mono ? [] : xs.slice(1).map((x, j) => (x + xs[j]!) / 2))].map((x) => c - x), v3(0, 1, 0), Math.min(und(a + h(a)), und(c - h(c))) - 120, true, (s) => top(c - s) - drop); });
      }
      for (let i = 1; i < n; i++) for (let f = 0; f < L; f++) if (!gone(i, f) && !gone(i, f + 1)) { const x = xs[i]!, z1 = top(x) - drop - sec(p.str('eave')).h / 2 - 15; fill(`in.A.${i}.${fk[f]!}`, `A:${cellKey(i, fk[f]!, fk[f + 1]!)}`, `קיר פנימי, ציר ${i + 1}, מפתח ${f + 1}`, (s, z) => v3(x, ys[f]! + s, z), ys[f + 1]! - ys[f]!, [sc.b / 2, sc.b / 2], () => z1, [], v3(1, 0, 0), z1 - 120, false, () => top(x) - drop); }
    }
    b.axes(xs, ys, [0, Hh]);
  },
};

const kneeRoom = (h: number, more: number) => Math.max(350, Math.ceil((h * 0.9) / 5) * 5 + 35 + more), X_FOOT = 350, wallTiers = (T: number, z1: number, bay: number) => T || Math.max(1, Math.round((z1 - X_FOOT) / bay));
/** כמה מקטעים יש באלכסון X של קיר האורך, לסימון על המודל */
export function tiersAt(p: import('./kit').Reader, high: boolean, top: number, bay: number): number {
  const sr = sec(p.str('rafter')), sl = p.num('slope') / 100, drop = (sr.h / 2) * Math.hypot(1, sl), far = high ? (sec(p.str('column')).h / 2) * sl : 0;
  return wallTiers(p.num('tiers'), p.str('braceTop') === 'corner' ? top - drop : top - drop - sr.h / 2 - kneeRoom(sr.h, far), bay);
}

/** צומתי קשירת הגג לאורך שיפוע אחד, מהעמוד. parts 0: צומת בכל עמוד חזית */
export function roofNodes(parts: number, half: number, L: number, posts: number[], w: number): number[] {
  const s0 = half + 550, s1 = L - 550, at: number[] = [s0]; if (parts) return divide(s0, s1, (s1 - s0) / parts);
  for (const x of posts.filter((x) => x > s0 && x < s1).sort((c, d) => c - d)) if (x - at[at.length - 1]! >= 1800) at.push(x);
  // עמוד קרוב לרכס מחליף את צומת הרכס
  if (s1 - at[at.length - 1]! >= 1800 || at.length === 1) at.push(s1);
  // בין הצמתים, תאים קרובים לריבוע
  return at.flatMap((c, i) => (i ? divide(at[i - 1]!, c, w * 1.5).slice(1) : [c]));
}

/** פני עליון של קורת הגג לפי x */
export const roofLine = (mono: boolean, Hh: number, sl: number, xs: number[]) => (x: number): number => {
  const W = xs[xs.length - 1]!;
  return mono ? Hh + x * sl : x < 0 ? Hh + x * sl : x > W ? Hh - (x - W) * sl : Hh + Math.min(...xs.map((v) => Math.abs(x - v))) * sl;
};

export function roofRows(p:import('./kit').Reader,cfg:import('./shed-layout').ShedLayout,q:{a:number;b:number;key:string},X:{a:number;b:number},posts:number[]){
 const sc=sec(p.str('column')),sr=sec(p.str('rafter')),sp=sec(p.str('purlin')),mono=p.str('roof')==='mono'
 const dir=Math.sign(q.b-q.a),cos=1/Math.hypot(1,p.num('slope')/100)
 const first=Math.max(100,sr.h>=420?sp.b/2+40:0)
 /** מוט התמיכה יורד מהפטה בניצב לשיפוע, ולכן מתקרב לרכס ככל שהשיפוע והקורה גדולים. המרחק משאיר מקום לפלטת הקצה ולברגים */
 const peak=p.num('fly')>0&&sp.cold?Math.max(160,(sp.h/2+sr.h)*(p.num('slope')/100)*cos+75):160
       const extA=Math.abs(X.a-q.a),extB=Math.abs(X.b-q.b);
      const x0 = X.a + dir * (extA?Math.max(80,sp.b/2+20):sc.h / 2 + first), x1 = X.b - dir * (extB?Math.max(80,sp.b/2+20):mono ? sc.h / 2 + first : posts.some((x) => Math.abs(x - q.b) < 1) ? Math.max(peak, (sec(p.str('post')).b + sp.b) / 2 + 10) : peak);
      const ps=cfg.purlins[q.key.startsWith('R')?'R':'L'], custom=ps.mode!=='legacy',st=custom?purlinDistances(ps,Math.abs(X.b-X.a)/cos,cos,sp.b):null;
      
      const px = custom?st!.stations.map(t=>X.a+dir*t*cos):divide(x0, x1, p.num('purlinStep') * cos)
 return {px,error:st?.error}
}
