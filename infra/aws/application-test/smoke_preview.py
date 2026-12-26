#!/usr/bin/env python3
"""Read-only, credential-free smoke tests against an isolated CloudFront preview.

Never submits or reads private volunteer data. TLS is verified, redirects are
not followed, and only the exact operator-supplied CloudFront host is used.
"""
import argparse
import json
import ssl
import sys
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        path = attrs.get("src") if tag == "script" else (
            attrs.get("href") if tag == "link" and attrs.get("rel") == "stylesheet" else None
        )
        if path and path.startswith("/assets/") and not path.startswith("//"):
            self.paths.append(path)


def get(opener, origin, path):
    request = Request(origin + path, headers={"User-Agent": "CommonWealth-preview-smoke/1.0"})
    try:
        response = opener.open(request, timeout=30)
    except HTTPError as exc:
        response = exc
    with response:
        return response.status, response.headers, response.read(2_000_000)


def run(origin):
    url = urlsplit(origin)
    if (url.scheme != "https" or not url.hostname or
            not (url.hostname.endswith(".cloudfront.net") or
                 url.hostname == "preview.commonwealthcollective.website") or url.username or
            url.password or url.port or url.path not in ("", "/") or
            url.query or url.fragment):
        raise ValueError("Supply the HTTPS CloudFront or approved temporary preview origin only")
    origin = "https://" + url.hostname
    opener = build_opener(NoRedirect(), HTTPSHandler(context=ssl.create_default_context()))
    checks = []

    def check(path, status, predicate=lambda headers, body: True):
        actual, headers, body = get(opener, origin, path)
        passed = actual == status and predicate(headers, body)
        checks.append({"path": path, "expected": status, "actual": actual, "passed": passed})
        return headers, body, passed

    def has_security(headers, body):
        return ("CommonWealth Collective" in body.decode("utf-8", "replace") and
                headers.get("Strict-Transport-Security", "").startswith("max-age=") and
                headers.get("X-Content-Type-Options", "").lower() == "nosniff" and
                headers.get("X-Frame-Options", "").upper() == "DENY" and
                "frame-ancestors 'none'" in headers.get("Content-Security-Policy", "") and
                "noindex" in headers.get("X-Robots-Tag", "").lower())

    _, html, passed = check("/", 200, has_security)
    if passed:
        assets = Assets()
        assets.feed(html.decode("utf-8", "replace"))
        checks.append({"path": "local asset discovery", "passed": bool(assets.paths)})
        for path in assets.paths:
            check(path, 200, lambda h, b: bool(b) and "text/html" not in h.get("content-type", ""))

    def json_check(keys):
        def validate(headers, body):
            try:
                value = json.loads(body)
                return (isinstance(value, dict) and all(k in value for k in keys)
                        and "no-store" in headers.get("cache-control", "").lower())
            except (ValueError, TypeError):
                return False
        return validate

    check("/healthz", 200, lambda h, b: json.loads(b).get("status") == "ok")
    check("/readyz", 200, lambda h, b: json.loads(b).get("status") == "ready")
    check("/api/public/announcements", 200, json_check(["announcements"]))
    check("/api/public/events", 200, json_check(["upcoming", "past"]))
    check("/api/public/organizations", 200, json_check(["organizations"]))
    check("/api/me", 401)
    check("/api/activities", 401)
    check("/api/agreements", 401)
    check("/api/certifications/example", 401)
    check("/api/certifications/2026-01", 401)
    check("/api/forum", 401)
    check("/api/member/meetings", 401, lambda h, b: "no-store" in h.get("cache-control", "").lower())
    check("/api/admin/dashboard", 404)
    check("/api/admin", 404)
    check("/.env", 404)
    return checks


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin")
    args = parser.parse_args()
    try:
        checks = run(args.origin)
        print(json.dumps(checks, indent=2))
        sys.exit(0 if all(item["passed"] for item in checks) else 1)
    except (OSError, ValueError, TypeError) as exc:
        print(f"Preview smoke test failed: {exc}", file=sys.stderr)
        sys.exit(1)
