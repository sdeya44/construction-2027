import {describe,it,expect} from 'vitest';
import {profileGroups,scopedNames,sectionSizes,sectionSize,customProfile,nearProfiles,familyOf} from '../src/app/ui/profile-selection';
describe('family-scoped profile selector',()=>{
 it('filters within IPE even when the number exists in other families',()=>{
  const g=profileGroups('IPE200').find(q=>q.family==='IPE')!;
  expect(scopedNames(g,'200')).toEqual(['IPE200']);
  expect(scopedNames(g,'HEB200')).toEqual([]);
  expect(customProfile(g,'HEB200')).toBeNull();
 });
 it('filters the envelope and lists only the thicknesses of a rectangular family',()=>{
  const g=profileGroups('RHS100x50x3').find(q=>q.family==='RHS')!;
  expect(sectionSizes(g)).toContain('100x50');
  const n=scopedNames(g,'','100x50');expect(n.length).toBeGreaterThan(1);
  expect(n.every(x=>familyOf(x)==='RHS'&&sectionSize(x,'RHS')==='100x50')).toBe(true);
  expect(scopedNames(g,'100×50','100x50')).toEqual(n);
  expect(customProfile(g,'SHS100x5')).toBeNull();
 });
 it('only considers the exact allow list in restricted connections and scenarios',()=>{
  const gs=profileGroups('IPE300',undefined,['IPE200','HEB200','HEB300']);
  expect(gs.map(q=>q.family)).toEqual(['IPE','HEB']);
  expect(gs[0]!.names).toEqual(['IPE200']);
  const g=gs[1]!;
  expect(scopedNames(g,'300')).toEqual(['HEB300']);
  expect(customProfile(g,'HEB400','',true)).toBeNull();
  expect(profileGroups('HEB300',['IPE']).map(q=>q.family)).toEqual(['IPE']);
 });
 it('supports valid custom dimensions only inside the selected family and envelope',()=>{
  const g=profileGroups('RHS100x50x3').find(q=>q.family==='RHS')!;
  expect(customProfile(g,'123x57x3.5')?.name).toBe('RHS123x57x3.5');
  expect(customProfile(g,'123x57x3.5','100x50')).toBeNull();
 });
 it('keeps the existing square aliases and supports typed round bars',()=>{
  const g=profileGroups('RHS80x80x4').find(q=>q.family==='RHS')!;
  expect(scopedNames(g,'','80x80')).toContain('RHS80x80x4');
  const bar=profileGroups('').find(q=>q.family==='RD')!;
  expect(customProfile(bar,'23')?.name).toBe('RD23');
 });
});

it('מידה שאינה קיימת: מוצעות הקרובות, ואינן נבחרות לבד',()=>{
 const g=(f:'IPE'|'SHS')=>profileGroups('',[f]).find(x=>x.family===f);
 expect(nearProfiles(g('IPE'),'IPE260')).toEqual(['IPE240','IPE270']);expect(nearProfiles(g('IPE'),'IPE9999')).toHaveLength(1);
 expect(nearProfiles(g('SHS'),'SHS205x4')[0]).toMatch(/^SHS200x/);expect(nearProfiles(g('IPE'),'IPE')).toEqual([]);
});
