"""עומסים וצירופים למודל k27-model/3. המקדמים האווירודינמיים מ-eurocodepy; כאן רק החלוקה לרכיבים.

עומס קווי: {מקרה: {רכיב: [wx, wy, wz]}}, צירי העולם, N/mm. עומס של זיז קצר עובר לצומת.
"""
import math
import numpy as np
from eurocodepy.ec1.wind import coefficients as co, pitched, pressure as wp

GAMMA = {'Gsup': 1.35, 'Ginf': 1.0, 'Q': 1.5}
PSI0 = {'W': 0.6, 'S': 0.5}  # EN 1990 טבלה A1.1, ערכים מומלצים
TERRAIN = {'0': (0.003, 1.0), 'I': (0.01, 1.0), 'II': (0.05, 2.0), 'III': (0.3, 5.0), 'IV': (1.0, 10.0)}  # EN 1991-1-4 טבלה 4.1
STEEL = 78.5e-6  # N/mm³
CPI = (0.2, -0.3)  # EN 1991-1-4 7.2.9(6), הערה 2
SAMPLES = 10


class LoadError(ValueError):
    """נתוני עומס שאי אפשר לחשב איתם. ההרצה נעצרת, ואין ערך חלופי."""


def peak_pressure(vb, terrain, z):
    """qp ב-kN/m², EN 1991-1-4 4.5. מחושב כאן ישירות ומושווה לספרייה."""
    z0, zmin = TERRAIN[terrain]
    zz = max(z, zmin)
    cr = 0.19 * (z0 / 0.05) ** 0.07 * math.log(zz / z0)
    qp = (1 + 7 / math.log(zz / z0)) * 0.5 * 1.25 * (cr * vb) ** 2 / 1e3
    lib = wp.q_p(z, vb, zmin, z0, wp.c_r(z, zmin, z0, 0.05), 1.0)
    lib = lib / 1e3 if lib > 50 else lib
    if abs(lib / qp - 1) > 0.01:
        raise LoadError(f'לחץ השיא שונה בין שני החישובים: {qp:.4f} ו-{lib:.4f} kN/m²')
    return qp


def _zone(zones, s, t):
    for z, s0, s1, t0, t1 in zones:
        if s0 - 1e-6 <= s <= s1 + 1e-6 and t0 - 1e-6 <= t <= t1 + 1e-6:
            return z
    raise LoadError(f'נקודה מחוץ לאזורי הגג: {s:.2f}, {t:.2f}')


def _roof(shape, axis):
    """[(תיאור, פונקציה (s, t) → cpe)] לכל מערך סימנים. s לאורך הרוח מהקצה הפונה אליה, t לרוחב. מטרים."""
    S, Ln, h, al = shape['B'], shape['L'], shape['ridge'], shape['slope']
    if al < 5:
        b, d = (Ln, S) if axis == 'X' else (S, Ln)
        zones = co.flat_roof_zones(b, d, h)
        out = []
        for i in (-1, 1):
            c = co.flat_roof_cpe(0.0, i)
            out.append((f'I{"+" if i > 0 else "−"}', lambda s, t, c=c: c[_zone(zones, s, t)][0]))
        return out
    kind = 'duo_0' if axis == 'X' else 'duo_90'
    zones = pitched.duo_roof_zones('duo_0', Ln, S, h, S / 2) if axis == 'X' else pitched.duo_roof_zones('duo_90', S, Ln, h)
    out = []
    for v in pitched.variants(kind, al):
        c = pitched.roof_cpe(kind, al, v)
        out.append((''.join('+' if x > 0 else '−' for x in v), lambda s, t, c=c: c[_zone(zones, s, t)][0]))
    return out


def wind_cases(M, q):
    """כל כיוון, כל מערך סימנים בגג ושני מצבי לחץ פנימי. לחץ חיובי לוחץ אל המשטח."""
    shapes = {}
    areas = [a for a in M['areas'] if a['object'] in {s['object'] for s in M['shapes']}]
    for s in M['shapes']:
        mine = [a for a in areas if a['object'] == s['object']]
        lo = [min(min(a['from'][k], a['to'][k]) for a in mine) / 1e3 for k in (0, 1)]
        hi = [max(max(a['from'][k], a['to'][k]) for a in mine) / 1e3 for k in (0, 1)]
        shapes[s['object']] = dict(slope=s['slope'], ridge=s['ridge'] / 1e3, x0=lo[0], y0=lo[1], B=hi[0] - lo[0], L=hi[1] - lo[1])
    out, label = {}, {}
    n_var = max(len(_roof(s, 'X')) for s in shapes.values())
    for axis in 'XY':
        for sign in (1, -1):
            for vi in range(n_var if axis == 'X' else max(len(_roof(s, 'Y')) for s in shapes.values())):
                ext, name = {}, ''
                for a in areas:
                    s = shapes[a['object']]
                    roofs = _roof(s, axis)
                    name, roof = roofs[min(vi, len(roofs) - 1)]
                    b, d = (s['L'], s['B']) if axis == 'X' else (s['B'], s['L'])
                    wall, side = co.wall_cpe(s['ridge'] / d), co.side_wall_zones(b, d, s['ridge'])
                    tot = 0.0
                    for k in range(SAMPLES):
                        f = (k + 0.5) / SAMPLES
                        x, y = ((a['from'][i] + f * (a['to'][i] - a['from'][i])) / 1e3 - s[o] for i, o in ((0, 'x0'), (1, 'y0')))
                        x, y = min(max(x, 0), s['B']), min(max(y, 0), s['L'])
                        along, across, D = (x, y, s['B']) if axis == 'X' else (y, x, s['L'])
                        along = along if sign > 0 else D - along
                        if a['kind'] == 'roof':
                            tot += roof(along, across)
                        else:
                            face = {'L': ('X', 1), 'R': ('X', -1), 'F': ('Y', 1), 'B': ('Y', -1)}[a['side']]
                            z = ('D' if face[1] == sign else 'E') if face[0] == axis else next(zz for zz, p0, p1 in side if p0 - 1e-6 <= along <= p1 + 1e-6)
                            tot += wall[z][0]
                    ext[a['surface'], a['element']] = tot / SAMPLES
                for ci in CPI:
                    c = f'W{axis}{"+" if sign > 0 else "−"}{vi + 1}{"p" if ci > 0 else "s"}'
                    W = {}
                    for a in areas:
                        w = -np.array(a['n']) * (ext[a['surface'], a['element']] - ci) * q * 1e-3 * a['width']
                        W[a['element']] = W.get(a['element'], 0) + w
                    out[c] = W
                    label[c] = dict(text=f'רוח {axis}{"+" if sign > 0 else "−"}, סימני גג {name}, לחץ פנימי {ci:+.1f}', axis=axis, sign=sign)
    return out, label


def build(M):
    """→ cases, combos, facts, notes"""
    A = M['actions']
    for k in ('dead', 'live', 'snow', 'vb'):
        if not isinstance(A.get(k), (int, float)) or not math.isfinite(A[k]) or A[k] < 0:
            raise LoadError(f'נתון עומס לא תקין: {k}')
    cases = {'G': {}, 'Q': {}, 'S': {}}
    for e in M['elements']:
        cases['G'][e['id']] = np.array([0, 0, -(M['sections'][e['profile']].get('Ag') or M['sections'][e['profile']]['A']) * STEEL])
    for a in M['areas']:
        w = a['width']
        cases['G'][a['element']] = cases['G'][a['element']] + np.array([0, 0, -A['dead'] * 1e-3 * w])
        if a['kind'] == 'roof':
            for c, v in (('Q', A['live']), ('S', 0.8 * A['snow'])):  # μ1=0.8 לשיפוע עד 30°
                cases[c][a['element']] = cases[c].get(a['element'], 0) + np.array([0, 0, -v * 1e-3 * w * a['n'][2]])
    facts = [f'חיפוי {A["dead"]} kN/m² לשטח המשטח, שימושי בגג {A["live"]} ושלג {A["snow"]} kN/m² לשטח אופקי']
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
        if len(M['shapes']) > 1:
            notes.append('הסתרה והשפעה הדדית בין מבנים לא נכללו')
        z = max(s['ridge'] for s in M['shapes']) / 1e3
        q = peak_pressure(A['vb'], A['terrain'], z)
        w, label = wind_cases(M, q)
        cases.update(w)
        facts.append(f'רוח: vb={A["vb"]} m/s, שטח {A["terrain"]}, גובה {z:.2f} מ׳, לחץ שיא {q:.3f} kN/m²; מקדמי cpe,10 לפי אזורים, לחץ פנימי +0.2 ו-−0.3')
        notes.append('חיכוך הרוח, פתחים דומיננטיים וחוסר מתאם בין הקירות לא נכללו')
    g, C = GAMMA, {}
    live = [(k, t) for k, t, v in (('Q', 'שימושי', A['live']), ('S', 'שלג', A['snow'])) if v]

    def put(name, kind, f, text, wind=None):
        C[name] = dict(kind=kind, factors=f, text=text, wind=wind)
    n = 0
    if not live and not label:
        put('U1', 'uls', {'G': g['Gsup']}, '1.35G')
        n = 1
    for k, t in live:
        n += 1
        put(f'U{n}', 'uls', {'G': g['Gsup'], k: g['Q']}, f'1.35G + 1.5 {t}')
    for w, l in label.items():
        fs = [({'G': g['Ginf'], w: g['Q']}, '1.0G + 1.5W'), ({'G': g['Gsup'], w: g['Q'], **({'S': g['Q'] * PSI0['S']} if A['snow'] else {})}, '1.35G + 1.5W' + (' + 0.75S' if A['snow'] else ''))]
        if A['snow']:
            fs.append(({'G': g['Gsup'], 'S': g['Q'], w: g['Q'] * PSI0['W']}, '1.35G + 1.5S + 0.9W'))
        for f, t in fs:
            n += 1
            put(f'U{n}', 'uls', f, f'{t}. {l["text"]}', (l['axis'], l['sign']))
    m = 0
    for k, t in live:
        m += 1
        put(f'S{m}', 'sls', {'G': 1.0, k: 1.0}, f'G + {t}')
    for w, l in label.items():
        m += 1
        put(f'S{m}', 'sls', {'G': 1.0, w: 1.0}, f'G + W. {l["text"]}', (l['axis'], l['sign']))
    if A['live'] and label:
        notes.append('עומס שימושי בגג אינו משולב עם רוח או שלג (EN 1991-1-1 3.3.2)')
    notes.append('רעידת אדמה, עגורנים, טמפרטורה והתנגשות לא נכללו')
    return cases, C, facts, notes
