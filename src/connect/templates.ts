import { dot } from '../core/vec';
import type { ConnChoice, Family, JointComp, JointVar } from '../model/types';
import { faceJoint } from './conntype';
import { endplate } from './types/endplates';
import type { Site } from './site';

/*
 * פרטים מוכנים שבנויים מרכיבים ונוסחאות. הם נפתחים לעריכה מלאה, ומתאימים את עצמם לפרופילים.
 * פרט חדש נוסף כאן, או על ידי המשתמש בספרייה שלו.
 */
export interface Template { key: string; name: string; desc: string; families: Family[]; fits: (s: Site) => string | null; make: (s: Site) => ConnChoice }

const bolt = (s: Site) => { const h = faceJoint(s).s.s.h; return h < 180 ? 12 : h < 260 ? 16 : 20; };
const SQUARE = 0.5, STEEP = 30;
const sloped = (s: Site) => Math.abs(faceJoint(s).slope) > SQUARE;
const straight = (s: Site): string | null => (Math.abs(faceJoint(s).slope) > 3 ? 'מתאים לקורה ניצבת לנושא. כאן הקורה משופעת' : null);
const inclined = (s: Site): string | null => (Math.abs(faceJoint(s).slope) > STEEP ? `השיפוע גדול מ-${STEEP} מעלות` : null);
/** הקורה היא I עומד, מול משטח ישר שהיא נכנסת אליו */
const iBeam = (s: Site): string | null => { const j = faceJoint(s); if (!j.s.s.isI) return 'דורש קורה מסוג I או H'; if (Math.abs(dot(j.s.f.u, j.ax.Z)) < 0.98) return 'הקורה צריכה לעמוד על הגובה שלה'; return j.face.kind === 'round' ? 'הנושא עגול' : Math.abs(j.skew) > 3 ? 'הקורה מגיעה באלכסון לרוחב' : null; };
const flange = (s: Site): string | null => { const j = faceJoint(s); return j.m.s.isI && j.face.kind === 'flange' ? null : 'מתאים לאגף של עמוד I או H'; };
const V = (name: string, label: string, expr: number | string): JointVar => ({ name, label, expr });

const RAW: Template[] = [
  {
    key: 'doubleFin', name: 'פלטות גוף כפולות', desc: 'שתי פלטות משני צדי הגוף. הברגים בגזירה כפולה, בלי אקסצנטריות לרוחב.', families: ['beamColumn', 'beamBeam'],
    fits: (s) => iBeam(s) ?? inclined(s) ?? (faceJoint(s).s.s.h < 140 ? 'הגוף נמוך מדי לשני ברגים' : null),
    make(s) {
      const j = faceJoint(s), gap = j.enters ? 10 : Math.ceil(j.face.tip - j.face.off) + 10, plate = (id: string, y: string): JointComp => ({ id, name: 'פלטת גוף', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: 0, y, w: '(n-1)*p+2*e', h: 'gap+2*e', t: 't', rot: 0, a: 'max(3,ceil(0.5*t))' });
      if (sloped(s)) {
        // הברגים בציר הקורה. הפלטה נמשכת לאורך הקורה ונחתכת לפי פאת הנושא. U לאורך הקורה, H לגובהה.
        const fin = (id: string, y: string): JointComp => ({ id, name: 'פלטת גוף', k: 'plate', on: 'main.near', mode: 'stand', shape: 'free', x: 0, y, w: '2*H', h: 'U', t: 't', rot: 0, a: 'max(3,ceil(0.5*t))', pts: [['-H/cos(ang)', 0], ['H/cos(ang)', 0], ['U*sin(ang)+H*cos(ang)', 'U*cos(ang)-H*sin(ang)'], ['U*sin(ang)-H*cos(ang)', 'U*cos(ang)+H*sin(ang)']] });
        return { type: 'custom', params: { gap, d: bolt(s) }, vars: [V('e', 'מרחק בורג מהקצה', 'r5(1.5*d0)'), V('p', 'מרווח בין שורות', 'r5(3*d0)'), V('n', 'שורות ברגים', 'max(2,min(6,floor((h-2*tf-2*r-2*e)/p)+1))'), V('t', 'עובי פלטה', 'if(h>300,8,6)'), V('H', 'חצי גובה הפלטה', '(n-1)*p/2+e'), V('u0', 'מהנושא עד הברגים, לאורך הקורה', 'ceil((gap+e)/cos(ang)+(H-e)*abs(tan(ang)))'), V('U', 'אורך הפלטה', 'u0+e')],
          comps: [fin('P1', 'tw/2+t/2'), fin('P2', '-tw/2-t/2'), { id: 'B1', name: 'ברגים בגוף', k: 'bolts', on: 'sec.a', x: 'u0', y: 0, nx: 1, ny: 'n', px: 0, py: 'p', d: 'd', loc: 'site' }] };
      }
      return { type: 'custom', params: { gap, d: bolt(s) }, vars: [V('e', 'מרחק בורג מהקצה', 'r5(1.5*d0)'), V('p', 'מרווח בין שורות', 'r5(3*d0)'), V('n', 'שורות ברגים', 'max(2,min(6,floor((h-2*tf-2*r-2*e)/p)+1))'), V('t', 'עובי פלטה', 'if(h>300,8,6)')],
        comps: [plate('P1', 'tw/2+t/2'), plate('P2', '-tw/2-t/2'), { id: 'B1', name: 'ברגים בגוף', k: 'bolts', on: 'P1+', x: 0, y: 'gap+e', nx: 'n', ny: 1, px: 'p', py: 0, d: 'd', loc: 'site' }] };
    },
  },
  {
    key: 'flangePlates', name: 'פלטות אגף ופלטת גוף', desc: 'חיבור מומנט: פלטה לכל אגף ופלטה לגוף, מרותכות לעמוד במפעל ומוברגות לקורה באתר.', families: ['beamColumn'],
    fits: (s) => iBeam(s) ?? straight(s) ?? flange(s) ?? (faceJoint(s).s.s.b < 100 ? 'אגף הקורה צר מדי לשני טורי ברגים' : null),
    make: (s) => ({ type: 'custom', params: { gap: 15, d: Math.min(bolt(s), faceJoint(s).s.s.b < 130 ? 12 : faceJoint(s).s.s.b < 165 ? 16 : 20) }, vars: [V('e', 'מרחק בורג מהקצה', 'r5(1.5*d0)'), V('p', 'מרווח בין שורות', 'r5(3*d0)'), V('nf', 'שורות ברגים בכל אגף', 3), V('g', 'מרחק בין טורי הברגים באגף', 'min(b-2.5*d0,max(tw+2*r+2.2*d,0.55*b))'), V('nw', 'שורות ברגים בגוף', 'max(1,min(4,floor((h-2*tf-2*r-2*e)/p)+1))'), V('t', 'עובי פלטות האגף', 'max(10,r5(tf*1.2))'), V('tg', 'עובי פלטת הגוף', 8)],
      comps: [
        { id: 'P1', name: 'פלטת אגף עליון', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: 'h/2+t/2', y: 0, w: 'b', h: 'gap+2*e+(nf-1)*p', t: 't', rot: 90, a: 'ceil(0.6*t)' },
        { id: 'P2', name: 'פלטת אגף תחתון', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: '-h/2-t/2', y: 0, w: 'b', h: 'gap+2*e+(nf-1)*p', t: 't', rot: 90, a: 'ceil(0.6*t)' },
        { id: 'P3', name: 'פלטת גוף', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: 0, y: 'tw/2+tg/2', w: '(nw-1)*p+2*e', h: 'gap+2*e', t: 'tg', rot: 0, a: 'max(3,ceil(0.5*tg))' },
        { id: 'B1', name: 'ברגים באגפים', k: 'bolts', on: 'sec.top', both: true, x: 'gap+e+(nf-1)*p/2', y: 0, nx: 'nf', ny: 2, px: 'p', py: 'g', d: 'd', loc: 'site' },
        { id: 'B2', name: 'ברגים בגוף', k: 'bolts', on: 'P3+', x: 0, y: 'gap+e', nx: 'nw', ny: 1, px: 'p', py: 0, d: 'd', loc: 'site' },
        { id: 'S1', name: 'צלע מול אגף עליון', k: 'stiff', on: 'main', x: 'h/2+t/2', t: 'max(8,t-2)', a: 4, sides: 'both' }, { id: 'S2', name: 'צלע מול אגף תחתון', k: 'stiff', on: 'main', x: '-h/2-t/2', t: 'max(8,t-2)', a: 4, sides: 'both' },
      ] }),
  },
  {
    key: 'ribEndplate', name: 'פלטת קצה עם צלעות אגף', desc: 'פלטת קצה מוארכת עם צלעות מעל ומתחת לקורה. בקורה משופעת הצלע העליונה כבויה, כי הפטות יושבות שם.', families: ['beamColumn'],
    fits: (s) => iBeam(s) ?? inclined(s) ?? flange(s) ?? endplate.fits(s),
    make(s) {
      // hs: גובה הקורה כפי שהוא נמדד על פלטת הקצה. הצלעות נחתכות לפי הפלטה גם כשהקורה משופעת.
      const sl = sloped(s), at = (g: 1 | -1, w: string) => `(t+${g > 0 ? '' : '-'}(h/2+${w})*sin(ang))/cos(ang)`.replace('t+-', 't-');
      const rib = (id: string, on: string, g: 1 | -1): JointComp => ({ id, name: 'צלע אגף', k: 'plate', on, mode: 'stand', shape: 'free', x: 0, y: 0, w: 'L', h: 'K', t: 'max(6,r5(tw))', rot: 0, a: 4, pts: [[`${at(g, '0')}+12`, 0], [`${at(g, '0')}+L`, 0], [`${at(g, '0')}+L`, 25], [`${at(g, 'K')}+25`, 'K'], [at(g, 'K'), 'K'], [at(g, '12'), 12]] });
      return { type: 'custom', params: { gap: 0, d: bolt(s) }, vars: [V('e', 'מרחק בורג מהקצה', 'r5(1.5*d0)'), V('t', 'עובי פלטת הקצה', 'max(12,r5(d))'), V('gap', 'קצה הקורה, בגב הפלטה', 't'), V('g', 'מרחק בין טורי הברגים', 'r5(max(mtw+2*mr+2.4*d,tw+3.4*d))'), V('m', 'מהאגף עד הבורג', 'r5(2.2*d)'), V('L', 'אורך הצלע', 'r5(1.5*(m+e))'), V('B', 'רוחב הפלטה', 'max(b,g+2*e)'), V('top', 'קצה העמוד מעל ציר הקורה, לפחות', sl ? 'h/cos(ang)/2+m+e+5' : 'h/2+m+e+5'), ...(sl ? [V('hs', 'גובה הקורה על הפלטה', 'h/cos(ang)'), V('K', 'גובה הצלע', '(m+e-5)*cos(ang)'), V('kt', 'צלע עליונה, 1 כן ו-0 לא. בגג הפטות יושבות שם', 0)] : [])],
        comps: [
          { id: 'P1', name: 'פלטת קצה', k: 'plate', on: 'sec.end', mode: 'flat', shape: 'rect', x: 0, y: 0, w: `${sl ? 'hs' : 'h'}+2*(m+e)`, h: 'B', t: 't', rot: 0, a: 'max(4,ceil(0.55*tf))' },
          ...(sl ? [{ ...rib('R1', 'sec.top', 1), when: 'kt' }, rib('R2', 'sec.bot', -1)] : [{ id: 'R1', name: 'צלע אגף', k: 'plate', on: 'sec.top', both: true, mode: 'stand', shape: 'rib', x: 't+L/2', y: 0, w: 'L', h: 'm+e-5', t: 'max(6,r5(tw))', rot: 0, snip: 12, a: 4 } as JointComp]),
          { id: 'B1', name: 'ברגים מעל ומתחת', k: 'bolts', on: 'P1+', x: 0, y: 0, nx: 2, ny: 2, px: `${sl ? 'hs' : 'h'}+2*m`, py: 'g', d: 'd', loc: 'site' }, { id: 'B2', name: 'ברגים בין האגפים', k: 'bolts', on: 'P1+', x: 0, y: 0, nx: 2, ny: 2, px: `${sl ? '(h-2*tf)/cos(ang)' : 'h-2*tf'}-2*m`, py: 'g', d: 'd', loc: 'site', when: 'if(h-2*tf-2*m>=3*d0,1,0)' },
        ] };
    },
  },
  {
    key: 'seatBracket', name: 'כיסא מחוזק', desc: 'הקורה מונחת על מדף עם צלע ומוברגת אליו. נוח להרכבה ולכוחות גזירה גדולים.', families: ['beamColumn'],
    fits: (s) => iBeam(s) ?? straight(s) ?? (faceJoint(s).face.kind === 'web' ? 'מתאים לאגף או לדופן של הנושא' : null),
    make: (s) => ({ type: 'custom', params: { gap: 10, d: bolt(s) }, vars: [V('tg', 'עובי פלטת הייצוב', 6), V('L', 'בליטת המדף', 'r5(max(100,gap+4*d0))'), V('t', 'עובי המדף', 'max(10,r5(0.6*d))'), V('H', 'גובה הצלע', 'r5(1.4*L)'), V('g', 'מרחק בין הברגים', 'min(min(mb-10,b)-2.6*d0,max(tw+2*r+2.2*d,0.55*b))')],
      comps: [
        { id: 'P1', name: 'מדף', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: '-h/2-t/2', y: 0, w: 'min(mb-10,b)', h: 'L', t: 't', rot: 90, a: 'max(4,ceil(0.5*t))' },
        { id: 'P2', name: 'צלע המדף', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rib', x: '-h/2-t-H/2', y: 0, w: 'H', h: 'L-10', t: 'max(8,r5(tw))', rot: 180, snip: 12, a: 5 },
        { id: 'B1', name: 'ברגים למדף', k: 'bolts', on: 'sec.bot', x: 'L-1.6*d0', y: 0, nx: 1, ny: 2, px: 0, py: 'g', d: 'd', loc: 'site' },
        { id: 'P3', name: 'פלטת ייצוב לגוף', k: 'plate', on: 'main.near', mode: 'stand', shape: 'rect', x: 'h/2-tf-r-1.8*d0', y: 'tw/2+tg/2', w: '3*d0', h: 'gap+3.2*d0', t: 'tg', rot: 0, a: 'max(3,ceil(0.5*tg))' },
        { id: 'B2', name: 'בורג ייצוב', k: 'bolts', on: 'P3+', x: 0, y: 'gap+1.6*d0', nx: 1, ny: 1, px: 0, py: 0, d: 'd', loc: 'site' },
      ] }),
  },
  {
    key: 'seatAngles', name: 'זוויתני אגף', desc: 'זוויתן מתחת לקורה וזוויתן מעליה, בברגים בלבד. בלי ריתוך באתר או במפעל.', families: ['beamColumn'],
    fits: (s) => iBeam(s) ?? straight(s) ?? flange(s) ?? (faceJoint(s).m.s.b < 120 || faceJoint(s).s.s.b < 90 ? 'האגף צר מדי לשני ברגים' : null),
    make(s) {
      const j = faceJoint(s), b = Math.min(j.s.s.b, j.m.s.b), d = b < 130 ? 12 : 16, prof = d === 12 ? 'L90x9' : 'L100x10', leg = d === 12 ? 90 : 100, L = (id: string, name: string, x: string, rot: number): JointComp => ({ id, name, k: 'angle', on: 'main.near', profile: prof, len: 'min(b,mb)', x, y: 0, rot, a: 0 });
      const rows = (id: string, on: string, y: string, name: string): JointComp => ({ id, name, k: 'bolts', on, x: 0, y, nx: 2, ny: 1, px: 'g', py: 0, d: 'd', loc: 'site' });
      return { type: 'custom', params: { gap: 10, d }, vars: [V('g', 'מרחק בין הברגים', 'min(min(b,mb)-2.6*d0,max(max(tw+2*r,mtw+2*mr)+2.2*d,0.5*b))')], comps: [L('A1', 'זוויתן תחתון', '-h/2', 90), L('A2', 'זוויתן עליון', 'h/2', -90), rows('B1', 'A1.1', String(leg * 0.6), 'ברגים לעמוד, תחתון'), rows('B2', 'A2.1', String(leg * 0.6), 'ברגים לעמוד, עליון'), rows('B3', 'A1.2', String(leg * 0.6), 'ברגים לאגף התחתון'), rows('B4', 'A2.2', String(leg * 0.6), 'ברגים לאגף העליון')] };
    },
  },
];
/** השם נשמר עם הבחירה, כדי שיופיע ברשימות ובשרטוט */
export const TEMPLATES: Template[] = RAW.map((t) => ({ ...t, make: (s) => ({ ...t.make(s), label: t.name }) }));
