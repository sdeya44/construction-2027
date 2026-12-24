"""הרצה משורת הפקודה: python run.py model.json forces.json"""
import json
import sys
import solve


def main(src, dst):
    with open(src, encoding='utf-8') as f:
        M = json.load(f)
    R = solve.run(M, lambda i, n: print(f'\r{i}/{n}', end='', file=sys.stderr))
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(R, f, ensure_ascii=False)
    r = R['report']
    print('\n' + {'ok': 'הושלם', 'failed': 'לא הושלם', 'mismatch': 'פער בין המנועים'}[r['status']], *r['reasons'], sep='\n')
    for x in r['combos']:
        if not x['ok']:
            print(x['id'], x['text'], x.get('why', ''), sep=' | ')
    return 0 if r['status'] == 'ok' else 1


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
