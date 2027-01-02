import { add, cross, dist, dot, norm, scale, sub, type Vec3 } from '../core/vec';
import { localFrame } from '../geometry/frame';
import { sec as secOf } from '../profiles/sec';
import type { Member, Role } from '../model/types';
import { endPoint, halfExtent, type EndKey, type Site } from './site';

/**
 * זיהוי צמתים מהגאומטריה בלבד: מרחקים, זוויות ותפקיד האלמנט.
 * אותו קוד משרת סככה, מדרגות או מבנה שצויר ביד.
 */
export interface Detected {
  sites: Site[];
  /** אלמנטים שלא נוגעים בדבר */
  loose: Member[];
  /** שני אלמנטים שעוברים זה דרך זה באמצע */
  through: { a: Member; b: Member; ta: number; tb: number }[];
}

const SEAT: Partial<Record<Role, true>> = { purlin: true, girt: true, crane: true };
const WELDED: Partial<Record<Role, true>> = { web: true, tread: true, rail: true };
const MAINS: Partial<Record<Role, true>> = { column: true, rafter: true, beam: true, chord: true, stringer: true };

interface Info { m: Member; role: Role; L: number; ex: Vec3; r: number; box: number[]; n: number }

const nearest = (p: Vec3, q: Info) => {
  const t = Math.max(0, Math.min(q.L, dot(sub(p, q.m.start), q.ex)));
  const c = add(q.m.start, scale(q.ex, t));
  return { t, c, d: dist(p, c) };
};
/** הנקודות הקרובות בין שני צירים */
const closest = (a: Info, b: Info) => {
  const w = sub(a.m.start, b.m.start), k = dot(a.ex, b.ex), d = dot(a.ex, w), e = dot(b.ex, w), D = 1 - k * k;
  const s = D < 1e-6 ? a.L / 2 : Math.max(0, Math.min(a.L, (k * e - d) / D));
  const r = nearest(add(a.m.start, scale(a.ex, s)), b), n = nearest(r.c, a), z = nearest(n.c, b);
  return { s: n.t, p: n.c, t: z.t, q: z.c, d: z.d };
};

export function detect(members: Member[]): Detected {
  const infos: Info[] = members.filter((m) => m.role).map((m) => {
    const f = localFrame(m), s = secOf(m.profile), r = Math.max(s.h, s.b) / 2 + 160;
    const box = (['x', 'y', 'z'] as const).flatMap((k) => [Math.min(m.start[k], m.end[k]) - r, Math.max(m.start[k], m.end[k]) + r]);
    return { m, role: m.role!, L: f.length, ex: f.ex, r, box, n: 0 };
  });
  const sorted = [...infos].sort((a, b) => a.box[0]! - b.box[0]!);
  const nb = new Map<Info, Info[]>(infos.map((i) => [i, []]));
  for (let i = 0; i < sorted.length; i++) for (let k = i + 1; k < sorted.length && sorted[k]!.box[0]! < sorted[i]!.box[1]!; k++) {
    const a = sorted[i]!, b = sorted[k]!;
    if (a.box[2]! < b.box[3]! && b.box[2]! < a.box[3]! && a.box[4]! < b.box[5]! && b.box[4]! < a.box[5]!) { nb.get(a)!.push(b); nb.get(b)!.push(a); }
  }

  const sites = new Map<string, Site>(), through: Detected['through'] = [];
  const put = (s: Site) => { if (!sites.has(s.id)) sites.set(s.id, s); };

  for (const e of infos) {
    const near = nb.get(e)!;
    if (SEAT[e.role]) { seats(e, near, put); continue; }
    if (e.role === 'fly') { flies(e, near, put); continue; }
    if (e.role === 'hang') { hangs(e, near, put); continue; }

    for (const end of ['a', 'b'] as EndKey[]) {
      const p = endPoint(e.m, end), other = endPoint(e.m, end === 'a' ? 'b' : 'a'), dir = norm(sub(other, p));
      const id = `${e.m.id}:${end}`;
      if (!WELDED[e.role] && e.role !== 'brace' && p.z < 60 && other.z > p.z + 300) {
        e.n++;
        put({ id, family: 'base', sec: e.m, end, p, t: 0, dir });
        continue;
      }
      let best: { q: Info; t: number; c: Vec3; par: boolean; inner: boolean; w: number } | null = null;
      for (const q of near) {
        if (SEAT[q.role] || q.role === 'brace' || q.role === 'tread' || q.role === 'fly' || q.role === 'hang') continue;
        if (q.role === 'web' && e.role !== 'web') continue;
        if (q.role === 'web') continue;
        if ((q.role === 'rail' || q.role === 'post') && e.role !== 'rail' && e.role !== 'post') continue;
        const r = nearest(p, q), gap = r.d > 1e-6 ? norm(sub(p, r.c)) : dir;
        const reach = halfExtent(q.m, gap) + (e.role === 'brace' ? 90 : 40);
        if (r.d > reach) continue;
        const par = Math.abs(dot(e.ex, q.ex)) > 0.985, inner = r.t > 130 && r.t < q.L - 130;
        let k: number;
        if (e.role === 'column' || e.role === 'post') {
          if (q.role === 'column' && e.role === 'column') { if (!par || inner) continue; k = 0; }
          else if (q.role === 'rail') { if (e.role !== 'post' || par) continue; k = 0.2; }
          else if (MAINS[q.role] && q.role !== 'column' && !par && (inner || e.role === 'post')) k = 1;
          else continue;
        } else if (e.role === 'rail') { if (q.role !== 'post' || par || !inner) continue; k = 0; }
        else if (par) { if (inner || q.role === 'column' || WELDED[e.role]) continue; k = 3; }
        else if (e.role === 'web') { if (!MAINS[q.role]) continue; k = q.role === 'chord' ? 0 : 1; }
        else if (q.role === 'column') k = 0;
        else if (!MAINS[q.role]) continue;
        else k = inner ? 1 : 2;
        // אלכסון גג שנופל ליד ראש עמוד שייך לקורה; עמודון לא נשען על קצה שנחתך
        if (e.role === 'brace' && q.role === 'column' && q.L - r.t < 150) k += 1.5;
        // קורה שמגיעה לקורה רצופה מעל ראש עמוד שייכת לקורה: העמוד נגמר מתחתיה
        if (e.role === 'beam' && q.role === 'column' && q.L - r.t < 150 && near.some((x) => x !== q && MAINS[x.role] && x.role !== 'column' && Math.abs(dot(x.ex, e.ex)) < 0.5 && ((y) => y.d < 40 && y.t > 130 && y.t < x.L - 130)(nearest(p, x)))) k += 2;
        if (e.role === 'post' && (r.t < 90 || q.L - r.t < 90)) k += 0.6;
        const w = k + r.d / 1000 - secOf(q.m.profile).h / 1e5;
        if (!best || w < best.w) best = { q, t: r.t, c: r.c, par, inner, w };
      }
      if (!best) continue;
      const { q, t, c, par, inner } = best;
      e.n++; q.n++;
      // אלכסון שמגיע לקודקוד בין שתי חגורות נחתך לפי שתיהן
      const twin = e.role === 'web' && !inner ? near.find((x) => x !== q && MAINS[x.role] && x.role === q.role && Math.min(dist(x.m.start, c), dist(x.m.end, c)) < 60 && Math.abs(dot(x.ex, q.ex)) < 0.9995) : undefined;
      const o = { ...(twin ? { sec2: twin.m } : {}), sec: e.m, end, main: q.m, p: c, t, dir };
      if (e.role === 'brace') { const mate = cornerMate(e, dir, q, c, near); put({ id, family: 'brace', ...o, ...(mate ? { mate } : {}) }); }
      else if (WELDED[e.role] || (e.role === 'post' && q.role === 'rail')) put({ id, family: 'web', ...o });
      else if (par || (!inner && e.role !== 'post' && q.role !== 'column' && MAINS[e.role] && e.role !== 'column')) {
        const mainEnd: EndKey = t < q.L / 2 ? 'a' : 'b', pair = [id, `${q.m.id}:${mainEnd}`].sort();
        // בעלות קבועה על הצומת, כדי שהמזהה לא יתחלף לפי סדר הסריקה
        if (pair[0] === id) put({ id: pair.join('~'), family: par ? 'splice' : 'apex', ...o, mainEnd });
        else if (!nearHasEnd(q, e, mainEnd)) put({ id: pair.join('~'), family: par ? 'splice' : 'apex', ...o, mainEnd });
      } else put({ id, family: e.role === 'column' || e.role === 'post' ? 'cap' : q.role === 'column' ? 'beamColumn' : 'beamBeam', ...o });
    }
  }

  // הצטלבויות
  for (const a of infos) for (const b of nb.get(a)!) {
    if (a.m.id >= b.m.id) continue;
    if (a.role === 'brace' && b.role === 'brace') {
      const c = closest(a, b), lim = (secOf(a.m.profile).b + secOf(b.m.profile).b) / 2 + 20;
      if (secOf(a.m.profile).angle && secOf(b.m.profile).angle && c.d < lim && c.s > 300 && c.s < a.L - 300 && c.t > 300 && c.t < b.L - 300) {
        put({ id: `${a.m.id}*${b.m.id}`, family: 'cross', sec: a.m, end: 'a', main: b.m, p: c.q, t: c.t, dir: a.ex });
      }
    } else if (MAINS[a.role] && MAINS[b.role] && Math.abs(dot(a.ex, b.ex)) < 0.98) {
      const c = closest(a, b);
      if (c.d < 60 && c.s > 300 && c.s < a.L - 300 && c.t > 300 && c.t < b.L - 300) through.push({ a: a.m, b: b.m, ta: c.s, tb: c.t });
    }
  }
  return { sites: [...sites.values()], loose: infos.filter((i) => !i.n && i.role !== 'rail').map((i) => i.m), through };

  function nearHasEnd(q: Info, e: Info, me: EndKey): boolean {
    // האם הקצה של q ימצא בעצמו את e
    const p = endPoint(q.m, me), r = nearest(p, e);
    return r.d < halfExtent(e.m, r.d > 1e-6 ? norm(sub(p, r.c)) : q.ex) + 40;
  }
}

/** האלמנט שסוגר פינה עם הנושא: ניצב לו, מתחבר אליו ליד הצומת, ונמשך לצד שאליו הולך האלכסון */
function cornerMate(e: Info, dir: Vec3, q: Info, c: Vec3, near: Info[]): Member | undefined {
  let best: { m: Member; d: number } | undefined;
  for (const x of near) {
    if (x === q || x === e || !MAINS[x.role] || Math.abs(dot(x.ex, q.ex)) > 0.02 || (x.role === 'column') === (q.role === 'column')) continue;
    // רק במישור של האלכסון ושל הנושא
    const n = cross(q.ex, dir); if (Math.abs(dot(x.ex, n)) > 0.02 * Math.hypot(n.x, n.y, n.z)) continue;
    const far = [x.m.start, x.m.end].reduce((a, p) => (dist(p, c) > dist(a, c) ? p : a)); if (dot(sub(far, c), dir) <= 0) continue;
    const r = nearest(c, x); if (r.d > halfExtent(x.m, r.d > 1e-6 ? norm(sub(c, r.c)) : x.ex) + 60 || r.t > 400 && r.t < x.L - 400) continue;
    if (!best || r.d < best.d) best = { m: x.m, d: r.d };
  }
  return best?.m;
}

function seats(e: Info, near: Info[], put: (s: Site) => void): void {
  const seen: Vec3[] = [];
  for (const q of near) {
    if (q.role !== 'column' && q.role !== 'rafter' && q.role !== 'beam' && q.role !== 'chord') continue;
    if (e.role === 'girt' ? q.role !== 'column' : q.role === 'column') continue;
    const c = closest(e, q);
    if (Math.abs(dot(e.ex, q.ex)) > 0.85) continue;
    const g = sub(c.p, c.q), gd = Math.hypot(g.x, g.y, g.z);
    if (gd < 1 || gd > halfExtent(q.m, norm(g)) + halfExtent(e.m, norm(g)) + 25) continue;
    // פטה שעוברת כולה מעבר לקצה העמוד אינה נשענת עליו, למשל מתחת לעמודון של פתח בקומה עליונה
    if (e.role === 'girt' && Math.abs(dot(g, q.ex)) > halfExtent(e.m, q.ex) + 1) continue;
    if (seen.some((s) => dist(s, c.p) < 250)) continue;
    seen.push(c.p); e.n++; q.n++;
    // פטה מפוצלת: שתי היחידות נפגשות מעל הנושא ומקבלות תושבת אחת
    const atEnd = c.s < 60 || c.s > e.L - 60;
    const mate = atEnd ? near.find((x) => x.role === e.role && Math.abs(dot(x.ex, e.ex)) > 0.999 && Math.min(dist(x.m.start, c.p), dist(x.m.end, c.p)) < 60) : undefined;
    const ids = [e.m.id, ...(mate ? [mate.m.id] : [])].sort();
    const own = ids[0] === e.m.id;
    if (!own) continue;
    put({ id: `${ids[0]}@${q.m.id}`, family: 'seat', sec: e.m, end: c.s < e.L / 2 ? 'a' : 'b', main: q.m, p: c.q, t: c.t, dir: norm(sub(c.p, c.q)), ...(mate ? { sec2: mate.m } : {}) });
  }
}

/** מוט תמיכה לאגף: קצה אחד על גוף הפטה, והשני ליד האגף הפנימי של הקורה או העמוד */
function flies(e: Info, near: Info[], put: (s: Site) => void): void {
  const u = localFrame(e.m).u;
  for (const end of ['a', 'b'] as EndKey[]) {
    const p = endPoint(e.m, end); let best: { q: Info; t: number; c: Vec3; d: number } | null = null;
    for (const q of near) {
      if (!SEAT[q.role] && q.role !== 'rafter' && q.role !== 'column' && q.role !== 'beam') continue;
      // הרגל המחוברת ניצבת לציר הנושא. כך עמוד חזית שנגמר מתחת לקורה אינו נבחר במקומה
      if (!SEAT[q.role] && Math.abs(dot(u, q.ex)) < 0.9) continue;
      const r = nearest(p, q), g = sub(p, r.c); if (r.d > (r.d > 1e-6 ? halfExtent(q.m, norm(g)) : 0) + 40 || Math.abs(dot(e.ex, q.ex)) > 0.9) continue;
      if (!best || r.d < best.d) best = { q, t: r.t, c: r.c, d: r.d };
    }
    if (best) { e.n++; best.q.n++; put({ id: `${e.m.id}:${end}`, family: 'fly', sec: e.m, end, main: best.q.m, p: best.c, t: best.t, dir: scale(e.ex, end === 'a' ? 1 : -1) }); }
  }
}

/** מוט תלייה: קצה על האגף הפנימי של פטה, או מתחת לקורת הגג בחזית */
function hangs(e: Info, near: Info[], put: (s: Site) => void): void {
  for (const end of ['a', 'b'] as EndKey[]) {
    const p = endPoint(e.m, end); let best: { q: Info; t: number; c: Vec3; d: number } | null = null;
    for (const q of near) { if ((!SEAT[q.role] && q.role !== 'rafter') || Math.abs(dot(e.ex, q.ex)) > 0.97) continue; const r = nearest(p, q); if (r.d <= (q.role === 'rafter' ? 200 : 0) + secOf(q.m.profile).h / 2 + secOf(e.m.profile).b / 2 + secOf(q.m.profile).b / 2 && (!best || Number(q.role !== 'rafter') > Number(best.q.role !== 'rafter') || (q.role === best.q.role && r.d < best.d))) best = { q, t: r.t, c: r.c, d: r.d }; }
    if (best) { e.n++; best.q.n++; put({ id: `${e.m.id}:${end}`, family: 'hang', sec: e.m, end, main: best.q.m, p: best.c, t: best.t, dir: scale(e.ex, end === 'a' ? 1 : -1) }); }
  }
}
