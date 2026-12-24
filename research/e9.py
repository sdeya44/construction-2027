"""כל 40 צירופי הרוח במבנה המתוקן בלי E2 ובלי E3, וההיסט הרוחבי של המסגרות"""
from e8 import *
s=dict(A=3912,Iy=38.92e6,Iz=2.836e6,It=12.88e4); fx=[lambda M:repanel(M,[665,6000,8450]),lambda M:strut(M,(6000,8450,9550,12000)),full]
def post(M): M['sections']['GP']=s; [e.update(profile='GP') for e in M['elements'] if e['member'].startswith('S1/G')]
_,C,_,_=LD.build(clean(shed())); bad=[]; N=0; g=0
for c in [k for k,q in C.items() if q['kind']=='uls' and q['wind']]:
    M=shed(); [f(M) for f in fx+[post]]
    try:
        r,_=uls(M,c,True,link2); N=max(N,*(-r['f'][e['id']][6]/1e3 for e in M['elements'] if e['profile']=='STR')); g=max(g,*(abs(r['f'][e['id']][6])/1e3 for e in M['elements'] if e['role']=='girt'))
    except A.NoConvergence as x: bad.append((c,str(x)[:80]))
print('נכשלו',bad,'לחיצה מרבית במוט',round(N,1),'כוח צירי מרבי בפטת קיר',round(g,1))
def fixb(M): [q.update(fix=[1]*6) for q in M['supports'] if '/F' in q['joint']]
def big(M): M['sections']['HEA240']=dict(A=11250,Iy=182.6e6,Iz=63.1e6,It=85e4)
for n,f in (('פרקי HEA240',lambda M:0),('רתום HEA240',fixb),('פרקי HEA300',big),('רתום HEA300',lambda M:(fixb(M),big(M)))):
    M=shed(); [q(M) for q in fx+[post]]; f(M); o=min((drift(M,sls(M,k)[0])[2],k) for k,q in C.items() if q['kind']=='sls'); print(n,'H/',round(o[0]),o[1])
