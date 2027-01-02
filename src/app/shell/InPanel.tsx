import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEditSlot } from './slot';

/** מציג את הכלי בחלונית ההקשר, כדי שלא יכסה את האלמנט שעורכים. כשהחלונית סגורה הוא נשאר על המודל */
export const InPanel = ({ children }: { children: ReactNode }) => { const slot = useEditSlot(); return slot ? createPortal(children, slot) : <>{children}</>; };
