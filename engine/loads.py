"""עומסים וצירופים למודל k27-model/5. המקדמים האווירודינמיים מ-eurocodepy; כאן רק החלוקה לרכיבים.

עומס קווי: {מקרה: {רכיב: [wx, wy, wz]}}, צירי העולם, N/mm. עומס של זיז קצר עובר לצומת.
"""
import math
import numpy as np
from eurocodepy.ec1.wind import coefficients as co, pitched, pressure as wp
import openwind as OW

# המקדמים מגיעים מהתוכנה ב-M['factors'], ואין להם ערך חלופי כאן. התחום הוא בדיקת שפיות בלבד
FACTORS = {'Gsup': (1, 2), 'Ginf': (0, 1), 'Q': (1, 2), 'psiW': (0, 1), 'psiS': (0, 1), 'cdir': (0.5, 1.2), 'cseason': (0.5, 1.2), 'rho': (0.9, 1.4),
           'cpiP': (-0.9, 0.9), 'cpiS': (-0.9, 0.9), 'mu1': (0, 2), 'phi0': (0.0025, 0.01), 'am': (0.7, 1)}
TERRAIN = {'0': (0.003, 1.0), 'I': (0.01, 1.0), 'II': (0.05, 2.0), 'III': (0.3, 5.0), 'IV': (1.0, 10.0)}  # EN 1991-1-4 טבלה 4.1
STEEL = 78.5e-6  # N/mm³
SAMPLES = 10


class LoadError(ValueError):
    """נתוני עומס שאי אפשר לחשב איתם. ההרצה נעצרת, ואין ערך חלופי."""


def num(x):
    """1.35, 1.0, 0.75"""
    t = f'{x:.3f}'.rstrip('0')
    return t + '0' if t.endswith('.') else t


def signed(x):
    return ('+' if x >= 0 else '−') + num(abs(x))


def peak_pressure(vb, terrain, z, rho):
    """qp ב-kN/m², EN 1991-1-4 4.5. מחושב כאן ישירות ומושווה לספרייה."""
    z0, zmin = TERRAIN[terrain]
    zz = max(z, zmin)
    cr = 0.19 * (z0 / 0.05) ** 0.07 * math.log(zz / z0)
    qp = (1 + 7 / math.log(zz / z0)) * 0.5 * rho * (cr * vb) ** 2 / 1e3
    lib = wp.q_p(z, vb, zmin, z0, wp.c_r(z, zmin, z0, 0.05), 1.0)
    lib = (lib / 1e3 if lib > 50 else lib) * rho / 1.25  # הספרייה מחשבת בצפיפות 1.25
    if abs(lib / qp - 1) > 0.01:
        raise LoadError(f'לחץ השיא שונה בין שני החישובים: {qp:.4f} ו-{lib:.4f} kN/m²')
    return qp


def _zone(zones, s, t):
    for z, s0, s1, t0, t1 in zones:
        if s0 - 1e-6 <= s <= s1 + 1e-6 and t0 - 1e-6 <= t <= t1 + 1e-6:
            return z
    raise LoadError(f'נקודה מחוץ לאזורי הגג: {s:.2f}, {t:.2f}')


def cpe(pair, area):
    """מקדם חיצוני לשטח העמוס, מ"ר. EN 1991-1-4 7.2.1(1), איור 7.2: cpe,1 עד 1, cpe,10 מ-10, וביניהם לפי הלוגריתם. pair: (cpe10, cpe1)"""
    c10, c1 = pair[0], pair[1]
    return c10 if area >= 10 else c1 if area <= 1 else c1 - (c1 - c10) * math.log10(area)


def friction_start(par, perp, b, d, h):
    """המרחק מהקצה שמול הרוח שממנו פועל חיכוך, או None. EN 1991-1-4 5.3(4): מזניחים כשהשטח המקביל לרוח עד פי 4 מהניצב. 7.5(3): מעבר ל-2b או 4h, הקטן"""
    x = min(2 * b, 4 * h)
    return x if par > 4 * perp and x < d else None


def dragged(s):
    """{ציר הרוח: מאיפה פועל החיכוך, מטרים} במבנה סגור. s: צורה במ"מ. אותו תנאי נמצא ב-src/analysis/model.ts"""
    S, Ln, e, h = (s[k] / 1e3 for k in ('span', 'length', 'eave', 'ridge'))
    sides, gables, roof = 2 * Ln * e, S * (e + h), Ln * S / math.cos(math.radians(s['slope']))
    X = friction_start(gables + roof, sides, Ln, S, h), friction_start(sides + roof, gables, S, Ln, h)
    return {k: x for k, x in zip('XY', X) if x is not None}


def _roof(shape, axis):
    """[(תיאור, פונקציה (s, t) → (cpe10, cpe1))] לכל מערך סימנים. s לאורך הרוח מהקצה הפונה אליה, t לרוחב. מטרים."""
    S, Ln, h, al = shape['B'], shape['L'], shape['ridge'], shape['slope']
    if al < 5:
        b, d = (Ln, S) if axis == 'X' else (S, Ln)
        zones = co.flat_roof_zones(b, d, h)
        out = []
        for i in (-1, 1):
            c = co.flat_roof_cpe(0.0, i)
            out.append((f'I{"+" if i > 0 else "−"}', lambda s, t, c=c: c[_zone(zones, s, t)]))
        return out
    kind = 'duo_0' if axis == 'X' else 'duo_90'
    zones = pitched.duo_roof_zones('duo_0', Ln, S, h, S / 2) if axis == 'X' else pitched.duo_roof_zones('duo_90', S, Ln, h)
    out = []
    for v in pitched.variants(kind, al):
        c = pitched.roof_cpe(kind, al, v)
        out.append((''.join('+' if x > 0 else '−' for x in v), lambda s, t, c=c: c[_zone(zones, s, t)]))
    return out


def wind_cases(M, q, cpi):
    """כל כיוון וכל מצב של כל מבנה. לחץ חיובי לוחץ אל המשטח.
    מבנה סגור: כל מערך סימנים בגג, p ו-s: לחץ פנימי גבוה ונמוך. גג פתוח: n לפי cf, ו-c לחץ מקומי לפטות.
    כשיש במודל גם מבנה סגור וגם פתוח, הרוח נושבת על שניהם יחד: בכל מצב של האחד, השני מקבל אחד מהמצבים שלו."""
    shapes, opened = {}, [s for s in M['shapes'] if s.get('canopy')]
    areas = [a for a in M['areas'] if a['kind'] != 'floor' and a['object'] in {s['object'] for s in M['shapes'] if not s.get('canopy')}]
    for s in M['shapes']:
        if s.get('canopy'):
            continue
        mine = [a for a in areas if a['object'] == s['object']]
        lo = [min(min(a['from'][k], a['to'][k]) for a in mine) / 1e3 for k in (0, 1)]
        hi = [max(max(a['from'][k], a['to'][k]) for a in mine) / 1e3 for k in (0, 1)]
        shapes[s['object']] = dict(slope=s['slope'], ridge=s['ridge'] / 1e3, x0=lo[0], y0=lo[1], B=hi[0] - lo[0], L=hi[1] - lo[1], open=s.get('open'), ax=s['ax'], ay=s['ay'], cfr=s.get('cfr'), drag=dragged(s))
        if shapes[s['object']]['drag'] and not isinstance(s.get('cfr'), (int, float)):
            raise LoadError('חסר מקדם חיכוך רוח למבנה הסגור. יש לייצא את המודל מחדש מהתוכנה')
    out, label = {}, {}

    def place(s, axis, sign, p):
        """(לאורך הרוח מהקצה שמולה, לרוחב), מטרים"""
        x, y = (v / 1e3 - s[o] for v, o in ((p[0], 'x0'), (p[1], 'y0')))
        x, y = min(max(x, 0), s['B']), min(max(y, 0), s['L'])
        along, across, D = (x, y, s['B']) if axis == 'X' else (y, x, s['L'])
        return along if sign > 0 else D - along, across

    def wall_tables(s, axis):
        b, d = (s['L'], s['B']) if axis == 'X' else (s['B'], s['L'])
        return co.wall_cpe(s['ridge'] / d), co.side_wall_zones(b, d, s['ridge'])

    def wall_at(T, side, axis, sign, along):
        face = {'L': ('X', 1), 'R': ('X', -1), 'F': ('Y', 1), 'B': ('Y', -1)}[side]
        return T[0][('D' if face[1] == sign else 'E') if face[0] == axis else next(zz for zz, p0, p1 in T[1] if p0 - 1e-6 <= along <= p1 + 1e-6)]

    def along_line(a, f, s=None):
        """ממוצע לאורך רכיב או פתח. ברצועת גג (s: המבנה) גם לרוחב הרצועה: אזור הקצה צר מהמרווח בין הפטות, וקו אמצע אחד מחמיץ אותו"""
        tot, across, x0, x1 = 0.0, [0.0], None, None
        if s:
            c, m = math.cos(math.radians(s['slope'])) * a['width'], (s['x0'] + s['B'] / 2) * 1e3
            across, left = [((k + 0.5) / SAMPLES - 0.5) * c for k in range(SAMPLES)], (a['from'][0] + a['to'][0]) / 2 < m
            x0, x1 = (s['x0'] * 1e3, m) if left else (m, (s['x0'] + s['B']) * 1e3)
        for k in range(SAMPLES):
            g = (k + 0.5) / SAMPLES
            x, y = (a['from'][i] + g * (a['to'][i] - a['from'][i]) for i in (0, 1))
            tot += sum(f([x + o if x0 is None else min(max(x + o, x0), x1), y]) for o in across) / len(across)
        return tot / SAMPLES

    # השטח העמוס של פטה: הרצועה לאורך המפתח שלה. לתגובה בקצה: חצי ממנו
    span = {q['id']: s['L'] for s in M.get('spans', []) for q in s['els']}

    def outside(axis, sign, vi, share=None):
        """(לחץ חיצוני לכל רצועה, לחץ פנימי לכל מבנה, שם מערך הסימנים). share: לחץ מקומי לפי השטח העמוס, וחלק השטח שנספר. בלעדיו cpe,10"""
        ext, name = {}, ''
        T = {k: wall_tables(s, axis) for k, s in shapes.items()}
        for a in areas:
            s = shapes[a['object']]
            roofs = _roof(s, axis)
            name, roof = roofs[min(vi, len(roofs) - 1)]
            A = 10.0 if share is None else share * a['width'] * span.get(a['element'], 0.0) / 1e6
            ext[a['surface'], a['element']] = along_line(a, lambda p: cpe(roof(*place(s, axis, sign, p)) if a['kind'] == 'roof' else wall_at(T[a['object']], a['side'], axis, sign, place(s, axis, sign, p)[0]), A), s if a['kind'] == 'roof' else None)
        inner = {k: OW.internal(s, lambda o: along_line(o, lambda p: wall_at(T[k], o['side'], axis, sign, place(s, axis, sign, p)[0])[0]), s['ridge'] / (s['B'] if axis == 'X' else s['L']), cpi) for k, s in shapes.items()}
        return ext, inner, name

    def drag(a, axis, sign):
        """חיכוך על משטח מקביל לרוח, בכיוון הרוח ובמישור המשטח. EN 1991-1-4 7.5"""
        s = shapes[a['object']]
        if axis not in s['drag'] or (a['kind'] == 'wall' and (a['side'] in 'LR') == (axis == 'X')):
            return 0.0
        part = along_line(a, lambda p: float(place(s, axis, sign, p)[0] > s['drag'][axis]), s if a['kind'] == 'roof' else None)
        n, d = np.array(a['n'], float), np.array(s['ax' if axis == 'X' else 'ay'], float) * sign
        g = d - n * (n @ d)
        return g / np.linalg.norm(g) * s['cfr'] * part * q * 1e-3 * a['width']

    def closed(ext, inner, end, axis, sign):
        W = {}
        for a in areas:
            w = -np.array(a['n']) * (ext[a['surface'], a['element']] - inner[a['object']][end]) * q * 1e-3 * a['width'] + drag(a, axis, sign)
            W[a['element']] = W.get(a['element'], 0) + w
        return W

    def join(W, *more):
        for D in more:
            for e, w in D.items():
                W[e] = W.get(e, 0) + w
        return W
    kinds = [OW.arrangements(s['canopy']) for s in opened]
    for axis in 'XY':
        for sign in (1, -1):
            head = f'W{axis}{"+" if sign > 0 else "−"}'
            n_var = max((len(_roof(s, axis)) for s in shapes.values()), default=0)
            states = [outside(axis, sign, vi) for vi in range(n_var)]

            def canopies(i, local=False):
                return [OW.canopy_load(M, s, q, axis, sign, *(('LR', i % 2) if local else k[i % len(k)]), local) for s, k in zip(opened, kinds)]
            for vi, (ext, inner, name) in enumerate(states):
                for end, tag in enumerate('ps'):
                    c = f'{head}{vi + 1}{tag}'
                    out[c] = join(closed(ext, inner, end, axis, sign), *canopies(2 * vi + end))
                    ci = sorted({round(v[end], 3) for v in inner.values()})
                    label[c] = dict(text=f'רוח {axis}{"+" if sign > 0 else "−"}, סימני גג {name}, לחץ פנימי {" / ".join(("+" if x >= 0 else "-") + num(abs(x)) for x in ci)}', axis=axis, sign=sign)
            if not opened:
                continue
            for i, (sides, up) in enumerate(max(kinds, key=len)):
                c = f'{head}{i + 1}n'
                out[c] = join({}, *canopies(i), *([closed(*states[i % n_var][:2], i % 2, axis, sign)] if states else []))
                label[c] = dict(text=f'רוח {axis}{"+" if sign > 0 else "−"}, גג פתוח, {("מטה", "מעלה")[up]}{OW.SIDES[sides]}', axis=axis, sign=sign)
            for i in (0, 1):
                c = f'{head}{i + 1}c'
                out[c] = join({}, *canopies(i, True), *([closed(*states[i % n_var][:2], i, axis, sign)] if states else []))
                label[c] = dict(text=f'רוח {axis}{"+" if sign > 0 else "−"}, לחץ מקומי {("מטה", "מעלה")[i]}, לפטות בלבד', axis=axis, sign=sign, only='purlin')
    # מבנה סגור: הלחץ המקומי לפי השטח העמוס, לפטות הגג והקיר ולתושבות שלהן. אחרי כל המצבים הכלליים, כדי שהשמות הקיימים לא ישתנו
    for axis in 'XY' if shapes else '':
        for sign in (1, -1):
            for vi in range(max(len(_roof(s, axis)) for s in shapes.values())):
                (ext, inner, name), near = outside(axis, sign, vi, 1.0), outside(axis, sign, vi, 0.5)[0]
                for end, tag in enumerate('ps'):
                    c = f'W{axis}{"+" if sign > 0 else "−"}{vi + 1}{tag}l'
                    out[c], out[c + 'r'] = closed(ext, inner, end, axis, sign), closed(near, inner, end, axis, sign)
                    ci = sorted({round(v[end], 3) for v in inner.values()})
                    label[c] = dict(text=f'רוח {axis}{"+" if sign > 0 else "−"}, לחץ מקומי לפי השטח העמוס, סימני גג {name}, לחץ פנימי {" / ".join(("+" if x >= 0 else "-") + num(abs(x)) for x in ci)}, לפטות בלבד', axis=axis, sign=sign, only='clad')
    return out, label


def build(M):
    """→ cases, combos, facts, notes"""
    A, g = M['actions'], M.get('factors') or {}
    for k, (lo, hi) in FACTORS.items():
        if isinstance(g.get(k), bool) or not isinstance(g.get(k), (int, float)) or not lo <= g[k] <= hi:
            raise LoadError(f'מקדם חסר או לא תקין: {k}')
    if g['cpiP'] < g['cpiS']:
        raise LoadError('הלחץ הפנימי הגבוה קטן מהנמוך')
    for k in ('dead', 'live', 'snow', 'vb'):
        if not isinstance(A.get(k), (int, float)) or not math.isfinite(A[k]) or A[k] < 0:
            raise LoadError(f'נתון עומס לא תקין: {k}')
    cases = {'G': {}, 'Q': {}, 'S': {}}
    for e in M['elements']:
        cases['G'][e['id']] = np.array([0, 0, -M['sections'][e['profile']]['A'] * STEEL])
    psi = (M.get('floors') or {}).get('psi')
    floors = [a for a in M['areas'] if a['kind'] == 'floor']
    if floors:
        if isinstance(psi, bool) or not isinstance(psi, (int, float)) or not 0 <= psi <= 1:
            raise LoadError('מקדם חסר או לא תקין: psiP')
        for a in floors:
            if any(isinstance(a.get(k), bool) or not isinstance(a.get(k), (int, float)) or not 0 <= a[k] <= 100 for k in 'gq'):
                raise LoadError('עומס רצפה חסר או לא תקין')
        cases['P'] = {}
    for a in M['areas']:
        w = a['width']
        if a['kind'] == 'floor':
            cases['G'][a['element']] = cases['G'][a['element']] + np.array([0, 0, -a['g'] * 1e-3 * w])
            cases['P'][a['element']] = cases['P'].get(a['element'], 0) + np.array([0, 0, -a['q'] * 1e-3 * w])
            continue
        cases['G'][a['element']] = cases['G'][a['element']] + np.array([0, 0, -A['dead'] * 1e-3 * w])
        if a['kind'] == 'roof':
            for c, v in (('Q', A['live']), ('S', g['mu1'] * A['snow'])):  # μ1 לשיפוע עד 30°
                cases[c][a['element']] = cases[c].get(a['element'], 0) + np.array([0, 0, -v * 1e-3 * w * a['n'][2]])
    facts = [f'חיפוי {A["dead"]} kN/m² לשטח המשטח, שימושי בגג {A["live"]} ושלג {A["snow"]} kN/m² לשטח אופקי']
    if floors:
        facts.append('רצפות: ' + ', '.join(f'קבוע {num(g0)} ושימושי {num(q0)} kN/m²' for g0, q0 in sorted({(a['g'], a['q']) for a in floors})) + ', בנוסף למשקל הקורות')
    notes, label = [], {}
    if A['snow'] and any(s['slope'] > 30 for s in M['shapes']):
        raise LoadError('שלג על גג תלול מ-30° אינו נתמך')
    if not A['wind']:
        notes.append('רוח לא נכללה, לפי בחירת המשתמש')
    elif not M['shapes']:
        raise LoadError('אין אזורי רוח לצורת המבנה הזו. אפשר לכבות את הרוח ולקבל אנליזה בלעדיה')
    else:
        if M['noWind']:
            raise LoadError(f'אין אזורי רוח ל: {", ".join(M["noWind"])}')
        try:
            for s in M['shapes']:
                OW.check(s)
        except ValueError as x:
            raise LoadError(str(x)) from x
        if len(M['shapes']) > 1:
            notes.append('הסתרה והשפעה הדדית בין מבנים לא נכללו')
        z = max(s['ridge'] for s in M['shapes']) / 1e3
        q = peak_pressure(A['vb'] * g['cdir'] * g['cseason'], A['terrain'], z, g['rho'])
        if z >= 15:
            notes.append(f'מקדם המבנה cscd נלקח 1.0. EN 1991-1-4 6.2(1) מתיר זאת עד גובה 15 מ׳, והמבנה בגובה {z:.1f} מ׳. יש לבדוק אותו בנפרד')
        w, label = wind_cases(M, q, (g['cpiP'], g['cpiS']))
        cases.update(w)
        head, closed, opened = f'רוח: vb={A["vb"]} m/s, שטח {A["terrain"]}, גובה {z:.2f} מ׳, לחץ שיא {q:.3f} kN/m²', [s for s in M['shapes'] if not s.get('canopy')], [s for s in M['shapes'] if s.get('canopy')]
        if closed:
            facts.append(f'{head}; מקדמי cpe,10 לפי אזורים, ולפטות גם לפי השטח העמוס (7.2.1), לחץ פנימי {signed(g["cpiP"])} ו-{signed(g["cpiS"])}')
            holes = [o for s in closed if s.get('open') for o in s['open']['list']]
            if holes:
                facts.append(f'פתחים: {sum(o["area"] for o in holes) / 1e6:.1f} m² ב-{len(holes)} מקומות. הלחץ הפנימי לפי EN 1991-1-4 7.2.9, בכל כיוון רוח, והוא רשום בשם הצירוף')
            for s in closed:
                for k, x in dragged(s).items():
                    facts.append(f'חיכוך ברוח {k}: cfr={num(s["cfr"])}, מ-{x:.1f} מ׳ מהקצה שמול הרוח (EN 1991-1-4 5.3(4), 7.5)')
            notes.append('ההקלה על חוסר מתאם בין הקירות לא נלקחה, לצד הבטוח' if holes else 'פתחים דומיננטיים לא נכללו. ההקלה על חוסר מתאם בין הקירות לא נלקחה, לצד הבטוח')
        for s in opened:
            c = s['canopy']
            v = OW.coef(c['kind'], s['slope'], c['phi'])['cf']
            facts.append(f'{head}. גג פתוח לפי EN 1991-1-4 7.3: שיפוע {s["slope"]:.1f}°, חסימה φ={num(c["phi"])}, cf {signed(v[0])} ו-{signed(v[1])}, חיכוך {num(c["cfr"])}, שלד חשוף {num(c["cfm"])}' + (f'. קירות מחופים לפי 7.4: {len(c["walls"])}' if c['walls'] else ''))
        if opened:
            notes += ['גג פתוח: הלחץ המקומי cp,net ניתן לפטות בלבד, על סמכים קבועים. השלד, הקשירות והבסיסים לפי הכוח הכולל cf', 'רוח על השלד החשוף: בלי הסתרה בין מסגרות ובלי הפחתה לקצה חופשי. רוח על הפטות עצמן, מתחת לחיפוי, לא נכללה', 'גובה הייחוס הוא הרכס. באיור 7.17 הוא השפה, ולכן הלחץ כאן מעט גבוה יותר']
    C = {}
    G, Q, Qs, Qw = num(g['Gsup']), num(g['Q']), g['Q'] * g['psiS'], g['Q'] * g['psiW']
    hasP = any(a['q'] for a in floors)
    live = [(k, t) for k, t, v in (('P', 'שימושי ברצפות', hasP), ('Q', 'שימושי', A['live']), ('S', 'שלג', A['snow'])) if v]

    def put(name, kind, f, text, wind=None, only=None, base=False):
        C[name] = dict(kind=kind, factors=f, text=text, wind=wind, only=only, base=base)
    n = 0
    if not live and not label:
        put('U1', 'uls', {'G': g['Gsup']}, f'{G}G')
        n = 1
    for k, t in live:
        n += 1
        more = {**({'P': g['Q'] * psi} if k != 'P' else {}), **({'S': Qs} if k != 'S' and A['snow'] else {})} if hasP else {}
        put(f'U{n}', 'uls', {'G': g['Gsup'], k: g['Q'], **more}, f'{G}G + {Q} {t}' + ''.join(f' + {num(v)}{"S" if c == "S" else " שימושי ברצפות"}' for c, v in more.items()))
    for w, l in label.items():
        fs = [({'G': g['Ginf'], w: g['Q']}, f'{num(g["Ginf"])}G + {Q}W'), ({'G': g['Gsup'], w: g['Q'], **({'S': Qs} if A['snow'] else {})}, f'{G}G + {Q}W' + (f' + {num(Qs)}S' if A['snow'] else ''))]
        if A['snow']:
            fs.append(({'G': g['Gsup'], 'S': g['Q'], w: Qw}, f'{G}G + {Q}S + {num(Qw)}W'))
        if hasP:
            fs = [fs[0]] + [({**f, 'P': g['Q'] * psi}, t + f' + {num(g["Q"] * psi)} שימושי ברצפות') for f, t in fs[1:]]
            fs.append(({'G': g['Gsup'], 'P': g['Q'], w: Qw, **({'S': Qs} if A['snow'] else {})}, f'{G}G + {Q} שימושי ברצפות + {num(Qw)}W' + (f' + {num(Qs)}S' if A['snow'] else '')))
        for f, t in fs:
            n += 1
            put(f'U{n}', 'uls', f, f'{t}. {l["text"]}', (l['axis'], l['sign']), l.get('only'))
    m = 0
    for k, t in live:
        m += 1
        put(f'S{m}', 'sls', {'G': 1.0, k: 1.0}, f'G + {t}')
    for w, l in label.items():
        m += 1
        put(f'S{m}', 'sls', {'G': 1.0, w: 1.0}, f'G + W. {l["text"]}', (l['axis'], l['sign']), l.get('only'))
    if M.get('bases'):  # הבסיס בין פרק לקפיץ: כל צירוף של השלד נבדק בשני הקצוות
        for k, c in [(k, c) for k, c in C.items() if c['kind'] == 'uls' and not c['only']]:
            put(k + 'r', 'uls', c['factors'], c['text'] + '. בסיסים עם קפיץ', c['wind'], base=True)
        notes.append('כל צירוף הרס של השלד מחושב פעמיים: עם בסיסים פרקיים, ועם הקשיחות המחושבת של הבסיס והקרקע (צירופים עם r). השירות מחושב עם פרק')
    if any(e['role'] == 'line' for e in M['elements']):  # מוטות שמחזיקים את האגף החופשי של הפטות: אינם נספרים בשלד, והכוח שנכפה עליהם נמסר להם בלבד
        for k, c in [(k, c) for k, c in C.items() if c['kind'] == 'uls' and not c['only'] and not c['base']]:
            put(k + 'k', 'uls', c['factors'], c['text'] + '. כוחות בקווי הקשירה של הפטות', c['wind'], 'line')
    if A['live'] and label:
        notes.append('עומס שימושי בגג אינו משולב עם רוח או שלג (EN 1991-1-1 3.3.2)')
    notes.append('רעידת אדמה, עגורנים, טמפרטורה והתנגשות לא נכללו')
    return cases, C, facts, notes
