"""הרצה: עומסים, אי-שלמויות, אלכסונים למתיחה, סדר שני, השוואה בין מנועים, וכוחות בקצות האלמנטים.

כלל אחד: אין מעבר שקט למודל אחר. צירוף שלא התכנס נשאר כשל, וההרצה כולה אינה מחזירה כוחות.
"""
import math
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


def factored(cases, f):
    W = {}
    for c, k in f.items():
        for e, w in cases[c].items():
            W[e] = W.get(e, 0) + k * np.asarray(w)
    return W


def tension_only(engine, M, W, P, second, start):
    """מערך פעיל: אלכסון לחוץ יוצא מהמודל, ואלכסון רפוי שמתארך חוזר. נעצר רק כשהמצב עקבי.
    כשמצב חוזר על עצמו משנים בכל סבב רק את האלכסון הראשון ברשימה שאינו עקבי (הכלל של Murty, שבסדר ראשון מתכנס תמיד). תנאי העצירה אינו משתנה."""
    ties = {e['id']: e for e in M['elements'] if e['kind'] == 'tie'}
    active, seen, single = set(start) if start is not None else set(ties), set(), False
    for n in range(1, 5 * MAX_ROUNDS + 1):
        key = frozenset(active)
        if key in seen:
            if single:
                raise adapters.NoConvergence('האלכסונים מתחלפים בין מצב רפוי למתוח ואין מצב עקבי')
            single, seen = True, set()
        seen.add(key)
        r = engine(M, W, P, second, active)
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
        if single:
            one = {next(k for k in ties if k in drop or k in back)}
            drop, back = drop & one, back & one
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


def part(M, role):
    """האלמנטים מתפקיד אחד, על סמכים קבועים במקום שבו הם יושבים על השלד. לצירוף של לחץ מקומי: הוא תקף להם בלבד (EN 1991-1-4 7.3(5))."""
    el = [e for e in M['elements'] if e['role'] == role]
    mine, ids = {e[k] for e in el for k in 'ij'}, {e['member'] for e in el}
    links = [l for l in M['links'] if l['i'] in mine or l['j'] in mine]
    held = {l[k] for l in links for k in 'ij' if l[k] not in mine} | {e[k] for e in M['elements'] if e['role'] != role for k in 'ij' if e[k] in mine}
    own = {s['node']: s['fix'] for s in M['supports'] if s['node'] in mine}
    return {**M, 'elements': el, 'links': links, 'nodes': {k: v for k, v in M['nodes'].items() if k in mine | held}, 'columns': [], 'stubs': [s for s in M['stubs'] if s['member'] in ids],
            'ends': [e for e in M['ends'] if e['member'] in ids], 'track': [k for k in M['track'] if k in ids],
            'supports': [dict(node=k, joint='', fix=[1] * 6) for k in sorted(held)] + [dict(node=k, joint='', fix=f) for k, f in own.items() if k not in held]}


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
        if want[n]['kind'] != c['kind'] or want[n].get('only') != c['only'] or set(a) != set(b) or any(abs(a[k] - b[k]) > 1e-9 for k in a):
            raise LD.LoadError(f'המקדמים של צירוף {n} שונים בין התוכנה למנוע')


def run(M, progress=lambda done, total: None, cancelled=lambda: False, main=adapters.opensees, second=adapters.pynite):
    check_model(M)
    cases, combos, facts, notes = LD.build(M)
    rows, ends, reasons, status, mem = [], [], [], 'ok', {}
    whole, parts = M, {}
    jobs = expand(combos)
    check_plan(M, jobs)
    for i, (name, c, d) in enumerate(jobs):
        if cancelled():
            raise InterruptedError
        progress(i, len(jobs))
        row = dict(id=name, kind=c['kind'], text=c['text'] + (f'. סטיית עמודים {d[0]}{"+" if d[1] > 0 else "−"}' if d and c['kind'] == 'uls' and not c['only'] else ''), ok=False, d=0.0, drift=0.0, slack=0, amp=0.0, residual=0.0, diff=None)
        if c['only']:
            row['only'] = c['only']
        rows.append(row)
        W = factored(cases, c['factors'])
        M = whole
        if c['only']:
            M = parts[c['only']] = parts.get(c['only']) or part(whole, c['only'])
            W = {e['id']: W[e['id']] for e in M['elements'] if e['id'] in W}
        height = {q['top']: q for q in M['columns']}
        P = stub_points(M, W)
        act = None
        try:
            uls = c['kind'] == 'uls'
            if uls:
                start = main(M, W, P, False, None)
                P = add(P, imperfection(M, start, *d))
            first, act, _ = tension_only(main, M, W, P, False, None)
            r, act, _ = tension_only(main, M, W, P, True, act) if uls else (first, act, 1)
        except adapters.NoConvergence as x:
            row['why'] = str(x)
            if row['why'] == 'המבנה אינו יציב' or 'מתחלפים' in row['why']:  # המנוע השני יודע לומר איזה אלמנט זז או קורס
                try:
                    second(M, W, P, uls, act)
                except adapters.NoConvergence as y:
                    row['why'] = str(y)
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
        if uls:
            try:
                b = second(M, W, P, True, act)
            except adapters.NoConvergence as x:
                row.update(ok=False, why=f'מנוע ההשוואה לא השלים: {x}')
                continue
            row['diff'], bad = compare(M, r, b)
            if bad:
                status = 'mismatch'
                row.update(ok=False, why='פער בין המנועים מעל הסף: ' + ', '.join({'N': 'כוח', 'M': 'מומנט', 'd': 'תזוזה'}[k] for k in bad))
                continue
            ends += [dict(e, combo=name) for e in end_forces(M, r)]
            for k, (x, f) in member_forces(M, r, W).items():
                mem.setdefault(k, dict(x=x, f={}))['f'][name] = f
    M = whole
    progress(len(jobs), len(jobs))
    fail = [x for x in rows if not x['ok']]
    if fail:
        status = 'mismatch' if status == 'mismatch' and all((x.get('why') or '').startswith('פער') for x in fail) else 'failed'
        reasons.append(f'{len(fail)} מתוך {len(rows)} צירופים לא הושלמו. אין מסירה של כוחות חלקיים')
    v = adapters.versions()
    notes += ['אנליזה אלסטית. עיוות מלוכד בחתך פתוח וקשיחות סיבובית של מחברים לא נכללו', 'פיתול מסדר שני (N·Ip/A) לא נכלל. בסככת ברירת המחדל השפעתו נמדדה: עד 0.2 kN, 0.2 kNm ו-1.5 מ"מ', 'קשיחות העיוות של החתך לא נכללה, ולכן עומס הקריסה בפיתול מחמיר. קריסה צידית-פיתולית מוכרעת בבדיקת האלמנט, שעדיין אינה בתוכנה', f'סטיית עמודים: φ=1/{LD.num(1 / M["factors"]["phi0"]).removesuffix(".0")}·αh, αm={LD.num(M["factors"]["am"]).removesuffix(".0")}. סטיות מקומיות נכללות בבדיקת האלמנט, לא כאן']
    return dict(format='k27-forces/1', units=dict(force='kN', moment='kNm'), engine=dict(name='OpenSees', version=v['OpenSees']), modelKey=M['modelKey'], loadsKey=M['loadsKey'], inputKey=M['inputKey'],
                ends=ends if status == 'ok' else [], members=mem if status == 'ok' else {}, report=dict(status=status, check=f'PyNite {v["PyNite"]}', combos=rows, facts=facts, notes=notes, reasons=reasons))
