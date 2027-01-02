"""python -m unittest discover -s engine/tests"""
import copy
import json
import math
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request
from unittest import mock
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
import adapters as A  # noqa: E402
import loads as LD  # noqa: E402
import openwind as OW  # noqa: E402
import solve  # noqa: E402

E = A.E
SEC = {'B': dict(A=5381, Iy=8356e4, Iz=603.8e4, It=20.12e4), 'C': dict(A=7808, Iy=5696e4, Iz=2003e4, It=59.28e4)}
X, Z = [1, 0, 0], [0, 0, 1]
ENGINES = {'OpenSees': A.opensees, 'PyNite': A.pynite}


def model(nodes, els, sup):
    return dict(nodes=nodes, sections=SEC, links=[], supports=[dict(node=k, joint=k, fix=f) for k, f in sup],
                elements=[dict(id=i, member=i, profile=p, i=a, j=b, web=w, relI=ri, relJ=rj, kind=k) for i, p, a, b, w, ri, rj, k in els])


def shed():
    with open(os.path.join(HERE, 'shed.json'), encoding='utf-8') as f:
        return json.load(f)


class Closed(unittest.TestCase):
    """שני המנועים מול פתרונות סגורים"""

    def near(self, exact, tol, f):
        for n, e in ENGINES.items():
            with self.subTest(n):
                v = f(e)
                self.assertLess(abs(v / exact - 1), tol, f'{n}: {v} מול {exact}')

    def beam(self, web):
        M = model({'a': [0, 0, 0], 'm': [3000, 0, 0], 'b': [6000, 0, 0]}, [('1', 'B', 'a', 'm', web, '', '', 'frame'), ('2', 'B', 'm', 'b', web, '', '', 'frame')], [('a', [1, 1, 1, 1, 0, 0]), ('b', [0, 1, 1, 0, 0, 0])])
        W = {k: np.array([0, 0, -10.]) for k in '12'}
        return lambda e, s=False: e(M, W, {}, s, None)

    def test_beam(self):
        r = self.beam(Z)
        self.near(45, 1e-3, lambda e: abs(r(e)['f']['1'][10]) / 1e6)
        self.near(5 * 10 * 6000**4 / (384 * E * 8356e4), 1e-3, lambda e: -r(e)['d']['m'][2])

    def test_rotated(self):
        r = self.beam([0, .5, math.cos(math.pi / 6)])
        self.near(45 * math.cos(math.pi / 6), 1e-3, lambda e: abs(r(e)['f']['1'][10]) / 1e6)
        self.near(22.5, 1e-3, lambda e: abs(r(e)['f']['1'][11]) / 1e6)

    def test_joint_spring(self):
        """קפיץ סיבובי כקטע קצר עם EI = S·l, ממצא ביקורת F-01. קורה בין שני קפיצים: M = (wL²/12)/(1+2EI/(S·L))"""
        L, l, EI = 6000., 60., E * 8356e4
        for S in (EI / L, 8 * EI / L, 100 * EI / L):
            M = model({'a': [0, 0, 0], 'p': [l, 0, 0], 'm': [L / 2, 0, 0], 'q': [L - l, 0, 0], 'b': [L, 0, 0]},
                      [('1', 'J', 'a', 'p', Z, '', '', 'frame'), ('2', 'B', 'p', 'm', Z, '', '', 'frame'), ('3', 'B', 'm', 'q', Z, '', '', 'frame'), ('4', 'J', 'q', 'b', Z, '', '', 'frame')], [('a', [1] * 6), ('b', [0, 1, 1, 1, 1, 1])])
            M['sections']['J'] = {**M['sections']['B'], 'Iy': S * l / E}
            W = {k: np.array([0, 0, -10.]) for k in '1234'}
            self.near(10 * L**2 / 12 / (1 + 2 * EI / (S * L)) / 1e6, .03, lambda e: (lambda f: (abs(f[4]) + abs(f[10])) / 2e6)(e(M, W, {}, False, None)['f']['1']))  # המומנט באמצע הקטע

    def portal(self, w):
        nb, nc, h, L = 8, 4, 4000, 12000
        N = {f'l{i}': [0, 0, h * i / nc] for i in range(nc + 1)} | {f'r{i}': [L, 0, h * i / nc] for i in range(nc + 1)} | {f'b{i}': [L * i / nb, 0, h] for i in range(1, nb)}
        top = [f'l{nc}'] + [f'b{i}' for i in range(1, nb)] + [f'r{nc}']
        els = [(f'{s}c{i}', 'C', f'{s}{i}', f'{s}{i + 1}', X, '', '', 'frame') for s in 'lr' for i in range(nc)] + [(f'g{i}', 'B', top[i], top[i + 1], Z, '', '', 'frame') for i in range(nb)]
        M = model(N, els, [('l0', [1, 1, 1, 1, 0, 1]), ('r0', [1, 1, 1, 1, 0, 1])] + [(k, [0, 1, 0, 1, 0, 1]) for k in N if k not in ('l0', 'r0')])
        M['ends'] = [dict(joint='k', member='g0', element='g0', at='i'), dict(joint='k2', member='g7', element='g7', at='j')]
        return M, {f'g{i}': np.array([0, 0, -float(w)]) for i in range(nb)}

    def test_portal(self):
        """H = qL²/4h(2k+3), והסימן בברך: מתיחה בגב העליון חיובית, ומתהפכת בעקירה"""
        H = 10 * 12**2 / (4 * 4 * (2 * 8356 / 5696 * 4 / 12 + 3))
        for w, s in ((10, 1), (-6, -.6)):
            M, W = self.portal(w)
            self.near(H * s, .01, lambda e: e(M, W, {}, False, None)['r']['l0'][0] / 1e3)
            for k in (0, 1):
                self.near(H * 4 * s, .01, lambda e: solve.end_forces(M, e(M, W, {}, False, None))[k]['My'])
                self.near(-H * s, .01, lambda e: solve.end_forces(M, e(M, W, {}, False, None))[k]['N'])

    def test_second_order(self):
        """זיז עם 0.3Ncr: δ = Hh³/3EI · 3(tan u − u)/u³. וגם הגזירה הנמסרת מאזנת את התגובה."""
        h, I = 4000., 5696e4
        N = {f'c{i}': [0, 0, h * i / 8] for i in range(9)}
        M = model(N, [(f'e{i}', 'C', f'c{i}', f'c{i + 1}', X, '', '', 'frame') for i in range(8)], [('c0', [1] * 6)])
        u = math.pi / 2 * math.sqrt(.3)
        P = {'c8': np.array([5000., 0, -.3 * math.pi**2 * E * I / (4 * h * h)])}
        run = {n: e(M, {}, P, True, None) for n, e in ENGINES.items()}
        self.near(5000 * h**3 / (3 * E * I) * 3 * (math.tan(u) - u) / u**3, .01, lambda e: e(M, {}, P, True, None)['d']['c8'][0])
        for r in run.values():
            for i in range(8):
                self.assertAlmostEqual(r['f'][f'e{i}'][8], 5000, delta=5)
            self.assertAlmostEqual(r['r']['c0'][0], -5000, delta=5)

    def test_unstable(self):
        """מנגנון: שני המנועים מודיעים, ולא מחזירים מספר"""
        h = 4000.
        M = model({'a': [0, 0, 0], 'b': [0, 0, h]}, [('e', 'C', 'a', 'b', X, 'My,Mz', '', 'frame')], [('a', [1] * 6)])
        for e in ENGINES.values():
            with self.assertRaises(A.NoConvergence):
                e(M, {}, {'b': np.array([1000., 0, -1e5])}, True, None)

    def test_single_release(self):
        """שחרור בציר אחד משחרר את הציר הזה בלבד, בכל קצה. My הוא הכיפוף בגובה החתך."""
        for w, i in (([0, 0, -10.], 8356e4), ([0, 10., 0], 603.8e4)):
            fixed = 10 * 6000**4 / (384 * E * i)
            own = 'My' if w[2] else 'Mz'
            for ri, rj in (('My', 'My'), ('Mz', 'Mz'), ('My', ''), ('', 'My'), ('Mz', ''), ('', 'Mz')):
                M = model({'a': [0, 0, 0], 'm': [3000, 0, 0], 'b': [6000, 0, 0]}, [('1', 'B', 'a', 'm', Z, ri, '', 'frame'), ('2', 'B', 'm', 'b', Z, '', rj, 'frame')], [('a', [1] * 6), ('b', [1] * 6)])
                k = {0: 1, 1: 2, 2: 5}[(ri == own) + (rj == own)]
                self.near(k * fixed, 1e-3, lambda e: np.linalg.norm(e(M, {q: np.array(w) for q in '12'}, {}, False, None)['d']['m']))

    def test_link_release(self):
        """קורה רציפה על קשר עם פרק, עומס לא סימטרי: הפרק חייב להסתובב. בעומס סימטרי אין הבדל, ולכן זה לא נתפס קודם."""
        M = model({'a': [0, 0, 0], 's': [5000, 0, 0], 'g': [5000, 0, -200], 'b': [8000, 0, 0]}, [('1', 'B', 'a', 's', Z, '', '', 'frame'), ('2', 'B', 's', 'b', Z, '', '', 'frame')], [('a', [1] * 6), ('g', [1] * 6)])
        M['links'] = [dict(id='LK', i='g', j='s', web=X, relJ='My', joint='J')]
        EI = E * 8356e4
        self.near(5000 * 3000**3 / (3 * EI) + 5000 * 3000 * 5000 / (4 * EI) * 3000, 1e-2, lambda e: -e(M, {}, {'b': np.array([0, 0, -5000.])}, False, None)['d']['b'][2])

    def test_above_critical(self):
        """מעל עומס הקריסה יש פתרון למשוואות, והוא חסר משמעות. מתחתיו החישוב עובר."""
        h, I = 4000., 5696e4
        M = model({f'c{i}': [0, 0, h * i / 8] for i in range(9)}, [(f'e{i}', 'C', f'c{i}', f'c{i + 1}', [0, 1, 0], '', '', 'frame') for i in range(8)], [('c0', [1] * 6)])
        cr = math.pi**2 * E * 2003e4 / (4 * h * h)
        A.pynite(M, {}, {'c8': np.array([100., 0, -.98 * cr])}, True, None)
        for k in (1.02, 1.5, 5):
            with self.assertRaises(A.NoConvergence):
                A.pynite(M, {}, {'c8': np.array([1., 0, -k * cr])}, True, None)

    def test_tension_only(self):
        h, L = 4000., 6000.
        N = {'a': [0, 0, 0], 'b': [L, 0, 0], 'c': [0, 0, h], 'd': [L, 0, h]}
        M = model(N, [('c1', 'C', 'a', 'c', X, '', 'My,Mz', 'frame'), ('c2', 'C', 'b', 'd', X, '', 'My,Mz', 'frame'), ('g', 'B', 'c', 'd', Z, '', '', 'frame'), ('d1', 'C', 'a', 'd', Z, '', '', 'tie'), ('d2', 'C', 'c', 'b', Z, '', '', 'tie')],
                  [('a', [1, 1, 1, 1, 0, 1]), ('b', [1, 1, 1, 1, 0, 1]), ('c', [0, 1, 0, 1, 0, 1]), ('d', [0, 1, 0, 1, 0, 1])])
        for s, k in ((1, 'd1'), (-1, 'd2')):
            def go(e):
                r, act, _ = solve.tension_only(e, M, {}, {'c': np.array([s * 30000., 0, 0])}, False, None)
                self.assertEqual(act, {k})
                return r['f'][k][6] / 1e3
            self.near(30 * math.hypot(h, L) / L, 1e-3, go)

    def test_both_slack(self):
        """משקל בלבד על שני העמודים: שני האלכסונים נלחצים מההתקצרות. אם שניהם יוצאים נשאר מנגנון, ולכן אחד נשאר, בלי כוח. העמודים נושאים את כל המשקל"""
        h, L = 4000., 6000.
        N = {'a': [0, 0, 0], 'b': [L, 0, 0], 'c': [0, 0, h], 'd': [L, 0, h]}
        M = model(N, [('c1', 'C', 'a', 'c', X, '', 'My,Mz', 'frame'), ('c2', 'C', 'b', 'd', X, '', 'My,Mz', 'frame'), ('g', 'B', 'c', 'd', Z, '', '', 'frame'), ('d1', 'C', 'a', 'd', Z, '', '', 'tie'), ('d2', 'C', 'c', 'b', Z, '', '', 'tie')],
                  [('a', [1, 1, 1, 1, 0, 1]), ('b', [1, 1, 1, 1, 0, 1]), ('c', [0, 1, 0, 1, 0, 1]), ('d', [0, 1, 0, 1, 0, 1])])
        # רק המנוע שמזהה מנגנון. OpenSees פותר מנגנון שאין בכיוונו עומס, ולכן בסדר שני התוצאה שלו נבדקת תמיד מול המנוע הזה
        r, act, _ = solve.tension_only(A.pynite, M, {}, {k: np.array([0, 0, -50000.]) for k in 'cd'}, False, None)
        self.assertEqual(len(act), 1)
        self.assertLess(abs(r['f'][next(iter(act))][6]), 1.0)
        for c in ('c1', 'c2'):
            self.assertAlmostEqual(r['f'][c][6] / 1e3, -50, places=2)

    def test_continuous(self):
        """קורה רציפה שיושבת על קשר עם פרק: M מעל הסמך qL²/8, והקשר מוסר 1.25qL"""
        L = 5000.
        M = model({'a': [0, 0, 0], 's': [L, 0, 0], 'b': [2 * L, 0, 0], 'g': [L, 0, -200]}, [('p#1', 'B', 'a', 's', Z, '', '', 'frame'), ('p#2', 'B', 's', 'b', Z, '', '', 'frame')], [('a', [1, 1, 1, 1, 0, 1]), ('b', [0, 1, 1, 1, 0, 1]), ('g', [1] * 6)])
        for e in M['elements']:
            e['member'] = 'p'
        M['links'] = [dict(id='LK', i='g', j='s', web=X, relJ='My', joint='J')]
        M['ends'] = [dict(joint='J', member='p', at='j', link='LK')]
        W = {k: np.array([0, 0, -8.]) for k in ('p#1', 'p#2')}
        self.near(8 * L**2 / 8e6, .01, lambda e: abs(e(M, W, {}, False, None)['f']['p#1'][10]) / 1e6)
        self.near(1.25 * 8 * L / 1e3, .01, lambda e: abs(solve.end_forces(M, e(M, W, {}, False, None))[0]['Vz']))


class Loads(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.M = shed()
        cls.L = {e['id']: A.axes(cls.M, e)[0] for e in cls.M['elements']}
        cls.cases, cls.combos, _, _ = LD.build(cls.M)

    def total(self, c):
        return sum((np.asarray(w) * self.L[e] for e, w in self.cases[c].items()), np.zeros(3)) / 1e3

    def test_exposure(self):
        """EN 1991-1-4 איור 4.2: ce(10 מ׳) = 2.35 בשטח II ו-1.7 בשטח III"""
        for t, ce in (('II', 2.35), ('III', 1.71)):
            self.assertAlmostEqual(LD.peak_pressure(30, t, 10, 1.25) / (.625 * 900 / 1e3), ce, delta=.02)

    def test_live(self):
        """0.5 kN/m² על כל ההיטל האופקי של הגג"""
        s = self.M['shapes'][0]
        exact = .5 * s['span'] * s['length'] / 1e6
        self.assertLess(abs(-self.total('Q')[2] / exact - 1), .05)

    def test_wind_symmetry(self):
        for a, b, k in (('WX+', 'WX−', 0), ('WY+', 'WY−', 1)):
            names = [c for c in self.cases if c.startswith(a)]
            self.assertTrue(names)
            for c in names:
                p, q = self.total(c), self.total(c.replace(a, b))
                self.assertAlmostEqual(p[k], -q[k], delta=.02 * abs(p[k]))
                self.assertGreater(p[k], 0)
                self.assertAlmostEqual(p[2], q[2], delta=.02 * abs(p[2]) + .1)

    def test_every_sign_set(self):
        self.assertEqual({c['wind'] for c in self.combos.values() if c['wind']}, {('X', 1), ('X', -1), ('Y', 1), ('Y', -1)})
        self.assertGreaterEqual(len([c for c in self.cases if c.startswith('WX+')]), 4)

    def test_refusals(self):
        for f in (lambda M: M['actions'].update(dead=-1), lambda M: M['actions'].update(vb=float('nan')), lambda M: M.update(shapes=[]), lambda M: M.update(noWind=['x'])):
            M = copy.deepcopy(self.M)
            f(M)
            with self.assertRaises(LD.LoadError):
                LD.build(M)


class Validation(unittest.TestCase):
    """המודל כולו מול חישוב ידני, פתרון סגור ומקור עצמאי. הסכמה בין שני המנועים אינה בודקת את אלה, כי שניהם מקבלים אותו מודל"""

    @staticmethod
    def linear(M, W):
        P = solve.stub_points(M, W)
        return solve.tension_only(A.opensees, M, W, P, False, None)[0]

    def test_strut(self):
        """מוט לחוץ בין שני פרקים, רכיב יחיד: עומס הקריסה הוא π²EI/L². רכיב קובי אחד לבדו נותן 1.216"""
        L, e = 6000., 'C'
        I = min(SEC[e]['Iy'], SEC[e]['Iz'])
        N = math.pi**2 * E * I / L**2
        for ends, kind, k in ((('My,Mz', 'My,Mz'), 'truss', 1.0), (('My,Mz', 'My,Mz'), 'frame', 1.0), (('', 'My,Mz'), 'frame', 2.0457), (('', ''), 'frame', 4.0)):
            M = model({'a': [0, 0, 0], 'b': [L, 0, 0]}, [('1', e, 'a', 'b', Z, *ends, kind)], [('a', [1] * 6), ('b', [0, 1, 1, 1, 1, 1])])
            with self.subTest(kind=kind, ends=ends):
                A.pynite(M, {}, {'b': np.array([-.98 * k * N, 0, 0])}, True, None)
                with self.assertRaises(A.NoConvergence):
                    A.pynite(M, {}, {'b': np.array([-1.02 * k * N, 0, 0])}, True, None)

    def test_portal(self):
        """מסגרת פנימית בסככה מול Kleinlogel, מסגרת עם גג משופע ובסיס פרקי, עומס אחיד על הגג"""
        M = shed()
        W = LD.build(M)[0]['Q']
        r, N, S = self.linear(M, W), M['nodes'], M['sections']
        c = next(q for q in M['columns'] if q['member'] == 'S1/F2.C0')
        raf = [e for e in M['elements'] if e['member'].startswith('S1/F2.R')]
        xs, zs = ([N[e[k]][i] for e in raf for k in 'ij'] for i in (0, 2))
        L, f, h, w = max(xs) - min(xs), max(zs) - min(zs), min(zs) - N[c['bottom']][2], M['actions']['live'] * 6.0
        k, m = S['IPE330']['Iy'] / S['HEA240']['Iy'] * h / math.hypot(L / 2, f), 1 + f / h
        H = w * L**2 * (3 + 5 * m) / (16 * (2 * (k + 1) + m + m * (1 + 2 * m))) / h
        self.assertLess(abs(abs(r['r'][c['bottom']][0]) / H - 1), .03)

    def test_weight(self):
        """התגובה האנכית: פלדה לפי הטבלאות, חיפוי לפי שטח"""
        M = shed()
        C = LD.build(M)[0]
        for c in 'GQ':
            W = C[c]
            r = self.linear(M, W)
            L = {e['id']: A.axes(M, e)[0] for e in M['elements']}
            down = sum(float(w[2]) * L[e] for e, w in W.items()) + sum(float(p[2]) for p in solve.stub_points(M, W).values())
            self.assertAlmostEqual(sum(v[2] for v in r['r'].values()), -down, delta=1)
            if c == 'Q':  # 18.3 על 24.3 מ': כולל בליטות
                self.assertAlmostEqual(-down / 1e3, 226.5975, delta=.01)

    def test_member_forces(self):
        """כוחות לאורך האלמנט: אמצע קורה פשוטה wL²/8 עם מתיחה למטה, ורציפות עם הקצוות"""
        M = model({'a': [0, 0, 0], 'b': [6000, 0, 0]}, [('1', 'B', 'a', 'b', [0, 0, 1], 'My,Mz', 'My,Mz', 'frame')], [('a', [1] * 6), ('b', [0, 1, 1, 1, 1, 1])])
        M['elements'][0].update(x0=0, x1=6000, member='B1')
        M['track'] = ['B1']
        W = {'1': np.array([0, 3., -10.])}
        x, f = solve.member_forces(M, A.opensees(M, W, {'b': np.array([-5e3, 0, 0])}, False, None), W)['B1']
        self.assertEqual(x, [0, 3000, 6000])
        N, Vy, Vz, Mx, My, Mz = f[6:12]
        self.assertAlmostEqual(N, -5, 3)
        self.assertAlmostEqual(My, -45, 2)  # גב האלמנט לחוץ
        self.assertAlmostEqual(abs(Mz), 13.5, 2)
        self.assertAlmostEqual(abs(f[2]), 30, 2)
        S = shed()
        r = A.opensees(S, LD.build(S)[0]['Q'], {}, False, None)
        F = solve.member_forces(S, r, LD.build(S)[0]['Q'])
        self.assertEqual(set(F), set(S['track']))
        x, f = F['S1/F2.RL0']
        for i in range(2, len(x) - 1, 3):  # סוף רכיב ותחילת הבא: המומנט משתנה רק באקסצנטריות של הפטה
            self.assertEqual(x[i], x[i + 1])
            self.assertLess(abs(f[6 * i + 4] - f[6 * i + 10]), .5)

    def test_classes(self):
        """סיווג חתכי I בתוכנה (classes.json) מול הסיווג של eurocodepy, עם אותו כוח צירי"""
        import eurocodepy
        from eurocodepy.ec3 import classification as cl
        with open(os.path.join(os.path.dirname(eurocodepy.__file__), 'data', 'i_profiles_euro.json'), encoding='utf-8') as f:
            T = {r['Section']: r for r in json.load(f)}
        with open(os.path.join(HERE, 'classes.json'), encoding='utf-8') as f:
            rows = json.load(f)
        n = 0
        for name, fy, k, got in rows:
            r = T.get(name)
            if not r:
                continue
            h, b, tw, tf, rr, area = (r[q] * 10 for q in ('h', 'b', 'tw', 'tf', 'r', 'A'))
            area *= 10
            N, c, eps = k * area * fy, h - 2 * tf - 2 * rr, cl.epsilon(fy)
            a = min(1, .5 + N / (2 * tw * fy) / c)
            psi = min(1, 2 * N / (area * fy) - 1)
            web = cl.classify_internal_part(c / tw, eps, psi, a)
            fl = cl.classify_outstand_part((b - tw - 2 * rr) / 2 / tf, eps)
            n += 1
            self.assertEqual(got, max(int(web), int(fl)), (name, fy, k))
        self.assertGreater(n, 500)

    def test_canopy(self):
        """גגון: סכום מומנטי הבסיס הוא העומס כפול המרחק מקו העמודים. עם כל החיבורים פרקיים זה מנגנון, וההודעה אומרת מה זז"""
        with open(os.path.join(HERE, 'canopy.json'), encoding='utf-8') as f:
            M = json.load(f)
        W = LD.build(M)[0]['Q']
        r = self.linear(M, W)
        got = sum(r['f'][e['id']][4 if e['i'] == s['node'] else 10] for s in M['supports'] for e in M['elements'] if e['role'] == 'column' and s['node'] in (e['i'], e['j']))
        xs = [a[k][0] / 1e3 for a in M['areas'] for k in ('from', 'to')]
        lines = sorted({round(x, 4) for x in xs})
        length = sum(A.axes(M, e)[0] for e in M['elements'] if e['id'] in {a['element'] for a in M['areas'] if abs(a['from'][0] / 1e3 - lines[0]) < 1e-3}) / 1e3 + sum(s['length'] for s in M['stubs']) / 1e3 / len(lines)
        width = {round(a['from'][0] / 1e3, 4): a['width'] * a['n'][2] / 1e3 for a in M['areas']}
        hand = sum(M['actions']['live'] * width[x] * length * x for x in lines)
        self.assertLess(abs(abs(got) / 1e6 / abs(hand) - 1), .01)
        M['supports'] = [{**s, 'fix': [1, 1, 1, 0, 0, 1]} for s in M['supports']]
        R = solve.run(M)
        self.assertEqual((R['report']['status'], R['ends']), ('failed', []))
        self.assertTrue(all('חופשי לזוז' in c['why'] for c in R['report']['combos'] if not c['ok']), R['report']['combos'])

    def test_wall_wind(self):
        """רוח לאורך: כל הלחץ על שתי החזיתות מעל חצי הרצועה התחתונה מגיע לשלד. שטח החזית מחושב כאן מהמידות"""
        M = shed()
        C, _, _, _ = LD.build(M)
        s, g = M['shapes'][0], M['factors']
        q = LD.peak_pressure(M['actions']['vb'] * g['cdir'] * g['cseason'], M['actions']['terrain'], s['ridge'] / 1e3, g['rho'])
        A.axes(M, M['elements'][0])
        L = {e['id']: A.axes(M, e)[0] for e in M['elements']}
        front = {a['element'] for a in M['areas'] if a['side'] in 'FB'}
        got = sum(float(w[1]) * L[e] for e, w in C['WY+1p'].items() if e in front) / 1e3
        from eurocodepy.ec1.wind import coefficients as co
        cpe = co.wall_cpe(s['ridge'] / s['length'])
        lo = min(a['from'][2] for a in M['areas'] if a['side'] == 'F') / 2e3
        # רוחב בין צירי העמודים, וגובה הדופן והרכס בפני החיפוי
        B, h, r = 18.0, 6.1745, 7.1009
        area = B * h + B * (r - h) / 2 - B * lo
        self.assertLess(abs(got / (q * (cpe['D'][0] - cpe['E'][0]) * area) - 1), .02)

    def test_rotated_building(self):
        """מבנה מסובב הוא אותו מבנה: אותם כוחות בכל קצה ובכל צירוף"""
        def turn(M, deg):
            c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            t = lambda p: [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]]  # noqa: E731
            M['nodes'] = {k: t(p) for k, p in M['nodes'].items()}
            for e in [*M['elements'], *M['links']]:
                e['web'] = t(e['web'])
            for a in M['areas']:
                a['n'] = t(a['n'])
            for q in [*M['shapes'], *M['columns']]:
                q['ax'], q['ay'] = t(q['ax']), t(q['ay'])
            return M
        a, b = shed(), turn(shed(), 37)
        for M in (a, b):
            M['actions']['live'] = 0
        W = {}
        for i, M in enumerate((a, b)):
            C, J, _, _ = LD.build(M)
            for name, c, d in solve.expand(J):
                if name in ('U1', 'U13', 'U2'):
                    w = solve.factored(C, c['factors'])
                    P = solve.stub_points(M, w)
                    P = solve.add(P, solve.imperfection(M, A.opensees(M, w, P, False, None), *d))
                    r, _, _ = solve.tension_only(A.opensees, M, w, P, True, None)
                    W.setdefault(name, []).append(np.array([r['f'][k] for k in sorted(r['f'])]))
        self.assertEqual(len(W), 3)
        for x, y in W.values():
            self.assertLess(np.abs(x - y).max(), 60 * 1e2)  # N·mm ו-N

    def test_fine_mesh(self):
        """חלוקה עדינה: אותה תשובה, ובלי כשל התכנסות מדומה"""
        M = shed()
        C, J, _, _ = LD.build(M)
        w = solve.factored(C, J['U28']['factors'])
        P = solve.stub_points(M, w)
        r, act, _ = solve.tension_only(A.opensees, M, w, P, True, None)
        base = A.pynite(M, w, P, True, act)
        R = copy.deepcopy(M)
        R['elements'], W = [], {}
        for e in M['elements']:
            n = 1 if e['kind'] == 'tie' else 4
            p, q = (np.array(M['nodes'][e[k]], float) for k in 'ij')
            for k in range(n):
                i = e['id'] if n == 1 else f'{e["id"]}/{k}'
                if k:
                    R['nodes'][f'{e["id"]}~{k}'] = list(p + (q - p) * k / n)
                f = {x: y for x, y in e.items() if x != '_ax'}
                R['elements'].append({**f, 'id': i, 'i': f'{e["id"]}~{k}' if k else e['i'], 'j': f'{e["id"]}~{k + 1}' if k < n - 1 else e['j'], **({} if n == 1 else dict(relI='' if k else e['relI'], relJ='' if k < n - 1 else e['relJ']))})
                if e['id'] in w:
                    W[i] = w[e['id']]
        fine = A.pynite(R, W, P, True, act)
        self.assertLess(max(np.linalg.norm(np.array(base['d'][k]) - fine['d'][k]) for k in M['nodes']), .5)

    def test_sections(self):
        """A, Iy, Iz ו-It של כל הפרופילים בתוכנה מול הטבלאות של eurocodepy"""
        import eurocodepy
        T = {}
        D = os.path.join(os.path.dirname(eurocodepy.__file__), 'data')
        for f in os.listdir(D):
            if f.endswith('profiles_euro.json'):
                with open(os.path.join(D, f), encoding='utf-8') as h:
                    T.update({r['Section'].replace('_', '.').upper(): r for r in json.load(h)})
        with open(os.path.join(HERE, 'sections.json'), encoding='utf-8') as f:
            S = json.load(f)
        n = 0
        for name, s in S.items():
            r = T.get(name.upper())
            # צינור מרובע: אצלנו מידות של עיצוב קר (EN 10219), ובטבלה גימור חם. L200x100x16: בטבלה רשומים נתוני L200x200x16
            if not r or name[:3] in ('RHS', 'SHS') or name == 'L200x100x16':
                continue
            n += 1
            with self.subTest(name):
                for k, c, u, tol in (('A', 'A', 1e2, .006), ('Iy', 'Iy', 1e4, .013), ('Iz', 'Iz', 1e4, .013), ('It', 'IT', 1e4, .045)):
                    if r.get(c) and not (k == 'It' and name[0] == 'L'):
                        self.assertLess(abs(s[k] / (r[c] * u) - 1), tol, k)
        self.assertGreater(n, 250)


def saved(name):
    with open(os.path.join(HERE, f'{name}.json'), encoding='utf-8') as f:
        return json.load(f)


class OpenWind(unittest.TestCase):
    """מבנה פתוח, EN 1991-1-4 7.2.9 עד 7.7. מול דוגמאות שפורסמו וחישוב ידני, ולא מול התוכנה עצמה"""

    @staticmethod
    def pressure(M):
        g, a = M['factors'], M['actions']
        return LD.peak_pressure(a['vb'] * g['cdir'] * g['cseason'], a['terrain'], max(s['ridge'] for s in M['shapes']) / 1e3, g['rho'])

    @staticmethod
    def total(M, W, pick=lambda e: True):
        for e in M['elements']:
            e.pop('_ax', None)
        L = {e['id']: A.axes(M, e)[0] for e in M['elements']}
        return sum((np.asarray(w) * L[e] for e, w in W.items() if pick(e)), np.zeros(3)) / 1e3

    def test_published_carport(self):
        """structville.com, Design of Cantilever Steel Carport: 7.59°, φ=0, qp=1.621, A=27.239 m². cf, cp,net והכוח הכולל"""
        c = OW.coef('mono', 7.59, 0)
        for z, up, down in (('cf', .452, -.804), ('A', 1.007, -1.307), ('B', 2.255, -1.855), ('C', 1.455, -1.955)):
            self.assertAlmostEqual(c[z][0], up, 3, z)
            self.assertAlmostEqual(c[z][1], down, 3, z)
        for k, F in ((0, 19.95), (1, -35.49)):
            self.assertAlmostEqual(c['cf'][k] * 1.621 * 27.239, F, delta=.03)

    def test_published_verification(self):
        """eurocodeapplied.com, מסמך האימות עמ' 10: לחץ שיא וכוח ליחידת שטח בגג חד-שיפועי, φ=0 ו-φ=1"""
        for terrain, h, al, phi, qp, down, up in (('II', 5, 10, 0, .461, .230, -.415), ('III', 3, 5, 1, .306, .122, -.428)):
            q, c = LD.peak_pressure(20, terrain, h, 1.194), OW.coef('mono', al, phi)['cf']
            self.assertAlmostEqual(q, qp, delta=.001)
            self.assertAlmostEqual(q * c[0], down, delta=.001)
            self.assertAlmostEqual(q * c[1], up, delta=.001)

    def test_local_with_fly_braces(self):
        """לחץ מקומי על פטות עם מוטות תמיכה: המוט הוא אלמנט שנושא כוח, ולא סמך קשיח באמצע הפטה"""
        M = saved('open-fly')
        P, fly = solve.part(M, 'purlin'), [e for e in M['elements'] if e['role'] == 'fly']
        self.assertGreater(len(fly), 20)
        on = {n for e in M['elements'] if e['role'] == 'purlin' for n in (e['i'], e['j'])}
        self.assertFalse({s['node'] for s in P['supports']} & {e[k] for e in fly for k in 'ij'} & on)
        self.assertEqual({e['id'] for e in P['elements'] if e['role'] == 'fly'}, {e['id'] for e in fly})
        self.assertTrue({e['member'] for e in fly} <= {e['member'] for e in P['ends']})
        W = {e['id']: np.array([0, 0, -1.0]) for e in P['elements'] if e['role'] == 'purlin'}
        a, b = (k(P, W, {}, False, None) for k in (A.opensees, A.pynite))
        N = [abs(a['f'][e['id']][0]) / 1e3 for e in fly]
        self.assertGreater(max(N), 1)
        d, bad = solve.compare(P, a, b)
        self.assertFalse(bad, d)

    def test_published_trough(self):
        """dlubal.com KB 001542: גג עם גיא, 5-°, φ=0: cf 0.3+ ו-0.5-"""
        q = OW.T['duo']
        self.assertEqual(q['cf'][q['alpha'].index(-5)][:2], [.3, -.5])

    def test_table_rules(self):
        """φ ביניים ליניארי. מעלה לא קטן מ-φ=0. בין 5- ל-5 מעטפת. מחוץ לטבלה סירוב"""
        self.assertAlmostEqual(OW.coef('duo', 10, .5)['cf'][1], -1.0)
        self.assertAlmostEqual(OW.coef('mono', 30, 1)['A'][1], -3.0)
        for z, v in OW.coef('duo', 1.5, 0).items():
            for r in ('duo', -5), ('duo', 5), ('mono', 0):
                if z in OW.T[r[0]]:
                    w = OW.coef(*r, 0)[z]
                    self.assertGreaterEqual(v[0], w[0] - 1e-9)
                    self.assertLessEqual(v[1], w[1] + 1e-9)
        for k, a in (('duo', 31), ('duo', -21), ('mono', 31), ('mono', -1)):
            with self.assertRaises(ValueError):
                OW.coef(k, a, 0)

    def test_even(self):
        """עומס אחיד שקול: זהה כשהלחץ אחיד, ולא קטן מהמומנט ומהתגובה המדויקים כשרק קצה הקורה עמוס יותר"""
        self.assertAlmostEqual(OW.even([-1.4] * 20), -1.4)
        n, a = 20, 8  # 1.8 על 0.4 מהמפתח ו-0.7 על השאר, L=1
        w, L1 = OW.even([1.8] * a + [.7] * (n - a)), a / n
        R = .7 / 2 + 1.1 * L1 * (1 - L1 / 2)
        x = np.linspace(0, 1, 2001)
        M = R * x - .7 * x**2 / 2 - 1.1 * np.where(x < L1, x**2 / 2, L1 * (x - L1 / 2))
        self.assertGreaterEqual(w, max(2 * R, 8 * M.max()) - 2e-3)
        self.assertLess(w / max(2 * R, 8 * M.max()), 1.01)

    def test_open_forces(self):
        """סככה פתוחה: סכום הכוחות על הגג, על צד אחד ובחיכוך, מול שטח × cf × לחץ השיא"""
        M = saved('open')
        s, C, q = M['shapes'][0], LD.build(M)[0], self.pressure(M)
        x0, y0, x1, y1 = s['canopy']['plan']
        self.assertAlmostEqual(q, 0.625 * 900 * (.19 * math.log(6.9 / .05))**2 * (1 + 7 / math.log(6.9 / .05)) / 1e3, delta=1e-4)
        t = (s['slope'] - 5) / 5
        cf, area, roof = (.3 + .1 * t, -.6 - .1 * t), (x1 - x0) * (y1 - y0) / 1e6, {a['element'] for a in M['areas']}
        on = lambda e: e in roof  # noqa: E731
        for i, (sides, up) in enumerate(OW.DUO):
            F = self.total(M, C[f'WY+{i + 1}n'], on)
            # בגג סימטרי הרכיב האופקי מתבטל רק כששני הצדדים עמוסים
            self.assertLess(abs(-F[2] / (cf[up] * q * area * (1 if sides == 'LR' else .5)) - 1), .035, (sides, up))
            self.assertLess(abs(F[1] / (2 * .04 * q * area / math.cos(math.radians(s['slope']))) - 1), .035)
            if sides != 'LR':
                self.assertAlmostEqual(F[0] / F[2], math.tan(math.radians(s['slope'])) * (-1 if sides == 'L' else 1), delta=.002)
        # שלד חשוף, רוח לאורך: קורות הגג נראות בגובה החתך שלהן, 330 מ"מ, חמש מסגרות
        raf = {e['id'] for e in M['elements'] if e['role'] == 'rafter'}
        L = sum(A.axes(M, e)[0] for e in M['elements'] if e['id'] in raf) / 1e3
        self.assertAlmostEqual(self.total(M, C['WY+1n'], lambda e: e in raf)[1], 2 * q * .33 * L, delta=.01)
        col = {e['id'] for e in M['elements'] if e['role'] == 'column'}
        L = sum(A.axes(M, e)[0] for e in M['elements'] if e['id'] in col) / 1e3
        for c, k, b in (('WX+1n', 0, .24), ('WY-1n'.replace('-', '−'), 1, -.23)):  # HEA240: אגף 240, גובה 230
            self.assertAlmostEqual(abs(self.total(M, C[c], lambda e: e in col)[k]), 2 * q * {.24: .24, -.23: .23}[b] * L, delta=.6)

    def test_mono_centre(self):
        """איור 7.16: שקול הכוח ברבע הרוחב מהשפה שמול הרוח"""
        M = saved('open-mono')
        s, C = M['shapes'][0], LD.build(M)[0]
        x0, _, x1, _ = s['canopy']['plan']
        self.total(M, {})
        L = {e['id']: A.axes(M, e)[0] for e in M['elements']}
        mid = {a['element']: (a['from'][0] + a['to'][0]) / 2 for a in M['areas']}
        n = np.array(M['areas'][0]['n'])
        for c, at in (('WX+1n', .25), ('WX+2n', .25), ('WX−1n', .75), ('WX−2n', .75), ('WY+1n', .5)):
            F = {e: float(np.asarray(C[c][e]) @ n) * L[e] for e in mid}
            self.assertAlmostEqual((sum(f * mid[e] for e, f in F.items()) / sum(F.values()) - x0) / (x1 - x0), at, delta=.012)

    def test_local(self):
        """cp,net נמסר לפטות בלבד, והפטה מחושבת על סמכים קבועים: מומנט בפטה מול אזור B ואזור A בחישוב ידני"""
        M = saved('open')
        cases, combos, _, _ = LD.build(M)
        self.assertEqual({c['only'] for n, c in combos.items() if any(k.endswith('c') for k in c['factors'])}, {'purlin'})
        a = max((a for a in M['areas'] if .2 < (a['from'][0] - M['shapes'][0]['canopy']['plan'][0]) / 18.5e3 < .35 and 1e4 < a['from'][1] < 1.3e4), key=lambda a: a['width'])
        q, t = self.pressure(M), (M['shapes'][0]['slope'] - 5) / 5
        w = float(np.asarray(cases['WY+2c'][a['element']]) @ np.array(a['n']))
        self.assertAlmostEqual(w, (.6 + .1 * t) * q * 1e-3 * a['width'], delta=1e-6)  # אזור A, מעלה
        P = solve.part(M, 'purlin')
        self.assertEqual({e['role'] for e in P['elements']}, {'purlin'})
        r = A.opensees(P, {a['element']: np.array(a['n']) * w}, {}, False, None)
        e = next(e for e in P['elements'] if e['id'] == a['element'])
        L = A.axes(P, e)[0]
        self.assertAlmostEqual(r['f'][e['id']][2] + r['f'][e['id']][8], -w * L, delta=1)

    def test_loaded_area(self):
        """7.2.1, איור 7.2: ממצא ביקורת F-06. cpe,1 עד 1 מ"ר, cpe,10 מ-10, לוגריתמי ביניהם. והתגובה בתושבת קצה לפי חצי מפתח"""
        for a, want in ((.5, -2.5), (1, -2.5), (math.sqrt(10), -2.1), (10, -1.7), (40, -1.7)):
            self.assertAlmostEqual(LD.cpe((-1.7, -2.5), a), want, places=9)
        M = shed()
        cases, combos, _, _ = LD.build(M)
        only = {n for n, c in combos.items() if c['only'] == 'clad'}
        self.assertEqual({k for n in only for k in combos[n]['factors'] if k != 'G'}, {f'W{x}{s}{i}{t}l' for x, k in (('X', 4), ('Y', 1)) for s in '+−' for i in range(1, k + 1) for t in 'ps'})
        # פטת קיר בחזית שהרוח מכה בה: כל האורך באזור D. חישוב ידני של השטח ושל המקדם
        q, h, d = LD.peak_pressure(M['actions']['vb'], M['actions']['terrain'], M['shapes'][0]['ridge'] / 1e3, 1.25), M['shapes'][0]['ridge'] / 1e3, max(max(a['from'][0], a['to'][0]) for a in M['areas']) / 1e3 - min(min(a['from'][0], a['to'][0]) for a in M['areas']) / 1e3
        c10 = .7 + .1 * (h / d - .25) / .75
        L = {e['id']: s['L'] for s in M['spans'] for e in s['els']}
        n = 0
        for a in M['areas']:
            if a['side'] != 'L' or a['kind'] != 'wall' or '/W' not in a['element']:
                continue
            A = a['width'] * L[a['element']] / 1e6
            for tag, share in (('l', 1), ('lr', .5)):
                k = min(1, max(0, math.log10(A * share)))
                w = float(cases['WX+1s' + tag][a['element']] @ -np.array(a['n']))
                self.assertAlmostEqual(w, (1 - (1 - c10) * k + .3) * q * 1e-3 * a['width'], delta=.01 * w)
            n += 1
        self.assertGreater(n, 8)
        # המצב הכללי לא השתנה: cpe,10
        a = next(a for a in M['areas'] if a['side'] == 'L' and '/W' in a['element'])
        self.assertAlmostEqual(float(cases['WX+1s'][a['element']] @ -np.array(a['n'])), (c10 + .3) * q * 1e-3 * a['width'], delta=.004)

    def test_strip_width(self):
        """אזור הקצה בגג צר מרצועת הפטה. הסכום על הגג חייב להתאים לשטחי האזורים, ולא לקו האמצע של הרצועות"""
        from eurocodepy.ec1.wind import pitched
        M = shed()
        s, q, C = M['shapes'][0], LD.peak_pressure(30, 'II', M['shapes'][0]['ridge'] / 1e3, 1.25), LD.build(M)[0]
        A = [a for a in M['areas'] if a['kind'] == 'roof']
        x0, x1, y0, y1 = (f(f(a['from'][i], a['to'][i]) for a in M['areas']) / 1e3 for i, f in ((0, min), (0, max), (1, min), (1, max)))
        B, Ln, h = x1 - x0, y1 - y0, s['ridge'] / 1e3
        co = math.cos(math.radians(s['slope']))
        v = pitched.variants('duo_0', s['slope'])[0]
        z = pitched.duo_roof_zones('duo_0', Ln, B, h, B / 2)
        c = pitched.roof_cpe('duo_0', s['slope'], v)
        hand = sum(c[k][0] * (min(b, B / 2) - a) * (t1 - t0) for k, a, b, t0, t1 in z if a < B / 2 - 1e-6) / co  # המדרון שמול הרוח
        got = sum(-float(C['WX+1p'][a['element']] @ np.array(a['n'])) / (q * a['width'] * 1e-3) * a['width'] * math.dist(a['from'], a['to']) / 1e6 for a in A if a['n'][0] < 0)
        got += .2 * sum(a['width'] * math.dist(a['from'], a['to']) for a in A if a['n'][0] < 0) / 1e6
        self.assertAlmostEqual(got / hand, 1, delta=.02)

    def test_walls(self):
        """7.4: קיר 24.6 על 6.2 מ' בין שתי חזיתות פתוחות. אזורים, הסתרה של הקיר שמאחור, ו-φ=1 לרוחב"""
        M = saved('open-gables')
        s, C, q = M['shapes'][0], LD.build(M)[0], self.pressure(M)
        w = {**next(x for x in s['canopy']['walls'] if x['side'] == 'L')}
        w.update({'from': w['from'][1], 'to': w['to'][1]})
        l, h = abs(w['to'] - w['from']), w['h']
        k = (l / h - 3) / 2
        A_, B_, C_ = 2.3 + .6 * k, 1.4 + .4 * k, 1.2 + .2 * k
        y = lambda f: min(w['from'], w['to']) + f * h  # noqa: E731
        for f, v in ((.1, A_), (.5, B_), (1.5, B_), (l / h / 2, B_ if l / h < 4 else C_), (l / h - .1, A_)):
            self.assertAlmostEqual(OW.wall_cp(w, y(f), (0, 0)), v, places=6)
            self.assertAlmostEqual(OW.wall_cp(w, y(f), (0, 0), .3), v * (.3 if 1 < f < l / h - 1 else 1), places=6)
        # הקיר מוגדר מ-from בקצה הרחוק. פינה סגורה בקצה הקרוב: שורת "with return corners"; בקצה הרחוק: אין לה השפעה כאן
        self.assertGreater(w['from'], w['to'])
        self.assertAlmostEqual(OW.wall_cp(w, y(.1), (0, 1e5)), 2.1, places=6)
        self.assertAlmostEqual(OW.wall_cp(w, y(.1), (0, h / 2)), (A_ + 2.1) / 2, places=6)
        self.assertAlmostEqual(OW.wall_cp(w, y(.1), (1e5, 0)), A_, places=6)
        self.assertEqual((OW.shelter(w, (3 * h, h)), OW.shelter(w, (10 * h, h)), OW.shelter(w, (3 * h, h - 50))), (.3, .65, 1.0))
        cp, L = (2 * .3 * A_ + 2 * .7 * B_ + (l / h - 2) * B_, 2 * .3 * A_ + 2 * .7 * B_ + .3 * (l / h - 2) * B_), {}
        for i, side in enumerate('LR'):
            e = {a['element'] for a in M['areas'] if a['side'] == side}
            z0 = min(a['from'][2] for a in M['areas'] if a['side'] == side)
            L[side] = self.total(M, C['WX+1n'], lambda x: x in e)[0]
            # פחות חצי הרצועה התחתונה, ועד 3.5% בגלל דגימה לאורך כל פטה
            self.assertLess(abs(L[side] / (cp[i] * h / 1e3 * q * (h - z0 / 2) / 1e3) - 1), .035, side)
        self.assertAlmostEqual(OW.coef('duo', 5, 1)['cf'][1], -1.3)

    def test_internal(self):
        """7.2.9(5) בחישוב ידני: יחס 2 נותן 0.75, 2.5 נותן 0.825, 3 ומעלה 0.90. ממוצע לפי שטח. בלי פאה שולטת: איור 7.13 וגם ערכי ברירת המחדל"""
        base = (.2, -.3)
        o = lambda side, a, c, door=False: dict(side=side, area=a, c=c, door=door)  # noqa: E731
        go = lambda l, leak=0.0, hd=.25: OW.internal(dict(open=dict(leak=leak, faces=dict(L=100, R=100, F=100, B=100, roof=200), list=l)), lambda x: x['c'], hd, base)  # noqa: E731
        self.assertEqual(OW.internal({}, None, 1, base), base)
        self.assertEqual(go([o('L', 10, .7)]), (.63, .63))
        for a, k in ((5, .75), (4, .825), (10 / 3, .9), (1, .9)):
            self.assertAlmostEqual(go([o('L', 10, .7), o('R', a, -.3)])[0], k * .7, 9)
        self.assertAlmostEqual(go([o('L', 3, .8), o('L', 1, -.4)])[0], .9 * .5, 9)
        self.assertAlmostEqual(go([o('L', 2, .8)], .002)[0], .75 * .8, 9)  # חדירות 0.2% מ-500: 1.0
        np.testing.assert_allclose(go([o('L', 2, .8), o('R', 2, -.5), o('F', 2, -.5)]), (.2, -.3))
        self.assertAlmostEqual(go([o('L', 2, .8), o('R', 1.9, .8), o('F', 1.9, -.5)])[0], .35, 9)
        self.assertAlmostEqual(go([o('L', 2, -.8), o('R', 1.9, -.8), o('F', 1.9, -.5)], hd=1)[1], -.5, 9)
        self.assertEqual(go([o('L', 10, .7, True)]), (.63, -.3))  # שער: פתוח או סגור
        self.assertEqual(go([o('L', 10, -.5, True)]), (.2, -.45))

    def test_gate(self):
        """שער 16 מ"ר בחזית הסככה: בכל כיוון רוח הלחץ הפנימי הוא 0.9 מהלחץ מולו"""
        M, B = saved('gate'), shed()
        C, D, q = LD.build(M)[0], LD.build(B)[0], self.pressure(M)
        from eurocodepy.ec1.wind import coefficients as co
        s = M['shapes'][0]
        hd = s['ridge'] / s['length']
        a = next(a for a in M['areas'] if a['kind'] == 'roof')
        for c, was, now in (('WY+1p', .2, .9 * co.wall_cpe(hd)['D'][0]), ('WY+1s', -.3, -.3), ('WY−1s', -.3, .9 * co.wall_cpe(hd)['E'][0]), ('WY−1p', .2, .2)):
            d = (np.asarray(C[c][a['element']]) - np.asarray(D[c][a['element']])) @ np.array(a['n'])
            self.assertAlmostEqual(d / (q * 1e-3 * a['width']), min(now, was) - was if c[-1] == 's' else max(now, was) - was, delta=.004, msg=c)

    def test_refusals(self):
        def bad(name, f):
            M = saved(name)
            f(M['shapes'][0])
            with self.assertRaises(LD.LoadError):
                LD.build(M)
        for k, v in (('phi', None), ('phi', 1.2), ('cfr', None), ('cfm', 'x')):
            bad('open', lambda s: s['canopy'].update({k: v}))
        bad('open', lambda s: s.update(slope=31))
        bad('gate', lambda s: s['open']['list'].extend(dict(o, side=x, area=60e6, door=False) for o in s['open']['list'][:1] for x in 'LR'))
        bad('gate', lambda s: s['open'].update(leak=.5))

    def test_mixed(self):
        """סככה סגורה וסככה פתוחה באותו פרויקט: הרוח נושבת על שתיהן בכל מצב, ורשימת הצירופים היא של התוכנה"""
        M = saved('mixed')
        C, J, _, _ = LD.build(M)
        solve.check_plan(M, solve.expand(J))
        own = {o: {a['element'] for a in M['areas'] if a['object'] == o} for o in ('S1', 'S2')}
        for c in C:
            if c[0] == 'W' and not c.endswith(('l', 'lr')):  # הלחץ לפי השטח העמוס שייך למבנה הסגור בלבד
                for o, e in own.items():
                    self.assertTrue(any(np.abs(C[c][x]).max() > 0 for x in e if x in C[c]), (c, o))

    def test_run(self):
        """סככה פתוחה, ריצה מלאה: כל הצירופים, וכל הקצוות שנדרשים ורק הם"""
        M = saved('open')
        R = solve.run(M)
        self.assertEqual(R['report']['status'], 'ok', R['report']['reasons'])
        role, only = {e['member']: e['role'] for e in M['elements']}, {c['id']: c.get('only') for c in M['combos'] if c['kind'] == 'uls'}
        self.assertEqual({(e['joint'], e['member'], e['combo']) for e in R['ends']}, {(e['joint'], e['member'], c) for e in M['ends'] for c, o in only.items() if o in (None, role[e['member']])})
        self.assertTrue(all(c['residual'] < .01 for c in R['report']['combos']))


class Deflection(unittest.TestCase):
    """שקיעה יחסית בין תמיכות, כולל בתוך רכיב יחיד. מול פתרונות סגורים, בשני המנועים"""
    EI, EIz, L = E * 8356e4, E * 603.8e4, 6000.

    def sag(self, M, W, spans, var=None):
        M['spans'] = spans
        for n, e in ENGINES.items():
            r = e(M, W, {}, False, None)
            with self.subTest(n):
                yield solve.sag(M, solve.shape(M, r, W))

    def one(self, ri, rj, fa, fb, w, web=Z):
        M = model({'a': [0, 0, 0], 'b': [self.L, 0, 0]}, [('1', 'B', 'a', 'b', web, ri, rj, 'frame')], [('a', fa), ('b', fb)])
        return M, {'1': np.array(w, float)}, [dict(id='s', els=[dict(id='1', dir=1)], tip=None, L=self.L)]

    def test_single_element(self):
        """5qL⁴/384EI, qL⁴/384EI ו-0.005416 לקצה אחד רתום: רכיב יחיד, בלי צומת באמצע"""
        for ri, rj, k in (('My,Mz', 'My,Mz', 5 / 384), ('', '', 1 / 384), ('', 'My,Mz', .0054161)):
            for o in self.sag(*self.one(ri, rj, [1] * 6, [1] * 6, [0, 0, -10])):
                self.assertAlmostEqual(o['s']['v'][0] / (-k * 10 * self.L**4 / self.EI), 1, delta=2e-3)

    def test_two_axes(self):
        """עומס אלכסוני ופרופיל מסובב: הרכיב האנכי והשקול, כל ציר עם הקשיחות שלו"""
        c, s = math.cos(math.radians(20)), math.sin(math.radians(20))
        k = 5 / 384 * 4 * self.L**4
        dv, du = k * c / self.EI, k * s / self.EIz
        for o in self.sag(*self.one('My,Mz', 'My,Mz', [1] * 6, [1] * 6, [0, 0, -4], [0, s, c])):
            self.assertAlmostEqual(o['s']['r'][0], math.hypot(dv, du), delta=.01)
            self.assertAlmostEqual(o['s']['v'][0], -(dv * c + du * s), delta=.01)

    def test_support_movement(self):
        """שקיעת התמיכות עצמן אינה שקיעה של הקורה: קורה על שני עמודים גמישים שונים"""
        M = model({'a': [0, 0, 0], 'b': [self.L, 0, 0], 'c': [0, 0, -3000], 'd': [self.L, 0, -9000]}, [('1', 'B', 'a', 'b', Z, 'My,Mz', 'My,Mz', 'frame'), ('2', 'B', 'c', 'a', X, '', '', 'frame'), ('3', 'B', 'd', 'b', X, '', '', 'frame')], [('c', [1] * 6), ('d', [1] * 6)])
        for o in self.sag(M, {'1': np.array([0, 0, -10.])}, [dict(id='s', els=[dict(id='1', dir=1)], tip=None, L=self.L)]):
            self.assertAlmostEqual(o['s']['v'][0], -5 / 384 * 10 * self.L**4 / self.EI, delta=.01)

    def test_continuous(self):
        """קורה רציפה בשני מפתחים, אחד עמוס: 0.00915 במפתח העמוס (על כל אורכו, wL⁴/109.3EI), ושקיעה הפוכה בשני"""
        M = model({'a': [0, 0, 0], 'b': [self.L, 0, 0], 'c': [2 * self.L, 0, 0]}, [('1', 'B', 'a', 'b', Z, '', '', 'frame'), ('2', 'B', 'b', 'c', Z, '', '', 'frame')], [('a', [1, 1, 1, 1, 0, 0]), ('b', [0, 1, 1, 0, 0, 0]), ('c', [0, 1, 1, 0, 0, 0])])
        sp = [dict(id=str(i), els=[dict(id=str(i), dir=1)], tip=None, L=self.L) for i in (1, 2)]
        x = np.linspace(0, 1, 20001)
        q = 10 * self.L**4 / self.EI
        # M מעל הסמך qL²/16
        y1 = (x / 24 - x**3 / 12 + x**4 / 24) - (x - x**3) / 96
        y2 = -(2 * x - 3 * x**2 + x**3) / 96
        for o in self.sag(M, {'1': np.array([0, 0, -10.])}, sp):
            self.assertAlmostEqual(o['1']['v'][0], -q * y1.max(), delta=.02)
            self.assertAlmostEqual(o['2']['v'][0], q * np.abs(y2).max(), delta=.02)

    def test_cantilever(self):
        """קצה חופשי: qL⁴/8EI יחסית לתמיכה. חלוקה לרכיבים וכיוון הפוך של הרכיב אינם משנים"""
        for rev in (False, True):
            a, b = ('m', 'c') if rev else ('c', 'm')
            M = model({'a': [0, 0, 0], 'm': [2000, 0, 0], 'c': [self.L, 0, 0]}, [('1', 'B', 'a', 'm', Z, '', '', 'frame'), ('2', 'B', b, a, Z, '', '', 'frame')], [('a', [1] * 6)])
            for o in self.sag(M, {k: np.array([0, 0, -2.]) for k in '12'}, [dict(id='s', els=[dict(id='1', dir=1), dict(id='2', dir=1 if rev else -1)], tip='b', L=self.L)]):
                self.assertAlmostEqual(o['s']['v'][0], -2 * self.L**4 / 8 / self.EI, delta=.02)
                self.assertAlmostEqual(o['s']['v'][1], self.L, delta=1)

    def test_apex(self):
        """קורת גג דרך הרכס: ירידת הרכס יחסית לקו בין הברכיים, מול עבודה וירטואלית במסגרת עם פרק בבסיס"""
        h, f, B = 4000., 1500., 12000.
        s = math.hypot(B / 2, f)
        N = {'l': [0, 0, 0], 'a': [0, 0, h], 'r': [B / 2, 0, h + f], 'b': [B, 0, h], 'q': [B, 0, 0]}
        M = model(N, [('c1', 'C', 'l', 'a', X, '', '', 'frame'), ('g1', 'B', 'a', 'r', Z, '', '', 'frame'), ('g2', 'B', 'b', 'r', Z, '', '', 'frame'), ('c2', 'C', 'q', 'b', X, '', '', 'frame')],
                  [('l', [1, 1, 1, 1, 0, 1]), ('q', [1, 1, 1, 1, 0, 1])] + [(k, [0, 1, 0, 1, 0, 1]) for k in 'arb'])
        w = 5.
        for r in self.sag(M, {k: np.array([0, 0, -w * B / 2 / s]) for k in ('g1', 'g2')}, [dict(id='s', els=[dict(id='g1', dir=1), dict(id='g2', dir=-1)], tip=None, L=B)]):
            # H מ-Kleinlogel. כוח וירטואלי אנכי 1 ברכס וחצי בכל ברך: m = x/2. אין בו כוח אופקי, ולכן התרחקות הברכיים אינה משנה את הסכום
            k, m = 8356 / 5696 * h / s, 1 + f / h
            H = w * B**2 * (3 + 5 * m) / (16 * (2 * (k + 1) + m + m * (1 + 2 * m))) / h
            x = np.linspace(0, B / 2, 4001)
            Mx = w * x * (B - x) / 2 - H * (h + f * x / (B / 2))
            drop = 2 * np.trapezoid(Mx * x / 2, x) * s / (B / 2) / self.EI
            self.assertAlmostEqual(r['s']['v'][0] / -drop, 1, delta=.01)

    def test_shed(self):
        """פטה בסככה, עומס שימושי: רציפה או פשוטה, השקיעה בין 1 ל-5 חלקי 384. העומס המשתנה: ההפרש בין הצירוף לקבוע"""
        M = shed()
        R = solve.run(M)
        self.assertEqual(set(R['defl']), {s['id'] for s in M['spans']})
        a = max((a for a in M['areas'] if a['kind'] == 'roof'), key=lambda a: a['width'])
        for s in M['spans']:
            o = R['defl'][s['id']]
            self.assertTrue({o[k][1] for k in ('v', 'r', 'vv', 'vr', *(('top',) if s['role'] == 'column' else ()))} <= {c['id'] for c in M['combos'] if c['kind'] == 'sls'})
            self.assertGreaterEqual(o['r'][0] + .02, abs(o['v'][0]))
        C = LD.build(M)[0]
        s = next(s for s in M['spans'] if any(e['id'] == a['element'] for e in s['els']))
        W = {k: C['Q'].get(k, np.zeros(3)) for k in C['Q']}
        r = A.opensees(M, W, solve.stub_points(M, W), False, None)
        o = solve.sag({**M, 'spans': [s]}, solve.shape(M, r, W))[s['id']]
        q, I = abs(float(W[a['element']][2])) * a['n'][2], M['sections'][next(e['profile'] for e in M['elements'] if e['id'] == a['element'])]['Iy']
        k = abs(o['v'][0]) / (q * s['L']**4 / (E * I))
        self.assertGreater(k, 1 / 384)

    def test_weak_axis(self):
        """מומנטי קצה בציר החלש, עם קצה אחד רתום: הצד הנכון והמיקום הנכון, 0.4215L מהפרק"""
        for ri, rj, k, at in (('', '', 1 / 384, .5), ('My,Mz', '', .0054161, .4215), ('', 'My,Mz', .0054161, .5785)):
            for o in self.sag(*self.one(ri, rj, [1] * 6, [1] * 6, [0, 0, -1], [0, 1, 0])):
                self.assertAlmostEqual(o['s']['v'][0] / (-k * self.L**4 / self.EIz), 1, delta=5e-3)
                self.assertAlmostEqual(o['s']['v'][1] / self.L, at, delta=.03)

    def test_post(self):
        """עמוד: הכיפוף יחסית לקו מהבסיס לראש, וההיסט של הראש בנפרד. זיז עם כוח בראש: PL³/3EI, והכיפוף 0.06415 PL³/EI"""
        for fb, load, bow, top in (([1, 1, 1, 0, 0, 0], 'w', 5 / 384, 0), ([0] * 6, 'P', .06415, 1 / 3)):
            M = model({'a': [0, 0, 0], 'b': [0, 0, self.L]}, [('1', 'B', 'a', 'b', X, '' if top else 'My,Mz', '', 'frame')], [('a', [1] * 6), ('b', fb)] if load == 'w' else [('a', [1] * 6)])
            M['spans'] = [dict(id='s', role='column', els=[dict(id='1', dir=1)], tip=None, L=self.L)]
            W, P = ({'1': np.array([2., 0, 0])}, {}) if load == 'w' else ({}, {'b': np.array([2000., 0, 0])})
            q = 2 * self.L**4 / self.EI if load == 'w' else 2000 * self.L**3 / self.EI
            for n, e in ENGINES.items():
                with self.subTest(n + load):
                    o = solve.sag(M, solve.shape(M, e(M, W, P, False, None), W))['s']
                    self.assertAlmostEqual(o['r'][0], bow * q, delta=.01 * bow * q)
                    self.assertAlmostEqual(o['top'][0], top * q, delta=.02)

    def test_shed_mesh(self):
        """סככה שלמה: השקיעה מהנוסחה בתוך כל רכיב, מול חלוקה לשמונה שבה נקראות רק תזוזות הצמתים, במנוע השני"""
        M = shed()
        cases, J, _, _ = LD.build(M)
        R, W = copy.deepcopy(M), solve.factored(cases, J['S6']['factors'])
        P = solve.stub_points(M, W)
        r, act, _ = solve.tension_only(A.opensees, M, W, P, False, None)
        o = solve.sag(M, solve.shape(M, r, W))
        R['elements'], w, mid, n = [], {}, {}, 8
        for e in M['elements']:
            if e['kind'] != 'frame':
                R['elements'].append({x: y for x, y in e.items() if x != '_ax'})
                w[e['id']] = W[e['id']]
                continue
            p, q = (np.array(M['nodes'][e[k]], float) for k in 'ij')
            ids = [e['i'], *(f'{e["id"]}~{k}' for k in range(1, n)), e['j']]
            mid[e['id']] = ids
            for k in range(1, n):
                R['nodes'][ids[k]] = list(p + (q - p) * k / n)
            for k in range(n):
                R['elements'].append({**{x: y for x, y in e.items() if x != '_ax'}, 'id': f'{e["id"]}/{k}', 'i': ids[k], 'j': ids[k + 1], 'relI': '' if k else e['relI'], 'relJ': '' if k < n - 1 else e['relJ']})
                w[f'{e["id"]}/{k}'] = W[e['id']]
        d = A.pynite(R, w, P, False, act)['d']
        for s in M['spans']:
            X_ = [np.array([(R['nodes'][k], d[k]) for k in mid[q['id']]][::q['dir']]) for q in s['els']]
            Y = np.vstack(X_)
            p, u = Y[:, 0], Y[:, 1]
            ax = (p[-1] - p[0]) / np.linalg.norm(p[-1] - p[0])
            t = (p - p[0]) @ ax / np.linalg.norm(p[-1] - p[0])
            g = u - u[0] - np.outer(t, u[-1] - u[0])
            g = g - np.outer(g @ ax, ax)
            top = np.linalg.norm(g, axis=1).max()
            self.assertAlmostEqual(o[s['id']]['r'][0], top, delta=max(.15, .02 * top), msg=s['id'])

    def test_first_order(self):
        """שירות מחושב בסדר ראשון. בסככת ברירת המחדל הסגורה, בכל צירופי השירות, הפער מסדר שני עד 4% בשקיעת קורות, ובהיסט הוא מגדיל עד 3%"""
        M = shed()
        cases, J, _, _ = LD.build(M)
        for n in (k for k, c in J.items() if c['kind'] == 'sls' and not c['only']):
            W = solve.factored(cases, J[n]['factors'])
            P = solve.stub_points(M, W)
            a, act, _ = solve.tension_only(A.opensees, M, W, P, False, None)
            b = A.pynite(M, W, P, True, act)
            x, y = (solve.sag(M, solve.shape(M, r, W)) for r in (a, b))
            for s in M['spans']:
                if s['role'] in ('rafter', 'beam') and abs(x[s['id']]['v'][0]) > s['L'] / 1000:
                    self.assertLess(abs(y[s['id']]['v'][0] / x[s['id']]['v'][0] - 1), .04, (n, s['id']))
            top = [max(o[s['id']]['top'][0] / s['L'] for s in M['spans'] if s['role'] == 'column') for o in (x, y)]
            self.assertLess(top[1] / top[0] - 1, .03, n)  # בעקירה סדר שני מקטין את ההיסט, עד 7%. רק הגדלה היא לצד המסוכן


class Stays(unittest.TestCase):
    """כוח האגף הלחוץ על הפטות והקשירה, EN 1993-1-1 5.3.3. ממצאי ביקורת F-03 ו-F-05"""

    def loads(self, M):
        cases, J, _, _ = LD.build(M)
        W = solve.factored(cases, J['U1']['factors'])
        return W, solve.stub_points(M, W)

    def test_hand(self):
        """קשירה קשיחה כמעט לגמרי: q = 8·N·e0/L², בלי δq. הסכום מתאפס, וכל נקודה מקבלת את האורך שלה"""
        M = shed()
        W, P = self.loads(M)
        r = A.opensees(M, W, P, False, None)
        F, _, bow = solve.flange_forces(M, lambda *a: dict(r, d={k: [0, 0, 0] for k in M['nodes']}), r, W, P, None, 1)
        self.assertEqual(bow, 0)
        np.testing.assert_allclose(sum(F.values()), 0, atol=1e-6)
        s = next(s for s in M['stays'] if s['role'] == 'rafter' and s['id'].startswith('S1/F2'))
        self.assertFalse(s['both'])
        F2 = solve.member_forces(M, r, W)  # My חיובי: מתיחה בגב. הפטות על הגב, ולכן הן מחזיקות אותו כשהוא לחוץ
        N = max(-m[6 * i + 4] * 1e6 / s['h'] - m[6 * i] * 1e3 / 2 for k in ('S1/F2.RL0', 'S1/F2.RR0') for x, m in [F2[k]] for i in range(len(x)) if i % 3 != 1)
        q = 8 * N * math.sqrt(.75) * s['L'] / 500 / s['L']**2
        got = sum(float(F[p['node']] @ np.array(s['dir'])) for p in s['pts'])
        self.assertAlmostEqual(got / (q * s['L']), 1, delta=1e-4)

    def test_chord(self):
        """חגורת מסבך נלחצת כולה: q = 8·N·e0/L² עם N מלא, ולא חצי כמו באגף של קורה"""
        L, n, N = 12000., 4, 200e3
        nodes = {f'p{i}': [L * i / n, 0, 0] for i in range(n + 1)}
        M = model(nodes, [(f'T#{i + 1}', 'B', f'p{i}', f'p{i + 1}', Z, '', '', 'frame') for i in range(n)], [('p0', [1, 1, 1, 1, 0, 0]), (f'p{n}', [0, 1, 1, 1, 0, 0])])
        M['stays'] = [dict(id='T', role='chord', els=[dict(id=f'T#{i + 1}', side=1) for i in range(n)], both=False, h=114, L=L, dir=[0, 1, 0], pts=[dict(node=f'p{i}', s=L * i / n) for i in range(1, n)], ends=['p0', f'p{n}'], m=2)]
        P = {f'p{n}': np.array([-N, 0, 0])}
        r = A.opensees(M, {}, P, False, None)
        F, _, _ = solve.flange_forces(M, lambda *a: dict(r, d={k: [0, 0, 0] for k in nodes}), r, {}, P, None, 1)
        self.assertAlmostEqual(sum(F[f'p{i}'][1] for i in range(1, n)), 8 * N * math.sqrt(.75) * L / 500 / L, delta=1e-3)
        np.testing.assert_allclose(sum(F.values()), 0, atol=1e-6)

    def test_missing_bracing(self):
        """בלי אלכסוני גג אין מה שיחזיק את האגפים: הצירוף נכשל ואינו מוסר כוחות. לפני התיקון הוא עבר"""
        M = shed()
        roof = {e['id'] for e in M['elements'] if e['role'] == 'brace' and '/BRL' in e['id'] or '/BRR' in e['id']}
        self.assertTrue(roof)
        M['elements'] = [e for e in M['elements'] if e['id'] not in roof]
        W, P = self.loads(M)
        r = A.opensees(M, W, P, False, None)
        with self.assertRaisesRegex(A.NoConvergence, '5.3.3'):
            solve.flange_forces(M, A.opensees, r, W, P, None, 1)


class Hang(unittest.TestCase):
    """מוטות תלייה לפטות קיר, מול חישוב ידני: המוט הוא סמך אמצעי, ולכן נושא 5/8 מהעומס של כל פטה"""

    def pull(self, wall, parts):
        M = saved('hang')
        G = [e for e in M['elements'] if e['role'] == 'girt' and any(e['member'].startswith(w) for w in parts)]
        N = M['nodes']
        lo, hi = wall
        G = [e for e in G if all(lo - 1 < N[e[k]][0 if parts[0].startswith('S1/H') else 1] < hi + 1 for k in 'ij')]
        W = {e['id']: np.array([0, 0, -1.0]) for e in G}
        rows = len({e['member'] for e in G})
        r = [k(M, W, {}, False, None) for k in (A.opensees, A.pynite)]
        self.assertFalse(solve.compare(M, *r)[1])
        return M, rows, r[0]['f']

    def test_gable(self):
        """חזית: הכול נתלה על קורת הגג"""
        M, n, f = self.pull((0, 6000), ['S1/H0.'])
        e = next(x for x in M['elements'] if x['member'] == 'S1/HH0.L.T')
        self.assertAlmostEqual(abs(f[e['id']][0]) / (n * .625 * 6000), 1, delta=.05)

    def test_long_wall(self):
        """קיר אורך: שני האלכסונים נושאים יחד את כל המשקל שבאמצע המרווח"""
        M, n, f = self.pull((0, 6000), ['S1/W0.'])
        V = 0
        for k in ('DA', 'DB'):
            e = next(x for x in M['elements'] if x['member'] == f'S1/HW0.0.{k}')
            a, b = (np.array(M['nodes'][e[q]]) for q in 'ij')
            N = abs(f[e['id']][0])
            self.assertGreater(N, 0)
            V += N * abs(b - a)[2] / np.linalg.norm(b - a)
        self.assertAlmostEqual(V / (n * .625 * 6000), 1, delta=.07)


class Bases(unittest.TestCase):
    """בסיס שאינו פרק: קפיץ בכל בסיס, בצירופים שמסומנים r"""

    def test_hand(self):
        """עמוד עם קפיץ S בבסיס וסמך צידי בראש, עומס אחיד w: M = (wL²/8)/(1+3EI/SL). הקצה הראשון משמש כקטע הקפיץ"""
        S, L, w, l = 2e10, 6000., 5., 10.
        M = model({'a': [0, 0, 0], 'm': [0, 0, l], 'b': [0, 0, L]}, [('1', 'B', 'a', 'm', [1, 0, 0], '', '', 'frame'), ('2', 'B', 'm', 'b', [1, 0, 0], '', '', 'frame')], [('a', [1, 1, 1, 0, 0, 1]), ('b', [1, 1, 0, 0, 0, 0])])
        M['sections'] = {**SEC, 'B~b': {**SEC['B'], 'Iy': S * l / A.E}}
        M['bases'] = [dict(joint='a', node='a', element='1', at='i', profile='B~b')]
        W = {'1': np.array([w, 0, 0]), '2': np.array([w, 0, 0])}
        R = solve.stiff_bases(M)
        exact = w * L**2 / 8 / (1 + 3 * A.E * SEC['B']['Iy'] / (S * L))
        for n, e in ENGINES.items():
            with self.subTest(n):
                self.assertAlmostEqual(abs(e(R, W, {}, False, None)['f']['1'][4]) / exact, 1, delta=.01)
                self.assertAlmostEqual(e(M, W, {}, False, None)['f']['1'][4], 0, delta=1)
        self.assertEqual(M['supports'][0]['fix'], [1, 1, 1, 0, 0, 1])

    def test_shed(self):
        """בסככה: הבסיס מקבל מומנט רק בצירופי r. בכבידה גם המומנט בברך גדל, ולכן פרק לבדו אינו חסם"""
        M = shed()
        cases, J, _, _ = LD.build(M)
        self.assertEqual(sum(c['base'] for c in J.values()), sum(c['kind'] == 'uls' and not c['only'] and not c['base'] for c in J.values()))
        W = solve.factored(cases, J['U1']['factors'])
        P = solve.stub_points(M, W)
        pin, rock = (A.opensees(m, W, P, True, None) for m in (M, solve.stiff_bases(M)))
        base, knee = ([e for e in M['ends'] if t(e)] for t in (lambda e: e['joint'] == 'S1/F2.C0:a', lambda e: e['joint'] == 'S1/F2.RL0:a'))
        m = [abs(solve.end_forces({**M, 'ends': k}, r)[0]['My']) for k in (base, knee) for r in (pin, rock)]
        self.assertLess(m[0], .01)
        self.assertGreater(m[1], 5)
        self.assertGreater(m[3], m[2])


class Lines(unittest.TestCase):
    """קווי הקשירה של האגף החופשי: אינם נספרים בשלד, והכוח שנכפה עליהם נמסר להם בלבד"""

    def test_split(self):
        M = saved('knee')
        lone = {e['member'] for e in M['elements'] if e['role'] == 'line'}
        self.assertGreater(len(lone), 100)
        B = solve.without_lines(M)
        self.assertFalse(lone & ({e['member'] for e in B['elements']} | {e['member'] for e in B['ends']} | set(B['track'])))
        cases, J, _, _ = LD.build(M)
        W = solve.factored(cases, J['U2']['factors'])
        full, base = A.opensees(M, W, solve.nodal(M, W), False, None), A.opensees(B, {e['id']: W[e['id']] for e in B['elements'] if e['id'] in W}, solve.nodal(B, W), False, None)
        # המשקל של המוטות לא הלך לאיבוד
        z = [sum(v[2] for v in r['r'].values()) for r in (full, base)]
        self.assertAlmostEqual(z[0] / z[1], 1, delta=1e-6)
        # עם המוטות השלד קשיח יותר. לכן ההיסט נמדד בלעדיהם
        top = [max(np.linalg.norm(np.array(r['d'][c['top']])[:2]) for c in M['columns']) for r in (full, base)]
        self.assertLess(top[0], .95 * top[1])

    def test_run(self):
        """צירופי k נמסרים רק למוטות האלה, והם אינם מקבלים שום צירוף אחר"""
        M = saved('knee')
        lone = {e['member'] for e in M['elements'] if e['role'] == 'line'}
        keep = {'U2', 'U2k', 'S2'}
        M['combos'] = [c for c in M['combos'] if c['id'] in keep]
        build = LD.build

        def few(m):
            a, b, c, d = build(m)
            return a, {k: v for k, v in b.items() if k in keep}, c, d
        LD.build = few
        try:
            R = solve.run(M)
        finally:
            LD.build = build
        self.assertEqual(R['report']['status'], 'ok', R['report']['reasons'])
        self.assertEqual({e['combo'] for e in R['ends'] if e['member'] in lone}, {'U2k'})
        self.assertEqual({e['combo'] for e in R['ends'] if e['member'] not in lone}, {'U2'})
        self.assertGreater(max(abs(e['N']) for e in R['ends'] if e['member'] in lone), 1)

    def test_tied(self):
        """החלטת המתכנן לספור את הקווים: הם בשלד בצירופי ההרס ומקבלים משם כוח. ההיסט עדיין נמדד בלעדיהם"""
        M = saved('knee')
        lone = {e['member'] for e in M['elements'] if e['role'] == 'line'}
        cases, combos, _, _ = LD.build(M)
        jobs = [j for j in solve.expand(combos) if j[0] in ('U2', 'S2')]
        self.assertEqual(len(jobs), 2)
        roof = {e[k] for e in M['elements'] if e['role'] == 'purlin' for k in 'ij'}
        tied = {e['member'] for e in M['elements'] if e['role'] == 'line' and {e['i'], e['j']} & roof}
        self.assertTrue(tied and lone - tied)
        out = {t: solve.cases_of({**M, 'tied': sorted(tied) if t else []}, cases, jobs, A.opensees, A.pynite) for t in (False, True)}
        for t, (rows, ends, status, _, _) in out.items():
            self.assertEqual(status, 'ok', rows)
            self.assertEqual(lone & {e['member'] for e in ends if e['combo'] == 'U2'}, tied if t else set())
        self.assertEqual(*[next(r['drift'] for r in out[t][0] if r['id'] == 'S2') for t in out])


class Split(unittest.TestCase):
    """חלוקה לליבות אינה משנה דבר בתוצאה"""

    def test_same(self):
        out = []
        for w in ('1', '2'):
            with mock.patch.dict(os.environ, K27_WORKERS=w):
                M = shed()
                keep = {k: None for k in [c['id'] for c in M['combos']][:22] + ['S1', 'S2', 'S3', 'S4']}
                M['combos'] = [c for c in M['combos'] if c['id'] in keep]
                build = LD.build
                with mock.patch.object(LD, 'build', lambda m: (lambda a, b, c, d: (a, {k: v for k, v in b.items() if k in keep or k == 'U1'}, c, d))(*build(m))):
                    out.append(json.dumps(solve.run(M)))
        self.assertEqual(*out)
        self.assertEqual(json.loads(out[0])['report']['status'], 'ok')

    def test_blocked(self):
        """מחשב שחוסם תהליכי משנה: אותו חישוב בתהליך אחד"""
        M = Run().calm()
        with mock.patch.object(solve, 'cores', lambda n: 2), mock.patch.object(solve, 'spread', side_effect=OSError):
            self.assertEqual(solve.run(M)['report']['status'], 'ok')


class Run(unittest.TestCase):
    def calm(self):
        M = shed()
        M['actions']['wind'] = False
        M['combos'] = [c for c in M['combos'] if not any(k[0] == 'W' for k in c['factors'])]
        return M

    def test_shed(self):
        """הסככה המלאה, עם רוח: הכול מתכנס, המנועים מסכימים, וכל מחבר מקבל את כל הצירופים"""
        M = shed()
        R = solve.run(M)
        self.assertEqual(R['report']['status'], 'ok', R['report']['reasons'])
        uls = [c['id'] for c in R['report']['combos'] if c['kind'] == 'uls']
        role, only = {e['member']: e['role'] for e in M['elements']}, {c['id']: c.get('only') for c in M['combos']}
        self.assertTrue(all(c['residual'] < .01 for c in R['report']['combos']))
        self.assertEqual([R[k] for k in ('modelKey', 'loadsKey', 'inputKey')], [M[k] for k in ('modelKey', 'loadsKey', 'inputKey')])
        self.assertEqual([c['id'] for c in R['report']['combos']], [c['id'] for c in M['combos']])
        self.assertEqual({(e['joint'], e['member'], e['combo']) for e in R['ends']}, {(e['joint'], e['member'], c) for e in M['ends'] for c in uls if not only[c] or role[e['member']] in ('purlin', 'girt', 'hang')})
        self.assertEqual(len(R['ends']), len({(e['joint'], e['member'], e['combo']) for e in R['ends']}))
        # רוח לאורך: עמודי החזית נשענים על הקשירה. לפני התיקון ההיסט היה 1/28.5. הסף הוא זקיף לשינוי לא מכוון, ולא גבול תכן: היום 1/289, אחרי שכל רוח החזית נכללת
        self.assertLess(max(c['drift'] for c in R['report']['combos'] if c['kind'] == 'sls' and 'רוח Y' in c['text']), 1 / 280)
        g = [e for e in R['ends'] if e['combo'] == 'U1X+' and e['member'].startswith('S1/F2.R')]
        self.assertTrue(all(e['N'] < 0 for e in g))

    def test_plan(self):
        """רשימת הצירופים של התוכנה זהה לזו שהמנוע בונה לבדו, בכל שיפוע ובכל שילוב עומסים. הקובץ נוצר ונבדק ב-tests/contract.test.ts"""
        with open(os.path.join(HERE, 'plans.json'), encoding='utf-8') as f:
            plans = json.load(f)
        self.assertGreater(len(plans), 20)
        for q in plans:
            with self.subTest(**q['actions'], slope=q['slope'], roof=q['roof']):
                M = saved(q['roof'])
                M['actions'].update(q['actions'])
                M['shapes'][0]['slope'] = q['slope']
                M['combos'] = q['combos']
                jobs = solve.expand(LD.build(M)[1])
                solve.check_plan(M, jobs)
                self.assertEqual([n for n, _, _ in jobs], [c['id'] for c in q['combos']])

    def test_factors(self):
        """כל מקדם משפיע על העומסים או על הצירופים, ומקדם חסר או פגום עוצר. אין ערך חלופי במנוע"""
        def out(M):
            c, j, _, _ = LD.build(M)
            r = dict(f={e['id']: [1e4] + [0] * 5 + [-1e4] + [0] * 5 for e in M['elements']})
            return json.dumps([{k: {e: [round(float(x), 9) for x in w] for e, w in v.items()} for k, v in c.items()}, j, {k: list(v) for k, v in solve.imperfection(M, r, 'X', 1).items()}])
        M = shed()
        M['actions']['snow'] = 0.4
        base = out(M)
        for k, (lo, hi) in LD.FACTORS.items():
            with self.subTest(k):
                M['factors'][k], v = (lo + hi) / 2 + 0.013 * (hi - lo) if k != 'cpiS' else -0.5, M['factors'][k]
                self.assertNotEqual(out(M), base)
                for bad in (None, 'x', float('nan'), hi + 1, True):
                    M['factors'][k] = bad
                    with self.assertRaises(LD.LoadError):
                        LD.build(M)
                M['factors'].pop(k)
                with self.assertRaises(LD.LoadError):
                    LD.build(M)
                M['factors'][k] = v
        self.assertEqual(out(M), base)

    def test_library(self):
        """הערכים שמסומנים בקטלוג "הוצלב עם הספרייה" זהים לאלה שבקובצי eurocodepy"""
        import eurocodepy
        D = os.path.join(os.path.dirname(eurocodepy.__file__), 'data')
        with open(os.path.join(D, 'action_factors.json'), encoding='utf-8') as f:
            A = json.load(f)['Actions']
        with open(os.path.join(D, 'eurocodes.json'), encoding='utf-8') as f:
            E = json.load(f)['Eurocodes']
        want = dict(Gsup=A['permanent']['gamma_unf'], Ginf=A['permanent']['gamma_fav'], Q=A['wind']['gamma_unf'], psiW=A['wind']['psi0'], psiS=A['snow']['<=1000']['psi0'],
                    rho=E['Loads']['Wind']['rho'], cdir=E['Loads']['Wind']['locale']['EU']['c_dir'], mu1=E['Loads']['Snow']['locale']['EU']['mu1']['value'][0])
        F = shed()['factors']
        self.assertEqual({k: F[k] for k in want}, want)
        self.assertEqual(E['Materials']['Concrete']['Parameters']['gamma_cc'], 1.5)

    def test_plan_refused(self):
        for f in (lambda c: c.pop(), lambda c: c.clear(), lambda c: c[0].update(id='U99'), lambda c: c[0]['factors'].update(G=1.2)):
            M = shed()
            f(M['combos'])
            with self.assertRaises(LD.LoadError):
                solve.run(M)

    def test_mismatch(self):
        def off(*a):
            r = A.pynite(*a)
            r['f'] = {k: [x * 1.05 for x in v] for k, v in r['f'].items()}
            return r
        R = solve.run(self.calm(), second=off)
        self.assertEqual((R['report']['status'], R['ends']), ('mismatch', []))

    def test_weak_gable_post(self):
        """עמוד חזית IPE200 קורס הצידה מעומס שמופעל מחוץ לצירו. ההודעה אומרת איזה אלמנט, ואין כוחות"""
        M = shed()
        for e in M['elements']:
            if e['member'].startswith('S1/G'):
                e['profile'] = 'P'
        M['sections']['P'] = dict(A=2850, Iy=1943e4, Iz=142.1e4, It=6.945e4)
        cases, combos, _, _ = LD.build(M)
        W = solve.factored(cases, combos['U36']['factors'])
        P = solve.stub_points(M, W)
        _, act, _ = solve.tension_only(A.pynite, M, W, P, False, None)
        with self.assertRaises(A.NoConvergence) as x:
            A.pynite(M, W, P, True, act)
        self.assertIn('S1/G', str(x.exception))

    def test_no_convergence(self):
        n = [0]

        def bad(*a):
            n[0] += a[3] is False and a[4] is None  # הפתרון הראשון של כל צירוף הרס
            if n[0] == 2 and a[4] is None:
                raise A.NoConvergence('בדיקה')
            return A.opensees(*a)
        R = solve.run(self.calm(), main=bad)
        bad = [c['id'] for c in R['report']['combos'] if not c['ok']]
        self.assertEqual((R['report']['status'], len(bad)), ('failed', 1))
        # הצירוף שנכשל אינו מוסר דבר, וכל האחרים נמסרים בדיוק כמו בהרצה מלאה
        full, n = solve.run(self.calm()), bad[0]
        self.assertEqual(R['ends'], [e for e in full['ends'] if e['combo'] != n])
        self.assertEqual(R['members'], {k: dict(x=v['x'], f={c: f for c, f in v['f'].items() if c != n}) for k, v in full['members'].items()})

    def test_culprit(self):
        """כשל של קריסה אומר איזה אלמנט קרס, גם בנתון ולא רק בטקסט"""
        def second(*a):
            raise A.NoConvergence('קרס', 'S1/F1.RL0')
        R = solve.run(self.calm(), second=second)
        bad = [c for c in R['report']['combos'] if not c['ok']]
        self.assertTrue(bad and all(c['member'] == 'S1/F1.RL0' for c in bad))
        self.assertEqual(R['ends'], [])

    def test_cancel(self):
        with self.assertRaises(InterruptedError):
            solve.run(self.calm(), cancelled=lambda: True)

    def test_crossing(self):
        M = self.calm()
        e = M['elements'][0]
        M['nodes']['XX'] = [(a + b) / 2 for a, b in zip(M['nodes'][e['i']], M['nodes'][e['j']])]
        with self.assertRaises(LD.LoadError):
            solve.run(M)
        M['links'].append(dict(id='LX', i=e['i'], j='XX'))  # זרוע מקצה האלמנט לאורכו: מחובר, ולכן תקין
        self.assertEqual([k for k, _ in A.crossing_nodes(M) if k == 'XX'], [])


class Windows(unittest.TestCase):
    def test_start(self):
        """start.bat: דורש 3.12, בודק שהמנוע נטען לפני שההתקנה מסומנת כתקינה, ושורותיו בפורמט של Windows"""
        with open(os.path.join(HERE, '..', 'start.bat'), 'rb') as f:
            b = f.read()
        self.assertEqual(b.count(b'\n'), b.count(b'\r\n'))
        t = b.decode('ascii')
        self.assertIn('py -3.12', t)
        self.assertLess(t.index('import openseespy.opensees'), t.index('echo ok>'))
        labels = {x[1:].strip() for x in t.splitlines() if x.startswith(':')}
        self.assertTrue({w.split()[0] for x in t.splitlines() for w in x.split('goto ')[1:]} <= labels)


class Service(unittest.TestCase):
    def test_http(self):
        import server
        s = server.serve(0, os.path.join(HERE, 'test_engine.py'))
        threading.Thread(target=s.serve_forever, daemon=True).start()
        u = f'http://127.0.0.1:{s.server_address[1]}'

        def call(path, body=None, **h):
            try:
                with urllib.request.urlopen(urllib.request.Request(u + path, body, h)) as r:
                    return r.status, r.read()
            except urllib.error.HTTPError as x:
                return x.code, x.read()
        J = {'Content-Type': 'application/json'}
        try:
            self.assertEqual(call('/api/health')[0], 200)
            self.assertEqual(call('/api/health', Host='evil.example')[0], 403)
            self.assertEqual(call('/api/run', b'{}', Origin='http://evil.example', **J)[0], 403)
            self.assertEqual(call('/api/run', b'{}', **{'Content-Type': 'text/plain'})[0], 415)
            self.assertEqual(call('/api/run', b'[1]', **J)[0], 400)
            self.assertEqual(call('/../server.py')[0], 404)
            self.assertEqual(call('/api/result')[0], 409)
            self.assertEqual(call('/api/run', b'{}', **J)[0], 202)
            for _ in range(200):
                j = json.loads(call('/api/job')[1])
                if j['state'] != 'running':
                    break
                threading.Event().wait(.05)
            self.assertEqual(j['state'], 'error')
            self.assertIn('k27-model/5', j['error'])
        finally:
            s.shutdown()
            s.server_close()



class Floors(unittest.TestCase):
    def test_reactions(self):
        """סכום התגובות שווה למשקל הפלדה ולעומסי הרצפה, והצירופים זהים לאלה שהתוכנה בנתה"""
        M = saved('floor')
        R = solve.run(M)
        self.assertEqual(R['report']['status'], 'ok', R['report']['reasons'])
        self.assertEqual([c['id'] for c in R['report']['combos']], [c['id'] for c in M['combos']])
        area = sum(a['width'] * math.dist(a['from'], a['to']) for a in M['areas'] if a['kind'] == 'floor') / 1e6
        self.assertAlmostEqual(area, 11 * 5.5, 3)
        steel = sum(M['sections'][e['profile']]['A'] * math.dist(M['nodes'][e['i']], M['nodes'][e['j']]) for e in M['elements']) * 78.5e-9
        sup = {s['joint'] for s in M['supports']}
        for c in M['combos']:
            got = -sum(e['N'] for e in R['ends'] if e['combo'] == c['id'] and e['joint'] in sup)
            if c['kind'] == 'uls':
                self.assertAlmostEqual(got, c['factors'].get('G', 0) * (steel + 2.5 * area) + c['factors'].get('P', 0) * 3 * area, 2)


if __name__ == '__main__':
    unittest.main()
