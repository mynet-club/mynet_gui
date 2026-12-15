"""Run python3 dev-tools/test-onboarding-ui.py web|embed [dist/spa] with Playwright Chromium.

Covers unified local login (A01-A05), Extreme onboarding state (B01-B06),
single connect + real online verification + stay in Lite (C01-C06),
and existing-node deployment + 180s online guard + 409 race (N01-N12).
"""
import argparse
import json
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


def serve_static(route, path):
    if route.request.resource_type == "document":
        return route.fulfill(path=index, content_type="text/html")
    asset = (root / path.removeprefix(prefix)).resolve()
    if root in asset.parents and asset.is_file():
        return route.fulfill(path=asset)
    return route.abort()


def run_returning_user_and_409_flow(playwright):
    state = {
        "logged_in": False,
        "deployed": False,
        "online": False,
        "bind_attempts": 0,
        "wizard_login_calls": 0,
        "cloud_login_calls": 0,
        "active_calls": 0,
        "key_import_calls": 0,
        "connect_calls": 0,
        "command_calls": 0,
        "node_status_polls_after_connect": 0,
    }

    def respond(route):
        req = route.request
        path = urlparse(req.url).path
        if "/api/" in path or req.resource_type in ("fetch", "xhr"):
            if path.endswith("/peer-sessions/remote/incoming"):
                return route.fulfill(status=200, json={"success": True, "data": {"active": [], "pending": []}})
            if path.endswith("/auth/login"):
                state["cloud_login_calls"] += 1
                return route.fulfill(status=500, json={"success": False, "message": "must not double login"})
            if path.endswith("/wizard/login") and req.method == "POST":
                state["wizard_login_calls"] += 1
                state["logged_in"] = True
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {
                        "logged_in": True,
                        "user_id": "101",
                        "user_name": "Demo User",
                        "user_email": "demo@example.invalid",
                        "tenant_id": "9001",
                    },
                })
            if path.endswith("/wizard/state"):
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {
                        "logged_in": state["logged_in"],
                        "node_configured": state["deployed"],
                        "user_email": "demo@example.invalid" if state["logged_in"] else "",
                        "user_id": "101" if state["logged_in"] else "",
                        "tenant_id": "9001" if state["logged_in"] else "",
                    },
                })
            if path.endswith("/experience/state"):
                exp_state = "READY" if state["online"] else ("NEEDS_CONFIGURATION" if state["logged_in"] else "NEEDS_LOGIN")
                node_state = "RUNNING" if state["online"] else "UNCONFIGURED"
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {
                        "state": exp_state,
                        "primary_action": "" if state["online"] else ("configure" if state["logged_in"] else "login"),
                        "wizard": {
                            "logged_in": state["logged_in"],
                            "node_configured": state["deployed"],
                            "user_email": "demo@example.invalid" if state["logged_in"] else "",
                            "user_id": "101" if state["logged_in"] else "",
                            "tenant_id": "9001" if state["logged_in"] else "",
                        },
                        "node": {"state": node_state},
                    },
                })
            if path.endswith("/node-status"):
                if state["connect_calls"] > 0:
                    state["node_status_polls_after_connect"] += 1
                    if state["node_status_polls_after_connect"] == 1:
                        return route.fulfill(status=200, json={"success": True, "data": {"node_id": "2001", "state": "RUNNING"}})
                    if state["node_status_polls_after_connect"] >= 2:
                        state["online"] = True
                if state["online"]:
                    return route.fulfill(status=200, json={
                        "success": True,
                        "data": {"node_id": "2002", "state": "RUNNING", "overlay_ip": "10.182.0.22"},
                    })
                return route.fulfill(status=200, json={"success": True, "data": {"state": "UNCONFIGURED"}})
            if path.endswith("/config/identity"):
                if state["online"]:
                    return route.fulfill(status=200, json={"success": True, "data": {"node_id": "2002", "node_name": "Offline Mac", "tenant_id": "9001"}})
                return route.fulfill(status=200, json={"success": True, "data": {}})
            if path.endswith("/wizard/resolve-machine") and req.method == "POST":
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {
                        "matched": False,
                        "tenant_id": "9001",
                        "machine_id": "v1:0123456789abcdef0123456789abcdef",
                        "hostname": "demo-host",
                        "candidates": {
                            "unbound_precreated": [
                                {
                                    "node_id": "2002",
                                    "node_name": "Offline Mac",
                                    "node_ip": "10.182.0.22",
                                    "node_status": 2,
                                    "online": True,
                                    "checked_at": "2026-12-14T10:00:00Z",
                                    "last_seen": "2026-12-14T09:56:59Z",  # 181s ago -> offline
                                    "machine_bound": False,
                                    "os_name": "macOS",
                                }
                            ],
                            "bound_devices": [
                                {
                                    "node_id": "2001",
                                    "node_name": "Active Office PC",
                                    "node_ip": "10.182.0.21",
                                    "node_status": 2,
                                    "online": True,
                                    "checked_at": "2026-12-14T10:00:00Z",
                                    "last_seen": "2026-12-14T09:57:00Z",  # exactly 180s -> online
                                    "machine_bound": True,
                                    "os_name": "Linux",
                                }
                            ],
                        },
                    },
                })
            if path.endswith("/wizard/bind-machine") and req.method == "POST":
                state["bind_attempts"] += 1
                # First attempt simulates 409 race (N09); second succeeds
                if state["bind_attempts"] == 1:
                    return route.fulfill(status=409, json={
                        "success": False,
                        "error_code": "NODE_ONLINE_DEPLOYMENT_BLOCKED",
                        "message": "该节点最近 3 分钟内仍在线，不可部署",
                    })
                state["deployed"] = True
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {"tenant_id": "9001", "node": {"node_id": "2002", "machine_id": "v1:0123456789abcdef0123456789abcdef"}},
                })
            if path.endswith("/config/active") and req.method == "POST":
                state["active_calls"] += 1
                return route.fulfill(status=200, json={"success": True, "data": {"ok": True}})
            if path.endswith("/config/keys") and req.method == "POST":
                body = req.post_data_json or {}
                assert body.get("private_hex") == "0123456789abcdef" * 8, f"Unexpected key payload: {body}"
                assert state["connect_calls"] == 0, "Key import must run before /config/connect"
                state["key_import_calls"] += 1
                return route.fulfill(status=200, json={"success": True, "data": {"has_private": True}})
            if path.endswith("/config/connect") and req.method == "POST":
                state["connect_calls"] += 1
                return route.fulfill(status=200, json={
                    "success": True,
                    "stage": "started",
                    "message": "连接已启动，正在检查实际状态",
                    "steps": [
                        {"id": "keys", "name": "准备本机身份", "state": "done"},
                        {"id": "sync", "name": "同步公钥与启用设备", "state": "done"},
                        {"id": "pull", "name": "加载网络配置", "state": "done"},
                        {"id": "apply", "name": "生成运行配置", "state": "done"},
                        {"id": "start", "name": "启动网络连接", "state": "done"},
                        {"id": "routes", "name": "应用系统路由", "state": "done"},
                    ],
                })
            if path.endswith("/command") and req.method == "POST":
                state["command_calls"] += 1
                return route.fulfill(status=500, json={"success": False, "message": "must not call duplicate service start"})
            if path.endswith("/nodes") and req.method == "GET":
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": [
                        {"node_id": "2001", "node_name": "Active Office PC", "virtual_ip": "10.182.0.21", "node_status": 2, "os_type": "linux"},
                        {"node_id": "2002", "node_name": "Offline Mac", "virtual_ip": "10.182.0.22", "node_status": 2 if state["online"] else 1, "os_type": "darwin"},
                    ],
                })
            if path.endswith("/system/zone-context"):
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {"resolved": True, "tenant_id": "9001", "name": "Demo Zone", "gateway_host": "gw.mynet.club", "is_default_gateway": True},
                })
            if path.endswith("/tenants"):
                return route.fulfill(status=200, json={"success": True, "data": [{"tenant_id": 9001, "name": "Demo Zone"}]})
            return route.fulfill(status=200, json={"success": True, "data": {}})
        return serve_static(route, path)

    browser = playwright.chromium.launch(headless=True)
    context = browser.new_context(service_workers="block")
    context.route("**/*", respond)
    page = context.new_page()
    page.set_default_timeout(8000)

    page.goto("http://127.0.0.1:8096" + prefix + "lite")
    # Unauthenticated local launch redirects directly to dedicated /auth/login?redirect=/lite
    page.wait_for_url("**/auth/login?redirect=/lite", timeout=8000)
    page.locator('input[type="email"]').fill("demo@example.invalid")
    page.locator('input[type="password"]').fill("not-a-real-password")
    page.locator('button[type="submit"]').click()

    # Returns to /lite and opens existing node picker with 180s online guard
    page.wait_for_url("**" + prefix + "lite", timeout=8000)
    expect(page.get_by_text("选择本机要使用的节点，或创建新节点")).to_be_visible()
    expect(page.get_by_text("当前在线 · 不可部署")).to_be_visible()
    expect(page.get_by_text("部署到本机")).to_be_visible()

    # Verify zero tokens leaked into localStorage & single login call
    ls_tokens = page.evaluate("() => ({a: localStorage.getItem('auth_token'), r: localStorage.getItem('refresh_token')})")
    assert ls_tokens["a"] is None and ls_tokens["r"] is None, f"Tokens leaked to localStorage: {ls_tokens}"
    assert state["wizard_login_calls"] == 1, f"Expected 1 wizard/login call, got {state['wizard_login_calls']}"
    assert state["cloud_login_calls"] == 0, f"Expected 0 direct /auth/login calls, got {state['cloud_login_calls']}"

    # Attempt 1: 409 NODE_ONLINE_DEPLOYMENT_BLOCKED must block activation/connect
    page.get_by_role("button", name="部署到本机").click()
    expect(page.get_by_text("确认将「Offline Mac」部署到本机？")).to_be_visible()
    page.get_by_role("button", name="确认部署并接入").click()
    expect(page.get_by_text("节点最近 3 分钟内仍在线，已停止部署").first).to_be_visible()
    assert state["active_calls"] == 0, "409 must not call /config/active"
    assert state["connect_calls"] == 0, "409 must not call /config/connect"

    # Attempt 2: import existing private key, succeeds, connects once, polls until RUNNING, stays on /lite
    page.get_by_role("button", name="部署到本机").click()
    page.get_by_text("我有该节点的旧私钥，导入恢复").click()
    page.get_by_placeholder("粘贴备份的十六进制私钥").fill("0123456789abcdef" * 8)
    page.get_by_role("button", name="确认部署并接入").click()
    expect(page.get_by_text("共享文件夹")).to_be_visible(timeout=10000)
    assert state["node_status_polls_after_connect"] >= 2, "A different RUNNING node cannot complete deployment"
    page.wait_for_event("request", predicate=lambda req: urlparse(req.url).path.endswith("/peer-sessions/remote/incoming"), timeout=8000)
    assert state["active_calls"] == 1
    assert state["key_import_calls"] == 1
    assert state["connect_calls"] == 1
    assert state["command_calls"] == 0, "Must not run duplicate service start gnb"
    assert page.url.endswith(prefix + "lite"), f"Expected to stay on {prefix}lite, got {page.url}"
    browser.close()


def run_lookup_flow(playwright, interrupt_creation=False):
    creates = []
    connections = []
    def respond(route):
        req = route.request
        path = urlparse(req.url).path
        if "/api/" in path or req.resource_type in ("fetch", "xhr"):
            if path.endswith("/wizard/state"):
                return route.fulfill(status=200, json={"success": True, "data": {"logged_in": True, "user_email": "demo@example.invalid", "tenant_id": "9001"}})
            if path.endswith("/experience/state"):
                return route.fulfill(status=200, json={
                    "success": True,
                    "data": {
                        "state": "NEEDS_CONFIGURATION",
                        "primary_action": "configure",
                        "wizard": {"logged_in": True, "node_configured": False, "user_email": "demo@example.invalid"},
                        "node": {"state": "UNCONFIGURED"},
                    },
                })
            if interrupt_creation:
                node = {"node_id": "3003", "node_name": "Recovered Mac", "online": False}
                if path.endswith("/wizard/resolve-machine"):
                    return route.fulfill(json={"success": True, "data": {
                        "matched": bool(creates), "tenant_id": "9001", "hostname": node["node_name"],
                        "node": node if creates else None,
                        "candidates": {"unbound_precreated": [], "bound_devices": []},
                    }})
                if path.endswith("/wizard/auto-create"):
                    creates.append(req.post_data_json)
                    return route.fulfill(json={"success": True, "data": {"created": True, "node": node, "tenant_id": "9001"}})
                if path.endswith("/config/active"):
                    return route.abort("connectionfailed")
                if path.endswith("/config/connect"):
                    connections.append(path)
            if path.endswith("/wizard/resolve-machine") or path.endswith("/config/cloud"):
                return route.fulfill(status=500, json={"success": False, "message": "upstream unavailable"})
            return route.fulfill(status=200, json={"success": True, "data": {}})
        return serve_static(route, path)

    browser = playwright.chromium.launch(headless=True)
    context = browser.new_context(service_workers="block")
    context.route("**/*", respond)
    page = context.new_page()
    page.set_default_timeout(8000)
    page.goto("http://127.0.0.1:8096" + prefix + "lite")
    if interrupt_creation:
        with page.expect_event("requestfailed", predicate=lambda req: req.url.endswith("/config/active")):
            page.get_by_role("button", name="一键创建并接入").click()
        page.reload()
        page.get_by_role("button", name="部署到本机").click()
        expect(page.get_by_text("确认将「Recovered Mac」部署到本机？")).to_be_visible()
        assert len(creates) == 1 and not connections
    else:
        expect(page.get_by_text("暂时无法确认已有节点")).to_be_visible()
    expect(page.get_by_text("一键创建并接入")).to_have_count(0)
    browser.close()


with sync_playwright() as playwright:
    run_returning_user_and_409_flow(playwright)
    run_lookup_flow(playwright)
    run_lookup_flow(playwright, interrupt_creation=True)
    print("PASS onboarding", args.mode)
