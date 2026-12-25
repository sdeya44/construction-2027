import { useEffect, useState } from 'react';
import type { ConnChoice, Project } from '../../model/types';
import { cached, shoot, shotKey, type Shot } from '../view/detail';

// תמונה אחת בכל פעם, כדי שגלילה ולחיצות לא ייתקעו
const queue: (() => void)[] = []; let busy = false;
const pump = () => { if (busy) return; const f = queue.shift(); if (!f) return; busy = true; setTimeout(() => { try { f(); } finally { busy = false; pump(); } }, 0); };

/** תמונת הפרט מהמודל התלת-ממדי שלו. pins: מספרי החלקים, כמו ברשימה */
export function DetailPic({ local, id, choice, alt, pins, hot, big }: { local: Project; id: string; choice: ConnChoice | null; alt: string; pins?: boolean; hot?: number | null; big?: boolean }) {
  const k = shotKey(local, id, choice), [shot, setShot] = useState<Shot | null | undefined>(() => cached(k));
  useEffect(() => { const c = cached(k); if (c !== undefined) { setShot(c); return; } let live = true; const f = () => { if (live) setShot(shoot(local, id, choice, 640, 480, k)); }; if (big) queue.unshift(f); else queue.push(f); pump(); return () => { live = false; }; }, [k]);
  // בזמן עריכה התמונה הקודמת נשארת עד שהחדשה מוכנה
  return <span className={big ? 'pic big' : 'pic'}>{shot ? <img src={shot.url} alt={alt} draggable={false} /> : <span className="wait">{shot === null ? 'אין תצוגה' : ''}</span>}{pins && shot && Object.entries(shot.pins).map(([n, [x, y]]) => <i key={n} className={hot === Number(n) ? 'pin on' : 'pin'} style={{ left: `${Math.max(4, Math.min(96, x * 100))}%`, top: `${Math.max(5, Math.min(95, y * 100))}%` }} aria-hidden>{n}</i>)}</span>;
}
