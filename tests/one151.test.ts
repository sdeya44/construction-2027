import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {parseProject} from '../src/app/files'
import {derive} from '../src/connect/engine'
import {computeFabrication} from '../src/fab/marks'
import {sheetSet} from '../src/drawing/set'
import {makeDim,renderDims,validDims} from '../src/drawing/manual151'
it('measures from model references and refuses stale output',()=>{
 const p=parseProject(readFileSync('examples/5x10.k27','utf8'))
 const m=derive(p),f=computeFabrication(p,m)
 const sh=sheetSet(p,m,f).find(x=>x.id==='P-pl2')!.make()
 const v=sh.plateView!,pins=v.anchors
 expect(pins).toHaveLength(6)
 const last=pins.slice(4).sort((a,b)=>b.refs[0].value-a.refs[0].value)[0]
 const d=makeDim(v,'00',last.id,0,12)
 expect(d.value).toBe(117.5)
 expect(renderDims(sh,[d]).errors).toEqual([])
 expect(makeDim(v,'00',last.id,1,25).value).toBe(30)
 expect(()=>makeDim(v,'00','10',1,15)).toThrow()
 for(const bad of [{value:116},{part:'bad'},{a:'lost'},{offset:0}]){
 expect(renderDims(sh,[{...d,...bad}]).errors).toHaveLength(1)
 }
 expect(()=>validDims([{...d,offset:NaN}])).toThrow()
 const q=parseProject(JSON.stringify({...p,reviewDims:[d]}))
 expect(q.reviewDims).toEqual([d])
 const m2=derive(q),f2=computeFabrication(q,m2)
 expect(f2.parts).toEqual(f.parts)
 expect(renderDims(sheetSet(q,m2,f2).find(x=>x.id==='P-pl2')!.make(),q.reviewDims!).errors).toEqual([])
},90000)
