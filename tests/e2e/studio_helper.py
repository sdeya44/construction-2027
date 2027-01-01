"""Shared route into the connection studio and the direct joint editor of the current shell."""
from playwright.sync_api import expect
def btn(q,n):return q.get_by_role('button',name=n,exact=True)
def open_joint(page,match):
    btn(page,'מחברים').click()
    page.locator('.panel .list button').filter(has_text=match).first.click()
def open_studio(page,match=None):
    """Joint card -> 'מחולל מחברים'. Without match, uses the joint already open in the panel."""
    if match:open_joint(page,match)
    page.locator('.panel .cs-entry button').filter(has_text='מחולל מחברים').click()
    d=page.get_by_role('dialog',name='מחולל מחברים');expect(d).to_be_visible(timeout=30000)
    return d
def open_direct(page):
    """Direct editing of the live joint, folded under the joint card."""
    page.locator('.panel .cs-compat > summary').click()
    w=page.locator('.recipe-workbench');expect(w).to_be_visible();return w
def workbench_tab(page,name):
    page.get_by_role('group',name='מחולל פרמטרי').get_by_role('button',name=name).click()
def open_lab(d,tool,region):
    """Learning tool on the draft, inside the studio. Returns the tool's own region."""
    btn(d,'התאמה חכמה').click();btn(d,tool).click()
    r=d.get_by_role('region',name=region);expect(r).to_be_visible();return r
def open_study(d):
    btn(d,'התאמה חכמה').click();btn(d,'חפש והשווה מחברים').click()
def load_source(d,key):
    """Catalog entry by its stable key -> draft."""
    btn(d,'ספריית מחברים').click()
    card=d.locator(f'[data-catalog-key="{key}"]')
    while not card.count():d.get_by_role('button',name='הצג עוד').click()
    card.click();btn(d.get_by_role('region',name='פרט נבחר'),'טען לטיוטה').click()
def check_and_apply(d,n=1):
    """The studio's own gate: full check of the draft, then one atomic application."""
    btn(d,'בדוק טיוטה').click()
    expect(d.locator('.arc-content')).to_contain_text('1 מתוך 1 עברו',timeout=90000)
    btn(d,f'החל על {n} צמתים').click();expect(d).not_to_be_visible(timeout=60000)
def four_views(d):
    """Constraint surface: the drawing surface holds dimensions, this one holds geometric relations."""
    btn(d,'שרטוט ורכיבים').click();btn(d,'4 מבטים').click();expect(d.locator('.gw-grid')).to_be_visible(timeout=30000)
def advanced_drawing(d):
    """Dimension list and linked-dimension form beside the same drawing."""
    btn(d,'שרטוט וקשרים').click();btn(d,'עריכה מתקדמת').click();expect(d.locator('.vs-svg')).to_be_visible(timeout=30000)
def write_formula(box,title,text):
    """A field that holds a formula is shown in words; its raw text is one step deeper."""
    btn(box,'בנה קשר '+title).click();more=box.locator('.eng-toggle')
    if more.get_attribute('aria-expanded')!='true':more.click()
    btn(box,'נוסחה מתקדמת').click()
    box.get_by_role('textbox',name=title,exact=True).fill(text);btn(box,'החל ביטוי').click()
