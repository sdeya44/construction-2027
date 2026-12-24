"""עמוד החזית: מומנט בפועל מול מומנט הקריסה הצידי-פיתולי, ותושבת הפטה: דרישה מול יכולת"""
from lab import *
from e2 import full,strut,repanel,cont,rafter,drift,show
from math import pi,sqrt
E_,G_=210000.,81000.
def mcr(L,Iz,It,Iw,zg,C1=1.13,C2=.454):
    q=pi**2*E_*Iz/L**2; return C1*q*(sqrt(Iw/Iz+G_*It/q+(C2*zg)**2)-C2*zg)/1e6
def chi(M,W=220.6e3,fy=275,a=.34,b=.75,l0=.4):  # EN 1993-1-1 6.3.2.3, עקומה b, h/b=2
    l=sqrt(W*fy/1e6/M); p=.5*(1+a*(l-l0)+b*l*l); return min(1,1/(p+sqrt(p*p-b*l*l)),1/l**2),l
M=shed(); r,_=uls(M,'U36'); L=6434.
for c in ('S1/G0.C0',):
    m=max(max(abs(r['f'][e['id']][k]) for k in (4,10)) for e in M['elements'] if e['member']==c)/1e6; N=max(-r['f'][e['id']][6] for e in M['elements'] if e['member']==c)/1e3
print('U36 מומנט בעמוד חזית',round(m,1),'N',round(N,1),'Mpl,Rd',round(220.6e3*275/1e6,1))
for n,l,z in (('ללא ריסון צידי, העומס בפטות (175 מ"מ מהציר)',L,175),('ללא ריסון, עומס בציר',L,0),('ריסון בכל פטה (1500)',1500,0)):
    mc=mcr(l,1.42e6,6.98e4,1.299e10,z,C1=1.13 if l>2000 else 1.0); x,la=chi(mc); print(n,'Mcr',round(mc,1),'λ',round(la,2),'χ',round(x,2),'Mb,Rd',round(x*220.6e3*275/1e6,1),'ניצול',round(m/(x*220.6e3*275/1e6),2))
def seats(M,r,fr):
    o=[]
    for l in M['links']:
        if '/P' in l['joint'] and f'@S1/{fr}.R' in l['joint']:
            f=np.array(r['f'][l['id']]); _,x,u,v=A.axes(M,l); t=f[9]*x+f[10]*u+f[11]*v; q=f[6]*x+f[7]*u+f[8]*v; o.append((round(abs(t[0])/1e6,2),round(q[1]/1e3,2),l['joint']))
    return sorted(o)[-3:]
M=shed(); cont(M,['F0','F4']); r,_=sls(M,'S19'); print('SLS seat F0',seats(M,r,'F0')); clean(M); r,_=uls(M,'U36'); print('ULS seat F0',seats(M,r,'F0'))
fu=360;  # Z מ-S235 כהנחה מחמירה
for fu in (360,430):
    ab=min(20/(3*13),1.0); Fb=2.5*ab*fu*12*2/1.25/1e3; Fb2=2.5*1*fu*12*2/1.25/1e3; print('fu',fu,'לחץ דופן בגוף 2 מ"מ',round(Fb,1),'עד',round(Fb2,1),'kN; מומנט זוג 90 מ"מ',round(Fb*.09,2),'עד',round(Fb2*.09,2),'kNm')
show('It קורת חזית x1.6 (הערכת עיוות)',lambda M:rafter(M,It=1.6)); show('It x2.5',lambda M:rafter(M,It=2.5))
# מנוע שני
fx=[lambda M:repanel(M,[665,6000,8450]),lambda M:strut(M,(6000,8450,9550,12000))]
for n,fs in (('קיים',[]),('תושבת קשיחה',[cont]),('מתוקן',fx)):
    M=shed(); [f(M) for f in fs]; o=[]
    for en in (A.pynite,A.opensees): r,_=sls(M,'S19',en); o.append(round(drift(M,r)[0],2))
    print('PyNite/OpenSees',n,o)
# היסט רוחבי וכל צירופי השירות
_,C,_,_=LD.build(clean(shed()))
for n,fs in (('קיים',[]),('מתוקן',fx)):
    M=shed(); [f(M) for f in fs]; z=[]
    for k,c in C.items():
        if c['kind']=='sls': r,_=sls(M,k); d=drift(M,r); z.append((round(d[2],1),k,d[1],round(d[0],1)))
    z.sort(); print(n,[q for q in z if q[2][3]=='G'][:2],[q for q in z if q[2][3]=='F'][:3])
