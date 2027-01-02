import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/app/ui/tokens.css', 'utf8'), vars = (s: string) => Object.fromEntries([...s.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
const light = vars(css.slice(css.indexOf(':root {'), css.indexOf('@media (pointer'))), block = (start: string) => vars(css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start)))), dark = { ...light, ...block(':root[data-theme=dark] {') }, auto = { ...light, ...block(':root:not([data-theme=light]) {') }, side = { ...light, ...block('.app .side {') };
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
const PAIRS = ['ink', 'mut', 'accent', 'sel', 'ok', 'warn', 'bad'].flatMap((f) => ['panel', 'soft', 'shell'].map((b) => [f, b] as const)).concat([['accent-ink', 'accent'], ['sel-ink', 'sel'], ['bad-ink', 'bad'], ['accent', 'tint'], ['ink', 'tint'], ['sel', 'sel-tint'], ['mut', 'sel-tint'], ['warn', 'warn-bg'], ['bad', 'bad-bg'], ['tip-ink', 'tip'], ['tip-link', 'tip'], ['top-mut', 'top']]);

describe('הטוקנים של הממשק', () => {
  it('צבעי האפיון', () => { expect(light).toMatchObject({ '--shell': '#f2f6f8', '--panel': '#ffffff', '--ink': '#142c43', '--accent': '#007871', '--sel': '#1469bf', '--warn': '#ac4d17', '--bad': '#b42318', '--v-select': '#1469bf' }); });
  it('הערכה הכהה האוטומטית זהה לזו שנבחרת ביד', () => { expect(auto).toEqual(dark); });
  for (const [name, t] of [['בהירה', light], ['כהה', dark], ['החלונית', side]] as const) it.each(PAIRS)(`ניגודיות 4.5:1 בערכה ${name}: %s על %s`, (f, b) => { expect(contrast(t[`--${f}`]!, t[`--${b}`]!)).toBeGreaterThanOrEqual(4.5); });
});
