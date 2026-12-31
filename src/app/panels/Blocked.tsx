import { useMemo } from 'react';
import { runChecks, useCheckRun } from '../checks';
import { enter } from '../shell/environments';
import { pendingChecks, problemCount, useStore } from '../store';

/**
 * למה ההפקה חסומה, וקישור לבעיות. המספר מופיע רק כשהוא זהה למונה בכותרת:
 * כל עוד הבדיקה שמצאה את הבעיות לא הופעלה, מוצג שיש לבדוק, והכפתור מפעיל אותה.
 */
export function Blocked({ why, lead = 'צפייה בלבד. ' }: { why: string; lead?: string }) {
  const s = useStore((x) => x), { running } = useCheckRun(), run = useMemo(() => pendingChecks(s), [s.p, s.m, s.env, s.failed]), n = problemCount(s);
  const go = () => { enter('eng', 'check'); if (run.length) void runChecks(run); };
  return <p className="shut">{lead}{run.length ? why.replace(/(\d+ בעיות חוסמות|בעיה אחת חוסמת) \S+( לייצור)?/, 'יש בעיות שחוסמות הפקה, והבדיקה שלהן עדיין לא הופעלה') : why} {(run.length > 0 || n > 0) && <button type="button" className="lnk" disabled={running} onClick={go}>{run.length ? 'בדיקה והצגת הבעיות' : 'לרשימת הבעיות'}</button>}</p>;
}
