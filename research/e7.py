"""שני המנועים חלוקים בווריאנט "תושבת קשיחה". מבחן שחרור בציר אחד מול פתרון סגור"""
from lab import *
SEC={'B':dict(A=5381,Iy=8356e4,Iz=603.8e4,It=20.12e4)}
def beam(ri,rj,w):
    M=dict(nodes={'a':[0,0,0],'m':[3000,0,0],'b':[6000,0,0]},sections=SEC,links=[],supports=[dict(node=k,joint=k,fix=[1]*6) for k in 'ab'],elements=[dict(id=i,member=i,profile='B',i=a,j=b,web=[0,0,1],relI=r,relJ=q,kind='frame') for i,a,b,r,q in (('1','a','m',ri,''),('2','m','b','',rj))])
    W={k:np.array(w,float) for k in '12'}; return [round(max(map(abs,e(M,W,{},False,None)['d']['m'])),3) for e in (A.pynite,A.opensees)]
E_=210000.
for w,I in (([0,0,-10],8356e4),([0,10,0],603.8e4)):
    print('עומס',w,'רתום',round(10*6000**4/384/E_/I,3),'פרקי',round(5*10*6000**4/384/E_/I,3))
    for r in ('','Mz','My','My,Mz'): print('   שחרור',repr(r),beam(r,r,w))
print('קצה אחד בלבד')
for r in ('Mz','My'):
    for w in ([0,0,-10],[0,10,0]): print(r,w,'i',beam(r,'',w),'j',beam('',r,w))
print('קשר קשיח בקצה של זיז: דחיפה לא סימטרית')
for r in ('','My','Mz'):
    M=dict(nodes={'a':[0,0,0],'s':[5000,0,0],'g':[5000,0,-200],'b':[8000,0,0]},sections=SEC,supports=[dict(node='a',joint='a',fix=[1]*6),dict(node='g',joint='g',fix=[1]*6)],links=[dict(id='LK',i='g',j='s',web=[1,0,0],relJ=r,joint='J')],elements=[dict(id=i,member='p',profile='B',i=a,j=b,web=[0,0,1],relI='',relJ='',kind='frame') for i,a,b in (('1','a','s'),('2','s','b'))])
    for n,P in (('אנכי',[0,0,-5000.]),('צידי',[0,5000.,0])):
        print('  relJ',repr(r),n,[round(max(map(abs,e(M,{},{'b':np.array(P)},False,None)['d']['b'])),2) for e in (A.pynite,A.opensees)])
# כמה שחרורים בציר אחד יש במודל האמיתי
M=shed(); print({(k,e['relJ']) for k in ('elements','links') for e in M[k]}, sum(l['relJ']=='My' for l in M['links']))
import inspect; print([l for l in inspect.getsource(__import__('test_engine') if False else A.opensees).split('\n') if 'release' in l])
