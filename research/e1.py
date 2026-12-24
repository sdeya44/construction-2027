from lab import *
M=shed(); r,act=sls(M,'S19'); d,m,h,al=drift(M,r); print('S19',round(d,2),m,round(h,1)); print({k:round(v) for k,v in al.items()})
_,combos,_,_=LD.build(M); print(combos['S19']['text'],combos['S18']['text'])
def prof(mem):
    for e in M['elements']:
        if e['member']==mem:
            p=M['nodes'][e['i']]; print(mem,round(p[0]),'uy',round(r['d'][e['i']][1],1),'uz',round(r['d'][e['i']][2],1),'Mz(kNm)',round(r['f'][e['id']][5]/1e6,2),'T',round(r['f'][e['id']][9]/1e6,3))
for q in ('S1/F0.RL0','S1/F1.RL0','S1/F4.RL0'): prof(q)
for c in ('S1/G0.C0','S1/G0.C1'):
    e=[e for e in M['elements'] if e['member']==c][-1]; print(c,'top shear kN',[round(x/1e3,2) for x in r['f'][e['id']][6:9]])
print('ties active',sorted(act)); 
for e in M['elements']:
    if e['kind']=='tie' and e['id'] in act: print(e['id'],round(r['f'][e['id']][6]/1e3,1))
P=[ (l['joint'],round(r['f'][l['id']][1]/1e3,2)) for l in M['links'] if '@S1/F0.R' in l['joint']]
print('purlin link forces y',P)
