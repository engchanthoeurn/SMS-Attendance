# SMS-Attendance — ស្ថាបត្យកម្មប្រព័ន្ធ ដ្យាក្រាម Folder/File និងសៀវភៅណែនាំប្រើប្រាស់

> ឯកសារបច្ចេកទេសលម្អិតសម្រាប់ **សារណាបញ្ចប់ថ្នាក់បរិញ្ញាបត្រជំនាញព័ត៌មានវិទ្យា (B.Sc. in Information Technology)**។

---

## ១. ដ្យាក្រាមស្ថាបត្យកម្មប្រព័ន្ធ (System Architecture Diagram)

```mermaid
flowchart TB
    subgraph Client["Client Layer (Browser / Mobile / Tablet / Laptop)"]
        UI["HTML5 + CSS3 + Khmer Typography (Moul, Siemreap)"]
        QR["QR Camera Scanner (html5-qrcode) & USB Scanner"]
        GPS["HTML5 Geolocation API (GPS Lat/Lng)"]
        XLS["SheetJS Excel Import/Export Engine"]
        MKH["MomentKH Khmer Lunar Calendar"]
        PRT["MoEYS A4 Official Print / PDF Engine"]
    end

    subgraph Server["Application & Security Layer (Python 3 HTTP REST Server)"]
        API["REST API Router (server.py)"]
        AUTH["Login Controller & SHA-256 Auth"]
        RBAC["RBAC Permission Middleware (backend/rbac.py)"]
        GEO["Haversine GPS Geofencing Verifier"]
        CLS["Session Schedule Classifier (Present/Late/Early/Out)"]
        AUD["Security Audit Logger"]
    end

    subgraph Storage["Data Persistence Layer"]
        DB[("SQLite / MySQL Relational Database")]
        T1["roles & permissions & role_permissions"]
        T2["classroom_users & school_settings"]
        T3["students & subjects"]
        T4["attendance_qr_logs (QR + GPS Proof)"]
        T5["exam_scores (Attendance-Linked)"]
        T6["audit_logs (Security Trail)"]
    end

    UI --> API
    QR --> API
    GPS --> API
    XLS --> UI
    MKH --> UI
    PRT --> UI

    API --> AUTH --> RBAC
    RBAC --> GEO --> CLS --> DB
    RBAC --> AUD --> T6
    DB --- T1
    DB --- T2
    DB --- T3
    DB --- T4
    DB --- T5
```

---

## ២. ដ្យាក្រាមរចនាសម្ព័ន្ធ Folder និង File (Project Folder Structure Diagram)

```mermaid
flowchart LR
    ROOT["SMS-Attendance/"]
    ROOT --> SRV["server.py (Main REST Server & Static Host)"]
    ROOT --> BE["backend/"]
    BE --> BE1["__init__.py"]
    BE --> BE2["rbac.py (RBAC, Login Guard, Haversine GPS, QR Token, Audit)"]
    BE --> BE3["qr_svg.py (Offline ISO-18004 QR SVG Generator /api/qr/svg)"]
    ROOT --> DBDIR["database/"]
    DBDIR --> DB1["sms_attendance_schema.sql (Normalized MySQL/SQLite DDL + Seed)"]
    ROOT --> PUB["public/"]
    PUB --> P1["index.html (SPA Shell, Sidebar, Themes, Modals)"]
    PUB --> P2["manifest.json (PWA Manifest)"]
    PUB --> P3["Logo.png (Default School Crest)"]
    PUB --> PCSS["css/styles.css (Responsive & Official School Icon Styles)"]
    PUB --> PJS["js/"]
    PJS --> J1["app.js (Core Classroom, Students, Exams, Results, Settings)"]
    PJS --> J2["sms_attendance_modules.js (QR Scanner, Geofence, MoEYS Reports, Score Link, RBAC UI)"]
    PJS --> J3["sheetjs.js (Excel .xlsx Engine)"]
    PJS --> J4["momentkh.js (Khmer Lunar Calendar)"]
    ROOT --> DOCS["docs/"]
    DOCS --> D1["ARCHITECTURE_AND_MANUAL.md"]
    ROOT --> ST["storage/ (Auto-created on Run)"]
    ST --> ST1["database.sqlite"]
    ST --> ST2["uploads/ & logs/"]
    ROOT --> OPS["Deployment & GitHub Portability"]
    OPS --> O1["README.md"]
    OPS --> O2["start.bat (Windows) & start.sh (Linux/macOS)"]
    OPS --> O3["Dockerfile & docker-compose.yml"]
    OPS --> O4[".gitignore, .env.example, requirements.txt"]
```

---

## ៣. ដ្យាក្រាម Database (Entity-Relationship Diagram — ERD)

```mermaid
erDiagram
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : assigned_to
    ROLES ||--o{ CLASSROOM_USERS : defines
    CLASSROOM_USERS ||--|| SCHOOL_SETTINGS : configures
    CLASSROOM_USERS ||--o{ STUDENTS : manages
    CLASSROOM_USERS ||--o{ SUBJECTS : manages
    STUDENTS ||--o{ ATTENDANCE_QR_LOGS : scans
    STUDENTS ||--o{ EXAM_SCORES : earns
    SUBJECTS ||--o{ EXAM_SCORES : evaluated_in
    CLASSROOM_USERS ||--o{ AUDIT_LOGS : generates

    ROLES {
        int id PK
        varchar code UK
        varchar name_kh
        varchar name_en
    }
    PERMISSIONS {
        int id PK
        varchar code UK
        varchar module
        varchar description_kh
    }
    CLASSROOM_USERS {
        varchar id PK
        varchar username UK
        varchar password_hash
        varchar teacher_name
        varchar role FK
        varchar owner_id
        longtext app_data
    }
    SCHOOL_SETTINGS {
        int id PK
        varchar owner_username UK
        varchar system_name
        double school_lat
        double school_lng
        int geofence_radius_m
        decimal full_attendance_bonus
        decimal absent_deduction
    }
    STUDENTS {
        varchar id PK
        varchar student_code
        varchar qr_token UK
        varchar name_kh
        varchar name_en
        varchar gender
        varchar dob
        varchar status
    }
    ATTENDANCE_QR_LOGS {
        int id PK
        varchar student_id FK
        varchar attendance_date
        varchar session_key
        varchar action_type
        varchar status
        varchar scan_time
        double gps_lat
        double gps_lng
        double distance_meters
        int geofence_verified
    }
    EXAM_SCORES {
        int id PK
        varchar student_id FK
        varchar subject_name
        varchar period_key
        decimal raw_score
        decimal attendance_adjustment
        decimal final_score
    }
    AUDIT_LOGS {
        int id PK
        varchar username
        varchar role
        varchar action
        text details
        varchar status
        varchar created_at
    }
```

---

## ៤. លំហូរការងារស្កេនកាត QR និង GPS Geofencing (Sequence Diagram)

```mermaid
sequenceDiagram
    actor Teacher as គ្រូ / អ្នកស្កេន
    participant UI as Browser (QR Camera + GPS)
    participant API as POST /api/qr/scan
    participant RBAC as RBAC Middleware
    participant GEO as Haversine Geofence Engine
    participant DB as SQLite/MySQL Database

    Teacher->>UI: ដាក់កាត QR សិស្សមុខកាមេរ៉ា
    UI->>UI: អានកូដ SMS-ATT|v1|ID|SIG & ចាប់ទីតាំង GPS (Lat, Lng)
    UI->>API: ផ្ញើ QR Payload + GPS + Credentials
    API->>RBAC: ផ្ទៀងផ្ទាត់គណនី & សិទ្ធិ attendance.qr_scan
    alt គ្មានសិទ្ធិ
        RBAC-->>UI: 403 Forbidden + កត់ត្រា Audit Log
    else មានសិទ្ធិ
        API->>GEO: គណនាចម្ងាយ Haversine ធៀបទីតាំងសាលា
        alt ក្រៅរង្វង់សាលា (distance > radius)
            GEO->>DB: កត់ត្រា GEOFENCE_BLOCKED ក្នុង audit_logs
            GEO-->>UI: 403 Blocked — ហាមឃាត់ការស្កេនពីផ្ទះ!
        else ក្នុងរង្វង់សាលា (distance <= radius)
            API->>API: កំណត់វគ្គ (ព្រឹក/រសៀល) & ចំណាត់ថ្នាក់ (Present/Late/Check-Out/Early Leave)
            API->>DB: រក្សាទុកក្នុង attendance_qr_logs & audit_logs
            API-->>UI: 200 OK + ព័ត៌មានសិស្សពេញលេញ + ពិន្ទុវត្តមានខែនេះ
            UI-->>Teacher: បង្ហាញកាតព័ត៌មានសិស្ស & សំឡេងបញ្ជាក់
        end
    end
```

---

## ៥. លំហូរភ្ជាប់តារាងវត្តមាន និងពិន្ទុសិស្ស (Attendance-to-Score Linkage Flow)

```mermaid
flowchart LR
    A["កំណត់ត្រាវត្តមានប្រចាំថ្ងៃ<br/>(Manual Attendance)"] --> AGG["ម៉ាស៊ីនបូកសរុបវត្តមាន<br/>(Aggregation Engine)"]
    B["កំណត់ត្រាស្កេនកាត QR<br/>(attendance_qr_logs)"] --> AGG
    AGG --> C{"គ្មានអវត្តមាន &<br/>គ្មានយឺត/ចេញមុន?"}
    C -- "បាទ/ចាស (100%)" --> BONUS["បូកពិន្ទុលើកទឹកចិត្ត<br/>(+Full Attendance Bonus)"]
    C -- "ទេ (មានអវត្តមាន/យឺត)" --> DED["ដកពិន្ទុតាមចំនួនលើក<br/>−(A×dA + P×dP + L×dL + E×dE)"]
    RAW["ពិន្ទុប្រឡងតាមមុខវិជ្ជា<br/>(MoEYS 14–16 Subjects)"] --> ADJ["ពិន្ទុសរុបចុងក្រោយ<br/>Adjusted = Raw ± Attendance"]
    BONUS --> ADJ
    DED --> ADJ
    ADJ --> AVG["មធ្យមភាគ = Adjusted ÷ Σ(មេគុណ)"]
    AVG --> RANK["និទ្ទេស (A–F) & ចំណាត់ថ្នាក់ (Rank)"]
    RANK --> REP["ព្រីនតារាងផ្លូវការក្រសួង (A4 PDF) & Excel"]
```

---

## ៦. ដ្យាក្រាមម៉ូឌុលទាំងអស់នៃសៀវភៅណែនាំ (Manual Navigation Map)

```mermaid
flowchart TD
    APP["SMS-Attendance"]
    APP --> M1["1. ទំព័រដើម (Dashboard)"]
    APP --> M2["2. ព័ត៌មានសិស្ស (5 Sub-Modules)"]
    APP --> M3["3. គ្រប់គ្រងអវត្តមាន (6 Sub-Modules)"]
    APP --> M4["4. គ្រប់គ្រងការប្រឡង (10 Sub-Modules)"]
    APP --> M5["5. លទ្ធផលការសិក្សា (3 Sub-Modules)"]
    APP --> M6["6. ទិន្នន័យ & បម្រុងទុក (3 Sub-Modules)"]
    APP --> M7["7. គ្រប់គ្រងគណនី & RBAC (3 Modules)"]
    APP --> M8["8. ការកំណត់សាលា Logo & Theme"]

    M2 --> M2A["បញ្ជីសិស្ស · សិស្សបោះបង់ · ព្រីនបញ្ជី · ស្ថិតិអាយុ · ព្រីនកាត QR"]
    M3 --> M3A["ស្កេន QR (GPS) · ប្រចាំថ្ងៃ · ប្រចាំខែ · របាយការណ៍ក្រសួង (ត្រីមាស) · ឆមាស · ឆ្នាំ"]
    M4 --> M4A["មុខវិជ្ជា · ប្រចាំខែ · ឆមាស១/២ · ដំណាច់ឆ្នាំ · ភ្ជាប់វត្តមាន-ពិន្ទុ (MoEYS)"]
    M5 --> M5A["លទ្ធផលប្រចាំខែ · តារាងមុខវិជ្ជា · ព្រឹត្តិបត្រពិន្ទុប្រចាំឆ្នាំ"]
    M7 --> M7A["គ្រប់គ្រងគណនី · សិទ្ធិប្រើប្រាស់ (RBAC & Audit) · ប្រធានថ្នាក់"]
```
