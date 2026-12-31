import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CadIcon, type CadGlyph } from './CadIcon';

/*
 * רכיבי המעטפת. רכיבי הטופס נמצאים ב-kit.tsx, והכול נגיש מ-ui/index.ts.
 * הצבעים באים רק מ-tokens.css, והפריסה בתכונות לוגיות, ולכן נכונה בעברית בלי היפוך ידני.
 */

/** כפתור סמל. השם נקרא לקורא מסך ומוצג ברמז, יחד עם הקיצור */
export function IconBtn({ icon, name, onClick, keys, pressed, expanded, disabled, className = '' }: { icon: CadGlyph; name: string; onClick: () => void; keys?: string | undefined; pressed?: boolean; expanded?: boolean; disabled?: boolean; className?: string }) {
  return <button type="button" className={`ibtn ${className}`} onClick={onClick} disabled={disabled} title={keys ? `${name} (${keys})` : name} aria-pressed={pressed} aria-expanded={expanded}><CadIcon name={icon} /><span className="vh">{name}</span></button>;
}

export type Tone = 'ok' | 'review' | 'block' | 'info' | 'none';
const TONE: Record<Tone, CadGlyph> = { ok: 'ok', review: 'review', block: 'block', info: 'info', none: 'pending' };
/** מצב: תמיד סמל וטקסט יחד, ולא צבע בלבד */
export const StatusTag = ({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }) => <span className={`stag ${tone}`} title={title}><CadIcon name={TONE[tone]} size={15} /><span>{children}</span></span>;

export const EmptyState = ({ icon, title, children, action }: { icon: CadGlyph; title: string; children?: ReactNode; action?: ReactNode }) => <div className="empty"><CadIcon name={icon} size={30} /><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;

// ───────── עץ ─────────
export interface TreeNode { id: string; label: string; /** קוד או מידה: מוצג משמאל לימין */ code?: string; icon?: CadGlyph; count?: number; tone?: Tone; toneName?: string; current?: boolean; open?: boolean; onSelect?: () => void; children?: TreeNode[] }
interface Row { n: TreeNode; level: number; parent: string | null; pos: number; size: number; open: boolean }
export function flatten(nodes: TreeNode[], isOpen: (n: TreeNode) => boolean, level = 1, parent: string | null = null): Row[] {
  return nodes.flatMap((n, i) => { const open = !!n.children?.length && isOpen(n); return [{ n, level, parent, pos: i + 1, size: nodes.length, open }, ...(open ? flatten(n.children!, isOpen, level + 1, n.id) : [])]; });
}
/** עץ לפי תבנית ARIA. חץ שמאלה פותח וחץ ימינה סוגר, כי הכיוון הוא מימין לשמאל */
export function Tree({ nodes, label }: { nodes: TreeNode[]; label: string }) {
  const [set, setSet] = useState<Record<string, boolean>>({}), isOpen = (n: TreeNode) => set[n.id] ?? n.open ?? false, rows = flatten(nodes, isOpen), [at, setAt] = useState<string | null>(null), box = useRef<HTMLUListElement>(null);
  const tab = rows.some((r) => r.n.id === at) ? at : rows.find((r) => r.n.current)?.n.id ?? rows[0]?.n.id, cur = rows.find((r) => r.n.current)?.n.id;
  useEffect(() => { if (cur && !box.current?.contains(document.activeElement)) box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [cur]);
  const toggle = (n: TreeNode) => setSet({ ...set, [n.id]: !isOpen(n) }), focus = (id: string) => { setAt(id); requestAnimationFrame(() => [...(box.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].find((e) => e.dataset.id === id)?.focus()); };
  const pick = (r: Row) => { setAt(r.n.id); if (r.n.onSelect) r.n.onSelect(); else if (r.n.children?.length) toggle(r.n); };
  const key = (e: KeyboardEvent, r: Row, i: number) => {
    const go = (k: number) => { const q = rows[k]; if (q) focus(q.n.id); };
    if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(rows.length - 1);
    else if (e.key === 'ArrowLeft') { if (r.n.children?.length && !r.open) toggle(r.n); else if (r.open) go(i + 1); } else if (e.key === 'ArrowRight') { if (r.open) toggle(r.n); else if (r.parent) focus(r.parent); }
    else if (e.key === 'Enter' || e.key === ' ') pick(r); else return;
    e.preventDefault(); e.stopPropagation();
  };
  return <ul className="tree" role="tree" aria-label={label} ref={box}>{rows.map((r, i) => <li key={r.n.id} role="treeitem" data-id={r.n.id} tabIndex={r.n.id === tab ? 0 : -1} aria-level={r.level} aria-posinset={r.pos} aria-setsize={r.size} aria-expanded={r.n.children?.length ? r.open : undefined} aria-selected={!!r.n.current} style={{ paddingInlineStart: 6 + (r.level - 1) * 14 }} title={r.n.code ? `${r.n.label} ${r.n.code}` : r.n.label} onClick={() => pick(r)} onKeyDown={(e) => key(e, r, i)}>
    <i className={r.n.children?.length ? `twist ${r.open ? 'open' : ''}` : 'twist none'} aria-hidden onClick={(e) => { if (r.n.children?.length) { e.stopPropagation(); setAt(r.n.id); toggle(r.n); } }} />
    {r.n.icon && <CadIcon name={r.n.icon} size={16} />}<span className="tl">{r.n.label}{r.n.code && <> <bdi dir="ltr">{r.n.code}</bdi></>}</span>
    {r.n.tone && r.n.tone !== 'none' && <span className={`stag ${r.n.tone}`} title={r.n.toneName}><CadIcon name={TONE[r.n.tone]} size={14} /><span className="vh">{r.n.toneName}</span></span>}{r.n.count !== undefined && <em>{r.n.count}</em>}
  </li>)}</ul>;
}

/** ידית רוחב. גרירה או חצים; לחיצה כפולה חוזרת לרוחב הבסיס */
export function Resizer({ label, value, min, max, onChange, onReset }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; onReset: () => void }) {
  const from = useRef<{ x: number; w: number } | null>(null);
  return <div className="resizer" role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} tabIndex={0} title={`${label}. לחיצה כפולה מחזירה לרוחב הבסיס`}
    onPointerDown={(e) => { from.current = { x: e.clientX, w: value }; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (from.current) onChange(from.current.w + e.clientX - from.current.x); }} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }} onDoubleClick={onReset}
    onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0; if (d) { e.preventDefault(); onChange(value + d); } else if (e.key === 'Home') { e.preventDefault(); onReset(); } }} />;
}
