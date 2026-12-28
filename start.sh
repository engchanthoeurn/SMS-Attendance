#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "============================================================"
echo "  SMS-Attendance — Student Management & Smart QR Attendance"
echo "============================================================"
PORT="${PORT:-8088}"
echo "Starting SMS-Attendance at http://localhost:${PORT} ..."
python3 server.py
