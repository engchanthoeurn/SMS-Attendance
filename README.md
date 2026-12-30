# SMS-Attendance — ប្រព័ន្ធគ្រប់គ្រងវត្តមានឆ្លាតវៃតាមកាត QR និងពិន្ទុសិស្ស (ស្តង់ដារក្រសួងអប់រំ យុវជន និងកីឡា)

**SMS-Attendance** (*Student Management System & Smart QR Attendance*) គឺជាប្រព័ន្ធកម្មវិធីវេបសាយ (Web Application / PWA) កម្រិតស្តង់ដារអន្តរជាតិ និងអនុលោមតាមគោលការណ៍របស់ **ក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS — Cambodia)** ដែលត្រូវបានរចនាឡើងសម្រាប់ការគ្រប់គ្រងថ្នាក់រៀន និងសាលារៀនមធ្យមសិក្សា (ថ្នាក់ទី ៧ ដល់ ទី ១២)។

ឯកសារនេះត្រូវបានរៀបចំយ៉ាងក្បោះក្បាយទាំងផ្នែកបច្ចេកទេស ស្ថាបត្យកម្ម រូបមន្តគណិតវិទ្យា មូលដ្ឋានទិន្នន័យ សុវត្ថិភាព RBAC និងសៀវភៅណែនាំអ្នកប្រើប្រាស់ ដើម្បីងាយស្រួលប្រើប្រាស់ផ្ទាល់ និងយកទៅសរសេរ **សារណាបញ្ចប់ថ្នាក់បរិញ្ញាបត្រជំនាញព័ត៌មានវិទ្យា (IT Bachelor's Thesis)**។

---

## ១. សង្ខេបគម្រោង និងបញ្ហាប្រឈម (Abstract & Problem Statement)

### បញ្ហាប្រឈមនៃការគ្រប់គ្រងបែបប្រពៃណី (Manual Process)
1. **ការស្រង់វត្តមានដោយដៃយឺត និងងាយភ្លាត់ស្នៀត៖** គ្រូបន្ទុកថ្នាក់ចំណាយពេលច្រើនក្នុងការហៅឈ្មោះសិស្ស និងបូកសរុបវត្តមានប្រចាំខែ ត្រីមាស ឆមាស និងប្រចាំឆ្នាំ។
2. **ការលួចស្កេនវត្តមានពីចម្ងាយ (Remote/Home Attendance Fraud)៖** ប្រព័ន្ធស្កេនធម្មតាគ្មានការផ្ទៀងផ្ទាត់ទីតាំង GPS អាចឱ្យមានការលួចស្កេនពីផ្ទះ ឬក្រៅបរិវេណសាលា។
3. **ការបាត់បង់ការតភ្ជាប់រវាងវត្តមាន និងពិន្ទុប្រឡង៖** អវត្តមានគ្មានច្បាប់ ចូលយឺត ឬចេញមុនម៉ោង មិនត្រូវបានគណនាបូក/ដកស្វ័យប្រវត្តិជាមួយពិន្ទុប្រឡងតាមគោលការណ៍វិន័យសាលាឡើយ។
4. **ភាពស្មុគស្មាញក្នុងការគណនាមេគុណក្រសួងអប់រំ (MoEYS Coefficients)៖** ថ្នាក់ទី ៧–១២ (វិទ្យាសាស្ត្រ និងសង្គម) មានមេគុណខុសគ្នា ដែលធ្វើឱ្យការគណនាមធ្យមភាគ និទ្ទេស និងចំណាត់ថ្នាក់ដោយដៃងាយមានកំហុស។

### ដំណោះស្រាយរបស់ SMS-Attendance
- **Smart QR Card + GPS Geofencing (Haversine Algorithm):** ព្រីនកាតសិស្សដែលមានកូដ QR មានហត្ថលេខាសុវត្ថិភាព (`SMS-ATT|v1|ID|SIG`) រួចស្កេនចូល/ចេញដោយផ្ទៀងផ្ទាត់ទីតាំង GPS ក្នុងរង្វង់បរិវេណសាលា (ឧ. ១៥០ ម៉ែត្រ) — **ទប់ស្កាត់ ១០០% មិនឱ្យស្កេនពីផ្ទះបានឡើយ**។
- **Smart Schedule Classification:** បែងចែកស្វ័យប្រវត្តិនូវ **មកទាន់ម៉ោង (Present)**, **ចូលក្រោយម៉ោង (Late)**, **ចេញពីរៀនត្រឹមត្រូវ (Check-Out)**, និង **ចេញមុនម៉ោងកំណត់ (Early Leave)** ព្រមទាំងបង្ហាញប្រវត្តិរូបសិស្សពេញលេញភ្លាមៗពេលស្កេន។
- **Attendance-to-Score Linkage Engine:** ភ្ជាប់តារាងវត្តមានដោយផ្ទាល់ជាមួយតារាងពិន្ទុប្រឡង ដើម្បីគណនា **ពិន្ទុលើកទឹកចិត្តវត្តមានពេញ (+)** និង **ការកាត់ពិន្ទុអវត្តមាន/យឺត/ចេញមុន (−)** ស្វ័យប្រវត្តិតាមស្តង់ដារក្រសួង។
- **MoEYS Official Reporting Suite:** ផលិតរបាយការណ៍ផ្លូវការ A4 (Print/PDF) និង Excel (`.xlsx`) សម្រាប់ **ប្រចាំខែ ប្រចាំត្រីមាស ប្រចាំឆមាស និងប្រចាំឆ្នាំ**។
- **Enterprise RBAC & Audit Trail:** គ្រប់គ្រងសិទ្ធិតាមតួនាទី ៥ កម្រិត (១៨ Permissions) និងកត់ត្រាប្រវត្តិសុវត្ថិភាពរាល់ការចូលប្រើ និងការស្កេន។

---

## ២. បញ្ជីម៉ូឌុល និងមុខងារទាំងអស់ (Complete Manual & Feature Inventory)

ប្រព័ន្ធ **SMS-Attendance** រួមមាន **៨ ក្រុមម៉ូឌុលធំៗ (៨ Manuals)** ដែលផ្ទុក **៣២ មុខងារលម្អិត (Sub-Modules / Features)**៖

| ល.រ | ក្រុមម៉ូឌុល (Manual) | ចំនួនមុខងារ | មុខងារលម្អិតខាងក្នុង (Features) |
|---|---|---|---|
| **១** | **ផ្ទាំងគ្រប់គ្រងទូទៅ (Dashboard)** | ១ | ស្ថិតិសិស្សសរុប, សិស្សស្រី, អវត្តមានថ្ងៃនេះ, សុំច្បាប់ថ្ងៃនេះ, ការណែនាំរហ័ស, ស្ថានភាពប្រឡងឆមាសទី១/២, តាមដានសិស្សបោះបង់ និងសិស្សអវត្តមានលើស ៣ ដង |
| **២** | **គ្រប់គ្រងព័ត៌មានសិស្ស (Student Management)** | ៥ | ① បញ្ជីសិស្ស (បន្ថែម/កែ/លុប, ថតរូបតាមកាមេរ៉ា & Crop, ស្វែងរក/ត្រង) ② សិស្សបោះបង់ការសិក្សា (Drop/Restore) ③ ព្រីនបញ្ជីសិស្សផ្លូវការ A4 ④ ស្ថិតិសិស្សតាមអាយុ (ក្រាបផ្លិត & ដ្យាក្រាមភាគរយ) ⑤ **ព្រីនកាតសិស្ស QR Code (៩ កាត/A4)** |
| **៣** | **គ្រប់គ្រងវត្តមានឆ្លាតវៃ (Smart QR Attendance)** *(ចំណុចស្នូល #១)* | ៦ | ① **ស្កេនវត្តមានតាមកាត QR (Camera + USB + Manual + GPS Geofencing Lock + Check-In/Late/Check-Out/Early Leave + បង្ហាញប្រវត្តិរូបសិស្សពេញលេញ)** ② កត់ត្រាវត្តមានប្រចាំថ្ងៃ (ព្រឹក/រសៀល) ③ សរុបវត្តមានប្រចាំខែ ④ **របាយការណ៍វត្តមានស្តង់ដារក្រសួង (ប្រចាំខែ · ប្រចាំត្រីមាស ១–៤ · ប្រចាំឆមាស · ប្រចាំឆ្នាំ + A4 Print & Excel)** ⑤ អវត្តមានប្រចាំឆមាស ⑥ អវត្តមានប្រចាំឆ្នាំ |
| **៤** | **គ្រប់គ្រងការប្រឡង និងពិន្ទុ (Exam & Grading)** *(ចំណុចស្នូល #២)* | ១០ | ① គ្រប់គ្រងមុខវិជ្ជា & តារាងមេគុណក្រសួង (ថ្នាក់ទី ៧–១២ វិទ្យាសាស្ត្រ/សង្គម) ② ប្រឡងប្រចាំខែ (នាំចូល/ទាញយក Excel, តម្រៀប Rank, ព្រីនចំណាត់ថ្នាក់/បញ្ជីពិន្ទុ/តារាងកិត្តិយស) ③ មធ្យម.ពិន្ទុខែប្រចាំឆមាសទី១ ④ ពិន្ទុប្រឡងឆមាសទី១ ⑤ មធ្យម.ពិន្ទុប្រចាំឆមាសទី១ ⑥ មធ្យម.ពិន្ទុខែប្រចាំឆមាសទី២ ⑦ ពិន្ទុប្រឡងឆមាសទី២ ⑧ មធ្យម.ពិន្ទុប្រចាំឆមាសទី២ ⑨ ដំណាច់ឆ្នាំ ⑩ **តារាងភ្ជាប់វត្តមាន និងពិន្ទុសិស្ស (MoEYS Bonus/Deduction Policy + Adjusted Avg & Final Rank)** |
| **៥** | **លទ្ធផលការសិក្សា (Academic Results)** | ៣ | ① លទ្ធផលសិក្សាប្រចាំខែ (សរុបជាប់/ធ្លាក់, មធ្យមភាគថ្នាក់, និទ្ទេស A–F) ② តារាងពិន្ទុតាមមុខវិជ្ជា (Subject Tally) ③ ព្រឹត្តិបត្រពិន្ទុប្រចាំឆ្នាំផ្លូវការ (Annual Bulletin A4) |
| **៦** | **គ្រប់គ្រងទិន្នន័យ (Data Management)** | ៣ | ① នាំចេញទិន្នន័យ (JSON / Excel) ② នាំចូលទិន្នន័យ (Import) ③ បម្រុងទុក និងស្តារទិន្នន័យ (Backup & Restore) |
| **៧** | **គណនី សិទ្ធិប្រើប្រាស់ និងសុវត្ថិភាព (RBAC & Audit)** | ៣ | ① គ្រប់គ្រងគណនីអ្នកប្រើប្រាស់ (Create/Edit/Reset Password/Delete) ② **តារាងសិទ្ធិប្រើប្រាស់តាមតួនាទី (5 Roles × 18 Permissions) & Security Audit Trail** ③ គ្រប់គ្រងគណនីប្រធានថ្នាក់ (Class Monitor + Period Lock) |
| **៨** | **ការកំណត់ប្រព័ន្ធ (System Settings)** | ១ | ប្ដូរឈ្មោះសាលា, ឈ្មោះប្រព័ន្ធ, ចុចប្ដូរ Logo សាលាផ្ទាល់ (រង្វង់មូល), ព័ត៌មាននាយកសាលា/មន្ទីរ/ខេត្ត, កំណត់ខែឆមាស, ជ្រើសរើស ៦ Theme សាលារៀន និង **Custom Color Picker ៥ ពណ៌តាមចិត្ត** |
| **៩** | **ប្រព័ន្ធ Telegram Bot (`@sms_scan_bot`)** | ១ | ជូនដំណឹងអាណាព្យាបាលស្វ័យប្រវត្តិពេលស្កេន QR (មក/យឺត/ចេញមុន/លួចស្កេនក្រៅ GPS), ពាក្យបញ្ជា `/start`, `/student`, `/score`, `/scan` (GPS Geofencing), `/today`, `/rooms`, `/report`, `/subscribe`, `/chatid` (គាំទ្រទាំង Vercel Webhook & Local Polling) |

---

## ៣. ការពន្យល់ស៊ីជម្រៅលើមុខងារស្នូលទាំង ២ (Deep Technical Focus for Thesis)

### ក. មុខងារវត្តមានឆ្លាតវៃ QR Card + GPS Geofencing (Core Pillar #1)

1. **កាតសិស្ស QR មានហត្ថលេខាការពារការក្លែងបន្លំ (Signed QR Token):**
   - កាតសិស្សនីមួយៗក្នុងម៉ូឌុល **ព្រីនកាត QR សិស្ស** (៩ កាត/សន្លឹក A4) បង្កប់កូដ QR ទម្រង់៖
     ```text
     SMS-ATT|v1|<StudentID>|<8-Char-Checksum>
     ```
   - ពេលស្កេនដោយកាមេរ៉ា (`html5-qrcode`) ឬឧបករណ៍ USB QR Scanner ប្រព័ន្ធបង្ហាញ **ព័ត៌មានសិស្សពេញលេញ** (រូបថត, អត្តលេខ, ឈ្មោះខ្មែរ-ឡាតាំង, ភេទ, ថ្ងៃកំណើត, ថ្នាក់, ទូរស័ព្ទអាណាព្យាបាល, អាសយដ្ឋាន, ម៉ោងស្កេន, ចម្ងាយ GPS, ស្ថិតិវត្តមានខែនេះ និងពិន្ទុវត្តមាន ±)។

2. **ប្រព័ន្ធការពារការលួចស្កេនពីផ្ទះដោយរូបមន្ត Haversine GPS Geofencing:**
   - ប្រព័ន្ធផ្ទៀងផ្ទាត់ទីតាំង GPS ទាំងនៅ **Client (Browser)** និង **Server (`POST /api/qr/scan` ក្នុង `backend/rbac.py`)** ដោយគណនាចម្ងាយរង្វង់មូលលើផែនដី (Great-Circle Distance) រវាងទីតាំងឧបករណ៍ស្កេន $(\phi_1, \lambda_1)$ និងទីតាំងបរិវេណសាលា $(\phi_2, \lambda_2)$ តាមរូបមន្ត **Haversine**៖
     $$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)$$
     $$d = 2R \cdot \text{atan2}\left(\sqrt{a}, \sqrt{1-a}\right), \quad R = 6,371,000\text{ m}$$
   - **លក្ខខណ្ឌអនុញ្ញាត៖** បើ $d \le r_{\text{campus}}$ (ឧ. $150\text{ m}$) → **អនុញ្ញាតស្កេន** និងរក្សាទុកភស្តុតាង `geofence_verified = 1`។ បើ $d > r_{\text{campus}}$ → **បដិសេធភ្លាមៗ (HTTP 403)** និងកត់ត្រា `GEOFENCE_BLOCKED` ចូលក្នុង `audit_logs`។

3. **ការបែងចែកស្ថានភាពចូល/ចេញដោយស្វ័យប្រវត្តិ (Automated Session Classification):**
   - **វគ្គព្រឹក:** `07:00 – 11:00` | **វគ្គរសៀល:** `13:00 – 17:00` (អាចកែម៉ោងបានតាមសាលា)
   - **Check-In:** ស្កេនមុន ឬត្រឹម `Start + Grace (15 នាទី)` → **`មកទាន់ម៉ោង (present)`** | ស្កេនក្រោយ `Start + Grace` → **`ចូលក្រោយម៉ោង (late)`**។
   - **Check-Out:** ស្កេនមុន `End − EarlyThreshold (15 នាទី)` → **`ចេញមុនម៉ោងកំណត់ (early_leave)`** | ស្កេនក្រោយ `End − EarlyThreshold` → **`ចេញពីរៀនត្រឹមត្រូវ (checkout)`**។

4. **របាយការណ៍ស្តង់ដារក្រសួងអប់រំ (MoEYS Standard Attendance Reports):**
   - គាំទ្រពេញលេញទាំង **ប្រចាំខែ (Monthly)**, **ប្រចាំត្រីមាស (Quarterly — Q1/Q2/Q3/Q4)**, **ប្រចាំឆមាស (Semester 1/2)**, និង **ប្រចាំឆ្នាំ (Annual)** មានក្បាលទំព័រផ្លូវការ `ព្រះរាជាណាចក្រកម្ពុជា / ជាតិ សាសនា ព្រះមហាក្សត្រ` កន្លែងចុះហត្ថលេខាគ្រូបន្ទុកថ្នាក់ និងនាយកសាលា ព្រមទាំងអាច Print PDF (A4 Landscape) និងនាំចេញជា Excel (`.xlsx`)។

---

### ខ. ការភ្ជាប់តារាងវត្តមានជាមួយពិន្ទុប្រឡង (Core Pillar #2 — MoEYS Score Linkage)

ម៉ូឌុល **`ភ្ជាប់វត្តមាន-ពិន្ទុ (MoEYS)`** (`exam-attendance-link`) តភ្ជាប់ទិន្នន័យរវាងតារាង **វត្តមាន (`attendance` + `attendance_qr_logs`)** និងតារាង **ពិន្ទុប្រឡង (`exams` / `exam_scores`)** តាមរូបមន្តស្តង់ដារដែលអាចកំណត់ប៉ារ៉ាម៉ែត្របាន៖

1. **ពិន្ទុប្រឡងដើម (Raw Exam Total):**
   $$T_{\text{raw}} = \sum_{i=1}^{n} s_i$$
2. **ការគណនាពិន្ទុវត្តមាន (Attendance Adjustment — $\Delta_{\text{att}}$):**
   - បើសិស្សមានវត្តមានពេញ ១០០% ($A = P = L = E = 0$)៖
     $$\Delta_{\text{att}} = +B_{\text{full}} \quad (\text{លំនាំដើម } +1.00)$$
   - បើសិស្សមានអវត្តមាន ឬយឺត/ចេញមុន៖
     $$\Delta_{\text{att}} = -\left(A \cdot d_A + P \cdot d_P + L \cdot d_L + E \cdot d_E\right)$$
     *(លំនាំដើម៖ $d_A = 1.00$, $d_P = 0.25$, $d_L = 0.25$, $d_E = 0.25$ — អាចកែតាមបទបញ្ជាផ្ទៃក្នុងសាលា)*
3. **ពិន្ទុសរុបចុងក្រោយ និងមធ្យមភាគថ្មី (Final Score & Average):**
   $$T_{\text{final}} = \max\left(0,\; T_{\text{raw}} + \Delta_{\text{att}}\right), \qquad \text{Avg}_{\text{final}} = \frac{T_{\text{final}}}{\sum c_i}$$
4. **ការកំណត់និទ្ទេសក្រសួងអប់រំ (MoEYS Grading Scale /50):**
   - `A (ល្អប្រសើរ)` ≥ 45.00 | `B (ល្អណាស់)` ≥ 40.00 | `C (ល្អ)` ≥ 35.00 | `D (ល្អបង្គួរ)` ≥ 30.00 | `E (មធ្យម)` ≥ 25.00 | `F (ខ្សោយ)` < 25.00

---

## ៤. ការកំណត់សិទ្ធិអ្នកប្រើប្រាស់ (RBAC Roles & Login Controller)

គ្រប់ API Endpoint នៅក្នុង `server.py` និង `backend/rbac.py` ត្រូវបានការពារដោយ **RBAC Permission Middleware** ជាមួយតួនាទី ៥ កម្រិត និងសិទ្ធិ ១៨ ចំណុច៖

| តួនាទី (Role Code) | ឈ្មោះជាភាសាខ្មែរ | សិទ្ធិសំខាន់ៗ (Permissions) |
|---|---|---|
| `superadmin` | អ្នកគ្រប់គ្រងប្រព័ន្ធជាន់ខ្ពស់ | គ្រប់ ១៨ សិទ្ធិទាំងអស់ (រួមទាំង RBAC, Audit Trail, Geofence & Backup) |
| `director` | នាយកសាលា | មើល Dashboard, បញ្ជីសិស្ស, របាយការណ៍ក្រសួង, តារាងពិន្ទុ-វត្តមាន, Audit Logs |
| `admin` | រដ្ឋបាលសាលា | គ្រប់គ្រងសិស្ស, កាត QR, ស្កេន QR, ប្រឡង, របាយការណ៍, គណនីគ្រូ និងការកំណត់ |
| `user` | គ្រូបន្ទុកថ្នាក់ | គ្រប់គ្រងថ្នាក់ផ្ទាល់ខ្លួន, ស្កេន QR, បញ្ចូលពិន្ទុ, ចាក់សោវគ្គ, គ្រប់គ្រងប្រធានថ្នាក់ |
| `monitor` | ប្រធានថ្នាក់ | ដាក់កម្រិតតែ **វត្តមានប្រចាំថ្ងៃ, ស្កេន QR និងបញ្ចូលពិន្ទុវគ្គដែលគ្រូមិនទាន់ចាក់សោ** |

---

## ៥. រចនាសម្ព័ន្ធ Folder & មូលដ្ឋានទិន្នន័យ (Repository & Database Structure)

សូមមើលដ្យាក្រាម Mermaid ពេញលេញ (System Architecture, Folder Tree, ERD, QR Geofencing Sequence Diagram, Score Linkage Flow, Manual Map) នៅក្នុង៖
👉 **[docs/ARCHITECTURE_AND_MANUAL.md](docs/ARCHITECTURE_AND_MANUAL.md)**

និងកូដ SQL មូលដ្ឋានទិន្នន័យពេញលេញ (១០ តារាង Normalized + Foreign Keys + Indexes + Seed Data) នៅក្នុង៖
👉 **[database/sms_attendance_schema.sql](database/sms_attendance_schema.sql)**

```text
SMS-Attendance/
├── server.py                        # Python 3 REST API & Static Web Server (Zero external pip deps)
├── backend/
│   ├── __init__.py
│   ├── rbac.py                      # Login Controller, 5-Role RBAC Matrix, Haversine GPS, QR Token, Audit
│   └── qr_svg.py                    # Pure-Python Offline ISO/IEC 18004 QR SVG Generator (/api/qr/svg)
├── database/
│   └── sms_attendance_schema.sql    # Full Normalized Relational Schema (MySQL / MariaDB / SQLite)
├── public/
│   ├── index.html                   # Main Responsive UI, Sidebar, 6 School Themes + Custom Color Picker
│   ├── manifest.json                # PWA Manifest for SMS-Attendance
│   ├── Logo.png                     # Default School Crest (Replaceable with 1 click!)
│   ├── css/styles.css               # Official School Icon System & Responsive Styles
│   └── js/
│       ├── app.js                   # Core Classroom, Students, MoEYS Grading, Print & Settings Engine
│       ├── sms_attendance_modules.js# Smart QR Scanner, GPS Geofencing, MoEYS Reports, Score Link & RBAC UI
│       ├── sheetjs.js               # Bundled Excel (.xlsx) Import/Export Library
│       └── momentkh.js              # Bundled Khmer Lunar Calendar Library
├── docs/
│   └── ARCHITECTURE_AND_MANUAL.md   # Full Mermaid Architecture, ERD, Sequence & Manual Diagrams
├── storage/                         # Auto-created runtime folder (database.sqlite, uploads/, logs/)
├── start.bat                        # Windows 1-Click Launcher
├── start.sh                         # macOS / Linux 1-Click Launcher
├── Dockerfile                       # Portable Docker Image
├── docker-compose.yml               # Docker Compose Production Setup
├── requirements.txt                 # Python 3.8+ Standard Library Only
├── .env.example                     # Configuration Template
├── .gitignore                       # Clean GitHub Portability Rules
└── README.md                        # Thesis-Grade Full System Documentation
```

---

## ៦. របៀបទាញយកពី GitHub និងដំណើរការលើកុំព្យូទ័រដទៃ (Cross-Device Setup Guide)

ប្រព័ន្ធ **SMS-Attendance** ត្រូវបានរចនាឡើងឱ្យ **មិនពឹងផ្អែកលើ Library ខាងក្រៅដ៏ស្មុគស្មាញ** (ប្រើតែ Python 3.8+ Standard Library + SQLite ស្វ័យប្រវត្តិ) ដូច្នេះពេល `git clone` ទៅដំណើរការលើកុំព្យូទ័រដទៃ (Windows, macOS, ឬ Linux) នឹង **ដំណើរការភ្លាមៗគ្មាន Error និងមិនខូចទ្រង់ទ្រាយឡើយ**៖

### វិធីទី ១ — Windows (ចុច ១ ដងដំណើរការភ្លាម)
```bash
git clone <YOUR_GITHUB_REPO_URL> SMS-Attendance
cd SMS-Attendance
start.bat
```
*(ឬដំណើរការតាម Terminal: `python server.py`)*

### វិធីទី ២ — macOS / Linux
```bash
git clone <YOUR_GITHUB_REPO_URL> SMS-Attendance
cd SMS-Attendance
chmod +x start.sh
./start.sh
```

### វិធីទី ៣ — Docker (Cross-Platform Production)
```bash
docker-compose up --build -d
```

### ចូលប្រើប្រាស់ប្រព័ន្ធ (Default Login on Fresh Clone)
- **URL:** `http://localhost:8088`
- **Super Admin Username:** `admin`
- **Default Password:** `123456` *(Database និងគណនី Super Admin ត្រូវបានបង្កើតស្វ័យប្រវត្តិនៅពេលដំណើរការលើកដំបូង!)*

---

## ៧. ជំនួយសម្រាប់ការសរសេរសារណាបញ្ចប់ថ្នាក់បរិញ្ញាបត្រ (Thesis Chapter Mapping)

- **ជំពូកទី ១ (សេចក្ដីផ្ដើម):** ប្រើប្រាស់ផ្នែកទី ១ (Problem Statement, Objectives & Scope)។
- **ជំពូកទី ២ (ការវិភាគ និងរចនាប្រព័ន្ធ):** ប្រើប្រាស់ដ្យាក្រាម System Architecture, ERD, Sequence Diagram (QR + GPS Geofencing), និង RBAC Matrix ពី `docs/ARCHITECTURE_AND_MANUAL.md`។
- **ជំពូកទី ៣ (បច្ចេកវិទ្យា និងរូបមន្តអនុវត្ត):** ប្រើប្រាស់រូបមន្ត Haversine GPS Geofencing, រូបមន្តភ្ជាប់វត្តមាន-ពិន្ទុ MoEYS, និង Schema SQL ពី `database/sms_attendance_schema.sql`។
- **ជំពូកទី ៤ (លទ្ធផល និងការសាកល្បង):** បង្ហាញរូបភាពពីម៉ូឌុលទាំង ៨ (QR Scan, Blocked Out-of-Range GPS Audit, Printable QR Student Cards, MoEYS Quarterly/Annual Reports, Attendance-Score Linked Table, RBAC Matrix)។
