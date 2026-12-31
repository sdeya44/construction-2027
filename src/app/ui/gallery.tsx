import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-400.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-600.css';
import '@fontsource/ibm-plex-sans-hebrew/hebrew-700.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-400.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-600.css';
import '@fontsource/ibm-plex-sans-hebrew/latin-700.css';
import './tokens.css';
import '../app.css';
import '../shell/shell.css';
import './gallery.css';
import { Btn, CadIcon, Check, EmptyState, GLYPHS, IconBtn, Modal, Num, ProfilePick, Resizer, Section, Seg, Select, StatusTag, Text, Tree } from '.';

/* דף פיתוח בלבד: כל רכיב במצביו. אינו נכנס לבנייה של התוכנה. הפעלה: npm run gallery */
const Card = ({ name, children, wide }: { name: string; children: ReactNode; wide?: boolean }) => <section className={`g-card ${wide ? 'wide' : ''}`}><h2>{name}</h2><div>{children}</div></section>;
const COLORS: [string, string][] = [['--accent', 'פעולה'], ['--sel', 'בחירה'], ['--warn', 'לבדיקה'], ['--bad', 'חסימה'], ['--ok', 'תקין'], ['--ink', 'טקסט'], ['--mut', 'טקסט משני'], ['--shell', 'רקע המעטפת'], ['--panel', 'משטח']];

function Gallery() {
  const [n, setN] = useState<number | undefined>(6000), [prof, setProf] = useState('IPE300'), [seg, setSeg] = useState('a'), [on, setOn] = useState(true), [sel, setSel] = useState('x'), [txt, setTxt] = useState('סככה 10 × 15'), [dlg, setDlg] = useState(false), [w, setW] = useState(300), [cur, setCur] = useState('b1'), [dark, setDark] = useState(false);
  const theme = () => { setDark(!dark); document.documentElement.dataset.theme = dark ? 'light' : 'dark'; };
  return <div className="app g-page"><header className="g-head"><h1>ספריית הרכיבים</h1><Btn onClick={theme}>{dark ? 'ערכה בהירה' : 'ערכה כהה'}</Btn></header><div className="g-grid">
    <Card name="צבעים" wide><div className="g-colors">{COLORS.map(([v, l]) => <div key={v}><i style={{ background: `var(${v})` }} /><b>{l}</b><code dir="ltr">{v}</code></div>)}</div></Card>
    <Card name="כפתורים"><div className="chips"><Btn kind="main">פעולה ראשית</Btn><Btn>פעולה</Btn><Btn on>נבחר</Btn><Btn kind="ghost">משני</Btn><Btn kind="danger">מחיקה</Btn><Btn disabled>לא זמין</Btn></div><div className="chips"><IconBtn icon="save" name="שמירה" keys="Ctrl+S" onClick={() => {}} /><IconBtn icon="focus" name="מצב ממוקד" pressed onClick={() => {}} /><IconBtn icon="undo" name="ביטול" disabled onClick={() => {}} /></div></Card>
    <Card name="מצבים: סמל וטקסט"><div className="col"><StatusTag tone="ok">עומד במה שנבדק</StatusTag><StatusTag tone="review">טרום-תכן – לאשר מול מהנדס</StatusTag><StatusTag tone="block">חוסם ייצור</StatusTag><StatusTag tone="info">נבחרו 3 אלמנטים</StatusTag><StatusTag tone="none">טרם נבדק</StatusTag></div></Card>
    <Card name="שדות"><Num label="מפתח" value={n} onChange={setN} unit="מ׳" scale={1000} step={0.5} min={1000} /><Num label="אורך (לא הוזן)" value={undefined} optional onChange={() => {}} /><ProfilePick label="פרופיל" value={prof} onChange={setProf} /><Select label="תפקיד" value={sel} options={[{ v: 'x', label: 'עמוד' }, { v: 'y', label: 'קורה' }]} onChange={setSel} /><Text label="שם" value={txt} onChange={setTxt} /><Check label="לחבר אוטומטית" hint="לפי סוג המפגש" value={on} onChange={setOn} /><Seg label="לשוניות" value={seg} onChange={setSeg} options={[{ v: 'a', label: 'פרט' }, { v: 'b', label: 'חוזק' }, { v: 'c', label: 'החלה' }]} /></Card>
    <Card name="עץ"><Tree label="עץ לדוגמה" nodes={[{ id: 'a', label: 'מבנים', icon: 'model', count: 1, open: true, children: [{ id: 'a1', label: 'סככה 10 × 15 מ׳', current: cur === 'a1', onSelect: () => setCur('a1') }] }, { id: 'b', label: 'מחברים', icon: 'bolts', count: 12, open: true, children: [{ id: 'b1', label: 'פלטת גוף', code: 'IPE300 / HEA240', count: 8, tone: 'ok', toneName: 'עומד', current: cur === 'b1', onSelect: () => setCur('b1') }, { id: 'b2', label: 'פלטת בסיס', code: 'HEA240', count: 4, tone: 'block', toneName: 'עם בעיה', current: cur === 'b2', onSelect: () => setCur('b2') }] }]} /></Card>
    <Card name="מצב ריק"><EmptyState icon="drawing" title="אין עדיין שרטוטים" action={<Btn kind="main">הוספת מבנה</Btn>}>השרטוטים נוצרים מהמודל.</EmptyState></Card>
    <Card name="קטע מתקפל, חלון וידית רוחב"><Section title="עומסים"><p className="note">תוכן הקטע</p></Section><Btn onClick={() => setDlg(true)}>פתיחת חלון</Btn><div className="g-resize" style={{ inlineSize: w / 2 }}><Resizer label="רוחב לדוגמה" value={w} min={300} max={480} onChange={(x) => setW(Math.min(480, Math.max(300, x)))} onReset={() => setW(300)} />{w}</div></Card>
    <Card name="סמלים" wide><div className="g-icons">{GLYPHS.map((g) => <span key={g}><CadIcon name={g} size={22} /><code dir="ltr">{g}</code></span>)}</div></Card>
  </div>{dlg && <Modal title="חלון לדוגמה" onClose={() => setDlg(false)}><p>Esc או לחיצה מחוץ לחלון סוגרים אותו.</p></Modal>}</div>;
}
createRoot(document.getElementById('root')!).render(<Gallery />);
