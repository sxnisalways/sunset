#!/usr/bin/env python3
"""Automated end-to-end verification (Playwright + system Chrome) for Bangsaen Coastal Observatory.
Usage:
  python3 tools/verify.py                 # serve repo locally and run all checks
  python3 tools/verify.py --url URL       # run all checks against deployed URL
"""
import argparse, functools, http.server, json, os, re, socketserver, sys, threading, time, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME_BIN = "/usr/bin/google-chrome"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_local_server():
    handler = functools.partial(QuietHandler, directory=ROOT)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    httpd.allow_reuse_address = True
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, f"http://127.0.0.1:{port}/"


def http_status(url):
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=10) as resp:
        return resp.status, resp.read()


def check_no_overflow(page, max_w, label):
    sw = page.evaluate("document.documentElement.scrollWidth")
    iw = page.evaluate("window.innerWidth")
    assert sw <= max_w and sw <= iw, f"[{label}] Horizontal overflow: scrollWidth={sw}, innerWidth={iw}, max={max_w}"


def make_mock_payloads():
    tz = timezone(timedelta(hours=7))
    now_bkk = datetime.now(tz).replace(minute=0, second=0, microsecond=0)
    hours = [(now_bkk + timedelta(hours=k)).strftime("%Y-%m-%dT%H:00") for k in range(168)]
    days = [(now_bkk.date() + timedelta(days=d)).isoformat() for d in range(7)]
    wx = {
        "latitude": 13.28,
        "longitude": 100.92,
        "hourly": {
            "time": hours,
            "temperature_2m": [32.0] * len(hours),
            "weather_code": [80] * len(hours),
            "wind_speed_10m": [14.0] * len(hours),
            "wind_direction_10m": [190] * len(hours),
            "cloud_cover": [65] * len(hours),
            "cloud_cover_low": [25] * len(hours),
            "cloud_cover_mid": [45] * len(hours),
            "cloud_cover_high": [55] * len(hours),
            "precipitation_probability": [75] * len(hours),
            "apparent_temperature": [38.0] * len(hours),
            "relative_humidity_2m": [72] * len(hours),
            "uv_index": [8.5] * len(hours),
        },
        "daily": {
            "time": days,
            "weather_code": [80, 61, 2, 1, 0, 3, 95],
            "temperature_2m_max": [34.0, 33.5, 34.2, 35.0, 35.4, 33.0, 31.8],
            "temperature_2m_min": [26.0, 25.8, 26.1, 26.4, 26.0, 25.5, 25.0],
            "precipitation_probability_max": [80, 60, 20, 15, 10, 40, 90],
            "uv_index_max": [8.5, 7.2, 7.8, 8.1, 8.4, 6.5, 5.0],
        },
    }
    aq = {
        "latitude": 13.28,
        "longitude": 100.92,
        "hourly": {
            "time": hours[:48],
            "pm2_5": [42.0] * 48,
            "pm10": [68.0] * 48,
        },
    }
    return wx, aq


def run_suite(base_url):
    results = []

    def record(name, fn):
        t0 = time.time()
        fn()
        dt = time.time() - t0
        print(f"PASS  {name} ({dt:.2f}s)")
        results.append(name)

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME_BIN, headless=True)
        try:
            # --- 1. PWA Assets & Manifest HTTP 200 ---
            def test_pwa_assets():
                m_url = urllib.parse.urljoin(base_url, "manifest.webmanifest")
                st, raw = http_status(m_url)
                assert st == 200, f"manifest status={st}"
                manifest = json.loads(raw.decode("utf-8"))
                assert manifest.get("start_url") == "./", manifest
                for ic in manifest.get("icons", []):
                    ic_url = urllib.parse.urljoin(base_url, ic["src"])
                    ist, _ = http_status(ic_url)
                    assert ist == 200, f"icon {ic_url} status={ist}"
                sw_url = urllib.parse.urljoin(base_url, "sw.js")
                sst, _ = http_status(sw_url)
                assert sst == 200, f"sw.js status={sst}"

            record("1. PWA manifest, icons, and sw.js HTTP 200", test_pwa_assets)

            # Mobile context (390x844) for tests 2..8
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="th-TH")
            page = ctx.new_page()
            page_errors = []
            console_errors = []
            allow_offline_noise = [False]
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" and not (allow_offline_noise[0] and "ERR_INTERNET_DISCONNECTED" in msg.text) else None)

            # --- 2. Mobile first-visit screen ---
            def test_first_visit():
                page.goto(base_url, wait_until="networkidle")
                assert page.evaluate("document.body.dataset.loc") == "none"
                assert page.locator("#locPrompt").is_visible()
                assert page.locator("#locBtn").is_visible()
                assert page.locator("#searchBtn").is_visible()
                check_no_overflow(page, 390, "first-visit")

            record("2. Mobile (390x844) first-visit screen + no overflow", test_first_visit)

            # --- 3. Live Place Search ("เชียงใหม่") + Live Weather & 7-Day Forecast ---
            def test_live_search_chiang_mai():
                page.click("#searchBtn")
                page.wait_for_selector("#locDlg[open]")
                page.fill("#locQ", "เชียงใหม่")
                page.wait_for_selector('#locRes .dlgpick:has-text("เชียงใหม่")', timeout=12000)
                page.click('#locRes .dlgpick:has-text("เชียงใหม่") >> nth=0')
                page.wait_for_function("document.body.dataset.loc === 'ok'")
                assert "เชียงใหม่" in page.locator("#locName").inner_text()
                # Wait for live Open-Meteo Forecast + Air Quality
                page.wait_for_function("""() => {
                    const s = document.querySelector('#summary');
                    const w = document.querySelectorAll('#weekBody .wrow');
                    return s && !s.innerText.includes('กำลังดึง') && w.length === 7;
                }""", timeout=15000)
                sum_txt = page.locator("#summary").inner_text()
                assert "°" in sum_txt and "ไม่มีข้อมูล" not in sum_txt, f"Unexpected summary: {sum_txt}"
                assert page.locator("#summary .wxicon").count() >= 1, "Missing weather icon in summary"
                assert page.locator("#weekBody .wrow").count() == 7
                assert page.locator("#weekBody .wrow .wxicon").count() >= 7
                # Verify Chiang Mai (>60km from Ko Si Chang) still renders cleanly without tide section broken
                check_no_overflow(page, 390, "chiang-mai-general")

            record("3. Live Place Search + Open-Meteo 7-day forecast + weather icons", test_live_search_chiang_mai)

            # --- 4. Pin / Unpin persistence across reload ---
            def test_pin_persistence():
                page.click("#pinBtn")
                page.wait_for_selector('#pins .pinchip:has-text("เชียงใหม่")')
                assert page.locator("#pinBtn").get_attribute("aria-pressed") == "true"
                page.reload(wait_until="networkidle")
                page.wait_for_selector('#pins .pinchip:has-text("เชียงใหม่")')
                assert "เชียงใหม่" in page.locator("#locName").inner_text()
                # Test unpin then re-pin
                page.click("#pinBtn")
                assert page.locator("#pinBtn").get_attribute("aria-pressed") == "false"
                assert page.locator('#pins .pinchip:has-text("เชียงใหม่")').count() == 0
                page.click("#pinBtn")
                page.wait_for_selector('#pins .pinchip:has-text("เชียงใหม่")')

            record("4. Pin / unpin persistence across reload", test_pin_persistence)

            # --- 5. Search Thai coastal alias ("บางแสน") + Sea mode Tide chart/table ---
            def test_bangsaen_sea_mode():
                page.click("#searchBtn")
                page.wait_for_selector("#locDlg[open]")
                page.fill("#locQ", "บางแสน")
                page.wait_for_selector('#locRes .dlgpick:has-text("บางแสน")', timeout=5000)
                page.click('#locRes .dlgpick:has-text("บางแสน") >> nth=0')
                page.wait_for_function('document.getElementById("locName").textContent.includes("บางแสน")')
                page.click("#pinBtn")
                page.wait_for_selector('#pins .pinchip:has-text("บางแสน")')
                # Switch to Sea tab
                page.click("#tabSea")
                assert page.evaluate("document.body.dataset.mode") == "sea"
                assert "เกาะสีชัง" in page.locator("#tideSub").inner_text()
                assert page.locator("#chart path.line").count() == 1
                assert page.locator("#tideTable tr").count() >= 1
                check_no_overflow(page, 390, "bangsaen-sea")

            record("5. Thai alias search ('บางแสน') + Sea mode tide chart & table", test_bangsaen_sea_mode)

            # --- 6. Run mode UI & strict HANDOFF rule check ---
            def test_run_mode():
                page.click("#tabRun")
                assert page.evaluate("document.body.dataset.mode") == "run"
                page.wait_for_function("!document.getElementById('runNow').innerText.includes('กำลังดึง')", timeout=15000)
                assert page.locator("#runNow .sum").count() == 3
                assert page.locator("#runPm .pmsvg").count() == 1
                assert page.locator("#runBody .runtbl tbody tr").count() == 4
                body_text = page.evaluate("document.body.innerText")
                assert "ช่วงเวลาวิ่งที่ดีที่สุด" not in body_text, "Forbidden phrase found!"
                check_no_overflow(page, 390, "bangsaen-run")
                # Return to general tab and ensure cache saved
                page.click("#tabGen")

            record("6. Run mode + 24h table + strict HANDOFF rule check", test_run_mode)

            # --- 7. Service Worker + Offline Reload Test ---
            def test_offline_sw():
                sw_ok = page.evaluate("""async () => {
                    if (!('serviceWorker' in navigator)) return false;
                    const reg = await navigator.serviceWorker.ready;
                    return !!(reg && reg.active);
                }""")
                assert sw_ok, "Service Worker failed to become active"
                # Wait briefly so SW finishes caching shell/API if needed
                page.wait_for_timeout(400)
                allow_offline_noise[0] = True
                ctx.set_offline(True)
                page.reload(wait_until="domcontentloaded")
                page.wait_for_function("document.body.dataset.loc === 'ok'", timeout=10000)
                alert_txt = page.locator("#alert").inner_text()
                assert "โหมดออฟไลน์" in alert_txt, f"Missing offline notice in #alert: {alert_txt}"
                assert page.locator("#weekBody .wrow").count() == 7, "7-day forecast missing offline"
                assert "°" in page.locator("#summary").inner_text(), "Cached temperature missing offline"
                ctx.set_offline(False)
                allow_offline_noise[0] = False

            record("7. Service Worker active + Offline reload with cached forecast", test_offline_sw)

            assert not page_errors, f"Page errors on mobile context: {page_errors}"
            assert not console_errors, f"Console errors on mobile context: {console_errors}"
            ctx.close()

            # --- 8. Deterministic Alerts & Run Table Highlights (Mocked High Rain/PM/Heat/UV) ---
            def test_mocked_alerts():
                wx_mock, aq_mock = make_mock_payloads()
                mctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="th-TH", service_workers="block")
                mpage = mctx.new_page()
                merrs = []
                mpage.on("pageerror", lambda e: merrs.append(str(e)))
                mpage.route(re.compile(r"^https://api\.open-meteo\.com/v1/forecast"), lambda route: route.fulfill(
                    status=200, content_type="application/json", body=json.dumps(wx_mock)))
                mpage.route(re.compile(r"^https://air-quality-api\.open-meteo\.com/v1/air-quality"), lambda route: route.fulfill(
                    status=200, content_type="application/json", body=json.dumps(aq_mock)))
                mpage.goto(base_url, wait_until="networkidle")
                mpage.click("#searchBtn")
                mpage.click('#locRes .qbtn:has-text("บางแสน")')
                mpage.wait_for_function("document.querySelectorAll('#alert .alert').length >= 2", timeout=5000)
                gen_alerts = mpage.locator("#alert").inner_text()
                assert "PM2.5 42" in gen_alerts, gen_alerts
                assert "ฝน" in gen_alerts and "75%" in gen_alerts, gen_alerts
                mpage.click("#tabRun")
                run_alerts = mpage.locator("#alert").inner_text()
                assert "ร้อน" in run_alerts and "38°C" in run_alerts, run_alerts
                assert "UV สูงมาก (8.5)" in run_alerts, run_alerts
                assert mpage.locator("#runBody .runtbl td.warn").count() >= 1
                assert mpage.locator("#runBody .runtbl td.hot").count() >= 1
                assert mpage.locator("#runBody .runtbl td.rain").count() >= 1
                assert not merrs, f"Page errors in mocked alerts context: {merrs}"
                mctx.close()

            record("8. Deterministic alerts (PM, Rain, Heat, UV) & run table highlights", test_mocked_alerts)

            # --- 9. Desktop (1280x800) layout, theme toggle, and 7-day day-pick ---
            def test_desktop():
                dctx = browser.new_context(viewport={"width": 1280, "height": 800}, locale="th-TH")
                dpage = dctx.new_page()
                derrs = []
                dpage.on("pageerror", lambda e: derrs.append(str(e)))
                dpage.goto(base_url, wait_until="networkidle")
                dpage.click("#searchBtn")
                dpage.click('#locRes .qbtn:has-text("บางแสน")')
                dpage.wait_for_function("document.querySelectorAll('#weekBody .wrow').length === 7", timeout=15000)
                cols = dpage.evaluate("getComputedStyle(document.getElementById('summary')).gridTemplateColumns.split(' ').length")
                assert cols == 4, f"Expected 4 columns on desktop, got {cols}"
                # Click tomorrow row in 7-day forecast
                dpage.click("#weekBody button.wrow >> nth=1")
                assert not dpage.locator("#dToday").is_hidden(), "#dToday should be visible when viewing tomorrow"
                assert "พยากรณ์รายวัน" in dpage.locator("#summary").inner_text()
                # Return to today
                dpage.click("#dToday")
                assert dpage.locator("#dToday").is_hidden()
                # Theme toggle
                before_theme = dpage.evaluate("document.documentElement.getAttribute('data-theme')")
                dpage.click("#themeBtn")
                after_theme = dpage.evaluate("document.documentElement.getAttribute('data-theme')")
                assert after_theme in ("light", "dark") and after_theme != before_theme
                check_no_overflow(dpage, 1280, "desktop")
                assert not derrs, f"Desktop errors: {derrs}"
                dctx.close()

            record("9. Desktop (1280x800) 4-col grid, 7-day tap, theme toggle", test_desktop)

        finally:
            browser.close()

    print(f"\nALL {len(results)} CHECKS PASSED.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", help="Base URL to verify (starts local server if omitted)")
    args = ap.parse_args()
    if args.url:
        url = args.url if args.url.endswith("/") else args.url + "/"
        print(f"Verifying live URL: {url}")
        run_suite(url)
    else:
        httpd, url = start_local_server()
        print(f"Serving {ROOT} at {url}")
        try:
            run_suite(url)
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    main()
