"""הרצה: עומסים, אי-שלמויות, אלכסונים למתיחה, סדר שני, השוואה בין מנועים, וכוחות בקצות האלמנטים.

כלל אחד: אין מעבר שקט למודל אחר. צירוף שלא התכנס נשאר כשל, וההרצה כולה אינה מחזירה כוחות.
"""
import math
import os
import numpy as np
import adapters
import loads as LD

MAX_ROUNDS = 20
RESIDUAL = 0.1  # kN
# סף הפער בין המנועים: ערך מוחלט, או חלק מהערך המרבי באותו צירוף
LIMIT = {'N': (0.5, 0.01), 'M': (0.5, 0.01), 'd': (2.0, 0.03)}


def stub_points(M, W):
    first = {}
    for e in M['elements']:
        first.setdefault(e['member'], []).append(e)
    P = {}
    for s in M['stubs']:
        l = first[s['member']]
        e = min((l[0], l[-1]), key=lambda q: 0 if s['node'] in (q['i'], q['j']) else 1)
        P[s['node']] = P.get(s['node'], 0) + np.asarray(W.get(e['id'], np.zeros(3))) * s['length']
    return P


def without_lines(M, keep=()):
    """השלד בלי המוטות שמחזיקים רק את האגף החופשי של הפטות. המשקל שלהם עובר לצמתים. keep: אלמנטים שנשארים."""
    L = {e['id']: e for e in M['elements'] if e['role'] == 'line' and e['member'] not in keep}
    if not L:
        return M
    out = {e['member'] for e in L.values()}
    return {**M, 'elements': [e for e in M['elements'] if e['id'] not in L], 'ends': [e for e in M['ends'] if e['member'] not in out], 'track': [k for k in M['track'] if k not in out], 'light': list(L.values())}


def nodal(M, W):
    """מה שפועל בצמתים: זיזים קצרים, ומשקל של מוטות שאינם במודל"""
    P = stub_points(M, W)
    for e in M.get('light', []):
        if e['id'] in W:
            for k in 'ij':
                P[e[k]] = P.get(e[k], 0) + np.asarray(W[e['id']]) * adapters.axes(M, e)[0] / 2
    return P


def factored(cases, f):
    W = {}
    for c, k in f.items():
        for e, w in cases[c].items():
            W[e] = W.get(e, 0) + k * np.asarray(w)
    return W


def tension_only(engine, M, W, P, second, start, single=False):
    """מערך פעיל: אלכסון לחוץ יוצא מהמודל, ואלכסון רפוי שמתארך חוזר. נעצר רק כשהמצב עקבי.
    כשמצב חוזר על עצמו משנים בכל סבב רק את האלכסון הראשון ברשימה שאינו עקבי (הכלל של Murty, שבסדר ראשון מתכנס תמיד). תנאי העצירה אינו משתנה."""
    ties = {e['id']: e for e in M['elements'] if e['kind'] == 'tie'}
    active, seen = set(start) if start is not None else set(ties), set()
    last = None  # המערך האחרון שנפתר, והאלכסונים שאינם עקביים בו
    for n in range(1, 5 * MAX_ROUNDS + 1):
        key = frozenset(active)
        if key in seen:
            if single:
                raise adapters.NoConvergence('האלכסונים מתחלפים בין מצב רפוי למתוח ואין מצב עקבי')
            single, seen = True, set()
        seen.add(key)
        try:
            r = engine(M, W, P, second, active)
        except adapters.NoConvergence:
            # שני האלכסונים של אותו X נרפו יחד, למשל כשהעמודים רק מתקצרים ממשקל, ונשאר מנגנון. חוזרים למערך האחרון שנפתר ומוציאים אלכסון אחד בכל סבב:
            # בלי בן זוגו האלכסון שנשאר נושא רק מה ששיווי המשקל דורש ממנו, ואינו נלחץ מההתקצרות
            if last is None:
                raise
            base, left = last
            if not left:
                raise
            k, left = left[0], left[1:]
            last, active, single, seen = (base, left), base ^ {k}, True, seen - {frozenset(base ^ {k})}
            continue
        drop = {k for k in active if r['f'][k][6] < -1.0}
        back = set()
        for k, e in ties.items():
            if k in active:
                continue
            L, x, _, _ = adapters.axes(M, e)
            if (np.array(r['d'][e['j']]) - np.array(r['d'][e['i']])) @ x > 1e-6 * L:
                back.add(k)
        if not drop and not back:
            return r, active, n
        wrong = [k for k in ties if k in drop or k in back]
        last = (set(active), wrong[1:] if single else wrong)
        if single:
            drop, back = drop & {wrong[0]}, back & {wrong[0]}
        active = (active - drop) | back
    raise adapters.NoConvergence(f'אין מצב עקבי לאלכסונים אחרי {n} סבבים')


def imperfection(M, r, axis, sign):
    """כוחות אופקיים שקולים לסטיית העמודים, EN 1993-1-1 5.3.2. φ0 ו-αm מבסיס התכן."""
    last, P = {}, {}
    for e in M['elements']:
        last.setdefault(e['member'], []).append(e)
    for c in M['columns']:
        l = last[c['member']]
        N = max(0.0, *(max(-r['f'][e['id']][6], r['f'][e['id']][0]) for e in l))
        phi = M['factors']['phi0'] * M['factors']['am'] * min(1.0, max(2 / 3, 2 / math.sqrt(c['height'] / 1e3)))
        # כיווני המבנה, כמו כיווני הרוח. במבנה מסובב הם אינם צירי העולם
        P[c['top']] = P.get(c['top'], 0) + np.array(c['ax' if axis == 'X' else 'ay'], float) * (sign * phi * N)
    return P


def flange_forces(M, main, r, W, P, act, sign):
    """הכוחות שהאגפים הלחוצים מפעילים על הפטות והקשירה, EN 1993-1-1 5.3.3.
    בחגורה של מסבך NEd הוא הלחיצה בחגורה כולה.
    e0 = αm·L/500, NEd = M/h + N/2 (המרבי לאורך הרכיב, באגף שהפטות או מוטות התמיכה מחזיקים), q = 8·NEd·(e0+δq)/L². הכוח פועל בנקודות החיבור של הפטות ומתאזן בקצות הרכיב.
    δq: השקיעה של הקשירה מהכוח הזה ומהעומס, בסדר ראשון. מחושבת בסבבים. קשירה רכה מדי אינה מתכנסת, וזה כשל."""
    S = M.get('stays') or []
    if not S:
        return {}, act, 0.0
    N = []
    for s in S:
        top = 0.0
        for e in s['els']:
            q = r['f'][e['id']]
            for My, n in ((-q[4], -q[0]), (q[10], q[6])):  # My חיובי: מתיחה בצד web
                top = max(top, -n) if s['role'] == 'chord' else max(top, *(-k * My / s['h'] - n / 2 for k in ((1, -1) if s['both'] else (e['side'],))))
        N.append(top)
    dq, D = np.zeros(len(S)), [np.array(s['dir'], float) for s in S]
    for n in range(MAX_ROUNDS):
        F = {}
        for s, k, d, u in zip(S, N, dq, D):
            am = math.sqrt(.5 * (1 + 1 / s['m']))
            q = 8 * k * (am * s['L'] / 500 + d) / s['L']**2
            at = [0.0] + [p['s'] for p in s['pts']] + [s['L']]
            tot = [0.0, 0.0]
            for i, p in enumerate(s['pts'], 1):
                w = q * ((at[i + 1] - at[i - 1]) / 2 + (at[1] / 2 if i == 1 else 0) + ((s['L'] - at[-2]) / 2 if i == len(at) - 2 else 0))
                F[p['node']] = F.get(p['node'], 0) + u * (sign * w)
                tot[0] -= w * (1 - p['s'] / s['L'])
                tot[1] -= w * p['s'] / s['L']
            for k2, w in zip(s['ends'], tot):
                F[k2] = F.get(k2, 0) + u * (sign * w)
        o, act, _ = tension_only(main, M, W, add(P, F), False, act)
        new = np.array([max(abs((np.array(o['d'][p['node']]) - np.array(o['d'][s['ends'][0]]) * (1 - p['s'] / s['L']) - np.array(o['d'][s['ends'][1]]) * p['s'] / s['L']) @ u) for p in s['pts']) for s, u in zip(S, D)])
        if (new > .02 * np.array([s['L'] for s in S])).any():
            i = int(np.argmax(new / np.array([s['L'] for s in S])))
            raise adapters.NoConvergence(f'הקשירה אינה מייצבת את {adapters.ROLE.get(S[i]["role"], "רכיב")} ({S[i]["id"]}): האגף הלחוץ זז {new[i]:.0f} מ"מ, EN 1993-1-1 5.3.3')
        if np.abs(new - dq).max() < .02 * max(1.0, new.max()):
            return F, act, float((new / np.array([s['L'] for s in S])).max())
        dq = new
    raise adapters.NoConvergence('הקשירה אינה מייצבת את האגפים הלחוצים: השקיעה שלה אינה מתכנסת, EN 1993-1-1 5.3.3')


def add(*D):
    out = {}
    for d in D:
        for k, v in d.items():
            out[k] = out.get(k, 0) + v
    return out


def compare(M, a, b):
    ids = [e['id'] for e in M['elements'] if e['id'] in a['f']]
    A, B = (np.array([x['f'][i] for i in ids]) for x in (a, b))
    F, Mo = [0, 1, 2, 6, 7, 8], [3, 4, 5, 9, 10, 11]
    da, db = (np.array([x['d'][k] for k in M['nodes']]) for x in (a, b))
    d = dict(N=np.abs(A - B)[:, F].max() / 1e3, M=np.abs(A - B)[:, Mo].max() / 1e6, d=np.abs(da - db).max())
    top = dict(N=np.abs(A)[:, F].max() / 1e3, M=np.abs(A)[:, Mo].max() / 1e6, d=np.abs(da).max())
    bad = [k for k, (ab, rel) in LIMIT.items() if d[k] > max(ab, rel * top[k])]
    return {k: round(float(v), 4) for k, v in d.items()}, bad


def end_forces(M, r):
    """כוחות על הצומת בצירי האלמנט. kN, kNm. My חיובי: מתיחה בגב העליון."""
    el, ln = ({e['id']: e for e in M[k]} for k in ('elements', 'links'))
    first = {}
    for e in M['elements']:
        first.setdefault(e['member'], e)
    out = []
    for c in M['ends']:
        if 'link' in c:  # אלמנט רציף: הכוח של הקשר, מוטל על צירי האלמנט
            e, f = ln[c['link']], r['f'][c['link']]
            R = np.array(adapters.axes(M, e)[1:])
            _, x, u, v = adapters.axes(M, first[c['member']])
            F, Q = R.T @ np.array(f[6:9]), R.T @ np.array(f[9:12])
            q = dict(N=F @ x, Vy=F @ u, Vz=F @ v, Mx=Q @ x, My=Q @ u, Mz=Q @ v)
        else:
            f = r['f'].get(c['element'], [0.0] * 12)  # אלכסון רפוי אינו נושא כוח
            k, s = (0, -1) if c['at'] == 'i' else (6, 1)
            q = dict(N=s * f[k], Vy=-f[k + 1], Vz=-f[k + 2], Mx=f[k + 3], My=s * f[k + 4], Mz=f[k + 5])
        out.append(dict(joint=c['joint'], member=c['member'], **{n: round(float(v) / (1e6 if n[0] == 'M' else 1e3), 5) for n, v in q.items()}))
    return out


def member_forces(M, r, W):
    """כוחות פנימיים לאורך האלמנטים שהתוכנה ביקשה (M['track']), בתחילת, באמצע ובסוף כל רכיב.
    N מתיחה חיובית. My חיובי: מתיחה בצד +v (גב החתך). Mz חיובי: מתיחה בצד −u. kN, kNm."""
    want, out = set(M['track']), {}
    for e in M['elements']:
        if e['member'] not in want:
            continue
        f, (L, x, u, v) = r['f'].get(e['id'], [0.0] * 12), adapters.axes(M, e)
        a = [-f[0], -f[1], -f[2], -f[3], -f[4], -f[5]]
        b = [f[6], f[7], f[8], f[9], f[10], f[11]]
        w = np.asarray(W.get(e['id'], np.zeros(3)), float) if e['kind'] == 'frame' else np.zeros(3)
        c = [(p + q) / 2 for p, q in zip(a, b)]
        c[4] += float(w @ v) * L**2 / 8
        c[5] -= float(w @ u) * L**2 / 8
        o = out.setdefault(e['member'], ([], []))
        o[0].extend(round(t, 1) for t in (e['x0'], (e['x0'] + e['x1']) / 2, e['x1']))
        o[1].extend(round(float(q) / (1e6 if k > 2 else 1e3), 3) for s in (a, c, b) for k, q in enumerate(s))
    return out


STATIONS = 25


def shape(M, r, W):
    """{רכיב: (מיקום, תזוזה)} ב-25 נקודות לאורך כל רכיב שנדרשת לו שקיעה. מ"מ.
    בין הצמתים: הפתרון המדויק של EI·y'' לפי מומנטי הקצה והעומס הקווי. לכן הוא נכון גם ברכיב יחיד בין שתי תמיכות, עם פרק או רתום. בלי עיוות גזירה, כמו במנוע."""
    want, out, t = {q['id'] for s in M['spans'] for q in s['els']}, {}, np.linspace(0, 1, STATIONS)
    for e in M['elements']:
        if e['id'] not in want:
            continue
        (L, x, u, v), s, f, w = adapters.axes(M, e), M['sections'][e['profile']], r['f'][e['id']], np.asarray(W.get(e['id'], np.zeros(3)), float)

        def bend(a, b, p):  # y'' = a(1-t) + bt + p·t(1-t), ואפס בשני הקצוות
            return L**2 * (a * ((1 - t)**3 - (1 - t)) / 6 + b * (t**3 - t) / 6 + p * (t**3 / 6 - t**4 / 12 - t / 12))
        yv = -bend(-f[4], f[10], float(w @ v) * L**2 / 2) / (adapters.E * s['Iy'])
        yu = bend(-f[5], f[11], -float(w @ u) * L**2 / 2) / (adapters.E * s['Iz'])
        a, d, g = np.array(M['nodes'][e['i']], float), np.array(r['d'][e['i']], float), np.array(r['d'][e['j']], float)
        out[e['id']] = a + np.outer(t, x * L), d + np.outer(t, g - d) + np.outer(yv, v) + np.outer(yu, u)
    return out


def sag(M, S, base=None):
    """השקיעה המרבית בכל מפתח, יחסית לקו שבין התמיכות. בקצה חופשי: יחסית לתמיכה, כולל הסיבוב שלה.
    v: הרכיב האנכי, שלילי מטה. r: השקול בניצב למפתח. כל אחד עם המרחק מתחילת המפתח. top: ההיסט האופקי בין קצות עמוד. base: התזוזות של העומס הקבוע, להחסרה"""
    out = {}
    for s in M['spans']:
        P, D = [], []
        for q in s['els']:
            p, d = S[q['id']]
            d = d - base[q['id']][1] if base else d
            P.append(p[::q['dir']])
            D.append(d[::q['dir']])
        P, D = np.vstack(P), np.vstack(D)
        ax = P[-1] - P[0]
        L = float(np.linalg.norm(ax))
        ax /= L
        at = (P - P[0]) @ ax
        k = np.zeros(len(at)) if s['tip'] == 'b' else np.ones(len(at)) if s['tip'] == 'a' else at / L
        R = D - np.outer(1 - k, D[0]) - np.outer(k, D[-1])
        r = np.linalg.norm(R - np.outer(R @ ax, ax), axis=1)
        i, j = int(np.abs(R[:, 2]).argmax()), int(r.argmax())
        out[s['id']] = dict(v=(float(R[i, 2]), float(at[i])), r=(float(r[j]), float(at[j])))
        if s.get('role') == 'column' and abs(ax[2]) > .9 and not base:
            out[s['id']]['top'] = float(np.linalg.norm((D[-1] - D[0])[:2])), L
    return out


def check_model(M):
    if M.get('format') != 'k27-model/5' or M.get('units') != {'length': 'mm', 'force': 'N'}:
        raise LD.LoadError('המודל אינו בפורמט k27-model/5')
    for e in [*M['elements'], *M['links']]:
        e.pop('_ax', None)
    x = adapters.crossing_nodes(M)
    if x:
        raise LD.LoadError(f'{len(x)} צמתים נופלים על אלמנט שאינו מחובר אליהם, למשל {x[0][0]} על {x[0][1]}')


def expand(combos):
    """צירוף הרס בלי רוח נבדק עם סטיית עמודים לכל אחד מארבעת הכיוונים"""
    jobs = []
    for name, c in combos.items():
        dirs = [c['wind']] if c['wind'] else [('X', 1), ('X', -1), ('Y', 1), ('Y', -1)] if c['kind'] == 'uls' else [None]
        for d in dirs:
            jobs.append((name if len(dirs) == 1 else f'{name}{d[0]}{"+" if d[1] > 0 else "−"}', c, d))
    return jobs


LOCAL = {'purlin': {'purlin'}, 'clad': {'purlin', 'girt', 'hang'}}


def part(M, only):
    """הפטות (purlin), או הפטות, פטות הקיר והתלייה שלהן (clad), על סמכים קבועים במקום שבו הם יושבים על השלד. לצירוף של לחץ מקומי: הוא תקף להם בלבד (EN 1991-1-4 7.3(5))."""
    roles = LOCAL[only]
    on = {e[k] for e in M['elements'] if e['role'] in roles for k in 'ij'}
    # מוט תמיכה שנשען על הפטה פועל איתה. הסמך הקבוע הוא בקצה השני שלו, על השלד
    el = [e for e in M['elements'] if e['role'] in roles or (e['role'] in ('fly', 'hang') and (e['i'] in on or e['j'] in on))]
    own_el = {e['id'] for e in el}
    mine, ids = {e[k] for e in el for k in 'ij'}, {e['member'] for e in el}
    links = [l for l in M['links'] if l['i'] in mine or l['j'] in mine]
    held = {l[k] for l in links for k in 'ij' if l[k] not in mine} | {e[k] for e in M['elements'] if e['id'] not in own_el for k in 'ij' if e[k] in mine}
    own = {s['node']: s['fix'] for s in M['supports'] if s['node'] in mine}
    return {**M, 'elements': el, 'links': links, 'nodes': {k: v for k, v in M['nodes'].items() if k in mine | held}, 'columns': [], 'light': [e for e in M.get('light', []) if e['i'] in mine and e['j'] in mine], 'stubs': [s for s in M['stubs'] if s['member'] in ids],
            'stays': [], 'spans': [s for s in M['spans'] if set(s['members']) <= ids], 'ends': [e for e in M['ends'] if e['member'] in ids], 'track': [k for k in M['track'] if k in ids],
            'supports': [dict(node=k, joint='', fix=[1] * 6) for k in sorted(held)] + [dict(node=k, joint='', fix=f) for k, f in own.items() if k not in held]}


def stiff_bases(M):
    """אותו מודל, עם קפיץ בבסיס במקום פרק: הקטע הקצר שליד הבסיס מקבל את החתך של הקפיץ, והסמך רתום. בציר החלש נשאר פרק."""
    B = {b['element']: b for b in M['bases']}
    held = {b['node'] for b in M['bases']}
    el = [{**{k: v for k, v in e.items() if k != '_ax'}, 'profile': B[e['id']]['profile'], 'rel' + B[e['id']]['at'].upper(): 'Mz'} if e['id'] in B else e for e in M['elements']]
    return {**M, 'elements': el, 'supports': [{**s, 'fix': [1] * 6} if s['node'] in held else s for s in M['supports']]}


def check_plan(M, jobs):
    """הצירופים נקבעו בתוכנה לפני החישוב. המנוע בנה אותם לבדו, וכל פער עוצר את ההרצה."""
    want = {c['id']: c for c in M.get('combos') or []}
    got = {n: c for n, c, _ in jobs}
    if not want:
        raise LD.LoadError('במודל אין רשימת צירופים')
    if set(want) != set(got):
        d = sorted(set(want) ^ set(got))
        raise LD.LoadError(f'רשימת הצירופים במודל שונה מזו של המנוע: {", ".join(d[:6])}')
    for n, c in got.items():
        a, b = want[n]['factors'], c['factors']
        if want[n]['kind'] != c['kind'] or want[n].get('only') != c['only'] or bool(want[n].get('base')) != c['base'] or set(a) != set(b) or any(abs(a[k] - b[k]) > 1e-9 for k in a):
            raise LD.LoadError(f'המקדמים של צירוף {n} שונים בין התוכנה למנוע')


def culprit(x):
    """האלמנט שקרס, כדי שהתוכנה תדע איזה פרופיל להגדיל"""
    return dict(member=x.member) if x.member else {}


def cases_of(M, cases, jobs, main, second, tick=lambda: None):
    """פתרון של רשימת צירופים. אינו תלוי בצירופים אחרים, ולכן אפשר לחלק אותם בין ליבות."""
    rows, ends, status, mem, defl = [], [], 'ok', {}, {}
    full, bare, parts = M, without_lines(M), {}
    whole = without_lines(M, set(M['tied'])) if M.get('tied') else bare  # החלטת המתכנן: קווי הקשירה בגג, בברגים דרוכים
    rocked = stiff_bases(whole) if M.get('bases') else None
    for name, c, d in jobs:
        tick()
        row = dict(id=name, kind=c['kind'], text=c['text'] + (f'. סטיית עמודים {d[0]}{"+" if d[1] > 0 else "−"}' if d and c['kind'] == 'uls' and not c['only'] else ''), ok=False, d=0.0, drift=0.0, slack=0, amp=0.0, residual=0.0, diff=None)
        if c['only']:
            row['only'] = c['only']
        rows.append(row)
        W = factored(cases, c['factors'])
        # היסט ושקיעה נמדדים תמיד בלי הקווים: איתם השלד קשיח יותר, וזה לצד הלא בטוח
        M = rocked if c['base'] else whole if c['kind'] == 'uls' else bare
        if c['only'] == 'line':
            M = full
        elif c['only']:
            M = parts[c['only']] = parts.get(c['only']) or part(bare, c['only'])
            W = {e['id']: W[e['id']] for e in M['elements'] if e['id'] in W}
        P = nodal(M, W)
        W = {e['id']: W[e['id']] for e in M['elements'] if e['id'] in W}
        height = {q['top']: q for q in M['columns']}
        act = None
        b = None
        try:
            uls = c['kind'] == 'uls'
            if uls:
                start = main(M, W, P, False, None)
                P = add(P, imperfection(M, start, *d))
                if not c['only'] and M.get('stays'):
                    try:
                        F, act, bow = flange_forces(M, main, start, W, P, None, d[1])
                        Pf = add(P, F)
                        first, act, _ = tension_only(main, M, W, Pf, False, act)
                        r, act, _ = tension_only(main, M, W, Pf, True, act)
                        b, P, row['bow'] = second(M, W, Pf, True, act), Pf, round(bow, 6)
                    except adapters.NoConvergence as x:
                        # השלד יציב אולי בלי הכוח הזה, ואז שאר התוצאות נמסרות. הצירוף מסומן, והתוכנה חוסמת לפיו
                        row['stay'], act = str(x), None
            if b is None:
                try:
                    first, act, _ = tension_only(main, M, W, P, False, act)
                    r, act, _ = tension_only(main, M, W, P, True, act) if uls else (first, act, 1)
                except adapters.NoConvergence as x:
                    # בכיוון שאין בו כוח כל האלכסונים נרפים מהתקצרות העמודים, והאחרון מתחלף סביב כוח אפס. אותו ניסיון שני כמו למטה, ואותו תנאי עצירה
                    if not uls or 'מתחלפים' not in str(x):
                        raise
                    first, act, _ = tension_only(main, M, W, P, False, None, True)
                    r, act, _ = tension_only(main, M, W, P, True, act, True)
                if uls and any(e['kind'] == 'tie' and e['id'] not in act for e in M['elements']):
                    try:
                        b = second(M, W, P, True, act)
                    except adapters.NoConvergence:
                        # שיווי משקל לא יציב: האלכסונים נרפו בזוגות, ואין מה שיחזיק את השלד לצד. בפועל תזוזה קטנה מותחת אחד מכל זוג.
                        # מתחילים שוב מכל האלכסונים ומוציאים אחד בכל סבב. אם גם אז השלד אינו יציב, הצירוף נכשל למטה
                        try:
                            f2, a2, _ = tension_only(main, M, W, P, False, None, True)
                            r2, a2, _ = tension_only(main, M, W, P, True, a2, True)
                            b = second(M, W, P, True, a2)
                            first, r, act = f2, r2, a2
                        except adapters.NoConvergence:
                            b = None
        except adapters.NoConvergence as x:
            row['why'] = str(x)
            if row['why'] == 'המבנה אינו יציב' or 'מתחלפים' in row['why']:  # המנוע השני יודע לומר איזה אלמנט זז או קורס
                try:
                    second(M, W, P, uls, act)
                except adapters.NoConvergence as y:
                    row['why'] = str(y)
                    x = y
            row.update(culprit(x))
            continue
        L = {e['id']: adapters.axes(M, e)[0] for e in M['elements']}
        total = sum((np.asarray(w) * L[e] for e, w in W.items()), np.zeros(3)) + sum(P.values(), np.zeros(3))
        dm, d1 = (max(float(np.linalg.norm(v)) for v in q['d'].values()) for q in (r, first))
        row.update(ok=True, d=round(dm, 2), amp=round(dm / d1, 3) if d1 > 1e-9 else 1.0, slack=sum(e['kind'] == 'tie' for e in M['elements']) - len(act),
                   residual=round(float(np.abs(total + sum((np.array(v) for v in r['r'].values()), np.zeros(3))).max()) / 1e3, 5),
                   drift=round(max((float(np.linalg.norm((np.array(r['d'][k]) - np.array(r['d'][q['bottom']]))[:2])) / q['height'] for k, q in height.items()), default=0.0), 6))
        if row['residual'] > RESIDUAL:
            row.update(ok=False, why=f'אין שיווי משקל: שארית {row["residual"]:.2f} kN')
            continue
        if not uls:
            # השקיעה מהעומס המשתנה לבדו: ההפרש מהעומס הקבוע, עם אותם אלכסונים פעילים
            Wg = factored(cases, {'G': c['factors']['G']})
            if c['only']:
                Wg = {k: w for k, w in Wg.items() if k in W}
            Pg, Wg = nodal(M, Wg), {k: w for k, w in Wg.items() if k in W}
            S = shape(M, r, W)
            G = shape(M, main(M, Wg, Pg, False, act), Wg)
            for tag, o in (('', sag(M, S)), ('v', sag(M, S, G))):
                for k, q in o.items():
                    for n, (x, at) in q.items():
                        old = defl.setdefault(k, {}).get(tag + n)
                        if old is None or abs(round(x, 2)) > abs(old[0]):
                            defl[k][tag + n] = [round(x, 2), name, round(at)]
        if uls:
            try:
                b = b or second(M, W, P, True, act)
            except adapters.NoConvergence as x:
                row.update(ok=False, why=f'מנוע ההשוואה לא השלים: {x}', **culprit(x))
                continue
            row['diff'], bad = compare(M, r, b)
            if bad:
                status = 'mismatch'
                row.update(ok=False, why='פער בין המנועים מעל הסף: ' + ', '.join({'N': 'כוח', 'M': 'מומנט', 'd': 'תזוזה'}[k] for k in bad))
                continue
            got = end_forces(M, r)
            lone = {e['member'] for e in M['elements'] if e['role'] == 'line'} if c['only'] == 'line' else None
            if lone:
                got = [e for e in got if e['member'] in lone]
            w = next((k for k in c['factors'] if k + 'r' in cases), None)
            if w:  # תושבת שמקבלת מפתח אחד בלבד: השטח העמוס שלה הוא חצי מפתח, ולכן הלחץ גבוה יותר
                Wr = {k: v for k, v in factored(cases, {(k + 'r' if k == w else k): v for k, v in c['factors'].items()}).items() if k in W}
                Pr = stub_points(M, Wr)
                try:
                    near, ar, _ = tension_only(main, M, Wr, Pr, True, act)
                    row['diff'], bad = compare(M, near, second(M, Wr, Pr, True, ar))
                except adapters.NoConvergence as x:
                    row.update(ok=False, why=f'לחץ מקומי על התושבות: {x}', **culprit(x))
                    continue
                if bad:
                    status = 'mismatch'
                    row.update(ok=False, why='פער בין המנועים מעל הסף, בלחץ המקומי על התושבות')
                    continue
                many, one = {}, end_forces(M, near)
                for e in got:
                    many[e['joint']] = many.get(e['joint'], 0) + 1
                got = [a if many[a['joint']] > 1 else b for a, b in zip(got, one)]
            ends += [dict(e, combo=name) for e in got]
            for k, (x, f) in member_forces(M, r, W).items():
                if lone and k not in lone:
                    continue
                mem.setdefault(k, dict(x=x, f={}))['f'][name] = f
    return rows, ends, status, mem, defl


CHUNK = 4
_JOB = {}


def _load(M, cases):
    _JOB.update(M=M, cases=cases)


def _chunk(jobs):
    return cases_of(_JOB['M'], _JOB['cases'], jobs, adapters.opensees, adapters.pynite)


def spread(M, cases, jobs, progress, cancelled, workers):
    """אותו חישוב, מחולק לתהליכים. התוצאה מתחברת לפי סדר הצירופים, ולכן זהה לחישוב בתהליך אחד."""
    from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
    from multiprocessing import get_context
    parts, done = [jobs[i:i + CHUNK] for i in range(0, len(jobs), CHUNK)], 0
    with ProcessPoolExecutor(workers, get_context('spawn'), _load, (M, cases)) as pool:
        F = [pool.submit(_chunk, p) for p in parts]
        left = set(F)
        try:
            while left:
                if cancelled():
                    raise InterruptedError
                ready, left = wait(left, .3, FIRST_COMPLETED)
                done += sum(len(f.result()[0]) for f in ready)
                progress(min(done, len(jobs) - 1), len(jobs))
        except BaseException:
            pool.shutdown(wait=False, cancel_futures=True)
            raise
    return merge([f.result() for f in F])


def merge(parts):
    rows, ends, status, mem, defl = [], [], 'ok', {}, {}
    for r, e, s, m, q in parts:
        rows += r
        ends += e
        status = s if s != 'ok' else status
        for k, v in m.items():
            mem.setdefault(k, dict(x=v['x'], f={}))['f'].update(v['f'])
        for k, o in q.items():
            for t, v in o.items():
                old = defl.setdefault(k, {}).get(t)
                if old is None or abs(v[0]) > abs(old[0]):
                    defl[k][t] = v
    return rows, ends, status, mem, defl


def cores(n):
    """כמה תהליכים להפעיל. K27_WORKERS=1 מבטל את החלוקה. בהרצה קצרה פתיחת התהליכים ארוכה מהחישוב"""
    w = os.environ.get('K27_WORKERS', '')
    return min(int(w) if w.isdigit() and int(w) else min(os.cpu_count() or 1, 6), max(1, n // 12))


def run(M, progress=lambda done, total: None, cancelled=lambda: False, main=adapters.opensees, second=adapters.pynite):
    check_model(M)
    cases, combos, facts, notes = LD.build(M)
    reasons = []
    jobs = expand(combos)
    check_plan(M, jobs)
    got, n = None, cores(len(jobs)) if (main, second) == (adapters.opensees, adapters.pynite) else 1
    if n > 1:
        from concurrent.futures.process import BrokenProcessPool
        try:
            got = spread(M, cases, jobs, progress, cancelled, n)
        except (BrokenProcessPool, OSError):
            pass  # מחשב שחוסם תהליכי משנה: אותו חישוב בתהליך אחד
    if got is None:
        at = iter(range(len(jobs)))

        def tick():
            if cancelled():
                raise InterruptedError
            progress(next(at), len(jobs))
        got = cases_of(M, cases, jobs, main, second, tick)
    rows, ends, status, mem, defl = got
    progress(len(jobs), len(jobs))
    fail = [x for x in rows if not x['ok']]
    if fail:
        status = 'mismatch' if status == 'mismatch' and all((x.get('why') or '').startswith('פער') for x in fail) else 'failed'
        reasons.append(f'{len(fail)} מתוך {len(rows)} צירופים לא הושלמו')
    # צירוף שנכשל אינו מוסר כוחות, והאחרים נמסרים כטיוטה. פער בין המנועים מטיל ספק במודל עצמו, ולכן דבר אינו נמסר
    split = any((x.get('why') or '').startswith('פער') for x in fail)
    if fail:
        reasons.append('יש פער בין המנועים, ולכן לא נמסרו כוחות' if split else 'הכוחות של הצירופים שהושלמו נמסרו לטיוטה בלבד' if ends else 'לא נמסרו כוחות')
    v = adapters.versions()
    notes.append('שקיעות והיסטים: צירוף אופייני עם עומס משתנה אחד, בסדר ראשון ובלי עיוות גזירה, בקשיחות החתך המלא')
    notes += ['אנליזה אלסטית. עיוות מלוכד בחתך פתוח לא נכלל. הקשיחות הסיבובית של ברך ורכס בפלטת קצה נכללה לפי EN 1993-1-8 6.3; מחברים אחרים הם קשיחים או פרקיים לגמרי', 'פיתול מסדר שני (N·Ip/A) לא נכלל. בסככת ברירת המחדל השפעתו נמדדה: עד 0.2 kN, 0.2 kNm ו-1.5 מ"מ', 'קשיחות העיוות של החתך לא נכללה, ולכן עומס הקריסה בפיתול מחמיר. קריסה צידית-פיתולית מוכרעת בבדיקת האלמנט', f'סטיית עמודים: φ=1/{LD.num(1 / M["factors"]["phi0"]).removesuffix(".0")}·αh, αm={LD.num(M["factors"]["am"]).removesuffix(".0")}. סטיות מקומיות נכללות בבדיקת האלמנט, לא כאן']
    return dict(format='k27-forces/1', units=dict(force='kN', moment='kNm'), engine=dict(name='OpenSees', version=v['OpenSees']), modelKey=M['modelKey'], loadsKey=M['loadsKey'], inputKey=M['inputKey'],
                ends=[] if split else ends, members={} if split else mem, defl={s['id']: dict({k: s[k] for k in ('role', 'members', 'L', 'tip')}, **defl[s['id']]) for s in M['spans'] if s['id'] in defl} if status == 'ok' else {}, report=dict(status=status, check=f'PyNite {v["PyNite"]}', combos=rows, facts=facts, notes=notes, reasons=reasons))
