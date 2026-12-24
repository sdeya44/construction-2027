from lab import *
SHS=dict(A=1210,Iy=1.14e6,Iz=1.14e6,It=1.76e6)  # SHS80x4 בקירוב
def rot(M,r,frame='S1/F0.'):
    o=[]
    for l in M['links']:
        if f'@{frame}R' in l['joint']:
            a,b=(np.array(M['nodes'][l[k]]) for k in 'ij'); da,db=(np.array(r['d'][l[k]]) for k in 'ij'); o.append((round(a[0]),(da[1]-db[1])/np.linalg.norm(b-a)))
    return max(o,key=lambda q:abs(q[1]))
def cont(M,frames=None):
    for l in M['links']:
        if '/P' in l['joint'] and '.R' in l['joint'] and (frames is None or any(f'@S1/{f}.' in l['joint'] for f in frames)): l['relJ']=''
    P={e['id']:e for e in M['elements'] if e['role']=='purlin'}
    for e in P.values(): e['relI']=e['relI'].replace('My','').strip(','); e['relJ']=e['relJ'].replace('My','').strip(',')
def flat(M):
    # צומת הפטה יורד לציר הקורה: אותה מערכת בלי אקסצנטריות
    for l in M['links']:
        if '/P' in l['joint'] and '.R' in l['joint']:
            a,b=(np.array(M['nodes'][l[k]]) for k in 'ij'); M['nodes'][l['j']]=(a+(b-a)*0.02).tolist()
def scale(M,**k):
    for s,q in k.items():
        for e in M['elements']:
            pass
def strut(M,xs=(8450,9550),ends=(('F0','F1'),('F3','F4'))):
    M['sections']['STR']=SHS
    for a,b in ends:
        for x in xs:
            side='RL0' if x<9000 else 'RR0'; i=split(M,f'S1/{a}.{side}',x); j=split(M,f'S1/{b}.{side}',x); k=f'ST{a}{x}'
            M['elements'].append(dict(id=k+'#1',member=k,role='beam',profile='STR',i=i,j=j,x0=0,x1=6000,web=[0,0,1],relI='My,Mz',relJ='My,Mz',kind='frame'))
def repanel(M,xs):
    """קשירת גג בשני תאים בכל שיפוע, עם צמתים בעמודי החזית"""
    M['elements']=[e for e in M['elements'] if not e['member'].startswith('S1/BR')]
    for a,b in (('F0','F1'),('F3','F4')):
        for side,pts in (('RL0',xs),('RR0',[18000-x for x in xs])):
            for u,w in zip(pts,pts[1:]):
                for n,(p,q) in enumerate((((a,u),(b,w)),((a,w),(b,u)))):
                    i=split(M,f'S1/{p[0]}.{side}',p[1]); j=split(M,f'S1/{q[0]}.{side}',q[1]); k=f'NB{a}{side}{u}{n}'
                    M['elements'].append(dict(id=k+'#1',member=k,role='brace',profile='L70x7',i=i,j=j,x0=0,x1=1,web=[0,0,1],relI='My,Mz',relJ='My,Mz',kind='tie'))
def full(M):
    for e in M['elements']:
        if e['profile'].endswith('~slip'): e['profile']=e['profile'][:-5]
def rafter(M,**k):
    M['sections']['RG']={**M['sections']['IPE330'],**{a:M['sections']['IPE330'][a]*b for a,b in k.items()}}
    for e in M['elements']:
        if e['member'][:7] in ('S1/F0.R','S1/F4.R'): e['profile']='RG'
def show(n,*fs):
    M=shed(); 
    for f in fs: f(M)
    try: r,act=sls(M,'S19')
    except A.NoConvergence as x: print(f'{n:52s} {x}'); return
    d,m,h,al=drift(M,r); th=rot(M,r); f0=[e for e in M['elements'] if e['member'].startswith('S1/F0.R')]
    mz=max(max(abs(r['f'][e['id']][5]),abs(r['f'][e['id']][11])) for e in f0)/1e6; T=max(abs(r['f'][e['id']][9]) for e in f0)/1e6
    print(f'{n:52s} {d:7.1f} mm  H/{h:5.0f}  {m:9s} twist {th[1]:6.3f} rad @x={th[0]:6d}  Mz {mz:5.1f}  T {T:5.2f} kNm')
if __name__=='__main__':
    show('בסיס')
    show('פטות חזית בלי החלקה (E2 כבוי)',full)
    show('פיתול קורת חזית קשיח x1000',lambda M:rafter(M,It=1000))
    show('כיפוף צידי קורת חזית x1000',lambda M:rafter(M,Iz=1000))
    show('בלי אקסצנטריות פטה-קורה',flat)
    show('פטה מחוברת קשיח לתושבת (סיבוב)',cont)
    show('פטה קשיחה לתושבת, קורות חזית בלבד',lambda M:cont(M,['F0','F4']))
    show('מוט לחיצה ברכס',strut)
    show('קשירה בצמתי העמודים, בלי מוטות לחיצה',lambda M:repanel(M,[665,6000,8450]))
    show('קשירה בצמתי העמודים + מוטות',lambda M:repanel(M,[665,6000,8450]),lambda M:strut(M,(6000,8450,9550,12000)))
    show('קשירה + מוטות + E2 כבוי',lambda M:repanel(M,[665,6000,8450]),lambda M:strut(M,(6000,8450,9550,12000)),full)
