import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../src/app/files';
import { steps } from '../src/app/steps';
import { get, load } from '../src/app/store';
import { newProject } from '../src/model/defaults';
import { valueOf } from '../src/basis';
import { withValues } from './results';

const p = parseProject(readFileSync('tests/fixtures/shed5.json', 'utf8'));
describe('הצעד הבא', () => {
  it('מתקדם לפי מה שחסר, ואינו מספר תוצאה של בדיקה שלא הופעלה', () => {
    load(newProject()); expect(steps(get()).next!.text).toMatch(/מוסיפים מבנה/);
    load({ ...p, basis: withValues(p.basis, { phi: null as never }), forces: null }); if (valueOf(get().p.basis, 'phi') === null) { expect(steps(get()).next!.text).toMatch(/φ/); expect(steps(get()).state.envelope).toBe('bad'); }
    load({ ...p, forces: null }); expect(steps(get())).toMatchObject({ state: { model: 'done', analysis: 'todo', make: 'todo' }, next: { text: 'מחשבים את הכוחות במבנה' } });
    load({ ...p, objects: [{ ...p.objects[0]!, params: { ...p.objects[0]!.params, height: 3500 } }] }); expect(steps(get()).next!.text).toMatch(/המודל השתנה/);
    load(p); const s = steps(get()); expect(s.state.analysis).toBe('done'); expect(s.next!.text).toMatch(/בדיקות להפעיל/); expect(s.next!.text).not.toMatch(/עומד/);
  }, 60000);
});
