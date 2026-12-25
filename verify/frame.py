"""אנליזה עצמאית: מסגרת מרחבית ליניארית, numpy ו-scipy בלבד. אינה משתמשת ב-OpenSees, ב-PyNite או במתאמים של KAYAN.
הקלט: המודל החישובי והעומסים. נבדק מול פתרונות סגורים ב-__main__."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

E, G = 210000.0, 81000.0
LINK = dict(A=1e5, Iy=1e9, Iz=1e9, It=1e9)


def axes(N, e):
    a, b = np.array(N[e['i']], float), np.array(N[e['j']], float)
    L = np.linalg.norm(b - a)
    x = (b - a) / L
    v = np.array(e['web'], float)
    v -= x * (v @ x)
    v /= np.linalg.norm(v)
    return L, np.array([x, v, np.cross(x, v)])  # ציר 2: גובה החתך. ציר 3: רוחב


def stiffness(s, L):
    """12×12, סדר: ux uy uz rx ry rz בכל קצה. כיפוף בגובה החתך (uy, rz) עם Iy של KAYAN, ולרוחב (uz, ry) עם Iz"""
    k = np.zeros((12, 12))
    for (i, j), c in (((0, 6), E * s['A'] / L), ((3, 9), G * s['It'] / L)):
        k[i, i] += c; k[j, j] += c; k[i, j] -= c; k[j, i] -= c
    for (u, r, sg), I in (((1, 5, 1), s['Iy']), ((2, 4, -1), s['Iz'])):
        a = E * I / L**3
        d = [u, r, u + 6, r + 6]
        m = a * np.array([[12, 6 * L * sg, -12, 6 * L * sg], [6 * L * sg, 4 * L * L, -6 * L * sg, 2 * L * L], [-12, -6 * L * sg, 12, -6 * L * sg], [6 * L * sg, 2 * L * L, -6 * L * sg, 4 * L * L]])
        k[np.ix_(d, d)] += m
    return k


def fixed_end(w, L):
    """תגובות קצה לעומס אחיד בצירי הרכיב"""
    f = np.zeros(12)
    f[[0, 6]] = -w[0] * L / 2
    f[[1, 7]] = -w[1] * L / 2
    f[5], f[11] = -w[1] * L**2 / 12, w[1] * L**2 / 12
    f[[2, 8]] = -w[2] * L / 2
    f[4], f[10] = w[2] * L**2 / 12, -w[2] * L**2 / 12
    return f


def solve(M, W, P, ties=None):
    """→ תזוזות, תגובות (6), כוחות קצה מקומיים"""
    N = M['nodes']
    n = {k: 6 * i for i, k in enumerate(N)}
    F, I, J, V, B = np.zeros(6 * len(n)), [], [], [], []
    rot = set()
    parts = [(e, M['sections'][e['profile']], e['kind'] != 'frame') for e in M['elements'] if e['kind'] != 'tie' or ties is None or e['id'] in ties] + [({**l, 'relI': ''}, LINK, False) for l in M['links']]
    for k, p in P.items():
        F[n[k]:n[k] + 3] += p
    for e in M['elements']:
        if e['kind'] != 'frame' and e['id'] in W:
            L = axes(N, e)[0]
            for k in 'ij':
                F[n[e[k]]:n[e[k]] + 3] += np.asarray(W[e['id']]) * L / 2
    for e, s, bar in parts:
        L, R = axes(N, e)
        k, f = stiffness(s, L), np.zeros(12)
        if not bar:
            rot |= {e['i'], e['j']}
            if e['id'] in W:
                f = fixed_end(R @ np.asarray(W[e['id']], float), L)
        rel = [d + o for o, key in ((0, 'relI'), (6, 'relJ')) for d, c in ((5, 'My'), (4, 'Mz')) if bar or c in e.get(key, '')]
        if rel:
            q = np.linalg.solve(k[np.ix_(rel, rel)], np.column_stack([k[rel], f[rel]]))
            f = f - k[:, rel] @ q[:, 12]
            k = k - k[:, rel] @ q[:, :12]
        T = np.kron(np.eye(4), R)
        d = np.r_[n[e['i']]:n[e['i']] + 6, n[e['j']]:n[e['j']] + 6]
        K = T.T @ k @ T
        I.append(np.repeat(d, 12)); J.append(np.tile(d, 12)); V.append(K.ravel())
        F[d] -= T.T @ f
        B.append((e, T, k, f, d))
    fix = np.zeros(len(F), bool)
    for k in n:
        if k not in rot:
            fix[n[k] + 3:n[k] + 6] = True
    for s in M['supports']:
        fix[n[s['node']]:n[s['node']] + 6] |= np.array(s['fix'], bool)
    K = coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), (len(F),) * 2).tocsr()
    D = np.zeros(len(F))
    D[~fix] = spsolve(K[~fix][:, ~fix], F[~fix])
    R = K @ D - F
    return {k: D[i:i + 6] for k, i in n.items()}, {s['node']: R[n[s['node']]:n[s['node']] + 6] for s in M['supports']}, {e['id']: k @ (T @ D[d]) + f for e, T, k, f, d in B}


def tension_only(M, W, P):
    """אלכסונים למתיחה: מוציאים לחוצים, מחזירים רפויים שהתארכו, עד מצב עקבי"""
    T = {e['id']: e for e in M['elements'] if e['kind'] == 'tie'}
    on = set(T)
    for n in range(200):
        d, r, f = solve(M, W, P, on)
        bad = [k for k in on if f[k][6] < -1] + [k for k, e in T.items() if k not in on and (d[e['j']][:3] - d[e['i']][:3]) @ axes(M['nodes'], e)[1][0] > 1e-6 * axes(M['nodes'], e)[0]]
        if not bad:
            return d, r, f, on
        for k in bad if n < 40 else sorted(bad)[:1]:
            on ^= {k}
    raise RuntimeError('אין מצב עקבי לאלכסונים')


def self_test():
    """קורה פשוטה, קורה רתומה, זיז בשני צירים ומסגרת Kleinlogel"""
    S = {'B': dict(A=6261., Iy=11770e4, Iz=788.1e4, It=28.15e4)}
    el = lambda i, a, b, web, ri='', rj='': dict(id=i, profile='B', i=a, j=b, web=web, relI=ri, relJ=rj, kind='frame')
    M = dict(nodes={'a': [0, 0, 0], 'm': [3000, 0, 0], 'b': [6000, 0, 0]}, sections=S, links=[], elements=[el('1', 'a', 'm', [0, 0, 1]), el('2', 'm', 'b', [0, 0, 1])], supports=[dict(node='a', fix=[1, 1, 1, 1, 0, 0]), dict(node='b', fix=[0, 1, 1, 0, 0, 0])])
    d, r, f = solve(M, {k: [0, 0, -10.] for k in '12'}, {})
    out = [('5wL⁴/384EI', -d['m'][2], 5 * 10 * 6000**4 / 384 / E / 11770e4), ('wL²/8', abs(f['1'][11]), 10 * 6000**2 / 8)]
    M['supports'] = [dict(node='a', fix=[1] * 6)]
    d, r, f = solve(M, {}, {'b': [0, 2000., 0]})
    out.append(('זיז, ציר חלש', d['b'][1], 2000 * 6000**3 / 3 / E / 788.1e4))
    for q, x, y in out:
        assert abs(x / y - 1) < 1e-6, (q, x, y)
    return [(q, float(x), float(y)) for q, x, y in out]


if __name__ == '__main__':
    print(self_test())
