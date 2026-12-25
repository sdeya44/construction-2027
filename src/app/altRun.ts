import { runAlt, type Alt, type AltJob } from '../connect/alternatives';
import AltWorker from './alt.worker?worker&inline';

/** מריץ את החלופות ברקע. מחזיר ביטול. אם הדפדפן חוסם תהליכון, החישוב רץ במסך הראשי, חלופה אחר חלופה */
let idle: Worker | null = null, blocked = false;
export function startAlt(job: AltJob, got: (x: Alt | null) => void): () => void {
  let live = true;
  const here = () => { const g = runAlt(job), next = () => { if (!live) return; const r = g.next(); if (r.done) got(null); else { got(r.value); setTimeout(next, 0); } }; next(); };
  if (blocked) { here(); return () => { live = false; }; }
  let w: Worker, any = false; try { w = idle ?? new AltWorker(); idle = null; } catch { blocked = true; here(); return () => { live = false; }; }
  w.onmessage = (e: MessageEvent<Alt | null>) => { any = true; if (e.data === null) { idle?.terminate(); idle = w; done = true; } if (live) got(e.data); };
  w.onerror = (e) => { e.preventDefault(); w.terminate(); done = true; if (!any) { blocked = true; if (live) here(); } else if (live) got(null); };
  let done = false; w.postMessage(job);
  return () => { live = false; if (!done) w.terminate(); };
}
