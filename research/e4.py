"""מצבי הרס בסדר שני: מבנה קיים מול מבנה מתוקן, עם ובלי E2 ו-E3. קורת החזית, תושבות הפטות והצומת"""
from lab import *
from e2 import full, strut, repanel, cont, rot
import inspect, sys as _s
src=inspect.getsource(A.pynite); key="        if e['profile'] == '~rigid':\n            kg = np.zeros((12, 12))\n"; assert key in src
ns=dict(A.__dict__); exec(src.replace('def pynite','def pynite2').replace(key,''),ns); link2=ns['pynite2']
fix=[lambda M:repanel(M,[665,6000,8450]),lambda M:strut(M,(6000,8450,9550,12000))]
V={'קיים':[], 'קיים, תושבת קשיחה לסיבוב':[cont],'מתוקן':fix,'מתוקן, תושבת קשיחה':fix+[cont]}
IP=dict(Wplz=154e3,Wply=804e3)
def seat(M,r):
    """מומנט סביב ציר הקורה שעובר בתושבת, מכוחות הקשר, kNm"""
    b=(0,'')
    for l in M['links']:
        if '/P' in l['joint'] and '.R' in l['joint']:
            f=np.array(r['f'][l['id']]); _,x,u,v=A.axes(M,l); m=f[9]*x+f[10]*u+f[11]*v; b=max(b,(abs(m[0])/1e6,l['joint']))
    return b
def report(name,fs,combos,eng,tag):
    M=shed(); [f(M) for f in fs]; _,C,_,_=LD.build(clean(M)); o=dict(ok=0,bad={}); mz=T=un=d=(0,''); th=0; st=(0,'')
    for c in combos:
        try: r,act=uls(M,c,True,eng)
        except A.NoConvergence as x: o['bad'].setdefault(str(x)[:90],[]).append(c); continue
        o['ok']+=1
        for e in M['elements']:
            if e['member'][:7] in ('S1/F0.R','S1/F4.R'):
                f=np.array(r['f'][e['id']])
                for k in (3,9):
                    z,y=abs(f[k+2])/1e6,abs(f[k+1])/1e6; mz=max(mz,(z,c)); T=max(T,(abs(f[k])/1e6,c)); un=max(un,(z*1e6/IP['Wplz']/275+y*1e6/IP['Wply']/275,c))
        th=max(th,abs(rot(M,r)[1])); s=seat(M,r); st=max(st,(s[0],c+' '+s[1])); d=max(d,(drift(M,r)[0],c))
    print(f"{name:28s} {tag:14s} ok {o['ok']}/{len(combos)} Mz {mz[0]:.1f} {mz[1]} T {T[0]:.2f} My+Mz util {un[0]:.2f} {un[1]} twist {th:.3f} seatM {st[0]:.2f} {st[1]} d {d[0]:.0f} {d[1]}"); 
    for k,v in o['bad'].items(): print('      ✗',len(v),k,v[:6])
if __name__=='__main__':
    _,C,_,_=LD.build(clean(shed())); W=[k for k,c in C.items() if c['kind']=='uls' and c['wind']]; print(len(W))
    for n,fs in V.items():
        report(n,fs,W,A.pynite,'E2 E3')
        report(n,fs,W,link2,'E2 בלי E3')
        report(n,fs+[full],W,A.pynite,'בלי E2, E3')
        report(n,fs+[full],W,link2,'בלי שתיהן')
