"""E2: האם ההחלקה בפטות החזית מוצדקת, ומה היא משנה. מצב הרס בסדר שני, מנוע ההשוואה עם בדיקת יציבות"""
from lab import *
from e2 import full
M=shed(); lines={}
for e in M['elements']:
    if e['profile'].endswith('~slip'): lines[e['member']]=e
W=['U34','U35','U36','U37','U40','U41','U2','U3','U12','U28']
def tot(M,r,member):
    es=[e for e in M['elements'] if e['member']==member]; a=es[0]['i'];b=es[-1]['j']; return r['d'][b][0]-r['d'][a][0]
rows={}
for c in W:
    r,_=uls(M,c); g=[]
    for m,e in lines.items(): g.append((abs(r['d'][e['j']][0]-r['d'][e['i']][0]),m))
    x=max(g); rows[c]=x
    M2=shed(); full(M2)
    try:
        r2,_=uls(M2,c); n2=max((abs(r2['f'][e['id']][6])/1e3,e['member']) for e in M2['elements'] if '/H' in e['member']); s=f'N={n2[0]:.1f} kN {n2[1]}'
        same=[e for e in M['elements'] if e['id'] in r['f'] and '/H' not in e['member']]
        dN=max((abs(r['f'][e['id']][6]-r2['f'][e['id']][6])/1e3,e['member']) for e in same); dM=max((abs(np.array(r['f'][e['id']])-np.array(r2['f'][e['id']]))[[4,5,10,11]].max()/1e6,e['member']) for e in same); s+=f' | dN {dN[0]:.2f} {dN[1]} dM {dM[0]:.2f} {dM[1]}'
    except A.NoConvergence as x2: s=str(x2)
    print(c,f'צמצום/התארכות מרבית ברכיב המחליק {x[0]:.2f} mm {x[1]} | בלי החלקה: {s}')
