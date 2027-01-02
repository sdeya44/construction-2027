export const fmt = (x: number): string => String(Math.round(x * 1000) / 1000);
export const he = (x: number, d = 0) => x.toLocaleString('he-IL', { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const mtr = (x: number) => (x / 1000).toFixed(2);

/** חישוב ביטוי חשבוני פשוט (+ - * / וסוגריים), בלי eval. null = לא תקין */
export function evalNumber(src: string): number | null {
  const s = src.replace(/,/g, '.').replace(/[x×]/g, '*').replace(/\s+/g, ''); let i = 0; if (!s) return null;
  const atom = (): number => { if (s[i] === '-') { i++; return -atom(); } if (s[i] === '+') { i++; return atom(); } if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') return NaN; return v; } const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i)); if (!m) return NaN; i += m[0].length; return Number(m[0]); };
  const mul = (): number => { let v = atom(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], w = atom(); v = o === '*' ? v * w : v / w; } return v; };
  const sum = (): number => { let v = mul(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = mul(); v = o === '+' ? v + w : v - w; } return v; };
  const v = sum(); return i === s.length && Number.isFinite(v) ? v : null;
}
/** "3x6 5 4.5" במטרים ⇒ [6000,6000,6000,5000,4500] */
export function parseSpans(t: string): number[] | null {
  const out: number[] = [];
  for (const w of t.replace(/\s*[x×*]\s*/g, '*').split(/[\s;]+/).filter(Boolean)) { const m = /^(\d+)\*([\d.,]+)$/.exec(w), n = m ? Number(m[1]) : 1, v = Number((m ? m[2]! : w).replace(',', '.')); if (!Number.isFinite(v) || v <= 0 || n < 1 || n > 200) return null; for (let i = 0; i < n; i++) out.push(Math.round(v * 1000)); }
  return out.length ? out : null;
}
export function showSpans(a: number[]): string { const o: string[] = []; for (let i = 0; i < a.length; ) { let k = i; while (a[k] === a[i]) k++; o.push(k - i > 1 ? `${k - i}x${fmt(a[i]! / 1000)}` : fmt(a[i]! / 1000)); i = k; } return o.join(' '); }

/** ניצול באחוזים. ערך קיצוני אינו מספר שימושי, ולכן מוצג כחסם. */
export const pct = (u: number) => (u === Infinity ? 'אין יכולת' : u > 9.99 ? 'מעל 1000%' : `${Math.round(u * 100)}%`);
