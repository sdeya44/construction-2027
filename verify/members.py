"""ארבע בדיקות אלמנטים, בלי פונקציות התכן של KAYAN. EN 1993-1-1:2005 6.2, 6.3.1, 6.3.2.2, 6.3.3 ונספח B; EN 1993-1-3:2006 5.5, 6.1.4, 6.2.
תכונות החתך מהמידות. מומנט הקריסה Mcr מפתרון ערכים עצמיים של הקורה עם דיאגרמת המומנט בפועל, ולא ממקדם C1."""
import json, math, os
import numpy as np
from scipy.linalg import eigh

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'data', 'shed.json'), encoding='utf-8'))
E, G, fy = 210000.0, 81000.0, 275.0
PROF = dict(IPE550=(550, 210, 11.1, 17.2, 24), IPE500=(500, 200, 10.2, 16, 21), IPE450=(450, 190, 9.4, 14.6, 21), HEA200=(190, 200, 6.5, 10, 18))


def section(n):
    h, b, tw, tf, r = PROF[n]
    hw, a, y = h - 2 * tf, (1 - math.pi / 4) * r * r, .2234 * r
    A = 2 * b * tf + hw * tw + 4 * a
    Iy = (b * h**3 - (b - tw) * hw**3) / 12 + 4 * a * (hw / 2 - y)**2
    Iz = 2 * tf * b**3 / 12 + hw * tw**3 / 12 + 4 * a * (tw / 2 + y)**2
    Wply = b * tf * (h - tf) + tw * hw**2 / 4 + 4 * a * (hw / 2 - y)
    Wplz = tf * b * b / 2 + hw * tw**2 / 4 + 4 * a * (tw / 2 + y)
    dd = ((tf + r)**2 + (r + tw / 4) * tw) / (2 * r + tf)  # עיגול השורש, נוסחת El Darwish-Johnston
    al = -.042 + .2204 * tw / tf + .1355 * r / tf - .0865 * tw * r / tf**2 - .0725 * (tw / tf)**2
    It = 2 / 3 * b * tf**3 * (1 - .63 * tf / b) + hw * tw**3 / 3 + 2 * al * dd**4
    return dict(h=h, b=b, tw=tw, tf=tf, r=r, A=A, Iy=Iy, Iz=Iz, Wply=Wply, Wplz=Wplz, It=It, Iw=Iz * (h - tf)**2 / 4)


def mcr(s, L, x, M, n=24):
    """קריסה צידית-פיתולית: שדה v ו-φ בפולינומים קוביים, קצוות מזלג. M(x) הוא הדיאגרמה בפועל. מחזיר את Mcr של המומנט המרבי"""
    H = lambda t, l: np.array([1 - 3 * t**2 + 2 * t**3, l * (t - 2 * t**2 + t**3), 3 * t**2 - 2 * t**3, l * (t**3 - t**2)])
    H1 = lambda t, l: np.array([-6 * t + 6 * t**2, l * (1 - 4 * t + 3 * t**2), 6 * t - 6 * t**2, l * (3 * t**2 - 2 * t)]) / l
    H2 = lambda t, l: np.array([-6 + 12 * t, l * (-4 + 6 * t), 6 - 12 * t, l * (6 * t - 2)]) / l**2
    l, N = L / n, 4 * (n + 1)
    K, Q = np.zeros((N, N)), np.zeros((N, N))
    top = max(abs(m) for m in M)
    for e in range(n):
        dv, dp = [4 * e, 4 * e + 1, 4 * e + 4, 4 * e + 5], [4 * e + 2, 4 * e + 3, 4 * e + 6, 4 * e + 7]
        for t, w in ((.5 - .5 * z, .5 * c) for z, c in zip(*np.polynomial.legendre.leggauss(4))):
            a, b, c = H(t, l), H1(t, l), H2(t, l)
            K[np.ix_(dv, dv)] += E * s['Iz'] * np.outer(c, c) * w * l
            K[np.ix_(dp, dp)] += (E * s['Iw'] * np.outer(c, c) + G * s['It'] * np.outer(b, b)) * w * l
            m = np.interp((e + t) * l, x, M) / top
            g = np.outer(c, a) * w * l * m
            Q[np.ix_(dv, dp)] += g
            Q[np.ix_(dp, dv)] += g.T
    free = [i for i in range(N) if i not in (0, 2, N - 4, N - 2)]
    w = eigh(Q[np.ix_(free, free)], K[np.ix_(free, free)], eigvals_only=True)
    return 1 / max(abs(w))


def chi(lam, a, plateau=.2):
    p = .5 * (1 + a * (lam - plateau) + lam**2)
    return 1.0 if lam <= plateau else min(1, 1 / (p + math.sqrt(p * p - lam * lam)))


def series(name, combo):
    f = D['members'][name]['forces']
    a = np.array(f['f'][combo]).reshape(-1, 6)
    return np.array(f['x']), a[:, 0] * 1e3, a[:, 4] * 1e6, a[:, 5] * 1e6


def member(name, combo, Ly, Lz, seg, curve_y, curve_z, chain=None):
    """seg: הקטע בין תמיכות צידיות, מ"מ מתחילת הרכיב. חישוב מלא של 6.61 ו-6.62, Cm=1"""
    s = section(D['members'][name]['profile'])
    x, N, My, Mz = chain or series(name, combo)
    ins = (x >= seg[0] - 1) & (x <= seg[1] + 1)
    NEd, M, Z = max(0, -N.min()), np.abs(My[ins]).max(), np.abs(Mz[ins]).max()
    imp = dict(a=.21, b=.34, c=.49)
    ly, lz = (math.sqrt(s['A'] * fy / (math.pi**2 * E * s[i] / l**2)) for i, l in (('Iy', Ly), ('Iz', Lz)))
    Xy, Xz = chi(ly, imp[curve_y]), chi(lz, imp[curve_z])
    Mc = mcr(s, seg[1] - seg[0], x[ins] - seg[0], My[ins])
    lLT = math.sqrt(s['Wply'] * fy / Mc)
    XLT = chi(lLT, .21 if s['h'] / s['b'] <= 2 else .34)
    ny, nz = NEd / (Xy * s['A'] * fy), NEd / (Xz * s['A'] * fy)
    kyy = 1 + min(max(ly - .2, 0), .8) * ny
    kzz = 1 + min(max(2 * lz - .6, 0), 1.4) * nz
    kzy = max(1 - .1 * lz * nz / .75, 1 - .1 * nz / .75) if lz >= .4 else min(.6 + lz, 1 - .1 * lz * nz / .75)
    m, z = M / (XLT * s['Wply'] * fy), Z / (s['Wplz'] * fy)
    return dict(name=name, combo=combo, N=NEd / 1e3, My=M / 1e6, Mz=Z / 1e6, Ly=Ly, Lz=Lz, A=s['A'], Wply=s['Wply'], Xy=Xy, Xz=Xz, Mcr=Mc / 1e6, lLT=lLT, XLT=XLT, kyy=kyy, kzz=kzz, kzy=kzy, e61=ny + kyy * m + .6 * kzz * z, e62=nz + kzy * m + kzz * z, LT=m)


def purlin(name, combo, L):
    """Z260x67x24x2.5, EN 1993-1-3: חתך אפקטיבי עם מקשח קצה (5.5.3.2) ורוחב אפקטיבי של הגוף, וקריסה בציר החזק. עובי הליבה 2.5 בלי הפחתת ציפוי"""
    h, b, c, t = 260., 67., 24., 2.5
    hp, bp, cp, eps, nu = h - t, b - t, c - t / 2, math.sqrt(235 / fy), .3
    rho = lambda lam, psi: 1.0 if lam <= .5 + math.sqrt(.085 - .055 * psi) else min(1, (lam - .055 * (3 + psi)) / lam**2)
    ks = .5 if cp / bp <= .35 else .5 + .83 * ((cp / bp - .35)**2) ** (1 / 3)
    ce = cp * (1.0 if cp / t / (28.4 * eps * math.sqrt(ks)) <= .748 else (lambda l: (l - .188) / l**2)(cp / t / (28.4 * eps * math.sqrt(ks))))
    lp = bp / t / (28.4 * eps * 2)
    be = rho(lp, 1) * bp
    xd = 1.0
    for _ in range(50):  # עיוות: המקשח על מצע אלסטי
        b2 = be / 2
        As = t * (b2 + ce)
        y = ce * t * ce / 2 / As
        Is = b2 * t**3 / 12 + t * ce**3 / 12 + ce * t * (ce / 2 - y)**2 + b2 * t * y**2
        b1 = bp - b2 * t * b2 / 2 / As
        K = E * t**3 / (4 * (1 - nu**2)) / (b1**2 * hp + b1**3)
        scr = 2 * math.sqrt(K * E * Is) / As
        ld = math.sqrt(fy / scr)
        new = 1.0 if ld <= .65 else 1.47 - .723 * ld if ld < 1.38 else .66 / ld
        lr = lp * math.sqrt(new)
        be2 = rho(lr, 1) * bp
        if abs(new - xd) < 1e-6 and abs(be2 - be) < 1e-6:
            break
        xd, be = new, be2
    be1 = rho(lp, 1) * bp / 2  # ליד הגוף, בלי ההפחתה
    # גוף: רוחב אפקטיבי לפי מפל המאמצים, בסבבים
    parts = lambda yc, bw: [(be1 * t, 0.0, 0), (be / 2 * t * xd, 0.0, 0), (ce * t * xd, ce / 2, ce)] + bw + [(bp * t, hp, 0), (cp * t, hp - cp / 2, cp)]
    web = [(hp * t, hp / 2, hp)]
    for _ in range(60):
        P = parts(0, web)
        A = sum(a for a, _, _ in P)
        yc = sum(a * y for a, y, _ in P) / A
        psi = -(hp - yc) / yc
        ksig = 7.81 - 6.29 * psi + 9.78 * psi**2 if psi > -1 else 5.98 * (1 - psi)**2
        r = rho(hp / t / (28.4 * eps * math.sqrt(ksig)), psi)
        hef = r * yc
        a1, a2 = .4 * hef, .6 * hef
        web = [(a1 * t, a1 / 2, a1), ((a2 + hp - yc) * t, yc - a2 + (a2 + hp - yc) / 2, a2 + hp - yc)] if r < 1 else [(hp * t, hp / 2, hp)]
    P = parts(0, web)
    A, yc = sum(a for a, _, _ in P), sum(a * y for a, y, _ in P) / sum(a for a, _, _ in P)
    I = sum(a * (y - yc)**2 + (a * d * d / 12 if d else 0) for a, y, d in P)
    Weff = I / max(yc, hp - yc)
    f = D['members'][name]['forces']
    q = np.array(f['f'][combo]).reshape(-1, 6)
    x = np.array(f['x'])
    M, i = 0, 0
    for i in range(0, len(x) - 2, 3):  # פרבולה דרך שלוש תחנות בכל רכיב
        c2, c1, c0 = np.polyfit(x[i:i + 3] - x[i], q[i:i + 3, 4], 2) if x[i + 2] - x[i] > 1 else (0, 0, q[i, 4])
        t0 = -c1 / 2 / c2 if c2 else 0
        M = max(M, *np.abs(q[i:i + 3, 4]), abs(c2 * t0**2 + c1 * t0 + c0) if 0 < t0 < x[i + 2] - x[i] else 0)
    N = max(0, -q[:, 0].min())
    AN = 2 * (be1 + (be / 2 + ce) * xd) * t + rho(hp / t / (28.4 * eps * 2), 1) * hp * t  # לחיצה טהורה
    Iy = t * hp**3 / 12 + 2 * (bp * t * (hp / 2)**2 + cp * t * (hp / 2 - cp / 2)**2)
    Xy = chi(math.sqrt(AN * fy / (math.pi**2 * E * Iy / L**2)), .34)
    MRd = Weff * fy / 1e6
    return dict(name=name, combo=combo, N=N, My=M, Weff=Weff, xd=xd, MRd=MRd, AeffN=AN, Xy=Xy, NbRd=Xy * AN * fy / 1e3, cross=M / MRd + N / (AN * fy / 1e3), e625=(N / (Xy * AN * fy / 1e3))**.8 + (M / MRd)**.8)


def run():
    K = {n: {r['name']: r for r in D['members'][n]['kayan']} for n in D['members']}
    out = []
    c = D['members']['F2.C0']['L']
    a = member('F2.C0', 'U33', c['y'], c['z'], (0, c['lt']), 'a', 'b')
    out.append((a, K['F2.C0']['קריסה בציר החזק עם כפיפה']['util'], K['F2.C0']['קריסה בציר החלש עם כפיפה']['util'], K['F2.C0']['קריסה צידית-פיתולית']['util']))
    # קורת גג: קטע הברך עד מוט התמיכה הראשון. L הוא של KAYAN, עם הארכה בגלל קשיחות המוט; כאן הקטע בפועל
    c = D['members']['F2.RL0']['L']
    a = member('F2.RL0', 'U33', c['y'], c['z'], (0, c['lt']), 'a', 'b')
    out.append((a, K['F2.RL0']['קריסה בציר החזק עם כפיפה']['util'], K['F2.RL0']['קריסה בציר החלש עם כפיפה']['util'], K['F2.RL0']['קריסה צידית-פיתולית']['util']))
    c = D['members']['G1.C1']['L']
    a = member('G1.C1', 'U31', c['y'], c['z'], (0, c['lt']), 'b', 'c')
    out.append((a, K['G1.C1']['קריסה בציר החזק עם כפיפה']['util'], K['G1.C1']['קריסה בציר החלש עם כפיפה']['util'], K['G1.C1']['קריסה צידית-פיתולית']['util']))
    p = purlin('PL0.0.0', 'U2', 6000.)
    return out, p, K['PL0.0.0']


if __name__ == '__main__':
    S = {n: section(n) for n in PROF}
    for n, s in S.items():
        print(n, {k: float(round(v)) for k, v in s.items() if k in ('A', 'Iy', 'Iz', 'It', 'Wply', 'Wplz')})
    A, p, k = run()
    for a, e61, e62, lt in A:
        print({q: (round(float(v), 4) if not isinstance(v, str) else v) for q, v in a.items()})
        print('   6.61: עצמאי %.4f KAYAN %.4f | 6.62: %.4f %.4f | LT: %.4f %.4f' % (a['e61'], e61, a['e62'], e62, a['LT'], lt))
    print({q: (round(float(v), 4) if not isinstance(v, str) else v) for q, v in p.items()})
    for n, r in k.items():
        print('   ', n, round(r['util'], 4), r['combo'], r['detail'])
    json.dump(dict(members=[dict({k: (float(v) if not isinstance(v, str) else v) for k, v in a.items()}, K61=e61, K62=e62, KLT=lt) for a, e61, e62, lt in A], purlin={k: (float(v) if not isinstance(v, str) else v) for k, v in p.items()}, Kpurlin={n: r['util'] for n, r in k.items()}), open(os.path.join(HERE, 'data', 'members.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
