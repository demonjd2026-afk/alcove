#!/usr/bin/env python3
"""
Alcove evaluation harness.

Drives the real app in Chromium through its real screens and measures:
accessibility (axe-core, WCAG 2.2 AA), touch-target sizes, Core Web Vitals on
a throttled phone, the cost of creating and opening a space, end-to-end
privacy invariants, and the security headers a deployment serves.

Every number it writes is measured on this run. Passphrases are generated
fresh each run and never written anywhere.

    python eval/run_eval.py --url http://localhost:4173
    python eval/run_eval.py --url https://alcove-cyan.vercel.app --sections headers,perf
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import pathlib
import secrets
import statistics
import sys
import urllib.request
from typing import Any, Callable

from playwright.sync_api import Browser, BrowserContext, Page, expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / "eval" / "results.json"
OUT_MD = ROOT / "eval" / "RESULTS.md"
AXE_JS = ROOT / "node_modules" / "axe-core" / "axe.min.js"

PHONE = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True}
DESKTOP = {"viewport": {"width": 1440, "height": 900}}

# Lighthouse's mobile throttling profile: 150 ms RTT, 1.6 Mbit/s down,
# 750 kbit/s up, and a CPU four times slower than the machine running this.
NETWORK = {"offline": False, "latency": 150, "downloadThroughput": 1.6e6 / 8, "uploadThroughput": 750e3 / 8}
CPU_SLOWDOWN = 4

AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
TARGET_DESIGN_PX = 44   # Alcove's own floor (its CSS uses 48); also WCAG 2.5.5 AAA
TARGET_WCAG_AA_PX = 24  # WCAG 2.2 SC 2.5.8 Target Size (Minimum)

EXPECTED_HEADERS = [
    "content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy",
    "cross-origin-opener-policy", "cross-origin-resource-policy", "permissions-policy",
    "strict-transport-security",
]

PERF_OBSERVERS = """
window.__perf = { lcp: 0, cls: 0, events: [] };
new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = e.startTime; })
  .observe({ type: 'largest-contentful-paint', buffered: true });
new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; })
  .observe({ type: 'layout-shift', buffered: true });
new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__perf.events.push(e.duration); })
  .observe({ type: 'event', buffered: true, durationThreshold: 16 });
"""

TAP_TARGETS_JS = """
() => {
  const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('dialog:not([open])')) continue;
    if (el.closest('.sr-only, .skip-link')) continue;
    let target = el;
    // A visually hidden checkbox or radio is operated through its label.
    if ((el.type === 'checkbox' || el.type === 'radio') && el.closest('label')) target = el.closest('label');
    const r = target.getBoundingClientRect();
    const cs = getComputedStyle(target);
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.name || el.tagName).trim().slice(0, 40);
    out.push({ name, w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
}
"""

DUMP_DB_JS = """
async () => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open('alcove'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const dump = {};
  for (const name of db.objectStoreNames) {
    dump[name] = await new Promise((res) => {
      const q = db.transaction(name).objectStore(name).getAll();
      q.onsuccess = () => res(q.result);
    });
  }
  db.close();
  const enc = (v) => {
    if (v instanceof Uint8Array) return { __b64: btoa(String.fromCharCode(...v)) };
    if (Array.isArray(v)) return v.map(enc);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]));
    return v;
  };
  return enc(dump);
}
"""


# --------------------------------------------------------------------------- helpers

def passphrase() -> str:
    return f"eval {secrets.token_hex(6)} lantern {secrets.token_hex(4)}"


def p75(values: list[float]) -> float:
    s = sorted(values)
    return s[min(len(s) - 1, int(round(0.75 * (len(s) - 1))))]


def new_context(browser: Browser, device: dict, scheme: str = "dark", **extra: Any) -> BrowserContext:
    return browser.new_context(color_scheme=scheme, reduced_motion="reduce", **device, **extra)


def add_person(page: Page, name: str, secret: str) -> None:
    opener = page.get_by_role("button", name="Add the first person")
    if not opener.count():
        opener = page.get_by_role("button", name="Add person", exact=False)
    opener.first.click()
    sheet = page.locator("dialog[open]")
    sheet.get_by_label("Name").fill(name)
    sheet.get_by_label("Passphrase", exact=True).fill(secret)
    sheet.get_by_label("Type it again").fill(secret)
    sheet.get_by_role("checkbox").check()
    sheet.get_by_role("button", name="Create space").click()
    try:
        expect(page.get_by_role("button", name=f"{name} Sealed", exact=False)).to_be_visible(timeout=20_000)
    except AssertionError:
        alert = page.locator("dialog[open] [role=alert]")
        said = alert.inner_text() if alert.count() else "no message"
        raise RuntimeError(f"Adding {name} failed; the sheet said: {said!r}") from None


def open_space(page: Page, name: str, secret: str) -> None:
    page.get_by_role("button", name=f"{name} Sealed", exact=False).click()
    sheet = page.locator("dialog[open]")
    sheet.get_by_label("Passphrase", exact=True).fill(secret)
    sheet.get_by_role("button", name="Open").click()
    expect(page.get_by_role("heading", name=f"{name}’s space", exact=True)).to_be_visible(timeout=20_000)


def hand_back(page: Page) -> None:
    page.get_by_role("button", name="Hand back", exact=False).first.click()
    expect(page.get_by_role("heading", name="Who’s holding the phone?", exact=True)).to_be_visible()


def leave_for(page: Page, recipient: str, text: str, amount: str = "") -> None:
    panel = page.locator("section.leave")
    panel.locator("label.recipient", has_text=recipient).click()
    panel.get_by_label("Note").fill(text)
    if amount:
        panel.get_by_label("Amount", exact=False).fill(amount)
    panel.get_by_role("button", name="Leave it").click()
    expect(page.locator(".sent:not([inert])").filter(has_text=f"Left for {recipient}")).to_have_count(1)


# --------------------------------------------------------------------------- sections

def run_accessibility(browser: Browser, url: str) -> dict:
    axe_src = AXE_JS.read_text()
    configs = [("phone", PHONE), ("desktop", DESKTOP)]
    results: dict[str, Any] = {"screens": [], "violations_total": 0, "targets": []}
    for device_name, device in configs:
        for scheme in ("dark", "light"):
            ctx = new_context(browser, device, scheme)
            page = ctx.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.goto(url, wait_until="networkidle")
            mama, papa = passphrase(), passphrase()

            def check(state: str) -> None:
                print(f"  accessibility: {device_name}/{scheme}: {state}", file=sys.stderr, flush=True)
                page.wait_for_timeout(150)
                page.evaluate(axe_src)
                found = page.evaluate(
                    "(tags) => axe.run(document, { runOnly: { type: 'tag', values: tags } })"
                    ".then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length })))",
                    AXE_TAGS,
                )
                targets = page.evaluate(TAP_TARGETS_JS)
                small = [t for t in targets if min(t["w"], t["h"]) < TARGET_DESIGN_PX]
                results["screens"].append({
                    "device": device_name, "theme": scheme, "state": state,
                    "violations": found, "targets_checked": len(targets),
                    "smallest_target": min((min(t["w"], t["h"]) for t in targets), default=None),
                    "below_44": small,
                })
                results["violations_total"] += sum(v["nodes"] for v in found)

            check("home, nobody yet")
            page.keyboard.press("Tab")
            results.setdefault("skip_link_unobscured", []).append(page.evaluate("""() => {
                const a = document.activeElement; const r = a.getBoundingClientRect();
                const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return a.classList.contains('skip-link') && r.top >= 0 && (top === a || a.contains(top));
            }"""))
            page.keyboard.press("Shift+Tab")
            page.get_by_role("button", name="Add the first person").click()
            check("add-person sheet")
            page.locator("dialog[open]").get_by_role("button", name="Create space").click()
            check("add-person sheet showing an error")
            page.keyboard.press("Escape")
            add_person(page, "Mama", mama)
            add_person(page, "Papa", papa)
            check("home, two people")
            page.get_by_role("button", name="Mama Sealed", exact=False).click()
            check("unlock sheet")
            sheet = page.locator("dialog[open]")
            sheet.get_by_label("Passphrase", exact=True).fill("definitely not it")
            sheet.get_by_role("button", name="Open").click()
            expect(sheet.get_by_role("alert")).to_be_visible()
            check("unlock sheet, wrong passphrase")
            page.keyboard.press("Escape")
            open_space(page, "Mama", mama)
            page.get_by_placeholder("Add something…").fill("Gas cylinder booked")
            page.get_by_placeholder("0.00").fill("950")
            page.get_by_role("button", name="Add to my space").click()
            leave_for(page, "Papa", "Took 500 for the meter token", "500")
            check("open space")
            hand_back(page)
            open_space(page, "Papa", papa)
            check("open space, something arrived")
            hand_back(page)
            page.get_by_role("button", name="Manage").click()
            page.get_by_role("button", name="Mama Remove", exact=False).click()
            check("remove-person sheet")
            results.setdefault("console_errors", []).extend(f"{device_name}/{scheme}: {e}" for e in errors)
            ctx.close()
    results["screens_checked"] = len(results["screens"])
    all_targets = [s["smallest_target"] for s in results["screens"] if s["smallest_target"] is not None]
    results["smallest_target_px"] = min(all_targets) if all_targets else None
    results["targets_below_wcag_aa"] = sum(
        1 for s in results["screens"] for t in s["below_44"] if min(t["w"], t["h"]) < TARGET_WCAG_AA_PX
    )
    return results


SIDEWAYS_JS = """() => document.documentElement.scrollWidth > document.documentElement.clientWidth"""


def run_large_text(browser: Browser, url: str, scale: int) -> dict:
    """WCAG 1.4.4 and 1.4.10 on a phone: with text at `scale`% the whole flow
    still works (add a person, open the space, add an item, leave something,
    hand back) and no screen scrolls sideways. The style is injected, so the
    page's CSP is bypassed for this context only."""
    print(f"  accessibility: text at {scale}%", file=sys.stderr, flush=True)
    ctx = new_context(browser, PHONE, "dark", bypass_csp=True)
    page = ctx.new_page()
    page.goto(url, wait_until="networkidle")
    page.add_style_tag(content=f"html{{font-size:{scale}% !important}}")
    sideways: list[str] = []
    flow_ok, failed_at = True, ""
    try:
        if page.evaluate(SIDEWAYS_JS): sideways.append("home")
        a, b = passphrase(), passphrase()
        add_person(page, "Lakshmi Manasa", a)
        add_person(page, "Papa", b)
        open_space(page, "Lakshmi Manasa", a)
        page.get_by_placeholder("Add something…").fill("Pay the electricity bill before the fifteenth")
        page.get_by_placeholder("0.00").fill("1250")
        page.get_by_role("button", name="Add to my space").click()
        expect(page.get_by_text("Pay the electricity bill before the fifteenth", exact=True)).to_be_visible()
        leave_for(page, "Papa", "Bread money is in the tin", "200")
        if page.evaluate(SIDEWAYS_JS): sideways.append("open space")
        hand_back(page)
    except Exception as ex:  # noqa: BLE001
        flow_ok, failed_at = False, f"{type(ex).__name__}: {str(ex).splitlines()[0][:120]}"
    ctx.close()
    return {"scale_percent": scale, "flow_completes": flow_ok, "failed_at": failed_at,
            "screens_scrolling_sideways": sideways, "passed": flow_ok and not sideways}


def throttled(page: Page) -> None:
    cdp = page.context.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
    cdp.send("Network.emulateNetworkConditions", NETWORK)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU_SLOWDOWN})


def run_performance(browser: Browser, url: str, runs: int) -> dict:
    loads: list[dict] = []
    for _ in range(runs):
        ctx = new_context(browser, PHONE, "dark")
        ctx.add_init_script(PERF_OBSERVERS)
        page = ctx.new_page()
        throttled(page)
        page.goto(url, wait_until="load")
        page.wait_for_timeout(1200)
        page.get_by_role("button", name="Add a person").click()
        page.wait_for_timeout(400)
        page.keyboard.press("Escape")
        page.get_by_role("button", name="Theme", exact=False).click()
        page.wait_for_timeout(600)
        data = page.evaluate("""() => {
            const nav = performance.getEntriesByType('navigation')[0];
            const res = performance.getEntriesByType('resource');
            const bytes = (nav ? nav.transferSize : 0) + res.reduce((a, r) => a + (r.transferSize || 0), 0);
            return { ...window.__perf, bytes, requests: res.length + 1,
                     dcl: nav ? nav.domContentLoadedEventEnd : null, load: nav ? nav.loadEventEnd : null };
        }""")
        data["inp_ms"] = max(data["events"]) if data["events"] else None
        loads.append(data)
        ctx.close()

    def summary(key: str) -> dict:
        vals = [l[key] for l in loads if l[key] is not None]
        return {"median": round(statistics.median(vals), 3), "p75": round(p75(vals), 3)} if vals else {"median": None, "p75": None}

    inp_vals = [l["inp_ms"] for l in loads if l["inp_ms"] is not None]
    return {
        "runs": runs,
        "profile": f"390x844 phone, {CPU_SLOWDOWN}x CPU slowdown, 150 ms RTT, 1.6 Mbit/s down, cache disabled",
        "lcp_ms": summary("lcp"),
        "cls": summary("cls"),
        "inp_ms": {"median": statistics.median(inp_vals), "p75": p75(inp_vals)} if inp_vals
                  else {"median": "<16", "p75": "<16", "note": "no interaction took 16 ms or more"},
        "transfer_kb": {"median": round(statistics.median(l["bytes"] for l in loads) / 1024, 1)},
        "requests": loads[0]["requests"],
    }


def run_crypto_cost(browser: Browser, url: str, runs: int) -> dict:
    ctx = new_context(browser, PHONE, "dark")
    page = ctx.new_page()
    page.goto(url, wait_until="networkidle")
    raw = page.evaluate("""async (n) => {
        const out = [];
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const mat = await crypto.subtle.importKey('raw', new TextEncoder().encode('a guess'), 'PBKDF2', false, ['deriveBits']);
        for (let i = 0; i < n; i++) {
            const t = performance.now();
            await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, mat, 256);
            out.push(performance.now() - t);
        }
        return out;
    }""", runs)
    throttled(page)
    create_ms, unlock_ms, shown_ms = [], [], []
    for i in range(runs):
        name, secret = f"Person {i + 1}", passphrase()
        opener = page.get_by_role("button", name="Add the first person")
        (opener if opener.count() else page.get_by_role("button", name="Add person", exact=False)).first.click()
        sheet = page.locator("dialog[open]")
        sheet.get_by_label("Name").fill(name)
        sheet.get_by_label("Passphrase", exact=True).fill(secret)
        sheet.get_by_label("Type it again").fill(secret)
        sheet.get_by_role("checkbox").check()
        t = page.evaluate("performance.now()")
        sheet.get_by_role("button", name="Create space").click()
        expect(page.get_by_role("button", name=f"{name} Sealed", exact=False)).to_be_visible(timeout=30_000)
        create_ms.append(page.evaluate("performance.now()") - t)

        page.get_by_role("button", name=f"{name} Sealed", exact=False).click()
        sheet = page.locator("dialog[open]")
        sheet.get_by_label("Passphrase", exact=True).fill(secret)
        t = page.evaluate("performance.now()")
        sheet.get_by_role("button", name="Open").click()
        # The app announces the space as open the moment its keys are unwrapped,
        # before the screen transition; the heading appears after it.
        expect(page.locator("p[role=status][aria-live]").first).to_have_text(f"{name}’s space is open.", timeout=30_000)
        unlock_ms.append(page.evaluate("performance.now()") - t)
        expect(page.get_by_role("heading", name=f"{name}’s space", exact=True)).to_be_visible(timeout=30_000)
        shown_ms.append(page.evaluate("performance.now()") - t)
        hand_back(page)
    ctx.close()
    per_guess = statistics.median(raw)
    return {
        "pbkdf2_iterations": 310_000,
        "per_guess_ms_unthrottled": round(per_guess, 1),
        "guesses_per_second_one_core": round(1000 / per_guess, 1),
        "create_space_ms": {"median": round(statistics.median(create_ms)), "max": round(max(create_ms))},
        "unlock_ms": {"median": round(statistics.median(unlock_ms)), "max": round(max(unlock_ms))},
        "fully_shown_ms": {"median": round(statistics.median(shown_ms)), "max": round(max(shown_ms))},
        "note": "Per-guess cost is one CPU core running the browser's own WebCrypto. Dedicated cracking "
                "hardware is much faster; this number is a floor on an attacker's cost, not a ceiling.",
        "throttling_note": "Measured on the machine running the harness with Chrome's 4x CPU slowdown. "
                           "That slowdown applies to the page's main thread; WebCrypto runs off it, so "
                           "these are not low-end phone timings.",
    }


def run_privacy(browser: Browser, url: str) -> dict:
    checks: list[dict] = []

    def record(name: str, fn: Callable[[], bool], detail: str = "") -> None:
        try:
            ok = bool(fn())
        except Exception as e:  # noqa: BLE001 - a failed check is a result, not a crash
            ok, detail = False, f"{detail} ({type(e).__name__}: {e})".strip()
        checks.append({"check": name, "passed": ok, "detail": detail})

    ctx = new_context(browser, PHONE, "dark")
    page = ctx.new_page()
    page.goto(url, wait_until="networkidle")
    a_secret, b_secret = passphrase(), passphrase()
    item_text = f"private item {secrets.token_hex(5)}"
    note_text = f"left for papa {secrets.token_hex(5)}"

    add_person(page, "Mama", a_secret)
    add_person(page, "Papa", b_secret)
    open_space(page, "Mama", a_secret)
    page.get_by_placeholder("Add something…").fill(item_text)
    page.get_by_role("button", name="Add to my space").click()
    expect(page.get_by_text(item_text, exact=True)).to_be_visible()
    leave_for(page, "Papa", note_text)
    record("The author cannot see what they left", lambda: note_text not in page.locator("main").inner_text())

    dump = page.evaluate(DUMP_DB_JS)
    blob = json.dumps(dump)
    raw_bytes = b"".join(base64.b64decode(m) for m in _b64_values(dump))
    secrets_to_find = {"item text": item_text, "note text": note_text,
                       "Mama's passphrase": a_secret, "Papa's passphrase": b_secret}
    for label, value in secrets_to_find.items():
        record(f"No plaintext {label} anywhere in the stored database",
               lambda v=value: v not in blob and v.encode() not in raw_bytes)

    hand_back(page)
    record("The recipient is told something is waiting",
           lambda: _waits_for(page.get_by_role("button", name="Papa Sealed 1 new", exact=False))
           and page.get_by_role("button", name="Mama Sealed 1 new", exact=False).count() == 0)
    open_space(page, "Papa", b_secret)
    record("The recipient can read it, with who left it",
           lambda: page.get_by_text(note_text, exact=True).is_visible() and page.get_by_text("from Mama", exact=True).is_visible())
    record("The recipient does not see the author's own items", lambda: item_text not in page.locator("main").inner_text())

    # Simulated hide: the browser reports the page hidden and fires the event.
    hidden_sync = page.evaluate("""() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        const hiddenNow = document.documentElement.classList.contains('sealing');
        delete document.visibilityState;
        return hiddenNow;
    }""")
    record("Hiding the page hides an open space in the same frame (simulated visibilitychange)", lambda: hidden_sync)
    record("Hiding the page seals the space",
           lambda: _waits_for(page.get_by_role("heading", name="Who’s holding the phone?", exact=True)))

    page.get_by_role("button", name="Papa Sealed", exact=False).click()
    sheet = page.locator("dialog[open]")
    sheet.get_by_label("Passphrase", exact=True).fill(a_secret)
    sheet.get_by_role("button", name="Open").click()
    record("Another person's passphrase does not open a space",
           lambda: _waits_for(sheet.get_by_role("alert").filter(has_text="doesn’t open this space"))
           and page.get_by_role("heading", name="Papa’s space", exact=True).count() == 0)
    page.keyboard.press("Escape")

    record("Passphrase fields opt out of saving and autofill",
           lambda: page.evaluate("""() => [...document.querySelectorAll('input[type=password]')]
                .every(i => i.autocomplete === 'off' && i.hasAttribute('data-1p-ignore'))"""))

    page.get_by_role("button", name="Manage").click()
    page.get_by_role("button", name="Mama Remove", exact=False).click()
    sheet = page.locator("dialog[open]")
    record("Removal stays disabled until the name is typed",
           lambda: sheet.get_by_role("button", name="Remove for good").is_disabled())
    sheet.get_by_label("Type Mama to confirm").fill("mama")
    sheet.get_by_role("button", name="Remove for good").click()
    expect(page.get_by_role("button", name="Mama Sealed", exact=False)).to_have_count(0)
    after = page.evaluate(DUMP_DB_JS)
    record("Removing a person deletes all of their stored records",
           lambda: all(p.get("id") != dump_id(dump, "Mama") for p in after["people"])
           and not any(i.get("personId") == dump_id(dump, "Mama") for i in after["items"]))
    record("Removing someone ends Manage mode, so the next tap opens a space",
           lambda: page.get_by_role("button", name="Manage").get_attribute("aria-pressed") == "false"
           and page.get_by_role("button", name="Papa Sealed", exact=False).count() == 1)
    open_space(page, "Papa", b_secret)
    record("Removing one person leaves everyone else's space intact",
           lambda: page.get_by_text(note_text, exact=True).is_visible())
    ctx.close()

    # Idle sealing runs in its own context: faking the clock also stops the
    # animation frames that finish the exit transition, so sealing is judged
    # by the app's own state, not by waiting for the animation.
    ctx = new_context(browser, PHONE, "dark")
    ctx.clock.install()
    page = ctx.new_page()
    page.goto(url, wait_until="networkidle")
    c_secret = passphrase()
    add_person(page, "Ravi", c_secret)
    open_space(page, "Ravi", c_secret)
    page.wait_for_timeout(300)
    ctx.clock.fast_forward("01:50")
    page.wait_for_timeout(300)
    record("A space is still open after 1 min 50 s untouched",
           lambda: page.locator(".space:not([inert])").count() == 1)
    ctx.clock.fast_forward("00:15")
    page.wait_for_timeout(400)
    record("The same space seals itself once 2 minutes pass (clock advanced)",
           lambda: page.locator(".space:not([inert])").count() == 0
           and "sealed itself" in page.locator("p[role=status][aria-live]").first.inner_text())
    ctx.close()
    return {"checks": checks, "passed": sum(c["passed"] for c in checks), "total": len(checks)}


def run_offline(browser: Browser, url: str) -> dict:
    checks: list[dict] = []

    def record(name: str, fn: Callable[[], bool]) -> None:
        try:
            ok, detail = bool(fn()), ""
        except Exception as e:  # noqa: BLE001
            ok, detail = False, f"{type(e).__name__}: {str(e)[:120]}"
        checks.append({"check": name, "passed": ok, "detail": detail})

    ctx = new_context(browser, PHONE, "dark")
    page = ctx.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(url, wait_until="networkidle")
    record("A service worker takes control after the first visit",
           lambda: page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=15000) is not None)
    ctx.set_offline(True)
    page.reload(wait_until="load", timeout=15000)
    record("With no network, the app opens again", lambda: _waits_for(page.get_by_role("heading", name="One phone.", exact=False), 8000))
    secret = passphrase()
    record("With no network, a person can be added and their space opened",
           lambda: (add_person(page, "Offline", secret), open_space(page, "Offline", secret), True)[-1])
    page.get_by_placeholder("Add something…").fill("written offline")
    page.get_by_role("button", name="Add to my space").click()
    record("With no network, an item can be added", lambda: _waits_for(page.get_by_text("written offline", exact=True)))
    record("With no network, the display font still loads", lambda: page.evaluate("document.fonts.check('40px \"Instrument Serif\"')"))
    hand_back(page)
    ctx.set_offline(False)
    page.reload(wait_until="networkidle")
    record("Back online, everything added offline is still there",
           lambda: _waits_for(page.get_by_role("button", name="Offline Sealed", exact=False)))
    record("No console errors throughout", lambda: not errors)
    ctx.close()
    return {"checks": checks, "passed": sum(c["passed"] for c in checks), "total": len(checks)}


def _waits_for(locator, timeout: int = 5000) -> bool:
    """True once the locator is visible; raises (and so fails the check) if it never is."""
    expect(locator).to_be_visible(timeout=timeout)
    return True


def _b64_values(node: Any):
    if isinstance(node, dict):
        if set(node) == {"__b64"}:
            yield node["__b64"]
        else:
            for v in node.values():
                yield from _b64_values(v)
    elif isinstance(node, list):
        for v in node:
            yield from _b64_values(v)


def dump_id(dump: dict, name: str) -> str | None:
    return next((p["id"] for p in dump["people"] if p["name"] == name), None)


def run_headers(url: str) -> dict:
    if not url.startswith("https://"):
        return {"skipped": "headers are only checked on an https deployment"}
    req = urllib.request.Request(url, method="GET", headers={"User-Agent": "alcove-eval"})
    with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 - fixed https URL from the command line
        headers = {k.lower(): v for k, v in r.headers.items()}
        body = r.read().decode("utf-8", "replace")
    csp = headers.get("content-security-policy", "")
    return {
        "present": {h: h in headers for h in EXPECTED_HEADERS},
        "csp_forbids_inline_script": "script-src 'self'" in csp and "unsafe-inline" not in csp,
        "csp_default_none": "default-src 'none'" in csp,
        "page_has_inline_script": "<script>" in body,
    }


# --------------------------------------------------------------------------- report

def write_markdown(results: dict) -> None:
    meta, lines = results["meta"], []
    lines += ["# Alcove — evaluation results", "",
              "Generated by `eval/run_eval.py`. Every number below was measured by it; each section says "
              "what it was measured against and when. `http://localhost:4173` is the production build "
              "served by `vite preview`.", ""]

    def where(sec: dict) -> str:
        return f"_Measured {sec.get('when', meta['when'])} against `{sec.get('measured_against', meta['url'])}`._"

    if (a := results.get("accessibility")):
        clean = sum(1 for s in a["screens"] if not s["violations"])
        lines += ["## Accessibility — WCAG 2.2 AA (axe-core)", "", where(a), "",
                  f"- **{a['screens_checked']} screen states** checked: 9 states × phone and desktop × light and dark.",
                  f"- **{a['violations_total']} violations** in total; {clean} of {a['screens_checked']} states had none.",
                  f"- **Smallest touch target: {a['smallest_target_px']} px.** "
                  f"Targets under WCAG 2.2's 24 px minimum: **{a['targets_below_wcag_aa']}**.",
                  f"- Console errors while running every flow: **{len(a.get('console_errors', []))}**.",

                  f"- Focused skip link visible and on top of the sticky header (WCAG 2.4.11): "
                  f"**{sum(a.get('skip_link_unobscured', []))} of {len(a.get('skip_link_unobscured', []))}** configurations.", ""]
        bad = [s for s in a["screens"] if s["violations"]]
        if bad:
            lines += ["| Screen | Device | Theme | Rule | Impact | Elements |", "|---|---|---|---|---|---|"]
            for s in bad:
                for v in s["violations"]:
                    lines.append(f"| {s['state']} | {s['device']} | {s['theme']} | `{v['id']}` | {v['impact']} | {v['nodes']} |")
            lines.append("")
        small = {(t["name"], t["w"], t["h"]) for s in a["screens"] for t in s["below_44"]}
        if small:
            lines += ["Targets smaller than 44 px in either dimension:", ""]
            lines += [f"- {n}: {w}×{h}" for n, w, h in sorted(small)] + [""]
    if (p := results.get("performance")):
        def fmt(v): return "—" if v is None else v
        lines += ["## Performance — throttled phone, cold load", "", where(p), "",
                  f"Profile: {p['profile']}. {p['runs']} runs; lab measurement, not field data.", "",
                  "| Metric | Median | p75 | Good threshold |", "|---|---|---|---|",
                  f"| Largest Contentful Paint | {fmt(p['lcp_ms']['median'])} ms | {fmt(p['lcp_ms']['p75'])} ms | ≤ 2500 ms |",
                  f"| Cumulative Layout Shift | {fmt(p['cls']['median'])} | {fmt(p['cls']['p75'])} | ≤ 0.1 |",
                  f"| Slowest interaction (INP proxy) | {fmt(p['inp_ms']['median'])} ms | {fmt(p['inp_ms']['p75'])} ms | ≤ 200 ms |",
                  f"| Transferred | {p['transfer_kb']['median']} KB | | |", ""]
    if (c := results.get("crypto")):
        lines += ["## Cost of a passphrase", "", where(c), "",
                  f"- One guess (PBKDF2-SHA256, {c['pbkdf2_iterations']:,} iterations) costs "
                  f"**{c['per_guess_ms_unthrottled']} ms** on one core: about **{c['guesses_per_second_one_core']} guesses a second**.",
                  f"- Creating a space: **{c['create_space_ms']['median']} ms** median, from tapping *Create space* to the person appearing.",
                  f"- Opening a space: **{c['unlock_ms']['median']} ms** median until it is unlocked, and "
                  f"**{c['fully_shown_ms']['median']} ms** until it is fully on screen; the difference is the screen transition.",
                  f"- {c['note']}",
                  f"- {c['throttling_note']}", ""]
    if (pr := results.get("privacy")):
        lines += [f"## Privacy invariants — {pr['passed']} of {pr['total']} passed", "", where(pr), "",
                  "| Check | Result |", "|---|---|"]
        lines += [f"| {x['check']} | {'pass' if x['passed'] else 'FAIL ' + x['detail']} |" for x in pr["checks"]] + [""]
    if (lt := results.get("large_text")):
        lines += [f"## Large text — {lt['passed']} of {lt['total']} passed", "", where(lt), "",
                  "On a phone, with the page's text scaled up: add two people, open a space, add an item, "
                  "leave something, hand back; and check that no screen scrolls sideways (WCAG 1.4.4 and 1.4.10).", "",
                  "| Text size | Whole flow | Screens scrolling sideways |", "|---|---|---|"]
        lines += [f"| {r['scale_percent']}% | {'completes' if r['flow_completes'] else 'FAILS ' + r['failed_at']} | "
                  f"{len(r['screens_scrolling_sideways'])} |" for r in lt["runs"]] + [""]
    if (o := results.get("offline")):
        lines += [f"## Offline — {o['passed']} of {o['total']} passed", "", where(o), "",
                  "One online visit, then the network is cut.", "", "| Check | Result |", "|---|---|"]
        lines += [f"| {x['check']} | {'pass' if x['passed'] else 'FAIL ' + x['detail']} |" for x in o["checks"]] + [""]
    if (h := results.get("headers")):
        if "skipped" in h:
            lines += ["## Security headers", "", f"Skipped: {h['skipped']}.", ""]
        else:
            served = sum(h["present"].values())
            lines += ["## Security headers (live deployment)", "", where(h), "",
                      f"- **{served} of {len(h['present'])}** expected headers served.",
                      f"- CSP forbids inline script: **{'yes' if h['csp_forbids_inline_script'] else 'NO'}**; "
                      f"default-src 'none': **{'yes' if h['csp_default_none'] else 'NO'}**.",
                      f"- Built page contains an inline script: **{'YES' if h['page_has_inline_script'] else 'no'}**.", ""]
    lines += ["## Not measured here", "",
              "- Real-device field data (CrUX). These are lab numbers on an emulated phone.",
              "- Screen-reader output, beyond the automated rules axe-core can check.",
              "- Whether a real phone's app-switcher picture is taken before the content hides; "
              "the harness simulates `visibilitychange`.", ""]
    OUT_MD.write_text("\n".join(lines))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", default="http://localhost:4173")
    ap.add_argument("--sections", default="accessibility,large_text,performance,crypto,privacy,offline,headers")
    ap.add_argument("--runs", type=int, default=5)
    args = ap.parse_args()
    wanted = {s.strip() for s in args.sections.split(",")}
    results: dict[str, Any] = json.loads(OUT_JSON.read_text()) if OUT_JSON.exists() else {}

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        results["meta"] = {"url": args.url, "chromium": browser.version,
                           "when": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")}
        stamp = {"measured_against": args.url, "when": results["meta"]["when"], "chromium": browser.version}
        if "accessibility" in wanted:
            results["accessibility"] = {**run_accessibility(browser, args.url), **stamp}
        if "performance" in wanted:
            results["performance"] = {**run_performance(browser, args.url, args.runs), **stamp}
        if "crypto" in wanted:
            results["crypto"] = {**run_crypto_cost(browser, args.url, args.runs), **stamp}
        if "privacy" in wanted:
            results["privacy"] = {**run_privacy(browser, args.url), **stamp}
        if "offline" in wanted:
            results["offline"] = {**run_offline(browser, args.url), **stamp}
        if "large_text" in wanted:
            runs = [run_large_text(browser, args.url, scale) for scale in (150, 200)]
            results["large_text"] = {"runs": runs, "passed": sum(r["passed"] for r in runs), "total": len(runs), **stamp}
        browser.close()
    if "headers" in wanted:
        results["headers"] = {**run_headers(args.url), "measured_against": args.url, "when": results["meta"]["when"]}

    OUT_JSON.write_text(json.dumps(results, indent=2))
    write_markdown(results)
    print(OUT_MD.read_text())
    failed = any(results.get(k, {}).get("passed", 0) != results.get(k, {}).get("total", 0) for k in ("privacy", "offline"))
    failed = failed or results.get("large_text", {}).get("passed", 0) != results.get("large_text", {}).get("total", 0)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
