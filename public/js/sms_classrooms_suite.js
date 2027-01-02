/* ============================================================================
   SMS-Attendance — Per-Class Management Suite, Student Leave Requests Workflow,
   Weekly Class Timetable & School Announcements (Telegram Broadcast Ready)
   ============================================================================ */

(function () {
  'use strict';

  const GRADES_LIST = [
    'ថ្នាក់ទី ១', 'ថ្នាក់ទី ២', 'ថ្នាក់ទី ៣', 'ថ្នាក់ទី ៤', 'ថ្នាក់ទី ៥', 'ថ្នាក់ទី ៦',
    'ថ្នាក់ទី ៧', 'ថ្នាក់ទី ៨', 'ថ្នាក់ទី ៩', 'ថ្នាក់ទី ១០', 'ថ្នាក់ទី ១១', 'ថ្នាក់ទី ១២',
  ];

  const DAYS_KM = ['ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
  const PERIODS_KM = [
    { key: 'p1', label: 'ម៉ោង ១ (០៧:០០–០៧:៥០)', shift: 'ព្រឹក' },
    { key: 'p2', label: 'ម៉ោង ២ (០៨:០០–០៨:៥០)', shift: 'ព្រឹក' },
    { key: 'p3', label: 'ម៉ោង ៣ (០៩:១០–១០:០០)', shift: 'ព្រឹក' },
    { key: 'p4', label: 'ម៉ោង ៤ (១០:១០–១១:០០)', shift: 'ព្រឹក' },
    { key: 'p5', label: 'ម៉ោង ៥ (១៣:០០–១៣:៥០)', shift: 'រសៀល' },
    { key: 'p6', label: 'ម៉ោង ៦ (១៤:០០–១៤:៥០)', shift: 'រសៀល' },
    { key: 'p7', label: 'ម៉ោង ៧ (១៥:១០–១៦:០០)', shift: 'រសៀល' },
  ];

  let _classTab = 'classes'; // 'classes' | 'rollcall' | 'summary'
  let _selectedClassId = '';
  let _rollDate = new Date().toISOString().slice(0, 10);
  let _rollSession = new Date().getHours() < 12 ? 'morning' : 'afternoon';
  let _schedTab = 'timetable'; // 'timetable' | 'announcements'
  let _selectedTimetableClass = '';
  let _leaveFilterStatus = 'all';
  let _leaveFilterClass = '';

  function esc(s) {
    return typeof escapeHtml === 'function'
      ? escapeHtml(String(s ?? ''))
      : String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function khNum(n) {
    return typeof toKhmerNum === 'function' ? toKhmerNum(n) : String(n);
  }

  function roomLabel(st) {
    if (typeof window.smsGetRoomLabel === 'function') return window.smsGetRoomLabel(st);
    const cls = (st && st.className) || '១២ក';
    const rm = (st && st.room) || 'បន្ទប់ D1';
    return `${cls} · ${rm}`;
  }

  function cmpClass(a, b) {
    if (typeof window.smsCompareClassLabels === 'function') return window.smsCompareClassLabels(a, b);
    return String(a).localeCompare(String(b), 'km');
  }

  function openSuiteModal(html) {
    const ov = document.getElementById('modal');
    const body = document.getElementById('modal-content');
    if (!ov || !body) return;
    body.innerHTML = html;
    ov.classList.add('active');
  }

  function closeSuiteModal() {
    if (typeof closeModal === 'function') {
      closeModal();
      return;
    }
    const ov = document.getElementById('modal');
    if (ov) ov.classList.remove('active');
  }
  window.smsSuiteCloseModal = closeSuiteModal;

  function openSuitePrint(html, w = 1100, h = 820) {
    if (typeof openPrintWindow === 'function') {
      openPrintWindow(html, w, h);
      return;
    }
    const win = window.open('', '_blank', `width=${w},height=${h}`);
    if (!win) {
      if (typeof showToast === 'function') showToast('សូមអនុញ្ញាត Pop-up ដើម្បីព្រីនឯកសារ!', true);
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function officialHeader(extraLine = '') {
    const s = (typeof appData !== 'undefined' && appData && appData.settings) || {};
    if (typeof window.smsOfficialReportHeaderHtml === 'function') {
      return window.smsOfficialReportHeaderHtml(s, extraLine);
    }
    return `
      <div class="kh-nat-top" style="text-align:center;margin:0 auto 6px;">
        <div style="font-family:'Moul',serif;font-size:14px;">ព្រះរាជាណាចក្រកម្ពុជា</div>
        <div style="font-family:'Moul',serif;font-size:12px;">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
        <div style="text-align:center;line-height:0;margin:3px auto 5px;"><img src="/images/tacteing-divider.png" style="width:105px;height:auto;"></div>
      </div>
      <div style="text-align:left;font-size:12px;margin-bottom:8px;">
        <div>${esc(s.departmentName || 'មន្ទីរអប់រំ យុវជន និងកីឡា')} ${esc(s.provinceName || 'ខេត្តកំពង់ចាម')}</div>
        <div style="font-weight:700;">${esc(s.schoolName || 'សាលារៀន')}</div>
        ${extraLine ? `<div>${extraLine}</div>` : ''}
      </div>`;
  }

  function ensureSuiteData() {
    if (typeof appData === 'undefined' || !appData) return;
    if (!Array.isArray(appData.students)) appData.students = [];
    if (!appData.attendance) appData.attendance = {};
    if (!Array.isArray(appData.classrooms)) appData.classrooms = [];
    if (!Array.isArray(appData.leaveRequests)) appData.leaveRequests = [];
    if (!appData.timetables || typeof appData.timetables !== 'object') appData.timetables = {};
    if (!Array.isArray(appData.announcements)) {
      appData.announcements = [
        {
          id: 'ANN_DEFAULT_1',
          title: 'ការប្រើប្រាស់កាត QR ស្កេនវត្តមានប្រចាំថ្ងៃ',
          category: 'ជូនដំណឹងទូទៅ',
          date: new Date().toISOString().slice(0, 10),
          content: 'សិស្សានុសិស្សគ្រប់ថ្នាក់ត្រូវយកកាត QR មកសាលារៀនរៀងរាល់ថ្ងៃ ដើម្បីស្កេនវត្តមានចូលរៀន និងចេញពីរៀនឱ្យបានទៀងទាត់។',
          createdBy: 'រដ្ឋបាលសាលា',
        },
      ];
    }

    // Sync any existing student rooms into appData.classrooms automatically
    const existingKeys = new Set(
      appData.classrooms.map(c => `${c.className || ''} · ${c.room || ''}`.trim())
    );
    const defaultRooms = Array.isArray(window.smsKpcRooms) ? window.smsKpcRooms : [];
    const seenFromStudents = new Map();
    appData.students.forEach(st => {
      const lbl = roomLabel(st);
      if (!seenFromStudents.has(lbl)) {
        seenFromStudents.set(lbl, {
          grade: st.grade || 'ថ្នាក់ទី ១២',
          className: st.className || '១២ក',
          room: st.room || 'បន្ទប់ D1',
        });
      }
    });

    if (appData.classrooms.length === 0 && seenFromStudents.size === 0) {
      defaultRooms.forEach((r, idx) => {
        appData.classrooms.push({
          id: `CLS_${idx + 1}`,
          grade: r.grade,
          className: r.className,
          room: r.room,
          teacher: (appData.settings && appData.settings.teacherName) || 'គ្រូបន្ទុកថ្នាក់',
          shift: idx % 2 === 0 ? 'ពេញមួយថ្ងៃ' : 'ពេលព្រឹក',
          capacity: 40,
        });
      });
    } else {
      seenFromStudents.forEach((info, lbl) => {
        if (!existingKeys.has(lbl)) {
          existingKeys.add(lbl);
          appData.classrooms.push({
            id: `CLS_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            grade: info.grade,
            className: info.className,
            room: info.room,
            teacher: (appData.settings && appData.settings.teacherName) || 'គ្រូបន្ទុកថ្នាក់',
            shift: 'ពេញមួយថ្ងៃ',
            capacity: 40,
          });
        }
      });
    }
    appData.classrooms.sort((a, b) => cmpClass(`${a.className} · ${a.room}`, `${b.className} · ${b.room}`));
  }

  function getClassLabel(cls) {
    return `${cls.className || ''} · ${cls.room || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, '');
  }

  function getStudentsInClass(cls) {
    const lbl = getClassLabel(cls);
    return (appData.students || []).filter(st => roomLabel(st) === lbl);
  }

  function getTodayCombinedAttendance() {
    const att = (appData && appData.attendance) || {};
    const todayIso = new Date().toISOString().slice(0, 10);
    const dates = Object.keys(att).sort();
    const activeDate = att[todayIso] ? todayIso : (dates.length ? dates[dates.length - 1] : todayIso);
    const rec = att[activeDate] || {};
    return { activeDate, map: { ...(rec.morning || {}), ...(rec.afternoon || {}) } };
  }

  // ============================================================================
  // MODULE 1: គ្រប់គ្រងថ្នាក់រៀន & វត្តមានតាមថ្នាក់ (`classroom-management`)
  // ============================================================================
  function renderClassroomManagement() {
    ensureSuiteData();
    const mc = document.getElementById('main-content');
    if (!mc) return;

    // Support deep link from Executive Dashboard room click
    if (window._smsOpenClassTab) {
      const targetLbl = window._smsOpenClassTab;
      window._smsOpenClassTab = '';
      const found = appData.classrooms.find(c => getClassLabel(c) === targetLbl);
      if (found) {
        _selectedClassId = found.id;
        _classTab = 'rollcall';
      }
    }

    if (!_selectedClassId && appData.classrooms.length > 0) {
      _selectedClassId = appData.classrooms[0].id;
    }

    const totalClasses = appData.classrooms.length;
    const totalStudents = (appData.students || []).length;
    const femaleTotal = (appData.students || []).filter(st => st.gender === 'ស្រី').length;
    const maleTotal = totalStudents - femaleTotal;
    const avgPerClass = totalClasses > 0 ? Math.round((totalStudents / totalClasses) * 10) / 10 : 0;

    const tabBtn = (id, icon, label) => `
      <button type="button" class="btn ${_classTab === id ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="window.smsSwitchClassTab('${id}')">
        <i class="fas ${icon} official-icon"></i>${label}
      </button>`;

    mc.innerHTML = `
      <div class="page-header">
        <h2 class="page-title"><i class="fas fa-chalkboard-user official-icon" style="color:var(--accent);"></i>គ្រប់គ្រងថ្នាក់រៀន & វត្តមានតាមថ្នាក់</h2>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" onclick="window.smsOpenTransferStudentsModal()"><i class="fas fa-right-left official-icon"></i>ផ្ទេរសិស្សប្តូរថ្នាក់</button>
          <button type="button" class="btn btn-secondary" onclick="window.smsOpenAddStudentToClassModal('')"><i class="fas fa-user-plus official-icon" style="color:var(--success);"></i>បន្ថែមសិស្សចូលថ្នាក់</button>
          <button type="button" class="btn btn-primary" onclick="window.smsOpenClassroomModal('')"><i class="fas fa-plus official-icon"></i>បង្កើតថ្នាក់រៀនថ្មី</button>
        </div>
      </div>

      <!-- Summary KPI Strip -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:12px;margin-bottom:14px;">
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #1E3A8A;">
          <div style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-door-open official-icon"></i>ចំនួនថ្នាក់រៀនសរុប</div>
          <div style="font-size:1.35rem;font-weight:800;color:#1E3A8A;margin-top:4px;">${khNum(totalClasses)} ថ្នាក់</div>
        </div>
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #059669;">
          <div style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-users official-icon"></i>សិស្សសរុបគ្រប់ថ្នាក់</div>
          <div style="font-size:1.35rem;font-weight:800;color:#059669;margin-top:4px;">${khNum(totalStudents)} នាក់</div>
        </div>
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #2563EB;">
          <div style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-venus-mars official-icon"></i>បែងចែកតាមភេទ</div>
          <div style="font-size:1.1rem;font-weight:800;color:var(--text-primary);margin-top:6px;">ប្រុស ${khNum(maleTotal)} · ស្រី ${khNum(femaleTotal)}</div>
        </div>
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #D97706;">
          <div style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-scale-balanced official-icon"></i>មធ្យមសិស្សក្នុង ១ ថ្នាក់</div>
          <div style="font-size:1.35rem;font-weight:800;color:#B45309;margin-top:4px;">${avgPerClass} នាក់</div>
        </div>
      </div>

      <!-- Sub-navigation Tabs -->
      <div class="shell-card" style="margin-bottom:14px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${tabBtn('classes', 'fa-table-cells-large', 'បញ្ជីថ្នាក់រៀន (' + totalClasses + ')')}
          ${tabBtn('rollcall', 'fa-clipboard-user', 'ស្រង់វត្តមានតាមថ្នាក់')}
          ${tabBtn('summary', 'fa-chart-pie', 'របាយការណ៍សង្ខេបតាមថ្នាក់')}
        </div>
        ${_classTab === 'summary' ? `
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsExportClassSummaryExcel()"><i class="fas fa-file-excel official-icon" style="color:var(--success);"></i>Excel</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="window.smsPrintClassSummaryReport()"><i class="fas fa-print official-icon"></i>ព្រីនរបាយការណ៍តាមថ្នាក់ (A4)</button>
          </div>` : ''}
      </div>

      <div id="sms-classroom-body"></div>
    `;

    if (_classTab === 'classes') renderClassDirectoryGrid();
    else if (_classTab === 'rollcall') renderPerClassRollCall();
    else renderPerClassSummaryTable();
  }

  window.smsSwitchClassTab = function (tab) {
    _classTab = tab;
    renderClassroomManagement();
  };

  function renderClassDirectoryGrid() {
    const body = document.getElementById('sms-classroom-body');
    if (!body) return;
    const { activeDate, map } = getTodayCombinedAttendance();

    if (appData.classrooms.length === 0) {
      body.innerHTML = `<div class="shell-card" style="text-align:center;padding:36px;color:var(--text-secondary);">
        <i class="fas fa-school" style="font-size:2rem;margin-bottom:10px;opacity:0.6;"></i>
        <div>មិនទាន់មានថ្នាក់រៀននៅឡើយទេ — ចុច "បង្កើតថ្នាក់រៀនថ្មី" ដើម្បីចាប់ផ្តើម!</div>
      </div>`;
      return;
    }

    body.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;">
        ${appData.classrooms.map(cls => {
          const stList = getStudentsInClass(cls);
          const count = stList.length;
          const fem = stList.filter(s => s.gender === 'ស្រី').length;
          const male = count - fem;
          let pres = 0, abs = 0;
          stList.forEach(s => {
            const v = map[s.id];
            if (v === 'present' || v === 'late' || v === 'checkout') pres++;
            else if (v === 'absent') abs++;
          });
          const cap = parseInt(cls.capacity || 40, 10) || 40;
          const fillPct = Math.min(100, Math.round((count / cap) * 100));
          const attPct = count > 0 ? Math.round((pres / count) * 100) : 0;
          return `
            <div class="shell-card" style="padding:16px;border-top:4px solid var(--accent);display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
                <div>
                  <div style="font-family:var(--font-moul);font-size:0.95rem;color:var(--accent-dark);">${esc(cls.grade)} — ${esc(cls.className)}</div>
                  <div style="font-size:0.8rem;color:var(--text-secondary);margin-top:2px;">
                    <i class="fas fa-door-open official-icon"></i>${esc(cls.room || '—')} · <i class="fas fa-clock official-icon"></i>${esc(cls.shift || 'ពេញមួយថ្ងៃ')}
                  </div>
                </div>
                <span style="padding:3px 9px;border-radius:999px;background:#EFF6FF;color:#1E3A8A;font-weight:700;font-size:0.75rem;flex-shrink:0;">${khNum(count)}/${khNum(cap)} នាក់</span>
              </div>

              <div style="font-size:0.8rem;color:var(--text-secondary);">
                <i class="fas fa-chalkboard-user official-icon"></i>គ្រូបន្ទុកថ្នាក់៖ <strong style="color:var(--text-primary);">${esc(cls.teacher || '—')}</strong>
              </div>

              <div>
                <div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:4px;">
                  <span>ប្រុស <strong>${khNum(male)}</strong> · ស្រី <strong>${khNum(fem)}</strong></span>
                  <span style="color:${attPct >= 85 ? 'var(--success)' : '#B45309'};font-weight:700;">វត្តមាន (${activeDate})៖ ${pres}/${count} (${attPct}%)</span>
                </div>
                <div style="height:7px;border-radius:999px;background:#E2E8F0;overflow:hidden;">
                  <div style="width:${fillPct}%;height:100%;background:var(--accent);border-radius:999px;"></div>
                </div>
              </div>

              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;padding-top:10px;border-top:1px solid var(--border);">
                <button type="button" class="btn btn-primary btn-sm" style="flex:1;" onclick="window.smsOpenRollCallForClass('${esc(cls.id)}')">
                  <i class="fas fa-clipboard-check official-icon"></i>ស្រង់វត្តមាន
                </button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsOpenAddStudentToClassModal('${esc(cls.id)}')" title="បន្ថែមសិស្សចូលថ្នាក់នេះ">
                  <i class="fas fa-user-plus"></i>
                </button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsOpenClassroomModal('${esc(cls.id)}')" title="កែសម្រួលព័ត៌មានថ្នាក់">
                  <i class="fas fa-pen"></i>
                </button>
                <button type="button" class="btn btn-secondary btn-sm" style="color:var(--danger);" onclick="window.smsDeleteClassroom('${esc(cls.id)}')" title="លុបថ្នាក់">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  window.smsOpenRollCallForClass = function (clsId) {
    _selectedClassId = clsId;
    _classTab = 'rollcall';
    renderClassroomManagement();
  };

  function renderPerClassRollCall() {
    const body = document.getElementById('sms-classroom-body');
    if (!body) return;
    const cls = appData.classrooms.find(c => c.id === _selectedClassId) || appData.classrooms[0];
    if (!cls) {
      body.innerHTML = `<div class="shell-card" style="text-align:center;padding:30px;">សូមបង្កើតថ្នាក់រៀនជាមុនសិន!</div>`;
      return;
    }
    _selectedClassId = cls.id;
    const stList = getStudentsInClass(cls).sort((a, b) => String(a.nameKh || '').localeCompare(String(b.nameKh || ''), 'km'));
    if (!appData.attendance[_rollDate]) appData.attendance[_rollDate] = { morning: {}, afternoon: {} };
    if (!appData.attendance[_rollDate][_rollSession]) appData.attendance[_rollDate][_rollSession] = {};
    const sessMap = appData.attendance[_rollDate][_rollSession];

    let cP = 0, cL = 0, cPerm = 0, cA = 0, cE = 0;
    stList.forEach(st => {
      const v = sessMap[st.id] || '';
      if (v === 'present' || v === 'checkout') cP++;
      else if (v === 'late') cL++;
      else if (v === 'permission') cPerm++;
      else if (v === 'absent') cA++;
      else if (v === 'early_leave') cE++;
    });

    const statusBtns = (sid, cur) => {
      const items = [
        { k: 'present', lbl: 'មក', bg: '#ECFDF5', fg: '#047857', bd: '#10B981' },
        { k: 'late', lbl: 'យឺត', bg: '#FFFBEB', fg: '#B45309', bd: '#F59E0B' },
        { k: 'permission', lbl: 'សុំច្បាប់', bg: '#F0F9FF', fg: '#0369A1', bd: '#0EA5E9' },
        { k: 'absent', lbl: 'អវត្តមាន', bg: '#FEF2F2', fg: '#B91C1C', bd: '#EF4444' },
        { k: 'early_leave', lbl: 'ចេញមុន', bg: '#FAF5FF', fg: '#7E22CE', bd: '#A855F7' },
      ];
      return items.map(it => {
        const active = cur === it.k || (it.k === 'present' && cur === 'checkout');
        return `<button type="button" onclick="window.smsMarkClassStudentAtt('${esc(sid)}','${it.k}')" style="padding:4px 9px;border-radius:7px;font-size:0.75rem;font-weight:700;cursor:pointer;font-family:inherit;border:1px solid ${active ? it.bd : 'var(--border)'};background:${active ? it.bd : it.bg};color:${active ? '#fff' : it.fg};">${it.lbl}</button>`;
      }).join(' ');
    };

    body.innerHTML = `
      <div class="shell-card" style="margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="rc-class-sel" onchange="window.smsChangeRollCallClass(this.value)" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);font-family:inherit;font-weight:600;">
              ${appData.classrooms.map(c => `<option value="${esc(c.id)}" ${c.id === cls.id ? 'selected' : ''}>${esc(c.grade)} — ${esc(getClassLabel(c))}</option>`).join('')}
            </select>
            <input type="date" id="rc-date-sel" value="${esc(_rollDate)}" onchange="window.smsChangeRollCallDate(this.value)" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
            <select id="rc-sess-sel" onchange="window.smsChangeRollCallSession(this.value)" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
              <option value="morning" ${_rollSession === 'morning' ? 'selected' : ''}>វេនព្រឹក (Morning)</option>
              <option value="afternoon" ${_rollSession === 'afternoon' ? 'selected' : ''}>វេនរសៀល (Afternoon)</option>
            </select>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsMarkAllClassPresent()" style="color:var(--success);font-weight:700;"><i class="fas fa-check-double official-icon"></i>មកទាំងអស់ (${stList.length})</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsOpenAddStudentToClassModal('${esc(cls.id)}')"><i class="fas fa-user-plus official-icon"></i>បន្ថែមសិស្ស</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="window.smsPrintClassRollCallSheet()"><i class="fas fa-print official-icon"></i>ព្រីនបញ្ជីវត្តមាន (A4)</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:0.82rem;padding-top:10px;border-top:1px solid var(--border);">
          <span style="padding:4px 10px;border-radius:8px;background:#EFF6FF;color:#1E3A8A;font-weight:700;">សិស្សក្នុងថ្នាក់៖ ${stList.length} នាក់</span>
          <span style="padding:4px 10px;border-radius:8px;background:#ECFDF5;color:#065F46;">មក៖ <strong>${cP}</strong></span>
          <span style="padding:4px 10px;border-radius:8px;background:#FFFBEB;color:#92400E;">យឺត៖ <strong>${cL}</strong></span>
          <span style="padding:4px 10px;border-radius:8px;background:#F0F9FF;color:#0369A1;">សុំច្បាប់៖ <strong>${cPerm}</strong></span>
          <span style="padding:4px 10px;border-radius:8px;background:#FEF2F2;color:#991B1B;">អវត្តមាន៖ <strong>${cA}</strong></span>
          <span style="padding:4px 10px;border-radius:8px;background:#FAF5FF;color:#7E22CE;">ចេញមុន៖ <strong>${cE}</strong></span>
        </div>
      </div>

      <div class="shell-card">
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ទូរស័ព្ទអាណាព្យាបាល</th><th>ស្រង់វត្តមាន (${_rollSession === 'morning' ? 'ព្រឹក' : 'រសៀល'} · ${_rollDate})</th>
              </tr>
            </thead>
            <tbody>
              ${stList.length === 0
                ? `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-secondary);">មិនទាន់មានសិស្សក្នុងថ្នាក់នេះទេ — ចុច "បន្ថែមសិស្ស" ដើម្បីបញ្ចូលសិស្ស!</td></tr>`
                : stList.map((st, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${esc(st.studentId || st.id)}</strong></td>
                    <td style="text-align:left;font-weight:600;">${esc(st.nameKh || '')}</td>
                    <td>${esc(st.gender || '')}</td>
                    <td>${esc((st.parents && (st.parents.fatherPhone || st.parents.motherPhone)) || st.phone || '—')}</td>
                    <td style="white-space:nowrap;">${statusBtns(st.id, sessMap[st.id] || '')}</td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  window.smsChangeRollCallClass = function (id) { _selectedClassId = id; renderPerClassRollCall(); };
  window.smsChangeRollCallDate = function (d) { _rollDate = d || new Date().toISOString().slice(0, 10); renderPerClassRollCall(); };
  window.smsChangeRollCallSession = function (s) { _rollSession = s; renderPerClassRollCall(); };

  window.smsMarkClassStudentAtt = function (studentId, status) {
    ensureSuiteData();
    if (!appData.attendance[_rollDate]) appData.attendance[_rollDate] = { morning: {}, afternoon: {} };
    if (!appData.attendance[_rollDate][_rollSession]) appData.attendance[_rollDate][_rollSession] = {};
    appData.attendance[_rollDate][_rollSession][studentId] = status;
    if (typeof saveData === 'function') saveData();
    renderPerClassRollCall();
  };

  window.smsMarkAllClassPresent = function () {
    ensureSuiteData();
    const cls = appData.classrooms.find(c => c.id === _selectedClassId);
    if (!cls) return;
    if (!appData.attendance[_rollDate]) appData.attendance[_rollDate] = { morning: {}, afternoon: {} };
    if (!appData.attendance[_rollDate][_rollSession]) appData.attendance[_rollDate][_rollSession] = {};
    const stList = getStudentsInClass(cls);
    stList.forEach(st => { appData.attendance[_rollDate][_rollSession][st.id] = 'present'; });
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast(`បានស្រង់វត្តមាន "មកទាំងអស់" សម្រាប់ថ្នាក់ ${getClassLabel(cls)} (${stList.length} នាក់)!`);
    renderPerClassRollCall();
  };

  window.smsPrintClassRollCallSheet = function () {
    ensureSuiteData();
    const cls = appData.classrooms.find(c => c.id === _selectedClassId);
    if (!cls) return;
    const stList = getStudentsInClass(cls).sort((a, b) => String(a.nameKh || '').localeCompare(String(b.nameKh || ''), 'km'));
    const sessMap = ((appData.attendance[_rollDate] || {})[_rollSession]) || {};
    const stLabel = { present: 'មក', checkout: 'មក', late: 'យឺត', permission: 'សុំច្បាប់ (P)', absent: 'អវត្តមាន (A)', early_leave: 'ចេញមុន' };
    const s = appData.settings || {};
    const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8">
      <title>បញ្ជីស្រង់វត្តមានតាមថ្នាក់ — ${esc(getClassLabel(cls))}</title>
      <link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&family=Noto+Sans+Khmer:wght@400;600;700&display=swap" rel="stylesheet">
      <style>
        body{font-family:'Siemreap','Noto Sans Khmer',sans-serif;margin:0;padding:18px;background:#f4f6f9;color:#111;}
        .doc{max-width:210mm;margin:0 auto;background:#fff;padding:14mm;box-shadow:0 2px 16px rgba(0,0,0,.12);}
        h2{font-family:'Moul',serif;font-weight:400;text-align:center;color:#1E3A8A;font-size:15px;margin:6px 0 4px;}
        .sub{text-align:center;font-size:12px;margin-bottom:12px;}
        table{width:100%;border-collapse:collapse;font-size:12px;}
        th,td{border:1px solid #334155;padding:6px;text-align:center;}
        th{background:#EFF6FF;color:#1E3A8A;font-family:'Moul',serif;font-weight:400;font-size:11px;}
        td.left{text-align:left;}
        .signs{display:flex;justify-content:space-between;margin-top:24px;font-size:12px;text-align:center;}
        .print-bar{text-align:center;margin-bottom:10px;}
        .print-bar button{background:#1E3A8A;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:700;font-family:inherit;}
        @media print{body{background:#fff;padding:0;}.doc{box-shadow:none;padding:0;}.print-bar{display:none;}@page{size:A4 portrait;margin:12mm;}}
      </style></head><body>
      <div class="print-bar"><button onclick="window.print()">ព្រីន / រក្សាជា PDF (A4)</button></div>
      <div class="doc">
        ${officialHeader(`ថ្នាក់៖ ${esc(cls.grade)} (${esc(getClassLabel(cls))}) · គ្រូបន្ទុកថ្នាក់៖ ${esc(cls.teacher || '—')}`)}
        <h2>បញ្ជីស្រង់វត្តមានសិស្សប្រចាំថ្ងៃ</h2>
        <div class="sub">កាលបរិច្ឆេទ៖ ${esc(_rollDate)} · វេន៖ ${_rollSession === 'morning' ? 'ពេលព្រឹក' : 'ពេលរសៀល'} · សិស្សសរុប ${khNum(stList.length)} នាក់</div>
        <table>
          <thead><tr><th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ភេទ</th><th>ស្ថានភាពវត្តមាន</th><th>ផ្សេងៗ</th></tr></thead>
          <tbody>
            ${stList.map((st, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${esc(st.studentId || st.id)}</td>
                <td class="left">${esc(st.nameKh || '')}</td>
                <td>${esc(st.gender || '')}</td>
                <td style="font-weight:700;">${esc(stLabel[sessMap[st.id]] || '—')}</td>
                <td></td>
              </tr>`).join('')}
          </tbody>
        </table>
        <div class="signs">
          <div style="width:42%;"><div>បានឃើញ និងឯកភាព</div><div style="font-weight:700;margin-top:4px;">នាយកសាលា</div><div style="height:52px;"></div><div style="font-weight:700;">${esc(s.principalName || '................................')}</div></div>
          <div style="width:42%;"><div>គ្រូបន្ទុកថ្នាក់</div><div style="height:60px;"></div><div style="font-weight:700;">${esc(cls.teacher || s.teacherName || '................................')}</div></div>
        </div>
      </div></body></html>`;
    openSuitePrint(html, 920, 820);
  };

  function buildClassSummaryRows() {
    const { activeDate, map } = getTodayCombinedAttendance();
    return {
      activeDate,
      rows: appData.classrooms.map((cls, idx) => {
        const stList = getStudentsInClass(cls);
        const total = stList.length;
        const female = stList.filter(s => s.gender === 'ស្រី').length;
        const male = total - female;
        let present = 0, late = 0, perm = 0, absent = 0;
        stList.forEach(s => {
          const v = map[s.id];
          if (v === 'present' || v === 'checkout') present++;
          else if (v === 'late') late++;
          else if (v === 'permission') perm++;
          else if (v === 'absent') absent++;
        });
        const rate = total > 0 ? Math.round(((present + late) / total) * 1000) / 10 : 0;
        return { index: idx + 1, cls, label: getClassLabel(cls), total, male, female, present, late, perm, absent, rate };
      }),
    };
  }

  function renderPerClassSummaryTable() {
    const body = document.getElementById('sms-classroom-body');
    if (!body) return;
    const { activeDate, rows } = buildClassSummaryRows();
    const sum = rows.reduce((a, r) => ({
      total: a.total + r.total, male: a.male + r.male, female: a.female + r.female,
      present: a.present + r.present, late: a.late + r.late, perm: a.perm + r.perm, absent: a.absent + r.absent,
    }), { total: 0, male: 0, female: 0, present: 0, late: 0, perm: 0, absent: 0 });
    const sumRate = sum.total > 0 ? Math.round(((sum.present + sum.late) / sum.total) * 1000) / 10 : 0;

    body.innerHTML = `
      <div class="shell-card">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <h3 class="section-title" style="margin:0;"><i class="fas fa-table official-icon" style="color:var(--accent);"></i>ស្ថិតិសិស្ស និងវត្តមានតាមថ្នាក់នីមួយៗ (កាលបរិច្ឆេទ ${esc(activeDate)})</h3>
        </div>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ល.រ</th><th>កម្រិតថ្នាក់</th><th>ថ្នាក់ / បន្ទប់</th><th>គ្រូបន្ទុកថ្នាក់</th>
                <th>សិស្សសរុប</th><th>ប្រុស</th><th>ស្រី</th>
                <th>មករៀន</th><th>ចូលយឺត</th><th>សុំច្បាប់</th><th>អវត្តមាន</th><th>អត្រា (%)</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td>${r.index}</td>
                  <td>${esc(r.cls.grade)}</td>
                  <td style="font-weight:700;text-align:left;"><a href="#" onclick="event.preventDefault();window.smsOpenRollCallForClass('${esc(r.cls.id)}');" style="color:var(--accent-dark);text-decoration:none;"><i class="fas fa-door-open official-icon"></i>${esc(r.label)}</a></td>
                  <td>${esc(r.cls.teacher || '—')}</td>
                  <td><strong>${r.total}</strong></td>
                  <td>${r.male}</td>
                  <td>${r.female}</td>
                  <td style="color:var(--success);font-weight:600;">${r.present}</td>
                  <td style="color:#B45309;font-weight:600;">${r.late}</td>
                  <td style="color:#0369A1;font-weight:600;">${r.perm}</td>
                  <td style="color:var(--danger);font-weight:700;">${r.absent}</td>
                  <td><strong>${r.rate}%</strong></td>
                </tr>`).join('')}
              <tr style="background:#EFF6FF;font-weight:700;">
                <td colspan="4" style="text-align:right;font-family:var(--font-moul);">សរុបរួមគ្រប់ថ្នាក់ (${rows.length} ថ្នាក់)</td>
                <td>${sum.total}</td><td>${sum.male}</td><td>${sum.female}</td>
                <td style="color:var(--success);">${sum.present}</td><td style="color:#B45309;">${sum.late}</td>
                <td style="color:#0369A1;">${sum.perm}</td><td style="color:var(--danger);">${sum.absent}</td>
                <td>${sumRate}%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>`;
  }

  window.smsExportClassSummaryExcel = function () {
    if (typeof XLSX === 'undefined') { if (typeof showToast === 'function') showToast('មិនមាន SheetJS ទេ', true); return; }
    const { activeDate, rows } = buildClassSummaryRows();
    const sheetRows = rows.map(r => ({
      'ល.រ': r.index, 'កម្រិតថ្នាក់': r.cls.grade, 'ថ្នាក់/បន្ទប់': r.label, 'គ្រូបន្ទុកថ្នាក់': r.cls.teacher || '',
      'សិស្សសរុប': r.total, 'ប្រុស': r.male, 'ស្រី': r.female,
      'មករៀន': r.present, 'ចូលយឺត': r.late, 'សុំច្បាប់': r.perm, 'អវត្តមាន': r.absent, 'អត្រាវត្តមាន (%)': r.rate + '%',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetRows), 'Class_Summary');
    XLSX.writeFile(wb, `SMS-ClassSummary_${activeDate}.xlsx`);
    if (typeof showToast === 'function') showToast('បានទាញយករបាយការណ៍តាមថ្នាក់ Excel ដោយជោគជ័យ!');
  };

  window.smsPrintClassSummaryReport = function () {
    const { activeDate, rows } = buildClassSummaryRows();
    const s = appData.settings || {};
    const sum = rows.reduce((a, r) => ({
      total: a.total + r.total, male: a.male + r.male, female: a.female + r.female,
      present: a.present + r.present, late: a.late + r.late, perm: a.perm + r.perm, absent: a.absent + r.absent,
    }), { total: 0, male: 0, female: 0, present: 0, late: 0, perm: 0, absent: 0 });
    const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8">
      <title>របាយការណ៍សង្ខេបសិស្ស និងវត្តមានតាមថ្នាក់</title>
      <link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&family=Noto+Sans+Khmer:wght@400;600;700&display=swap" rel="stylesheet">
      <style>
        body{font-family:'Siemreap','Noto Sans Khmer',sans-serif;margin:0;padding:18px;background:#f4f6f9;color:#111;}
        .doc{max-width:297mm;margin:0 auto;background:#fff;padding:14mm;box-shadow:0 2px 16px rgba(0,0,0,.12);}
        h2{font-family:'Moul',serif;font-weight:400;text-align:center;color:#1E3A8A;font-size:15px;margin:6px 0 4px;}
        .sub{text-align:center;font-size:12px;margin-bottom:12px;}
        table{width:100%;border-collapse:collapse;font-size:12px;}
        th,td{border:1px solid #334155;padding:6px;text-align:center;}
        th{background:#EFF6FF;color:#1E3A8A;font-family:'Moul',serif;font-weight:400;font-size:11px;}
        .signs{display:flex;justify-content:space-between;margin-top:24px;font-size:12px;text-align:center;}
        .print-bar{text-align:center;margin-bottom:10px;}
        .print-bar button{background:#1E3A8A;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:700;font-family:inherit;}
        @media print{body{background:#fff;padding:0;}.doc{box-shadow:none;padding:0;}.print-bar{display:none;}@page{size:A4 landscape;margin:10mm;}}
      </style></head><body>
      <div class="print-bar"><button onclick="window.print()">ព្រីន / រក្សាជា PDF (A4 Landscape)</button></div>
      <div class="doc">
        ${officialHeader(`ឆ្នាំសិក្សា៖ ${esc(s.schoolYear || '២០២៥-២០២៦')}`)}
        <h2>របាយការណ៍សង្ខេបស្ថិតិសិស្ស និងវត្តមានតាមថ្នាក់រៀន</h2>
        <div class="sub">កាលបរិច្ឆេទ៖ ${esc(activeDate)} · ថ្នាក់សរុប ${khNum(rows.length)} ថ្នាក់ · សិស្សសរុប ${khNum(sum.total)} នាក់</div>
        <table>
          <thead><tr><th>ល.រ</th><th>កម្រិតថ្នាក់</th><th>ថ្នាក់ / បន្ទប់</th><th>គ្រូបន្ទុកថ្នាក់</th><th>សិស្សសរុប</th><th>ប្រុស</th><th>ស្រី</th><th>មករៀន</th><th>ចូលយឺត</th><th>សុំច្បាប់</th><th>អវត្តមាន</th><th>អត្រា (%)</th></tr></thead>
          <tbody>
            ${rows.map(r => `<tr><td>${r.index}</td><td>${esc(r.cls.grade)}</td><td>${esc(r.label)}</td><td>${esc(r.cls.teacher || '—')}</td><td><strong>${r.total}</strong></td><td>${r.male}</td><td>${r.female}</td><td>${r.present}</td><td>${r.late}</td><td>${r.perm}</td><td>${r.absent}</td><td><strong>${r.rate}%</strong></td></tr>`).join('')}
            <tr style="background:#EFF6FF;font-weight:700;"><td colspan="4">សរុបរួម</td><td>${sum.total}</td><td>${sum.male}</td><td>${sum.female}</td><td>${sum.present}</td><td>${sum.late}</td><td>${sum.perm}</td><td>${sum.absent}</td><td>${sum.total > 0 ? Math.round(((sum.present + sum.late) / sum.total) * 1000) / 10 : 0}%</td></tr>
          </tbody>
        </table>
        <div class="signs">
          <div style="width:38%;"><div>បានឃើញ និងឯកភាព</div><div style="font-weight:700;margin-top:4px;">នាយកសាលា</div><div style="height:50px;"></div><div style="font-weight:700;">${esc(s.principalName || '................................')}</div></div>
          <div style="width:38%;"><div>អ្នកធ្វើរបាយការណ៍</div><div style="height:56px;"></div><div style="font-weight:700;">${esc(s.teacherName || '................................')}</div></div>
        </div>
      </div></body></html>`;
    openSuitePrint(html, 1100, 820);
  };

  // --- Modals: Create/Edit Classroom, Add Student to Class, Transfer Students ---
  window.smsOpenClassroomModal = function (clsId) {
    ensureSuiteData();
    const cls = clsId ? appData.classrooms.find(c => c.id === clsId) : null;
    openSuiteModal(`
      <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
        <h3 style="font-family:var(--font-moul);font-size:1.05rem;color:var(--accent-dark);margin:0;">
          <i class="fas fa-chalkboard-user official-icon"></i>${cls ? 'កែសម្រួលព័ត៌មានថ្នាក់រៀន' : 'បង្កើតថ្នាក់រៀនថ្មី'}
        </h3>
        <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsSuiteCloseModal()"><i class="fas fa-xmark"></i></button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:16px;">
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">កម្រិតថ្នាក់ *</label>
          <select id="cls-m-grade" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            ${GRADES_LIST.map(g => `<option value="${g}" ${(cls ? cls.grade : 'ថ្នាក់ទី ១') === g ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ឈ្មោះថ្នាក់ (ឧ. ១ក, ៧ខ, ១២គ) *</label>
          <input type="text" id="cls-m-name" value="${esc(cls ? cls.className : '')}" placeholder="ឧ. ១ក" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">លេខបន្ទប់ (ឧ. បន្ទប់ E1) *</label>
          <input type="text" id="cls-m-room" value="${esc(cls ? cls.room : '')}" placeholder="ឧ. បន្ទប់ E1" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">គ្រូបន្ទុកថ្នាក់</label>
          <input type="text" id="cls-m-teacher" value="${esc(cls ? cls.teacher : (appData.settings?.teacherName || ''))}" placeholder="ឈ្មោះគ្រូបន្ទុកថ្នាក់" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">វេនសិក្សា</label>
          <select id="cls-m-shift" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            ${['ពេញមួយថ្ងៃ', 'ពេលព្រឹក', 'ពេលរសៀល'].map(sh => `<option value="${sh}" ${(cls ? cls.shift : 'ពេញមួយថ្ងៃ') === sh ? 'selected' : ''}>${sh}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ចំនួនសិស្សអតិបរមា (កៅអី)</label>
          <input type="number" id="cls-m-cap" value="${esc(cls ? cls.capacity : 40)}" min="5" max="120" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="window.smsSuiteCloseModal()">បោះបង់</button>
        <button type="button" class="btn btn-primary" onclick="window.smsSaveClassroom('${esc(clsId || '')}')"><i class="fas fa-floppy-disk official-icon"></i>រក្សាទុកថ្នាក់រៀន</button>
      </div>
    `);
  };

  window.smsSaveClassroom = function (clsId) {
    ensureSuiteData();
    const grade = (document.getElementById('cls-m-grade')?.value || '').trim();
    const className = (document.getElementById('cls-m-name')?.value || '').trim();
    const room = (document.getElementById('cls-m-room')?.value || '').trim();
    const teacher = (document.getElementById('cls-m-teacher')?.value || '').trim();
    const shift = (document.getElementById('cls-m-shift')?.value || 'ពេញមួយថ្ងៃ').trim();
    const capacity = parseInt(document.getElementById('cls-m-cap')?.value || '40', 10) || 40;

    if (!className || !room) {
      if (typeof showToast === 'function') showToast('សូមបញ្ចូលឈ្មោះថ្នាក់ និងលេខបន្ទប់!', true);
      return;
    }

    if (clsId) {
      const cls = appData.classrooms.find(c => c.id === clsId);
      if (cls) {
        const oldLbl = getClassLabel(cls);
        cls.grade = grade;
        cls.className = className;
        cls.room = room;
        cls.teacher = teacher;
        cls.shift = shift;
        cls.capacity = capacity;
        // Update all students currently assigned to this classroom
        (appData.students || []).forEach(st => {
          if (roomLabel(st) === oldLbl) {
            st.grade = grade;
            st.className = className;
            st.room = room;
          }
        });
      }
    } else {
      const newCls = {
        id: `CLS_${Date.now().toString(36)}`,
        grade, className, room, teacher, shift, capacity,
      };
      appData.classrooms.push(newCls);
      _selectedClassId = newCls.id;
    }

    appData.classrooms.sort((a, b) => cmpClass(getClassLabel(a), getClassLabel(b)));
    if (typeof saveData === 'function') saveData();
    closeSuiteModal();
    if (typeof showToast === 'function') showToast(`បានរក្សាទុកថ្នាក់ ${className} (${room}) ដោយជោគជ័យ!`);
    renderClassroomManagement();
  };

  window.smsDeleteClassroom = function (clsId) {
    ensureSuiteData();
    const cls = appData.classrooms.find(c => c.id === clsId);
    if (!cls) return;
    const count = getStudentsInClass(cls).length;
    if (count > 0) {
      if (typeof showToast === 'function') showToast(`ថ្នាក់ ${getClassLabel(cls)} មានសិស្ស ${count} នាក់ — សូមផ្ទេរសិស្សចេញជាមុនសិន!`, true);
      return;
    }
    if (!confirm(`តើអ្នកចង់លុបថ្នាក់ ${getClassLabel(cls)} មែនទេ?`)) return;
    appData.classrooms = appData.classrooms.filter(c => c.id !== clsId);
    if (_selectedClassId === clsId) _selectedClassId = appData.classrooms[0]?.id || '';
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast(`បានលុបថ្នាក់ ${getClassLabel(cls)}!`);
    renderClassroomManagement();
  };

  window.smsOpenAddStudentToClassModal = function (preClsId) {
    ensureSuiteData();
    // Auto-compute next Student ID
    let maxNum = 0;
    (appData.students || []).forEach(st => {
      const n = parseInt(String(st.studentId || '').replace(/\D+/g, ''), 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    });
    const nextCode = String(maxNum + 1).padStart(4, '0');
    const addresses = Array.isArray(window.smsKpcAddresses) ? window.smsKpcAddresses : [];
    const targetId = preClsId || _selectedClassId || (appData.classrooms[0]?.id || '');

    openSuiteModal(`
      <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
        <h3 style="font-family:var(--font-moul);font-size:1.05rem;color:var(--accent-dark);margin:0;">
          <i class="fas fa-user-plus official-icon"></i>បន្ថែមសិស្សថ្មីចូលតាមថ្នាក់រៀន
        </h3>
        <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsSuiteCloseModal()"><i class="fas fa-xmark"></i></button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:11px;margin-bottom:16px;">
        <div style="grid-column:1 / -1;">
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ជ្រើសរើសថ្នាក់រៀន *</label>
          <select id="addst-class" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;font-weight:600;">
            ${appData.classrooms.map(c => `<option value="${esc(c.id)}" ${c.id === targetId ? 'selected' : ''}>${esc(c.grade)} — ${esc(getClassLabel(c))}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">អត្តលេខសិស្ស *</label>
          <input type="text" id="addst-code" value="${esc(nextCode)}" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ភេទ *</label>
          <select id="addst-gender" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            <option value="ប្រុស">ប្រុស</option>
            <option value="ស្រី">ស្រី</option>
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">គោត្តនាម-នាម (ខ្មែរ) *</label>
          <input type="text" id="addst-namekh" placeholder="ឧ. សុខ ដារ៉ា" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ឈ្មោះអង់គ្លេស (Latin)</label>
          <input type="text" id="addst-nameen" placeholder="e.g. Sok Dara" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ថ្ងៃខែឆ្នាំកំណើត</label>
          <input type="date" id="addst-dob" value="2012-05-15" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">លេខទូរស័ព្ទអាណាព្យាបាល</label>
          <input type="text" id="addst-phone" placeholder="012 345 678" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ឈ្មោះឪពុក/អាណាព្យាបាល</label>
          <input type="text" id="addst-parent" placeholder="ឈ្មោះអាណាព្យាបាល" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">អាសយដ្ឋានបច្ចុប្បន្ន (ក្រសួងមហាផ្ទៃ)</label>
          <select id="addst-addr" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            ${addresses.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="window.smsSuiteCloseModal()">បោះបង់</button>
        <button type="button" class="btn btn-primary" onclick="window.smsSaveNewStudentToClass()"><i class="fas fa-user-check official-icon"></i>បញ្ចូលសិស្សទៅក្នុងថ្នាក់</button>
      </div>
    `);
  };

  window.smsSaveNewStudentToClass = function () {
    ensureSuiteData();
    const clsId = document.getElementById('addst-class')?.value || '';
    const cls = appData.classrooms.find(c => c.id === clsId);
    const code = (document.getElementById('addst-code')?.value || '').trim();
    const nameKh = (document.getElementById('addst-namekh')?.value || '').trim();
    const nameEn = (document.getElementById('addst-nameen')?.value || '').trim();
    const gender = document.getElementById('addst-gender')?.value || 'ប្រុស';
    const dob = document.getElementById('addst-dob')?.value || '2012-01-01';
    const phone = (document.getElementById('addst-phone')?.value || '').trim();
    const parentName = (document.getElementById('addst-parent')?.value || '').trim();
    const address = document.getElementById('addst-addr')?.value || 'ភូមិទី៧ សង្កាត់កំពង់ចាម ក្រុងកំពង់ចាម ខេត្តកំពង់ចាម';

    if (!cls || !code || !nameKh) {
      if (typeof showToast === 'function') showToast('សូមបំពេញ ថ្នាក់ អត្តលេខ និងឈ្មោះសិស្ស!', true);
      return;
    }

    const sid = `STU_${Date.now().toString(36)}_${code}`;
    appData.students.push({
      id: sid,
      studentId: code,
      nameKh,
      nameEn,
      gender,
      dob,
      grade: cls.grade,
      className: cls.className,
      room: cls.room,
      phone,
      address,
      fromSchool: (appData.settings && appData.settings.schoolName) || 'សាលាក្នុងខេត្តកំពង់ចាម',
      photo: '',
      parents: { fatherName: parentName, fatherPhone: phone, motherName: '', motherPhone: '', address },
    });

    if (typeof saveData === 'function') saveData();
    closeSuiteModal();
    if (typeof showToast === 'function') showToast(`បានបន្ថែមសិស្ស ${nameKh} ទៅក្នុងថ្នាក់ ${getClassLabel(cls)}!`);
    renderClassroomManagement();
  };

  window.smsOpenTransferStudentsModal = function () {
    ensureSuiteData();
    if (appData.classrooms.length < 2) {
      if (typeof showToast === 'function') showToast('ត្រូវមានយ៉ាងតិច ២ ថ្នាក់ដើម្បីផ្ទេរសិស្ស!', true);
      return;
    }
    const fromId = appData.classrooms[0].id;
    const toId = appData.classrooms[1].id;
    openSuiteModal(`
      <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <h3 style="font-family:var(--font-moul);font-size:1.05rem;color:var(--accent-dark);margin:0;">
          <i class="fas fa-right-left official-icon"></i>ផ្ទេរសិស្សប្តូរថ្នាក់រៀន
        </h3>
        <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsSuiteCloseModal()"><i class="fas fa-xmark"></i></button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ពីថ្នាក់ (ប្រភព)</label>
          <select id="tr-from-cls" onchange="window.smsRefreshTransferList()" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            ${appData.classrooms.map(c => `<option value="${esc(c.id)}" ${c.id === fromId ? 'selected' : ''}>${esc(c.grade)} — ${esc(getClassLabel(c))}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ទៅថ្នាក់ថ្មី (គោលដៅ)</label>
          <select id="tr-to-cls" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            ${appData.classrooms.map(c => `<option value="${esc(c.id)}" ${c.id === toId ? 'selected' : ''}>${esc(c.grade)} — ${esc(getClassLabel(c))}</option>`).join('')}
          </select>
        </div>
      </div>
      <div id="tr-student-checklist" style="max-height:260px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:14px;"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="window.smsSuiteCloseModal()">បោះបង់</button>
        <button type="button" class="btn btn-primary" onclick="window.smsExecuteTransferStudents()"><i class="fas fa-right-left official-icon"></i>ផ្ទេរសិស្សដែលបានជ្រើស</button>
      </div>
    `);
    window.smsRefreshTransferList();
  };

  window.smsRefreshTransferList = function () {
    const box = document.getElementById('tr-student-checklist');
    const fromId = document.getElementById('tr-from-cls')?.value || '';
    const cls = appData.classrooms.find(c => c.id === fromId);
    if (!box || !cls) return;
    const list = getStudentsInClass(cls);
    if (!list.length) {
      box.innerHTML = `<div style="text-align:center;color:var(--text-secondary);padding:16px;">មិនមានសិស្សក្នុងថ្នាក់នេះទេ</div>`;
      return;
    }
    box.innerHTML = list.map(st => `
      <label style="display:flex;align-items:center;gap:8px;padding:5px 6px;border-bottom:1px solid var(--border);cursor:pointer;font-size:0.84rem;">
        <input type="checkbox" class="tr-st-chk" value="${esc(st.id)}" style="width:16px;height:16px;">
        <span><strong>${esc(st.studentId)}</strong> — ${esc(st.nameKh)} (${esc(st.gender)})</span>
      </label>`).join('');
  };

  window.smsExecuteTransferStudents = function () {
    const toId = document.getElementById('tr-to-cls')?.value || '';
    const toCls = appData.classrooms.find(c => c.id === toId);
    const checked = Array.from(document.querySelectorAll('.tr-st-chk:checked')).map(el => el.value);
    if (!toCls || checked.length === 0) {
      if (typeof showToast === 'function') showToast('សូមជ្រើសរើសសិស្សយ៉ាងតិច ១ នាក់!', true);
      return;
    }
    const idSet = new Set(checked);
    (appData.students || []).forEach(st => {
      if (idSet.has(st.id)) {
        st.grade = toCls.grade;
        st.className = toCls.className;
        st.room = toCls.room;
      }
    });
    if (typeof saveData === 'function') saveData();
    closeSuiteModal();
    if (typeof showToast === 'function') showToast(`បានផ្ទេរសិស្ស ${checked.length} នាក់ ទៅថ្នាក់ ${getClassLabel(toCls)}!`);
    renderClassroomManagement();
  };

  // ============================================================================
  // MODULE 2: សំណើសុំច្បាប់សិស្ស (`leave-requests`)
  // ============================================================================
  function renderLeaveRequests() {
    ensureSuiteData();
    const mc = document.getElementById('main-content');
    if (!mc) return;

    const all = appData.leaveRequests || [];
    const pendingCnt = all.filter(r => r.status === 'pending').length;
    const approvedCnt = all.filter(r => r.status === 'approved').length;
    const rejectedCnt = all.filter(r => r.status === 'rejected').length;

    const filtered = all.filter(r => {
      if (_leaveFilterStatus !== 'all' && r.status !== _leaveFilterStatus) return false;
      if (_leaveFilterClass && r.classLabel !== _leaveFilterClass) return false;
      return true;
    }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const badge = (st) => {
      if (st === 'approved') return `<span style="padding:3px 9px;border-radius:999px;background:#ECFDF5;color:#047857;font-weight:700;font-size:0.74rem;"><i class="fas fa-circle-check"></i> អនុម័ត</span>`;
      if (st === 'rejected') return `<span style="padding:3px 9px;border-radius:999px;background:#FEF2F2;color:#B91C1C;font-weight:700;font-size:0.74rem;"><i class="fas fa-circle-xmark"></i> បដិសេធ</span>`;
      return `<span style="padding:3px 9px;border-radius:999px;background:#FFFBEB;color:#B45309;font-weight:700;font-size:0.74rem;"><i class="fas fa-clock"></i> រង់ចាំអនុម័ត</span>`;
    };

    mc.innerHTML = `
      <div class="page-header">
        <h2 class="page-title"><i class="fas fa-file-signature official-icon" style="color:var(--accent);"></i>សំណើសុំច្បាប់សិស្ស (Leave Approval Workflow)</h2>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary" onclick="window.smsPrintLeaveRegister()"><i class="fas fa-print official-icon"></i>ព្រីនបញ្ជីសុំច្បាប់ (A4)</button>
          <button type="button" class="btn btn-primary" onclick="window.smsOpenLeaveModal()"><i class="fas fa-plus official-icon"></i>បង្កើតសំណើសុំច្បាប់ថ្មី</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;margin-bottom:14px;">
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #1E3A8A;">
          <div style="font-size:0.78rem;color:var(--text-secondary);">សំណើសរុប</div>
          <div style="font-size:1.3rem;font-weight:800;color:#1E3A8A;">${khNum(all.length)}</div>
        </div>
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #D97706;">
          <div style="font-size:0.78rem;color:var(--text-secondary);">រង់ចាំអនុម័ត</div>
          <div style="font-size:1.3rem;font-weight:800;color:#B45309;">${khNum(pendingCnt)}</div>
        </div>
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #059669;">
          <div style="font-size:0.78rem;color:var(--text-secondary);">បានអនុម័ត (ភ្ជាប់វត្តមាន P)</div>
          <div style="font-size:1.3rem;font-weight:800;color:#059669;">${khNum(approvedCnt)}</div>
        </div>
        <div class="shell-card" style="padding:12px 16px;border-left:4px solid #DC2626;">
          <div style="font-size:0.78rem;color:var(--text-secondary);">បានបដិសេធ</div>
          <div style="font-size:1.3rem;font-weight:800;color:#DC2626;">${khNum(rejectedCnt)}</div>
        </div>
      </div>

      <div class="shell-card" style="margin-bottom:14px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${[['all', 'ទាំងអស់'], ['pending', 'រង់ចាំអនុម័ត'], ['approved', 'បានអនុម័ត'], ['rejected', 'បានបដិសេធ']].map(([k, l]) =>
            `<button type="button" class="btn ${_leaveFilterStatus === k ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="window.smsFilterLeaveStatus('${k}')">${l}</button>`
          ).join('')}
        </div>
        <select onchange="window.smsFilterLeaveClass(this.value)" style="padding:7px 12px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
          <option value="">គ្រប់ថ្នាក់ទាំងអស់</option>
          ${appData.classrooms.map(c => { const l = getClassLabel(c); return `<option value="${esc(l)}" ${_leaveFilterClass === l ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}
        </select>
      </div>

      <div class="shell-card">
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>ល.រ</th><th>សិស្ស</th><th>ថ្នាក់ / បន្ទប់</th><th>ប្រភេទច្បាប់</th><th>កាលបរិច្ឆេទឈប់</th><th>មូលហេតុ</th><th>ស្ថានភាព</th><th>សកម្មភាព</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="8" style="text-align:center;padding:26px;color:var(--text-secondary);"><i class="fas fa-inbox official-icon"></i>មិនទាន់មានសំណើសុំច្បាប់នៅឡើយទេ</td></tr>`
                : filtered.map((r, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td style="text-align:left;"><strong>${esc(r.studentName)}</strong><div style="font-size:0.74rem;color:var(--text-secondary);">${esc(r.studentCode)} · ${esc(r.phone || '')}</div></td>
                    <td><span class="room-pill">${esc(r.classLabel)}</span></td>
                    <td>${esc(r.leaveType)}</td>
                    <td style="white-space:nowrap;">${esc(r.startDate)} → ${esc(r.endDate)}<div style="font-size:0.72rem;color:var(--text-secondary);">${esc(r.sessionLabel || 'ពេញថ្ងៃ')}</div></td>
                    <td style="text-align:left;max-width:210px;">${esc(r.reason)}</td>
                    <td>${badge(r.status)}</td>
                    <td style="white-space:nowrap;">
                      ${r.status === 'pending' ? `
                        <button type="button" class="btn btn-primary btn-sm" style="background:#059669;" onclick="window.smsApproveLeave('${esc(r.id)}')" title="អនុម័ត និងកត់ត្រា P ស្វ័យប្រវត្តិ"><i class="fas fa-check"></i></button>
                        <button type="button" class="btn btn-secondary btn-sm" style="color:var(--danger);" onclick="window.smsRejectLeave('${esc(r.id)}')" title="បដិសេធ"><i class="fas fa-xmark"></i></button>
                      ` : ''}
                      <button type="button" class="btn btn-secondary btn-sm" style="color:var(--danger);" onclick="window.smsDeleteLeave('${esc(r.id)}')" title="លុប"><i class="fas fa-trash"></i></button>
                    </td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  window.smsFilterLeaveStatus = function (st) { _leaveFilterStatus = st; renderLeaveRequests(); };
  window.smsFilterLeaveClass = function (cls) { _leaveFilterClass = cls; renderLeaveRequests(); };

  window.smsOpenLeaveModal = function () {
    ensureSuiteData();
    const today = new Date().toISOString().slice(0, 10);
    const firstCls = appData.classrooms[0];
    const firstLbl = firstCls ? getClassLabel(firstCls) : '';
    openSuiteModal(`
      <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <h3 style="font-family:var(--font-moul);font-size:1.05rem;color:var(--accent-dark);margin:0;">
          <i class="fas fa-file-signature official-icon"></i>បង្កើតសំណើសុំច្បាប់សិស្ស
        </h3>
        <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsSuiteCloseModal()"><i class="fas fa-xmark"></i></button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:11px;margin-bottom:14px;">
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ថ្នាក់រៀន *</label>
          <select id="lv-class" onchange="window.smsPopulateLeaveStudents()" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            ${appData.classrooms.map(c => { const l = getClassLabel(c); return `<option value="${esc(l)}" ${l === firstLbl ? 'selected' : ''}>${esc(c.grade)} — ${esc(l)}</option>`; }).join('')}
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ឈ្មោះសិស្ស *</label>
          <select id="lv-student" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;"></select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ប្រភេទច្បាប់</label>
          <select id="lv-type" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            <option value="ច្បាប់ឈឺ (Sick Leave)">ច្បាប់ឈឺ (Sick Leave)</option>
            <option value="ធុរៈគ្រួសារ (Family Leave)">ធុរៈគ្រួសារ (Family Leave)</option>
            <option value="បេសកកម្ម/ប្រឡង (Official)">បេសកកម្ម/ប្រឡង (Official)</option>
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">វេនឈប់</label>
          <select id="lv-session" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            <option value="both">ពេញមួយថ្ងៃ (ព្រឹក & រសៀល)</option>
            <option value="morning">វេនព្រឹក</option>
            <option value="afternoon">វេនរសៀល</option>
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ចាប់ពីថ្ងៃ *</label>
          <input type="date" id="lv-start" value="${today}" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ដល់ថ្ងៃ *</label>
          <input type="date" id="lv-end" value="${today}" style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div style="grid-column:1 / -1;">
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">មូលហេតុលម្អិត *</label>
          <textarea id="lv-reason" rows="2" placeholder="ឧ. គ្រុនក្តៅ មានលិខិតបញ្ជាក់ពីអាណាព្យាបាល..." style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;"></textarea>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="window.smsSuiteCloseModal()">បោះបង់</button>
        <button type="button" class="btn btn-primary" onclick="window.smsSaveLeaveRequest()"><i class="fas fa-paper-plane official-icon"></i>បញ្ជូនសំណើសុំច្បាប់</button>
      </div>
    `);
    window.smsPopulateLeaveStudents();
  };

  window.smsPopulateLeaveStudents = function () {
    const clsLbl = document.getElementById('lv-class')?.value || '';
    const sel = document.getElementById('lv-student');
    if (!sel) return;
    const list = (appData.students || []).filter(st => roomLabel(st) === clsLbl);
    sel.innerHTML = list.length
      ? list.map(st => `<option value="${esc(st.id)}">${esc(st.studentId)} — ${esc(st.nameKh)}</option>`).join('')
      : `<option value="">មិនមានសិស្សក្នុងថ្នាក់នេះ</option>`;
  };

  window.smsSaveLeaveRequest = function () {
    ensureSuiteData();
    const stId = document.getElementById('lv-student')?.value || '';
    const st = (appData.students || []).find(s => s.id === stId);
    const startDate = document.getElementById('lv-start')?.value || '';
    const endDate = document.getElementById('lv-end')?.value || startDate;
    const session = document.getElementById('lv-session')?.value || 'both';
    const leaveType = document.getElementById('lv-type')?.value || 'ច្បាប់ឈឺ';
    const reason = (document.getElementById('lv-reason')?.value || '').trim();
    if (!st || !startDate || !reason) {
      if (typeof showToast === 'function') showToast('សូមជ្រើសរើសសិស្ស កាលបរិច្ឆេទ និងមូលហេតុ!', true);
      return;
    }
    const sessLbl = session === 'morning' ? 'វេនព្រឹក' : (session === 'afternoon' ? 'វេនរសៀល' : 'ពេញថ្ងៃ');
    appData.leaveRequests.push({
      id: `LV_${Date.now().toString(36)}`,
      studentId: st.id,
      studentCode: st.studentId || st.id,
      studentName: st.nameKh || '',
      classLabel: roomLabel(st),
      phone: (st.parents && (st.parents.fatherPhone || st.parents.motherPhone)) || st.phone || '',
      leaveType,
      startDate,
      endDate: endDate >= startDate ? endDate : startDate,
      session,
      sessionLabel: sessLbl,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    if (typeof saveData === 'function') saveData();
    closeSuiteModal();
    if (typeof showToast === 'function') showToast('បានបង្កើតសំណើសុំច្បាប់រួចរាល់!');
    renderLeaveRequests();
  };

  window.smsApproveLeave = function (id) {
    ensureSuiteData();
    const req = appData.leaveRequests.find(r => r.id === id);
    if (!req) return;
    req.status = 'approved';
    req.approvedAt = new Date().toISOString();
    // Auto-mark 'permission' in appData.attendance for every date in [startDate..endDate]
    const d1 = new Date(req.startDate + 'T00:00:00');
    const d2 = new Date((req.endDate || req.startDate) + 'T00:00:00');
    for (let d = new Date(d1); d <= d2; d.setDate(d.getDate() + 1)) {
      const iso = d.toISOString().slice(0, 10);
      if (!appData.attendance[iso]) appData.attendance[iso] = { morning: {}, afternoon: {} };
      if (req.session === 'morning' || req.session === 'both') appData.attendance[iso].morning[req.studentId] = 'permission';
      if (req.session === 'afternoon' || req.session === 'both') appData.attendance[iso].afternoon[req.studentId] = 'permission';
    }
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast(`បានអនុម័ត និងកត់ត្រា "សុំច្បាប់ (P)" ស្វ័យប្រវត្តិជូន ${req.studentName}!`);
    renderLeaveRequests();
  };

  window.smsRejectLeave = function (id) {
    ensureSuiteData();
    const req = appData.leaveRequests.find(r => r.id === id);
    if (!req) return;
    req.status = 'rejected';
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast(`បានបដិសេធសំណើសុំច្បាប់របស់ ${req.studentName}`);
    renderLeaveRequests();
  };

  window.smsDeleteLeave = function (id) {
    if (!confirm('តើអ្នកចង់លុបកំណត់ត្រាសំណើសុំច្បាប់នេះមែនទេ?')) return;
    appData.leaveRequests = (appData.leaveRequests || []).filter(r => r.id !== id);
    if (typeof saveData === 'function') saveData();
    renderLeaveRequests();
  };

  window.smsPrintLeaveRegister = function () {
    ensureSuiteData();
    const s = appData.settings || {};
    const list = appData.leaveRequests || [];
    const stText = { pending: 'រង់ចាំអនុម័ត', approved: 'អនុម័ត', rejected: 'បដិសេធ' };
    const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8">
      <title>បញ្ជីតាមដានសំណើសុំច្បាប់សិស្ស</title>
      <link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&family=Noto+Sans+Khmer:wght@400;600;700&display=swap" rel="stylesheet">
      <style>
        body{font-family:'Siemreap','Noto Sans Khmer',sans-serif;margin:0;padding:18px;background:#f4f6f9;color:#111;}
        .doc{max-width:297mm;margin:0 auto;background:#fff;padding:14mm;box-shadow:0 2px 16px rgba(0,0,0,.12);}
        h2{font-family:'Moul',serif;font-weight:400;text-align:center;color:#1E3A8A;font-size:15px;margin:6px 0 12px;}
        table{width:100%;border-collapse:collapse;font-size:12px;}
        th,td{border:1px solid #334155;padding:6px;text-align:center;}
        th{background:#EFF6FF;color:#1E3A8A;font-family:'Moul',serif;font-weight:400;font-size:11px;}
        td.left{text-align:left;}
        .print-bar{text-align:center;margin-bottom:10px;}
        .print-bar button{background:#1E3A8A;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:700;font-family:inherit;}
        @media print{body{background:#fff;padding:0;}.doc{box-shadow:none;padding:0;}.print-bar{display:none;}@page{size:A4 landscape;margin:10mm;}}
      </style></head><body>
      <div class="print-bar"><button onclick="window.print()">ព្រីន / រក្សាជា PDF (A4)</button></div>
      <div class="doc">
        ${officialHeader(`ឆ្នាំសិក្សា៖ ${esc(s.schoolYear || '២០២៥-២០២៦')}`)}
        <h2>បញ្ជីតាមដានការសុំច្បាប់ឈប់សម្រាករបស់សិស្ស</h2>
        <table>
          <thead><tr><th>ល.រ</th><th>អត្តលេខ</th><th>គោត្តនាម-នាម</th><th>ថ្នាក់/បន្ទប់</th><th>ប្រភេទច្បាប់</th><th>កាលបរិច្ឆេទ</th><th>មូលហេតុ</th><th>ស្ថានភាព</th></tr></thead>
          <tbody>
            ${list.length === 0 ? `<tr><td colspan="8">មិនមានទិន្នន័យ</td></tr>` : list.map((r, i) => `
              <tr><td>${i + 1}</td><td>${esc(r.studentCode)}</td><td class="left">${esc(r.studentName)}</td><td>${esc(r.classLabel)}</td><td>${esc(r.leaveType)}</td><td>${esc(r.startDate)} → ${esc(r.endDate)}</td><td class="left">${esc(r.reason)}</td><td><strong>${esc(stText[r.status] || r.status)}</strong></td></tr>`).join('')}
          </tbody>
        </table>
      </div></body></html>`;
    openSuitePrint(html, 1100, 820);
  };

  // ============================================================================
  // MODULE 3: កាលវិភាគសិក្សា & សេចក្តីជូនដំណឹង (`school-schedule`)
  // ============================================================================
  function getTimetableForClass(clsLabel) {
    if (!appData.timetables[clsLabel]) {
      const subNames = (appData.subjects || []).map(s => s.name);
      const fallback = subNames.length ? subNames : ['គណិតវិទ្យា', 'ភាសាខ្មែរ', 'រូបវិទ្យា', 'គីមីវិទ្យា', 'ជីវវិទ្យា', 'ភាសាអង់គ្លេស', 'ប្រវត្តិវិទ្យា', 'ភូមិវិទ្យា'];
      const grid = {};
      PERIODS_KM.forEach((p, pi) => {
        grid[p.key] = {};
        DAYS_KM.forEach((d, di) => {
          grid[p.key][d] = pi >= 5 && di === 5 ? '' : fallback[(pi * 3 + di) % fallback.length];
        });
      });
      appData.timetables[clsLabel] = grid;
    }
    return appData.timetables[clsLabel];
  }

  function renderSchoolSchedule() {
    ensureSuiteData();
    const mc = document.getElementById('main-content');
    if (!mc) return;

    if (!_selectedTimetableClass && appData.classrooms.length > 0) {
      _selectedTimetableClass = getClassLabel(appData.classrooms[0]);
    }

    mc.innerHTML = `
      <div class="page-header">
        <h2 class="page-title"><i class="fas fa-calendar-week official-icon" style="color:var(--accent);"></i>កាលវិភាគសិក្សា & សេចក្តីជូនដំណឹងសាលា</h2>
        <div class="page-actions">
          ${_schedTab === 'timetable'
            ? `<button type="button" class="btn btn-secondary" onclick="window.smsSaveCurrentTimetable()"><i class="fas fa-floppy-disk official-icon" style="color:var(--success);"></i>រក្សាទុកកាលវិភាគ</button>
               <button type="button" class="btn btn-primary" onclick="window.smsPrintClassTimetable()"><i class="fas fa-print official-icon"></i>ព្រីនកាលវិភាគផ្លូវការ (A4)</button>`
            : `<button type="button" class="btn btn-primary" onclick="window.smsOpenAnnouncementModal()"><i class="fas fa-bullhorn official-icon"></i>បង្កើតសេចក្តីជូនដំណឹងថ្មី</button>`}
        </div>
      </div>

      <div class="shell-card" style="margin-bottom:14px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn ${_schedTab === 'timetable' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="window.smsSwitchScheduleTab('timetable')"><i class="fas fa-table-cells official-icon"></i>កាលវិភាគសិក្សាតាមថ្នាក់</button>
          <button type="button" class="btn ${_schedTab === 'announcements' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="window.smsSwitchScheduleTab('announcements')"><i class="fas fa-bullhorn official-icon"></i>សេចក្តីជូនដំណឹង & ផ្សាយ Telegram (${(appData.announcements || []).length})</button>
        </div>
        ${_schedTab === 'timetable' ? `
          <select id="tt-class-sel" onchange="window.smsChangeTimetableClass(this.value)" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);font-family:inherit;font-weight:700;">
            ${appData.classrooms.map(c => { const l = getClassLabel(c); return `<option value="${esc(l)}" ${l === _selectedTimetableClass ? 'selected' : ''}>${esc(c.grade)} — ${esc(l)}</option>`; }).join('')}
          </select>` : ''}
      </div>

      <div id="sms-schedule-body"></div>
    `;

    if (_schedTab === 'timetable') renderTimetableEditor();
    else renderAnnouncementsBoard();
  }

  window.smsSwitchScheduleTab = function (t) { _schedTab = t; renderSchoolSchedule(); };
  window.smsChangeTimetableClass = function (lbl) { _selectedTimetableClass = lbl; renderTimetableEditor(); };

  function renderTimetableEditor() {
    const body = document.getElementById('sms-schedule-body');
    if (!body) return;
    const grid = getTimetableForClass(_selectedTimetableClass);
    const subjOpts = ['', ...(appData.subjects || []).map(s => s.name), 'កីឡា / អប់រំកាយ', 'ប្រជុំថ្នាក់', 'សិក្សាដោយខ្លួនឯង'];
    const uniqSubj = Array.from(new Set(subjOpts));

    body.innerHTML = `
      <div class="shell-card">
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th style="min-width:155px;">ម៉ោងសិក្សា</th>
                ${DAYS_KM.map(d => `<th>ថ្ងៃ${d}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${PERIODS_KM.map(p => `
                <tr>
                  <td style="font-weight:700;text-align:left;background:var(--bg-primary);white-space:nowrap;">
                    <span style="font-size:0.7rem;padding:2px 6px;border-radius:4px;background:${p.shift === 'ព្រឹក' ? '#EFF6FF' : '#FFFBEB'};color:${p.shift === 'ព្រឹក' ? '#1E3A8A' : '#B45309'};margin-right:4px;">${p.shift}</span>
                    ${esc(p.label)}
                  </td>
                  ${DAYS_KM.map(d => {
                    const val = (grid[p.key] && grid[p.key][d]) || '';
                    return `<td style="padding:4px;">
                      <select data-tt-p="${p.key}" data-tt-d="${d}" style="width:100%;padding:6px 5px;border-radius:6px;border:1px solid var(--border);font-size:0.78rem;font-family:inherit;background:var(--bg-secondary);color:var(--text-primary);">
                        ${uniqSubj.map(sn => `<option value="${esc(sn)}" ${sn === val ? 'selected' : ''}>${sn ? esc(sn) : '— ទំនេរ —'}</option>`).join('')}
                      </select>
                    </td>`;
                  }).join('')}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  window.smsSaveCurrentTimetable = function () {
    ensureSuiteData();
    const grid = getTimetableForClass(_selectedTimetableClass);
    document.querySelectorAll('select[data-tt-p]').forEach(sel => {
      const p = sel.getAttribute('data-tt-p');
      const d = sel.getAttribute('data-tt-d');
      if (!grid[p]) grid[p] = {};
      grid[p][d] = sel.value;
    });
    appData.timetables[_selectedTimetableClass] = grid;
    if (typeof saveData === 'function') saveData();
    if (typeof showToast === 'function') showToast(`បានរក្សាទុកកាលវិភាគថ្នាក់ ${_selectedTimetableClass}!`);
  };

  window.smsPrintClassTimetable = function () {
    window.smsSaveCurrentTimetable();
    const grid = getTimetableForClass(_selectedTimetableClass);
    const s = appData.settings || {};
    const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8">
      <title>កាលវិភាគសិក្សា — ${esc(_selectedTimetableClass)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Moul&family=Siemreap&family=Noto+Sans+Khmer:wght@400;600;700&display=swap" rel="stylesheet">
      <style>
        body{font-family:'Siemreap','Noto Sans Khmer',sans-serif;margin:0;padding:18px;background:#f4f6f9;color:#111;}
        .doc{max-width:297mm;margin:0 auto;background:#fff;padding:14mm;box-shadow:0 2px 16px rgba(0,0,0,.12);}
        h2{font-family:'Moul',serif;font-weight:400;text-align:center;color:#1E3A8A;font-size:15px;margin:6px 0 12px;}
        table{width:100%;border-collapse:collapse;font-size:12px;}
        th,td{border:1px solid #334155;padding:7px;text-align:center;}
        th{background:#EFF6FF;color:#1E3A8A;font-family:'Moul',serif;font-weight:400;font-size:11px;}
        .signs{display:flex;justify-content:space-between;margin-top:24px;font-size:12px;text-align:center;}
        .print-bar{text-align:center;margin-bottom:10px;}
        .print-bar button{background:#1E3A8A;color:#fff;border:none;padding:8px 18px;border-radius:8px;cursor:pointer;font-weight:700;font-family:inherit;}
        @media print{body{background:#fff;padding:0;}.doc{box-shadow:none;padding:0;}.print-bar{display:none;}@page{size:A4 landscape;margin:10mm;}}
      </style></head><body>
      <div class="print-bar"><button onclick="window.print()">ព្រីន / រក្សាជា PDF (A4 Landscape)</button></div>
      <div class="doc">
        ${officialHeader(`ថ្នាក់៖ ${esc(_selectedTimetableClass)} · ឆ្នាំសិក្សា ${esc(s.schoolYear || '២០២៥-២០២៦')}`)}
        <h2>កាលវិភាគសិក្សាប្រចាំសប្តាហ៍ — ថ្នាក់ ${esc(_selectedTimetableClass)}</h2>
        <table>
          <thead><tr><th>ម៉ោងសិក្សា</th>${DAYS_KM.map(d => `<th>ថ្ងៃ${d}</th>`).join('')}</tr></thead>
          <tbody>
            ${PERIODS_KM.map(p => `<tr><td style="font-weight:700;text-align:left;">${esc(p.label)}</td>${DAYS_KM.map(d => `<td>${esc((grid[p.key] && grid[p.key][d]) || '—')}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
        <div class="signs">
          <div style="width:38%;"><div>បានឃើញ និងឯកភាព</div><div style="font-weight:700;margin-top:4px;">នាយកសាលា</div><div style="height:48px;"></div><div style="font-weight:700;">${esc(s.principalName || '................................')}</div></div>
          <div style="width:38%;"><div>គ្រូបន្ទុកថ្នាក់</div><div style="height:54px;"></div><div style="font-weight:700;">${esc(s.teacherName || '................................')}</div></div>
        </div>
      </div></body></html>`;
    openSuitePrint(html, 1100, 820);
  };

  function renderAnnouncementsBoard() {
    const body = document.getElementById('sms-schedule-body');
    if (!body) return;
    const list = (appData.announcements || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const catStyle = (cat) => {
      if (cat === 'អាសន្ន') return 'background:#FEF2F2;color:#B91C1C;';
      if (cat === 'ថ្ងៃឈប់សម្រាក') return 'background:#ECFDF5;color:#047857;';
      if (cat === 'កាលវិភាគប្រឡង') return 'background:#FFFBEB;color:#B45309;';
      return 'background:#EFF6FF;color:#1E3A8A;';
    };
    body.innerHTML = list.length === 0
      ? `<div class="shell-card" style="text-align:center;padding:30px;color:var(--text-secondary);">មិនទាន់មានសេចក្តីជូនដំណឹងនៅឡើយទេ</div>`
      : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px;">
          ${list.map(a => `
            <div class="shell-card" style="padding:16px;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span style="padding:3px 10px;border-radius:999px;font-size:0.74rem;font-weight:700;${catStyle(a.category)}">${esc(a.category || 'ជូនដំណឹងទូទៅ')}</span>
                <span style="font-size:0.76rem;color:var(--text-secondary);"><i class="fas fa-calendar official-icon"></i>${esc(a.date || '')}</span>
              </div>
              <h4 style="font-family:var(--font-moul);font-size:0.92rem;color:var(--accent-dark);margin:0;">${esc(a.title)}</h4>
              <p style="font-size:0.84rem;color:var(--text-primary);line-height:1.65;margin:0;">${esc(a.content)}</p>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:10px;border-top:1px solid var(--border);">
                <button type="button" class="btn btn-primary btn-sm" onclick="window.smsBroadcastAnnouncementTelegram('${esc(a.id)}')"><i class="fab fa-telegram official-icon"></i>ផ្សាយទៅ Telegram</button>
                <button type="button" class="btn btn-secondary btn-sm" style="color:var(--danger);" onclick="window.smsDeleteAnnouncement('${esc(a.id)}')"><i class="fas fa-trash"></i></button>
              </div>
            </div>`).join('')}
        </div>`;
  }

  window.smsOpenAnnouncementModal = function () {
    const today = new Date().toISOString().slice(0, 10);
    openSuiteModal(`
      <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <h3 style="font-family:var(--font-moul);font-size:1.05rem;color:var(--accent-dark);margin:0;">
          <i class="fas fa-bullhorn official-icon"></i>បង្កើតសេចក្តីជូនដំណឹងសាលា
        </h3>
        <button type="button" class="btn btn-secondary btn-sm" onclick="window.smsSuiteCloseModal()"><i class="fas fa-xmark"></i></button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:11px;margin-bottom:14px;">
        <div style="grid-column:1 / -1;">
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ចំណងជើង *</label>
          <input type="text" id="ann-title" placeholder="ឧ. សេចក្តីជូនដំណឹងស្តីពីកាលបរិច្ឆេទប្រឡងឆមាសទី ១" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ប្រភេទ</label>
          <select id="ann-cat" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;">
            <option value="ជូនដំណឹងទូទៅ">ជូនដំណឹងទូទៅ</option>
            <option value="កាលវិភាគប្រឡង">កាលវិភាគប្រឡង</option>
            <option value="ថ្ងៃឈប់សម្រាក">ថ្ងៃឈប់សម្រាក</option>
            <option value="អាសន្ន">អាសន្ន</option>
          </select>
        </div>
        <div>
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">កាលបរិច្ឆេទ</label>
          <input type="date" id="ann-date" value="${today}" style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);">
        </div>
        <div style="grid-column:1 / -1;">
          <label style="display:block;font-size:0.82rem;font-weight:700;margin-bottom:4px;">ខ្លឹមសារសេចក្តីជូនដំណឹង *</label>
          <textarea id="ann-content" rows="4" placeholder="សរសេរខ្លឹមសារលម្អិត..." style="width:100%;padding:9px 10px;border-radius:8px;border:1px solid var(--border);font-family:inherit;"></textarea>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary" onclick="window.smsSuiteCloseModal()">បោះបង់</button>
        <button type="button" class="btn btn-primary" onclick="window.smsSaveAnnouncement()"><i class="fas fa-floppy-disk official-icon"></i>រក្សាទុកជូនដំណឹង</button>
      </div>
    `);
  };

  window.smsSaveAnnouncement = function () {
    ensureSuiteData();
    const title = (document.getElementById('ann-title')?.value || '').trim();
    const category = document.getElementById('ann-cat')?.value || 'ជូនដំណឹងទូទៅ';
    const date = document.getElementById('ann-date')?.value || new Date().toISOString().slice(0, 10);
    const content = (document.getElementById('ann-content')?.value || '').trim();
    if (!title || !content) {
      if (typeof showToast === 'function') showToast('សូមបំពេញចំណងជើង និងខ្លឹមសារ!', true);
      return;
    }
    appData.announcements.unshift({
      id: `ANN_${Date.now().toString(36)}`,
      title, category, date, content,
      createdBy: (typeof getAuth === 'function' && getAuth()?.username) || 'admin',
    });
    if (typeof saveData === 'function') saveData();
    closeSuiteModal();
    if (typeof showToast === 'function') showToast('បានបន្ថែមសេចក្តីជូនដំណឹងថ្មី!');
    renderSchoolSchedule();
  };

  window.smsDeleteAnnouncement = function (id) {
    if (!confirm('លុបសេចក្តីជូនដំណឹងនេះមែនទេ?')) return;
    appData.announcements = (appData.announcements || []).filter(a => a.id !== id);
    if (typeof saveData === 'function') saveData();
    renderSchoolSchedule();
  };

  window.smsBroadcastAnnouncementTelegram = async function (id) {
    ensureSuiteData();
    const a = (appData.announcements || []).find(x => x.id === id);
    if (!a) return;
    const chatId = (appData.settings && appData.settings.telegram && appData.settings.telegram.chatId) || '';
    if (!chatId) {
      if (typeof showToast === 'function') showToast('សូមបញ្ចូល Telegram Chat ID ក្នុងមុខងារ Telegram Bot ជាមុនសិន!', true);
      return;
    }
    const auth = typeof getAuth === 'function' ? getAuth() : null;
    const school = (appData.settings && appData.settings.schoolName) || 'SMS-Attendance';
    const customMessage = `📢 <b>${a.category}: ${a.title}</b>\n🏫 ${school}\n📅 ថ្ងៃទី៖ <code>${a.date}</code>\n\n${a.content}`;
    try {
      const res = await fetch('/api/telegram/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: auth?.username || '',
          passwordHash: auth?.passwordHash || '',
          chatId,
          customMessage,
        }),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof showToast === 'function') showToast('បានផ្សាយសេចក្តីជូនដំណឹងទៅ Telegram (@sms_scan_bot) ជោគជ័យ!');
      } else {
        if (typeof showToast === 'function') showToast(data.error || 'មិនអាចផ្ញើទៅ Telegram បានទេ', true);
      }
    } catch (e) {
      if (typeof showToast === 'function') showToast(e.message, true);
    }
  };

  // ============================================================================
  // REGISTER ROUTES
  // ============================================================================
  if (typeof routes === 'object' && routes) {
    routes['classroom-management'] = renderClassroomManagement;
    routes['leave-requests'] = renderLeaveRequests;
    routes['school-schedule'] = renderSchoolSchedule;
  }

  setTimeout(ensureSuiteData, 400);
})();
