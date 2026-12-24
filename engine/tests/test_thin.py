"""חתך אפקטיבי של C ו-Z: חישוב נפרד בסיבים דקים, עם מקדמי EN 1993-1-5 של eurocodepy, מול תוצאות התוכנה (thin.json).

בודק את ההרכב ואת החשבון. הנוסחאות של 5.5.3.2 נכתבו כאן שוב מאותו סעיף, ולכן הטעות היחידה שלא תתגלה היא קריאה שגויה שלו.
לזה משמשות הדוגמאות המפורסמות ב-tests/thin.test.ts.
"""
import json
import math
import os
import unittest
import numpy as np
from eurocodepy.ec3 import classification as cl

HERE = os.path.dirname(os.path.abspath(__file__))
E, NU, N = 210000.0, .3, 4000


def rho_i(b, t, fy, psi, chi=1.0):
    return cl.reduction_factor_internal(cl.plate_slenderness(b / t, cl.epsilon(fy), cl.k_sigma_internal(max(psi, -3))) * math.sqrt(chi), max(psi, -3))


def lip(g, fy, psi, bc, near, kf):
    """מצומת השפה: רוחב אפקטיבי ליד השפה, אורך השפה ו-χd"""
    t, r = g['t'], g['cp'] / g['bp']
    k = .5 if r <= .35 else .5 + .83 * ((r - .35) ** 2) ** (1 / 3)
    chi = 1.0
    for _ in range(200):
        b2 = near * bc * rho_i(g['bp'], t, fy, psi, chi)
        c = g['cp'] * cl.reduction_factor_outstand(cl.plate_slenderness(g['cp'] / t, cl.epsilon(fy), k) * math.sqrt(chi))
        A = (b2 + c) * t
        y = c * c / 2 / (b2 + c)
        i = t * (c**3 / 12 + c * (c / 2 - y) ** 2 + b2 * y * y) + b2 * t**3 / 12
        b1 = g['bp'] - b2 * b2 / 2 / (b2 + c)
        K = E * t**3 / 4 / (1 - NU**2) / (b1**2 * g['hp'] + b1**3 + .5 * b1 * b1 * g['hp'] * kf)
        lam = math.sqrt(fy / (2 * math.sqrt(K * E * i) / A))
        new = 1 if lam <= .65 else 1.47 - .723 * lam if lam < 1.38 else .66 / lam
        if abs(new - chi) < 1e-9:
            break
        chi = new
    return b2, c, chi


def fibres(g):
    """נקודות על קו האמצע: גוף, שני אגפים ושתי שפתיים. s: מרחק מהגוף באגף, ומהאגף בשפה"""
    h, b, c, s2 = g['hp'] / 2, g['bp'], g['cp'], 1 if g['kind'] == 'C' else -1
    m = (np.arange(N) + .5) / N
    P = dict(web=(0 * m, h - m * 2 * h, m * 2 * h, 2 * h / N))
    for i, (d, v) in enumerate([(1, h), (s2, -h)]):
        P[f'f{i}'] = (d * m * b, 0 * m + v, m * b, b / N)
        P[f'l{i}'] = (0 * m + d * b, v - np.sign(v) * m * c, m * c, c / N)
    return P


def solve(g, fy, mode):
    P, t = fibres(g), g['t']
    w = {k: np.full(N, p[3] * t) for k, p in P.items()}

    def tot():
        u, v, a = (np.concatenate([x[k] for k in P]) for x in ({k: P[k][0] for k in P}, {k: P[k][1] for k in P}, w))
        A = a.sum()
        uc, vc = (u @ a) / A, (v @ a) / A
        return dict(A=A, u=uc, v=vc, Iy=(a @ (v - vc) ** 2), Iz=(a @ (u - uc) ** 2), Iyz=a @ ((u - uc) * (v - vc)))

    def band(k, keep, f=1.0):
        w[k] = np.where(keep, P[k][3] * t * f, 0.0)

    chi, b, h, c = 1.0, g['bp'], g['hp'], g['cp']
    if mode in ('N', 'My'):
        kf = 1 if mode == 'N' else 0
        b2, ce, chi = lip(g, fy, 1.0, b, .5, kf)
        e1 = rho_i(b, t, fy, 1.0) * b / 2
        for i in range(2 if mode == 'N' else 1):
            s = P[f'f{i}'][2]
            w[f'f{i}'] = P[f'f{i}'][3] * t * ((s < e1) + chi * (s > b - b2))
            band(f'l{i}', P[f'l{i}'][2] < ce, chi)
        s = P['web'][2]
        if mode == 'N':
            e = rho_i(h, t, fy, 1.0) * h / 2
            band('web', (s < e) | (s > h - e))
        else:
            z = h / 2 - tot()['v']
            psi = -(h - z) / z
            e = rho_i(h, t, fy, psi) * min(z, h)
            band('web', (s < .4 * e) | (s > z - .6 * e))
    T = tot()
    d = .43 * 4 * g['r'] / (h + 2 * b + 2 * c)
    return dict(A=T['A'] * (1 - d), u=T['u'], v=T['v'], X=chi, **{k: T[k] * (1 - 2 * d) for k in ('Iy', 'Iz', 'Iyz')})


class ThinSections(unittest.TestCase):
    def test_effective(self):
        with open(os.path.join(HERE, 'thin.json'), encoding='utf-8') as f:
            rows = json.load(f)
        self.assertGreaterEqual(len(rows), 12)
        for r in rows:
            for mode in ('gross', 'N', 'My'):
                a, b = solve(r['g'], r['fy'], mode), r[mode]
                for k in ('A', 'Iy', 'Iz', 'X'):
                    self.assertLess(abs(a[k] / b[k] - 1), .004, (r['x'], r['fy'], mode, k, a[k], b[k]))
                for k in ('u', 'v'):
                    self.assertLess(abs(a[k] - b[k]), .15, (r['x'], r['fy'], mode, k, a[k], b[k]))
                self.assertLess(abs(a['Iyz'] - b['Iyz']), .006 * b['Iy'], (r['x'], mode))


def strip(n, R, load, clamp=False):
    """קורה באורך 1 עם EI=1 על קפיצים K=R·π⁴, הפרשים סופיים. load None: ערך עצמי ללחיצה N(x). אחרת מומנטים מעומס אחיד 1"""
    h, x = 1 / n, np.arange(1, n) / n
    D = (np.diag(-2 * np.ones(n - 1)) + np.diag(np.ones(n - 2), 1) + np.diag(np.ones(n - 2), -1)) / h**2
    B = D @ D
    if clamp:  # נקודת הרפאים בצד הרתום: w(-h)=w(h) במקום -w(h)
        B[0, 0] += 2 / h**4
    B += R * math.pi**4 * np.eye(n - 1)
    if load is None:
        w = np.linalg.solve(B, np.ones(n - 1))
        return -(D @ w), 2 * w[0] / h**2
    g = np.diff(np.eye(n + 1)[:, 1:-1], axis=0) / h
    G = g.T @ (load((np.arange(n) + .5) / n)[:, None] * g)
    return 1 / math.sqrt(1 / np.linalg.eigvals(np.linalg.solve(B, G)).real.max() / math.pi**2)


class FreeFlange(unittest.TestCase):
    """הטבלאות של 10.1.4 הן התאמה לפתרון הזה. לכן הוא מגלה מקדם שנקרא לא נכון"""
    def setUp(self):
        with open(os.path.join(HERE, 'thin-free.json'), encoding='utf-8') as f:
            self.d = json.load(f)

    def test_length(self):
        for r in self.d['R']:
            self.assertLess(abs(strip(300, r['R'], lambda x: 0 * x + 1) / r['uniform'] - 1), .005, r)
            self.assertLess(abs(strip(300, r['R'], lambda x: 4 * x * (1 - x)) / r['simple'] - 1), .06, r)

    def test_moment(self):
        for r in self.d['R']:
            if r['R'] > 40:
                continue
            m, _ = strip(400, r['R'], None)
            _, s = strip(400, r['R'], None, True)
            self.assertLess(abs(m[199] * 8 - r['k']), .02, r)
            self.assertLess(abs(max(abs(s) * 8, m[199] * 8) - r['ks']), .03, r)

    def test_scia(self):
        # Benchmark 43: Mfz=0.222 kNm עם R=10.179, kh=0.408375, q=7.5022, L=3 m
        self.assertAlmostEqual(strip(800, 10.179, None)[0][399] * .408375 * 7.5022 * 9, .222, 3)

    def test_lateral(self):
        # כוח האגף התחתון של Z שמתכופף בציר הגוף: שיפוע המומנט הצידי של חצי החתך, בסיבים. ב-C: העומס בגוף סביב מרכז הגזירה
        for r in self.d['kh']:
            P, g = fibres(r['g']), r['g']
            u, v = (np.concatenate([p[k] for p in P.values()]) for k in (0, 1))
            a = np.repeat([p[3] for p in P.values()], N) * g['t']
            u = u - (u @ a) / a.sum()
            if g['kind'] == 'Z':
                k = abs((u * v)[v < 0] @ a[v < 0]) / (a @ v**2)
                self.assertLess(abs(k - r['k0']), .005 * k, r['x'])
            else:
                b, h, c = g['bp'], g['hp'], g['cp']
                e = b * b * h * h * g['t'] / 4 / (a @ v**2) * (1 + 2 * c / b - 8 * c**3 / 3 / b / h**2)
                self.assertLess(abs(e / (h + g['t']) / r['k0'] - 1), .005, r['x'])


if __name__ == '__main__':
    unittest.main()
