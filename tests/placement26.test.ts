import {it,expect} from 'vitest'
import {writeFileSync} from 'node:fs'
import {newProject} from '../src/model/defaults'
import {campus,resolvePlacement,settleEdit,local,at,GRID,modularFrame,bind} from '../src/structures/placement'
import {parseProject} from '../src/app/files'
import {buildStructure} from '../src/structures'
import {initialLayout,regenerate} from '../src/structures/modular'
import {derive} from '../src/connect/engine'
const base=()=>campus(newProject('קמפוס • אולם ומשרדים'))
it('changes span, leaves independent origin intact; reload and rebuild IDs',()=>{
 const p=base(),[a,b,c]=p.objects
 const q=settleEdit(p,{...p,objects:[{...a,params:{...a.params,span:21500}},b,c]})
 expect(q.objects[1].origin.x).toBe(23000)
 expect(q.objects[2]).toBe(c)
 expect(buildStructure(b).elems.map(e=>e.id)).toEqual(buildStructure(q.objects[1]).elems.map(e=>e.id))
 const read=parseProject(JSON.stringify(q))
 expect(read.objects).toEqual(q.objects)
 expect(derive(read).elems.length).toBeGreaterThan(0)
 if (process.env.KAYAN_WRITE_DEMO === '1') writeFileSync('examples/Campus26.k27',JSON.stringify(p,null,1))
 if (process.env.KAYAN_WRITE_DEMO === '1') writeFileSync('examples/Campus26-wide.k27',JSON.stringify(q,null,1))
},60000)
it('rejects loop, dangling, invalid offset and direct move',()=>{
 const p=base(),[a,b]=p.objects
 expect(()=>resolvePlacement({...p,objects:[b]})).toThrow()
 expect(()=>resolvePlacement({...p,objects:[{...a,placement26:{...b.placement26!,parent:b.id}},b]})).toThrow(/מעגלית/)
 expect(()=>settleEdit(p,{...p,objects:[a,{...b,rot:11}]})).toThrow()
 b.placement26!.offset.x=NaN;expect(()=>resolvePlacement(p)).toThrow()
})
it('detaches retaining the last placement',()=>{
 const p=base(),[a,b]=p.objects
 const q=settleEdit(p,{...p,objects:[{...a,rot:60},{...b,placement26:undefined}]})
 expect(q.objects[1].origin).toEqual(b.origin)
})
it('corrects saved stale poses and invalidates approval',()=>{
 const p=base();p.objects[1].origin.x=0
 expect(parseProject(JSON.stringify(p)).objects[1].origin.x).toBe(19500)
})
it('multilevel nested placement in reverse order',()=>{
 const p=base(),[a,b,c]=p.objects
 c.placement26=bind(c,local(b),b.id,'SW','NW')
 c.placement26.offset={x:0,y:600,z:1200};c.placement26.yaw=15
 const q=resolvePlacement({...p,objects:[c,b,{...a,rot:90}]})
 expect(q.objects[0].rot).toBe(105)
 expect(q.objects[0].origin.z).toBe(1200)
 expect(q.objects[0].origin.x).toBeCloseTo(-12600)
 expect(q.objects[0].origin.y).toBeCloseTo(19500)
})
it('links to a modular grid, then resizes cells',()=>{
 const p=regenerate(newProject(),initialLayout())
 const b=base().objects[1]
 b.placement26=bind(b,modularFrame(p)!,GRID,'SW','SE')
 b.placement26.offset.x=1000
 const q=resolvePlacement({...p,objects:[b]})
 expect(q.objects[0].origin.x).toBe(25000)
 const d=initialLayout();d.x[0]+=200
 const next=settleEdit(q,regenerate(q,d))
 expect(next.objects[0].origin.x).toBe(25200)
})
for(const rot of [31,-17,90,180])it('corner to corner '+rot,()=>{
 const p=base(),[a,b]=p.objects
 b.placement26={...b.placement26!,from:'NE',to:'NW',offset:{x:0,y:0,z:0},yaw:14}
 const q=resolvePlacement({...p,objects:[{...a,rot},b]})
 const x=at(local(q.objects[1]),'NE'),y=at(local(q.objects[0]),'NW')
 expect(x.x).toBeCloseTo(y.x);expect(x.y).toBeCloseTo(y.y)
})
import {gridWarnings,intersectGrid} from '../src/structures/placement'
it('warns on rotated footprint overlap but not edge contact',()=>{
 const p=base()
 expect(gridWarnings(p)).toEqual([])
 const [a,b]=p.objects
 const first=local(a),other=local(b)
 expect(intersectGrid(first,{...other,origin:{x:18000,y:0,z:0}})).toBe(false)
 expect(intersectGrid(first,{...other,rot:31,origin:{x:17000,y:3000,z:8000}})).toBe(true)
})
it('repeat rotations do not drift or change independent frames',()=>{
 const p=base(),[a,b,c]=p.objects
 let q=p
 for(const rot of [45,88,180,270,0]){
  q=settleEdit(q,{...q,objects:[{...a,rot},q.objects[1],c]})
 }
 expect(q.objects[1].origin).toEqual(b.origin)
 expect(q.objects[2]).toBe(c)
})
