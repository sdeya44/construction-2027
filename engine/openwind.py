"""רוח על גג פתוח (EN 1991-1-4 7.3, 7.4, 7.5, 7.7) ולחץ פנימי ממקום הפתחים (7.2.9).

eurocodepy אינה כוללת את הסעיפים האלה. הטבלאות ב-data/open_wind.json, עם המקור שלהן.
cf: הכוח הכולל, לשלד. cp,net: לחץ מקומי מרבי לחיפוי ולחיזוקיו (7.3(5)). כאן הוא ניתן לפטות, ורק להן.
"""
import json
import os
import numpy as np

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'open_wind.json'), encoding='utf-8') as f:
    T = json.load(f)
# תחום סביר לערכי המתכנן, בלי ערך חלופי
RANGE = {'phi': (0, 1), 'cfr': (0, 0.1), 'cfm': (0, 3)}
# צד אחד בלבד או שניהם, מטה או מעלה: איור 7.17. בגג חד-שיפועי אין חלוקה לצדדים
DUO = [('LR', 0), ('LR', 1), ('L', 0), ('L', 1), ('R', 0), ('R', 1)]
MONO = [('LR', 0), ('LR', 1)]
SIDES = {'LR': '', 'L': ', צד שמאל בלבד', 'R': ', צד ימין בלבד'}
N = 20


def coef(kind, slope, phi):
    """{cf, A, B, C, D: (מטה, מעלה)}. אינטרפולציה לפי הזווית ולפי φ. מורד המקום החסום פועלים ערכי φ=0 (7.3(4)), ולכן מעלה נלקח החמור.
    דו-שיפועי בין 5- ל-5: אין שורה בתקן. נלקחת מעטפת שתי השורות, שחוסמת כל אינטרפולציה ביניהן."""
    t = T[kind]
    a = t['alpha']
    if not a[0] <= slope <= a[-1]:
        raise ValueError(f'שיפוע {slope:.1f}° מחוץ לטבלה')
    out = {}
    for z in ('cf', 'A', 'B', 'C', 'D'):
        if z not in t:
            continue
        r = np.array(t[z], float)
        if kind == 'duo' and abs(slope) < 5:
            p, q = r[a.index(-5)], r[a.index(5)]
            up, m0, m1 = max(p[0], q[0]), min(p[1], q[1]), min(p[2], q[2])
        else:
            up, m0, m1 = (float(np.interp(slope, a, r[:, k])) for k in range(3))
        out[z] = (up, min(m0, m0 + phi * (m1 - m0)))
    return out


def arrangements(c):
    return DUO if c['kind'] == 'duo' else MONO


def even(p):
    """עומס אחיד שמחליף לחץ משתנה לאורך קורה פשוטה, כך שהכוח, התגובות והמומנט אינם קטנים מהמדויק. מעט לצד הבטוח."""
    p = np.asarray(p, float)
    n = len(p)
    x = (np.arange(n) + .5) / n
    ri, rj = (p * (1 - x)).sum() / n, (p * x).sum() / n
    s = np.arange(n + 1) / n
    m = np.array([ri * q - (p * np.clip(q - np.arange(n) / n, 0, 1 / n) * (q - np.arange(n) / n - np.clip(q - np.arange(n) / n, 0, 1 / n) / 2)).sum() for q in s])
    return max((float(p.mean()), 2 * ri, 2 * rj, 8 * m[np.abs(m).argmax()]), key=abs)


def zone(kind, tx, ty):
    """אזור לפי תרשים המפתח של הטבלאות. d בכיוון השיפוע, b לאורך הרכס."""
    if ty < .1 or ty > .9:
        return 'B'
    if tx < .1 or tx > .9:
        return 'C'
    return 'D' if kind == 'duo' and .4 <= tx <= .6 else 'A'


def shelter(w, up):
    """7.4.2: מקדם לקיר שעומד במורד קיר מחופה שאינו נמוך ממנו. up: (המרחק, הגובה) של הקיר שמעליו, או None"""
    return float(np.interp(up[0] / w['h'], T['wall']['x_h'], T['wall']['psi'])) if up and up[1] >= w['h'] - 1 else 1.0


def wall_cp(w, x, corners, psi=1.0):
    """7.4.1: לחץ שקול על קיר שעומד לבדו. נמדד מכל אחד משני הקצוות, והחמור קובע. corners: אורך הקיר הניצב בכל קצה, או 0.
    psi: מקדם ההסתרה. אינו פועל עד מרחק h מקצה חופשי"""
    t, l = T['wall'], abs(w['to'] - w['from'])
    k = [float(np.interp(l / w['h'], t['l_h'], [r[i] for r in t['free']])) for i in range(4)]
    out = []
    for s, c in ((abs(x - w['from']), corners[0]), (abs(x - w['to']), corners[1])):
        i, r = int(np.searchsorted(t['limits_h'], s / w['h'])), min(1.0, c / w['h'])
        out.append(k[i] + r * (t['corner'][i] - k[i]))
    free = [abs(x - w[e]) for e, c in zip(('from', 'to'), corners) if not c]
    return max(out) * (psi if all(f > w['h'] for f in free) else 1.0)


def canopy_load(M, s, q, axis, sign, sides, up, local):
    """{רכיב: [wx, wy, wz]} N/mm. q ב-kN/m². up: 0 מטה, 1 מעלה. local: cp,net במקום cf."""
    c, W = s['canopy'], {}
    x0, y0, x1, y1 = c['plan']
    d, k, al = np.array(s['ax' if axis == 'X' else 'ay'], float) * sign, axis == 'Y', np.radians(s['slope'])
    walls = {w['side']: dict(w, **{e: w[e][0 if w['side'] in 'FB' else 1] for e in ('from', 'to')}) for w in c['walls']}
    across = 'LR' if axis == 'X' else 'FB'
    # קיר מחופה מול הרוח חוסם את כל החתך שמתחת לגג
    C = coef(c['kind'], s['slope'], 1.0 if any(w in walls for w in across) else c['phi'])
    t = (np.arange(N) + .5) / N

    def put(e, w):
        W[e] = W.get(e, 0) + w * q * 1e-3
    for a in M['areas']:
        if a['object'] != s['object'] or a['kind'] == 'floor':
            continue
        n, p0, p1 = np.array(a['n'], float), np.array(a['from'], float), np.array(a['to'], float)
        if a['kind'] == 'wall':
            if a['side'] in across:
                i, w = 0 if a['side'] in 'FB' else 1, walls[a['side']]
                near = [min(('L', 'R') if i == 0 else ('F', 'B'), key=lambda z: abs({'L': x0, 'R': x1, 'F': y0, 'B': y1}[z] - w[e])) for e in ('from', 'to')]
                size = [abs(walls[z]['to'] - walls[z]['from']) if z in walls else 0.0 for z in near]
                first, last = across if sign > 0 else across[::-1]
                psi = shelter(w, (x1 - x0 if axis == 'X' else y1 - y0, walls[first]['h'])) if a['side'] == last and first in walls else 1.0
                put(a['element'], d * a['width'] * float(np.mean([wall_cp(w, p0[i] + f * (p1[i] - p0[i]), size, psi) for f in t])))
            else:
                put(a['element'], d * a['width'] * 2 * c['cfr'])
            continue
        # הרצועה של הפטה, במידות אופקיות. בדו-שיפועי היא נשארת בצד שלה
        x, mid = (p0[0] + p1[0]) / 2, (x0 + x1) / 2
        lo, hi, side = (x0, x1, 'LR') if c['kind'] == 'mono' else (x0, mid, 'L') if n @ np.array(s['ax'], float) < 0 else (mid, x1, 'R')
        tx = (np.clip(x + (t - .5) * a['width'] * np.cos(al), lo, hi) - x0) / (x1 - x0)
        if local:
            ty = (np.clip(p0[1] + t * (p1[1] - p0[1]), y0, y1) - y0) / (y1 - y0)
            cp = even([np.mean([C[zone(c['kind'], u, v)][up] for u in tx]) for v in ty])
        elif c['kind'] == 'mono' and not k:
            # איור 7.16: השקול ברבע מהשפה שמול הרוח. שקול לכך: לחץ כפול על החצי הקרוב
            cp = 2 * C['cf'][up] * float(np.mean((tx if sign > 0 else 1 - tx) < .5))
        else:
            cp = C['cf'][up] if side in sides or side == 'LR' else 0.0
        g = d - n * (n @ d)
        put(a['element'], -n * cp * a['width'] + g / np.linalg.norm(g) * 2 * c['cfr'] * a['width'])
    if not local:  # 7.7: שלד חשוף, בלי הסתרה בין רכיבים
        E = {e['id']: e for e in M['elements']}
        for b in c['bare']:
            e = E[b['element']]
            x = np.array(M['nodes'][e['j']], float) - np.array(M['nodes'][e['i']], float)
            x /= np.linalg.norm(x)
            v = np.array(e['web'], float)
            v = v - x * (v @ x)
            v /= np.linalg.norm(v)
            u = np.cross(v, x)
            put(b['element'], c['cfm'] * (b['h'] * (d @ u) * u + b['b'] * (d @ v) * v))
    return W


def check(s):
    """הסיווג נעשה בתוכנה, ונבדק כאן שוב מתוך השטחים"""
    o, c, t = s.get('open'), s.get('canopy'), T['internal']
    if c:
        for k, (lo, hi) in RANGE.items():
            if isinstance(c.get(k), bool) or not isinstance(c.get(k), (int, float)) or not lo <= c[k] <= hi:
                raise ValueError(f'ערך חסר או לא תקין לגג פתוח: {k}')
        coef(c['kind'], s['slope'], c['phi'])
    if o:
        if not 0 <= o['leak'] <= .01 or not o['list'] or any(a <= 0 for a in o['faces'].values()):
            raise ValueError('נתוני הפתחים אינם תקינים')
        wide = [f for f, a in o['faces'].items() if sum(x['area'] for x in o['list'] if x['side'] == f) > t['open_side'] * a]
        if len(wide) > 1:
            raise ValueError('פתחים מעל 30% בשני צדדים לפחות: מקדמי מבנה סגור אינם חלים (7.2.9(2))')


def internal(s, cpe, h_d, base):
    """(גבוה, נמוך) ללחץ הפנימי בכיוון רוח אחד. cpe(פתח) → המקדם החיצוני הממוצע מולו.
    נבדקים המצב שבו רק מה שפתוח תמיד פתוח, והמצב שבו גם השערים פתוחים. התוצאה היא המעטפת."""
    o = s.get('open')
    if not o:
        return base
    t, got = T['internal'], []
    fixed = [x for x in o['list'] if not x['door']]
    for l in ([fixed, o['list']] if len(fixed) < len(o['list']) else [fixed]):
        A = {f: sum(x['area'] for x in l if x['side'] == f) for f in o['faces']}
        big = max(A, key=A.get)
        rest = sum(A[f] + (o['leak'] * o['faces'][f]) for f in A if f != big)
        if not l:
            got += base
        elif A[big] >= t['dominant'][0] * rest:
            r = A[big] / rest if rest else float('inf')
            got.append(float(np.interp(r, t['dominant'], t['share'])) * sum(x['area'] * cpe(x) for x in l if x['side'] == big) / A[big])
        else:
            mu = sum(x['area'] for x in l if cpe(x) <= 0) / sum(A.values())
            got += [*base, float(np.interp(h_d, t['h_d'], [np.interp(mu, m, c) for m, c in zip(t['mu'], t['cpi'])]))]
    return max(got), min(got)
