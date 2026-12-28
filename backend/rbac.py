"""
SMS-Attendance — RBAC Login Controller, Permission Middleware,
Signed QR Token Engine & GPS Geofencing (Haversine) Module.
"""

import datetime
import hashlib
import hmac
import math
import sqlite3
from typing import Dict, List, Optional, Tuple

SYSTEM_NAME = "SMS-Attendance"
QR_SECRET_KEY = "SMS_ATTENDANCE_MOEYS_CAMBODIA_2026_SECRET"

# ============================================================================
# ROLE-BASED ACCESS CONTROL (RBAC) MATRIX
# ============================================================================
ROLES_META: Dict[str, Dict[str, str]] = {
    "superadmin": {
        "code": "superadmin",
        "name_kh": "អ្នកគ្រប់គ្រងប្រព័ន្ធជាន់ខ្ពស់",
        "name_en": "Super Administrator",
        "badge_color": "#1E3A8A",
    },
    "director": {
        "code": "director",
        "name_kh": "នាយកសាលា",
        "name_en": "School Director",
        "badge_color": "#0F766E",
    },
    "admin": {
        "code": "admin",
        "name_kh": "រដ្ឋបាលសាលា",
        "name_en": "School Admin Staff",
        "badge_color": "#3B6CA8",
    },
    "user": {
        "code": "user",
        "name_kh": "គ្រូបន្ទុកថ្នាក់",
        "name_en": "Homeroom Teacher",
        "badge_color": "#2E7D63",
    },
    "monitor": {
        "code": "monitor",
        "name_kh": "ប្រធានថ្នាក់",
        "name_en": "Class Monitor",
        "badge_color": "#B88635",
    },
}

PERMISSIONS_LIST: List[Dict[str, str]] = [
    {"code": "dashboard.view", "module": "Dashboard", "kh": "មើលផ្ទាំងគ្រប់គ្រងទូទៅ", "en": "View Dashboard"},
    {"code": "students.view", "module": "Students", "kh": "មើលបញ្ជីសិស្ស", "en": "View Students"},
    {"code": "students.manage", "module": "Students", "kh": "បន្ថែម/កែ/លុបសិស្ស", "en": "Manage Students"},
    {"code": "students.qrcard", "module": "Students", "kh": "បង្កើត & ព្រីនកាត QR", "en": "Print QR ID Cards"},
    {"code": "attendance.daily", "module": "Attendance", "kh": "កត់ត្រាវត្តមានប្រចាំថ្ងៃ", "en": "Daily Attendance"},
    {"code": "attendance.qr_scan", "module": "Attendance", "kh": "ស្កេន QR វត្តមាន (Geofence)", "en": "QR Attendance Scan"},
    {"code": "attendance.reports", "module": "Attendance", "kh": "របាយការណ៍វត្តមានក្រសួង (ខែ/ត្រីមាស/ឆមាស/ឆ្នាំ)", "en": "MoEYS Attendance Reports"},
    {"code": "geofence.manage", "module": "Security", "kh": "កំណត់រង្វង់ GPS & ម៉ោងសិក្សា", "en": "Manage GPS Geofence"},
    {"code": "subjects.manage", "module": "Exams", "kh": "គ្រប់គ្រងមុខវិជ្ជា & មេគុណ", "en": "Manage Subjects"},
    {"code": "exams.input", "module": "Exams", "kh": "បញ្ចូលពិន្ទុប្រឡង", "en": "Enter Exam Scores"},
    {"code": "exams.lock", "module": "Exams", "kh": "ចាក់សោ/ដោះសោវគ្គពិន្ទុ", "en": "Lock Exam Periods"},
    {"code": "scores.attendance_link", "module": "Scores", "kh": "ភ្ជាប់តារាងវត្តមាន & បូកដកពិន្ទុ", "en": "Attendance-Score Linkage"},
    {"code": "results.reports", "module": "Results", "kh": "ព្រីនលទ្ធផល & តារាងកិត្តិយស", "en": "Print Results & Bulletins"},
    {"code": "data.backup", "module": "Data", "kh": "នាំចេញ/នាំចូល & បម្រុងទុក", "en": "Backup & Export Data"},
    {"code": "users.manage", "module": "RBAC", "kh": "គ្រប់គ្រងគណនី & សិទ្ធិប្រើប្រាស់", "en": "Manage Users & RBAC"},
    {"code": "monitors.manage", "module": "RBAC", "kh": "គ្រប់គ្រងគណនីប្រធានថ្នាក់", "en": "Manage Class Monitors"},
    {"code": "settings.manage", "module": "Settings", "kh": "កំណត់ឈ្មោះសាលា Logo & ពណ៌", "en": "Manage School Settings"},
    {"code": "audit.view", "module": "Security", "kh": "មើលកំណត់ត្រាសុវត្ថិភាព (Audit)", "en": "View Security Audit Logs"},
]

ALL_PERM_CODES = [p["code"] for p in PERMISSIONS_LIST]

ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "superadmin": ALL_PERM_CODES,
    "director": [
        "dashboard.view", "students.view", "students.qrcard",
        "attendance.reports", "scores.attendance_link", "results.reports",
        "data.backup", "audit.view",
    ],
    "admin": [
        "dashboard.view", "students.view", "students.manage", "students.qrcard",
        "attendance.daily", "attendance.qr_scan", "attendance.reports",
        "geofence.manage", "subjects.manage", "exams.input", "exams.lock",
        "scores.attendance_link", "results.reports", "data.backup",
        "users.manage", "monitors.manage", "settings.manage", "audit.view",
    ],
    "user": [
        "dashboard.view", "students.view", "students.manage", "students.qrcard",
        "attendance.daily", "attendance.qr_scan", "attendance.reports",
        "geofence.manage", "subjects.manage", "exams.input", "exams.lock",
        "scores.attendance_link", "results.reports", "data.backup",
        "monitors.manage", "settings.manage",
    ],
    "monitor": [
        "attendance.daily", "attendance.qr_scan", "exams.input",
    ],
}


def get_role_permissions(role: str) -> List[str]:
    return list(ROLE_PERMISSIONS.get(role, []))


def has_permission(role: str, perm_code: str) -> bool:
    return perm_code in ROLE_PERMISSIONS.get(role, [])


# ============================================================================
# DATABASE INITIALIZATION FOR SMS-ATTENDANCE TABLES
# ============================================================================
def init_sms_attendance_tables(db_path: str) -> None:
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Normalized RBAC tables
    cur.execute("""
        CREATE TABLE IF NOT EXISTS roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE NOT NULL,
            name_kh TEXT NOT NULL,
            name_en TEXT NOT NULL
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS permissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE NOT NULL,
            module TEXT NOT NULL,
            description_kh TEXT NOT NULL,
            description_en TEXT NOT NULL
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS role_permissions (
            role_code TEXT NOT NULL,
            permission_code TEXT NOT NULL,
            PRIMARY KEY (role_code, permission_code)
        )
    """)

    # Smart QR Attendance Logs (with Check-In / Check-Out & GPS Geofencing Proof)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS attendance_qr_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_username TEXT NOT NULL,
            student_id TEXT NOT NULL,
            student_code TEXT DEFAULT '',
            student_name TEXT DEFAULT '',
            attendance_date TEXT NOT NULL,
            session_key TEXT NOT NULL,
            action_type TEXT NOT NULL,
            status TEXT NOT NULL,
            scan_time TEXT NOT NULL,
            scan_method TEXT DEFAULT 'qr',
            qr_token_used TEXT DEFAULT '',
            gps_lat REAL DEFAULT NULL,
            gps_lng REAL DEFAULT NULL,
            distance_meters REAL DEFAULT NULL,
            geofence_verified INTEGER DEFAULT 0,
            recorded_by TEXT NOT NULL,
            note TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)

    # Security & Login Audit Logs
    cur.execute("""
        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT DEFAULT '',
            role TEXT DEFAULT '',
            action TEXT NOT NULL,
            resource TEXT DEFAULT '',
            details TEXT DEFAULT '',
            ip_address TEXT DEFAULT '',
            status TEXT DEFAULT 'allowed',
            created_at TEXT NOT NULL
        )
    """)

    # Helpful indexes
    cur.execute("CREATE INDEX IF NOT EXISTS idx_qr_owner_date ON attendance_qr_logs (owner_username, attendance_date)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_qr_student_date ON attendance_qr_logs (student_id, attendance_date)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs (created_at)")

    # Seed roles & permissions idempotently
    for rcode, rmeta in ROLES_META.items():
        cur.execute(
            "INSERT OR IGNORE INTO roles (code, name_kh, name_en) VALUES (?, ?, ?)",
            (rcode, rmeta["name_kh"], rmeta["name_en"]),
        )
    for perm in PERMISSIONS_LIST:
        cur.execute(
            "INSERT OR IGNORE INTO permissions (code, module, description_kh, description_en) VALUES (?, ?, ?, ?)",
            (perm["code"], perm["module"], perm["kh"], perm["en"]),
        )
    for rcode, perms in ROLE_PERMISSIONS.items():
        for pcode in perms:
            cur.execute(
                "INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES (?, ?)",
                (rcode, pcode),
            )

    conn.commit()
    conn.close()


# ============================================================================
# AUDIT LOGGING HELPER
# ============================================================================
def log_audit(
    db_path: str,
    username: str,
    role: str,
    action: str,
    resource: str = "",
    details: str = "",
    ip_address: str = "",
    status: str = "allowed",
) -> None:
    try:
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO audit_logs (username, role, action, resource, details, ip_address, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                username or "",
                role or "",
                action,
                resource,
                details,
                ip_address,
                status,
                datetime.datetime.now().isoformat(timespec="seconds"),
            ),
        )
        conn.commit()
        conn.close()
    except Exception:
        pass


# ============================================================================
# GPS GEOFENCING (HAVERSINE DISTANCE FORMULA IN METERS)
# ============================================================================
def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance between two GPS coordinates in meters."""
    r = 6371000.0  # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(r * c, 1)


def verify_geofence(
    gps_lat: Optional[float],
    gps_lng: Optional[float],
    school_lat: Optional[float],
    school_lng: Optional[float],
    radius_m: float,
    enabled: bool = True,
) -> Tuple[bool, Optional[float], str]:
    """
    Validate whether scanner GPS coordinates lie within the allowed school circle.
    Returns (allowed, distance_meters, message_kh).
    """
    if not enabled:
        return True, None, "Geofencing ត្រូវបានបិទ (Allow)"

    if school_lat is None or school_lng is None:
        return True, None, "មិនទាន់កំណត់កូអរដោនេសាលា"

    if gps_lat is None or gps_lng is None:
        return (
            False,
            None,
            "មិនអាចចាប់ទីតាំង GPS បានទេ! សូមបើកសេវាទីតាំង (Location/GPS) ដើម្បីបញ្ជាក់ថាអ្នកកំពុងស្ថិតក្នុងបរិវេណសាលា។",
        )

    dist = haversine_meters(float(gps_lat), float(gps_lng), float(school_lat), float(school_lng))
    if dist > float(radius_m):
        return (
            False,
            dist,
            f"ហាមឃាត់ការស្កេនក្រៅបរិវេណសាលា! ទីតាំងបច្ចុប្បន្ននៅចម្ងាយ {dist:.0f} ម៉ែត្រ លើសរង្វង់អនុញ្ញាត ({int(radius_m)} ម៉ែត្រ)។",
        )

    return True, dist, f"ស្ថិតក្នុងបរិវេណសាលា ({dist:.0f}m / {int(radius_m)}m)"


# ============================================================================
# SIGNED QR TOKEN HELPERS & SCHEDULE STATUS CLASSIFICATION
# ============================================================================
def generate_qr_signature(student_code: str) -> str:
    digest = hmac.new(
        QR_SECRET_KEY.encode("utf-8"),
        str(student_code).strip().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return digest[:10].upper()


def parse_time_minutes(hhmm: str, default_mins: int) -> int:
    try:
        parts = str(hhmm).strip().split(":")
        return int(parts[0]) * 60 + int(parts[1])
    except Exception:
        return default_mins


def classify_scan_status(
    action_type: str,
    session_key: str,
    now_dt: datetime.datetime,
    schedule: Dict[str, any],
) -> str:
    """
    Classify QR scan into:
      - check_in:  'present' (on time) | 'late' (after start + grace)
      - check_out: 'checkout' (normal) | 'early_leave' (before end - early_leave_minutes)
    """
    now_mins = now_dt.hour * 60 + now_dt.minute
    grace = int(schedule.get("graceMinutes", 15) or 15)
    early_min = int(schedule.get("earlyLeaveMinutes", 15) or 15)

    if session_key == "afternoon":
        start_m = parse_time_minutes(schedule.get("afternoonStart", "13:00"), 13 * 60)
        end_m = parse_time_minutes(schedule.get("afternoonEnd", "17:00"), 17 * 60)
    else:
        start_m = parse_time_minutes(schedule.get("morningStart", "07:00"), 7 * 60)
        end_m = parse_time_minutes(schedule.get("morningEnd", "11:00"), 11 * 60)

    if action_type == "check_out":
        if now_mins < (end_m - early_min):
            return "early_leave"
        return "checkout"
    else:
        if now_mins > (start_m + grace):
            return "late"
        return "present"
