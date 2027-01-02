import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseProject} from '../src/app/files';
import {connectionCatalog} from '../src/app/connection-catalog';
import {catalogPicture} from '../src/app/catalog-preview';
import {cutout} from '../src/connect/arrange';
import {derive} from '../src/connect/engine';
import {newProject} from '../src/model/defaults';

describe('unified catalog previews',()=>{
 it('uses model geometry for generated shed joints, even without free elements',()=>{
  const p=parseProject(readFileSync('examples/structure-restore-start.k27','utf8')),m=derive(p),j=[...m.joints.values()].find(j=>j.family==='base')!;
  expect(p.objects.length).toBeGreaterThan(0);expect(j).toBeDefined();
  const e=connectionCatalog([]).find(e=>e.key==='type:base4')!,picture=catalogPicture(e,{local:p,id:j.id,site:j.site});
  expect(picture.kind).toBe('geometry');if(picture.kind!=='geometry')return;
  expect(picture.example).toBe(false);const c=cutout(p,j.id,picture.choice);
  expect(c).not.toBeNull();expect(c!.p.objects).toEqual([]);expect(c!.p.elements.length).toBeGreaterThan(0);
  const detail=derive(c!.p,true).joints.get(j.id);expect(detail?.type?.key).toBe('base4');expect(detail?.plates.length).toBeGreaterThan(0);
 });
 it('uses labeled independently generated examples for incompatible entries without enabling load',()=>{
  const p=newProject();p.elements=[{id:'C',role:'column',profile:'HEB300',a:{x:0,y:0,z:0},b:{x:0,y:0,z:5000}}];
  const j=[...derive(p).joints.values()].find(x=>x.family==='base')!,e=connectionCatalog([]).find(e=>e.key==='type:fin')!;
  expect(e.choiceAt(j.site)).toBeNull();const q=catalogPicture(e,{local:p,id:j.id,site:j.site});
  expect(q.kind).toBe('geometry');if(q.kind!=='geometry')return;
  expect(q.example).toBe(true);expect(q.context.site.family).not.toBe(j.family);
  const c=cutout(q.context.local,q.context.id,q.choice);expect(c).not.toBeNull();
  expect(derive(c!.p,true).joints.get(q.context.id)?.type?.key).toBe('fin');
 });
 it('renders the actual company definition, not the built-in default',()=>{
  const e=connectionCatalog([{id:'qa',name:'QA',family:'base',type:'base4',params:{t:28}}]).find(e=>e.key==='lib:qa')!;
  const q=catalogPicture(e);expect(q.kind).toBe('geometry');if(q.kind!=='geometry')return;
  expect(q.choice.params?.t).toBe(28);expect(q.choice.label).toBe('QA');
 });
 it('keeps source images for CAD entries and does not misrepresent them as live geometry',()=>{
  const e=connectionCatalog([]).find(e=>e.source==='cad'&&e.image)!;const p=catalogPicture(e);
  expect(p.kind).toBe('snapshot');if(p.kind==='snapshot')expect(p.url).toBe(e.image);
  const cad=connectionCatalog([]).filter(x=>x.source==='cad');expect(cad).toHaveLength(143);expect(cad.every(x=>catalogPicture(x).kind==='snapshot')).toBe(true);
  expect(cad.filter(x=>x.imageReference)).toHaveLength(10);
 });
 it('can resolve native template previews across the catalog',()=>{
  const entries=connectionCatalog([]).filter(e=>e.provider==='local');
  const absent=entries.filter(e=>catalogPicture(e).kind==='unavailable').map(e=>e.key);
  console.log('Native catalog references without a sample:',absent);
  expect(absent).toEqual([]);
  const invalid=entries.filter(e=>{const q=catalogPicture(e);if(q.kind!=='geometry')return true;const c=cutout(q.context.local,q.context.id,q.choice);if(!c)return true;const j=derive(c.p,true).joints.get(q.context.id);return !j?.b||j.type?.key!==q.choice.type}).map(e=>e.key);
  console.log('Native catalog samples not built:',invalid);expect(invalid).toEqual([]);
 });
});
