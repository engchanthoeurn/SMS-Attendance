"""
SMS-Attendance — Official Telegram Bot Engine (@sms_scan_bot)
Zero external dependencies (Python standard library urllib/sqlite3/json only).
Supports:
  - Vercel Serverless Webhook (POST /api/telegram/webhook)
  - Local Long-Polling Runner (python bot_polling.py)
  - Real-time Parent & Admin Attendance Alerts (Present / Late / Check-Out / Early Leave / Geofence Blocked)
  - Interactive Khmer Bot Commands: /start, /help, /student, /score, /scan, /today, /rooms, /report, /subscribe, /unsubscribe, /chatid
  - Native Telegram GPS Location verification using Haversine Geofencing (Anti-Home Scan)

Security: Bot token is ALWAYS read from environment variable TELEGRAM_BOT_TOKEN
(or local git-ignored .env file), NEVER hardcoded in source code.
"""

import datetime
import html
import json
import os
import sqlite3
import urllib.error
import urllib.parse
import urllib.request

from backend.rbac import (
    SYSTEM_NAME,
    classify_scan_status,
    log_audit,
    verify_geofence,
)

DEFAULT_WEB_APP_URL = os.environ.get("APP_PUBLIC_URL", "https://sms-attendance-vert.vercel.app").rstrip("/")
BOT_USERNAME = os.environ.get("TELEGRAM_BOT_USERNAME", "sms_scan_bot").lstrip("@")


def _load_dotenv_if_present():
    """Load key=value pairs from local .env file without overwriting existing env vars."""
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
        with urllib.request.urlopen(req, timeout=12) as resp:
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
    payload = {
        "chat_id": str(chat_id),
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    if reply_markup:
        payload["reply_markup"] = reply_markup
    return telegram_api_call("sendMessage", payload, token=token)


def register_bot_commands(token: str = "") -> dict:
    commands = [
        {"command": "start", "description": "ចាប់ផ្តើមប្រើប្រាស់ប្រព័ន្ធ SMS-Attendance"},
        {"command": "student", "description": "ស្វែងរកព័ត៌មានសិស្ស (ឧ. /student 0001)"},
        {"command": "score", "description": "មើលពិន្ទុប្រឡង និងវត្តមាន MoEYS (/score 0001)"},
        {"command": "scan", "description": "ស្កេនវត្តមាន QR + GPS (/scan 0001)"},
        {"command": "today", "description": "របាយការណ៍វត្តមានសិស្សប្រចាំថ្ងៃ"},
        {"command": "rooms", "description": "ស្ថិតិសិស្សតាមបន្ទប់ និងកម្រិតថ្នាក់"},
        {"command": "report", "description": "របាយការណ៍សង្ខេបក្រសួង (ខែ/ត្រីមាស/ឆ្នាំ)"},
        {"command": "subscribe", "description": "ភ្ជាប់ជូនដំណឹងអាណាព្យាបាល (/subscribe 0001)"},
        {"command": "unsubscribe", "description": "ផ្ដាច់ការជូនដំណឹង Telegram"},
        {"command": "chatid", "description": "មើលលេខសម្គាល់ Chat ID របស់អ្នក"},
        {"command": "help", "description": "មើលបញ្ជីពាក្យបញ្ជាទាំងអស់"},
    ]
    return telegram_api_call("setMyCommands", {"commands": commands}, token=token)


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
    conn = sqlite3.connect(db_path)
    c = conn.cursor()
    c.execute("UPDATE classroom_users SET app_data = ? WHERE username = 'admin'", (json.dumps(app_data, ensure_ascii=False),))
    conn.commit()
    conn.close()


def _find_student(app_data: dict, query: str):
    q = (query or "").strip()
    if not q:
        return None
    if q.startswith("SMS-ATT|"):
        parts = q.split("|")
        if len(parts) >= 3:
            q = parts[2].strip()
    q_low = q.lower()
    students = app_data.get("students") or []
    # Exact ID match first
    for st in students:
        if str(st.get("studentId", "")).strip().lower() == q_low or str(st.get("id", "")).strip().lower() == q_low:
            return st
    # Partial Khmer / English name match
    for st in students:
        name_kh = str(st.get("nameKh", "")).lower()
        name_en = str(st.get("nameEn", "")).lower()
        if q_low in name_kh or q_low in name_en:
            return st
    return None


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

    # Compute latest exam raw total & coefficient avg (sem1 or m1)
    subjects = app_data.get("subjects") or []
    st_exams = (app_data.get("exams") or {}).get(sid) or {}
    raw_total = 0.0
    total_coef = 0.0
    for subj in subjects:
        name = subj.get("name", "")
        coef = float(subj.get("coefficient", 1) or 1)
        rec = st_exams.get(name) or {}
        val = rec.get("sem1")
        if val in (None, ""):
            val = rec.get("m1")
        if val not in (None, ""):
            try:
                raw_total += float(val)
                total_coef += coef
            except Exception:
                pass

    final_total = max(0.0, raw_total + adj)
    avg = (final_total / total_coef) if total_coef > 0 else 0.0
    if avg >= 45:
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
        grade = "F (ខ្សោយ)" if total_coef > 0 else "មិនទាន់មានពិន្ទុ"

    return {
        "present": present,
        "absent": absent,
        "permission": permission,
        "late": late,
        "early": early,
        "adjustment": round(adj, 2),
        "rawTotal": round(raw_total, 2),
        "finalTotal": round(final_total, 2),
        "avg": round(avg, 2),
        "grade": grade,
    }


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

    morning = day_rec.get("morning") or {}
    afternoon = day_rec.get("afternoon") or {}
    combined = {**morning, **afternoon}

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
        f"🤖 <i>ប្រព័ន្ធ {SYSTEM_NAME} · @{BOT_USERNAME}</i>"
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
    lines.append("💡 វាយ <code>/student 0001</code> ដើម្បីមើលប្រវត្តិរូបសិស្សលម្អិត")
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
        f"🏆 <b>ពិន្ទុភ្ជាប់វត្តមាន (MoEYS)៖</b>\n"
        f"   • ពិន្ទុប្រឡងដើម៖ <b>{stats['rawTotal']}</b>\n"
        f"   • បូក/ដកវត្តមាន៖ <b>{adj_str}</b>\n"
        f"   • ពិន្ទុចុងក្រោយ៖ <b>{stats['finalTotal']}</b> | មធ្យមភាគ៖ <b>{stats['avg']}</b>\n"
        f"   • និទ្ទេស៖ <b>{stats['grade']}</b>"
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
    """
    Sends real-time Telegram alerts on QR scan (Check-In / Late / Check-Out / Early Leave / Geofence Blocked)
    to configured admin/group chat AND any parent subscribed to this student.
    """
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
            f"🕒 ម៉ោងស្កេន៖ <code>{html.escape(str((log_record or {}).get('date', '')))} {html.escape(str((log_record or {}).get('scanTime', '')))}</code>\n"
            f"{dist_line}"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"🤖 <i>ផ្ញើស្វ័យប្រវត្តិដោយ {SYSTEM_NAME} (@{BOT_USERNAME})</i>"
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

    results = []
    for cid in recipients:
        results.append({"chat_id": cid, "result": send_telegram_message(cid, text, token=tok)})
    return results


def _main_menu_keyboard() -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "📊 របាយការណ៍ថ្ងៃនេះ", "callback_data": "cmd:today"},
                {"text": "🏫 ស្ថិតិតាមបន្ទប់ (៨ បន្ទប់)", "callback_data": "cmd:rooms"},
            ],
            [
                {"text": "🎓 គំរូសិស្ស (0001)", "callback_data": "cmd:student:0001"},
                {"text": "🏆 ពិន្ទុ MoEYS (0001)", "callback_data": "cmd:score:0001"},
            ],
            [
                {"text": "🌐 បើកប្រព័ន្ធ SMS-Attendance", "url": DEFAULT_WEB_APP_URL},
            ],
        ]
    }


def _location_reply_keyboard() -> dict:
    return {
        "keyboard": [
            [{"text": "📍 ផ្ញើទីតាំង GPS បច្ចុប្បន្ន (ផ្ទៀងផ្ទាត់សាលា)", "request_location": True}],
            [{"text": "📊 របាយការណ៍ថ្ងៃនេះ"}, {"text": "🏫 ស្ថិតិតាមបន្ទប់"}],
        ],
        "resize_keyboard": True,
        "one_time_keyboard": False,
    }


def handle_telegram_update(db_path: str, update: dict) -> dict:
    """Process one incoming Telegram Update (webhook or polling) and send Khmer reply."""
    init_telegram_tables(db_path)
    app_data = _load_admin_app_data(db_path)

    # 1. Handle Inline Keyboard button clicks
    if "callback_query" in update:
        cb = update["callback_query"]
        cb_id = cb.get("id")
        chat_id = (cb.get("message") or {}).get("chat", {}).get("id")
        data = cb.get("data") or ""
        telegram_api_call("answerCallbackQuery", {"callback_query_id": cb_id})
        if data == "cmd:today":
            return send_telegram_message(chat_id, build_today_summary_text(app_data), _main_menu_keyboard())
        if data == "cmd:rooms":
            return send_telegram_message(chat_id, build_rooms_summary_text(app_data), _main_menu_keyboard())
        if data.startswith("cmd:student:"):
            code = data.split(":", 2)[2]
            st = _find_student(app_data, code)
            msg = build_student_card_text(app_data, st) if st else "❌ រកមិនឃើញសិស្សទេ"
            return send_telegram_message(chat_id, msg, _main_menu_keyboard())
        if data.startswith("cmd:score:"):
            code = data.split(":", 2)[2]
            st = _find_student(app_data, code)
            if not st:
                return send_telegram_message(chat_id, "❌ រកមិនឃើញសិស្សទេ")
            stats = _compute_student_att_and_score(app_data, st)
            adj_str = f"+{stats['adjustment']}" if stats["adjustment"] >= 0 else f"{stats['adjustment']}"
            msg = (
                f"🏆 <b>តារាងភ្ជាប់វត្តមាន-ពិន្ទុ MoEYS</b>\n"
                f"👤 សិស្ស៖ <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code>)\n"
                f"🏫 ថ្នាក់៖ {html.escape(st.get('className', ''))} · {html.escape(st.get('room', ''))}\n"
                f"━━━━━━━━━━━━━━━━━━\n"
                f"📝 ពិន្ទុប្រឡងដើម៖ <b>{stats['rawTotal']}</b>\n"
                f"📋 វត្តមាន៖ មក {stats['present']} · យឺត {stats['late']} · ច្បាប់ {stats['permission']} · អវត្តមាន {stats['absent']}\n"
                f"⚖️ បូក/ដកវត្តមាន (Δ)៖ <b>{adj_str}</b>\n"
                f"⭐ ពិន្ទុសរុបចុងក្រោយ៖ <b>{stats['finalTotal']}</b>\n"
                f"📈 មធ្យមភាគ៖ <b>{stats['avg']}</b> | និទ្ទេស៖ <b>{stats['grade']}</b>"
            )
            return send_telegram_message(chat_id, msg, _main_menu_keyboard())
        return {"ok": True}

    message = update.get("message") or update.get("edited_message")
    if not message:
        return {"ok": True, "ignored": True}

    chat_id = (message.get("chat") or {}).get("id")
    from_user = message.get("from") or {}
    tg_username = from_user.get("username") or from_user.get("first_name") or str(chat_id)

    # 2. Handle shared GPS location pin (saves verified campus GPS for /scan!)
    if "location" in message:
        loc = message["location"]
        lat = float(loc.get("latitude"))
        lng = float(loc.get("longitude"))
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
            geo.get("lat", 11.9934),
            geo.get("lng", 105.4635),
            float(geo.get("radius", geo.get("radiusMeters", 150)) or 150),
            bool(geo.get("enabled", True)),
        )
        if allowed:
            msg = (
                f"✅ <b>បានផ្ទៀងផ្ទាត់ទីតាំង GPS ក្នុងបរិវេណសាលា!</b>\n"
                f"📍 ទីតាំង៖ <code>{lat:.5f}, {lng:.5f}</code>\n"
                f"📏 ចម្ងាយពីសាលា៖ <b>{dist_m}m</b>\n\n"
                f"👉 ឥឡូវអ្នកអាចវាយ <code>/scan 0001</code> ដើម្បីស្កេនវត្តមានសិស្សបានភ្លាម!"
            )
        else:
            msg = (
                f"🚫 <b>ទីតាំង GPS របស់អ្នកនៅក្រៅរង្វង់បរិវេណសាលា!</b>\n"
                f"📍 ទីតាំង៖ <code>{lat:.5f}, {lng:.5f}</code>\n"
                f"📏 ចម្ងាយពីសាលា៖ <b>{dist_m}m</b>\n"
                f"⚠️ {html.escape(geo_msg)}"
            )
        return send_telegram_message(chat_id, msg, _main_menu_keyboard())

    text = (message.get("text") or "").strip()
    if not text:
        return {"ok": True}

    # Map Khmer reply-keyboard quick buttons
    if text == "📊 របាយការណ៍ថ្ងៃនេះ":
        text = "/today"
    elif text == "🏫 ស្ថិតិតាមបន្ទប់":
        text = "/rooms"

    # Accept raw signed QR token directly in chat: SMS-ATT|v1|0001|XXXX
    if text.startswith("SMS-ATT|"):
        text = f"/scan {text}"

    parts = text.split(None, 1)
    cmd = parts[0].split("@")[0].lower()
    arg = parts[1].strip() if len(parts) > 1 else ""

    if cmd == "/start":
        school_name = html.escape((app_data.get("settings") or {}).get("schoolName") or SYSTEM_NAME)
        welcome = (
            f"🎓 <b>សូមស្វាគមន៍មកកាន់ {SYSTEM_NAME} Bot</b>\n"
            f"🏫 <b>{school_name}</b> (ខេត្តកំពង់ចាម)\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"Bot ផ្លូវការ <b>@{BOT_USERNAME}</b> សម្រាប់អាណាព្យាបាល គ្រូបន្ទុកថ្នាក់ និងគណៈគ្រប់គ្រងសាលា៖\n\n"
            f"• <code>/student 0001</code> — ស្វែងរកប្រវត្តិរូបសិស្ស\n"
            f"• <code>/score 0001</code> — មើលពិន្ទុប្រឡង + វត្តមាន MoEYS\n"
            f"• <code>/scan 0001</code> — ស្កេនវត្តមាន QR + ផ្ទៀងផ្ទាត់ GPS\n"
            f"• <code>/today</code> — របាយការណ៍វត្តមានប្រចាំថ្ងៃ\n"
            f"• <code>/rooms</code> — ស្ថិតិសិស្សទាំង ២០០ នាក់ (៨ បន្ទប់)\n"
            f"• <code>/report</code> — របាយការណ៍សង្ខេបក្រសួង (ខែ/ត្រីមាស/ឆ្នាំ)\n"
            f"• <code>/subscribe 0001</code> — ភ្ជាប់ទទួលជូនដំណឹងអាណាព្យាបាល\n"
            f"• <code>/chatid</code> — មើលលេខ Chat ID ដើម្បីភ្ជាប់ជាមួយ Web App"
        )
        send_telegram_message(chat_id, "📍 អ្នកអាចប្រើប៊ូតុងខាងក្រោមដើម្បីផ្ញើ GPS ឬមើលរបាយការណ៍រហ័ស៖", _location_reply_keyboard())
        return send_telegram_message(chat_id, welcome, _main_menu_keyboard())

    if cmd == "/help":
        help_txt = (
            f"📖 <b>បញ្ជីពាក្យបញ្ជា {SYSTEM_NAME} (@{BOT_USERNAME})</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"🔹 <code>/student &lt;ID ឬ ឈ្មោះ&gt;</code> — មើលប្រវត្តិរូបសិស្ស (ឧ. <code>/student 0001</code>)\n"
            f"🔹 <code>/score &lt;ID&gt;</code> — មើលពិន្ទុភ្ជាប់វត្តមាន MoEYS (ឧ. <code>/score 0001</code>)\n"
            f"🔹 <code>/scan &lt;ID ឬ QR&gt;</code> — ស្កេនចូល/ចេញដោយផ្ទៀងផ្ទាត់ GPS សាលា\n"
            f"🔹 <code>/today</code> — របាយការណ៍វត្តមានថ្ងៃនេះ\n"
            f"🔹 <code>/rooms</code> — ស្ថិតិសិស្សតាមបន្ទប់ និងកម្រិតថ្នាក់\n"
            f"🔹 <code>/report</code> — របាយការណ៍ស្តង់ដារក្រសួងអប់រំ\n"
            f"🔹 <code>/subscribe &lt;ID ឬ ALL&gt;</code> — ចុះឈ្មោះទទួលដំណឹងពេលសិស្សស្កេន QR\n"
            f"🔹 <code>/unsubscribe</code> — បញ្ឈប់ការទទួលដំណឹង\n"
            f"🔹 <code>/chatid</code> — មើល Telegram Chat ID របស់អ្នក\n\n"
            f"🌐 <b>Web App:</b> {DEFAULT_WEB_APP_URL}"
        )
        return send_telegram_message(chat_id, help_txt, _main_menu_keyboard())

    if cmd == "/chatid":
        return send_telegram_message(
            chat_id,
            f"🆔 <b>Telegram Chat ID របស់អ្នក៖</b>\n<code>{chat_id}</code>\n\n"
            f"💡 ចម្លងលេខនេះទៅដាក់ក្នុង <b>SMS-Attendance Web → Telegram Bot (@{BOT_USERNAME})</b> ដើម្បីទទួលសារជូនដំណឹងវត្តមានស្វ័យប្រវត្តិ!",
        )

    if cmd == "/today":
        return send_telegram_message(chat_id, build_today_summary_text(app_data), _main_menu_keyboard())

    if cmd == "/rooms":
        return send_telegram_message(chat_id, build_rooms_summary_text(app_data), _main_menu_keyboard())

    if cmd == "/report":
        students = app_data.get("students") or []
        total = len(students)
        female = sum(1 for s in students if s.get("gender") == "ស្រី")
        male = total - female
        scores = [_compute_student_att_and_score(app_data, s) for s in students]
        avg_class = round(sum(x["avg"] for x in scores) / total, 2) if total else 0.0
        passed = sum(1 for x in scores if x["avg"] >= 25.0)
        tot_abs = sum(x["absent"] for x in scores)
        tot_late = sum(x["late"] for x in scores)
        tot_perm = sum(x["permission"] for x in scores)
        msg = (
            f"📑 <b>របាយការណ៍សង្ខេបស្តង់ដារក្រសួងអប់រំ (MoEYS)</b>\n"
            f"🏫 {html.escape((app_data.get('settings') or {}).get('schoolName') or SYSTEM_NAME)}\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"👥 សិស្សសរុប៖ <b>{total} នាក់</b> (ប្រុស {male} · ស្រី {female})\n"
            f"🏫 បន្ទប់សិក្សា៖ <b>៨ បន្ទប់</b> (ថ្នាក់ទី ៧ ដល់ ទី ១២)\n"
            f"📋 សរុបអវត្តមាន៖ <b>{tot_abs}</b> | សុំច្បាប់៖ <b>{tot_perm}</b> | យឺត៖ <b>{tot_late}</b>\n"
            f"🏆 មធ្យមភាគរួម (ភ្ជាប់វត្តមាន)៖ <b>{avg_class} / 50</b>\n"
            f"✅ សិស្សជាប់មធ្យមភាគ៖ <b>{passed} / {total}</b> ({round((passed / total) * 100, 1) if total else 0}%)\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"🖨️ បើកវេបសាយដើម្បីព្រីន PDF A4 ឬទាញ Excel៖ {DEFAULT_WEB_APP_URL}"
        )
        return send_telegram_message(chat_id, msg, _main_menu_keyboard())

    if cmd == "/student":
        if not arg:
            return send_telegram_message(chat_id, "💡 សូមបញ្ចូលអត្តលេខ ឬឈ្មោះសិស្ស ឧទាហរណ៍៖ <code>/student 0001</code> ឬ <code>/student សុខ ដារ៉ា</code>")
        st = _find_student(app_data, arg)
        if not st:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស «{html.escape(arg)}» ទេ (សាកល្បង <code>/student 0001</code> ដល់ <code>0200</code>)")
        return send_telegram_message(chat_id, build_student_card_text(app_data, st), _main_menu_keyboard())

    if cmd == "/score":
        if not arg:
            return send_telegram_message(chat_id, "💡 សូមបញ្ចូលអត្តលេខសិស្ស ឧទាហរណ៍៖ <code>/score 0001</code>")
        st = _find_student(app_data, arg)
        if not st:
            return send_telegram_message(chat_id, f"❌ រកមិនឃើញសិស្ស «{html.escape(arg)}» ទេ")
        stats = _compute_student_att_and_score(app_data, st)
        adj_str = f"+{stats['adjustment']}" if stats["adjustment"] >= 0 else f"{stats['adjustment']}"
        msg = (
            f"🏆 <b>តារាងភ្ជាប់វត្តមាន-ពិន្ទុប្រឡង (MoEYS)</b>\n"
            f"👤 សិស្ស៖ <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code>)\n"
            f"🏫 ថ្នាក់/បន្ទប់៖ {html.escape(st.get('className', ''))} · {html.escape(st.get('room', ''))}\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"📝 ពិន្ទុប្រឡងដើម (Raw)៖ <b>{stats['rawTotal']}</b>\n"
            f"📋 វត្តមាន៖ មក {stats['present']} · យឺត {stats['late']} · ច្បាប់ {stats['permission']} · អវត្តមាន {stats['absent']}\n"
            f"⚖️ ពិន្ទុវត្តមាន (Δ)៖ <b>{adj_str}</b>\n"
            f"⭐ ពិន្ទុសរុបចុងក្រោយ៖ <b>{stats['finalTotal']}</b>\n"
            f"📈 មធ្យមភាគ៖ <b>{stats['avg']}</b> | និទ្ទេស៖ <b>{stats['grade']}</b>"
        )
        return send_telegram_message(chat_id, msg, _main_menu_keyboard())

    if cmd == "/subscribe":
        target = (arg or "").strip().upper()
        if not target:
            return send_telegram_message(
                chat_id,
                "💡 សូមបញ្ចូលអត្តលេខសិស្ស ឧទាហរណ៍៖\n• <code>/subscribe 0001</code> (សម្រាប់អាណាព្យាបាលសិស្ស 0001)\n• <code>/subscribe ALL</code> (សម្រាប់គ្រូ ឬនាយកសាលា ទទួលដំណឹងគ្រប់សិស្ស)",
            )
        if target != "ALL":
            st = _find_student(app_data, target)
            if not st:
                return send_telegram_message(chat_id, f"❌ រកមិនឃើញអត្តលេខសិស្ស <code>{html.escape(target)}</code> ទេ")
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
        return send_telegram_message(
            chat_id,
            f"✅ <b>បានភ្ជាប់ការជូនដំណឹង Telegram ដោយជោគជ័យ!</b>\n"
            f"🔔 អ្នកនឹងទទួលដំណឹងភ្លាមៗរាល់ពេល {label} ស្កេនកាត QR ចូល ឬចេញពីសាលា។",
            _main_menu_keyboard(),
        )

    if cmd == "/unsubscribe":
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute("DELETE FROM telegram_subscriptions WHERE chat_id = ?", (str(chat_id),))
        conn.commit()
        conn.close()
        return send_telegram_message(chat_id, "🔕 បានផ្ដាច់ការជូនដំណឹង Telegram រួចរាល់ហើយ។")

    if cmd == "/scan":
        if not arg:
            return send_telegram_message(
                chat_id,
                "📷 <b>របៀបស្កេនវត្តមានតាម Telegram៖</b>\n"
                "១. ចុចប៊ូតុង <b>📍 ផ្ញើទីតាំង GPS បច្ចុប្បន្ន</b> ដើម្បីផ្ទៀងផ្ទាត់ថាអ្នកនៅក្នុងសាលា\n"
                "២. រួចវាយ <code>/scan 0001</code> ឬស្កេនកាត QR លើវេបសាយផ្ទាល់៖\n"
                f"🌐 {DEFAULT_WEB_APP_URL}",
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
            geo.get("lat", 11.9934),
            geo.get("lng", 105.4635),
            float(geo.get("radius", geo.get("radiusMeters", 150)) or 150),
            bool(geo.get("enabled", True)),
        )
        if not allowed_geo:
            log_audit(db_path, f"tg:{tg_username}", "telegram", "GEOFENCE_BLOCKED", "/api/telegram/webhook", f"Code={qr_code} | {geo_msg}", str(chat_id), "blocked")
            return send_telegram_message(
                chat_id,
                f"🚫 <b>មិនអនុញ្ញាតឱ្យស្កេនទេ (GPS Geofencing Lock)!</b>\n"
                f"⚠️ {html.escape(geo_msg)}\n\n"
                f"📍 សូមចុចប៊ូតុង <b>ផ្ញើទីតាំង GPS បច្ចុប្បន្ន</b> នៅក្នុងបរិវេណសាលាជាមុនសិន។",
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

        # Auto-detect Check-In vs Check-Out if student already checked in today
        conn = sqlite3.connect(db_path)
        c = conn.cursor()
        c.execute(
            "SELECT COUNT(*) FROM attendance_qr_logs WHERE student_id = ? AND attendance_date = ? AND session_key = ? AND action_type = 'check_in'",
            (str(st["id"]), today_iso, session_key),
        )
        already_in = (c.fetchone() or [0])[0] > 0
        action_type = "check_out" if already_in else "check_in"
        status_code = classify_scan_status(action_type, session_key, now_dt, schedule)
        status_kh_map = {
            "present": "មកទាន់ម៉ោង (Present)",
            "late": "ចូលក្រោយម៉ោង (Late)",
            "checkout": "ចេញពីរៀនត្រឹមត្រូវ (Check-Out)",
            "early_leave": "ចេញមុនម៉ោងកំណត់ (Early Leave)",
        }
        status_kh = status_kh_map.get(status_code, status_code)

        # Save to attendance_qr_logs & app_data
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

        reply = (
            f"✅ <b>ស្កេនវត្តមានជោគជ័យ (Telegram + GPS)!</b>\n"
            f"━━━━━━━━━━━━━━━━━━\n"
            f"👤 សិស្ស៖ <b>{html.escape(st.get('nameKh', ''))}</b> (<code>{html.escape(st.get('studentId', ''))}</code>)\n"
            f"🏫 ថ្នាក់/បន្ទប់៖ {html.escape(st.get('className', ''))} · {html.escape(st.get('room', ''))}\n"
            f"📌 ស្ថានភាព៖ <b>{html.escape(status_kh)}</b>\n"
            f"🕒 ម៉ោង៖ <code>{today_iso} {now_time}</code>\n"
            f"📍 ចម្ងាយ GPS ក្នុងសាលា៖ <b>{dist_m}m</b> ✓"
        )
        return send_telegram_message(chat_id, reply, _main_menu_keyboard())

    # Fallback friendly hint
    return send_telegram_message(
        chat_id,
        f"🤖 ខ្ញុំមិនយល់ពាក្យបញ្ជា «{html.escape(text[:60])}» ទេ។\n"
        f"💡 សូមវាយ <code>/help</code> ឬចុចប៊ូតុងខាងក្រោម៖",
        _main_menu_keyboard(),
    )
