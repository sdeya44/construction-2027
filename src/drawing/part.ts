import {plateView} from "./manual151";
import {shownMm} from '../drawing/printed-mm';
import { dot, sub, type Vec3 } from '../core/vec';
import { approxMeasure, boxIsFree, type Box } from './layoutAudit';
import { slotSpecs, slotText } from '../fab/slots';
import { localFrame } from '../geometry/frame';
import { axialExtent } from '../geometry/parts';
import type { Fabrication, Hole, MarkedPart } from '../fab/marks';
import type { DerivedModel } from '../model/types';
import { getProfile } from '../profiles/library';
import { cachedSolidPure } from './solidCache';
import { MIN_TEXT_H, drawArea, fitScale, type P, type Sheet } from './sheet';

/**
 * שרטוט חלק (בקשת משתמש 15.11.2026):
 *  · פלטה: מבט על פני הפלטה בקנה מידה אחיד — מידות כוללות, שרשרת מרכזי חורים בשני הכיוונים מהשפות, קוטר חורים; מבט קצה עם עובי
 *  · פרופיל: מבט חזית ועליון, חורים ומידותיהם, וקצה בשיפוע — אורך בצד הארוך ובצד הקצר וזווית החיתוך
 *  · כל השרטוט בתוך שטח הגיליון, מעל גוש הכותרת
 */
export function partSheet(sh: Sheet, fab: Fabrication, d: DerivedModel, mark: string): string {
  const part = fab.parts.find((x) => x.mark === mark);
  if (!part) return '—';
  const m = d.byId.get(part.memberId)!;
  const f = localFrame(m);
  const loc = (q: Vec3) => { const r = sub(q, m.start); return { t: dot(r, f.ex) - part.t0, u: dot(r, f.u), v: dot(r, f.v) }; };
  const L = part.length;
  const s = cachedSolidPure(m);
  const ring = [...s.startRing, ...s.endRing].map(loc);
  // S3: בקצה מקוצץ (cope) טבעת הקצה קטנה מהחתך — תיחום הגיליון לפי החתך המלא
  const full = m.cope ? getProfile(m.profile).outline.outer.map((p) => ({ u: p.u + s.du, v: p.v + s.dv })) : [];
  const umin = Math.min(...ring.map((q) => q.u), ...full.map((q) => q.u)), umax = Math.max(...ring.map((q) => q.u), ...full.map((q) => q.u));
  const vmin = Math.min(...ring.map((q) => q.v), ...full.map((q) => q.v)), vmax = Math.max(...ring.map((q) => q.v), ...full.map((q) => q.v));
  const area = drawArea(sh);
  const R = { x0: area.x0 + 8, x1: area.x1 - 118, y0: area.y0 + 4, y1: area.y1 - 4 };
  const E = sh.ents;
  const line = (a: P, b: P, layer: 'OUTLINE' | 'THIN' | 'DIM' | 'HIDDEN' | 'AXIS' | 'HOLE' = 'OUTLINE') => E.push({ k: 'line', a, b, layer });
  const text = (p: P, str: string, h = 2.5, align: 'left' | 'center' | 'right' = 'center', layer: 'TEXT' | 'DIM' | 'MARK' = 'TEXT', bold = false, rot = 0) => E.push({ k: 'text', p, s: str, h, align, layer, bold, rot });
  const dimH = (xa: number, xb: number, y: number, label: string) => {
    if (Math.abs(xb - xa) < 0.01) return;
    line({ x: xa, y }, { x: xb, y }, 'DIM');
    for (const x of [xa, xb]) line({ x: x - 0.8, y: y - 1.1 }, { x: x + 0.8, y: y + 1.1 }, 'DIM');
    // מידה קצרה מדי לטקסט — הטקסט מעל, מוסט
    const narrow = Math.abs(xb - xa) < 2 * label.length;
    text({ x: (xa + xb) / 2, y: y + (narrow ? 3.4 : 1) }, label, MIN_TEXT_H, 'center', 'DIM');
  };
  const dimV = (x: number, ya: number, yb: number, label: string) => {
    if (Math.abs(yb - ya) < 0.3) return;
    line({ x, y: ya }, { x, y: yb }, 'DIM');
    for (const y of [ya, yb]) line({ x: x - 1.1, y: y - 0.8 }, { x: x + 1.1, y: y + 0.8 }, 'DIM');
    text({ x: x - 1.2, y: (ya + yb) / 2 }, label, MIN_TEXT_H, 'center', 'DIM', false, 90);
  };
  const holeCircle = (c: P, dmm: number, sc: number, slot?: number) => {
    if (slot && slot > dmm) {
      // חור אובלי לאורך ציר החלק (אופקי בשרטוט)
      const r0 = Math.max(dmm / 2 / sc, 0.6), hl = (slot - dmm) / 2 / sc;
      E.push({ k: 'circle', c: { x: c.x - hl, y: c.y }, r: r0, layer: 'HOLE' }, { k: 'circle', c: { x: c.x + hl, y: c.y }, r: r0, layer: 'HOLE' });
      line({ x: c.x - hl, y: c.y - r0 }, { x: c.x + hl, y: c.y - r0 }, 'HOLE'); line({ x: c.x - hl, y: c.y + r0 }, { x: c.x + hl, y: c.y + r0 }, 'HOLE');
    } else E.push({ k: 'circle', c, r: Math.max(dmm / 2 / sc, 0.6), layer: 'HOLE' });
    const r = Math.max(dmm / 2 / sc, 0.6) + 1.2;
    line({ x: c.x - r, y: c.y }, { x: c.x + r, y: c.y }, 'AXIS'); line({ x: c.x, y: c.y - r }, { x: c.x, y: c.y + r }, 'AXIS');
  };
  const chain = (vals: number[]) => [...new Set(vals.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
  const holeNote = (hs: { d: number; slot?: number }[]) => { const g = new Map<string, number>(); for (const h of hs) { const k = h.slot ? `אובלי ${h.d}×${h.slot}` : `Ø${h.d}`; g.set(k, (g.get(k) ?? 0) + 1); } return [...g].map(([dd, q]) => `${q}×${dd}`).join(', '); };
  const rows: string[] = [];
  const qty = fab.parts.filter((x) => x.mark === part.mark).length;
  let scaleLabel: string;

  if (m.kind === 'plate') {
    // ---- פלטה: מבט על הפנים + מבט קצה (עובי); צירי הפנים = שני המימדים הגדולים, ללא תלות באופן הגדרת האלמנט
    const g = plateGeom(part, d);
    const W = g.y1 - g.y0, Lp = g.x1 - g.x0, T = g.T;
    const sc = fitScale(Lp * 1.25, W * 1.25 + T + 40, R.x1 - R.x0 - 30, R.y1 - R.y0 - 60);
    scaleLabel = `1:${sc}`;
    sh.scale = sc;
    const cx = (R.x0 + R.x1) / 2, top = R.y1 - 18;
    const PF = (x: number, y: number): P => ({ x: cx + (x - (g.x0 + g.x1) / 2) / sc, y: top - (g.y1 - y) / sc });
    if(!m.machining?.length&&!part.slots.length&&!part.holes.some(h=>h.slot))sh.plateView=plateView(part.id,part.mark,g,PF);
    text({ x: R.x0, y: R.y1 - 4 }, `מבט פנים 1:${sc}`, 2.6, 'left', 'TEXT', true);
    for (const [a, b] of g.face) line(PF(a.x, a.y), PF(b.x, b.y));
    for (const h of g.holes) holeCircle(PF(h.x, h.y), h.d, sc);
    const yTop = PF(0, g.y1).y + 6;
    const faceChain=(values:number[])=>[...new Set(values.map(shownMm))].sort((a,b)=>a-b);
    const xs = faceChain([g.x0, ...g.holes.map((h) => h.x), g.x1]);
    for (let k = 1; k < xs.length; k++) dimH(PF(xs[k - 1], 0).x, PF(xs[k], 0).x, yTop, String(shownMm(xs[k] - xs[k - 1])));
    dimH(PF(g.x0, 0).x, PF(g.x1, 0).x, PF(0, g.y0).y - 8, `${shownMm(Lp)}`);
    { const xb = g.face.flatMap(([a, b]) => [a, b]).filter((q) => Math.abs(q.y - g.y0) < 0.5).map((q) => q.x);
      if (xb.length && (Math.min(...xb) > g.x0 + 0.5 || Math.max(...xb) < g.x1 - 0.5)) dimH(PF(Math.min(...xb), 0).x, PF(Math.max(...xb), 0).x, PF(0, g.y0).y - 14, `${Math.round(Math.max(...xb) - Math.min(...xb))} (שפה תחתונה)`); }
    const xR = PF(g.x1, 0).x + 7;
    const ys = faceChain([g.y0, ...g.holes.map((h) => h.y), g.y1]);
    for (let k = 1; k < ys.length; k++) dimV(xR, PF(0, ys[k - 1]).y, PF(0, ys[k]).y, String(shownMm(ys[k] - ys[k - 1])));
    dimV(xR + 7, PF(0, g.y0).y, PF(0, g.y1).y, `${shownMm(W)}`);
    if (g.holes.length) {
      const c0 = PF(g.holes[0].x, g.holes[0].y);
      const lp = { x: PF(g.x0, 0).x - 6, y: PF(0, g.y0).y - 3 };
      line(c0, lp, 'DIM');
      text({ x: lp.x - 1, y: lp.y - 1 }, `${holeNote(g.holes)} — חור עובר`, 2.5, 'right', 'DIM');
    }
    const yE = PF(0, g.y0).y - 22;
    const PE = (x: number, z: number): P => ({ x: cx + (x - (g.x0 + g.x1) / 2) / sc, y: yE - z / sc });
    for (const [a, b] of g.edge) line(PE(a.x, a.y), PE(b.x, b.y));
    dimV(PE(g.x1, 0).x + 7, PE(0, 0).y, PE(0, T).y, `${shownMm(T)}`);
    text({ x: R.x0, y: yE + 4 }, 'מבט קצה (עובי)', 2.5, 'left');
    rows.push(`פלטה ${shownMm(T)}×${shownMm(W)}×${shownMm(Lp)} מ"מ`);
  } else {
    // ---- פרופיל: מבט חזית (t, v) ומבט עליון (t, u) — מבט "שבור": קצוות, חורים וחריצים בקנ"מ אמיתי (ללא עיוות),
    // קטעים אחידים ביניהם מקוצרים עם סימן שבירה; כל המידות אמיתיות
    const hv = vmax - vmin, hu = umax - umin;
    const avH = R.y1 - R.y0 - 80;
    const ring0 = s.startRing.map(loc), ring1 = s.endRing.map(loc);
    const edgeT = (ring: { t: number; v: number }[], vv: number) => { const pts = ring.filter((q) => Math.abs(q.v - vv) < 0.5); return pts.length ? pts.reduce((a2, q) => a2 + q.t, 0) / pts.length : null; };
    const sTop = edgeT(ring0, vmax) ?? 0, sBot = edgeT(ring0, vmin) ?? 0, eTop = edgeT(ring1, vmax) ?? L, eBot = edgeT(ring1, vmin) ?? L;
    const sloped = Math.abs(sTop - sBot) > 0.5 || Math.abs(eTop - eBot) > 0.5;
    // חריצים לפח/לשונית בקצה הפרופיל החלול: מנתוני המודל (`Connection.slots` ⇒ `part.slots`), לא מהיוריסטיקה על פלטות
    type Slot = { view: 'u' | 'v'; mouth: number; tIn: number; wc: number; w: number };
    const slots: Slot[] = part.slots.map((x) => ({ view: x.view, mouth: Math.max(0, Math.min(L, x.t0)), tIn: Math.max(0, Math.min(L, x.t1)), wc: x.c, w: x.w }));
    const sY = (w: number) => fitScale(1, w, 1e9, Math.min(70, avH));
    let sc = sY(hv + hu);
    // S3: קיטום קצה — התחנות (אורך הקיטום) נכנסות לנקודות העניין כדי שהמדרגה תופיע בקנ"מ אמיתי
    const copeAtEnd = !!m.cope && part.t1 >= axialExtent(m).tMax - 0.01;
    const copeS = m.cope && part.index === 1 ? m.cope.start : undefined, copeE = copeAtEnd ? m.cope!.end : undefined;
    const t0S = Math.min(...ring0.map((q) => q.t)), t1E = Math.max(...ring1.map((q) => q.t));
    const copeT = [...(copeS ? [copeS.top?.c, copeS.bottom?.c].filter((c): c is number => !!c).map((c) => t0S + c) : []), ...(copeE ? [copeE.top?.c, copeE.bottom?.c].filter((c): c is number => !!c).map((c) => t1E - c) : [])];
    const pois = [0, L, ...copeT, ...part.holes.map((h) => h.t), ...slots.flatMap((x) => [x.mouth, x.tIn]), sTop, sBot, eTop, eBot].filter((t) => t >= -1 && t <= L + 1);
    const GAP = 10;
    const zonesFor = (scl: number): [number, number][] => {
      const e = Math.max(60, 14 * scl, 1.1 * Math.max(hu, hv));
      const zs = pois.map((t) => [Math.max(0, t - e), Math.min(L, t + e)] as [number, number]).sort((x, y) => x[0] - y[0]);
      const out: [number, number][] = [];
      for (const z of zs) { const l = out[out.length - 1]; if (l && z[0] <= l[1] + 3 * e) l[1] = Math.max(l[1], z[1]); else out.push([...z]); }
      return out;
    };
    const widthFor = (zs: [number, number][], scl: number) => zs.reduce((a2, z) => a2 + (z[1] - z[0]) / scl, 0) + (zs.length - 1) * GAP;
    const avW = R.x1 - R.x0 - 30;
    let zones = zonesFor(sc);
    for (let guard = 0; guard < 30 && widthFor(zones, sc) > avW; guard++) { sc = fitScale(sc * 1.25, 1, 1, 1e9); zones = zonesFor(sc); }
    // חלק קצר: אם כולו נכנס בקנ"מ קרוב (עד פי 2.5) — מבט שלם ללא שבירה
    { const sFull = fitScale(L * 1.04, 1, avW, 1e9); if (sFull <= sc * 2.5 || L / sc <= avW) { sc = Math.max(sc, sFull); zones = [[0, L]]; } }
    const broken = zones.length > 1;
    scaleLabel = `1:${sc}`;
    sh.scale = sc;
    if (broken) text({ x: R.x0, y: R.y0 + 2 }, 'מבט מקוצר (סימני שבירה) — קצוות וחורים בקנ"מ אמיתי; ייצור לפי המידות', 2.5, 'left');
    const zX: number[] = []; { let x = 0; for (const z of zones) { zX.push(x); x += (z[1] - z[0]) / sc + GAP; } }
    const ox = R.x0 + 10 + Math.max(0, (avW - widthFor(zones, sc)) / 2);
    const X = (t: number) => {
      for (let i = 0; i < zones.length; i++) {
        const [a2, b2] = zones[i];
        if (t <= b2 + 1e-6 || i === zones.length - 1) {
          if (t >= a2 - 1e-6 || i === 0) return ox + zX[i] + (t - a2) / sc;
          const pb = zones[i - 1][1], xb = ox + zX[i - 1] + (pb - zones[i - 1][0]) / sc;
          return xb + ((t - pb) / (a2 - pb)) * GAP;
        }
      }
      return ox;
    };
    const yF0 = R.y1 - 30; // ראש מבט החזית (v = vmax)
    const PF = (t: number, v: number): P => ({ x: X(t), y: yF0 - (vmax - v) / sc });
    const yT0 = PF(0, vmin).y - 34 - (slots.length ? 6 : 0); // ראש מבט עליון (u = umax)
    const PT = (t: number, u: number): P => ({ x: X(t), y: yT0 - (umax - u) / sc });
    text({ x: R.x0, y: R.y1 - 4 }, `מבט חזית 1:${sc}`, 2.6, 'left', 'TEXT', true);
    text({ x: R.x0, y: yT0 + 9 }, `מבט עליון 1:${sc}`, 2.6, 'left', 'TEXT', true);
    // קווי מתאר — רק בתוך האזורים
    const drawZ = (proj: (t: number, w: number) => P, axis: 'u' | 'v') => {
      const segIn = (a0: { t: number; u: number; v: number }, b0: typeof a0) => {
        for (const [r0, r1] of zones) {
          let a2 = a0, b2 = b0;
          if (Math.abs(b2.t - a2.t) > 1e-6) {
            if (a2.t > b2.t) [a2, b2] = [b2, a2];
            if (b2.t < r0 || a2.t > r1) continue;
            const at = (q: typeof a2, w: typeof a2, t: number) => { const k = (t - q.t) / (w.t - q.t); return { t, u: q.u + (w.u - q.u) * k, v: q.v + (w.v - q.v) * k }; };
            if (a2.t < r0) a2 = at(a2, b2, r0);
            if (b2.t > r1) b2 = at(a2, b2, r1);
          } else if (a2.t < r0 - 0.5 || a2.t > r1 + 0.5) continue;
          const pa = proj(a2.t, a2[axis]), pb = proj(b2.t, b2[axis]);
          if (Math.hypot(pa.x - pb.x, pa.y - pb.y) > 0.15) line(pa, pb);
        }
      };
      for (let i = 0; i < s.edges.length; i += 6) segIn(loc({ x: s.edges[i], y: s.edges[i + 1], z: s.edges[i + 2] }), loc({ x: s.edges[i + 3], y: s.edges[i + 4], z: s.edges[i + 5] }));
      const r0 = s.startRing.map(loc), r1 = s.endRing.map(loc);
      if (r0.length && r0.length === r1.length) {
        const ws = r0.map((q) => q[axis]);
        for (const i of [ws.indexOf(Math.min(...ws)), ws.indexOf(Math.max(...ws))]) segIn(r0[i], r1[i]);
      }
    };
    drawZ(PF, 'v');
    drawZ(PT, 'u');
    for (let i = 1; i < zones.length; i++) {
      const xa = X(zones[i - 1][1]) + GAP / 2;
      for (const [ya, yb] of [[PF(0, vmin).y - 2, PF(0, vmax).y + 2], [PT(0, umin).y - 2, PT(0, umax).y + 2]]) {
        const ym = (ya + yb) / 2;
        E.push({ k: 'poly', pts: [{ x: xa - 1.2, y: ya }, { x: xa - 1.2, y: ym - 1.5 }, { x: xa + 1.2, y: ym - 0.5 }, { x: xa - 1.2, y: ym + 0.5 }, { x: xa + 1.2, y: ym + 1.5 }, { x: xa + 1.2, y: yb }], closed: false, layer: 'THIN' });
      }
    }
    for (const [ax0, ax1] of zones) line(PF(ax0, (vmin + vmax) / 2), PF(ax1, (vmin + vmax) / 2), 'AXIS');
    for (const h of part.holes) {
      if (h.face === 'web') holeCircle(PF(h.t, h.c), h.d, sc, h.slot);
      if (h.face === 'flange') holeCircle(PT(h.t, h.c), h.d, sc, h.slot);
    }
    // חריצים: מלבן ברוחב ובעומק מהמודל, עם מידות ותווית
    for (const sl of slots) {
      const w = sl.w, wc = sl.wc, tOut = sl.mouth, tIn = sl.tIn, atStart = tIn > tOut;
      const P = (t: number, ww: number) => (sl.view === 'u' ? PT(t, ww) : PF(t, ww));
      // T118: קצה מעוגל ברדיוס רוחב/2 מעבר לעומק (overcut)
      const dir = atStart ? 1 : -1, arc = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return P(tIn + dir * (w / 2) * Math.sin(a), wc - (w / 2) * Math.cos(a)); });
      const pts = [P(tOut, wc - w / 2), ...arc, P(tOut, wc + w / 2)];
      E.push({ k: 'poly', pts, closed: false, layer: 'OUTLINE' });
      const yd = (sl.view === 'u' ? PT(0, umax) : PF(0, vmax)).y + 5;
      dimH(Math.min(P(tOut, 0).x, P(tIn, 0).x), Math.max(P(tOut, 0).x, P(tIn, 0).x), yd, String(Math.round(Math.abs(tIn - tOut))));
      const lp = P((tOut + tIn) / 2, wc);
      line(lp, { x: lp.x + (atStart ? 6 : -6), y: yd + 6 }, 'DIM');
      text({ x: lp.x + (atStart ? 6.5 : -6.5), y: yd + 6.4 }, `חריץ ${Math.round(w * 10) / 10}×${Math.round(Math.abs(tIn - tOut))}`, MIN_TEXT_H, atStart ? 'left' : 'right', 'DIM');
    }
    // S3: מידות הקיטום במבט החזית — אורך (לאורך הקורה) ועומק (מפני האגף), בכל קצה מקוצץ
    for (const [e, atS] of [[copeS, true], [copeE, false]] as const) {
      if (!e) continue;
      for (const [nt, top] of [[e.top, true], [e.bottom, false]] as const) {
        if (!nt) continue;
        const ta = atS ? t0S : t1E - nt.c, tb = atS ? t0S + nt.c : t1E;
        const yEdge = (top ? PF(0, vmax) : PF(0, vmin)).y;
        dimH(Math.min(X(ta), X(tb)), Math.max(X(ta), X(tb)), yEdge + (top ? 5 : -5), String(Math.round(nt.c)));
        const xs = atS ? X(tb) + 4 : X(ta) - 4;
        const yIn = (top ? PF(0, vmax - nt.d) : PF(0, vmin + nt.d)).y;
        dimV(xs, Math.min(yEdge, yIn), Math.max(yEdge, yIn), String(Math.round(nt.d)));
      }
    }
    if (m.cope) {
      const fmt = (e?: { top?: { c: number; d: number }; bottom?: { c: number; d: number }; r?: number }) => e ? [e.top ? `עליון ${Math.round(e.top.c)}×${Math.round(e.top.d)}` : '', e.bottom ? `תחתון ${Math.round(e.bottom.c)}×${Math.round(e.bottom.d)}` : '', e.r ? `R${Math.round(e.r)}` : ''].filter(Boolean).join(', ') : '';
      const atEnd = part.t1 >= axialExtent(m).tMax - 0.01;
      const cs = part.index === 1 ? fmt(m.cope.start) : '', ce = atEnd ? fmt(m.cope.end) : '';
      if (cs) rows.push(`קיטום קצה (cope) בהתחלה: ${cs} מ"מ (אורך × עומק)`);
      if (ce) rows.push(`קיטום קצה (cope) בסוף: ${ce} מ"מ (אורך × עומק)`);
    }
    if (slots.length) rows.push(`חריצים: ${[...new Set(slots.map((x) => `${Math.round(x.w * 10) / 10}×${Math.round(Math.abs(x.tIn - x.mouth))}`))].join(', ')} מ"מ (רוחב × עומק) — ${slots.length} יח'`);
    // T118: טבלת חריצים (אותן מחרוזות כמו ברשימות), קצה A/B וצלע ייחוס
    if (slots.length) {
      rows.push(...slotSpecs(part).map(slotText));
      const yMid = (PF(0, vmin).y + PF(0, vmax).y) / 2;
      text({ x: X(0) - 2, y: yMid - 1 }, 'קצה A', MIN_TEXT_H, 'right', 'MARK', true);
      text({ x: X(L) + 2, y: yMid - 1 }, 'קצה B', MIN_TEXT_H, 'left', 'MARK', true);
      // צלע הייחוס: תחתית מבט עליון (u) לחריצים בפאות העליונה/התחתונה; תחתית מבט החזית (v) לחריצים בצדדים
      for (const view of new Set(slots.map((x) => x.view))) {
        const Q = (t: number) => (view === 'u' ? PT(t, umin) : PF(t, vmin));
        E.push({ k: 'line', a: { x: Q(0).x, y: Q(0).y - 1 }, b: { x: Q(L).x, y: Q(L).y - 1 }, layer: 'FRAME' });
        text({ x: (Q(0).x + Q(L).x) / 2, y: Q(0).y - 4 }, 'צלע ייחוס', MIN_TEXT_H, 'center', 'MARK');
      }
    }
    // קצה בשיפוע: אורך בשני הצדדים, בציר, והיסט החיתוך + זווית בכל קצה
    if (sloped) {
      dimH(PF(Math.max(0, sTop), 0).x, PF(Math.min(L, eTop), 0).x, PF(0, vmax).y + 7, `${Math.round(Math.min(L, eTop) - Math.max(0, sTop))} (צד עליון)`);
      dimH(PF(Math.max(0, sBot), 0).x, PF(Math.min(L, eBot), 0).x, PF(0, vmin).y - 7, `${Math.round(Math.min(L, eBot) - Math.max(0, sBot))} (צד תחתון)`);
      const aS = Math.max(0, (sTop + sBot) / 2), aE = Math.min(L, (eTop + eBot) / 2);
      dimH(PF(aS, 0).x, PF(aE, 0).x, PF(0, vmax).y + 14, `${Math.round(aE - aS)} (בציר)`);
      for (const [tA, tB, nm] of [[sTop, sBot, 'התחלה'], [eTop, eBot, 'סוף']] as const) {
        const dd = Math.abs(tA - tB);
        if (dd < 0.5) continue;
        const ang = (Math.atan2(dd, hv) * 180) / Math.PI;
        const xr = Math.max(PF(tA, 0).x, PF(tB, 0).x) + 4;
        dimH(PF(Math.min(tA, tB), 0).x, PF(Math.max(tA, tB), 0).x, PF(0, vmin).y - 14, `${Math.round(dd)}`);
        text({ x: nm === 'סוף' ? xr : Math.min(PF(tA, 0).x, PF(tB, 0).x) - 4, y: (PF(0, vmin).y + PF(0, vmax).y) / 2 }, `חיתוך ${ang.toFixed(1)}° · היסט ${Math.round(dd)}`, MIN_TEXT_H, nm === 'סוף' ? 'left' : 'right', 'DIM');
      }
      rows.push(`חיתוך בשיפוע: גובה החתך ${Math.round(hv)} — הפרש ${Math.round(Math.abs(eTop - eBot) + Math.abs(sTop - sBot))} מ"מ בין הצדדים; באמצע — אורך בציר`);
      if (m.kind === 'column') rows.push('גובה עמוד בציר = גובה פני עליון קורת הגג (TOS) בציר − עומק הקורה האנכי − שתי פלטות ראש העמוד');
    } else dimH(PF(0, 0).x, PF(L, 0).x, PF(0, vmax).y + 7, `${Math.round(L)}`);
    // שרשרת רציפה: כל קטע עם ערך; קטע צר — הערך מעל, מדורג, עם קו מוביל
    const chainH = (ts: number[], y: number, P: (t: number) => number) => {
      line({ x: P(ts[0]), y }, { x: P(ts[ts.length - 1]), y }, 'DIM');
      for (const t of ts) line({ x: P(t) - 0.8, y: y - 1.1 }, { x: P(t) + 0.8, y: y + 1.1 }, 'DIM');
      let stg = 0;
      for (let i = 1; i < ts.length; i++) {
        const xa = P(ts[i - 1]), xb = P(ts[i]), lab = String(Math.round(ts[i] - ts[i - 1]));
        if (xb - xa >= 2 * lab.length + 1) { text({ x: (xa + xb) / 2, y: y + 1 }, lab, MIN_TEXT_H, 'center', 'DIM'); stg = 0; continue; }
        const yl = y - 3.6 - (stg++ % 2) * 2.8, xm = (xa + xb) / 2;
        line({ x: xm, y: y - 0.3 }, { x: xm, y: yl + 2 }, 'DIM');
        text({ x: xm, y: yl }, lab, MIN_TEXT_H, 'center', 'DIM');
      }
    };
    // Keep close transverse hole pitches in order, with individual leaders.
    const chainV = (ts:number[],x:number,Y:(t:number)=>number) => {
      const ys=ts.map(Y),mid=(ys[0]+ys[ys.length-1])/2
      const tight=ys.length<=7&&ys.slice(1).some((y,i)=>Math.abs(y-ys[i])<4.8)
      if(tight){
        line({x,y:ys[0]},{x,y:ys[ys.length-1]},'DIM')
        for(const y of ys)line({x:x-.85,y},{x:x+.45,y},'DIM')
      }
      for(let i=1;i<ys.length;i++){
        const lab=String(shownMm(ts[i]-ts[i-1]))
        if(!tight){dimV(x,ys[i-1],ys[i],lab);continue}
        const y=mid+(i-ys.length/2)*5*Math.sign(ys[ys.length-1]-ys[0])
        line({x,y:(ys[i]+ys[i-1])/2},{x:x+5,y},'THIN')
        text({x:x+6,y:y-1},lab,MIN_TEXT_H,'left','DIM')
      }
    }
    const holeLabel = (hs: Hole[], P: (h: Hole) => P, yRef: number) => {
      if (!hs.length) return;
      const h0 = hs[0], c = P(h0);
      const lp = { x: c.x + 5, y: yRef };
      line(c, lp, 'DIM'); line(lp, { x: lp.x + 22, y: lp.y }, 'DIM');
      text({ x: lp.x + 0.5, y: lp.y + 0.8 }, `${holeNote(hs)} חור עובר`, MIN_TEXT_H, 'left', 'DIM');
    };
    const webH = part.holes.filter((h) => h.face === 'web'), flH = part.holes.filter((h) => h.face === 'flange');
    if (webH.length) {
      chainH(chain([0, ...webH.map((h) => h.t), L]), PF(0, vmin).y - (sloped ? 21 : 8), (t) => PF(t, 0).x);
      const vs = chain([vmin, ...webH.map((h) => h.c), vmax]);
      chainV(vs,PF(L,0).x+7,t=>PF(0,t).y);
      holeLabel(webH, (h) => PF(h.t, h.c), PF(0, vmax).y + 3);
    }
    if (flH.length) {
      chainH(chain([0, ...flH.map((h) => h.t), L]), PT(0, umin).y - 8, (t) => PT(t, 0).x);
      const us = chain([umin, ...flH.map((h) => h.c), umax]);
      chainV(us,PT(L,0).x+7,t=>PT(0,t).y);
      holeLabel(flH, (h) => PT(h.t, h.c), PT(0, umax).y + 3);
    }
    if (!flH.length && !webH.length) dimH(PT(0, 0).x, PT(L, 0).x, PT(0, umin).y - 8, `${Math.round(L)}`);
    // חתך
    const pr0 = getProfile(m.profile);
    const ssc = fitScale(Math.max(hu, 1), Math.max(hv, 1), 70, 55);
    const sxC = area.x1 - 58, syC = area.y1 - 45;
    const PC = (uu: number, vv: number): P => ({ x: sxC + (uu - (umin + umax) / 2) / ssc, y: syC + (vv - (vmin + vmax) / 2) / ssc });
    E.push({ k: 'poly', pts: ring0.map((q) => PC(q.u, q.v)), closed: true, layer: 'CUT', fill: true });
    for (const h of part.holes.filter((x) => x.face === 'section')) E.push({ k: 'circle', c: PC(h.c, h.c2 ?? 0), r: h.d / 2 / ssc, layer: 'HOLE' });
    text({ x: sxC, y: syC - hv / 2 / ssc - 6 }, `חתך ${pr0.name} 1:${ssc}`, 2.5, 'center');
  }
  rows.unshift(`סימון: ${part.mark}   כמות: ${qty}`, `תיאור: ${part.desc}`, `חתך: ${part.profile}   חומר: ${part.material}`,
    m.kind === 'plate' ? `משקל יח': ${part.weight.toFixed(2)} ק"ג   סה"כ: ${(part.weight * qty).toFixed(1)} ק"ג` : `אורך: ${Math.round(part.length)} מ"מ   משקל יח': ${part.weight.toFixed(2)} ק"ג   סה"כ: ${(part.weight * qty).toFixed(1)} ק"ג`);
  if (part.cutStart || part.cutEnd) rows.push(`חיתוך קצה: התחלה ${part.cutStart}° · סוף ${part.cutEnd}° (מהניצב)`);
  { const bh = part.holes.filter((h) => !h.boltId.startsWith('VENT')), vh = part.holes.filter((h) => h.boltId.startsWith('VENT'));
    rows.push(`חורים: ${holeNote(bh) || 'אין'}`);
    if (vh.length) rows.push(`חורי אוורור/ניקוז לגלוון: ${holeNote(vh)} — בפינות נגדיות`); }
  if (part.provisional) rows.push('שים לב: סימון זמני — יש להריץ "מספור" לפני הפצה');
  let y = m.kind === 'plate' ? area.y1 - 10 : area.y1 - 110;
  for (const r of rows) { text({ x: area.x1 - 4, y }, r, 2.5, 'right'); y -= 4.4; }
  return scaleLabel;
}

export type { MarkedPart };

/** גיאומטריית פלטה במערכת הפנים שלה: x = המימד הארוך, y = המימד השני, עובי = הקצר. חורים מנקודות הברגים. */

/** קיטומים (צלעות אלכסוניות קצרות בפני הפלטה): תווית "a×b" ליד אמצע הצלע */
function chamferLabels(E: Sheet['ents'], face: [{ x: number; y: number }, { x: number; y: number }][], P: (x: number, y: number) => P, h: number) {
  const seen = new Set<string>();
  // 1.68: התווית מחוץ לפלטה — מוזזת מהצלע בכיוון ממרכז הפלטה החוצה (קודם ישבה על קו המתאר)
  const pts = face.flatMap(([a, b]) => [P(a.x, a.y), P(b.x, b.y)]);
  const cen = { x: pts.reduce((t, q) => t + q.x, 0) / (pts.length || 1), y: pts.reduce((t, q) => t + q.y, 0) / (pts.length || 1) };
  for (const [a, b] of face) {
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    if (dx < 2 || dy < 2 || Math.max(dx, dy) > 120) continue;
    const k = `${Math.round(Math.min(a.x, b.x))},${Math.round(Math.min(a.y, b.y))}`;
    if (seen.has(k)) continue; seen.add(k);
    const m = P((a.x + b.x) / 2, (a.y + b.y) / 2);
    const lab = Math.round(dx) === Math.round(dy) ? `${Math.round(dx)}×45°` : `${Math.round(dx)}×${Math.round(dy)}`;
    const pa = P(a.x, a.y), pb = P(b.x, b.y), el = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1, w = approxMeasure(lab, h);
    // 1.118: בניצב לצלע (לא בכיוון המרכז), כלפי חוץ — כך גם בגופן 2.5 מ"מ התיבה לא חוצה את המתאר
    let nx = -(pb.y - pa.y) / el, ny = (pb.x - pa.x) / el;
    if ((m.x - cen.x) * nx + (m.y - cen.y) * ny < 0) { nx = -nx; ny = -ny; }
    // מרחק: חצי התיבה בכיוון היציאה + 0.6 מ"מ; אם עדיין תפוס — מתרחקים בצעדים
    const base = Math.abs(nx) * (w / 2) + Math.abs(ny) * (h * 0.5) + 0.6;
    const at = (off: number) => ({ x: m.x + nx * off, y: m.y + ny * off });
    const free = (c: { x: number; y: number }) => boxIsFree(E, { x: c.x - w / 2, r: c.x + w / 2, y: c.y - h * 0.48, t: c.y + h * 0.48 }, 0.2);
    const c = [0, 1.5, 3, 4.5].map((k) => at(base + k)).find(free) ?? at(base);
    E.push({ k: 'text', p: { x: c.x, y: c.y - h * 0.3 }, s: lab, h, align: 'center', layer: 'DIM' });
  }
}

export function plateGeom(part: MarkedPart, d: DerivedModel) {
  const m = d.byId.get(part.memberId)!;
  const f = localFrame(m);
  const s = cachedSolidPure(m);
  const pts = [...s.startRing, ...s.endRing];
  const axes = [f.ex, f.u, f.v];
  const ext = axes.map((a) => { const w = pts.map((q) => dot(q, a)); return Math.max(...w) - Math.min(...w); });
  const order = [0, 1, 2].sort((a, b) => ext[b] - ext[a]);
  const AX = axes[order[0]], AY = axes[order[1]], AZ = axes[order[2]];
  const o = pts.reduce((acc, q) => ({ x: Math.min(acc.x, dot(q, AX)), y: Math.min(acc.y, dot(q, AY)), z: Math.min(acc.z, dot(q, AZ)) }), { x: 1e18, y: 1e18, z: 1e18 });
  const P2 = (q: Vec3) => ({ x: dot(q, AX) - o.x, y: dot(q, AY) - o.y, z: dot(q, AZ) - o.z });
  const face: [{ x: number; y: number }, { x: number; y: number }][] = [], edge: typeof face = [];
  for (let i = 0; i < s.edges.length; i += 6) {
    const a = P2({ x: s.edges[i], y: s.edges[i + 1], z: s.edges[i + 2] }), b = P2({ x: s.edges[i + 3], y: s.edges[i + 4], z: s.edges[i + 5] });
    if (Math.hypot(a.x - b.x, a.y - b.y) > 0.05) face.push([{ x: a.x, y: a.y }, { x: b.x, y: b.y }]);
    if (Math.hypot(a.x - b.x, a.z - b.z) > 0.05) edge.push([{ x: a.x, y: a.z }, { x: b.x, y: b.z }]);
  }
  const bolts = new Map<string, { p: Vec3 }>([...d.connections.flatMap((c) => c.bolts).map((b) => [b.id, b] as const), ...d.connections.flatMap((c) => c.holes ?? []).map((h) => [h.id, h] as const)]);
  const holes = part.holes.map((h) => { const b = bolts.get(h.boltId); if (!b) return null; const q = P2(b.p); return { id:h.boltId, x: q.x, y: q.y, d: h.d }; }).filter((h): h is { id:string; x: number; y: number; d: number } => !!h);
  // מוטות עיגון מרותכים לפלטה (פלטה מבוטנת) — עכשיו עוברים בחור (מסומן כחור); סימון ריתוך רק למוט שאין לו חור
  const holeAt = new Set(holes.map((h) => `${Math.round(h.x)}|${Math.round(h.y)}`));
  const studs = d.members.filter((a) => a.kind === 'anchor' && a.connId && a.connId === m.connId).filter((a) => { const q = P2(a.start); return !holeAt.has(`${Math.round(q.x)}|${Math.round(q.y)}`); }).map((a) => { const q = P2(a.start); return { x: q.x, y: q.y, d: Number(a.profile.replace(/\D/g, '')) || 16 }; });
  const xs = face.flatMap(([a, b]) => [a.x, b.x]), ys = face.flatMap(([a, b]) => [a.y, b.y]);
  return { face, edge, holes, studs, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), T: ext[order[2]] };
}

/** מבט פני פלטה מוקטן לתוך מלבן נתון (לגיליון פרט חיבור): מתאר, חורים, מידות כוללות, שרשרת מרכזי חורים וקוטר. */
export function plateFaceInBox(sh: Sheet, part: MarkedPart, d: DerivedModel, box: { x0: number; x1: number; y0: number; y1: number }) {
  if (!d.byId.get(part.memberId)) return;
  const g = plateGeom(part, d);
  const Lp = g.x1 - g.x0, W = g.y1 - g.y0;
  const sc = fitScale(Lp, W, box.x1 - box.x0 - 18, box.y1 - box.y0 - 24);
  const E = sh.ents;
  const top = box.y1 - 14, cx = (box.x0 + box.x1) / 2 - 4;
  const P = (x: number, y: number): P => ({ x: cx + (x - (g.x0 + g.x1) / 2) / sc, y: top - (g.y1 - y) / sc });
  for (const [a, b] of g.face) E.push({ k: 'line', a: P(a.x, a.y), b: P(b.x, b.y), layer: 'OUTLINE' });
  chamferLabels(E, g.face, P, MIN_TEXT_H);
  for (const h of g.holes) E.push({ k: 'circle', c: P(h.x, h.y), r: Math.max(h.d / 2 / sc, 0.5), layer: 'HOLE' });
  const dimH = (xa: number, xb: number, y: number, lab: string) => {
    const a = P(xa, 0).x, b = P(xb, 0).x;
    if (Math.abs(b - a) < 0.01) return;
    E.push({ k: 'line', a: { x: a, y }, b: { x: b, y }, layer: 'DIM' });
    for (const x of [a, b]) E.push({ k: 'line', a: { x: x - 0.6, y: y - 0.8 }, b: { x: x + 0.6, y: y + 0.8 }, layer: 'DIM' });
    E.push({ k: 'text', p: { x: (a + b) / 2, y: y + 0.8 }, s: lab, h: MIN_TEXT_H, align: 'center', layer: 'DIM' });
  };
  const dimV = (ya: number, yb: number, x: number, lab: string) => {
    const a = P(0, ya).y, b = P(0, yb).y;
    if (Math.abs(b - a) < 0.01) return;
    E.push({ k: 'line', a: { x, y: a }, b: { x, y: b }, layer: 'DIM' });
    for (const y of [a, b]) E.push({ k: 'line', a: { x: x - 0.8, y: y - 0.6 }, b: { x: x + 0.8, y: y + 0.6 }, layer: 'DIM' });
    E.push({ k: 'text', p: { x: x - 0.9, y: (a + b) / 2 }, s: lab, h: MIN_TEXT_H, align: 'center', layer: 'DIM', rot: 90 });
  };
  const ch = (v: number[]) => [...new Set(v.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
  const xs = ch([g.x0, ...g.holes.map((h) => h.x), g.x1]);
  for (let i = 1; i < xs.length; i++) dimH(xs[i - 1], xs[i], P(0, g.y1).y + 3.5, String(Math.round(xs[i] - xs[i - 1])));
  if (xs.length > 2) dimH(g.x0, g.x1, P(0, g.y1).y + 7.5, String(shownMm(Lp)));
  // שפה תחתונה קצרה מהעליונה (פלטה עם חיתוך בזווית) — מידה נוספת מתחת
  { const xb = g.face.flatMap(([a, b]) => [a, b]).filter((q) => Math.abs(q.y - g.y0) < 0.5).map((q) => q.x);
    if (xb.length && (Math.min(...xb) > g.x0 + 0.5 || Math.max(...xb) < g.x1 - 0.5)) dimH(Math.min(...xb), Math.max(...xb), P(0, g.y0).y - 3.5, String(Math.round(Math.max(...xb) - Math.min(...xb)))); }
  const ys = ch([g.y0, ...g.holes.map((h) => h.y), g.y1]);
  for (let i = 1; i < ys.length; i++) dimV(ys[i - 1], ys[i], P(g.x1, 0).x + 3.5, String(Math.round(ys[i] - ys[i - 1])));
  if (ys.length > 2) dimV(g.y0, g.y1, P(g.x1, 0).x + 7.5, String(shownMm(W)));
  holeCallouts(E, g.holes.map((h) => ({ c: P(h.x, h.y), r: Math.max(h.d / 2 / sc, 0.5), d: h.d })), MIN_TEXT_H, { x0: box.x0, x1: box.x1, y0: box.y0, y1: box.y1 - 5 });
  const gd = new Map<number, number>(); for (const h of g.holes) gd.set(h.d, (gd.get(h.d) ?? 0) + 1);
  E.push({ k: 'text', p: { x: (box.x0 + box.x1) / 2, y: box.y1 - 2 }, s: `${part.mark} · PL${Math.round(g.T)}×${shownMm(W)}×${shownMm(Lp)}${gd.size ? ` · ${[...gd].map(([dd, q]) => `${q}×Ø${dd}`).join(', ')}` : ''} · 1:${sc}`, h: MIN_TEXT_H, align: 'center', layer: 'TEXT', bold: true });
}

/**
 * תא פלטה בגיליון פלטות משולב: מבט פנים בקנ"מ תקני הגדול ביותר שנכנס, שרשראות מידה לחורים,
 * כותרת עם סימון, כמות, עובי, חומר, משקל וקנ"מ. טקסט 2.5 מ"מ.
 */
export function plateCell(sh: Sheet, part: MarkedPart, qty: number, d: DerivedModel, box: { x0: number; x1: number; y0: number; y1: number }) {
  if (!d.byId.get(part.memberId)) return;
  const g = plateGeom(part, d);
  const Lp = g.x1 - g.x0, W = g.y1 - g.y0;
  const E = sh.ents;
  const head = 15, foot = 6;
  const sc = fitScale(Lp, W, box.x1 - box.x0 - 26, box.y1 - box.y0 - head - foot - 18);
  const cx = (box.x0 + box.x1) / 2 - 5, cy = box.y0 + foot + 9 + (box.y1 - head - (box.y0 + foot + 9)) / 2 - 4;
  const P = (x: number, y: number): P => ({ x: cx + (x - (g.x0 + g.x1) / 2) / sc, y: cy + (y - (g.y0 + g.y1) / 2) / sc });
  for (const [a, b] of g.face) E.push({ k: 'line', a: P(a.x, a.y), b: P(b.x, b.y), layer: 'OUTLINE' });
  chamferLabels(E, g.face, P, MIN_TEXT_H);
  for (const h of g.holes) {
    const c = P(h.x, h.y), r = Math.max(h.d / 2 / sc, 0.6);
    E.push({ k: 'circle', c, r, layer: 'HOLE' });
    E.push({ k: 'line', a: { x: c.x - r - 1, y: c.y }, b: { x: c.x + r + 1, y: c.y }, layer: 'AXIS' }, { k: 'line', a: { x: c.x, y: c.y - r - 1 }, b: { x: c.x, y: c.y + r + 1 }, layer: 'AXIS' });
  }
  const dimH = (xa: number, xb: number, y: number, lab: string) => {
    const a = P(xa, 0).x, b = P(xb, 0).x;
    if (Math.abs(b - a) < 0.01) return;
    E.push({ k: 'line', a: { x: a, y }, b: { x: b, y }, layer: 'DIM' });
    for (const x of [a, b]) E.push({ k: 'line', a: { x: x - 0.7, y: y - 1 }, b: { x: x + 0.7, y: y + 1 }, layer: 'DIM' });
    E.push({ k: 'text', p: { x: (a + b) / 2, y: y + (Math.abs(b - a) < 7 ? 2.6 : 0.9) }, s: lab, h: 2.5, align: 'center', layer: 'DIM' });
  };
  const dimV = (ya: number, yb: number, x: number, lab: string) => {
    const a = P(0, ya).y, b = P(0, yb).y;
    if (Math.abs(b - a) < 0.01) return;
    E.push({ k: 'line', a: { x, y: a }, b: { x, y: b }, layer: 'DIM' });
    for (const y of [a, b]) E.push({ k: 'line', a: { x: x - 1, y: y - 0.7 }, b: { x: x + 1, y: y + 0.7 }, layer: 'DIM' });
    E.push({ k: 'text', p: { x: x - 1, y: (a + b) / 2 }, s: lab, h: 2.5, align: 'center', layer: 'DIM', rot: 90 });
  };
  // מוטות עיגון מרותכים (מתחת לפלטה): עיגול מקווקו + צלב
  for (const st of g.studs) {
    const c = P(st.x, st.y), r = Math.max(st.d / 2 / sc, 0.6);
    E.push({ k: 'circle', c, r, layer: 'HIDDEN' });
    E.push({ k: 'line', a: { x: c.x - r, y: c.y - r }, b: { x: c.x + r, y: c.y + r }, layer: 'THIN' }, { k: 'line', a: { x: c.x - r, y: c.y + r }, b: { x: c.x + r, y: c.y - r }, layer: 'THIN' });
  }
  const pts = [...g.holes, ...g.studs];
  const ch = (v: number[]) => [...new Set(v.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
  const xs = ch([g.x0, ...pts.map((h) => h.x), g.x1]);
  const yTop = P(0, g.y1).y;
  for (let i = 1; i < xs.length; i++) dimH(xs[i - 1], xs[i], yTop + 4, String(Math.round(xs[i] - xs[i - 1])));
  if (xs.length > 2) dimH(g.x0, g.x1, yTop + 9, String(shownMm(Lp)));
  else dimH(g.x0, g.x1, yTop + 4, String(shownMm(Lp)));
  { const xb = g.face.flatMap(([a, b]) => [a, b]).filter((q) => Math.abs(q.y - g.y0) < 0.5).map((q) => q.x);
    if (xb.length && Math.max(...xb) - Math.min(...xb) > 5 && (Math.min(...xb) > g.x0 + 0.5 || Math.max(...xb) < g.x1 - 0.5)) dimH(Math.min(...xb), Math.max(...xb), P(0, g.y0).y - 4, String(Math.round(Math.max(...xb) - Math.min(...xb)))); }
  const ys = ch([g.y0, ...pts.map((h) => h.y), g.y1]);
  const xR = P(g.x1, 0).x;
  for (let i = 1; i < ys.length; i++) dimV(ys[i - 1], ys[i], xR + 4, String(Math.round(ys[i] - ys[i - 1])));
  if (ys.length > 2) dimV(g.y0, g.y1, xR + 9, String(shownMm(W)));
  else dimV(g.y0, g.y1, xR + 4, String(shownMm(W)));
  holeCallouts(E, g.holes.map((h) => ({ c: P(h.x, h.y), r: Math.max(h.d / 2 / sc, 0.6), d: h.d })), 2.5, { x0: box.x0 + 1, x1: box.x1 - 1, y0: box.y0 + 8, y1: box.y1 - 12 });
  // כותרת התא: בועת סימון + נתונים
  const bx = box.x1 - 7, by = box.y1 - 6;
  E.push({ k: 'circle', c: { x: bx, y: by }, r: 4.2, layer: 'MARK' });
  E.push({ k: 'text', p: { x: bx, y: by - 1.1 }, s: part.mark, h: part.mark.length > 3 ? 2.5 : 3, align: 'center', layer: 'MARK', bold: true });
  E.push({ k: 'text', p: { x: bx - 6, y: by + 0.4 }, s: `PL${Math.round(g.T)}×${shownMm(W)}×${shownMm(Lp)}   כמות ${qty}`, h: 2.8, align: 'right', layer: 'TEXT', bold: true });
  const gd = new Map<number, number>(); for (const h of g.holes) gd.set(h.d, (gd.get(h.d) ?? 0) + 1);
  E.push({ k: 'text', p: { x: bx - 6, y: by - 4.4 }, s: `${part.material} · ${part.weight.toFixed(2)} ק"ג/יח'${gd.size ? ` · חורים ${[...gd].map(([dd, q]) => `${q}×Ø${dd}`).join(', ')}` : ''}`, h: 2.5, align: 'right', layer: 'TEXT' });
  if (g.studs.length) E.push({ k: 'text', p: { x: (box.x0 + box.x1) / 2, y: box.y0 + 6.5 }, s: `${g.studs.length} מוטות עיגון Ø${g.studs[0].d} מרותכים מתחת לפלטה`, h: 2.5, align: 'center', layer: 'TEXT' });
  E.push({ k: 'text', p: { x: (box.x0 + box.x1) / 2, y: box.y0 + 2 }, s: `${part.desc}  ·  1:${sc}`, h: 2.5, align: 'center', layer: 'TEXT' });
}

/**
 * 1.69: הפניה מקובצת לחורים — "n × Ød" עם קו מוביל מחור אחד בכל קבוצת קוטר, למקום פנוי ליד הפלטה.
 * holes — מרכזים ורדיוסים במ"מ נייר.
 */
export function holeCallouts(E: Sheet['ents'], holes: { c: P; r: number; d: number }[], h: number, region: { x0: number; x1: number; y0: number; y1: number }) {
  const gd = new Map<number, { c: P; r: number }[]>();
  for (const x of holes) gd.set(x.d, [...(gd.get(x.d) ?? []), x]);
  for (const [dd, hs] of gd) {
    const lab = hs.length > 1 ? `${hs.length} × Ø${dd}` : `Ø${dd}`;
    const w = approxMeasure(lab, h) * 1.15 + 0.6; // מרווח ביטחון לרוחב (× ו-Ø רחבים מההערכה)
    // החור הקיצוני (ימני-עליון) — הקו יוצא החוצה מהפלטה
    const src = hs.reduce((a, b) => (b.c.x + b.c.y > a.c.x + a.c.y ? b : a));
    let best: { e: P; dx: number } | null = null;
    for (const dist of [6, 9, 13, 18]) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      if (best) break;
      const e = { x: src.c.x + dx * dist, y: src.c.y + dy * dist * 0.8 };
      const tx = dx > 0 ? e.x + 0.5 : e.x - 0.5 - w;
      const b: Box = { x: tx, r: tx + w, y: e.y + 0.1, t: e.y + 0.6 + h };
      if (b.x < region.x0 || b.r > region.x1 || b.y < region.y0 || b.t > region.y1) continue;
      if (boxIsFree(E, b, 0.9)) best = { e, dx };
    }
    if (!best) continue;
    const { e, dx } = best, ang = Math.atan2(e.y - src.c.y, e.x - src.c.x);
    E.push({ k: 'line', a: { x: src.c.x + Math.cos(ang) * src.r, y: src.c.y + Math.sin(ang) * src.r }, b: e, layer: 'DIM' });
    E.push({ k: 'line', a: e, b: { x: e.x + dx * (w + 1), y: e.y }, layer: 'DIM' });
    E.push({ k: 'text', p: { x: dx > 0 ? e.x + 0.5 : e.x - 0.5, y: e.y + 0.6 }, s: lab, h, align: dx > 0 ? 'left' : 'right', layer: 'DIM' });
  }
}
