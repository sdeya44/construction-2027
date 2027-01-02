"""מתאמי מנועים: k27-model/5 → OpenSees או PyNite. N, mm.

החוזה זהה לשני המנועים, ולכן אפשר להחליף אחד מהם בלי לגעת בשאר:
solve(M, loads, points, second, active) → {'f': {רכיב: 12 כוחות}, 'd': {צומת: 3 תזוזות}, 'r': {צומת: 3 תגובות}}
כוחות הקצה בצירי האלמנט [x, u, v]: v כיוון גובה החתך, u = v × x. פועלים על האלמנט.
הכוחות מאזנים את התגובות בגאומטריה המקורית של הצומת, גם בסדר שני.
PyNite: משמש כאן למטריצות האלמנט, והפתרון הוא שלנו. analyze_PDelta שלו מעדכן את הכוחות הציריים פעם אחת בלבד,
וכאן הם מתעדכנים עד התכנסות.
קשר קשיח בין צירים (פטה אל קורה או אל עמוד) מחושב בסדר שני כמו כל רכיב. כך נכלל גם עומס שמופעל רחוק מציר האלמנט ומנסה לפתל אותו.
המנועים אינם כוללים קשיחות עיוות של החתך, ולכן עומס הקריסה בפיתול שלהם מחמיר. התכן הסופי שייך לבדיקת האלמנט.
פיתול מסדר שני (N·Ip/A) הוצא מהמטריצה של PyNite, משום שהוא אינו קיים ב-OpenSees. לכן הוא אינו נכלל בתוצאה.
active: מוטות המתיחה שפעילים. האחרים אינם במודל, ולכן אין תלות בטיפול של המנוע במתיחה בלבד.
"""
import numpy as np

E, G = 210000.0, 81000.0
RIGID = dict(A=1e5, Iy=1e9, Iz=1e9, It=1e9)


MAX_ITER = 40
# מ"מ. רעש העיגול בסככה עם חלוקה עדינה הוא כ-0.001, וסף הפער בין המנועים 2
STEP = 5e-3
ROLE = dict(column='עמוד', rafter='קורת גג', beam='קורה', brace='אלכסון', purlin='פטת גג', girt='פטת קיר', chord='חגורה', web='מוט מסבך')


class NoConvergence(RuntimeError):
    """member: האלמנט שקרס. נרשם רק בכשל של קריסה, שבו פרופיל חזק יותר עוזר"""

    def __init__(self, text, member=None):
        super().__init__(text)
        self.member = member


def axes(M, e):
    """נשמר על האלמנט עצמו. check_model מנקה לפני כל הרצה."""
    if '_ax' not in e:
        e['_ax'] = _axes(M, e)
    return e['_ax']


def _axes(M, e):
    a, b = (np.array(M['nodes'][e[k]], float) for k in 'ij')
    L = float(np.linalg.norm(b - a))
    x = (b - a) / L
    v = np.array(e['web'], float)
    v = v - x * (v @ x)
    v /= np.linalg.norm(v)
    return L, x, np.cross(v, x), v


def parts(M, active):
    """כל מה שנושא: אלמנטים (בלי אלכסונים רפויים) וקשרים קשיחים"""
    for e in M['elements']:
        if e['kind'] != 'tie' or active is None or e['id'] in active:
            yield e, M['sections'][e['profile']], e['kind'] != 'frame'
    for l in M['links']:
        axes(M, l)
        yield {**l, 'relI': '', 'profile': '~rigid'}, RIGID, False


def _loads(M, loads, points, active):
    """עומס קווי על רכיבי מסגרת, וכוחות בצמתים מאלכסונים ומזיזים"""
    line, node = {}, {k: np.zeros(3) for k in M['nodes']}
    for e in M['elements']:
        w = loads.get(e['id'])
        if w is None or not np.any(w):
            continue
        if e['kind'] == 'frame':
            line[e['id']] = np.asarray(w, float)
        else:  # משקל האלכסון עובר לקצותיו, גם כשהוא רפוי
            L = axes(M, e)[0]
            for k in 'ij':
                node[e[k]] += np.asarray(w) * L / 2
    for k, p in points.items():
        node[k] += p
    return line, node


def opensees(M, loads, points, second, active):
    import openseespy.opensees as o
    o.wipe()
    o.model('basic', '-ndm', 3, '-ndf', 6)
    nid = {k: i + 1 for i, k in enumerate(M['nodes'])}
    for k, n in M['nodes'].items():
        o.node(nid[k], *map(float, n))
    P = list(parts(M, active))
    rot = {e[k] for e, _, t in P if not t for k in 'ij'}
    fix = {s['node']: list(s['fix']) for s in M['supports']}
    for k in M['nodes']:
        f = fix.get(k, [0] * 6)
        if k not in rot:
            f = f[:3] + [1, 1, 1]
        if any(f):
            o.fix(nid[k], *f)
    line, node = _loads(M, loads, points, active)
    o.timeSeries('Linear', 1)
    o.pattern('Plain', 1, 1)
    tag = {}
    for t, (e, s, truss) in enumerate(P, 1):
        _, x, u, v = axes(M, e)
        i, j = nid[e['i']], nid[e['j']]
        tag[e['id']] = t
        o.geomTransf('PDelta' if second else 'Linear', t, *map(float, v))
        # אלכסון: רכיב מסגרת משוחרר בשני קצותיו, כדי שגם הוא יקבל את אפקט הסדר השני
        code = [3 if truss else sum(b for b, k in ((1, 'relI'), (2, 'relJ')) if m in e[k]) for m in ('Mz', 'My')]
        o.element('elasticBeamColumn', t, i, j, s['A'], E, G, s['It'], s['Iy'], s['Iz'], t, '-releasez', code[0], '-releasey', code[1])
        if e['id'] in line:
            q = line[e['id']]
            o.eleLoad('-ele', t, '-type', '-beamUniform', float(q @ u), float(q @ v), float(q @ x))
    for k, p in node.items():
        if np.any(p):
            o.load(nid[k], *map(float, p), 0.0, 0.0, 0.0)
    o.system('UmfPack')
    o.numberer('RCM')
    o.constraints('Plain')
    o.test('NormDispIncr', 1e-6, 60)
    o.algorithm('Newton' if second else 'Linear')
    o.integrator('LoadControl', 1.0)
    o.analysis('Static')
    if o.analyze(1) != 0:
        raise NoConvergence('OpenSees לא התכנס')
    o.reactions()
    f = {k: list(o.eleResponse(t, 'localForce')) for k, t in tag.items()}
    if second:  # הגזירה נמסרת בצירי האלמנט המקוריים, כדי שתאזן את התגובות. OpenSees מוסר אותה בלי N·Δ/L
        for e, _, _ in P:
            L, _, u, v = axes(M, e)
            g, q = np.array(o.nodeDisp(nid[e['j']])[:3]) - np.array(o.nodeDisp(nid[e['i']])[:3]), f[e['id']]
            for k, a in ((1, u), (2, v)):
                t = q[6] * float(g @ a) / L
                q[k] -= t
                q[k + 6] += t
    out = dict(f=f, d={k: o.nodeDisp(n)[:3] for k, n in nid.items()}, r={s['node']: o.nodeReaction(nid[s['node']])[:3] for s in M['supports']})
    if not np.isfinite(np.array(list(out['d'].values()))).all() or np.abs(np.array(list(out['d'].values()))).max() > 5000:
        raise NoConvergence('המבנה אינו יציב')
    return out


_CELL = {}


def _cell(L, s):
    """מטריצות אלמנט מ-PyNite: קשיחות, קשיחות גאומטרית לכוח מתיחה של 1N, ותגובות קצה לעומס אחיד של 1N/mm בכל ציר"""
    key = (round(L, 6), s['A'], s['Iy'], s['Iz'], s['It'])
    if key not in _CELL:
        from Pynite import FEModel3D
        m = FEModel3D()
        m.add_material('S', E, G, .3, 0)
        m.add_node('i', 0, 0, 0)
        m.add_node('j', L, 0, 0)
        m.add_section('P', s['A'], s['Iz'], s['Iy'], s['It'])
        m.add_member('m', 'i', 'j', 'S', 'P')
        for d in ('Fx', 'Fy', 'Fz'):
            m.add_member_dist_load('m', d, 1, 1, case=d)
            m.add_load_combo(d, {d: 1})
        q = m.members['m']
        kg = np.array(q.kg(1.0), float)
        kg[np.ix_([3, 9], [3, 9])] = 0  # הסבר בראש הקובץ
        _CELL[key] = np.array(q.ke(), float), kg, np.hstack([np.array(q.fer(d), float).reshape(12, 1) for d in ('Fx', 'Fy', 'Fz')])
    return _CELL[key]


SPLIT = 4


def _condensed(L, s, t, w):
    """רכיב לחוץ בסדר שני: ארבעה חלקים שהצמתים הפנימיים שלהם מצומצמים בתוך הרכיב.
    רכיב קובי אחד מעריך את עומס הקריסה בין שני פרקים ב-22% יותר מדי. ארבעה חלקים: 0.05%."""
    ke, kg, fer = _cell(L / SPLIT, s)
    k, f, n = ke + kg * t, fer @ w, 6 * (SPLIT + 1)
    K, F = np.zeros((n, n)), np.zeros(n)
    for i in range(SPLIT):
        d = slice(6 * i, 6 * i + 12)
        K[d, d] += k
        F[d] += f
    a, b = np.r_[0:6, n - 6:n], np.arange(6, n - 6)
    I = K[np.ix_(b, b)]
    h = np.linalg.solve(I, np.column_stack([K[np.ix_(b, a)], F[b]]))
    return K[np.ix_(a, a)] - K[np.ix_(a, b)] @ h[:, :12], F[a] - K[np.ix_(a, b)] @ h[:, 12], np.linalg.eigvalsh(I)[0] > 0


def _weakest(M, K, free, n, moves=False, who=None):
    """איזה אלמנט זז הכי הרבה בצורת הקריסה הנמוכה, כדי שהמשתמש יידע מה לחזק"""
    from scipy.sparse.linalg import eigsh
    for shift in (-1.0, -1e2, -1e4, -1e6):
        try:
            w, v = eigsh(K, k=2, sigma=shift, which='LM')
        except Exception:  # הצורה היא מידע נוסף בלבד. הכשל עצמו כבר ידוע
            continue
        if moves or min(w) <= 0:
            break
    else:
        return ''
    z = np.zeros(6 * len(n))
    z[free] = v[:, int(np.argmin(w))]
    move = np.linalg.norm(z.reshape(-1, 6)[:, :3], axis=1)
    at = {k: move[i // 6] for k, i in n.items()}
    e = max(M['elements'], key=lambda q: at[q['i']] + at[q['j']])
    if who is not None:
        who.append(e['member'])
    return f": {ROLE.get(e.get('role'), 'רכיב')} {e['profile']} ({e['member']}) {'חופשי לזוז' if moves else 'קורס ראשון'}"


def pynite(M, loads, points, second, active):
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import splu
    n = {k: i * 6 for i, k in enumerate(M['nodes'])}
    P = list(parts(M, active))
    line, node = _loads(M, loads, points, active)
    B = []
    for e, s, truss in P:
        L, x, u, v = axes(M, e)
        ke, kg, fer = _cell(L, s)
        R = np.array([x, v, -u])  # צירי PyNite: y כיוון הגובה, z = x × y
        rel = [k for k, c in ((4, 'Mz'), (5, 'My')) if truss or c in e['relI']] + [k + 6 for k, c in ((4, 'Mz'), (5, 'My')) if truss or c in e['relJ']]
        w = R @ line[e['id']] if e['id'] in line else np.zeros(3)
        # מתחת ל-2% מעומס אוילר אין הבדל בין רכיב אחד לארבעה
        B.append((e['id'], (L, s, w, .02 * np.pi**2 * E * min(s['Iy'], s['Iz']) / L**2), np.kron(np.eye(4), R), ke, kg, fer @ w, rel, np.r_[n[e['i']]:n[e['i']] + 6, n[e['j']]:n[e['j']] + 6]))
    size = 6 * len(n)
    F = np.zeros(size)
    for k, p in node.items():
        F[n[k]:n[k] + 3] += p
    fixed = np.zeros(size, bool)
    rot = {e[k] for e, _, t in P if not t for k in 'ij'}
    for k in n:
        fixed[n[k] + 3:n[k] + 6] = k not in rot
    for s in M['supports']:
        fixed[n[s['node']]:n[s['node']] + 6] |= np.array(s['fix'], bool)
    free = np.flatnonzero(~fixed)
    I, J = (np.concatenate([np.array(f(b[7])).ravel() for b in B]) for f in (lambda q: np.repeat(q, 12), lambda q: np.tile(q, 12)))
    N, D = np.zeros(len(B)), None
    role, prof = {e['id']: e.get('role') for e in M['elements']}, {e['id']: e['profile'].split('~')[0] for e in M['elements']}
    for _ in range(MAX_ITER):
        parts_, rhs, V, low = [], F.copy(), [], []
        for (i, geo, T, ke, kg, f0, rel, dof), t in zip(B, N):
            k, f, sound = ke + kg * t if second else ke, f0, True
            if second and t < -geo[3]:
                k, f, sound = _condensed(*geo[:2], t, geo[2])
            if second and t < 0 and not (sound and (not rel or np.linalg.eigvalsh(k[np.ix_(rel, rel)])[0] > 0)):
                low.append((i, t))
            if rel:  # שחרור: עיבוי של הקשיחות הכוללת, כולל החלק הגאומטרי
                h = np.linalg.solve(k[np.ix_(rel, rel)], np.column_stack([k[rel], f[rel]]))
                f = f - k[:, rel] @ h[:, 12]
                k = k - k[:, rel] @ h[:, :12]
            parts_.append((T.T @ k @ T).ravel())
            rhs[dof] -= T.T @ f
            V.append((k, f))
        K = coo_matrix((np.concatenate(parts_), (I, J)), (size, size)).tocsc()
        try:
            lu = splu(K[free][:, free], permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0.0, options=dict(SymmetricMode=True))
            z = lu.solve(rhs[free])
        except RuntimeError as x:
            raise NoConvergence('המבנה אינו יציב' + _weakest(M, K[free][:, free], free, n, True)) from x
        last, D = D, np.zeros(size)
        D[free] = z
        if not np.isfinite(z).all() or np.abs(D).max() > 5000:
            raise NoConvergence('המבנה אינו יציב' + _weakest(M, K[free][:, free], free, n, True))
        f = [k @ (T @ D[dof]) + f0 for (_, _, T, *_, dof), (k, f0) in zip(B, V)]
        if not second or (last is not None and np.abs(D - last).max() < STEP):
            # מעל עומס הקריסה למשוואות יש פתרון, אבל המטריצה אינה חיובית והפתרון חסר משמעות
            for i, t in low:
                raise NoConvergence(f'{ROLE.get(role[i], "רכיב")} {prof[i]} ({i}) נלחץ ב-{-t / 1e3:.1f} kN, מעל כוח הקריסה שלו', i.split('#')[0])
            if len(free) and (not np.array_equal(lu.perm_r, lu.perm_c) or lu.U.diagonal().min() <= 0):
                who = []
                text = _weakest(M, K[free][:, free], free, n, who=who)
                raise NoConvergence('העומס גבוה מעומס הקריסה של המבנה' + text, *who)
            break
        N = np.array([(q[6] - q[0]) / 2 for q in f])
    else:
        raise NoConvergence(f'PyNite: לא התכנס ב-{MAX_ITER} סבבים')
    r = -F
    for (_, _, T, *_, dof), q in zip(B, f):
        r[dof] += T.T @ q
    out = {b[0]: [float(x) for a in (0, 6) for x in (q[a], -q[a + 2], q[a + 1], q[a + 3], -q[a + 5], q[a + 4])] for b, q in zip(B, f)}
    return dict(f=out, d={k: D[i:i + 3].tolist() for k, i in n.items()}, r={s['node']: r[n[s['node']]:n[s['node']] + 3].tolist() for s in M['supports']})


def versions():
    from importlib.metadata import version
    return dict(OpenSees=version('openseespy'), PyNite=version('PyNiteFEA'), eurocodepy=version('eurocodepy'))


def crossing_nodes(M):
    """צומת שנופל על אלמנט ואינו שייך לו. זרוע קשיחה שיוצאת מקצה האלמנט לאורכו, כמו היסט של עמוד חזית, אינה טעות: הצומת שלה מחובר לקצה.
    אותה בדיקה נמצאת בתוכנה, ב-src/analysis/crossing.ts, כדי לעצור לפני ההרצה"""
    tied = {p for l in M['links'] for p in ((l['i'], l['j']), (l['j'], l['i']))}
    K = list(M['nodes'])
    X = np.array([M['nodes'][k] for k in K], float)
    out = []
    for e in [*M['elements'], *M['links']]:
        a, b = np.array(M['nodes'][e['i']], float), np.array(M['nodes'][e['j']], float)
        L = np.linalg.norm(b - a)
        t = (X - a) @ (b - a) / L
        d = np.linalg.norm(X - a - np.outer(t / L, b - a), axis=1)
        for k in np.flatnonzero((t > 0.5) & (t < L - 0.5) & (d < 0.5)):
            if K[k] not in (e['i'], e['j']) and not {(K[k], e['i']), (K[k], e['j'])} & tied:
                out.append((K[k], e['id']))
    return out
