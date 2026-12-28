"""
SMS-Attendance — Vercel Python Serverless Function Entrypoint
Routes all /api/* requests (Auth, Sync, QR+GPS Geofencing, Offline QR SVG, RBAC)
to the unified SMS-Attendance HTTP handler using writable /tmp SQLite storage.
"""

import os
import sys
import urllib.parse

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

# Ensure Vercel mode uses writable temp storage before importing server
os.environ.setdefault("VERCEL", "1")

import server

# Initialize schema, RBAC roles/permissions & default MoEYS seed data on cold start
server.init_db()


class handler(server.MediaDownloaderHandler):
    """Vercel @vercel/python BaseHTTPRequestHandler entrypoint."""

    def _restore_original_path(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        route = None

        if "__route" in qs and qs["__route"]:
            route = qs.pop("__route")[0]
        elif parsed.path in ("/api/index.py", "/api/index"):
            orig = (
                self.headers.get("x-vercel-original-url")
                or self.headers.get("x-original-url")
                or self.headers.get("x-invoke-path")
                or ""
            )
            if orig:
                route = urllib.parse.urlparse(orig).path

        if route:
            if not route.startswith("/"):
                route = "/" + route
            clean_query = urllib.parse.urlencode(qs, doseq=True)
            self.path = f"{route}?{clean_query}" if clean_query else route

    def do_GET(self):
        server.init_db()
        self._restore_original_path()
        return super().do_GET()

    def do_POST(self):
        server.init_db()
        self._restore_original_path()
        return super().do_POST()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
