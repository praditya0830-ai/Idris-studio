#!/usr/bin/env python3
"""A mock solver for the Studio live-activity feed (Bagian 5), so the panel can be opened and clicked with no AI
and no solver. It serves studio/index.html and replays tests/fixtures/design-job-events.json:

    python3 tests/feed-mock-server.py 4173        # then open http://127.0.0.1:4173/

GET / redirects to /index.html?ws&api=<same origin>, so the Studio talks to this server and not to the deployed one.
Every number it returns comes from the fixture; nothing here is measured.
"""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FIXTURE = json.load(open(os.path.join(HERE, "fixtures", "design-job-events.json"), encoding="utf-8"))
JOB = {"id": "feed-1", "started": time.time(), "served": 0, "build_at": None, "stopped": False}
# P2 (14 Dec 2026): the card must stop on an end state the solver can really send. The mode is set with
# GET /__mode?value=ai_unavailable (or failed) before a job is started, and the job then ends in that state with a
# deliberately technical error text, so a spec can check that the page shows the human sentence and not that text.
MODE = {"value": ""}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path, ctype):
        body = open(path, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/":
            self.send_response(302)
            self.send_header("Location", "/index.html?ws")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if u.path in ("/index.html", "/studio/index.html"):
            # the fixture talks to this same origin, so no query string or proxy host has to be guessed
            html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
            html = html.replace("(qs.get('api') || 'https://idris-ai-rwd6.onrender.com')", "(qs.get('api') || '')")
            body = html.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        # the page checks these on its own origin when it loads; the fixture has no engine, so they answer plainly
        if u.path in ("/health", "/references", "/references/status", "/design-methods", "/ai/usage"):
            return self._json(200, {"success": True, "ok": True, "health": "ok", "references": [], "methods": [],
                                    "status": "unknown", "usage": {"today": 0, "limit": None}})
        if u.path == "/favicon.ico":
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if u.path == f"/design/job/{JOB['id']}/events":
            after = int((parse_qs(u.query).get("after") or ["0"])[0])
            batch = next((b for b in FIXTURE["batches"] if b["after"] == after), None)
            if batch is None:
                batch = {"events": [], "next_after": max(b["next_after"] for b in FIXTURE["batches"])}
            return self._json(200, {"success": True, "job_id": JOB["id"], "events": batch["events"],
                                    "next_after": batch["next_after"], "status": "running"})
        if u.path == "/__mode":
            MODE["value"] = (parse_qs(u.query).get("value") or [""])[0]
            return self._json(200, {"success": True, "mode": MODE["value"]})
        if u.path == f"/design/job/{JOB['id']}":
            JOB["served"] += 1
            elapsed = round(time.time() - JOB["started"], 1)
            result = json.loads(json.dumps(FIXTURE["result"]))
            body = {"success": True, "job_id": JOB["id"], "elapsed_s": elapsed}
            if MODE["value"] == "ai_unavailable":
                body.update({"status": "ai_unavailable", "error": "LLMError: provider returned HTTP 401: "
                             "{\"type\":\"error\",\"error\":{\"type\":\"authentication_error\"}}"})
                return self._json(200, body)
            if MODE["value"] == "failed":
                body.update({"status": "failed", "job_reason": "the kernel refused the fillet radius"})
                return self._json(200, body)
            if JOB["stopped"]:
                body.update({"status": "done", "stopped": True, "result": dict(result, stopped=True)})
                return self._json(200, body)
            if JOB["build_at"] is not None:
                b = FIXTURE["built"]
                row = result["variants"][b["index"] - 1]
                row.update({"built": True, "rung": b["rung"], "mass_g": b["mass_g"], "dfm": b["dfm"], "cad": b["cad"]})
            if JOB["served"] >= 12:
                body.update({"status": "done", "result": result})
            else:
                body.update({"status": "running", "result": result, "stage": "variants"})
            return self._json(200, body)
        # everything else the page asks for (kernel/, icons, …) is served from the Studio folder, so the browser
        # does not log a 404 that has nothing to do with the fixture
        rel = u.path.lstrip("/")
        full = os.path.normpath(os.path.join(ROOT, rel))
        if rel and full.startswith(ROOT + os.sep) and os.path.isfile(full):
            ctype = "text/html; charset=utf-8" if full.endswith(".html") else \
                "application/javascript" if full.endswith((".js", ".mjs")) else \
                "application/wasm" if full.endswith(".wasm") else \
                "image/svg+xml" if full.endswith(".svg") else \
                "application/octet-stream" if full.endswith((".data", ".bin")) else \
                "text/css" if full.endswith(".css") else "application/octet-stream"
            return self._file(full, ctype)
        self._json(404, {"success": False, "error": "unknown endpoint"})

    def do_POST(self):
        u = urlparse(self.path)
        n = int(self.headers.get("Content-Length") or 0)
        try:
            params = json.loads(self.rfile.read(n).decode() or "{}") if n else {}
        except ValueError:
            params = {}
        if u.path == "/design/job":
            JOB.update(started=time.time(), served=0, build_at=None, stopped=False)
            return self._json(200, {"success": True, "job_id": JOB["id"], "estimate": {"estimate_s": 180}})
        if u.path == f"/design/job/{JOB['id']}/build":
            JOB["build_at"] = time.time()
            return self._json(202, {"success": True, "job_id": JOB["id"], "building": params.get("VARIANT")})
        if u.path == f"/design/job/{JOB['id']}/stop":
            JOB["stopped"] = True
            return self._json(200, {"success": True, "job_id": JOB["id"], "stopped": True})
        self._json(404, {"success": False, "error": "unknown endpoint"})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 4173
    print(f"mock solver on 0.0.0.0:{port}")
    ThreadingHTTPServer(("0.0.0.0", port), H).serve_forever()
