"""קריסה אלסטית במישור של מסגרת פורטל שלמה, ערכים עצמיים. numpy ו-scipy בלבד, בלי הקוד של KAYAN.
אורך הקריסה של הקורה: Ncr = αcr·N בצורת הקריסה הסימטרית. נבדק מול tests/inplane.test.ts"""
import numpy as np
from scipy.linalg import eig
E=210000.
def frame(h,span,deg,Ic,Ac,Ir,Ar,w,Pend=0,brace=False,n=24,nc=12,haunch=None,base='pin'):
    a=np.radians(deg);N=[];EL=[]
    nd=lambda x,z:(N.append((x,z)),len(N)-1)[1]
    b0=nd(0,0);k0=nd(0,h);ap=nd(span/2,h+span/2*np.tan(a));k1=nd(span,h);b1=nd(span,0)
    def ch(p,q,m,f):
        ids=[p]+[nd(N[p][0]+(N[q][0]-N[p][0])*i/m,N[p][1]+(N[q][1]-N[p][1])*i/m) for i in range(1,m)]+[q]
        for i in range(m):EL.append((ids[i],ids[i+1],*f((i+.5)/m)))
    L=span/2/np.cos(a)
    def r(s):
        d=s*L;I,A=Ir,Ar
        if haunch and d<haunch[0]:I=Ir+(haunch[1]-Ir)*(1-d/haunch[0])
        return A,I,w,1
    ch(b0,k0,nc,lambda t:(Ac,Ic,0,0));ch(k0,ap,n,r);ch(ap,k1,n,lambda t:r(1-t));ch(k1,b1,nc,lambda t:(Ac,Ic,0,0))
    D=3*len(N)
    def asm(P=None):
        K=np.zeros((D,D));F=np.zeros(D);o=[]
        for e,(i,j,A,I,q,isr) in enumerate(EL):
            dx,dz=N[j][0]-N[i][0],N[j][1]-N[i][1];l=np.hypot(dx,dz);c,s=dx/l,dz/l
            k=np.zeros((6,6));k[np.ix_([0,3],[0,3])]=E*A/l*np.array([[1,-1],[-1,1]])
            k[np.ix_([1,2,4,5],[1,2,4,5])]=E*I/l**3*np.array([[12,6*l,-12,6*l],[6*l,4*l*l,-6*l,2*l*l],[-12,-6*l,12,-6*l],[6*l,2*l*l,-6*l,4*l*l]])
            if P is not None:
                k=np.zeros((6,6));k[np.ix_([1,2,4,5],[1,2,4,5])]=P[e]/(30*l)*np.array([[36,3*l,-36,3*l],[3*l,4*l*l,-3*l,-l*l],[-36,-3*l,36,-3*l],[3*l,-l*l,-3*l,4*l*l]])
            T=np.zeros((6,6))
            for z in(0,3):T[z:z+3,z:z+3]=[[c,s,0],[-s,c,0],[0,0,1]]
            W=-q*abs(c);p_,q_=W*s,W*c;f=np.array([p_*l/2,q_*l/2,q_*l*l/12,p_*l/2,q_*l/2,-q_*l*l/12])
            ix=[3*i,3*i+1,3*i+2,3*j,3*j+1,3*j+2];K[np.ix_(ix,ix)]+=T.T@k@T;F[ix]+=T.T@f;o.append((ix,k,T,f))
        return K,F,o
    K,F,o=asm();fix=[3*b0,3*b0+1,3*b1,3*b1+1]+([3*b0+2,3*b1+2] if base=='fix' else [])+([3*k0] if brace else [])
    fr=[i for i in range(D) if i not in fix];u=np.zeros(D);u[fr]=np.linalg.solve(K[np.ix_(fr,fr)],F[fr])
    P=[-( (k@(T@u[ix])-f)[3]-(k@(T@u[ix])-f)[0])/2 for ix,k,T,f in o] # compression +
    G,_,_=asm(P);w_,v=eig(K[np.ix_(fr,fr)],G[np.ix_(fr,fr)]);w_=w_.real;ok=np.argsort(np.where((w_>0)&np.isfinite(w_),w_,1e99))[:4]
    Nr=np.mean(P[nc:nc+2*n]);Nmax=max(P[nc:nc+2*n]);out=[]
    for i in ok:
        z=np.zeros(D);z[fr]=v[:,i].real;z/=abs(z).max();sway=z[3*k0];sw2=z[3*k1];va=z[3*ap+1]
        out.append((round(w_[i],2),'antisym' if abs(va)<.02 else 'sym','eave dx %.2f %.2f apex dz %.2f'%(sway,sw2,va),'Leff %.1f m'%(np.pi*np.sqrt(E*Ir/(w_[i]*Nr))/1e3)))
    return Nr,max(P[:nc]),out
if __name__=='__main__':
    for h,sp,dg,Ic,Ir in((6000,30000,5,48200e4,33740e4),(6000,30000,5,16270e4,33740e4),(6000,18000,5.7,7763e4,11770e4),(6000,18000,5.7,67120e4,33740e4),(6000,30000,20,48200e4,33740e4),(6000,30000,35,48200e4,33740e4),(9000,24000,10,48200e4,33740e4)):
        Nr,Nc,o=frame(h,sp,dg,Ic,1e4,Ir,1e4,10.,n=30);s=[x[3].split()[1] for x in o if x[1]=='sym'][0]
        print(f'[{h}, {sp}, {dg}, {Ic/1e4:.0f}e4, {Ir/1e4:.0f}e4, {Nc:.0f}, {Nr:.0f}, {s}],')
