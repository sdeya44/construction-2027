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
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
import adapters as A  # noqa: E402
import loads as LD  # noqa: E402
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
        self.assertEqual(len(R['ends']), len(uls) * len(M['ends']))
        self.assertTrue(all(c['residual'] < .01 for c in R['report']['combos']))
        self.assertEqual([R[k] for k in ('modelKey', 'loadsKey', 'inputKey')], [M[k] for k in ('modelKey', 'loadsKey', 'inputKey')])
        self.assertEqual([c['id'] for c in R['report']['combos']], [c['id'] for c in M['combos']])
        self.assertEqual({(e['joint'], e['member'], e['combo']) for e in R['ends']}, {(e['joint'], e['member'], c) for e in M['ends'] for c in uls})
        # רוח לאורך: עמודי החזית נשענים על הקשירה. לפני התיקון ההיסט היה 1/28.5
        self.assertLess(max(c['drift'] for c in R['report']['combos'] if c['kind'] == 'sls' and 'רוח Y' in c['text']), 1 / 300)
        g = [e for e in R['ends'] if e['combo'] == 'U1X+' and e['member'].startswith('S1/F2.R')]
        self.assertTrue(all(e['N'] < 0 for e in g))

    def test_plan(self):
        """רשימת הצירופים של התוכנה זהה לזו שהמנוע בונה לבדו, בכל שיפוע ובכל שילוב עומסים. הקובץ נוצר ונבדק ב-tests/contract.test.ts"""
        with open(os.path.join(HERE, 'plans.json'), encoding='utf-8') as f:
            plans = json.load(f)
        self.assertGreater(len(plans), 20)
        for q in plans:
            with self.subTest(**q['actions'], slope=q['slope']):
                M = shed()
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
            n[0] += 1
            if n[0] == 9:
                raise A.NoConvergence('בדיקה')
            return A.opensees(*a)
        R = solve.run(self.calm(), main=bad)
        self.assertEqual((R['report']['status'], R['ends']), ('failed', []))
        self.assertEqual(sum(not c['ok'] for c in R['report']['combos']), 1)

    def test_cancel(self):
        with self.assertRaises(InterruptedError):
            solve.run(self.calm(), cancelled=lambda: True)

    def test_crossing(self):
        M = self.calm()
        e = M['elements'][0]
        M['nodes']['XX'] = [(a + b) / 2 for a, b in zip(M['nodes'][e['i']], M['nodes'][e['j']])]
        with self.assertRaises(LD.LoadError):
            solve.run(M)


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
            self.assertIn('k27-model/4', j['error'])
        finally:
            s.shutdown()
            s.server_close()


if __name__ == '__main__':
    unittest.main()
