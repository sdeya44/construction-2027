"""מבנה מתוקן בלי אף אחת מההנחות: האם אפשר לוותר על E2 ועל E3, ובאיזה עמוד חזית"""
from lab import *
from e2 import full,strut,repanel,cont
from e4 import link2
import inspect
src=inspect.getsource(A.opensees); k="'-releasez', code[1], '-releasey', code[0]"; assert k in src
ns=dict(A.__dict__); exec(src.replace('def opensees','def ops2').replace(k,"'-releasez', code[0], '-releasey', code[1]"),ns); ops2=ns['ops2']
if __name__=='__main__':
    M=shed(); cont(M); print('תושבת קשיחה, PyNite / OpenSees כפי שהוא / OpenSees מתוקן',[round(drift(M,sls(M,'S19',e)[0])[0],2) for e in (A.pynite,A.opensees,ops2)])
    P={'IPE200':None,'IPE240':dict(A=3912,Iy=38.92e6,Iz=2.836e6,It=12.88e4),'IPE270':dict(A=4595,Iy=57.9e6,Iz=4.199e6,It=15.94e4),'HEA160':dict(A=3877,Iy=16.73e6,Iz=6.156e6,It=12.19e4)}
    fx=[lambda M:repanel(M,[665,6000,8450]),lambda M:strut(M,(6000,8450,9550,12000))]
    for p,s in P.items():
        for t,fs in (('E2 פועל',fx),('בלי E2',fx+[full])):
            o=[]
            for c in ('U34','U35','U36','U37','U38','U39','U40','U41'):
                M=shed(); [f(M) for f in fs]
                if s: M['sections']['GP']=s; [e.update(profile='GP') for e in M['elements'] if e['member'].startswith('S1/G')]
                try: uls(M,c,True,link2)
                except A.NoConvergence as x: o.append(c+': '+str(x)[:60])
            print(p,t,'קשרים בסדר שני:','הכול עבר' if not o else o)
