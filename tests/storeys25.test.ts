import type {Project} from "../src/model/types"
import {it,expect} from 'vitest'
import {writeFileSync} from 'node:fs'
import {editCell,impact,defaultOpening} from '../src/structures/storeys'
import {initialLayout,regenerate,layout} from '../src/structures/modular'
import {derive} from '../src/connect/engine'
import {newProject} from '../src/model/defaults'
import {parseProject} from '../src/app/files'
const p=newProject('KAYAN | פיר וקומת ביניים')
const d=initialLayout()
const a=editCell(d,1,1,0,2,defaultOpening())
const b=editCell(a,3,0,1,1,'add')
const c=editCell(b,2,2,1,1,'remove')
const demo=regenerate(p,c)
it('framed three-level shaft, upper level, double height',()=>{
 const m=derive(demo)
 console.log('model',m.elems.length,m.connections.length,m.issues.filter(i=>i.severity==='error').slice(0,4))
 expect(m.elems.length).toBe(demo.elements.length)
 expect(m.issues.filter(i=>i.severity==='error')).toHaveLength(0)
 if (process.env.KAYAN_WRITE_DEMO === '1') writeFileSync('examples/Shaft25.k27',JSON.stringify(demo,null,1))
},90000)
it('open centre has 4 trimmers, split joist, correct top plane',()=>{
 const q=demo.elements.filter(e=>/^M24-(O.|S1.)-1-1-/.test(e.id))
 expect(q).toHaveLength(18)
 expect(q.every(e=>e.a.x<=7900||e.a.x>=10100||e.b.y<=6200||e.a.y>=8800)).toBe(true)
 expect(q[0].a.z).toBe(4050)
})
it('save reopen and resize',()=>{
 const p=parseProject(JSON.stringify(demo)),l=layout(p)
 expect(regenerate(p,l).elements).toEqual(demo.elements)
 l.z[0]+=100
 expect(regenerate(p,l).elements.find(e=>e.id==='M24-OL-1-1-1')?.a.z).toBe(4150)
})
it('skip lower floor keeps columns and no joists',()=>{
 const ids=demo.elements.map(e=>e.id)
 expect(ids).toContain('M24-C-4-0-1')
 expect(ids).not.toContain('M24-J1-3-0-1')
 expect(ids).toContain('M24-J1-3-0-2')
 expect(ids).not.toContain('M24-J1-2-2-2')
 expect(ids).toContain('M24-X-2-2-2')
})
it('preview removal, protect manual references',()=>{
 const old=regenerate(p,d),draft=regenerate(old,a,'preview')
 const {removed}=impact(old,draft.elements)
 expect(removed).toHaveLength(3)
 expect(()=>regenerate(old,a)).toThrow()
 expect(regenerate(old,a,'confirmed').elements).toEqual(draft.elements)
 old.splices={...old.splices,[removed[0].id]:[900]}
 expect(()=>regenerate(old,a,'confirmed')).toThrow()
})
it('forbid oversized opening and opening on absent level',()=>{
 expect(()=>editCell(d,0,0,0,0,{...defaultOpening(),width:5900})).toThrow()
 expect(()=>editCell(d,0,0,1,1,defaultOpening())).toThrow()
})
it('trim empty top and restore original frame',()=>{
 const q=editCell(editCell(a,1,1,0,2,'add'),3,0,0,1,'remove')
 expect(regenerate(p,q).elements).toEqual(regenerate(p,d).elements)
})
it('protect support of manually defined joint even when its ID is on the other beam',()=>{
 const old=regenerate(p,d),draft=regenerate(old,a,'preview')
 const {removed}=impact(old,draft.elements)
 const site={id:'other:a',main:removed[0],sec:{id:'other'}}
 const guarded={...old,loads:{...old.loads,[site.id]:{} as Project['loads'][string]}}
 expect(impact(guarded,draft.elements,[site]).blocks).toHaveLength(1)
})
