-- ============================================================================
-- SMS-Attendance: Student Management & Smart QR Attendance System
-- Database Schema (Normalized Relational Model — MySQL 8 / MariaDB / SQLite)
-- Standard: Ministry of Education, Youth and Sport (MoEYS), Cambodia
-- ============================================================================

-- 1. ROLES TABLE (Role-Based Access Control)
CREATE TABLE IF NOT EXISTS roles (
    id              INTEGER PRIMARY KEY AUTO_INCREMENT,
    code            VARCHAR(32)  NOT NULL UNIQUE,       -- superadmin, director, admin, teacher, monitor
    name_kh         VARCHAR(100) NOT NULL,
    name_en         VARCHAR(100) NOT NULL,
    description     TEXT,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. PERMISSIONS TABLE
CREATE TABLE IF NOT EXISTS permissions (
    id              INTEGER PRIMARY KEY AUTO_INCREMENT,
    code            VARCHAR(64)  NOT NULL UNIQUE,       -- e.g. qr.scan, geofence.manage, score.link
    module          VARCHAR(50)  NOT NULL,
    description_kh  VARCHAR(255) NOT NULL,
    description_en  VARCHAR(255) NOT NULL
);

-- 3. ROLE_PERMISSIONS JUNCTION TABLE (Many-to-Many)
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id         INTEGER NOT NULL,
    permission_id   INTEGER NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id)       REFERENCES roles(id)       ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

-- 4. USERS / CLASSROOM ACCOUNTS TABLE
CREATE TABLE IF NOT EXISTS classroom_users (
    id              VARCHAR(64)  PRIMARY KEY,
    username        VARCHAR(80)  NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    teacher_name    VARCHAR(150) DEFAULT '',
    role            VARCHAR(32)  NOT NULL DEFAULT 'user',
    owner_id        VARCHAR(64)  DEFAULT NULL,          -- parent teacher for monitor role
    monitor_name    VARCHAR(150) DEFAULT '',
    status          VARCHAR(20)  NOT NULL DEFAULT 'active',
    last_login      VARCHAR(64)  DEFAULT NULL,
    app_data        LONGTEXT,                           -- JSON sync payload for classroom state
    created_at      VARCHAR(64)  NOT NULL
);

-- 5. SCHOOL SETTINGS & GEOFENCE + MOEYS POLICY TABLE
CREATE TABLE IF NOT EXISTS school_settings (
    id                      INTEGER PRIMARY KEY AUTO_INCREMENT,
    owner_username          VARCHAR(80)  NOT NULL UNIQUE,
    system_name             VARCHAR(100) NOT NULL DEFAULT 'SMS-Attendance',
    school_name             VARCHAR(200) DEFAULT '',
    department_name         VARCHAR(200) DEFAULT 'មន្ទីរអប់រំ យុវជន និងកីឡា',
    province_name           VARCHAR(100) DEFAULT '',
    principal_name          VARCHAR(150) DEFAULT '',
    class_name              VARCHAR(50)  DEFAULT '',
    academic_year           VARCHAR(30)  DEFAULT '2026-2027',
    -- GPS Geofencing Anti-Fraud Configuration
    geofence_enabled        TINYINT(1)   NOT NULL DEFAULT 1,
    school_lat              DOUBLE       DEFAULT 11.5564,
    school_lng              DOUBLE       DEFAULT 104.9282,
    geofence_radius_m       INTEGER      NOT NULL DEFAULT 150,
    -- School Session Time Rules (24h HH:MM)
    morning_start           VARCHAR(5)   NOT NULL DEFAULT '07:00',
    morning_end             VARCHAR(5)   NOT NULL DEFAULT '11:00',
    afternoon_start         VARCHAR(5)   NOT NULL DEFAULT '13:00',
    afternoon_end           VARCHAR(5)   NOT NULL DEFAULT '17:00',
    grace_minutes           INTEGER      NOT NULL DEFAULT 15,
    early_leave_minutes     INTEGER      NOT NULL DEFAULT 15,
    -- MoEYS Attendance-to-Score Linkage Policy
    score_link_enabled      TINYINT(1)   NOT NULL DEFAULT 1,
    full_attendance_bonus   DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    absent_deduction        DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    permission_deduction    DECIMAL(5,2) NOT NULL DEFAULT 0.25,
    late_deduction          DECIMAL(5,2) NOT NULL DEFAULT 0.25,
    early_leave_deduction   DECIMAL(5,2) NOT NULL DEFAULT 0.25,
    updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. STUDENTS TABLE (Linked to QR Token)
CREATE TABLE IF NOT EXISTS students (
    id              VARCHAR(64)  PRIMARY KEY,
    owner_username  VARCHAR(80)  NOT NULL,
    student_code    VARCHAR(50)  NOT NULL,
    qr_token        VARCHAR(128) NOT NULL UNIQUE,       -- HMAC-signed anti-forgery QR payload
    name_kh         VARCHAR(150) NOT NULL,
    name_en         VARCHAR(150) DEFAULT '',
    gender          VARCHAR(16)  NOT NULL,
    dob             VARCHAR(20)  DEFAULT '',
    phone           VARCHAR(40)  DEFAULT '',
    parent_name     VARCHAR(150) DEFAULT '',
    parent_phone    VARCHAR(40)  DEFAULT '',
    address         VARCHAR(255) DEFAULT '',
    from_school     VARCHAR(150) DEFAULT '',
    status          VARCHAR(20)  NOT NULL DEFAULT 'active', -- active | dropped
    dropped_date    VARCHAR(20)  DEFAULT NULL,
    dropped_reason  VARCHAR(255) DEFAULT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. SUBJECTS TABLE (MoEYS Curriculum Coefficients)
CREATE TABLE IF NOT EXISTS subjects (
    id              INTEGER PRIMARY KEY AUTO_INCREMENT,
    owner_username  VARCHAR(80)  NOT NULL,
    name            VARCHAR(150) NOT NULL,
    max_score       DECIMAL(6,2) NOT NULL DEFAULT 50.00,
    coefficient     DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    in_semester     TINYINT(1)   NOT NULL DEFAULT 1
);

-- 8. SMART QR ATTENDANCE LOGS TABLE (With Check-In/Out & GPS Geofencing Proof)
CREATE TABLE IF NOT EXISTS attendance_qr_logs (
    id                  INTEGER PRIMARY KEY AUTO_INCREMENT,
    owner_username      VARCHAR(80)  NOT NULL,
    student_id          VARCHAR(64)  NOT NULL,
    student_code        VARCHAR(50)  DEFAULT '',
    student_name        VARCHAR(150) DEFAULT '',
    attendance_date     VARCHAR(10)  NOT NULL,          -- YYYY-MM-DD
    session_key         VARCHAR(16)  NOT NULL,          -- morning | afternoon
    action_type         VARCHAR(20)  NOT NULL,          -- check_in | check_out
    status              VARCHAR(20)  NOT NULL,          -- present | late | early_leave | checkout | permission | absent
    scan_time           VARCHAR(32)  NOT NULL,          -- HH:MM:SS
    scan_method         VARCHAR(20)  NOT NULL DEFAULT 'qr', -- qr | manual
    qr_token_used       VARCHAR(128) DEFAULT '',
    gps_lat             DOUBLE       DEFAULT NULL,
    gps_lng             DOUBLE       DEFAULT NULL,
    distance_meters     DOUBLE       DEFAULT NULL,
    geofence_verified   TINYINT(1)   NOT NULL DEFAULT 0,
    recorded_by         VARCHAR(80)  NOT NULL,
    note                VARCHAR(255) DEFAULT '',
    created_at          VARCHAR(64)  NOT NULL
);

-- 9. EXAM SCORES TABLE (Linked with Attendance Adjustment)
CREATE TABLE IF NOT EXISTS exam_scores (
    id                      INTEGER PRIMARY KEY AUTO_INCREMENT,
    owner_username          VARCHAR(80)  NOT NULL,
    student_id              VARCHAR(64)  NOT NULL,
    subject_name            VARCHAR(150) NOT NULL,
    period_key              VARCHAR(32)  NOT NULL,      -- m1..m12, sem1, sem2, yearly
    raw_score               DECIMAL(6,2) DEFAULT NULL,
    attendance_adjustment   DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    final_score             DECIMAL(6,2) DEFAULT NULL,
    updated_by              VARCHAR(80)  DEFAULT '',
    updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 10. SECURITY & RBAC AUDIT LOGS TABLE
CREATE TABLE IF NOT EXISTS audit_logs (
    id              INTEGER PRIMARY KEY AUTO_INCREMENT,
    username        VARCHAR(80)  DEFAULT '',
    role            VARCHAR(32)  DEFAULT '',
    action          VARCHAR(80)  NOT NULL,              -- LOGIN_SUCCESS, LOGIN_FAIL, QR_SCAN, GEOFENCE_BLOCKED, SCORE_UPDATE, etc.
    resource        VARCHAR(100) DEFAULT '',
    details         TEXT,
    ip_address      VARCHAR(64)  DEFAULT '',
    status          VARCHAR(20)  NOT NULL DEFAULT 'allowed', -- allowed | denied | blocked
    created_at      VARCHAR(64)  NOT NULL
);

-- INDEXES FOR HIGH-PERFORMANCE QUERIES & REPORTS
CREATE INDEX idx_att_qr_owner_date   ON attendance_qr_logs (owner_username, attendance_date);
CREATE INDEX idx_att_qr_student_date ON attendance_qr_logs (student_id, attendance_date);
CREATE INDEX idx_exam_owner_period   ON exam_scores (owner_username, period_key);
CREATE INDEX idx_audit_created       ON audit_logs (created_at);

-- ============================================================================
-- SEED DEFAULT ROLES (RBAC)
-- ============================================================================
INSERT IGNORE INTO roles (code, name_kh, name_en, description) VALUES
('superadmin', 'អ្នកគ្រប់គ្រងប្រព័ន្ធជាន់ខ្ពស់', 'Super Administrator', 'Full system access, RBAC management, geofence & DB backup'),
('director',   'នាយកសាលា', 'School Director', 'Oversight of all classes, MoEYS reports, analytics & audit logs'),
('admin',      'រដ្ឋបាលសាលា', 'School Admin Staff', 'Manage students, QR cards, attendance, exams & official reports'),
('user',       'គ្រូបន្ទុកថ្នាក់', 'Homeroom Teacher', 'Manage assigned class students, QR scans, scores & class reports'),
('monitor',    'ប្រធានថ្នាក់', 'Class Monitor', 'Restricted to daily attendance and unlocked exam score entry');

-- ============================================================================
-- SEED DEFAULT PERMISSIONS
-- ============================================================================
INSERT IGNORE INTO permissions (code, module, description_kh, description_en) VALUES
('dashboard.view',      'Dashboard',  'មើលផ្ទាំងគ្រប់គ្រងទូទៅ', 'View dashboard statistics'),
('students.view',       'Students',   'មើលបញ្ជីព័ត៌មានសិស្ស', 'View student directory'),
('students.manage',     'Students',   'បន្ថែម កែប្រែ លុប និងបោះបង់សិស្ស', 'Add, edit, delete & drop students'),
('students.qrcard',     'Students',   'បង្កើត និងព្រីនកាតសិស្ស QR Code', 'Generate & print QR student ID cards'),
('attendance.daily',    'Attendance', 'កត់ត្រាវត្តមានប្រចាំថ្ងៃ', 'Record daily attendance'),
('attendance.qr_scan',  'Attendance', 'ស្កេនវត្តមានតាមរយៈ QR Card', 'Scan attendance via QR Card with Geofencing'),
('attendance.reports',  'Attendance', 'មើល និងព្រីនរបាយការណ៍វត្តមានក្រសួង (ខែ/ត្រីមាស/ឆមាស/ឆ្នាំ)', 'View & print MoEYS attendance reports'),
('geofence.manage',     'Security',   'កំណត់រង្វង់ទីតាំង GPS សាលា និងម៉ោងសិក្សា', 'Configure school GPS geofence & session times'),
('subjects.manage',     'Exams',      'គ្រប់គ្រងមុខវិជ្ជា និងមេគុណក្រសួង', 'Manage MoEYS subjects and coefficients'),
('exams.input',         'Exams',      'បញ្ចូលពិន្ទុប្រឡងប្រចាំខែ និងឆមាស', 'Enter monthly and semester exam scores'),
('exams.lock',          'Exams',      'ចាក់សោ/ដោះសោការបញ្ចូលពិន្ទុ', 'Lock/unlock score entry periods'),
('scores.attendance_link','Scores',   'ភ្ជាប់តារាងវត្តមាន និងកំណត់រូបមន្តបូក/ដកពិន្ទុ', 'Configure & apply attendance-to-score deductions/bonuses'),
('results.reports',     'Results',    'មើល និងព្រីនលទ្ធផលសិក្សា តារាងកិត្តិយស និងព្រឹត្តិបត្រពិន្ទុ', 'View & print MoEYS results, honor roll & annual bulletins'),
('data.backup',         'Data',       'នាំចេញ នាំចូល និងបម្រុងទុកទិន្នន័យ', 'Export, import and backup system data'),
('users.manage',        'RBAC',       'គ្រប់គ្រងគណនី សិទ្ធិ និងតួនាទីអ្នកប្រើប្រាស់', 'Manage user accounts, roles and permissions'),
('monitors.manage',     'RBAC',       'គ្រប់គ្រងគណនីប្រធានថ្នាក់', 'Manage class monitor accounts'),
('settings.manage',     'Settings',   'កំណត់ព័ត៌មានសាលា Logo និង Theme ពណ៌', 'Manage school info, logo & themes'),
('audit.view',          'Security',   'មើលកំណត់ត្រាសុវត្ថិភាព និងប្រវត្តិចូលប្រើ', 'View security & login audit logs');
