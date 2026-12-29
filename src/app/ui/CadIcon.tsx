import type {ReactNode} from 'react';

export type CadGlyph='model'|'library'|'spark'|'check'|'drawing'|'assembly'|'graph'|'plate'|'bolts'|'angle'|'stiff'|'split'|'four'|'zoom'|'plus'|'list'|'variable'|'constraint'|'undo'|'redo'|'refresh';
const paths:Record<CadGlyph,ReactNode>={
 model:<><path d="m12 3 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8"/></>,
 library:<><path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3-1 4 15-3 1zM5 8h2m4 0h2"/></>,
 spark:<><path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21 9.7 14.3 3 12l6.7-2.3zM19 3v4m-2-2h4"/></>,
 check:<><path d="M8 3h8l2 2h3v16H3V5h3zM7 12l3 3 7-7M7 18h10"/></>,
 drawing:<><path d="M5 3h14v18H5zM8 7h8v8H8zM8 17v2m8-2v2M8 18h8"/></>,
 assembly:<><path d="m3 7 9-4 9 4-9 4zM3 7v9l9 5 9-5V7M12 11v10M7 13l3 2m4-1 3-2"/></>,
 graph:<><path d="M6 7l6 5 6-5M12 12v6"/><circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="5" r="2.5"/><circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="20" r="2"/></>,
 plate:<><path d="m4 6 14-3 3 15-14 3zM4 6l3 15M18 3l2 1 3 15-16 3"/><circle cx="10" cy="9" r="1.2"/><circle cx="16" cy="15" r="1.2"/></>,
 bolts:<><path d="m7 3 4 2v5l-4 2-4-2V5zM7 12v9m-2-4h4m-4 3h4M17 6l4 2v5l-4 2-4-2V8zM17 15v7m-2-4h4"/></>,
 angle:<><path d="M4 3h5v13h12v5H4zM9 3l3 2v8h9l2 3h-2"/></>,
 stiff:<><path d="M3 21V3h18zM3 21h18M21 3v18M7 16L16 7"/></>,
 split:<><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M14 4v16M5 8h7M5 11h7M16 9l3 3-3 3"/></>,
 four:<><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16M3 12h18"/></>,
 zoom:<><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></>,
 plus:<path d="M12 4v16M4 12h16"/>,
 list:<><path d="M7 5h14M7 12h14M7 19h14M3 5h.1M3 12h.1M3 19h.1" strokeWidth="2"/></>,
 variable:<><path d="M5 17V7l4 7 4-7v10M16 11l5 6m0-6-5 6"/></>,
 constraint:<><path d="m9 15 6-6M8 16l-2 2a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m4-1 2-2a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0"/></>,
 undo:<path d="M9 5 3 11l6 6m-6-6h12a6 6 0 0 1 6 6"/>,
 redo:<path d="m15 5 6 6-6 6m6-6H9a6 6 0 0 0-6 6"/>,
 refresh:<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>
};
export function CadIcon({name,size=18}:{name:CadGlyph;size?:number}){return <svg className="cad-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>}
