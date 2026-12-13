"""S1 end-to-end check: the same index.html on our engine (wrangler dev on 127.0.0.1:8787).

Run: python3 e2e.py   (the engine must be running; see README)
"""

import io, json, os, sys, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
from PIL import Image

os.environ.setdefault("NO_PROXY", "127.0.0.1,localhost")
BASE, ID = os.environ.get("S1_BASE", "http://127.0.0.1:8787"), "s1"
HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = open(os.path.join(HERE, "index.html"), "rb").read()
results = []


def http(method, path, body=None, ctype="application/json"):
    data = body if isinstance(body, bytes) or body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={"content-type": ctype})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS" if ok else "FAIL"), name, detail)


def timed(fn):
    t = time.perf_counter()
    fn()
    return round((time.perf_counter() - t) * 1000)


# ---- set up the artefact exactly as an agent would: files, publish, capabilities, clean data ----
http("PUT", f"/api/artefacts/{ID}/files/index.html", PAGE, "text/html; charset=utf-8")
http("POST", f"/api/artefacts/{ID}/publish", {})
http("POST", f"/api/artefacts/{ID}/capabilities", {"db": {"rules": [{"path": "", "read": "view", "write": "interact"}]}, "sample": {}})
for d in json.loads(http("GET", f"/api/artefacts/{ID}/data?path=items")[1])["docs"]:
    http("POST", f"/api/artefacts/{ID}/data", {"ops": [{"op": "delete", "path": d["path"], "ifVersion": d["version"]}]})

served = http("GET", f"/a/{ID}/")[1]
tag = f'<script src="/a/{ID}/_artefact/runtime.js"></script>'.encode()
check("served page = uploaded bytes + one injected <script>", served.replace(tag, b"", 1) == PAGE and served.count(tag) == 1)

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    phone = dict(viewport={"width": 390, "height": 760}, device_scale_factor=2, is_mobile=True, has_touch=True)
    A, B = browser.new_context(**phone).new_page(), browser.new_context(**phone).new_page()
    errors = []
    for p, n in ((A, "A"), (B, "B")):
        p.on("console", lambda m, n=n: m.type == "error" and errors.append(f"{n}: {m.text}"))
        p.on("pageerror", lambda e, n=n: errors.append(f"{n}: uncaught {e}"))
        p.goto(f"{BASE}/a/{ID}/")
    for p in (A, B):
        p.wait_for_function("document.getElementById('status').textContent === 'Synchronisé'", timeout=5000)
    check("both pages connect, use('db') and use('sample') resolve", A.is_visible("#ideas") and B.is_visible("#ideas"))

    # 1. add items in A, see them in B within 1 s
    lat = []
    for name, qty, cat in [("Tomates", "6", "Fruits et légumes"), ("Riz", "1 kg", "Épicerie"), ("Lait", "2 L", "Frais"), ("Courgettes", "3", "Fruits et légumes")]:
        A.fill("#name", name); A.fill("#qty", qty); A.select_option("#cat", cat)
        lat.append(timed(lambda: (A.click("#add"), B.locator(".it .n", has_text=name).wait_for(timeout=1000))))
    check("add in A appears in B < 1 s", max(lat) < 1000, f"latencies ms {lat}")

    # 2. tick in A, ticked in B
    row = lambda p, n: p.locator(".it", has=p.locator(".n", has_text=n))
    ms = timed(lambda: (row(A, "Riz").locator("input").check(), B.wait_for_function(
        "[...document.querySelectorAll('.it')].some(r => r.textContent.includes('Riz') && r.classList.contains('done'))", timeout=1000)))
    check("tick in A shows ticked in B < 1 s", ms < 1000, f"{ms} ms")

    # 3. an agent writes through the HTTP API; both pages update live
    t = time.perf_counter()
    status, body = http("POST", f"/api/artefacts/{ID}/data", {"ops": [{"op": "set", "path": "items/agent-oeufs", "data": {"name": "Œufs", "qty": "12", "cat": "Frais", "done": False, "at": int(time.time() * 1000)}}]})
    for p in (A, B):
        p.locator(".it .n", has_text="Œufs").wait_for(timeout=1000)
    ms = round((time.perf_counter() - t) * 1000)
    check("agent HTTP write appears in A and B < 1 s", status == 200, f"{ms} ms incl. the HTTP call")
    v = json.loads(body)["results"][0]["version"]  # not 1 on a re-run: versions continue after a delete (tombstones)

    # 3b. the agent API refuses a blind overwrite, as Claude's db_write does
    status, body = http("POST", f"/api/artefacts/{ID}/data", {"ops": [{"op": "merge", "path": "items/agent-oeufs", "data": {"qty": "6"}}]})
    check("agent write without ifVersion on an existing doc is refused (409 conflict)", status == 409, body.decode()[:90])
    status, _ = http("POST", f"/api/artefacts/{ID}/data", {"ops": [{"op": "merge", "path": "items/agent-oeufs", "data": {"qty": "6"}, "ifVersion": v}]})
    B.wait_for_function("[...document.querySelectorAll('.it')].some(r => r.textContent.includes('Œufs') && r.textContent.includes('6') && !r.textContent.includes('12'))", timeout=1000)
    check("agent merge with ifVersion lands live", status == 200)

    # 3c. delete in B disappears from A
    ms = timed(lambda: (row(B, "Courgettes").locator(".del").click(), A.wait_for_function(
        "![...document.querySelectorAll('.it .n')].some(n => n.textContent === 'Courgettes')", timeout=1000)))
    check("delete in B disappears from A < 1 s", ms < 1000, f"{ms} ms")

    # 4. 'Idées de repas' streams text through onText
    A.evaluate("""() => { window.__updates = 0; new MutationObserver((recs) => window.__updates += recs.length)
        .observe(document.getElementById('out'), {childList: true, characterData: true, subtree: true}); }""")
    A.click("#go")
    A.wait_for_function("document.getElementById('out').textContent.includes('3.') && !document.getElementById('go').disabled", timeout=5000)
    updates, text = A.evaluate("window.__updates"), A.text_content("#out")
    check("'Idées de repas' streams (onText called many times), stub labelled", updates > 5 and text.startswith("[stub"), f"{updates} DOM updates; text: {text[:60]}...")
    check("prompt used only unticked items (Riz is ticked)", "Riz" not in text, "")

    # 5. reload B: data persists in the Durable Object
    B.reload()
    B.wait_for_function("document.querySelectorAll('.it').length === 4", timeout=3000)
    check("reload B: 4 items restored from the store", True)

    check("no console errors", not errors, "; ".join(errors)[:300])
    for p, n in ((A, "ours-phone-a"), (B, "ours-phone-b")):
        Image.open(io.BytesIO(p.screenshot(full_page=True))).save(os.path.join(HERE, n + ".webp"), quality=82)
    browser.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
