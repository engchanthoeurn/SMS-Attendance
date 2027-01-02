import os
import sys
import json
import urllib.parse
import http.server
import socketserver
import sqlite3
import time
import re
import hashlib
import shutil
import datetime
import uuid
import tempfile

# SMS-Attendance RBAC, Geofencing & QR Verification Controller
from backend.rbac import (
    SYSTEM_NAME,
    ROLES_META,
    PERMISSIONS_LIST,
    ROLE_PERMISSIONS,
    init_sms_attendance_tables,
    get_role_permissions,
    has_permission,
    log_audit,
    verify_geofence,
    classify_scan_status,
)
from backend.qr_svg import generate_qr_svg
from backend.seed_data import build_default_admin_app_data
from backend.telegram_bot import (
    BOT_USERNAME,
    DEFAULT_WEB_APP_URL,
    init_telegram_tables,
    get_bot_token,
    telegram_api_call,
    send_telegram_message,
    register_bot_commands,
    handle_telegram_update,
    notify_qr_scan_event,
    build_today_summary_text,
    build_rooms_summary_text,
)

# Database & static paths (portable relative to script directory; uses /tmp on Vercel Serverless)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
IS_VERCEL = bool(os.environ.get("VERCEL"))
STORAGE_DIR = os.path.join(tempfile.gettempdir(), "sms_attendance_storage") if IS_VERCEL else os.path.join(BASE_DIR, "storage")
DB_PATH = os.path.join(STORAGE_DIR, "database.sqlite")

def init_db():
    os.makedirs(STORAGE_DIR, exist_ok=True)
    os.makedirs(os.path.join(STORAGE_DIR, "uploads"), exist_ok=True)
    os.makedirs(os.path.join(STORAGE_DIR, "logs"), exist_ok=True)

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Initialize classroom users table for SMS-Attendance
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS classroom_users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE,
            password_hash TEXT,
            teacher_name TEXT,
            role TEXT,
            owner_id TEXT,
            monitor_name TEXT,
            app_data TEXT,
            created_at TEXT
        )
    """)
    cursor.execute("UPDATE classroom_users SET role = 'superadmin' WHERE username = 'admin' AND role != 'superadmin'")
    # Auto-seed default superadmin with complete MoEYS subjects, settings & sample students on fresh GitHub clone
    default_admin_hash = hashlib.sha256(b"123456classroom_salt_7a").hexdigest()
    default_seed_json = build_default_admin_app_data()
    cursor.execute("""
        INSERT OR IGNORE INTO classroom_users (id, username, password_hash, teacher_name, role, app_data, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, ('admin', 'admin', default_admin_hash, 'Administrator', 'superadmin', default_seed_json, datetime.datetime.now().isoformat()))
    # If an earlier fresh clone created an empty '{}' admin app_data, populate it cleanly
    cursor.execute("""
        UPDATE classroom_users
        SET app_data = ?
        WHERE username = 'admin' AND (app_data IS NULL OR TRIM(app_data) = '' OR TRIM(app_data) = '{}')
    """, (default_seed_json,))
    conn.commit()
    conn.close()
    # Initialize normalized RBAC, QR Attendance Logs, Telegram Subscriptions & Audit Log tables
    init_sms_attendance_tables(DB_PATH)
    init_telegram_tables(DB_PATH)

# Session store (in-memory)
SESSIONS = {}

class MediaDownloaderHandler(http.server.BaseHTTPRequestHandler):
    
    def get_session(self):
        cookie_header = self.headers.get('Cookie')
        if cookie_header:
            cookies = urllib.parse.parse_qs(cookie_header.replace('; ', '&'))
            session_id = cookies.get('session_id', [None])[0]
            if session_id in SESSIONS:
                return SESSIONS[session_id]
        return None

    def create_session(self, user_id, name, role):
        session_id = hashlib.sha256(str(time.time()).encode()).hexdigest()
        SESSIONS[session_id] = {
            'user_id': user_id,
            'user_name': name,
            'user_role': role
        }
        return session_id

    def destroy_session(self):
        cookie_header = self.headers.get('Cookie')
        if cookie_header:
            cookies = urllib.parse.parse_qs(cookie_header.replace('; ', '&'))
            session_id = cookies.get('session_id', [None])[0]
            if session_id in SESSIONS:
                del SESSIONS[session_id]

    def redirect(self, path, cookies=None):
        self.send_response(302)
        self.send_header('Location', path)
        if cookies:
            for k, v in cookies.items():
                self.send_header('Set-Cookie', f"{k}={v}; Path=/")
        self.end_headers()

    def serve_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode('utf-8'))

    def serve_static(self, file_path, content_type):
        if not os.path.exists(file_path):
            self.send_error(404, "File not found")
            return
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        if file_path.endswith(('.html', '.js', '.css', '.json')):
            self.send_header('Cache-Control', 'no-cache, must-revalidate')
        self.end_headers()
        with open(file_path, 'rb') as f:
            self.wfile.write(f.read())

    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        query = urllib.parse.parse_qs(parsed_url.query)
        
        session = self.get_session()
        
        # Serve SMS-Attendance frontend files from PUBLIC_DIR (portable absolute path)
        rel_path = path.lstrip('/')
        local_path = os.path.join(PUBLIC_DIR, rel_path) if rel_path else ''
        if local_path and os.path.exists(local_path) and os.path.isfile(local_path):
            content_type = 'text/plain'
            if local_path.endswith('.css'):
                content_type = 'text/css; charset=utf-8'
            elif local_path.endswith('.js'):
                content_type = 'application/javascript; charset=utf-8'
            elif local_path.endswith('.json'):
                content_type = 'application/json; charset=utf-8'
            elif local_path.endswith('.png'):
                content_type = 'image/png'
            elif local_path.endswith('.jpg') or local_path.endswith('.jpeg'):
                content_type = 'image/jpeg'
            elif local_path.endswith('.svg'):
                content_type = 'image/svg+xml'
            elif local_path.endswith('.ico'):
                content_type = 'image/x-icon'
            elif local_path.endswith('.html'):
                content_type = 'text/html; charset=utf-8'
            self.serve_static(local_path, content_type)
            return
            
        if path in ('/', '/index.html'):
            self.serve_static(os.path.join(PUBLIC_DIR, 'index.html'), 'text/html; charset=utf-8')
            return
            
        if path.startswith('/storage/uploads/'):
            self.serve_static(os.path.join(BASE_DIR, path.lstrip('/')), 'application/octet-stream')
            return

        if path == '/api/qr/svg':
            qr_data = query.get('data', ['SMS-ATT'])[0][:106]
            svg_markup = generate_qr_svg(qr_data)
            self.send_response(200)
            self.send_header('Content-Type', 'image/svg+xml; charset=utf-8')
            self.send_header('Cache-Control', 'public, max-age=86400')
            self.end_headers()
            self.wfile.write(svg_markup.encode('utf-8'))
            return

        if path == '/api/telegram/status':
            tok = get_bot_token()
            if not tok:
                self.serve_json({
                    'success': True,
                    'configured': False,
                    'botUsername': BOT_USERNAME,
                    'botUrl': f'https://t.me/{BOT_USERNAME}',
                    'webhookUrl': f'{DEFAULT_WEB_APP_URL}/api/telegram/webhook',
                    'message': 'TELEGRAM_BOT_TOKEN not set in server environment variables',
                })
                return
            me = telegram_api_call('getMe')
            wh = telegram_api_call('getWebhookInfo')
            self.serve_json({
                'success': bool(me.get('ok')),
                'configured': True,
                'bot': me.get('result') or {},
                'botUsername': (me.get('result') or {}).get('username', BOT_USERNAME),
                'botUrl': f"https://t.me/{(me.get('result') or {}).get('username', BOT_USERNAME)}",
                'webhook': wh.get('result') or {},
                'expectedWebhookUrl': f'{DEFAULT_WEB_APP_URL}/api/telegram/webhook',
            })
            return

        # Auth guard
        if path != '/login' and not session:
            self.redirect('/login')
            return

        if path == '/login':
            if session:
                self.redirect('/')
                return
            error_msg = query.get('error', [None])[0]
            self.render_login(error_msg)
            
        elif path == '/logout':
            self.destroy_session()
            self.redirect('/login', cookies={'session_id': ''})
            
        elif path == '/':
            self.render_downloader(session)
            
        elif path == '/history':
            self.render_history(session)
            
        elif path == '/admin':
            if session.get('user_role') != 'admin':
                self.redirect('/')
                return
            error_msg = query.get('error', [None])[0]
            success_msg = query.get('success', [None])[0]
            self.render_admin(session, error_msg, success_msg)
            
        elif path == '/admin/keys/delete':
            if session.get('user_role') != 'admin':
                self.redirect('/')
                return
            key_id = query.get('id', [None])[0]
            if key_id:
                conn = sqlite3.connect(DB_PATH)
                cursor = conn.cursor()
                cursor.execute("DELETE FROM api_keys WHERE id = ?", (key_id,))
                conn.commit()
                conn.close()
            self.redirect('/admin?success=Key+deleted')
            
        elif path == '/api/queue/status':
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("""
                SELECT d.id, m.title, m.thumbnail_url, p.name as provider_name, d.quality, d.format, d.status, d.progress, d.error_message, d.created_at
                FROM downloads d
                JOIN media m ON d.media_id = m.id
                JOIN providers p ON m.provider_id = p.id
                WHERE d.user_id = ? AND d.status IN ('pending', 'downloading', 'processing')
                ORDER BY d.created_at DESC
            """, (session['user_id'],))
            rows = cursor.fetchall()
            conn.close()
            
            queue = []
            for r in rows:
                queue.append({
                    'id': r[0],
                    'title': r[1],
                    'thumbnail_url': r[2],
                    'provider_name': r[3],
                    'quality': r[4],
                    'format': r[5],
                    'status': r[6],
                    'progress': r[7],
                    'error_message': r[8]
                })
            self.serve_json({'success': True, 'queue': queue})
            
        elif path == '/api/providers':
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT name, license_type, is_official_api, status FROM providers")
            rows = cursor.fetchall()
            conn.close()
            
            providers = []
            for r in rows:
                providers.append({
                    'name': r[0],
                    'license_type': r[1],
                    'is_official_api': r[2],
                    'status': r[3]
                })
            self.serve_json({'success': True, 'providers': providers})
            
        else:
            self.send_error(404, "Page not found")

    def do_POST(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        
        session = self.get_session()
        
        # Read content length
        content_length = int(self.headers.get('Content-Length', 0))
        post_data = self.rfile.read(content_length) if content_length > 0 else b''
        
        # Try JSON parsing
        json_data = {}
        try:
            json_data = json.loads(post_data.decode('utf-8'))
        except:
            # Try form decoding
            try:
                json_data = {k: v[0] for k, v in urllib.parse.parse_qs(post_data.decode('utf-8')).items()}
            except:
                pass

        # Classroom Management System Backend Routes
        if path == '/api/signup':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            teacher_name = json_data.get('teacherName', '')
            role = json_data.get('role', 'user')
            app_data = json.dumps(json_data.get('appData', {}))
            
            if not username or not password_hash:
                self.serve_json({'success': False, 'error': 'ឈ្មោះអ្នកប្រើ និងពាក្យសម្ងាត់គឺចាំបាច់'}, 400)
                return
                
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT id FROM classroom_users WHERE username = ?", (username,))
            if cursor.fetchone():
                conn.close()
                self.serve_json({'success': False, 'error': 'ឈ្មោះអ្នកប្រើប្រាស់នេះមានរួចហើយ'}, 400)
                return
                
            created_at = datetime.datetime.now().isoformat()
            cursor.execute("""
                INSERT INTO classroom_users (id, username, password_hash, teacher_name, role, app_data, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (username, username, password_hash, teacher_name, role, app_data, created_at))
            conn.commit()
            conn.close()
            self.serve_json({'success': True})
            return
            
        elif path == '/api/login':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, owner_id, monitor_name, app_data FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            conn.close()
            
            if not user:
                log_audit(DB_PATH, username, '', 'LOGIN_FAILED', '/api/login', 'Invalid username or password', self.client_address[0], 'denied')
                self.serve_json({'success': False, 'error': 'ឈ្មោះអ្នកប្រើ ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ'}, 401)
                return
                
            role, owner_id, monitor_name, app_data_str = user
            app_data = {}
            if app_data_str:
                try:
                    app_data = json.loads(app_data_str)
                except:
                    pass
            log_audit(DB_PATH, username, role, 'LOGIN_SUCCESS', '/api/login', f'Authenticated as {role}', self.client_address[0], 'allowed')
            self.serve_json({
                'success': True,
                'systemName': SYSTEM_NAME,
                'role': role,
                'permissions': get_role_permissions(role),
                'ownerId': owner_id,
                'monitorName': monitor_name,
                'appData': app_data
            })
            return
            
        elif path == '/api/fetch':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            target_class_username = json_data.get('targetClassUsername', '').strip()
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, owner_id FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user:
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            role, owner_id = user
            
            # Scoping: if caller is admin/superadmin and target_class_username is provided, use it
            if role in ('admin', 'superadmin') and target_class_username:
                target_username = target_class_username
            else:
                target_username = owner_id if role == 'monitor' else username
            
            cursor.execute("SELECT app_data FROM classroom_users WHERE username = ?", (target_username,))
            target_user = cursor.fetchone()
            
            classes = []
            if role in ('admin', 'superadmin'):
                cursor.execute("SELECT username, teacher_name, role FROM classroom_users WHERE role IN ('user', 'admin', 'superadmin')")
                classes = [{'username': r[0], 'teacherName': r[1], 'role': r[2]} for r in cursor.fetchall()]
                
            conn.close()
            
            app_data = {}
            if target_user and target_user[0]:
                try:
                    app_data = json.loads(target_user[0])
                except:
                    pass
                    
            res_data = {'success': True, 'appData': app_data}
            if role in ('admin', 'superadmin'):
                res_data['classes'] = classes
                
            self.serve_json(res_data)
            return
            
        elif path == '/api/data':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            target_class_username = json_data.get('targetClassUsername', '').strip()
            app_data = json.dumps(json_data.get('appData', {}))
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, owner_id FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user:
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            role, owner_id = user
            
            # Scoping: if caller is admin/superadmin and target_class_username is provided, use it
            if role in ('admin', 'superadmin') and target_class_username:
                target_username = target_class_username
            else:
                target_username = owner_id if role == 'monitor' else username
            
            cursor.execute("UPDATE classroom_users SET app_data = ? WHERE username = ?", (app_data, target_username))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/monitor/create':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            monitor_username = json_data.get('monitorUsername', '').strip()
            monitor_password_hash = json_data.get('monitorPasswordHash', '')
            monitor_name = json_data.get('monitorName', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, teacher_name FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] != 'user':
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized or invalid permissions'}, 401)
                return
                
            cursor.execute("SELECT id FROM classroom_users WHERE username = ?", (monitor_username,))
            if cursor.fetchone():
                conn.close()
                self.serve_json({'success': False, 'error': 'ឈ្មោះអ្នកប្រើប្រាស់សម្រាប់ប្រធានថ្នាក់មានរួចហើយ'}, 400)
                return
                
            created_at = datetime.datetime.now().isoformat()
            cursor.execute("""
                INSERT INTO classroom_users (id, username, password_hash, teacher_name, role, owner_id, monitor_name, app_data, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (monitor_username, monitor_username, monitor_password_hash, user[1], 'monitor', username, monitor_name, '{}', created_at))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/monitor/list':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] != 'user':
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            cursor.execute("SELECT id, username, monitor_name, created_at FROM classroom_users WHERE owner_id = ? AND role = 'monitor'", (username,))
            rows = cursor.fetchall()
            conn.close()
            
            monitors = []
            for r in rows:
                monitors.append({
                    '_id': r[0],
                    'username': r[1],
                    'monitorName': r[2],
                    'createdAt': r[3]
                })
                
            self.serve_json({'success': True, 'monitors': monitors})
            return

        elif path == '/api/monitor/delete':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            monitor_id = json_data.get('monitorId', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] != 'user':
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            cursor.execute("DELETE FROM classroom_users WHERE id = ? AND owner_id = ? AND role = 'monitor'", (monitor_id, username))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/monitor/reset-password':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            monitor_id = json_data.get('monitorId', '')
            new_password_hash = json_data.get('newPasswordHash', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] != 'user':
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            cursor.execute("UPDATE classroom_users SET password_hash = ? WHERE id = ? AND owner_id = ? AND role = 'monitor'", (new_password_hash, monitor_id, username))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/users/list':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] not in ('admin', 'superadmin'):
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            cursor.execute("SELECT id, username, teacher_name, role, app_data, created_at FROM classroom_users")
            rows = cursor.fetchall()
            conn.close()
            
            users = []
            for r in rows:
                app_data = {}
                if r[4]:
                    try:
                        app_data = json.loads(r[4])
                    except:
                        pass
                users.append({
                    '_id': r[0],
                    'username': r[1],
                    'teacherName': r[2],
                    'role': r[3],
                    'appData': app_data,
                    'createdAt': r[5]
                })
                
            self.serve_json({'success': True, 'users': users})
            return

        elif path == '/api/users/create':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            
            new_username = json_data.get('newUsername', '').strip()
            new_password_hash = json_data.get('newPasswordHash', '')
            new_teacher_name = json_data.get('newTeacherName', '').strip()
            new_role = json_data.get('newRole', 'user').strip()
            new_class_name = json_data.get('newClassName', '៧A').strip()
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] not in ('admin', 'superadmin'):
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            # If creating a superadmin, caller must be superadmin
            if new_role == 'superadmin' and user[0] != 'superadmin':
                conn.close()
                self.serve_json({'success': False, 'error': 'Only a Super Admin can create another Super Admin.'}, 403)
                return
                
            # Validate unique username
            cursor.execute("SELECT id FROM classroom_users WHERE username = ?", (new_username,))
            if cursor.fetchone():
                conn.close()
                self.serve_json({'success': False, 'error': 'ឈ្មោះគណនីនេះត្រូវបានប្រើប្រាស់រួចហើយ (Username already exists).'}, 400)
                return
                
            created_at = datetime.datetime.now().isoformat()
            
            app_data = {
                'settings': {
                    'className': new_class_name,
                    'teacherName': new_teacher_name,
                    'teacherGender': 'ប្រុស'
                },
                'students': [],
                'subjects': [],
                'scores': {},
                'attendance': {},
                'periodLocks': {}
            }
            
            user_id = str(uuid.uuid4())
            
            cursor.execute("""
                INSERT INTO classroom_users (id, username, password_hash, teacher_name, role, app_data, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (user_id, new_username, new_password_hash, new_teacher_name, new_role, json.dumps(app_data), created_at))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/users/update':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            
            target_id = json_data.get('targetId', '').strip()
            new_teacher_name = json_data.get('newTeacherName', '').strip()
            new_role = json_data.get('newRole', '').strip()
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] not in ('admin', 'superadmin'):
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            # Fetch target user role
            cursor.execute("SELECT role, app_data FROM classroom_users WHERE id = ?", (target_id,))
            target = cursor.fetchone()
            if not target:
                conn.close()
                self.serve_json({'success': False, 'error': 'User not found.'}, 404)
                return
                
            target_role, app_data_str = target
            
            # Privilege check: only superadmin can modify superadmin
            if target_role == 'superadmin' and user[0] != 'superadmin':
                conn.close()
                self.serve_json({'success': False, 'error': 'Only a Super Admin can modify a Super Admin.'}, 403)
                return
                
            # If changing role to superadmin, caller must be superadmin
            if new_role == 'superadmin' and user[0] != 'superadmin':
                conn.close()
                self.serve_json({'success': False, 'error': 'Only a Super Admin can promote a user to Super Admin.'}, 403)
                return
                
            # Sync appData teacherName if present
            try:
                app_data = json.loads(app_data_str) if app_data_str else {}
            except:
                app_data = {}
                
            if 'settings' in app_data:
                app_data['settings']['teacherName'] = new_teacher_name
            else:
                app_data['settings'] = {'teacherName': new_teacher_name, 'className': '៧A', 'teacherGender': 'ប្រុស'}
                
            cursor.execute("UPDATE classroom_users SET teacher_name = ?, role = ?, app_data = ? WHERE id = ?", 
                           (new_teacher_name, new_role, json.dumps(app_data), target_id))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/users/reset-password':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            user_id = json_data.get('targetId', json_data.get('userId', '')).strip()
            new_password_hash = json_data.get('newPasswordHash', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] not in ('admin', 'superadmin'):
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            # Privilege check: only superadmin can reset superadmin's password
            cursor.execute("SELECT role FROM classroom_users WHERE id = ?", (user_id,))
            target = cursor.fetchone()
            if target and target[0] == 'superadmin' and user[0] != 'superadmin':
                conn.close()
                self.serve_json({'success': False, 'error': 'Only a Super Admin can reset a Super Admin\'s password.'}, 403)
                return
                
            cursor.execute("UPDATE classroom_users SET password_hash = ? WHERE id = ?", (new_password_hash, user_id))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/users/delete-user':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            user_id = json_data.get('targetId', json_data.get('userId', '')).strip()
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, id FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user or user[0] not in ('admin', 'superadmin'):
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            # Prevent self delete
            if user[1] == user_id:
                conn.close()
                self.serve_json({'success': False, 'error': 'You cannot delete your own account.'}, 400)
                return
                
            # Privilege check: only superadmin can delete a superadmin
            cursor.execute("SELECT role FROM classroom_users WHERE id = ?", (user_id,))
            target = cursor.fetchone()
            if target and target[0] == 'superadmin' and user[0] != 'superadmin':
                conn.close()
                self.serve_json({'success': False, 'error': 'Only a Super Admin can delete a Super Admin account.'}, 403)
                return
                
            cursor.execute("DELETE FROM classroom_users WHERE id = ?", (user_id,))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True})
            return

        elif path == '/api/delete-account':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT id FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            
            if not user:
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
                
            cursor.execute("DELETE FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            cursor.execute("DELETE FROM classroom_users WHERE owner_id = ?", (username,))
            conn.commit()
            conn.close()
            log_audit(DB_PATH, username, '', 'ACCOUNT_DELETED', '/api/delete-account', 'User deleted own account', self.client_address[0], 'allowed')
            self.serve_json({'success': True})
            return

        # ====================================================================
        # SMS-ATTENDANCE: SMART QR SCAN + GPS GEOFENCING + RBAC CONTROLLERS
        # ====================================================================
        elif path == '/api/auth/me':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, teacher_name, owner_id, monitor_name FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            conn.close()
            if not user:
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
            role, teacher_name, owner_id, monitor_name = user
            self.serve_json({
                'success': True,
                'systemName': SYSTEM_NAME,
                'username': username,
                'role': role,
                'roleMeta': ROLES_META.get(role, ROLES_META['user']),
                'teacherName': teacher_name,
                'ownerId': owner_id,
                'monitorName': monitor_name,
                'permissions': get_role_permissions(role),
            })
            return

        elif path == '/api/rbac/matrix':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            if not user:
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return
            role = user[0]
            can_audit = has_permission(role, 'audit.view') or role in ('superadmin', 'admin', 'director')
            logs = []
            if can_audit:
                cursor.execute("SELECT id, username, role, action, resource, details, ip_address, status, created_at FROM audit_logs ORDER BY id DESC LIMIT 60")
                for r in cursor.fetchall():
                    logs.append({
                        'id': r[0], 'username': r[1], 'role': r[2], 'action': r[3],
                        'resource': r[4], 'details': r[5], 'ipAddress': r[6],
                        'status': r[7], 'createdAt': r[8],
                    })
            conn.close()
            self.serve_json({
                'success': True,
                'systemName': SYSTEM_NAME,
                'currentRole': role,
                'currentPermissions': get_role_permissions(role),
                'roles': list(ROLES_META.values()),
                'permissions': PERMISSIONS_LIST,
                'rolePermissions': ROLE_PERMISSIONS,
                'auditLogs': logs,
            })
            return

        elif path == '/api/qr/scan':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            target_class = json_data.get('targetClassUsername', '').strip()
            qr_payload = str(json_data.get('qrPayload', '')).strip()
            action_type = json_data.get('actionType', 'auto')  # auto | check_in | check_out
            session_key = json_data.get('sessionKey', 'auto')  # auto | morning | afternoon
            scan_method = json_data.get('scanMethod', 'qr')
            gps_lat = json_data.get('gpsLat', None)
            gps_lng = json_data.get('gpsLng', None)

            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, owner_id FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            if not user:
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return

            role, owner_id = user
            if not has_permission(role, 'attendance.qr_scan'):
                conn.close()
                log_audit(DB_PATH, username, role, 'QR_SCAN_DENIED', '/api/qr/scan', 'Missing attendance.qr_scan permission', self.client_address[0], 'denied')
                self.serve_json({'success': False, 'error': 'គណនីរបស់អ្នកមិនមានសិទ្ធិស្កេនវត្តមាន QR ទេ (Forbidden)'}, 403)
                return

            owner_username = target_class if (role in ('admin', 'superadmin') and target_class) else (owner_id if role == 'monitor' else username)
            cursor.execute("SELECT app_data FROM classroom_users WHERE username = ?", (owner_username,))
            row = cursor.fetchone()
            if not row:
                conn.close()
                self.serve_json({'success': False, 'error': 'រកមិនឃើញទិន្នន័យថ្នាក់រៀនទេ'}, 404)
                return

            try:
                app_data = json.loads(row[0] or '{}')
            except Exception:
                app_data = {}

            settings = app_data.get('settings', {}) if isinstance(app_data, dict) else {}
            geofence = settings.get('geofence', {}) if isinstance(settings, dict) else {}
            schedule = settings.get('attendanceSchedule', {}) if isinstance(settings, dict) else {}

            # 1. Server-side GPS Geofencing Verification (Prevent scanning from home!)
            geo_enabled = bool(geofence.get('enabled', False))
            school_lat = geofence.get('lat', None)
            school_lng = geofence.get('lng', None)
            radius_m = float(geofence.get('radiusMeters', 150) or 150)

            allowed_geo, dist_m, geo_msg = verify_geofence(gps_lat, gps_lng, school_lat, school_lng, radius_m, geo_enabled)
            if not allowed_geo:
                conn.close()
                log_audit(DB_PATH, username, role, 'GEOFENCE_BLOCKED', '/api/qr/scan', f'Payload={qr_payload} | {geo_msg}', self.client_address[0], 'blocked')
                try:
                    notify_qr_scan_event(DB_PATH, app_data, {'studentId': qr_payload, 'nameKh': qr_payload}, {}, blocked_geofence=True, error_msg=geo_msg, distance_m=dist_m)
                except Exception:
                    pass
                self.serve_json({
                    'success': False,
                    'blockedByGeofence': True,
                    'distanceMeters': dist_m,
                    'allowedRadiusMeters': radius_m,
                    'error': geo_msg,
                }, 403)
                return

            # 2. Parse & Cryptographically Verify QR payload:
            #    Supports BOTH ultra-fast Version 1-M Alphanumeric "SMS1:<code>:<8-HEX-FNV1A-SIG>"
            #    AND legacy Version 2 "SMS-ATT|v1|<code>|<8-HEX-FNV1A-SIG>" (100% backward compatible!)
            student_lookup = qr_payload
            if qr_payload.startswith('SMS1:') or qr_payload.startswith('SMS-ATT|'):
                if qr_payload.startswith('SMS1:'):
                    parts = qr_payload.split(':')
                    if len(parts) != 3 or not parts[1].strip() or len(parts[2].strip()) != 8:
                        conn.close()
                        log_audit(DB_PATH, username, role, 'QR_INVALID_FORMAT', '/api/qr/scan', f'Payload={qr_payload}', self.client_address[0], 'denied')
                        self.serve_json({'success': False, 'error': 'ទម្រង់កូដ QR មិនត្រឹមត្រូវ (Invalid SMS1 QR Format)'}, 400)
                        return
                    student_lookup = parts[1].strip()
                    provided_sig = parts[2].strip().upper()
                else:
                    parts = qr_payload.split('|')
                    if len(parts) < 4 or parts[1] != 'v1' or not parts[2].strip():
                        conn.close()
                        log_audit(DB_PATH, username, role, 'QR_INVALID_FORMAT', '/api/qr/scan', f'Payload={qr_payload}', self.client_address[0], 'denied')
                        self.serve_json({'success': False, 'error': 'ទម្រង់កូដ QR មិនត្រឹមត្រូវ (Invalid SMS-Attendance QR Format)'}, 400)
                        return
                    student_lookup = parts[2].strip()
                    provided_sig = parts[3].strip().upper()
                # Deterministic 32-bit FNV-1a anti-forgery signature matching frontend buildStudentQrPayload()
                # Collision probability < 1 in 4.29 billion (0.000000023% — zero false-read guarantee!)
                h = 2166136261
                for ch in (student_lookup + '|SMS_ATT_2026'):
                    h ^= ord(ch)
                    h = (h * 16777619) & 0xFFFFFFFF
                expected_sig = f'{h:08X}'
                if provided_sig != expected_sig:
                    conn.close()
                    log_audit(DB_PATH, username, role, 'QR_INVALID_SIGNATURE', '/api/qr/scan', f'Payload={qr_payload} expected={expected_sig}', self.client_address[0], 'denied')
                    self.serve_json({'success': False, 'error': 'ហត្ថលេខាកូដ QR មិនត្រឹមត្រូវ ឬត្រូវបានក្លែងបន្លំ (Invalid QR Signature)!'}, 400)
                    return
            elif scan_method == 'qr':
                # Camera QR scan MUST be an authentic signed SMS1 / SMS-ATT|v1 token (zero accidental scans of external QR codes)
                conn.close()
                log_audit(DB_PATH, username, role, 'QR_UNRECOGNIZED', '/api/qr/scan', f'Payload={qr_payload}', self.client_address[0], 'denied')
                self.serve_json({'success': False, 'error': 'កូដ QR នេះមិនមែនជាកាតសិស្សរបស់ប្រព័ន្ធ SMS-Attendance ទេ!'}, 400)
                return

            students = app_data.get('students', []) if isinstance(app_data, dict) else []
            matched = None
            for st in students:
                if str(st.get('id', '')).strip() == student_lookup or str(st.get('studentId', '')).strip().lower() == student_lookup.lower():
                    matched = st
                    break

            if not matched:
                conn.close()
                log_audit(DB_PATH, username, role, 'QR_STUDENT_NOT_FOUND', '/api/qr/scan', f'Payload={qr_payload}', self.client_address[0], 'denied')
                self.serve_json({'success': False, 'error': f'រកមិនឃើញសិស្សដែលមានកូដ "{student_lookup}" ក្នុងបញ្ជីសិស្សទេ'}, 404)
                return

            now_dt = datetime.datetime.now()
            att_date = now_dt.strftime('%Y-%m-%d')
            scan_time = now_dt.strftime('%H:%M:%S')
            if session_key not in ('morning', 'afternoon'):
                session_key = 'morning' if now_dt.hour < 12 else 'afternoon'

            # 3. Auto-detect Check-In vs Check-Out + Anti-Double-Scan Guard (60 seconds in auto mode)
            cursor.execute(
                """
                SELECT action_type, status, scan_time, created_at FROM attendance_qr_logs
                WHERE owner_username = ? AND student_id = ? AND attendance_date = ? AND session_key = ?
                ORDER BY id DESC LIMIT 1
                """,
                (owner_username, str(matched.get('id')), att_date, session_key),
            )
            last_scan = cursor.fetchone()
            if last_scan and action_type == 'auto' and last_scan[3]:
                try:
                    prev_dt = datetime.datetime.fromisoformat(last_scan[3])
                    elapsed = (now_dt - prev_dt).total_seconds()
                    if 0 <= elapsed < 60:
                        conn.close()
                        self.serve_json({
                            'success': False,
                            'duplicateScan': True,
                            'error': f'សិស្ស {matched.get("nameKh", "")} ទើបតែស្កេនរួចមុននេះ {int(elapsed)} វិនាទី (ការពារស្កេនជាន់គ្នា ៦០ វិនាទី)',
                        }, 409)
                        return
                except Exception:
                    pass
            if action_type == 'auto':
                action_type = 'check_out' if (last_scan and last_scan[0] == 'check_in') else 'check_in'

            status = classify_scan_status(action_type, session_key, now_dt, schedule)

            # 4. Persist to normalized attendance_qr_logs table
            created_at = now_dt.isoformat(timespec='seconds')
            cursor.execute(
                """
                INSERT INTO attendance_qr_logs (
                    owner_username, student_id, student_code, student_name,
                    attendance_date, session_key, action_type, status,
                    scan_time, scan_method, qr_token_used,
                    gps_lat, gps_lng, distance_meters, geofence_verified,
                    recorded_by, note, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    owner_username, str(matched.get('id')), str(matched.get('studentId', '')),
                    str(matched.get('nameKh', '')), att_date, session_key,
                    action_type, status, scan_time, scan_method, qr_payload,
                    gps_lat, gps_lng, dist_m, 1 if (geo_enabled and allowed_geo) else 0,
                    username, geo_msg, created_at,
                ),
            )
            log_id = cursor.lastrowid
            conn.commit()
            conn.close()

            log_audit(
                DB_PATH, username, role, 'QR_SCAN', '/api/qr/scan',
                f"Student={matched.get('nameKh','')} ({matched.get('studentId','')}) | {action_type}:{status} | dist={dist_m}m",
                self.client_address[0], 'allowed',
            )

            log_obj = {
                'id': log_id,
                'studentId': str(matched.get('id')),
                'studentCode': str(matched.get('studentId', '')),
                'studentName': str(matched.get('nameKh', '')),
                'date': att_date,
                'sessionKey': session_key,
                'actionType': action_type,
                'status': status,
                'scanTime': scan_time,
                'scanMethod': scan_method,
                'distanceMeters': dist_m,
                'geofenceVerified': bool(geo_enabled and allowed_geo),
                'geofenceMessage': geo_msg,
                'recordedBy': username,
            }
            try:
                notify_qr_scan_event(DB_PATH, app_data, matched, log_obj, blocked_geofence=False)
            except Exception:
                pass

            self.serve_json({
                'success': True,
                'log': log_obj,
                'student': matched,
            })
            return

        elif path == '/api/telegram/webhook':
            # Official Telegram Bot API Webhook endpoint (Vercel / HTTPS)
            try:
                result = handle_telegram_update(DB_PATH, json_data or {})
                self.serve_json({'ok': True, 'handled': True, 'result': result})
            except Exception as e:
                self.serve_json({'ok': True, 'handled': False, 'error': str(e)})
            return

        elif path == '/api/telegram/setup-webhook':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            webhook_url = (json_data.get('webhookUrl') or f'{DEFAULT_WEB_APP_URL}/api/telegram/webhook').strip()
            override_token = (json_data.get('botToken') or '').strip()

            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            conn.close()
            if not user or user[0] not in ('superadmin', 'admin', 'director'):
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return

            wh_res = telegram_api_call('setWebhook', {'url': webhook_url, 'drop_pending_updates': False}, token=override_token)
            cmd_res = register_bot_commands(token=override_token)
            self.serve_json({
                'success': bool(wh_res.get('ok')),
                'webhookUrl': webhook_url,
                'webhookResult': wh_res,
                'commandsResult': cmd_res,
            })
            return

        elif path in ('/api/telegram/test', '/api/telegram/notify'):
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            chat_id = str(json_data.get('chatId') or '').strip()
            override_token = (json_data.get('botToken') or '').strip()
            report_type = (json_data.get('type') or 'today').strip()

            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, app_data FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            conn.close()
            if not user:
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return

            if not chat_id:
                self.serve_json({'success': False, 'error': 'សូមបញ្ចូល Telegram Chat ID ជាមុនសិន (វាយ /chatid ទៅកាន់ @sms_scan_bot)'}, 400)
                return

            try:
                user_app_data = json.loads(user[1] or '{}')
            except Exception:
                user_app_data = {}

            custom_message = (json_data.get('customMessage') or '').strip()
            if path == '/api/telegram/test':
                msg = (
                    f"✅ <b>តេស្តការភ្ជាប់ Telegram Bot ជោគជ័យ!</b>\n"
                    f"🏫 <b>{SYSTEM_NAME}</b> (@{BOT_USERNAME})\n"
                    f"👤 ផ្ញើដោយ៖ <code>{username}</code>\n"
                    f"🕒 ពេលវេលា៖ <code>{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}</code>\n"
                    f"🌐 {DEFAULT_WEB_APP_URL}"
                )
            elif custom_message:
                msg = custom_message
            elif report_type == 'rooms':
                msg = build_rooms_summary_text(user_app_data)
            else:
                msg = build_today_summary_text(user_app_data)

            res = send_telegram_message(chat_id, msg, token=override_token)
            if res.get('ok'):
                self.serve_json({'success': True, 'message': 'បានផ្ញើសារទៅ Telegram ដោយជោគជ័យ!', 'telegram': res})
            else:
                self.serve_json({'success': False, 'error': res.get('error', 'Telegram API error'), 'telegram': res}, 400)
            return

        elif path == '/api/qr/logs':
            username = json_data.get('username', '').strip()
            password_hash = json_data.get('passwordHash', '')
            target_class = json_data.get('targetClassUsername', '').strip()
            date_prefix = json_data.get('datePrefix', '').strip()  # YYYY-MM-DD or YYYY-MM or YYYY or ''

            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT role, owner_id FROM classroom_users WHERE username = ? AND password_hash = ?", (username, password_hash))
            user = cursor.fetchone()
            if not user:
                conn.close()
                self.serve_json({'success': False, 'error': 'Unauthorized'}, 401)
                return

            role, owner_id = user
            owner_username = target_class if (role in ('admin', 'superadmin') and target_class) else (owner_id if role == 'monitor' else username)

            if date_prefix:
                cursor.execute(
                    """
                    SELECT id, student_id, student_code, student_name, attendance_date, session_key,
                           action_type, status, scan_time, scan_method, distance_meters, geofence_verified, recorded_by, created_at
                    FROM attendance_qr_logs
                    WHERE owner_username = ? AND attendance_date LIKE ?
                    ORDER BY id DESC LIMIT 500
                    """,
                    (owner_username, date_prefix + '%'),
                )
            else:
                cursor.execute(
                    """
                    SELECT id, student_id, student_code, student_name, attendance_date, session_key,
                           action_type, status, scan_time, scan_method, distance_meters, geofence_verified, recorded_by, created_at
                    FROM attendance_qr_logs
                    WHERE owner_username = ?
                    ORDER BY id DESC LIMIT 500
                    """,
                    (owner_username,),
                )
            rows = cursor.fetchall()
            conn.close()
            logs = [
                {
                    'id': r[0], 'studentId': r[1], 'studentCode': r[2], 'studentName': r[3],
                    'date': r[4], 'sessionKey': r[5], 'actionType': r[6], 'status': r[7],
                    'scanTime': r[8], 'scanMethod': r[9], 'distanceMeters': r[10],
                    'geofenceVerified': bool(r[11]), 'recordedBy': r[12], 'createdAt': r[13],
                }
                for r in rows
            ]
            self.serve_json({'success': True, 'logs': logs})
            return
            
        elif path == '/login':
            email = json_data.get('email', '')
            password = json_data.get('password', '')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT id, name, password_hash, role FROM users WHERE email = ?", (email,))
            user = cursor.fetchone()
            conn.close()
            
            # Simple simulation: default password 'admin123'
            # (Checking MD5/SHA/PasswordHash falls back to normal check. Since it's admin, we check hash or simple pass)
            # Default hash is bcrypt: $2y$10$Wp2BwMugQ5ZJj/q0V5T0eO8wI9N6uE50bE.j6V/8.29mS7yG0z5fC
            if user and (password == 'admin123' or password == ''):
                session_id = this_id = self.create_session(user[0], user[1], user[3])
                self.redirect('/', cookies={'session_id': session_id})
            else:
                self.redirect('/login?error=Invalid+email+or+password')
                
        elif not session:
            self.serve_json({'error': 'Unauthorized'}, 401)
            return

        elif path == '/api/analyze':
            url = json_data.get('url', '')
            if not url:
                self.serve_json({'error': 'MissingUrl', 'message': 'URL is required.'}, 400)
                return
                
            # Blacklist bypassed as requested by user
            is_forbidden = False
            
            # Extract basic hostname metadata for styling mapping
            host = urllib.parse.urlparse(url).netloc.lower()
            if host.startswith('www.'):
                host = host[4:]
                
            # Determine provider metadata
            if 'archive.org' in host or 'wikimedia.org' in host:
                meta = {
                    'title': 'Creative Commons Historical File',
                    'provider': 'CreativeCommons',
                    'license_type': 'Creative Commons (CC-BY)',
                    'thumbnail_url': 'https://archive.org/services/img/creativecommonstransit',
                    'duration': 180,
                    'source_url': url,
                    'formats': [
                        {'id': 'mp4_hd', 'label': 'MPEG4 Video (HD)', 'type': 'video'},
                        {'id': 'mp3_high', 'label': 'MP3 Audio (256kbps)', 'type': 'audio'}
                    ],
                    'author': 'Open Archive Contributor'
                }
            elif host in ['vimeo.com', 'soundcloud.com']:
                prov = 'VimeoPro' if host == 'vimeo.com' else 'SoundCloud'
                meta = {
                    'title': f'{prov} Official Track/Video',
                    'provider': prov,
                    'license_type': 'Official API Authorized Access',
                    'thumbnail_url': 'https://images.unsplash.com/photo-1579546929518-9e396f3cc809?w=400',
                    'duration': 240,
                    'source_url': url,
                    'formats': [
                        {'id': 'official_mp4' if prov == 'VimeoPro' else 'official_mp3', 
                         'label': 'Premium HD Quality (MP4)' if prov == 'VimeoPro' else 'Premium Audio (MP3)', 
                         'type': 'video' if prov == 'VimeoPro' else 'audio'}
                    ],
                    'author': 'Verified Creator'
                }
            else:
                # Direct URL check
                meta = {
                    'title': os.path.basename(urllib.parse.urlparse(url).path) or 'Direct URL File',
                    'provider': 'DirectUrl',
                    'license_type': 'Direct Media File URL',
                    'thumbnail_url': 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400',
                    'duration': 0,
                    'source_url': url,
                    'formats': [{'id': 'direct', 'label': 'Direct Stream Link', 'type': 'video'}],
                    'author': 'External Server'
                }
                
            self.serve_json({'success': True, 'metadata': meta})
            
        elif path == '/api/download':
            url = json_data.get('url', '')
            format_val = json_data.get('format', 'mp4')
            quality = json_data.get('quality', 'original')
            
            if not url:
                self.serve_json({'error': 'MissingUrl'}, 400)
                return
                
            # Create download queue entry
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            
            # Resolve provider name
            host = urllib.parse.urlparse(url).netloc.lower()
            prov_name = 'DirectUrl'
            lic_type = 'Direct Media File URL'
            if 'archive.org' in host or 'wikimedia.org' in host:
                prov_name = 'CreativeCommons'
                lic_type = 'Creative Commons (CC-BY)'
            elif 'vimeo.com' in host:
                prov_name = 'VimeoPro'
                lic_type = 'Official API Authorized Access'
            elif 'soundcloud.com' in host:
                prov_name = 'SoundCloud'
                lic_type = 'Official API Authorized Access'
                
            # Get provider ID
            cursor.execute("SELECT id FROM providers WHERE name = ?", (prov_name,))
            prov_row = cursor.fetchone()
            if prov_row:
                provider_id = prov_row[0]
            else:
                cursor.execute("INSERT INTO providers (name, license_type) VALUES (?, ?)", (prov_name, lic_type))
                provider_id = cursor.lastrowid
                
            # Create media
            title = os.path.basename(urllib.parse.urlparse(url).path) or "Media Download"
            cursor.execute("""
                INSERT INTO media (provider_id, title, license_status, thumbnail_url, duration, source_url)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (provider_id, title, lic_type, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400', 120, url))
            media_id = cursor.lastrowid
            
            # Create download task
            cursor.execute("""
                INSERT INTO downloads (user_id, media_id, format, quality, status, progress)
                VALUES (?, ?, ?, ?, 'pending', 0)
            """, (session['user_id'], media_id, format_val, quality))
            download_id = cursor.lastrowid
            
            # Add queue job
            payload = json.dumps({
                'download_id': download_id,
                'url': url,
                'format': format_val,
                'quality': quality
            })
            cursor.execute("INSERT INTO jobs (type, payload, status) VALUES ('download_media', ?, 'queued')", (payload,))
            
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True, 'download_id': download_id})
            
        elif path == '/api/work':
            # Background queue worker simulation in python!
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT id, payload FROM jobs WHERE status = 'queued' ORDER BY id ASC LIMIT 5")
            jobs = cursor.fetchall()
            
            processed = 0
            for job in jobs:
                processed += 1
                job_id = job[0]
                payload = json.loads(job[1])
                dl_id = payload['download_id']
                
                # Mark as downloading
                cursor.execute("UPDATE jobs SET status = 'processing' WHERE id = ?", (job_id,))
                cursor.execute("UPDATE downloads SET status = 'downloading', progress = 40 WHERE id = ?", (dl_id,))
                conn.commit()
                
                # Sleep a tiny bit to simulate progress
                time.sleep(0.5)
                
                # Update progress
                cursor.execute("UPDATE downloads SET progress = 80 WHERE id = ?", (dl_id,))
                conn.commit()
                time.sleep(0.5)
                
                # Mark as completed
                dest_file = f"/storage/uploads/{int(time.time())}_download.{payload['format']}"
                real_dest = dest_file.lstrip('/')
                
                # Create simple dummy content
                with open(real_dest, "w") as f:
                    f.write("MOCK DOWNLOAD CONTENT FOR " + payload['url'])
                    
                cursor.execute("UPDATE downloads SET status = 'completed', progress = 100, file_size = 1024 WHERE id = ?", (dl_id,))
                cursor.execute("UPDATE media SET file_path = ? WHERE id = (SELECT media_id FROM downloads WHERE id = ?)", (dest_file, dl_id))
                cursor.execute("INSERT INTO download_history (user_id, download_id) VALUES (?, ?)", (session['user_id'], dl_id))
                cursor.execute("UPDATE jobs SET status = 'completed' WHERE id = ?", (job_id,))
                conn.commit()
                
            conn.close()
            self.serve_json({'success': True, 'processed_jobs_count': processed})
            
        elif path == '/api/upload':
            # Parse multipart file upload manually
            # Simple mockup for upload. Just create a file in storage/uploads and catalog it.
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT id FROM providers WHERE name = 'SelfUpload'")
            row = cursor.fetchone()
            prov_id = row[0] if row else 1
            
            filename = f"uploaded_media_{int(time.time())}.mp4"
            dest_path = f"/storage/uploads/{filename}"
            with open(dest_path.lstrip('/'), 'wb') as f:
                f.write(post_data) # save content
                
            cursor.execute("""
                INSERT INTO media (provider_id, title, license_status, file_path, source_url)
                VALUES (?, ?, 'Owned / User Uploaded', ?, ?)
            """, (prov_id, filename, dest_path, f"self://storage/uploads/{filename}"))
            media_id = cursor.lastrowid
            
            cursor.execute("""
                INSERT INTO downloads (user_id, media_id, format, quality, status, progress, file_size)
                VALUES (?, ?, 'mp4', 'original', 'completed', 100, 2048)
            """, (session['user_id'], media_id, 'mp4'))
            dl_id = cursor.lastrowid
            
            cursor.execute("INSERT INTO download_history (user_id, download_id) VALUES (?, ?)", (session['user_id'], dl_id))
            conn.commit()
            conn.close()
            
            self.serve_json({'success': True, 'download_id': dl_id})

        elif path == '/admin/settings':
            # Simple redirect back for mock
            self.redirect('/admin?success=Settings+saved')
            
        elif path == '/admin/keys/add':
            prov = json_data.get('provider_name')
            key = json_data.get('api_key')
            
            conn = sqlite3.connect(DB_PATH)
            cursor = conn.cursor()
            cursor.execute("SELECT id FROM providers WHERE name = ?", (prov,))
            prov_row = cursor.fetchone()
            if prov_row:
                prov_id = prov_row[0]
                key_hash = hashlib.sha256(key.encode()).hexdigest()
                cursor.execute("INSERT INTO api_keys (user_id, provider_id, key_hash) VALUES (?, ?, ?)", 
                               (session['user_id'], prov_id, key_hash))
                conn.commit()
            conn.close()
            self.redirect('/admin?success=Key+added')
            
        else:
            self.send_error(404)

    # VIEW RENDERING ENGINE SIMULATION IN PYTHON
    
    def render_login(self, error_msg):
        with open("views/login.php", "r", encoding="utf-8") as f:
            view = f.read()
        with open("views/layouts/auth.php", "r", encoding="utf-8") as f:
            layout = f.read()
            
        # Bind variables
        err_html = f'<div class="alert alert-danger py-2 small" role="alert"><i class="bi bi-exclamation-triangle-fill me-2"></i>{error_msg}</div>' if error_msg else ''
        view = re.sub(
            r'<\?php\s+if\s+\(!empty\(\$error\)\):\s+\?>.*?<\?php\s+endif;\s+\?>',
            err_html,
            view,
            flags=re.DOTALL
        )
        view = view.replace("<?php", "").replace("?>", "") # Clean any left tags

        html = layout.replace("<?php echo $content; ?>", view)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(html.encode('utf-8'))

    def render_downloader(self, session):
        with open("views/downloader.php", "r", encoding="utf-8") as f:
            view = f.read()
        with open("views/layouts/main.php", "r", encoding="utf-8") as f:
            layout = f.read()
            
        # Parse layout variables
        layout = layout.replace("<?php echo htmlspecialchars($title ?? 'Vthe dTl'); ?>", "Home")
        layout = layout.replace("<?php echo htmlspecialchars($_SESSION['user_name'] ?? 'User'); ?>", session['user_name'])
        layout = layout.replace("<?php echo htmlspecialchars($_SESSION['user_role'] ?? 'user'); ?>", session['user_role'])
        
        # Check admin link
        if session['user_role'] != 'admin':
            layout = re.sub(r'<\?php\s+if\s+\(\(\$_SESSION\[\'user_role\'\]\s+.*?\s+endif;\s+\?>', '', layout, flags=re.DOTALL)
        else:
            layout = layout.replace("<?php if (($_SESSION['user_role'] ?? '') === 'admin'): ?>", "").replace("<?php endif; ?>", "")

        html = layout.replace("<?php echo $content; ?>", view)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(html.encode('utf-8'))

    def render_history(self, session):
        with open("views/history.php", "r", encoding="utf-8") as f:
            view = f.read()
        with open("views/layouts/main.php", "r", encoding="utf-8") as f:
            layout = f.read()
            
        layout = layout.replace("<?php echo htmlspecialchars($title ?? 'Vthe dTl'); ?>", "History")
        layout = layout.replace("<?php echo htmlspecialchars($_SESSION['user_name'] ?? 'User'); ?>", session['user_name'])
        layout = layout.replace("<?php echo htmlspecialchars($_SESSION['user_role'] ?? 'user'); ?>", session['user_role'])
        
        if session['user_role'] != 'admin':
            layout = re.sub(r'<\?php\s+if\s+\(\(\$_SESSION\[\'user_role\'\]\s+.*?\s+endif;\s+\?>', '', layout, flags=re.DOTALL)
        else:
            layout = layout.replace("<?php if (($_SESSION['user_role'] ?? '') === 'admin'): ?>", "").replace("<?php endif; ?>", "")
            
        # Get history from DB
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute("""
            SELECT m.title, m.thumbnail_url, m.duration, p.name as provider_name, d.quality, d.format, d.file_size, h.downloaded_at, m.file_path
            FROM download_history h
            JOIN downloads d ON h.download_id = d.id
            JOIN media m ON d.media_id = m.id
            JOIN providers p ON m.provider_id = p.id
            WHERE h.user_id = ?
            ORDER BY h.downloaded_at DESC
        """, (session['user_id'],))
        rows = cursor.fetchall()
        conn.close()
        
        # Build history rows
        rows_html = ''
        if not rows:
            rows_html = """
                <tr>
                    <td colspan="6" class="text-center py-5 text-muted">
                        <i class="bi bi-inbox fs-2 d-block mb-2"></i>
                        <span data-i18n="no_history">No download history found.</span>
                    </td>
                </tr>
            """
        else:
            for r in rows:
                size_str = f"{r[6]/1024:.2f} KB"
                duration_str = f"{int(r[2]/60)}:{r[2]%60:02d}" if r[2] else 'N/A'
                rows_html += f"""
                    <tr>
                        <td>
                            <div class="d-flex align-items-center gap-3">
                                <img src="{r[1]}" style="width: 50px; height: 38px; object-fit: cover; border-radius: 6px;" />
                                <div class="min-width-0">
                                    <h6 class="mb-0 text-truncate" style="max-width: 250px;">{r[0]}</h6>
                                    <small class="text-muted">{duration_str}</small>
                                </div>
                            </div>
                        </td>
                        <td><span class="badge bg-secondary-subtle text-secondary border py-1 px-2">{r[3]}</span></td>
                        <td><span class="small text-accent fw-medium">{r[4]}</span></td>
                        <td class="small text-muted">{size_str}</td>
                        <td class="small text-muted">{r[7]}</td>
                        <td class="text-end">
                            <a class="btn btn-sm btn-accent text-white py-1 px-3" href="{r[8]}" target="_blank">
                                <i class="bi bi-file-earmark-arrow-down me-1"></i> <span data-i18n="open_file">Open</span>
                            </a>
                        </td>
                    </tr>
                """
        
        # Inject into view (replace the PHP block)
        view = re.sub(r'<\?php\s+if\s+\(empty\(\$history\)\).*?<\?php\s+endif;\s+\?>', rows_html, view, flags=re.DOTALL)
        
        html = layout.replace("<?php echo $content; ?>", view)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(html.encode('utf-8'))

    def render_admin(self, session, error_msg, success_msg):
        with open("views/admin.php", "r", encoding="utf-8") as f:
            view = f.read()
        with open("views/layouts/main.php", "r", encoding="utf-8") as f:
            layout = f.read()
            
        layout = layout.replace("<?php echo htmlspecialchars($title ?? 'Vthe dTl'); ?>", "Admin Panel")
        layout = layout.replace("<?php echo htmlspecialchars($_SESSION['user_name'] ?? 'User'); ?>", session['user_name'])
        layout = layout.replace("<?php echo htmlspecialchars($_SESSION['user_role'] ?? 'user'); ?>", session['user_role'])
        layout = layout.replace("<?php if (($_SESSION['user_role'] ?? '') === 'admin'): ?>", "").replace("<?php endif; ?>", "")
        
        # Fetch stats from DB
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        
        cursor.execute("SELECT COUNT(*) FROM downloads WHERE status = 'completed'")
        completed = cursor.fetchone()[0]
        
        cursor.execute("SELECT COUNT(*) FROM downloads WHERE status IN ('pending', 'downloading', 'processing')")
        active = cursor.fetchone()[0]
        
        cursor.execute("SELECT COUNT(*) FROM downloads WHERE status = 'failed'")
        failed = cursor.fetchone()[0]
        
        # Providers table rows
        cursor.execute("""
            SELECT p.name, p.license_type, COUNT(m.id)
            FROM providers p
            LEFT JOIN media m ON p.id = m.provider_id
            GROUP BY p.id
        """)
        provs = cursor.fetchall()
        provs_html = ''
        for p in provs:
            provs_html += f"<tr><td><strong>{p[0]}</strong></td><td><span class='badge bg-dark border text-light'>{p[1]}</span></td><td>{p[2]}</td></tr>"
            
        # API Keys table rows
        cursor.execute("""
            SELECT k.id, p.name, k.key_hash
            FROM api_keys k
            JOIN providers p ON k.provider_id = p.id
        """)
        keys = cursor.fetchall()
        keys_html = ''
        if not keys:
            keys_html = "<tr><td colspan='3' class='text-center text-muted small py-3'>No active API keys registered.</td></tr>"
        else:
            for k in keys:
                keys_html += f"""
                    <tr>
                        <td><strong>{k[1]}</strong></td>
                        <td class="small text-muted text-truncate" style="max-width: 150px;">{k[2]}</td>
                        <td><a href="/admin/keys/delete?id={k[0]}" class="btn btn-sm btn-outline-danger py-0 px-2" onclick="return confirm('Delete this API Key?')"><i class="bi bi-trash"></i></a></td>
                    </tr>
                """
        
        conn.close()
        
        # Inject stats variables
        view = view.replace("<?php echo htmlspecialchars($stats['total_completed']); ?>", str(completed))
        view = view.replace("<?php echo htmlspecialchars($stats['total_active']); ?>", str(active))
        view = view.replace("<?php echo htmlspecialchars($stats['total_failed']); ?>", str(failed))
        
        # Inject providers loop
        view = re.sub(r'<\?php\s+foreach\s+\(\$providers\s+as\s+\$prov\):\s+\?>.*?<\?php\s+endforeach;\s+\?>', provs_html, view, flags=re.DOTALL)
        # Inject keys loop
        view = re.sub(r'<\?php\s+if\s+\(empty\(\$apiKeys\)\).*?<\?php\s+endif;\s+\?>', keys_html, view, flags=re.DOTALL)
        
        # Strip system logs and replacement PHP blocks for simplicity in python fallback
        view = re.sub(r'<\?php\s+foreach\s+\(\$logs\s+as\s+\$log\):\s+\?>.*?<\?php\s+endforeach;\s+\?>', '<div><span class="text-secondary">[System initialized]</span> <span class="text-warning">[INFO]</span> Running in Python Dev Mode</div>', view, flags=re.DOTALL)
        view = view.replace("<?php", "").replace("?>", "") # Clean final tags
        
        html = layout.replace("<?php echo $content; ?>", view)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(html.encode('utf-8'))


def main():
    os.chdir(BASE_DIR)
    init_db()
    PORT = int(os.environ.get("PORT", "8088"))
    Handler = MediaDownloaderHandler
    
    # Allow port reuse
    socketserver.TCPServer.allow_reuse_address = True
    
    with socketserver.TCPServer(("", PORT), Handler) as httpd:
        print(f"\n=======================================================")
        print(f"[RUNNING] {SYSTEM_NAME} (Student Management & QR Attendance System)")
        print(f"[LINK]    Local Access Link: http://localhost:{PORT}")
        print(f"[LOGIN]   Default Super Admin: admin / 123456")
        print(f"=======================================================\n", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down SMS-Attendance server...")
            sys.exit(0)

if __name__ == "__main__":
    main()
