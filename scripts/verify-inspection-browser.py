import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path('/home/ubuntu/nulmeting-demo')
runtime = json.loads((out / 'demo-runtime.secret.json').read_text())
base = os.environ.get('INSPECTION_DEMO_BASE_URL', 'http://127.0.0.1:3100')
route = f"/mijn/woning/{runtime['propertyId']}/inspecties/{runtime['runId']}?bevinding=V1"
results = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    for name, width, height in [('desktop',1280,900), ('mobiel',390,844)]:
        context = browser.new_context(viewport={'width':width,'height':height})
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + route, wait_until='networkidle')
        page.wait_for_url('**/login?next=**')
        page.locator('input[type=email]').fill(runtime['ownerA']['email'])
        page.locator('input[type=password]').fill(runtime['password'])
        page.get_by_role('button', name='Inloggen', exact=True).click()
        page.wait_for_url('**/inspecties/**', timeout=30000)
        page.wait_for_timeout(1500)
        if not page.get_by_role('heading', name='V1 · V1 fictief testpunt', exact=True).count():
            (out / 'browser-failure.txt').write_text(page.url + '\n' + page.locator('body').inner_text() + '\n' + json.dumps(errors))
            page.screenshot(path=str(out / 'browser-failure.png'))
        page.get_by_role('heading', name='V1 · V1 fictief testpunt', exact=True).wait_for(timeout=30000)
        assert 'bevinding=V1' in page.url
        assert page.locator('nav[aria-label=Bevindingen] button').count() == 19
        assert not page.get_by_text('INTERNAL_ONLY_QA_COMMENT_NEVER_TO_OWNER').count()
        assert page.locator('#dossier-revision').is_visible()
        page.locator('#dossier-revision').select_option('1')
        page.wait_for_timeout(400)
        assert page.get_by_text('Nulmeting · revisie 1', exact=True).is_visible()
        page.locator('nav[aria-label=Bevindingen] button').filter(has_text='G1 fictief testpunt').click()
        page.get_by_role('heading', name='G1 · G1 fictief testpunt', exact=True).wait_for()
        assert page.get_by_text('normaal · open', exact=True).is_visible()
        page.locator('#dossier-revision').select_option('2')
        page.wait_for_timeout(400)
        assert page.get_by_text('normaal · in behandeling', exact=True).is_visible()
        page.locator('nav[aria-label=Bevindingen] button').filter(has_text='V1 fictief testpunt').click()
        page.get_by_role('heading', name='V1 · V1 fictief testpunt', exact=True).wait_for()
        page.locator('article').scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        photo = page.locator('article img')
        assert photo.count() == 1 and photo.evaluate('(e)=>e.complete && e.naturalWidth>0')
        assert page.locator('article video').count() == 1
        overflow = page.evaluate('document.documentElement.scrollWidth > window.innerWidth')
        assert not overflow, f'{name}: horizontal overflow'
        page.screenshot(path=str(out / f'dossier-{name}.png'))
        page.locator('article').screenshot(path=str(out / f'v1-{name}.png'))
        assert not errors, str(errors)
        for version in [1, 2]:
            pdf = context.request.get(base + f"/api/inspection-reports/{runtime['runId']}/{version}")
            assert pdf.status == 200
            (out / f'SYN-rapport-v{version}.pdf').write_bytes(pdf.body())
        page.get_by_role('button', name='Uitloggen', exact=True).first.click()
        page.wait_for_timeout(1000)
        assert not any(c['name'] == 'mc_session' for c in context.cookies())
        page.goto(base + route, wait_until='networkidle')
        page.wait_for_url('**/login?next=**')
        page.locator('input[type=email]').fill(runtime['ownerB']['email'])
        page.locator('input[type=password]').fill(runtime['password'])
        page.get_by_role('button', name='Inloggen', exact=True).click()
        page.get_by_role('heading', name='Dossier niet beschikbaar', exact=True).wait_for(timeout=30000)
        assert not page.get_by_role('heading', name='V1 · V1 fictief testpunt').count()
        results.append({'viewport':name, 'qrLoginReturn':'PASS', '19Codes':'PASS', 'revision1And2':'PASS', 'privateMedia':'PASS', 'noOverflow':'PASS', 'ownerBBlocked':'PASS', 'pageErrors':errors})
        context.close()
    # Admin review controls and concept invitation are evaluated without mutating records.
    context = browser.new_context(viewport={'width':1280,'height':900})
    page = context.new_page(); page.goto(base + '/login', wait_until='networkidle')
    page.locator('input[type=email]').fill(runtime['admin']['email']); page.locator('input[type=password]').fill(runtime['password'])
    page.get_by_role('button', name='Inloggen', exact=True).click(); page.wait_for_url('**/admin')
    page.goto(base + f"/admin/importeer-nulmeting?propertyId={runtime['propertyId']}&runId={runtime['runId']}", wait_until='networkidle')
    page.get_by_role('heading', name='Importeer nulmeting', exact=True).wait_for()
    page.screenshot(path=str(out / 'admin-import-desktop.png'))
    results.append({'adminRoute':'PASS'})
    context.close(); browser.close()
(out / 'browser-test-result.json').write_text(json.dumps(results, indent=2))
print(json.dumps(results, indent=2))
