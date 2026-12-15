"""Run python3 dev-tools/test-rc6-ui.py web|embed [dist/spa] with Playwright Chromium."""
import argparse
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=["web", "embed"])
parser.add_argument("root", type=Path, nargs="?", default=Path("dist/spa"))
args = parser.parse_args()
root = args.root.resolve()
prefix = "/gui/" if args.mode == "embed" else "/"
index = root / "index.html"
assert '"' + prefix + 'assets/' in index.read_text(), "Unexpected SPA asset base"


def respond(route):
    request = route.request
    path = urlparse(request.url).path
    if "/api/" in path or request.resource_type in ("fetch", "xhr"):
        if path.endswith("/share/open"):
            return route.fulfill(status=404, json={})
        if request.method != "GET" and "/share/" in path:
            return route.fulfill(status=422, json={
                "success": False, "guidance": "模拟共享失败",
                "data": {"path": "/incorrect", "running": True},
            })
        wizard = {"logged_in": True, "node_configured": True, "user_id": "101", "tenant_id": "9001"}
        fixtures = {
            "/wizard/state": wizard,
            "/experience/state": {"state": "READY", "wizard": wizard, "node": {"state": "RUNNING"}},
            "/node-status": {"node_id": "1", "state": "RUNNING", "overlay_ip": "10.0.0.1"},
            "/config/identity": {"node_id": "1", "node_name": "local"},
            "/share/config": {"path": "/tmp/example", "running": False},
            "/acceleration/status": {"config": {"exit_peer": "2", "enabled": True},
                                     "runtime": {"active": True}},
        }
        data = next((v for k, v in fixtures.items() if path.endswith(k)), {})
        ok = request.method == "GET"
        return route.fulfill(status=200 if ok else 500, json={"success": ok, "data": data})
    if request.resource_type == "document":
        return route.fulfill(path=index, content_type="text/html")
    asset = (root / path.removeprefix(prefix)).resolve()
    if root in asset.parents and asset.is_file():
        return route.fulfill(path=asset)
    return route.abort()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    context = browser.new_context(service_workers="block")
    context.route("**/*", respond)
    page = context.new_page()
    page.set_default_timeout(5000)
    page.goto("http://127.0.0.1:8096" + prefix + "lite")
    trigger = page.locator(".ex-exit-trigger")
    trigger.click()
    dialog = page.get_by_role("dialog", name="选择出口节点")
    cards = dialog.get_by_role("radio")
    expect(cards).to_have_count(2)
    expect(cards.nth(1)).to_have_attribute("aria-checked", "true")
    cards.first.focus()
    page.keyboard.press("Space")
    expect(dialog).to_be_hidden()
    expect(trigger).to_contain_text("本机直连")
    page.get_by_text("应用出口与分流", exact=True).click()
    trigger.click()
    expect(cards.nth(1)).to_have_attribute("aria-checked", "true")
    dialog.locator(".ex-modal-close").click()
    page.get_by_text("开启共享", exact=True).click()
    expect(page.get_by_text("模拟共享失败", exact=True)).to_have_count(1)
    expect(page.get_by_text("/tmp/example", exact=True)).to_be_visible()
    page.get_by_text("更换共享目录", exact=True).click()
    page.get_by_placeholder("~/MyNet 共享").fill("/tmp/edit")
    page.get_by_text("确定", exact=True).click()
    page.get_by_text("取消", exact=True).click()
    expect(page.get_by_text("/tmp/example", exact=True)).to_be_visible()
    page.get_by_text("打开目录", exact=True).click()
    expect(page.get_by_text("复制路径", exact=True)).to_be_visible()
    browser.close()
    print("PASS", args.mode)
