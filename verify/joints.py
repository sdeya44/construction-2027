"""חמישה מחברים, בלי פונקציות התכן של KAYAN. מיקומי הברגים נמדדים מהמודל התלת-ממדי, לא מפרמטרי המחבר.
EN 1993-1-8:2005 טבלה 3.4, 3.10, 4.5.3, 5.2.2, 6.2, 6.3; EN 1993-1-3 טבלה 8.4; EN 1992-4 7.2.1.4. S275, ברגים 8.8, γM0=1, γM2=1.25, γc=1.5"""
import json, math, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'data', 'shed.json'), encoding='utf-8'))['joints']
PROF = dict(IPE550=(550, 210, 11.1, 17.2, 24, 13442), IPE450=(450, 190, 9.4, 14.6, 21, 9882))
fy, fu, fub, As, E = 275.0, 430.0, 800.0, {16: 157.0, 24: 353.0}, 210000.0
dm = {16: 23.2, 24: 35.0}  # קוטר ראש ממוצע, הקטן מבין מקורות
Ft = lambda d: .9 * fub * As[d] / 1.25
Fv = lambda d: .6 * fub * As[d] / 1.25
fw = fu / math.sqrt(3) / (.85 * 1.25)
avc = lambda p: p[5] - 2 * p[1] * p[3] + (p[2] + 2 * p[4]) * p[3]


def kayan(j, name):
    return next((r for r in D[j]['kayan'] if r['name'] == name), None)


def force(j, combo, i=0):
    return [f for f in D[j]['forces'] if f['combo'] == combo][i]


def tstub(l1, l2, t, m, e, ft, n=2):
    M1, M2, k = .25 * l1 * t * t * fy, .25 * l2 * t * t * fy, min(e, 1.25 * m)
    return min(4 * M1 / m, (2 * M2 + k * n * ft) / (m + k), n * ft)


def end_plate(ys, beam, col, tp, bp, g, d, af, aw, lever, stiff):
    """ys: מרחקי השורות הנמתחות ממרכז הלחיצה. מחזיר כוחות שורה, מומנט, וקשיחות"""
    h, b, tw, tf, r = beam[:5]
    e, m = (bp - g) / 2, (g - tw) / 2 - .8 * math.sqrt(2) * aw
    ft = min(Ft(d), .6 * math.pi * dm[d] * min(tp, col[3] if col else tp) * fu / 1.25)
    F = [0.0] * len(ys)
    if col:
        mc, ec = (g - col[2]) / 2 - .8 * col[4], (col[1] - g) / 2
        dw = col[0] - 2 * col[3] - 2 * col[4]
        w = lambda b_: 1 / math.sqrt(1 + 1.3 * (b_ * col[2] / avc(col))**2)

    def group(i, k):
        """קבוצה i..k: הקטן מבין אגף העמוד, גוף העמוד במתיחה, הפלטה וגוף הקורה"""
        n, span = k - i + 1, ys[i] - ys[k]
        caps = []
        if col:
            cp, nc = (2 * math.pi * mc, 4 * mc + 1.25 * ec) if n == 1 else (2 * math.pi * mc + 2 * span, 4 * mc + 1.25 * ec + span)
            l1 = min(cp, nc)
            caps += [tstub(l1, nc, col[3], mc, ec, ft, 2 * n), w(l1) * l1 * col[2] * fy]
        al = 4.45
        cp = 2 * math.pi * m + (2 * span if n > 1 else 0)
        nc = (al * m if i == 0 else 4 * m + 1.25 * e) + (span if n > 1 else 0)  # השורה הראשונה ליד האגף
        l1 = min(cp, nc)
        caps += [tstub(l1, nc, tp, m, e, ft, 2 * n), l1 * tw * fy]
        return min(caps)
    lim = [(b * tf * (h - tf) + tw * (h - 2 * tf)**2 / 4) * fy / (h - tf)]
    if col:
        lim.append(.9 * fy * avc(col) / math.sqrt(3))
    for k in range(len(ys)):
        F[k] = min([group(k, k)] + [group(i, k) - sum(F[i:k]) for i in range(k)] + [min(lim) - sum(F[:k])])
        F[k] = max(0, F[k])
    for k in range(len(ys)):
        if F[k] > 1.9 * Ft(d):  # 6.2.7.2(9)
            for q in range(k + 1, len(ys)):
                F[q] = min(F[q], F[k] * ys[q] / ys[k])
            break
    # קשיחות, 6.3
    H = {24: (15, 21.5, 4), 16: (10, 14.8, 3)}[d]
    Lb = tp + (col[3] if col else tp) + 2 * H[2] + (H[0] + H[1]) / 2
    ke = []
    for n, y in enumerate(ys):
        p = ([ys[n - 1] - y] if n else []) + ([y - ys[n + 1]] if n < len(ys) - 1 else [])
        end = lambda M_, E_, near: min(2 * math.pi * M_, (4.45 * M_ if near else 4 * M_ + 1.25 * E_), *([sum(p) / 2] if len(p) == 2 else [math.pi * M_ + p[0], (.5 * p[0] + 4.45 * M_ - 2 * M_ - .625 * E_) if near else 2 * M_ + .625 * E_ + .5 * p[0]] if p else []))
        k5 = .9 * end(m, e, n == 0) * tp**3 / m**3
        c = [1 / k5 if col else 2 / k5, Lb / 1.6 / As[d]]
        if col:
            l = end(mc, ec, False)
            c += [1 / (.9 * l * col[3]**3 / mc**3), dw / (.7 * l * col[2])]
        ke.append(1 / sum(c))
    z = sum(k * y * y for k, y in zip(ke, ys)) / sum(k * y for k, y in zip(ke, ys))
    s = z / sum(k * y for k, y in zip(ke, ys)) + (z / .38 / avc(col) if col else 0)
    return F, sum(f * y for f, y in zip(F, ys)) / 1e6, E * z * z / s / 1e9, z, min(lim) / 1e3


def rows_of(j, axis_at):
    """גבהי שורות הברגים לאורך כיוון, מהמודל"""
    p = sorted({round(axis_at(b['p']), 1) for b in D[j]['bolts']}, reverse=True)
    out = []
    for y in p:
        if not out or out[-1] - y > 5:
            out.append(y)
    return out


def knee(j='F2.RL0:a'):
    q = D[j]['params']
    beam, col = PROF['IPE450'], PROF['IPE550']
    ep = next(p for p in D[j]['plates'] if p['key'] == 'ep')
    ys = rows_of(j, lambda p: p[2])
    # הפלטה: בלי בליטה, 10 מ"מ מעל האגף העליון ומתחת לאגף הברך. מרכזי האגפים מקצות הפלטה
    zb = sum(ys) / len(ys)
    c = ep['contour']
    half = (max(p[0] for p in c) - min(p[0] for p in c)) / 2
    tfv = beam[3] / math.cos(math.atan(.1))
    lever = 2 * half - 2 * 10 - tfv
    low = zb - half + 10 + tfv / 2
    up = zb + half - 10 - tfv / 2
    hB = beam[0] + q['hH']
    bm = (hB, beam[1], beam[2], beam[3], beam[4])
    out = []
    for name, dist in (('מומנט: קבוצות שורות ברגים', [y - low for y in ys]), ('מומנט: קבוצות שורות ברגים, מומנט הפוך', [up - y for y in ys[::-1]])):
        k = kayan(j, name)
        f = force(j, k['combo'])
        ten = [y for y in dist if y > (hB - beam[3]) / 2]
        F, MR, S, z, cap = end_plate(ten, bm, col, q['t'], q['bp'], q['g'], q['d'], q['aF'], q['aW'], lever, q['stiff'])
        ca, sa = math.cos(math.atan(.1)), math.sin(math.atan(.1))
        N = max(0, f['N'] * ca - f['Vz'] * sa)  # הכוח הניצב לפלטה: הקורה משופעת 10% והפלטה אנכית
        # הזרוע מציר הקורה לאגף הלוחץ
        axis = (hB - beam[3]) - (beam[0] / math.cos(math.atan(.1)) - tfv) / 2 if 'הפוך' not in name else (beam[0] / math.cos(math.atan(.1)) - tfv) / 2
        Med = abs(f['My']) + N * axis / 1e3
        out.append(dict(name=name, combo=k['combo'], Ed=Med, Rd=MR, util=Med / MR, KAYAN=k['util'], KRd=k['Rd'], note=f'שורות {[round(y) for y in ten]} מ"מ, F={[round(x / 1e3) for x in F]} kN, מגבלת לחיצה {cap:.0f} kN'))
        out.append(dict(name=f'Sj,ini, {"הפוך" if "הפוך" in name else "רגיל"}, MNm/rad', combo='', Ed=None, Rd=S, util=None, KAYAN=None, KRd=D[j]['stiff']['sj'] / 1e3, note=f'z={z:.0f} מ"מ. KAYAN מציג את הקטן מבין שני הכיוונים'))
    k = kayan(j, 'ריתוך אגף הקורה, מומנט הפוך')
    f = force(j, k['combo'])
    b, h0, Lf = beam[1], beam[2] + 2 * beam[4], 2 * beam[1] - beam[2] - 2 * beam[4]
    lev = hB - beam[3]
    ax = (beam[0] / math.cos(math.atan(.1)) - tfv) / 2
    P = abs(f['N'] * math.cos(math.atan(.1)) - f['Vz'] * math.sin(math.atan(.1)))
    Ff = abs(f['My']) * 1e6 / lev + P * 1e3 * max(ax, lev - ax) / lev
    W = b * b / 6 + (b**3 - h0**3) / 6 / b
    s = math.hypot(Ff / Lf + abs(f['Mz']) * 1e6 / 2 / W, abs(f['Vy']) * 1e3 / 2 / Lf + abs(f['Mx']) * 1e6 / lev / Lf)
    out.append(dict(name=k['name'], combo=k['combo'], Ed=s, Rd=q['aF'] * fw, util=s / q['aF'] / fw, KAYAN=k['util'], KRd=k['Rd'], note='N/mm'))
    return out


def apex(j='F0.RL0:b~F0.RR0:b'):
    q, beam, ys = D[j]['params'], PROF['IPE450'], rows_of(j, lambda p: p[2])
    k = kayan(j, 'מומנט: קבוצות שורות ברגים')
    f, h = force(j, k['combo']), beam[0] / math.cos(math.atan(.1))
    top = ep_top(j, h)
    dist = [top - y for y in ys[::-1]]
    ten = [y for y in dist if y > (beam[0] - beam[3]) / 2]
    bm = beam[:5]
    # שורה מחוץ לאגף: T-stub של בליטה
    ext = [y for y in ten if y > beam[0] - beam[3] / 2]
    inn = [y for y in ten if y not in ext]
    lever = h - beam[3] / math.cos(math.atan(.1))
    m = ext[0] - lever - beam[3] / 2 - .8 * math.sqrt(2) * q['aF'] if ext else 0
    ex, e, bp, g = 39 + 0, (q['bp'] - q['g']) / 2, q['bp'], q['g']
    ex = 40
    l1 = min(2 * math.pi * m, math.pi * m + g, math.pi * m + 2 * e, 4 * m + 1.25 * ex, e + 2 * m + .625 * ex, bp / 2, g / 2 + 2 * m + .625 * ex)
    F0 = tstub(l1, min(4 * m + 1.25 * ex, e + 2 * m + .625 * ex, bp / 2, g / 2 + 2 * m + .625 * ex), q['t'], m, min(ex, e), Ft(q['d']))
    Fi, _, _, _, _ = end_plate(inn, bm, None, q['t'], bp, g, q['d'], q['aF'], q['aW'], lever, True)
    cap = (beam[1] * beam[3] * (beam[0] - beam[3]) + beam[2] * (beam[0] - 2 * beam[3])**2 / 4 + .8584 * beam[4]**2 * (beam[0] - 2 * beam[3] - .4468 * beam[4])) * fy / (beam[0] - beam[3])
    F, tot = [], 0
    for x in [F0] + Fi:
        F.append(max(0, min(x, cap - tot)))
        tot += F[-1]
    if F[0] > 1.9 * Ft(q['d']):
        F = [F[0]] + [min(x, F[0] * y / ext[0]) for x, y in zip(F[1:], inn)]
    MR = sum(a * b for a, b in zip(F, ext + inn)) / 1e6
    Med = abs(f['My']) + max(0, f['N']) * lever / 2 / 1e3
    return [dict(name=k['name'], combo=k['combo'], Ed=Med, Rd=MR, util=Med / MR, KAYAN=k['util'], KRd=k['Rd'], note=f'שורות {[round(y) for y in ext + inn]} מ"מ, F={[round(x / 1e3) for x in F]} kN')]


def ep_top(j, h):
    """מרכז האגף העליון, מקצה הפלטה: הפלטה עולה 10 מ"מ מעל הקורה"""
    p = next(x for x in D[j]['plates'] if x['key'] == 'pa')['contour']
    ys = rows_of(j, lambda q: q[2])
    y1, y0 = max(c[0] for c in p), min(c[0] for c in p)
    z0 = D[j]['member']['b'][2]
    return z0 + h / 2 - PROF['IPE450'][3] / math.cos(math.atan(.1)) / 2


def base(j='F0.C0:a'):
    q, out = D[j]['params'], []
    n, d = len(D[j]['bolts']), q['d']
    k = kayan(j, 'מתיחת פלדת העוגן')
    T = force(j, k['combo'])['N']
    out.append(dict(name=k['name'], combo=k['combo'], Ed=T / n, Rd=.85 * Ft(d) / 1e3, util=T / n / (.85 * Ft(d) / 1e3), KAYAN=k['util'], KRd=k['Rd'], note=f'{n} עוגנים'))
    k = kayan(j, 'גזירת עוגנים')
    f = force(j, k['combo'])
    pts = np.array([b['p'][:2] for b in D[j]['bolts']])
    c = pts - pts.mean(0)
    # גזירה עם פיתול, חלוקה אלסטית. Fvb: 6.2.2(7), αb = 0.44 − 0.0003·fyb
    V = np.array([math.hypot(f['Vy'] / n + s * f['Mx'] * 1e3 * x[1] / (c**2).sum(), f['Vz'] / n + s * f['Mx'] * 1e3 * x[0] / (c**2).sum()) for x in c for s in (1, -1)]).max()
    Rv = min(Fv(d), (.44 - .0003 * 640) * fub * As[d] / 1.25) / 1e3
    out.append(dict(name=k['name'], combo=k['combo'], Ed=V, Rd=Rv, util=V / Rv, KAYAN=k['util'], KRd=k['Rd'], note='גזירה ופיתול'))
    k = kayan(j, 'בטון: עקירת חרוט')
    hef = q['emb'] - q['t']
    s = c.max(0) - c.min(0)
    A = (s[0] + 3 * hef) * (s[1] + 3 * hef) / (9 * hef**2)
    N0 = 8.9 * math.sqrt(25) * hef**1.5  # k1=8.9: עוגן יצוק עם ראש, בטון סדוק. לעוגן קדוח הערך הוא 7.7
    Rd = N0 * A / 1.5 / 1e3
    out.append(dict(name=k['name'], combo=k['combo'], Ed=T if k['combo'] == 'U34' else force(j, k['combo'])['N'], Rd=Rd, util=force(j, k['combo'])['N'] / Rd, KAYAN=k['util'], KRd=k['Rd'], note=f'hef={hef}, Ac/Ac0={A:.2f}. **בלי מידות יסוד: תסבולת של בטון רחב בלבד, ולא מסקנה**'))
    return out


def cleat(j='PL0.0.0@F0.RL0'):
    q, out = D[j]['params'], []
    n, d = len(D[j]['bolts']), q['d']
    k = kayan(j, 'לחץ דופן בגוף הפטה הדק')
    f = force(j, k['combo'])
    R = math.hypot(f['N'], f['Vz']) / n
    Fb = 2.5 * min(1, q['e'] / 3 / d) * 1.0 * fu * d * 2.5 / 1.25 / 1e3
    out.append(dict(name=k['name'], combo=k['combo'], Ed=R, Rd=Fb, util=R / Fb, KAYAN=k['util'], KRd=k['Rd'], note=f'{n} ברגים. fu=430 הונח, תעודת הפטה תקבע'))
    k = kayan(j, 'ריתוך התושבת לנושא')
    f = force(j, k['combo'])
    c = next(p for p in D[j]['plates'] if p['key'] == 'c')['contour']
    L = max(p[0] for p in c) - min(p[0] for p in c)
    # שני ריתוכים לאורך התושבת, בזרוע של עובי הפלטה. גובה הכוח: הבורג העליון, מעל קצה הפלטה התחתון
    y = max(p[1] for p in c) - max(q['e'], 25)
    Rz, H, A = abs(f['Vz']) * 1e3, abs(f['Vy']) * 1e3, abs(f['N']) * 1e3
    v = math.hypot(Rz / 2 / L + H * y / q['t'] / L + 3 * A * y / L**2, math.hypot(H, A) / 2 / L)
    out.append(dict(name=k['name'], combo=k['combo'], Ed=v, Rd=q['a'] * fw, util=v / q['a'] / fw, KAYAN=k['util'], KRd=k['Rd'], note=f'N/mm. L={L:.0f}, גובה {y:.0f} מ"מ'))
    return out


def brace(j='BW0.0.0.1:a'):
    q, out = D[j]['params'], []
    n, d, d0, t, tg = len(D[j]['bolts']), q['d'], 18, 7.0, q['t']
    k = kayan(j, 'ברגים: גזירה ולחץ דופן')
    N = force(j, k['combo'])['N']
    p = np.array([b['p'] for b in D[j]['bolts']])
    pitch = np.linalg.norm(p[0] - p[1])
    a, b = np.array(D[j]['member']['a']), np.array(D[j]['member']['b'])
    # המרחק מקו הברגים לשפת הרגל, נמדד מהמודל: סטיית הבורג מציר הזוויתן במישור הקיר (y, z)
    u = (b - a)[1:] / np.linalg.norm((b - a)[1:])
    w = (p[0] - a)[1:]
    e2 = 35 - abs(w[0] * u[1] - w[1] * u[0])
    ab = min(q['e'] / 3 / d0, pitch / 3 / d0 - .25, 1)
    k1 = min(2.8 * e2 / d0 - 1.7, 2.5)
    Rb = min(Fv(d), k1 * ab * fu * d * t / 1.25, 2.5 * ab * fu * d * tg / 1.25) / 1e3
    out.append(dict(name=k['name'], combo=k['combo'], Ed=N / n, Rd=Rb, util=N / n / Rb, KAYAN=k['util'], KRd=k['Rd'], note=f'p1={pitch:.0f}, e1={q["e"]}, k1={k1:.2f}, αb={ab:.3f}'))
    k = kayan(j, 'קריעת גוש בזוויתן')
    R = (.5 * fu * (e2 - d0 / 2) * t / 1.25 + fy * (q['e'] + pitch - 1.5 * d0) * t / math.sqrt(3)) / 1e3
    out.append(dict(name=k['name'], combo=k['combo'], Ed=N, Rd=R, util=N / R, KAYAN=k['util'], KRd=k['Rd'], note='3.10.2(3), עומס אקסצנטרי'))
    k = kayan(j, 'זוויתן מחובר ברגל אחת, חתך נטו')
    b2 = .4 + .3 * min(1, max(0, (pitch - 2.5 * d0) / 2.5 / d0))
    R = b2 * (931 - d0 * t) * fu / 1.25 / 1e3
    out.append(dict(name=k['name'], combo=k['combo'], Ed=N, Rd=R, util=N / R, KAYAN=k['util'], KRd=k['Rd'], note=f'β2={b2:.3f}'))
    return out


if __name__ == '__main__':
    out = {}
    for n, f in (('ברך', knee), ('רכס', apex), ('בסיס', base), ('תושבת פטה', cleat), ('אלכסון', brace)):
        out[n] = [{k: (round(float(v), 4) if isinstance(v, (float, np.floating)) else v) for k, v in r.items()} for r in f()]
        for r in out[n]:
            print(n, '|', r['name'], r['combo'], '| Ed', r['Ed'], 'Rd', r['Rd'], '| ניצול', r['util'], 'KAYAN', r['KAYAN'], 'Rd', round(r['KRd'], 3), '|', r['note'])
    json.dump(out, open(os.path.join(HERE, 'data', 'joints.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
