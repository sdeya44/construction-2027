import {inspectPlates,sameDrills} from '../src/drawing/review15';
import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/files';
import {derive} from '../src/connect/engine';
import {computeFabrication} from '../src/fab/marks';
import {sheetSet} from '../src/drawing/set';
import {sheetToSvg} from '../src/drawing/svg';
import {auditSheet} from '../src/drawing/layoutAudit';
it('5x10 dimensions, drawing layout and plate readback before and after extending the canopy',()=>{

for(const shift of [0,100]){
const p=parseProject(readFileSync('examples/5x10.k27','utf8'));
if(shift){const params=p.objects[0].params,layout=JSON.parse(String(params.layout));layout.left+=shift;params.layout=JSON.stringify(layout)}
const m=derive(p),f=computeFabrication(p,m),refs=sheetSet(p,m,f);
const sheets=refs.map(x=>{const sh=x.make();return {id:x.id,kind:x.kind,js:x.joints,issues:auditSheet(sh),svg:sheetToSvg(sh)}});

expect(refs).toHaveLength(46)
expect(f.parts).toHaveLength(82)
expect(sheets.flatMap(t=>t.issues)).toEqual([])
for(const id of ['P-pl2','J-08'])expect(sheets.find(t=>t.id===id)?.svg).toContain('>142.5<')
const plates=inspectPlates(m,f)
expect(plates).toHaveLength(11)
expect(plates.reduce((s,t)=>s+t.qty,0)).toEqual(58)
expect(plates.filter(t=>t.issue).map(t=>[t.mark,t.issue])).toEqual([])
}
},90000)
it('rejects altered, missing and duplicated holes',()=>{
const h={x:10,y:30,d:14},b={...h,x:70}
expect(sameDrills([h,b],[b,h])).toBe(true)
for(const other of [[h,h],[b],[h,{...b,x:71}],[h,{...b,d:16}]])expect(sameDrills([h,b],other)).toBe(false)
})
