"""איזה חלק במבנה גורם לכשל כשהקשרים הקצרים מחושבים בסדר שני: הצורה העצמית הנמוכה"""
from lab import *
from e4 import V, src, key
from scipy.sparse.linalg import eigsh
import re
body=src.replace('def pynite','def probe').replace(key,'')
# עוצרים אחרי מספר סבבים ומחזירים את המטריצה
body=body.replace("        try:\n            lu = splu(","        BOX.update(K=K[free][:,free],free=free,n=n,N=N.copy(),B=B)\n        try:\n            lu = splu(",1)
BOX={}; ns=dict(A.__dict__,BOX=BOX); exec(body,ns); probe=ns['probe']
for name in ('קיים','מתוקן'):
    M=shed(); [f(M) for f in V[name]]
    try: uls(M,'U36',True,probe); print('עבר'); continue
    except A.NoConvergence as x: print(name,x)
    w,v=eigsh(BOX['K'],k=6,sigma=-1.0,which='LM'); print('ערכים עצמיים',[f'{x:.3g}' for x in w])
    inv={BOX['n'][k]//6:k for k in BOX['n']}; i=np.argmin(w); z=np.zeros(6*len(BOX['n'])); z[BOX['free']]=v[:,i]; Z=z.reshape(-1,6); mx=np.abs(Z[:,:3]).max(1); 
    own={}
    for e in M['elements']:
        for q in 'ij': own.setdefault(e[q],set()).add(e['member'])
    for l in M['links']: own.setdefault(l['j'],set()).add('L:'+l['joint'])
    for k in np.argsort(-mx)[:8]: nm=inv[k]; print('  ',nm,[round(c) for c in M['nodes'][nm]],np.round(Z[k]/mx.max(),4),sorted(own.get(nm,[]))[:3])
    ids=[b[0] for b in BOX['B']]; Nn=dict(zip(ids,BOX['N'])); lk=sorted((round(Nn[l['id']]/1e3,2),l['joint']) for l in M['links'])[:8]; print('  קשרים לחוצים',lk)
