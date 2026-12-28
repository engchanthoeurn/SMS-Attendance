"""
SMS-Attendance — Vercel Python Serverless Function Entrypoint
Routes all /api/* requests (Auth, Sync, QR+GPS Geofencing, Offline QR SVG, RBAC)
to the unified SMS-Attendance HTTP handler using writable /tmp SQLite storage.
"""

import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

# Ensure Vercel mode uses writable /tmp storage before importing server
os.environ.setdefault("VERCEL", "1")

import server

# Initialize schema, RBAC roles/permissions & default MoEYS seed data on cold start
server.init_db()


class handler(server.MediaDownloaderHandler):
    """Vercel @vercel/python BaseHTTPRequestHandler entrypoint."""

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
