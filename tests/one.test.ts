import {describe,it,expect} from 'vitest';
import {newProject} from '../src/model/defaults';
import {derive} from '../src/connect/engine';
import {v3} from '../src/core/vec';
import {computeFabrication} from '../src/fab/marks';
import {auditParts,compareBlanks,traceAssembly} from '../src/fab/one';
function sample(){
 const p=newProject();
 p.settings.markTol=10;
 p.elements=[200,204,208].map((n,i)=>({id:'B'+i,role:'beam',profile:'PL100x10',a:v3(0,i*2000,3000),b:v3(n,i*2000,3000)}));
 const m=derive(p);const f=computeFabrication(p,m);
 return {m,f};
}
describe('Steel ONE assembly and stock review',()=>{
 it('preserves actual lengths and marks even with legacy tolerance',()=>{
 const {f}=sample();expect(f.parts.map(p=>p.length).sort()).toEqual([200,204,208]);expect(new Set(f.parts.map(p=>p.mark)).size).toBe(3);
 expect(auditParts(f)).toEqual([]);
 });
 it('keeps bounded groups, measures added mass, never writes the model',()=>{
 const {f,m}=sample(),before=JSON.stringify(f);
 const {groups}=compareBlanks(m,f,5);expect(groups.length).toBe(1);expect(groups[0].target).toBe(204);expect(groups[0].items).toHaveLength(2);expect(groups[0].extra).toBeCloseTo(.0314);
 expect(JSON.stringify(f)).toBe(before);
 expect(compareBlanks(m,f,0).groups).toHaveLength(0);
 });
 it('rejects holes and invalid thresholds',()=>{
 const {m,f}=sample();f.parts[0].holes.push({face:'web',t:100,c:0,d:18,boltId:'x'});
 expect(compareBlanks(m,f,10).eligible).toBe(2);expect(()=>compareBlanks(m,f,NaN)).toThrow();
 });
 it('matches exact occurrences and detects duplicate assignment',()=>{
 const {m,f}=sample(),a=f.assemblies[0];expect(traceAssembly(m,f,a.id).parts[0].id).toBe(a.main);
 a.parts.push(a.main);expect(auditParts(f).length).toBeGreaterThan(0);
 });
});
