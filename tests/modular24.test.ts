import {it,expect} from 'vitest'
import {readFileSync,writeFileSync} from 'node:fs'
import {newProject} from '../src/model/defaults'
import {parseProject} from '../src/app/files'
import {initialLayout,layout,regenerate,revise,level} from '../src/structures/modular'
import {derive} from '../src/connect/engine'
const card=()=>parseProject(readFileSync('examples/Cardington24.k27','utf8'))
const fresh=()=>regenerate(newProject('KAYAN | אזורים'),initialLayout())
it('shared supports are unique with two bays',()=>{
 const p=regenerate(newProject(),{x:[6000,6000],y:[5000],z:[4000],cells:[[1,1]]})
 expect(p.elements.filter(e=>e.role==='column')).toHaveLength(6)
 expect(p.elements.filter(e=>e.role==='beam')).toHaveLength(9)
})
it('stepped frame round trip and automatic joints',()=>{
 const p=fresh(),r=parseProject(JSON.stringify(p)),q=regenerate(r,layout(r))
 expect(q.elements).toEqual(p.elements)
 const m=derive(q)
 expect(m.elems.length).toEqual(p.elements.length)
 expect(m.connections.length).toBeGreaterThan(0)
 if (process.env.KAYAN_WRITE_DEMO === '1') writeFileSync('examples/Stepped24.k27',JSON.stringify(q,null,1))
 console.log('frame',m.elems.length,m.connections.length,m.issues.filter(i=>i.severity==='error').length)
},60000)
it('protect manual changes and reject loss',()=>{
 const p=fresh(),d=layout(p)
 const a=structuredClone(d);a.cells[1][1]=1
 expect(()=>regenerate(p,a)).toThrow(/ימחק/)
 p.elements[0].a.x+=100
 expect(()=>regenerate(p,d)).toThrow(/ידניות/)
})
it('preserve local overrides on shared axis expansion',()=>{
 const p=fresh(),e=p.elements.find(t=>t.role==='beam')!,q=revise(p,e,0,0,'IPE360')
 const d=structuredClone(layout(q));d.cells[0][3]=1;d.x[0]+=100
 const r=regenerate(q,d)
 expect(r.elements.find(a=>a.id===e.id)?.profile).toBe('IPE360')
 expect(r.elements.length).toBeGreaterThan(p.elements.length)
 expect(r.elements.every(a=>level(a,r.grid)>=0)).toBe(true)
})
it('Cardington L4 +200 and 858 stable IDs',()=>{
 const p=card(),d=layout(p);d.z[3]+=200
 const q=regenerate(p,d)
 expect(q.elements).toHaveLength(858)
 expect(q.grid.levels[7].z).toBe(33480)
 q.elements.forEach((a,i)=>{
 const e=p.elements[i]
 expect(a.id).toBe(e.id);expect(a.profile).toBe(e.profile)
 for(const k of ['a','b'] as const)expect(a[k]).toEqual({...e[k],z:e[k].z+(e[k].z>12605?200:0)})
 })
 if (process.env.KAYAN_WRITE_DEMO === '1') writeFileSync('examples/Cardington-L4-200.k27',JSON.stringify(q,null,1))
})
it('linked profile range excludes exceptions',()=>{
 const p=card(),e=p.elements.find(t=>t.id==='C-B2-3')!
 const q=revise(p,e,0,7,'HEB300')
 expect(q.elements.filter(t=>t.profile==='HEB300')).toHaveLength(3)
 expect(q.elements.find(t=>t.id==='C-B2-6')?.profile).toBe('HEB260')
})
it('bad input rejected',()=>{
 const d=initialLayout();d.x[0]=NaN
 expect(()=>regenerate(newProject(),d)).toThrow()
})
it('preserve pair eccentricities and support distances',()=>{
 const p=card(),d=layout(p);d.x[0]+=250
 const q=regenerate(p,d)
 const centers=q.elements.filter(e=>e.profile==='HEA700').map(e=>e.a.x)
 expect(centers).toEqual([18075,18425,27075,27425])
})
it('no spurious changes to benchmark when reopened',()=>{
 const p=card()
 expect(regenerate(p,layout(p)).elements).toEqual(p.elements)
})
