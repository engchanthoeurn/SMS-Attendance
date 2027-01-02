"""
SMS-Attendance — Full-Featured Enterprise Telegram Bot Engine (@sms_scan_bot v2.0)
Zero external dependencies (Python 3 standard library only).

Provides 100% feature parity with all 8 modules of SMS-Attendance directly inside Telegram:
  1. Dashboard & Daily Summary (/start, /menu, /today, /absent)
  2. Student Management & Rosters (/student, /search, /list, /rooms, /agestats, /addstudent, /export)
  3. Instant Printable QR Student ID Cards (/card <ID>, /cards <room>) — embedded offline ISO-18004 SVG QR!
  4. Smart QR + GPS Geofencing Attendance (/scan, /mark, /geofence, live Telegram GPS pin check)
  5. Exams, Scorecards & MoEYS Score Linkage (/score, /bulletin, /top, /scorelink, /subjects)
  6. Official MoEYS Reports (/report [month|quarter|semester|year]) — downloadable A4 HTML + Excel CSV
  7. Parent & Director Real-Time Alerts (/subscribe, /unsubscribe, /chatid)
  8. Security RBAC, Audit Trail & Full JSON Backup (/rbac, /audit, /backup)
"""

import datetime
import hashlib
import html
import json
import os
import re
import sqlite3
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections import Counter

from backend.qr_svg import generate_qr_svg
from backend.rbac import (
    PERMISSIONS_LIST,
    ROLE_PERMISSIONS,
    ROLES_META,
    SYSTEM_NAME,
    classify_scan_status,
    log_audit,
    verify_geofence,
)

DEFAULT_WEB_APP_URL = os.environ.get("APP_PUBLIC_URL", "https://sms-attendance-vert.vercel.app").rstrip("/")
BOT_USERNAME = os.environ.get("TELEGRAM_BOT_USERNAME", "sms_scan_bot").lstrip("@")
QR_SECRET_SALT = os.environ.get("QR_SECRET_KEY", "SMS_ATTENDANCE_MOEYS_CAMBODIA_2026_SECRET")


# =============================================================================
# 1. ENVIRONMENT, DB INIT & TELEGRAM HTTP API HELPERS (JSON + MULTIPART FILES)
# =============================================================================

def _load_dotenv_if_present():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    env_path = os.path.join(base_dir, ".env")
    if not os.path.exists(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as f:
            for raw in f:
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
    except Exception:
        pass


def get_bot_token(override_token: str = "") -> str:
    if override_token and override_token.strip():
        return override_token.strip()
    _load_dotenv_if_present()
    return (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()


def get_default_chat_id(app_data: dict = None) -> str:
    _load_dotenv_if_present()
    if app_data and isinstance(app_data, dict):
        tg = (app_data.get("settings") or {}).get("telegram") or {}
        if tg.get("chatId"):
            return str(tg.get("chatId")).strip()
    return (os.environ.get("TELEGRAM_DEFAULT_CHAT_ID") or "").strip()


def init_telegram_tables(db_path: str):
    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS telegram_subscriptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chat_id TEXT NOT NULL,
            telegram_user TEXT,
            student_code TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(chat_id, student_code)
        )
    """)
    c.execute("""
        CREATE TABLE IF NOT EXISTS telegram_user_locations (
            chat_id TEXT PRIMARY KEY,
            lat REAL,
            lng REAL,
            updated_at TEXT
        )
    """)
    conn.commit()
    conn.close()


def telegram_api_call(method: str, payload: dict = None, token: str = "") -> dict:
    tok = get_bot_token(token)
    if not tok:
        return {"ok": False, "error": "TELEGRAM_BOT_TOKEN is not configured on the server."}
    url = f"https://api.telegram.org/bot{tok}/{method}"
    data = json.dumps(payload or {}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=18) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            err_body = json.loads(e.read().decode("utf-8"))
            return {"ok": False, "error": err_body.get("description", f"HTTP {e.code}"), "status": e.code}
        except Exception:
            return {"ok": False, "error": f"HTTP {e.code}", "status": e.code}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def send_telegram_message(chat_id, text: str, reply_markup: dict = None, token: str = "") -> dict:
    if not chat_id:
        return {"ok": False, "error": "Missing chat_id"}
    # Keep safely under Telegram's 4096-character limit
    if len(text) > 4000:
        text = text[:3960] + "\n...\n<i>(ប្រើ /export ដើម្បីទាញឯកសារពេញលេញ)</i>"
    payload = {
        "chat_id": str(chat_id),
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    if reply_markup:
        payload["reply_markup"] = reply_markup
    return telegram_api_call("sendMessage", payload, token=token)


def send_telegram_document(
    chat_id,
    filename: str,
    file_bytes: bytes,
    caption: str = "",
    mime_type: str = "application/octet-stream",
    reply_markup: dict = None,
    token: str = "",
) -> dict:
    """Pure-Python multipart/form-data upload to Telegram sendDocument (zero pip deps!)."""
    tok = get_bot_token(token)
    if not tok or not chat_id:
        return {"ok": False, "error": "Missing token or chat_id"}

    boundary = f"----SMSAttendanceBoundary{uuid.uuid4().hex}"
    parts = []

    def add_field(name: str, value: str):
        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{name}"\r\n\r\n'
            f"{value}\r\n".encode("utf-8")
        )

    add_field("chat_id", str(chat_id))
    if caption:
        add_field("caption", caption[:1000])
        add_field("parse_mode", "HTML")
    if reply_markup:
        add_field("reply_markup", json.dumps(reply_markup, ensure_ascii=False))

    safe_name = filename.replace('"', "").replace("\r", "").replace("\n", "")
    parts.append(
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="document"; filename="{safe_name}"\r\n'
            f"Content-Type: {mime_type}\r\n\r\n"
        ).encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    url = f"https://api.telegram.org/bot{tok}/sendDocument"
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            err_body = json.loads(e.read().decode("utf-8"))
            return {"ok": False, "error": err_body.get("description", f"HTTP {e.code}")}
        except Exception:
            return {"ok": False, "error": f"HTTP {e.code}"}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def register_bot_commands(token: str = "") -> dict:
    commands = [
        {"command": "start", "description": "ម៉ឺនុយដើមប្រព័ន្ធ SMS-Attendance"},
        {"command": "menu", "description": "បើកផ្ទាំងប៊ូតុងគ្រប់មុខងារទាំងអស់"},
        {"command": "card", "description": "ផលិតកាត QR សិស្សភ្លាមៗ (/card 0001)"},
        {"command": "cards", "description": "ផលិតកាត QR ១ បន្ទប់ A4 (/cards A1)"},
        {"command": "student", "description": "មើលប្រវត្តិរូបសិស្ស (/student 0001)"},
        {"command": "score", "description": "ទាញពិន្ទុលម្អិត ១២ មុខវិជ្ជា (/score 0001)"},
        {"command": "bulletin", "description": "ទាញព្រឹត្តិបត្រពិន្ទុ A4 (/bulletin 0001)"},
        {"command": "list", "description": "បញ្ជីឈ្មោះសិស្សតាមបន្ទប់ (/list A1)"},
        {"command": "search", "description": "ស្វែងរកសិស្សតាមឈ្មោះ/ភូមិ/សាលា"},
        {"command": "export", "description": "ទាញបញ្ជីឈ្មោះសិស្ស Excel & A4 (/export A1)"},
        {"command": "scan", "description": "ស្កេនវត្តមាន QR + GPS (/scan 0001)"},
        {"command": "mark", "description": "ស្រង់វត្តមានរហ័ស (/mark 0001 absent)"},
        {"command": "today", "description": "របាយការណ៍វត្តមានសិស្សប្រចាំថ្ងៃ"},
        {"command": "absent", "description": "បញ្ជីសិស្សអវត្តមាន/យឺត/សុំច្បាប់ថ្ងៃនេះ"},
        {"command": "rooms", "description": "ស្ថិតិសិស្សតាម ៨ បន្ទប់ (២០០ នាក់)"},
        {"command": "top", "description": "តារាងកិត្តិយស Top 10 (/top ១២ក)"},
        {"command": "scorelink", "description": "តារាងភ្ជាប់វត្តមាន-ពិន្ទុ MoEYS (Excel)"},
        {"command": "report", "description": "របាយការណ៍ស្តង់ដារក្រសួង (ខែ/ត្រីមាស/ឆ្នាំ)"},
        {"command": "agestats", "description": "ស្ថិតិសិស្សតាមអាយុ និងភេទ"},
        {"command": "subjects", "description": "តារាងមុខវិជ្ជា & មេគុណក្រសួង (១២ មុខ)"},
        {"command": "addstudent", "description": "បន្ថែមសិស្សថ្មីពី Telegram"},
        {"command": "geofence", "description": "ពិនិត្យ/កំណត់រង្វង់ GPS សាលា (150m)"},
        {"command": "rbac", "description": "មើលតារាងសិទ្ធិ RBAC (៥ តួនាទី × ១៨ សិទ្ធិ)"},
        {"command": "audit", "description": "មើលកំណត់ត្រាសុវត្ថិភាព Audit Logs"},
        {"command": "backup", "description": "ទាញឯកសារ Backup ទិន្នន័យពេញ (JSON)"},
        {"command": "subscribe", "description": "ភ្ជាប់ជូនដំណឹងអាណាព្យាបាល (/subscribe 0001)"},
        {"command": "unsubscribe", "description": "ផ្ដាច់ការជូនដំណឹង Telegram"},
        {"command": "chatid", "description": "មើលលេខ Chat ID របស់អ្នក"},
        {"command": "help", "description": "មើលសៀវភៅណែនាំពាក្យបញ្ជាទាំងអស់"},
    ]
    return telegram_api_call("setMyCommands", {"commands": commands}, token=token)


# =============================================================================
# 2. DATA ACCESS, SEARCH & MOEYS ANALYTICS ENGINE
# =============================================================================

def _load_admin_app_data(db_path: str) -> dict:
    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    c.execute("SELECT app_data FROM classroom_users WHERE username = 'admin'")
    row = c.fetchone()
    if not row:
        c.execute("SELECT app_data FROM classroom_users ORDER BY created_at ASC LIMIT 1")
        row = c.fetchone()
    conn.close()
    if not row or not row[0]:
        return {}
    try:
        return json.loads(row[0])
    except Exception:
        return {}


def _save_admin_app_data(db_path: str, app_data: dict):
    app_data["_updatedAt"] = int(datetime.datetime.now().timestamp() * 1000)
    app_data.pop("_isSeedData", None)
    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    c.execute(
        "UPDATE classroom_users SET app_data = ? WHERE username = 'admin'",
        (json.dumps(app_data, ensure_ascii=False),),
    )
    conn.commit()
    conn.close()


def _build_qr_payload(st: dict) -> str:
    code = str(st.get("studentId") or st.get("id") or "0000").strip().upper()
    # Deterministic 32-bit FNV-1a signature matching frontend buildStudentQrPayload() & server.py /api/qr/scan
    # Pure Alphanumeric "SMS1:<code>:<8-HEX>" -> encodes into chunky 21x21 QR Version 1-M for instant scan!
    h = 2166136261
    for ch in (code + "|SMS_ATT_2026"):
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    sig = f"{h:08X}"
    return f"SMS1:{code}:{sig}"


def _find_student(app_data: dict, query: str):
    q = (query or "").strip()
    if not q:
        return None
    if q.startswith("SMS1:"):
        parts = q.split(":")
        if len(parts) >= 2:
            q = parts[1].strip()
    elif q.startswith("SMS-ATT|"):
        parts = q.split("|")
        if len(parts) >= 3:
            q = parts[2].strip()
    q_low = q.lower()
    students = app_data.get("students") or []
    for st in students:
        if str(st.get("studentId", "")).strip().lower() == q_low or str(st.get("id", "")).strip().lower() == q_low:
            return st
    for st in students:
        if q_low in str(st.get("nameKh", "")).lower() or q_low in str(st.get("nameEn", "")).lower():
            return st
    return None


def _filter_students_by_room(app_data: dict, room_query: str):
    students = app_data.get("students") or []
    rq = (room_query or "").strip().lower()
    if not rq or rq in ("all", "ទាំងអស់"):
        return students, "គ្រប់បន្ទប់ទាំងអស់"
    matched = []
    for st in students:
        hay = f"{st.get('grade', '')} {st.get('className', '')} {st.get('room', '')}".lower()
        if rq in hay:
            matched.append(st)
    label = f"{matched[0].get('className', '')} ({matched[0].get('room', '')})" if matched else room_query
    return matched, label


def _compute_student_att_and_score(app_data: dict, st: dict) -> dict:
    sid = st.get("id", "")
    att = app_data.get("attendance") or {}
    present = absent = permission = late = early = 0
    for _, day_rec in att.items():
        if not isinstance(day_rec, dict):
            continue
        for sess in ("morning", "afternoon"):
            val = (day_rec.get(sess) or {}).get(sid)
            if val == "present":
                present += 1
            elif val == "absent":
                absent += 1
            elif val == "permission":
                permission += 1
            elif val == "late":
                late += 1
            elif val == "early_leave":
                early += 1

    policy = (app_data.get("settings") or {}).get("scorePolicy") or {}
    bonus_full = float(policy.get("fullAttendanceBonus", 1.0))
    d_abs = float(policy.get("absentPenalty", 1.0))
    d_perm = float(policy.get("permissionPenalty", 0.25))
    d_late = float(policy.get("latePenalty", 0.5))
    d_early = float(policy.get("earlyLeavePenalty", 0.5))

    if absent == 0 and permission == 0 and late == 0 and early == 0:
        adj = bonus_full
    else:
        adj = -(absent * d_abs + permission * d_perm + late * d_late + early * d_early)

    subjects = app_data.get("subjects") or []
    st_exams = (app_data.get("exams") or {}).get(sid) or {}
    raw_total = 0.0
    total_coef = 0.0
    subject_rows = []
    for subj in subjects:
        name = subj.get("name", "")
        mx = float(subj.get("maxScore", 50) or 50)
        coef = float(subj.get("coefficient", 1) or 1)
        rec = st_exams.get(name) or {}
        val = rec.get("sem1")
        if val in (None, ""):
            val = rec.get("m1")
        num_val = None
        if val not in (None, ""):
            try:
                num_val = float(val)
                raw_total += num_val
                total_coef += coef
            except Exception:
                pass
        subject_rows.append({
            "name": name,
            "score": num_val,
            "maxScore": mx,
            "coefficient": coef,
            "m1": rec.get("m1", ""),
            "m2": rec.get("m2", ""),
            "sem1": rec.get("sem1", ""),
        })

    final_total = max(0.0, raw_total + adj)
    avg = (final_total / total_coef) if total_coef > 0 else 0.0
    if total_coef <= 0:
        grade = "មិនទាន់មានពិន្ទុ"
    elif avg >= 45:
        grade = "A (ល្អប្រសើរ)"
    elif avg >= 40:
        grade = "B (ល្អណាស់)"
    elif avg >= 35:
        grade = "C (ល្អ)"
    elif avg >= 30:
        grade = "D (ល្អបង្គួរ)"
    elif avg >= 25:
        grade = "E (មធ្យម)"
    else:
        grade = "F (ខ្សោយ)"

    return {
        "present": present,
        "absent": absent,
        "permission": permission,
        "late": late,
        "early": early,
        "adjustment": round(adj, 2),
        "rawTotal": round(raw_total, 2),
        "totalCoef": round(total_coef, 2),
        "finalTotal": round(final_total, 2),
        "avg": round(avg, 2),
        "grade": grade,
        "subjects": subject_rows,
    }


def _rank_students(app_data: dict, student_list: list) -> list:
    rows = []
    for st in student_list:
        stats = _compute_student_att_and_score(app_data, st)
        rows.append({"student": st, "stats": stats})
    rows.sort(key=lambda r: (-r["stats"]["avg"], -r["stats"]["finalTotal"], str(r["student"].get("studentId", ""))))
    for idx, r in enumerate(rows, start=1):
        r["rank"] = idx
    return rows


# =============================================================================
# 3. DOCUMENT GENERATORS (PRINTABLE QR CARDS, SCORE BULLETINS, EXCEL CSV, MOEYS)
# =============================================================================

def _single_qr_card_markup(app_data: dict, st: dict) -> str:
    settings = app_data.get("settings") or {}
    school = html.escape((settings.get("schoolName") or "វិទ្យាល័យព្រះសីហនុ កំពង់ចាម").strip())
    dept = (settings.get("departmentName") or "មន្ទីរអប់រំ យុវជន និងកីឡា").strip()
    prov = (settings.get("provinceName") or "ខេត្តកំពង់ចាម").strip()
    dept_line = html.escape(dept if prov in dept else f"{dept} {prov}")
    year = html.escape((settings.get("schoolYear") or "២០២៥-២០២៦").strip().replace("-", " ~ "))
    raw_principal = (settings.get("principalName") or "").strip()
    principal = html.escape(raw_principal if raw_principal and raw_principal != "នាយកសាលា" else "........................")
    cls = html.escape(st.get("className") or settings.get("className") or "១២ក")
    room = html.escape(st.get("room") or "")
    class_line = f"ថ្នាក់ទី {cls} ({room})" if room else f"ថ្នាក់ទី {cls}"
    parents = st.get("parents") or {}

    def _khmer_visual_len(text: str) -> float:
        s = (text or "").strip()
        if not s:
            return 0.0
        cleaned = re.sub(r"\u17d2\u179a", "r", s)
        cleaned = re.sub(r"\u17d2[\u1780-\u17a2]", "", cleaned)
        cleaned = re.sub(r"[\u17b7-\u17bd\u17c6\u17c9-\u17d1\u17d3\u17dd]", "", cleaned)
        units = 0.0
        for ch in cleaned:
            if ch == " ":
                units += 0.38
            elif ch == "r":
                units += 0.45
            elif ("\u17b6" == ch) or ("\u17be" <= ch <= "\u17c5") or ch in ("\u17c7", "\u17c8"):
                units += 0.55
            elif ch.isascii():
                units += 0.55
            else:
                units += 1.0
        return round(units, 1)

    def _fit_pt(text: str, base_pt: float, min_pt: float, thresh: float) -> float:
        v = _khmer_visual_len(text)
        if v <= thresh:
            return base_pt
        return max(min_pt, round(base_pt * (thresh / v), 1))

    father = (parents.get("fatherName") or "-").strip()
    mother = (parents.get("motherName") or "-").strip()
    name_kh = (st.get("nameKh") or "-").strip()
    gender = (st.get("gender") or "-").strip()
    pob = (st.get("pob") or st.get("birthPlace") or st.get("address") or "ខេត្តកំពង់ចាម").strip()
    cur_addr = (st.get("address") or st.get("currentAddress") or st.get("pob") or st.get("birthPlace") or "ខេត្តកំពង់ចាម").strip()

    name_pt = _fit_pt(f"គោត្តនាម នាម ៖ {name_kh} ភេទ ៖ {gender}", 7.8, 6.4, 24)
    name_moul_pt = _fit_pt(f"គោត្តនាម នាម ៖ {name_kh} ភេទ ៖ {gender}", 8.2, 6.6, 24)
    pob_pt = _fit_pt(f"ទីកន្លែងកំណើត ៖ {pob}", 7.6, 6.0, 25)
    addr_pt = _fit_pt(f"អាសយដ្ឋានបច្ចុប្បន្ន ៖ {cur_addr}", 7.5, 5.8, 26)
    parents_pt = _fit_pt(f"ឪពុកឈ្មោះ ៖ {father}  ម្តាយឈ្មោះ ៖ {mother}", 7.6, 5.9, 25)
    as_student_full = f"ជាសិស្ស {school}"
    as_student_pt = _fit_pt(as_student_full, 6.9, 5.8, 19)
    as_vlen = _khmer_visual_len(as_student_full)
    as_student_sx = max(0.84, round(20.0 / as_vlen, 2)) if as_vlen > 20.0 else 1.0
    princ_pt = _fit_pt(principal, 7.6, 6.0, 15)
    dept_pt = _fit_pt(dept_line, 6.0, 5.2, 26)
    class_pt = _fit_pt(class_line, 6.8, 5.8, 15)

    today = datetime.date.today()
    solar_months = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"]
    kh_digits = str.maketrans("0123456789", "០១២៣៤៥៦៧៨៩")
    raw_dob = str(st.get("dob") or "").strip()
    dob_fmt = raw_dob or "—"
    if len(raw_dob) >= 10 and raw_dob[4:5] == "-" and raw_dob[7:8] == "-":
        try:
            yy_d, mm_d, dd_d = raw_dob[:4], int(raw_dob[5:7]), int(raw_dob[8:10])
            dob_fmt = f"{dd_d:02d} {solar_months[max(0, min(11, mm_d - 1))]} {yy_d}".translate(kh_digits)
        except Exception:
            pass
    solar_line = f"{prov.replace('ខេត្ត', '').strip()} ថ្ងៃទី{today.day:02d} ខែ{solar_months[today.month - 1]} ឆ្នាំ{today.year}".translate(kh_digits)
    lunar_line = f"ថ្ងៃទី{today.day:02d} ខែ{solar_months[today.month - 1]} ព.ស.{today.year + 543}".translate(kh_digits)
    lunar_sx = max(0.76, round(38.5 / len(lunar_line), 2)) if len(lunar_line) > 38 else 1.0
    solar_sx = max(0.86, round(31 / len(solar_line), 2)) if len(solar_line) > 31 else 1.0

    logo_src = settings.get("schoolLogo") or f"{DEFAULT_WEB_APP_URL}/Logo.png"
    wm_src = settings.get("cardBgLogo") or logo_src
    try:
        wm_opacity = max(0.0, min(0.35, float(settings.get("cardBgOpacity", 12)) / 100.0))
    except Exception:
        wm_opacity = 0.12
    stamp_src = settings.get("cardStamp") or ""
    sig_src = settings.get("cardSignature") or ""

    qr_payload = _build_qr_payload(st)
    qr_svg = generate_qr_svg(qr_payload, quiet_zone=4, fg="#000000")
    avatar_url = f"{DEFAULT_WEB_APP_URL}/images/{'avatar-girl.png' if gender == 'ស្រី' else 'avatar-boy.png'}"
    photo_src = st.get("photo") or avatar_url
    obj_fit = "cover" if st.get("photo") else "contain"

    wm_html = (
        f'<img src="{wm_src}" alt="" style="position:absolute;top:56%;left:50%;transform:translate(-50%,-50%);width:39mm;height:39mm;object-fit:contain;border-radius:50%;opacity:{wm_opacity:.2f};pointer-events:none;z-index:0;">'
        if wm_opacity > 0 else ""
    )
    stamp_html = (
        f'<img src="{stamp_src}" alt="Stamp" style="position:absolute;left:-4.0mm;bottom:0.2mm;width:21.5mm;height:21.5mm;object-fit:contain;opacity:0.82;pointer-events:none;z-index:2;mix-blend-mode:multiply;">'
        if stamp_src else ""
    )
    sig_html = (
        f'<img src="{sig_src}" alt="Signature" style="position:absolute;right:2.8mm;bottom:2.8mm;width:17.5mm;height:8.4mm;object-fit:contain;pointer-events:none;z-index:3;mix-blend-mode:multiply;">'
        if sig_src else ""
    )
    as_sx_css = f"transform:scaleX({as_student_sx});transform-origin:center;" if as_student_sx < 1 else ""
    lunar_sx_css = f"transform:scaleX({lunar_sx});transform-origin:center;" if lunar_sx < 1 else ""
    solar_sx_css = f"transform:scaleX({solar_sx});transform-origin:center;" if solar_sx < 1 else ""

    return f"""
    <div class="scard">
      {wm_html}
      <div class="sc-head">
        <div class="sc-logo"><img src="{logo_src}" alt="Logo"></div>
        <div class="sc-htxt">
          <div class="sc-kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div class="sc-motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          <div style="text-align:center;line-height:0;margin:0.28mm auto 0.35mm;"><img src="{DEFAULT_WEB_APP_URL}/images/tacteing-divider.png" alt="Tacteing" style="width:16.5mm;max-width:65%;height:auto;display:inline-block;"></div>
          <div class="sc-dept" style="font-size:{dept_pt}pt;">{dept_line}</div>
        </div>
      </div>
      <div class="sc-title-row">
        <div class="sc-title-left">
          <div class="sc-title">បណ្ណសម្គាល់ខ្លួនសិស្ស</div>
          <div class="sc-sub">ឆ្នាំសិក្សា {year}</div>
          <div class="sc-cls" style="font-size:{class_pt}pt;">{class_line}</div>
        </div>
        <div class="sc-qrbox">
          <div class="sc-qr">{qr_svg}</div>
          <div class="sc-qrlabel">SMS-ATT QR</div>
        </div>
      </div>
      <div class="sc-info">
        <div style="display:flex;justify-content:space-between;white-space:nowrap;font-size:{name_pt}pt;padding-top:0.2mm;">
          <span>គោត្តនាម នាម ៖ <span class="blue-moul" style="font-size:{name_moul_pt}pt;">{html.escape(name_kh)}</span></span>
          <span>ភេទ ៖ <b>{html.escape(gender)}</b></span>
        </div>
        <div style="white-space:nowrap;">ថ្ងៃខែឆ្នាំកំណើត ៖ <b>{html.escape(dob_fmt)}</b></div>
        <div style="white-space:nowrap;font-size:{pob_pt}pt;">ទីកន្លែងកំណើត ៖ <b>{html.escape(pob)}</b></div>
        <div style="white-space:nowrap;font-size:{addr_pt}pt;">អាសយដ្ឋានបច្ចុប្បន្ន ៖ <b>{html.escape(cur_addr)}</b></div>
        <div style="white-space:nowrap;font-size:{parents_pt}pt;">ឪពុកឈ្មោះ ៖ <b>{html.escape(father)}</b> &nbsp;ម្តាយឈ្មោះ ៖ <b>{html.escape(mother)}</b></div>
      </div>
      <div class="sc-bottom">
        <div class="sc-pwrap">
          <div class="sc-id">ID:{html.escape(str(st.get('studentId', '')))}</div>
          <div class="sc-photo"><img src="{photo_src}" style="object-fit:{obj_fit};" alt="Photo"></div>
        </div>
        <div class="sc-sign">
          {stamp_html}
          {sig_html}
          <div style="position:relative;z-index:1;overflow:visible;">
            <div class="sc-asstud" style="font-size:{as_student_pt}pt;"><span style="display:inline-block;white-space:nowrap;{as_sx_css}">ជាសិស្ស <span class="green-moul">{school}</span></span></div>
            <div class="sc-date"><span style="display:inline-block;white-space:nowrap;{lunar_sx_css}">{lunar_line}</span></div>
            <div class="sc-date-solar"><span style="display:inline-block;white-space:nowrap;{solar_sx_css}">{solar_line}</span></div>
            <div class="sc-dir">នាយកសាលា</div>
            <div class="sc-princ" style="font-size:{princ_pt}pt;">{principal}</div>
          </div>
        </div>
      </div>
    </div>"""


def generate_printable_qr_cards_html(app_data: dict, students: list, title: str) -> bytes:
    cards = "\n".join(_single_qr_card_markup(app_data, st) for st in students)
    doc = f"""<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>{html.escape(title)} — {SYSTEM_NAME}</title>
<link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  @page {{ size: A4 portrait; margin: 8mm; }}
  * {{ box-sizing: border-box; }}
  body {{ font-family: 'Siemreap', sans-serif; background: #f1f5f9; margin: 0; padding: 14px; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  .toolbar {{ max-width: 210mm; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; background: #1e3a8a; color: #fff; padding: 10px 16px; border-radius: 10px; }}
  .toolbar h2 {{ margin: 0; font-family: 'Moul', serif; font-weight: 400; font-size: 1rem; }}
  .toolbar button {{ background: #f59e0b; color: #111827; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-family: inherit; }}
  .sheet {{ max-width: 210mm; margin: 0 auto; display: grid; grid-template-columns: repeat(3, 63mm); gap: 4mm; justify-content: center; }}
  .scard {{ position: relative; width: 63mm; height: 88mm; background: #fff; border: 0.65mm solid #1565c0; border-radius: 1.8mm; padding: 1.6mm 1.9mm 1.4mm; display: flex; flex-direction: column; overflow: hidden; page-break-inside: avoid; }}
  .sc-head {{ position: relative; z-index: 1; display: flex; align-items: center; gap: 1.2mm; border-bottom: 0.45mm solid #1565c0; padding-bottom: 0.75mm; }}
  .sc-logo {{ width: 10.8mm; height: 10.8mm; flex: 0 0 10.8mm; border-radius: 50%; overflow: hidden; border: 0.28mm solid rgba(21,101,192,0.38); background: #fff; }}
  .sc-logo img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .sc-htxt {{ flex: 1; min-width: 0; text-align: center; line-height: 1.25; }}
  .sc-kingdom {{ font-family: 'Moul', serif; font-weight: 400; font-size: 7.8pt; color: #0f172a; white-space: nowrap; padding-top: 0.15mm; }}
  .sc-motto {{ font-family: 'Moul', serif; font-weight: 400; font-size: 6.2pt; color: #1e293b; white-space: nowrap; }}
  .sc-dept {{ font-family: 'Moul', serif; font-weight: 400; color: #1565c0; white-space: nowrap; }}
  .sc-title-row {{ position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 1.0mm; margin: 0.55mm 0 0.5mm; }}
  .sc-title-left {{ flex: 1; min-width: 0; text-align: center; line-height: 1.35; }}
  .sc-title {{ font-family: 'Moul', serif; font-weight: 400; font-size: 9.1pt; color: #1565c0; white-space: nowrap; padding-top: 0.15mm; }}
  .sc-sub {{ font-family: 'Moul', serif; font-weight: 400; font-size: 6.5pt; color: #0f172a; margin-top: 0.55mm; white-space: nowrap; }}
  .sc-cls {{ font-family: 'Moul', serif; font-weight: 400; color: #1e3a8a; white-space: nowrap; margin-top: 0.25mm; }}
  .sc-qrbox {{ flex: 0 0 17.5mm; border: 0.35mm solid #1565c0; border-radius: 1.2mm; padding: 0.45mm 0.45mm 0.35mm; text-align: center; background: #fff; }}
  .sc-qr svg {{ width: 16.3mm; height: 16.3mm; display: block; margin: 0 auto; }}
  .sc-qrlabel {{ font-size: 3.6pt; font-weight: 800; color: #1565c0; margin-top: 0.18mm; line-height: 1; }}
  .sc-info {{ position: relative; z-index: 1; font-size: 7.6pt; line-height: 1.42; padding: 0 0.1mm; display: flex; flex-direction: column; gap: 0.08mm; }}
  .sc-info b {{ color: #1565c0; }}
  .sc-info .blue-moul {{ font-family: 'Moul', serif; font-weight: 400; color: #0d47a1; }}
  .sc-bottom {{ position: relative; z-index: 1; display: flex; gap: 1.1mm; margin-top: auto; align-items: flex-end; padding-top: 0.2mm; }}
  .sc-pwrap {{ flex: 0 0 18.2mm; border: 0.32mm solid #1e293b; background: #fff; display: flex; flex-direction: column; }}
  .sc-id {{ text-align: center; font-size: 6.6pt; font-weight: 700; color: #1565c0; padding: 0.28mm 0; border-bottom: 0.25mm solid #94a3b8; line-height: 1.15; }}
  .sc-photo {{ width: 100%; height: 21.2mm; overflow: hidden; background: #eff6ff; }}
  .sc-photo img {{ width: 100%; height: 100%; display: block; }}
  .sc-sign {{ position: relative; flex: 1; min-width: 0; text-align: center; line-height: 1.15; }}
  .sc-asstud {{ font-weight: 700; color: #0f172a; line-height: 1.1; padding-top: 0.15mm; overflow: visible; }}
  .sc-asstud .green-moul {{ font-family: 'Moul', serif; font-weight: 400; color: #15803d; }}
  .sc-date {{ font-size: 4.85pt; color: #0f172a; line-height: 1.0; overflow: visible; margin-top: -1.15mm; }}
  .sc-date-solar {{ font-size: 5.4pt; color: #0f172a; line-height: 1.0; overflow: visible; margin-top: -1.05mm; }}
  .sc-dir {{ font-family: 'Moul', serif; font-weight: 400; font-size: 6.9pt; color: #0f172a; margin-top: -0.25mm; line-height: 1.2; margin-bottom: 9.0mm; }}
  .sc-princ {{ font-family: 'Moul', serif; font-weight: 400; color: #dc2626; white-space: nowrap; line-height: 1.25; }}
  @media print {{ body {{ background: #fff; padding: 0; }} .toolbar {{ display: none; }} }}
</style>
</head>
<body>
  <div class="toolbar">
    <h2>{html.escape(title)} ({len(students)} កាត)</h2>
    <button onclick="window.print()">ព្រីន / រក្សាទុក PDF (A4)</button>
  </div>
  <div class="sheet">{cards}</div>
</body>
</html>"""
    return doc.encode("utf-8")


def generate_student_bulletin_html(app_data: dict, st: dict, rank_info: dict, total_students: int) -> bytes:
    settings = app_data.get("settings") or {}
    school = html.escape(settings.get("schoolName") or "វិទ្យាល័យព្រះសីហនុ កំពង់ចាម")
    dept = html.escape(settings.get("departmentName") or "មន្ទីរអប់រំ យុវជន និងកីឡា")
    prov = html.escape(settings.get("provinceName") or "ខេត្តកំពង់ចាម")
    year = html.escape(settings.get("schoolYear") or "២០២៥-២០២៦")
    stats = rank_info["stats"]
    adj_str = f"+{stats['adjustment']}" if stats["adjustment"] >= 0 else f"{stats['adjustment']}"

    rows_html = []
    for i, s in enumerate(stats["subjects"], start=1):
        sc_txt = f"{s['score']:.1f}" if s["score"] is not None else "-"
        rows_html.append(
            f"<tr><td>{i}</td><td style='text-align:left;font-weight:600;'>{html.escape(s['name'])}</td>"
            f"<td>{int(s['maxScore'])}</td><td>{int(s['coefficient'])}</td>"
            f"<td style='font-weight:700;color:#1e3a8a;'>{sc_txt}</td></tr>"
        )

    doc = f"""<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>ព្រឹត្តិបត្រពិន្ទុ — {html.escape(st.get('nameKh', ''))}</title>
<link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  @page {{ size: A4 portrait; margin: 14mm; }}
  body {{ font-family: 'Siemreap', sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #f8fafc; }}
  .page {{ max-width: 190mm; margin: 0 auto; background: #fff; padding: 22px 26px; border-radius: 12px; border: 1px solid #cbd5e1; }}
  .head {{ text-align: center; margin-bottom: 14px; }}
  .moul {{ font-family: 'Moul', serif; font-weight: 400; }}
  .meta {{ display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; font-size: 0.9rem; }}
  table {{ width: 100%; border-collapse: collapse; margin-bottom: 14px; }}
  thead th {{ background: #1e3a8a; color: #fff; font-family: 'Moul', serif; font-weight: 400; font-size: 0.82rem; padding: 10px; border: 1px solid #1e3a8a; }}
  tbody td {{ padding: 8px 10px; border: 1px solid #cbd5e1; text-align: center; }}
  tbody tr:nth-child(even) {{ background: #f8fafc; }}
  .summary {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }}
  .sbox {{ border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px; text-align: center; background: #f8fafc; }}
  .sbox .lbl {{ font-family: 'Moul', serif; font-size: 0.72rem; color: #475569; }}
  .sbox .val {{ font-size: 1.15rem; font-weight: 700; color: #1e3a8a; margin-top: 4px; }}
  .sigs {{ display: flex; justify-content: space-between; margin-top: 26px; text-align: center; font-size: 0.88rem; }}
  .btn-print {{ display: block; margin: 0 auto 14px; background: #1e3a8a; color: #fff; border: none; padding: 9px 18px; border-radius: 8px; cursor: pointer; font-family: inherit; font-weight: 700; }}
  @media print {{ body {{ background: #fff; padding: 0; }} .page {{ border: none; padding: 0; }} .btn-print {{ display: none; }} }}
</style>
</head>
<body>
  <button class="btn-print" onclick="window.print()">🖨️ ព្រីន / រក្សាទុក PDF ព្រឹត្តិបត្រពិន្ទុ</button>
  <div class="page">
    <div class="head">
      <div class="moul" style="font-size:1.05rem;">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="moul" style="font-size:0.85rem;color:#334155;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div style="text-align:center;line-height:0;margin:3px auto 5px;"><img src="{DEFAULT_WEB_APP_URL}/images/tacteing-divider.png" alt="Tacteing" style="width:105px;max-width:65%;height:auto;display:inline-block;"></div>
      <div style="margin-top:6px;color:#1d4ed8;font-weight:700;">{dept} {prov} · {school}</div>
      <h2 class="moul" style="color:#1e3a8a;margin:10px 0 4px;">ព្រឹត្តិបត្រពិន្ទុសិស្ស (ភ្ជាប់វត្តមាន MoEYS)</h2>
      <div style="font-size:0.88rem;color:#475569;">ឆ្នាំសិក្សា {year}</div>
    </div>
    <div class="meta">
      <div><strong>គោត្តនាម-នាម៖</strong> {html.escape(st.get('nameKh', ''))} ({html.escape(st.get('nameEn', '-'))})</div>
      <div><strong>អត្តលេខ៖</strong> {html.escape(str(st.get('studentId', '')))} | <strong>ភេទ៖</strong> {html.escape(st.get('gender', '-'))}</div>
      <div><strong>ថ្នាក់ / បន្ទប់៖</strong> {html.escape(st.get('className', ''))} ({html.escape(st.get('room', ''))})</div>
      <div><strong>ថ្ងៃខែឆ្នាំកំណើត៖</strong> {html.escape(st.get('dob', '-'))}</div>
      <div style="grid-column:1/-1;"><strong>អាសយដ្ឋានបច្ចុប្បន្ន៖</strong> {html.escape(st.get('address', '-'))}</div>
    </div>
    <table>
      <thead><tr><th>ល.រ</th><th>មុខវិជ្ជា</th><th>ពិន្ទុពេញ</th><th>មេគុណ</th><th>ពិន្ទុទទួលបាន</th></tr></thead>
      <tbody>{''.join(rows_html)}</tbody>
    </table>
    <div class="summary">
      <div class="sbox"><div class="lbl">ពិន្ទុប្រឡងដើម</div><div class="val">{stats['rawTotal']}</div></div>
      <div class="sbox"><div class="lbl">បូក/ដកវត្តមាន (Δ)</div><div class="val" style="color:{'#047857' if stats['adjustment'] >= 0 else '#b91c1c'};">{adj_str}</div></div>
      <div class="sbox"><div class="lbl">មធ្យមភាគ / និទ្ទេស</div><div class="val">{stats['avg']} ({stats['grade'].split(' ')[0]})</div></div>
      <div class="sbox"><div class="lbl">ចំណាត់ថ្នាក់</div><div class="val">ទី {rank_info['rank']} / {total_students}</div></div>
    </div>
    <div style="font-size:0.86rem;background:#eff6ff;padding:10px 14px;border-radius:8px;border:1px solid #bfdbfe;">
      <strong>ស្ថិតិវត្តមាន៖</strong> មកទាន់ម៉ោង {stats['present']} · ចូលយឺត {stats['late']} · សុំច្បាប់ {stats['permission']} · អវត្តមានគ្មានច្បាប់ {stats['absent']} · ចេញមុនម៉ោង {stats['early']}
    </div>
    <div class="sigs">
      <div><div>បានឃើញ និងឯកភាព</div><div class="moul" style="margin-top:4px;font-size:0.82rem;">នាយកសាលា</div><div style="height:48px;"></div></div>
      <div><div>{prov}, ថ្ងៃទី {datetime.date.today().isoformat()}</div><div class="moul" style="margin-top:4px;font-size:0.82rem;">គ្រូបន្ទុកថ្នាក់</div><div style="height:48px;"></div></div>
    </div>
  </div>
</body>
</html>"""
    return doc.encode("utf-8")


def generate_roster_csv(app_data: dict, students: list) -> bytes:
    """UTF-8 with BOM CSV (opens directly in Excel with perfect Khmer Unicode!)."""
    ranked = _rank_students(app_data, students)
    lines = ["ល.រ,អត្តលេខ,គោត្តនាម-នាម,ឈ្មោះឡាតាំង,ភេទ,ថ្ងៃខែឆ្នាំកំណើត,ថ្នាក់,បន្ទប់,មកពីសាលា,អាសយដ្ឋានបច្ចុប្បន្ន,ទូរស័ព្ទអាណាព្យាបាល,អវត្តមាន,ចូលយឺត,សុំច្បាប់,ពិន្ទុដើម,បូក/ដកវត្តមាន,ពិន្ទុចុងក្រោយ,មធ្យមភាគ,និទ្ទេស,ចំណាត់ថ្នាក់"]

    def esc(v):
        s = str(v if v is not None else "").replace('"', '""')
        return f'"{s}"'

    for i, r in enumerate(ranked, start=1):
        st = r["student"]
        s = r["stats"]
        p = st.get("parents") or {}
        row = [
            i, st.get("studentId", ""), st.get("nameKh", ""), st.get("nameEn", ""),
            st.get("gender", ""), st.get("dob", ""), st.get("className", ""), st.get("room", ""),
            st.get("fromSchool", ""), st.get("address", ""), p.get("fatherPhone") or p.get("motherPhone") or "",
            s["absent"], s["late"], s["permission"],
            s["rawTotal"], s["adjustment"], s["finalTotal"], s["avg"], s["grade"], r["rank"],
        ]
        lines.append(",".join(esc(x) for x in row))
    return ("\ufeff" + "\n".join(lines)).encode("utf-8")


def generate_moeys_report_html(app_data: dict, period: str, students: list) -> bytes:
    settings = app_data.get("settings") or {}
    school = html.escape(settings.get("schoolName") or "វិទ្យាល័យព្រះសីហនុ កំពង់ចាម")
    dept = html.escape(settings.get("departmentName") or "មន្ទីរអប់រំ យុវជន និងកីឡា")
    prov = html.escape(settings.get("provinceName") or "ខេត្តកំពង់ចាម")
    period_kh = {
        "month": "ប្រចាំខែ (Monthly)",
        "quarter": "ប្រចាំត្រីមាស (Quarterly)",
        "semester": "ប្រចាំឆមាស (Semester)",
        "year": "ប្រចាំឆ្នាំសិក្សា (Annual)",
    }.get(period, "ប្រចាំខែ (Monthly)")
    ranked = _rank_students(app_data, students)

    trs = []
    for i, r in enumerate(ranked, start=1):
        st = r["student"]
        s = r["stats"]
        adj = f"+{s['adjustment']}" if s["adjustment"] >= 0 else f"{s['adjustment']}"
        trs.append(
            f"<tr><td>{i}</td><td><b>{html.escape(st.get('studentId', ''))}</b></td>"
            f"<td style='text-align:left;'>{html.escape(st.get('nameKh', ''))}</td>"
            f"<td>{html.escape(st.get('gender', ''))}</td>"
            f"<td>{html.escape(st.get('className', ''))} ({html.escape(st.get('room', ''))})</td>"
            f"<td>{s['present']}</td><td>{s['late']}</td><td>{s['permission']}</td><td>{s['absent']}</td>"
            f"<td>{s['rawTotal']}</td><td>{adj}</td><td><b>{s['avg']}</b></td><td>{html.escape(s['grade'].split(' ')[0])}</td><td><b>{r['rank']}</b></td></tr>"
        )

    doc = f"""<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>របាយការណ៍ស្តង់ដារក្រសួង — {period_kh}</title>
<link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  @page {{ size: A4 landscape; margin: 10mm; }}
  body {{ font-family: 'Siemreap', sans-serif; margin: 0; padding: 14px; color: #0f172a; }}
  .moul {{ font-family: 'Moul', serif; font-weight: 400; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 0.78rem; }}
  th {{ background: #1e3a8a; color: #fff; font-family: 'Moul', serif; font-weight: 400; padding: 8px 6px; border: 1px solid #1e3a8a; }}
  td {{ padding: 6px; border: 1px solid #cbd5e1; text-align: center; }}
  tr:nth-child(even) {{ background: #f8fafc; }}
  @media print {{ .no-print {{ display: none; }} }}
</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:10px;text-align:right;"><button onclick="window.print()" style="background:#1e3a8a;color:#fff;border:none;padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:700;">🖨️ ព្រីន / PDF (A4 Landscape)</button></div>
  <div style="text-align:center;margin-bottom:12px;">
    <div class="moul">ព្រះរាជាណាចក្រកម្ពុជា</div>
    <div class="moul" style="font-size:0.88rem;color:#334155;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
    <div style="text-align:center;line-height:0;margin:3px auto 5px;"><img src="{DEFAULT_WEB_APP_URL}/images/tacteing-divider.png" alt="Tacteing" style="width:105px;max-width:65%;height:auto;display:inline-block;"></div>
    <div style="color:#1d4ed8;font-weight:700;margin-top:4px;">{dept} {prov} · {school}</div>
    <h2 class="moul" style="color:#1e3a8a;margin:6px 0;">របាយការណ៍វត្តមាន និងពិន្ទុសិស្សស្តង់ដារក្រសួង ({period_kh})</h2>
  </div>
  <table>
    <thead><tr><th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ថ្នាក់/បន្ទប់</th><th>មក</th><th>យឺត</th><th>ច្បាប់</th><th>អវត្តមាន</th><th>ពិន្ទុដើម</th><th>Δ វត្តមាន</th><th>មធ្យមភាគ</th><th>និទ្ទេស</th><th>ចំណាត់ថ្នាក់</th></tr></thead>
    <tbody>{''.join(trs)}</tbody>
  </table>
</body>
</html>"""
    return doc.encode("utf-8")


# =============================================================================
# 4. TEXT SUMMARY BUILDERS & REAL-TIME PARENT/ADMIN ALERTS
# =============================================================================

def build_today_summary_text(app_data: dict) -> str:
    settings = app_data.get("settings") or {}
    school_name = html.escape(settings.get("schoolName") or SYSTEM_NAME)
    students = app_data.get("students") or []
    today_iso = datetime.date.today().isoformat()
    att = app_data.get("attendance") or {}
    day_rec = att.get(today_iso)
    report_date = today_iso
    if not day_rec and att:
        report_date = sorted(att.keys())[-1]
        day_rec = att.get(report_date) or {}
    day_rec = day_rec or {}

    combined = {**(day_rec.get("morning") or {}), **(day_rec.get("afternoon") or {})}
    total = len(students)
    present = sum(1 for v in combined.values() if v == "present")
    late = sum(1 for v in combined.values() if v == "late")
    perm = sum(1 for v in combined.values() if v == "permission")
    absent = sum(1 for v in combined.values() if v == "absent")
    early = sum(1 for v in combined.values() if v == "early_leave")
    tracked = present + late + perm + absent + early
    rate = round(((present + late) / total) * 100, 1) if total > 0 else 0.0

    return (
        f"📊 <b>របាយការណ៍វត្តមានសិស្សប្រចាំថ្ងៃ — {school_name}</b>\n"
        f"📅 កាលបរិច្ឆេទ៖ <code>{report_date}</code>\n"
        f"━━━━━━━━━━━━━━━━━━\n"
        f"👥 សិស្សសរុប៖ <b>{total} នាក់</b>\n"
        f"✅ មកទាន់ម៉ោង (Present)៖ <b>{present} នាក់</b>\n"
        f"🕒 ចូលក្រោយម៉ោង (Late)៖ <b>{late} នាក់</b>\n"
        f"📝 សុំច្បាប់ (Permission)៖ <b>{perm} នាក់</b>\n"
        f"❌ អវត្តមានគ្មានច្បាប់ (Absent)៖ <b>{absent} នាក់</b>\n"
        f"🏃 ចេញមុនម៉ោង (Early Leave)៖ <b>{early} នាក់</b>\n"
        f"📈 អត្រាវត្តមាន៖ <b>{rate}%</b> (បានស្រង់ {tracked}/{total})\n"
        f"━━━━━━━━━━━━━━━━━━\n"
        f"💡 វាយ <code>/absent</code> ដើម្បីមើលឈ្មោះសិស្សអវត្តមាន និងលេខទូរស័ព្ទអាណាព្យាបាល"
    )


def build_rooms_summary_text(app_data: dict) -> str:
    students = app_data.get("students") or []
    counts = {}
    for st in students:
        key = f"{st.get('className') or '១២ក'} ({st.get('room') or 'បន្ទប់ D1'})"
        if key not in counts:
            counts[key] = {"total": 0, "female": 0}
        counts[key]["total"] += 1
        if st.get("gender") == "ស្រី":
            counts[key]["female"] += 1

    lines = [
        f"🏫 <b>ស្ថិតិសិស្សតាមកម្រិតថ្នាក់ និងបន្ទប់ ({len(students)} នាក់)</b>",
        "📍 ខេត្តកំពង់ចាម · រចនាសម្ព័ន្ធក្រសួងមហាផ្ទៃ",
        "━━━━━━━━━━━━━━━━━━",
    ]
    for k in sorted(counts.keys()):
        c = counts[k]
        lines.append(f"• <b>{html.escape(k)}</b>: {c['total']} នាក់ (ស្រី {c['female']} នាក់)")
    lines.append("━━━━━━━━━━━━━━━━━━")
    lines.append("💡 វាយ <code>/list A1</code> · <code>/export A1</code> · <code>/cards A1</code>")
    return "\n".join(lines)


def build_student_card_text(app_data: dict, st: dict) -> str:
    stats = _compute_student_att_and_score(app_data, st)
    parents = st.get("parents") or {}
    adj_str = f"+{stats['adjustment']}" if stats["adjustment"] >= 0 else f"{stats['adjustment']}"
    return (
        f"🎓 <b>ប្រវត្តិរូបសិស្ស — {html.escape(st.get('nameKh') or '')}</b>\n"
        f"━━━━━━━━━━━━━━━━━━\n"
        f"🆔 អត្តលេខ៖ <code>{html.escape(str(st.get('studentId') or ''))}</code>\n"
        f"🔤 ឈ្មោះឡាតាំង៖ {html.escape(st.get('nameEn') or '-')}\n"
        f"⚧ ភេទ៖ {html.escape(st.get('gender') or '-')} | 🎂 {html.escape(st.get('dob') or '-')}\n"
        f"🏫 ថ្នាក់/បន្ទប់៖ <b>{html.escape(st.get('className') or '១២ក')} · {html.escape(st.get('room') or 'បន្ទប់ D1')}</b>\n"
        f"📚 មកពីសាលា៖ {html.escape(st.get('fromSchool') or '-')}\n"
        f"📍 អាសយដ្ឋាន៖ {html.escape(st.get('address') or '-')}\n"
        f"👨‍👩‍👧 ឪពុក៖ {html.escape(parents.get('fatherName') or '-')} ({html.escape(parents.get('fatherPhone') or '-')})\n"
        f"👩 ម្ដាយ៖ {html.escape(parents.get('motherName') or '-')} ({html.escape(parents.get('motherPhone') or '-')})\n"
        f"━━━━━━━━━━━━━━━━━━\n"
        f"📋 <b>វត្តមាន៖</b> មក {stats['present']} · យឺត {stats['late']} · ច្បាប់ {stats['permission']} · អវត្តមាន {stats['absent']}\n"
        f"🏆 <b>ពិន្ទុ MoEYS៖</b> ដើម {stats['rawTotal']} | Δ {adj_str} | មធ្យមភាគ <b>{stats['avg']}</b> | និទ្ទេស <b>{stats['grade']}</b>"
    )


def build_detailed_score_text(app_data: dict, st: dict) -> str:
    ranked = _rank_students(app_data, app_data.get("students") or [])
    rank_info = next((r for r in ranked if r["student"].get("id") == st.get("id")), None)
    stats = rank_info["stats"] if rank_info else _compute_student_att_and_score(app_data, st)
    rank_num = rank_info["rank"] if rank_info else "-"
    adj_str = f"+{stats['adjustment']}" if stats["adjustment"] >= 0 else f"{stats['adjustment']}"

    subj_lines = []
    for i, s in enumerate(stats["subjects"], start=1):
        sc = f"<b>{s['score']:.0f}</b>/{int(s['maxScore'])}" if s["score"] is not None else "-"
        subj_lines.append(f"  {i:02d}. {html.escape(s['name'])}: {sc} (×{int(s['coefficient'])})")

    return (
        f"🏆 <b>តារាងពិន្ទុលម្អិតសិស្ស & វត្តមាន MoEYS</b>\n"
        f"👤 <b>{html.escape(st.get('nameKh', ''))}</b> (ID: <code>{html.escape(st.get('studentId', ''))}</code>)\n"
        f"🏫 ថ្នាក់/បន្ទប់៖ <b>{html.escape(st.get('className', ''))} · {html.escape(st.get('room', ''))}</b>\n"
        f"━━━━━━━━━━━━━━━━━━\n"
        + "\n".join(subj_lines)
        + f"\n━━━━━━━━━━━━━━━━━━\n"
        f"📝 ពិន្ទុប្រឡងដើម៖ <b>{stats['rawTotal']}</b>\n"
        f"📋 វត្តមាន៖ មក {stats['present']} · យឺត {stats['late']} · ច្បាប់ {stats['permission']} · អវត្តមាន {stats['absent']}\n"
        f"⚖️ បូក/ដកវត្តមាន (Δ)៖ <b>{adj_str}</b>\n"
        f"⭐ ពិន្ទុចុងក្រោយ៖ <b>{stats['finalTotal']}</b>\n"
        f"📈 មធ្យមភាគ៖ <b>{stats['avg']} / 50</b> | និទ្ទេស៖ <b>{stats['grade']}</b>\n"
        f"🥇 ចំណាត់ថ្នាក់៖ <b>ទី {rank_num} / {len(ranked)}</b>"
    )


def notify_qr_scan_event(
    db_path: str,
    app_data: dict,
    student: dict,
    log_record: dict,
    blocked_geofence: bool = False,
    error_msg: str = "",
    distance_m=None,
) -> list:
    tok = get_bot_token()
    if not tok:
        return []
    init_telegram_tables(db_path)
    tg_cfg = ((app_data or {}).get("settings") or {}).get("telegram") or {}
    if tg_cfg.get("enabled") is False:
        return []

    school_name = html.escape(((app_data or {}).get("settings") or {}).get("schoolName") or SYSTEM_NAME)
    st_code = str((student or {}).get("studentId") or "").strip()
    st_name = html.escape((student or {}).get("nameKh") or st_code or "សិស្ស")
    room_lbl = html.escape(f"{(student or {}).get('className') or '១២ក'} · {(student or {}).get('room') or 'បន្ទប់ D1'}")

    if blocked_geofence:
        if tg_cfg.get("alertGeofence") is False:
            return []
        dist_txt = f"{distance_m}m" if distance_m is not None else "N/A"
        text = (
            f"🚨 <b>ដាស់តឿនសុវត្ថិភាព GPS Geofencing — {school_name}</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"🚫 មានការព្យាយាមស្កេន QR <b>ក្រៅរង្វង់បរិវេណសាលា!</b>\n"
            f"👤 សិស្ស/កូដ៖ <b>{st_name}</b> (<code>{html.escape(st_code or 'N/A')}</code>)\n"
            f"📏 ចម្ងាយពីសាលា៖ <b>{dist_txt}</b>\n"
            f"⚠️ មូលហេតុ៖ {html.escape(error_msg)}\n"
            f"🕒 ម៉ោង៖ <code>{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</code>"
        )
    else:
        status_map = {
            "present": "✅ មកទាន់ម៉ោង (Present)",
            "late": "🕒 ចូលក្រោយម៉ោង (Late)",
            "checkout": "🚪 ចេញពីរៀនត្រឹមត្រូវ (Check-Out)",
            "early_leave": "⚠️ ចេញមុនម៉ោងកំណត់ (Early Leave)",
            "absent": "❌ អវត្តមានគ្មានច្បាប់ (Absent)",
            "permission": "📝 សុំច្បាប់ (Permission)",
        }
        st_label = status_map.get((log_record or {}).get("status", "present"), "✅ បានកត់ត្រាវត្តមាន")
        dist = (log_record or {}).get("distanceMeters")
        dist_line = f"📍 ចម្ងាយ GPS ក្នុងសាលា៖ <b>{dist}m</b> (ផ្ទៀងផ្ទាត់រួច)\n" if dist is not None else ""
        text = (
            f"🔔 <b>ជូនដំណឹងវត្តមានសិស្ស — {school_name}</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"👤 សិស្ស៖ <b>{st_name}</b> (ID: <code>{html.escape(st_code)}</code>)\n"
            f"🏫 ថ្នាក់/បន្ទប់៖ <b>{room_lbl}</b>\n"
            f"📌 ស្ថានភាព៖ <b>{st_label}</b>\n"
            f"🕒 ម៉ោង៖ <code>{html.escape(str((log_record or {}).get('date', '')))} {html.escape(str((log_record or {}).get('scanTime', '')))}</code>\n"
            f"{dist_line}"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"🤖 <i>{SYSTEM_NAME} · @{BOT_USERNAME}</i>"
        )

    recipients = set()
    default_chat = get_default_chat_id(app_data)
    if default_chat:
        recipients.add(default_chat)

    try:
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute(
            "SELECT DISTINCT chat_id FROM telegram_subscriptions WHERE student_code = ? OR student_code = 'ALL'",
            (st_code,),
        )
        for (cid,) in c.fetchall():
            if cid:
                recipients.add(str(cid))
        conn.close()
    except Exception:
        pass

    return [{"chat_id": cid, "result": send_telegram_message(cid, text, token=tok)} for cid in recipients]


# =============================================================================
# 5. INTERACTIVE KEYBOARDS & COMPLETE COMMAND DISPATCHER
# =============================================================================

def _main_menu_keyboard() -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "📊 វត្តមានថ្ងៃនេះ", "callback_data": "cmd:today"},
                {"text": "❌ អវត្តមាន/យឺតថ្ងៃនេះ", "callback_data": "cmd:absent"},
            ],
            [
                {"text": "📋 បញ្ជីសិស្ស (ទំព័រ ១)", "callback_data": "cmd:list:ALL:1"},
                {"text": "🏫 ៨ បន្ទប់ (២០០ នាក់)", "callback_data": "cmd:rooms"},
            ],
            [
                {"text": "🪪 ផលិតកាត QR (0001)", "callback_data": "cmd:card:0001"},
                {"text": "🏆 ពិន្ទុ & ព្រឹត្តិបត្រ (0001)", "callback_data": "cmd:score:0001"},
            ],
            [
                {"text": "🥇 Top 10 កិត្តិយស", "callback_data": "cmd:top"},
                {"text": "📑 របាយការណ៍ក្រសួង MoEYS", "callback_data": "cmd:report:month"},
            ],
            [
                {"text": "📥 ទាញ Excel បញ្ជីសិស្ស", "callback_data": "cmd:export:ALL"},
                {"text": "💾 Backup JSON ពេញ", "callback_data": "cmd:backup"},
            ],
            [
                {"text": "🛡️ RBAC & សុវត្ថិភាព", "callback_data": "cmd:rbac"},
                {"text": "🌐 បើក Web SMS-Attendance", "url": DEFAULT_WEB_APP_URL},
            ],
        ]
    }


def _student_actions_keyboard(st_code: str) -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "🪪 ផលិតកាត QR ភ្លាមៗ", "callback_data": f"cmd:card:{st_code}"},
                {"text": "🏆 ពិន្ទុ ១២ មុខវិជ្ជា", "callback_data": f"cmd:score:{st_code}"},
            ],
            [
                {"text": "📄 ទាញព្រឹត្តិបត្រពិន្ទុ A4", "callback_data": f"cmd:bulletin:{st_code}"},
                {"text": "🔔 ភ្ជាប់ជូនដំណឹងអាណាព្យាបាល", "callback_data": f"cmd:sub:{st_code}"},
            ],
            [{"text": "🏠 ត្រឡប់ម៉ឺនុយដើម", "callback_data": "cmd:menu"}],
        ]
    }


def _location_reply_keyboard() -> dict:
    return {
        "keyboard": [
            [{"text": "📍 ផ្ញើទីតាំង GPS សាលា (ផ្ទៀងផ្ទាត់ស្កេន)", "request_location": True}],
            [{"text": "📊 វត្តមានថ្ងៃនេះ"}, {"text": "🏫 ៨ បន្ទប់"}, {"text": "📋 បញ្ជីសិស្ស"}],
            [{"text": "🥇 Top 10"}, {"text": "📑 របាយការណ៍ក្រសួង"}, {"text": "🧭 ម៉ឺនុយពេញ"}],
        ],
        "resize_keyboard": True,
        "one_time_keyboard": False,
    }


def _send_paginated_list(chat_id, app_data: dict, room_q: str, page: int):
    matched, label = _filter_students_by_room(app_data, room_q)
    per_page = 15
    total = len(matched)
    total_pages = max(1, (total + per_page - 1) // per_page)
    page = max(1, min(page, total_pages))
    start = (page - 1) * per_page
    chunk = matched[start:start + per_page]

    lines = [
        f"📋 <b>បញ្ជីឈ្មោះសិស្ស — {html.escape(label)}</b>",
        f"សរុប <b>{total} នាក់</b> · ទំព័រ {page}/{total_pages}",
        "━━━━━━━━━━━━━━━━━━",
    ]
    for idx, st in enumerate(chunk, start=start + 1):
        g_ico = "👩" if st.get("gender") == "ស្រី" else "👨"
        lines.append(
            f"{idx:03d}. {g_ico} <code>{html.escape(str(st.get('studentId', '')))}</code> "
            f"<b>{html.escape(st.get('nameKh', ''))}</b> — {html.escape(st.get('className', ''))} ({html.escape(st.get('room', ''))})"
        )
    lines.append("━━━━━━━━━━━━━━━━━━")
    lines.append("💡 វាយ <code>/card 0001</code> (ផលិតកាត QR) · <code>/score 0001</code> (ពិន្ទុ) · <code>/export</code> (Excel)")

    rq_safe = room_q if room_q else "ALL"
    nav_row = []
    if page > 1:
        nav_row.append({"text": "◀️ ទំព័រមុន", "callback_data": f"cmd:list:{rq_safe}:{page - 1}"})
    if page < total_pages:
        nav_row.append({"text": "ទំព័រក្រោយ ▶️", "callback_data": f"cmd:list:{rq_safe}:{page + 1}"})

    kb = {"inline_keyboard": []}
    if nav_row:
        kb["inline_keyboard"].append(nav_row)
    kb["inline_keyboard"].append([
        {"text": f"📥 ទាញ Excel ({label[:12]})", "callback_data": f"cmd:export:{rq_safe}"},
        {"text": f"🪪 ព្រីនកាត QR ({label[:10]})", "callback_data": f"cmd:cards:{rq_safe}"},
    ])
    kb["inline_keyboard"].append([{"text": "🏠 ម៉ឺនុយដើម", "callback_data": "cmd:menu"}])
    return send_telegram_message(chat_id, "\n".join(lines), kb)


def _send_single_card(chat_id, app_data: dict, code: str):
    st = _find_student(app_data, code)
    if not st:
        return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស <code>{html.escape(code)}</code> ទេ (សាកល្បង <code>/card 0001</code>)")
    sid = str(st.get("studentId") or "0001")
    card_html = generate_printable_qr_cards_html(app_data, [st], f"កាត QR សិស្ស {st.get('nameKh', '')} ({sid})")
    qr_svg = generate_qr_svg(_build_qr_payload(st), quiet_zone=2).encode("utf-8")

    # 1. Send printable official A4 Student QR ID Card (.html)
    send_telegram_document(
        chat_id,
        f"QR_Card_{sid}.html",
        card_html,
        caption=(
            f"🪪 <b>កាតសម្គាល់ខ្លួនសិស្ស QR Code (ផលិតភ្លាមៗ)</b>\n"
            f"👤 <b>{html.escape(st.get('nameKh', ''))}</b> (ID: <code>{html.escape(sid)}</code>)\n"
            f"🏫 {html.escape(st.get('className', ''))} · {html.escape(st.get('room', ''))}\n"
            f"🔑 QR Payload: <code>{html.escape(_build_qr_payload(st))}</code>\n"
            f"🖨️ បើកឯកសារនេះលើ Browser រួចចុច <b>Print / PDF</b> ដើម្បីព្រីនកាត!"
        ),
        mime_type="text/html",
        reply_markup=_student_actions_keyboard(sid),
    )
    # 2. Also send standalone vector QR SVG image
    return send_telegram_document(
        chat_id,
        f"QR_Code_{sid}.svg",
        qr_svg,
        caption=f"📱 កូដ QR Vector ច្បាស់ល្អសម្រាប់សិស្ស <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(sid)}</code>)",
        mime_type="image/svg+xml",
    )


def _send_room_cards(chat_id, app_data: dict, room_q: str):
    matched, label = _filter_students_by_room(app_data, room_q)
    if not matched:
        return send_telegram_message(chat_id, f"❌ រកមិនឃើញបន្ទប់ «{html.escape(room_q)}» ទេ (ឧ. <code>/cards A1</code> ឬ <code>/cards ១២ក</code>)")
    # Limit to 25 cards per batch if ALL to keep file crisp and fast
    batch = matched[:25] if len(matched) > 50 else matched
    note = f" (បង្ហាញ ២៥ កាតដំបូង — វាយ <code>/cards A1</code> ដល់ <code>D2</code> ដើម្បីយកតាមបន្ទប់)" if len(matched) > 50 else ""
    html_bytes = generate_printable_qr_cards_html(app_data, batch, f"កាត QR សិស្ស {label}")
    safe_tag = room_q.replace(" ", "_") if room_q else "ALL"
    return send_telegram_document(
        chat_id,
        f"QR_Cards_{safe_tag}_{len(batch)}.html",
        html_bytes,
        caption=(
            f"🪪 <b>បណ្តុំកាតសិស្ស QR Code A4 (៩ កាត/សន្លឹក)</b>\n"
            f"🏫 <b>{html.escape(label)}</b> — ចំនួន <b>{len(batch)} កាត</b>{note}\n"
            f"🖨️ បើកឯកសារលើ Browser រួចចុច <b>ព្រីន / PDF</b> ភ្លាម!"
        ),
        mime_type="text/html",
        reply_markup=_main_menu_keyboard(),
    )


def _send_bulletin(chat_id, app_data: dict, code: str):
    st = _find_student(app_data, code)
    if not st:
        return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស <code>{html.escape(code)}</code> ទេ")
    ranked = _rank_students(app_data, app_data.get("students") or [])
    rank_info = next((r for r in ranked if r["student"].get("id") == st.get("id")), None)
    if not rank_info:
        return send_telegram_message(chat_id, "❌ មិនអាចគណនាពិន្ទុបានទេ")
    sid = str(st.get("studentId") or "0001")
    html_bytes = generate_student_bulletin_html(app_data, st, rank_info, len(ranked))
    return send_telegram_document(
        chat_id,
        f"MoEYS_Bulletin_{sid}.html",
        html_bytes,
        caption=(
            f"📄 <b>ព្រឹត្តិបត្រពិន្ទុផ្លូវការ MoEYS — {html.escape(st.get('nameKh', ''))}</b>\n"
            f"🏆 មធ្យមភាគ៖ <b>{rank_info['stats']['avg']}</b> | និទ្ទេស៖ <b>{rank_info['stats']['grade']}</b> | ចំណាត់ថ្នាក់៖ <b>ទី {rank_info['rank']}/{len(ranked)}</b>"
        ),
        mime_type="text/html",
        reply_markup=_student_actions_keyboard(sid),
    )


def _send_top_honor_roll(chat_id, app_data: dict, room_q: str = ""):
    matched, label = _filter_students_by_room(app_data, room_q)
    if not matched:
        return send_telegram_message(chat_id, f"❌ រកមិនឃើញបន្ទប់ «{html.escape(room_q)}» ទេ")
    ranked = _rank_students(app_data, matched)[:10]
    medals = ["🥇", "🥈", "🥉"]
    lines = [
        f"🏆 <b>តារាងកិត្តិយស Top 10 — {html.escape(label)}</b>",
        "⚖️ <i>គិតរួមទាំងការបូក/ដកពិន្ទុវត្តមានតាមស្តង់ដារ MoEYS</i>",
        "━━━━━━━━━━━━━━━━━━",
    ]
    for idx, r in enumerate(ranked, start=1):
        st = r["student"]
        s = r["stats"]
        m = medals[idx - 1] if idx <= 3 else f"<b>{idx}.</b>"
        lines.append(
            f"{m} <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code> · {html.escape(st.get('className', ''))}) — "
            f"<b>{s['avg']}</b> ({s['grade'].split(' ')[0]})"
        )
    lines.append("━━━━━━━━━━━━━━━━━━")
    lines.append("💡 វាយ <code>/top A1</code> ឬ <code>/top ១២ក</code> ដើម្បីមើល Top 10 តាមបន្ទប់")
    return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())


def _send_absent_list(chat_id, app_data: dict):
    students = app_data.get("students") or []
    by_id = {s.get("id"): s for s in students}
    att = app_data.get("attendance") or {}
    today_iso = datetime.date.today().isoformat()
    report_date = today_iso if today_iso in att else (sorted(att.keys())[-1] if att else today_iso)
    day_rec = att.get(report_date) or {}
    combined = {**(day_rec.get("morning") or {}), **(day_rec.get("afternoon") or {})}

    flagged = []
    icons = {"absent": "❌ អវត្តមាន", "late": "🕒 ចូលយឺត", "permission": "📝 សុំច្បាប់", "early_leave": "🏃 ចេញមុន"}
    for sid, status in combined.items():
        if status in icons and sid in by_id:
            flagged.append((by_id[sid], icons[status]))

    if not flagged:
        return send_telegram_message(chat_id, f"✅ <b>ថ្ងៃ {report_date} មិនមានសិស្សអវត្តមាន ឬចូលយឺតទេ!</b>", _main_menu_keyboard())

    lines = [
        f"⚠️ <b>បញ្ជីសិស្សអវត្តមាន · ចូលយឺត · សុំច្បាប់ ({len(flagged)} នាក់)</b>",
        f"📅 កាលបរិច្ឆេទ៖ <code>{report_date}</code>",
        "━━━━━━━━━━━━━━━━━━",
    ]
    for st, lbl in flagged[:30]:
        p = st.get("parents") or {}
        phone = p.get("fatherPhone") or p.get("motherPhone") or "-"
        lines.append(
            f"• {lbl} — <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code> · {html.escape(st.get('className', ''))}) 📞 <code>{html.escape(phone)}</code>"
        )
    if len(flagged) > 30:
        lines.append(f"<i>... និង {len(flagged) - 30} នាក់ទៀត (ប្រើ /export ដើម្បីទាញបញ្ជីពេញ)</i>")
    return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())


def handle_telegram_update(db_path: str, update: dict) -> dict:
    """Process one incoming Telegram Update (webhook or polling)."""
    init_telegram_tables(db_path)
    app_data = _load_admin_app_data(db_path)

    # 1. Handle Inline Keyboard callbacks
    if "callback_query" in update:
        cb = update["callback_query"]
        cb_id = cb.get("id")
        chat_id = (cb.get("message") or {}).get("chat", {}).get("id")
        from_user = cb.get("from") or {}
        tg_username = from_user.get("username") or from_user.get("first_name") or str(chat_id)
        data = cb.get("data") or ""
        telegram_api_call("answerCallbackQuery", {"callback_query_id": cb_id})

        if data == "cmd:menu":
            return send_telegram_message(chat_id, f"🧭 <b>ម៉ឺនុយគ្រប់គ្រងពេញលេញ — {SYSTEM_NAME}</b>\nជ្រើសរើសមុខងារណាមួយខាងក្រោម៖", _main_menu_keyboard())
        if data == "cmd:today":
            return send_telegram_message(chat_id, build_today_summary_text(app_data), _main_menu_keyboard())
        if data == "cmd:absent":
            return _send_absent_list(chat_id, app_data)
        if data == "cmd:rooms":
            return send_telegram_message(chat_id, build_rooms_summary_text(app_data), _main_menu_keyboard())
        if data == "cmd:top":
            return _send_top_honor_roll(chat_id, app_data, "")
        if data.startswith("cmd:list:"):
            parts = data.split(":")
            rq = parts[2] if len(parts) > 2 else "ALL"
            pg = int(parts[3]) if len(parts) > 3 and parts[3].isdigit() else 1
            return _send_paginated_list(chat_id, app_data, rq, pg)
        if data.startswith("cmd:card:"):
            return _send_single_card(chat_id, app_data, data.split(":", 2)[2])
        if data.startswith("cmd:cards:"):
            return _send_room_cards(chat_id, app_data, data.split(":", 2)[2])
        if data.startswith("cmd:bulletin:"):
            return _send_bulletin(chat_id, app_data, data.split(":", 2)[2])
        if data.startswith("cmd:score:"):
            st = _find_student(app_data, data.split(":", 2)[2])
            if not st:
                return send_telegram_message(chat_id, "❌ រកមិនឃើញសិស្សទេ")
            return send_telegram_message(chat_id, build_detailed_score_text(app_data, st), _student_actions_keyboard(str(st.get("studentId", ""))))
        if data.startswith("cmd:student:"):
            st = _find_student(app_data, data.split(":", 2)[2])
            if not st:
                return send_telegram_message(chat_id, "❌ រកមិនឃើញសិស្សទេ")
            return send_telegram_message(chat_id, build_student_card_text(app_data, st), _student_actions_keyboard(str(st.get("studentId", ""))))
        if data.startswith("cmd:export:"):
            rq = data.split(":", 2)[2]
            matched, label = _filter_students_by_room(app_data, rq)
            csv_bytes = generate_roster_csv(app_data, matched)
            return send_telegram_document(
                chat_id,
                f"SMS_Attendance_Students_{rq}.csv",
                csv_bytes,
                caption=f"📥 <b>បញ្ជីឈ្មោះសិស្ស + ពិន្ទុ MoEYS ({html.escape(label)} · {len(matched)} នាក់)</b>\nបើកដោយផ្ទាល់ជាមួយ Microsoft Excel (Khmer Unicode ១០០%)",
                mime_type="text/csv",
            )
        if data.startswith("cmd:report:"):
            period = data.split(":", 2)[2]
            students = app_data.get("students") or []
            html_bytes = generate_moeys_report_html(app_data, period, students)
            return send_telegram_document(
                chat_id,
                f"MoEYS_Report_{period}_{datetime.date.today().isoformat()}.html",
                html_bytes,
                caption=f"📑 <b>របាយការណ៍វត្តមាន & ពិន្ទុស្តង់ដារក្រសួង ({period})</b>\n👥 សិស្សសរុប {len(students)} នាក់ · បើកដើម្បីព្រីន PDF A4 Landscape!",
                mime_type="text/html",
                reply_markup=_main_menu_keyboard(),
            )
        if data == "cmd:backup":
            b_bytes = json.dumps(app_data, ensure_ascii=False, indent=2).encode("utf-8")
            return send_telegram_document(
                chat_id,
                f"SMS-Attendance-Backup-{datetime.date.today().isoformat()}.json",
                b_bytes,
                caption=f"💾 <b>ឯកសារ Backup ប្រព័ន្ធ {SYSTEM_NAME} ពេញលេញ</b>\n👥 សិស្ស {len(app_data.get('students') or [])} នាក់ · អាច Restore លើម៉ាស៊ីនណាក៏បានក្នុង ២ វិនាទី!",
                mime_type="application/json",
            )
        if data == "cmd:rbac":
            lines = [f"🛡️ <b>ប្រព័ន្ធសិទ្ធិ RBAC ({len(ROLES_META)} តួនាទី × {len(PERMISSIONS_LIST)} សិទ្ធិ)</b>", "━━━━━━━━━━━━━━━━━━"]
            for code, meta in ROLES_META.items():
                perms = ROLE_PERMISSIONS.get(code, [])
                lines.append(f"• <b>{html.escape(meta['name_kh'])}</b> (<code>{code}</code>): <b>{len(perms)}/{len(PERMISSIONS_LIST)}</b> សិទ្ធិ")
            lines.append("━━━━━━━━━━━━━━━━━━")
            lines.append("💡 វាយ <code>/audit</code> ដើម្បីមើលកំណត់ត្រាសុវត្ថិភាព Login & GPS")
            return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())
        if data.startswith("cmd:sub:"):
            code = data.split(":", 2)[2]
            conn = sqlite3.connect(db_path)
            c = conn.cursor()
            c.execute(
                "INSERT OR IGNORE INTO telegram_subscriptions (chat_id, telegram_user, student_code, created_at) VALUES (?, ?, ?, ?)",
                (str(chat_id), tg_username, code, datetime.datetime.now().isoformat()),
            )
            conn.commit()
            conn.close()
            return send_telegram_message(chat_id, f"✅ បានភ្ជាប់ជូនដំណឹងអាណាព្យាបាលសម្រាប់សិស្ស <code>{html.escape(code)}</code> រួចរាល់!")
        return {"ok": True}

    message = update.get("message") or update.get("edited_message")
    if not message:
        return {"ok": True, "ignored": True}

    chat_id = (message.get("chat") or {}).get("id")
    from_user = message.get("from") or {}
    tg_username = from_user.get("username") or from_user.get("first_name") or str(chat_id)

    # 2. Handle Telegram GPS Location pin
    if "location" in message:
        loc = message["location"]
        lat, lng = float(loc.get("latitude")), float(loc.get("longitude"))
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute(
            "INSERT OR REPLACE INTO telegram_user_locations (chat_id, lat, lng, updated_at) VALUES (?, ?, ?, ?)",
            (str(chat_id), lat, lng, datetime.datetime.now().isoformat()),
        )
        conn.commit()
        conn.close()

        geo = (app_data.get("settings") or {}).get("geofence") or {}
        allowed, dist_m, geo_msg = verify_geofence(
            lat, lng,
            geo.get("lat", 11.9934), geo.get("lng", 105.4635),
            float(geo.get("radius", geo.get("radiusMeters", 150)) or 150),
            bool(geo.get("enabled", True)),
        )
        if allowed:
            msg = (
                f"✅ <b>ផ្ទៀងផ្ទាត់ទីតាំង GPS ក្នុងបរិវេណសាលាជោគជ័យ!</b>\n"
                f"📍 <code>{lat:.5f}, {lng:.5f}</code> · 📏 ចម្ងាយ <b>{dist_m}m</b>\n"
                f"👉 វាយ <code>/scan 0001</code> ដើម្បីស្កេនវត្តមានសិស្សឥឡូវនេះ!"
            )
        else:
            msg = (
                f"🚫 <b>ទីតាំង GPS នៅក្រៅរង្វង់បរិវេណសាលា!</b>\n"
                f"📍 <code>{lat:.5f}, {lng:.5f}</code> · 📏 ចម្ងាយ <b>{dist_m}m</b>\n"
                f"⚠️ {html.escape(geo_msg)}"
            )
        return send_telegram_message(chat_id, msg, _main_menu_keyboard())

    text = (message.get("text") or "").strip()
    if not text:
        return {"ok": True}

    # Quick Reply-Keyboard shortcuts
    shortcuts = {
        "📊 វត្តមានថ្ងៃនេះ": "/today",
        "🏫 ៨ បន្ទប់": "/rooms",
        "📋 បញ្ជីសិស្ស": "/list",
        "🥇 Top 10": "/top",
        "📑 របាយការណ៍ក្រសួង": "/report",
        "🧭 ម៉ឺនុយពេញ": "/menu",
    }
    text = shortcuts.get(text, text)
    if text.startswith("SMS-ATT|"):
        text = f"/scan {text}"

    parts = text.split(None, 1)
    cmd = parts[0].split("@")[0].lower()
    arg = parts[1].strip() if len(parts) > 1 else ""

    # ---- /start & /menu ----
    if cmd in ("/start", "/menu"):
        school_name = html.escape((app_data.get("settings") or {}).get("schoolName") or SYSTEM_NAME)
        total_st = len(app_data.get("students") or [])
        welcome = (
            f"🎓 <b>{SYSTEM_NAME} Enterprise Bot (@{BOT_USERNAME})</b>\n"
            f"🏫 <b>{school_name}</b> · ខេត្តកំពង់ចាម (សិស្ស {total_st} នាក់)\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"គ្រប់មុខងារទាំងអស់ក្នុងប្រព័ន្ធប្រើបានផ្ទាល់លើ Telegram៖\n"
            f"🪪 <code>/card 0001</code> · <code>/cards A1</code> — ផលិតកាត QR ព្រីន A4 ភ្លាមៗ\n"
            f"🏆 <code>/score 0001</code> · <code>/bulletin 0001</code> — ពិន្ទុ ១២ មុខ & ព្រឹត្តិបត្រ A4\n"
            f"📋 <code>/list A1</code> · <code>/export A1</code> · <code>/search ស្គន់</code> — បញ្ជីសិស្ស & Excel\n"
            f"📷 <code>/scan 0001</code> · <code>/mark 0001 absent</code> — វត្តមាន QR+GPS\n"
            f"📊 <code>/today</code> · <code>/absent</code> · <code>/rooms</code> · <code>/top</code>\n"
            f"📑 <code>/report</code> · <code>/scorelink</code> · <code>/agestats</code> · <code>/subjects</code>\n"
            f"➕ <code>/addstudent</code> · 🛡️ <code>/rbac</code> · <code>/audit</code> · 💾 <code>/backup</code>\n"
            f"🔔 <code>/subscribe 0001</code> · <code>/chatid</code> · <code>/help</code>"
        )
        if cmd == "/start":
            send_telegram_message(chat_id, "📍 ប៊ូតុងរហ័ស និងផ្ញើ GPS ត្រូវបានបើកនៅខាងក្រោម៖", _location_reply_keyboard())
        return send_telegram_message(chat_id, welcome, _main_menu_keyboard())

    # ---- /help ----
    if cmd == "/help":
        help_txt = (
            f"📖 <b>សៀវភៅណែនាំពាក្យបញ្ជាពេញលេញ (@{BOT_USERNAME})</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"<b>១. ផលិតកាត QR & ព័ត៌មានសិស្ស</b>\n"
            f"• <code>/card 0001</code> — ផលិតកាត QR សិស្ស ១ នាក់ភ្លាម (HTML A4 + SVG)\n"
            f"• <code>/cards A1</code> — ផលិតកាត QR ១ បន្ទប់ពេញ (៩ កាត/A4)\n"
            f"• <code>/student 0001</code> — ប្រវត្តិរូបសិស្សពេញលេញ\n"
            f"• <code>/list [A1/១២ក]</code> — បញ្ជីឈ្មោះសិស្សបែងចែកទំព័រ\n"
            f"• <code>/search &lt;ពាក្យ&gt;</code> — ស្វែងរកតាមឈ្មោះ/អត្តលេខ/ភូមិ/សាលា\n"
            f"• <code>/export [A1/ALL]</code> — ទាញបញ្ជីឈ្មោះសិស្សជា Excel (.csv)\n"
            f"• <code>/addstudent 0201|សុខ ចាន់|ប្រុស|១២ក|បន្ទប់ D1</code> — បន្ថែមសិស្សថ្មី\n\n"
            f"<b>២. ពិន្ទុប្រឡង & MoEYS Score Linkage</b>\n"
            f"• <code>/score 0001</code> — ពិន្ទុលម្អិតទាំង ១២ មុខវិជ្ជា + ចំណាត់ថ្នាក់\n"
            f"• <code>/bulletin 0001</code> — ទាញព្រឹត្តិបត្រពិន្ទុផ្លូវការ A4\n"
            f"• <code>/top [A1/១២ក]</code> — តារាងកិត្តិយស Top 10\n"
            f"• <code>/scorelink [A1]</code> — តារាងភ្ជាប់វត្តមាន-ពិន្ទុ (Excel)\n"
            f"• <code>/subjects</code> — តារាង ១២ មុខវិជ្ជា & មេគុណក្រសួង\n\n"
            f"<b>៣. វត្តមានឆ្លាតវៃ QR+GPS & របាយការណ៍</b>\n"
            f"• <code>/scan 0001</code> — ស្កេនវត្តមាន (ផ្ទៀងផ្ទាត់ GPS 150m)\n"
            f"• <code>/mark 0001 absent|late|permission|present</code> — ស្រង់វត្តមានរហ័ស\n"
            f"• <code>/today</code> · <code>/absent</code> · <code>/rooms</code> · <code>/agestats</code>\n"
            f"• <code>/report [month|quarter|semester|year]</code> — របាយការណ៍ក្រសួង A4\n"
            f"• <code>/geofence [lat lng radius]</code> — ពិនិត្យ/កំណត់ GPS សាលា\n\n"
            f"<b>៤. ជូនដំណឹង · RBAC · Backup</b>\n"
            f"• <code>/subscribe 0001</code> ឬ <code>/subscribe ALL</code> · <code>/unsubscribe</code> · <code>/chatid</code>\n"
            f"• <code>/rbac</code> · <code>/audit</code> · <code>/backup</code>"
        )
        return send_telegram_message(chat_id, help_txt, _main_menu_keyboard())

    # ---- /card & /cards ----
    if cmd == "/card":
        if not arg:
            return send_telegram_message(chat_id, "💡 បញ្ចូលអត្តលេខ ឬឈ្មោះសិស្ស ឧទាហរណ៍៖ <code>/card 0001</code>")
        return _send_single_card(chat_id, app_data, arg)

    if cmd == "/cards":
        return _send_room_cards(chat_id, app_data, arg or "A1")

    # ---- /student & /search & /list & /export ----
    if cmd == "/student":
        if not arg:
            return send_telegram_message(chat_id, "💡 ឧទាហរណ៍៖ <code>/student 0001</code> ឬ <code>/student សុខ ដារ៉ា</code>")
        st = _find_student(app_data, arg)
        if not st:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស «{html.escape(arg)}» ទេ")
        return send_telegram_message(chat_id, build_student_card_text(app_data, st), _student_actions_keyboard(str(st.get("studentId", ""))))

    if cmd == "/search":
        if not arg:
            return send_telegram_message(chat_id, "💡 បញ្ចូលពាក្យស្វែងរក ឧទាហរណ៍៖ <code>/search សុខ</code> · <code>/search ស្គន់</code> · <code>/search A1</code>")
        q = arg.lower()
        found = []
        for st in app_data.get("students") or []:
            hay = f"{st.get('studentId','')} {st.get('nameKh','')} {st.get('nameEn','')} {st.get('className','')} {st.get('room','')} {st.get('address','')} {st.get('fromSchool','')}".lower()
            if q in hay:
                found.append(st)
        if not found:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្សត្រូវនឹង «{html.escape(arg)}» ទេ")
        lines = [f"🔍 <b>លទ្ធផលស្វែងរក «{html.escape(arg)}» — ឃើញ {len(found)} នាក់</b>", "━━━━━━━━━━━━━━━━━━"]
        for st in found[:20]:
            lines.append(
                f"• <code>{html.escape(str(st.get('studentId', '')))}</code> <b>{html.escape(st.get('nameKh', ''))}</b> ({html.escape(st.get('gender', ''))}) — {html.escape(st.get('className', ''))} ({html.escape(st.get('room', ''))})"
            )
        if len(found) > 20:
            lines.append(f"<i>... និង {len(found) - 20} នាក់ទៀត</i>")
        lines.append("💡 វាយ <code>/student &lt;ID&gt;</code> · <code>/card &lt;ID&gt;</code> · <code>/score &lt;ID&gt;</code>")
        return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())

    if cmd == "/list":
        toks = arg.split()
        rq = toks[0] if toks else "ALL"
        pg = int(toks[1]) if len(toks) > 1 and toks[1].isdigit() else 1
        return _send_paginated_list(chat_id, app_data, rq, pg)

    if cmd == "/export":
        rq = arg or "ALL"
        matched, label = _filter_students_by_room(app_data, rq)
        if not matched:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្សក្នុង «{html.escape(rq)}» ទេ")
        csv_bytes = generate_roster_csv(app_data, matched)
        return send_telegram_document(
            chat_id,
            f"SMS_Attendance_Roster_{rq.replace(' ', '_')}.csv",
            csv_bytes,
            caption=f"📥 <b>បញ្ជីឈ្មោះសិស្សពេញលេញ + ពិន្ទុ + វត្តមាន ({html.escape(label)} · {len(matched)} នាក់)</b>\n📊 ឯកសារ Excel (.csv) គាំទ្រ Khmer Unicode ១០០%!",
            mime_type="text/csv",
            reply_markup=_main_menu_keyboard(),
        )

    # ---- /score, /bulletin, /top, /scorelink, /subjects ----
    if cmd == "/score":
        if not arg:
            return send_telegram_message(chat_id, "💡 ឧទាហរណ៍៖ <code>/score 0001</code>")
        st = _find_student(app_data, arg)
        if not st:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស «{html.escape(arg)}» ទេ")
        return send_telegram_message(chat_id, build_detailed_score_text(app_data, st), _student_actions_keyboard(str(st.get("studentId", ""))))

    if cmd == "/bulletin":
        if not arg:
            return send_telegram_message(chat_id, "💡 ឧទាហរណ៍៖ <code>/bulletin 0001</code>")
        return _send_bulletin(chat_id, app_data, arg)

    if cmd == "/top":
        return _send_top_honor_roll(chat_id, app_data, arg)

    if cmd == "/scorelink":
        rq = arg or "ALL"
        matched, label = _filter_students_by_room(app_data, rq)
        if not matched:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញបន្ទប់ «{html.escape(rq)}» ទេ")
        csv_bytes = generate_roster_csv(app_data, matched)
        return send_telegram_document(
            chat_id,
            f"MoEYS_Score_Attendance_Link_{rq.replace(' ', '_')}.csv",
            csv_bytes,
            caption=f"⚖️ <b>តារាងភ្ជាប់វត្តមាន-ពិន្ទុប្រឡង MoEYS ({html.escape(label)} · {len(matched)} នាក់)</b>\nរួមមាន ពិន្ទុដើម · អវត្តមាន/យឺត/ច្បាប់ · បូក/ដក Δ · មធ្យមភាគ · និទ្ទេស · ចំណាត់ថ្នាក់!",
            mime_type="text/csv",
            reply_markup=_main_menu_keyboard(),
        )

    if cmd == "/subjects":
        subjs = app_data.get("subjects") or []
        total_coef = sum(float(s.get("coefficient", 1) or 1) for s in subjs)
        total_max = sum(float(s.get("maxScore", 50) or 50) for s in subjs)
        lines = [f"📚 <b>តារាងមុខវិជ្ជា & មេគុណក្រសួង ({len(subjs)} មុខវិជ្ជា)</b>", "━━━━━━━━━━━━━━━━━━"]
        for i, s in enumerate(subjs, start=1):
            lines.append(f"{i:02d}. <b>{html.escape(s.get('name', ''))}</b> — ពិន្ទុពេញ {int(s.get('maxScore', 50))} · មេគុណ ×{int(s.get('coefficient', 1))}")
        lines.append("━━━━━━━━━━━━━━━━━━")
        lines.append(f"សរុបពិន្ទុពេញ៖ <b>{int(total_max)}</b> | មេគុណសរុប៖ <b>{int(total_coef)}</b>")
        return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())

    # ---- /today, /absent, /rooms, /agestats, /report ----
    if cmd == "/today":
        return send_telegram_message(chat_id, build_today_summary_text(app_data), _main_menu_keyboard())

    if cmd == "/absent":
        return _send_absent_list(chat_id, app_data)

    if cmd == "/rooms":
        return send_telegram_message(chat_id, build_rooms_summary_text(app_data), _main_menu_keyboard())

    if cmd == "/agestats":
        students = app_data.get("students") or []
        yr_now = datetime.date.today().year
        by_age = Counter()
        female = sum(1 for s in students if s.get("gender") == "ស្រី")
        for s in students:
            dob = str(s.get("dob") or "")
            if len(dob) >= 4 and dob[:4].isdigit():
                by_age[yr_now - int(dob[:4])] += 1
        lines = [
            f"📊 <b>ស្ថិតិសិស្សតាមអាយុ និងភេទ ({len(students)} នាក់)</b>",
            f"👨 ប្រុស៖ <b>{len(students) - female} នាក់</b> ({round(((len(students)-female)/len(students))*100,1) if students else 0}%) | 👩 ស្រី៖ <b>{female} នាក់</b> ({round((female/len(students))*100,1) if students else 0}%)",
            "━━━━━━━━━━━━━━━━━━",
        ]
        for age in sorted(by_age.keys()):
            lines.append(f"• អាយុ <b>{age} ឆ្នាំ</b>៖ {by_age[age]} នាក់")
        return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())

    if cmd == "/report":
        period = (arg.split()[0].lower() if arg else "month")
        if period not in ("month", "quarter", "semester", "year"):
            period = "month"
        students = app_data.get("students") or []
        html_bytes = generate_moeys_report_html(app_data, period, students)
        csv_bytes = generate_roster_csv(app_data, students)
        send_telegram_document(
            chat_id,
            f"MoEYS_Report_{period}_{datetime.date.today().isoformat()}.html",
            html_bytes,
            caption=f"📑 <b>របាយការណ៍ផ្លូវការក្រសួងអប់រំ ({period}) — A4 Landscape</b>\n👥 សិស្សសរុប {len(students)} នាក់ · ចុចបើកដើម្បីព្រីន PDF!",
            mime_type="text/html",
        )
        return send_telegram_document(
            chat_id,
            f"MoEYS_Report_{period}_{datetime.date.today().isoformat()}.csv",
            csv_bytes,
            caption=f"📊 <b>ទិន្នន័យ Excel របាយការណ៍ក្រសួង ({period})</b>",
            mime_type="text/csv",
            reply_markup=_main_menu_keyboard(),
        )

    # ---- /mark (quick attendance) & /scan (GPS Geofencing QR) & /geofence ----
    if cmd == "/mark":
        toks = arg.split()
        if len(toks) < 2:
            return send_telegram_message(
                chat_id,
                "💡 <b>របៀបស្រង់វត្តមានរហ័ស៖</b>\n"
                "<code>/mark 0001 present</code> (មកទាន់ម៉ោង)\n"
                "<code>/mark 0001 absent</code> (អវត្តមាន)\n"
                "<code>/mark 0001 permission</code> (សុំច្បាប់)\n"
                "<code>/mark 0001 late</code> (ចូលយឺត)\n"
                "<code>/mark 0001 early_leave</code> (ចេញមុនម៉ោង)",
            )
        st = _find_student(app_data, toks[0])
        status = toks[1].lower()
        valid = {"present", "absent", "permission", "late", "early_leave"}
        if not st:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស <code>{html.escape(toks[0])}</code> ទេ")
        if status not in valid:
            return send_telegram_message(chat_id, "❌ ស្ថានភាពត្រូវជា៖ <code>present</code>, <code>absent</code>, <code>permission</code>, <code>late</code>, ឬ <code>early_leave</code>")

        now_dt = datetime.datetime.now()
        today_iso = now_dt.strftime("%Y-%m-%d")
        sess = "afternoon" if now_dt.hour >= 12 else "morning"
        app_data.setdefault("attendance", {}).setdefault(today_iso, {"morning": {}, "afternoon": {}})
        app_data["attendance"][today_iso].setdefault(sess, {})[st["id"]] = status
        _save_admin_app_data(db_path, app_data)
        log_audit(db_path, f"tg:{tg_username}", "telegram", "ATTENDANCE_MARK", "/api/telegram/webhook", f"Student={st.get('studentId')} status={status}", str(chat_id), "allowed")

        notify_qr_scan_event(
            db_path, app_data, st,
            {"date": today_iso, "scanTime": now_dt.strftime("%H:%M:%S"), "status": status},
            blocked_geofence=False,
        )
        return send_telegram_message(
            chat_id,
            f"✅ <b>បានកត់ត្រាវត្តមានជោគជ័យ!</b>\n👤 <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code>)\n📌 ស្ថានភាព៖ <b>{status}</b> ({today_iso} · {'ព្រឹក' if sess=='morning' else 'រសៀល'})",
            _student_actions_keyboard(str(st.get("studentId", ""))),
        )

    if cmd == "/geofence":
        geo = (app_data.get("settings") or {}).get("geofence") or {"enabled": True, "lat": 11.9934, "lng": 105.4635, "radius": 150}
        toks = arg.split()
        if len(toks) >= 3:
            try:
                lat, lng, rad = float(toks[0]), float(toks[1]), float(toks[2])
                app_data.setdefault("settings", {})["geofence"] = {"enabled": True, "lat": lat, "lng": lng, "radius": rad}
                _save_admin_app_data(db_path, app_data)
                return send_telegram_message(chat_id, f"✅ បានកំណត់ទីតាំង GPS សាលាថ្មី៖ <code>{lat}, {lng}</code> | រង្វង់ <b>{rad}m</b>")
            except Exception:
                pass
        return send_telegram_message(
            chat_id,
            f"🛡️ <b>ការកំណត់ GPS Geofencing សាលា (Anti-Home Scan)</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"📍 Latitude: <code>{geo.get('lat', 11.9934)}</code>\n"
            f"📍 Longitude: <code>{geo.get('lng', 105.4635)}</code>\n"
            f"⭕ រង្វង់អនុញ្ញាត៖ <b>{geo.get('radius', geo.get('radiusMeters', 150))} ម៉ែត្រ</b>\n"
            f"🔒 ស្ថានភាព៖ <b>{'បើកការពារ' if geo.get('enabled', True) else 'បិទ'}</b>\n\n"
            f"💡 កែទីតាំងថ្មី៖ <code>/geofence 11.9934 105.4635 150</code>",
        )

    if cmd == "/scan":
        if not arg:
            return send_telegram_message(
                chat_id,
                "📷 <b>របៀបស្កេនវត្តមាន QR + GPS៖</b>\n"
                "១. ចុចប៊ូតុង <b>📍 ផ្ញើទីតាំង GPS សាលា</b>\n"
                "២. វាយ <code>/scan 0001</code> ឬផ្ញើកូដ <code>SMS-ATT|v1|0001|...</code>",
                _location_reply_keyboard(),
            )
        toks = arg.split()
        qr_code = toks[0]
        gps_lat = gps_lng = None
        if len(toks) >= 3:
            try:
                gps_lat, gps_lng = float(toks[1]), float(toks[2])
            except Exception:
                pass
        if gps_lat is None or gps_lng is None:
            conn = sqlite3.connect(db_path)
            c = conn.cursor()
            c.execute("SELECT lat, lng FROM telegram_user_locations WHERE chat_id = ?", (str(chat_id),))
            loc_row = c.fetchone()
            conn.close()
            if loc_row:
                gps_lat, gps_lng = loc_row[0], loc_row[1]

        geo = (app_data.get("settings") or {}).get("geofence") or {}
        allowed_geo, dist_m, geo_msg = verify_geofence(
            gps_lat, gps_lng,
            geo.get("lat", 11.9934), geo.get("lng", 105.4635),
            float(geo.get("radius", geo.get("radiusMeters", 150)) or 150),
            bool(geo.get("enabled", True)),
        )
        if not allowed_geo:
            log_audit(db_path, f"tg:{tg_username}", "telegram", "GEOFENCE_BLOCKED", "/api/telegram/webhook", f"Code={qr_code} | {geo_msg}", str(chat_id), "blocked")
            return send_telegram_message(
                chat_id,
                f"🚫 <b>ហាមស្កេនក្រៅរង្វង់សាលា (GPS Geofencing Lock)!</b>\n⚠️ {html.escape(geo_msg)}\n\n📍 ចុច <b>ផ្ញើទីតាំង GPS សាលា</b> ជាមុនសិន!",
                _location_reply_keyboard(),
            )

        st = _find_student(app_data, qr_code)
        if not st:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស <code>{html.escape(qr_code)}</code> ទេ")

        now_dt = datetime.datetime.now()
        today_iso = now_dt.strftime("%Y-%m-%d")
        now_time = now_dt.strftime("%H:%M:%S")
        session_key = "afternoon" if now_dt.hour >= 12 else "morning"
        schedule = (app_data.get("settings") or {}).get("attendanceSchedule") or {}

        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute(
            "SELECT COUNT(*) FROM attendance_qr_logs WHERE student_id = ? AND attendance_date = ? AND session_key = ? AND action_type = 'check_in'",
            (str(st["id"]), today_iso, session_key),
        )
        already_in = (c.fetchone() or [0])[0] > 0
        action_type = "check_out" if already_in else "check_in"
        status_code = classify_scan_status(action_type, session_key, now_dt, schedule)
        status_kh = {
            "present": "មកទាន់ម៉ោង (Present)",
            "late": "ចូលក្រោយម៉ោង (Late)",
            "checkout": "ចេញពីរៀនត្រឹមត្រូវ (Check-Out)",
            "early_leave": "ចេញមុនម៉ោងកំណត់ (Early Leave)",
        }.get(status_code, status_code)

        c.execute(
            """
            INSERT INTO attendance_qr_logs (
                owner_username, student_id, student_code, student_name, attendance_date,
                session_key, action_type, status, scan_time, scan_method, qr_payload,
                gps_lat, gps_lng, distance_meters, geofence_verified, recorded_by, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "admin", str(st["id"]), str(st.get("studentId", "")), str(st.get("nameKh", "")),
                today_iso, session_key, action_type, status_code, now_time, "telegram_qr", qr_code,
                gps_lat, gps_lng, dist_m, 1, f"tg:{tg_username}", geo_msg, now_dt.isoformat(),
            ),
        )
        conn.commit()
        conn.close()

        app_data.setdefault("attendance", {}).setdefault(today_iso, {"morning": {}, "afternoon": {}})
        app_data["attendance"][today_iso].setdefault(session_key, {})[st["id"]] = status_code
        _save_admin_app_data(db_path, app_data)
        log_audit(db_path, f"tg:{tg_username}", "telegram", "QR_SCAN", "/api/telegram/webhook", f"Student={st.get('studentId')} status={status_code} dist={dist_m}m", str(chat_id), "allowed")

        return send_telegram_message(
            chat_id,
            f"✅ <b>ស្កេនវត្តមានជោគជ័យ (Telegram + GPS)!</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"👤 <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code>)\n"
            f"🏫 {html.escape(st.get('className', ''))} · {html.escape(st.get('room', ''))}\n"
            f"📌 ស្ថានភាព៖ <b>{html.escape(status_kh)}</b>\n"
            f"🕒 ម៉ោង៖ <code>{today_iso} {now_time}</code>\n"
            f"📍 ចម្ងាយ GPS ក្នុងសាលា៖ <b>{dist_m}m</b> ✓",
            _student_actions_keyboard(str(st.get("studentId", ""))),
        )

    # ---- /addstudent ----
    if cmd == "/addstudent":
        fields = [f.strip() for f in arg.split("|")]
        if len(fields) < 3:
            return send_telegram_message(
                chat_id,
                "💡 <b>របៀបបន្ថែមសិស្សថ្មីពី Telegram៖</b>\n"
                "<code>/addstudent 0201 | សុខ ចាន់ | ប្រុស | ១២ក | បន្ទប់ D1</code>",
            )
        sid_code = fields[0]
        name_kh = fields[1]
        gender = "ស្រី" if fields[2] in ("ស្រី", "f", "F", "female") else "ប្រុស"
        cls_name = fields[3] if len(fields) > 3 and fields[3] else "១២ក"
        room_name = fields[4] if len(fields) > 4 and fields[4] else "បន្ទប់ D1"

        if _find_student(app_data, sid_code):
            return send_telegram_message(chat_id, f"⚠️ អត្តលេខ <code>{html.escape(sid_code)}</code> មានក្នុងប្រព័ន្ធរួចហើយ!")

        new_st = {
            "id": f"STU_TG_{sid_code}",
            "studentId": sid_code,
            "nameKh": name_kh,
            "nameEn": "",
            "gender": gender,
            "dob": "2008-01-01",
            "grade": f"ថ្នាក់ទី {cls_name}",
            "className": cls_name,
            "room": room_name,
            "fromSchool": "វិទ្យាល័យព្រះសីហនុ កំពង់ចាម",
            "isRepeater": False,
            "address": "ភូមិទី៧ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
            "photo": "",
            "parents": {"fatherName": "", "fatherJob": "", "fatherPhone": "", "motherName": "", "motherJob": "", "motherPhone": "", "address": "ភូមិទី៧ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម"},
        }
        app_data.setdefault("students", []).append(new_st)
        _save_admin_app_data(db_path, app_data)
        return send_telegram_message(
            chat_id,
            f"✅ <b>បានបន្ថែមសិស្សថ្មីជោគជ័យ!</b>\n👤 <b>{html.escape(name_kh)}</b> (<code>{html.escape(sid_code)}</code> · {gender} · {html.escape(cls_name)} {html.escape(room_name)})\nសិស្សសរុបឥឡូវ៖ <b>{len(app_data['students'])} នាក់</b>",
            _student_actions_keyboard(sid_code),
        )

    # ---- /rbac, /audit, /backup ----
    if cmd == "/rbac":
        lines = [f"🛡️ <b>តារាងសិទ្ធិ RBAC ({len(ROLES_META)} តួនាទី × {len(PERMISSIONS_LIST)} សិទ្ធិ)</b>", "━━━━━━━━━━━━━━━━━━"]
        for code, meta in ROLES_META.items():
            perms = ROLE_PERMISSIONS.get(code, [])
            lines.append(f"• <b>{html.escape(meta['name_kh'])}</b> (<code>{code}</code>): <b>{len(perms)}/{len(PERMISSIONS_LIST)}</b> សិទ្ធិ")
        return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())

    if cmd == "/audit":
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute("SELECT created_at, username, action, status, details FROM audit_logs ORDER BY id DESC LIMIT 12")
        rows = c.fetchall()
        conn.close()
        if not rows:
            return send_telegram_message(chat_id, "🛡️ មិនទាន់មានកំណត់ត្រាសុវត្ថិភាពនៅឡើយទេ។")
        lines = ["🛡️ <b>កំណត់ត្រាសុវត្ថិភាពចុងក្រោយ (Audit Trail)</b>", "━━━━━━━━━━━━━━━━━━"]
        for ts, uname, act, st_val, det in rows:
            ico = "✅" if st_val == "allowed" else "🚫"
            lines.append(f"{ico} <code>{html.escape(str(ts)[:16])}</code> · <b>{html.escape(str(uname))}</b> · <code>{html.escape(str(act))}</code>\n   <i>{html.escape(str(det or '')[:70])}</i>")
        return send_telegram_message(chat_id, "\n".join(lines), _main_menu_keyboard())

    if cmd == "/backup":
        b_bytes = json.dumps(app_data, ensure_ascii=False, indent=2).encode("utf-8")
        return send_telegram_document(
            chat_id,
            f"SMS-Attendance-Backup-{datetime.date.today().isoformat()}.json",
            b_bytes,
            caption=f"💾 <b>ឯកសារ Backup ពេញលេញ ({SYSTEM_NAME})</b>\n👥 សិស្ស {len(app_data.get('students') or [])} នាក់ · មុខវិជ្ជា {len(app_data.get('subjects') or [])}",
            mime_type="application/json",
            reply_markup=_main_menu_keyboard(),
        )

    # ---- /subscribe, /unsubscribe, /chatid ----
    if cmd == "/chatid":
        return send_telegram_message(
            chat_id,
            f"🆔 <b>Telegram Chat ID របស់អ្នក៖</b>\n<code>{chat_id}</code>\n\n"
            f"💡 ចម្លងលេខនេះទៅដាក់ក្នុង <b>SMS-Attendance Web → Telegram Bot</b> ដើម្បីទទួលសារជូនដំណឹងស្វ័យប្រវត្តិ!",
        )

    if cmd == "/subscribe":
        target = (arg or "").strip().upper()
        if not target:
            return send_telegram_message(chat_id, "💡 ឧទាហរណ៍៖ <code>/subscribe 0001</code> (អាណាព្យាបាល) ឬ <code>/subscribe ALL</code> (នាយក/គ្រូ)")
        if target != "ALL":
            st = _find_student(app_data, target)
            if not st:
                return send_telegram_message(chat_id, f"❌ រកមិនឃើញអត្តលេខ <code>{html.escape(target)}</code> ទេ")
            target = str(st.get("studentId")).strip()
            label = f"សិស្ស <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{target}</code>)"
        else:
            label = "<b>សិស្សទាំងអស់ (ALL)</b>"
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute(
            "INSERT OR IGNORE INTO telegram_subscriptions (chat_id, telegram_user, student_code, created_at) VALUES (?, ?, ?, ?)",
            (str(chat_id), tg_username, target, datetime.datetime.now().isoformat()),
        )
        conn.commit()
        conn.close()
        return send_telegram_message(chat_id, f"✅ បានភ្ជាប់ជូនដំណឹង Telegram សម្រាប់ {label} ដោយជោគជ័យ!", _main_menu_keyboard())

    if cmd == "/unsubscribe":
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute("DELETE FROM telegram_subscriptions WHERE chat_id = ?", (str(chat_id),))
        conn.commit()
        conn.close()
        return send_telegram_message(chat_id, "🔕 បានផ្ដាច់ការជូនដំណឹង Telegram រួចរាល់ហើយ។")

    # Smart fallback: if user types a student ID like "0001" directly, show that student!
    st_direct = _find_student(app_data, text)
    if st_direct:
        return send_telegram_message(chat_id, build_student_card_text(app_data, st_direct), _student_actions_keyboard(str(st_direct.get("studentId", ""))))

    return send_telegram_message(
        chat_id,
        f"🤖 វាយអត្តលេខសិស្សផ្ទាល់ (ឧ. <code>0001</code>) ឬចុចម៉ឺនុយខាងក្រោម (ឬ <code>/help</code>)៖",
        _main_menu_keyboard(),
    )
