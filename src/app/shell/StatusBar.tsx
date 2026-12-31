import { Command22 } from '../Cad22';
import { Gate23 } from '../Gate23';
import { setUi, useStore } from '../store';
import { envOf } from './environments';
import type { FileActions } from './Shell';

/** שורת המצב: מה מוצג, כמה נבחר, בקרת ההפקה ושורת הפקודה */
export function StatusBar({ file, canBrowse }: { file: FileActions; canBrowse: boolean }) {
  const s = useStore((x) => x), { ui, m } = s, env = envOf(ui.ws);
  return <footer className="status161">
    {!!m.elems.length && <Gate23 />}
    <strong>{env.name}{env.tabs.length > 1 ? ` / ${env.tabs.find((t) => t.ws === ui.ws)!.name}` : ''}</strong>
    <span>{m.elems.length} אלמנטים</span><span>{m.joints.size} צמתים</span>{!!ui.sel.length && <span>{ui.sel.length} נבחרו</span>}
    <small role="status">{s.failed ? 'שגיאת מודל' : s.busy ? 'מעדכן מודל…' : ''}</small>
    {canBrowse ? <Command22 file={file} /> : <button type="button" onClick={() => setUi({ dialog: 'actions' })}>חיפוש פקודה</button>}
  </footer>;
}
