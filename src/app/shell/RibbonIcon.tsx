import type { ReactNode } from 'react';

/*
 * אייקוני הסרגל: 32×32, ציור אחד לכולם. קו בצבע פלדה, מילוי בהיר, כתום לחלק שהפקודה עוסקת בו וטורקיז לפעולה.
 * המחלקות: f מילוי בהיר, m מילוי בינוני, o כתום, t טורקיז, ho ו-ht קו בלבד. הצבעים ב-ribbon.css.
 */
const sheet = <><path className="f" d="M6 3h15l5 5v21H6z" /><path d="M21 3v5h5" /></>, front = 'M3 10h10v3H9.600v10H13v3H3v-3h3.400V13H3z';
const P = {
  structure: <><path className="hm" d="M12 25V12l8-5 8 5v13" /><path className="ho" d="m4 15 8-3M12 10l8-3M20 15l8-3" /><path className="w" d="M4 29V15l8-5 8 5v14" /></>,
  build: <><path className="m" d="M4 29V12h4v17zM24 29V12h4v17z" /><path className="o" d="M2 7h28v5H2z" /><path d="M2 29h28" /><path className="t" d="M16 27v-9M11.500 22.500h9" /><path className="ht" d="M16 18v9M11.500 22.500h9" /></>,
  element: <><path className="m" d="M9.600 14.400 28 7v10L13 23H9.600z" /><path className="m" d="m13 23 15-6v3l-15 6zM13 10l15-6v3l-15 6z" /><path className="f" d="M3 10 18 4h10l-15 6z" /><path className="o" d={front} /></>,
  profile: <><path className="f" d="M11 5h17v4h-6v14h6v4H11v-4h6V9h-6z" /><path className="ho" d="M5 5v22M2.500 5h5M2.500 27h5" /></>,
  mark: <><path className="m" d="M3 4h4v25H3zM25 4h4v25h-4z" /><path className="f" d="M3 4h26v4H3z" /><path className="ho" d="M8 27 24 10M24 27 8 10" /></>,
  joint: <><path className="m" d="M3 2h9v28H3z" /><path d="M5.500 2v28M9.500 2v28" /><path className="f" d="M15 9h15v14H15zM15 12h15M15 20h15" /><path className="o" d="M12 6h3.500v20H12z" /><path className="w" d="M10.500 9.500h7M10.500 22.500h7" /></>,
  output: <>{sheet}<path d="M10 12h9M10 16h6" /><path className="t" d="M20 15h5v6h4l-6.500 7L16 21h4z" /></>,
  pointer: <path className="f" d="m7 4 18 12-8 1.500 5 9-4 2-4.800-9L7 25z" />,
  measure: <><path className="o" d="M3 21 21 3l8 8-18 18z" /><path d="m8 16 3 3M12 12l4.500 4.500M16 8l3 3" /></>,
  run: <><path className="w" d="M4 28V13l12-7 12 7v15" /><path className="ho" d="M4 13c-3 5-2 10 0 15M28 13c3 5 2 10 0 15" /><path className="t" d="M12 14v13l10-6.500z" /></>,
  finish: <><path className="f" d="M4 28V13l12-7 12 7v15z" /><path className="ht" d="m9 19 5 5 10-11" /></>,
  size: <><path className="f" d="M3 14h9v3H9v8h3v3H3v-3h3v-8H3z" /><path className="o" d="M16 5h14v4h-5v15h5v4H16v-4h5V9h-5z" /></>,
  checks: <><path className="f" d="M6 5h20v24H6z" /><path className="m" d="M11 2.500h10v5H11z" /><path className="ht" d="m10.500 17 4 4.500 8-9" /></>,
  strong: <><path className="m" d="M3 2h8v28H3z" /><path className="f" d="M14 9h16v8H14z" /><path className="o" d="M11 6h3.500v20H11zM14.500 17H25L14.500 26z" /></>,
  wind: <><path className="f" d="M16 29V14l7-5 7 5v15z" /><path className="ht" d="M2 11h9a3 3 0 1 0-3-3M2 17h11M2 23h8a3 3 0 1 1-3 3" /></>,
  loads: <><path className="f" d="M2 21h28v5H2z" /><path className="ho" d="M3 6h26M5 6v11M12.300 6v11M19.700 6v11M27 6v11M3 14.500l2 3 2-3M10.300 14.500l2 3 2-3M17.700 14.500l2 3 2-3M25 14.500l2 3 2-3" /></>,
  sag: <><path className="m" d="M3 9h26v3H3z" /><path className="ho" d="M3 12q13 16 26 0" /><path className="f" d="m3 12-2 5h5zM29 12l-3 5h5z" /><path d="M16 14v4" /></>,
  material: <><path className="f" d="m16 3 12 6v14l-12 6-12-6V9z" /><path d="m4 9 12 6 12-6M16 15v14" /><path className="o" d="m4 16 12 6v7L4 23z" /></>,
  library: <><path className="o" d="M4 5h6v23H4z" /><path className="f" d="M10 5h6v23h-6z" /><path className="m" d="m17 7 6-1.500 5.500 21-6 1.500z" /><path d="M5.500 10h3M11.500 10h3" /></>,
  list: <><path className="f" d="M4 4h24v24H4zM4 12h24M4 20h24" /><path className="o" d="M6.500 6.500h3v3h-3zM6.500 14.500h3v3h-3zM6.500 22.500h3v3h-3z" /><path d="M13 8h11M13 16h11M13 24h11" /></>,
  erection: <>{sheet}<path className="ho" d="M10 24v-8l6-4 6 4v8" /><path d="M9 24h14" /></>,
  assembly: <>{sheet}<path className="m" d="M10 15h12v4H10z" /><path className="o" d="M10 12h2.500v10H10zM19.500 12H22v10h-2.500z" /></>,
  bolts: <>{sheet}<path className="o" d="M11 12h10v12H11z" /><path className="w" d="M14 15.500v.1M18 15.500v.1M14 20.500v.1M18 20.500v.1" /></>,
  part: <>{sheet}<path className="o" d="M10 13h8l4 4v6H10z" /><path d="M13.500 18v.1" className="w" /></>,
  detail: <><path className="m" d="M12 2h8v11h-8z" /><path className="f" d="M4 23h24v6H4z" /><path className="o" d="M7 17h18v3H7z" /><path d="M16 13v4M16 20v3" strokeDasharray="1.500 1.500" /></>,
  pack: <><path className="f" d="M4 10 16 4l12 6v13l-12 6-12-6z" /><path d="m4 10 12 6 12-6M16 16v13" /><path className="o" d="m9.500 7.300 12 6v4l3-1.500v-4L12.700 5.700z" /></>,
  nest: <><path className="f" d="M2 6h28v6H2zM2 20h28v6H2z" /><path className="o" d="M2 6h11v6H2zM2 20h17v6H2z" /><path d="M13 3.500v11M19 17.500v11" strokeDasharray="2 1.500" /></>,
  snow: <><path className="f" d="M4 28V17l12-8 12 8v11z" /><path className="ht" d="m3 14 13-9 13 9" /><path d="M10 20v6M7.500 21.500l5 3M12.500 21.500l-5 3M21 20v6M18.500 21.500l5 3M23.500 21.500l-5 3" /></>,
  basis: <><path className="f" d="M4 3h17v26H4z" /><path d="M8 9h9M8 14h5" /><path className="t" d="M22 13.500 28.500 16v5c0 4-3 6.500-6.500 8-3.500-1.500-6.500-4-6.500-8v-5z" /></>,
} satisfies Record<string, ReactNode>;
export type RibbonGlyph = keyof typeof P;
export const RibbonIcon = ({ name, size = 32 }: { name: RibbonGlyph; size?: number }) => <svg className="ricon" width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">{P[name]}</svg>;
