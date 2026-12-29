"""Shared driver for a profile selection, replacing historical native select controls."""
def choose_profile(container,label,name):
    container.get_by_role('button',name=label,exact=True).click()
    # ProfileControl is portalled to the top-level modal or body.
    pop=container.page.locator('.pp-floating')
    pop.get_by_label('חיפוש פרופיל',exact=True).fill(name)
    pop.locator('.pp-l').get_by_role('option').filter(has_text=name).first.click()
