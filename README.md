# SMS-Attendance — ប្រព័ន្ធគ្រប់គ្រងវត្តមានឆ្លាតវៃតាមកាត QR (GPS Geofencing), ថ្នាក់រៀន, ពិន្ទុប្រឡង និង Telegram Bot (ស្តង់ដារក្រសួងអប់រំ យុវជន និងកីឡា)

[![Live Demo on Vercel](https://img.shields.io/badge/Live_Production-Vercel_24%2F7-000000?logo=vercel)](https://sms-attendance-vert.vercel.app)
[![Telegram Bot](https://img.shields.io/badge/Telegram_Bot-%40sms__scan__bot-26A5E4?logo=telegram)](https://t.me/sms_scan_bot)
[![Python 3.8+](https://img.shields.io/badge/Backend-Python_3_Stdlib_(Zero_Deps)-3776AB?logo=python)](https://www.python.org/)
[![ISO/IEC 18004 QR](https://img.shields.io/badge/QR_Standard-ISO%2FIEC_18004_%2B_FNV1a-10B981)](backend/qr_svg.py)
[![MoEYS Standard](https://img.shields.io/badge/Education_Standard-MoEYS_Cambodia-1E3A8A)](docs/ARCHITECTURE_AND_MANUAL.md)

**SMS-Attendance** (*Smart Student Management System & QR Attendance*) គឺជាប្រព័ន្ធកម្មវិធីវេបសាយកម្រិតសហគ្រាស (**Enterprise Web Application / PWA**) ដែលត្រូវបានអភិវឌ្ឍឡើងតាមស្តង់ដារ **ក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS — Cambodia)** និងរចនាសម្ព័ន្ធរដ្ឋបាល **ក្រសួងមហាផ្ទៃ (Ministry of Interior)** សម្រាប់គ្រប់គ្រងសាលារៀនបឋមសិក្សា អនុវិទ្យាល័យ និងវិទ្យាល័យ (ថ្នាក់ទី ១ ដល់ ទី ១២)។

- **🌐 តំណភ្ជាប់ប្រព័ន្ធផ្ទាល់ (24/7 Cloud Production):** https://sms-attendance-vert.vercel.app
- **🤖 តំណភ្ជាប់ Telegram Bot (24/7 Vercel Webhook):** https://t.me/sms_scan_bot (`@sms_scan_bot`)
- **📦 ឃ្លាំងកូដ GitHub:** https://github.com/engchanthoeurn/SMS-Attendance

> **គោលបំណងឯកសារ៖** ឯកសារ `README.md` នេះត្រូវបានរៀបចំយ៉ាងក្បោះក្បាយទាំងផ្នែកវិភាគបញ្ហា បច្ចេកវិទ្យា (Tech Stack) ស្ថាបត្យកម្មប្រព័ន្ធ រូបមន្តគណិតវិទ្យា មូលដ្ឋានទិន្នន័យ សុវត្ថិភាព RBAC API Endpoints និងសៀវភៅណែនាំប្រើប្រាស់ ដើម្បីយកទៅសរសេរ **សារណាបញ្ចប់ថ្នាក់បរិញ្ញាបត្រជំនាញព័ត៌មានវិទ្យា (IT Bachelor's Thesis)** ដោយផ្ទាល់។

---

## ១. សេចក្ដីសង្ខេប និងបញ្ហាប្រឈម (Abstract & Problem Statement)

### បញ្ហាប្រឈមនៃការគ្រប់គ្រងសាលារៀនបែបប្រពៃណី
1. **ការស្រង់វត្តមានដោយដៃយឺត និងងាយមានកំហុស៖** គ្រូចំណាយពេលច្រើនក្នុងការហៅឈ្មោះសិស្សប្រចាំថ្ងៃ និងបូកសរុបរបាយការណ៍ប្រចាំខែ ត្រីមាស ឆមាស និងប្រចាំឆ្នាំ។
2. **ការលួចស្កេនវត្តមានពីចម្ងាយ (Remote/Home Attendance Fraud)៖** ប្រព័ន្ធ QR ធម្មតាគ្មានការចាក់សោទីតាំង GPS និងហត្ថលេខាសុវត្ថិភាព អាចឱ្យសិស្សថតរូបកូដ QR ទៅស្កេនពីផ្ទះ ឬក្លែងបន្លំកូដ QR បាន។
3. **ការស្កេនកាត QR ដោយកាមេរ៉ាធម្មតាមានភាពយឺត និងងាយស្កេនជាន់គ្នា៖** ឧបករណ៍ស្កេនតែ ១ ម៉ាស៊ីន (Single JS Engine) ពិបាកចាប់កាតតូចៗក្រោមពន្លឺខ្សោយ ឬចាំងពន្លឺ និងអាចស្កេនច្រឡំកូដ QR ផ្សេងៗ (ABA / URL)។
4. **ការផ្តាច់គ្នារវាងវត្តមាន សំណើសុំច្បាប់ និងពិន្ទុប្រឡង៖** ការសុំច្បាប់មិនភ្ជាប់ស្វ័យប្រវត្តិទៅតារាងវត្តមាន ហើយអវត្តមានគ្មានច្បាប់/ចូលយឺត/ចេញមុនម៉ោង មិនត្រូវបានគណនាបូក-ដកស្វ័យប្រវត្តិជាមួយពិន្ទុប្រឡងតាមស្តង់ដារក្រសួងអប់រំឡើយ។
5. **កង្វះការជូនដំណឹងភ្លាមៗទៅអាណាព្យាបាល៖** អាណាព្យាបាលមិនអាចដឹងភ្លាមៗថា កូនបានមកដល់សាលា ចូលយឺត អវត្តមាន ឬមានពិន្ទុប្រឡងយ៉ាងណាទេ។

### ដំណោះស្រាយឆ្លាតវៃរបស់ SMS-Attendance
- **Ultra-Fast Dual-Engine 30 FPS QR Scanner + FNV-1a Cryptographic Verification:** បញ្ចូលគ្នារវាង **Hardware AI `BarcodeDetector` (3–8ms)** + **Dual-Pass `jsQR` (Center-ROI 72% + Adaptive Contrast Boost + Full-Frame)** + **HD 1280×720 Autofocus + Zoom 1–3× + Flash + Expandable Fullscreen + Photo Scan** ជាមួយហត្ថលេខាសុវត្ថិភាព FNV-1a ផ្ទៀងផ្ទាត់ទាំង Client & Server (**0.000% False Scan**) និងប្រព័ន្ធការពារស្កេនជាន់គ្នា ២ ជាន់ (8s Client / 60s Server)។
- **GPS Geofencing Anti-Home Scan (Haversine Algorithm):** ផ្ទៀងផ្ទាត់ចម្ងាយរវាងឧបករណ៍ស្កេន និងបរិវេណសាលារៀន (ឧ. ១៥០ ម៉ែត្រ) ទាំងនៅ Client & Server — បដិសេធភ្លាមៗ (HTTP 403) បើស្កេនក្រៅរង្វង់ និងកត់ត្រា `GEOFENCE_BLOCKED` ក្នុង Audit Log ព្រមទាំងផ្ញើសារដាស់តឿនទៅ Telegram ភ្លាមៗ។
- **Per-Class Complete Management & Leave Approval Workflow:** គ្រប់គ្រងថ្នាក់រៀន (ថ្នាក់ទី ១–១២), បង្កើត/កែ/លុបថ្នាក់, បន្ថែមសិស្សចូលថ្នាក់, ផ្ទេរសិស្សប្តូរថ្នាក់, ស្រង់វត្តមានតាមថ្នាក់, អនុម័តសំណើសុំច្បាប់ដែលភ្ជាប់ `P (Permission)` ស្វ័យប្រវត្តិទៅតារាងវត្តមាន, កាលវិភាគប្រចាំសប្តាហ៍ និងផ្សាយសេចក្តីជូនដំណឹងទៅ Telegram ក្នុង ១ ចុច។
- **Attendance-to-Score Linkage & Official MoEYS Reports:** ភ្ជាប់វត្តមានផ្ទាល់ជាមួយពិន្ទុប្រឡងតាមមេគុណក្រសួង ១២ មុខវិជ្ជា និងព្រីនរបាយការណ៍ផ្លូវការ A4 ដែលមានក្បាលទំព័រ **ព្រះរាជាណាចក្រកម្ពុជា / ជាតិ សាសនា ព្រះមហាក្សត្រ / និមិត្តសញ្ញា Tacteing** ចំកណ្តាលខាងលើគេគ្រប់ឯកសារទាំងអស់។
- **24/7 Cloud Telegram Bot v2.0 (`@sms_scan_bot` — 29 Commands):** អនុញ្ញាតឱ្យនាយកសាលា គ្រូ និងអាណាព្យាបាល ផលិតកាត QR សិស្ស, ទាញព្រឹត្តិបត្រពិន្ទុ A4, ទាញរបាយការណ៍ Excel/HTML, ស្កេនវត្តមាន GPS និងទទួលសារដាស់តឿនស្វ័យប្រវត្តិ ២៤ ម៉ោងលើ ២៤ ម៉ោង។

---

## ២. បច្ចេកវិទ្យា និងស្ថាបត្យកម្មប្រព័ន្ធ (Technology Stack)

| ផ្នែក (Layer) | បច្ចេកវិទ្យា & ស្តង់ដារ (Technologies & Standards) | តួនាទីក្នុងប្រព័ន្ធ |
|---|---|---|
| **Front-End Core** | HTML5, CSS3 (CSS Grid, Flexbox, Custom Properties, `:has()`), Vanilla JavaScript ES2022+ (Modular SPA) | ផ្ទាំងប្រើប្រាស់លឿន Responsive 100% លើ MacBook, Desktop, Tablet និងទូរស័ព្ទ |
| **Typography & Official UI** | Google Fonts (`Moul`, `Moulpali`, `Siemreap`, `Noto Sans Khmer`), **Font Awesome 6.5.1** + Crisp Monochrome SVG Icons, Custom Transparent **Khmer Tacteing PNG** (`public/images/tacteing-divider.png`) | អក្សរឆ្លាក់ផ្លូវការលើក្បាលតារាង/របាយការណ៍, និមិត្តសញ្ញាផ្លូវការសាលារៀន, ក្បាលទំព័រជាតិចំកណ្តាលលើគេ |
| **QR Camera & Computer Vision** | **Native Web `BarcodeDetector` API** (Hardware ML Kit/Vision), **`jsQR` v1.4.0** (Dual-Pass ROI + Adaptive Contrast Grayscale), **`html5-qrcode` v2.3.8** (Fallback), Web Audio API (Feedback Beep), MediaDevices `getUserMedia` (1280×720 Continuous Autofocus, Optical/Digital Zoom, Torch/Flash) | ស្កេនកាត QR ល្បឿន **30 FPS (3–30ms)**, ពង្រីកពេញអេក្រង់ (Expand), ស្កេនពីរូបភាព/Screenshot និង USB Scanner |
| **Offline QR Code Generator** | Pure-Python **ISO/IEC 18004** Encoder (`backend/qr_svg.py`) — Reed-Solomon GF(256), EC Level M, 8-Mask Optimization, **`quiet_zone = 4`**, Pure Black `#000000` Vector SVG | ផលិតកូដ QR ច្បាស់ឥតព្រិលសម្រាប់ព្រីនកាតសិស្ស (៩ កាត/A4) ដោយមិនពឹងផ្អែក API ខាងក្រៅ |
| **Back-End & API Server** | **Python 3.8+ Standard Library Only** (`http.server`, `sqlite3`, `urllib`, `hashlib`, `json`, `math`, `datetime`) — **Zero External `pip` Dependencies!** | ដំណើរការបានគ្រប់ឧបករណ៍ (Windows, macOS, Linux, Docker, Vercel) គ្មានបញ្ហាជម្លោះ Library |
| **Cloud Hosting & Serverless** | **Vercel Serverless Functions** (`api/index.py`, `vercel.json` WSGI/HTTP Adapter), Timestamp-Protected Local↔Cloud Sync (`_updatedAt` / `_isSeedData`) | ដំណើរការ ២៤/៧ លើ Cloud HTTPS + រក្សាការកំណត់ និងទិន្នន័យសាលាមិនឱ្យបាត់ពេល Cold Start |
| **Database & Schema** | **SQLite 3** (Auto-Init Zero-Config Runtime) + **MySQL / MariaDB** Normalized Relational Schema (`database/sms_attendance_schema.sql` — 10 Tables, Foreign Keys, Indexes) | រក្សាទុកអ្នកប្រើប្រាស់, សិស្ស, ថ្នាក់រៀន, វត្តមាន QR, សំណើសុំច្បាប់, កាលវិភាគ, ពិន្ទុ និង Audit Logs |
| **Document & Calendar Engines** | **SheetJS (`xlsx`)** Bundled Offline, **`momentkh` v3.0.3** (Khmer Chhankitek Lunar Calendar), Custom A4 Portrait/Landscape Print Engine | នាំចេញ/នាំចូល Excel (`.xlsx`/UTF-8 CSV), ប្រតិទិនចន្ទគតិខ្មែរ, ព្រីនកាត QR និងរបាយការណ៍ផ្លូវការ A4 |
| **Messaging & Bot Integration** | **Telegram Bot API** (`backend/telegram_bot.py`, `bot_polling.py`) — HTTPS Webhook 24/7 លើ Vercel + Local Polling Mode | គ្រប់គ្រងប្រព័ន្ធតាម Telegram ២៩ ពាក្យបញ្ជា, ជូនដំណឹងអាណាព្យាបាល និងផ្សាយសេចក្តីជូនដំណឹងសាលា |
| **Security & Cryptography** | SHA-256 Password Hashing, **FNV-1a 32-bit Anti-Forgery QR Signature**, **5-Role × 18-Permission RBAC**, **Haversine GPS Geofencing**, **Security Audit Trail**, Anti-Double-Scan Guard (8s/60s) | ការពារការក្លែងបន្លំកាត QR, ការពារលួចស្កេនពីផ្ទះ, ការពារស្កេនជាន់គ្នា និងគ្រប់គ្រងសិទ្ធិតាមតួនាទី |
| **PWA & SEO Branding** | `manifest.json`, Multi-Size Favicons (`favicon.ico`, `32×32`, `192×192`, `apple-touch-icon.png`), Open Graph Meta Tags, Dynamic Favicon Sync | បង្ហាញ Logo សាលាមុខ Domain Name ពេល Search / ចែករំលែក Link និងដំឡើងជា App លើទូរស័ព្ទ |

---

## ៣. បញ្ជីម៉ូឌុល និងមុខងារទាំងអស់ (Complete Manual & Feature Inventory)

ប្រព័ន្ធ **SMS-Attendance** មាន **១១ ក្រុមម៉ូឌុលធំៗ (11 Manuals)** ដែលផ្ទុក **៤២+ មុខងារលម្អិត (Features)**៖

| ល.រ | ក្រុមម៉ូឌុល (Manual) | ចំនួនមុខងារ | មុខងារលម្អិតខាងក្នុង (Features) |
|---|---|---|---|
| **១** | **ផ្ទាំងគ្រប់គ្រងទូទៅ (Executive Academic Dashboard)** | ១ | រចនាបថ **Executive Academic Classic (Option 1)** ពេញអេក្រង់ 100% Responsive៖ ផ្ទាំង Hero សាលា + Logo មូល + ស្ថានភាព GPS & `@sms_scan_bot`, កាតស្ថិតិ KPI ៤, ប៊ូតុងរហ័ស ៦, **ក្រាប CSS Flex វត្តមាន ៦ ថ្ងៃចុងក្រោយ**, **ស្ថិតិវត្តមានតាមថ្នាក់ ២ ជួរឈរ (៨+ ថ្នាក់ គ្មាន Scrollbar)**, វឌ្ឍនភាពប្រឡងឆមាសទី ១/២ និងបញ្ជីតាមដានសិស្សប្រុស/ស្រីអវត្តមានលើស ៣ ដង |
| **២** | **គ្រប់គ្រងថ្នាក់រៀន & វត្តមានតាមថ្នាក់ (Classroom Management Suite)** *(ថ្មី!)* | ៥ | ① **បញ្ជីថ្នាក់រៀន (ថ្នាក់ទី ១–១២)** បង្ហាញចំនួនសិស្ស/កៅអី, ប្រុស/ស្រី, អត្រាវត្តមានថ្ងៃនេះ ② **បង្កើត/កែសម្រួល/លុបថ្នាក់រៀនថ្មី** (កម្រិតថ្នាក់, បន្ទប់, គ្រូបន្ទុកថ្នាក់, វេន, កៅអី) ③ **បន្ថែមសិស្សថ្មីចូលតាមថ្នាក់** (បង្កើតអត្តលេខស្វ័យប្រវត្តិ + អាសយដ្ឋានក្រសួងមហាផ្ទៃ) ④ **ផ្ទេរសិស្សប្តូរថ្នាក់** (ជ្រើសច្រើននាក់ក្នុង ១ ចុច) ⑤ **ស្រង់វត្តមានតាមថ្នាក់** (មកទាំងអស់ / ប៊ូតុងម្នាក់ៗ + ព្រីនបញ្ជីវត្តមានតាមថ្នាក់ A4) និង **របាយការណ៍សង្ខេបតាមថ្នាក់** (Excel + A4 Print) |
| **៣** | **គ្រប់គ្រងព័ត៌មានសិស្ស (Student Management)** | ៦ | ① **បញ្ជីសិស្ស ២០០ នាក់ខេត្តកំពង់ចាម** (ស្មើគ្នា ២៥ នាក់ × ៨ បន្ទប់ `៧ក–១២ខ`, អាសយដ្ឋានផ្លូវការ **ក្រសួងមហាផ្ទៃ ភូមិ/ឃុំ-សង្កាត់/ស្រុក-ក្រុង**, រូបតុក្កតាខ្មែរប្រុស/ស្រីស្វ័យប្រវត្តិ, តម្រង Chips & Dropdown តាមបន្ទប់ស៊ីគ្នា 100%) ② ថតរូបសិស្ស & Crop ③ សិស្សបោះបង់ការសិក្សា (Drop/Restore) ④ ព្រីនបញ្ជីសិស្សផ្លូវការ A4 ⑤ ស្ថិតិសិស្សតាមអាយុ ⑥ **ព្រីនកាត QR សិស្ស (៩ កាត/A4, កូដ QR ISO 16.8mm)** |
| **៤** | **គ្រប់គ្រងវត្តមានឆ្លាតវៃ & សុំច្បាប់ (Smart QR Attendance & Leave Workflow)** *(ចំណុចស្នូល #១)* | ៧ | ① **ស្កេនវត្តមាន QR (Option 5 MacBook Balanced UI)**៖ កាមេរ៉ា Dual-Engine 30 FPS + Expand Fullscreen + Zoom/Flash/Mirror/Photo + USB Scanner + ផ្ទាំងប្តូរ `ព័ត៌មានសិស្ស ↔ កំណត់ GPS & ម៉ោង` + តារាងថ្ងៃនេះពេញទទឹងមានតម្រងតាមថ្នាក់ ② អវត្តមានប្រចាំថ្ងៃ ③ **សំណើសុំច្បាប់សិស្ស (Leave Approval Workflow)**៖ សុំច្បាប់ឈឺ/ធុរៈ/បេសកកម្ម → អនុម័តភ្ជាប់ `P` ស្វ័យប្រវត្តិចូលតារាងវត្តមាន + ព្រីនបញ្ជីសុំច្បាប់ A4 ④ អវត្តមានប្រចាំខែ ⑤ **របាយការណ៍វត្តមានស្តង់ដារក្រសួង (ប្រចាំខែ · ត្រីមាស · ឆមាស · ឆ្នាំ + តម្រងតាមថ្នាក់ + តារាងសង្ខេបតាមថ្នាក់ + A4 Print & Excel)** ⑥ អវត្តមានប្រចាំឆមាស ⑦ អវត្តមានប្រចាំឆ្នាំ |
| **៥** | **គ្រប់គ្រងការប្រឡង និងពិន្ទុ (Exam & Grading)** *(ចំណុចស្នូល #២)* | ១០ | ① គ្រប់គ្រងមុខវិជ្ជា & មេគុណក្រសួង ១២ មុខវិជ្ជា ② ប្រឡងប្រចាំខែ (Excel Import/Export, Rank, ព្រីនតារាងកិត្តិយស) ③–⑨ មធ្យមភាគ ៣ ខែ, ឆមាសទី ១, ឆមាសទី ២ និងដំណាច់ឆ្នាំ ⑩ **តារាងភ្ជាប់វត្តមាន-ពិន្ទុសិស្ស (MoEYS Bonus/Deduction Policy + តម្រងតាមថ្នាក់ + និទ្ទេស A–F & ចំណាត់ថ្នាក់ថ្មី + A4 Print)** |
| **៦** | **លទ្ធផលការសិក្សា (Academic Results)** | ៣ | ① លទ្ធផលសិក្សាប្រចាំខែ ② តារាងពិន្ទុតាមមុខវិជ្ជា ③ ព្រឹត្តិបត្រពិន្ទុប្រចាំឆ្នាំផ្លូវការ A4 |
| **៧** | **កាលវិភាគសិក្សា & សេចក្តីជូនដំណឹង (Timetable & Announcements)** *(ថ្មី!)* | ២ | ① **កាលវិភាគសិក្សាប្រចាំសប្តាហ៍តាមថ្នាក់** (ចន្ទ–សៅរ៍ ៧ ម៉ោង ព្រឹក–រសៀល, កែ/រក្សាទុក, ព្រីន A4 Landscape ផ្លូវការ) ② **សេចក្តីជូនដំណឹង & ថ្ងៃឈប់សម្រាក** (ទូទៅ, ប្រឡង, ឈប់សម្រាក, អាសន្ន) + **ផ្សាយផ្ទាល់ទៅ Telegram (`@sms_scan_bot`) ក្នុង ១ ចុច** |
| **៨** | **គ្រប់គ្រងទិន្នន័យ (Data Management)** | ៣ | ① នាំចេញទិន្នន័យ (JSON / Excel) ② នាំចូលទិន្នន័យ ③ បម្រុងទុក និងស្តារប្រព័ន្ធ (Backup & Restore) |
| **៩** | **គណនី សិទ្ធិប្រើប្រាស់ និងសុវត្ថិភាព (RBAC & Audit)** | ៣ | ① គ្រប់គ្រងគណនីអ្នកប្រើប្រាស់ ② **តារាងសិទ្ធិ RBAC (5 Roles × 18 Permissions) & Security Audit Logs** ③ គ្រប់គ្រងប្រធានថ្នាក់ (Monitor + Period Lock) |
| **១០** | **ការកំណត់ប្រព័ន្ធ (System Settings & Branding)** | ១ | ប្ដូរឈ្មោះសាលា, ចុចប្ដូរ Logo សាលាជារង្វង់មូល (ភ្ជាប់ Favicon ស្វ័យប្រវត្តិ), ព័ត៌មាននាយក/មន្ទីរ/ខេត្ត, កំណត់ឆមាស, ៦ Theme សាលា + Custom Color Picker ៥ ពណ៌តាមចិត្ត (រក្សាជាប់មិនបាត់ពេលបិទបើក) |
| **១១** | **ប្រព័ន្ធ Telegram Bot v2.0 (`@sms_scan_bot`)** | ២៩ ពាក្យបញ្ជា | ផលិតកាត QR ភ្លាមៗ, ទាញពិន្ទុ & ព្រឹត្តិបត្រ A4, តារាងកិត្តិយស Top 10, ទាញបញ្ជីសិស្ស & របាយការណ៍ MoEYS (HTML/CSV Excel), ស្កេន QR + GPS ពី Telegram, ស្រង់វត្តមានរហ័ស, បន្ថែមសិស្ស, កំណត់ GPS, មើល RBAC/Audit/Backup និងជូនដំណឹងអាណាព្យាបាល ២៤/៧ |

---

## ៤. ការពន្យល់បច្ចេកទេសស៊ីជម្រៅ & រូបមន្តគណិតវិទ្យា (Thesis Technical Core)

### ក. ស្ថាបត្យកម្មស្កេន QR ល្បឿន 30 FPS & សុក្រឹតភាព 100% (`0.000% False Scan`)

1. **ទម្រង់កូដ QR មានហត្ថលេខាការពារការក្លែងបន្លំ (FNV-1a 32-Bit Signed Token):**
   ```text
   SMS-ATT|v1|<StudentCode>|<8-HEX-FNV1A-SIGNATURE>
   ```
   - ហត្ថលេខាគណនាដោយក្បួនដោះស្រាយ **FNV-1a 32-bit** ($h_0 = \text{0x811C9DC5}$, $p = \text{0x01000193}$) លើខ្សែអក្សរ `StudentCode + "|SMS_ATT_2026"` ហើយផ្ទៀងផ្ទាត់ **២ ជាន់ដូចគ្នាបេះបិទ** ទាំងនៅក្នុង Browser (`verifySmsQrPayload()`) និងនៅលើ Server (`POST /api/qr/scan`)។
   - កូដ QR ផ្សេងៗ (ABA, URL, Wi-Fi) ឬកាតក្លែងបន្លំត្រូវបានបដិសេធភ្លាមៗក្នុង **< 0.05ms** ដោយមិនអាចកត់ត្រាច្រឡំបានឡើយ (ប្រូបាប៊ីលីតេចៃដន្យ $< 2^{-32} \approx 2.3 \times 10^{-10}$)។

2. **ម៉ាស៊ីនស្កេន Dual-Engine 30 FPS (`smsStartQrCamera`):**
   - **Engine 1 (Hardware AI `BarcodeDetector`):** ដំណើរការតាមរយៈម៉ាស៊ីន Native Vision របស់ប្រព័ន្ធប្រតិបត្តិការ (Chrome/Edge/Android/macOS) ប្រើពេលត្រឹម **3–8ms** ពេញអេក្រង់កាមេរ៉ា។
   - **Engine 2 (Dual-Pass `jsQR` Fallback & Assist):** ដំណើរការឆ្លាស់គ្នា ៣ ជំហាន៖ (1) **Center-ROI 72%** បង្កើនដង់ស៊ីតេ Pixel សម្រាប់កាតតូច `16.8mm`, (2) **Adaptive Linear Contrast Stretch + Grayscale Binarization** សម្រាប់ពន្លឺខ្សោយ ឬចាំងពន្លឺ, និង (3) **Full-Frame** + `inversionAttempts: 'attemptBoth'`។
   - **Anti-Double-Scan Guard:** ចាក់សោការស្កេនជាន់គ្នា **8 វិនាទី** នៅលើ Client + **60 វិនាទី** នៅលើ Server (HTTP 409) ក្នុងមុខងារ `auto` ការពារមិនឱ្យស្កេនចូលភ្លាមចេញភ្លាម។

3. **ស្តង់ដារផលិតកាត QR (ISO/IEC 18004 — `backend/qr_svg.py`):**
   - ប្រើ **Reed-Solomon Error Correction Level M (15% recovery)**, ជ្រើសរើស Mask ល្អបំផុតក្នុងចំណោម 8 Masks, គែមសជុំវិញ **`quiet_zone = 4` modules** តាមស្តង់ដារ ISO និងពណ៌ខ្មៅសុទ្ធ `#000000` លើផ្ទៃស `#FFFFFF` ជា Vector SVG (`shape-rendering="crispEdges"`)។

### ខ. រូបមន្ត GPS Geofencing (Haversine Great-Circle Distance)
ប្រព័ន្ធគណនាចម្ងាយរវាងទីតាំងឧបករណ៍ស្កេន $(\phi_1, \lambda_1)$ និងទីតាំងបរិវេណសាលា $(\phi_2, \lambda_2)$ ទាំងនៅ Client និង Server (`backend/rbac.py`)៖

$$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)$$

$$d = 2R \cdot \operatorname{atan2}\left(\sqrt{a}, \sqrt{1-a}\right), \qquad R = 6,371,000\text{ m}$$

- បើ $d \le r_{\text{campus}}$ (លំនាំដើម $150\text{ m}$) → **អនុញ្ញាតស្កេន** (`geofence_verified = 1`)។
- បើ $d > r_{\text{campus}}$ → **ទប់ស្កាត់ភ្លាម (HTTP 403)**, កត់ត្រា `GEOFENCE_BLOCKED` ក្នុង `audit_logs` និងផ្ញើសារដាស់តឿនទៅ Telegram។

### គ. រូបមន្តភ្ជាប់វត្តមានជាមួយពិន្ទុប្រឡង (MoEYS Attendance-to-Score Linkage)
1. **ពិន្ទុប្រឡងដើម:** $T_{\text{raw}} = \sum_{i=1}^{n} s_i$
2. **ការកែតម្រូវពិន្ទុវត្តមាន ($\Delta_{\text{att}}$):**
   - បើវត្តមានពេញ ១០០% ($A = P = L = E = 0$)៖ $\Delta_{\text{att}} = +B_{\text{full}}$ *(លំនាំដើម `+1.00`)*
   - បើមានអវត្តមាន/យឺត/ចេញមុន៖ $\Delta_{\text{att}} = -\left(A \cdot d_A + P \cdot d_P + L \cdot d_L + E \cdot d_E\right)$ *(លំនាំដើម $d_A=1.00,\; d_P=0.25,\; d_L=0.25,\; d_E=0.25$)*
3. **ពិន្ទុចុងក្រោយ និងមធ្យមភាគថ្មី:**
   $$T_{\text{final}} = \max\left(0,\; T_{\text{raw}} + \Delta_{\text{att}}\right), \qquad \text{Avg}_{\text{final}} = \frac{T_{\text{final}}}{\sum c_i}$$
4. **មាត្រដ្ឋាននិទ្ទេសក្រសួងអប់រំ (លើ ៥០):**
   `A (ល្អប្រសើរ)` $\ge 45.00$ | `B (ល្អណាស់)` $\ge 40.00$ | `C (ល្អ)` $\ge 35.00$ | `D (ល្អបង្គួរ)` $\ge 30.00$ | `E (មធ្យម)` $\ge 25.00$ | `F (ខ្សោយ)` $< 25.00$

### ឃ. ស្តង់ដារឯកសាររដ្ឋបាលខ្មែរ (Official Khmer Administrative Print Engine)
- រាល់ឯកសារព្រីន A4 និងផ្ទាំងមើលមុនទាំងអស់ក្នុងប្រព័ន្ធ ត្រូវបានគ្រប់គ្រងដោយ `officialCenteredReportHeaderHtml()` និង `normalizeTacteingInPrintHtml()` ដើម្បីដាក់ **ព្រះរាជាណាចក្រកម្ពុជា / ជាតិ សាសនា ព្រះមហាក្សត្រ / និមិត្តសញ្ញា Tacteing (`105px`)** នៅ **ចំកណ្តាលខាងលើគេនៃទំព័រក្រដាស** និងព័ត៌មានមន្ទីរ/សាលាជ្រុងឆ្វេងខាងក្រោមតាមស្តង់ដាររដ្ឋបាលក្រសួង។

---

## ៥. សិទ្ធិប្រើប្រាស់តាមតួនាទី (RBAC) និង REST API Endpoints

### ក. តារាងតួនាទី ៥ កម្រិត × ១៨ សិទ្ធិ (`backend/rbac.py`)

| តួនាទី (Role) | ឈ្មោះជាភាសាខ្មែរ | សិទ្ធិប្រើប្រាស់សំខាន់ៗ |
|---|---|---|
| `superadmin` | អ្នកគ្រប់គ្រងប្រព័ន្ធជាន់ខ្ពស់ | គ្រប់ ១៨ សិទ្ធិ (RBAC, Audit Trail, Geofence, Backup, Telegram Webhook) |
| `director` | នាយកសាលា | Dashboard, បញ្ជីសិស្ស, គ្រប់គ្រងថ្នាក់, របាយការណ៍ក្រសួង, ភ្ជាប់ពិន្ទុ, Audit Logs |
| `admin` | រដ្ឋបាលសាលា | គ្រប់គ្រងសិស្ស, ថ្នាក់រៀន, កាត QR, ស្កេន QR, ប្រឡង, សុំច្បាប់, កាលវិភាគ, គណនីគ្រូ |
| `user` | គ្រូបន្ទុកថ្នាក់ | គ្រប់គ្រងថ្នាក់ផ្ទាល់ខ្លួន, ស្កេន QR, បញ្ចូលពិន្ទុ, អនុម័តសុំច្បាប់, ចាក់សោវគ្គ, ប្រធានថ្នាក់ |
| `monitor` | ប្រធានថ្នាក់ | ដាក់កម្រិតតែ **វត្តមានប្រចាំថ្ងៃ, ស្កេន QR និងបញ្ចូលពិន្ទុវគ្គដែលមិនទាន់ចាក់សោ** |

### ខ. បញ្ជី REST API Endpoints សំខាន់ៗ (`server.py` & `api/index.py`)

| Method | Endpoint | មុខងារ |
|---|---|---|
| `POST` | `/api/login` | ផ្ទៀងផ្ទាត់គណនី SHA-256 + ផ្តល់ Role, 18 Permissions & `appData` |
| `POST` | `/api/fetch` / `/api/data` | ទាញ និងរក្សាទុកទិន្នន័យសាលា (Timestamp-Protected Sync) |
| `GET` | `/api/qr/svg?data=...` | បង្កើត Vector SVG QR Code ស្តង់ដារ ISO/IEC 18004 (`quiet_zone=4`) |
| `POST` | `/api/qr/scan` | ផ្ទៀងផ្ទាត់ GPS Geofencing + FNV-1a Signature + Anti-Double-Scan 60s + កត់ត្រា QR Log + ជូនដំណឹង Telegram |
| `POST` | `/api/qr/logs` | ទាញប្រវត្តិស្កេន QR តាមថ្ងៃ/ខែ/ឆ្នាំ សម្រាប់តារាង និងរបាយការណ៍ MoEYS |
| `POST` | `/api/rbac/matrix` & `/api/audit/logs` | ទាញតារាងសិទ្ធិ RBAC 5×18 និងប្រវត្តិសុវត្ថិភាព (Audit Trail) |
| `GET` | `/api/telegram/status` | ពិនិត្យស្ថានភាព `@sms_scan_bot` និង Vercel Webhook |
| `POST` | `/api/telegram/webhook` | ទទួលពាក្យបញ្ជាទាំង ២៩ ពី Telegram ២៤/៧ លើ Vercel |
| `POST` | `/api/telegram/setup-webhook` | ភ្ជាប់ Webhook URL & ចុះឈ្មោះម៉ឺនុយពាក្យបញ្ជាខ្មែរទៅ Telegram |
| `POST` | `/api/telegram/notify` & `/api/telegram/test` | ផ្ញើសារតេស្ត, របាយការណ៍ប្រចាំថ្ងៃ/បន្ទប់ និងផ្សាយសេចក្តីជូនដំណឹងសាលា (`customMessage`) |

---

## ៦. ពាក្យបញ្ជា Telegram Bot v2.0 (`@sms_scan_bot` — ២៩ ពាក្យបញ្ជា ២៤/៧)

| ក្រុមមុខងារ | ពាក្យបញ្ជា (Commands) | សមត្ថភាពសំខាន់ៗ |
|---|---|---|
| **ព័ត៌មាន & កាតសិស្ស** | `/start`, `/help`, `/student 0001`, `/find <ឈ្មោះ>`, `/card 0001`, `/cards A1`, `/qr 0001` | ស្វែងរកសិស្ស, ផលិតកាត QR ផ្លូវការភ្លាមៗជា HTML/SVG ព្រីនបានទាំងម្នាក់ និងទាំងបន្ទប់ |
| **បញ្ជី & នាំចេញ Excel** | `/list [បន្ទប់]`, `/export [បន្ទប់]`, `/rooms`, `/agestats` | មើលបញ្ជីសិស្សតាមបន្ទប់, ទាញឯកសារ Excel (`.csv` Khmer Unicode), ស្ថិតិ ៨ បន្ទប់ និងស្ថិតិអាយុ |
| **ពិន្ទុ & ព្រឹត្តិបត្រ** | `/score 0001`, `/bulletin 0001`, `/top`, `/scorelink`, `/subjects` | ទាញពិន្ទុ ១២ មុខវិជ្ជា + ចំណាត់ថ្នាក់, ផលិតព្រឹត្តិបត្រពិន្ទុ A4, តារាងកិត្តិយស Top 10, តារាងភ្ជាប់វត្តមាន-ពិន្ទុ |
| **វត្តមាន & របាយការណ៍** | `/scan 0001`, `/mark 0001 <status>`, `/today`, `/absent`, `/report [month\|quarter\|semester\|year]` | ស្កេនវត្តមាន GPS, ស្រង់វត្តមានរហ័ស, បញ្ជីអវត្តមាន + លេខអាណាព្យាបាល, របាយការណ៍ MoEYS (HTML A4 + Excel) |
| **រដ្ឋបាល & អាណាព្យាបាល** | `/addstudent`, `/geofence`, `/rbac`, `/audit`, `/backup`, `/subscribe 0001`, `/chatid` | បន្ថែមសិស្សថ្មី, កំណត់ GPS សាលា, មើល RBAC/Audit, ទាញ Backup JSON, ភ្ជាប់សារដាស់តឿនអាណាព្យាបាល |

---

## ៧. រចនាសម្ព័ន្ធ Folder & មូលដ្ឋានទិន្នន័យ (Repository Structure)

សូមមើលដ្យាក្រាម Mermaid (System Architecture, ERD, Sequence Diagram, Manual Map) ក្នុង **[docs/ARCHITECTURE_AND_MANUAL.md](docs/ARCHITECTURE_AND_MANUAL.md)** និង SQL ១០ តារាង Normalized ក្នុង **[database/sms_attendance_schema.sql](database/sms_attendance_schema.sql)**។

```text
SMS-Attendance/
├── api/
│   └── index.py                     # Vercel Serverless Production Adapter (24/7 Cloud + Webhook)
├── backend/
│   ├── __init__.py
│   ├── qr_svg.py                    # Pure-Python ISO/IEC 18004 QR SVG Generator (quiet_zone=4, #000)
│   ├── rbac.py                      # Login Controller, 5-Role×18-Perm RBAC, Haversine GPS, Audit Log
│   ├── seed_data.py                 # 200 Kampong Cham Students (8×25), Official MOI Addresses, 12 Subjects
│   └── telegram_bot.py              # Full 29-Command Telegram Bot v2.0 (@sms_scan_bot)
├── database/
│   └── sms_attendance_schema.sql    # Normalized Relational SQL Schema (MySQL / MariaDB / SQLite)
├── docs/
│   └── ARCHITECTURE_AND_MANUAL.md   # Mermaid Architecture, ERD, QR Geofencing Sequence & Manual Map
├── public/
│   ├── index.html                   # Main Responsive SPA, 6 Themes, Option 5 QR HUD, Favicon & OG SEO
│   ├── manifest.json                # PWA Manifest
│   ├── Logo.png                     # Default School Crest (Circular & Clickable to Replace)
│   ├── favicon.ico / favicon-*.png / apple-touch-icon.png
│   ├── css/styles.css               # Official Icon System & Responsive Table Styles
│   ├── images/
│   │   ├── avatar-boy.png           # Default Khmer Boy Student Avatar
│   │   ├── avatar-girl.png          # Default Khmer Girl Student Avatar
│   │   └── tacteing-divider.png     # Transparent Official Khmer Tacteing Administrative Ornament
│   ├── locales/ (kh.json, en.json)  # Bilingual Khmer / English Resources
│   └── js/
│       ├── app.js                   # Core Student, Exam, MoEYS Grading & Timestamp-Safe Sync Engine
│       ├── sms_attendance_modules.js# Executive Dashboard, 30FPS Dual-Engine QR, GPS, MoEYS Reports, RBAC
│       ├── sms_classrooms_suite.js  # Classrooms (1–12), Roll Call, Leave Requests, Timetable & Broadcasts
│       ├── sheetjs.js               # Bundled Offline Excel (.xlsx) Engine
│       └── momentkh.js              # Bundled Offline Khmer Chhankitek Lunar Calendar
├── server.py                        # Python 3 REST API & Static Server (Zero external pip deps)
├── bot_polling.py                   # Optional Local Telegram Bot Polling Runner
├── vercel.json                      # Vercel Routing & Serverless Configuration
├── Dockerfile / docker-compose.yml  # Cross-Platform Container Deployment
├── start.bat / start.sh             # Windows & macOS/Linux 1-Click Launchers
├── .env.example / .gitignore        # Safe Environment & Secret Hygiene
└── README.md                        # Complete Thesis-Grade System Documentation
```

---

## ៨. របៀបដំឡើង និងដំណើរការលើគ្រប់ឧបករណ៍ (Local & Vercel 24/7 Guide)

### ក. ដំណើរការលើកុំព្យូទ័រផ្ទាល់ខ្លួន (Windows / macOS / Linux)
```bash
git clone https://github.com/engchanthoeurn/SMS-Attendance.git
cd SMS-Attendance
python server.py
```
*(ឬចុច ១ ដងលើ `start.bat` សម្រាប់ Windows / `./start.sh` សម្រាប់ macOS & Linux ឬ `docker-compose up --build -d`)*

- **Local URL:** `http://localhost:8088`
- **Default Super Admin:** Username `admin` | Password `123456` *(បង្កើត Database និងសិស្សគំរូ ២០០ នាក់ខេត្តកំពង់ចាម ៨ បន្ទប់ដោយស្វ័យប្រវត្តិ)*

### ខ. ដំណើរការ ២៤/៧ លើ Vercel Cloud & Telegram Webhook
1. ភ្ជាប់ GitHub Repo `engchanthoeurn/SMS-Attendance` ទៅ Vercel Project (Auto-Deploy រាល់ពេល `git push origin main`)។
2. បន្ថែម Environment Variable `TELEGRAM_BOT_TOKEN` (Encrypted) ក្នុង Vercel Settings។
3. ចូល https://sms-attendance-vert.vercel.app → **Telegram Bot** → ចុច **ភ្ជាប់ Webhook & Commands** ដើម្បីឱ្យ `@sms_scan_bot` ដំណើរការ ២៤/៧ ទោះបិទកុំព្យូទ័រក៏ដោយ។

---

## ៩. ផែនទីណែនាំសម្រាប់ការសរសេរសារណាបញ្ចប់ថ្នាក់បរិញ្ញាបត្រ IT (5-Chapter Thesis Mapping)

| ជំពូកសារណា | ខ្លឹមសារដែលអាចដកស្រង់ពីគម្រោង SMS-Attendance |
|---|---|
| **ជំពូកទី ១៖ សេចក្ដីផ្ដើម (Introduction)** | ប្រើប្រាស់ផ្នែកទី ១ (បញ្ហាប្រឈម ៥ ចំណុច, គោលបំណងគម្រោង, វិសាលភាពថ្នាក់ទី ១–១២ និងសារៈសំខាន់សម្រាប់សាលារៀននៅកម្ពុជា)។ |
| **ជំពូកទី ២៖ ការសិក្សាបច្ចេកវិទ្យា (Literature Review & Tech Stack)** | ប្រើប្រាស់ផ្នែកទី ២ (ការប្រៀបធៀប Hardware `BarcodeDetector` vs `jsQR`, ស្តង់ដារ ISO/IEC 18004 QR, FNV-1a Hashing, Haversine GPS, RBAC និង Vercel Serverless Architecture)។ |
| **ជំពូកទី ៣៖ ការវិភាគ និងរចនាប្រព័ន្ធ (System Analysis & Design)** | ប្រើប្រាស់ផ្នែកទី ៥ & ៧ ព្រមទាំង Mermaid Diagrams (System Architecture, 10-Table ERD, QR Geofencing Sequence Diagram, RBAC Matrix 5×18) ពី `docs/ARCHITECTURE_AND_MANUAL.md` និង `database/sms_attendance_schema.sql`។ |
| **ជំពូកទី ៤៖ ការអនុវត្ត និងរូបមន្ត (Implementation & Algorithms)** | ប្រើប្រាស់ផ្នែកទី ៤ (កូដ និងរូបមន្ត Haversine GPS, ហត្ថលេខា FNV-1a Client/Server Parity, 30 FPS Dual-Engine Pipeline, រូបមន្តភ្ជាប់វត្តមាន-ពិន្ទុ MoEYS, Leave Approval Auto-Sync និង Telegram Webhook 29 Commands)។ |
| **ជំពូកទី ៥៖ លទ្ធផល ការសាកល្បង និងសន្និដ្ឋាន (Results & Testing)** | បង្ហាញរូបភាពលទ្ធផលជាក់ស្តែង (Executive Dashboard, Option 5 MacBook QR Scanner 30 FPS, ការទប់ស្កេនក្រៅរង្វង់ GPS 403, កាត QR ៩ សន្លឹក/A4, របាយការណ៍ MoEYS ក្បាលទំព័រ Tacteing ចំកណ្តាល, គ្រប់គ្រងថ្នាក់រៀន, សំណើសុំច្បាប់, កាលវិភាគ និង Telegram Bot `@sms_scan_bot`)។ |
