"""כלי עזר לניסויים על עותק של המודל החישובי. אינו חלק מהתוכנה, והתוכנה אינה קוראת לו."""
import copy
import json
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'engine'))
import adapters as A  # noqa: E402
import loads as LD  # noqa: E402
import solve as S  # noqa: E402


def shed():
    with open(os.path.join(HERE, '..', 'engine', 'tests', 'shed.json'), encoding='utf-8') as f:
        return json.load(f)


def clean(M):
    for e in [*M['elements'], *M['links']]:
        e.pop('_ax', None)
    return M


def split(M, member, x=None, t=None):
    """צומת חדש על אלמנט, לפי קואורדינטת x עולמית או מרחק. מחזיר את שם הצומת"""
    for k, e in enumerate(M['elements']):
        if e['member'] != member:
            continue
        a, b = (np.array(M['nodes'][e[q]], float) for q in 'ij')
        s = (x - a[0]) / (b[0] - a[0]) if x is not None else (t - e['x0']) / (e['x1'] - e['x0'])
        if s < -1e-9 or s > 1 + 1e-9:
            continue
        if s < 1e-4:
            return e['i']
        if s > 1 - 1e-4:
            return e['j']
        n = f'X{len(M["nodes"])}'
        M['nodes'][n] = (a + s * (b - a)).tolist()
        c = copy.deepcopy(e)
        xm = e['x0'] + s * (e['x1'] - e['x0'])
        c.update(id=e['id'] + 'x', i=n, x0=xm, relI='')
        area = next((q for q in M['areas'] if q['element'] == e['id']), None)
        if area:
            d = copy.deepcopy(area)
            mid = [p + s * (q - p) for p, q in zip(area['from'], area['to'])]
            d.update(element=c['id'])
            d['from'], area['to'] = mid, mid
            M['areas'].append(d)
        e.update(j=n, x1=xm, relJ='')
        M['elements'].insert(k + 1, c)
        for q in M['ends']:
            if q.get('element') == e['id'] and q['at'] == 'j':
                q['element'] = c['id']
        return n
    raise KeyError((member, x, t))


def sls(M, combo, engine=A.pynite):
    clean(M)
    cases, combos, _, _ = LD.build(M)
    c = combos[combo]
    W = S.factored(cases, c['factors'])
    r, act, _ = S.tension_only(engine, M, W, S.stub_points(M, W), False, None)
    return r, act


def uls(M, combo, second=True, engine=A.pynite):
    clean(M)
    cases, combos, _, _ = LD.build(M)
    c = combos[combo]
    W = S.factored(cases, c['factors'])
    P = S.stub_points(M, W)
    st = engine(M, W, P, False, None)
    P = S.add(P, S.imperfection(M, st, *c['wind']))
    r, act, _ = S.tension_only(engine, M, W, P, False, None)
    return S.tension_only(engine, M, W, P, second, act)[:2]


def drift(M, r):
    out = {c['member']: float(np.linalg.norm((np.array(r['d'][c['top']]) - np.array(r['d'][c['bottom']]))[:2])) for c in M['columns']}
    m = max(out, key=out.get)
    return out[m], m, next(c['height'] for c in M['columns'] if c['member'] == m) / out[m], out
