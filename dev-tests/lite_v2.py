"""Run with Python Playwright after quasar dev -H 127.0.0.1 -p 18768.
All API responses are synthetic. Never use a real account or daemon.
"""
from collections import Counter
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

BASE = 'http://127.0.0.1:18768'
wizard = dict(logged_in=True, node_configured=True, user_email='test@example.com',
              user_id='156', tenant_id='152', node_id='123456')
node = dict(node_id='123456', state='RUNNING', driver='gnb', overlay_ip='10.12.13.1',
            peers=[dict(node_id='999999', overlay='10.12.13.99', routed=True)],
            routes_ok=True, configured=True, process_up=True, tun_up=True)
config = dict(enabled=True, global_mode=True, dns_enabled=False, custom_dns=['192.0.2.1'],
              dns_sources=['custom'], exit_peer='456789', custom_domains=['github.com', 'example.org'])
session = dict(session_id='demo', source_node_name='Example', protocol='rdp', port=3389, expires_in=60)
incoming = dict(active=[session], pending=[])
data = {
    '/wizard/state': wizard, '/experience/state': dict(state='READY', node=node, wizard=wizard),
    '/node-status': node, '/config/identity': dict(node_id='123456', node_name='Home', driver='gnb'),
    '/experience/capabilities': dict(form='pc', platform='darwin', features={}),
    '/acceleration/status': dict(config=config, runtime={}), '/acceleration': config,
    '/share/config': dict(path='/mock', running=False), '/peer-sessions/remote/incoming': incoming,
    '/social/friends/all/nodes': {'friends_nodes': [dict(friend_alias='Alice', nodes=[
        dict(id=999999, name='Studio', status='enabled'), dict(id=123456, name='Collision'),
        dict(id=888888, name='Phone', vpn_ip='10.12.13.88', status='online')])]},
    '/nodes': {'nodes': [
        dict(node_id='123456', node_name='Home', online=True),
        dict(node_id='456789', node_name='Spare', online=False),
        dict(node_id='123457', node_name='Active', online=True),
        dict(node_id='123458', node_name='Offline', machine_id='old', online=False),
    ]},
    '/nodes/quick-create': {'node': dict(node_id=777777, node_name='Example', node_ip='10.12.13.3')},
    '/nodes/777777/claim-token': dict(node_id=777777, claim_token='a' * 64, expires_in=600),
}
calls = Counter()
writes = []


def mock(route):
    req = route.request
    url = urlparse(req.url)
    if req.url.startswith(BASE + '/') and req.resource_type not in ('xhr', 'fetch'):
        return route.continue_()
    path = url.path.split('/api/v1')[-1]
    calls[path] += 1
    if req.method == 'PUT':
        writes.append((path, req.post_data_json))
    body = data.get(path, {})
    if path.endswith('/claim-token') and calls[path] == 1:
        body = {}
    route.fulfill(json={'success': True, 'data': body, 'code': 200},
                  headers={'Access-Control-Allow-Origin': '*'})


def check(page):
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.route('**/*', mock)
    page.goto(BASE + '/lite', wait_until='domcontentloaded')
    nav = page.locator('.ex-nav-item')
    dialog = page.locator('.ex-dialog')
    text = lambda label: page.get_by_text(label, exact=True)
    expect(nav).to_have_count(4)
    expect(text('Alice · Studio')).to_be_visible()
    expect(text('Alice · Phone')).to_be_visible()
    expect(text('其他设备（仅查看）')).to_have_count(0)
    expect(text('Alice · Collision')).to_have_count(0)
    for width in (1450, 1200, 970, 750, 390):
        page.set_viewport_size(dict(width=width, height=800))
        expect(text('强制断开')).to_be_visible()
        expect(page.locator('[aria-label="MyNet 助手"]:visible')).to_have_count(1)
        if width < 720:
            page.locator('.ex-m-switch').click()
            expect(dialog).to_be_visible()
            page.keyboard.press('Escape')
        else:
            expect(page.locator('[aria-label="添加配置"]').first).to_be_visible()
            nav.filter(has_text='Spare').click()
            page.locator('[aria-label="删除配置"]').click()
            expect(dialog).to_be_visible()
            page.keyboard.press('Escape')
        print('width', width, 'OK')

    page.set_viewport_size(dict(width=1450, height=800))
    nav.filter(has_text='Active').click()
    text('更换设备').click()
    expect(dialog).to_contain_text('最近 3 分钟')
    expect(text('换到这台电脑')).to_have_count(0)
    page.keyboard.press('Escape')
    nav.filter(has_text='Offline').click()
    text('更换设备').click()
    text('换到这台电脑').click()
    expect(dialog).to_contain_text('把本机切换到')
    page.keyboard.press('Escape')
    assert calls['/wizard/bind-machine'] == 0

    page.locator('.ex-play').last.click()
    text('应用').click()
    expect(dialog).to_have_count(0)
    assert not writes
    page.locator('.ex-play').last.click()
    page.locator('#exAccelDomainsInput').fill('github.com\nexample.net')
    text('应用').click()
    expect(dialog).to_have_count(0)
    assert writes == [('/acceleration', dict(config, custom_domains=['github.com', 'example.net']))]

    page.evaluate("window.__TAURI__ = {}; Object.defineProperty(navigator, 'userAgent', {value:'Macintosh'})")
    page.locator('button[aria-label="添加配置"]').click()
    text('创建并继续').dblclick()
    text('重新签发认领令牌').click()
    page.set_viewport_size(dict(width=1160, height=755))
    dialog.get_by_text('macOS', exact=True).click()
    expect(dialog.locator('.ex-ol li').first).to_be_in_viewport(ratio=1)
    expect(text('本机已完成')).to_be_visible()
    dialog.get_by_text('Windows', exact=True).click()
    expect(text('本机已完成')).to_have_count(0)
    expect(dialog.locator('pre')).to_be_hidden()
    text('查看指令').click()
    expect(dialog.locator('pre')).to_contain_text('mynet node claim --token')
    assert calls['/nodes/quick-create'] == 1 and calls['/nodes/777777/claim-token'] == 2
    for platform in ('Windows', 'macOS', 'Linux', 'OpenWrt', '安卓', 'iPhone'):
        dialog.get_by_text(platform, exact=True).click()
        if platform in ('安卓', 'iPhone'):
            expect(dialog.locator('.ex-qr-img img')).to_be_visible()
        else:
            expect(dialog.locator('pre')).to_contain_text('--node 777777')
    page.keyboard.press('Escape')
    incoming.update(active=[], pending=[session])
    page.reload(wait_until='domcontentloaded')
    for width in (390, 750, 970, 1200, 1450):
        page.set_viewport_size(dict(width=width, height=800))
        expect(text('拒绝')).to_be_visible()
        expect(text('同意本次访问')).to_be_visible()
    assert not errors, errors
    print('Lite V2 regression OK')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        check(browser.new_page(viewport=dict(width=1450, height=800)))
        browser.close()
