/** החלק שהונח זה עתה בלחיצה על המודל, כדי שהחלונית תפתח אותו */
let id: string | null = null;
export const setFresh = (x: string) => { id = x; };
export const takeFresh = (): string | null => { const x = id; id = null; return x; };
