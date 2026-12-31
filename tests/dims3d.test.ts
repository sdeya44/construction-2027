import {describe,expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {buildDims,gridDims,placeDims,textWidth,type Dim} from '../src/app/view/dims3d'
import {dimensions18} from '../src/app/control18'
import type {Project} from '../src/model/types'
import type {Vec3} from '../src/core/vec'
const demo=()=>(JSON.parse(readFileSync('examples/structure-restore-demo.k27','utf8')) as Project).objects[0]!
const flat=(p:Vec3)=>({x:400+p.x/20,y:400+p.y/20,z:0})
const d=(key:string,x:number,len:number,text='1000'):Dim=>({key,a:{x,y:0,z:0},b:{x:x+len,y:0,z:0},off:{x:0,y:1000,z:0},text,title:text})
describe('מידות על המודל',()=>{
 it('קיבוץ מרווחי פטות שומר על סך המרווחים ועל הערך המלא',()=>{
  const o=demo(),gaps=dimensions18(o,true).filter(h=>h.gap),g=buildDims(o,true).filter(x=>x.handle?.gap)
  expect(gaps.length).toBeGreaterThan(g.length)
  expect(g.reduce((n,x)=>n+(x.run?.count??1),0)).toBe(gaps.length)
  for(const x of g)expect(x.title).toContain(String(+x.handle!.value.toFixed(2)))
 })
 it('במצב עריכה כל מרווח מוצג לבדו ובערכו המדויק',()=>{
  const o=demo(),all=dimensions18(o,true),e=buildDims(o,false).filter(x=>x.handle)
  expect(e.map(x=>x.key).sort()).toEqual(all.map(h=>h.key).sort())
  for(const x of e)if(x.handle!.gap)expect(Number(x.text)).toBeCloseTo(x.handle!.value,2)
 })
 it('המידה הכוללת היא סכום המרווחים ואינה ניתנת לעריכה',()=>{
  const all=buildDims(demo(),true),t=all.find(x=>x.key==='total-y')!
  expect(Number(t.text)).toBe(all.filter(x=>x.handle?.bay!==undefined).reduce((n,x)=>n+x.handle!.value,0));expect(t.handle).toBeUndefined()
 })
 it('שרשרת צירים אינה תלויה בסדר ובכפילויות',()=>{
  const g={x:[{label:'B',pos:5000},{label:'A',pos:0},{label:'C',pos:12000},{label:'D',pos:12000}],y:[{label:'1',pos:0},{label:'2',pos:6400}],levels:[]}
  expect(gridDims(g as never).map(x=>x.text)).toEqual(['12000','5000','7000','6400'])
 })
 it('תוויות אינן חופפות, ומידה צפופה מוסתרת בתצוגה ונשארת בעריכה',()=>{
  // 25 פיקסלים למרווח: התוויות מתחלפות בין שני צדי הקו. 20 פיקסלים: אין מקום קריא
  const row=(len:number)=>Array.from({length:12},(_,i)=>d('g'+i,i*len,len)),show=(len:number,must:boolean)=>placeDims(row(len),flat,1200,900,must).filter(Boolean)
  const seen=show(500,false),kept=show(400,true)
  expect(seen.length).toBeGreaterThan(0);expect(show(400,false)).toHaveLength(0);expect(kept).toHaveLength(12)
  for(const l of [seen,kept])l.forEach((a,i)=>l.slice(i+1).forEach(b=>expect(Math.abs(a!.x-b!.x)>=textWidth('1000')-8||Math.abs(a!.y-b!.y)>=14).toBe(true)))
 })
 it('הכתב אף פעם אינו הפוך',()=>{
  for(let k=0;k<360;k+=15){const r=k*Math.PI/180,q=placeDims([{...d('a',0,1),b:{x:4000*Math.cos(r),y:4000*Math.sin(r),z:0},off:{x:0,y:0,z:0}}],flat,1200,900,false)[0]!;expect(Math.abs(q.angle)).toBeLessThanOrEqual(90.5)}
 })
})
describe('מידות וסימוני צירים',()=>{
 it('מידה אינה מכסה סימון ציר',()=>{
  const one=[d('a',0,3000)],free=placeDims(one,flat,1200,900,false)[0]!
  const at={x:(free.x-400)*20,y:(free.y-400)*20,z:0},moved=placeDims(one,flat,1200,900,false,[at])[0]
  if(moved)expect(Math.hypot(moved.x-free.x,moved.y-free.y)).toBeGreaterThan(10)
 })
})
