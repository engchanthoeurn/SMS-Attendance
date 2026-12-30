"""
SMS-Attendance — Default First-Run Seed Data Generator (200 Kampong Cham Students)
Generates 200 realistic Cambodian students distributed evenly across 8 grades/rooms
(25 students per room), with Kampong Cham province schools, addresses, parents,
standard MoEYS 12 subjects, sample exam scores, attendance logs, and GPS geofence.
"""

import datetime
import json


KAMPONG_CHAM_ROOMS = [
    {"grade": "ថ្នាក់ទី ៧", "className": "៧ក", "room": "បន្ទប់ A1", "birthYear": 2013},
    {"grade": "ថ្នាក់ទី ៨", "className": "៨ក", "room": "បន្ទប់ A2", "birthYear": 2012},
    {"grade": "ថ្នាក់ទី ៩", "className": "៩ក", "room": "បន្ទប់ A3", "birthYear": 2011},
    {"grade": "ថ្នាក់ទី ១០", "className": "១០ក", "room": "បន្ទប់ B1", "birthYear": 2010},
    {"grade": "ថ្នាក់ទី ១០", "className": "១០ខ", "room": "បន្ទប់ B2", "birthYear": 2010},
    {"grade": "ថ្នាក់ទី ១១", "className": "១១ក", "room": "បន្ទប់ C1", "birthYear": 2009},
    {"grade": "ថ្នាក់ទី ១២", "className": "១២ក", "room": "បន្ទប់ D1", "birthYear": 2008},
    {"grade": "ថ្នាក់ទី ១២", "className": "១២ខ", "room": "បន្ទប់ D2", "birthYear": 2008},
]

KAMPONG_CHAM_SCHOOLS = [
    "អនុវិទ្យាល័យកំពង់ចាម",
    "អនុវិទ្យាល័យស្គន់",
    "អនុវិទ្យាល័យបាធាយ",
    "អនុវិទ្យាល័យព្រៃឈរ",
    "អនុវិទ្យាល័យកងមាស",
    "អនុវិទ្យាល័យជើងព្រៃ",
    "អនុវិទ្យាល័យចំការលើ",
    "អនុវិទ្យាល័យស្រីសន្ធរ",
    "វិទ្យាល័យព្រះសីហនុ កំពង់ចាម",
    "វិទ្យាល័យហ៊ុនសែនកំពង់សៀម",
]

# អាសយដ្ឋានផ្លូវការតាមរចនាសម្ព័ន្ធរដ្ឋបាល ក្រសួងមហាផ្ទៃ (ភូមិ · ឃុំ/សង្កាត់ · ស្រុក/ក្រុង · ខេត្តកំពង់ចាម)
KAMPONG_CHAM_ADDRESSES = [
    "ភូមិទី៧ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិទី១០ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិបឹងកុកទី១ សង្កាត់បឹងកុក ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិឡឥដ្ឋ សង្កាត់បឹងកុក ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិវាលវង់ សង្កាត់វាលវង់ ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិទី៣ សង្កាត់វាលវង់ ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិរកាលើ សង្កាត់សំបួរមាស ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិបឹងស្នាយ សង្កាត់សំបួរមាស ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម",
    "ភូមិស្គន់ ឃុំសូទិប ស្រុកជើងព្រៃ ខេត្តកំពង់ចាម",
    "ភូមិថ្មី ឃុំសូទិប ស្រុកជើងព្រៃ ខេត្តកំពង់ចាម",
    "ភូមិព្រីងជ្រុំ ឃុំព្រីងជ្រុំ ស្រុកជើងព្រៃ ខេត្តកំពង់ចាម",
    "ភូមិអំពិលលើ ឃុំអំពិល ស្រុកកំពង់សៀម ខេត្តកំពង់ចាម",
    "ភូមិរអាងលើ ឃុំរអាង ស្រុកកំពង់សៀម ខេត្តកំពង់ចាម",
    "ភូមិហាន់ជ័យ ឃុំហាន់ជ័យ ស្រុកកំពង់សៀម ខេត្តកំពង់ចាម",
    "ភូមិសេកយំ ឃុំព្រៃឈរ ស្រុកព្រៃឈរ ខេត្តកំពង់ចាម",
    "ភូមិស្វាយពក ឃុំបាធាយ ស្រុកបាធាយ ខេត្តកំពង់ចាម",
    "ភូមិច្បារអំពៅ ឃុំច្បារអំពៅ ស្រុកបាធាយ ខេត្តកំពង់ចាម",
    "ភូមិផ្អាវ ឃុំផ្អាវ ស្រុកបាធាយ ខេត្តកំពង់ចាម",
    "ភូមិអង្គរបានទី១ ឃុំអង្គរបាន ស្រុកកងមាស ខេត្តកំពង់ចាម",
    "ភូមិកងតាណឹងទី១ ឃុំកងតាណឹង ស្រុកកងមាស ខេត្តកំពង់ចាម",
    "ភូមិបុសខ្នុរ ឃុំបុសខ្នុរ ស្រុកចំការលើ ខេត្តកំពង់ចាម",
    "ភូមិសារាយ ឃុំបុសខ្នុរ ស្រុកចំការលើ ខេត្តកំពង់ចាម",
    "ភូមិស្យាបឹងវែង ឃុំបារាយណ៍ ស្រុកស្រីសន្ធរ ខេត្តកំពង់ចាម",
    "ភូមិជីបាល ឃុំជីបាល ស្រុកស្រីសន្ធរ ខេត្តកំពង់ចាម",
]

SURNAMES = [
    ("សុខ", "Sok"), ("ចាន់", "Chan"), ("លី", "Ly"), ("កែវ", "Keo"),
    ("វ៉ាន់", "Vann"), ("ហេង", "Heng"), ("ស៊ុន", "Sun"), ("ផាន់", "Phan"),
    ("គឹម", "Kim"), ("ញ៉ែម", "Nhem"), ("សែម", "Sem"), ("ឈួន", "Chhuon"),
    ("មាស", "Meas"), ("អ៊ុំ", "Oum"), ("ប៉ុល", "Pol"), ("ជ័យ", "Chey"),
    ("ទូច", "Touch"), ("ពេជ្រ", "Pich"), ("រស់", "Ros"), ("ឡុង", "Long"),
]

MALE_NAMES = [
    ("ដារ៉ា", "Dara"), ("ម៉េងហួរ", "Menghour"), ("រតនា", "Ratana"), ("វិបុល", "Vibol"),
    ("សំណាង", "Samnang"), ("ប៊ុនធឿន", "Bunthoeun"), ("ពិសិដ្ឋ", "Piseth"), ("សុវណ្ណ", "Sovann"),
    ("បញ្ញា", "Panha"), ("រិទ្ធី", "Rithy"), ("ចាន់ធឿន", "Chanthoeun"), ("វីរៈ", "Vireak"),
    ("សុខុម", "Sokhom"), ("ណារ៉ុង", "Narong"), ("ភារម្យ", "Phearom"),
]

FEMALE_NAMES = [
    ("សុខា", "Sokha"), ("ស្រីនិច្ច", "Sreynich"), ("ម៉ាលី", "Maly"), ("ចន្ទ្រា", "Chantra"),
    ("សុភា", "Sophea"), ("ដាណែត", "Danet"), ("រស្មី", "Reaksmey"), ("កញ្ញា", "Kanha"),
    ("ស្រីពេជ្រ", "Sreypich"), ("ណារី", "Nary"), ("សុខលី", "Sokly"), ("ម៉ានីកា", "Manika"),
    ("ពិសី", "Pisey"), ("សុជាតា", "Socheata"), ("លីដា", "Lida"),
]

JOBS = [
    "កសិករ", "អាជីវករ", "មន្ត្រីរាជការ", "គ្រូបង្រៀន",
    "បុគ្គលិកក្រុមហ៊ុន", "ជាងសំណង់", "គិលានុបដ្ឋាយិកា", "មេផ្ទះ",
]


def generate_200_kampong_cham_students():
    students = []
    for idx in range(200):
        room_info = KAMPONG_CHAM_ROOMS[idx // 25]
        is_female = (idx % 2 == 1)
        sn_kh, sn_en = SURNAMES[idx % len(SURNAMES)]
        if is_female:
            gn_kh, gn_en = FEMALE_NAMES[(idx // 2) % len(FEMALE_NAMES)]
            gender = "ស្រី"
        else:
            gn_kh, gn_en = MALE_NAMES[(idx // 2) % len(MALE_NAMES)]
            gender = "ប្រុស"

        month = (idx % 12) + 1
        day = ((idx * 3) % 27) + 1
        dob = f"{room_info['birthYear']}-{month:02d}-{day:02d}"
        addr = KAMPONG_CHAM_ADDRESSES[idx % len(KAMPONG_CHAM_ADDRESSES)]
        from_school = KAMPONG_CHAM_SCHOOLS[idx % len(KAMPONG_CHAM_SCHOOLS)]

        f_gn_kh, _ = MALE_NAMES[(idx + 5) % len(MALE_NAMES)]
        m_gn_kh, _ = FEMALE_NAMES[(idx + 3) % len(FEMALE_NAMES)]
        m_sn_kh, _ = SURNAMES[(idx + 7) % len(SURNAMES)]
        phone_prefix = ["012", "017", "089", "092", "096", "097", "088", "070"][idx % 8]
        p_num = 100000 + ((idx * 4129) % 899999)
        m_num = 100000 + ((idx * 6317) % 899999)

        num = idx + 1
        students.append({
            "id": f"STU_KPC_{num:04d}",
            "studentId": f"{num:04d}",
            "nameKh": f"{sn_kh} {gn_kh}",
            "nameEn": f"{sn_en} {gn_en}",
            "gender": gender,
            "dob": dob,
            "grade": room_info["grade"],
            "className": room_info["className"],
            "room": room_info["room"],
            "fromSchool": from_school,
            "isRepeater": False,
            "address": addr,
            "photo": "",
            "parents": {
                "fatherName": f"{sn_kh} {f_gn_kh}",
                "fatherJob": JOBS[idx % len(JOBS)],
                "fatherPhone": f"{phone_prefix} {str(p_num)[:3]} {str(p_num)[3:]}",
                "motherName": f"{m_sn_kh} {m_gn_kh}",
                "motherJob": JOBS[(idx + 3) % len(JOBS)],
                "motherPhone": f"{phone_prefix} {str(m_num)[:3]} {str(m_num)[3:]}",
                "address": addr,
            },
        })
    return students


def build_default_admin_app_data() -> str:
    today = datetime.date.today()
    today_iso = today.isoformat()
    yesterday_iso = (today - datetime.timedelta(days=1)).isoformat()

    subjects = [
        {"name": "គណិតវិទ្យា", "maxScore": 100, "coefficient": 3},
        {"name": "ភាសាខ្មែរ", "maxScore": 100, "coefficient": 3},
        {"name": "ភាសាអង់គ្លេស", "maxScore": 50, "coefficient": 1},
        {"name": "រូបវិទ្យា", "maxScore": 75, "coefficient": 2},
        {"name": "គីមីវិទ្យា", "maxScore": 75, "coefficient": 2},
        {"name": "ជីវវិទ្យា", "maxScore": 75, "coefficient": 2},
        {"name": "ផែនដីវិទ្យា", "maxScore": 50, "coefficient": 1},
        {"name": "ប្រវត្តិវិទ្យា", "maxScore": 50, "coefficient": 1},
        {"name": "ភូមិវិទ្យា", "maxScore": 50, "coefficient": 1},
        {"name": "សីលធម៌-ពលរដ្ឋ", "maxScore": 50, "coefficient": 1},
        {"name": "ព័ត៌មានវិទ្យា", "maxScore": 50, "coefficient": 1},
        {"name": "អប់រំកាយ", "maxScore": 50, "coefficient": 1},
    ]

    students = generate_200_kampong_cham_students()

    # Realistic sample exam scores for all 200 students (m1, m2, sem1)
    exams = {}
    for idx, st in enumerate(students):
        sid = st["id"]
        tier = 0.62 + ((idx * 17) % 35) / 100.0  # 62% .. 96%
        exams[sid] = {}
        for s_idx, subj in enumerate(subjects):
            mx = subj["maxScore"]
            delta = ((idx + s_idx * 3) % 9) - 4
            sc = max(round(mx * 0.45), min(mx, round(mx * tier) + delta))
            exams[sid][subj["name"]] = {
                "m1": sc,
                "m2": max(round(mx * 0.4), min(mx, sc - ((idx + s_idx) % 4) + 1)),
                "m3": "",
                "sem1": sc,
                "m4": "",
                "m5": "",
                "m6": "",
                "sem2": "",
            }

    # Sample attendance for yesterday & today across all 200 students
    att_yest_m, att_yest_a = {}, {}
    att_today_m = {}
    for idx, st in enumerate(students):
        sid = st["id"]
        att_yest_m[sid] = "absent" if idx % 29 == 4 else ("late" if idx % 17 == 2 else "present")
        att_yest_a[sid] = "permission" if idx % 23 == 3 else "present"
        att_today_m[sid] = "late" if idx % 19 == 5 else ("absent" if idx % 37 == 6 else "present")

    attendance = {
        yesterday_iso: {"morning": att_yest_m, "afternoon": att_yest_a},
        today_iso: {"morning": att_today_m, "afternoon": {}},
    }

    app_data = {
        "_updatedAt": 0,
        "_isSeedData": True,
        "students": students,
        "droppedStudents": [],
        "addresses": KAMPONG_CHAM_ADDRESSES,
        "jobs": JOBS,
        "attendance": attendance,
        "exams": exams,
        "subjects": subjects,
        "qrLogs": [],
        "settings": {
            "appTitle": "SMS-Attendance",
            "schoolName": "វិទ្យាល័យព្រះសីហនុ កំពង់ចាម",
            "className": "១២ក",
            "schoolYear": "២០២៥-២០២៦",
            "teacherName": "គ្រូបន្ទុកថ្នាក់",
            "teacherGender": "ប្រុស",
            "principalName": "នាយកសាលា",
            "departmentName": "មន្ទីរអប់រំ យុវជន និងកីឡា",
            "provinceName": "ខេត្តកំពង់ចាម",
            "sem1Start": f"{today.year}-11",
            "sem1End": f"{today.year + 1}-02",
            "sem2Start": f"{today.year + 1}-03",
            "sem2End": f"{today.year + 1}-07",
            "theme": "classic",
            "examMonthNames": {},
            "lockedPeriods": [],
            "geofence": {
                "enabled": True,
                "lat": 11.9934,
                "lng": 105.4635,
                "radius": 150,
            },
            "attendanceSchedule": {
                "morningStart": "07:00",
                "morningEnd": "11:00",
                "afternoonStart": "13:00",
                "afternoonEnd": "17:00",
                "lateGraceMin": 15,
                "earlyLeaveMin": 15,
            },
            "scorePolicy": {
                "enabled": True,
                "fullAttendanceBonus": 1.0,
                "absentPenalty": 1.0,
                "permissionPenalty": 0.25,
                "latePenalty": 0.5,
                "earlyLeavePenalty": 0.5,
            },
        },
    }
    return json.dumps(app_data, ensure_ascii=False)
