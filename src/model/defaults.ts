import { uid } from '../core/ids';
import type { ActionInput, CodeData, MarkRegistry, Project, Settings } from './types';

/** גרסת מבנה הקובץ. העברה מגרסאות קודמות: migrate.ts */
export const SCHEMA = 2 as const;
/** הערכים המומלצים ב-EN. הנספח הלאומי של ת"י 1225 לא היה זמין. */
export const recommendedCode = (): CodeData => ({ edition: 'EN 1993-1-8:2005', annex: '', gamma: { M0: 1, M1: 1, M2: 1.25, M5: 1, c: 1.5 } });

export const emptyMarks = (): MarkRegistry => ({ parts: {}, assemblies: {}, counters: {}, lastByPart: {}, history: [] });

/** ערכי התחלה לניסוי בלבד. המשתמש קובע לפי ת"י 412 ו-414 לאתר. */
export const defaultActions = (): ActionInput => ({ source: '', dead: 0.12, live: 0.5, snow: 0, wind: true, vb: 30, terrain: 'II' });

export const defaultSettings = (): Settings => ({
  steel: 'S275', boltGrade: '8.8',
  stockLength: 12000, stockLengths: [6000, 12000], kerf: 4, markTol: 0,
  sheetW: 3000, sheetH: 1500, nestMargin: 10,
  checkedBy: '', approvedBy: '', execClass: 'EXC2', finish: 'גלוון חם', paper: 'A3', fck: 25, code: recommendedCode(),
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
    autoConnect: true, rules: {}, joints: {}, loads: {}, forces: null, actions: defaultActions(), fixity: {}, library: [], surfaces: {}, splices: {},
    marks: emptyMarks(),
    revision: { current: 'A', locked: false, log: [] },
    dismissed: [], approval: null,
  };
}
