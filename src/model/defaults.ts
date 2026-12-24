import { uid } from '../core/ids';
import type { MarkRegistry, Project, Settings } from './types';

export const emptyMarks = (): MarkRegistry => ({ parts: {}, assemblies: {}, counters: {}, lastByPart: {}, history: [] });

export const defaultSettings = (): Settings => ({
  steel: 'S275', boltGrade: '8.8',
  stockLength: 12000, stockLengths: [6000, 12000], kerf: 4, markTol: 0,
  sheetW: 3000, sheetH: 1500, nestMargin: 10,
  checkedBy: '', approvedBy: '', execClass: 'EXC2', finish: 'גלוון חם', paper: 'A3', fck: 25,
  gutter: { width: 160, back: 180, front: 140, lip: 15, t: 1.5, pieceLength: 3000, overlap: 50, downD: 110, areaPerDown: 120, hangerStep: 1000 },
  plant: { name: '', details: '' },
});

export function newProject(name = 'פרויקט חדש'): Project {
  return {
    schemaVersion: 1, app: 'construction-2027', id: uid('prj'),
    meta: { name, number: '', client: '', address: '', designer: '', drawnBy: '' },
    settings: defaultSettings(),
    grid: { x: [], y: [], levels: [] },
    objects: [], elements: [], overrides: {},
    autoConnect: true, rules: {}, joints: {}, loads: {}, library: [], surfaces: {}, splices: {},
    marks: emptyMarks(),
    revision: { current: 'A', locked: false, log: [] },
    dismissed: [],
  };
}
