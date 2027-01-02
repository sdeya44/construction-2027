"""השוואת האנליזה של KAYAN לחישוב עצמאי, ומאזן כוחות ומומנטים בכל צירוף.
סבולות שנקבעו מראש: תזוזה ותגובה 0.5% מהמרבי בצירוף, כוח שיווי משקל 0.1 kN, מומנט שיווי משקל 0.5% מהמומנט של העומסים סביב ראשית הצירים."""
import json, math, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'engine'))
import adapters, loads as LD, solve as K  # המערכת הנבדקת
import frame

M = json.load(open(os.path.join(HERE, 'data', 'model.json'), encoding='utf-8'))
out = dict(tests=frame.self_test())
X = {k: np.array(v, float) for k, v in M['nodes'].items()}
L = {e['id']: frame.axes(M['nodes'], e)[0] for e in M['elements']}
mid = {e['id']: (X[e['i']] + X[e['j']]) / 2 for e in M['elements']}


def hand_loads(cases):
    """סכומי העומסים מהמידות ומטבלאות 7.1 ו-7.4א, בלי הקוד של KAYAN. סככה 18×24 מ', קיר בולט 350/200 מ"מ"""
    A = [a for a in M['areas']]
    lo = [min(min(a['from'][k], a['to'][k]) for a in A) / 1e3 for k in (0, 1)]
    hi = [max(max(a['from'][k], a['to'][k]) for a in A) / 1e3 for k in (0, 1)]
    B, Ln, h, al = hi[0] - lo[0], hi[1] - lo[1], 6.9, math.atan(.1)
    q = (1 + 7 / math.log(6.9 / .05)) * .5 * 1.25 * (.19 * math.log(6.9 / .05) * 30) ** 2 / 1e3
    steel = sum(M['sections'][e['profile']]['A'] * L[e['id']] * 78.5e-6 for e in M['elements']) / 1e3
    roof = sum(a['width'] * math.dist(a['from'], a['to']) for a in A if a['kind'] == 'roof') / 1e6
    wall = sum(a['width'] * math.dist(a['from'], a['to']) for a in A if a['kind'] == 'wall') / 1e6
    tot = lambda c: sum((np.asarray(w) * L[e] for e, w in cases[c].items()), np.zeros(3)) / 1e3
    t = (math.degrees(al) - 5) / 10
    z = {k: a + t * (b - a) for k, (a, b) in dict(F=(-1.7, -.9), G=(-1.2, -.8), H=(-.6, -.3), I=(-.6, -.4), J=(-.6, -1.0)).items()}
    e = min(Ln, 2 * h)
    S = dict(F=2 * e / 4 * e / 10, G=(Ln - e / 2) * e / 10, H=(B / 2 - e / 10) * Ln, J=e / 10 * Ln, I=(B / 2 - e / 10) * Ln)
    up = -sum(z[k] * S[k] for k in S) * q + .2 * q * B * Ln
    return [('עומס קבוע, אנכי, kN', steel + .12 * (roof + wall), -tot('G')[2]), ('שימושי, אנכי, kN', .5 * roof * math.cos(al), -tot('Q')[2]), ('לחץ שיא, kN/m²', q, LD.peak_pressure(30, 'II', 6.9, 1.25)), ('רוח X+, מערך 1, עילוי הגג כולו, kN', up, tot('WX+1p')[2])]


cases, combos, _, _ = LD.build(M)
out['loads'] = [(n, float(a), float(b)) for n, a, b in hand_loads(cases)]

# ── צירופי שירות: פתרון עצמאי מלא ──
rows = []
for name, c in combos.items():
    if c['kind'] != 'sls' or c['only']:
        continue
    W = K.factored(cases, c['factors'])
    P = K.stub_points(M, W)
    k, act, _ = K.tension_only(adapters.opensees, M, W, P, False, None)
    d, r, f, on = frame.tension_only(M, W, P)
    dk, di = (np.array([np.asarray(q[n][:3]) for n in X]) for q in (k['d'], d))
    rk, ri = (np.array([np.asarray(q[s['node']][:3]) for s in M['supports']]) / 1e3 for q in (k['r'], r))
    My = lambda q, own: np.array([abs(q[e['id']][10 if own else 11]) for e in M['elements'] if e['role'] in ('rafter', 'column')]) / 1e6
    mk, mi = My(k['f'], True), My(f, False)
    drift = lambda q: max(np.linalg.norm((np.asarray(q[s['top']][:3]) - np.asarray(q[s['bottom']][:3]))[:2]) / s['height'] for s in M['columns'])
    rows.append(dict(combo=name, ties=on == act, d=float(np.abs(dk - di).max()), dmax=float(np.abs(dk).max()), R=float(np.abs(rk - ri).max()), Rmax=float(np.abs(rk).max()), M=float(np.abs(mk - mi).max()), Mmax=float(mk.max()), driftK=1 / drift(k['d']), driftI=1 / drift(d)))
out['sls'] = rows

# ── מאזן בכל צירוף: העומסים שהמנוע קיבל מול התגובות שלו ──
seen, cur = {}, [None]


def spy(M_, W, P, second, active):
    r = adapters.opensees(M_, W, P, second, active)
    seen[cur[0]] = (M_, W, P, second, r)
    return r


names = [n for n, _, _ in K.expand(combos)]
R = K.run(M, progress=lambda i, n: cur.__setitem__(0, names[i] if i < n else None), main=spy)
bal = []
for n, (Mx, W, P, second, r) in seen.items():
    if n is None:
        continue
    D = {k: np.asarray(v, float) for k, v in r['d'].items()} if second else {k: np.zeros(3) for k in Mx['nodes']}
    el = {e['id']: e for e in Mx['elements']}
    F = [(mid[e] + (D[el[e]['i']] + D[el[e]['j']]) / 2, np.asarray(w, float) * L[e]) for e, w in W.items() if e in el] + [(X[k] + D[k], np.asarray(p, float)) for k, p in P.items()]
    S = [(X[k] + D[k], np.asarray(v, float)) for k, v in r['r'].items()]
    f = sum(p for _, p in F) + sum(p for _, p in S)
    ref = max(np.abs(sum(np.cross(x, p) for x, p in F)).max(), 1e6 * 10)
    m = sum(np.cross(x, p) for x, p in F) + sum(np.cross(x, p) for x, p in S)
    local = bool(combos[n.rstrip('XY+−') if n not in combos else n]['only'])
    bal.append(dict(combo=n, local=local, up=float(sum(p[2] for _, p in S)) / 1e3, load=float(sum(p[2] for _, p in F)) / 1e3, F=float(np.abs(f).max()) / 1e3, Mx=float(m[0]) / 1e6, My=float(m[1]) / 1e6, ref=float(ref) / 1e6, pct=float(np.abs(m[:2]).max() / ref * 100)))
out['balance'], out['status'] = bal, R['report']['status']
if __name__ == '__main__':
    json.dump(out, open(os.path.join(HERE, 'data', 'analysis.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    for n, a, b in out['loads']:
        print(f'{n}: עצמאי {a:.3f}, KAYAN {b:.3f}, הפרש {100 * (b / a - 1):+.2f}%')
    print('שירות:', len(rows), 'צירופים. הפרש מרבי: תזוזה %.4f%%, תגובה %.4f%%, מומנט %.4f%%. אותם אלכסונים פעילים: %s' % (max(100 * r['d'] / r['dmax'] for r in rows), max(100 * r['R'] / r['Rmax'] for r in rows), max(100 * r['M'] / r['Mmax'] for r in rows), all(r['ties'] for r in rows)))
    print('היסט קובע: KAYAN H/%.1f, עצמאי H/%.1f' % (min(r['driftK'] for r in rows), min(r['driftI'] for r in rows)))
    g = [b for b in bal if not b['local']]
    print('מאזן:', len(bal), 'צירופים. כוח מרבי %.4f kN. מומנט, צירופי שלד: %.3f%%' % (max(b['F'] for b in bal), max(b['pct'] for b in g)))
