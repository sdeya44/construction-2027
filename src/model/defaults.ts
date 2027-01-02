import { uid } from '../core/ids';
import { newBasis } from '../basis';
import type { MarkRegistry, Project, Settings } from './types';

/** גרסת מבנה הקובץ. העברה מגרסאות קודמות: migrate.ts */
export const SCHEMA = 2 as const;

export const emptyMarks = (): MarkRegistry => ({ parts: {}, assemblies: {}, counters: {}, lastByPart: {}, history: [] });

export const defaultSettings = (): Settings => ({
  steel: 'S275', boltGrade: '8.8',
  stockLength: 12000, stockLengths: [6000, 12000], kerf: 4, markTol: 0,
  sheetW: 3000, sheetH: 1500, nestMargin: 10,
  checkedBy: '', approvedBy: '', execClass: 'EXC2', finish: 'גלוון חם', paper: 'A3',
  gutter: { width: 160, back: 180, front: 140, lip: 15, t: 1.5, pieceLength: 3000, overlap: 50, downD: 110, areaPerDown: 120, hangerStep: 1000 },
  plant: { name: '', details: '' },
});

export function newProject(name = 'פרויקט חדש'): Project {
  return {
    schemaVersion: SCHEMA, app: 'construction-2027', id: uid('prj'),
    meta: { name, number: '', client: '', address: '', designer: '', drawnBy: '' },
    settings: defaultSettings(),
    grid: { x: [], y: [], levels: [] },
    objects: [], elements: [], overrides: {},
    autoConnect: true, rules: {}, joints: {}, loads: {}, forces: null, basis: newBasis(), fixity: {}, library: [], surfaces: {}, splices: {},
    marks: emptyMarks(),
    revision: { current: 'A', locked: false, log: [] },
    dismissed: [], approval: null, external: [], checks: { runs: {}, defer: {} },
  };
}
