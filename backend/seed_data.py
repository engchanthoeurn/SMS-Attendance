"""
SMS-Attendance — Default First-Run Seed Data Generator
Ensures that cloning SMS-Attendance from GitHub onto ANY new device immediately
boots with full MoEYS settings, 12 standard subjects, GPS geofence & schedule
configuration, MoEYS score-linkage policy, and 5 realistic sample students so
every module (Dashboard, QR ID Cards, QR+GPS Scanner, MoEYS Reports, Score
Linkage, RBAC) works identically out of the box.
"""

import datetime
import json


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

    students = [
        {
            "id": "STU_SMS_0001",
            "studentId": "0001",
            "nameKh": "សុខ ដារ៉ា",
            "nameEn": "Sok Dara",
            "gender": "ប្រុស",
            "dob": "2008-03-14",
            "fromSchool": "អនុវិទ្យាល័យគំរូ",
            "isRepeater": False,
            "address": "ភ្នំពេញ",
            "photo": "",
            "parents": {
                "fatherName": "សុខ សំអាត",
                "fatherJob": "មន្ត្រីរាជការ",
                "fatherPhone": "012 345 678",
                "motherName": "ចាន់ សុភា",
                "motherJob": "អាជីវករ",
                "motherPhone": "012 876 543",
                "address": "ភ្នំពេញ",
            },
        },
        {
            "id": "STU_SMS_0002",
            "studentId": "0002",
            "nameKh": "ចាន់ សុខា",
            "nameEn": "Chan Sokha",
            "gender": "ស្រី",
            "dob": "2008-07-22",
            "fromSchool": "អនុវិទ្យាល័យគំរូ",
            "isRepeater": False,
            "address": "កំពង់ចាម",
            "photo": "",
            "parents": {
                "fatherName": "ចាន់ វិបុល",
                "fatherJob": "កសិករ",
                "fatherPhone": "092 223 344",
                "motherName": "លី ម៉ាលី",
                "motherJob": "មេផ្ទះ",
                "motherPhone": "092 443 322",
                "address": "កំពង់ចាម",
            },
        },
        {
            "id": "STU_SMS_0003",
            "studentId": "0003",
            "nameKh": "លី ម៉េងហួរ",
            "nameEn": "Ly Menghour",
            "gender": "ប្រុស",
            "dob": "2008-11-05",
            "fromSchool": "វិទ្យាល័យស្តង់ដារ",
            "isRepeater": False,
            "address": "កណ្តាល",
            "photo": "",
            "parents": {
                "fatherName": "លី សុវណ្ណ",
                "fatherJob": "វិស្វករ",
                "fatherPhone": "017 556 677",
                "motherName": "កែវ ណារី",
                "motherJob": "គ្រូបង្រៀន",
                "motherPhone": "017 776 655",
                "address": "កណ្តាល",
            },
        },
        {
            "id": "STU_SMS_0004",
            "studentId": "0004",
            "nameKh": "កែវ ស្រីនិច្ច",
            "nameEn": "Keo Sreynich",
            "gender": "ស្រី",
            "dob": "2008-05-19",
            "fromSchool": "វិទ្យាល័យស្តង់ដារ",
            "isRepeater": False,
            "address": "សៀមរាប",
            "photo": "",
            "parents": {
                "fatherName": "កែវ ប៊ុនធឿន",
                "fatherJob": "អាជីវករ",
                "fatherPhone": "089 112 233",
                "motherName": "ផាន់ សុខលី",
                "motherJob": "អាជីវករ",
                "motherPhone": "089 332 211",
                "address": "សៀមរាប",
            },
        },
        {
            "id": "STU_SMS_0005",
            "studentId": "0005",
            "nameKh": "វ៉ាន់ រតនា",
            "nameEn": "Vann Ratana",
            "gender": "ប្រុស",
            "dob": "2008-09-09",
            "fromSchool": "អនុវិទ្យាល័យគំរូ",
            "isRepeater": False,
            "address": "បាត់ដំបង",
            "photo": "",
            "parents": {
                "fatherName": "វ៉ាន់ ពិសិដ្ឋ",
                "fatherJob": "បុគ្គលិកក្រុមហ៊ុន",
                "fatherPhone": "096 889 900",
                "motherName": "ហេង សុខុម",
                "motherJob": "គិលានុបដ្ឋាយិកា",
                "motherPhone": "096 009 988",
                "address": "បាត់ដំបង",
            },
        },
    ]

    sample_scores = {
        "STU_SMS_0001": [88, 84, 42, 65, 62, 60, 40, 41, 43, 44, 46, 45],
        "STU_SMS_0002": [92, 90, 46, 68, 70, 66, 44, 45, 44, 46, 48, 46],
        "STU_SMS_0003": [76, 72, 38, 55, 52, 54, 36, 35, 37, 39, 42, 40],
        "STU_SMS_0004": [84, 86, 44, 62, 60, 64, 42, 43, 42, 45, 45, 44],
        "STU_SMS_0005": [68, 65, 34, 48, 46, 50, 32, 34, 35, 38, 40, 39],
    }

    exams = {}
    for st in students:
        sid = st["id"]
        exams[sid] = {}
        for idx, subj in enumerate(subjects):
            val = sample_scores[sid][idx]
            exams[sid][subj["name"]] = {
                "m1": val,
                "m2": max(0, val - 2),
                "m3": "",
                "sem1": val,
                "m4": "",
                "m5": "",
                "m6": "",
                "sem2": "",
            }

    attendance = {
        yesterday_iso: {
            "morning": {
                "STU_SMS_0001": "present",
                "STU_SMS_0002": "present",
                "STU_SMS_0003": "late",
                "STU_SMS_0004": "present",
                "STU_SMS_0005": "absent",
            },
            "afternoon": {
                "STU_SMS_0001": "present",
                "STU_SMS_0002": "present",
                "STU_SMS_0003": "present",
                "STU_SMS_0004": "permission",
                "STU_SMS_0005": "present",
            },
        },
        today_iso: {
            "morning": {
                "STU_SMS_0001": "present",
                "STU_SMS_0002": "present",
                "STU_SMS_0003": "present",
                "STU_SMS_0004": "present",
                "STU_SMS_0005": "late",
            },
            "afternoon": {},
        },
    }

    app_data = {
        "_updatedAt": 0,
        "_isSeedData": True,
        "students": students,
        "droppedStudents": [],
        "addresses": ["ភ្នំពេញ", "កំពង់ចាម", "កណ្តាល", "សៀមរាប", "បាត់ដំបង"],
        "jobs": ["មន្ត្រីរាជការ", "កសិករ", "អាជីវករ", "គ្រូបង្រៀន", "វិស្វករ", "បុគ្គលិកក្រុមហ៊ុន"],
        "attendance": attendance,
        "exams": exams,
        "subjects": subjects,
        "qrLogs": [],
        "settings": {
            "appTitle": "SMS-Attendance",
            "schoolName": "វិទ្យាល័យស្តង់ដារ",
            "className": "១២ក",
            "schoolYear": "២០២៥-២០២៦",
            "teacherName": "គ្រូបន្ទុកថ្នាក់",
            "teacherGender": "ប្រុស",
            "principalName": "នាយកសាលា",
            "departmentName": "មន្ទីរអប់រំ យុវជន និងកីឡា",
            "provinceName": "រាជធានីភ្នំពេញ",
            "sem1Start": f"{today.year}-11",
            "sem1End": f"{today.year + 1}-02",
            "sem2Start": f"{today.year + 1}-03",
            "sem2End": f"{today.year + 1}-07",
            "theme": "classic",
            "examMonthNames": {},
            "lockedPeriods": [],
            "geofence": {
                "enabled": True,
                "lat": 11.5564,
                "lng": 104.9282,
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
