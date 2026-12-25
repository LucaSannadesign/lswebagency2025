"""Read-only weekly Google Search Console report; never print private data."""
import datetime as dt
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

BASE = "https://www.lswebagency.com"
SCOPE_SITE = os.environ.get("GSC_SITE", BASE + "/")
TOKEN = os.environ.get("GSC_TOKEN", "")

def request(url, payload=None, authenticated=False):
    headers = {"Accept": "application/json" if authenticated else "application/xml"}
    if authenticated:
        if not TOKEN:
            raise RuntimeError("Missing access token")
        headers["Authorization"] = "Bearer " + TOKEN
        headers["Content-Type"] = "application/json"
    data = None if payload is None else json.dumps(payload).encode()
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=data, headers=headers)
            # Never forward authorization to a redirect destination.
            class NoRedirect(urllib.request.HTTPRedirectHandler):
                def redirect_request(self, req, fp, code, msg, headers, newurl):
                    return None
            with urllib.request.build_opener(NoRedirect()).open(req, timeout=20) as response:
                raw = response.read(8_000_001)
                if len(raw) > 8_000_000:
                    raise RuntimeError("Response limit exceeded")
                return json.loads(raw) if authenticated else raw
        except urllib.error.HTTPError as error:
            if error.code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(2 ** (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {error.code}") from None
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise RuntimeError("Network error") from None
            time.sleep(2 ** (attempt + 1))

def sitemap_urls(raw):
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    root = ET.fromstring(raw)
    if root.tag != ns + "urlset":
        raise ValueError("Expected XML urlset")
    urls = sorted({(entry.findtext(ns + "loc") or "").strip() for entry in root.findall(ns + "url")})
    if not 1 <= len(urls) <= 500:
        raise ValueError("Unexpected sitemap size")
    for url in urls:
        parsed = urllib.parse.urlsplit(url)
        if parsed.scheme != "https" or parsed.netloc != "www.lswebagency.com" or parsed.fragment:
            raise ValueError("Unexpected sitemap URL")
    return urls

def period(end):
    return {"startDate": (end - dt.timedelta(days=6)).isoformat(),
            "endDate": end.isoformat()}

def analytics(p):
    endpoint = "https://www.googleapis.com/webmasters/v3/sites/" + urllib.parse.quote(SCOPE_SITE, safe="") + "/searchAnalytics/query"
    params = dict(p, type="web", dataState="final")
    totals = request(endpoint, params, True).get("rows", [])
    pages = []
    for start in range(0, 100001, 25000):
        rows = request(endpoint, dict(params, dimensions=["page"], rowLimit=25000, startRow=start), True).get("rows", [])
        pages.extend(rows)
        if len(rows) < 25000:
            break
    else:
        raise RuntimeError("Analytics pagination limit")
    return {"period": p, "site_totals": totals, "pages": pages}

def inspect(url):
    result = request("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
                     {"inspectionUrl": url, "siteUrl": SCOPE_SITE, "languageCode": "it-IT"}, True)
    index = result.get("inspectionResult", {}).get("indexStatusResult")
    if not index:
        raise RuntimeError("Missing index status")
    return {"url": url, **index}

def collect():
    if SCOPE_SITE not in (BASE + "/", "sc-domain:lswebagency.com"):
        raise ValueError("Unexpected Search Console property")
    urls = sitemap_urls(request(BASE + "/sitemap.xml"))
    end = dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=4)
    report = {"property": SCOPE_SITE, "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
              "analytics": {"current": analytics(period(end)),
                            "previous": analytics(period(end - dt.timedelta(days=7)))},
              "inspection": [], "inspection_errors": []}
    for url in urls:
        try:
            report["inspection"].append(inspect(url))
        except RuntimeError as error:
            if str(error) in ("HTTP 401", "HTTP 403"):
                raise
            report["inspection_errors"].append({"url": url, "error": str(error)})
        time.sleep(0.25)
    report["inspection_complete"] = not report["inspection_errors"]
    return report

def self_test():
    raw = b'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://www.lswebagency.com/</loc></url></urlset>'
    assert sitemap_urls(raw) == [BASE + "/"]
    try:
        sitemap_urls(raw.replace(b"www.lswebagency.com", b"example.org"))
    except ValueError:
        pass
    else:
        raise AssertionError("Host validation failed")
    assert period(dt.date(2026, 12, 8)) == {"startDate": "2026-12-02", "endDate": "2026-12-08"}
    global request
    real_request = request
    try:
        def mock(url, payload=None, authenticated=False):
            assert authenticated
            if "searchAnalytics" in url:
                return {"rows": [{"clicks": 3, "impressions": 10}]}
            assert payload["inspectionUrl"] == BASE + "/"
            return {"inspectionResult": {"indexStatusResult": {"verdict": "PASS"}}}
        request = mock
        assert analytics(period(dt.date(2026, 12, 8)))["site_totals"][0]["clicks"] == 3
        assert inspect(BASE + "/")["verdict"] == "PASS"
    finally:
        request = real_request
    print("Offline tests passed")

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        self_test()
    else:
        try:
            report = collect()
            path = pathlib.Path(os.environ["GSC_REPORT_PATH"])
            path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            if not report["inspection_complete"]:
                print("Partial inspection: see encrypted report.")
            else:
                print("Collection completed. Report contents are private.")
        except Exception:
            print("Search Console collection failed. Check configuration, permissions, or API availability.", file=sys.stderr)
            sys.exit(1)
