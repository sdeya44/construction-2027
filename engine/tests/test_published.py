"""python -m unittest discover -s engine/tests
מסגרת שלמה מול דוגמה מפורסמת: SCI P397, Elastic Design of Single-Span Steel Portal Frame Buildings, נספח D. מהמקור מועתקים קלט ותוצאות בלבד."""
import math
import os
import sys
import unittest
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import adapters as A  # noqa: E402
import loads as LD  # noqa: E402

ENGINES = {'OpenSees': A.opensees, 'PyNite': A.pynite}
H, S, T = 13100.0, 30000.0, math.radians(6)
COL, RAF = dict(A=15900, Iy=118000e4, Iz=4380e4, It=116e4), dict(A=12900, Iy=61500e4, Iz=2690e4, It=101e4)


def haunch(d):
    """533x210x101 עם גזיר מאותו פרופיל בעומק d מתחתיו"""
    w, t, b = 10.8, 17.4, 210
    P = [(RAF['A'], 0, RAF['Iy']), (w * max(d - t, 0), 268 + max(d - t, 0) / 2, w * max(d - t, 0)**3 / 12), (b * min(t, d), 268 + d - t / 2, 0)]
    a = sum(p[0] for p in P)
    z = sum(p[0] * p[1] for p in P) / a
    return {**RAF, 'A': a, 'Iy': sum(p[2] + p[0] * (p[1] - z)**2 for p in P)}


def frame(deep=True):
    """ציר הקורה חסום לצד בכל צומת. הברך: 2.74 מ׳ מפני העמוד, עומק 532 מתחת לקורה"""
    N, E, sec = {}, [], {'C': COL, 'R': RAF}
    left = [0, *(339 + 274 * i for i in range(11)), *np.linspace(3079, S / 2, 9)[1:]]
    for i, z in enumerate((0, 6000, H - 1060, H)):
        N[f'L{i}'], N[f'R{i}'] = [0, 0, z], [S, 0, z]
    for i, x in enumerate(left[1:], 1):
        N[f'l{i}'] = [x, 0, H + x * math.tan(T)]
        if x < S / 2 - 1:
            N[f'r{i}'] = [S - x, 0, H + x * math.tan(T)]
    last = len(left) - 1
    N[f'r{last}'] = N[f'l{last}']
    del N[f'r{last}']
    el = lambda i, p, a, b, w: E.append(dict(id=i, member=i, role='', profile=p, i=a, j=b, web=w, relI='', relJ='', kind='frame'))
    for s in 'LR':
        for i in range(3):
            el(f'{s}{i}', 'C', f'{s}{i}', f'{s}{i + 1}', [1, 0, 0])
        for i in range(last):
            d = 532 * (1 - ((left[i] + left[i + 1]) / 2 - 339) / 2740) if 0 < i < 11 else 532 if i == 0 else 0
            d = d if deep else 0
            p = f'H{i}' if d > 1 else 'R'
            if d > 1:
                sec[p] = haunch(d)
            q = s.lower()
            a, b = f'{s}3' if i == 0 else f'{q}{i}', f'l{last}' if i == last - 1 else f'{q}{i + 1}'
            el(f'{q}{i}', p, a, b, [0, 0, 1])
    sup = [dict(node=k, joint=k, fix=[1, 1, 1, 0, 0, 1] if k in ('L0', 'R0') else [0, 1, 0, 0, 0, 0]) for k in N]
    return dict(nodes=N, sections=sec, links=[], supports=sup, elements=E)


def load(M, g, q):
    """עומס קבוע לאורך הקורה, עומס שימושי באופק. kN/m הוא N/mm"""
    return {e['id']: np.array([0, 0, -(g + q * math.cos(T) if e['profile'] != 'C' else 1.35 * 125.2 * 9.81e-3)]) for e in M['elements']}


class P397(unittest.TestCase):
    def setUp(self):
        self.M = frame()
        self.W = load(self.M, 1.35 * (4.4 + 101 * 9.81e-3), 1.5 * 4.8)

    def each(self, f):
        for n, e in ENGINES.items():
            with self.subTest(n):
                f(e)

    def near(self, v, ref, tol, what):
        self.assertLess(abs(v / ref - 1), tol, f'{what}: {v:.2f} מול {ref}')

    def test_first_order(self):
        def f(e):
            r = e(self.M, self.W, {}, False, None)
            self.near(r['r']['L0'][2] / 1e3, 241, .015, 'תגובה אנכית')
            self.near(r['r']['L0'][0] / 1e3, 74, .03, 'תגובה אופקית')
            self.near(max(-r['f'][f'l{i}'][0] if r['f'][f'l{i}'][0] < 0 else r['f'][f'l{i}'][0] for i in range(18)) / 1e3, 97, .03, 'כוח צירי בקורה')
            self.near(abs(r['f']['L2'][10]) / 1e6, 1101 / 1.12, .02, 'מומנט בראש העמוד, בלי מקדם ההגדלה')
        self.each(f)

    def test_sway(self):
        """הבסיס במקור: מוט נוסף, 0.1 מהאינרציה ו-0.75 מאורך העמוד, כלומר קפיץ 0.4·EI/H. המקור אינו אומר איך דומתה הברך, והתוצאה שלו בין מסגרת עם ברך לבלעדיה"""
        def sway(e, deep):
            M, c = frame(deep), 100.0
            M['sections']['B'] = {**COL, 'Iy': 0.4 * COL['Iy'] * c / H}
            for s, x in (('L', 0), ('R', S)):
                M['nodes'][f'{s}b'] = [x, 0, c]
                M['supports'].append(dict(node=f'{s}b', joint='', fix=[0, 1, 0, 0, 0, 0]))
                next(e for e in M['elements'] if e['id'] == f'{s}0')['i'] = f'{s}b'
                M['elements'].append(dict(id=f'{s}b', member=f'{s}b', role='', profile='B', i=f'{s}0', j=f'{s}b', web=[1, 0, 0], relI='', relJ='', kind='frame'))
            for q in M['supports']:
                if q['node'] in ('L0', 'R0'):
                    q['fix'] = [1] * 6
            return e(M, {}, {k: np.array([1205., 0, 0]) for k in ('L3', 'R3')}, False, None)['d']['L3'][0]

        def f(e):
            self.assertLess(sway(e, True), 7.2)
            self.assertGreater(sway(e, False), 7.2)
            self.assertLess(sway(e, False) / sway(e, True), 1.25)
        self.each(f)

    def test_without_haunch(self):
        """בלי קשיחות הברך המומנט בעמוד קטן מדי, לצד הלא בטוח. לכן היא במודל של התוכנה"""
        def f(e):
            a, b = (abs(e(M, load(M, 1.35 * (4.4 + 101 * 9.81e-3), 7.2), {}, False, None)['f']['L2'][10]) for M in (frame(), frame(False)))
            self.assertLess(b / a, .95)
        self.each(f)

    def test_second_order(self):
        """המקור מגדיל את כל המומנטים ב-1.12. חישוב מסדר שני מגדיל רק את מה שבאמת זז, ולכן התוצאה נמוכה יותר"""
        P = {k: np.array([700., 0, 0]) for k in ('L3', 'R3')}
        out = []

        def f(e):
            r = e(self.M, self.W, P, True, None)
            out.append(max(abs(r['f'][k][10]) for k in ('L2', 'R2')) / 1e6)
        self.each(f)
        self.assertLess(abs(out[0] / out[1] - 1), .01)
        for m in out:
            self.assertGreater(m, 1101 / 1.12)
            self.assertLess(m, 1101 * 1.005)


class Wind(unittest.TestCase):
    """רוח על מבנה סגור: Steel Buildings in Europe, Single-Storey Part 3 נספח B, ו-Multi-Storey Part 3 נספח A. מהמקור מועתקים קלט ותוצאות בלבד.
    במקור שני גגות של 16 מ' זה ליד זה, 14 מעלות, במקדמים של 15. כאן גג אחד של 32 מ' ב-15 מעלות: אותם b, d, h, e. נשווים המקומות שבהם המקדמים אינם תלויים במפתח השני"""

    def test_peak(self):
        self.assertAlmostEqual(LD.peak_pressure(26, 'III', 8, 1.25), .659, delta=.004)
        for z, q in ((10, .72), (15, .84), (20, .92), (25, 1.00), (35, 1.09)):
            self.assertAlmostEqual(LD.peak_pressure(26, 'III', z, 1.25), q, delta=.011)

    def net(self, case, at, cfr=.01):
        """הלחץ הניצב נטו בנקודה, kN/m2, והכוח במישור המשטח. at: (צד, x, y) במטרים"""
        c, s = math.cos(math.radians(15)), math.sin(math.radians(15))
        N = {'L': [-1, 0, 0], 'R': [1, 0, 0], 'F': [0, -1, 0], 'B': [0, 1, 0], 'r1': [-s, 0, c], 'r2': [s, 0, c]}
        area = lambda i, side, a, b: dict(surface=side, side=side, kind='roof' if side[0] == 'r' else 'wall', element=i, object='S', n=N[side], width=10., **{'from': [v * 1e3 for v in a], 'to': [v * 1e3 for v in b]})  # noqa: E731
        side, x, y = at
        run = (0, .01) if side[0] in 'LRr' else (.01, 0)
        # רצועות מלאות קובעות את מידות המבנה, והנקודה היא רצועה קצרה וצרה
        A_ = [area('a', 'L', (0, 0, 2), (0, 60, 2)), area('b', 'R', (32, 0, 2), (32, 60, 2)), area('p', side, (x, y, 2), (x + run[0], y + run[1], 2))]
        M = dict(areas=A_, shapes=[dict(object='S', slope=15, span=32e3, length=60e3, ridge=8e3, eave=8e3 - 16e3 * math.tan(math.radians(15)), cfr=cfr, ax=[1, 0, 0], ay=[0, 1, 0])])
        w, n = LD.wind_cases(M, .66, (.2, -.3))[0][case]['p'] / .01, np.array(N[side])
        return -float(w @ n), w - n * (w @ n)

    def test_gable_wind(self):
        """איורים B.6 ו-B.7"""
        for at, hi, lo in ((('F', 16, 0), .33, .66), (('B', 16, 60), -.33, 0), (('L', 0, 1), -.92, -.59), (('L', 0, 8), -.66, -.33), (('R', 32, 40), -.46, -.13),
                           (('r1', 1, .8), -.99, -.66), (('r1', 14, .8), -.99, -.66), (('r2', 20, 5), -.53, -.20), (('r2', 20, 30), -.46, -.13)):
            for tag, want in (('p', hi), ('s', lo)):
                self.assertAlmostEqual(self.net(f'WY+1{tag}', at)[0], want, delta=.006, msg=f'{at} {tag}')

    def test_side_wind(self):
        """איורים B.8 ו-B.9. שני מערכי הסימנים של המדרון שמול הרוח"""
        for at, hi, lo in ((('L', 0, 30), .33, .66), (('R', 32, 30), -.33, 0), (('F', 1, 0), -.92, -.59), (('F', 8, 0), -.66, -.33), (('B', 28, 60), -.46, -.13),
                           (('r1', .8, 2), -.73, -.40), (('r1', .8, 30), -.66, -.33), (('r1', 8, 30), -.33, 0)):
            for tag, want in (('p', hi), ('s', lo)):
                self.assertAlmostEqual(self.net(f'WX+1{tag}', at)[0], want, delta=.006, msg=f'{at} {tag}')
        for at in (('r1', .8, 2), ('r1', .8, 30), ('r1', 8, 30)):
            self.assertAlmostEqual(self.net('WX+3p', at)[0], 0, delta=.006)
            self.assertAlmostEqual(self.net('WX+3s', at)[0], .33, delta=.006)

    def test_friction(self):
        """סעיף 4: 2700 m2 מקבילים מול 448 ניצבים, חיכוך מ-32 מ' ועד 60, 8.316 kN. ברוח לרוחב אין"""
        x0 = LD.friction_start(2700, 448, 32, 60, 8)
        self.assertEqual(x0, 32)
        self.assertAlmostEqual(.01 * .66 * (60 - x0) * 2 * (6 + 8.25 * 2), 8.316, delta=.001)
        self.assertIsNone(LD.friction_start(448 + 1980, 720, 60, 32, 8))
        for at, on in ((('L', 0, 31), 0), (('L', 0, 33), 1), (('r2', 20, 31), 0), (('r2', 20, 33), 1)):
            np.testing.assert_allclose(self.net('WY+1p', at)[1], [0, .01 * .66 * on, 0], atol=1e-9)
            np.testing.assert_allclose(self.net('WY-1p'.replace('-', '−'), at)[1], [0, 0 if at[2] > 28 else -.01 * .66, 0], atol=1e-9)
        np.testing.assert_allclose(self.net('WY+1p', ('F', 16, 0))[1], 0, atol=1e-9)
        # אותו תנאי בתוכנה: tests/openwind.test.ts
        for (S, L, e, h), want in zip(((32, 60, 3.713, 8), (30, 72, 6.226, 7.538), (18, 24, 6, 6.9), (10, 20, 8, 8.5), (60, 60, 4, 5)), (True, True, False, False, True)):
            s = dict(span=S * 1e3, length=L * 1e3, eave=e * 1e3, ridge=h * 1e3, slope=math.degrees(math.atan((h - e) / (S / 2))))
            self.assertEqual(bool(LD.dragged(s)), want, (S, L))
        with self.assertRaisesRegex(LD.LoadError, 'חיכוך'):
            self.net('WY+1p', ('L', 0, 33), None)


# SX017a, Access Steel: מסבך גג 30 מ', 5 מעלות, כל 7.2 מ'. מוט, כוח בקבוע ושלג, כוח בקבוע ורוח. kN, לחיצה שלילית
SX017 = "1-2 -139 52 1-12 214 -77 2-3 -344 126 12-2 -189 68 3-4 -487 179 2-13 183 -66 4-5 -588 213 13-3 -164 59 5-6 -653 238 3-14 119 -41 6-7 -695 252 14-4 -108 37 7-8 -715 260 4-15 106 -36 8-9 -721 262 15-5 -96 33 9-10 -711 260 5-16 56 -19 10-11 -693 253 16-6 -52 17 12-13 233 -84 6-17 51 -17 13-14 418 -151 17-7 -47 16 14-15 530 -189 7-18 9.0 -2.3 15-16 622 -221 18-8 -8.4 2.1 16-17 668 -237 8-19 8.3 -2.1 17-18 708 -250 19-9 -7.8 2.0 18-19 714 -252 9-20 -29 11 19-20 720 -253 20-10 28 -11 20-21 701 -246 10-21 -28 11 21-22 684 -239 21-11 26 -10".split()


class SX017a(unittest.TestCase):
    """מבנה 72 על 30 מ' עם גג של 5 מעלות, כמעט זהה לאולם הדוגמה. עומס הרוח במקור לקוח מ-SX016a, של אותו מבנה.
    שיווי המשקל של הכוחות שפורסמו מגלה במקור עומס כפול ברכס: נפתר חצי מסבך, ובציר הסימטריה הופעל מלוא הכוח במקום חציו. כאן הכוחות מושווים עם אותו עומס כפול, ובנפרד נמדד גודל הטעות"""
    REF = {SX017[i]: (float(SX017[i + 1]), float(SX017[i + 2])) for i in range(0, len(SX017), 3)}

    def truss(self, e, P, ridge, side=0, first=(0, 0), end=0):
        """P: הכוח האנכי בצומת של פטה, כל 3 מ'. ridge: המקדם שלו ברכס. side: רכיב אופקי, סימטרי. first: תוספת בפטה הראשונה. end: כוח אופקי בסמך"""
        rise = math.tan(math.radians(5))
        half = {**{str(i + 1): [1500. * i, 0., 1000 + 1500 * i * rise] for i in range(11)}, **{str(i + 12): [840. + 1510 * i, 0., 0.] for i in range(10)}}
        N = {**half, **{k + 'm': [30000 - x, 0., z] for k, (x, _, z) in half.items() if k != '11'}}
        m = lambda k: k if k == '11' else k + 'm'  # noqa: E731
        bars = {n: n.split('-') for n in self.REF}
        pairs = [(n, a, a + 'm') if b == '22' else (n, a, b) for n, (a, b) in bars.items()] + [(n + 'm', m(a), m(b)) for n, (a, b) in bars.items() if b != '22']
        M = dict(nodes=N, sections={'S': dict(A=4000., Iy=1e6, Iz=1e6, It=1e4)}, links=[], elements=[dict(id=n, member=n, role='', profile='S', i=a, j=b, web=[0, 1, 0], relI='', relJ='', kind='truss') for n, a, b in pairs],
                 supports=[dict(node=k, joint=k, fix=[int(k == '1'), 1, int(k in ('1', '1m')), 1, 1, 1]) for k in N])
        F = {k: np.array([0., 0., P]) * 1e3 for k in '3579'}
        F = {k: v + np.array([side, 0, 0]) * 1e3 + (np.array([first[0], 0, first[1]]) * 1e3 if k == '3' else 0) for k, v in F.items()}
        F['1'] = np.array([end, 0., 0.]) * 1e3
        F = {**F, **{k + 'm': v * np.array([-1, 1, 1]) for k, v in F.items()}, '11': np.array([0., 0., ridge * P]) * 1e3}
        f = e(M, {}, F, False, None)['f']
        return {n: f[n][6] / 1e3 for n in self.REF}

    def test_forces(self):
        """42 מוטות בשני מצבי עומס"""
        k, edge = math.tan(math.radians(5)), 1.5 * (9.18 - 5.25) * 1.46  # תוספת אזור הקצה, מתחלקת בין הסמך לפטה הראשונה
        for name, e in ENGINES.items():
            with self.subTest(name):
                snow = self.truss(e, -3 * (1.35 * 3.74 + 1.5 * 4.45), 2)
                wind = self.truss(e, -3 * (3.74 - 1.5 * 5.25), 2, -3 * 1.5 * 5.25 * k, (-edge * .73 / 3 * k, edge * .73 / 3), -(1.5 * 1.5 * 5.25 + edge * 2.27 / 3) * k)
                for n, (a, b) in self.REF.items():
                    self.assertAlmostEqual(snow[n], a, delta=max(1.5, .01 * abs(a)), msg=n)
                    self.assertAlmostEqual(wind[n], b, delta=max(1.5, .015 * abs(b)), msg=n)

    def test_source_ridge_load(self):
        """בעומס הנכון ברכס הכוח במיתר קטן ב-13% עד 16% מהפרסום. הסכום ידני: M/h"""
        for name, e in ENGINES.items():
            with self.subTest(name):
                P = 3 * (1.35 * 3.74 + 1.5 * 4.45)
                f = self.truss(e, -P, 1)
                hand = (4.5 * P * 12 - P * (9 + 6 + 3)) / (1 + 12 * math.tan(math.radians(5)))
                self.assertAlmostEqual(f['19-20'], hand, delta=1)
                self.assertLess(f['19-20'] / 720, .87)
                self.assertGreater(f['19-20'] / 720, .84)

    def test_wind(self):
        """שני המדרונות ברוח לרוחב, e=14.6 מ'. מהירות הרוח אינה כתובה ב-SX017a: 26 m/s בשטח II נותנים בדיוק את שני העומסים"""
        q = LD.peak_pressure(26, 'II', 7.3, 1.25)
        s, c = math.sin(math.radians(5)), math.cos(math.radians(5))
        strip = lambda i, n, x0, y0, y1: dict(surface=i, side=i, kind='roof', element=i, object='S', n=n, width=10., **{'from': [x0 * 1e3, y0 * 1e3, 6500.], 'to': [x0 * 1e3, y1 * 1e3, 6500.]})  # noqa: E731
        L, R = [-s, 0, c], [s, 0, c]
        at = {'G': (.7, L, 9.18), 'H': (8, L, 5.25), 'J': (15.7, R, 5.25), 'I': (25, R, 5.25)}
        M = dict(areas=[strip('a', L, 0, 0, 72), strip('b', R, 30, 0, 72), *(strip(k, n, x, 36, 36.01) for k, (x, n, _) in at.items())],
                 shapes=[dict(object='S', slope=5, span=30e3, length=72e3, ridge=7.3e3, eave=7.3e3 - 15e3 * math.tan(math.radians(5)), cfr=.04, ax=[1, 0, 0], ay=[0, 1, 0])])
        W = LD.wind_cases(M, q, (.2, -.3))[0]['WX+1p']
        for k, (_, n, want) in at.items():
            self.assertAlmostEqual(float(W[k] @ np.array(n)) / .01 * 7.2, want, delta=.02, msg=k)


class Sofistik(unittest.TestCase):
    """מסגרת רתומה עם סטיית עמודים 1/200, SOFiSTiK Verification Manual 2024, דוגמה BE40. הייחוס לסדר שני: Schneider, Bautabellen.
    בטבלה 1 של המקור קשיחויות העמוד והקורה רשומות הפוך: ε=1.639 ו-H=5.54 מתקבלים רק עם 4000 לעמוד ו-6000 לקורה, kNm²"""

    def solve(self, engine, second, n=8):
        sec = lambda EI: dict(A=2e5, Iy=EI * 1e9 / 210e3, Iz=EI * 1e9 / 210e3, It=EI * 1e9 / 210e3)
        psi, nodes, els = second / 200, {}, []
        for s, x in (('L', 0.), ('R', 6000.)):
            nodes.update({f'{s}{i}': [x + psi * 5000 * i / n, 0, 5000 * i / n] for i in range(n + 1)})
            els += [dict(id=f'{s}e{i}', member=s, profile='C', i=f'{s}{i}', j=f'{s}{i + 1}', web=[1., 0, 0], relI='', relJ='', kind='frame') for i in range(n)]
        nodes.update({f'B{i}': [nodes[f'L{n}'][0] + 6000 * i / n, 0, 5000] for i in range(1, n)})
        B = [f'L{n}', *(f'B{i}' for i in range(1, n)), f'R{n}']
        els += [dict(id=f'b{i}', member='b', profile='B', i=B[i], j=B[i + 1], web=[0, 0, 1.], relI='', relJ='', kind='frame') for i in range(n)]
        sup = [dict(node=k, joint=k, fix=[1] * 6) for k in ('L0', 'R0')] + [dict(node=k, joint=k, fix=[0, 1, 0, 1, 0, 1]) for k in (f'L{n}', f'R{n}')]
        P = {f'L{n}': np.array([20e3, 0, -400e3]), f'R{n}': np.array([0, 0, -400e3])} if second else {}
        r = engine(dict(nodes=nodes, sections=dict(C=sec(4000), B=sec(6000)), links=[], supports=sup, elements=els), {f'b{i}': np.array([0, 0, -10.]) for i in range(n)}, P, second, None)
        M = lambda e, k: abs(r['f'][e][k]) / 1e6
        return [M('Le0', 4), M(f'Le{n - 1}', 10), M(f'Re{n - 1}', 10), M('Re0', 4), r['d'][f'L{n}'][0]]

    def test_frame(self):
        for name, e in (('OpenSees', A.opensees), ('PyNite', A.pynite)):
            with self.subTest(name):
                np.testing.assert_allclose(self.solve(e, False)[:4], [9.23, 18.46, 18.46, 9.23], rtol=1e-3)
                np.testing.assert_allclose(self.solve(e, True), [38.2, 22.5, 58.1, 58.8, 65.3], rtol=0.01)


if __name__ == '__main__':
    unittest.main()
