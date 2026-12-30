/* ========================================================
   AUTHENTICATION (គ្រូម្នាក់ម្តង)
   ======================================================== */
const AUTH_KEY = 'sms_auth_v2';

// Hash សាមញ្ញ (មិនមែនសុវត្ថិភាពកម្រិតធនាគារ តែការពារមូលដ្ឋាន)
async function hashPassword(password) {
  const salt = 'classroom_salt_7a';
  if (window.crypto && crypto.subtle) {
    try {
      const enc = new TextEncoder();
      const data = enc.encode(password + salt);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch(e) {
      // Fallback below
    }
  }
  
  let hash = 0;
  const str = password + salt;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16);
}

function getAuth() {
  try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch(e) { return null; }
}

function saveAuth(auth) {
  try { localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); } catch(e) {}
}

function updateAuthLoggedIn(isLoggedIn) {
  const auth = getAuth();
  if (!auth) return;
  auth.loggedIn = !!isLoggedIn;
  saveAuth(auth);
}

// បង្ហាញ​អេក្រង់​ត្រឹមត្រូវ (signup ប្រសិនបើគ្មានគណនី, login បើមាន)
function initAuth() {
  // បំពេញ combo box ឆ្នាំសិក្សា (បើមាន)
  const yearSel = document.getElementById('su-year');
  if (yearSel && yearSel.tagName === 'SELECT' && !yearSel.options.length) {
    const now = new Date().getFullYear();
    yearSel.innerHTML = schoolYearOptionsHtml(toKhmerNum(`${now}-${now + 1}`));
  }
  const auth = getAuth();
  if (auth && auth.loggedIn) {
    // ត្រូវចងចាំ login រួចហើយ → ចូលទៅកម្មវិធីដោយស្វ័យប្រវត្តិ
    enterApp();
    return;
  }
  
  showLoginForm();
  
  if (auth && auth.username) {
    document.getElementById('login-welcome').textContent = `សូមស្វាគមន៍ត្រឡប់មកវិញ ${auth.teacherName || ''}`;
  } else {
    document.getElementById('login-welcome').textContent = `សូមស្វាគមន៍`;
  }
}

// Flip card៖ login = ផ្ទៃមុខ (front), sign up = ផ្ទៃក្រោយ (back)
function showLoginForm() {
  const flip = document.getElementById('auth-flip');
  if (flip) flip.classList.remove('flipped');
}

function showSignUpForm() {
  const flip = document.getElementById('auth-flip');
  if (flip) flip.classList.add('flipped');
}

function showProgressOverlay(text, speedMs, onComplete) {
  const overlay = document.getElementById('global-progress-overlay');
  const progressBar = overlay.querySelector('.circular-progress');
  const valueContainer = overlay.querySelector('.value-container');
  const textContainer = overlay.querySelector('.progress-text');
  
  textContainer.textContent = text;
  overlay.style.display = 'flex';
  overlay.offsetHeight; // Force reflow
  overlay.classList.add('active');

  let progressValue = 0;
  let progress = setInterval(async () => {
    progressValue++;
    valueContainer.textContent = `${progressValue}%`;
    progressBar.style.background = `conic-gradient(#3b82f6 ${progressValue * 3.6}deg, #334155 ${progressValue * 3.6}deg)`;

    if (progressValue === 100) {
      clearInterval(progress);
      if (onComplete) await onComplete();
      
      overlay.classList.remove('active');
      setTimeout(() => {
        overlay.style.display = 'none';
      }, 300);
    }
  }, speedMs);
}

/* ថ្នាក់ទី (៧–១២) + ប្រភេទថ្នាក់ (ក–ច) — បំបែក/ផ្គុំ className ដែលនៅតែជាខ្សែអក្សរតែមួយ (ឧ. "៧ក") */
const CLASS_GRADES = ['៧', '៨', '៩', '១០', '១១', '១២'];
const CLASS_SECTIONS = ['ក', 'ខ', 'គ', 'ឃ', 'ង', 'ច', 'A', 'B', 'C', 'D', 'E', 'F'];
// បំបែក className ដែលមានស្រាប់ → {grade, section} ដើម្បីជ្រើសមុននៅក្នុង select
function splitClassName(cn) {
  const raw = (cn || '').trim();
  const m = raw.match(/^([០-៩\d]+)\s*(.*)$/); // លេខនាំមុខ = ថ្នាក់ទី, ផ្នែកនៅសល់ = ប្រភេទ
  let grade = m ? m[1] : '';
  let section = (m ? m[2] : raw).trim();
  grade = grade.replace(/[0-9]/g, d => '០១២៣៤៥៦៧៨៩'[+d]); // លេខអារ៉ាប់ → លេខខ្មែរ
  return {
    grade: CLASS_GRADES.includes(grade) ? grade : '',
    section: CLASS_SECTIONS.includes(section.toUpperCase()) ? section.toUpperCase() : (CLASS_SECTIONS.includes(section) ? section : '')
  };
}
function classGradeOptionsHtml(sel) {
  return '<option value="">—</option>' + CLASS_GRADES.map(g => `<option value="${g}"${g === sel ? ' selected' : ''}>${g}</option>`).join('');
}
function classSectionOptionsHtml(sel) {
  return '<option value="">—</option>' + CLASS_SECTIONS.map(s => `<option value="${s}"${s === sel ? ' selected' : ''}>${s}</option>`).join('');
}

async function handleSignUp() {
  const teacher = document.getElementById('su-teacher').value.trim();
  const gender = document.getElementById('su-teacher-gender').value;
  const school = document.getElementById('su-school').value.trim();
  const presetKey = document.getElementById('su-class-grade').value; // ឧ. "7", "11-sci"
  const sectionVal = document.getElementById('su-class-section').value;
  const gradeVal = PRESET_KEY_TO_GRADE[presetKey] || ''; // លេខ​ថ្នាក់​ខ្មែរ សម្រាប់​ឈ្មោះ​ថ្នាក់
  const className = (gradeVal + sectionVal).trim(); // ឧ. "៧ក"
  const year = document.getElementById('su-year').value.trim();
  const username = document.getElementById('su-username').value.trim();
  const password = document.getElementById('su-password').value;
  const password2 = document.getElementById('su-password2').value;

  if (!gradeVal || !sectionVal) { showToast('សូមជ្រើសរើសថ្នាក់ទី និងប្រភេទថ្នាក់', true); return; }
  if (password.length < 4) { showToast('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួ', true); return; }
  if (password !== password2) { showToast('ពាក្យសម្ងាត់មិនត្រូវគ្នា', true); return; }

  showProgressOverlay('កំពុងបង្កើតគណនី...', 20, async () => {
    try {
      const passwordHash = await hashPassword(password);
      
      // ផ្ទុក​តារាង​មុខវិជ្ជា​ផ្លូវការ (ក្រសួងអប់រំ) តាម​ថ្នាក់​ដែល​ជ្រើសរើស ដើម្បី​កុំ​ឲ្យ​យឺត​ក្នុង​ការ​កំណត់
      const presetSubjects = (MOEYS_SUBJECT_PRESETS[presetKey] || []).map(s => ({
        name: s.name, maxScore: s.maxScore, coefficient: s.coefficient, inSemester: s.inSemester !== false
      }));

      try {
        const freshAppData = getDefaultAppData();
        if (presetSubjects.length) freshAppData.subjects = presetSubjects;
        const role = 'user';
        const res = await fetchWithTimeout('/api/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, passwordHash, teacherName: teacher, role, appData: freshAppData }),
          timeout: 10000
        });
        const data = await res.json();
        if (!res.ok) {
          const errMsg = data.error || 'បរាជ័យក្នុងការបង្កើតគណនី';
          if (errMsg.toLowerCase().includes('internal server error')) {
            alert('បញ្ហាពី Server: ' + errMsg + '\n(មានន័យថា Railway របស់អ្នកអត់ទាន់មាន MongoDB ទេ!)');
          } else {
            alert('បញ្ហាពី Server: ' + errMsg);
          }
          showToast('❌ ' + errMsg, true);
          return;
        }
      } catch (e) {
        console.warn('Server/Network Error (Signup): ' + e.message);
        showToast('បម្រុងទុក: បង្កើតគណនី (Offline Mode)', true);
        // Continue to save locally
      }

      saveAuth({ username, passwordHash, teacherName: teacher, role: 'user', loggedIn: true });

      // Override global appData with a fresh copy to guarantee no old data carries over
      appData = getDefaultAppData();
      appData.settings.teacherName = teacher;
      appData.settings.teacherGender = gender;
      appData.settings.schoolName = school;
      appData.settings.className = className;
      appData.settings.schoolYear = year;
      // កំណត់ខែ​ឆមាស​ស្វ័យប្រវត្តិ​តាម​ឆ្នាំ​សិក្សា​ដែល​ជ្រើស​ពេល​បង្កើត​គណនី
      const semMonths = defaultSemesterMonths(year);
      appData.settings.sem1Start = semMonths.sem1Start;
      appData.settings.sem1End = semMonths.sem1End;
      appData.settings.sem2Start = semMonths.sem2Start;
      appData.settings.sem2End = semMonths.sem2End;
      if (presetSubjects.length) appData.subjects = presetSubjects.map(s => ({ ...s }));
      saveData(); // This explicitly saves the fresh data to the NEW user's storage key

      showToast('✅ បង្កើតគណនីដោយជោគជ័យ');
      enterApp();
      setTimeout(() => navigate('settings'), 300);
    } catch (err) {
      console.error(err);
      alert('មានបញ្ហា (Error): ' + err.message + '\nសូមសាកល្បងប្រើលើ localhost ឬ https');
      showToast('❌ បរាជ័យក្នុងការបង្កើតគណនី', true);
    }
  });
}

async function handleLogin() {
  const username = document.getElementById('li-username').value.trim();
  const password = document.getElementById('li-password').value;
  const auth = getAuth();
  const errEl = document.getElementById('login-error');

  showProgressOverlay('កំពុងចូល...', 10, async () => {
    try {
      const passwordHash = await hashPassword(password);
      try {
        const res = await fetchWithTimeout('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, passwordHash }),
          timeout: 10000
        });
        const data = await res.json();
        if (res.ok && data.success) {
          saveAuth({ username, passwordHash, loggedIn: true, role: data.role, ownerId: data.ownerId || null, monitorName: data.monitorName || '' });
          let existingLocal = null;
          try {
            const rawLocal = localStorage.getItem(getStorageKey());
            if (rawLocal) existingLocal = JSON.parse(rawLocal);
          } catch (e) {}
          const merged = resolveLocalVsServerData(existingLocal, data.appData);
          appData = { ...getDefaultAppData(), ...(merged.data || {}) };
          migrateAppData();
          if (merged.winner === 'local') {
            // Re-hydrate Vercel serverless /tmp instance with user's newer saved local data
            lastServerSnapshot = JSON.stringify(appData);
            saveData(true);
          } else {
            lastServerSnapshot = JSON.stringify(data.appData || {});
            localStorage.setItem(getStorageKey(), JSON.stringify(appData));
          }
          errEl.style.display = 'none';
          showToast('✅ ចូលដោយជោគជ័យ');
          enterApp();
        } else {
          const errMsg = data.error || 'ឈ្មោះអ្នកប្រើ ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវ';
          alert('បញ្ហាពី Server: ' + errMsg);
          errEl.innerHTML = '<i class="fas fa-circle-exclamation official-icon"></i>' + escapeHtml(errMsg);
          errEl.style.display = 'block';
        }
      } catch (e) {
        alert('Server/Network Error (Login): ' + e.message);
        // Offline fallback
        const auth = getAuth();
        if (auth && username === auth.username && passwordHash === auth.passwordHash) {
          auth.loggedIn = true;
          saveAuth(auth);
          await loadData();
          errEl.style.display = 'none';
          showToast('✅ ចូលគណនី (Offline Mode)');
          enterApp();
        } else {
          errEl.innerHTML = '<i class="fas fa-circle-exclamation official-icon"></i>មិនអាចភ្ជាប់ទៅ Server (គ្មានទិន្នន័យ Offline ទេ)';
          errEl.style.display = 'block';
        }
      }
    } catch (err) {
      console.error(err);
      alert('មានបញ្ហា (Error): ' + err.message + '\nសូមសាកល្បងប្រើលើ localhost ឬ https');
      errEl.innerHTML = '<i class="fas fa-circle-exclamation official-icon"></i>មានបញ្ហា: ' + escapeHtml(err.message);
      errEl.style.display = 'block';
    }
  });
}

function handleLogout() {
  showConfirmModal('ចេញពីកម្មវិធីមែនទេ?', () => {
    stopAutoSync(); // បញ្ឈប់​ការ​ធ្វើ​បច្ចុប្បន្នភាព​ស្វ័យប្រវត្តិ​ពេល​ចាកចេញ
    updateAuthLoggedIn(false);
    const overlay = document.getElementById('auth-overlay');
    overlay.style.display = 'flex';
    overlay.classList.remove('lit'); // ចាប់ផ្ដើម​ជា​ផ្ទាំង​ងងឹត​វិញ (ភ្លើង​បិទ)
    const hint = document.getElementById('lamp-hint');
    if (hint) hint.innerHTML = '<i class="fas fa-lightbulb" style="margin-right:6px;color:#fbbf24;"></i>ចុច​ដើម្បី​បើក​ភ្លើង';
    document.getElementById('app-container').classList.add('hidden');
    // សម្អាតប្រអប់ login
    document.getElementById('li-username').value = '';
    document.getElementById('li-password').value = '';
    appData = getDefaultAppData(); // Reset data on logout
    initAuth();
  }, { danger: false, okText: 'ចាកចេញ' });
}


// ចង្គៀង៖ បើក/បិទ​ភ្លើង​មុន​ចូល — បើក → បង្ហាញ Form Login, បិទ → លាក់​វិញ
function toggleLampLight() {
  const overlay = document.getElementById('auth-overlay');
  if (!overlay) return;
  const lit = overlay.classList.toggle('lit');
  const hint = document.getElementById('lamp-hint');
  if (hint) hint.innerHTML = lit ? '<i class="fas fa-power-off" style="margin-right:6px;"></i>ចុច​ដើម្បី​បិទ​ភ្លើង' : '<i class="fas fa-lightbulb" style="margin-right:6px;color:#fbbf24;"></i>ចុច​ដើម្បី​បើក​ភ្លើង';
  if (lit) {
    setTimeout(() => {
      const u = document.getElementById('li-username');
      if (u && overlay.classList.contains('lit')) u.focus();
    }, 450);
  }
}

// ចូលទៅកម្មវិធី (បន្ទាប់ពី login/signup ជោគជ័យ)
function enterApp() {
  document.getElementById('auth-overlay').style.display = 'none';
  document.getElementById('app-container').classList.remove('hidden');
  updateSidebarLabels();
  // ប្រធានថ្នាក់ (monitor) ចូល​ត្រង់​ទំព័រ​បញ្ចូល​ពិន្ទុ​ប្រចាំខែ​តែ​ម្តង
  const auth = getAuth();
  if (auth && auth.role === 'monitor') {
    navigate('exam-monthly');
  } else {
    navigate('dashboard');
  }
  startAutoSync(); // ចាប់ផ្ដើម​ធ្វើ​បច្ចុប្បន្នភាព​ទិន្នន័យ​ដោយ​ស្វ័យប្រវត្តិ
}

/* ========================================================
   THEME MANAGEMENT
   ======================================================== */
const THEME_KEY = 'classroom_7a_theme';
const CUSTOM_COLORS_KEY = 'classroom_custom_colors';
const THEMES = {
  classic: '<i class="fas fa-university"></i>',
  modern: '<i class="fas fa-leaf"></i>',
  academic: '<i class="fas fa-graduation-cap"></i>',
  warm: '<i class="fas fa-graduation-cap"></i>',
  ocean: '<i class="fas fa-water"></i>',
  forest: '<i class="fas fa-tree"></i>',
  sunset: '<i class="fas fa-sun"></i>',
  coffee: '<i class="fas fa-mug-hot"></i>',
  dark: '<i class="fas fa-moon"></i>'
};

function clearCustomColorVars() {
  const root = document.documentElement.style;
  ['--bg-sidebar', '--accent', '--accent-dark', '--warning', '--bg-primary', '--text-primary', '--bg-sidebar-active'].forEach(v => root.removeProperty(v));
}

function applyCustomColors(colors, persist = false) {
  if (!colors || typeof colors !== 'object') return;
  const root = document.documentElement.style;
  if (colors.sidebar) root.setProperty('--bg-sidebar', colors.sidebar);
  if (colors.primary) {
    root.setProperty('--accent-dark', colors.primary);
    if (!colors.sidebar) root.setProperty('--bg-sidebar', colors.primary);
  }
  if (colors.secondary) {
    root.setProperty('--accent', colors.secondary);
    root.setProperty('--bg-sidebar-active', colors.secondary + '33');
  }
  if (colors.accent) root.setProperty('--warning', colors.accent);
  if (colors.background) root.setProperty('--bg-primary', colors.background);
  if (colors.text) root.setProperty('--text-primary', colors.text);

  if (persist) {
    try { localStorage.setItem(CUSTOM_COLORS_KEY, JSON.stringify(colors)); } catch (e) {}
    if (typeof appData !== 'undefined' && appData && appData.settings) {
      appData.settings.customColors = colors;
    }
  }
}

function onCustomColorInput() {
  const colors = {
    primary: document.getElementById('cp-primary')?.value || '#1E3A8A',
    sidebar: document.getElementById('cp-primary')?.value || '#1E3A8A',
    secondary: document.getElementById('cp-secondary')?.value || '#3B82F6',
    accent: document.getElementById('cp-accent')?.value || '#F59E0B',
    background: document.getElementById('cp-bg')?.value || '#F8FAFC',
    text: document.getElementById('cp-text')?.value || '#1E293B',
  };
  applyCustomColors(colors, true);
  // Update hex labels live
  const map = { 'cp-primary-hex': colors.primary, 'cp-secondary-hex': colors.secondary, 'cp-accent-hex': colors.accent, 'cp-bg-hex': colors.background, 'cp-text-hex': colors.text };
  Object.entries(map).forEach(([id, val]) => { const el = document.getElementById(id); if (el) el.textContent = val.toUpperCase(); });
}

function resetCustomColors() {
  clearCustomColorVars();
  try { localStorage.removeItem(CUSTOM_COLORS_KEY); } catch (e) {}
  if (typeof appData !== 'undefined' && appData && appData.settings) {
    delete appData.settings.customColors;
    saveData();
  }
  setTheme('classic');
  if (document.getElementById('settings-form')) renderSettings();
  showToast('បានត្រឡប់ពណ៌ប្រព័ន្ធទៅលំនាំដើម (Classic)');
}

function resetSchoolLogo() {
  if (typeof appData !== 'undefined' && appData && appData.settings) {
    delete appData.settings.schoolLogo;
    saveData();
  }
  try { localStorage.removeItem('classroom_custom_logo'); } catch (e) {}
  applyCustomSchoolLogo();
  if (document.getElementById('settings-form')) renderSettings();
  showToast('បានត្រឡប់រូបសញ្ញាសាលាទៅលំនាំដើម');
}

function setTheme(themeName, keepCustom = false, persist = false) {
  if (!THEMES[themeName]) themeName = 'classic';
  if (!keepCustom) {
    clearCustomColorVars();
    try { localStorage.removeItem(CUSTOM_COLORS_KEY); } catch (e) {}
    if (typeof appData !== 'undefined' && appData && appData.settings) {
      delete appData.settings.customColors;
      appData.settings.theme = themeName;
      if (persist && typeof saveData === 'function') saveData();
    }
  }
  document.documentElement.setAttribute('data-theme', themeName);
  try { localStorage.setItem(THEME_KEY, themeName); } catch(e) {}
  
  const icon = document.getElementById('theme-current-icon');
  if (icon) icon.innerHTML = THEMES[themeName];

  document.querySelectorAll('.theme-option').forEach(el => {
    el.classList.toggle('active', el.dataset.themeVal === themeName);
  });
  
  const menu = document.getElementById('theme-menu');
  if (menu) menu.classList.remove('open');

  // Sync color pickers in Settings if open
  if (document.getElementById('cp-primary') && !keepCustom) {
    const cs = getComputedStyle(document.documentElement);
    const sync = (id, hexId, varName, fallback) => {
      const val = (cs.getPropertyValue(varName) || '').trim();
      const hex = /^#[0-9a-f]{6}$/i.test(val) ? val : fallback;
      const inp = document.getElementById(id);
      const lbl = document.getElementById(hexId);
      if (inp) inp.value = hex;
      if (lbl) lbl.textContent = hex.toUpperCase();
    };
    sync('cp-primary', 'cp-primary-hex', '--bg-sidebar', '#1E3A8A');
    sync('cp-secondary', 'cp-secondary-hex', '--accent', '#3B82F6');
    sync('cp-accent', 'cp-accent-hex', '--warning', '#F59E0B');
    sync('cp-bg', 'cp-bg-hex', '--bg-primary', '#F8FAFC');
    sync('cp-text', 'cp-text-hex', '--text-primary', '#1E293B');
  }
}

function toggleThemeMenu() {
  const menu = document.getElementById('theme-menu');
  if (menu) menu.classList.toggle('open');
}

function loadTheme() {
  let saved = 'classic';
  try { saved = localStorage.getItem(THEME_KEY) || 'classic'; } catch(e) {}
  let savedCustom = null;
  try { savedCustom = JSON.parse(localStorage.getItem(CUSTOM_COLORS_KEY) || 'null'); } catch(e) {}
  setTheme(saved, !!savedCustom);
  if (savedCustom) applyCustomColors(savedCustom, false);
}

// បិទ theme menu ពេលចុចខាងក្រៅ
document.addEventListener('click', e => {
  const menu = document.getElementById('theme-menu');
  const btn = document.querySelector('.theme-switcher-btn');
  if (menu && menu.classList.contains('open') && !menu.contains(e.target) && (!btn || !btn.contains(e.target))) {
    menu.classList.remove('open');
  }
});

/* ========================================================
   DATA LAYER
   ======================================================== */
function getStorageKey() {
  const auth = getAuth();
  if (auth && auth.username) {
    const target = localStorage.getItem('target_class_username') || '';
    if (target && (auth.role === 'admin' || auth.role === 'superadmin')) {
      return 'sms_data_' + auth.username + '_scoped_' + target;
    }
    return 'sms_data_' + auth.username;
  }
  return 'sms_data_temp';
}

async function fetchWithTimeout(resource, options = {}) {
  const { timeout = 10000 } = options;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  const response = await fetch(resource, { ...options, signal: controller.signal });
  clearTimeout(id);
  return response;
}

// វគ្គស្រង់វត្តមាន: 'morning' = ព្រឹក, 'afternoon' = រសៀល
const ATT_SESSIONS = [
  { key: 'morning',   label: 'ព្រឹក',  icon: 'fas fa-sun' },
  { key: 'afternoon', label: 'រសៀល', icon: 'fas fa-cloud-sun' }
];

/* --------------------------------------------------------
   តារាងផ្លូវការ ក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS)
   ពិន្ទុអតិបរមា និងមេគុណ​តាមមុខវិជ្ជា សម្រាប់ថ្នាក់ទី ៧ ដល់ ១២។
   ច្បាប់មាស៖ មេគុណ = ពិន្ទុអតិបរមា ÷ ៥០ (ពិន្ទុ ៥០ = មេគុណ ១)។
   inSemester: false = មុខវិជ្ជាដែលមិនរាប់ក្នុងការប្រឡងឆមាស/បញ្ចប់ថ្នាក់ (ទី៩ និង ទី១២)។
   ក្នុងមួយថ្នាក់នីមួយៗ សរុបពិន្ទុ ÷ ៥០ = សរុបមេគុណ (បានផ្ទៀងផ្ទាត់រួច)។
   -------------------------------------------------------- */
const MOEYS_SUBJECT_PRESETS = {
  '7': [
    { name: 'ភាសាខ្មែរ (សរសេរតាមអាន)', maxScore: 40, coefficient: 0.8 },
    { name: 'ភាសាខ្មែរ (តែងសេចក្ដី)', maxScore: 60, coefficient: 1.2 },
    { name: 'គណិតវិទ្យា', maxScore: 100, coefficient: 2 },
    { name: 'រូបវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'គីមីវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ជីវវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភូមិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 50, coefficient: 1 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1 },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1 },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1 },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1 },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1 },
  ],
  '8': [
    { name: 'ភាសាខ្មែរ (សរសេរតាមអាន)', maxScore: 40, coefficient: 0.8 },
    { name: 'ភាសាខ្មែរ (តែងសេចក្ដី)', maxScore: 60, coefficient: 1.2 },
    { name: 'គណិតវិទ្យា', maxScore: 100, coefficient: 2 },
    { name: 'រូបវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'គីមីវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ជីវវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភូមិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 50, coefficient: 1 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1 },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1 },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1 },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1 },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1 },
  ],
  '9': [
    { name: 'ភាសាខ្មែរ (សរសេរតាមអាន)', maxScore: 40, coefficient: 0.8 },
    { name: 'ភាសាខ្មែរ (តែងសេចក្ដី)', maxScore: 60, coefficient: 1.2 },
    { name: 'គណិតវិទ្យា', maxScore: 100, coefficient: 2 },
    { name: 'រូបវិទ្យា', maxScore: 35, coefficient: 0.7 },
    { name: 'គីមីវិទ្យា', maxScore: 25, coefficient: 0.5 },
    { name: 'ជីវវិទ្យា', maxScore: 35, coefficient: 0.7 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 25, coefficient: 0.5 },
    { name: 'ភូមិវិទ្យា', maxScore: 32, coefficient: 0.64 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 33, coefficient: 0.66 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 35, coefficient: 0.7 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1, inSemester: false },
  ],
  '10': [
    { name: 'អក្សរសាស្ត្រខ្មែរ', maxScore: 150, coefficient: 3 },
    { name: 'គណិតវិទ្យា', maxScore: 150, coefficient: 3 },
    { name: 'រូបវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'គីមីវិទ្យា', maxScore: 37, coefficient: 0.74 },
    { name: 'ជីវវិទ្យា', maxScore: 38, coefficient: 0.76 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 25, coefficient: 0.5 },
    { name: 'ភូមិវិទ្យា', maxScore: 38, coefficient: 0.76 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 37, coefficient: 0.74 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 38, coefficient: 0.76 },
    { name: 'គេហវិទ្យា', maxScore: 37, coefficient: 0.74 },
    { name: 'ភាសាបរទេស', maxScore: 100, coefficient: 2 },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1 },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1 },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1 },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1 },
  ],
  '11-sci': [
    { name: 'អក្សរសាស្ត្រខ្មែរ', maxScore: 75, coefficient: 1.5 },
    { name: 'គណិតវិទ្យា', maxScore: 125, coefficient: 2.5 },
    { name: 'រូបវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'គីមីវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'ជីវវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភូមិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 50, coefficient: 1 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1 },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1 },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1 },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1 },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1 },
  ],
  '11-soc': [
    { name: 'អក្សរសាស្ត្រខ្មែរ', maxScore: 125, coefficient: 2.5 },
    { name: 'គណិតវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'រូបវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'គីមីវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ជីវវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភូមិវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 75, coefficient: 1.5 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1 },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1 },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1 },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1 },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1 },
  ],
  '12-sci': [
    { name: 'អក្សរសាស្ត្រខ្មែរ', maxScore: 75, coefficient: 1.5 },
    { name: 'គណិតវិទ្យា', maxScore: 125, coefficient: 2.5 },
    { name: 'រូបវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'គីមីវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'ជីវវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភូមិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 50, coefficient: 1 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1, inSemester: false },
  ],
  '12-soc': [
    { name: 'អក្សរសាស្ត្រខ្មែរ', maxScore: 125, coefficient: 2.5 },
    { name: 'គណិតវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'រូបវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'គីមីវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ជីវវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ផែនដី និងបរិស្ថានវិទ្យា', maxScore: 50, coefficient: 1 },
    { name: 'ភូមិវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'ប្រវត្តិវិទ្យា', maxScore: 75, coefficient: 1.5 },
    { name: 'សីលធម៌-ពលរដ្ឋវិជ្ជា', maxScore: 75, coefficient: 1.5 },
    { name: 'គេហវិទ្យា', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'ភាសាបរទេស', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'កសិកម្ម', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'សិល្បៈ', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'អប់រំកាយ', maxScore: 50, coefficient: 1, inSemester: false },
    { name: 'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)', maxScore: 50, coefficient: 1, inSemester: false },
  ],
};

// បញ្ជីជម្រើសសម្រាប់​ផ្ទុក preset (លំដាប់​បង្ហាញ + ស្លាក)
// ផ្គូផ្គង​សោ preset (រួម​ផ្នែក​វិទ្យាសាស្ត្រ/សង្គម) ទៅ​លេខ​ថ្នាក់​ខ្មែរ សម្រាប់​ឈ្មោះ​ថ្នាក់
const PRESET_KEY_TO_GRADE = {
  '7': '៧', '8': '៨', '9': '៩', '10': '១០',
  '11-sci': '១១', '11-soc': '១១', '12-sci': '១២', '12-soc': '១២'
};
const MOEYS_PRESET_OPTIONS = [
  { key: '7',      label: 'ថ្នាក់ទី ៧' },
  { key: '8',      label: 'ថ្នាក់ទី ៨' },
  { key: '9',      label: 'ថ្នាក់ទី ៩' },
  { key: '10',     label: 'ថ្នាក់ទី ១០' },
  { key: '11-sci', label: 'ថ្នាក់ទី ១១ · វិទ្យាសាស្ត្រ' },
  { key: '11-soc', label: 'ថ្នាក់ទី ១១ · សង្គម' },
  { key: '12-sci', label: 'ថ្នាក់ទី ១២ · វិទ្យាសាស្ត្រ' },
  { key: '12-soc', label: 'ថ្នាក់ទី ១២ · សង្គម' },
];

function getDefaultAppData() {
  return {
    students: [],
    droppedStudents: [],
    addresses: [],
    jobs: [],
    attendance: {},
    exams: {},
    subjects: [
      { name: 'គណិតវិទ្យា', maxScore: 100, coefficient: 3 },
      { name: 'ភាសាខ្មែរ', maxScore: 100, coefficient: 3 },
      { name: 'ភាសាអង់គ្លេស', maxScore: 100, coefficient: 2 },
      { name: 'រូបវិទ្យា', maxScore: 100, coefficient: 2 },
      { name: 'គីមីវិទ្យា', maxScore: 100, coefficient: 2 },
      { name: 'ជីវវិទ្យា', maxScore: 100, coefficient: 2 },
      { name: 'ផែនដីវិទ្យា', maxScore: 50, coefficient: 1 },
      { name: 'ប្រវត្តិវិទ្យា', maxScore: 50, coefficient: 1 },
      { name: 'ភូមិវិទ្យា', maxScore: 50, coefficient: 1 },
      { name: 'សីលធម៌-ពលរដ្ឋ', maxScore: 50, coefficient: 1 },
      { name: 'កីឡា', maxScore: 50, coefficient: 1 },
      { name: 'ព័ត៌មានវិទ្យា', maxScore: 50, coefficient: 1 }
    ],
    settings: { 
      teacherName: '', 
      schoolName: '', 
      className: '', 
      schoolYear: '',
      principalName: '',
      departmentName: 'មន្ទីរអប់រំ យុវជន និងកីឡា',
      provinceName: '',
      sem1Start: '', 
      sem1End: '', 
      sem2Start: '', 
      sem2End: ''
    }
  };
}

let appData = getDefaultAppData();

function migrateAppData() {
  if (!appData) appData = getDefaultAppData();
  if (!appData.students) appData.students = [];
  if (!appData.attendance) appData.attendance = {};
  if (!appData.exams) appData.exams = {};
  if (!appData.settings) appData.settings = getDefaultAppData().settings;
  if (!appData.subjects) appData.subjects = getDefaultAppData().subjects;
  if (!Array.isArray(appData.droppedStudents)) appData.droppedStudents = [];
  appData.subjects = appData.subjects.map(s => {
    if (typeof s === 'string') return { name: s, maxScore: 100, coefficient: 1 };
    return { name: s.name, maxScore: s.maxScore || 100, coefficient: s.coefficient ?? 1 };
  });
  const att = appData.attendance;
  Object.keys(att).forEach(d => {
    const day = att[d];
    const firstVal = day && Object.values(day)[0];
    if (typeof firstVal === 'string') {
      const morning = {};
      Object.keys(day).forEach(sid => {
        if (day[sid] === 'absent' || day[sid] === 'permission') {
          morning[sid] = day[sid];
        }
      });
      att[d] = { morning, afternoon: {} };
    }
  });
}

// Decide whether localStorage or incoming server appData is newer.
// Prevents Vercel serverless cold-starts (ephemeral /tmp seed data) from ever overwriting saved user settings/data.
function resolveLocalVsServerData(localData, serverData) {
  if (!serverData || typeof serverData !== 'object' || Object.keys(serverData).length === 0) {
    return { winner: localData ? 'local' : 'server', data: localData || serverData || {} };
  }
  if (!localData || typeof localData !== 'object' || Object.keys(localData).length === 0) {
    return { winner: 'server', data: serverData };
  }
  const localTs = Number(localData._updatedAt || 0);
  const serverTs = Number(serverData._updatedAt || 0);
  const serverIsSeed = Boolean(serverData._isSeedData) || (serverTs === 0 && serverData.settings && serverData.settings.schoolName === 'វិទ្យាល័យស្តង់ដារ' && (serverData.students || []).some(s => s && s.id === 'STU_SMS_0001'));
  const localIsSeed = Boolean(localData._isSeedData);

  // Never let default cold-start seed data overwrite real user-modified local data
  if (serverIsSeed && !localIsSeed && (localTs > 0 || (localData.settings && localData.settings.schoolName && localData.settings.schoolName !== 'វិទ្យាល័យស្តង់ដារ'))) {
    return { winner: 'local', data: localData };
  }
  // If local timestamp is strictly newer than server timestamp, keep local and re-sync up
  if (localTs > serverTs) {
    return { winner: 'local', data: localData };
  }
  return { winner: 'server', data: serverData };
}

async function loadData() {
  try {
    let localParsed = null;
    const saved = localStorage.getItem(getStorageKey());
    if (saved) {
      localParsed = JSON.parse(saved);
      appData = { ...getDefaultAppData(), ...localParsed };
      migrateAppData();
    }
    
    // Fetch from backend
    const auth = getAuth();
    if (auth && auth.username && auth.passwordHash) {
      const payload = { username: auth.username, passwordHash: auth.passwordHash };
      const target = localStorage.getItem('target_class_username') || '';
      if (target && (auth.role === 'admin' || auth.role === 'superadmin')) {
        payload.targetClassUsername = target;
      }
      const res = await fetch('/api/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.appData) {
          if (data.classes) {
            window.availableClassesList = data.classes;
          }
          const resolved = resolveLocalVsServerData(localParsed, data.appData);
          if (resolved.winner === 'local') {
            // Local data is newer (e.g., Vercel serverless cold-started) -> keep local and re-hydrate server
            appData = { ...getDefaultAppData(), ...localParsed };
            migrateAppData();
            lastServerSnapshot = JSON.stringify(appData);
            saveData(true);
          } else {
            appData = { ...getDefaultAppData(), ...data.appData };
            migrateAppData();
            localStorage.setItem(getStorageKey(), JSON.stringify(appData));
            lastServerSnapshot = JSON.stringify(data.appData); // មូលដ្ឋាន​ប្រៀបធៀប​សម្រាប់ auto-sync
          }

          if (data._id && !auth._id) {
            auth._id = data._id;
            saveAuth(auth);
            if (document.getElementById('users-table-container')?.style.display === 'block') {
              renderUsersManagement(); // Re-render table to fix "isMe" now that we have _id
            }
          }
        }
      }
    }
  } catch(e) { console.error('Load error', e); }
}

function getSubjectNames() {
  return appData.subjects.map(s => s.name);
}

function getSubjectByName(name) {
  return appData.subjects.find(s => s.name === name) || { name, maxScore: 100, coefficient: 1 };
}

let isSaving = false;
let needsSave = false;
async function saveData(preserveTimestamp = false) {
  try {
    if (!preserveTimestamp || !appData._updatedAt) {
      appData._updatedAt = Date.now();
    }
    delete appData._isSeedData;
    localStorage.setItem(getStorageKey(), JSON.stringify(appData));
    
    const auth = getAuth();
    if (auth && auth.username && auth.passwordHash) {
      if (isSaving) {
        needsSave = true;
        return;
      }
      isSaving = true;
      try {
        const payload = { username: auth.username, passwordHash: auth.passwordHash, appData };
        const target = localStorage.getItem('target_class_username') || '';
        if (target && (auth.role === 'admin' || auth.role === 'superadmin')) {
          payload.targetClassUsername = target;
        }
        const res = await fetch('/api/data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          // Owner រក្សាទុក​ត្រង់ៗ ⇒ ធ្វើ​ឲ្យ snapshot ត្រូវ​គ្នា កុំ​ឲ្យ auto-sync render ការ​កែ​ខ្លួន​ឯង​ឡើងវិញ
          // (monitor មិន​ធ្វើ​ព្រោះ server merge ⇒ ទុក​ឲ្យ poll បន្ទាប់​ផ្ទៀងផ្ទាត់)
          if (auth.role !== 'monitor') lastServerSnapshot = JSON.stringify(appData);
        } else if (res.status === 401) {
          console.warn('Unauthorized sync');
        }
      } catch (err) {
        console.warn('Offline: Data saved locally, will sync later.', err);
      } finally {
        isSaving = false;
        if (needsSave) {
          needsSave = false;
          saveData();
        }
      }
    }
  } catch(e) {
    showToast('មានបញ្ហាក្នុងការរក្សាទុក: ' + e.message, true);
  }
}

/* ========================================================
   LIVE SYNC — ធ្វើ​បច្ចុប្បន្នភាព​ទិន្នន័យ​ដោយ​ស្វ័យប្រវត្តិ (polling)
   ដោះស្រាយ​បញ្ហា៖ គ្រូ​ត្រូវ​ការ​ឃើញ​ពិន្ទុ/អវត្តមាន​ដែល​ប្រធានថ្នាក់​បញ្ចូល
   ដោយ​មិន​ចាំបាច់ reload page។ Poll រៀងរាល់ AUTO_SYNC_INTERVAL វិនាទី
   ហើយ render ឡើងវិញ​តែ​ពេល​ទិន្នន័យ​នៅ server ពិត​ជា​ផ្លាស់ប្ដូរ។
   ======================================================== */
let currentPage = 'dashboard';       // navigate() កំណត់​តម្លៃ​នេះ
let lastServerSnapshot = '';         // JSON នៃ​ទិន្នន័យ server ចុងក្រោយ (ដើម្បី​ប្រៀបធៀប​រក​ការ​ផ្លាស់ប្ដូរ)
let autoSyncTimer = null;
const AUTO_SYNC_INTERVAL = 25000;    // ២៥ វិនាទី

// កុំ​ឲ្យ auto-sync លុប​អ្វី​ដែល​អ្នក​ប្រើ​កំពុង​វាយ ឬ​ការ​រក្សាទុក​មិន​ទាន់​រួច
function isUserBusyEditing() {
  const el = document.activeElement;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return true;
  if (isSaving || needsSave) return true; // ការ​រក្សាទុក​ក្នុង​ស្រុក​មិន​ទាន់​រួច
  const modal = document.getElementById('modal');
  if (modal && modal.classList.contains('active')) return true; // កុំ​រំខាន​ពេល​បើក modal
  return false;
}

// ទាញ​ទិន្នន័យ​ថ្មី​ពី server ⇒ បើ​ខុស​ពី​ចាស់ render ឡើងវិញ។ manual=true ពេល​គ្រូ​ចុច​ប៊ូតុង 🔄
async function refreshFromServer(manual = false) {
  const auth = getAuth();
  if (!auth || !auth.username || !auth.passwordHash || !auth.loggedIn) return;
  if (!manual && isUserBusyEditing()) return;

  const fab = document.getElementById('sync-fab');
  if (fab) fab.classList.add('syncing');
  try {
    const res = await fetchWithTimeout('/api/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash }),
      timeout: 15000
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data.success && data.appData) {
      const resolved = resolveLocalVsServerData(appData, data.appData);
      if (resolved.winner === 'local') {
        // Server has older/reset cold-start data (e.g., Vercel /tmp reset) -> push local data back instead of overwriting UI!
        saveData(true);
        if (manual) showToast('✅ បានផ្ទុកទិន្នន័យរបស់អ្នកទៅ Server ឡើងវិញ');
        return;
      }
      const incomingSnapshot = JSON.stringify(data.appData);
      const changed = incomingSnapshot !== lastServerSnapshot;
      lastServerSnapshot = incomingSnapshot;
      if (changed) {
        // fetch ជា async — ពិនិត្យ​ម្ដង​ទៀត កុំ​ឲ្យ​លុប​ការ​វាយ​បញ្ចូល​ដែល​ទើប​ចាប់ផ្ដើម
        if (!manual && isUserBusyEditing()) return;
        appData = { ...getDefaultAppData(), ...data.appData };
        migrateAppData();
        localStorage.setItem(getStorageKey(), JSON.stringify(appData));
        updateSidebarLabels();
        const handler = routes[currentPage];
        if (handler) handler();
        showToast(manual ? '✅ ទិន្នន័យបានធ្វើបច្ចុប្បន្នភាព' : '🔄 មានទិន្នន័យថ្មី — បានធ្វើបច្ចុប្បន្នភាព');
      } else if (manual) {
        showToast('✅ ទិន្នន័យថ្មីស្រាប់ហើយ');
      }
    }
  } catch (e) {
    if (manual) showToast('❌ មិនអាចទាញទិន្នន័យ: ' + e.message, true);
    console.warn('Auto-sync failed:', e.message);
  } finally {
    if (fab) fab.classList.remove('syncing');
  }
}

function startAutoSync() {
  stopAutoSync();
  autoSyncTimer = setInterval(() => {
    if (document.visibilityState === 'visible') refreshFromServer(false); // poll តែ​ពេល tab កំពុង​បើក ⇒ សន្សំ usage
  }, AUTO_SYNC_INTERVAL);
}

function stopAutoSync() {
  if (autoSyncTimer) { clearInterval(autoSyncTimer); autoSyncTimer = null; }
}

function genId() {
  return 'S' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 3).toUpperCase();
}

// រូបតុក្កតាជំនួសស្វ័យប្រវត្តិតាមភេទ ពេលសិស្សមិនទាន់ដាក់រូបថត (ប្រុស / ស្រី)
function getDefaultStudentAvatar(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g === 'ស្រី' || g === 'f' || g === 'female' || g === 'girl') {
    return '/images/avatar-girl.png';
  }
  return '/images/avatar-boy.png';
}

function getStudentPhotoSrc(st) {
  return (st && st.photo) ? st.photo : getDefaultStudentAvatar(st && st.gender);
}

/* ========================================================
   UI HELPERS
   ======================================================== */
function showToast(msg, isError) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  setTimeout(() => t.classList.remove('show'), 3000);
}

function openModal(html) {
  const mc = document.getElementById('modal-content');
  mc.innerHTML = html;
  mc.classList.remove('modal-wide');
  mc.classList.remove('modal-about');
  document.getElementById('modal').classList.remove('center-modal');
  document.getElementById('modal').classList.add('active');
}

function closeModal() {
  document.getElementById('modal').classList.remove('active');
  document.getElementById('modal').classList.remove('center-modal');
  const mc = document.getElementById('modal-content');
  mc.classList.remove('modal-wide');
  mc.classList.remove('modal-about');
  mc.classList.remove('modal-narrow');
  mc.style.removeProperty('background');
  mc.style.removeProperty('background-color');
  mc.style.removeProperty('box-shadow');
  mc.style.removeProperty('padding');
  mc.style.removeProperty('max-width');
  mc.style.removeProperty('margin');
}

// បង្ហាញ pop up បញ្ជាក់ដ៏ស្រស់ស្អាត ជំនួស browser confirm() (ដកចេញ "xxx says" ព្រមទាំងលោតឡើងកណ្តាលអេក្រង់)
// ប្រើ overlay ដាច់ដោយឡែក (មិនប្រើ #modal រួម) ព្រោះការហៅខ្លះកើតឡើងខណៈ pop up ផ្សេងកំពុងបើកស្រាប់ (ឧ. ទម្រង់សិស្ស)
// ប្រើ: showConfirmModal('សារ...', () => { ...សកម្មភាពពេលចុចបញ្ជាក់... }, { danger: true/false, okText, cancelText })
function ensureConfirmOverlay() {
  let overlay = document.getElementById('confirm-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'confirm-overlay';
    overlay.className = 'modal-overlay center-modal';
    overlay.innerHTML = '<div class="modal modal-confirm" id="confirm-overlay-content"></div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeConfirmModal();
    });
  }
  return overlay;
}

function closeConfirmModal() {
  const overlay = document.getElementById('confirm-overlay');
  if (overlay) overlay.classList.remove('active');
}

function showConfirmModal(message, onConfirm, opts) {
  opts = opts || {};
  const danger = opts.danger !== false;
  const okText = opts.okText || (danger ? 'បញ្ជាក់លុប' : 'បញ្ជាក់');
  const cancelText = opts.cancelText || 'បោះបង់';
  const iconClass = opts.icon || (danger ? 'fa-exclamation-triangle' : 'fa-question-circle');
  const processingText = opts.processingText || (danger ? 'កំពុងលុប...' : 'កំពុងដំណើរការ...');
  const msgHtml = escapeHtml(message).replace(/\n/g, '<br>');

  const overlay = ensureConfirmOverlay();
  document.getElementById('confirm-overlay-content').innerHTML = `
    <div class="confirm-modal-icon ${danger ? 'is-danger' : ''}"><i class="fas ${iconClass}"></i></div>
    <div class="confirm-modal-text">${msgHtml}</div>
    <div class="confirm-modal-actions">
      <button type="button" class="btn btn-secondary btn-anim" onclick="closeConfirmModal()"><i class="fas fa-ban"></i> ${escapeHtml(cancelText)}</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-anim" id="confirm-modal-ok-btn"><i class="fas fa-check"></i> ${escapeHtml(okText)}</button>
    </div>
  `;
  overlay.classList.add('active');
  document.getElementById('confirm-modal-ok-btn').onclick = () => {
    runConfirmProgress(danger, processingText, onConfirm);
  };
}

// ពេលចុចបញ្ជាក់ — ប្តូរខ្លឹមសារ pop up ទៅជារង្វិលភាគរយ (ដូច showProgressOverlay) រួចហៅ onConfirm ពេលពេញ ១០០%
function runConfirmProgress(danger, text, onConfirm) {
  const content = document.getElementById('confirm-overlay-content');
  content.innerHTML = `
    <div class="confirm-modal-progress ${danger ? 'is-danger' : ''}">
      <div class="circular-progress-sm" id="confirm-progress-circle">
        <div class="value-container-sm" id="confirm-progress-value">0%</div>
      </div>
      <div class="progress-text-sm">${escapeHtml(text)}</div>
    </div>
  `;
  const circle = document.getElementById('confirm-progress-circle');
  const valueEl = document.getElementById('confirm-progress-value');
  const barColor = danger ? 'var(--danger)' : 'var(--accent)';
  let val = 0;
  const timer = setInterval(() => {
    val = Math.min(100, val + 4);
    valueEl.textContent = val + '%';
    circle.style.background = `conic-gradient(${barColor} ${val * 3.6}deg, var(--border) ${val * 3.6}deg)`;
    if (val >= 100) {
      clearInterval(timer);
      setTimeout(() => {
        closeConfirmModal();
        onConfirm();
      }, 150);
    }
  }, 12);
}

document.getElementById('modal').addEventListener('click', e => {
  if (e.target.id === 'modal') {
    // បើ pop up បញ្ជី​កំពុង​បើក → ប្រើ​ការ​បិទ​ពិសេស (រក្សាទុក + ស្ដារ​ទម្រង់​សិស្ស)
    const isLists = document.getElementById('lists-modal-body');
    if (isLists) closeListsModal();
    else closeModal();
  }
});

function toggleSubmenu(el) {
  const item = el.parentElement;
  const isOpen = item.classList.contains('open');
  // បិទ sub-menu ផ្សេងទៀតទាំងអស់
  document.querySelectorAll('.nav-item.has-sub').forEach(other => {
    if (other !== item) other.classList.remove('open');
  });
  // បើក/បិទ sub-menu បច្ចុប្បន្ន
  if (isOpen) {
    item.classList.remove('open');
  } else {
    item.classList.add('open');
  }
}

function escapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function formatDate(d) {
  if (!d) return '';
  const date = new Date(d);
  return date.toLocaleDateString('km-KH');
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}

// Helper: បង្កើត​ print header ស្តង់ដារ​ដែលរួមបញ្ចូល​ឈ្មោះសាលា និងគ្រូ
function printHeader(title, subtitle) {
  const s = appData.settings;
  return `
    <div class="print-header">
      ${s.schoolName ? `<div style="font-size: 1.1rem; font-weight: 600; margin-bottom: 4px;">${escapeHtml(s.schoolName)}</div>` : ''}
      <h2>${title}</h2>
      ${subtitle ? `<p>${subtitle}</p>` : ''}
      ${s.teacherName ? `<p style="margin-top: 6px; font-style: italic;">អ្នកគ្រប់គ្រងថ្នាក់ ៖ ${escapeHtml(s.teacherName)}</p>` : ''}
    </div>
  `;
}

/* ========================================================
   ROUTING
   ======================================================== */
const routes = {
  'dashboard': renderDashboard,
  'students-list': renderStudentsList,
  'students-add': () => { renderStudentsList(); openStudentModal(); },
  'students-dropped': renderDroppedStudents,
  'students-print': renderStudentsPrint,
  'students-age-stats': renderStudentAgeStats,
  'students-cards': renderStudentCards,
  'attendance-daily': renderAttendanceDaily,
  'attendance-monthly': renderAttendanceMonthly,
  'attendance-semester': renderAttendanceSemester,
  'attendance-yearly': renderAttendanceYearly,
  'exam-monthly': renderExamMonthly,
  'exam-3months-1': () => renderExam3Months(1),
  'exam-3months-2': () => renderExam3Months(2),
  'exam-semester1-avg': () => renderSemesterAverage(1),
  'exam-semester2-avg': () => renderSemesterAverage(2),
  'subjects-manage': renderSubjectsManage,
  'exam-semester1': () => renderExamSemester(1),
  'exam-semester2': () => renderExamSemester(2),
  'exam-yearly': renderExamYearly,
  'result-monthly': renderResultMonthly,
  'result-subject-tally': renderSubjectTally,
  'result-annual-bulletin': renderAnnualBulletin,
  'data-export': renderDataExport,
  'data-import': renderDataImport,
  'data-backup': renderDataBackup,
  'settings': renderSettings,
  'settings-lists': renderSettingsLists,
  'about': renderAbout,
  'users-management': renderUsersManagement,
  'monitor-management': renderMonitorManagement
};

/* ========================================================
   SIDEBAR COLLAPSE / AUTO-HIDE
   ======================================================== */
function toggleSidebarCollapse() {
  const sidebar = document.getElementById('sidebar');
  const main = document.getElementById('main-content');
  const isCollapsed = sidebar.classList.toggle('collapsed');
  // Update main margin
  document.body.classList.toggle('sidebar-collapsed', isCollapsed);
  // Persist
  try { localStorage.setItem('sidebar_collapsed', isCollapsed ? '1' : '0'); } catch(e) {}
}

function initSidebarState() {
  try {
    const saved = localStorage.getItem('sidebar_collapsed');
    if (saved === '1') {
      document.getElementById('sidebar').classList.add('collapsed');
      document.body.classList.add('sidebar-collapsed');
    }
  } catch(e) {}
}

function autoHideSidebarOnMobile() {
  // On mobile/tablet (<= 900px), auto-close sidebar after navigation
  if (window.innerWidth <= 900) {
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) sidebar.classList.remove('open');
  }
}

function navigate(page) {
  currentPage = page; // ចងចាំ​ទំព័រ​បច្ចុប្បន្ន ដើម្បី auto-sync render ត្រឹមត្រូវ

  // បិទ​កាមេរ៉ា​ពេញលេញ​ពេល​ចេញ​ពី​ទំព័រ​ណាមួយ (ការពារ​ភ្លើង​កាមេរ៉ា​នៅ​បើក)
  if (typeof stopCameraStream === 'function') stopCameraStream();
  document.querySelectorAll('.nav-link, .sub-link').forEach(el => el.classList.remove('active'));
  const target = document.querySelector(`[data-page="${page}"]`);
  if (target) {
    target.classList.add('active');
    const parent = target.closest('.nav-item.has-sub');
    // បិទ sub-menu ផ្សេងទៀតទាំងអស់ លើកលែងតែ parent នៃ tab បច្ចុប្បន្ន
    document.querySelectorAll('.nav-item.has-sub').forEach(other => {
      if (other !== parent) other.classList.remove('open');
    });
    if (parent) parent.classList.add('open');
  } else {
    // បើគ្មាន parent (ឧ. ទំព័រដើម) បិទ sub-menu ទាំងអស់
    document.querySelectorAll('.nav-item.has-sub').forEach(item => item.classList.remove('open'));
  }
  autoHideSidebarOnMobile();
  const handler = routes[page] || renderDashboard;
  handler();
  if (window.innerWidth < 768) {
    document.querySelector('.sidebar').classList.remove('open');
  }
}

document.querySelectorAll('[data-page]').forEach(el => {
  el.addEventListener('click', () => navigate(el.dataset.page));
});

/* ========================================================
   DASHBOARD
   ======================================================== */
function getTopAbsentStudents(genderFilter, topN) {
  // រាប់ចំនួនអវត្តមាន (absent + permission) សម្រាប់សិស្សម្នាក់ៗ (2 វគ្គ/ថ្ងៃ)
  const filtered = genderFilter ? appData.students.filter(s => s.gender === genderFilter) : appData.students;
  const withCounts = filtered.map(s => {
    let absent = 0, permission = 0;
    Object.values(appData.attendance).forEach(day => {
      ATT_SESSIONS.forEach(sess => {
        const sessData = day[sess.key] || {};
        const st = sessData[s.id];
        if (st === 'absent') absent++;
        else if (st === 'permission') permission++;
      });
    });
    return { student: s, absent, permission, total: absent + permission };
  });
  return withCounts
    .filter(x => x.total > 3)
    .sort((a, b) => b.total - a.total || b.absent - a.absent)
    .slice(0, topN);
}

// ប្រមូល​បញ្ជី​ថ្ងៃ​ដែល​សិស្ស​អវត្តមាន (សម្រាប់ modal ព័ត៌មាន​លម្អិត)
function getStudentAbsenceDetails(studentId) {
  const entries = [];
  Object.keys(appData.attendance).forEach(dateStr => {
    const day = appData.attendance[dateStr] || {};
    ATT_SESSIONS.forEach(sess => {
      const st = (day[sess.key] || {})[studentId];
      if (st === 'absent' || st === 'permission') {
        entries.push({ date: dateStr, session: sess.key, sessionLabel: sess.label, status: st });
      }
    });
  });
  // តម្រៀប​ពី​ថ្មី​បំផុត → ​ចាស់​បំផុត
  entries.sort((a, b) => b.date.localeCompare(a.date) || a.session.localeCompare(b.session));
  let absent = 0, permission = 0;
  entries.forEach(e => { if (e.status === 'absent') absent++; else permission++; });
  return { entries, absent, permission, total: entries.length };
}

// ធ្វើ​ទ្រង់ទ្រាយ​កាលបរិច្ឆេទ (YYYY-MM-DD → ថ្ងៃទី x ខែ y ឆ្នាំ z) ​ជាមួយ​ឈ្មោះ​ថ្ងៃ​ក្នុង​សប្ដាហ៍
function formatAbsenceDate(dateStr) {
  const kdays = ['អាទិត្យ','ច័ន្ទ','អង្គារ','ពុធ','ព្រហស្បតិ៍','សុក្រ','សៅរ៍'];
  const kmonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return `ថ្ងៃ${kdays[d.getDay()]} ទី${toKhmerNum(d.getDate())} ខែ${kmonths[d.getMonth()]} ឆ្នាំ${toKhmerNum(d.getFullYear())}`;
}

// បើក modal ​បង្ហាញ​ព័ត៌មាន​លម្អិត​អវត្តមាន​របស់​សិស្ស​ម្នាក់
function showAbsenceDetailModal(studentId) {
  const student = appData.students.find(s => s.id === studentId);
  if (!student) return;
  const details = getStudentAbsenceDetails(studentId);

  const photoHtml = student.photo
    ? `<img src="${student.photo}" class="abs-detail-photo" alt="">`
    : `<div class="abs-detail-photo-placeholder">${escapeHtml((student.nameKh || '?')[0])}</div>`;

  const rowsHtml = details.entries.length === 0
    ? `<div class="abs-detail-empty">មិនទាន់​មាន​ការ​អវត្តមាន​ឡើយ</div>`
    : `<div class="abs-detail-list">
        <table>
          <thead>
            <tr><th style="width:50px;">ល.រ</th><th>កាលបរិច្ឆេទ</th><th>វគ្គ</th><th>ប្រភេទ</th></tr>
          </thead>
          <tbody>
            ${details.entries.map((e, i) => `
              <tr>
                <td>${toKhmerNum(i + 1)}</td>
                <td>${formatAbsenceDate(e.date)}</td>
                <td>${e.sessionLabel}</td>
                <td><span class="abs-type-badge ${e.status}">${e.status === 'absent' ? '<i class="fas fa-xmark official-icon"></i>អវត្តមាន' : '<i class="fas fa-file-signature official-icon"></i>មានច្បាប់'}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;

  // បង្កើត modal overlay ​ថ្មី (មិន​ប្រើ #modal ​ដែល​មាន​ស្រាប់ — ​កុំ​ឲ្យ​ប៉ះ​ការ​ប្រើ​ផ្សេង)
  let overlay = document.getElementById('absence-detail-modal');
  if (overlay) overlay.remove();
  overlay = document.createElement('div');
  overlay.id = 'absence-detail-modal';
  overlay.className = 'modal-overlay active';
  overlay.onclick = (e) => { if (e.target === overlay) closeAbsenceDetailModal(); };
  overlay.innerHTML = `
    <div class="modal" style="max-width: 640px;">
      <div class="modal-header">
        <div class="modal-title">ព័ត៌មាន​លម្អិត​នៃ​ការ​អវត្តមាន</div>
        <button class="btn btn-secondary btn-sm" onclick="closeAbsenceDetailModal()"><i class="fas fa-xmark official-icon"></i>បិទ</button>
      </div>
      <div class="abs-detail-header">
        ${photoHtml}
        <div style="flex:1;">
          <div class="abs-detail-name">${escapeHtml(student.nameKh)}</div>
          <div class="abs-detail-meta">
            ${student.studentId ? `អត្តលេខ ៖ ${escapeHtml(student.studentId)} · ` : ''}${escapeHtml(student.gender || '')}
          </div>
        </div>
      </div>
      <div class="abs-detail-stats">
        <span class="abs-stat-pill absent"><i class="fas fa-xmark official-icon"></i>អវត្តមាន ៖ ${toKhmerNum(details.absent)} លើក</span>
        <span class="abs-stat-pill permission">P មានច្បាប់ ៖ ${toKhmerNum(details.permission)} លើក</span>
        <span class="abs-stat-pill total">សរុប ៖ ${toKhmerNum(details.total)} លើក</span>
      </div>
      ${rowsHtml}
    </div>
  `;
  document.body.appendChild(overlay);
}

function closeAbsenceDetailModal() {
  const overlay = document.getElementById('absence-detail-modal');
  if (overlay) overlay.remove();
}

function renderTopAbsentWidget(genderFilter, label, color) {
  const top3 = getTopAbsentStudents(genderFilter, 3);
  if (top3.length === 0) {
    return `<div class="top-absent-empty">មិនទាន់មានទិន្នន័យ</div>`;
  }
  return top3.map((x, i) => `
    <div class="top-absent-row" onclick="showAbsenceDetailModal('${escapeHtml(x.student.id)}')" title="ចុចដើម្បីមើលព័ត៌មានលម្អិត">
      <div class="top-absent-rank" style="background:${i === 0 ? '#e8b84b' : i === 1 ? '#b0bec5' : i === 2 ? '#cd8c5c' : 'var(--bg-primary)'}; color:${i < 3 ? '#fff' : 'var(--text-secondary)'};">${i + 1}</div>
      <div class="top-absent-photo">
        ${x.student.photo
          ? `<img src="${x.student.photo}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;border:2px solid var(--border);">`
          : `<div style="width:34px;height:34px;border-radius:50%;background:var(--accent-light);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.85rem;color:var(--accent-dark);">${escapeHtml((x.student.nameKh||'?')[0])}</div>`
        }
      </div>
      <div class="top-absent-info">
        <div class="top-absent-name">${escapeHtml(x.student.nameKh)}</div>
        <div class="top-absent-detail">
          <span class="top-absent-badge absent-badge"><i class="fas fa-xmark" style="margin-right:3px;"></i>${x.absent}</span>
          <span class="top-absent-badge perm-badge">P ${x.permission}</span>
        </div>
      </div>
      <div class="top-absent-total" style="color:${color};">${x.total}</div>
    </div>
  `).join('');
}

function renderDashboard() {
  const total = appData.students.length;
  const male = appData.students.filter(s => s.gender === 'ប្រុស').length;
  const female = appData.students.filter(s => s.gender === 'ស្រី').length;
  const today = todayStr();
  const todayDay = appData.attendance[today] || {};
  let absentToday = 0, permToday = 0;
  ATT_SESSIONS.forEach(sess => {
    const sd = todayDay[sess.key] || {};
    Object.values(sd).forEach(v => {
      if (v === 'absent') absentToday++;
      else if (v === 'permission') permToday++;
    });
  });

  // dropped stats
  const dropped = Array.isArray(appData.droppedStudents) ? appData.droppedStudents : [];
  const droppedTotal = dropped.length;
  const droppedMale = dropped.filter(s => s.gender === 'ប្រុស').length;
  const droppedFemale = dropped.filter(s => s.gender === 'ស្រី').length;
  // most recent drop date
  const lastDrop = dropped.length > 0
    ? dropped.reduce((a, b) => (a.droppedDate || '') > (b.droppedDate || '') ? a : b)
    : null;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  function fmtDate(d) { if (!d) return ''; const dt = new Date(d); return isNaN(dt) ? d : `${dt.getDate()} ${khMonths[dt.getMonth()]} ${dt.getFullYear()}`; }

  // reason breakdown (top 2)
  const reasonCount = {};
  dropped.forEach(s => { reasonCount[s.droppedReason || 'ផ្សេងៗ'] = (reasonCount[s.droppedReason || 'ផ្សេងៗ'] || 0) + 1; });
  const topReasons = Object.entries(reasonCount).sort((a, b) => b[1] - a[1]).slice(0, 2);

  document.getElementById('main-content').innerHTML = `
  <div class="page-dashboard">
    <div class="page-header" style="margin-bottom: 24px; border-bottom: 1.5px solid var(--border); padding-bottom: 14px; display: flex; justify-content: space-between; align-items: center;">
      <h2 class="page-title" style="font-family: 'Moul', 'Khmer OS Muol', serif; color: var(--accent-dark); font-size: 1.6rem; margin: 0;"><i class="fas fa-school official-icon" style="color: var(--accent);"></i>ផ្ទាំងគ្រប់គ្រងទូទៅ</h2>
      <div class="page-actions">
        <span style="background: var(--accent-dark); color: #fff; padding: 6px 16px; border-radius: 20px; font-size: 0.85rem; font-weight: 600; font-family:'Siemreap', sans-serif; border: 1.5px solid var(--accent);"><i class="fas fa-calendar-alt official-icon"></i>ឆ្នាំសិក្សា ${toKhmerNum(appData.settings.schoolYear)}</span>
      </div>
    </div>

    <div class="card-grid">
      <div class="shell-card" style="display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;">
        <div class="dash-stat-icon dash-stat-icon--primary"><i class="fas fa-user-graduate"></i></div>
        <div style="font-family: 'Moul', 'Khmer OS Muol', serif; font-size: 1.6rem; color: var(--accent); margin-bottom: 4px;">
          ${toKhmerNum2(total)} នាក់
        </div>
        <div style="font-family: 'Khmer OS Siemreap', sans-serif; font-size: 0.85rem; color: var(--text-primary); font-weight: 600;">សិស្សសរុប</div>
      </div>

      <div class="shell-card" style="display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;">
        <div class="dash-stat-icon dash-stat-icon--female"><i class="fas fa-person-dress"></i></div>
        <div style="font-family: 'Moul', 'Khmer OS Muol', serif; font-size: 1.6rem; color: #B0577F; margin-bottom: 4px;">
          ${toKhmerNum2(female)} នាក់
        </div>
        <div style="font-family: 'Khmer OS Siemreap', sans-serif; font-size: 0.85rem; color: var(--text-primary); font-weight: 600;">សិស្សស្រី</div>
      </div>

      <div class="shell-card" style="display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;">
        <div class="dash-stat-icon dash-stat-icon--danger"><i class="fas fa-user-xmark"></i></div>
        <div style="font-family: 'Moul', 'Khmer OS Muol', serif; font-size: 1.6rem; color: var(--danger); margin-bottom: 4px;">
          ${toKhmerNum2(absentToday)} នាក់
        </div>
        <div style="font-family: 'Khmer OS Siemreap', sans-serif; font-size: 0.85rem; color: var(--text-primary); font-weight: 600;">អវត្តមានថ្ងៃនេះ</div>
      </div>

      <div class="shell-card" style="display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;">
        <div class="dash-stat-icon dash-stat-icon--success"><i class="fas fa-file-signature"></i></div>
        <div style="font-family: 'Moul', 'Khmer OS Muol', serif; font-size: 1.6rem; color: var(--success); margin-bottom: 4px;">
          ${toKhmerNum2(permToday)} នាក់
        </div>
        <div style="font-family: 'Khmer OS Siemreap', sans-serif; font-size: 0.85rem; color: var(--text-primary); font-weight: 600;">សុំច្បាប់ថ្ងៃនេះ</div>
      </div>
    </div>

    <!-- ===== DROPPED + QUICK GUIDE SIDE BY SIDE ===== -->
    <div style="display:flex;gap:16px;margin-bottom:24px;align-items:stretch;flex-wrap:wrap;">

      ${droppedTotal > 0 ? `
      <!-- DROPPED STUDENTS SMART CARD -->
      <div onclick="navigate('students-dropped')" class="shell-card" style="flex:1; min-width:300px; padding:0; cursor:pointer;" onmouseover="this.style.transform='translateY(-3px)'" onmouseout="this.style.transform='none'">
        <div style="background:linear-gradient(135deg, #A93F3F, #C25959);padding:11px 16px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border);">
          <div style="display:flex;align-items:center;gap:8px;">
            <i class="fas fa-user-slash" style="color:#fff;font-size:1.05rem;"></i>
            <span style="color:#fff;font-weight:700;font-size:0.92rem;font-family:'Moul','Khmer OS Muol',serif;">សិស្សបោះបង់ការសិក្សា</span>
          </div>
          <span style="color:rgba(255,255,255,0.85);font-size:0.75rem;white-space:nowrap;font-family:'Siemreap',sans-serif;">មើលបញ្ជី →</span>
        </div>
        <div style="padding:16px;display:grid;grid-template-columns:auto 1fr auto;gap:0;align-items:center;">
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;width:72px;height:72px;border-radius:50%;background:linear-gradient(135deg, #A93F3F, #C25959);color:#fff;margin-right:14px;flex-shrink:0;box-shadow:0 4px 10px rgba(194,74,74,0.22);">
            <div style="font-size:1.8rem;font-weight:800;line-height:1;font-family:'Moul','Khmer OS Muol',serif;">${toKhmerNum2(droppedTotal)}</div>
            <div style="font-size:0.62rem;opacity:0.9;font-family:'Siemreap',sans-serif;">នាក់</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;font-family:'Siemreap',sans-serif;">
            <div>
              <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                <span style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-mars" style="color:#2c5b8f;margin-right:5px;"></i>ប្រុស</span>
                <span style="font-size:0.78rem;font-weight:700;color:#2c5b8f;">${toKhmerNum2(droppedMale)} នាក់</span>
              </div>
              <div style="background:var(--bg-primary);border-radius:6px;height:7px;overflow:hidden;">
                <div style="height:100%;width:${droppedTotal>0?Math.round(droppedMale/droppedTotal*100):0}%;background:linear-gradient(90deg,#2c5b8f,#4a90d9);border-radius:6px;"></div>
              </div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                <span style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-venus" style="color:#8f2c6e;margin-right:5px;"></i>ស្រី</span>
                <span style="font-size:0.78rem;font-weight:700;color:#8f2c6e;">${toKhmerNum2(droppedFemale)} នាក់</span>
              </div>
              <div style="background:var(--bg-primary);border-radius:6px;height:7px;overflow:hidden;">
                <div style="height:100%;width:${droppedTotal>0?Math.round(droppedFemale/droppedTotal*100):0}%;background:linear-gradient(90deg,#8f2c6e,#d96aac);border-radius:6px;"></div>
              </div>
            </div>
            ${topReasons.length > 0 ? `
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:1px;">
              ${topReasons.map(([r, c]) => `<span style="background:rgba(239,68,68,0.1);color:var(--danger);border:1px solid rgba(239,68,68,0.25);border-radius:20px;font-size:0.72rem;padding:1px 8px;">${escapeHtml(r)}: ${toKhmerNum2(c)}</span>`).join('')}
            </div>` : ''}
          </div>
          ${lastDrop ? `
          <div style="border-left:1px solid var(--border);padding-left:14px;margin-left:14px;text-align:center;flex-shrink:0;font-family:'Siemreap',sans-serif;">
            <div style="font-size:0.68rem;color:var(--text-secondary);margin-bottom:2px;">ចុងក្រោយ</div>
            <div style="font-size:0.78rem;font-weight:600;color:var(--text-primary);max-width:85px;line-height:1.3;">${escapeHtml(lastDrop.nameKh)}</div>
            <div style="font-size:0.68rem;color:var(--danger);margin-top:3px;">${fmtDate(lastDrop.droppedDate)}</div>
          </div>` : ''}
        </div>
      </div>
      ` : ''}

      <!-- QUICK GUIDE CARD -->
      <div class="shell-card" style="flex:1; min-width:300px; padding:0;">
        <div style="background:linear-gradient(135deg, var(--accent-dark), var(--accent));padding:11px 16px;display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--border);">
          <i class="fas fa-th-large" style="color:#DBEAFE; font-size:1.05rem;"></i>
          <span style="color:#fff;font-weight:700;font-size:0.92rem;font-family:'Moul','Khmer OS Muol',serif;">ការណែនាំរហ័ស</span>
        </div>
        <div style="padding:14px 16px;display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button onclick="openStudentModal()" style="display:flex;align-items:center;gap:10px;background:var(--bg-primary);border:1px solid var(--border);border-radius:10px;padding:10px 12px;cursor:pointer;transition:border-color 0.2s,box-shadow 0.2s;text-align:left;font-family:'Siemreap',sans-serif;" onmouseover="this.style.borderColor='var(--accent)';this.style.boxShadow='0 2px 8px rgba(15,23,42,0.06)'" onmouseout="this.style.borderColor='var(--border)';this.style.boxShadow='none'">
            <div style="width: 38px; height: 38px; border-radius: 9px; background: #EFF6FF; color: #2B5B84; border: 1px solid #BFDBFE; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <i class="fas fa-user-plus" style="font-size:1rem;"></i>
            </div>
            <div>
              <div style="font-weight:700;font-size:0.82rem;color:var(--text-primary);">បន្ថែមសិស្ស</div>
              <div style="font-size:0.7rem;color:var(--text-secondary);margin-top:1px;">ថ្មី</div>
            </div>
          </button>
          <button onclick="navigate('attendance-daily')" style="display:flex;align-items:center;gap:10px;background:var(--bg-primary);border:1px solid var(--border);border-radius:10px;padding:10px 12px;cursor:pointer;transition:border-color 0.2s,box-shadow 0.2s;text-align:left;font-family:'Siemreap',sans-serif;" onmouseover="this.style.borderColor='var(--success)';this.style.boxShadow='0 2px 8px rgba(15,23,42,0.06)'" onmouseout="this.style.borderColor='var(--border)';this.style.boxShadow='none'">
            <div style="width: 38px; height: 38px; border-radius: 9px; background: #ECFDF5; color: #2E7D63; border: 1px solid #A7F3D0; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <i class="fas fa-calendar-check" style="font-size:1rem;"></i>
            </div>
            <div>
              <div style="font-weight:700;font-size:0.82rem;color:var(--text-primary);">អវត្តមាន</div>
              <div style="font-size:0.7rem;color:var(--text-secondary);margin-top:1px;">កត់ត្រាប្រចាំថ្ងៃ</div>
            </div>
          </button>
          <button onclick="navigate('exam-monthly')" style="display:flex;align-items:center;gap:10px;background:var(--bg-primary);border:1px solid var(--border);border-radius:10px;padding:10px 12px;cursor:pointer;transition:border-color 0.2s,box-shadow 0.2s;text-align:left;font-family:'Siemreap',sans-serif;" onmouseover="this.style.borderColor='#B0577F';this.style.boxShadow='0 2px 8px rgba(15,23,42,0.06)'" onmouseout="this.style.borderColor='var(--border)';this.style.boxShadow='none'">
            <div style="width: 38px; height: 38px; border-radius: 9px; background: #FDF2F8; color: #B0577F; border: 1px solid #FBCFE8; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <i class="fas fa-pen-to-square" style="font-size:1rem;"></i>
            </div>
            <div>
              <div style="font-weight:700;font-size:0.82rem;color:var(--text-primary);">បញ្ចូលពិន្ទុ</div>
              <div style="font-size:0.7rem;color:var(--text-secondary);margin-top:1px;">ប្រចាំខែ</div>
            </div>
          </button>
          <button onclick="navigate('data-export')" style="display:flex;align-items:center;gap:10px;background:var(--bg-primary);border:1px solid var(--border);border-radius:10px;padding:10px 12px;cursor:pointer;transition:border-color 0.2s,box-shadow 0.2s;text-align:left;font-family:'Siemreap',sans-serif;" onmouseover="this.style.borderColor='#475569';this.style.boxShadow='0 2px 8px rgba(15,23,42,0.06)'" onmouseout="this.style.borderColor='var(--border)';this.style.boxShadow='none'">
            <div style="width: 38px; height: 38px; border-radius: 9px; background: #F1F5F9; color: #334155; border: 1px solid #CBD5E1; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <i class="fas fa-file-export" style="font-size:1rem;"></i>
            </div>
            <div>
              <div style="font-weight:700;font-size:0.82rem;color:var(--text-primary);">នាំចេញ</div>
              <div style="font-size:0.7rem;color:var(--text-secondary);margin-top:1px;">រក្សាទុកទិន្នន័យ</div>
            </div>
          </button>
        </div>
      </div>

    </div>

    ${(() => {
      // ===== SEM1 + SEM2 NOT-SAT SMART CARDS (ឆ្វេង-ស្តាំ) =====
      if (appData.students.length === 0) return '';

      let semSubjects = getSemesterSubjects();
      if (semSubjects.length === 0) semSubjects = appData.subjects;
      if (semSubjects.length === 0) return '';

      // --- SEM1 ---
      const notSat = appData.students.filter(st => {
        const hasSem1 = semSubjects.some(sub => {
          const d = getExamData(st.id, sub.name);
          const v = d['sem1'];
          return v !== '' && v !== null && v !== undefined && !isNaN(parseFloat(v));
        });
        return !hasSem1;
      });
      const ns_total  = notSat.length;
      const ns_male   = notSat.filter(s => s.gender === 'ប្រុស').length;
      const ns_female = notSat.filter(s => s.gender === 'ស្រី').length;
      const ns_sat    = appData.students.length - ns_total;
      const ns_pct    = Math.round(ns_total / appData.students.length * 100);
      const preview = ns_total > 0
        ? notSat.slice(0, 3).map(s => escapeHtml(s.nameKh)).join('، ') + (ns_total > 3 ? ` <span style="color:var(--accent);">+${ns_total - 3} ទៀត</span>` : '')
        : '<span style="color:var(--success);font-weight:600;"><i class="fas fa-check-circle official-icon"></i>គ្រប់គ្នា!</span>';
      const headerColor  = ns_total > 0 ? 'linear-gradient(135deg,var(--accent-dark),var(--accent))' : 'linear-gradient(135deg,var(--success),#3F9679)';
      const borderColor  = ns_total > 0 ? 'var(--border)' : '#A7F3D0';
      const circleColor  = ns_total > 0 ? 'linear-gradient(135deg,var(--accent-dark),var(--accent))' : 'linear-gradient(135deg,var(--success),#3F9679)';
      const hoverShadow  = ns_total > 0 ? '0 4px 16px rgba(43,91,132,0.14)' : '0 4px 16px rgba(46,125,99,0.14)';
      const circleLabel  = ns_total > 0 ? `${ns_total}<div style="font-size:0.65rem;opacity:0.9;">នាក់</div>` : `<i class="fas fa-check" style="font-size:1.6rem;"></i>`;

      // --- SEM2 ---
      const notSat2 = appData.students.filter(st => {
        const hasSem2 = semSubjects.some(sub => {
          const d = getExamData(st.id, sub.name);
          const v = d['sem2'];
          return v !== '' && v !== null && v !== undefined && !isNaN(parseFloat(v));
        });
        return !hasSem2;
      });
      const ns2_total  = notSat2.length;
      const ns2_male   = notSat2.filter(s => s.gender === 'ប្រុស').length;
      const ns2_female = notSat2.filter(s => s.gender === 'ស្រី').length;
      const ns2_sat    = appData.students.length - ns2_total;
      const ns2_pct    = Math.round(ns2_total / appData.students.length * 100);
      const preview2 = ns2_total > 0
        ? notSat2.slice(0, 3).map(s => escapeHtml(s.nameKh)).join('، ') + (ns2_total > 3 ? ` <span style="color:#4F5D8A;">+${ns2_total - 3} ទៀត</span>` : '')
        : '<span style="color:var(--success);font-weight:600;"><i class="fas fa-check-circle official-icon"></i>គ្រប់គ្នា!</span>';
      const headerColor2 = ns2_total > 0 ? 'linear-gradient(135deg,#4F5D8A,#6675A6)' : 'linear-gradient(135deg,#2E7D63,#3F9679)';
      const borderColor2 = ns2_total > 0 ? '#CBD5E1' : '#A7F3D0';
      const circleColor2 = ns2_total > 0 ? 'linear-gradient(135deg,#4F5D8A,#6675A6)' : 'linear-gradient(135deg,#2E7D63,#3F9679)';
      const hoverShadow2 = ns2_total > 0 ? '0 4px 16px rgba(79,93,138,0.14)' : '0 4px 16px rgba(46,125,99,0.14)';
      const circleLabel2 = ns2_total > 0 ? `${ns2_total}<div style="font-size:0.65rem;opacity:0.9;">នាក់</div>` : `<i class="fas fa-check" style="font-size:1.6rem;"></i>`;

      function semCard({ navigate_to, headerColor, borderColor, circleColor, hoverShadow, circleLabel, pct, total, sat, male, female, preview, accent, sem_total, label }) {
        return `
        <div onclick="navigate('${navigate_to}')" class="shell-card" style="
          border:1px solid ${borderColor}; padding:0; cursor:pointer; flex:1; min-width:300px;
        " onmouseover="this.style.transform='translateY(-3px)'" onmouseout="this.style.transform='none'">
          <div style="background:${headerColor};padding:11px 16px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ${borderColor};">
            <div style="display:flex;align-items:center;gap:8px;">
              <i class="${total > 0 ? 'fas fa-clipboard-list' : 'fas fa-award'}" style="color:#fff;font-size:1.05rem;"></i>
              <span style="color:#fff;font-weight:700;font-size:0.92rem;font-family:'Moul','Khmer OS Muol',serif;">
                ${total > 0 ? `មិនបានប្រឡង${label}` : `ប្រឡង${label} — គ្រប់គ្នា!`}
              </span>
            </div>
            <span style="color:rgba(255,255,255,0.85);font-size:0.75rem;white-space:nowrap;font-family:'Siemreap',sans-serif;">បញ្ចូលពិន្ទុ →</span>
          </div>
          <div style="padding:16px;display:grid;grid-template-columns:auto 1fr;gap:0;align-items:center;">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;width:72px;height:72px;border-radius:50%;background:${circleColor};color:#fff;margin-right:14px;flex-shrink:0;position:relative;box-shadow:0 4px 10px rgba(0,0,0,0.15);">
              <div style="font-size:${total>0?'1.8rem':'1.4rem'};font-weight:800;line-height:1;font-family:'Noto Serif Khmer',serif;text-align:center;">${circleLabel}</div>
              ${total > 0 ? `<div style="position:absolute;bottom:-8px;left:50%;transform:translateX(-50%);background:#fff;color:${accent};font-size:0.62rem;font-weight:700;border-radius:20px;padding:1px 6px;border:1.5px solid ${borderColor};white-space:nowrap;">${pct}%</div>` : ''}
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              <div style="font-size:0.8rem;color:var(--text-secondary);">
                បានប្រឡង <strong style="color:var(--success);">${sat}</strong> · មិនទាន់ <strong style="color:${total>0?accent:'var(--success)'};">${total}</strong> / <strong>${sem_total}</strong> នាក់
              </div>
              ${total > 0 ? `
              <div>
                <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                  <span style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-mars" style="color:#2c5b8f;margin-right:5px;"></i>ប្រុស</span>
                  <span style="font-size:0.78rem;font-weight:700;color:#2c5b8f;">${male} នាក់</span>
                </div>
                <div style="background:var(--bg-primary);border-radius:6px;height:7px;overflow:hidden;">
                  <div style="height:100%;width:${total>0?Math.round(male/total*100):0}%;background:linear-gradient(90deg,#2c5b8f,#4a90d9);border-radius:6px;"></div>
                </div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;margin-bottom:2px;">
                  <span style="font-size:0.78rem;color:var(--text-secondary);"><i class="fas fa-venus" style="color:#8f2c6e;margin-right:5px;"></i>ស្រី</span>
                  <span style="font-size:0.78rem;font-weight:700;color:#8f2c6e;">${female} នាក់</span>
                </div>
                <div style="background:var(--bg-primary);border-radius:6px;height:7px;overflow:hidden;">
                  <div style="height:100%;width:${total>0?Math.round(female/total*100):0}%;background:linear-gradient(90deg,#8f2c6e,#d96aac);border-radius:6px;"></div>
                </div>
              </div>` : ''}
              <div style="font-size:0.76rem;color:var(--text-secondary);line-height:1.6;border-top:1px dashed var(--border);padding-top:5px;margin-top:2px;">
                ${total > 0 ? `<i class="fas fa-bookmark" style="color:${accent};margin-right:5px;"></i>${preview}` : preview}
              </div>
            </div>
          </div>
        </div>`;
      }

      return `
      <!-- ===== SEM1 + SEM2 SMART CARDS ===== -->
      <div style="display:flex;gap:16px;margin-bottom:24px;align-items:stretch;">
        ${semCard({ navigate_to:'exam-semester1', headerColor, borderColor, circleColor, hoverShadow, circleLabel, pct:ns_pct, total:ns_total, sat:ns_sat, male:ns_male, female:ns_female, preview, accent:'var(--accent)', sem_total:appData.students.length, label:'ឆមាសទី ១' })}
        ${semCard({ navigate_to:'exam-semester2', headerColor:headerColor2, borderColor:borderColor2, circleColor:circleColor2, hoverShadow:hoverShadow2, circleLabel:circleLabel2, pct:ns2_pct, total:ns2_total, sat:ns2_sat, male:ns2_male, female:ns2_female, preview:preview2, accent:'#4F5D8A', sem_total:appData.students.length, label:'ឆមាសទី ២' })}
      </div>`;
    })()}


    ${total > 0 ? `
    <div class="top-absent-grid">
      <div class="shell-card top-absent-card" style="border-top: 4px solid #2c5b8f;">
        <h3 class="section-title" style="color:#2c5b8f; margin:0 0 14px; font-family:'Moul', 'Khmer OS Muol', serif; font-size: 0.95rem;"><i class="fas fa-mars official-icon"></i>ប្រុស — អវត្តមានលើសពី ៣ ដង</h3>
        <div class="top-absent-list">
          ${renderTopAbsentWidget('ប្រុស', 'ប្រុស', 'var(--danger)')}
        </div>
        <div style="margin-top:16px; border-top: 1px solid var(--border); padding-top: 12px;">
          <button class="btn btn-secondary btn-sm" onclick="navigate('attendance-daily')" style="font-family:'Siemreap', sans-serif;"><i class="fas fa-clipboard-list official-icon"></i>មើលអវត្តមាន</button>
        </div>
      </div>
      <div class="shell-card top-absent-card" style="border-top: 4px solid #8f2c6e;">
        <h3 class="section-title" style="color:#8f2c6e; margin:0 0 14px; font-family:'Moul', 'Khmer OS Muol', serif; font-size: 0.95rem;"><i class="fas fa-venus official-icon"></i>ស្រី — អវត្តមានលើសពី ៣ ដង</h3>
        <div class="top-absent-list">
          ${renderTopAbsentWidget('ស្រី', 'ស្រី', 'var(--danger)')}
        </div>
        <div style="margin-top:16px; border-top: 1px solid var(--border); padding-top: 12px;">
          <button class="btn btn-secondary btn-sm" onclick="navigate('attendance-daily')" style="font-family:'Siemreap', sans-serif;"><i class="fas fa-clipboard-list official-icon"></i>មើលអវត្តមាន</button>
        </div>
      </div>
    </div>
    ` : `
      <div class="shell-card" style="border-left: 4px solid var(--warning);">
        <h3 class="section-title" style="font-family:'Moul', 'Khmer OS Muol', serif;"><i class="fas fa-circle-info official-icon" style="color:var(--accent-dark);"></i>ចាប់ផ្តើម</h3>
        <p style="font-family:'Siemreap', sans-serif; margin-top: 8px;">មិនទាន់មានទិន្នន័យសិស្សនៅឡើយទេ។ សូមចាប់ផ្តើមដោយបន្ថែមសិស្សថ្មី ឬនាំចូលទិន្នន័យពីឯកសារ JSON ដែលបានបម្រុងទុក។</p>
      </div>
    `}
  `;
}

/* ========================================================
   STUDENTS - LIST
   ======================================================== */
let currentStudentPage = 1;
const studentsPerPage = 11;

let hiddenStudentCols = JSON.parse(localStorage.getItem('hiddenStudentCols') || '["nameEn"]');
function toggleStudentCol(col) {
  if (hiddenStudentCols.includes(col)) {
    hiddenStudentCols = hiddenStudentCols.filter(c => c !== col);
  } else {
    hiddenStudentCols.push(col);
  }
  localStorage.setItem('hiddenStudentCols', JSON.stringify(hiddenStudentCols));
  filterStudents(false);
}
function toggleStudentColMenu() {
  const m = document.getElementById('col-menu');
  if (m) m.style.display = m.style.display === 'none' ? 'flex' : 'none';
}
// លាក់ menu ដោយស្វ័យប្រវត្តិ បន្ទាប់ពី mouse ចេញ (មាន grace ~300ms កុំឲ្យបិទភ្លាមពេលឆ្លងចន្លោះ)
let _colMenuHideTimer = null;
function scheduleHideColMenu() {
  clearTimeout(_colMenuHideTimer);
  _colMenuHideTimer = setTimeout(() => {
    const m = document.getElementById('col-menu');
    if (m) m.style.display = 'none';
  }, 300);
}
function cancelHideColMenu() {
  clearTimeout(_colMenuHideTimer);
}

function renderStudentsList() {
  currentStudentPage = 1;
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">បញ្ជីសិស្ស</h2>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="openStudentModal()" style="display:inline-flex;align-items:center;gap:6px;">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> 
          បន្ថែមសិស្ស
        </button>
        <button class="btn btn-secondary" onclick="navigate('students-print')" style="display:inline-flex;align-items:center;gap:6px;">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
          ព្រីន
        </button>
      </div>
    </div>

    </div>

    <div class="filter-bar">
      <div style="position:relative; display:inline-block;" onmouseleave="scheduleHideColMenu()" onmouseenter="cancelHideColMenu()">
        <button class="btn btn-secondary" onclick="toggleStudentColMenu()" style="display:inline-flex;align-items:center;gap:6px; padding: 10px 14px; border: 1.5px solid transparent; font-size: 0.95rem;">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> លាក់/បង្ហាញជួរឈរ
        </button>
        <div id="col-menu" style="display:none; position:absolute; top:100%; left:0; background:var(--bg-secondary); border:1px solid var(--border); border-radius:8px; padding:12px; z-index:100; box-shadow:var(--shadow-md); width:200px; margin-top:4px; flex-direction:column; gap:4px; text-align: left;">
          ${[
            {k:'photo', l:'រូបថត'}, {k:'id', l:'អត្តលេខ'}, {k:'nameKh', l:'គោត្តនាម-នាម'}, 
            {k:'nameEn', l:'ឈ្មោះឡាតាំង'}, {k:'gender', l:'ភេទ'}, {k:'dob', l:'ថ្ងៃខែឆ្នាំកំណើត'}, 
            {k:'fromSchool', l:'មកពី'}, {k:'address', l:'អាសយដ្ឋានបច្ចុប្បន្ន'}, {k:'action', l:'សកម្មភាព'}
          ].map(c => `
            <label style="display:flex; align-items:center; gap:8px; padding:4px 0; cursor:pointer; margin:0; font-weight:normal;">
              <input type="checkbox" style="flex:none; min-width:auto; width:16px; height:16px; margin:0; padding:0; box-shadow:none;" ${!hiddenStudentCols.includes(c.k) ? 'checked' : ''} onchange="toggleStudentCol('${c.k}')">
              <span style="white-space:nowrap;">${c.l}</span>
            </label>
          `).join('')}
        </div>
      </div>
      <div style="position:relative;">
        <svg style="position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--text-secondary); pointer-events:none;" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="text" id="search-input" placeholder="ស្វែងរកតាមឈ្មោះ ឬអត្តលេខ..." oninput="filterStudents(true)" style="padding-left:38px;">
      </div>
      <div style="position:relative;">
        <svg style="position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--text-secondary); pointer-events:none;" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
        <select id="search-school" onchange="filterStudents(true)" style="padding-left:38px;">
          <option value="">មកពីសាលា (ទាំងអស់)</option>
          ${getUniqueValues('fromSchool').map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('')}
        </select>
      </div>
      <div style="position:relative;">
        <svg style="position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--text-secondary); pointer-events:none;" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
        <select id="search-address" onchange="filterStudents(true)" style="padding-left:38px;">
          <option value="">ទីលំនៅ (ទាំងអស់)</option>
          ${getUniqueValues('address').map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('')}
        </select>
      </div>
      <div style="position:relative;">
        <svg style="position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--text-secondary); pointer-events:none;" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
        <select id="filter-gender" onchange="filterStudents(true)" style="padding-left:38px;">
          <option value="">ភេទ (ទាំងអស់)</option>
          <option value="ប្រុស">ប្រុស</option>
          <option value="ស្រី">ស្រី</option>
        </select>
      </div>
    </div>


    <div class="table-wrapper">
      <table id="students-table">
      </table>
    </div>

    <div id="pagination-controls" style="display:flex; justify-content:center; gap: 8px; margin-top: 15px; margin-bottom: 15px;"></div>

    <div class="results-footer" id="results-footer">
    </div>
  `;
  filterStudents(true);
}

// តម្រៀបសិស្សតាមលំដាប់អក្ខរក្រមឈ្មោះខ្មែរ
function sortStudentsByName(list) {
  return [...list].sort((a, b) => {
    return (a.nameKh || '').localeCompare(b.nameKh || '', 'km');
  });
}

// ទាញយកតម្លៃដែលមិនស្ទួនពីវាលណាមួយរបស់សិស្ស (សម្រាប់ combobox)
function getUniqueValues(field) {
  const values = appData.students
    .map(s => (s[field] || '').trim())
    .filter(v => v !== '');
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, 'km'));
}

function renderStudentsTableContent(list, startIndex = 0) {
  const isHidden = (col) => hiddenStudentCols.includes(col) ? 'display:none;' : '';

  if (list.length === 0) {
    return `<tbody><tr><td colspan="10"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div><div>មិនទាន់មានសិស្ស</div></div></td></tr></tbody>`;
  }
  return `
    <thead>
      <tr>
        <th>ល.រ</th>
        <th style="${isHidden('photo')}">រូបថត</th>
        <th style="${isHidden('id')}">អត្តលេខ</th>
        <th style="${isHidden('nameKh')}">គោត្តនាម-នាម</th>
        <th style="${isHidden('nameEn')}">ឈ្មោះឡាតាំង</th>
        <th style="${isHidden('gender')}">ភេទ</th>
        <th style="${isHidden('dob')}">ថ្ងៃខែឆ្នាំកំណើត</th>
        <th style="${isHidden('fromSchool')}">មកពី</th>
        <th style="${isHidden('address')}">អាសយដ្ឋានបច្ចុប្បន្ន</th>
        <th style="text-align: center; ${isHidden('action')}">សកម្មភាព</th>
      </tr>
    </thead>
    <tbody>
      ${list.map((s, i) => `
        <tr>
          <td>${startIndex + i + 1}</td>
          <td style="${isHidden('photo')}"><img src="${getStudentPhotoSrc(s)}" class="student-photo" style="object-fit:${s.photo ? 'cover' : 'contain'};background:#fff;" alt=""></td>
          <td style="${isHidden('id')}"><strong>${escapeHtml(s.studentId)}</strong></td>
          <td style="${isHidden('nameKh')}">
            <a href="#" onclick="event.preventDefault(); viewStudent('${s.id}')" style="font-weight: 500; color: #b73300; text-decoration: none;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'">${escapeHtml(s.nameKh)}</a>
          </td>
          <td style="${isHidden('nameEn')}">${escapeHtml(s.nameEn)}</td>
          <td style="${isHidden('gender')}"><span class="badge badge-${s.gender === 'ប្រុស' ? 'male' : 'female'}">${escapeHtml(s.gender)}</span></td>
          <td style="${isHidden('dob')}">${escapeHtml(s.dob)}</td>
          <td style="${isHidden('fromSchool')}">${escapeHtml(s.fromSchool || '-')}</td>
          <td style="${isHidden('address')}">${escapeHtml(s.address || '-')}</td>
          <td style="text-align: center; ${isHidden('action')}">
            <div class="actions-cell" style="justify-content: center;">
              <button class="btn btn-primary btn-sm" onclick="editStudent('${s.id}')" title="កែប្រែ"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>
              <button class="btn btn-warning btn-sm" onclick="openDropStudentModal('${s.id}')" title="បោះបង់ (រក្សាទុកទិន្នន័យ)"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg></button>
              <button class="btn btn-danger btn-sm" onclick="deleteStudent('${s.id}')" title="លុប"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
            </div>
          </td>
        </tr>
      `).join('')}
    </tbody>
  `;
}

function filterStudents(resetPage = false) {
  if (resetPage) currentStudentPage = 1;
  const q = document.getElementById('search-input').value.toLowerCase();
  const school = document.getElementById('search-school').value;
  const address = document.getElementById('search-address').value;
  const g = document.getElementById('filter-gender').value;
  const filtered = appData.students.filter(s => {
    const matchText = !q || s.nameKh.toLowerCase().includes(q) || (s.nameEn || '').toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q);
    const matchSchool = !school || (s.fromSchool || '').trim() === school;
    const matchAddress = !address || (s.address || '').trim() === address;
    const matchGender = !g || s.gender === g;
    return matchText && matchSchool && matchAddress && matchGender;
  });
  
  const sorted = sortStudentsByName(filtered);
  const totalPages = Math.ceil(sorted.length / studentsPerPage) || 1;
  if (currentStudentPage > totalPages) currentStudentPage = totalPages;
  
  const startIndex = (currentStudentPage - 1) * studentsPerPage;
  const paginated = sorted.slice(startIndex, startIndex + studentsPerPage);

  document.getElementById('students-table').innerHTML = renderStudentsTableContent(paginated, startIndex);

  // Update pagination controls
  renderPaginationControls(totalPages);

  // ធ្វើបច្ចុប្បន្នភាព footer បង្ហាញលទ្ធផល
  const hasFilter = q || school || address || g;
  const countEl = document.getElementById('results-count') || document.getElementById('results-footer');
  if (countEl) {
    const maleCount = filtered.filter(s => s.gender === 'ប្រុស').length;
    const femaleCount = filtered.filter(s => s.gender === 'ស្រី').length;
    countEl.innerHTML = `
      <span class="results-count" id="results-count">
        ${hasFilter ? '<i class="fas fa-magnifying-glass official-icon"></i>រកឃើញ' : 'បង្ហាញសរុប'} <strong>${filtered.length}</strong> / ${appData.students.length} សិស្ស
        <span class="results-breakdown">(ប្រុស ${maleCount} · ស្រី ${femaleCount})</span>
        ${(appData.droppedStudents||[]).length > 0 ? `<span style="margin-left:10px;color:var(--danger,#c62828);font-size:0.82rem;cursor:pointer;" onclick="navigate('students-dropped')"><i class="fas fa-user-slash official-icon"></i>បោះបង់ ${(appData.droppedStudents||[]).length} នាក់</span>` : ''}
      </span>
    `;
  }
}

function renderPaginationControls(totalPages) {
  const container = document.getElementById('pagination-controls');
  if (!container) return;
  if (totalPages <= 1) {
    container.innerHTML = '';
    return;
  }
  let html = '';
  html += `<button class="btn btn-secondary btn-sm" onclick="changeStudentPage(${currentStudentPage - 1})" ${currentStudentPage === 1 ? 'disabled' : ''}>&laquo; មុន</button>`;
  
  for (let i = 1; i <= totalPages; i++) {
     if (i === 1 || i === totalPages || (i >= currentStudentPage - 2 && i <= currentStudentPage + 2)) {
        html += `<button class="btn btn-sm ${i === currentStudentPage ? 'btn-primary' : 'btn-secondary'}" onclick="changeStudentPage(${i})">${i}</button>`;
     } else if (i === currentStudentPage - 3 || i === currentStudentPage + 3) {
        html += `<span style="padding: 4px 8px;">...</span>`;
     }
  }

  html += `<button class="btn btn-secondary btn-sm" onclick="changeStudentPage(${currentStudentPage + 1})" ${currentStudentPage === totalPages ? 'disabled' : ''}>បន្ទាប់ &raquo;</button>`;
  container.innerHTML = html;
}

function changeStudentPage(page) {
  currentStudentPage = page;
  filterStudents(false);
}

/* ========================================================
   STUDENTS - ADD/EDIT FORM
   ======================================================== */
function renderStudentForm(student) {
  // ផ្ទុក​ទម្រង់​ជា pop up (modal) ជំនួស​ការ​បើក​ទំព័រ​ដាច់​ដោយ​ឡែក
  openStudentModal(student);
}

// បង្កើត​ខ្លឹមសារ​ទម្រង់​សិស្ស (ប្រើ​រួម​គ្នា​សម្រាប់ modal)
function studentFormInnerHtml(student) {
  const s = student || { id: null, studentId: '', nameKh: '', nameEn: '', gender: 'ប្រុស', dob: '', fromSchool: '', isRepeater: false, address: '', photo: '', parents: { fatherName: '', fatherJob: '', fatherPhone: '', motherName: '', motherJob: '', motherPhone: '', address: '' } };
  // "កែប្រែ" លុះត្រាតែ​មាន id ពិត និង​មិន​មែន​ជា​ការ​បន្ថែម​ថ្មី​ដែល​ផ្អាក​ទុក
  const isEdit = !!(s.id) && !s.isNew;
  return `
    <form id="student-form" onsubmit="event.preventDefault(); saveStudent(${isEdit ? `'${s.id}'` : 'null'});">
        <input type="hidden" name="_editId" value="${isEdit ? escapeHtml(s.id) : ''}">
        <div class="student-form-cols">
        <fieldset class="form-frame">
        <legend>ព័ត៌មានសិស្ស</legend>
        <div class="form-grid">
          <div class="form-group">
            <label>អត្តលេខ *</label>
            <input type="text" name="studentId" required value="${escapeHtml(s.studentId)}">
          </div>
          <div class="form-group">
            <label>គោត្តនាម-នាម *</label>
            <input type="text" name="nameKh" required value="${escapeHtml(s.nameKh)}">
          </div>
          <div class="form-group">
            <label>ឈ្មោះឡាតាំង</label>
            <input type="text" name="nameEn" value="${escapeHtml(s.nameEn)}">
          </div>
          <div class="form-group">
            <label>ភេទ *</label>
            <div class="radio-row">
              <label class="radio-pill"><input type="radio" name="gender" value="ប្រុស" ${s.gender !== 'ស្រី' ? 'checked' : ''} required> ប្រុស</label>
              <label class="radio-pill"><input type="radio" name="gender" value="ស្រី" ${s.gender === 'ស្រី' ? 'checked' : ''}> ស្រី</label>
            </div>
          </div>
          <div class="form-group">
            <label>ថ្ងៃខែឆ្នាំកំណើត *</label>
            <input type="date" name="dob" required value="${escapeHtml(s.dob)}">
          </div>
          <div class="form-group">
            <label>មកពី</label>
            <input type="text" name="fromSchool" value="${escapeHtml(s.fromSchool)}">
          </div>
          <div class="form-group full-width">
            <label>ទីលំនៅបច្ចុប្បន្ន</label>
            ${buildCombo('address','address', escapeHtml(s.address), getUniqueAddresses(), 'addAddressOption', 'ភូមិ/ឃុំ/ស្រុក...')}
          </div>
          <div class="form-group full-width">
            <label>រូបថតសិស្ស</label>
            <div class="photo-uploader" id="photo-uploader">
              <input type="file" accept="image/*" id="photo-input" onchange="previewPhoto(event)" style="display: none;">
              <input type="hidden" name="photo" id="photo-data" value="${s.photo || ''}">
              <div class="photo-uploader-content" id="photo-uploader-content">
                ${s.photo ? `
                  <img src="${s.photo}" class="photo-preview-img" id="preview-img">
                  <div class="photo-actions">
                    <button type="button" class="btn btn-secondary btn-sm" onclick="openEditExistingPhoto()"><i class="fas fa-pen official-icon"></i>កែរូបភាព</button>
                    <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('photo-input').click()"><i class="fas fa-image official-icon"></i>ប្តូររូបថត</button>
                    <button type="button" class="btn btn-secondary btn-sm" onclick="openCamera()"><i class="fas fa-camera official-icon"></i>ថតរូប</button>
                    <button type="button" class="btn btn-danger btn-sm" onclick="removePhoto()"><i class="fas fa-trash-alt official-icon"></i>លុបរូប</button>
                  </div>
                ` : `
                  <div class="photo-placeholder-big">
                    <div class="photo-icon"><i class="fas fa-camera"></i></div>
                    <div class="photo-hint">មិនទាន់មានរូបថត</div>
                  </div>
                  <div class="photo-actions">
                    <button type="button" class="btn btn-primary btn-anim" onclick="document.getElementById('photo-input').click()"><i class="fas fa-folder-open"></i> ជ្រើសរើសរូបថត</button>
                    <button type="button" class="btn btn-secondary btn-anim" onclick="openCamera()"><i class="fas fa-camera"></i> ថតរូប</button>
                  </div>
                  <small style="color: var(--text-secondary); margin-top: 8px;">JPG, PNG ឬ GIF · ទំហំអតិបរមា 500KB · ឬ​ថត​ផ្ទាល់​ពី​កាមេរ៉ា</small>
                `}
              </div>
            </div>
          </div>
        </div>
        </fieldset>
        <div class="student-form-right">
        <fieldset class="form-frame">
        <legend>ព័ត៌មានឪពុក</legend>
        <div class="form-grid">
          <div class="form-group">
            <label>ឈ្មោះឪពុក</label>
            <input type="text" name="fatherName" value="${escapeHtml(s.parents.fatherName)}">
          </div>
          <div class="form-group">
            <label>មុខរបរ</label>
            ${buildCombo('fatherJob','fatherJob', escapeHtml(s.parents.fatherJob), getUniqueJobs(), 'addJobOption', 'មុខរបរ...')}
          </div>
          <div class="form-group">
            <label>លេខទូរសព្ទ</label>
            <input type="tel" name="fatherPhone" value="${escapeHtml(s.parents.fatherPhone)}">
          </div>
        </div>
        </fieldset>
        <fieldset class="form-frame">
        <legend>ព័ត៌មានម្តាយ</legend>
        <div class="form-grid">
          <div class="form-group">
            <label>ឈ្មោះម្តាយ</label>
            <input type="text" name="motherName" value="${escapeHtml(s.parents.motherName)}">
          </div>
          <div class="form-group">
            <label>មុខរបរ</label>
            ${buildCombo('motherJob','motherJob', escapeHtml(s.parents.motherJob), getUniqueJobs(), 'addJobOption', 'មុខរបរ...')}
          </div>
          <div class="form-group">
            <label>លេខទូរសព្ទ</label>
            <input type="tel" name="motherPhone" value="${escapeHtml(s.parents.motherPhone)}">
          </div>
          <div class="form-group full-width">
            <label>ទីលំនៅបច្ចុប្បន្នរបស់ឪពុកម្តាយ</label>
            ${buildCombo('parentAddress','parentAddress', escapeHtml(s.parents.address), getUniqueParentAddresses(), 'addParentAddressOption', 'ភូមិ/ឃុំ/ស្រុក...')}
          </div>
        </div>
        </fieldset>
        </div>
        </div>

        <div class="modal-footer">
          <div class="radio-row" style="margin-right:auto;align-items:center;flex-wrap:nowrap;">
            <label class="radio-pill" style="flex:0 0 auto;white-space:nowrap;"><input type="radio" name="isRepeater" value="0" ${s.isRepeater === true ? '' : 'checked'}><i class="fas fa-user-graduate"></i> ថ្មី/ឡើងថ្នាក់</label>
            <label class="radio-pill" style="flex:0 0 auto;white-space:nowrap;"><input type="radio" name="isRepeater" value="1" ${s.isRepeater === true ? 'checked' : ''}><i class="fas fa-history"></i> ត្រួតថ្នាក់</label>
          </div>
          <button type="button" class="btn btn-secondary btn-anim" onclick="closeModal()"><i class="fas fa-ban"></i> <span class="btn-txt">បោះបង់</span></button>
          <button type="submit" class="btn btn-primary btn-anim btn-save-glow"><i class="fas fa-save"></i> <span class="btn-txt">រក្សាទុក</span></button>
        </div>
    </form>
  `;
}

// បើក​ទម្រង់​សិស្ស​ជា pop up
function openStudentModal(student) {
  const isEdit = !!(student && student.id) && !(student && student.isNew);
  const titleIcon = isEdit ? 'fa-user-edit' : 'fa-user-plus';
  const titleText = isEdit ? 'កែប្រែសិស្ស' : 'បន្ថែមសិស្សថ្មី';
  openModal(`
    <div class="modal-header">
      <div class="modal-title"><span class="modal-title-icon"><i class="fas ${titleIcon}"></i></span>${titleText}</div>
      <button class="close-btn" onclick="closeModal()"><i class="fas fa-times"></i></button>
    </div>
    ${studentFormInnerHtml(student)}
  `);
  // ធ្វើ​ឲ្យ​ប្រអប់​សិស្ស​ទូលាយ (wide screen)
  document.getElementById('modal-content').classList.add('modal-wide');
}

function previewPhoto(e) {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 500 * 1024) {
    showToast('រូបភាពធំជាង 500KB សូមប្រើរូបតូចជាង', true);
    e.target.value = '';
    return;
  }
  if (!file.type.startsWith('image/')) {
    showToast('សូមជ្រើសរើសឯកសាររូបភាពតែប៉ុណ្ណោះ', true);
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = ev => {
    document.getElementById('photo-data').value = ev.target.result;
    document.getElementById('photo-uploader-content').innerHTML = `
      <img src="${ev.target.result}" class="photo-preview-img" id="preview-img">
      <div class="photo-actions">
        <button type="button" class="btn btn-secondary btn-sm" onclick="openEditExistingPhoto()"><i class="fas fa-pen official-icon"></i>កែរូបភាព</button>
        <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('photo-input').click()"><i class="fas fa-image official-icon"></i>ប្តូររូបថត</button>
        <button type="button" class="btn btn-secondary btn-sm" onclick="openCamera()"><i class="fas fa-camera official-icon"></i>ថតរូប</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="removePhoto()"><i class="fas fa-trash-alt official-icon"></i>លុបរូប</button>
      </div>
    `;
    showToast('✅ បានផ្ទុករូបថត');
  };
  reader.readAsDataURL(file);
}

function removePhoto() {
  showConfirmModal('លុបរូបថតមែនទេ?', () => {
    document.getElementById('photo-data').value = '';
    document.getElementById('photo-input').value = '';
    document.getElementById('photo-uploader-content').innerHTML = `
      <div class="photo-placeholder-big">
        <div class="photo-icon"><i class="fas fa-camera"></i></div>
        <div class="photo-hint">មិនទាន់មានរូបថត</div>
      </div>
      <div class="photo-actions">
        <button type="button" class="btn btn-primary btn-anim" onclick="document.getElementById('photo-input').click()"><i class="fas fa-folder-open"></i> ជ្រើសរើសរូបថត</button>
        <button type="button" class="btn btn-secondary btn-anim" onclick="openCamera()"><i class="fas fa-camera"></i> ថតរូប</button>
      </div>
      <small style="color: var(--text-secondary); margin-top: 8px;">JPG, PNG ឬ GIF · ទំហំអតិបរមា 500KB · ឬ​ថត​ផ្ទាល់​ពី​កាមេរ៉ា</small>
    `;
  });
}

/* ========================================================
   ថតរូប​ផ្ទាល់​ពី​កាមេរ៉ា (Webcam / Device camera)
   ======================================================== */
let cameraStream = null;
let cameraCapturedDataUrl = null;
// ស្ថានភាព​កែ​រូប (ក្រោយ​ថត)
let editImage = null;        // Image object នៃ frame ​ដែល​ថត
let editBrightness = 100;   // ភាគរយ​ពន្លឺ (100 = ធម្មតា)
let editZoom = 1;           // កម្រិត​ពង្រីក (1 = ធម្មតា, 3 = អតិបរមា)
let editAspectRatio = 1;    // 1 = square, 3.5/4.5 = portrait (student card)
let editBaseCropWidth = 0;  // width of the crop area at zoom 1
let editBaseCropHeight = 0; // height of the crop area at zoom 1
let editOffsetX = 0;        // horizontal pan in source pixels
let editOffsetY = 0;        // vertical pan in source pixels
let editCropWidth = 0;      // crop width in source pixels
let editCropHeight = 0;     // crop height in source pixels
let editDragging = false;
let editDragStart = null;

// កែរូបភាពដែលបានរក្សាទុករួចហើយ (upload ឬ camera)
function openEditExistingPhoto() {
  const dataEl = document.getElementById('photo-data');
  if (!dataEl || !dataEl.value) {
    showToast('⚠️ មិនមានរូបភាពសម្រាប់កែ', true);
    return;
  }
  const currentDataUrl = dataEl.value;

  const overlay = document.createElement('div');
  overlay.className = 'camera-modal-overlay';
  overlay.id = 'edit-photo-modal-overlay';
  overlay.innerHTML = `
    <div class="camera-modal">
      <h3><i class="fas fa-pen official-icon"></i>កែរូបភាព</h3>
      <div class="camera-stage" id="edit-stage"></div>
      <div id="edit-photo-actions" class="camera-actions">
        <button type="button" class="btn btn-success" onclick="applyEditExistingPhoto()"><i class="fas fa-check official-icon"></i>រក្សាទុក</button>
        <button type="button" class="btn btn-danger" onclick="closeEditExistingPhoto()"><i class="fas fa-xmark official-icon"></i>បោះបង់</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  editBrightness = 100;
  editZoom = 1;
  editAspectRatio = 3.5 / 4.5;
  editOffsetX = 0;
  editOffsetY = 0;
  editDragging = false;
  editDragStart = null;

  const img = new Image();
  img.onload = () => {
    editImage = img;
    initPhotoCropArea();

    const stage = document.getElementById('edit-stage');
    if (!stage) return;

    let ec = document.getElementById('photo-edit-canvas');
    if (!ec) {
      ec = document.createElement('canvas');
      ec.id = 'photo-edit-canvas';
      ec.className = 'photo-edit-canvas';
    }
    stage.style.display = 'none';
    stage.parentNode.insertBefore(ec, stage.nextSibling);
    ec.style.display = 'block';
    attachEditorDrag(ec);

    const actions = document.getElementById('edit-photo-actions');
    actions.insertAdjacentHTML('beforebegin', `
      <div class="photo-edit-controls" id="photo-edit-controls">
        <div class="photo-edit-hint">Drag the photo to center the face</div>
        <div class="photo-edit-row">
          <label>Crop mode</label>
          <button type="button" class="btn btn-primary btn-sm" id="crop-btn-4x6" onclick="setCropMode(3.5/4.5)">3.5×4.5</button>
          <button type="button" class="btn btn-secondary btn-sm" id="crop-btn-1x1" onclick="setCropMode(1)">1:1</button>
        </div>
        <div class="photo-edit-row">
          <label>Zoom</label>
          <input type="range" id="edit-zoom" min="100" max="300" value="100" oninput="onZoomChange(this.value)">
          <span id="edit-zoom-val" style="width:38px;text-align:right;font-size:0.85rem;">1.0�</span>
        </div>
        <div class="photo-edit-row">
          <label>Brightness</label>
          <input type="range" id="edit-brightness" min="50" max="150" value="100" oninput="onBrightnessChange(this.value)">
          <span id="edit-brightness-val" style="width:38px;text-align:right;font-size:0.85rem;">100%</span>
        </div>
        <div style="text-align:center;">
          <button type="button" class="photo-edit-reset" onclick="resetPhotoEdit()">Reset</button>
        </div>
      </div>
    `);
    redrawEditor();
  };
  img.src = currentDataUrl;
}

function applyEditExistingPhoto() {
  const ec = document.getElementById('photo-edit-canvas');
  if (!ec || !editImage) { closeEditExistingPhoto(); return; }

  let quality = 0.85;
  let dataUrl = ec.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 500 * 1024 && quality > 0.3) {
    quality -= 0.1;
    dataUrl = ec.toDataURL('image/jpeg', quality);
  }

  const dataEl = document.getElementById('photo-data');
  if (dataEl) dataEl.value = dataUrl;

  document.getElementById('photo-uploader-content').innerHTML = `
    <img src="${dataUrl}" class="photo-preview-img" id="preview-img">
    <div class="photo-actions">
      <button type="button" class="btn btn-secondary btn-sm" onclick="openEditExistingPhoto()"><i class="fas fa-pen official-icon"></i>កែរូបភាព</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('photo-input').click()"><i class="fas fa-image official-icon"></i>ប្តូររូបថត</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="openCamera()"><i class="fas fa-camera official-icon"></i>ថតរូប</button>
      <button type="button" class="btn btn-danger btn-sm" onclick="removePhoto()"><i class="fas fa-trash-alt official-icon"></i>លុបរូប</button>
    </div>
  `;
  closeEditExistingPhoto();
  showToast('✅ បានកែរូបភាពដោយជោគជ័យ');
}

function closeEditExistingPhoto() {
  cleanupPhotoEditor();
  const overlay = document.getElementById('edit-photo-modal-overlay');
  if (overlay) overlay.remove();
}

async function openCamera() {
  // ​ពិនិត្យ​ការ​គាំទ្រ
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('⚠️ កម្មវិធី​អ៊ីនធឺណិត​នេះ​មិន​គាំទ្រ​ការ​ថត​រូប​ទេ', true);
    return;
  }

  // ​បង្កើត modal
  const overlay = document.createElement('div');
  overlay.className = 'camera-modal-overlay';
  overlay.id = 'camera-modal-overlay';
  overlay.innerHTML = `
    <div class="camera-modal">
      <h3><i class="fas fa-camera official-icon"></i>ថតរូបសិស្ស</h3>
      <div id="camera-error-box"></div>
      <div class="camera-select" id="camera-select-wrap" style="display:none;">
        <select id="camera-device-select" onchange="switchCamera()"></select>
      </div>
      <div class="camera-stage">
        <video id="camera-video" autoplay playsinline></video>
        <canvas id="camera-canvas" style="display:none;"></canvas>
        <img id="camera-captured" style="display:none;" alt="">
      </div>
      <div class="camera-actions" id="camera-actions">
        <button type="button" class="btn btn-primary" id="btn-capture" onclick="capturePhoto()"><i class="fas fa-camera official-icon"></i>ថត</button>
        <button type="button" class="btn btn-secondary" onclick="closeCamera()"><i class="fas fa-xmark official-icon"></i>បោះបង់</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // ​បើ stream ​នៅ​ដំណើរ​ការ​ស្រាប់ (បាន​បើក​ពី​មុន​ក្នុង session) → ​ប្រើ​ឡើង​វិញ មិន​សុំ​សិទ្ធិ​ម្ដង​ទៀត
  const liveTrack = cameraStream && cameraStream.getVideoTracks().find(t => t.readyState === 'live');
  if (liveTrack) {
    const video = document.getElementById('camera-video');
    if (video) video.srcObject = cameraStream;
    await populateCameraDevices();
  } else {
    await startCameraStream();
    await populateCameraDevices();
  }
}

async function startCameraStream(deviceId) {
  const errBox = document.getElementById('camera-error-box');
  try {
    // បិទ stream ចាស់​មុន​បើក​ថ្មី
    if (cameraStream) {
      cameraStream.getTracks().forEach(t => t.stop());
      cameraStream = null;
    }
    const constraints = {
      video: deviceId
        ? { deviceId: { exact: deviceId } }
        : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    };
    cameraStream = await navigator.mediaDevices.getUserMedia(constraints);
    const video = document.getElementById('camera-video');
    if (video) { video.srcObject = cameraStream; }
    if (errBox) errBox.innerHTML = '';
  } catch (err) {
    let msg = '⚠️ មិន​អាច​បើក​កាមេរ៉ា​បាន​ទេ។';
    if (err && err.name === 'NotAllowedError') msg = '⚠️ សូម​អនុញ្ញាត​ការ​ប្រើ​កាមេរ៉ា​ក្នុង​កម្មវិធី​អ៊ីនធឺណិត។';
    else if (err && err.name === 'NotFoundError') msg = '⚠️ រក​មិន​ឃើញ​កាមេរ៉ា​នៅ​លើ​ឧបករណ៍​នេះ​ទេ។';
    else if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.protocol !== 'file:') {
      msg = '⚠️ ការ​ថត​រូប​ត្រូវ​ការ HTTPS។ សូម​បើក​ឯកសារ​នេះ​តាម https ឬ localhost។';
    }
    if (errBox) errBox.innerHTML = `<div class="camera-error">${msg}</div>`;
  }
}

async function populateCameraDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter(d => d.kind === 'videoinput');
    if (cams.length > 1) {
      const wrap = document.getElementById('camera-select-wrap');
      const sel = document.getElementById('camera-device-select');
      if (wrap && sel) {
        sel.innerHTML = cams.map((c, i) =>
          `<option value="${c.deviceId}">${c.label || ('កាមេរ៉ា ' + toKhmerNum(i + 1))}</option>`).join('');
        wrap.style.display = 'block';
      }
    }
  } catch (e) { /* ល្មម​បំពេញ​បាន​ឬ​អត់ ​ក៏​មិន​អី */ }
}

async function switchCamera() {
  const sel = document.getElementById('camera-device-select');
  if (sel) await startCameraStream(sel.value);
}

function capturePhoto() {
  const video = document.getElementById('camera-video');
  const canvas = document.getElementById('camera-canvas');
  if (!video || !canvas || !video.videoWidth) {
    showToast('⚠️ កាមេរ៉ា​មិន​ទាន់​រួចរាល់', true);
    return;
  }
  // ​ចាប់ frame ​ពេញ (មិន​កាត់​នៅ​ឡើយ) ​ដើម្បី​ឲ្យ​អ្នក​អូស​តម្រឹម​បាន
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);

  const fullDataUrl = canvas.toDataURL('image/jpeg', 0.92);
  editImage = new Image();
  editImage.onload = () => {
    editZoom = 1;
    editAspectRatio = 3.5 / 4.5;
    initPhotoCropArea();
    editBrightness = 100;
    showPhotoEditor();
  };
  editImage.src = fullDataUrl;
}

// បង្ហាញ​ផ្ទាំង​កែ​រូប (ពន្លឺ + អូស​តម្រឹម)
function showPhotoEditor() {
  // លាក់ video, បង្ហាញ canvas កែ
  const video = document.getElementById('camera-video');
  const capturedImg = document.getElementById('camera-captured');
  if (video) video.style.display = 'none';
  if (capturedImg) capturedImg.style.display = 'none';

  const stage = document.querySelector('.camera-stage');
  if (stage) {
    // ដាក់ canvas កែ​ជំនួស (បើ​មិន​ទាន់​មាន)
    let ec = document.getElementById('photo-edit-canvas');
    if (!ec) {
      ec = document.createElement('canvas');
      ec.id = 'photo-edit-canvas';
      ec.className = 'photo-edit-canvas';
      stage.parentNode.insertBefore(ec, stage.nextSibling);
    }
    ec.style.display = 'block';
    stage.style.display = 'none';
    attachEditorDrag(ec);
  }

  // ដាក់​ control ​ពន្លឺ + zoom + ​ការ​អូស
  const actions = document.getElementById('camera-actions');
  actions.insertAdjacentHTML('beforebegin', `
    <div class="photo-edit-controls" id="photo-edit-controls">
      <div class="photo-edit-hint">Drag the photo to center the face</div>
      <div class="photo-edit-row">
        <label>� ការ​ជ្រើស​រូប</label>
        <button type="button" class="btn btn-primary btn-sm" id="crop-btn-4x6" onclick="setCropMode(3.5/4.5)">3.5×4.5</button>
        <button type="button" class="btn btn-secondary btn-sm" id="crop-btn-1x1" onclick="setCropMode(1)">1:1</button>
      </div>
      <div class="photo-edit-row">
        <label><i class="fas fa-magnifying-glass-plus official-icon"></i>ពង្រីក</label>
        <input type="range" id="edit-zoom" min="100" max="300" value="100" oninput="onZoomChange(this.value)">
        <span id="edit-zoom-val" style="width:38px;text-align:right;font-size:0.85rem;">1.0×</span>
      </div>
      <div class="photo-edit-row">
        <label>Brightness</label>
        <input type="range" id="edit-brightness" min="50" max="150" value="100" oninput="onBrightnessChange(this.value)">
        <span id="edit-brightness-val" style="width:38px;text-align:right;font-size:0.85rem;">100%</span>
      </div>
      <div style="text-align:center;">
        <button type="button" class="photo-edit-reset" onclick="resetPhotoEdit()">Reset</button>
      </div>
    </div>
  `);

  // ប្ដូរ​ប៊ូតុង
  actions.innerHTML = `
    <button type="button" class="btn btn-success" onclick="useCameraPhoto()"><i class="fas fa-check official-icon"></i>ប្រើ​រូប​នេះ</button>
    <button type="button" class="btn btn-secondary" onclick="retakePhoto()"><i class="fas fa-rotate-right official-icon"></i>ថត​ឡើង​វិញ</button>
    <button type="button" class="btn btn-danger" onclick="closeCamera()"><i class="fas fa-xmark official-icon"></i>បោះបង់</button>
  `;

  redrawEditor();
}

// គូរ canvas កែ​ឡើង​វិញ (ការ៉េ + ​ពន្លឺ + ​ទីតាំង​អូស)
function redrawEditor() {
  const ec = document.getElementById('photo-edit-canvas');
  if (!ec || !editImage) return;
  const outWidth = 480;
  const outHeight = Math.round(outWidth / editAspectRatio);
  ec.width = outWidth;
  ec.height = outHeight;
  ec.style.aspectRatio = String(editAspectRatio);
  const ctx = ec.getContext('2d');
  ctx.filter = `brightness(${editBrightness}%)`;
  ctx.clearRect(0, 0, outWidth, outHeight);
  // គូរ​ផ្នែក​ដែល​ជ្រើស (editOffsetX/Y, editCropWidth/Height) ​ពី​រូប​ប្រភព
  ctx.drawImage(
    editImage,
    editOffsetX, editOffsetY, editCropWidth, editCropHeight,
    0, 0, outWidth, outHeight
  );
  ctx.filter = 'none';
}

function onBrightnessChange(val) {
  editBrightness = parseInt(val, 10);
  const lbl = document.getElementById('edit-brightness-val');
  if (lbl) lbl.textContent = editBrightness + '%';
  redrawEditor();
}

function onZoomChange(val) {
  if (!editImage) return;
  const centerX = editOffsetX + editCropWidth / 2;
  const centerY = editOffsetY + editCropHeight / 2;
  editZoom = parseInt(val, 10) / 100;       // 100→1.0, 300→3.0
  editCropWidth = editBaseCropWidth / editZoom;
  editCropHeight = editBaseCropHeight / editZoom;
  editOffsetX = centerX - editCropWidth / 2;
  editOffsetY = centerY - editCropHeight / 2;
  editOffsetX = Math.max(0, Math.min(editImage.width - editCropWidth, editOffsetX));
  editOffsetY = Math.max(0, Math.min(editImage.height - editCropHeight, editOffsetY));
  const lbl = document.getElementById('edit-zoom-val');
  if (lbl) lbl.textContent = editZoom.toFixed(1) + '×';
  redrawEditor();
}

function resetPhotoEdit() {
  if (!editImage) return;
  editZoom = 1;
  editCropWidth = editBaseCropWidth;
  editCropHeight = editBaseCropHeight;
  editOffsetX = (editImage.width - editCropWidth) / 2;
  editOffsetY = (editImage.height - editCropHeight) / 2;
  editBrightness = 100;
  const br = document.getElementById('edit-brightness');
  const blbl = document.getElementById('edit-brightness-val');
  if (br) br.value = 100;
  if (blbl) blbl.textContent = '100%';
  const zm = document.getElementById('edit-zoom');
  const zlbl = document.getElementById('edit-zoom-val');
  if (zm) zm.value = 100;
  if (zlbl) zlbl.textContent = '1.0×';
  redrawEditor();
}

function initPhotoCropArea() {
  if (!editImage) return;
  const ratio = editAspectRatio || 1;
  const srcW = editImage.width;
  const srcH = editImage.height;
  if (srcW / srcH > ratio) {
    editBaseCropHeight = srcH;
    editBaseCropWidth = Math.round(srcH * ratio);
  } else {
    editBaseCropWidth = srcW;
    editBaseCropHeight = Math.round(srcW / ratio);
  }
  editCropWidth = editBaseCropWidth;
  editCropHeight = editBaseCropHeight;
  editOffsetX = (srcW - editCropWidth) / 2;
  editOffsetY = (srcH - editCropHeight) / 2;
}

function setCropMode(ratio) {
  editAspectRatio = ratio;
  const btn4x6 = document.getElementById('crop-btn-4x6');
  const btn1x1 = document.getElementById('crop-btn-1x1');
  if (btn4x6) btn4x6.className = 'btn btn-sm ' + (ratio !== 1 ? 'btn-primary' : 'btn-secondary');
  if (btn1x1) btn1x1.className = 'btn btn-sm ' + (ratio === 1 ? 'btn-primary' : 'btn-secondary');
  if (editImage) {
    initPhotoCropArea();
    resetPhotoEdit();
  }
}

// ភ្ជាប់​ការ​អូស (pan) — mouse និង touch
let _editMoveHandler = null;
let _editEndHandler = null;
function attachEditorDrag(ec) {
  const getPoint = (e) => {
    const t = e.touches ? e.touches[0] : e;
    return { x: t.clientX, y: t.clientY };
  };
  const onStart = (e) => {
    editDragging = true;
    editDragStart = getPoint(e);
    e.preventDefault();
  };
  const onMove = (e) => {
    if (!editDragging || !editImage) return;
    const p = getPoint(e);
    const rect = ec.getBoundingClientRect();
    const scaleX = editCropWidth / rect.width; // px ​ប្រភព / px ​អេក្រង់
    const scaleY = editCropHeight / rect.height;
    const dx = (p.x - editDragStart.x) * scaleX;
    const dy = (p.y - editDragStart.y) * scaleY;
    editOffsetX -= dx;
    editOffsetY -= dy;
    editOffsetX = Math.max(0, Math.min(editImage.width - editCropWidth, editOffsetX));
    editOffsetY = Math.max(0, Math.min(editImage.height - editCropHeight, editOffsetY));
    editDragStart = p;
    redrawEditor();
    e.preventDefault();
  };
  const onEnd = () => { editDragging = false; editDragStart = null; };

  // ដក handler ចាស់ (បើ​មាន) ​ការពារ​ការ​ស្ទួន
  if (_editMoveHandler) window.removeEventListener('mousemove', _editMoveHandler);
  if (_editEndHandler) window.removeEventListener('mouseup', _editEndHandler);
  _editMoveHandler = onMove;
  _editEndHandler = onEnd;

  ec.onmousedown = onStart;
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onEnd);
  ec.ontouchstart = onStart;
  ec.ontouchmove = onMove;
  ec.ontouchend = onEnd;
}

// សម្អាត editor (canvas, controls, handlers, ស្ថានភាព)
function cleanupPhotoEditor() {
  const ec = document.getElementById('photo-edit-canvas');
  if (ec) ec.remove();
  const ctrls = document.getElementById('photo-edit-controls');
  if (ctrls) ctrls.remove();
  if (_editMoveHandler) { window.removeEventListener('mousemove', _editMoveHandler); _editMoveHandler = null; }
  if (_editEndHandler) { window.removeEventListener('mouseup', _editEndHandler); _editEndHandler = null; }
  editImage = null;
  editDragging = false;
  editDragStart = null;
}

function retakePhoto() {
  cameraCapturedDataUrl = null;
  cleanupPhotoEditor();
  // បង្ហាញ video វិញ
  const stage = document.querySelector('.camera-stage');
  if (stage) stage.style.display = '';
  const video = document.getElementById('camera-video');
  const img = document.getElementById('camera-captured');
  if (img) { img.style.display = 'none'; img.src = ''; }
  if (video) video.style.display = 'block';
  document.getElementById('camera-actions').innerHTML = `
    <button type="button" class="btn btn-primary" id="btn-capture" onclick="capturePhoto()"><i class="fas fa-camera official-icon"></i>ថត</button>
    <button type="button" class="btn btn-secondary" onclick="closeCamera()"><i class="fas fa-xmark official-icon"></i>បោះបង់</button>
  `;
}

function useCameraPhoto() {
  // បង្កើត​រូប​ចុង​ក្រោយ​ពី editor (ការ៉េ + ​ពន្លឺ + ​ទីតាំង​ដែល​អូស)
  const ec = document.getElementById('photo-edit-canvas');
  if (!ec || !editImage) { closeCamera(); return; }

  // បង្ហាប់​ជា JPEG (កាត់​បន្ថយ​គុណភាព​រហូត​ដល់ < 500KB)
  let quality = 0.85;
  let dataUrl = ec.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 500 * 1024 && quality > 0.3) {
    quality -= 0.1;
    dataUrl = ec.toDataURL('image/jpeg', quality);
  }
  cameraCapturedDataUrl = dataUrl;

  const dataEl = document.getElementById('photo-data');
  if (dataEl) dataEl.value = dataUrl;
  document.getElementById('photo-uploader-content').innerHTML = `
    <img src="${dataUrl}" class="photo-preview-img" id="preview-img">
    <div class="photo-actions">
      <button type="button" class="btn btn-secondary btn-sm" onclick="openEditExistingPhoto()"><i class="fas fa-pen official-icon"></i>កែរូបភាព</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('photo-input').click()"><i class="fas fa-image official-icon"></i>ប្តូររូបថត</button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="openCamera()"><i class="fas fa-camera official-icon"></i>ថតរូប</button>
      <button type="button" class="btn btn-danger btn-sm" onclick="removePhoto()"><i class="fas fa-trash-alt official-icon"></i>លុបរូប</button>
    </div>
  `;
  closeCamera();
  showToast('✅ បានថតរូបថត');
}

// បិទ modal + បិទ stream កាមេរ៉ាភ្លាមៗ (ភ្លើងកាមេរ៉ារលត់ ពេលបិទ — មិនទុកបើករហូតទៀតទេ)
function closeCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
  cameraCapturedDataUrl = null;
  cleanupPhotoEditor();
  const overlay = document.getElementById('camera-modal-overlay');
  if (overlay) overlay.remove();
}

// បិទ stream ​ពេញលេញ (ផ្ដាច់​កាមេរ៉ា — ​ភ្លើង​កាមេរ៉ា​រលត់)។ ​ហៅ​ពេល​ចាក​ចេញ​ពី​ទម្រង់​សិស្ស។
function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
  cameraCapturedDataUrl = null;
  cleanupPhotoEditor();
  const overlay = document.getElementById('camera-modal-overlay');
  if (overlay) overlay.remove();
}

/* ========================================================
   CUSTOM COMBO BOX — full font control, no native datalist
   ======================================================== */

/**
 * buildCombo(name, id, value, options, manageFn, placeholder)
 * Returns HTML string for a custom combo widget.
 * name/id  → hidden <input> that holds the real form value
 * options  → string[]
 * manageFn → JS function name called by ⚙ button
 */
function buildCombo(name, id, value, options, manageFn, placeholder) {
  const opts = options.map(o =>
    `<div class="cbo-item" onmousedown="cboSelect(event,'${id}')">${escapeHtml(o)}</div>`
  ).join('');
  return `
    <div class="combo-input-row" id="cbo-wrap-${id}">
      <input type="hidden" name="${name}" id="${id}-val" value="${value}">
      <input type="text" id="${id}-txt" class="cbo-text" autocomplete="off"
             value="${value}" placeholder="${placeholder}"
             oninput="cboFilter('${id}')"
             onfocus="cboOpen('${id}')"
             onblur="cboBlur('${id}')"
             onkeydown="cboKey(event,'${id}')">
      <span class="combo-divider"></span>
      <button type="button" class="btn-combo-add" onclick="${manageFn}()" title="គ្រប់គ្រងបញ្ជី"></button>
      <div class="cbo-dropdown" id="${id}-drop" style="display:none;">
        ${opts || '<div class="cbo-empty">គ្មានទិន្នន័យ</div>'}
      </div>
    </div>`;
}

/* ---- open / close ---- */
function cboOpen(id) {
  cboFilter(id);   // show filtered list
  const drop = document.getElementById(id + '-drop');
  if (drop) drop.style.display = 'block';
}
function cboBlur(id) {
  // delay so onmousedown on item fires first
  setTimeout(() => {
    const drop = document.getElementById(id + '-drop');
    if (drop) drop.style.display = 'none';
    // sync hidden val with text (user may have typed freely)
    const txt = document.getElementById(id + '-txt');
    const val = document.getElementById(id + '-val');
    if (txt && val) val.value = txt.value;
  }, 180);
}
function cboFilter(id) {
  const txt = document.getElementById(id + '-txt');
  const drop = document.getElementById(id + '-drop');
  if (!txt || !drop) return;
  const q = txt.value.trim().toLowerCase();
  // rebuild items from source list
  const src = (id === 'fatherJob' || id === 'motherJob')
    ? getUniqueJobs() : getUniqueAddresses();
  const filtered = q ? src.filter(o => o.toLowerCase().includes(q)) : src;
  if (filtered.length === 0) {
    drop.innerHTML = '<div class="cbo-empty">គ្មានទិន្នន័យ</div>';
  } else {
    drop.innerHTML = filtered.map(o =>
      `<div class="cbo-item" onmousedown="cboSelect(event,'${id}')">${escapeHtml(o)}</div>`
    ).join('');
  }
  drop.style.display = 'block';
}
function cboSelect(e, id) {
  e.preventDefault();
  const val = e.target.textContent;
  const txt = document.getElementById(id + '-txt');
  const hidden = document.getElementById(id + '-val');
  if (txt) txt.value = val;
  if (hidden) hidden.value = val;
  const drop = document.getElementById(id + '-drop');
  if (drop) drop.style.display = 'none';
}
/* keyboard: Enter picks highlighted, Escape closes, Arrow navigates */
function cboKey(e, id) {
  const drop = document.getElementById(id + '-drop');
  if (!drop || drop.style.display === 'none') return;
  const items = drop.querySelectorAll('.cbo-item');
  const cur = drop.querySelector('.cbo-item.cbo-active');
  let idx = cur ? [...items].indexOf(cur) : -1;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    idx = Math.min(idx + 1, items.length - 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    idx = Math.max(idx - 1, 0);
  } else if (e.key === 'Enter' && cur) {
    e.preventDefault();
    cboSelect({ preventDefault: ()=>{}, target: cur }, id);
    return;
  } else if (e.key === 'Escape') {
    drop.style.display = 'none'; return;
  } else { return; }
  items.forEach(i => i.classList.remove('cbo-active'));
  if (items[idx]) { items[idx].classList.add('cbo-active'); items[idx].scrollIntoView({ block:'nearest' }); }
}

/* ========================================================
   COMBO BOX HELPERS — ទីលំនៅ + មុខរបរ (from appData lists)
   ======================================================== */

function getUniqueAddresses() {
  return (appData.addresses || []).slice().sort((a, b) => a.localeCompare(b, 'km'));
}

function getUniqueParentAddresses() {
  return getUniqueAddresses(); // ប្រើបញ្ជីតែមួយ
}

function getUniqueJobs() {
  return (appData.jobs || []).slice().sort((a, b) => a.localeCompare(b, 'km'));
}

// refresh all datalists in the student form (after managing lists)
function refreshStudentDataLists() {
  const addrOpts = getUniqueAddresses().map(a => `<option value="${escapeHtml(a)}">`).join('');
  const jobOpts  = getUniqueJobs().map(j => `<option value="${escapeHtml(j)}">`).join('');
  ['address-list','parent-address-list'].forEach(id => {
    const dl = document.getElementById(id); if (dl) dl.innerHTML = addrOpts;
  });
  const jdl = document.getElementById('job-list'); if (jdl) jdl.innerHTML = jobOpts;
}

function addAddressOption() {
  openListsFromStudentForm('addr');
}

function addParentAddressOption() {
  openListsFromStudentForm('addr');
}

function addJobOption() {
  openListsFromStudentForm('job');
}

// បើក pop up បញ្ជី ពី​ក្នុង​ទម្រង់​សិស្ស ដោយ​រក្សា​ទិន្នន័យ​ដែល​បាន​វាយ​រួច
function openListsFromStudentForm(type) {
  const f = document.getElementById('student-form');
  if (f) {
    // ផ្អាក​ទុក​តម្លៃ​បច្ចុប្បន្ន​នៃ​ទម្រង់​សិស្ស ដើម្បី​ស្ដារ​ក្រោយ​បិទ pop up បញ្ជី
    const data = new FormData(f);
    window._pendingStudentForm = {
      id: data.get('_editId') || null,
      studentId: (data.get('studentId') || '').trim(),
      nameKh: (data.get('nameKh') || '').trim(),
      nameEn: (data.get('nameEn') || '').trim(),
      gender: data.get('gender') || 'ប្រុស',
      dob: data.get('dob') || '',
      fromSchool: (data.get('fromSchool') || '').trim(),
      isRepeater: data.get('isRepeater') === '1',
      address: (data.get('address') || '').trim(),
      photo: data.get('photo') || '',
      parents: {
        fatherName: (data.get('fatherName') || '').trim(),
        fatherJob: (data.get('fatherJob') || '').trim(),
        fatherPhone: (data.get('fatherPhone') || '').trim(),
        motherName: (data.get('motherName') || '').trim(),
        motherJob: (data.get('motherJob') || '').trim(),
        motherPhone: (data.get('motherPhone') || '').trim(),
        address: (data.get('parentAddress') || '').trim()
      }
    };
    // បើ​ជា​ការ​បន្ថែម​ថ្មី (គ្មាន id) ទុក​ជា null ដើម្បី​កុំ​ឱ្យ​ក្លាយ​ជា "កែប្រែ"
    if (!window._pendingStudentForm.id) window._pendingStudentForm.isNew = true;
  }
  openListsModal(type);
}

function saveStudent(editId) {
  const f = document.getElementById('student-form');
  const data = new FormData(f);
  const student = {
    id: editId || genId(),
    studentId: data.get('studentId').trim(),
    nameKh: data.get('nameKh').trim(),
    nameEn: (data.get('nameEn') || '').trim(),
    gender: data.get('gender'),
    dob: data.get('dob'),
    fromSchool: (data.get('fromSchool') || '').trim(),
    isRepeater: data.get('isRepeater') === '1',
    address: (data.get('address') || '').trim(),
    photo: data.get('photo') || '',
    parents: {
      fatherName: (data.get('fatherName') || '').trim(),
      fatherJob: (data.get('fatherJob') || '').trim(),
      fatherPhone: (data.get('fatherPhone') || '').trim(),
      motherName: (data.get('motherName') || '').trim(),
      motherJob: (data.get('motherJob') || '').trim(),
      motherPhone: (data.get('motherPhone') || '').trim(),
      address: (data.get('parentAddress') || '').trim()
    }
  };

  showProgressOverlay('កំពុងរក្សាទុក...', 5, () => {
    if (editId) {
      const idx = appData.students.findIndex(x => x.id === editId);
      if (idx >= 0) appData.students[idx] = student;
    } else {
      appData.students.push(student);
    }
    saveData();
    showToast(editId ? '✅ កែប្រែសិស្សដោយជោគជ័យ' : '✅ បន្ថែមសិស្សដោយជោគជ័យ');
    closeModal();
    updateSidebarLabels(); // ធ្វើឲ្យ tabs ក្នុង sidebar បង្ហាញឡើងវិញ (ករណីជាសិស្សដំបូង)
    navigate('students-list');
  });
}

function editStudent(id) {
  const s = appData.students.find(x => x.id === id);
  if (s) renderStudentForm(s);
}

function deleteStudent(id) {
  const s = appData.students.find(x => x.id === id);
  if (!s) return;
  showConfirmModal(`លុបសិស្ស "${s.nameKh}" មែនទេ?\n\n⚠️ ការលុបនេះនឹងលុបទិន្នន័យទាំងអស់ (ពិន្ទុ + អវត្តមាន) ជាអចិន្ត្រៃយ៍!\n\nបើសិស្សបោះបង់ការសិក្សា សូមប្រើប៊ូតុង "🚫 បោះបង់" ជំនួស ដើម្បីរក្សាទុកព័ត៌មាន។`, () => {
    appData.students = appData.students.filter(x => x.id !== id);
    delete appData.exams[id];
    Object.keys(appData.attendance).forEach(d => {
      ATT_SESSIONS.forEach(sess => {
        if (appData.attendance[d][sess.key]) delete appData.attendance[d][sess.key][id];
      });
    });
    saveData();
    showToast('🗑️ លុបសិស្សដោយជោគជ័យ');
    renderStudentsList();
  });
}

// ===== DROP STUDENT (បោះបង់ — រក្សាទុកទិន្នន័យ) =====
function openDropStudentModal(id) {
  const s = appData.students.find(x => x.id === id);
  if (!s) return;
  const today = new Date().toISOString().slice(0, 10);
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title"><i class="fas fa-user-slash official-icon"></i>បោះបង់ការសិក្សា</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div style="padding:4px 0 16px;">
      <div style="background:var(--warning-bg,#fff8e1);border:1px solid var(--warning,#f0a500);border-radius:10px;padding:12px 16px;margin-bottom:16px;">
        <strong>${escapeHtml(s.nameKh)}</strong> (${escapeHtml(s.studentId)} · ${escapeHtml(s.gender)})
        <div style="font-size:0.85rem;color:var(--text-secondary);margin-top:4px;">ពិន្ទុ និងអវត្តមានដែលបានបញ្ចូលរួចហើយ <strong>នឹងត្រូវបានរក្សាទុក</strong> ប៉ុន្តែ <strong>លាក់ចេញពីការគណនា</strong></div>
      </div>
      <div class="form-group" style="margin-bottom:12px;">
        <label><i class="fas fa-calendar-alt official-icon"></i>ថ្ងៃបោះបង់ *</label>
        <input type="date" id="drop-date" value="${today}" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;font-family:inherit;">
      </div>
      <div class="form-group" style="margin-bottom:12px;">
        <label><i class="fas fa-clipboard-list official-icon"></i>មូលហេតុ</label>
        <select id="drop-reason" style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;font-family:inherit;">
          <option value="ស្ម័គ្រចិត្ត">ស្ម័គ្រចិត្ត (លំហែ/ច្រានចេញ)</option>
          <option value="ផ្លាស់ទីសាលា">ផ្លាស់ទីសាលា</option>
          <option value="ផ្លាស់ទីទីលំនៅ">ផ្លាស់ទីទីលំនៅ</option>
          <option value="ហេតុផលសុខភាព">ហេតុផលសុខភាព</option>
          <option value="គ្រួសារ">ហេតុផលគ្រួសារ</option>
          <option value="ផ្សេងៗ">ផ្សេងៗ</option>
        </select>
      </div>
      <div class="form-group" style="margin-bottom:20px;">
        <label><i class="fas fa-note-sticky official-icon"></i>កំណត់ចំណាំ</label>
        <textarea id="drop-note" rows="3" placeholder="(ស្រេចចិត្ត) ព័ត៌មានបន្ថែម..." style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;font-family:inherit;resize:vertical;"></textarea>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
        <button class="btn btn-danger" onclick="confirmDropStudent('${id}')"><i class="fas fa-user-slash official-icon"></i>បញ្ជាក់បោះបង់</button>
      </div>
    </div>
  `);
}

function confirmDropStudent(id) {
  const s = appData.students.find(x => x.id === id);
  if (!s) return;
  const date = document.getElementById('drop-date').value;
  const reason = document.getElementById('drop-reason').value;
  const note = document.getElementById('drop-note').value.trim();
  if (!date) { showToast('⚠️ សូមជ្រើសរើសថ្ងៃបោះបង់', true); return; }

  // រក្សាទុក snapshot ពិន្ទុ​ចុងក្រោយ
  const lastExams = appData.exams[id] ? JSON.parse(JSON.stringify(appData.exams[id])) : {};

  showProgressOverlay('កំពុងដំណើរការ...', 5, () => {
    const dropped = {
      ...s,
      droppedDate: date,
      droppedReason: reason,
      droppedNote: note,
      lastExams
    };
    if (!Array.isArray(appData.droppedStudents)) appData.droppedStudents = [];
    appData.droppedStudents.push(dropped);
    appData.students = appData.students.filter(x => x.id !== id);
    // រក្សាទុក exams/attendance (មិនលុប) ប៉ុន្តែ student ត្រូវបានដកចេញ
  
    saveData();
    closeModal();
    showToast(`🚫 ${s.nameKh} ត្រូវបានផ្លាស់ទៅក្នុងបញ្ជីបោះបង់`);
    updateSidebarLabels(); // Update sidebar to show the tab if this is the first dropout
    renderStudentsList();
  });
}

// ===== RESTORE DROPPED STUDENT =====
function restoreDroppedStudent(id) {
  if (!Array.isArray(appData.droppedStudents)) return;
  const ds = appData.droppedStudents.find(x => x.id === id);
  if (!ds) return;
  showConfirmModal(`ត្រឡប់ "${ds.nameKh}" ជាសិស្សធម្មតា (active) វិញ?`, () => {
    const { droppedDate, droppedReason, droppedNote, lastExams, ...student } = ds;
    appData.students.push(student);
    appData.droppedStudents = appData.droppedStudents.filter(x => x.id !== id);
    saveData();
    showToast(`✅ ${student.nameKh} ត្រូវបានត្រឡប់ជាសិស្សធម្មតាវិញ`);
    updateSidebarLabels(); // Update sidebar to hide the tab if array is empty
    renderDroppedStudents();
  }, { danger: false, okText: 'ត្រឡប់វិញ', processingText: 'កំពុងស្តារ...' });
}

function permanentlyDeleteDropped(id) {
  if (!Array.isArray(appData.droppedStudents)) return;
  const ds = appData.droppedStudents.find(x => x.id === id);
  if (!ds) return;
  showConfirmModal(`លុបទិន្នន័យ "${ds.nameKh}" ជាអចិន្ត្រៃយ៍មែនទេ?\n\n⚠️ ការធ្វើនេះមិនអាចប្ដូរវិញបានទេ!`, () => {
    appData.droppedStudents = appData.droppedStudents.filter(x => x.id !== id);
    delete appData.exams[id];
    Object.keys(appData.attendance).forEach(d => {
      ATT_SESSIONS.forEach(sess => {
        if (appData.attendance[d]?.[sess.key]) delete appData.attendance[d][sess.key][id];
      });
    });
    saveData();
    showToast('🗑️ លុបទិន្នន័យជាអចិន្ត្រៃយ៍ដោយជោគជ័យ');
    renderDroppedStudents();
  });
}

// ===== RENDER DROPPED STUDENTS PAGE =====
function renderDroppedStudents() {
  const list = Array.isArray(appData.droppedStudents) ? appData.droppedStudents : [];
  const sorted = [...list].sort((a, b) => (b.droppedDate || '').localeCompare(a.droppedDate || ''));
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  function fmtDate(d) {
    if (!d) return '-';
    const dt = new Date(d);
    return isNaN(dt) ? d : `${dt.getDate()} ${khMonths[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title"><i class="fas fa-user-slash official-icon" style="color:var(--danger);"></i>សិស្សបោះបង់ការសិក្សា</h2>
      <div class="page-actions">
        <button class="btn btn-secondary" onclick="navigate('students-list')" style="display:inline-flex;align-items:center;gap:6px;">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
          ត្រឡប់
        </button>
      </div>
    </div>

    ${sorted.length === 0 ? `
      <div class="card">
        <div class="empty-state">
          <div class="icon"><i class="fas fa-circle-check" style="color:var(--success);"></i></div>
          <div>មិនមានសិស្សបោះបង់ការសិក្សា</div>
          <div style="font-size:0.85rem;color:var(--text-secondary);margin-top:8px;">ប្រើប៊ូតុង <i class="fas fa-user-slash official-icon"></i>បោះបង់ ក្នុងបញ្ជីសិស្ស ដើម្បីផ្លាស់ទីសិស្ស​ទៅទីនេះ</div>
        </div>
      </div>
    ` : `
      <div class="filter-bar">
        <input type="text" id="drop-search" placeholder="🔍 ស្វែងរកឈ្មោះ ឬអត្តលេខ..." oninput="filterDroppedStudents(true)" style="flex:1;">
        <select id="drop-reason-filter" onchange="filterDroppedStudents(true)">
          <option value="">មូលហេតុទាំងអស់</option>
          <option value="ស្ម័គ្រចិត្ត">ស្ម័គ្រចិត្ត</option>
          <option value="ផ្លាស់ទីសាលា">ផ្លាស់ទីសាលា</option>
          <option value="ផ្លាស់ទីទីលំនៅ">ផ្លាស់ទីទីលំនៅ</option>
          <option value="ហេតុផលសុខភាព">ហេតុផលសុខភាព</option>
          <option value="គ្រួសារ">ហេតុផលគ្រួសារ</option>
          <option value="ផ្សេងៗ">ផ្សេងៗ</option>
        </select>
      </div>
      <div class="table-wrapper">
        <table id="dropped-table">
        </table>
      </div>
      <div id="dropped-pagination-controls" style="display:flex; justify-content:center; gap: 8px; margin-top: 15px; margin-bottom: 15px;"></div>
    `}
  `;
  if (sorted.length > 0) filterDroppedStudents(true);
}

function renderDroppedTableContent(list, fmtDate, startIndex = 0) {
  if (!fmtDate) {
    const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
    fmtDate = (d) => { if (!d) return '-'; const dt = new Date(d); return isNaN(dt) ? d : `${dt.getDate()} ${khMonths[dt.getMonth()]} ${dt.getFullYear()}`; };
  }
  if (list.length === 0) return `<tbody><tr><td colspan="7"><div class="empty-state"><div class="icon"><i class="fas fa-magnifying-glass"></i></div><div>រកមិនឃើញ</div></div></td></tr></tbody>`;
  return `
    <thead>
      <tr>
        <th>ល.រ</th>
        <th>អត្តលេខ</th>
        <th>គោត្តនាម-នាម</th>
        <th>ភេទ</th>
        <th>ថ្ងៃបោះបង់</th>
        <th>មូលហេតុ</th>
        <th style="text-align: center;">សកម្មភាព</th>
      </tr>
    </thead>
    <tbody>
      ${list.map((s, i) => `
        <tr style="opacity:0.9;">
          <td>${startIndex + i + 1}</td>
          <td><strong>${escapeHtml(s.studentId)}</strong></td>
          <td>
            <div>${escapeHtml(s.nameKh)}</div>
            ${s.droppedNote ? `<div style="font-size:0.8rem;color:var(--text-secondary);margin-top:2px;"><i class="fas fa-note-sticky official-icon"></i>${escapeHtml(s.droppedNote)}</div>` : ''}
          </td>
          <td><span class="badge badge-${s.gender === 'ប្រុស' ? 'male' : 'female'}">${escapeHtml(s.gender)}</span></td>
          <td style="white-space:nowrap;color:var(--danger,#c62828);font-weight:600;">${fmtDate(s.droppedDate)}</td>
          <td><span style="background:var(--bg-secondary);padding:2px 8px;border-radius:20px;font-size:0.82rem;">${escapeHtml(s.droppedReason || '-')}</span></td>
          <td style="text-align: center;">
            <div class="actions-cell" style="justify-content: center;">
              <button class="btn btn-secondary btn-sm" onclick="viewDroppedStudent('${s.id}')" title="មើលព័ត៌មាន"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>
              <button class="btn btn-primary btn-sm" onclick="restoreDroppedStudent('${s.id}')" title="ត្រឡប់ active" style="display:inline-flex;align-items:center;gap:4px;"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><polyline points="3 3 3 8 8 8"></polyline></svg> ត្រឡប់</button>
              <button class="btn btn-danger btn-sm" onclick="permanentlyDeleteDropped('${s.id}')" title="លុបជាអចិន្ត្រៃយ៍"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
            </div>
          </td>
        </tr>
      `).join('')}
    </tbody>
  `;
}

let currentDroppedPage = 1;
const droppedPerPage = 14;

function filterDroppedStudents(resetPage = false) {
  if (resetPage) currentDroppedPage = 1;
  const q = (document.getElementById('drop-search')?.value || '').toLowerCase();
  const reason = document.getElementById('drop-reason-filter')?.value || '';
  const list = Array.isArray(appData.droppedStudents) ? appData.droppedStudents : [];
  const sorted = [...list].sort((a, b) => (b.droppedDate || '').localeCompare(a.droppedDate || ''));
  const filtered = sorted.filter(s => {
    const matchText = !q || s.nameKh.toLowerCase().includes(q) || (s.studentId || '').toLowerCase().includes(q);
    const matchReason = !reason || s.droppedReason === reason;
    return matchText && matchReason;
  });
  
  const totalPages = Math.ceil(filtered.length / droppedPerPage) || 1;
  if (currentDroppedPage > totalPages) currentDroppedPage = totalPages;
  
  const startIndex = (currentDroppedPage - 1) * droppedPerPage;
  const paginated = filtered.slice(startIndex, startIndex + droppedPerPage);

  const tbl = document.getElementById('dropped-table');
  if (tbl) tbl.innerHTML = renderDroppedTableContent(paginated, null, startIndex);

  renderDroppedPaginationControls(totalPages);
}

function renderDroppedPaginationControls(totalPages) {
  const container = document.getElementById('dropped-pagination-controls');
  if (!container) return;
  if (totalPages <= 1) {
    container.innerHTML = '';
    return;
  }
  let html = '';
  html += `<button class="btn btn-secondary btn-sm" onclick="changeDroppedPage(${currentDroppedPage - 1})" ${currentDroppedPage === 1 ? 'disabled' : ''}>&laquo; មុន</button>`;
  
  for (let i = 1; i <= totalPages; i++) {
     if (i === 1 || i === totalPages || (i >= currentDroppedPage - 2 && i <= currentDroppedPage + 2)) {
        html += `<button class="btn btn-sm ${i === currentDroppedPage ? 'btn-primary' : 'btn-secondary'}" onclick="changeDroppedPage(${i})">${i}</button>`;
     } else if (i === currentDroppedPage - 3 || i === currentDroppedPage + 3) {
        html += `<span style="padding: 4px 8px;">...</span>`;
     }
  }

  html += `<button class="btn btn-secondary btn-sm" onclick="changeDroppedPage(${currentDroppedPage + 1})" ${currentDroppedPage === totalPages ? 'disabled' : ''}>បន្ទាប់ &raquo;</button>`;
  container.innerHTML = html;
}

function changeDroppedPage(page) {
  currentDroppedPage = page;
  filterDroppedStudents(false);
}

function viewDroppedStudent(id) {
  const s = (appData.droppedStudents || []).find(x => x.id === id);
  if (!s) return;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  function fmtDate(d) { if (!d) return '-'; const dt = new Date(d); return isNaN(dt) ? d : `${dt.getDate()} ${khMonths[dt.getMonth()]} ${dt.getFullYear()}`; }
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title"><i class="fas fa-user-slash official-icon"></i>ព័ត៌មានសិស្សបោះបង់</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div style="display:grid;gap:10px;padding-bottom:8px;">
      <div style="background:var(--danger-bg,#ffebee);border-radius:10px;padding:12px 16px;border:1px solid var(--danger,#c62828);">
        <div style="font-size:0.8rem;color:var(--danger,#c62828);font-weight:600;margin-bottom:4px;"><i class="fas fa-calendar-alt official-icon"></i>បោះបង់នៅ: ${fmtDate(s.droppedDate)} · ${escapeHtml(s.droppedReason || '')}</div>
        ${s.droppedNote ? `<div style="font-size:0.85rem;color:var(--text-secondary);"><i class="fas fa-note-sticky official-icon"></i>${escapeHtml(s.droppedNote)}</div>` : ''}
      </div>
      <table style="width:100%;font-size:0.9rem;border-collapse:collapse;">
        <tr><td style="padding:5px 8px;color:var(--text-secondary);width:40%;">អត្តលេខ</td><td style="padding:5px 8px;font-weight:600;">${escapeHtml(s.studentId)}</td></tr>
        <tr style="background:var(--bg-secondary);"><td style="padding:5px 8px;color:var(--text-secondary);">ឈ្មោះ</td><td style="padding:5px 8px;font-weight:600;">${escapeHtml(s.nameKh)}</td></tr>
        <tr><td style="padding:5px 8px;color:var(--text-secondary);">ភេទ</td><td style="padding:5px 8px;">${escapeHtml(s.gender)}</td></tr>
        <tr style="background:var(--bg-secondary);"><td style="padding:5px 8px;color:var(--text-secondary);">ថ្ងៃខែឆ្នាំកំណើត</td><td style="padding:5px 8px;">${escapeHtml(s.dob || '-')}</td></tr>
        <tr><td style="padding:5px 8px;color:var(--text-secondary);">មកពីសាលា</td><td style="padding:5px 8px;">${escapeHtml(s.fromSchool || '-')}</td></tr>
        <tr style="background:var(--bg-secondary);"><td style="padding:5px 8px;color:var(--text-secondary);">ទីលំនៅ</td><td style="padding:5px 8px;">${escapeHtml(s.address || '-')}</td></tr>
        <tr><td style="padding:5px 8px;color:var(--text-secondary);">ឪពុក</td><td style="padding:5px 8px;">${escapeHtml(s.parents?.fatherName || '-')} · ${escapeHtml(s.parents?.fatherPhone || '-')}</td></tr>
        <tr style="background:var(--bg-secondary);"><td style="padding:5px 8px;color:var(--text-secondary);">ម្តាយ</td><td style="padding:5px 8px;">${escapeHtml(s.parents?.motherName || '-')} · ${escapeHtml(s.parents?.motherPhone || '-')}</td></tr>
      </table>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:8px;">
        <button class="btn btn-secondary" onclick="closeModal()">បិទ</button>
        <button class="btn btn-primary" onclick="closeModal();restoreDroppedStudent('${s.id}')"><i class="fas fa-rotate-left official-icon"></i>ត្រឡប់ Active</button>
      </div>
    </div>
  `);
}

function viewStudent(id) {
  const s = appData.students.find(x => x.id === id);
  if (!s) return;
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">ព័ត៌មានសិស្ស</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div style="display: grid; grid-template-columns: auto 1fr; gap: 24px; align-items: start;">
      <div>
        <img src="${getStudentPhotoSrc(s)}" style="width: 140px; height: 140px; border-radius: 12px; object-fit: ${s.photo ? 'cover' : 'contain'}; background: #fff; border: 3px solid var(--accent-light);" alt="">
      </div>
      <div>
        <h3 style="font-family: 'Noto Serif Khmer', serif; color: var(--accent-dark); margin-bottom: 8px;">${escapeHtml(s.nameKh)}</h3>
        <p style="color: var(--text-secondary); margin-bottom: 12px;">${escapeHtml(s.nameEn)}</p>
        <p><strong>អត្តលេខ:</strong> ${escapeHtml(s.studentId)}</p>
        <p><strong>ភេទ:</strong> ${escapeHtml(s.gender)}</p>
        <p><strong>ថ្ងៃកំណើត:</strong> ${escapeHtml(s.dob)}</p>
        <p><strong>មកពី:</strong> ${escapeHtml(s.fromSchool || '-')}</p>
        <p><strong>ទីលំនៅបច្ចុប្បន្ន:</strong> ${escapeHtml(s.address || '-')}</p>
      </div>
    </div>
    <h3 class="section-title">ឪពុក</h3>
    <p><strong>គោត្តនាម-នាម:</strong> ${escapeHtml(s.parents.fatherName || '-')} | <strong>មុខរបរ:</strong> ${escapeHtml(s.parents.fatherJob || '-')} | <strong>ទូរសព្ទ:</strong> ${escapeHtml(s.parents.fatherPhone || '-')}</p>
    <h3 class="section-title">ម្តាយ</h3>
    <p><strong>គោត្តនាម-នាម:</strong> ${escapeHtml(s.parents.motherName || '-')} | <strong>មុខរបរ:</strong> ${escapeHtml(s.parents.motherJob || '-')} | <strong>ទូរសព្ទ:</strong> ${escapeHtml(s.parents.motherPhone || '-')}</p>
    <p><strong>ទីលំនៅឪពុកម្តាយ:</strong> ${escapeHtml(s.parents.address || '-')}</p>
    <div class="modal-footer">
      <button class="btn btn-primary" onclick="closeModal(); editStudent('${s.id}')"><i class="fas fa-pen-to-square official-icon"></i>កែប្រែ</button>
      <button class="btn btn-secondary" onclick="closeModal()">បិទ</button>
    </div>
  `);
}

/* ========================================================
   STUDENTS - PRINT
   ======================================================== */
function renderStudentsPrint() {
  const doc1 = buildStudentListDocHtml().replace(/"/g, '&quot;');
  const doc2 = buildStudentListNoParentsDocHtml().replace(/"/g, '&quot;');

  document.getElementById('main-content').innerHTML = `
    <div class="page-header no-print">
      <h2 class="page-title">ព្រីនបញ្ជីសិស្ស</h2>
      <div class="page-actions">
        <button class="btn btn-secondary" onclick="navigate('students-list')" style="display:inline-flex;align-items:center;gap:6px;">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
          ត្រឡប់
        </button>
      </div>
    </div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(500px, 1fr)); gap:20px; background:var(--bg-card); padding:16px; border-radius:12px; box-shadow:0 1px 3px rgba(0,0,0,0.1);">
      
      <!-- Preview 1: Parents -->
      <div style="display:flex; flex-direction:column;">
        <div style="display:flex; justify-content:center; align-items:center; margin-bottom:12px;">
          <h3 style="font-family:'Noto Serif Khmer', serif; margin:0; font-size:1.1rem; color:var(--text-primary);">បញ្ជីមានពុកម្តាយ</h3>
        </div>
        <iframe srcdoc="${doc1}" style="width:100%; height:calc(100vh - 180px); border:1px solid #d1d5db; border-radius:6px; background:#fff; box-shadow:inset 0 0 10px rgba(0,0,0,0.05);"></iframe>
      </div>

      <!-- Preview 2: Place of Birth -->
      <div style="display:flex; flex-direction:column;">
        <div style="display:flex; justify-content:center; align-items:center; margin-bottom:12px;">
          <h3 style="font-family:'Noto Serif Khmer', serif; margin:0; font-size:1.1rem; color:var(--text-primary);">បញ្ជីមានទីកន្លែងកំណើត</h3>
        </div>
        <iframe srcdoc="${doc2}" style="width:100%; height:calc(100vh - 180px); border:1px solid #d1d5db; border-radius:6px; background:#fff; box-shadow:inset 0 0 10px rgba(0,0,0,0.05);"></iframe>
      </div>

    </div>
  `;
}

/* ========================================================
   ATTENDANCE - DAILY (2 វគ្គ: ព្រឹក និង រសៀល)
   ======================================================== */
// session ដែលកំពុងបង្ហាញ (morning | afternoon)
let currentAttSession = 'morning';

function renderAttendanceDaily() {
  const today = todayStr();
  document.getElementById('main-content').innerHTML = `
    <div class="page-header" style="margin-bottom: 24px; border-bottom: 1.5px solid var(--border); padding-bottom: 14px;">
      <h2 class="page-title" style="font-family: 'Moul', 'Khmer OS Muol', serif; color: var(--accent); font-size: 1.6rem; margin: 0;">អវត្តមានប្រចាំថ្ងៃ</h2>
      <div class="page-actions">
        <input type="date" id="att-date" value="${today}" onchange="renderAttendanceList()" style="padding: 8px 12px; border-radius: 8px; border: 1.5px solid var(--border); background: var(--bg-secondary); color: var(--text-primary); font-family: inherit; font-size: 0.9rem;">
      </div>
    </div>

    <!-- Tab វគ្គ -->
    <div style="display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap; align-items:center;">
      ${ATT_SESSIONS.map(s => `
        <button id="tab-${s.key}" class="btn-shell" style="padding: 8px 16px; font-size: 0.85rem; border-radius: 8px; background: ${currentAttSession === s.key ? 'var(--accent)' : 'var(--bg-secondary)'}; color: ${currentAttSession === s.key ? '#fff' : 'var(--text-primary)'}; border: 1.5px solid ${currentAttSession === s.key ? 'var(--accent)' : 'var(--border)'}; font-family: 'Siemreap', sans-serif;"
          onclick="switchAttSession('${s.key}')"><i class="${s.icon} official-icon"></i>${s.label}</button>
      `).join('')}
      <div style="flex:1;"></div>
      <button class="btn btn-secondary btn-sm" onclick="clearAllAbsent()"
        title="លុបស្ថានភាពទាំងអស់នៃវគ្គនេះ" style="font-family: 'Siemreap', sans-serif;"><i class="fas fa-broom official-icon"></i>សម្អាតវគ្គ</button>
    </div>

    <div id="att-session-label" style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:12px; font-family: 'Siemreap', sans-serif; font-weight: 600;"></div>
    <div id="attendance-list"></div>
  `;
  renderAttendanceList();
}

function switchAttSession(key) {
  currentAttSession = key;
  // ធ្វើបច្ចុប្បន្ន tab
  ATT_SESSIONS.forEach(s => {
    const btn = document.getElementById('tab-' + s.key);
    if (btn) {
      if (s.key === key) {
        btn.style.background = 'var(--accent)';
        btn.style.color = '#fff';
        btn.style.borderColor = 'var(--accent)';
      } else {
        btn.style.background = 'var(--bg-secondary)';
        btn.style.color = 'var(--text-primary)';
        btn.style.borderColor = 'var(--border)';
      }
    }
  });
  renderAttendanceList();
}

function renderAttendanceList() {
  const date = document.getElementById('att-date').value;
  const day = appData.attendance[date] || {};
  const sessData = day[currentAttSession] || {};

  const labelEl = document.getElementById('att-session-label');
  if (labelEl) {
    const sessObj = ATT_SESSIONS.find(s => s.key === currentAttSession);
    const sessLabel = sessObj?.label || '';
    const sessIcon = sessObj?.icon || 'fas fa-clock';
    labelEl.innerHTML = `<i class="fas fa-calendar-day official-icon"></i>${toKhmerNum(date)}  •  <i class="${sessIcon} official-icon"></i>${sessLabel}`;
  }

  if (appData.students.length === 0) {
    document.getElementById('attendance-list').innerHTML = '<div class="shell-card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>';
    return;
  }

  // គណនាស្ថិតិ (តែ absent/permission)
  let totalAbsent = 0, femaleAbsent = 0, totalPermission = 0, femalePermission = 0;
  appData.students.forEach(s => {
    const status = sessData[s.id] || 'present';
    if (status === 'absent') {
      totalAbsent++;
      if (s.gender === 'ស្រី') femaleAbsent++;
    } else if (status === 'permission') {
      totalPermission++;
      if (s.gender === 'ស្រី') femalePermission++;
    }
  });

  // បង្ហាញតែ absent/permission ប៉ុណ្ណោះ (ស្រង់ Filter)
  const absentStudents   = appData.students.filter(s => (sessData[s.id] || 'present') === 'absent');
  const permissionStudents = appData.students.filter(s => (sessData[s.id] || 'present') === 'permission');
  const presentCount = appData.students.length - totalAbsent - totalPermission;

  document.getElementById('attendance-list').innerHTML = `
    <!-- ស្ថិតិសង្ខេប -->
    <div class="att-summary-bar" style="font-family:'Siemreap', sans-serif;">
      <div class="att-summary-item att-summary-absent">
        <div class="att-summary-icon"><i class="fas fa-user-xmark"></i></div>
        <div class="att-summary-body">
          <div class="att-summary-label">អវត្តមាន</div>
          <div class="att-summary-value" style="font-family:'Moul','Khmer OS Muol',serif; font-size:1.4rem;">${toKhmerNum2(totalAbsent)} <span class="att-summary-female" style="font-family:'Siemreap',sans-serif; font-size:0.8rem; font-weight:normal;">(ស្រី ${toKhmerNum2(femaleAbsent)})</span></div>
        </div>
      </div>
      <div class="att-summary-item att-summary-permission">
        <div class="att-summary-icon">P</div>
        <div class="att-summary-body">
          <div class="att-summary-label">ច្បាប់</div>
          <div class="att-summary-value" style="font-family:'Moul','Khmer OS Muol',serif; font-size:1.4rem;">${toKhmerNum2(totalPermission)} <span class="att-summary-female" style="font-family:'Siemreap',sans-serif; font-size:0.8rem; font-weight:normal;">(ស្រី ${toKhmerNum2(femalePermission)})</span></div>
        </div>
      </div>
      <div class="att-summary-item" style="border-left-color: var(--success);">
        <div class="att-summary-icon" style="background:rgba(46,125,99,0.12); color:var(--success); font-size:1rem;"><i class="fas fa-user-check"></i></div>
        <div class="att-summary-body">
          <div class="att-summary-label">មកដល់</div>
          <div class="att-summary-value" style="color:var(--success); font-family:'Moul','Khmer OS Muol',serif; font-size:1.4rem;">${toKhmerNum2(presentCount)}</div>
        </div>
      </div>
    </div>

    <!-- ផ្នែកអ្នកអវត្តមាន -->
    <div class="shell-card" style="margin-bottom:16px; border-left: 4px solid var(--danger); padding: 20px;">
      <h3 class="section-title" style="color:var(--danger); margin: 0 0 16px; font-family:'Moul', 'Khmer OS Muol', serif; font-size: 1rem; display: flex; align-items: center; justify-content: space-between;">
        <span><i class="fas fa-user-xmark official-icon"></i>អ្នកអវត្តមាន (${toKhmerNum2(totalAbsent)} នាក់)</span>
        <button class="btn btn-secondary btn-sm" style="font-size:0.78rem; font-family:'Siemreap', sans-serif;"
          onclick="addAbsentStudent('${currentAttSession}','${date}')"><i class="fas fa-plus official-icon"></i>បន្ថែម</button>
      </h3>
      ${absentStudents.length === 0
        ? `<div style="color:var(--text-secondary); font-size:0.9rem; padding:12px 0; font-family:'Siemreap', sans-serif;"><i class="fas fa-check-circle official-icon" style="color:var(--success);"></i>គ្មានអ្នកអវត្តមាន</div>`
        : `<div class="attendance-grid">
            ${absentStudents.map(s => renderAttCard(s, 'absent', sessData)).join('')}
           </div>`
      }
    </div>

    <!-- ផ្នែកអ្នកសុំច្បាប់ -->
    <div class="shell-card" style="border-left: 4px solid var(--warning); padding: 20px;">
      <h3 class="section-title" style="color:var(--warning); margin: 0 0 16px; font-family:'Moul', 'Khmer OS Muol', serif; font-size: 1rem; display: flex; align-items: center; justify-content: space-between;">
        <span>P អ្នកសុំច្បាប់ (${toKhmerNum2(totalPermission)} នាក់)</span>
        <button class="btn btn-secondary btn-sm" style="font-size:0.78rem; font-family:'Siemreap', sans-serif;"
          onclick="addPermissionStudent('${currentAttSession}','${date}')"><i class="fas fa-plus official-icon"></i>បន្ថែម</button>
      </h3>
      ${permissionStudents.length === 0
        ? `<div style="color:var(--text-secondary); font-size:0.9rem; padding:12px 0; font-family:'Siemreap', sans-serif;"><i class="fas fa-check-circle official-icon" style="color:var(--success);"></i>គ្មានអ្នកសុំច្បាប់</div>`
        : `<div class="attendance-grid">
            ${permissionStudents.map(s => renderAttCard(s, 'permission', sessData)).join('')}
           </div>`
      }
    </div>
  `;
}

// Render card សម្រាប់សិស្ស absent/permission (មានប៊ូតុង "មកដល់" ដើម្បីដកចេញ)
function renderAttCard(s, status, sessData) {
  return `
    <div class="attendance-row" style="border-left: 3px solid ${status === 'absent' ? 'var(--danger)' : 'var(--warning)'};">
      <img src="${getStudentPhotoSrc(s)}" class="student-photo" style="object-fit:${s.photo ? 'cover' : 'contain'};background:#fff;" alt="">
      <div class="info">
        <div class="name">${escapeHtml(s.nameKh)}</div>
        <div class="id">${escapeHtml(s.studentId)}</div>
      </div>
      <div class="att-buttons">
        <button class="att-btn absent ${status === 'absent' ? 'active' : ''}"
          onclick="setAttendance('${s.id}','absent')" title="អវត្តមាន"><i class="fas fa-xmark"></i></button>
        <button class="att-btn permission ${status === 'permission' ? 'active' : ''}"
          onclick="setAttendance('${s.id}','permission')" title="សុំច្បាប់">P</button>
        <button class="att-btn present" onclick="setAttendance('${s.id}','present')" title="មកដល់/ដកចេញ"><i class="fas fa-check"></i></button>
      </div>
    </div>
  `;
}

// Dialog ជ្រើសសិស្សសម្រាប់ mark absent
function addAbsentStudent(session, date) {
  openStudentPickerModal(session, date, 'absent');
}
function addPermissionStudent(session, date) {
  openStudentPickerModal(session, date, 'permission');
}

function openStudentPickerModal(session, date, status) {
  const day = appData.attendance[date] || {};
  const sessData = day[session] || {};
  const statusLabel = status === 'absent' ? 'អវត្តមាន' : 'សុំច្បាប់';
  const statusColor = status === 'absent' ? 'var(--danger)' : 'var(--warning)';

  // បង្ហាញតែសិស្សដែលមិនទាន់មាន status នោះ
  const eligible = appData.students.filter(s => (sessData[s.id] || 'present') !== status);

  if (eligible.length === 0) {
    showToast('សិស្សទាំងអស់ត្រូវបានកំណត់ ' + statusLabel + ' ហើយ');
    return;
  }

  openModal(`
    <div class="modal-header">
      <h2 class="modal-title" style="color:${statusColor};">
        ${status === 'absent' ? '<i class="fas fa-user-xmark official-icon"></i>' : '<i class="fas fa-file-signature official-icon"></i>'} ជ្រើសសិស្ស — ${statusLabel}
      </h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div style="margin-bottom:12px;">
      <input type="text" id="picker-search" placeholder="🔍 ស្វែងរកតាមឈ្មោះ..." oninput="filterPickerList()"
        style="width:100%;">
    </div>
    <div id="picker-list" style="max-height:380px; overflow-y:auto;">
      ${eligible.map(s => `
        <div class="picker-row" data-name="${escapeHtml(s.nameKh)}" data-id="${escapeHtml(s.studentId)}"
          onclick="pickStudent('${s.id}','${status}','${date}','${session}')"
          style="display:flex; align-items:center; gap:12px; padding:10px; border-radius:8px; cursor:pointer; border:1px solid var(--border); margin-bottom:6px; transition:background 0.15s;">
          <img src="${getStudentPhotoSrc(s)}" class="student-photo" style="object-fit:${s.photo ? 'cover' : 'contain'};background:#fff;" alt="">
          <div>
            <div style="font-weight:600;">${escapeHtml(s.nameKh)}</div>
            <div style="font-size:0.8rem; color:var(--text-secondary);">${escapeHtml(s.studentId)} · ${escapeHtml(s.gender)}</div>
          </div>
        </div>
      `).join('')}
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">បិទ</button>
    </div>
  `);
}

function filterPickerList() {
  const q = document.getElementById('picker-search').value.toLowerCase();
  document.querySelectorAll('.picker-row').forEach(row => {
    const name = (row.dataset.name || '').toLowerCase();
    const id = (row.dataset.id || '').toLowerCase();
    row.style.display = (!q || name.includes(q) || id.includes(q)) ? '' : 'none';
  });
}

function pickStudent(studentId, status, date, session) {
  closeModal();
  if (!appData.attendance[date]) appData.attendance[date] = {};
  if (!appData.attendance[date][session]) appData.attendance[date][session] = {};
  appData.attendance[date][session][studentId] = status;
  saveData();
  const label = status === 'absent' ? 'អវត្តមាន' : 'ច្បាប់';
  showToast('✅ កំណត់ ' + label);
  renderAttendanceList();
}

function setAttendance(studentId, status) {
  const date = document.getElementById('att-date').value;
  const session = currentAttSession;
  if (!appData.attendance[date]) appData.attendance[date] = {};
  if (!appData.attendance[date][session]) appData.attendance[date][session] = {};
  if (status === 'present') {
    // "present" = ដកចេញពី record (save space)
    delete appData.attendance[date][session][studentId];
  } else {
    appData.attendance[date][session][studentId] = status;
  }
  saveData();
  renderAttendanceList();
}

function clearAllAbsent() {
  const date = document.getElementById('att-date').value;
  const session = currentAttSession;
  const sessLabel = ATT_SESSIONS.find(s => s.key === session)?.label || session;
  showConfirmModal(`សម្អាតវត្តមាន${sessLabel} ថ្ងៃ ${date}?`, () => {
    if (appData.attendance[date]) {
      appData.attendance[date][session] = {};
      saveData();
    }
    showToast('🔄 សម្អាតវត្តមាន' + sessLabel);
    renderAttendanceList();
  });
}

/* ========================================================
   ATTENDANCE - MONTHLY SUMMARY
   ======================================================== */
let _attMonthlyPage = 1;

function renderAttendanceMonthly() {
  _attMonthlyPage = 1;
  const now = new Date();
  const defaultMonth = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0');
  document.getElementById('main-content').innerHTML = `
    <div class="page-header" style="margin-bottom: 24px; border-bottom: 1.5px solid var(--border); padding-bottom: 14px;">
      <h2 class="page-title" style="font-family: 'Moul', 'Khmer OS Muol', serif; color: var(--accent); font-size: 1.6rem; margin: 0;">អវត្តមានប្រចាំខែ</h2>
      <div class="page-actions">
        <input type="month" id="month-input" value="${defaultMonth}" onchange="renderMonthlyStats()" style="padding: 8px 12px; border-radius: 8px; border: 1.5px solid var(--border); background: var(--bg-secondary); color: var(--text-primary); font-family: inherit; font-size: 0.9rem;">
      </div>
    </div>
    <div id="monthly-stats"></div>
  `;
  renderMonthlyStats();
}

function getAttendanceCount(studentId, startDate, endDate) {
  let absent = 0, permission = 0;
  Object.keys(appData.attendance).forEach(d => {
    if (d >= startDate && d <= endDate) {
      const day = appData.attendance[d];
      ATT_SESSIONS.forEach(sess => {
        const sessData = day[sess.key] || {};
        const status = sessData[studentId];
        if (status === 'absent') absent++;
        else if (status === 'permission') permission++;
      });
    }
  });
  return { absent, permission, total: absent + permission };
}

function renderMonthlyStats() {
  const month = document.getElementById('month-input').value;
  const [year, m] = month.split('-');
  const startDate = `${year}-${m}-01`;
  const lastDay = new Date(parseInt(year), parseInt(m), 0).getDate();
  const endDate = `${year}-${m}-${String(lastDay).padStart(2,'0')}`;

  const perPage = 19;
  const totalPages = Math.ceil(appData.students.length / perPage);
  if (_attMonthlyPage > totalPages) _attMonthlyPage = totalPages;
  if (_attMonthlyPage < 1) _attMonthlyPage = 1;

  const startIndex = (_attMonthlyPage - 1) * perPage;
  const currentStudents = appData.students.slice(startIndex, startIndex + perPage);

  document.getElementById('monthly-stats').innerHTML = `
    ${printHeader(`សរុបអវត្តមានប្រចាំខែ ${toKhmerNum(m)}/${toKhmerNum(year)}`, `ថ្នាក់ទី ${appData.settings.className}`)}
    <div class="table-wrapper">
      <table>
        <thead>
          <tr>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ល.រ</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អត្តលេខ</th>
            <th style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">គោត្តនាម-នាម</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ភេទ</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អវត្តមាន</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">សុំច្បាប់</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">សរុប</th>
          </tr>
        </thead>
        <tbody>
          ${currentStudents.map((s, idx) => {
            const i = startIndex + idx;
            const c = getAttendanceCount(s.id, startDate, endDate);
            return `
              <tr style="font-family:'Siemreap', sans-serif;">
                <td class="text-center">${toKhmerNum2(i+1)}</td>
                <td class="text-center">${toKhmerNum(s.studentId)}</td>
                <td style="font-weight: 500;">${escapeHtml(s.nameKh)}</td>
                <td class="text-center">${escapeHtml(s.gender)}</td>
                <td class="text-center text-danger" style="font-weight: 600;">${toKhmerNum2(c.absent)}</td>
                <td class="text-center text-warning" style="font-weight: 600;">${toKhmerNum2(c.permission)}</td>
                <td class="text-center"><strong>${toKhmerNum2(c.total)}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    
    <div class="pagination no-print" style="margin-top: 20px; display: flex; gap: 10px; justify-content: center; align-items: center; font-family: 'Siemreap', sans-serif;">
      <button class="btn btn-secondary" onclick="_attMonthlyPage--; renderMonthlyStats();" ${_attMonthlyPage <= 1 ? 'disabled' : ''} style="font-family:'Siemreap',sans-serif;">⬅️ មុន</button>
      <span style="font-weight: 600; font-size: 0.95rem; color: var(--text-primary);">ទំព័រ ${toKhmerNum2(_attMonthlyPage)} នៃ ${toKhmerNum2(totalPages || 1)}</span>
      <button class="btn btn-secondary" onclick="_attMonthlyPage++; renderMonthlyStats();" ${_attMonthlyPage >= totalPages ? 'disabled' : ''} style="font-family:'Siemreap',sans-serif;">បន្ទាប់ ➡️</button>
    </div>
  `;
}

/* ========================================================
   ATTENDANCE - SEMESTER & YEARLY
   ======================================================== */
let _attSemesterPage = 1;

function renderAttendanceSemester() {
  _attSemesterPage = 1;
  const now = new Date();
  const curMonth = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0');
  const s = appData.settings;
  const hasSem1 = s.sem1Start && s.sem1End;
  const hasSem2 = s.sem2Start && s.sem2End;
  // ខែ​លំនាំដើម​​ = សេម១ បើ​បាន​កំណត់
  const defStart = hasSem1 ? s.sem1Start : curMonth;
  const defEnd = hasSem1 ? s.sem1End : curMonth;

  document.getElementById('main-content').innerHTML = `
    <div class="page-header" style="margin-bottom: 24px; border-bottom: 1.5px solid var(--border); padding-bottom: 14px;">
      <h2 class="page-title" style="font-family: 'Moul', 'Khmer OS Muol', serif; color: var(--accent); font-size: 1.6rem; margin: 0;">អវត្តមានប្រចាំឆមាស</h2>
      <div class="page-actions">
        ${hasSem1 ? `<button class="btn btn-secondary" style="display:inline-flex; align-items:center; gap:6px; font-family:'Siemreap',sans-serif;" onclick="setSemesterRange('${s.sem1Start}','${s.sem1End}')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> ឆមាសទី ១</button>` : ''}
        ${hasSem2 ? `<button class="btn btn-secondary" style="display:inline-flex; align-items:center; gap:6px; font-family:'Siemreap',sans-serif;" onclick="setSemesterRange('${s.sem2Start}','${s.sem2End}')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> ឆមាសទី ២</button>` : ''}
      </div>
    </div>
    <input type="hidden" id="sem-start" value="${defStart}">
    <input type="hidden" id="sem-end" value="${defEnd}">
    <div id="semester-stats"></div>
  `;
  renderSemesterStats();
}

function setSemesterRange(start, end) {
  _attSemesterPage = 1;
  document.getElementById('sem-start').value = start;
  document.getElementById('sem-end').value = end;
  renderSemesterStats();
}

function renderSemesterStats() {
  const startMonth = document.getElementById('sem-start').value; // YYYY-MM
  const endMonth = document.getElementById('sem-end').value;
  if (!startMonth || !endMonth) return;

  const startDate = `${startMonth}-01`;
  // ខែបញ្ចប់: គណនាថ្ងៃចុងក្រោយនៃខែ
  const [ey, em] = endMonth.split('-').map(Number);
  const lastDay = new Date(ey, em, 0).getDate();
  const endDate = `${endMonth}-${String(lastDay).padStart(2,'0')}`;

  const label = `(${toKhmerNum(startMonth)} ដល់ ${toKhmerNum(endMonth)})`;
  
  const sortedStudents = sortStudentsByName(appData.students);
  const perPage = 19;
  const totalPages = Math.ceil(sortedStudents.length / perPage);
  if (_attSemesterPage > totalPages) _attSemesterPage = totalPages;
  if (_attSemesterPage < 1) _attSemesterPage = 1;

  const startIndex = (_attSemesterPage - 1) * perPage;
  const currentStudents = sortedStudents.slice(startIndex, startIndex + perPage);

  document.getElementById('semester-stats').innerHTML = `
    ${printHeader(`សរុបអវត្តមានប្រចាំឆមាស ${label}`, `ថ្នាក់ទី ${appData.settings.className}`)}
    <div class="table-wrapper">
      <table>
        <thead>
          <tr>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ល.រ</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អត្តលេខ</th>
            <th style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">គោត្តនាម-នាម</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ភេទ</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អវត្តមាន</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">សុំច្បាប់</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">សរុប</th>
          </tr>
        </thead>
        <tbody>
          ${currentStudents.map((s, idx) => {
            const i = startIndex + idx;
            const c = getAttendanceCount(s.id, startDate, endDate);
            return `
              <tr style="font-family:'Siemreap', sans-serif;">
                <td class="text-center">${toKhmerNum2(i+1)}</td>
                <td class="text-center">${toKhmerNum(s.studentId)}</td>
                <td style="font-weight: 500;">${escapeHtml(s.nameKh)}</td>
                <td class="text-center">${escapeHtml(s.gender)}</td>
                <td class="text-center text-danger" style="font-weight: 600;">${toKhmerNum2(c.absent)}</td>
                <td class="text-center text-warning" style="font-weight: 600;">${toKhmerNum2(c.permission)}</td>
                <td class="text-center"><strong>${toKhmerNum2(c.total)}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    
    <div class="pagination no-print" style="margin-top: 20px; display: flex; gap: 10px; justify-content: center; align-items: center; font-family: 'Siemreap', sans-serif;">
      <button class="btn btn-secondary" onclick="_attSemesterPage--; renderSemesterStats();" ${_attSemesterPage <= 1 ? 'disabled' : ''} style="font-family:'Siemreap',sans-serif;">⬅️ មុន</button>
      <span style="font-weight: 600; font-size: 0.95rem; color: var(--text-primary);">ទំព័រ ${toKhmerNum2(_attSemesterPage)} នៃ ${toKhmerNum2(totalPages || 1)}</span>
      <button class="btn btn-secondary" onclick="_attSemesterPage++; renderSemesterStats();" ${_attSemesterPage >= totalPages ? 'disabled' : ''} style="font-family:'Siemreap',sans-serif;">បន្ទាប់ ➡️</button>
    </div>
  `;
}

function renderAttendanceYearly() {
  _attYearlyPage = 1;
  const s = appData.settings;
  const hasSettings = s.sem1Start && s.sem1End && s.sem2Start && s.sem2End;

  document.getElementById('main-content').innerHTML = `
    <div class="page-header" style="margin-bottom: 24px; border-bottom: 1.5px solid var(--border); padding-bottom: 14px;">
      <h2 class="page-title" style="font-family: 'Moul', 'Khmer OS Muol', serif; color: var(--accent); font-size: 1.6rem; margin: 0;">អវត្តមានប្រចាំឆ្នាំ</h2>
      <div class="page-actions">
      </div>
    </div>
    <div id="yearly-stats"></div>
  `;
  if (hasSettings) renderYearlyStats();
  else {
    document.getElementById('yearly-stats').innerHTML = `
      <div class="shell-card" style="border-left: 4px solid var(--warning); padding: 20px; font-family:'Siemreap', sans-serif;">
        <h3 style="font-family:'Moul', 'Khmer OS Muol', serif; color: var(--accent); font-size:1.1rem; margin-bottom:8px;"><i class="fas fa-triangle-exclamation official-icon"></i>មិនទាន់បានកំណត់ឆមាស</h3>
        <p>សូមចូលទៅកាន់ទំព័រ <strong>ការកំណត់</strong> ដើម្បីកំណត់កាលបរិច្ឆេទចាប់ផ្តើម និងបញ្ចប់នៃឆមាសទី១ និងឆមាសទី២ ជាមុនសិន។</p>
      </div>
    `;
  }
}

// Helper: បំលែង YYYY-MM ទៅ {start, end} dates
function monthToDateRange(startMonth, endMonth) {
  const startDate = `${startMonth}-01`;
  const [ey, em] = endMonth.split('-').map(Number);
  const lastDay = new Date(ey, em, 0).getDate();
  const endDate = `${endMonth}-${String(lastDay).padStart(2,'0')}`;
  return { start: startDate, end: endDate };
}

function renderYearlyStats() {
  const s = appData.settings;
  if (!s.sem1Start || !s.sem1End || !s.sem2Start || !s.sem2End) return;

  const sem1 = monthToDateRange(s.sem1Start, s.sem1End);
  const sem2 = monthToDateRange(s.sem2Start, s.sem2End);

  const sortedStudents = sortStudentsByName(appData.students);
  const perPage = 17;
  const totalPages = Math.ceil(sortedStudents.length / perPage);
  if (_attYearlyPage > totalPages) _attYearlyPage = totalPages;
  if (_attYearlyPage < 1) _attYearlyPage = 1;

  const startIndex = (_attYearlyPage - 1) * perPage;
  const currentStudents = sortedStudents.slice(startIndex, startIndex + perPage);

  document.getElementById('yearly-stats').innerHTML = `
    ${printHeader(`សរុបអវត្តមានប្រចាំឆ្នាំ (${toKhmerNum(s.sem1Start)} ដល់ ${toKhmerNum(s.sem2End)})`, `ថ្នាក់ទី ${appData.settings.className}`)}
    <div class="table-wrapper">
      <table>
        <thead>
          <tr>
            <th rowspan="2" class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal; vertical-align: middle;">ល.រ</th>
            <th rowspan="2" class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal; vertical-align: middle;">អត្តលេខ</th>
            <th rowspan="2" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal; vertical-align: middle;">គោត្តនាម-នាម</th>
            <th rowspan="2" class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal; vertical-align: middle;">ភេទ</th>
            <th colspan="2" class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ឆមាសទី ១</th>
            <th colspan="2" class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ឆមាសទី ២</th>
            <th colspan="2" class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">សរុបឆ្នាំ</th>
          </tr>
          <tr>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អវត្ត</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ច្បាប់</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អវត្ត</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ច្បាប់</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">អវត្ត</th>
            <th class="text-center" style="font-family:'Moul', 'Khmer OS Muol', serif; font-weight: normal;">ច្បាប់</th>
          </tr>
        </thead>
        <tbody>
          ${currentStudents.map((s, idx) => {
            const i = startIndex + idx;
            const s1 = getAttendanceCount(s.id, sem1.start, sem1.end);
            const s2 = getAttendanceCount(s.id, sem2.start, sem2.end);
            return `
              <tr style="font-family:'Siemreap', sans-serif;">
                <td class="text-center">${toKhmerNum2(i+1)}</td>
                <td class="text-center">${toKhmerNum(s.studentId)}</td>
                <td style="font-weight: 500;">${escapeHtml(s.nameKh)}</td>
                <td class="text-center">${escapeHtml(s.gender)}</td>
                <td class="text-center text-danger" style="font-weight: 600;">${toKhmerNum2(s1.absent)}</td>
                <td class="text-center text-warning" style="font-weight: 600;">${toKhmerNum2(s1.permission)}</td>
                <td class="text-center text-danger" style="font-weight: 600;">${toKhmerNum2(s2.absent)}</td>
                <td class="text-center text-warning" style="font-weight: 600;">${toKhmerNum2(s2.permission)}</td>
                <td class="text-center text-danger"><strong>${toKhmerNum2(s1.absent + s2.absent)}</strong></td>
                <td class="text-center text-warning"><strong>${toKhmerNum2(s1.permission + s2.permission)}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    
    <div class="pagination no-print" style="margin-top: 20px; display: flex; gap: 10px; justify-content: center; align-items: center; font-family: 'Siemreap', sans-serif;">
      <button class="btn btn-secondary" onclick="_attYearlyPage--; renderYearlyStats();" ${_attYearlyPage <= 1 ? 'disabled' : ''} style="font-family:'Siemreap',sans-serif;">⬅️ មុន</button>
      <span style="font-weight: 600; font-size: 0.95rem; color: var(--text-primary);">ទំព័រ ${toKhmerNum2(_attYearlyPage)} នៃ ${toKhmerNum2(totalPages || 1)}</span>
      <button class="btn btn-secondary" onclick="_attYearlyPage++; renderYearlyStats();" ${_attYearlyPage >= totalPages ? 'disabled' : ''} style="font-family:'Siemreap',sans-serif;">បន្ទាប់ ➡️</button>
    </div>
  `;
}

/* ========================================================
   SUBJECTS MANAGEMENT
   ======================================================== */
function renderSubjectsManage() {
  const semSubjects = getSemesterSubjects();
  const totalCoefAll = appData.subjects.reduce((sum, s) => sum + (s.coefficient ?? 0), 0);
  const totalCoefSem = semSubjects.reduce((sum, s) => sum + (s.coefficient ?? 0), 0);
  const hasNonSem = appData.subjects.length !== semSubjects.length;
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">គ្រប់គ្រងមុខវិជ្ជា</h2>
      <div class="page-actions">
        <button class="btn btn-secondary" onclick="openMoeysPresetPicker()"><i class="fas fa-table-list official-icon"></i>ផ្ទុកតារាងក្រសួង (ទី៧–១២)</button>
        <button class="btn btn-primary" onclick="openSubjectForm()"><i class="fas fa-plus official-icon"></i>បន្ថែមមុខវិជ្ជា</button>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card" style="background: linear-gradient(135deg, rgba(91,159,222, 0.15), rgba(91,159,222, 0.02)); border-left-color: var(--accent);">
        <div class="stat-label">មុខវិជ្ជាសរុប</div>
        <div class="stat-value">${appData.subjects.length}</div>
      </div>
      <div class="stat-card" style="background: linear-gradient(135deg, rgba(74,222,128, 0.15), rgba(74,222,128, 0.02)); border-left-color: var(--success);">
        <div class="stat-label">មេគុណ​ឆមាស</div>
        <div class="stat-value">${+totalCoefSem.toFixed(2)}</div>
        ${hasNonSem ? `<div style="font-size:0.75rem; color:var(--text-secondary); margin-top:2px;">(សរុប​ទាំង​អស់ ៖ ${+totalCoefAll.toFixed(2)})</div>` : ''}
      </div>
    </div>

    <div class="card">
      <h3 class="section-title">បញ្ជីមុខវិជ្ជា</h3>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(400px, 100%), 1fr)); gap: 20px;">
        ${appData.subjects.length === 0 ?
          '<div class="table-wrapper" style="box-shadow: none; grid-column: 1 / -1;"><table><tbody><tr><td colspan="6" class="text-center" style="padding: 40px;">មិនទាន់មានមុខវិជ្ជា</td></tr></tbody></table></div>' :
          [0, 1].map(col => {
            const half = Math.ceil(appData.subjects.length / 2);
            const start = col * half;
            const end = start + half;
            const subjectsCol = appData.subjects.slice(start, end);
            if (subjectsCol.length === 0) return '';
            
            return `
            <div class="table-wrapper" style="box-shadow: none;">
              <table>
                <thead>
                  <tr>
                    <th style="width: 50px;">ល.រ</th>
                    <th>ឈ្មោះមុខវិជ្ជា</th>
                    <th class="text-center">អតិបរមា</th>
                    <th class="text-center">មេគុណ</th>
                    <th class="text-center">ឆមាស</th>
                    <th style="width: 140px;">សកម្មភាព</th>
                  </tr>
                </thead>
                <tbody>
                  ${subjectsCol.map((sub, idx) => {
                    const i = start + idx;
                    return `
                      <tr>
                        <td>${i+1}</td>
                        <td><strong>${escapeHtml(sub.name)}</strong></td>
                        <td class="text-center"><span class="badge" style="background: var(--accent-light); color: #fff;">${sub.maxScore}</span></td>
                        <td class="text-center"><span class="badge" style="background: var(--success); color: #fff;">×${sub.coefficient}</span></td>
                        <td class="text-center">${isSubjectInSemester(sub)
                          ? '<span class="badge" style="background: var(--success); color: #fff;" title="មាន"><i class="fas fa-check"></i></span>'
                          : '<span class="badge" style="background: #e0e0e0; color: var(--text-secondary);" title="មិនមាន">—</span>'}</td>
                        <td>
                          <div class="actions-cell actions-cell-nowrap">
                            <button class="btn btn-secondary btn-sm btn-icon" onclick="moveSubject(${i}, -1)" ${i === 0 ? 'disabled' : ''} title="ឡើងលើ">
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>
                            </button>
                            <button class="btn btn-secondary btn-sm btn-icon" onclick="moveSubject(${i}, 1)" ${i === appData.subjects.length - 1 ? 'disabled' : ''} title="ចុះក្រោម">
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                            </button>
                            <button class="btn btn-primary btn-sm btn-icon" onclick="openSubjectForm(${i})" title="កែប្រែ">
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                            </button>
                            <button class="btn btn-danger btn-sm btn-icon" onclick="deleteSubject(${i})" title="លុប">
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
            `;
          }).join('')
        }
      </div>
    </div>
  `;
}

// ផ្ទុកតារាងផ្លូវការ ក្រសួងអប់រំ (ពិន្ទុ + មេគុណ) តាមថ្នាក់ទី ៧–១២
function openMoeysPresetPicker() {
  // ក្ដារពណ៌សម្រាប់ប៊ូតុងនីមួយៗ (ផ្ទៃស្រាល + អក្សរ​ខ្មៅ​ស្រប​ពណ៌ ដើម្បី​អាន​បាន​ច្បាស់)
  const PRESET_PALETTE = [
    { bg: '#e8f1fb', bd: '#5b9fde', tx: '#1e4b73' },
    { bg: '#e8f7ee', bd: '#43c07a', tx: '#1f7a44' },
    { bg: '#fdf3e0', bd: '#e0a11e', tx: '#8a5a00' },
    { bg: '#f0eafb', bd: '#9b7bd4', tx: '#5a3a8a' },
    { bg: '#fceaee', bd: '#e26d84', tx: '#a3324c' },
    { bg: '#e4f6f6', bd: '#3fb5bf', tx: '#146b6b' },
    { bg: '#eaecfb', bd: '#7b86d4', tx: '#3a458a' },
    { bg: '#fdece2', bd: '#f08a4b', tx: '#a34a1a' },
  ];
  const cards = MOEYS_PRESET_OPTIONS.map((opt, i) => {
    const list = MOEYS_SUBJECT_PRESETS[opt.key];
    const maxSum = list.reduce((s, x) => s + x.maxScore, 0);
    const coefSum = +list.reduce((s, x) => s + x.coefficient, 0).toFixed(2);
    const semCoef = +list.filter(x => x.inSemester !== false).reduce((s, x) => s + x.coefficient, 0).toFixed(2);
    const semNote = semCoef !== coefSum ? ` · ឆមាស ${semCoef}` : '';
    const c = PRESET_PALETTE[i % PRESET_PALETTE.length];
    return `
      <button type="button" class="moeys-preset-card" onclick="applyMoeysPreset('${opt.key}')"
        style="display:flex; flex-direction:column; align-items:flex-start; gap:5px; text-align:left; cursor:pointer;
               padding:14px 16px; white-space:normal; border-radius:10px;
               background:${c.bg}; border:1.5px solid ${c.bd}; border-left:6px solid ${c.bd}; color:${c.tx};">
        <strong style="font-family:'Metal','Noto Serif Khmer',serif; font-weight:400; font-size:12px; line-height:1.5; color:${c.tx};">${opt.label}</strong>
        <small style="font-family:'Noto Sans Khmer',sans-serif; font-weight:600; opacity:0.9; color:${c.tx};">មុខវិជ្ជា ${list.length} · ពិន្ទុ ${maxSum} · មេគុណ ${coefSum}${semNote}</small>
      </button>`;
  }).join('');
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">ផ្ទុកតារាងផ្លូវការ (ក្រសួងអប់រំ)</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div style="padding: 4px 2px 8px;">
      <p style="color:var(--text-secondary); margin-bottom:14px; line-height:1.6;">
        ជ្រើសរើសថ្នាក់ ដើម្បីផ្ទុកបញ្ជីមុខវិជ្ជា ព្រមទាំង​ពិន្ទុអតិបរមា និងមេគុណ (មេគុណ = ពិន្ទុ ÷ ៥០)។
        <span style="color:var(--danger);">ការនេះនឹងជំនួសបញ្ជីមុខវិជ្ជាបច្ចុប្បន្នទាំងស្រុង។</span>
      </p>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(240px,100%),1fr)); grid-auto-rows:1fr; gap:10px;">
        ${cards}
      </div>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
    </div>
  `);
}

function applyMoeysPreset(key) {
  const preset = MOEYS_SUBJECT_PRESETS[key];
  if (!preset) return;
  const opt = MOEYS_PRESET_OPTIONS.find(o => o.key === key);
  const label = opt ? opt.label : key;
  showConfirmModal(`ផ្ទុកតារាង "${label}" មែនទេ?\n\nបញ្ជីមុខវិជ្ជាបច្ចុប្បន្ន (${appData.subjects.length}) នឹងត្រូវជំនួសដោយ ${preset.length} មុខវិជ្ជាតាមតារាងក្រសួង។\n\nពិន្ទុសិស្សដែលបានបញ្ចូលរួច នៅតែរក្សាទុក ហើយបង្ហាញឡើងវិញ បើឈ្មោះមុខវិជ្ជាត្រូវគ្នា។`, () => {
    appData.subjects = preset.map(s => ({
      name: s.name,
      maxScore: s.maxScore,
      coefficient: s.coefficient,
      inSemester: s.inSemester !== false
    }));
    saveData();
    closeModal();
    showToast('✅ ផ្ទុកតារាង "' + label + '" ដោយជោគជ័យ');
    renderSubjectsManage();
  });
}

function openSubjectForm(index) {
  const isEdit = index !== undefined;
  const sub = isEdit ? appData.subjects[index] : { name: '', maxScore: 100, coefficient: 1, inSemester: true };
  const inSem = sub.inSemester !== false; // default true for old subjects without the field
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">${isEdit ? 'កែប្រែមុខវិជ្ជា' : 'បន្ថែមមុខវិជ្ជាថ្មី'}</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <form id="subject-form" onsubmit="event.preventDefault(); saveSubject(${isEdit ? index : 'null'});">
      <div class="form-grid">
        <div class="form-group full-width">
          <label>ឈ្មោះមុខវិជ្ជា *</label>
          <input type="text" name="name" required value="${escapeHtml(sub.name)}" placeholder="ឧ. គណិតវិទ្យា" autofocus>
        </div>
        <div class="form-group">
          <label>ពិន្ទុអតិបរមា *</label>
          <input type="number" name="maxScore" required value="${sub.maxScore}" min="1" max="1000" step="1">
          <small style="color: var(--text-secondary); margin-top: 4px;">ឧ. ១០០, ៥០, ២០</small>
        </div>
        <div class="form-group">
          <label>មេគុណ *</label>
          <input type="number" name="coefficient" required value="${sub.coefficient}" min="0" max="10" step="0.01">
          <small style="color: var(--text-secondary); margin-top: 4px;">ឧ. ៣ = សំខាន់ខ្លាំង · ១ = ធម្មតា · ០.៣៧ ឬ​ប្រភាគ​ក៏​បាន</small>
        </div>
        <div class="form-group full-width">
          <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-weight:500;">
            <input type="checkbox" name="inSemester" ${inSem ? 'checked' : ''} style="width:18px; height:18px; cursor:pointer;">
            <span>រួម​បញ្ចូល​ក្នុង​ការ​ប្រឡង​ឆមាស</span>
          </label>
          <small style="color: var(--text-secondary); margin-top: 4px;">ដក​ការ​ធីក​ចេញ ​សម្រាប់​មុខវិជ្ជា​ដែល​មិន​មាន​ការ​ប្រឡង​ឆមាស (ឧ. កីឡា, សិល្បៈ ​សម្រាប់​ថ្នាក់​ទី ៩)។ មុខវិជ្ជា​នេះ​នឹង​នៅ​មាន​ក្នុង​ការ​ប្រឡង​ប្រចាំ​ខែ​ដដែល។</small>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
        <button type="submit" class="btn btn-primary"><i class="fas fa-floppy-disk official-icon"></i>រក្សាទុក</button>
      </div>
    </form>
  `);
}

function saveSubject(editIndex) {
  const form = document.getElementById('subject-form');
  const data = new FormData(form);
  const name = data.get('name').trim();
  const maxScore = parseInt(data.get('maxScore'));
  const coefficient = parseFloat(data.get('coefficient'));

  if (!name) { showToast('សូមបញ្ចូលឈ្មោះមុខវិជ្ជា', true); return; }
  if (maxScore < 1) { showToast('ពិន្ទុអតិបរមាត្រូវធំជាង ០', true); return; }
  if (isNaN(coefficient) || coefficient < 0) { showToast('មេគុណត្រូវ​ស្មើ ឬ​ធំជាង ០', true); return; }

  const inSemester = !!form.querySelector('[name="inSemester"]').checked;

  // ពិនិត្យឈ្មោះមិនស្ទួន
  const duplicateIdx = appData.subjects.findIndex(s => s.name === name);
  if (duplicateIdx >= 0 && duplicateIdx !== editIndex) {
    showToast('មុខវិជ្ជានេះមានរួចហើយ', true);
    return;
  }

  showProgressOverlay('កំពុងរក្សាទុក...', 5, () => {
    if (editIndex !== null && editIndex !== undefined) {
      const oldName = appData.subjects[editIndex].name;
      // ផ្ទេរពិន្ទុពីឈ្មោះចាស់ទៅឈ្មោះថ្មី (បើឈ្មោះប្តូរ)
      if (oldName !== name) {
        Object.keys(appData.exams).forEach(sid => {
          if (appData.exams[sid][oldName]) {
            appData.exams[sid][name] = appData.exams[sid][oldName];
            delete appData.exams[sid][oldName];
          }
        });
      }
      appData.subjects[editIndex] = { name, maxScore, coefficient, inSemester };
      showToast('✅ កែប្រែដោយជោគជ័យ');
    } else {
      appData.subjects.push({ name, maxScore, coefficient, inSemester });
      showToast('✅ បន្ថែមមុខវិជ្ជា "' + name + '" ដោយជោគជ័យ');
    }

    saveData();
    closeModal();
    renderSubjectsManage();
  });
}

function deleteSubject(index) {
  const sub = appData.subjects[index];
  showConfirmModal(`លុបមុខវិជ្ជា "${sub.name}" មែនទេ?\n\nការនេះនឹងលុបពិន្ទុទាំងអស់នៃមុខវិជ្ជានេះសម្រាប់សិស្សគ្រប់រូប។`, () => {
    Object.keys(appData.exams).forEach(sid => {
      if (appData.exams[sid][sub.name]) {
        delete appData.exams[sid][sub.name];
      }
    });
    appData.subjects.splice(index, 1);
    saveData();
    showToast('🗑️ លុបមុខវិជ្ជារួចរាល់');
    renderSubjectsManage();
  });
}

function moveSubject(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= appData.subjects.length) return;
  [appData.subjects[index], appData.subjects[newIndex]] = [appData.subjects[newIndex], appData.subjects[index]];
  saveData();
  renderSubjectsManage();
}

/* ========================================================
   EXAMS - MONTHLY
   ======================================================== */
function getExamData(studentId, subject) {
  if (!appData.exams[studentId]) appData.exams[studentId] = {};
  if (!appData.exams[studentId][subject]) {
    appData.exams[studentId][subject] = { m1: '', m2: '', m3: '', sem1: '', m4: '', m5: '', m6: '', sem2: '' };
  }
  return appData.exams[studentId][subject];
}

function setExamData(studentId, subject, field, value) {
  const data = getExamData(studentId, subject);
  data[field] = value === '' ? '' : parseFloat(value);
  saveData();
}

/* ============================================================
   នាំចូល / ទាញយក​ពិន្ទុ​ពី Excel (.xlsx ឬ .csv)
   period: 'monthly' (យក​ខែ​ពី​ប្រអប់​ជ្រើស), 'sem1', 'sem2'
   ============================================================ */

// រកព័ត៌មាន​នៃ​ការ​ប្រឡង​ដែល​កំពុង​មើល៖ field, បញ្ជី​មុខវិជ្ជា, ស្លាក
function scorePeriodInfo(period) {
  if (period === 'sem1' || period === 'sem2') {
    const labels = { sem1: 'ប្រឡងឆមាសទី ១', sem2: 'ប្រឡងឆមាសទី ២' };
    return { field: period, subjects: getSemesterSubjects(), label: labels[period] };
  }
  // monthly — យក​ខែ​ពី​ប្រអប់​ជ្រើស (ប្រសិន​បើ​មាន)
  const sel = document.getElementById('month-num');
  const field = sel ? sel.value : 'm1';
  const lbl = getExamMonthLabels(false);
  return { field, subjects: appData.subjects, label: lbl[field] || field };
}

// ទាញយក​គំរូ Excel — ជួរ = សិស្ស, ជួរឈរ = មុខវិជ្ជា (បំពេញ​ពិន្ទុ​ដែល​មាន​ស្រាប់)
async function downloadScoreTemplate(period) {
  if (typeof XLSX === 'undefined') { showToast('⚠️ មិន​អាច​ផ្ទុក​បណ្ណាល័យ Excel (ត្រូវ​ការ​អ៊ីនធឺណិត)', true); return; }
  const info = scorePeriodInfo(period);
  if (info.subjects.length === 0) { showToast('⚠️ មិន​ទាន់​មាន​មុខវិជ្ជា', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិន​ទាន់​មាន​សិស្ស', true); return; }

  const header = ['អត្តលេខ', 'ឈ្មោះ', ...info.subjects.map(s => s.name)];
  const rows = [header];
  appData.students.forEach(st => {
    const row = [st.studentId || '', st.nameKh || ''];
    info.subjects.forEach(sub => {
      const d = getExamData(st.id, sub.name);
      const v = d[info.field];
      row.push(v === '' || v === null || v === undefined ? '' : v);
    });
    rows.push(row);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  // ទទឹង​ជួរឈរ​ស្អាត​បន្តិច
  ws['!cols'] = [{ wch: 12 }, { wch: 22 }, ...info.subjects.map(() => ({ wch: 11 }))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ពិន្ទុ');
  const safe = (info.label || 'ពិន្ទុ').replace(/[\\/:*?"<>|]/g, '');
  const filename = `គំរូពិន្ទុ_${safe}_${appData.settings.className || ''}.xlsx`;
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });

  // ── Electron: ប្រើ dialog.showSaveDialog + fs.writeFileSync ──
  try {
    const { dialog } = require('electron').remote || require('@electron/remote');
    const fs = require('fs');
    const result = await dialog.showSaveDialog({
      title: 'រក្សាទុកគំរូ Excel',
      defaultPath: filename,
      filters: [{ name: 'Excel', extensions: ['xlsx'] }]
    });
    if (result.canceled || !result.filePath) return;
    fs.writeFileSync(result.filePath, Buffer.from(wbout));
    showToast('⬇️ បាន​រក្សាទុក​គំរូ — បំពេញ​ពិន្ទុ​រួច​នាំចូល​វិញ');
    return;
  } catch (e) { /* មិនមែន Electron — ប្រើ fallback */ }

  // ── Browser fallback: Blob download ──
  try {
    const blob = new Blob([wbout], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('⬇️ បាន​ទាញយក​គំរូ — បំពេញ​ពិន្ទុ​រួច​នាំចូល​វិញ');
  } catch (e2) {
    XLSX.writeFile(wb, filename);
    showToast('⬇️ បាន​ទាញយក​គំរូ — បំពេញ​ពិន្ទុ​រួច​នាំចូល​វិញ');
  }
}

// បើក​ប្រអប់​ជ្រើស​ឯកសារ
function openScoreImport(period) {
  const info = scorePeriodInfo(period);
  if (info.subjects.length === 0) { showToast('⚠️ មិន​ទាន់​មាន​មុខវិជ្ជា', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិន​ទាន់​មាន​សិស្ស', true); return; }

  let input = document.getElementById('score-import-input');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'score-import-input';
    input.accept = '.xlsx,.xls,.csv';
    input.style.display = 'none';
    document.body.appendChild(input);
  }
  input.value = '';
  input.onchange = () => {
    if (input.files && input.files[0]) handleScoreImportFile(period, input.files[0]);
  };
  input.click();
}

// អាន​ឯកសារ → ផ្គូផ្គង​សិស្ស​តាម​អត្តលេខ (ឬ​ឈ្មោះ) → សរសេរ​ពិន្ទុ
function handleScoreImportFile(period, file) {
  if (typeof XLSX === 'undefined') { showToast('⚠️ មិន​អាច​ផ្ទុក​បណ្ណាល័យ Excel (ត្រូវ​ការ​អ៊ីនធឺណិត)', true); return; }
  const info = scorePeriodInfo(period);
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      if (aoa.length < 2) { showToast('⚠️ ឯកសារ​ទទេ ឬ​គ្មាន​ទិន្នន័យ', true); return; }

      // ជួរ​ក្បាល
      const head = aoa[0].map(h => String(h == null ? '' : h).trim());
      const norm = s => String(s == null ? '' : s).trim().replace(/\s+/g, '');
      const idCol = head.findIndex(h => ['អត្តលេខ', 'studentid', 'id', 'លេខ'].includes(norm(h).toLowerCase()));
      const nameCol = head.findIndex(h => ['ឈ្មោះ', 'name', 'namekh'].includes(norm(h).toLowerCase()));

      // ផ្គូផ្គង​ជួរឈរ​មុខវិជ្ជា​តាម​ឈ្មោះ​ក្បាល
      const subjColMap = []; // { sub, col }
      info.subjects.forEach(sub => {
        const c = head.findIndex(h => norm(h) === norm(sub.name));
        if (c !== -1) subjColMap.push({ sub, col: c });
      });
      if (subjColMap.length === 0) {
        showToast('⚠️ រក​មិន​ឃើញ​ជួរឈរ​មុខវិជ្ជា​ត្រូវ​គ្នា — សូម​ប្រើ​គំរូ​ដែល​ទាញយក', true);
        return;
      }

      // index សិស្ស​តាម​អត្តលេខ និង​ឈ្មោះ
      const byId = {}, byName = {};
      appData.students.forEach(st => {
        if (st.studentId) byId[norm(st.studentId)] = st;
        if (st.nameKh) byName[norm(st.nameKh)] = st;
      });

      let updated = 0, cells = 0, skipped = 0, outOfRange = 0;
      const unmatched = [];

      for (let r = 1; r < aoa.length; r++) {
        const row = aoa[r];
        if (!row || row.every(c => String(c).trim() === '')) continue;
        const rid = idCol !== -1 ? norm(row[idCol]) : '';
        const rname = nameCol !== -1 ? norm(row[nameCol]) : '';
        let st = (rid && byId[rid]) || (rname && byName[rname]) || null;
        if (!st) { skipped++; if (rid || rname) unmatched.push(row[idCol] || row[nameCol]); continue; }

        let rowChanged = false;
        subjColMap.forEach(({ sub, col }) => {
          let raw = row[col];
          if (raw === '' || raw === null || raw === undefined) return; // ទុក​ទទេ = មិន​ប៉ះ
          const v = parseFloat(raw);
          if (isNaN(v)) return;
          const clamped = Math.max(0, Math.min(v, sub.maxScore || 100));
          if (clamped !== v) outOfRange++;
          const data = getExamData(st.id, sub.name);
          data[info.field] = clamped;
          cells++; rowChanged = true;
        });
        if (rowChanged) updated++;
      }

      saveData();
      // ផ្ទុក​តារាង​ឡើង​វិញ
      if (period === 'sem1') renderSemesterExamTable(1);
      else if (period === 'sem2') renderSemesterExamTable(2);
      else renderMonthlyExamTable();

      let msg = `✅ នាំចូល​សម្រាប់ "${info.label}" ៖ ${updated} សិស្ស · ${cells} ពិន្ទុ`;
      if (skipped) msg += ` · រំលង ${skipped} ជួរ​មិន​ផ្គូផ្គង`;
      if (outOfRange) msg += ` · ${outOfRange} ពិន្ទុ​លើស​ព្រំ​ត្រូវ​បាន​កាត់`;
      showToast(msg, skipped > 0);
      if (unmatched.length) {
        console.warn('ជួរ​មិន​ផ្គូផ្គង (អត្តលេខ/ឈ្មោះ)៖', unmatched);
      }
    } catch (err) {
      showToast('មាន​បញ្ហា​ពេល​អាន​ឯកសារ៖ ' + err.message, true);
    }
  };
  reader.readAsArrayBuffer(file);
}

function calcAvg(values) {
  const nums = values.filter(v => v !== '' && !isNaN(parseFloat(v))).map(parseFloat);
  if (nums.length === 0) return '';
  return (nums.reduce((a,b) => a+b, 0) / nums.length).toFixed(2);
}

let _currentExamSubjectFilter = '';

function autoFillZeroesForSubject(subject, month) {
  if (!subject || !month) return;
  let hasAnyScore = false;
  appData.students.forEach(s => {
    const data = getExamData(s.id, subject);
    const val = data[month];
    if (val !== '' && val !== undefined && val !== null && !isNaN(parseFloat(val))) {
      hasAnyScore = true;
    }
  });

  if (hasAnyScore) {
    let madeChanges = false;
    appData.students.forEach(s => {
      const data = getExamData(s.id, subject);
      const val = data[month];
      if (val === '' || val === undefined || val === null) {
         data[month] = 0;
         madeChanges = true;
      }
    });
    if (madeChanges) {
      saveData();
    }
  }
}

function handleExamSubjectFilterChange(newSubject) {
  const monthEl = document.getElementById('month-num');
  const currentMonth = monthEl ? monthEl.value : null;
  if (_currentExamSubjectFilter && currentMonth) {
    autoFillZeroesForSubject(_currentExamSubjectFilter, currentMonth);
  }
  _currentExamSubjectFilter = newSubject;
  renderMonthlyExamTable();
}

function showClearScoresConfirm(subjectName, monthField) {
  const msg = subjectName 
    ? `តើអ្នកពិតជាចង់លុបពិន្ទុមុខវិជ្ជា <strong style="color:var(--danger)">"${subjectName}"</strong> សម្រាប់ខែនេះមែនទេ?<br>សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។`
    : `តើអ្នកពិតជាចង់លុបពិន្ទុ <strong style="color:var(--danger)">"គ្រប់មុខវិជ្ជាទាំងអស់"</strong> សម្រាប់ខែនេះមែនទេ?<br>សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។`;

  const modalHtml = `
    <div id="clear-confirm-modal" class="modal-overlay" style="display:flex; justify-content:center; align-items:center; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.5); z-index:9999; backdrop-filter:blur(3px);">
      <div class="modal-content card" style="width: 400px; padding: 30px; text-align: center; position: relative; animation: popIn 0.3s ease-out; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">
        <div id="clear-confirm-step1">
          <div style="font-size: 2.8rem; margin-bottom: 15px; color: var(--warning);"><i class="fas fa-triangle-exclamation"></i></div>
          <h3 style="margin-bottom: 15px; font-family: 'Moul', cursive; font-size: 1.2rem;">បញ្ជាក់ការលុប</h3>
          <p style="margin-bottom: 25px; color: var(--text-secondary); line-height: 1.6; font-size: 0.95rem;">${msg}</p>
          <div style="display: flex; gap: 10px; justify-content: center;">
            <button class="btn btn-secondary" onclick="closeClearConfirmModal()">បោះបង់</button>
            <button class="btn btn-danger" onclick="startClearScoresProgress('${subjectName || ''}', '${monthField}')">យល់ព្រមលុប</button>
          </div>
        </div>
        <div id="clear-confirm-step2" style="display: none;">
          <h3 style="margin-bottom: 20px; font-family: 'Moul', cursive; font-size: 1.1rem; color: var(--text-primary);">កំពុងសម្អាតទិន្នន័យ...</h3>
          <div style="position: relative; width: 120px; height: 120px; margin: 0 auto 20px;">
            <svg viewBox="0 0 36 36" style="width: 100%; height: 100%; transform: rotate(-90deg);">
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="var(--border)" stroke-width="3" />
              <path id="clear-progress-bar" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="var(--danger)" stroke-width="3" stroke-dasharray="0, 100" style="transition: stroke-dasharray 0.1s ease;" />
            </svg>
            <div id="clear-progress-text" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); font-weight: 800; font-size: 1.3rem; color: var(--danger);">0%</div>
          </div>
        </div>
      </div>
    </div>
  `;

  if (!document.getElementById('clear-modal-styles')) {
    const style = document.createElement('style');
    style.id = 'clear-modal-styles';
    style.innerHTML = `@keyframes popIn { 0% { transform: scale(0.8); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }`;
    document.head.appendChild(style);
  }

  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

function closeClearConfirmModal() {
  const modal = document.getElementById('clear-confirm-modal');
  if (modal) modal.remove();
}

function startClearScoresProgress(subjectName, monthField) {
  document.getElementById('clear-confirm-step1').style.display = 'none';
  document.getElementById('clear-confirm-step2').style.display = 'block';
  
  const bar = document.getElementById('clear-progress-bar');
  const txt = document.getElementById('clear-progress-text');
  let progress = 0;
  
  const interval = setInterval(() => {
    progress += Math.floor(Math.random() * 15) + 5;
    if (progress > 100) progress = 100;
    
    bar.setAttribute('stroke-dasharray', `${progress}, 100`);
    txt.innerText = `${progress}%`;
    
    if (progress === 100) {
      clearInterval(interval);
      setTimeout(() => {
        executeClearScores(subjectName, monthField);
        closeClearConfirmModal();
        showToast('🧹 លុបពិន្ទុបានជោគជ័យ');
      }, 400);
    }
  }, 120);
}

function executeClearScores(subjectName, monthField) {
  appData.students.forEach(s => {
    if (subjectName && subjectName !== 'null') {
      const data = getExamData(s.id, subjectName);
      data[monthField] = '';
    } else {
      appData.subjects.forEach(sub => {
        const data = getExamData(s.id, sub.name);
        data[monthField] = '';
      });
    }
  });
  saveData();
  
  if (monthField.startsWith('sem')) {
    const semNum = monthField === 'sem1' ? 1 : 2;
    renderSemesterExamTable(semNum);
  } else {
    renderMonthlyExamTable();
  }
}

function clearMonthlyScores() {
  const monthField = document.getElementById('month-num') ? document.getElementById('month-num').value : null;
  if (!monthField) return;
  const subjectName = _currentExamSubjectFilter;
  showClearScoresConfirm(subjectName, monthField);
}

function renderExamMonthly() {
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">ប្រឡងប្រចាំខែ</h2>
      <div class="page-actions">
        <select id="month-num" onchange="onExamMonthChange()">
          ${(() => {
            const lbl = getExamMonthLabels(true);
            return ['m1','m2','m3','m4','m5','m6'].map(k => `<option value="${k}">${lbl[k]}</option>`).join('');
          })()}
        </select>
        <select id="month-kh-name" onchange="onKhmerMonthChange(this.value)" title="ខែ (ខ្មែរ) សម្រាប់ព្រីនចំណាត់ថ្នាក់">
          ${(() => {
            const cur = getExamMonthNameMap()['m1'];
            const curStr = (cur !== undefined && cur !== null) ? String(cur) : '';
            let out = `<option value="" ${curStr === '' ? 'selected' : ''}>— ខែ (ខ្មែរ) —</option>`;
            out += KHMER_MONTH_NAMES.map((nm, i) => `<option value="${i}" ${curStr === String(i) ? 'selected' : ''}>ខែ${nm}</option>`).join('');
            return out;
          })()}
        </select>
        <button class="btn btn-success neon-runner" onclick="printRankingDoc()" style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
          ព្រីនចំណាត់ថ្នាក់
        </button>
        <button class="btn btn-success neon-runner" onclick="printMonthlyScoreList()" style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M15 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/><path d="M2 15h6"/><path d="M2 9h12"/><path d="M22 14v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9l5 5v3"/></svg>
          ព្រីនបញ្ជីពិន្ទុ
        </button>
        <button class="btn btn-success neon-runner" onclick="printHonorRoll()" style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>
          ព្រីនតារាងកិត្តិយស
        </button>
        <button class="btn btn-warning" id="sort-rank-btn" onclick="sortByRank()" style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
          តម្រៀប Rank
        </button>
        <button class="btn btn-secondary" onclick="downloadScoreTemplate('monthly')" style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
          ទាញយកគំរូ Excel
        </button>
        <button class="btn btn-primary" onclick="openScoreImport('monthly')" style="display: inline-flex; align-items: center; gap: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>
          នាំចូលពី Excel
        </button>
      </div>
    </div>
    <div style="margin-bottom: 12px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
      <input type="text" id="exam-search" placeholder="🔍 ស្វែងរកសិស្សតាមឈ្មោះ ឬ អត្តលេខ..." oninput="filterExamRows(this.value)"
        style="width: 100%; max-width: 380px; padding: 9px 12px; border: 1.5px solid var(--border); border-radius: 8px; font-size: 0.95rem; font-family: inherit;">
      <select id="exam-subject-filter" onchange="handleExamSubjectFilterChange(this.value)"
        style="padding: 9px 12px; border: 1.5px solid var(--border); border-radius: 8px; font-size: 0.95rem; font-family: inherit;">
        <option value="">មុខវិជ្ជាទាំងអស់ (បើកវាយបញ្ចូលទាំងអស់)</option>
        ${appData.subjects.map(s => `<option value="${escapeHtml(s.name)}" ${_currentExamSubjectFilter === s.name ? 'selected' : ''}>បញ្ចូលតែ៖ ${escapeHtml(s.name)}</option>`).join('')}
      </select>
      <button class="btn btn-danger" onclick="clearMonthlyScores()" style="padding: 9px 15px; font-size: 0.95rem; display: inline-flex; align-items: center; gap: 5px;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>Clear
      </button>
      <span id="exam-search-count" style="margin-left: auto; font-size: 0.85rem; color: var(--text-secondary);"></span>
    </div>
    <div id="exam-table"></div>
  `;
  renderMonthlyExamTable();
}

// ដាក់ជាក្រុមមុខវិជ្ជាដែលមានទម្រង់ "មូលដ្ឋាន (ជួររង)" ដែលនៅជាប់គ្នា
// ឧ. ភាសាខ្មែរ (សរសេរតាមអាន) + ភាសាខ្មែរ (តែងសេចក្ដី) → ក្រុមមួយ "ភាសាខ្មែរ" មានជួររង ២។
// មុខវិជ្ជាដែលមានវង់ក្រចកតែឯង (ឧ. ...(ICT)) នៅជាជួរធម្មតា (items.length === 1)។
// ឈ្មោះ​ខ្លី​សម្រាប់​បង្ហាញ​ក្នុង header តារាង​បញ្ចូល​ពិន្ទុ (រក្សា​ឈ្មោះ​ពេញ​សម្រាប់​ទិន្នន័យ និង​ការ​ព្រីន)
const SUBJECT_SHORT_NAMES = {
  'សីលធម៌-ពលរដ្ឋវិជ្ជា': 'សីលធម៌',
  'ផែនដី និងបរិស្ថានវិទ្យា': 'ផែនដី',
  'បច្ចេកវិទ្យាព័ត៌មាន និងទូរគមនាគមន៍ (ICT)': 'ICT'
};
function getSubjectShortName(name) {
  return SUBJECT_SHORT_NAMES[name] || name;
}

/* ========================================================
   ការ​ចាក់សោ​ខែ/ឆមាស (period lock) — គ្រូ​ចាក់សោ​ខែ/ឆមាស​ណាមួយ
   ដើម្បី​កុំ​ឲ្យ​ប្រធានថ្នាក់ (monitor) កែ​ពិន្ទុ
   ======================================================== */
function isMonitorRole() {
  const auth = getAuth();
  return !!(auth && auth.role === 'monitor');
}
function getLockedPeriods() {
  if (!appData.settings) appData.settings = {};
  if (!Array.isArray(appData.settings.lockedPeriods)) appData.settings.lockedPeriods = [];
  return appData.settings.lockedPeriods;
}
function isPeriodLocked(periodKey) {
  return getLockedPeriods().includes(periodKey);
}
// បិទ​/បើក​ការ​ចាក់សោ (រក្សាទុក)។ គ្រូ​ប៉ុណ្ណោះ​ដែល​ត្រូវ​ហៅ​វា។
function togglePeriodLock(periodKey) {
  const locks = getLockedPeriods();
  const idx = locks.indexOf(periodKey);
  if (idx >= 0) locks.splice(idx, 1); else locks.push(periodKey);
  saveData();
}
// ពិនិត្យ​មើល​ថា​គ្រូ​មាន​គណនី​ប្រធានថ្នាក់​យ៉ាង​តិច​១​ឬ​អត់ (សួរ backend)
// fail-open៖ បើ​ភ្ជាប់​មិន​បាន ត្រឡប់ true ដើម្បី​កុំ​រារាំង​គ្រូ
async function teacherHasMonitorAccount() {
  const auth = getAuth();
  if (!auth || !auth.username) return true;
  try {
    const res = await fetchWithTimeout('/api/monitor/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash }),
      timeout: 8000
    });
    const data = await res.json();
    if (res.ok && data.success) return (data.monitors || []).length > 0;
    return true;
  } catch (e) {
    return true;
  }
}

// Pop-up ព្រមាន​ពេល​គ្រូ​ព្យាយាម​ចាក់សោ ប៉ុន្តែ​មិន​ទាន់​មាន​គណនី​ប្រធានថ្នាក់
function showNoMonitorWarningModal() {
  openModal(`
    <div class="lock-modal">
      <div style="font-size:48px; line-height:1; margin-bottom:12px; color: var(--warning);"><i class="fas fa-triangle-exclamation"></i></div>
      <h2 class="lock-modal-title">មិនទាន់មានប្រធានថ្នាក់</h2>
      <p class="lock-modal-msg">
        មិនទាន់បានកំណត់សិស្សសម្រាប់ជួយយកអវត្តមាន និងបញ្ចូលពិន្ទុនោះទេ!<br><br>
        សូម​បង្កើត​គណនី​ប្រធានថ្នាក់​នៅ Tab <strong>«ប្រធានថ្នាក់»</strong> ជាមុន​សិន
        មុន​នឹង​ចាក់សោ។
      </p>
      <div class="lock-modal-actions">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">បិទ</button>
        <button type="button" class="btn btn-primary" onclick="closeModal(); navigate('monitor-management');"><i class="fas fa-user-plus official-icon"></i>បង្កើតគណនីប្រធានថ្នាក់</button>
      </div>
    </div>
  `);
  document.getElementById('modal-content').classList.add('modal-narrow');
  document.getElementById('modal').classList.add('center-modal');
}

async function toggleMonthLock() {
  const sel = document.getElementById('month-num');
  if (!sel) return;
  const period = sel.value;
  const willLock = !isPeriodLocked(period);
  if (willLock && !(await teacherHasMonitorAccount())) {
    showNoMonitorWarningModal();
    return;
  }
  const label = getExamMonthLabels(false)[period];
  showPeriodLockModal(label, willLock, () => {
    togglePeriodLock(period);
    renderMonthlyExamTable();
  });
}
async function toggleSemesterLock(semNum) {
  const period = 'sem' + semNum;
  const willLock = !isPeriodLocked(period);
  if (willLock && !(await teacherHasMonitorAccount())) {
    showNoMonitorWarningModal();
    return;
  }
  showPeriodLockModal('ឆមាសទី ' + semNum, willLock, () => {
    togglePeriodLock(period);
    renderSemesterExamTable(semNum);
  });
}

// modal បញ្ជាក់​ការ​ចាក់សោ/ដោះសោ ជាមួយ animation រូប​សោ
let _pendingLockConfirm = null;
function showPeriodLockModal(label, willLock, onConfirm) {
  _pendingLockConfirm = onConfirm;
  const lockSvg = `
    <svg viewBox="0 0 64 72" width="96" height="108" class="lock-svg" fill="none">
      <path class="shackle" d="M18 32 V22 a14 14 0 0 1 28 0 V32" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>
      <rect class="body" x="12" y="32" width="40" height="32" rx="7" fill="currentColor"/>
      <circle class="keyhole" cx="32" cy="46" r="4.5" fill="#fff"/>
      <rect class="keyhole" x="29.5" y="47" width="5" height="10" rx="2.5" fill="#fff"/>
    </svg>`;
  openModal(`
    <div class="lock-modal">
      <div class="lock-anim ${willLock ? 'is-locking' : 'is-unlocking'}">${lockSvg}</div>
      <h2 class="lock-modal-title">${willLock ? '<i class="fas fa-lock official-icon"></i>ចាក់សោ' : '<i class="fas fa-lock-open official-icon"></i>ដោះសោ'} ${escapeHtml(label)}?</h2>
      <p class="lock-modal-msg">${willLock
        ? `ប្រធានថ្នាក់នឹង <strong>មិនអាចកែ</strong> ពិន្ទុ${escapeHtml(label)} បានទេ។`
        : `ប្រធានថ្នាក់នឹង <strong>អាចកែ</strong> ពិន្ទុ${escapeHtml(label)} វិញ។`}</p>
      <div class="lock-modal-actions">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
        <button type="button" class="btn ${willLock ? 'btn-danger' : 'btn-success'}" onclick="confirmPeriodLock()">
          ${willLock ? '<i class="fas fa-lock official-icon"></i>ចាក់សោ' : '<i class="fas fa-lock-open official-icon"></i>ដោះសោ'}
        </button>
      </div>
    </div>
  `);
  document.getElementById('modal-content').classList.add('modal-narrow');
  document.getElementById('modal').classList.add('center-modal');
}
function confirmPeriodLock() {
  const cb = _pendingLockConfirm;
  _pendingLockConfirm = null;
  closeModal();
  if (typeof cb === 'function') cb();
}
// ថេប​ចាក់សោ​ដែល​បង្ហាញ​លើ​តារាង​បញ្ចូល​ពិន្ទុ
//  - គ្រូ៖ ប៊ូតុង​ចាក់សោ/ដោះសោ
//  - ប្រធានថ្នាក់៖ បង្ហាញ​តែ note ពេល​ចាក់សោ
function periodLockBar(periodKey, periodLabel, onToggleAttr) {
  const locked = isPeriodLocked(periodKey);
  if (isMonitorRole()) {
    if (!locked) return '';
    return `<div class="period-lock-note"><i class="fas fa-lock official-icon"></i>${escapeHtml(periodLabel)} ត្រូវបានចាក់សោដោយអ្នកគ្រប់គ្រងថ្នាក់ — មិនអាចកែពិន្ទុបានទេ</div>`;
  }
  return `<div class="period-lock-bar ${locked ? 'locked' : ''}">
    <span>${locked
      ? '<i class="fas fa-lock official-icon"></i><strong>' + escapeHtml(periodLabel) + '</strong> ត្រូវបានចាក់សោ — ប្រធានថ្នាក់មិនអាចកែបានទេ'
      : '<i class="fas fa-lock-open official-icon"></i><strong>' + escapeHtml(periodLabel) + '</strong> ប្រធានថ្នាក់អាចកែពិន្ទុបាន'}</span>
    <button type="button" class="btn btn-sm ${locked ? 'btn-success' : 'btn-warning'}" onclick="${onToggleAttr}">
      ${locked ? '<i class="fas fa-lock-open official-icon"></i>ដោះសោ' : '<i class="fas fa-lock official-icon"></i>ចាក់សោសម្រាប់ប្រធានថ្នាក់'}
    </button>
  </div>`;
}

function buildExamHeaderGroups(subjects) {
  const groups = [];
  subjects.forEach((sub, i) => {
    const m = sub.name.match(/^(.+?)\s*\((.+)\)\s*$/);
    const base = m ? m[1].trim() : sub.name;
    const subLabel = m ? m[2].trim() : null;
    const prev = groups[groups.length - 1];
    if (m && prev && prev.base === base && prev.items[0].subLabel) {
      prev.items.push({ sub, i, subLabel });
    } else {
      groups.push({ base, items: [{ sub, i, subLabel }] });
    }
  });
  return groups;
}

function renderMonthlyExamTable() {
  const monthField = document.getElementById('month-num').value;
  const monthLabels = getExamMonthLabels(false);

  if (appData.subjects.length === 0) {
    document.getElementById('exam-table').innerHTML = `
      <div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-book-open"></i></div>មិនទាន់មានមុខវិជ្ជា<br><br>
        <button class="btn btn-primary" onclick="navigate('subjects-manage')">បន្ថែមមុខវិជ្ជា</button>
      </div></div>`;
    return;
  }
  if (appData.students.length === 0) {
    document.getElementById('exam-table').innerHTML = `<div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>`;
    return;
  }

  // គណនាពិន្ទុសិស្សគ្រប់រូប (pass ១៖ ពិន្ទុសរុប + មេគុណសរុបដែលសិស្សនីមួយៗសម្រេចបាន)
  const studentsWithStats = appData.students.map((s, idx) => {
    const scoresBySubject = appData.subjects.map(sub => {
      const data = getExamData(s.id, sub.name);
      return data[monthField];
    });
    let total = 0;
    let coefSum = 0;
    let hasAny = false;
    appData.subjects.forEach((sub, i) => {
      const val = scoresBySubject[i];
      if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
        total += parseFloat(val);
        coefSum += sub.coefficient;
        hasAny = true;
      }
    });
    return {
      student: s, index: idx, scoresBySubject,
      total: hasAny ? total : null,
      coefSum: hasAny ? coefSum : null,
      hasAny
    };
  });

  // មេគុណសរុប = ផលបូកមេគុណនៃមុខវិជ្ជាដែលមានសិស្សយ៉ាងហោចម្នាក់បានប្រឡង (union)
  const totalCoef = getExaminedCoef(appData.subjects, monthField);
  studentsWithStats.forEach(x => {
    x.avg = x.hasAny && totalCoef > 0 ? x.total / totalCoef : null;
  });

  // ចំណាត់ថ្នាក់ — ពិន្ទុស្មើគ្នាទទួលលេខដូចគ្នា (ដូច printRankingDoc)
  const ranked = [...studentsWithStats].filter(x => x.avg !== null).sort((a,b) => b.avg - a.avg);
  const rankMap = {};
  let _rank = 0, _prevAvg = null, _count = 0;
  ranked.forEach((x) => {
    _count++;
    if (_prevAvg === null || x.avg < _prevAvg) { _rank = _count; _prevAvg = x.avg; }
    rankMap[x.student.id] = _rank;
  });

  // បង្កើត header ២ ជួរ ដើម្បីដាក់ចំណងជើងរួម (ឧ. ភាសាខ្មែរ) គ្របលើជួររង
  const headerGroups = buildExamHeaderGroups(appData.subjects);
  const isColMatch = (name) => !_currentExamSubjectFilter || _currentExamSubjectFilter === name;
  const colHead = (sub) => `<small style="font-weight:400; opacity:0.85;">/${sub.maxScore} ×${sub.coefficient}</small>`;
  const topRow = [
    '<th rowspan="2" style="min-width: 40px;">ល.រ</th>',
    '<th rowspan="2" style="min-width: 80px;">អត្តលេខ</th>',
    '<th rowspan="2" style="min-width: 130px;">ឈ្មោះ</th>',
    '<th rowspan="2" style="min-width: 50px;">ភេទ</th>',
  ];
  const bottomRow = [];
  headerGroups.forEach(g => {
    if (g.items.length >= 2) {
      const visCount = g.items.filter(it => isColMatch(it.sub.name)).length;
      topRow.push(`<th colspan="${Math.max(visCount, 1)}" style="text-align:center; vertical-align:middle;${visCount === 0 ? ' display:none;' : ''}">${escapeHtml(g.base)}</th>`);
      g.items.forEach(it => {
        const hide = isColMatch(it.sub.name) ? '' : 'display: none;';
        bottomRow.push(`<th style="min-width: 75px; border-right: 1px solid rgba(255,255,255,0.25); ${hide}">${escapeHtml(it.subLabel)}<br>${colHead(it.sub)}</th>`);
      });
    } else {
      const it = g.items[0];
      const hide = isColMatch(it.sub.name) ? '' : 'display: none;';
      topRow.push(`<th rowspan="2" style="min-width: 75px; ${hide}">${escapeHtml(getSubjectShortName(it.sub.name))}<br>${colHead(it.sub)}</th>`);
    }
  });
  topRow.push('<th rowspan="2" class="grade-avg" style="min-width: 90px;">ពិន្ទុសរុប<br><small style="font-weight:400; opacity:0.85;">Σ(ពិន្ទុ)</small></th>');
  topRow.push('<th rowspan="2" class="grade-avg" style="min-width: 80px;">មេគុណសរុប<br><small style="font-weight:400; opacity:0.85;">(បច្ចុប្បន្ន)</small></th>');
  topRow.push('<th rowspan="2" class="grade-avg" style="min-width: 85px;">មធ្យមភាគ<br><small style="font-weight:400; opacity:0.85;">សរុប÷មេគុណសរុប</small></th>');
  topRow.push('<th rowspan="2" style="min-width: 70px;">ចំណាត់ថ្នាក់</th>');
  const theadHtml = `<thead><tr>${topRow.join('')}</tr>${bottomRow.length ? `<tr>${bottomRow.join('')}</tr>` : ''}</thead>`;

  const lockEditMonthly = isMonitorRole() && isPeriodLocked(monthField);
  document.getElementById('exam-table').innerHTML = `
    ${periodLockBar(monthField, monthLabels[monthField], 'toggleMonthLock()')}
    ${printHeader(`ពិន្ទុប្រឡង${monthLabels[monthField]} - ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear} | មុខវិជ្ជា ${appData.subjects.length} | មេគុណសរុប ${totalCoef}`)}
    <div class="table-wrapper">
      <table class="compact-table monthly-grade-table">
        ${theadHtml}
        <tbody>
          ${studentsWithStats.map(x => `
            <tr>
              <td>${x.index + 1}</td>
              <td>${escapeHtml(x.student.studentId)}</td>
              <td>${escapeHtml(x.student.nameKh)}</td>
              <td>${escapeHtml(x.student.gender)}</td>
              ${appData.subjects.map((sub, i) => {
                const isMatch = !_currentExamSubjectFilter || _currentExamSubjectFilter === sub.name;
                return `
                <td class="grade-cell" style="${!isMatch ? 'display: none;' : ''}">
                  <input type="number" min="0" max="${sub.maxScore}" step="0.25" class="grade-input grade-input-sm"
                    value="${x.scoresBySubject[i]}"
                    data-student="${x.student.id}" data-subject="${escapeHtml(sub.name)}" data-field="${monthField}"
                    onchange="onGradeChange(this)" ${lockEditMonthly ? 'disabled' : ''}>
                </td>
                `;
              }).join('')}
              <td class="grade-cell grade-avg">${x.total !== null ? x.total.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="${x.coefSum !== null && x.coefSum < totalCoef ? 'color: var(--danger);' : ''}">${x.coefSum !== null ? x.coefSum : ''}${x.coefSum !== null && x.coefSum < totalCoef ? `<br><small style="font-weight:400;">(/${totalCoef})</small>` : ''}</td>
              <td class="grade-cell grade-avg">${x.avg !== null ? x.avg.toFixed(2) : ''}</td>
              <td class="grade-cell"><strong style="color:#cc0000;font-weight:800;">${rankMap[x.student.id] || '-'}</strong></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  // ភ្ជាប់ keyboard navigation (Enter = down, ផ្លាស់ប្ដូរទៅប្រអប់បន្ទាប់)
  attachGradeKeyNav();
  // ​រក្សា​ការ​ស្វែង​រក​បើ​មាន​អត្ថបទ​ស្រាប់ (ឧ. ពេល​ប្ដូរ​ខែ)
  const searchEl = document.getElementById('exam-search');
  if (searchEl && searchEl.value) filterExamRows(searchEl.value);
}

/* ========================================================
   ព្រីនចំណាត់ថ្នាក់ផ្លូវការ (ទម្រង់ឯកសារក្រសួងអប់រំ)
   ======================================================== */
// បម្លែងលេខអារ៉ាប់ទៅជាលេខខ្មែរ
function toKhmerNum(input) {
  const map = ['០','១','២','៣','៤','៥','៦','៧','៨','៩'];
  return String(input).replace(/[0-9]/g, d => map[d]);
}

// បម្លែងលេខខ្មែរ → លេខអារ៉ាប់ (សម្រាប់គណនា)
function fromKhmerNum(input) {
  const map = { '០':'0','១':'1','២':'2','៣':'3','៤':'4','៥':'5','៦':'6','៧':'7','៨':'8','៩':'9' };
  return String(input).replace(/[០-៩]/g, d => map[d]);
}

// កំណត់ខែ​ឆមាស​ស្វ័យប្រវត្តិ​តាម​ឆ្នាំ​សិក្សា (លទ្ធផល​ជា​ទម្រង់ month input "YYYY-MM")
// គំរូ (Y = ឆ្នាំ​ចាប់​ផ្ដើម​នៃ​ឆ្នាំ​សិក្សា ឧ. ២០២៦)៖
//   ឆមាស១៖ វិច្ឆិកា(Y) → កុម្ភៈ(Y+1) | ឆមាស២៖ មីនា(Y+1) → កក្កដា(Y+1)
function defaultSemesterMonths(schoolYear) {
  const m = fromKhmerNum(schoolYear || '').match(/\d{4}/);
  if (!m) return { sem1Start: '', sem1End: '', sem2Start: '', sem2End: '' };
  const y = parseInt(m[0], 10);
  const pad = n => String(n).padStart(2, '0');
  return {
    sem1Start: `${y}-11`,
    sem1End:   `${y + 1}-${pad(2)}`,
    sem2Start: `${y + 1}-${pad(3)}`,
    sem2End:   `${y + 1}-${pad(7)}`
  };
}

// បំពេញ​ប្រអប់​ខែ​ឆមាស​ឡើងវិញ​ពេល​ប្ដូរ​ឆ្នាំ​សិក្សា​ក្នុង​ការ​កំណត់
function syncSemesterMonths(schoolYear) {
  const d = defaultSemesterMonths(schoolYear);
  Object.keys(d).forEach(name => {
    const el = document.querySelector(`#settings-form [name="${name}"]`);
    if (el) el.value = d[name];
  });
}

// បង្កើតបញ្ជីឆ្នាំសិក្សា (ជាលេខខ្មែរ ទម្រង់ YYYY-YYYY+1) សម្រាប់ combo box
// បន្ថែម "selected" ចូលក្នុងបញ្ជី ប្រសិនបើវាមិនទាន់មាន ដើម្បីកុំឱ្យបាត់តម្លៃចាស់
function getSchoolYearList(selected) {
  const now = new Date().getFullYear();
  const years = [];
  for (let y = now - 3; y <= now + 5; y++) {
    years.push(toKhmerNum(`${y}-${y + 1}`));
  }
  const sel = (selected || '').trim();
  if (sel && !years.includes(sel)) years.unshift(sel); // រក្សាតម្លៃចាស់ដែលមិនស្ថិតក្នុងបញ្ជី
  return years;
}

// បង្កើត <option> សម្រាប់ឆ្នាំសិក្សា
function schoolYearOptionsHtml(selected) {
  const sel = (selected || '').trim();
  return getSchoolYearList(sel).map(y =>
    `<option value="${escapeHtml(y)}"${y === sel ? ' selected' : ''}>${escapeHtml(y)}</option>`
  ).join('');
}

// បញ្ជី ២៥ រាជធានី-ខេត្ត នៃប្រទេសកម្ពុជា
const CAMBODIA_PROVINCES = [
  'រាជធានីភ្នំពេញ',
  'ខេត្តបន្ទាយមានជ័យ',
  'ខេត្តបាត់ដំបង',
  'ខេត្តកំពង់ចាម',
  'ខេត្តកំពង់ឆ្នាំង',
  'ខេត្តកំពង់ស្ពឺ',
  'ខេត្តកំពង់ធំ',
  'ខេត្តកំពត',
  'ខេត្តកណ្ដាល',
  'ខេត្តកោះកុង',
  'ខេត្តក្រចេះ',
  'ខេត្តមណ្ឌលគិរី',
  'ខេត្តឧត្ដរមានជ័យ',
  'ខេត្តប៉ៃលិន',
  'ខេត្តព្រះសីហនុ',
  'ខេត្តព្រះវិហារ',
  'ខេត្តព្រៃវែង',
  'ខេត្តពោធិ៍សាត់',
  'ខេត្តរតនគិរី',
  'ខេត្តសៀមរាប',
  'ខេត្តស្ទឹងត្រែង',
  'ខេត្តស្វាយរៀង',
  'ខេត្តតាកែវ',
  'ខេត្តត្បូងឃ្មុំ',
  'ខេត្តកែប'
];

// បង្កើត <option> សម្រាប់ខេត្ត/រាជធានី (រក្សាតម្លៃចាស់ដែលមិនស្ថិតក្នុងបញ្ជី)
function provinceOptionsHtml(selected) {
  const sel = (selected || '').trim();
  const list = [...CAMBODIA_PROVINCES];
  if (sel && !list.includes(sel)) list.unshift(sel);
  const head = `<option value=""${sel ? '' : ' selected'}>-- ជ្រើសរើសខេត្ត/រាជធានី --</option>`;
  return head + list.map(p =>
    `<option value="${escapeHtml(p)}"${p === sel ? ' selected' : ''}>${escapeHtml(p)}</option>`
  ).join('');
}


// បង្ហាញលេខ ២ ខ្ទង់ ជាលេខខ្មែរ (ឧ. 5 -> ០៥)
function toKhmerNum2(n) {
  return toKhmerNum(String(n).padStart(2, '0'));
}

// បម្លែង​កាលបរិច្ឆេទ​គ្រិស្តសករាជ → ចន្ទគតិ (ខ្មែរ) ឧ. "ថ្ងៃអាទិត្យ ១៥កើត ខែជេស្ឋ ឆ្នាំមមី អដ្ឋស័ក ពុទ្ធសករាជ ២៥៧០"
function khLunar(date) {
  try {
    if (typeof momentkh === 'undefined' || !momentkh.fromGregorian) return '';
    const r = momentkh.fromGregorian(date.getFullYear(), date.getMonth() + 1, date.getDate());
    return momentkh.format(r);
  } catch (e) { return ''; }
}

// Print Preview ស្អាត — modal ក្នុង​កម្មវិធី (ស៊ុម​ស្ដើង, កណ្ដាល​អេក្រង់, គ្មាន scrollbar, គ្មាន browser chrome)
function openPrintWindow(html, w, h) {
  const existing = document.getElementById('pp-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'pp-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(18,22,38,0.74);display:flex;flex-direction:column;align-items:center;';

  const bar = document.createElement('div');
  bar.style.cssText = 'flex:0 0 auto;display:flex;gap:12px;align-items:center;padding:14px;';
  const bs = 'border:none;border-radius:8px;padding:9px 22px;font-size:14px;font-weight:700;font-family:inherit;cursor:pointer;';
  bar.innerHTML =
    '<button id="pp-print" style="' + bs + 'background:#ffd54f;color:#1a237e;">🖨️ ព្រីន / រក្សាជា PDF</button>' +
    '<button id="pp-close" style="' + bs + 'background:#ef5350;color:#fff;"><i class="fas fa-xmark official-icon"></i>បិទ</button>';

  const stage = document.createElement('div');
  stage.style.cssText = 'flex:1 1 auto;width:100%;display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:0 16px 28px;scrollbar-width:none;';

  const frame = document.createElement('iframe');
  frame.id = 'pp-frame';
  frame.style.cssText = 'width:210mm;max-width:100%;height:82vh;border:1px solid #999;border-radius:2px;background:#fff;box-shadow:0 6px 34px rgba(0,0,0,0.45);';

  stage.appendChild(frame);
  overlay.appendChild(bar);
  overlay.appendChild(stage);
  document.body.appendChild(overlay);

  const doc = frame.contentDocument || frame.contentWindow.document;
  doc.open(); doc.write(html); doc.close();

  // លាក់ print-bar ដើម (ប្រើ modal toolbar ជំនួស) + លាក់ scrollbar សម្រាប់​ភាព​ស្អាត
  const inject = () => {
    try {
      const st = doc.createElement('style');
      st.textContent = '.print-bar{display:none!important;}.sc-toolbar{display:none!important;}@media screen{body{background:#fff!important;}.doc{margin:0 auto!important;box-shadow:none!important;}}html{scrollbar-width:none;}body{scrollbar-width:none;}::-webkit-scrollbar{width:0;height:0;display:none;}';
      (doc.head || doc.body).appendChild(st);
    } catch (e) {}
  };
  if (doc.readyState === 'complete') inject(); else frame.onload = inject;

  const doPrint = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { window.print(); } };
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  function onKey(e) { if (e.key === 'Escape') close(); else if (e.key === 'Enter') doPrint(); }
  document.getElementById('pp-print').onclick = doPrint;
  document.getElementById('pp-close').onclick = close;
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);

  return frame.contentWindow;
}

// ស្លាកខែសម្រាប់ប្រឡងប្រចាំខែ — ប្រើ "ខែទី១ … ខែទី៦"
function getExamMonthLabels() {
  const ordinals = { m1: '១', m2: '២', m3: '៣', m4: '៤', m5: '៥', m6: '៦' };
  const labels = {};
  Object.keys(ordinals).forEach(k => { labels[k] = 'ខែទី' + ordinals[k]; });
  return labels;
}

// រក​លេខ​ខែ​ប្រតិទិន​ដែល​ត្រូវ​នឹង​ខែ​ប្រឡង mN — លែង​ផ្គូផ្គង​ខែ​ពិត​ទៀត​ហើយ (ត្រឡប់ null ជានិច្ច)
function getExamMonthIndex() {
  return null;
}

// ===== ខែ​ខ្មែរ​សម្រាប់​ព្រីន (ជ្រើស​ដោយ​ដៃ​តាម​ខែ​ប្រឡង m1..m6) =====
const KHMER_MONTH_NAMES = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];

// ផែនទី​ខែ​ខ្មែរ​ដែល​គ្រូ​ជ្រើស (m1..m6 → index ខែ 0..11 ជា string; '' = គ្មាន)
function getExamMonthNameMap() {
  if (!appData.settings) appData.settings = {};
  const m = appData.settings.examMonthNames;
  if (!m || typeof m !== 'object' || Array.isArray(m)) appData.settings.examMonthNames = {};
  return appData.settings.examMonthNames;
}

// ស្លាក​ខែ​សម្រាប់​ព្រីន៖ បើ​គ្រូ​ជ្រើស​ខែ​ខ្មែរ → "ខែ<ឈ្មោះ>", បើ​អត់ → "ខែទី<n>"
function getPrintPeriodLabel(monthField) {
  const idx = getExamMonthNameMap()[monthField];
  if (idx !== undefined && idx !== '' && idx !== null) {
    const i = parseInt(idx, 10);
    if (!isNaN(i) && i >= 0 && i < 12) return 'ខែ' + KHMER_MONTH_NAMES[i];
  }
  return getExamMonthLabels()[monthField];
}

// ពេល​គ្រូ​ប្ដូរ​ខែ​ខ្មែរ​ក្នុង​ប្រអប់​ថ្មី → រក្សាទុក​តាម​ខែ​ប្រឡង​បច្ចុប្បន្ន
function onKhmerMonthChange(val) {
  const monthField = document.getElementById('month-num') ? document.getElementById('month-num').value : '';
  if (!monthField) return;
  getExamMonthNameMap()[monthField] = val;
  saveData();
}

// ពេល​គ្រូ​ប្ដូរ​ខែ​ប្រឡង (m1..m6) → ធ្វើ​ឲ្យ​ប្រអប់​ខែ​ខ្មែរ​បង្ហាញ​តម្លៃ​ដែល​រក្សាទុក​សម្រាប់​ខែ​នោះ
function onExamMonthChange() {
  const monthField = document.getElementById('month-num') ? document.getElementById('month-num').value : '';
  const khSel = document.getElementById('month-kh-name');
  if (khSel && monthField) {
    const v = getExamMonthNameMap()[monthField];
    khSel.value = (v !== undefined && v !== null) ? String(v) : '';
  }
  renderMonthlyExamTable();
}

// រាប់​អវត្តមាន​សិស្ស​ម្នាក់​តាម​លេខ​ខែ (រួម​ព្រឹក+រសៀល) — ត្រឡប់ {absent, permission, total}
function countStudentAbsenceByMonthIndex(studentId, monIdx) {
  let absent = 0, permission = 0;
  if (monIdx === null || monIdx === undefined) return { absent, permission, total: 0 };
  const mm = String(monIdx + 1).padStart(2, '0');
  Object.keys(appData.attendance).forEach(d => {
    if (d.slice(5, 7) === mm) {
      const day = appData.attendance[d] || {};
      ATT_SESSIONS.forEach(sess => {
        const stt = (day[sess.key] || {})[studentId];
        if (stt === 'absent') absent++;
        else if (stt === 'permission') permission++;
      });
    }
  });
  return { absent, permission, total: absent + permission };
}

// Helpers: មុខវិជ្ជា​ដែល​មាន​ប្រឡង​ឆមាស (ករណី​មុខវិជ្ជា​ចាស់​គ្មាន field → default true)
function isSubjectInSemester(sub) {
  return sub.inSemester !== false;
}
function getSemesterSubjects() {
  return appData.subjects.filter(isSubjectInSemester);
}

// Helper: មេគុណសរុប "គោលដៅ" សម្រាប់ field ណាមួយ (ឧ. m1, sem1) = មេគុណខ្ពស់បំផុតដែលសិស្សណាម្នាក់ក្នុងថ្នាក់សម្រេចបាន
// (មិនមែនផលបូកមេគុណមុខវិជ្ជាទាំងអស់ក្នុងការកំណត់ទេ — សិស្សគ្រប់រូបចែកនិងមេគុណដូចគ្នា ដើម្បីយុត្តិធម៌)
// មេគុណសរុប = ផលបូកមេគុណនៃមុខវិជ្ជាទាំងឡាយ​ដែល​មាន​សិស្ស​យ៉ាង​ហោច​ណាស់​ម្នាក់​បាន​ប្រឡង (union)។
// ឧ. សិស្ស A ប្រឡង គណិត+ខ្មែរ, សិស្ស B ប្រឡង ភូមិ+ប្រវត្តិ → មេគុណសរុប = គណិត+ខ្មែរ+ភូមិ+ប្រវត្តិ
function getExaminedCoef(subjects, scoreField) {
  let coefSum = 0;
  subjects.forEach(sub => {
    const anyTook = appData.students.some(s => {
      const val = getExamData(s.id, sub.name)[scoreField];
      return val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val));
    });
    if (anyTook) coefSum += sub.coefficient;
  });
  return coefSum;
}

// Helper: គណនាមធ្យមភាគ​ពី field តែ​មួយ (ឧ. m1, sem1) — ពិន្ទុសរុប ÷ មេគុណសរុប
function computeFieldAverage(studentId, scoreField) {
  // សម្រាប់​ឆមាស (sem1/sem2) — ​ប្រើ​តែ​មុខវិជ្ជា​ដែល​មាន​ប្រឡង​ឆមាស
  const isSem = scoreField === 'sem1' || scoreField === 'sem2';
  const subjects = isSem ? getSemesterSubjects() : appData.subjects;
  const totalCoef = getExaminedCoef(subjects, scoreField);
  let total = 0, hasAny = false;
  subjects.forEach(sub => {
    const data = getExamData(studentId, sub.name);
    const val = data[scoreField];
    if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
      total += parseFloat(val);
      hasAny = true;
    }
  });
  return hasAny && totalCoef > 0 ? total / totalCoef : null;
}

// បំពេញ rankMap ដោយចំណាត់ថ្នាក់បែបប្រកួត — ពិន្ទុស្មើគ្នាទទួលលេខដូចគ្នា
// sortedArr ត្រូវបានតម្រៀបរួច (ខ្ពស់ -> ទាប); getId/getVal ទាញ id និងតម្លៃ
function fillCompetitionRanks(sortedArr, getId, getVal) {
  const rankMap = {};
  let rank = 0, prevVal = null, count = 0;
  sortedArr.forEach(x => {
    count++;
    const v = getVal(x);
    if (prevVal === null || v < prevVal) { rank = count; prevVal = v; }
    rankMap[getId(x)] = rank;
  });
  return rankMap;
}

function printRankingDoc(opts) {
  if (appData.subjects.length === 0) { showToast('⚠️ មិនទាន់មានមុខវិជ្ជា', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }

  const s = appData.settings;

  // ប្រភពពិន្ទុ៖
  //  - opts.avgFn → មុខងារ​គណនា​មធ្យមភាគ​ផ្ទាល់ខ្លួន (ឧ. មធ្យមភាគ​ប្រចាំ​ឆមាស)
  //  - opts.field → អាន​ពិន្ទុ​ពី field តែ​មួយ (ឧ. ឆមាស sem1/sem2)
  //  - បើ​គ្មាន → យក​ខែ​ពី​ប្រអប់​ជ្រើស
  let periodLabel, avgFn;
  if (opts && typeof opts.avgFn === 'function') {
    avgFn = opts.avgFn;
    periodLabel = opts.label || '';
  } else if (opts && opts.field) {
    const scoreField = opts.field;
    periodLabel = opts.label || '';
    avgFn = (st) => computeFieldAverage(st.id, scoreField);
  } else {
    const monthField = document.getElementById('month-num').value;
    periodLabel = getPrintPeriodLabel(monthField);
    avgFn = (st) => computeFieldAverage(st.id, monthField);
  }

  // គណនាមធ្យមភាគសិស្សគ្រប់រូប
  const rows = appData.students.map(st => {
    const avg = avgFn(st);
    return { student: st, avg, hasAny: avg !== null };
  });

  // តម្រៀបតាមមធ្យមភាគ (ខ្ពស់ -> ទាប), សិស្សគ្មានពិន្ទុដាក់ក្រោយ
  const withScore = rows.filter(r => r.avg !== null).sort((a, b) => b.avg - a.avg);
  const noScore = rows.filter(r => r.avg === null);

  // ផ្ដល់ចំណាត់ថ្នាក់ (rank) — ពិន្ទុស្មើគ្នាទទួលលេខដូចគ្នា
  let rank = 0, prevAvg = null, count = 0;
  withScore.forEach(r => {
    count++;
    if (prevAvg === null || r.avg < prevAvg) { rank = count; prevAvg = r.avg; }
    r.rank = rank;
  });
  noScore.forEach(r => { r.rank = null; });

  const ordered = [...withScore, ...noScore];
  ordered.forEach((r, i) => { r.lr = i + 1; });

  // ស្ថិតិ
  const totalStudents = appData.students.length;
  const totalFemale = appData.students.filter(x => x.gender === 'ស្រី').length;
  const totalMale = appData.students.filter(x => x.gender === 'ប្រុស').length;

  // បំបែកជា ២ ជួរ (ឆ្វេង | ស្ដាំ) ដោយ​ស្មើគ្នា
  const half = Math.ceil(ordered.length / 2);
  const leftCol = ordered.slice(0, half);
  const rightCol = ordered.slice(half);

  // កំណត់ "ដង់ស៊ីតេ" (density) — បង្រួមអក្សរ​ស្វ័យ​ប្រវត្តិ​ពេល​សិស្ស​ច្រើន ដើម្បី​ឲ្យ​សម ១ ទំព័រ A4
  // half = ចំនួន​ជួរ​ក្នុង​តារាង (សិស្ស​ឆ្វេង+ស្ដាំ ក្នុង ១ ជួរ)
  // ប្រើ​ទំហំ​អក្សរ​ថេរ (Khmer OS Siemreap ទំហំ ១២) ជានិច្ច — លែង​បង្រួម​ស្វ័យប្រវត្តិ​ទៀត​ទេ។
  // បើ​សិស្ស​ច្រើន តារាង​នឹង​ហូរ​ទៅ​ទំព័រ​ទី​២ ដោយ​ស្វ័យប្រវត្តិ (ទទួល​យក​បាន)។
  let densityClass = 'd-normal';

  // បង្កើតជួរតារាង (មួយ <tr> = សិស្ស​ឆ្វេង + សិស្ស​ស្ដាំ)
  function cellGroup(r) {
    if (!r) return `<td></td><td></td><td></td><td></td><td></td>`;
    const avgTxt = r.avg !== null ? toKhmerNum(r.avg.toFixed(2)) : '—';
    const rankTxt = r.rank !== null ? toKhmerNum(r.rank) : 'គ្មានចំណាត់ថ្នាក់';
    return `
      <td class="c-lr">${toKhmerNum(r.lr)}</td>
      <td class="c-name">${escapeHtml(r.student.nameKh || '')}</td>
      <td class="c-gender">${escapeHtml(r.student.gender || '')}</td>
      <td class="c-avg">${avgTxt}</td>
      <td class="c-rank">${rankTxt}</td>`;
  }

  let bodyRows = '';
  for (let i = 0; i < half; i++) {
    bodyRows += `<tr>${cellGroup(leftCol[i])}<td class="spacer"></td>${cellGroup(rightCol[i])}</tr>`;
  }

  // ក្បាលឯកសារ
  const today = new Date();
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;

  const headerLeft = `
    ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
    ${s.schoolName ? `<div class="school-name">${escapeHtml(s.schoolName)}</div>` : ''}
  `;

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>ចំណាត់ថ្នាក់ ${periodLabel} - ថ្នាក់ទី ${escapeHtml(s.className)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    color: #000;
    font-size: 11px;
    line-height: 1.4;
    padding: 14mm 12mm;
    background: #fff;
  }
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px; }
  .doc-head-left { text-align: left; font-size: 11px; line-height: 1.5; }
  .doc-head-left .school-name { font-weight: 700; margin-top: 2px; }
  .doc-head-right { text-align: center; font-size: 11px; line-height: 1.6; }
  .doc-head-right .kingdom { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 13px; }
  .doc-head-right .motto { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 11px; }
  .doc-head-right .deco { font-size: 14px; letter-spacing: 2px; }
  .doc-title {
    text-align: center;
    font-family: 'Moul', 'Noto Serif Khmer', serif;
    font-size: 16px;
    margin: 10px 0 2px;
  }
  .doc-subtitle { text-align: center; font-size: 12px; margin-bottom: 10px; font-weight: 600; }
  table.rank-table { width: 100%; border-collapse: collapse; table-layout: auto; }
  table.rank-table th, table.rank-table td {
    border: 1px solid #000;
    padding: 2px 4px;
    text-align: center;
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    font-size: 12px;
  }
  table.rank-table th { font-weight: 700; background: #f0f0f0; }
  table.rank-table td.c-name { text-align: left; padding-left: 6px; white-space: normal; word-break: break-word; }
  table.rank-table td.spacer, table.rank-table th.spacer {
    border: none; width: 8px; background: #fff; padding: 0;
  }
  .c-lr { width: 26px; }
  .c-gender { width: 34px; }
  .c-avg { width: 52px; }
  .c-rank { width: auto; white-space: nowrap; }
  table.rank-table td.c-rank { color: #cc0000; font-weight: 700; white-space: nowrap; }
  .stats { margin-top: 12px; font-size: 11px; line-height: 1.8; }
  .stats .stat-line { display: block; }
  .stats .label { font-weight: 600; }
  .signatures {
    display: flex; justify-content: space-between; align-items: flex-start;
    margin-top: 26px; font-size: 11px; text-align: center;
  }
  .sig-block { width: 45%; display: flex; flex-direction: column; }
  .sig-place-date { font-style: italic; margin-bottom: 4px; font-size: 10px; min-height: 14px; }
  .sig-head { min-height: 36px; }
  .sig-title { font-weight: 600; margin-bottom: 2px; }
  .sig-space { height: 50px; }
  .sig-name { font-weight: 700; }

  /* ===== ដង់ស៊ីតេ (density) — បង្រួមស្វ័យប្រវត្តិពេលសិស្សច្រើន ដើម្បីសម ១ ទំព័រ ===== */
  /* d-normal = លំនាំដើម (≤52 នាក់) — ប្រើ size ដើម */
  .d-compact table.rank-table th,
  .d-compact table.rank-table td { font-size: 9.5px; padding: 1px 3px; }
  .d-compact .signatures { margin-top: 16px; }
  .d-compact .sig-space { height: 40px; }

  .d-small table.rank-table th,
  .d-small table.rank-table td { font-size: 8.5px; padding: 0.5px 2px; }
  .d-small .doc-title { font-size: 14px; margin: 6px 0 2px; }
  .d-small .stats { margin-top: 8px; line-height: 1.5; }
  .d-small .signatures { margin-top: 12px; }
  .d-small .sig-space { height: 36px; }

  .d-tiny table.rank-table th,
  .d-tiny table.rank-table td { font-size: 7.5px; padding: 0.5px 2px; line-height: 1.15; }
  .d-tiny .doc-title { font-size: 13px; margin: 4px 0 2px; }
  .d-tiny .doc-subtitle { font-size: 10px; margin-bottom: 6px; }
  .d-tiny .stats { margin-top: 6px; line-height: 1.4; font-size: 10px; }
  .d-tiny .signatures { margin-top: 10px; }
  .d-tiny .sig-space { height: 32px; }

  @media print {
    /* margin គ្រប់គ្រងដោយ @page តែមួយ - body padding = 0 ដើម្បីកុំឲ្យស្ទួន */
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 10mm; }
    table.rank-table { page-break-inside: auto; }
    table.rank-table tr { page-break-inside: avoid; page-break-after: auto; }
    table.rank-table thead { display: table-header-group; }
    .signatures { page-break-inside: avoid; }
    .doc-head, .doc-title, .doc-subtitle { page-break-after: avoid; }
  }
  @media screen {
    body { max-width: 210mm; margin: 16px auto; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar {
      position: fixed; top: 0; left: 0; right: 0;
      background: #2d3e2d; color: #fff; padding: 10px;
      text-align: center; z-index: 100;
    }
    .print-bar button {
      background: #d4a574; color: #2d3e2d; border: none;
      padding: 8px 20px; border-radius: 6px; font-size: 14px;
      font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px;
    }
    body { margin-top: 60px; }
  }
  @media print { .print-bar { display: none; } }
</style>
</head>
<body class="${densityClass}">
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>

  <div class="doc-head">
    <div class="doc-head-left">${headerLeft}</div>
    <div class="doc-head-right">
      <div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div class="deco">${'\u2042'}</div>
    </div>
  </div>

  <div class="doc-title">ចំណាត់ថ្នាក់${periodLabel}</div>
  <div class="doc-subtitle">ថ្នាក់ទី ${escapeHtml(s.className)} &nbsp;·&nbsp; ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear)}</div>

  <table class="rank-table">
    <thead>
      <tr>
        <th class="c-lr">ល.រ</th>
        <th>គោត្តនាម និងនាម</th>
        <th class="c-gender">ភេទ</th>
        <th class="c-avg">មធ្យមភាគ</th>
        <th class="c-rank">ចំ.ថ្នាក់</th>
        <th class="spacer"></th>
        <th class="c-lr">ល.រ</th>
        <th>គោត្តនាម និងនាម</th>
        <th class="c-gender">ភេទ</th>
        <th class="c-avg">មធ្យមភាគ</th>
        <th class="c-rank">ចំ.ថ្នាក់</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>

  <div class="stats">
    <span class="stat-line"><span class="label">➢ សិស្សសរុប ៖</span> ${toKhmerNum2(totalStudents)} នាក់ &nbsp; ស្រី ${toKhmerNum2(totalFemale)} នាក់ &nbsp; ប្រុស ${toKhmerNum2(totalMale)} នាក់</span>
  </div>

  <div class="signatures">
    <div class="sig-block">
      <div class="sig-place-date">&nbsp;</div>
      <div class="sig-head">
        <div class="sig-title">បានឃើញ និងឯកភាព</div>
        <div class="sig-title">នាយកសាលា</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.principalName || '')}</div>
    </div>
    <div class="sig-block">
      <div class="sig-place-date"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${dateStr}</div>
      <div class="sig-head">
        <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  openPrintWindow(html, 1100, 850);
}



/* ========================================================
   ព្រីន "បញ្ជីពិន្ទុប្រចាំខែ" (ទម្រង់ផ្លូវការ — ពិន្ទុគ្រប់មុខវិជ្ជា)
   ផ្ដេក A4 · ក្បាលមុខវិជ្ជាបញ្ឈរ · ក្បាលលឿង · ចំណាត់ថ្នាក់ពណ៌ក្រហម
   ======================================================== */
function printMonthlyScoreList() {
  if (appData.subjects.length === 0) { showToast('⚠️ មិនទាន់មានមុខវិជ្ជា', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }

  const s = appData.settings;
  const monthSel = document.getElementById('month-num');
  const monthField = monthSel ? monthSel.value : 'm1';
  const monthLabel = getPrintPeriodLabel(monthField) || '';
  const subjects = appData.subjects;
  const totalCoef = getExaminedCoef(subjects, monthField);

  // ── គណនាពិន្ទុ (ដូច renderMonthlyExamTable) ──
  const rows = appData.students.map((st, idx) => {
    let total = 0, hasAny = false;
    const scores = subjects.map(sub => {
      const v = getExamData(st.id, sub.name)[monthField];
      if (v !== '' && v !== null && v !== undefined && !isNaN(parseFloat(v))) {
        total += parseFloat(v);
        hasAny = true;
        return parseFloat(v);
      }
      return null;
    });
    const avg = (hasAny && totalCoef > 0) ? total / totalCoef : null;
    return { student: st, index: idx, scores, total: hasAny ? total : null, avg };
  });

  // ── ចំណាត់ថ្នាក់ (ពិន្ទុស្មើ = លេខដូចគ្នា) ──
  const ranked = rows.filter(x => x.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = {};
  let _rk = 0, _prev = null, _cnt = 0;
  ranked.forEach(x => {
    _cnt++;
    if (_prev === null || x.avg < _prev) { _rk = _cnt; _prev = x.avg; }
    rankMap[x.student.id] = _rk;
  });

  // ── ស្ថិតិ ──
  const totalStudents = appData.students.length;
  const totalMale = appData.students.filter(x => x.gender === 'ប្រុស').length;
  const totalFemale = appData.students.filter(x => x.gender === 'ស្រី').length;

  // លេខអារ៉ាប់ ដក .00 ដែលមិនចាំបាច់ (ឧ. 283 មិនមែន 283.00)
  const numTrim = v => {
    if (v === null || v === '' || v === undefined) return '';
    const n = parseFloat(v);
    if (isNaN(n)) return '';
    return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2)));
  };

  // ── ដង់ស៊ីតេ (font scaling) តាមចំនួនសិស្ស ដើម្បីសម A4 ផ្ដេក ──
  let densityClass = 'd-normal';
  if (totalStudents > 55) densityClass = 'd-tiny';
  else if (totalStudents > 45) densityClass = 'd-small';
  else if (totalStudents > 32) densityClass = 'd-compact';

  // ── ជួរក្បាលមុខវិជ្ជា (បញ្ឈរ) ──
  const subjHead = subjects.map(sub =>
    `<th class="vh"><span class="v">${escapeHtml(sub.name)}</span></th>`
  ).join('');

  // ── ជួរទិន្នន័យ ──
  const bodyRows = rows.map(x => {
    const cells = x.scores.map(v => `<td class="sc">${numTrim(v)}</td>`).join('');
    const rk = rankMap[x.student.id];
    return `<tr>
      <td class="c-lr">${x.index + 1}</td>
      <td class="c-name">${escapeHtml(x.student.nameKh || '')}</td>
      <td class="c-gender">${escapeHtml(x.student.gender || '')}</td>
      ${cells}
      <td class="c-total">${x.total !== null ? numTrim(x.total) : ''}</td>
      <td class="c-avg">${x.avg !== null ? x.avg.toFixed(2) : ''}</td>
      <td class="c-rank">${rk ? rk : ''}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>បញ្ជីពិន្ទុប្រចាំខែ - ថ្នាក់ទី ${escapeHtml(s.className || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    color: #000; background: #fff;
    font-size: 12px; line-height: 1.35;
    padding: 8mm 8mm;
  }
  .doc-title {
    text-align: center;
    font-family: 'Khmer OS Muol Light', 'Moul', 'Noto Serif Khmer', serif;
    font-size: 19px; color: #0d1b8c;
    margin-bottom: 4px; letter-spacing: 0.5px;
  }
  .doc-info {
    display: flex; justify-content: space-between; align-items: flex-end;
    margin-bottom: 6px; font-size: 13px;
  }
  .doc-info .left  { font-weight: 700; }
  .doc-info .mid   { color: #0d1b8c; font-weight: 700; text-align: center; flex: 1; }
  .doc-info .mid .yr { margin-left: 22px; }
  .doc-info .mid .mo { margin-left: 22px; }
  .doc-info .right { font-weight: 600; white-space: nowrap; }
  .doc-info .right .g { margin-left: 14px; }

  table.sc-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.sc-table th, table.sc-table td {
    border: 1px solid #000;
    text-align: center; vertical-align: middle;
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    padding: 2px 3px;
  }
  table.sc-table thead th { background: #ffe14d; font-weight: 700; }
  /* ក្បាលមុខវិជ្ជា — អក្សរបញ្ឈរ (អានពីក្រោមឡើងលើ) */
  th.vh { vertical-align: bottom; padding: 6px 0; width: 22px; }
  th.vh .v {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    white-space: nowrap; display: inline-block; line-height: 1.1;
  }
  table.sc-table td.c-name { text-align: left; padding-left: 6px; white-space: normal; word-break: break-word; }
  td.c-rank { color: #cc0000; font-weight: 800; }
  td.c-total, td.c-avg { font-weight: 700; }
  td.sc { width: 22px; }
  .c-lr { width: 26px; }
  .c-gender { width: 38px; }
  .c-total { width: 46px; }
  .c-avg { width: 50px; }
  .c-rank { width: 44px; }

  /* ===== density ===== */
  .d-normal table.sc-table th, .d-normal table.sc-table td { font-size: 12px; }
  .d-compact table.sc-table th, .d-compact table.sc-table td { font-size: 10.5px; padding: 1.5px 2px; }
  .d-small table.sc-table th, .d-small table.sc-table td { font-size: 9.5px; padding: 1px 2px; }
  .d-tiny table.sc-table th, .d-tiny table.sc-table td { font-size: 8.5px; padding: 0.5px 1.5px; line-height: 1.15; }
  .d-tiny th.vh, .d-small th.vh, .d-compact th.vh { padding: 4px 0; }

  .signatures {
    display: flex; justify-content: space-between; align-items: flex-start;
    margin-top: 22px; font-size: 12px; text-align: center;
  }
  .sig-block { width: 42%; display: flex; flex-direction: column; }
  .sig-place-date { font-style: italic; margin-bottom: 4px; font-size: 11px; min-height: 14px; }
  .sig-head { min-height: 34px; }
  .sig-title { font-weight: 600; margin-bottom: 2px; }
  .sig-space { height: 46px; }
  .sig-name { font-weight: 700; }

  @media print {
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 8mm; }
    table.sc-table { page-break-inside: auto; }
    table.sc-table tr { page-break-inside: avoid; }
    table.sc-table thead { display: table-header-group; }
    .signatures { page-break-inside: avoid; }
    .doc-title, .doc-info { page-break-after: avoid; }
  }
  @media screen {
    body { width: 210mm; max-width: 100%; margin: 16px auto; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar { position: fixed; top: 0; left: 0; right: 0; background: #2d3e2d; color: #fff; padding: 10px; text-align: center; z-index: 100; }
    .print-bar button { background: #d4a574; color: #2d3e2d; border: none; padding: 8px 20px; border-radius: 6px; font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px; }
    body { margin-top: 60px; }
  }
  @media print { .print-bar { display: none; } }
</style>
</head>
<body class="${densityClass}">
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>

  <div class="doc-title">បញ្ជីពិន្ទុប្រចាំខែ</div>
  <div class="doc-info">
    <div class="left">${escapeHtml(s.schoolName || '')}</div>
    <div class="mid">ថ្នាក់ទី ${escapeHtml(s.className || '')}${monthLabel ? `<span class="mo">${escapeHtml(monthLabel)}</span>` : ''}<span class="yr">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</span></div>
    <div class="right">សរុប ${totalStudents}នាក់<span class="g">ប្រុស ${totalMale}នាក់</span><span class="g">ស្រី ${totalFemale}នាក់</span></div>
  </div>

  <table class="sc-table">
    <thead>
      <tr>
        <th class="c-lr">ល.រ</th>
        <th>គោត្តនាមនិងនាម</th>
        <th class="c-gender">ភេទ</th>
        ${subjHead}
        <th class="c-total"><span class="v" style="writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block;">ពិន្ទុសរុប</span></th>
        <th class="c-avg"><span class="v" style="writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block;">មធ្យមភាគ</span></th>
        <th class="c-rank"><span class="v" style="writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block;">ចំណាត់ថ្នាក់</span></th>
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>

  <div class="signatures">
    <div class="sig-block">
      <div class="sig-place-date">&nbsp;</div>
      <div class="sig-head">
        <div class="sig-title">បានឃើញ និងឯកភាព</div>
        <div class="sig-title">នាយកសាលា</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.principalName || '')}</div>
    </div>
    <div class="sig-block">
      <div class="sig-place-date">${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${(() => { const t = new Date(); const km = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ']; return `ថ្ងៃទី${toKhmerNum2(t.getDate())} ខែ${km[t.getMonth()]} ឆ្នាំ${toKhmerNum(t.getFullYear())}`; })()}</div>
      <div class="sig-head">
        <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  openPrintWindow(html, 1200, 800);
}

/* ========================================================
   ព្រីន "បញ្ជីពិន្ទុប្រចាំឆមាស" (ទម្រង់ផ្លូវការ)
   ល.រ · ឈ្មោះ · ភេទ · មុខវិជ្ជា(ពិន្ទុប្រឡងឆមាស) · ពិន្ទុសរុប
   · មធ្យមភាគប្រឡងឆមាស · មធ្យមភាគ៣ខែ · មធ្យមភាគប្រចាំឆមាស · ចំណាត់ថ្នាក់
   ======================================================== */
function printSemesterScoreList(semNum) {
  const subjects = getSemesterSubjects();
  if (subjects.length === 0) { showToast('⚠️ មិនទាន់មានមុខវិជ្ជាសម្រាប់ឆមាស', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }

  const s = appData.settings;
  const semField = semNum === 1 ? 'sem1' : 'sem2';
  const months = semNum === 1 ? ['m1', 'm2', 'm3'] : ['m4', 'm5', 'm6'];
  const semKh = toKhmerNum(semNum);

  const parseScore = v => (v !== '' && v !== null && v !== undefined && !isNaN(parseFloat(v))) ? parseFloat(v) : null;

  // ── ចំណាត់ថ្នាក់​តាម​មុខវិជ្ជា​នីមួយៗ (តម្រៀប​តាម​ពិន្ទុ​ប្រឡង​ឆមាស​នៃ​មុខវិជ្ជា​នោះ) ──
  const subjRankMaps = subjects.map(sub => {
    const arr = appData.students
      .map(st => ({ id: st.id, v: parseScore(getExamData(st.id, sub.name)[semField]) }))
      .filter(o => o.v !== null)
      .sort((a, b) => b.v - a.v);
    return fillCompetitionRanks(arr, o => o.id, o => o.v);
  });

  // ── គណនាសម្រាប់សិស្សគ្រប់រូប ──
  const rows = appData.students.map((st, idx) => {
    let total = 0, hasAny = false;
    const scores = subjects.map(sub => {
      const v = parseScore(getExamData(st.id, sub.name)[semField]);
      if (v !== null) { total += v; hasAny = true; }
      return v;
    });
    return {
      student: st, index: idx, scores,
      total: hasAny ? total : null,
      semExamAvg: getSemesterExamAverage(st.id, semField),
      avg3: get3MonthsAverage(st.id, months),
      finalAvg: getSemesterFinalAverage(st.id, semNum)
    };
  });

  // ── ចំណាត់ថ្នាក់​ប្រចាំ​ឆមាស (តាមមធ្យមភាគប្រចាំឆមាស) ──
  const ranked = rows.filter(x => x.finalAvg !== null).sort((a, b) => b.finalAvg - a.finalAvg);
  const rankMap = fillCompetitionRanks(ranked, x => x.student.id, x => x.finalAvg);

  const totalStudents = appData.students.length;
  const totalMale = appData.students.filter(x => x.gender === 'ប្រុស').length;
  const totalFemale = appData.students.filter(x => x.gender === 'ស្រី').length;

  const numTrim = v => {
    if (v === null || v === '' || v === undefined) return '';
    const n = parseFloat(v);
    if (isNaN(n)) return '';
    return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2)));
  };
  const f2 = v => (v === null || v === undefined) ? '' : v.toFixed(2);

  // ឆមាស​មាន ២ ជួរ​ក្នុង​មួយ​មុខវិជ្ជា ⇒ តារាង​ធំ​ជាង ⇒ បង្រួម​មុន​ដើម្បី​សម​ក្រដាស​បញ្ឈរ
  let densityClass = 'd-normal';
  if (totalStudents > 40) densityClass = 'd-tiny';
  else if (totalStudents > 30) densityClass = 'd-small';
  else if (totalStudents > 20) densityClass = 'd-compact';

  // ── ក្បាលតារាង ២ ជួរ ──
  const VS = 'writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block;';
  const subjHead1 = subjects.map(sub => `<th colspan="2" class="vh"><span class="v">${escapeHtml(sub.name)}</span></th>`).join('');
  const subjHead2 = subjects.map(() => `<th class="sub-pt">ពិន្ទុ</th><th class="sub-ch">ចំ</th>`).join('');

  const bodyRows = rows.map(x => {
    const cells = x.scores.map((v, i) => {
      const rk = (v !== null) ? subjRankMaps[i][x.student.id] : null;
      return `<td class="sc">${numTrim(v)}</td><td class="rk">${rk ? rk : ''}</td>`;
    }).join('');
    const finRk = rankMap[x.student.id];
    return `<tr>
      <td class="c-lr">${x.index + 1}</td>
      <td class="c-name">${escapeHtml(x.student.nameKh || '')}</td>
      <td class="c-gender">${escapeHtml(x.student.gender || '')}</td>
      ${cells}
      <td class="c-sum">${x.total !== null ? numTrim(x.total) : ''}</td>
      <td class="c-se">${f2(x.semExamAvg)}</td>
      <td class="c-3m">${f2(x.avg3)}</td>
      <td class="c-fin">${f2(x.finalAvg)}</td>
      <td class="c-rank">${finRk ? finRk : ''}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>បញ្ជីពិន្ទុប្រចាំឆមាសទី ${semKh} - ថ្នាក់ទី ${escapeHtml(s.className || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    color: #000; background: #fff;
    font-size: 12px; line-height: 1.35;
    padding: 8mm 8mm;
  }
  .doc-title {
    text-align: center;
    font-family: 'Khmer OS Muol Light', 'Moul', 'Noto Serif Khmer', serif;
    font-size: 19px; color: #0d1b8c;
    margin-bottom: 4px; letter-spacing: 0.5px;
  }
  .doc-info {
    display: flex; justify-content: space-between; align-items: flex-end;
    margin-bottom: 6px; font-size: 13px;
  }
  .doc-info .left  { font-weight: 700; }
  .doc-info .mid   { color: #0d1b8c; font-weight: 700; text-align: center; flex: 1; }
  .doc-info .mid .yr { margin-left: 22px; }
  .doc-info .right { font-weight: 600; white-space: nowrap; }
  .doc-info .right .g { margin-left: 14px; }

  table.sc-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.sc-table th, table.sc-table td {
    border: 1px solid #000;
    text-align: center; vertical-align: middle;
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    padding: 2px 2px;
  }
  table.sc-table thead th { background: #ffe14d; font-weight: 700; }
  th.vh { vertical-align: bottom; padding: 6px 0; }
  th.vh .v {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    white-space: nowrap; display: inline-block; line-height: 1.1;
  }
  th.sub-pt, th.sub-ch { font-size: 9px; font-weight: 700; padding: 1px 1px; white-space: nowrap; }
  th.sub-ch { color: #cc0000; }
  table.sc-table td.c-name { text-align: left; padding-left: 6px; white-space: normal; word-break: break-word; }
  td.c-rank { color: #cc0000; font-weight: 800; }
  td.rk { color: #cc0000; font-weight: 700; width: 16px; }
  td.sc { width: 18px; }
  td.c-sum, td.c-se, td.c-3m, td.c-fin { font-weight: 700; }
  td.c-fin { background: #fff7d6; }
  .c-lr { width: 26px; }
  .c-gender { width: 34px; }
  .c-sum, .c-se, .c-3m, .c-fin { width: 30px; }
  .c-rank { width: 28px; }

  .d-normal table.sc-table th, .d-normal table.sc-table td { font-size: 11px; }
  .d-compact table.sc-table th, .d-compact table.sc-table td { font-size: 10px; padding: 1.5px 1.5px; }
  .d-compact th.sub-pt, .d-compact th.sub-ch { font-size: 8px; }
  .d-small table.sc-table th, .d-small table.sc-table td { font-size: 9px; padding: 1px 1.5px; }
  .d-small th.sub-pt, .d-small th.sub-ch { font-size: 7px; }
  .d-tiny table.sc-table th, .d-tiny table.sc-table td { font-size: 8px; padding: 0.5px 1px; line-height: 1.15; }
  .d-tiny th.sub-pt, .d-tiny th.sub-ch { font-size: 6.5px; }
  .d-tiny th.vh, .d-small th.vh, .d-compact th.vh { padding: 4px 0; }

  .signatures {
    display: flex; justify-content: space-between; align-items: flex-start;
    margin-top: 22px; font-size: 12px; text-align: center;
  }
  .sig-block { width: 42%; display: flex; flex-direction: column; }
  .sig-place-date { font-style: italic; margin-bottom: 4px; font-size: 11px; min-height: 14px; }
  .sig-head { min-height: 34px; }
  .sig-title { font-weight: 600; margin-bottom: 2px; }
  .sig-space { height: 46px; }
  .sig-name { font-weight: 700; }

  @media print {
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 8mm; }
    table.sc-table { page-break-inside: auto; }
    table.sc-table tr { page-break-inside: avoid; }
    table.sc-table thead { display: table-header-group; }
    .signatures { page-break-inside: avoid; }
    .doc-title, .doc-info { page-break-after: avoid; }
  }
  @media screen {
    body { width: 210mm; max-width: 100%; margin: 16px auto; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar { position: fixed; top: 0; left: 0; right: 0; background: #2d3e2d; color: #fff; padding: 10px; text-align: center; z-index: 100; }
    .print-bar button { background: #d4a574; color: #2d3e2d; border: none; padding: 8px 20px; border-radius: 6px; font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px; }
    body { margin-top: 60px; }
  }
  @media print { .print-bar { display: none; } }
</style>
</head>
<body class="${densityClass}">
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>

  <div class="doc-title">បញ្ជីពិន្ទុប្រចាំឆមាសទី ${semKh}</div>
  <div class="doc-info">
    <div class="left">${escapeHtml(s.schoolName || '')}</div>
    <div class="mid">ថ្នាក់ទី ${escapeHtml(s.className || '')}<span class="yr">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</span></div>
    <div class="right">សរុប ${totalStudents}នាក់<span class="g">ប្រុស ${totalMale}នាក់</span><span class="g">ស្រី ${totalFemale}នាក់</span></div>
  </div>

  <table class="sc-table">
    <thead>
      <tr>
        <th rowspan="2" class="c-lr">ល.រ</th>
        <th rowspan="2">គោត្តនាម-នាម</th>
        <th rowspan="2" class="c-gender">ភេទ</th>
        ${subjHead1}
        <th rowspan="2" class="c-sum"><span class="v" style="${VS}">ពិន្ទុសរុប</span></th>
        <th rowspan="2" class="c-se"><span class="v" style="${VS}">មធ្យមភាគប្រឡងឆមាស</span></th>
        <th rowspan="2" class="c-3m"><span class="v" style="${VS}">មធ្យមភាគ ៣ខែ</span></th>
        <th rowspan="2" class="c-fin"><span class="v" style="${VS}">មធ្យមភាគប្រចាំឆមាស</span></th>
        <th rowspan="2" class="c-rank"><span class="v" style="${VS}">ចំណាត់ថ្នាក់</span></th>
      </tr>
      <tr>
        ${subjHead2}
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>

  <div class="signatures">
    <div class="sig-block">
      <div class="sig-place-date">&nbsp;</div>
      <div class="sig-head">
        <div class="sig-title">បានឃើញ និងឯកភាព</div>
        <div class="sig-title">នាយកសាលា</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.principalName || '')}</div>
    </div>
    <div class="sig-block">
      <div class="sig-place-date">${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${(() => { const t = new Date(); const km = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ']; return `ថ្ងៃទី${toKhmerNum2(t.getDate())} ខែ${km[t.getMonth()]} ឆ្នាំ${toKhmerNum(t.getFullYear())}`; })()}</div>
      <div class="sig-head">
        <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  openPrintWindow(html, 900, 1100);
}

/* ========================================================
   ព្រីន "បញ្ជីពិន្ទុដំណាច់ឆ្នាំ" (ទម្រង់ផ្លូវការ — ឆមាសទី១ + ឆមាសទី២ + ប្រចាំឆ្នាំ)
   ======================================================== */
function printYearlyScoreList() {
  const subjects = getSemesterSubjects();
  if (subjects.length === 0) { showToast('⚠️ មិនទាន់មានមុខវិជ្ជាសម្រាប់ឆមាស', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }

  const s = appData.settings;
  const parseScore = v => (v !== '' && v !== null && v !== undefined && !isNaN(parseFloat(v))) ? parseFloat(v) : null;
  const numTrim = v => { if (v === null || v === '' || v === undefined) return ''; const n = parseFloat(v); if (isNaN(n)) return ''; return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2))); };
  const f2 = v => (v === null || v === undefined) ? '' : v.toFixed(2);

  const totalStudents = appData.students.length;
  const totalMale = appData.students.filter(x => x.gender === 'ប្រុស').length;
  const totalFemale = appData.students.filter(x => x.gender === 'ស្រី').length;

  const VS = 'writing-mode:vertical-rl;transform:rotate(180deg);display:inline-block;';

  // ---- (តារាង​ឆមាស​ត្រូវ​បាន​ដក​ចេញ — ទុក​តែ​លទ្ធផល​ប្រចាំ​ឆ្នាំ) ----

  // ---- លទ្ធផល​ប្រចាំ​ឆ្នាំ ----
  const annual = appData.students.map((st, idx) => {
    const fa1 = getSemesterFinalAverage(st.id, 1);
    const fa2 = getSemesterFinalAverage(st.id, 2);
    const yearAvg = (fa1 !== null && fa2 !== null) ? (fa1 + fa2) / 2 : null;
    return { student: st, index: idx, fa1, fa2, yearAvg };
  });
  const r1 = fillCompetitionRanks(annual.filter(a => a.fa1 !== null).sort((a, b) => b.fa1 - a.fa1), a => a.student.id, a => a.fa1);
  const r2 = fillCompetitionRanks(annual.filter(a => a.fa2 !== null).sort((a, b) => b.fa2 - a.fa2), a => a.student.id, a => a.fa2);
  const ry = fillCompetitionRanks(annual.filter(a => a.yearAvg !== null).sort((a, b) => b.yearAvg - a.yearAvg), a => a.student.id, a => a.yearAvg);

  const annualRows = annual.map(a => `<tr>
    <td class="c-lr">${a.index + 1}</td>
    <td class="c-name">${escapeHtml(a.student.nameKh || '')}</td>
    <td class="c-gender">${escapeHtml(a.student.gender || '')}</td>
    <td class="c-fin">${f2(a.fa1)}</td>
    <td class="c-rank">${r1[a.student.id] || ''}</td>
    <td class="c-fin">${f2(a.fa2)}</td>
    <td class="c-rank">${r2[a.student.id] || ''}</td>
    <td class="c-fin" style="background:#ffe199;">${f2(a.yearAvg)}</td>
    <td class="c-rank">${ry[a.student.id] || ''}</td>
  </tr>`).join('');

  const annualHtml = `
    <div class="section">
      <div class="sec-title">លទ្ធផលប្រចាំឆ្នាំ</div>
      <table class="sc-table annual">
        <thead>
          <tr>
            <th style="width: 5%;">ល.រ</th>
            <th style="width: 23%;">គោត្តនាម-នាម</th>
            <th style="width: 6%;">ភេទ</th>
            <th style="width: 16%;">មធ្យមភាគប្រចាំ<br>ឆមាសទី ១</th>
            <th style="width: 6%; color: #cc0000;">ចំណាត់<br>ថ្នាក់</th>
            <th style="width: 16%;">មធ្យមភាគប្រចាំ<br>ឆមាសទី ២</th>
            <th style="width: 6%; color: #cc0000;">ចំណាត់<br>ថ្នាក់</th>
            <th style="width: 16%;">មធ្យមភាគ<br>ប្រចាំឆ្នាំ</th>
            <th style="width: 6%; color: #cc0000;">ចំណាត់<br>ថ្នាក់</th>
          </tr>
        </thead>
        <tbody>${annualRows}</tbody>
      </table>
    </div>`;

  let densityClass = 'd-normal';
  if (totalStudents > 40) densityClass = 'd-tiny';
  else if (totalStudents > 30) densityClass = 'd-small';
  else if (totalStudents > 20) densityClass = 'd-compact';

  const dateStr = (() => { const t = new Date(); const km = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ']; return `ថ្ងៃទី${toKhmerNum2(t.getDate())} ខែ${km[t.getMonth()]} ឆ្នាំ${toKhmerNum(t.getFullYear())}`; })();

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>បញ្ជីពិន្ទុដំណាច់ឆ្នាំ - ថ្នាក់ទី ${escapeHtml(s.className || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    color: #000; background: #fff;
    font-size: 12px; line-height: 1.35;
    padding: 8mm 8mm;
  }
  .doc-title {
    text-align: center;
    font-family: 'Khmer OS Muol Light', 'Moul', 'Noto Serif Khmer', serif;
    font-size: 19px; color: #0d1b8c;
    margin-bottom: 4px; letter-spacing: 0.5px;
  }
  .doc-info {
    display: flex; justify-content: space-between; align-items: flex-end;
    margin-bottom: 6px; font-size: 13px;
  }
  .doc-info .left  { font-weight: 700; }
  .doc-info .mid   { color: #0d1b8c; font-weight: 700; text-align: center; flex: 1; }
  .doc-info .mid .yr { margin-left: 22px; }
  .doc-info .right { font-weight: 600; white-space: nowrap; }
  .doc-info .right .g { margin-left: 14px; }

  table.sc-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.sc-table th, table.sc-table td {
    border: 1px solid #000;
    text-align: center; vertical-align: middle;
    font-family: 'Khmer OS Siemreap', 'Noto Sans Khmer', sans-serif;
    padding: 2px 2px;
  }
  table.sc-table thead th { background: #ffe14d; font-weight: 700; }
  th.vh { vertical-align: bottom; padding: 6px 0; }
  th.vh .v {
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    white-space: nowrap; display: inline-block; line-height: 1.1;
  }
  th.sub-pt, th.sub-ch { font-size: 9px; font-weight: 700; padding: 1px 1px; white-space: nowrap; }
  th.sub-ch { color: #cc0000; }
  table.sc-table td.c-name { text-align: left; padding-left: 6px; white-space: normal; word-break: break-word; }
  td.c-rank { color: #cc0000; font-weight: 800; }
  td.rk { color: #cc0000; font-weight: 700; width: 16px; }
  td.sc { width: 18px; }
  td.c-sum, td.c-se, td.c-3m, td.c-fin { font-weight: 700; }
  td.c-fin { background: #fff7d6; }
  .c-lr { width: 26px; }
  .c-gender { width: 34px; }
  .c-sum, .c-se, .c-3m, .c-fin { width: 30px; }
  .c-rank { width: 28px; }

  .d-normal table.sc-table th, .d-normal table.sc-table td { font-size: 11px; }
  .d-compact table.sc-table th, .d-compact table.sc-table td { font-size: 10px; padding: 1.5px 1.5px; }
  .d-compact th.sub-pt, .d-compact th.sub-ch { font-size: 8px; }
  .d-small table.sc-table th, .d-small table.sc-table td { font-size: 9px; padding: 1px 1.5px; }
  .d-small th.sub-pt, .d-small th.sub-ch { font-size: 7px; }
  .d-tiny table.sc-table th, .d-tiny table.sc-table td { font-size: 8px; padding: 0.5px 1px; line-height: 1.15; }
  .d-tiny th.sub-pt, .d-tiny th.sub-ch { font-size: 6.5px; }
  .d-tiny th.vh, .d-small th.vh, .d-compact th.vh { padding: 4px 0; }

  .signatures {
    display: flex; justify-content: space-between; align-items: flex-start;
    margin-top: 22px; font-size: 12px; text-align: center;
  }
  .sig-block { width: 42%; display: flex; flex-direction: column; }
  .sig-place-date { font-style: italic; margin-bottom: 4px; font-size: 11px; min-height: 14px; }
  .sig-head { min-height: 34px; }
  .sig-title { font-weight: 600; margin-bottom: 2px; }
  .sig-space { height: 46px; }
  .sig-name { font-weight: 700; }

  @media print {
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 8mm; }
    table.sc-table { page-break-inside: auto; }
    table.sc-table tr { page-break-inside: avoid; }
    table.sc-table thead { display: table-header-group; }
    .signatures { page-break-inside: avoid; }
    .doc-title, .doc-info { page-break-after: avoid; }
  }
  @media screen {
    body { width: 210mm; max-width: 100%; margin: 16px auto; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar { position: fixed; top: 0; left: 0; right: 0; background: #2d3e2d; color: #fff; padding: 10px; text-align: center; z-index: 100; }
    .print-bar button { background: #d4a574; color: #2d3e2d; border: none; padding: 8px 20px; border-radius: 6px; font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px; }
    body { margin-top: 60px; }
  }
  @media print { .print-bar { display: none; } }

  .sec-title {
    text-align:center; font-family:'Khmer OS Muol Light','Moul','Noto Serif Khmer',serif;
    font-size:15px; color:#0d1b8c; margin:10px 0 4px;
  }
  .section + .section { page-break-before: always; }
  table.sc-table.annual thead th { background:#ffe14d; font-weight:700; }
  table.sc-table.annual th { padding:4px 4px; }
</style>
</head>
<body class="${densityClass}">
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>

  <div class="doc-title">បញ្ជីពិន្ទុដំណាច់ឆ្នាំ</div>
  <div class="doc-info">
    <div class="left">${escapeHtml(s.schoolName || '')}</div>
    <div class="mid">ថ្នាក់ទី ${escapeHtml(s.className || '')}<span class="yr">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</span></div>
    <div class="right">សរុប ${totalStudents}នាក់<span class="g">ប្រុស ${totalMale}នាក់</span><span class="g">ស្រី ${totalFemale}នាក់</span></div>
  </div>

  ${annualHtml}

  <div class="signatures">
    <div class="sig-block">
      <div class="sig-place-date">&nbsp;</div>
      <div class="sig-head">
        <div class="sig-title">បានឃើញ និងឯកភាព</div>
        <div class="sig-title">នាយកសាលា</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.principalName || '')}</div>
    </div>
    <div class="sig-block">
      <div class="sig-place-date">${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${dateStr}</div>
      <div class="sig-head">
        <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  openPrintWindow(html, 900, 1100);
}

/* ========================================================
   ព្រីន "បញ្ជីរាយនាមសិស្ស" (ទម្រង់ផ្លូវការ ក្រសួងអប់រំ)
   ======================================================== */
function buildStudentListDocHtml() {
  if (appData.students.length === 0) return '';

  const s = appData.settings;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];

  // ធ្វើទ្រង់ទ្រាយ​ថ្ងៃខែ​កំណើត ៖ "YYYY-MM-DD" -> "DD ខែ_ខ្មែរ YYYY"
  function fmtDob(v) {
    if (!v) return '';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const y = m[1], mo = parseInt(m[2], 10), d = m[3];
      return `${d} ${khMonths[mo - 1] || ''} ${y}`;
    }
    return escapeHtml(String(v));
  }

  const list = sortStudentsByName(appData.students);
  const total = list.length;
  const female = appData.students.filter(x => x.gender === 'ស្រី').length;

  // ដង់ស៊ីតេ (density) — បង្រួមអក្សរ​ស្វ័យ​ប្រវត្តិ ឲ្យ​សម ១ ទំព័រ A4
  let densityClass = 'd-normal';
  if (total > 52) densityClass = 'd-tiny';
  else if (total > 42) densityClass = 'd-small';
  else if (total > 30) densityClass = 'd-compact';

  const bodyRows = list.map((st, i) => `
    <tr>
      <td class="c-lr">${toKhmerNum(i + 1)}</td>
      <td class="c-id">${escapeHtml(st.studentId || '')}</td>
      <td class="c-name">${escapeHtml(st.nameKh || '')}</td>
      <td class="c-gender">${escapeHtml(st.gender || '')}</td>
      <td class="c-dob">${fmtDob(st.dob)}</td>
      <td class="c-from">${escapeHtml(st.fromSchool || '')}</td>
      <td class="c-enter">${escapeHtml(s.className || '')}</td>
      <td class="c-father">${escapeHtml((st.parents && st.parents.fatherName) || '')}</td>
      <td class="c-mother">${escapeHtml((st.parents && st.parents.motherName) || '')}</td>
      <td class="c-note"></td>
    </tr>`).join('');

  const today = new Date();
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;

  const headerLeft = `
    ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
    ${s.schoolName ? `<div class="school-name">${escapeHtml(s.schoolName)}</div>` : ''}
  `;

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>បញ្ជីរាយនាមសិស្ស - ថ្នាក់ទី ${escapeHtml(s.className)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Noto Sans Khmer', sans-serif;
    color: #000; font-size: 11px; line-height: 1.4;
    padding: 14mm 12mm; background: #fff;
  }
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px; }
  .doc-head-left { text-align: left; font-size: 12px; line-height: 1.55; }
  .doc-head-left .school-name { font-weight: 700; margin-top: 2px; }
  .doc-head-right { text-align: center; font-size: 12px; line-height: 1.6; }
  .doc-head-right .kingdom { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 14px; }
  .doc-head-right .motto { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 12px; }
  .doc-head-right .deco { font-size: 15px; letter-spacing: 2px; }
  .doc-title {
    text-align: center; font-family: 'Moul', 'Noto Serif Khmer', serif;
    font-size: 18px; margin: 10px 0 2px;
  }
  .doc-subtitle { text-align: center; font-size: 13px; margin-bottom: 10px; font-weight: 600; }
  table.list-table { width: 100%; border-collapse: collapse; }
  table.list-table th, table.list-table td {
    border: 1px solid #000; padding: 3px 4px; text-align: center; font-size: 12px;
    word-break: break-word;
  }
  table.list-table th { font-weight: 700; background: #f0f0f0; }
  table.list-table td.c-name,
  table.list-table td.c-father,
  table.list-table td.c-mother { text-align: left; padding-left: 6px; }
  .c-lr, .c-id, .c-gender, .c-dob, .c-enter { width: 1%; white-space: nowrap; }

  .foot { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 10px; }
  .foot-left { font-size: 12px; line-height: 1.7; padding-top: 6px; }
  .foot-right { width: 46%; text-align: center; font-size: 12px; }
  .foot-right .place-date { font-style: italic; margin-bottom: 4px; }
  .foot-right .kh-lunar-line { font-size: 10px; white-space: nowrap; }
  .foot-right .sig-title { font-weight: 600; margin-bottom: 2px; }
  .foot-right .sig-space { height: 56px; }
  .foot-right .sig-name { font-weight: 700; }

  /* ===== density auto-scale ===== */
  .d-compact table.list-table th,
  .d-compact table.list-table td { font-size: 10px; padding: 2px 3px; }
  .d-compact .doc-title { font-size: 16px; }
  .d-compact .foot-right .sig-space { height: 46px; }

  .d-small table.list-table th,
  .d-small table.list-table td { font-size: 9px; padding: 1.5px 2px; }
  .d-small .doc-title { font-size: 15px; margin: 6px 0 2px; }
  .d-small .doc-subtitle { font-size: 12px; margin-bottom: 6px; }
  .d-small .foot, .d-small .foot-left, .d-small .foot-right { font-size: 11px; }
  .d-small .foot-right .sig-space { height: 40px; }

  .d-tiny table.list-table th,
  .d-tiny table.list-table td { font-size: 8px; padding: 1px 2px; line-height: 1.15; }
  .d-tiny .doc-title { font-size: 14px; margin: 4px 0 2px; }
  .d-tiny .doc-subtitle { font-size: 11px; margin-bottom: 5px; }
  .d-tiny .foot, .d-tiny .foot-left, .d-tiny .foot-right { font-size: 10px; }
  .d-tiny .foot-right .sig-space { height: 34px; }

  @media print {
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 10mm; }
    table.list-table { page-break-inside: auto; }
    table.list-table tr { page-break-inside: avoid; page-break-after: auto; }
    table.list-table thead { display: table-header-group; }
    .foot { page-break-inside: avoid; }
    .doc-head, .doc-title, .doc-subtitle { page-break-after: avoid; }
  }
  @media screen {
    body { max-width: 210mm; margin: 16px auto; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar { position: fixed; top: 0; left: 0; right: 0; background: #2d3e2d; color: #fff; padding: 10px; text-align: center; z-index: 100; }
    .print-bar button { 
      background: #d4a574; color: #2d3e2d; border: none; padding: 8px 20px; border-radius: 6px; 
      font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px;
      display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);
      transition: all 0.2s ease;
    }
    .print-bar button:hover { background: #e8bd93; transform: translateY(-1px); box-shadow: 0 4px 8px rgba(0,0,0,0.3); }
    body { margin-top: 60px; }
  }
  @media print { .print-bar { display: none; } }
</style>
</head>
<body class="${densityClass}">
  <div class="print-bar">
    <button onclick="window.print()">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
      ព្រីន / រក្សាជា PDF
    </button>
  </div>

  <div class="doc-head">
    <div class="doc-head-left">${headerLeft}</div>
    <div class="doc-head-right">
      <div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div class="deco">${'\u2042'}</div>
    </div>
  </div>

  <div class="doc-title">បញ្ជីរាយនាមសិស្ស</div>
  <div class="doc-subtitle">ថ្នាក់ទី ${escapeHtml(s.className)} &nbsp;·&nbsp; ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear)}</div>

  <table class="list-table">
    <thead>
      <tr>
        <th class="c-lr">ល.រ</th>
        <th class="c-id">អត្តលេខ</th>
        <th class="c-name">គោត្តនាម និងនាម</th>
        <th class="c-gender">ភេទ</th>
        <th class="c-dob">ថ្ងៃខែឆ្នាំកំណើត</th>
        <th class="c-from">មកពី</th>
        <th class="c-enter">ចូលទី</th>
        <th class="c-father">ឪពុកឈ្មោះ</th>
        <th class="c-mother">ម្តាយឈ្មោះ</th>
        <th class="c-note">ផ្សេងៗ</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>

  <div class="foot">
    <div class="foot-left">
      បញ្ជីត្រឹមចំនួនសិស្សសរុប ${toKhmerNum2(total)} នាក់ &nbsp; ស្រីមានចំនួន ${toKhmerNum2(female)} នាក់
    </div>
    <div class="foot-right">
      <div class="place-date"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${dateStr}</div>
      <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  return html;
}

function printStudentListDoc() {
  const html = buildStudentListDocHtml();
  if (!html) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }
  openPrintWindow(html, 1100, 850);
}



/* ========================================================
   ព្រីន "បញ្ជីរាយនាមសិស្ស" — ទម្រង់គ្មានពុកម្តាយ
   (ជំនួសជួរ ឪពុក/ម្តាយ ដោយក្រុម "ទីកន្លែងកំណើត" ៖ ភូមិ/ឃុំ/ស្រុក/ខេត្ត — ទុកទទេសម្រាប់សរសេរដៃ)
   ======================================================== */
function buildStudentListNoParentsDocHtml() {
  if (appData.students.length === 0) return '';

  const s = appData.settings;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];

  function fmtDob(v) {
    if (!v) return '';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) { return `${m[3]} ${khMonths[parseInt(m[2],10)-1] || ''} ${m[1]}`; }
    return escapeHtml(String(v));
  }

  const list = sortStudentsByName(appData.students);
  const total = list.length;
  const female = appData.students.filter(x => x.gender === 'ស្រី').length;

  let densityClass = 'd-normal';
  if (total > 52) densityClass = 'd-tiny';
  else if (total > 42) densityClass = 'd-small';
  else if (total > 30) densityClass = 'd-compact';

  // បំបែកអាសយដ្ឋាន (ឧ. "ភូមិស្វាយ, ឃុំសំឡី, ស្រុកកំពង់រោទិ៍, ខេត្តស្វាយរៀង")
  // ដោយកាត់យកតែឈ្មោះ (ស្វាយ / សំឡី / កំពង់រោទិ៍ / ស្វាយរៀង) ដាក់ក្នុងជួរនីមួយៗ
  const parseBirthplace = (addr) => {
    const out = { vil: '', com: '', dis: '', prov: '' };
    if (!addr) return out;
    const str = String(addr).replace(/\u200b/g, '').trim();   // លុប zero-width space
    const markers = [
      { key: 'vil',  re: /ភូមិ\s*/ },
      { key: 'com',  re: /(?:ឃុំ|សង្កាត់)\s*/ },
      { key: 'dis',  re: /(?:ស្រុក|ខណ្ឌ|ក្រុង)\s*/ },
      { key: 'prov', re: /(?:ខេត្ត|រាជធានី)\s*/ }
    ];
    const found = [];
    markers.forEach(m => {
      const mm = m.re.exec(str);
      if (mm) found.push({ key: m.key, start: mm.index, contentStart: mm.index + mm[0].length });
    });
    if (found.length) {
      found.sort((a, b) => a.contentStart - b.contentStart);
      for (let i = 0; i < found.length; i++) {
        const end = (i + 1 < found.length) ? found[i + 1].start : str.length;
        out[found[i].key] = str.slice(found[i].contentStart, end).replace(/[,，、]/g, ' ').trim();
      }
      return out;
    }
    // គ្មាន prefix (ឧ. "ស្វាយ, សំឡី, កំពង់រោទិ៍, ស្វាយរៀង")
    //   → ទាញចូលផ្ទាល់តាមលំដាប់ ភូមិ→ឃុំ→ស្រុក→ខេត្ត (មិនកាត់អ្វីទេ)
    let parts = str.split(/[,，、]/).map(p => p.trim()).filter(Boolean);
    if (parts.length < 2) parts = str.split(/\s+/).map(p => p.trim()).filter(Boolean); // បំបែកដោយដកឃ្លា បើគ្មានក្បៀស
    ['vil', 'com', 'dis', 'prov'].forEach((k, idx) => { if (parts[idx]) out[k] = parts[idx]; });
    return out;
  };

  const bodyRows = list.map((st, i) => {
    const bp = parseBirthplace(st.address);
    return `
    <tr>
      <td class="c-lr">${toKhmerNum(i + 1)}</td>
      <td class="c-id">${escapeHtml(st.studentId || '')}</td>
      <td class="c-name">${escapeHtml(st.nameKh || '')}</td>
      <td class="c-gender">${escapeHtml(st.gender || '')}</td>
      <td class="c-dob">${fmtDob(st.dob)}</td>
      <td class="c-from">${escapeHtml(st.fromSchool || '')}</td>
      <td class="c-enter">${escapeHtml(s.className || '')}</td>
      <td class="c-vil">${escapeHtml(bp.vil)}</td>
      <td class="c-com">${escapeHtml(bp.com)}</td>
      <td class="c-dis">${escapeHtml(bp.dis)}</td>
      <td class="c-prov">${escapeHtml(bp.prov)}</td>
      <td class="c-note"></td>
    </tr>`;
  }).join('');

  const today = new Date();
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;

  const headerLeft = `
    ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
    ${s.schoolName ? `<div class="school-name">${escapeHtml(s.schoolName)}</div>` : ''}
  `;

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>បញ្ជីរាយនាមសិស្ស (ទីកន្លែងកំណើត) - ថ្នាក់ទី ${escapeHtml(s.className)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Noto Sans Khmer', sans-serif;
    color: #000; font-size: 11px; line-height: 1.4;
    padding: 14mm 12mm; background: #fff;
  }
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px; }
  .doc-head-left { text-align: left; font-size: 12px; line-height: 1.55; }
  .doc-head-left .school-name { font-weight: 700; margin-top: 2px; }
  .doc-head-right { text-align: center; font-size: 12px; line-height: 1.6; }
  .doc-head-right .kingdom { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 14px; }
  .doc-head-right .motto { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 12px; }
  .doc-head-right .deco { font-size: 15px; letter-spacing: 2px; }
  .doc-title {
    text-align: center; font-family: 'Moul', 'Noto Serif Khmer', serif;
    font-size: 18px; margin: 10px 0 2px;
  }
  .doc-subtitle { text-align: center; font-size: 13px; margin-bottom: 10px; font-weight: 600; }
  table.list-table { width: 100%; border-collapse: collapse; }
  table.list-table th, table.list-table td {
    border: 1px solid #000; padding: 3px 4px; text-align: center; font-size: 12px;
    word-break: break-word;
  }
  table.list-table th { font-weight: 700; background: #f0f0f0; }
  table.list-table td.c-name { text-align: left; padding-left: 6px; }
  .c-lr, .c-id, .c-gender, .c-dob, .c-enter { width: 1%; white-space: nowrap; }

  .foot { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 10px; }
  .foot-left { font-size: 12px; line-height: 1.7; padding-top: 6px; }
  .foot-right { width: 46%; text-align: center; font-size: 12px; }
  .foot-right .place-date { font-style: italic; margin-bottom: 4px; }
  .foot-right .kh-lunar-line { font-size: 10px; white-space: nowrap; }
  .foot-right .sig-title { font-weight: 600; margin-bottom: 2px; }
  .foot-right .sig-space { height: 56px; }
  .foot-right .sig-name { font-weight: 700; }

  /* ===== density auto-scale ===== */
  .d-compact table.list-table th,
  .d-compact table.list-table td { font-size: 10px; padding: 2px 3px; }
  .d-compact .doc-title { font-size: 16px; }
  .d-compact .foot-right .sig-space { height: 46px; }

  .d-small table.list-table th,
  .d-small table.list-table td { font-size: 9px; padding: 1.5px 2px; }
  .d-small .doc-title { font-size: 15px; margin: 6px 0 2px; }
  .d-small .doc-subtitle { font-size: 12px; margin-bottom: 6px; }
  .d-small .foot, .d-small .foot-left, .d-small .foot-right { font-size: 11px; }
  .d-small .foot-right .sig-space { height: 40px; }

  .d-tiny table.list-table th,
  .d-tiny table.list-table td { font-size: 8px; padding: 1px 2px; line-height: 1.15; }
  .d-tiny .doc-title { font-size: 14px; margin: 4px 0 2px; }
  .d-tiny .doc-subtitle { font-size: 11px; margin-bottom: 5px; }
  .d-tiny .foot, .d-tiny .foot-left, .d-tiny .foot-right { font-size: 10px; }
  .d-tiny .foot-right .sig-space { height: 34px; }

  @media print {
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 10mm; }
    table.list-table { page-break-inside: auto; }
    table.list-table tr { page-break-inside: avoid; page-break-after: auto; }
    table.list-table thead { display: table-header-group; }
    .foot { page-break-inside: avoid; }
    .doc-head, .doc-title, .doc-subtitle { page-break-after: avoid; }
  }
  @media screen {
    body { max-width: 210mm; margin: 16px auto; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar { position: fixed; top: 0; left: 0; right: 0; background: #2d3e2d; color: #fff; padding: 10px; text-align: center; z-index: 100; }
    .print-bar button { 
      background: #d4a574; color: #2d3e2d; border: none; padding: 8px 20px; border-radius: 6px; 
      font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px;
      display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);
      transition: all 0.2s ease;
    }
    .print-bar button:hover { background: #e8bd93; transform: translateY(-1px); box-shadow: 0 4px 8px rgba(0,0,0,0.3); }
    body { margin-top: 60px; }
  }
  @media print { .print-bar { display: none; } }
</style>
</head>
<body class="${densityClass}">
  <div class="print-bar">
    <button onclick="window.print()">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
      ព្រីន / រក្សាជា PDF
    </button>
  </div>

  <div class="doc-head">
    <div class="doc-head-left">${headerLeft}</div>
    <div class="doc-head-right">
      <div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div class="deco">${'\u2042'}</div>
    </div>
  </div>

  <div class="doc-title">បញ្ជីរាយនាមសិស្ស</div>
  <div class="doc-subtitle">ថ្នាក់ទី ${escapeHtml(s.className)} &nbsp;·&nbsp; ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear)}</div>

  <table class="list-table">
    <thead>
      <tr>
        <th class="c-lr" rowspan="2">ល.រ</th>
        <th class="c-id" rowspan="2">អត្តលេខ</th>
        <th class="c-name" rowspan="2">គោត្តនាម និងនាម</th>
        <th class="c-gender" rowspan="2">ភេទ</th>
        <th class="c-dob" rowspan="2">ថ្ងៃខែឆ្នាំកំណើត</th>
        <th class="c-from" rowspan="2">មកពី</th>
        <th class="c-enter" rowspan="2">ចូលទី</th>
        <th colspan="4">ទីកន្លែងកំណើត</th>
        <th class="c-note" rowspan="2">ផ្សេងៗ</th>
      </tr>
      <tr>
        <th class="c-vil">ភូមិ</th>
        <th class="c-com">ឃុំ</th>
        <th class="c-dis">ស្រុក</th>
        <th class="c-prov">ខេត្ត</th>
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>

  <div class="foot">
    <div class="foot-left">
      បញ្ជីត្រឹមចំនួនសិស្សសរុប ${toKhmerNum2(total)} នាក់ &nbsp; ស្រីមានចំនួន ${toKhmerNum2(female)} នាក់
    </div>
    <div class="foot-right">
      <div class="place-date"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${dateStr}</div>
      <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  return html;
}

function printStudentListNoParentsDoc() {
  const html = buildStudentListNoParentsDocHtml();
  if (!html) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }
  openPrintWindow(html, 1100, 850);
}

// ===== ព្រីន "តារាងកិត្តិយស" (សិស្សពូកែ លេខ ១–៥ ) =====
function printHonorRoll(opts) {
  if (appData.subjects.length === 0) { showToast('⚠️ មិនទាន់មានមុខវិជ្ជា', true); return; }
  if (appData.students.length === 0) { showToast('⚠️ មិនទាន់មានសិស្ស', true); return; }

  const s = appData.settings;

  // ប្រភពពិន្ទុ៖
  //  - opts.avgFn → មុខងារ​គណនា​មធ្យមភាគ​ផ្ទាល់ខ្លួន (ឧ. មធ្យមភាគ​ប្រចាំ​ឆមាស)
  //  - opts.field → អាន​ពិន្ទុ​ពី field តែ​មួយ (ឧ. ឆមាស sem1/sem2)
  //  - បើ​គ្មាន → យក​ខែ​ពី​ប្រអប់​ជ្រើស
  let periodLabel, avgFn;
  if (opts && typeof opts.avgFn === 'function') {
    avgFn = opts.avgFn;
    periodLabel = opts.label || '';
  } else if (opts && opts.field) {
    const scoreField = opts.field;
    periodLabel = opts.label || '';
    avgFn = (st) => computeFieldAverage(st.id, scoreField);
  } else {
    const monthField = document.getElementById('month-num').value;
    periodLabel = getPrintPeriodLabel(monthField);
    avgFn = (st) => computeFieldAverage(st.id, monthField);
  }

  // គណនាមធ្យមភាគសិស្សគ្រប់រូប (ដូច printRankingDoc)
  const rows = appData.students.map(st => {
    const avg = avgFn(st);
    return { student: st, avg, hasAny: avg !== null };
  });

  // តម្រៀបពី​ខ្ពស់ → ទាប, យក​សិស្ស​ដែល​មាន​ពិន្ទុ
  const withScore = rows.filter(r => r.avg !== null).sort((a, b) => b.avg - a.avg);

  if (withScore.length === 0) { showToast('⚠️ មិនទាន់មានពិន្ទុសម្រាប់ការប្រឡងនេះ', true); return; }

  // ផ្ដល់ចំណាត់ថ្នាក់ (ពិន្ទុស្មើ → លេខដូចគ្នា)
  let rank = 0, prevAvg = null, count = 0;
  withScore.forEach(r => {
    count++;
    if (prevAvg === null || r.avg < prevAvg) { rank = count; prevAvg = r.avg; }
    r.rank = rank;
  });

  // យកសិស្ស ៥ នាក់ដំបូង (ឬតិចជាង បើ​សិស្ស​មាន​ពិន្ទុ​តិច)
  const top = withScore.slice(0, 5);

  // ក្បាលឯកសារ
  const today = new Date();
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;

  const headerLeft = `
    ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
    ${s.schoolName ? `<div class="school-name">${escapeHtml(s.schoolName)}</div>` : ''}
  `;

  // ប្រអប់សិស្ស ១ នាក់ (រង្វង់​លេខ + ប្រអប់​ឈ្មោះ)
  function medalCard(r, isFirst) {
    const cls = isFirst ? 'hr-card hr-card-first' : 'hr-card';
    return `
      <div class="${cls}">
        <div class="hr-badge">${toKhmerNum(r.rank)}</div>
        <div class="hr-box">
          <div class="hr-name">${escapeHtml(r.student.nameKh || '')}</div>
        </div>
      </div>`;
  }

  // រៀបចំ​ការ​បង្ហាញ៖ លេខ​១​នៅ​កណ្ដាល​លើ → បន្ទាប់​មក​ជា​គូ (២,៣) (៤,៥)
  const first = top[0];
  const restPairs = [];
  for (let i = 1; i < top.length; i += 2) {
    restPairs.push(top.slice(i, i + 2));
  }

  const podiumHtml = `
    ${first ? `<div class="hr-row hr-row-top">${medalCard(first, true)}</div>` : ''}
    ${restPairs.map(pair => `
      <div class="hr-row">
        ${pair.map(r => medalCard(r, false)).join('')}
      </div>`).join('')}
  `;

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>តារាងកិត្តិយស ${periodLabel} - ថ្នាក់ទី ${escapeHtml(s.className)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Noto Sans Khmer', sans-serif;
    color: #000;
    font-size: 12px;
    line-height: 1.4;
    padding: 14mm 12mm;
    background: #fff;
  }
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px; }
  .doc-head-left { text-align: left; font-size: 12px; line-height: 1.5; }
  .doc-head-left .school-name { font-weight: 700; margin-top: 2px; }
  .doc-head-right { text-align: center; font-size: 12px; line-height: 1.6; }
  .doc-head-right .kingdom { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 14px; }
  .doc-head-right .motto { font-family: 'Moul', 'Noto Serif Khmer', serif; font-size: 12px; }
  .doc-head-right .deco { font-size: 14px; letter-spacing: 2px; }
  .doc-title {
    text-align: center;
    font-family: 'Moul', 'Noto Serif Khmer', serif;
    font-size: 26px;
    color: #d81b8c;
    margin: 14px 0 2px;
  }
  .doc-subtitle1 {
    text-align: center;
    font-family: 'Moul', 'Noto Serif Khmer', serif;
    font-size: 16px;
    color: #d81b8c;
    margin-bottom: 2px;
  }
  .doc-subtitle2 { text-align: center; font-size: 13px; margin-bottom: 18px; font-weight: 600; }

  /* ===== ប្រអប់​សិស្ស​ពូកែ ===== */
  .hr-row { display: flex; justify-content: center; gap: 70px; margin-bottom: 26px; }
  .hr-row-top { margin-bottom: 30px; }
  .hr-card { display: flex; flex-direction: column; align-items: center; width: 240px; }
  .hr-card-first { width: 240px; }
  .hr-badge {
    width: 46px; height: 46px; border-radius: 50%;
    border: 2.5px solid #1a9e3e;
    display: flex; align-items: center; justify-content: center;
    font-family: 'Moul', 'Noto Serif Khmer', serif;
    font-size: 18px; color: #d81b8c; background: #fff;
    position: relative; z-index: 2; margin-bottom: -23px;
  }
  .hr-card-first .hr-badge { width: 54px; height: 54px; font-size: 22px; margin-bottom: -27px; }
  .hr-box {
    width: 100%;
    min-height: 92px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2.5px solid #d81b8c;
    border-radius: 6px;
    padding: 26px 10px 14px;
    text-align: center;
    background: #fff;
    box-shadow: 3px 3px 0 rgba(0,0,0,0.12);
  }
  .hr-card-first .hr-box { padding: 26px 10px 14px; }
  .hr-name {
    font-family: 'Khmer OS Muol Light', 'Khmer OS Muol', 'Moul', 'Noto Serif Khmer', serif;
    font-weight: 700;
    font-size: 16px;
    line-height: 1.4;
    color: #c0157d;
  }
  .hr-card-first .hr-name { font-size: 16px; }

  /* ===== ហត្ថលេខា ===== */
  .signatures {
    display: flex; justify-content: space-between; align-items: flex-start;
    margin-top: 30px; font-size: 12px; text-align: center;
  }
  .sig-block { width: 45%; display: flex; flex-direction: column; }
  .sig-place-date { font-style: italic; margin-bottom: 4px; font-size: 11px; min-height: 16px; }
  .sig-head { min-height: 38px; }
  .sig-title { font-weight: 600; margin-bottom: 2px; }
  .sig-space { height: 54px; }
  .sig-name { font-weight: 700; }

  @media print {
    body { padding: 0; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: A4 portrait; margin: 12mm; }
    .signatures { page-break-inside: avoid; }
    .print-bar { display: none; }
  }
  @media screen {
    body { max-width: 210mm; margin: 60px auto 16px; box-shadow: 0 2px 16px rgba(0,0,0,0.15); }
    .print-bar {
      position: fixed; top: 0; left: 0; right: 0;
      background: #2d3e2d; color: #fff; padding: 10px;
      text-align: center; z-index: 100;
    }
    .print-bar button {
      background: #d4a574; color: #2d3e2d; border: none;
      padding: 8px 20px; border-radius: 6px; font-size: 14px;
      font-weight: 700; cursor: pointer; font-family: inherit; margin: 0 4px;
    }
  }
</style>
</head>
<body>
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>

  <div class="doc-head">
    <div class="doc-head-left">${headerLeft}</div>
    <div class="doc-head-right">
      <div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div class="deco">${'\u2042'}</div>
    </div>
  </div>

  <div class="doc-title">តារាងកិត្តិយស</div>
  <div class="doc-subtitle1">ប្រចាំ${periodLabel}</div>
  <div class="doc-subtitle2">ថ្នាក់ទី ${escapeHtml(s.className)} &nbsp;·&nbsp; ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear)}</div>

  ${podiumHtml}

  <div class="signatures">
    <div class="sig-block">
      <div class="sig-place-date">&nbsp;</div>
      <div class="sig-head">
        <div class="sig-title">បានឃើញ និងឯកភាព</div>
        <div class="sig-title">នាយកសាលា</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.principalName || '')}</div>
    </div>
    <div class="sig-block">
      <div class="sig-place-date"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${dateStr}</div>
      <div class="sig-head">
        <div class="sig-title">គ្រូទទួលបន្ទុកថ្នាក់</div>
      </div>
      <div class="sig-space"></div>
      <div class="sig-name">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>

</body>
</html>`;

  openPrintWindow(html, 1100, 850);
}


// រក្សាពិន្ទុ + ធ្វើបច្ចុប្បន្នភាពតែជួរនៃសិស្សនោះ (មិន re-render ទាំងស្រុង​ - រក្សា focus)
function onGradeChange(input) {
  const studentId = input.dataset.student;
  const subject = input.dataset.subject;
  const field = input.dataset.field;

  const subjectObj = appData.subjects.find(s => s.name === subject);
  const maxScore = subjectObj ? (subjectObj.maxScore || 100) : 100;

  if (input.value !== '') {
    const num = parseFloat(input.value);
    if (isNaN(num) || num > maxScore || num < 0) {
      if (num > maxScore) {
        showToast(`⚠️ ពិន្ទុលើសពីពិន្ទុអតិបរមា (/${maxScore})`, true);
      } else if (num < 0) {
        showToast('⚠️ ពិន្ទុមិនអាចតិចជាង ០', true);
      } else {
        showToast('⚠️ សូមបញ្ចូលពិន្ទុជាលេខ', true);
      }
      const prev = getExamData(studentId, subject)[field];
      input.value = (prev !== undefined && prev !== null) ? prev : '';
    }
  }

  setExamData(studentId, subject, field, input.value);
  // ធ្វើបច្ចុប្បន្នភាពជួរទាំងអស់ (ពិន្ទុសរុប/មេគុណសរុប/មធ្យមភាគ/ចំណាត់ថ្នាក់) ព្រោះ "មេគុណសរុប"
  // គោលដៅ គឺជាមេគុណខ្ពស់បំផុតដែលសិស្សណាម្នាក់សម្រេចបាន — ការផ្លាស់ប្ដូរ ១ ក្រឡា អាចប៉ះពាល់សិស្សគ្រប់រូប
  refreshMonthlyTableStats(field);
}

// គណនាឡើងវិញនូវ ពិន្ទុសរុប/មេគុណសរុប/មធ្យមភាគ/ចំណាត់ថ្នាក់ សម្រាប់ជួរទាំងអស់ក្នុងតារាង
// មេគុណសរុប "គោលដៅ" = មេគុណខ្ពស់បំផុតដែលសិស្សណាម្នាក់ក្នុងថ្នាក់សម្រេចបាន (មិនមែនផលបូកមេគុណមុខវិជ្ជាទាំងអស់ក្នុងការកំណត់ទេ)
function refreshMonthlyTableStats(monthField) {
  const stats = appData.students.map(s => {
    let total = 0, coefSum = 0, hasAny = false;
    appData.subjects.forEach(sub => {
      const val = getExamData(s.id, sub.name)[monthField];
      if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
        total += parseFloat(val);
        coefSum += sub.coefficient;
        hasAny = true;
      }
    });
    return { id: s.id, total, coefSum, hasAny };
  });
  const totalCoef = getExaminedCoef(appData.subjects, monthField);

  stats.forEach(x => {
    x.avg = x.hasAny && totalCoef > 0 ? x.total / totalCoef : null;
    const row = document.querySelector(`input[data-student="${x.id}"][data-field="${monthField}"]`)?.closest('tr');
    if (!row) return;
    const cells = row.querySelectorAll('td');
    // ៤ cells ចុងក្រោយ៖ ពិន្ទុសរុប, មេគុណសរុប, មធ្យមភាគ, ចំណាត់ថ្នាក់
    cells[cells.length - 4].textContent = x.hasAny ? x.total.toFixed(2) : '';
    const coefCell = cells[cells.length - 3];
    if (x.hasAny) {
      if (x.coefSum < totalCoef) {
        coefCell.style.color = 'var(--danger)';
        coefCell.innerHTML = `${x.coefSum}<br><small style="font-weight:400;">(/${totalCoef})</small>`;
      } else {
        coefCell.style.color = '';
        coefCell.innerHTML = `${x.coefSum}`;
      }
    } else {
      coefCell.style.color = '';
      coefCell.innerHTML = '';
    }
    cells[cells.length - 2].textContent = x.avg !== null ? x.avg.toFixed(2) : '';
  });

  const ranked = stats.filter(x => x.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = {};
  let _rank = 0, _prevAvg = null, _count = 0;
  ranked.forEach((x) => {
    _count++;
    if (_prevAvg === null || x.avg < _prevAvg) { _rank = _count; _prevAvg = x.avg; }
    rankMap[x.id] = _rank;
  });

  appData.students.forEach(s => {
    const row = document.querySelector(`input[data-student="${s.id}"][data-field="${monthField}"]`)?.closest('tr');
    if (row) {
      const cells = row.querySelectorAll('td');
      cells[cells.length - 1].innerHTML = `<strong style="color:#cc0000;font-weight:800;">${rankMap[s.id] || '-'}</strong>`;
    }
  });
}

// Keyboard navigation: Enter = ចុះក្រោម | Tab = ស្ដាំ (browser default)
// ត្រង​ជួរ​តារាង​បញ្ចូល​ពិន្ទុ​តាម​ឈ្មោះ ឬ​អត្តលេខ (មិន re-render — រក្សា​ការ​វាយ​ពិន្ទុ)
function filterExamRows(query) {
  const table = document.querySelector('#exam-table table');
  if (!table) return;
  const q = (query || '').trim().toLowerCase();
  const rows = table.querySelectorAll('tbody tr');
  let shown = 0;
  rows.forEach(tr => {
    const cells = tr.querySelectorAll('td');
    if (cells.length < 3) return; // ​រំលង​ជួរ​ "មិន​ទាន់​មាន​សិស្ស"
    // column ២ = អត្តលេខ, column ៣ = ឈ្មោះ
    const idText = (cells[1].textContent || '').toLowerCase();
    const nameText = (cells[2].textContent || '').toLowerCase();
    const match = q === '' || nameText.includes(q) || idText.includes(q);
    tr.style.display = match ? '' : 'none';
    if (match) shown++;
  });
  const countEl = document.getElementById('exam-search-count');
  if (countEl) {
    countEl.textContent = q === '' ? '' : `ឃើញ ${toKhmerNum(shown)} នាក់`;
  }
}

function attachGradeKeyNav() {
  const table = document.querySelector('.monthly-grade-table');
  if (!table) return;
  const inputs = Array.from(table.querySelectorAll('input.grade-input'));
  inputs.forEach((inp, idx) => {
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        // រកប្រអប់​ខាងក្រោម (same column, next row)
        const cellIdx = inp.closest('td').cellIndex;
        const tr = inp.closest('tr');
        const nextTr = tr.nextElementSibling;
        if (nextTr) {
          const nextInput = nextTr.cells[cellIdx]?.querySelector('input');
          if (nextInput) { nextInput.focus(); nextInput.select(); }
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const cellIdx = inp.closest('td').cellIndex;
        const tr = inp.closest('tr');
        const nextTr = tr.nextElementSibling;
        if (nextTr) {
          const nextInput = nextTr.cells[cellIdx]?.querySelector('input');
          if (nextInput) { nextInput.focus(); nextInput.select(); }
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const cellIdx = inp.closest('td').cellIndex;
        const tr = inp.closest('tr');
        const prevTr = tr.previousElementSibling;
        if (prevTr) {
          const prevInput = prevTr.cells[cellIdx]?.querySelector('input');
          if (prevInput) { prevInput.focus(); prevInput.select(); }
        }
      }
    });
    // Auto-select on focus
    inp.addEventListener('focus', () => inp.select());
  });
}

/* ========================================================
   EXAMS - SEMESTER
   ======================================================== */
/* ========================================================
   EXAMS - 3 MONTHS AVERAGE
   ======================================================== */
// Helper: គណនាមធ្យមភាគនៃសិស្សម្នាក់ក្នុងខែណាមួយ (ដូចគ្នាទៅនឹង​ប្រឡង​ប្រចាំខែ)
function getMonthlyAverage(studentId, monthField) {
  const totalCoef = getExaminedCoef(appData.subjects, monthField);
  let total = 0, hasAny = false;
  appData.subjects.forEach(sub => {
    const data = getExamData(studentId, sub.name);
    const val = data[monthField];
    if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
      total += parseFloat(val);
      hasAny = true;
    }
  });
  return hasAny && totalCoef > 0 ? total / totalCoef : null;
}

let _exam3MonthsPage = 1;
let _exam3MonthsSortByRank = false;

function renderExam3Months(period, keepPage = false) {
  if (!keepPage) {
    _exam3MonthsPage = 1;
    _exam3MonthsSortByRank = false;
  }
  // period 1 = ខែ ១,២,៣ | period 2 = ខែ ៤,៥,៦
  const months = period === 1 ? ['m1', 'm2', 'm3'] : ['m4', 'm5', 'm6'];
  const monthLabels = period === 1 ? ['ខែទី១', 'ខែទី២', 'ខែទី៣'] : ['ខែទី៤', 'ខែទី៥', 'ខែទី៦'];
  const periodLabel = `៣ខែលើកទី ${period}`;

  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">ពិន្ទុ${periodLabel}</h2>
      <div class="page-actions">
        <button class="btn btn-warning" onclick="_exam3MonthsSortByRank = !_exam3MonthsSortByRank; renderExam3Months(${period}, true)">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7c0 3.31 2.69 6 6 6s6-2.69 6-6V2Z"/></svg> ${_exam3MonthsSortByRank ? '🔢 លំដាប់ដើម' : '🏆 តម្រៀប Rank'}
        </button>
      </div>
    </div>

    ${render3MonthsTable(months, monthLabels, periodLabel, period)}
  `;
}

function render3MonthsTable(months, monthLabels, periodLabel, period) {
  if (appData.subjects.length === 0) {
    return `<div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-book-open"></i></div>មិនទាន់មានមុខវិជ្ជា<br><br>
      <button class="btn btn-primary" onclick="navigate('subjects-manage')">បន្ថែមមុខវិជ្ជា</button>
    </div></div>`;
  }
  if (appData.students.length === 0) {
    return `<div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>`;
  }

  // គណនាមធ្យមភាគ​នៃខែទាំងបី
  const studentsWithStats = appData.students.map((s, idx) => {
    const monthlyAvgs = months.map(mf => getMonthlyAverage(s.id, mf));
    const validAvgs = monthlyAvgs.filter(x => x !== null);
    // ចែកនឹង​ចំនួន​ខែ​ដែល​បាន​ប្រឡង​ពិត (១, ២ ឬ ៣) — បើ​គ្មាន​ខែ​ណា​មាន​ពិន្ទុ → null
    const avg3 = validAvgs.length > 0
      ? validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length
      : null;
    return { student: s, index: idx, monthlyAvgs, avg3 };
  });

  // ចំណាត់ថ្នាក់​
  const ranked = [...studentsWithStats].filter(x => x.avg3 !== null).sort((a, b) => b.avg3 - a.avg3);
  const rankMap = fillCompetitionRanks(ranked, x => x.student.id, x => x.avg3);

  let sortedList = studentsWithStats;
  if (_exam3MonthsSortByRank) {
     sortedList = [...studentsWithStats].sort((a, b) => {
        const ra = rankMap[a.student.id] || 9999;
        const rb = rankMap[b.student.id] || 9999;
        return ra - rb;
     });
  }

  const perPage = 18;
  const totalPages = Math.ceil(sortedList.length / perPage);
  if (_exam3MonthsPage > totalPages) _exam3MonthsPage = totalPages;
  if (_exam3MonthsPage < 1) _exam3MonthsPage = 1;

  const startIndex = (_exam3MonthsPage - 1) * perPage;
  const currentStudents = sortedList.slice(startIndex, startIndex + perPage);

  return `
    ${printHeader(`ពិន្ទុ${periodLabel} - ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear}`)}
    <div class="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>ល.រ</th>
            <th>អត្តលេខ</th>
            <th>គោត្តនាម-នាម</th>
            <th>ភេទ</th>
            <th class="text-center">${monthLabels[0]}</th>
            <th class="text-center">${monthLabels[1]}</th>
            <th class="text-center">${monthLabels[2]}</th>
            <th class="text-center grade-avg">មធ្យមភាគ ៣ខែ</th>
            <th class="text-center">ចំណាត់ថ្នាក់</th>
          </tr>
        </thead>
        <tbody>
          ${currentStudents.map((x, idx) => {
            const i = startIndex + idx;
            return `
            <tr>
              <td>${i + 1}</td>
              <td>${escapeHtml(x.student.studentId)}</td>
              <td>${escapeHtml(x.student.nameKh)}</td>
              <td>${escapeHtml(x.student.gender)}</td>
              <td class="grade-cell">${x.monthlyAvgs[0] !== null ? x.monthlyAvgs[0].toFixed(2) : '-'}</td>
              <td class="grade-cell">${x.monthlyAvgs[1] !== null ? x.monthlyAvgs[1].toFixed(2) : '-'}</td>
              <td class="grade-cell">${x.monthlyAvgs[2] !== null ? x.monthlyAvgs[2].toFixed(2) : '-'}</td>
              <td class="grade-cell grade-avg">${x.avg3 !== null ? x.avg3.toFixed(2) : '-'}</td>
              <td class="grade-cell"><strong style="color:#cc0000;font-weight:800;">${rankMap[x.student.id] || '-'}</strong></td>
            </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    
    <div class="pagination no-print" style="margin-top: 20px; display: flex; gap: 10px; justify-content: center; align-items: center;">
      <button class="btn btn-secondary" onclick="_exam3MonthsPage--; renderExam3Months(${period}, true);" ${_exam3MonthsPage <= 1 ? 'disabled' : ''}>⬅️ មុន</button>
      <span style="font-weight: 500; font-size: 0.95rem; color: var(--text-primary);">ទំព័រ ${_exam3MonthsPage} នៃ ${totalPages || 1}</span>
      <button class="btn btn-secondary" onclick="_exam3MonthsPage++; renderExam3Months(${period}, true);" ${_exam3MonthsPage >= totalPages ? 'disabled' : ''}>បន្ទាប់ ➡️</button>
    </div>
  `;
}

/* ========================================================
   EXAMS - SEMESTER AVERAGE (មធ្យមភាគ​ប្រចាំ​ឆមាស)
   ======================================================== */
// Helper: គណនាមធ្យមភាគនៃប្រឡងឆមាស (sem1 ឬ sem2) — ប្រើ​តែ​មុខវិជ្ជា​ដែល​មាន​ឆមាស
function getSemesterExamAverage(studentId, semField) {
  const subjects = getSemesterSubjects();
  const totalCoef = getExaminedCoef(subjects, semField);
  let total = 0, hasAny = false;
  subjects.forEach(sub => {
    const data = getExamData(studentId, sub.name);
    const val = data[semField];
    if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
      total += parseFloat(val);
      hasAny = true;
    }
  });
  return hasAny && totalCoef > 0 ? total / totalCoef : null;
}

// Helper: គណនាមធ្យមភាគ ៣ខែ — ចែកនឹង​ចំនួន​ខែ​ដែល​បាន​ប្រឡង​ពិត (១, ២ ឬ ៣)
function get3MonthsAverage(studentId, months) {
  const monthlyAvgs = months.map(mf => getMonthlyAverage(studentId, mf));
  const validAvgs = monthlyAvgs.filter(a => a !== null);
  if (validAvgs.length === 0) return null;
  return validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length;
}

// Helper: មធ្យមភាគ​ប្រចាំ​ឆមាស = (មធ្យមភាគ ៣ខែ + មធ្យមភាគ​ប្រឡង​ឆមាស) ÷ ២
function getSemesterFinalAverage(studentId, semNum) {
  const months = semNum === 1 ? ['m1', 'm2', 'm3'] : ['m4', 'm5', 'm6'];
  const semField = semNum === 1 ? 'sem1' : 'sem2';
  const avg3Months = get3MonthsAverage(studentId, months);
  const avgSemExam = getSemesterExamAverage(studentId, semField);
  return (avg3Months !== null && avgSemExam !== null)
    ? (avg3Months + avgSemExam) / 2
    : null;
}

let _semesterAvgPage = 1;

function renderSemesterAverage(semNum, keepPage = false) {
  if (!keepPage) _semesterAvgPage = 1;
  const months = semNum === 1 ? ['m1', 'm2', 'm3'] : ['m4', 'm5', 'm6'];
  const semField = semNum === 1 ? 'sem1' : 'sem2';

  if (appData.students.length === 0) {
    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <h2 class="page-title">មធ្យមភាគប្រចាំឆមាសទី ${semNum}</h2>
      </div>
      <div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>
    `;
    return;
  }

  // គណនាសម្រាប់សិស្សគ្រប់រូប
  const studentsWithStats = appData.students.map((s, idx) => {
    const avg3Months = get3MonthsAverage(s.id, months);
    const avgSemExam = getSemesterExamAverage(s.id, semField);
    const semesterAvg = getSemesterFinalAverage(s.id, semNum);
    return { student: s, index: idx, avg3Months, avgSemExam, semesterAvg };
  });

  // ចំណាត់ថ្នាក់
  const ranked = [...studentsWithStats].filter(x => x.semesterAvg !== null).sort((a, b) => b.semesterAvg - a.semesterAvg);
  const rankMap = fillCompetitionRanks(ranked, x => x.student.id, x => x.semesterAvg);

  const perPage = 18;
  const totalPages = Math.ceil(studentsWithStats.length / perPage);
  if (_semesterAvgPage > totalPages) _semesterAvgPage = totalPages;
  if (_semesterAvgPage < 1) _semesterAvgPage = 1;

  const startIndex = (_semesterAvgPage - 1) * perPage;
  const currentStudents = studentsWithStats.slice(startIndex, startIndex + perPage);

  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">មធ្យមភាគប្រចាំឆមាសទី ${semNum}</h2>
      <div class="page-actions">
        <button class="btn btn-success neon-runner" onclick="printRankingDoc({avgFn:(st)=>getSemesterFinalAverage(st.id, ${semNum}), label:'ប្រចាំឆមាសទី ${semNum}'})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg> ព្រីនចំណាត់ថ្នាក់
        </button>
        <button class="btn btn-success neon-runner" onclick="printHonorRoll({avgFn:(st)=>getSemesterFinalAverage(st.id, ${semNum}), label:'ឆមាសទី ${semNum}'})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg> ព្រីនតារាងកិត្តិយស
        </button>
      </div>
    </div>
    ${printHeader(`មធ្យមភាគប្រចាំឆមាសទី ${semNum} - ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear}`)}
    <div class="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>ល.រ</th>
            <th>អត្តលេខ</th>
            <th>គោត្តនាម-នាម</th>
            <th>ភេទ</th>
            <th class="text-center">មធ្យមភាគ ៣ខែ</th>
            <th class="text-center">មធ្យមភាគ​ប្រឡងឆមាស</th>
            <th class="text-center grade-avg">មធ្យមភាគ​ប្រចាំឆមាស</th>
            <th class="text-center">ចំណាត់ថ្នាក់</th>
          </tr>
        </thead>
        <tbody>
          ${currentStudents.map((x, idx) => {
            const i = startIndex + idx;
            return `
            <tr>
              <td>${i + 1}</td>
              <td>${escapeHtml(x.student.studentId)}</td>
              <td>${escapeHtml(x.student.nameKh)}</td>
              <td>${escapeHtml(x.student.gender)}</td>
              <td class="grade-cell">${x.avg3Months !== null ? x.avg3Months.toFixed(2) : '-'}</td>
              <td class="grade-cell">${x.avgSemExam !== null ? x.avgSemExam.toFixed(2) : '-'}</td>
              <td class="grade-cell grade-avg">${x.semesterAvg !== null ? x.semesterAvg.toFixed(2) : '-'}</td>
              <td class="grade-cell"><strong style="color:#cc0000;font-weight:800;">${rankMap[x.student.id] || '-'}</strong></td>
            </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    
    <div class="pagination no-print" style="margin-top: 20px; display: flex; gap: 10px; justify-content: center; align-items: center;">
      <button class="btn btn-secondary" onclick="_semesterAvgPage--; renderSemesterAverage(${semNum}, true);" ${_semesterAvgPage <= 1 ? 'disabled' : ''}>⬅️ មុន</button>
      <span style="font-weight: 500; font-size: 0.95rem; color: var(--text-primary);">ទំព័រ ${_semesterAvgPage} នៃ ${totalPages || 1}</span>
      <button class="btn btn-secondary" onclick="_semesterAvgPage++; renderSemesterAverage(${semNum}, true);" ${_semesterAvgPage >= totalPages ? 'disabled' : ''}>បន្ទាប់ ➡️</button>
    </div>
  `;
}

/* ========================================================
   EXAMS - SEMESTER
   ======================================================== */
let _currentExamSemesterSubjectFilter = '';

function autoFillZeroesForSemesterSubject(subject, semField) {
  if (!subject || !semField) return;
  let hasAnyScore = false;
  appData.students.forEach(s => {
    const data = getExamData(s.id, subject);
    const val = data[semField];
    if (val !== '' && val !== undefined && val !== null && !isNaN(parseFloat(val))) {
      hasAnyScore = true;
    }
  });

  if (hasAnyScore) {
    let madeChanges = false;
    appData.students.forEach(s => {
      const data = getExamData(s.id, subject);
      const val = data[semField];
      if (val === '' || val === undefined || val === null) {
         data[semField] = 0;
         madeChanges = true;
      }
    });
    if (madeChanges) {
      saveData();
    }
  }
}

function handleExamSemesterSubjectFilterChange(newSubject, semNum) {
  const semField = semNum === 1 ? 'sem1' : 'sem2';
  if (_currentExamSemesterSubjectFilter && semField) {
    autoFillZeroesForSemesterSubject(_currentExamSemesterSubjectFilter, semField);
  }
  _currentExamSemesterSubjectFilter = newSubject;
  renderSemesterExamTable(semNum);
}

function clearSemesterScores(semNum) {
  const semField = semNum === 1 ? 'sem1' : 'sem2';
  const subjectName = _currentExamSemesterSubjectFilter;
  showClearScoresConfirm(subjectName, semField);
}

function renderExamSemester(semNum) {
  _currentExamSemesterSubjectFilter = '';
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">ពិន្ទុឆមាសទី ${semNum}</h2>
      <div class="page-actions">
        <button class="btn btn-success neon-runner" onclick="printRankingDoc({field:'sem${semNum}', label:'ឆមាសទី ${semNum}'})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg> ព្រីនចំណាត់ថ្នាក់
        </button>
        <button class="btn btn-success neon-runner" onclick="printSemesterScoreList(${semNum})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg> ព្រីនបញ្ជីពិន្ទុ
        </button>
        <button class="btn btn-success neon-runner" onclick="printHonorRoll({field:'sem${semNum}', label:'ឆមាសទី ${semNum}'})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg> ព្រីនតារាងកិត្តិយស
        </button>
        <button class="btn btn-warning" onclick="sortTableByRank()">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7c0 3.31 2.69 6 6 6s6-2.69 6-6V2Z"/></svg> តម្រៀប Rank
        </button>
        <button class="btn btn-secondary" onclick="downloadScoreTemplate('sem${semNum}')">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg> ទាញយកគំរូ Excel
        </button>
        <button class="btn btn-primary" onclick="openScoreImport('sem${semNum}')">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg> នាំចូលពី Excel
        </button>
      </div>
    </div>
    <div style="margin-bottom: 12px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
      <input type="text" id="exam-search" placeholder="🔍 ស្វែងរកសិស្សតាមឈ្មោះ ឬ អត្តលេខ..." oninput="filterExamRows(this.value)"
        style="width: 100%; max-width: 380px; padding: 9px 12px; border: 1.5px solid var(--border); border-radius: 8px; font-size: 0.95rem; font-family: inherit;">
      <select id="exam-semester-subject-filter" onchange="handleExamSemesterSubjectFilterChange(this.value, ${semNum})"
        style="padding: 9px 12px; border: 1.5px solid var(--border); border-radius: 8px; font-size: 0.95rem; font-family: inherit;">
        <option value="">មុខវិជ្ជាទាំងអស់ (បើកវាយបញ្ចូលទាំងអស់)</option>
        ${getSemesterSubjects().map(s => `<option value="${escapeHtml(s.name)}" ${_currentExamSemesterSubjectFilter === s.name ? 'selected' : ''}>បញ្ចូលតែ៖ ${escapeHtml(s.name)}</option>`).join('')}
      </select>
      <button class="btn btn-danger" onclick="clearSemesterScores(${semNum})" style="padding: 9px 15px; font-size: 0.95rem; display: inline-flex; align-items: center; gap: 5px;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>Clear
      </button>
      <span id="exam-search-count" style="margin-left: auto; font-size: 0.85rem; color: var(--text-secondary);"></span>
    </div>
    <div id="exam-table"></div>
  `;
  renderSemesterExamTable(semNum);
}

function renderSemesterExamTable(semNum) {
  const semField = semNum === 1 ? 'sem1' : 'sem2';
  // ប្រើ​តែ​មុខវិជ្ជា​ដែល​មាន​ប្រឡង​ឆមាស
  const subjects = getSemesterSubjects();

  if (subjects.length === 0) {
    document.getElementById('exam-table').innerHTML = `
      <div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-book-open"></i></div>មិនទាន់មានមុខវិជ្ជា​សម្រាប់​ការ​ប្រឡង​ឆមាស<br>
        <small>សូម​ធីក​"រួមបញ្ចូលក្នុងការប្រឡងឆមាស" លើ​មុខវិជ្ជា ​ឬ​បន្ថែម​មុខវិជ្ជា​ថ្មី</small><br><br>
        <button class="btn btn-primary" onclick="navigate('subjects-manage')">គ្រប់គ្រងមុខវិជ្ជា</button>
      </div></div>`;
    return;
  }
  if (appData.students.length === 0) {
    document.getElementById('exam-table').innerHTML = `<div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>`;
    return;
  }

  // គណនាពិន្ទុសិស្សគ្រប់រូប (pass ១, logic ដូចគ្នាទៅនឹង​ប្រឡង​ប្រចាំខែ)
  const studentsWithStats = appData.students.map((s, idx) => {
    const scoresBySubject = subjects.map(sub => {
      const data = getExamData(s.id, sub.name);
      return data[semField];
    });
    let total = 0;
    let coefSum = 0;
    let hasAny = false;
    subjects.forEach((sub, i) => {
      const val = scoresBySubject[i];
      if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
        total += parseFloat(val);
        coefSum += sub.coefficient;
        hasAny = true;
      }
    });
    return {
      student: s, index: idx, scoresBySubject,
      total: hasAny ? total : null,
      coefSum: hasAny ? coefSum : null,
      hasAny
    };
  });

  // មេគុណសរុប = ផលបូកមេគុណនៃមុខវិជ្ជាដែលមានសិស្សយ៉ាងហោចម្នាក់បានប្រឡង (union)
  const totalCoef = getExaminedCoef(subjects, semField);
  studentsWithStats.forEach(x => {
    x.avg = x.hasAny && totalCoef > 0 ? x.total / totalCoef : null;
  });

  // ចំណាត់ថ្នាក់
  const ranked = [...studentsWithStats].filter(x => x.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = fillCompetitionRanks(ranked, x => x.student.id, x => x.avg);

  // header ២ ជួរ ដើម្បីដាក់ចំណងជើងរួម (ឧ. ភាសាខ្មែរ) គ្របលើជួររង — ដូចតារាងប្រចាំខែ
  const headerGroups = buildExamHeaderGroups(subjects);
  const isColMatch = (name) => !_currentExamSemesterSubjectFilter || _currentExamSemesterSubjectFilter === name;
  const colHead = (sub) => `<small style="font-weight:400; opacity:0.85;">/${sub.maxScore} ×${sub.coefficient}</small>`;
  const topRow = [
    '<th rowspan="2" style="min-width: 40px;">ល.រ</th>',
    '<th rowspan="2" style="min-width: 80px;">អត្តលេខ</th>',
    '<th rowspan="2" style="min-width: 130px;">គោត្តនាម-នាម</th>',
    '<th rowspan="2" style="min-width: 50px;">ភេទ</th>',
  ];
  const bottomRow = [];
  headerGroups.forEach(g => {
    if (g.items.length >= 2) {
      const visCount = g.items.filter(it => isColMatch(it.sub.name)).length;
      topRow.push(`<th colspan="${Math.max(visCount, 1)}" style="text-align:center; vertical-align:middle;${visCount === 0 ? ' display:none;' : ''}">${escapeHtml(g.base)}</th>`);
      g.items.forEach(it => {
        const hide = isColMatch(it.sub.name) ? '' : 'display: none;';
        bottomRow.push(`<th style="min-width: 75px; border-right: 1px solid rgba(255,255,255,0.25); ${hide}">${escapeHtml(it.subLabel)}<br>${colHead(it.sub)}</th>`);
      });
    } else {
      const it = g.items[0];
      const hide = isColMatch(it.sub.name) ? '' : 'display: none;';
      topRow.push(`<th rowspan="2" style="min-width: 75px; ${hide}">${escapeHtml(getSubjectShortName(it.sub.name))}<br>${colHead(it.sub)}</th>`);
    }
  });
  topRow.push('<th rowspan="2" class="grade-avg" style="min-width: 90px;">ពិន្ទុសរុប<br><small style="font-weight:400; opacity:0.85;">Σ(ពិន្ទុ)</small></th>');
  topRow.push('<th rowspan="2" class="grade-avg" style="min-width: 80px;">មេគុណសរុប<br><small style="font-weight:400; opacity:0.85;">(បច្ចុប្បន្ន)</small></th>');
  topRow.push('<th rowspan="2" class="grade-avg" style="min-width: 85px;">មធ្យមភាគ<br><small style="font-weight:400; opacity:0.85;">សរុប÷មេគុណសរុប</small></th>');
  topRow.push('<th rowspan="2" style="min-width: 70px;">ចំណាត់ថ្នាក់</th>');
  const theadHtml = `<thead><tr>${topRow.join('')}</tr>${bottomRow.length ? `<tr>${bottomRow.join('')}</tr>` : ''}</thead>`;

  const lockEditSem = isMonitorRole() && isPeriodLocked(semField);
  document.getElementById('exam-table').innerHTML = `
    ${periodLockBar(semField, `ឆមាសទី ${semNum}`, `toggleSemesterLock(${semNum})`)}
    ${printHeader(`ពិន្ទុប្រឡងឆមាសទី ${semNum} - ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear} | មុខវិជ្ជា ${subjects.length} | មេគុណសរុប ${totalCoef}`)}
    <div class="table-wrapper">
      <table class="compact-table monthly-grade-table">
        ${theadHtml}
        <tbody>
          ${studentsWithStats.map(x => `
            <tr>
              <td>${x.index + 1}</td>
              <td>${escapeHtml(x.student.studentId)}</td>
              <td>${escapeHtml(x.student.nameKh)}</td>
              <td>${escapeHtml(x.student.gender)}</td>
              ${subjects.map((sub, i) => {
                const isMatch = !_currentExamSemesterSubjectFilter || _currentExamSemesterSubjectFilter === sub.name;
                return `
                <td class="grade-cell" style="${!isMatch ? 'display: none;' : ''}">
                  <input type="number" min="0" max="${sub.maxScore}" step="0.25" class="grade-input grade-input-sm"
                    value="${x.scoresBySubject[i]}"
                    data-student="${x.student.id}" data-subject="${escapeHtml(sub.name)}" data-field="${semField}"
                    onchange="onSemesterGradeChange(this, ${semNum})" ${lockEditSem ? 'disabled' : ''}>
                </td>
                `;
              }).join('')}
              <td class="grade-cell grade-avg">${x.total !== null ? x.total.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="${x.coefSum !== null && x.coefSum < totalCoef ? 'color: var(--danger);' : ''}">${x.coefSum !== null ? x.coefSum : ''}${x.coefSum !== null && x.coefSum < totalCoef ? `<br><small style="font-weight:400;">(/${totalCoef})</small>` : ''}</td>
              <td class="grade-cell grade-avg">${x.avg !== null ? x.avg.toFixed(2) : ''}</td>
              <td class="grade-cell"><strong style="color:#cc0000;font-weight:800;">${rankMap[x.student.id] || '-'}</strong></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  attachGradeKeyNav();
  // ​រក្សា​ការ​ស្វែង​រក​បើ​មាន​អត្ថបទ​ស្រាប់
  const searchEl = document.getElementById('exam-search');
  if (searchEl && searchEl.value) filterExamRows(searchEl.value);
}

// រក្សាពិន្ទុ + ធ្វើបច្ចុប្បន្នភាពតែជួរនៃសិស្សនោះ
function onSemesterGradeChange(input, semNum) {
  const studentId = input.dataset.student;
  const subject = input.dataset.subject;
  const field = input.dataset.field;

  const subjectObj = appData.subjects.find(s => s.name === subject);
  const maxScore = subjectObj ? (subjectObj.maxScore || 100) : 100;

  if (input.value !== '') {
    const num = parseFloat(input.value);
    if (isNaN(num) || num > maxScore || num < 0) {
      if (num > maxScore) {
        showToast(`⚠️ ពិន្ទុលើសពីពិន្ទុអតិបរមា (/${maxScore})`, true);
      } else if (num < 0) {
        showToast('⚠️ ពិន្ទុមិនអាចតិចជាង ០', true);
      } else {
        showToast('⚠️ សូមបញ្ចូលពិន្ទុជាលេខ', true);
      }
      const prev = getExamData(studentId, subject)[field];
      input.value = (prev !== undefined && prev !== null) ? prev : '';
    }
  }

  setExamData(studentId, subject, field, input.value);
  refreshSemesterTableStats(field);
}

// មេគុណសរុប "គោលដៅ" = មេគុណខ្ពស់បំផុតដែលសិស្សណាម្នាក់ក្នុងថ្នាក់សម្រេចបាន (ដូចទំព័រប្រឡងប្រចាំខែ)
function refreshSemesterTableStats(semField) {
  const subjects = getSemesterSubjects();
  const stats = appData.students.map(s => {
    let total = 0, coefSum = 0, hasAny = false;
    subjects.forEach(sub => {
      const val = getExamData(s.id, sub.name)[semField];
      if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
        total += parseFloat(val);
        coefSum += sub.coefficient;
        hasAny = true;
      }
    });
    return { id: s.id, total, coefSum, hasAny };
  });
  const totalCoef = getExaminedCoef(subjects, semField);

  stats.forEach(x => {
    x.avg = x.hasAny && totalCoef > 0 ? x.total / totalCoef : null;
    const row = document.querySelector(`input[data-student="${x.id}"][data-field="${semField}"]`)?.closest('tr');
    if (!row) return;
    const cells = row.querySelectorAll('td');
    // ៤ cells ចុងក្រោយ៖ ពិន្ទុសរុប, មេគុណសរុប, មធ្យមភាគ, ចំណាត់ថ្នាក់
    cells[cells.length - 4].textContent = x.hasAny ? x.total.toFixed(2) : '';
    const coefCell = cells[cells.length - 3];
    if (x.hasAny) {
      if (x.coefSum < totalCoef) {
        coefCell.style.color = 'var(--danger)';
        coefCell.innerHTML = `${x.coefSum}<br><small style="font-weight:400;">(/${totalCoef})</small>`;
      } else {
        coefCell.style.color = '';
        coefCell.innerHTML = `${x.coefSum}`;
      }
    } else {
      coefCell.style.color = '';
      coefCell.innerHTML = '';
    }
    cells[cells.length - 2].textContent = x.avg !== null ? x.avg.toFixed(2) : '';
  });

  const ranked = stats.filter(x => x.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = fillCompetitionRanks(ranked, x => x.id, x => x.avg);

  appData.students.forEach(s => {
    const row = document.querySelector(`input[data-student="${s.id}"][data-field="${semField}"]`)?.closest('tr');
    if (row) {
      const cells = row.querySelectorAll('td');
      cells[cells.length - 1].innerHTML = `<strong style="color:#cc0000;font-weight:800;">${rankMap[s.id] || '-'}</strong>`;
    }
  });
}

/* ========================================================
   EXAMS - YEARLY
   ======================================================== */
/* ========================================================
   EXAMS - YEARLY (មធ្យមភាគ​ប្រចាំ​ឆ្នាំ)
   ======================================================== */
// Helper: គណនាមធ្យមភាគ​ប្រចាំ​ឆមាស (ដូចទៅនឹង​ទំព័រ semester-average)
function getStudentSemesterAverage(studentId, semNum) {
  const months = semNum === 1 ? ['m1', 'm2', 'm3'] : ['m4', 'm5', 'm6'];
  const semField = semNum === 1 ? 'sem1' : 'sem2';
  const avg3 = get3MonthsAverage(studentId, months);
  const avgSemExam = getSemesterExamAverage(studentId, semField);
  if (avg3 === null || avgSemExam === null) return null;
  return (avg3 + avgSemExam) / 2;
}

// Helper: គណនាមធ្យមភាគ​ប្រចាំ​ឆ្នាំ
function getStudentYearAverage(studentId) {
  const s1 = getStudentSemesterAverage(studentId, 1);
  const s2 = getStudentSemesterAverage(studentId, 2);
  if (s1 === null || s2 === null) return null;
  return (s1 + s2) / 2;
}

// Helper: មធ្យមភាគ​ប្រឡង​ប្រចាំ​ឆ្នាំ = (មធ្យមភាគ​ឆមាសទី១ + មធ្យមភាគ​ឆមាសទី២) ÷ ២
function getStudentYearExamAverage(studentId) {
  const e1 = getSemesterExamAverage(studentId, 'sem1');
  const e2 = getSemesterExamAverage(studentId, 'sem2');
  if (e1 === null || e2 === null) return null;
  return (e1 + e2) / 2;
}

function renderExamYearly() {
  const subjects = getSemesterSubjects();

  if (appData.students.length === 0) {
    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <h2 class="page-title">ពិន្ទុដំណាច់ឆ្នាំ</h2>
      </div>
      <div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>
    `;
    return;
  }
  if (subjects.length === 0) {
    document.getElementById('main-content').innerHTML = `
      <div class="page-header">
        <h2 class="page-title">ពិន្ទុដំណាច់ឆ្នាំ</h2>
      </div>
      <div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-book-open"></i></div>មិនទាន់មានមុខវិជ្ជា​សម្រាប់​ការ​ប្រឡង​ឆមាស<br>
        <small>សូម​ធីក "រួមបញ្ចូលក្នុងការប្រឡងឆមាស" លើ​មុខវិជ្ជា</small><br><br>
        <button class="btn btn-primary" onclick="navigate('subjects-manage')">គ្រប់គ្រងមុខវិជ្ជា</button>
      </div></div>`;
    return;
  }

  // គណនាចំណាត់ថ្នាក់តាមមុខវិជ្ជា
  const subjRanks = { sem1: [], sem2: [] };
  ['sem1', 'sem2'].forEach(semField => {
    subjects.forEach((sub, i) => {
      const stuScores = appData.students.map(s => {
        const v = getExamData(s.id, sub.name)[semField];
        const num = (v !== '' && v != null && !isNaN(parseFloat(v))) ? parseFloat(v) : null;
        return { id: s.id, val: num };
      }).filter(x => x.val !== null);
      stuScores.sort((a,b) => b.val - a.val);
      subjRanks[semField][i] = fillCompetitionRanks(stuScores, x => x.id, x => x.val);
    });
  });

  // មេគុណសរុប "គោលដៅ" ដាច់ដោយឡែកសម្រាប់ឆមាសទី១ និងទី២ (សិស្សនីមួយៗអាចខុសគ្នា)
  const totalCoefBySem = { sem1: getExaminedCoef(subjects, 'sem1'), sem2: getExaminedCoef(subjects, 'sem2') };

  // គណនា​ពិន្ទុ​ប្រឡង​ឆមាស​មួយ (sem1 ឬ sem2) សម្រាប់​សិស្ស​មួយ — logic ដូច​តារាង​ឆមាស
  const calcSem = (studentId, semField) => {
    let total = 0, hasAny = false;
    const scores = subjects.map((sub, i) => {
      const val = getExamData(studentId, sub.name)[semField];
      let rank = '';
      if (val !== '' && val !== null && val !== undefined && !isNaN(parseFloat(val))) {
        total += parseFloat(val);
        hasAny = true;
        rank = subjRanks[semField][i][studentId] || '';
      }
      return { val, rank };
    });
    const totalCoef = totalCoefBySem[semField];
    return {
      scores,
      total: hasAny ? total : null,
      avg: hasAny && totalCoef > 0 ? total / totalCoef : null
    };
  };

  const studentsWithStats = appData.students.map((s, idx) => {
    const s1 = calcSem(s.id, 'sem1');
    const s2 = calcSem(s.id, 'sem2');
    s1.avg3 = get3MonthsAverage(s.id, ['m1', 'm2', 'm3']);
    s2.avg3 = get3MonthsAverage(s.id, ['m4', 'm5', 'm6']);
    s1.finalAvg = getSemesterFinalAverage(s.id, 1);
    s2.finalAvg = getSemesterFinalAverage(s.id, 2);
    const yearAvg = (s1.avg !== null && s2.avg !== null) ? (s1.avg + s2.avg) / 2 : null;
    return { student: s, index: idx, s1, s2, yearAvg };
  });

  // ចំណាត់ថ្នាក់​ប្រចាំ​ឆ្នាំ (តម្រៀប​តាម​មធ្យមភាគ​ប្រចាំ​ឆ្នាំ)
  const ranked = [...studentsWithStats].filter(x => x.yearAvg !== null).sort((a, b) => b.yearAvg - a.yearAvg);
  const rankMap = fillCompetitionRanks(ranked, x => x.student.id, x => x.yearAvg);

  const rankedSem1 = [...studentsWithStats].filter(x => x.s1.finalAvg !== null).sort((a, b) => b.s1.finalAvg - a.s1.finalAvg);
  const rankMapSem1 = fillCompetitionRanks(rankedSem1, x => x.student.id, x => x.s1.finalAvg);

  const rankedSem2 = [...studentsWithStats].filter(x => x.s2.finalAvg !== null).sort((a, b) => b.s2.finalAvg - a.s2.finalAvg);
  const rankMapSem2 = fillCompetitionRanks(rankedSem2, x => x.student.id, x => x.s2.finalAvg);

  // header ៣ ជួរ៖ ឆមាស → មុខវិជ្ជា (ចំណងជើងរួម ឧ. ភាសាខ្មែរ) → ពិន្ទុ/ចំ.ថ្នាក់
  const yearHeaderGroups = buildExamHeaderGroups(subjects);
  // ជួរទី ២៖ ចំណងជើងមុខវិជ្ជា (រួម ឬ តែឯង) — មុខវិជ្ជានីមួយៗកាន់ ២ ក្រឡា (ពិន្ទុ + ចំ.ថ្នាក់)
  const subjGroupHead = yearHeaderGroups.map(g => {
    if (g.items.length >= 2) {
      return `<th colspan="${g.items.length * 2}" style="text-align:center; vertical-align:middle;">${escapeHtml(g.base)}</th>`;
    }
    const sub = g.items[0].sub;
    return `<th colspan="2" style="text-align:center; vertical-align:middle;">${escapeHtml(sub.name)}<br><small style="font-weight:400;opacity:0.85;">/${sub.maxScore}</small></th>`;
  }).join('');
  // ជួរទី ៣៖ ក្បាលក្រឡាពិត — សម្រាប់ក្រុម បង្ហាញឈ្មោះជួររង, សម្រាប់មុខវិជ្ជាតែឯង បង្ហាញ "ពិន្ទុ"
  const subjLeafHead = yearHeaderGroups.map(g => {
    if (g.items.length >= 2) {
      return g.items.map(it => `
        <th style="min-width:60px;">${escapeHtml(it.subLabel)}<br><small style="font-weight:400;opacity:0.85;">/${it.sub.maxScore}</small></th>
        <th style="min-width:50px; color:#c62828; font-size:0.85em;">ចំ.ថ្នាក់</th>
      `).join('');
    }
    return `
      <th style="min-width:60px;">ពិន្ទុ</th>
      <th style="min-width:50px; color:#c62828; font-size:0.85em;">ចំ.ថ្នាក់</th>
    `;
  }).join('');

  const cell = v => (v !== '' && v !== null && v !== undefined) ? escapeHtml(String(v)) : '';

  const coefDisplay = totalCoefBySem.sem1 === totalCoefBySem.sem2
    ? totalCoefBySem.sem1
    : `${totalCoefBySem.sem1}/${totalCoefBySem.sem2}`;

  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">ពិន្ទុដំណាច់ឆ្នាំ</h2>
      <div class="page-actions">
        <button class="btn btn-success neon-runner" onclick="printYearlyScoreList()">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg> ព្រីនបញ្ជីពិន្ទុ (ផ្លូវការ)
        </button>
        <button class="btn btn-success neon-runner" onclick="printRankingDoc({avgFn:(st)=>getStudentYearExamAverage(st.id), label:'ដំណាច់ឆ្នាំ'})">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg> ព្រីនចំណាត់ថ្នាក់
        </button>
        <button class="btn btn-warning" onclick="sortTableByRank()">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7c0 3.31 2.69 6 6 6s6-2.69 6-6V2Z"/></svg> តម្រៀប Rank
        </button>
      </div>
    </div>
    ${printHeader(`ពិន្ទុដំណាច់ឆ្នាំ - ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear} | មុខវិជ្ជា ${subjects.length} | មេគុណសរុប ${coefDisplay}`)}
    <div class="table-wrapper">
      <table class="compact-table">
        <thead>
          <tr>
            <th rowspan="3" style="min-width:40px;">ល.រ</th>
            <th rowspan="3" style="min-width:80px;">អត្តលេខ</th>
            <th rowspan="3" style="min-width:130px;">គោត្តនាម-នាម</th>
            <th rowspan="3" style="min-width:50px;">ភេទ</th>
            <th colspan="${subjects.length * 2 + 5}" style="background:rgba(230,81,0,0.12);">ឆមាសទី ១</th>
            <th colspan="${subjects.length * 2 + 5}" style="background:rgba(106,27,154,0.12);">ឆមាសទី ២</th>
            <th rowspan="3" class="grade-avg" style="min-width:90px;">មធ្យមភាគ<br>ប្រចាំ​ឆ្នាំ</th>
            <th rowspan="3" style="min-width:70px;">ចំណាត់ថ្នាក់</th>
          </tr>
          <tr>
            ${subjGroupHead}
            <th rowspan="2" class="grade-avg" style="min-width:80px;">ពិន្ទុសរុប</th>
            <th rowspan="2" class="grade-avg" style="min-width:80px;">មធ្យមភាគ</th>
            <th rowspan="2" class="grade-avg" style="min-width:80px; color:#1565c0;">មធ្យមភាគ<br>៣ខែ</th>
            <th rowspan="2" class="grade-avg" style="min-width:90px; color:blue;">មធ្យមភាគ<br>ប្រចាំឆមាស</th>
            <th rowspan="2" class="grade-avg" style="min-width:70px; color:red;">ចំ.ថ្នាក់</th>
            ${subjGroupHead}
            <th rowspan="2" class="grade-avg" style="min-width:80px;">ពិន្ទុសរុប</th>
            <th rowspan="2" class="grade-avg" style="min-width:80px;">មធ្យមភាគ</th>
            <th rowspan="2" class="grade-avg" style="min-width:80px; color:#1565c0;">មធ្យមភាគ<br>៣ខែ</th>
            <th rowspan="2" class="grade-avg" style="min-width:90px; color:blue;">មធ្យមភាគ<br>ប្រចាំឆមាស</th>
            <th rowspan="2" class="grade-avg" style="min-width:70px; color:red;">ចំ.ថ្នាក់</th>
          </tr>
          <tr>
            ${subjLeafHead}
            ${subjLeafHead}
          </tr>
        </thead>
        <tbody>
          ${studentsWithStats.map(x => `
            <tr>
              <td>${x.index + 1}</td>
              <td>${escapeHtml(x.student.studentId)}</td>
              <td>${escapeHtml(x.student.nameKh)}</td>
              <td>${escapeHtml(x.student.gender)}</td>
              ${x.s1.scores.map(s => `
                <td class="grade-cell">${cell(s.val)}</td>
                <td class="grade-cell" style="color:#c62828; font-weight:600; font-size:0.85em;">${s.rank}</td>
              `).join('')}
              <td class="grade-cell grade-avg">${x.s1.total !== null ? x.s1.total.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg">${x.s1.avg !== null ? x.s1.avg.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="color:#1565c0; font-weight:600;">${x.s1.avg3 !== null ? x.s1.avg3.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="color:blue; font-weight:800;">${x.s1.finalAvg !== null ? x.s1.finalAvg.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="color:red; font-weight:800;">${rankMapSem1[x.student.id] || '-'}</td>
              ${x.s2.scores.map(s => `
                <td class="grade-cell">${cell(s.val)}</td>
                <td class="grade-cell" style="color:#c62828; font-weight:600; font-size:0.85em;">${s.rank}</td>
              `).join('')}
              <td class="grade-cell grade-avg">${x.s2.total !== null ? x.s2.total.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg">${x.s2.avg !== null ? x.s2.avg.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="color:#1565c0; font-weight:600;">${x.s2.avg3 !== null ? x.s2.avg3.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="color:blue; font-weight:800;">${x.s2.finalAvg !== null ? x.s2.finalAvg.toFixed(2) : ''}</td>
              <td class="grade-cell grade-avg" style="color:red; font-weight:800;">${rankMapSem2[x.student.id] || '-'}</td>
              <td class="grade-cell grade-avg"><strong>${x.yearAvg !== null ? x.yearAvg.toFixed(2) : '-'}</strong></td>
              <td class="grade-cell"><strong style="color:#cc0000;font-weight:800;">${rankMap[x.student.id] || '-'}</strong></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/* ========================================================
   SORT BY RANK
   ======================================================== */

// helper: sort tbody rows and re-number the first cell (ល.រ) to stay sequential
function _doSort(tbody, tableSelector, btn, btnSortText, btnResetText) {
  const rows = Array.from(tbody.querySelectorAll('tr'));
  const isSorted = tbody.dataset.sortedByRank === '1';

  if (!isSorted) {
    rows.forEach((r, i) => r.dataset.origIndex = i);
    rows.sort((a, b) => {
      const ra = parseInt(a.querySelector('td:last-child strong')?.textContent) || 9999;
      const rb = parseInt(b.querySelector('td:last-child strong')?.textContent) || 9999;
      return ra - rb;
    });
    rows.forEach((r, i) => {
      tbody.appendChild(r);
      r.querySelector('td:first-child').textContent = i + 1; // លេខរៀងថ្មី
    });
    tbody.dataset.sortedByRank = '1';
    if (btn) btn.innerHTML = btnResetText;
  } else {
    rows.sort((a, b) => parseInt(a.dataset.origIndex) - parseInt(b.dataset.origIndex));
    rows.forEach((r, i) => {
      tbody.appendChild(r);
      r.querySelector('td:first-child').textContent = i + 1; // ត្រឡប់លេខរៀងដើម
    });
    tbody.dataset.sortedByRank = '0';
    if (btn) btn.innerHTML = btnSortText;
  }
}

// sortTableByRank — ប្រើសម្រាប់ table ដែល render ហើយ (3months, semester, yearly)
function sortTableByRank() {
  const table = document.querySelector('.table-wrapper table');
  if (!table) return;
  const tbody = table.querySelector('tbody');
  if (!tbody) return;
  const btn = document.querySelector('.btn-warning');
  _doSort(tbody, table, btn, '<i class="fas fa-trophy official-icon"></i>តម្រៀប Rank', '<i class="fas fa-list-ol official-icon"></i>លំដាប់ដើម');
}

// sortByRank — ប្រើសម្រាប់ monthly exam table (មាន input live)
function sortByRank() {
  const table = document.querySelector('.monthly-grade-table');
  if (!table) return;
  const tbody = table.querySelector('tbody');
  if (!tbody) return;
  const btn = document.getElementById('sort-rank-btn');
  _doSort(tbody, table, btn, '<i class="fas fa-trophy official-icon"></i>តម្រៀប Rank', '<i class="fas fa-list-ol official-icon"></i>លំដាប់ដើម');
}

/* ========================================================
   DATA EXPORT
   ======================================================== */
function renderDataExport() {
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">នាំចេញទិន្នន័យ</h2>
    </div>
    <div class="card">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--accent); vertical-align: text-bottom; margin-right: 5px;"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg> នាំចេញបញ្ជីសិស្ស (CSV)</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">នាំចេញបញ្ជីសិស្សជា CSV សម្រាប់បើកក្នុង Excel, Google Sheets។ មិនរួមបញ្ចូលរូបថត។</p>
      <button class="btn btn-success" onclick="exportStudentsCSV()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> ទាញយក CSV</button>
    </div>

    <div class="card">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--warning); vertical-align: text-bottom; margin-right: 5px;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg> នាំចេញពិន្ទុ (CSV)</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">នាំចេញពិន្ទុរបស់សិស្សទាំងអស់ជា CSV។</p>
      <button class="btn btn-success" onclick="exportGradesCSV()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> ទាញយក CSV</button>
    </div>

    <div class="card">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--success); vertical-align: text-bottom; margin-right: 5px;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> នាំចេញអវត្តមាន (CSV)</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">នាំចេញកំណត់ត្រាអវត្តមានទាំងអស់ជា CSV។</p>
      <button class="btn btn-success" onclick="exportAttendanceCSV()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> ទាញយក CSV</button>
    </div>
  `;
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportJSON() {
  showProgressOverlay('កំពុងទាញយក...', 5, () => {
    const dataStr = JSON.stringify(appData, null, 2);
    const className = appData.settings.className || '7A';
    const filename = `classroom_${className}_backup_${todayStr()}.json`;
    downloadFile(dataStr, filename, 'application/json');
    showToast('✅ នាំចេញ JSON ដោយជោគជ័យ');
  });
}

async function shareJSON() {
  const dataStr = JSON.stringify(appData, null, 2);
  const className = appData.settings.className || '7A';
  const filename = `classroom_${className}_backup_${todayStr()}.json`;

  // ព្យាយាមប្រើ Web Share API (level 2 - ជាមួយឯកសារ)
  try {
    const file = new File([dataStr], filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: `ទិន្នន័យថ្នាក់ទី ${className}`,
        text: `បម្រុងទុកទិន្នន័យថ្នាក់ទី ${className} ថ្ងៃ ${todayStr()}`
      });
      showToast('✅ បានបើកការចែករំលែក');
      return;
    }
  } catch (err) {
    if (err.name === 'AbortError') return; // អ្នកប្រើបោះបង់ការចែករំលែក
    console.warn('File share failed:', err);
  }

  // Fallback ១: ព្យាយាមចែករំលែកជាអត្ថបទ (បើទិន្នន័យតូច) ដោយគ្មានឯកសារ
  // ប៉ុន្តែ JSON អាចធំ ដូច្នេះយើងរំលងទៅ fallback ២

  // Fallback ២: ទាញយកឯកសារធម្មតា (សម្រាប់ desktop browsers)
  downloadFile(dataStr, filename, 'application/json');
  showToast('💾 ឧបករណ៍នេះមិនអាចចែករំលែកផ្ទាល់ — បានទាញយកឯកសារជំនួស', false);
}

function exportStudentsCSV() {
  if (appData.students.length === 0) { showToast('មិនទាន់មានសិស្ស', true); return; }
  const headers = ['អត្តលេខ','ឈ្មោះខ្មែរ','ឈ្មោះអង់គ្លេស','ភេទ','ថ្ងៃកំណើត','មកពីសាលា','ទីលំនៅ','ឈ្មោះឪពុក','មុខរបរឪពុក','ទូរសព្ទឪពុក','ឈ្មោះម្តាយ','មុខរបរម្តាយ','ទូរសព្ទម្តាយ','ទីលំនៅឪពុកម្តាយ'];
  const rows = appData.students.map(s => [
    s.studentId, s.nameKh, s.nameEn, s.gender, s.dob, s.fromSchool, s.address,
    s.parents.fatherName, s.parents.fatherJob, s.parents.fatherPhone,
    s.parents.motherName, s.parents.motherJob, s.parents.motherPhone, s.parents.address
  ]);
  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(c => `"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const className = appData.settings.className || '7A';
  downloadFile(csv, `students_${className}_${todayStr()}.csv`, 'text/csv;charset=utf-8');
  showToast('✅ នាំចេញ CSV ដោយជោគជ័យ');
}

function exportGradesCSV() {
  if (appData.students.length === 0) { showToast('មិនទាន់មានសិស្ស', true); return; }
  const headers = ['អត្តលេខ','ឈ្មោះ','មុខវិជ្ជា','ពិន្ទុអតិបរមា','មេគុណ','ខែ១','ខែ២','ខែ៣','មធ្យម៣ខែ១','ប្រឡងឆមាស១','ពិន្ទុឆមាស១','ខែ៤','ខែ៥','ខែ៦','មធ្យម៣ខែ២','ប្រឡងឆមាស២','ពិន្ទុឆមាស២','ប្រចាំឆ្នាំ'];
  const rows = [];
  appData.students.forEach(s => {
    appData.subjects.forEach(sub => {
      const d = getExamData(s.id, sub.name);
      const avg1 = calcAvg([d.m1, d.m2, d.m3]);
      const avg2 = calcAvg([d.m4, d.m5, d.m6]);
      const sem1Score = (avg1 !== '' && d.sem1 !== '') ? ((parseFloat(avg1) + parseFloat(d.sem1))/2).toFixed(2) : '';
      const sem2Score = (avg2 !== '' && d.sem2 !== '') ? ((parseFloat(avg2) + parseFloat(d.sem2))/2).toFixed(2) : '';
      const yearly = (sem1Score !== '' && sem2Score !== '') ? ((parseFloat(sem1Score) + parseFloat(sem2Score))/2).toFixed(2) : '';
      rows.push([s.studentId, s.nameKh, sub.name, sub.maxScore, sub.coefficient, d.m1, d.m2, d.m3, avg1, d.sem1, sem1Score, d.m4, d.m5, d.m6, avg2, d.sem2, sem2Score, yearly]);
    });
  });
  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(c => `"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const className = appData.settings.className || '7A';
  downloadFile(csv, `grades_${className}_${todayStr()}.csv`, 'text/csv;charset=utf-8');
  showToast('✅ នាំចេញ CSV ដោយជោគជ័យ');
}

function exportAttendanceCSV() {
  const dates = Object.keys(appData.attendance).sort();
  if (dates.length === 0) { showToast('មិនទាន់មានទិន្នន័យអវត្តមាន', true); return; }
  const headers = ['អត្តលេខ','ឈ្មោះ', ...dates];
  const rows = appData.students.map(s => {
    return [s.studentId, s.nameKh, ...dates.map(d => {
      const status = appData.attendance[d]?.[s.id] || '';
      return status === 'absent' ? 'អវត្ត' : status === 'permission' ? 'ច្បាប់' : status === 'present' ? 'មក' : '';
    })];
  });
  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(c => `"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const className = appData.settings.className || '7A';
  downloadFile(csv, `attendance_${className}_${todayStr()}.csv`, 'text/csv;charset=utf-8');
  showToast('✅ នាំចេញ CSV ដោយជោគជ័យ');
}

/* ========================================================
   DATA IMPORT
   ======================================================== */
function renderDataImport() {
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">នាំចូលទិន្នន័យ</h2>
    </div>

    <div class="card" style="border-left: 4px solid var(--warning);">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--danger); vertical-align: text-bottom; margin-right: 5px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ការព្រមាន</h3>
      <p>មុនពេលនាំចូល សូមនាំចេញទិន្នន័យបច្ចុប្បន្នជាមុនសិន (បម្រុងទុក)។ ការនាំចូលនឹងជំនួសទិន្នន័យដែលមានស្រាប់។</p>
    </div>

    <div class="card">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--accent); vertical-align: text-bottom; margin-right: 5px;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg> នាំចូលពី JSON (ពេញលេញ)</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">នាំចូលឯកសារ JSON ដែលនាំចេញពីកម្មវិធីនេះ។</p>
      <input type="file" id="json-file" accept=".json">
      <div style="margin-top: 12px; display: flex; gap: 10px;">
        <button class="btn btn-warning" onclick="importJSON('replace')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg> ជំនួសទាំងអស់</button>
        <button class="btn btn-primary" onclick="importJSON('merge')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> បន្ថែម (រួមបញ្ចូល)</button>
      </div>
    </div>

    <div class="card">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--accent); vertical-align: text-bottom; margin-right: 5px;"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg> នាំចូលបញ្ជីសិស្សពី CSV</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">នាំចូលបញ្ជីសិស្សពី CSV។ ជួរឈរទាមទារ: អត្តលេខ, ឈ្មោះខ្មែរ, ឈ្មោះអង់គ្លេស, ភេទ, ថ្ងៃកំណើត, មកពីសាលា, ទីលំនៅ, ឈ្មោះឪពុក, មុខរបរឪពុក, ទូរសព្ទឪពុក, ឈ្មោះម្តាយ, មុខរបរម្តាយ, ទូរសព្ទម្តាយ, ទីលំនៅឪពុកម្តាយ</p>
      <input type="file" id="csv-file" accept=".csv">
      <div style="margin-top: 12px;">
        <button class="btn btn-success" onclick="importStudentsCSV()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> នាំចូលសិស្ស</button>
      </div>
    </div>
  `;
}

function importJSON(mode) {
  const fileInput = document.getElementById('json-file');
  if (!fileInput.files[0]) { showToast('សូមជ្រើសរើសឯកសារ', true); return; }
  showConfirmModal(mode === 'replace' ? 'ជំនួសទិន្នន័យទាំងអស់? សកម្មភាពនេះមិនអាចត្រឡប់ក្រោយបានទេ!' : 'រួមបញ្ចូលទិន្នន័យ?', () => {
    const reader = new FileReader();
    reader.onload = e => {
      showProgressOverlay('កំពុងនាំចូលទិន្នន័យ...', 5, () => {
        try {
          const imported = JSON.parse(e.target.result);
          // Migrate imported subjects ប្រសិនបើជាទម្រង់ចាស់
          if (imported.subjects) {
            imported.subjects = imported.subjects.map(s => {
              if (typeof s === 'string') return { name: s, maxScore: 100, coefficient: 1 };
              return { name: s.name, maxScore: s.maxScore || 100, coefficient: s.coefficient ?? 1 };
            });
          }
          if (mode === 'replace') {
            appData = {
              students: imported.students || [],
              droppedStudents: imported.droppedStudents || [],
              addresses: imported.addresses || [],   // ✅ ស្តារបញ្ជីទីលំនៅ
              jobs: imported.jobs || [],             // ✅ ស្តារបញ្ជីមុខរបរ
              attendance: imported.attendance || {},
              exams: imported.exams || {},
              subjects: imported.subjects || appData.subjects,
              settings: imported.settings || appData.settings
            };
          } else {
            // merge
            if (imported.students) {
              const existingIds = new Set(appData.students.map(s => s.studentId));
              imported.students.forEach(s => {
                if (!existingIds.has(s.studentId)) appData.students.push(s);
              });
            }
            if (imported.droppedStudents) {
              const existingIds = new Set((appData.droppedStudents || []).map(s => s.studentId));
              appData.droppedStudents = appData.droppedStudents || [];
              imported.droppedStudents.forEach(s => {
                if (!existingIds.has(s.studentId)) appData.droppedStudents.push(s);
              });
            }
            // ✅ merge addresses — បន្ថែមតែធាតុថ្មី
            if (imported.addresses && Array.isArray(imported.addresses)) {
              const existingAddr = new Set(appData.addresses || []);
              imported.addresses.forEach(a => { if (!existingAddr.has(a)) (appData.addresses = appData.addresses || []).push(a); });
            }
            // ✅ merge jobs — បន្ថែមតែធាតុថ្មី
            if (imported.jobs && Array.isArray(imported.jobs)) {
              const existingJobs = new Set(appData.jobs || []);
              imported.jobs.forEach(j => { if (!existingJobs.has(j)) (appData.jobs = appData.jobs || []).push(j); });
            }
            if (imported.attendance) {
              Object.keys(imported.attendance).forEach(d => {
                if (!appData.attendance[d]) appData.attendance[d] = {};
                Object.assign(appData.attendance[d], imported.attendance[d]);
              });
            }
            if (imported.exams) {
              Object.keys(imported.exams).forEach(sid => {
                if (!appData.exams[sid]) appData.exams[sid] = {};
                Object.assign(appData.exams[sid], imported.exams[sid]);
              });
            }
          }
          saveData();
          showToast(`✅ នាំចូល ${appData.students.length} សិស្សដោយជោគជ័យ`);
          setTimeout(() => window.location.reload(), 1000);
        } catch (err) {
          showToast('មានបញ្ហា: ' + err.message, true);
        }
      });
    };
    reader.readAsText(fileInput.files[0]);
  }, { okText: mode === 'replace' ? 'ជំនួសទិន្នន័យ' : 'រួមបញ្ចូល' });
}

function parseCSV(text) {
  // remove BOM
  if (text.charCodeAt(0) === 0xFEFF) text = text.substring(1);
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i+1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (field !== '' || row.length > 0) { row.push(field); rows.push(row); row = []; field = ''; }
        if (c === '\r' && text[i+1] === '\n') i++;
      } else field += c;
    }
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

function importStudentsCSV() {
  const fileInput = document.getElementById('csv-file');
  if (!fileInput.files[0]) { showToast('សូមជ្រើសរើសឯកសារ', true); return; }
  const reader = new FileReader();
  reader.onload = e => {
    showProgressOverlay('កំពុងនាំចូលសិស្ស...', 5, () => {
      try {
        const rows = parseCSV(e.target.result);
        if (rows.length < 2) { showToast('ឯកសារទទេ', true); return; }
        const dataRows = rows.slice(1).filter(r => r.length > 1 && r[0]);
        let added = 0;
        const existingIds = new Set(appData.students.map(s => s.studentId));
        dataRows.forEach(r => {
          if (existingIds.has(r[0])) return;
          appData.students.push({
            id: genId(),
            studentId: r[0] || '',
            nameKh: r[1] || '',
            nameEn: r[2] || '',
            gender: (r[3] === 'ស្រី' ? 'ស្រី' : 'ប្រុស'),
            dob: r[4] || '',
            fromSchool: r[5] || '',
            isRepeater: ['ត្រួតថ្នាក់', '1', 'true', 'yes'].includes(String(r[14] || '').trim().toLowerCase()),
            address: r[6] || '',
            photo: '',
            parents: {
              fatherName: r[7] || '',
              fatherJob: r[8] || '',
              fatherPhone: r[9] || '',
              motherName: r[10] || '',
              motherJob: r[11] || '',
              motherPhone: r[12] || '',
              address: r[13] || ''
            }
          });
          added++;
        });
        saveData();
        showToast(`✅ នាំចូល ${added} សិស្សដោយជោគជ័យ`);
        setTimeout(() => window.location.reload(), 1000);
      } catch (err) {
        showToast('មានបញ្ហា: ' + err.message, true);
      }
    });
  };
  reader.readAsText(fileInput.files[0]);
}

/* ========================================================
   DATA BACKUP/RESET
   ======================================================== */
function renderDataBackup() {
  const dataSize = new Blob([JSON.stringify(appData)]).size;
  const sizeKB = (dataSize / 1024).toFixed(2);
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">បម្រុងទុក/ស្តារ</h2>
    </div>

    <div class="stats-grid">
      <div class="stat-card" style="background: linear-gradient(135deg, #e3f2fd 0%, #bbdefb 100%); color: #0d47a1; border: none; box-shadow: 0 4px 12px rgba(13,71,161,0.15);">
        <div class="stat-label" style="color: #1565c0;">សិស្សសរុប</div>
        <div class="stat-value">${appData.students.length}</div>
      </div>
      <div class="stat-card" style="background: linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%); color: #1b5e20; border: none; box-shadow: 0 4px 12px rgba(27,94,32,0.15);">
        <div class="stat-label" style="color: #2e7d32;">ថ្ងៃកត់ត្រាអវត្តមាន</div>
        <div class="stat-value">${Object.keys(appData.attendance).length}</div>
      </div>
      <div class="stat-card" style="background: linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%); color: #e65100; border: none; box-shadow: 0 4px 12px rgba(230,81,0,0.15);">
        <div class="stat-label" style="color: #ef6c00;">ទំហំទិន្នន័យ</div>
        <div class="stat-value">${sizeKB} KB</div>
      </div>
    </div>

    <div class="card">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--success); vertical-align: text-bottom; margin-right: 5px;"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> បម្រុងទុករហ័ស</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">ទាញយកទិន្នន័យទាំងអស់ជាឯកសារ JSON ដើម្បីបម្រុងទុក។ យើងណែនាំឱ្យបម្រុងទុករៀងរាល់សប្តាហ៍។</p>
      <div style="display: flex; gap: 10px; flex-wrap: wrap;">
        <button class="btn btn-secondary" onclick="exportJSON()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> ទាញយក</button>
      </div>
    </div>

    <div class="card" style="border-left: 4px solid var(--danger);">
      <h3 class="section-title"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--danger); vertical-align: text-bottom; margin-right: 5px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> លុបទិន្នន័យទាំងអស់</h3>
      <p style="color: var(--text-secondary); margin-bottom: 12px;">សកម្មភាពនេះនឹងលុបទិន្នន័យទាំងអស់ (សិស្ស, អវត្តមាន, ពិន្ទុ)។ <strong>មិនអាចត្រឡប់ក្រោយបានទេ!</strong></p>
      <button class="btn btn-danger" onclick="clearAllData()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: text-bottom;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg> លុបទិន្នន័យទាំងអស់</button>
    </div>
  `;
}

function clearAllData() {
  showConfirmModal('តើអ្នកប្រាកដទេថាចង់លុបទិន្នន័យទាំងអស់?', () => {
    showConfirmModal('ការសម្រេចចិត្តចុងក្រោយ! នេះមិនអាចត្រឡប់ក្រោយបានទេ។ បន្ត?', () => {
      appData = {
        students: [],
        droppedStudents: [],
        attendance: {},
        exams: {},
        subjects: appData.subjects,
        settings: appData.settings
      };
      saveData();
      showToast('🗑️ លុបទិន្នន័យទាំងអស់រួចរាល់');
      setTimeout(() => window.location.reload(), 1000);
    }, { okText: 'បន្តលុប', processingText: 'កំពុងលុបទិន្នន័យ...' });
  });
}

// ===== DELETE MY ACCOUNT (លុបគណនីខ្លួនឯងចោលទាំងស្រុង) =====
function deleteMyAccount() {
  const auth = getAuth();
  if (!auth || !auth.username) { showToast('⚠️ សូម Login សិន', true); return; }
  openModal(`
    <div class="modal-header">
      <div class="modal-title"><span class="modal-title-icon" style="background:#fde8e8;color:var(--danger);"><i class="fas fa-exclamation-triangle"></i></span>លុបគណនីចោលទាំងស្រុង</div>
      <button class="close-btn" onclick="closeModal()"><i class="fas fa-times"></i></button>
    </div>
    <div style="padding:4px 0 16px;">
      <div style="background:#fde8e8;border:1px solid var(--danger);border-radius:10px;padding:12px 16px;margin-bottom:16px;color:var(--danger);font-size:0.9rem;">
        <i class="fas fa-triangle-exclamation official-icon" style="color:var(--danger);"></i>សកម្មភាពនេះនឹងលុបគណនី <strong>${escapeHtml(auth.username)}</strong> និងទិន្នន័យសិស្ស/ពិន្ទុ/អវត្តមានទាំងអស់ជាអចិន្ត្រៃយ៍។ វាមិនអាចត្រឡប់ក្រោយវិញបានទេ!
      </div>
      <div class="form-group" style="margin-bottom:16px;">
        <label>បញ្ចូលពាក្យសម្ងាត់របស់អ្នកម្តងទៀត ដើម្បីបញ្ជាក់ *</label>
        <input type="password" id="delete-account-password" placeholder="ពាក្យសម្ងាត់..." style="width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;font-family:inherit;"
          onkeydown="if(event.key==='Enter'){event.preventDefault();confirmDeleteMyAccount();}">
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-secondary btn-anim" onclick="closeModal()"><i class="fas fa-ban"></i> បោះបង់</button>
        <button type="button" class="btn btn-danger btn-anim" onclick="confirmDeleteMyAccount()"><i class="fas fa-trash-alt"></i> លុបគណនីជាអចិន្ត្រៃយ៍</button>
      </div>
    </div>
  `);
  setTimeout(() => document.getElementById('delete-account-password')?.focus(), 50);
}

async function confirmDeleteMyAccount() {
  const auth = getAuth();
  if (!auth || !auth.username) { showToast('⚠️ សូម Login សិន', true); return; }
  const pwInput = document.getElementById('delete-account-password');
  const password = pwInput ? pwInput.value : '';
  if (!password) { showToast('⚠️ សូមបញ្ចូលពាក្យសម្ងាត់', true); return; }

  const passwordHash = await hashPassword(password);
  if (passwordHash !== auth.passwordHash) {
    showToast('❌ ពាក្យសម្ងាត់មិនត្រឹមត្រូវ', true);
    return;
  }

  closeModal();
  showProgressOverlay('កំពុងលុបគណនី...', 8, async () => {
    try {
      const res = await fetchWithTimeout('/api/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash }),
        timeout: 10000
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        localStorage.removeItem(getStorageKey());
        localStorage.removeItem(AUTH_KEY);
        showToast('✅ គណនីត្រូវបានលុបចោលដោយជោគជ័យ');
        setTimeout(() => window.location.reload(), 1200);
      } else {
        showToast('❌ ' + (data.error || 'មិនអាចលុបគណនីបានទេ'), true);
      }
    } catch (err) {
      showToast('❌ បញ្ហាបណ្តាញ៖ ' + err.message, true);
    }
  });
}

/* ========================================================
   SETTINGS PAGE & CLICKABLE SCHOOL LOGO
   ======================================================== */
function triggerSidebarLogoUpload() {
  const input = document.getElementById('sidebar-logo-upload');
  if (input) input.click();
}

function applyCustomSchoolLogo() {
  const customLogo = (appData && appData.settings && appData.settings.schoolLogo) || localStorage.getItem('classroom_custom_logo') || '';
  const src = customLogo || 'Logo.png';
  const sidebarImg = document.getElementById('sidebar-logo-img');
  if (sidebarImg) sidebarImg.src = src;
  document.querySelectorAll('.auth-logo img').forEach(img => { img.src = src; });
}

function handleSidebarLogoChange(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('សូមជ្រើសរើសឯកសាររូបភាពប៉ុណ្ណោះ (PNG, JPG, WEBP)', true);
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const maxDim = 360;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      // Use PNG to preserve transparent background cleanly
      const dataUrl = canvas.toDataURL('image/png');
      if (!appData.settings) appData.settings = {};
      appData.settings.schoolLogo = dataUrl;
      try { localStorage.setItem('classroom_custom_logo', dataUrl); } catch (err) {}
      applyCustomSchoolLogo();
      saveData();
      showToast('បានផ្លាស់ប្តូររូបសញ្ញាសាលាដោយជោគជ័យ');
      input.value = '';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function updateSidebarLabels() {
  const school = (appData && appData.settings && appData.settings.schoolName) || 'SMS-Attendance';
  const appTitle = (appData && appData.settings && appData.settings.appTitle) || 'SMS-Attendance';

  const schoolTitleEl = document.getElementById('sidebar-school-title');
  if (schoolTitleEl) {
    schoolTitleEl.textContent = school;
  }
  document.title = appTitle;
  document.querySelectorAll('.auth-title').forEach(el => { el.textContent = appTitle; });

  // Apply saved theme & custom colors from account data if present
  if (appData && appData.settings) {
    if (appData.settings.theme && THEMES[appData.settings.theme]) {
      setTheme(appData.settings.theme, !!appData.settings.customColors);
    }
    if (appData.settings.customColors) {
      applyCustomColors(appData.settings.customColors, false);
    }
  }

  // Ensure any legacy class-selector element is removed
  const oldSelector = document.getElementById('sidebar-class-selector-wrapper');
  if (oldSelector) oldSelector.remove();

  // Apply custom school logo if configured
  applyCustomSchoolLogo();

  const auth = getAuth();

  // Hide users-management tab if user is not admin

  // ស្ដារ​ម៉ឺនុយ​ចំហៀង​ឲ្យ​ដូច​ដើម​សិន (លុប​ការ​លាក់​ដែល monitor mode បាន​ធ្វើ)
  // ដោយ​សារ logout/login មិន reload page ត្រូវ​សម្អាត DOM ដែល monitor កែ ដើម្បី​កុំ​ឲ្យ​គ្រូ​ឃើញ​ម៉ឺនុយ​ខ្វះ
  document.querySelectorAll('.nav-menu > .nav-item').forEach(item => {
    if (item.closest('.nav-logout-wrapper')) return;
    item.style.display = '';
  });
  document.querySelectorAll('.nav-menu .sub-link').forEach(link => { link.style.display = ''; });
  ['nav-exam', 'nav-attendance'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  });

  const usersTab = document.querySelector('[data-page="users-management"]');
  if (usersTab) {
    if (auth && (auth.role === 'admin' || auth.role === 'superadmin')) {
      usersTab.style.display = '';
    } else {
      usersTab.style.display = 'none';
    }
  }

  // Hide dropped students tab if there are no dropped students
  const droppedTab = document.querySelector('[data-page="students-dropped"]');
  if (droppedTab) {
    if (!appData.droppedStudents || appData.droppedStudents.length === 0) {
      droppedTab.style.display = 'none';
    } else {
      droppedTab.style.display = '';
    }
  }

  // Always show all core SMS-Attendance menus (Students, QR Cards, Attendance/QR+GPS, Exams/Score-Link, Results)
  // even on brand-new accounts with 0 students so no feature ever disappears on another device.
  const studentsListTab = document.querySelector('[data-page="students-list"]');
  const printTab = document.querySelector('[data-page="students-print"]');
  const ageStatsTab = document.querySelector('[data-page="students-age-stats"]');
  const cardsTab = document.querySelector('[data-page="students-cards"]');
  const navAttendance = document.getElementById('nav-attendance');
  const navExam = document.getElementById('nav-exam');
  const navResult = document.getElementById('nav-result');

  if (studentsListTab) {
    studentsListTab.innerHTML = `<span class="sub-icon"><svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg></span>បញ្ជីសិស្ស`;
    studentsListTab.style.color = '';
  }
  if (printTab) printTab.style.display = '';
  if (ageStatsTab) ageStatsTab.style.display = '';
  if (cardsTab) cardsTab.style.display = '';
  if (navAttendance) navAttendance.style.display = '';
  if (navExam) navExam.style.display = '';
  if (navResult) navResult.style.display = '';

  // អនុវត្ត​ការ​បង្ហាញ/លាក់ menu តាម role (ត្រូវ​នៅ​ចុង​ក្រោយ ដើម្បី​សរសេរ​ជាន់​លើ)
  applyRoleMenuVisibility();
}

function switchClassScope(username) {
  if (username) {
    localStorage.setItem('target_class_username', username);
  } else {
    localStorage.removeItem('target_class_username');
  }
  showProgressOverlay('កំពុងផ្លាស់ប្តូរថ្នាក់...', 5, async () => {
    appData = {
      settings: { className: '៧A', teacherName: '', teacherGender: 'ប្រុស' },
      students: [],
      subjects: [],
      scores: {},
      attendance: {},
      periodLocks: {}
    };
    await loadData();
    updateSidebarLabels();
    navigate('dashboard');
    showToast('✅ បានផ្លាស់ប្តូរស្កូបថ្នាក់ដោយជោគជ័យ');
  });
}

// បង្ហាញ/លាក់ menu តាម role៖
//  - monitor (ប្រធានថ្នាក់)៖ បង្ហាញ​តែ​ម៉ឺនុយ​ប្រឡង (បញ្ចូល​ពិន្ទុ ខែ + ឆមាស១ + ឆមាស២)
//  - គ្រូ (user/admin)៖ បង្ហាញ tab "ប្រធានថ្នាក់" (លាក់​ចំពោះ monitor)
function applyRoleMenuVisibility() {
  const auth = getAuth();
  const role = auth && auth.role;

  // សម្គាល់ body ជា role-monitor ដើម្បី​ឲ្យ CSS លាក់​ប៊ូតុង​សកម្មភាព (print/rank/excel/clear)
  document.body.classList.toggle('role-monitor', role === 'monitor');

  // tab "ប្រធានថ្នាក់" — សម្រាប់​គ្រូ​ប៉ុណ្ណោះ
  const monitorTab = document.querySelector('[data-page="monitor-management"]');
  if (monitorTab) {
    const li = monitorTab.closest('.nav-item') || monitorTab;
    li.style.display = (role === 'monitor') ? 'none' : '';
  }

  if (role !== 'monitor') return;

  // ============ MONITOR MODE ============
  // លាក់​គ្រប់ nav-item កម្រិត​កំពូល លើកលែង​តែ​ម៉ឺនុយ​ដែល​អនុញ្ញាត (ប្រឡង + អវត្តមាន)
  const navExam = document.getElementById('nav-exam');
  const navAttendance = document.getElementById('nav-attendance');
  const shownMenus = new Set([navExam, navAttendance].filter(Boolean));
  document.querySelectorAll('.nav-menu > .nav-item').forEach(item => {
    if (item.closest('.nav-logout-wrapper')) return; // រក្សា​ប៊ូតុង​ចាកចេញ​ឲ្យ​នៅ​បង្ហាញ
    item.style.display = shownMenus.has(item) ? '' : 'none';
  });

  // helper៖ បង្ហាញ​ម៉ឺនុយ​ដែល​អនុញ្ញាត ព្រម​ទាំង​បើក submenu ស្រាប់ ហើយ​បង្ហាញ​តែ sub-link ដែល​អនុញ្ញាត
  function showMenuWithAllowedLinks(navEl, allowedPages) {
    if (!navEl) return;
    navEl.style.display = '';
    navEl.classList.add('open');
    navEl.querySelectorAll('.sub-link').forEach(link => {
      link.style.display = allowedPages.has(link.dataset.page) ? '' : 'none';
    });
  }

  // ម៉ឺនុយ​ប្រឡង៖ បញ្ចូល​ពិន្ទុ ខែ + ឆមាស១ + ឆមាស២
  showMenuWithAllowedLinks(navExam, new Set(['exam-monthly', 'exam-semester1', 'exam-semester2']));
  // ម៉ឺនុយ​អវត្តមាន៖ អវត្តមាន​ប្រចាំថ្ងៃ​ប៉ុណ្ណោះ
  showMenuWithAllowedLinks(navAttendance, new Set(['attendance-daily']));
}

function renderSettings() {
  const s = appData.settings;
  const semDef = defaultSemesterMonths(s.schoolYear); // ខែ​ឆមាស​លំនាំដើម​តាម​ឆ្នាំ​សិក្សា
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title"><i class="fas fa-gear official-icon" style="color:var(--accent);"></i>ការកំណត់</h2>
      <div class="page-actions">
        <button type="button" class="btn btn-secondary" onclick="openListsModal('addr')"><i class="fas fa-location-dot official-icon"></i>បញ្ជីទីលំនៅ</button>
        <button type="button" class="btn btn-secondary" onclick="openListsModal('job')"><i class="fas fa-briefcase official-icon"></i>បញ្ជីមុខរបរ</button>
      </div>
    </div>

    <form id="settings-form" onsubmit="event.preventDefault(); saveSettings();">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 24px; align-items: start;">

        <!-- Left Column -->
        <div style="display: flex; flex-direction: column; gap: 24px;">
        <div class="card" style="margin: 0;">
          <h3 class="section-title">ព័ត៌មានអ្នកគ្រប់គ្រង</h3>
          <div class="form-grid">
            <div class="form-group">
              <label>ឈ្មោះអ្នកគ្រប់គ្រង *</label>
              <input type="text" name="teacherName" value="${escapeHtml(s.teacherName || '')}" placeholder="ឧ. វីធេ" required>
            </div>
            <div class="form-group">
              <label>ភេទ *</label>
              <select name="teacherGender" required>
                <option value="ប្រុស" ${s.teacherGender === 'ប្រុស' ? 'selected' : ''}>ប្រុស</option>
                <option value="ស្រី" ${s.teacherGender === 'ស្រី' ? 'selected' : ''}>ស្រី</option>
              </select>
            </div>
            <div class="form-group">
              <label>ឈ្មោះសាលា</label>
              <input type="text" name="schoolName" value="${escapeHtml(s.schoolName || '')}" placeholder="ឧ. អនុវិទ្យាល័យ ៧ មករា">
            </div>
            <div class="form-group">
              <label>ឈ្មោះប្រព័ន្ធ (ចំណងជើងកម្មវិធី)</label>
              <input type="text" name="appTitle" value="${escapeHtml(s.appTitle || 'កម្មវិធីគ្រប់គ្រងថ្នាក់រៀន')}" placeholder="ឧ. កម្មវិធីគ្រប់គ្រងថ្នាក់រៀន">
            </div>
          </div>

          <div style="margin-top: 16px; padding: 12px 14px; background: var(--bg-primary); border: 1px solid var(--border); border-radius: 10px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <img src="${escapeHtml(s.schoolLogo || localStorage.getItem('classroom_custom_logo') || 'Logo.png')}" alt="School Logo" style="width: 48px; height: 48px; object-fit: contain;">
              <div>
                <div style="font-weight: 700; font-size: 0.88rem; color: var(--text-primary);">រូបសញ្ញាសាលារៀន (Logo)</div>
                <div style="font-size: 0.76rem; color: var(--text-secondary);">ចុចប៊ូតុង ឬចុចលើ Logo នៅ Sidebar ដើម្បីផ្លាស់ប្តូរ</div>
              </div>
            </div>
            <div style="display: flex; gap: 8px;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="triggerSidebarLogoUpload()"><i class="fas fa-upload official-icon"></i>ប្ដូរ Logo</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="resetSchoolLogo()"><i class="fas fa-rotate-left official-icon"></i>ដើម</button>
            </div>
          </div>

          <h3 class="section-title" style="margin-top: 24px;">ព័ត៌មានថ្នាក់រៀន</h3>
          <div class="form-grid">
            <div class="form-group">
              <label>ថ្នាក់ទី *</label>
              <select name="classGrade" required>${classGradeOptionsHtml(splitClassName(s.className).grade)}</select>
            </div>
            <div class="form-group">
              <label>ប្រភេទថ្នាក់ *</label>
              <select name="classSection" required>${classSectionOptionsHtml(splitClassName(s.className).section)}</select>
            </div>
            <div class="form-group">
              <label>ឆ្នាំសិក្សា *</label>
              <select name="schoolYear" required onchange="syncSemesterMonths(this.value)">${schoolYearOptionsHtml(s.schoolYear)}</select>
            </div>
          </div>
          <h3 class="section-title" style="margin-top: 24px;">កំណត់ខែនៃឆមាស (សម្រាប់សរុបអវត្តមាន)</h3>
          <div class="form-grid">
            <div class="form-group">
              <label>ឆមាសទី ១ — ខែចាប់ផ្តើម</label>
              <input type="month" name="sem1Start" value="${escapeHtml(s.sem1Start || semDef.sem1Start)}">
            </div>
            <div class="form-group">
              <label>ឆមាសទី ១ — ខែបញ្ចប់</label>
              <input type="month" name="sem1End" value="${escapeHtml(s.sem1End || semDef.sem1End)}">
            </div>
            <div class="form-group">
              <label>ឆមាសទី ២ — ខែចាប់ផ្តើម</label>
              <input type="month" name="sem2Start" value="${escapeHtml(s.sem2Start || semDef.sem2Start)}">
            </div>
            <div class="form-group">
              <label>ឆមាសទី ២ — ខែបញ្ចប់</label>
              <input type="month" name="sem2End" value="${escapeHtml(s.sem2End || semDef.sem2End)}">
            </div>
          </div>
        </div>
        </div>

        <!-- Right Column -->
        <div style="display: flex; flex-direction: column; gap: 24px;">
        <div class="card" style="margin: 0;">
          <h3 class="section-title">ព័ត៌មានសម្រាប់ឯកសារផ្លូវការ (ព្រីនចំណាត់ថ្នាក់)</h3>
          <div class="form-grid">
            <div class="form-group">
              <label>មន្ទីរ</label>
              <input type="text" name="departmentName" value="${escapeHtml(s.departmentName || '')}" placeholder="ឧ. មន្ទីរអប់រំ យុវជន និងកីឡា">
            </div>
            <div class="form-group">
              <label>ខេត្ត/រាជធានី</label>
              <select name="provinceName">${provinceOptionsHtml(s.provinceName)}</select>
            </div>
            <div class="form-group">
              <label>ឈ្មោះនាយកសាលា</label>
              <input type="text" name="principalName" value="${escapeHtml(s.principalName || '')}" placeholder="ឧ. វីធេ">
            </div>
          </div>
        </div>

        <div class="card" style="margin: 0;">
        <h3 class="section-title"><i class="fas fa-palette official-icon" style="color:var(--accent);"></i>ជ្រើសរើស Theme ពណ៌សាលារៀន</h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 10px; margin-top: 12px;">
          <div class="theme-option ${document.documentElement.getAttribute('data-theme') === 'classic' ? 'active' : ''}" data-theme-val="classic" onclick="setTheme('classic', false, true)" style="justify-content: flex-start; padding: 11px 12px; border: 1px solid var(--border);">
            <span class="theme-dot" style="background: linear-gradient(135deg, #1E3A8A 50%, #3B82F6 50%);"></span>
            <span style="font-size:0.84rem;"><strong>ស្តង់ដារវិជ្ជាជីវៈ</strong></span>
          </div>
          <div class="theme-option ${document.documentElement.getAttribute('data-theme') === 'modern' ? 'active' : ''}" data-theme-val="modern" onclick="setTheme('modern', false, true)" style="justify-content: flex-start; padding: 11px 12px; border: 1px solid var(--border);">
            <span class="theme-dot" style="background: linear-gradient(135deg, #0F766E 50%, #10B981 50%);"></span>
            <span style="font-size:0.84rem;"><strong>ទំនើបស្រស់ស្រាយ</strong></span>
          </div>
          <div class="theme-option ${(document.documentElement.getAttribute('data-theme') === 'academic' || document.documentElement.getAttribute('data-theme') === 'warm') ? 'active' : ''}" data-theme-val="academic" onclick="setTheme('academic', false, true)" style="justify-content: flex-start; padding: 11px 12px; border: 1px solid var(--border);">
            <span class="theme-dot" style="background: linear-gradient(135deg, #1E293B 50%, #3B6CA8 50%);"></span>
            <span style="font-size:0.84rem;"><strong>សិក្សាធិការថ្លៃថ្នូរ</strong></span>
          </div>
          <div class="theme-option ${document.documentElement.getAttribute('data-theme') === 'forest' ? 'active' : ''}" data-theme-val="forest" onclick="setTheme('forest', false, true)" style="justify-content: flex-start; padding: 11px 12px; border: 1px solid var(--border);">
            <span class="theme-dot" style="background: linear-gradient(135deg, #1f3d2a 50%, #7ab590 50%);"></span>
            <span style="font-size:0.84rem;">បៃតងធម្មជាតិ</span>
          </div>
          <div class="theme-option ${document.documentElement.getAttribute('data-theme') === 'coffee' ? 'active' : ''}" data-theme-val="coffee" onclick="setTheme('coffee', false, true)" style="justify-content: flex-start; padding: 11px 12px; border: 1px solid var(--border);">
            <span class="theme-dot" style="background: linear-gradient(135deg, #3d2817 50%, #d4a87a 50%);"></span>
            <span style="font-size:0.84rem;">កាហ្វេកក់ក្ដៅ</span>
          </div>
          <div class="theme-option ${document.documentElement.getAttribute('data-theme') === 'dark' ? 'active' : ''}" data-theme-val="dark" onclick="setTheme('dark', false, true)" style="justify-content: flex-start; padding: 11px 12px; border: 1px solid var(--border);">
            <span class="theme-dot" style="background: linear-gradient(135deg, #12141a 50%, #5b9fde 50%);"></span>
            <span style="font-size:0.84rem;">ងងឹត (Dark)</span>
          </div>
        </div>

        <!-- Custom Color Picker Section -->
        ${(() => {
          const cs = getComputedStyle(document.documentElement);
          const pickHex = (v, fb) => { const x = (cs.getPropertyValue(v) || '').trim(); return /^#[0-9a-f]{6}$/i.test(x) ? x : fb; };
          const cc = s.customColors || {};
          const cPrimary = cc.primary || pickHex('--bg-sidebar', '#1E3A8A');
          const cSecondary = cc.secondary || pickHex('--accent', '#3B82F6');
          const cAccent = cc.accent || pickHex('--warning', '#F59E0B');
          const cBg = cc.background || pickHex('--bg-primary', '#F8FAFC');
          const cText = cc.text || pickHex('--text-primary', '#1E293B');
          return `
          <div style="margin-top: 18px; padding-top: 16px; border-top: 1px dashed var(--border);">
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom: 12px; flex-wrap:wrap; gap:8px;">
              <h4 style="margin:0; font-size:0.9rem; color:var(--text-primary);"><i class="fas fa-sliders official-icon" style="color:var(--accent);"></i>កំណត់ពណ៌ផ្ទាល់ខ្លួនតាមចិត្ត (Custom Colors)</h4>
              <button type="button" class="btn btn-secondary btn-sm" onclick="resetCustomColors()" style="font-size:0.78rem; padding:4px 10px;"><i class="fas fa-rotate-left official-icon"></i>កំណត់ឡើងវិញ</button>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px;">
              <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; cursor:pointer; font-size:0.8rem;">
                <input type="color" id="cp-primary" value="${cPrimary}" oninput="onCustomColorInput()" style="width:30px; height:30px; border:none; background:none; cursor:pointer; padding:0;">
                <div><div style="font-weight:600;">ពណ៌គោល / Sidebar</div><code id="cp-primary-hex" style="font-size:0.72rem;color:var(--text-secondary);">${cPrimary.toUpperCase()}</code></div>
              </label>
              <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; cursor:pointer; font-size:0.8rem;">
                <input type="color" id="cp-secondary" value="${cSecondary}" oninput="onCustomColorInput()" style="width:30px; height:30px; border:none; background:none; cursor:pointer; padding:0;">
                <div><div style="font-weight:600;">ប៊ូតុង / Active</div><code id="cp-secondary-hex" style="font-size:0.72rem;color:var(--text-secondary);">${cSecondary.toUpperCase()}</code></div>
              </label>
              <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; cursor:pointer; font-size:0.8rem;">
                <input type="color" id="cp-accent" value="${cAccent}" oninput="onCustomColorInput()" style="width:30px; height:30px; border:none; background:none; cursor:pointer; padding:0;">
                <div><div style="font-weight:600;">ពណ៌រំលេច</div><code id="cp-accent-hex" style="font-size:0.72rem;color:var(--text-secondary);">${cAccent.toUpperCase()}</code></div>
              </label>
              <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; cursor:pointer; font-size:0.8rem;">
                <input type="color" id="cp-bg" value="${cBg}" oninput="onCustomColorInput()" style="width:30px; height:30px; border:none; background:none; cursor:pointer; padding:0;">
                <div><div style="font-weight:600;">ផ្ទៃខាងក្រោយ</div><code id="cp-bg-hex" style="font-size:0.72rem;color:var(--text-secondary);">${cBg.toUpperCase()}</code></div>
              </label>
              <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; background:var(--bg-primary); border:1px solid var(--border); border-radius:8px; cursor:pointer; font-size:0.8rem;">
                <input type="color" id="cp-text" value="${cText}" oninput="onCustomColorInput()" style="width:30px; height:30px; border:none; background:none; cursor:pointer; padding:0;">
                <div><div style="font-weight:600;">ពណ៌អក្សរ</div><code id="cp-text-hex" style="font-size:0.72rem;color:var(--text-secondary);">${cText.toUpperCase()}</code></div>
              </label>
            </div>
          </div>`;
        })()}

        <div style="display: flex; gap: 10px; justify-content: flex-end; margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--border);">
          <button type="button" class="btn btn-secondary" style="display:inline-flex; align-items:center; gap:6px;" onclick="navigate('dashboard')">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg> បោះបង់
          </button>
          <button type="submit" class="btn btn-primary" style="display:inline-flex; align-items:center; gap:6px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> រក្សាទុក
          </button>
        </div>
        </div>

        <div class="card" style="margin: 0; border-left: 4px solid var(--danger);">
          <h3 class="section-title text-danger">សុវត្ថិភាព និងការគ្រប់គ្រងគណនី</h3>
          <p style="color: var(--text-secondary); font-size: 13px; margin-bottom: 12px;">
            បញ្ជាក់៖ ការលុបគណនីនេះនឹងលុបទិន្នន័យសិស្ស និងពិន្ទុទាំងអស់នៅក្នុងគណនីនេះ។ វាមិនអាចត្រឡប់វិញបានទេ!
          </p>
          <button type="button" class="btn btn-danger" onclick="deleteMyAccount()">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle;margin-right:5px;"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2-2v2"/></svg>
            លុបគណនីនេះចោលទាំងស្រុង (Delete Account)
          </button>
        </div>
        </div>
      </div>
    </form>

  `;
}

function saveSettings() {
  const form = document.getElementById('settings-form');
  const data = new FormData(form);
  appData.settings.teacherName = (data.get('teacherName') || '').trim();
  appData.settings.teacherGender = data.get('teacherGender') || 'ប្រុស';
  appData.settings.schoolName = (data.get('schoolName') || '').trim();
  appData.settings.appTitle = (data.get('appTitle') || '').trim() || 'SMS-Attendance';
  appData.settings.theme = document.documentElement.getAttribute('data-theme') || 'classic';
  appData.settings.departmentName = (data.get('departmentName') || '').trim();
  appData.settings.provinceName = (data.get('provinceName') || '').trim();
  appData.settings.principalName = (data.get('principalName') || '').trim();
  appData.settings.className = ((data.get('classGrade') || '') + (data.get('classSection') || '')).trim();
  appData.settings.schoolYear = (data.get('schoolYear') || '').trim();
  appData.settings.sem1Start = data.get('sem1Start') || '';
  appData.settings.sem1End = data.get('sem1End') || '';
  appData.settings.sem2Start = data.get('sem2Start') || '';
  appData.settings.sem2End = data.get('sem2End') || '';
  showProgressOverlay('កំពុងរក្សាទុក...', 5, () => {
    saveData();
    updateSidebarLabels();
    showToast('✅ រក្សាទុកការកំណត់ដោយជោគជ័យ');
    renderSettings(); // refresh preview
  });
}

/* ========================================================
   SETTINGS - MANAGE ADDRESS & JOB LISTS
   ======================================================== */
// រូបតំណាង Font Awesome ទំនើប សម្រាប់ប៊ូតុង បន្ថែម / រក្សាទុក / បិទ
const ICO_PLUS = '<i class="fas fa-plus-circle"></i>';
const ICO_SAVE = '<i class="fas fa-save"></i>';
const ICO_CLOSE = '<i class="fas fa-times-circle"></i>';

// បង្កើត​ខ្លឹមសារ​បញ្ជី (type = 'addr' ឬ 'job')
function listsInnerHtml(type) {
  const isAddr = type === 'addr';
  const arr = isAddr ? (appData.addresses || []) : (appData.jobs || []);
  const title = isAddr ? '<i class="fas fa-location-dot official-icon"></i>ទីលំនៅ' : '<i class="fas fa-briefcase official-icon"></i>មុខរបរ';
  const placeholder = isAddr ? 'ឧ. ភូមិស្វាយ ខ.ស្វាយរៀង' : 'ឧ. កសិករ, មន្ត្រីរាជការ...';
  const newId = isAddr ? 'new-addr-input' : 'new-job-input';
  const containerId = isAddr ? 'addr-list-container' : 'job-list-container';

  const items = arr.length === 0
    ? `<div style="color:var(--text-secondary);font-size:0.9rem;padding:8px 0;">គ្មានទិន្នន័យ</div>`
    : arr.map((v, i) => `
        <div class="list-manage-row" id="${type}-row-${i}">
          <input type="text" class="list-manage-input" value="${escapeHtml(v)}"
            onchange="updateListItem('${type}', ${i}, this.value)">
          <button type="button" class="btn-list-del" onclick="deleteListItem('${type}', ${i})" title="លុប"><i class="fas fa-trash-alt"></i></button>
        </div>`).join('');

  return `
    <div class="card" style="margin:0;">
      <h3 class="section-title">${title}</h3>
      <div id="${containerId}">${items}</div>
      <div class="list-add-row" style="margin-top:14px;">
        <input type="text" id="${newId}" class="list-manage-input" placeholder="${placeholder}"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addListItem('${type}');}">
        <button type="button" class="btn btn-primary btn-sm" onclick="addListItem('${type}')">${ICO_PLUS} បន្ថែម</button>
      </div>
    </div>
  `;
}

// បើក pop up បញ្ជី (ទីលំនៅ ឬ មុខរបរ ផ្សេងគ្នា)
function openListsModal(type) {
  type = (type === 'job') ? 'job' : 'addr'; // លំនាំ​ដើម = ទីលំនៅ
  window._currentListType = type;
  const heading = type === 'addr' ? '<i class="fas fa-location-dot official-icon"></i>គ្រប់គ្រងបញ្ជីទីលំនៅ' : '<i class="fas fa-briefcase official-icon"></i>គ្រប់គ្រងបញ្ជីមុខរបរ';
  openModal(`
    <div class="modal-header">
      <div class="modal-title">${heading}</div>
      <button class="close-btn" onclick="closeListsModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div id="lists-modal-body" data-list-type="${type}">${listsInnerHtml(type)}</div>
    <div class="modal-footer">
      <button type="button" class="btn btn-success" onclick="saveListsAndRefresh()">${ICO_SAVE} រក្សាទុក</button>
      <button type="button" class="btn btn-secondary" onclick="closeListsModal()">${ICO_CLOSE} បិទ</button>
    </div>
  `);
}

// បិទ pop up បញ្ជី — ផ្ទុក​ឡើង​វិញ​នូវ combo box ​ក្នុង​ទម្រង់​សិស្ស (បើ​មាន)
function closeListsModal() {
  saveListsAndRefresh(true); // រក្សាទុក​ស្ងាត់​មុន​បិទ
  closeModal();
  window._currentListType = undefined;
  // បើ​ទម្រង់​សិស្ស​កំពុង​បើក (បាន​ផ្អាក​ទុក) → បើក​ឡើង​វិញ
  if (window._pendingStudentForm !== undefined) {
    const pending = window._pendingStudentForm;
    window._pendingStudentForm = undefined;
    openStudentModal(pending);
  }
}

// ផ្ទុក​ឡើង​វិញ​ផ្នែក​ខាង​ក្នុង​នៃ pop up បញ្ជី (ប្រើ​ក្រោយ​បន្ថែម/លុប)
function refreshListsModalBody() {
  const body = document.getElementById('lists-modal-body');
  if (body) body.innerHTML = listsInnerHtml(body.dataset.listType || 'addr');
}

function renderSettingsLists() {
  // ផ្ទុក​ជា pop up ជំនួស​ទំព័រ​ដាច់​ដោយ​ឡែក (លំនាំ​ដើម = ទីលំនៅ)
  navigate('settings');
  openListsModal('addr');
}


function addListItem(type) {
  const inputId = type === 'addr' ? 'new-addr-input' : 'new-job-input';
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const val = inp.value.trim();
  if (!val) { showToast('⚠️ សូមវាយបញ្ចូលតម្លៃ', true); return; }
  const arr = type === 'addr' ? (appData.addresses || []) : (appData.jobs || []);
  if (arr.includes(val)) { showToast('⚠️ មានស្រាប់ហើយ', true); return; }
  arr.push(val);
  if (type === 'addr') appData.addresses = arr; else appData.jobs = arr;
  inp.value = '';
  saveData();
  refreshListsModalBody();
  showToast('✅ បន្ថែមដោយជោគជ័យ');
}

function updateListItem(type, idx, val) {
  const arr = type === 'addr' ? (appData.addresses || []) : (appData.jobs || []);
  arr[idx] = val.trim();
  if (type === 'addr') appData.addresses = arr; else appData.jobs = arr;
  // don't save yet — user clicks 💾
}

function deleteListItem(type, idx) {
  const arr = type === 'addr' ? (appData.addresses || []) : (appData.jobs || []);
  const val = arr[idx];
  showConfirmModal(`លុប "${val}" មែនទេ?`, () => {
    arr.splice(idx, 1);
    if (type === 'addr') appData.addresses = arr; else appData.jobs = arr;
    saveData();
    refreshListsModalBody();
    showToast('🗑️ លុបដោយជោគជ័យ');
  });
}

function saveListsAndRefresh(silent) {
  // collect current input values
  ['addr','job'].forEach(type => {
    const container = document.getElementById(type === 'addr' ? 'addr-list-container' : 'job-list-container');
    if (!container) return;
    const inputs = container.querySelectorAll('.list-manage-input');
    const arr = [];
    inputs.forEach(inp => { const v = inp.value.trim(); if (v) arr.push(v); });
    if (type === 'addr') appData.addresses = arr; else appData.jobs = arr;
  });
  if (silent) {
    saveData();
    return;
  }
  showProgressOverlay('កំពុងរក្សាទុក...', 5, () => {
    saveData();
    showToast('✅ រក្សាទុកដោយជោគជ័យ');
  });
}

/* ========================================================
   ABOUT PAGE
   ======================================================== */
const ABOUT_PHOTO = '/vthe_dev.jpg';
const ABOUT_HISTORY = ["Coding & Database ព្រមទាំង STEM នៅក្នុងសាលា ២០២៤", "គ្រូបង្ហាត់កុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០២៤", "គ្រូបង្ហាត់កុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០២៣", "ជំនួយការកុំព្យូទ័រ លគ.ខប ស្វាយរៀង ២០២៣", "គ្រូបង្ហាត់កុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០២២", "អ្នកបច្ចេកទេសកុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០២២", "ជំនួយការបច្ចេកទេសកុំព្យូទ័រ គ.ទ.ប គ.ជ.ប ២០២១", "ជំនួយការបច្ចេកទេសកុំព្យូទ័រ គ.ទ.ប គ.ជ.ប ២០២០", "អ្នកបច្ចេកទេសកុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០១៩", "គ្រូបង្ហាត់កុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០១៨", "គ្រូបង្ហាត់ទ្រឹស្តី ល.ខ.ប ស្វាយរៀង ២០២៨", "គ្រូបង្ហាត់កុំព្យូទ័រ ល.ខ.ប ស្វាយរៀង ២០១៧", "សមាជិកទទួលបន្ទុកផ្នែករដ្ឋបាល គឃ.សប ២០១៧", "សមាជិកទទួលបន្ទុកផ្នែករដ្ឋបាល គឃ.សប ២០១៣", "សមាជិកទទួលបន្ទុកផ្នែករដ្ឋបាល គឃ.សប ២០១២"];
function renderAbout() {
  openModal(`
    <style>
      .dev-container {
          margin: 0;
          padding: 20px 0;
          display: flex;
          align-items: center;
          justify-content: center;  
          font-family: 'Noto Serif Khmer', sans-serif;
      }
      .dev-container .card {
          position: relative;
          cursor: pointer;
          background: transparent;
          border: none;
          box-shadow: none;
          padding: 0;
          margin: 0;
      }
      .dev-container .card .slide {
          width: 340px;
          height: 220px;
          transition: 0.5s;
          background: var(--bg-secondary);
      }
      .dev-container .card .slide.slide1 {
          position: relative;
          display: flex;
          justify-content: center;
          align-items: center;
          z-index: 1;
          transition: .7s;
          transform: translateY(110px);
          background: var(--accent);
          border-radius: 16px;
          box-shadow: 0 10px 20px rgba(0,0,0,0.25);
      }
      .dev-container .card:hover .slide.slide1 {
          transform: translateY(0px);
          border-radius: 16px 16px 0 0;
          box-shadow: none;
      }
      .dev-container .card .slide.slide2 {
          position: relative;
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
          padding: 25px 20px;
          box-sizing: border-box;
          transition: .8s;
          transform: translateY(-110px);
          box-shadow: 0 20px 40px rgba(0,0,0,0.35);
          border-radius: 16px;
          z-index: 0;
      }
      .dev-container .card:hover .slide.slide2 {
          transform: translateY(0);
          border-radius: 0 0 16px 16px;
      }
      .dev-container .card .slide.slide2::after {
          content: "";
          position: absolute;
          width: 40px;
          height: 4px;
          bottom: 15px;
          left: 50%;
          transform: translateX(-50%);
          background: var(--accent);
          border-radius: 2px;
      }
      .dev-container .card .slide.slide1 .content {
          text-align: center;
      }
      .dev-container .card .slide.slide1 .content img {
          width: 140px;
          height: 140px;
          border-radius: 50%;
          border: 4px solid #fff;
          object-fit: cover;
          box-shadow: 0 4px 15px rgba(0,0,0,0.2);
          transition: 0.5s;
      }
      .dev-container .card:hover .slide.slide1 .content img {
          transform: scale(1.05);
      }
      .dev-container .card .slide.slide2 .content p {
          margin: 0;
          padding: 0;
          text-align: center;
          color: var(--text-secondary);
      }
      .dev-container .card .slide.slide2 .content h3 {
          margin: 0 0 8px 0;
          padding: 0;
          font-size: 24px;
          text-align: center;
          color: var(--text-primary);
          font-family: 'Moul', cursive;
      }
      ul.social-icons {
          display: flex;
          justify-content: center;
          padding: 0;
          margin: 15px 0 0 0;
      }
      ul.social-icons li {
          list-style: none;
      }
      ul.social-icons li a {
          width: 36px;
          height: 36px;
          background-color: #fff;
          text-align: center;
          line-height: 32px;
          font-size: 16px;
          margin: 0 6px;
          display: block;
          border-radius: 50%;
          position: relative;
          overflow: hidden;
          border: 2px solid #fff;
          z-index: 1;
      }
      ul.social-icons li a .icon {
          position: relative;
          color: var(--accent);
          transition: .5s;
          z-index: 3;
      }
      ul.social-icons li a:hover .icon {
          color: #fff;
          transform: rotateY(360deg);
      }
      ul.social-icons li a:before {
          content: "";
          position: absolute;
          top: 100%;
          left: 0;
          width: 100%;
          height: 100%;
          background: #f00;
          transition: .5s;
          z-index: 2;
      }
      ul.social-icons li a:hover:before {
          top: 0;
      }
      ul.social-icons li:nth-child(1) a:before { background: #3b5999; }
      ul.social-icons li:nth-child(2) a:before { background: #55acee; }
      ul.social-icons li:nth-child(3) a:before { background: #0077b5; }
      ul.social-icons li:nth-child(4) a:before { background: #dd4b39; }
      ul.social-icons li:nth-child(5) a:before { background: #ff0000; }
    </style>
    
    <div style="position: relative; display: inline-block;">
      <div class="dev-container">
          <div class="card">
              <div class="slide slide1">
                  <div class="content">
                      <img src="${ABOUT_PHOTO}" alt="Create by Vthe">
                      <ul class="social-icons">
                        <li><a href="#" target="_blank" rel="noopener noreferrer"><i class="fab fa-facebook-f icon"></i></a></li>
                        <li><a href="#" target="_blank" rel="noopener noreferrer"><i class="fab fa-twitter icon"></i></a></li>
                        <li><a href="#" target="_blank" rel="noopener noreferrer"><i class="fab fa-linkedin-in icon"></i></a></li>
                        <li><a href="#"><i class="fab fa-google-plus-g icon"></i></a></li>
                        <li><a href="#" target="_blank" rel="noopener noreferrer"><i class="fab fa-youtube icon"></i></a></li>
                      </ul>
                  </div>
              </div>
              <div class="slide slide2">
                  <div class="content" style="width: 100%;">
                      <h3>Create by Vthe</h3>
                      <p style="font-weight:600; color: var(--accent); font-size: 1.05rem; margin-bottom: 8px;">អ្នកអភិវឌ្ឍន៍កម្មវិធី</p>
                      <p style="margin-bottom: 15px;"><a href="#" style="color: var(--text-primary); text-decoration: none; font-weight: 700;"><i class="fas fa-phone official-icon"></i>ទំនាក់ទំនងសាកសួរព័ត៌មាន</a></p>
                      
                      <p style="font-size: 0.85rem; font-style: italic; color: var(--text-secondary); border-top: 1px dashed var(--border); padding-top: 12px;">
                          "ការអប់រំ​គឺ​ជា​អំណោយ​ដ៏ល្អបំផុត​ដែល​យើង​អាច​ផ្ដល់​ដល់​មនុស្ស​ជំនាន់​ក្រោយ"
                      </p>
                  </div>
              </div>
          </div>
      </div>
    </div>
  `);
  const mc = document.getElementById('modal-content');
  mc.classList.add('modal-about');
  mc.style.setProperty('background', 'transparent', 'important');
  mc.style.setProperty('background-color', 'transparent', 'important');
  mc.style.setProperty('box-shadow', 'none', 'important');
  mc.style.setProperty('padding', '0', 'important');
  mc.style.setProperty('max-width', '340px', 'important');
  mc.style.setProperty('margin', 'auto', 'important');
}

/* ========================================================
   លទ្ធផលសិក្សាប្រចាំខែ  (Monthly Academic Results)
   ======================================================== */

/**
 * គណនា Grade letter និង ផ្ទៀងផ្ទាត់ passed/failed
 * ផ្អែកលើ maxScore របស់មុខវិជ្ជា
 */
/**
 * getOverallGrade(avg) — grade ផ្អែកលើ avg (weighted average ÷ coef)
 * avg >= 45 → A  |  >= 40 → B  |  >= 35 → C  |  >= 30 → D  |  >= 25 → E (ជាប់)  |  < 25 → F (ធ្លាក់)
 */
function getOverallGrade(avg) {
  if (avg === null || avg === undefined || isNaN(avg)) return { letter: '–', label: '', passed: null, color: '#888' };
  if (avg >= 45) return { letter: 'A', label: 'ល្អប្រសើរ',  passed: true,  color: '#1565c0' };
  if (avg >= 40) return { letter: 'B', label: 'ល្អណាស់',   passed: true,  color: '#2e7d32' };
  if (avg >= 35) return { letter: 'C', label: 'ល្អ',        passed: true,  color: '#558b2f' };
  if (avg >= 30) return { letter: 'D', label: 'ល្អបង្គួរ',  passed: true,  color: '#ef6c00' };
  if (avg >= 25) return { letter: 'E', label: 'មធ្យម',      passed: true,  color: '#f57f17' };
  return          { letter: 'F', label: 'ខ្សោយ',          passed: false, color: '#c62828' };
}

// kept for per-subject display (score cell grade badge) — not used for overall anymore
function getMonthlyGradeInfo(score, maxScore) {
  if (score === '' || score === null || score === undefined || isNaN(parseFloat(score))) {
    return { letter: '–', label: '', passed: null, color: '#888' };
  }
  const s = parseFloat(score);
  const max = parseFloat(maxScore) || 100;
  const pct = (s / max) * 50; // normalize to /50 scale then apply same thresholds
  return getOverallGrade(pct);
}

function renderResultMonthly() {
  document.getElementById('main-content').innerHTML = `
    <div class="page-header page-header--sticky">
      <h2 class="page-title">លទ្ធផលសិក្សាប្រចាំខែ</h2>
      <div class="page-actions">
        <select id="result-month-num" onchange="renderResultMonthlyTable()">
          ${(() => {
            const lbl = getExamMonthLabels(true);
            return ['m1','m2','m3','m4','m5','m6'].map(k => `<option value="${k}">${lbl[k]}</option>`).join('');
          })()}
        </select>
        <input id="result-student-search" list="result-student-list" autocomplete="off"
          placeholder="🔍 ស្វែងរក​ឈ្មោះ​សិស្ស..." onkeydown="if(event.key==='Enter'){event.preventDefault();printStudentResultDoc();}"
          style="padding:9px 12px; border:1px solid var(--border); border-radius:6px; font-family:inherit; font-size:0.9rem; min-width:200px; background:var(--bg-secondary); color:var(--text-primary);" />
        <datalist id="result-student-list">
          ${appData.students.map(st => `<option value="${escapeHtml(st.nameKh || '')}"></option>`).join('')}
        </datalist>
        <button class="btn btn-success neon-runner" onclick="printStudentResultDoc()">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg> ព្រីនឯកសារផ្លូវការ (សិស្សម្នាក់)
        </button>
      </div>
    </div>
    <div id="result-monthly-table"></div>
  `;
  renderResultMonthlyTable();
}

function renderResultMonthlyTable() {
  const monthField = document.getElementById('result-month-num').value;
  const monthLabels = getExamMonthLabels(false);
  const monthLabel = monthLabels[monthField];

  if (appData.subjects.length === 0) {
    document.getElementById('result-monthly-table').innerHTML = `
      <div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-book-open"></i></div>មិនទាន់មានមុខវិជ្ជា<br><br>
        <button class="btn btn-primary" onclick="navigate('subjects-manage')">បន្ថែមមុខវិជ្ជា</button>
      </div></div>`;
    return;
  }
  if (appData.students.length === 0) {
    document.getElementById('result-monthly-table').innerHTML = `<div class="card"><div class="empty-state"><div class="icon"><i class="fas fa-users"></i></div>មិនទាន់មានសិស្ស</div></div>`;
    return;
  }

  const totalCoef = getExaminedCoef(appData.subjects, monthField);

  // គណនាពិន្ទុ និង grade សិស្សគ្រប់រូប
  const studentsData = appData.students.map((st, idx) => {
    let totalScore = 0, coefSum = 0, hasAny = false;
    const subjectResults = appData.subjects.map(sub => {
      const data = getExamData(st.id, sub.name);
      const score = data[monthField];
      const gradeInfo = getMonthlyGradeInfo(score, sub.maxScore);
      if (score !== '' && score !== null && score !== undefined && !isNaN(parseFloat(score))) {
        totalScore += parseFloat(score);
        coefSum += sub.coefficient;
        hasAny = true;
      }
      return { score, gradeInfo };
    });
    const avg = hasAny && totalCoef > 0 ? totalScore / totalCoef : null;

    // Overall result: passed if avg >= 50% of max possible (≥ 5.00 out of 10 equivalent)
    // ជាប់: avg ≥ 5.00 (ពិន្ទុ​មធ្យម​ ÷ មេគុណ​ ≥ ៥.០០ / ១០)
    // ដើម្បីងាយ: ជាប់ = avg >= 5.0 (avg គឺ weighted average ÷ coef, ≤ maxScore of each sub)
    // Actually avg is total/coef where each sub scored out of maxScore
    // We use F subjects check: if any subject with score given is F → ធ្លាក់
    let overallPassed = null;
    let overallLabel = '';
    if (hasAny) {
      const g = getOverallGrade(avg);
      overallPassed = g.passed;
      overallLabel  = g.letter;
    }

    return { student: st, index: idx, subjectResults, totalScore: hasAny ? totalScore : null, coefSum: hasAny ? coefSum : null, avg, hasAny, overallPassed, overallLabel };
  });

  // ចំណាត់ថ្នាក់
  const ranked = [...studentsData].filter(x => x.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = {};
  let _rank = 0, _prevAvg = null, _count = 0;
  ranked.forEach(x => {
    _count++;
    if (_prevAvg === null || x.avg < _prevAvg) { _rank = _count; _prevAvg = x.avg; }
    rankMap[x.student.id] = _rank;
  });

  // ស្ថិតិ
  const totalSt = studentsData.length;
  const passedSt = studentsData.filter(x => x.overallPassed === true).length;
  const failedSt = studentsData.filter(x => x.overallPassed === false).length;
  const avgClass = totalSt > 0 ? (studentsData.filter(x => x.avg !== null).reduce((s, x) => s + x.avg, 0) / studentsData.filter(x => x.avg !== null).length) : 0;

  // ក្បាលតារាង — បើភាសាខ្មែរបែងចែក ២ ជួរ ប្រើ header ៣ ជួរ (ចំណងជើងរួម), បើមិន ប្រើ ២ ជួរ​ដដែល
  const resHeaderGroups = buildExamHeaderGroups(appData.subjects);
  const resHasGroup = resHeaderGroups.some(g => g.items.length >= 2);
  const resFixCols = (rs) => `
    <th rowspan="${rs}" style="min-width:38px; background:#37474f; color:#fff;">ល.រ</th>
    <th rowspan="${rs}" style="min-width:120px; background:#37474f; color:#fff;">គោត្ត​នាម​ និង​នាម</th>
    <th rowspan="${rs}" style="min-width:44px; background:#37474f; color:#fff;">ភេទ</th>`;
  const resSumCols = (rs) => `
    <th rowspan="${rs}" style="min-width:75px; background:#2e7d32; color:#fff; border-color:#1b5e20;">ពិន្ទុ​សរុប</th>
    <th rowspan="${rs}" style="min-width:72px; background:#2e7d32; color:#fff; border-color:#1b5e20;">មធ្យម​ភាគ</th>
    <th rowspan="${rs}" style="min-width:60px; background:#2e7d32; color:#fff; border-color:#1b5e20;">ចំ.ថ្នាក់</th>
    <th rowspan="${rs}" style="min-width:58px; background:#c62828; color:#fff; border-color:#b71c1c;">លទ្ធផល</th>
    <th rowspan="${rs}" style="min-width:62px; background:#c62828; color:#fff; border-color:#b71c1c;">និទ្ទេស</th>`;
  const resLeafCols = appData.subjects.map(() => `
    <th style="min-width:45px; font-weight:600; font-size:0.78rem; background:#1976d2; color:#fff; border-color:#0d47a1;">ពិន្ទុ</th>
    <th style="min-width:45px; font-weight:600; font-size:0.78rem; background:#1976d2; color:#fff; border-color:#0d47a1;">Grade</th>`).join('');
  let resultThead;
  if (resHasGroup) {
    const groupCols = resHeaderGroups.map(g => {
      if (g.items.length >= 2) {
        return `<th colspan="${g.items.length * 2}" style="background:#1565c0; color:#fff; border-color:#0d47a1; text-align:center; vertical-align:middle;">${escapeHtml(g.base)}</th>`;
      }
      const sub = g.items[0].sub;
      return `<th colspan="2" rowspan="2" style="min-width:90px; background:#1565c0; color:#fff; border-color:#0d47a1; text-align:center; vertical-align:middle;">${escapeHtml(sub.name)}<br><small style="font-weight:400;opacity:0.85;">/${sub.maxScore}</small></th>`;
    }).join('');
    const subCols = resHeaderGroups.filter(g => g.items.length >= 2).map(g =>
      g.items.map(it => `<th colspan="2" style="min-width:90px; background:#1565c0; color:#fff; border-color:#0d47a1; text-align:center; vertical-align:middle;">${escapeHtml(it.subLabel)}<br><small style="font-weight:400;opacity:0.85;">/${it.sub.maxScore}</small></th>`).join('')
    ).join('');
    resultThead = `<thead>
          <tr>${resFixCols(3)}${groupCols}${resSumCols(3)}</tr>
          <tr>${subCols}</tr>
          <tr>${resLeafCols}</tr>
        </thead>`;
  } else {
    const nameCols = appData.subjects.map(sub => `
      <th colspan="2" style="min-width:90px; background:#1565c0; color:#fff; border-color:#0d47a1;">${escapeHtml(sub.name)}<br><small style="font-weight:400;opacity:0.85;">/${sub.maxScore}</small></th>`).join('');
    resultThead = `<thead>
          <tr>${resFixCols(2)}${nameCols}${resSumCols(2)}</tr>
          <tr>${resLeafCols}</tr>
        </thead>`;
  }

  document.getElementById('result-monthly-table').innerHTML = `
    ${printHeader(`លទ្ធផលសិក្សា${monthLabel} - ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear}`)}
    <div class="table-wrapper">
      <table class="compact-table monthly-grade-table" id="result-monthly-tbl">
        ${resultThead}
        <tbody>
          ${studentsData.map(x => `
            <tr>
              <td>${x.index + 1}</td>
              <td style="text-align:left; padding-left:6px;">${escapeHtml(x.student.nameKh)}</td>
              <td>${escapeHtml(x.student.gender)}</td>
              ${appData.subjects.map((sub, i) => {
                const r = x.subjectResults[i];
                const scoreTxt = (r.score !== '' && r.score !== null && r.score !== undefined && !isNaN(parseFloat(r.score))) ? parseFloat(r.score).toFixed(0) : '–';
                const g = r.gradeInfo;
                const gradeCell = (r.score !== '' && r.score !== null && r.score !== undefined && !isNaN(parseFloat(r.score)))
                  ? `<span style="font-weight:700;color:${g.color};">${g.letter}</span>`
                  : '–';
                return `<td class="grade-cell">${scoreTxt}</td><td class="grade-cell" style="font-size:0.85rem;">${gradeCell}</td>`;
              }).join('')}
              <td class="grade-cell grade-avg" style="font-weight:600;">${x.totalScore !== null ? x.totalScore.toFixed(2) : '–'}</td>
              <td class="grade-cell grade-avg" style="font-weight:700; color:#1a237e;">${x.avg !== null ? x.avg.toFixed(2) : '–'}</td>
              <td class="grade-cell"><strong style="color:#cc0000;font-weight:800;">${rankMap[x.student.id] || '–'}</strong></td>
              <td class="grade-cell" style="font-weight:700; color:${x.overallPassed === true ? '#2e7d32' : x.overallPassed === false ? '#c62828' : '#888'};">
                ${x.overallPassed === true ? 'ជាប់' : x.overallPassed === false ? 'ធ្លាក់' : '–'}
              </td>
              <td class="grade-cell" style="font-weight:700; color:${x.overallLabel === 'F' ? '#c62828' : x.overallLabel ? '#1565c0' : '#888'};">
                ${x.overallLabel || '–'}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <!-- ស្ថិតិ -->
    <div class="card" style="margin-top:16px; padding:14px 20px;">
      <div style="display:flex; flex-wrap:wrap; gap:18px; font-size:0.93rem;">
        <span><i class="fas fa-calculator official-icon" style="color:var(--accent-dark);"></i><strong>ពិន្ទុ​មេគុណ​សរុប​ (Σ coef) :</strong> ${totalCoef}</span>
        <span><i class="fas fa-users official-icon" style="color:var(--accent-dark);"></i><strong>ចំនួន​សិស្ស​សរុប :</strong> ${totalSt} នាក់</span>
        <span style="color:#2e7d32;"><i class="fas fa-circle-check official-icon"></i><strong>ជាប់ :</strong> ${passedSt} នាក់</span>
        <span style="color:#c62828;"><i class="fas fa-circle-xmark official-icon"></i><strong>ធ្លាក់ :</strong> ${failedSt} នាក់</span>
        <span style="color:#1565c0;"><i class="fas fa-chart-line official-icon"></i><strong>មធ្យម​ភាគ​ថ្នាក់ :</strong> ${studentsData.filter(x => x.avg !== null).length > 0 ? avgClass.toFixed(2) : '–'}</span>
      </div>
    </div>
    <!-- ចំណាំ Grade -->
    <div class="card" style="margin-top:10px; padding:12px 20px; font-size:0.82rem; color:var(--text-secondary);">
      <strong style="color:var(--text-primary);"><i class="fas fa-bookmark official-icon" style="color:var(--accent-dark);"></i>Grade ផ្អែកលើ មធ្យមភាគ (avg) :</strong>
      <span style="margin-left:8px;">
        <strong style="color:#1565c0;">A</strong> ≥ 45.00 &nbsp;|&nbsp;
        <strong style="color:#2e7d32;">B</strong> ≥ 40.00 &nbsp;|&nbsp;
        <strong style="color:#558b2f;">C</strong> ≥ 35.00 &nbsp;|&nbsp;
        <strong style="color:#ef6c00;">D</strong> ≥ 30.00 &nbsp;|&nbsp;
        <strong style="color:#f57f17;">E</strong> ≥ 25.00 (ជាប់) &nbsp;|&nbsp;
        <strong style="color:#c62828;">F</strong> &lt; 25.00 (ធ្លាក់)
      </span>
    </div>
  `;

  // កំណត់​កម្ពស់​ក្បាល​តារាង​ជួរ​ទី១ ឲ្យ​ជួរ​ទី២ (sticky) តម្រឹម​ត្រឹមត្រូវ
  requestAnimationFrame(() => {
    const rows = document.querySelectorAll('#result-monthly-tbl thead tr');
    if (rows[0]) {
      document.documentElement.style.setProperty('--rmh-row1', rows[0].offsetHeight + 'px');
    }
    if (rows[0] && rows[1]) {
      document.documentElement.style.setProperty('--rmh-row12', (rows[0].offsetHeight + rows[1].offsetHeight) + 'px');
    }
  });
}

/* ព្រីន​ឯកសារ​ផ្លូវការ​លទ្ធផល​ប្រចាំ​ខែ (popup window) */
function printMonthlyResultDoc() {
  if (appData.subjects.length === 0 || appData.students.length === 0) {
    showToast('⚠️ មិន​ទាន់​មាន​ទិន្នន័យ', true);
    return;
  }

  const s = appData.settings;
  const monthField = document.getElementById('result-month-num')?.value || 'm1';
  const monthLabels = getExamMonthLabels(false);
  const monthLabel = monthLabels[monthField];

  const today = new Date();
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;

  // grade helpers — use global getOverallGrade based on avg threshold 45/40/35/30/25
  function getGradeInfo100(sc) { return getOverallGrade(isNaN(sc) ? null : (sc / 100) * 50); }
  function getGradeInfoPct(pct) { return getOverallGrade(isNaN(pct) ? null : pct / 2); }

  // Build rows
  const totalCoef = getExaminedCoef(appData.subjects, monthField);

  const rows = appData.students.map((st, idx) => {
    let totalScore = 0, coefSum = 0, hasAny = false;
    const subs = appData.subjects.map(sub => {
      const d = getExamData(st.id, sub.name);
      const raw = d[monthField];
      const sc = (raw !== '' && raw !== null && raw !== undefined) ? parseFloat(raw) : NaN;
      let gi;
      // Per-subject grade: normalize score to /50 scale, then apply overall thresholds
      gi = getOverallGrade(isNaN(sc) ? null : (sc / sub.maxScore) * 50);
      if (!isNaN(sc)) { totalScore += sc; coefSum += sub.coefficient; hasAny = true; }
      return { sc, gi };
    });
    const avg = hasAny && totalCoef > 0 ? totalScore / totalCoef : null;
    // overall
    let overallLabel = '–', overallResult = '–';
    if (hasAny) {
      const g = getOverallGrade(avg);
      overallResult = g.passed ? 'ជាប់' : 'ធ្លាក់';
      overallLabel  = g.letter;
    }
    return { student: st, idx, subs, totalScore: hasAny ? totalScore : null, coefSum: hasAny ? coefSum : null, avg, overallLabel, overallResult };
  });

  // Rank
  const sorted = [...rows].filter(r => r.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = {};
  let rk = 0, prev = null, cnt = 0;
  sorted.forEach(r => { cnt++; if (prev === null || r.avg < prev) { rk = cnt; prev = r.avg; } rankMap[r.student.id] = rk; });

  // stats
  const passCount = rows.filter(r => r.overallResult === 'ជាប់').length;
  const failCount = rows.filter(r => r.overallResult === 'ធ្លាក់').length;
  const femaleCount = rows.filter(r => r.student.gender === 'ស្រី').length;

  const subHeaders = appData.subjects.map(sub =>
    `<th colspan="3" style="border:1px solid #000; padding:3px 5px; background:#f0f8e8; text-align:center;">
      ${escapeHtml(sub.name)}<br><span style="font-weight:400;">(/${sub.maxScore})</span>
    </th>`
  ).join('');

  const subSubHeaders = appData.subjects.map(() =>
    `<th style="border:1px solid #000; padding:2px 3px; font-size:9.5px; text-align:center;">ពិន្ទុ</th>
     <th style="border:1px solid #000; padding:2px 3px; font-size:9.5px; text-align:center;">Grade</th>
     <th style="border:1px solid #000; padding:2px 3px; font-size:9.5px; text-align:center;">និទ្ទេស</th>`
  ).join('');

  const bodyRows = rows.map(r => {
    const subCells = appData.subjects.map((sub, i) => {
      const item = r.subs[i];
      const scoreTxt = !isNaN(item.sc) ? toKhmerNum(item.sc.toFixed(0)) : '–';
      const gLetter = item.gi.letter;
      const gLabel = item.gi.label || '–';
      return `<td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px;">${scoreTxt}</td>
              <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px; font-weight:700; color:${item.gi.passed === false ? '#c00' : item.gi.passed === true ? '#1a237e' : '#555'};">${gLetter}</td>
              <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:10.5px;">${gLabel}</td>`;
    }).join('');
    const rank = rankMap[r.student.id] ? toKhmerNum(rankMap[r.student.id]) : '–';
    const avgTxt = r.avg !== null ? toKhmerNum(r.avg.toFixed(2)) : '–';
    const totalTxt = r.totalScore !== null ? toKhmerNum(r.totalScore.toFixed(0)) : '–';
    const resCls = r.overallResult === 'ជាប់' ? '#2e7d32' : r.overallResult === 'ធ្លាក់' ? '#c62828' : '#555';
    return `<tr>
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px;">${toKhmerNum(r.idx + 1)}</td>
      <td style="border:1px solid #000; padding:2px 8px; font-size:11px;">${escapeHtml(r.student.nameKh || '')}</td>
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px;">${escapeHtml(r.student.gender || '')}</td>
      ${subCells}
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px; font-weight:600;">${totalTxt}</td>
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px; font-weight:700; color:#1a237e;">${avgTxt}</td>
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px; font-weight:800; color:#cc0000;">${rank}</td>
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px; font-weight:700; color:${resCls};">${r.overallResult}</td>
      <td style="border:1px solid #000; padding:2px 4px; text-align:center; font-size:11px; font-weight:700; color:${r.overallLabel === 'F' ? '#c62828' : '#1565c0'};">${r.overallLabel}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="km">
<head>
<meta charset="UTF-8">
<title>លទ្ធផលសិក្សា${monthLabel} - ថ្នាក់ទី ${escapeHtml(s.className)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:'Khmer OS Siemreap','Noto Sans Khmer',sans-serif; color:#000; font-size:12px; line-height:1.4; padding:12mm 10mm; background:#fff; }
  .doc-head { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4px; }
  .doc-head-left { text-align:left; font-size:11px; line-height:1.6; }
  .doc-head-right { text-align:center; font-size:11px; line-height:1.6; }
  .doc-head-right .kingdom { font-family:'Moul','Noto Serif Khmer',serif; font-size:13px; }
  .doc-head-right .motto { font-family:'Moul','Noto Serif Khmer',serif; font-size:11px; }
  .doc-head-right .deco { font-size:14px; letter-spacing:3px; }
  .doc-title { text-align:center; font-family:'Moul','Noto Serif Khmer',serif; font-size:15px; color:#cc0000; margin:10px 0 2px; }
  .doc-subtitle { text-align:center; font-size:12px; margin-bottom:8px; font-weight:600; }
  .info-row { font-size:11px; line-height:2; margin-bottom:6px; }
  .info-row span { margin-right:20px; }
  table.result-table { width:100%; border-collapse:collapse; table-layout:auto; }
  table.result-table th, table.result-table td { border:1px solid #000; padding:2px 4px; font-family:'Khmer OS Siemreap','Noto Sans Khmer',sans-serif !important; font-size:12px !important; }
  table.result-table th { background:#f5f5f5; font-weight:700; text-align:center; }
  .stats { margin-top:10px; font-size:11px; line-height:2; border-top:1px solid #000; padding-top:6px; }
  .signatures { display:flex; justify-content:space-between; margin-top:24px; font-size:11px; text-align:center; }
  .sig-block { width:45%; }
  .sig-space { height:50px; }
  @media print {
    body { padding:0; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    @page { size:A4 landscape; margin:8mm; }
    .print-bar { display:none; }
  }
  @media screen {
    body { max-width:297mm; margin:16px auto; box-shadow:0 2px 16px rgba(0,0,0,0.15); }
    .print-bar { position:fixed; top:0; left:0; right:0; background:#1a237e; color:#fff; padding:10px; text-align:center; z-index:100; }
    .print-bar button { background:#ffd54f; color:#1a237e; border:none; padding:7px 18px; border-radius:6px; font-size:13px; font-weight:700; cursor:pointer; font-family:inherit; margin:0 4px; }
    body { margin-top:55px; }
  }
</style>
</head>
<body>
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>

  <div class="doc-head">
    <div class="doc-head-left">
      ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
      ${s.schoolName ? `<div style="font-weight:700;">${escapeHtml(s.schoolName)}</div>` : ''}
    </div>
    <div class="doc-head-right">
      <div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
      <div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
      <div class="deco">&#x2042;</div>
    </div>
  </div>

  <div class="doc-title">លទ្ធផលនៃការសិក្សាប្រចាំខែ${monthLabel}</div>
  <div class="doc-subtitle">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear)}</div>

  <div class="info-row">
    <span>គោត្តនាម និងនាម ៖ <strong>${escapeHtml(s.teacherName || '')}</strong></span>
    <span>ភេទ ៖ <strong>${escapeHtml(s.teacherGender || 'ប្រុស')}</strong></span>
    <span>ថ្ងៃខែឆ្នាំកំណើត ៖ <strong>${escapeHtml(s.teacherDOB || '')}</strong></span>
    <span>ថ្នាក់ទី ៖ <strong>${escapeHtml(s.className || '')}</strong></span>
  </div>

  <table class="result-table">
    <thead>
      <tr>
        <th rowspan="2" style="min-width:28px;">ល.រ</th>
        <th rowspan="2" style="min-width:110px;">គោត្តនាម​ ​និង​នាម</th>
        <th rowspan="2" style="min-width:36px;">ភេទ</th>
        ${subHeaders}
        <th rowspan="2" style="min-width:52px; background:#e8f5e9;">ពិន្ទុ​សរុប</th>
        <th rowspan="2" style="min-width:52px; background:#e8f5e9;">មធ្យម​ភាគ</th>
        <th rowspan="2" style="min-width:44px; background:#e8f5e9;">ចំ.ថ្នាក់</th>
        <th rowspan="2" style="min-width:44px; background:#fce4ec;">លទ្ធផល</th>
        <th rowspan="2" style="min-width:44px; background:#fce4ec;">និទ្ទេស</th>
      </tr>
      <tr>${subSubHeaders}</tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>

  <div class="stats">
    <span style="margin-right:16px;">ចំនួន​ពិន្ទុ​សរុប ៖ ${toKhmerNum(appData.subjects.reduce((s2, sub) => s2 + sub.maxScore * sub.coefficient, 0))}</span>
    <span style="margin-right:16px;">ចំនួន​មធ្យម​ភាគ ៖ ${toKhmerNum(totalCoef)}</span>
    <span style="margin-right:16px;">ចំណាត់​ធ្លាក់ ៖ ${toKhmerNum(failCount)}</span>
    <span style="margin-right:16px;">លទ្ធផល​ប្រចាំ​ :</span>
    <span style="color:#2e7d32; margin-right:10px;">ជាប់ = <strong>${toKhmerNum(passCount)} នាក់</strong></span>
    <span style="color:#c62828;">ធ្លាក់ = <strong>${toKhmerNum(failCount)} នាក់</strong></span>
    <br>
    <span>អក្សរ​ក្នុង​ចំណោម​ (យ/ន) ៖ &#x00;</span>
    <span style="margin-left:16px;">អក្ខ​រក្រម :</span>
    <span style="margin-left:16px;">ស្រី​ + ជាប់ = ${toKhmerNum(rows.filter(r => r.student.gender === 'ស្រី' && r.overallResult === 'ជាប់').length)} នាក់</span>
    <span style="margin-left:16px;">ប្រុស​ + ជាប់ = ${toKhmerNum(rows.filter(r => r.student.gender !== 'ស្រី' && r.overallResult === 'ជាប់').length)} នាក់</span>
  </div>

  <div class="signatures">
    <div class="sig-block">
      <div>បានឃើញ និងឯកភាព</div>
      <div>នាយកសាលា</div>
      <div class="sig-space"></div>
      <div style="font-weight:700;">${escapeHtml(s.principalName || '')}</div>
    </div>
    <div class="sig-block">
      <div style="font-style:italic;"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${escapeHtml(s.schoolName || '')}${s.schoolName ? ', ' : ''}${dateStr}</div>
      <div>អ្នកគ្រប់គ្រងថ្នាក់</div>
      <div class="sig-space"></div>
      <div style="font-weight:700;">${escapeHtml(s.teacherName || '')}</div>
    </div>
  </div>
</body>
</html>`;

  openPrintWindow(html, 1200, 800);
}

/* ========================================================
   ព្រីន​ឯកសារ​ផ្លូវការ​លទ្ធផល​សិស្ស​ម្នាក់ (single-student report card)
   ======================================================== */
function printStudentResultDoc() {
  if (appData.subjects.length === 0 || appData.students.length === 0) {
    showToast('⚠️ មិន​ទាន់​មាន​ទិន្នន័យ', true);
    return;
  }
  const box = document.getElementById('result-student-search');
  const q = (box?.value || '').trim();
  if (!q) {
    showToast('⚠️ សូម​វាយ ឬ​ជ្រើស​ឈ្មោះ​សិស្ស​មុន​សិន', true);
    box?.focus();
    return;
  }
  // រក​សិស្ស — ផ្គូផ្គង​ពិតប្រាកដ​មុន បើ​មិន → ផ្គូផ្គង​ផ្នែក
  let student = appData.students.find(st => (st.nameKh || '').trim() === q);
  if (!student) {
    const matches = appData.students.filter(st => (st.nameKh || '').includes(q));
    if (matches.length === 1) student = matches[0];
    else if (matches.length > 1) { showToast('⚠️ មាន​ឈ្មោះ​ច្រើន​ត្រូវ​គ្នា — សូម​ជ្រើស​ពី​បញ្ជី', true); return; }
  }
  if (!student) { showToast('⚠️ រក​មិន​ឃើញ​សិស្ស​ឈ្មោះ​នេះ', true); return; }

  const s = appData.settings;
  const monthField = document.getElementById('result-month-num')?.value || 'm1';
  const monthLabel = getExamMonthLabels(false)[monthField];

  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const today = new Date();
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;

  function fmtDob(v) {
    if (!v) return '..........................';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${toKhmerNum(parseInt(m[3], 10))} ${khMonths[parseInt(m[2], 10) - 1] || ''} ${toKhmerNum(m[1])}`;
    return escapeHtml(String(v));
  }
  // និទ្ទេស​ក្នុង​មុខវិជ្ជា (៣ កម្រិត ដូច​ឯកសារ​ផ្លូវការ) — p = ពិន្ទុ​ធៀប​នឹង /៥០
  function subjDescriptor(p) {
    if (isNaN(p)) return '–';
    if (p >= 40) return 'ល្អ';
    if (p >= 25) return 'មធ្យម';
    return 'ខ្សោយ';
  }

  // គណនា​មធ្យមភាគ​សិស្ស​ទាំងអស់ → ចំណាត់ថ្នាក់
  const resultTotalCoef = getExaminedCoef(appData.subjects, monthField);
  const allAvg = appData.students.map(st => {
    let tot = 0, any = false;
    appData.subjects.forEach(sub => {
      const raw = getExamData(st.id, sub.name)[monthField];
      const sc = (raw !== '' && raw !== null && raw !== undefined) ? parseFloat(raw) : NaN;
      if (!isNaN(sc)) { tot += sc; any = true; }
    });
    return { id: st.id, avg: any && resultTotalCoef > 0 ? tot / resultTotalCoef : null };
  });
  const ranked = allAvg.filter(x => x.avg !== null).sort((a, b) => b.avg - a.avg);
  const rankMap = {}; let rk = 0, prev = null, cnt = 0;
  ranked.forEach(x => { cnt++; if (prev === null || x.avg < prev) { rk = cnt; prev = x.avg; } rankMap[x.id] = rk; });

  // ទិន្នន័យ​សិស្ស​គោលដៅ — ដាក់​ជា​ក្រុម​ដើម្បី​បញ្ចូល​ចំណងជើង​រួម (ឧ. ភាសាខ្មែរ) គ្រប​លើ​ជួររង
  let totalScore = 0, coefSum = 0, hasAny = false;
  let rowNum = 0;
  const rowsHtml = buildExamHeaderGroups(appData.subjects).map(group => {
    const grouped = group.items.length > 1 && group.items[0].subLabel;
    rowNum++; // លេខរៀង​មួយ​ក្នុង​មួយ​ក្រុម (ជួររង​ចែក​លេខ​តែ​មួយ)
    const groupNum = rowNum;
    return group.items.map((it, gi) => {
      const sub = it.sub;
      const raw = getExamData(student.id, sub.name)[monthField];
      const sc = (raw !== '' && raw !== null && raw !== undefined) ? parseFloat(raw) : NaN;
      const norm = isNaN(sc) ? NaN : (sc / (sub.maxScore || 100)) * 50;
      const passed = isNaN(norm) ? null : getOverallGrade(norm).passed;
      if (!isNaN(sc)) { totalScore += sc; coefSum += sub.coefficient; hasAny = true; }
      const resTxt = passed === true ? 'ជាប់' : passed === false ? 'ធ្លាក់' : '–';
      const resColor = passed === true ? '#1a7f37' : passed === false ? '#c62828' : '#555';
      // ជួរ​ល.រ + មុខវិជ្ជា៖ បើ​ជា​ក្រុម → លេខ + ចំណងជើង​មូលដ្ឋាន (rowspan) លើ​ជួរ​ដំបូង; បើ​ទោល → colspan ២
      let numCell, subjectCells;
      if (grouped) {
        numCell = gi === 0
          ? `<td rowspan="${group.items.length}" style="border:1px solid #000;text-align:center;vertical-align:middle;">${toKhmerNum(groupNum)}</td>`
          : '';
        const baseCell = gi === 0
          ? `<td rowspan="${group.items.length}" style="border:1px solid #000;padding:4px 8px;vertical-align:middle;font-weight:600;">${escapeHtml(group.base)}</td>`
          : '';
        subjectCells = `${baseCell}<td style="border:1px solid #000;padding:4px 8px;">(${escapeHtml(it.subLabel)})</td>`;
      } else {
        numCell = `<td style="border:1px solid #000;text-align:center;">${toKhmerNum(groupNum)}</td>`;
        subjectCells = `<td colspan="2" style="border:1px solid #000;padding:4px 8px;">${escapeHtml(sub.name || '')}</td>`;
      }
      return `<tr>
      ${numCell}
      ${subjectCells}
      <td style="border:1px solid #000;text-align:center;color:#c00;font-weight:600;">${toKhmerNum(sub.maxScore)}</td>
      <td style="border:1px solid #000;text-align:center;">${isNaN(sc) ? '–' : toKhmerNum(sc.toFixed(0))}</td>
      <td style="border:1px solid #000;text-align:center;color:${resColor};">${resTxt}</td>
      <td style="border:1px solid #000;text-align:center;">${subjDescriptor(norm)}</td>
      <td style="border:1px solid #000;"></td>
    </tr>`;
    }).join('');
  }).join('');

  const avg = hasAny && resultTotalCoef > 0 ? totalScore / resultTotalCoef : null;
  const overall = avg !== null ? getOverallGrade(avg) : { passed: null, label: '–' };
  const overallRes = overall.passed === true ? 'ជាប់' : overall.passed === false ? 'ធ្លាក់' : '–';
  const rankTxt = rankMap[student.id] ? toKhmerNum(rankMap[student.id]) : '–';

  // អវត្តមាន​ប្រចាំ​ខែ​នេះ (មានច្បាប់ = permission, ឥតច្បាប់ = absent)
  const monIdx = getExamMonthIndex(monthField);
  const abs = countStudentAbsenceByMonthIndex(student.id, monIdx);

  const html = `<!DOCTYPE html>
<html lang="km"><head><meta charset="UTF-8">
<title>លទ្ធផល​សិក្សា - ${escapeHtml(student.nameKh || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box;}
  body{font-family:'Noto Sans Khmer',sans-serif;color:#000;font-size:13px;line-height:1.5;background:#fff;}
  .doc{padding:14mm 16mm;background:#fff;}
  .head{display:flex;justify-content:space-between;align-items:flex-start;}
  .head-left,.head-right{text-align:center;font-size:13px;line-height:1.7;}
  .head-right .kingdom{font-family:'Moul','Noto Serif Khmer',serif;font-size:15px;}
  .head-right .motto{font-family:'Moul','Noto Serif Khmer',serif;font-size:13px;}
  .head-right .deco{font-size:18px;letter-spacing:2px;}
  .title{text-align:center;font-family:'Moul','Noto Serif Khmer',serif;font-size:19px;color:#c00;margin:14px 0 2px;}
  .subtitle{text-align:center;font-size:14px;font-weight:600;margin-bottom:12px;}
  .info{display:flex;justify-content:space-between;font-size:13.5px;margin:5px 0;padding:0 4px;}
  .info .b{color:#1565c0;font-weight:700;}
  table{width:100%;border-collapse:collapse;margin-top:8px;}
  th,td{border:1px solid #000;padding:4px;font-size:13px;}
  thead th{background:#fff59d;text-align:center;font-weight:700;}
  .sum{margin-top:12px;font-size:13.5px;line-height:2.2;}
  .sum .b{font-weight:700;}
  .blue{color:#1565c0;}
  .date-line{text-align:right;margin-top:16px;font-style:italic;font-size:13px;}
  .signs{display:flex;justify-content:space-between;margin-top:6px;text-align:center;font-size:13.5px;}
  .sign{width:46%;}
  .sign .sp{height:56px;}
  .parent-comment{margin-top:20px;padding:8px 0 0;}
  .pc-title{text-align:center;font-weight:700;font-size:13.5px;margin-bottom:18px;}
  .pc-line{border-bottom:1px dotted #000;height:28px;}
  .print-bar{background:#1a237e;color:#fff;padding:10px;text-align:center;}
  .print-bar button{background:#ffd54f;color:#1a237e;border:none;padding:7px 18px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;margin:0 4px;}
  @media screen{ body{background:#e9edf5;} .doc{max-width:210mm;margin:14px auto;box-shadow:0 2px 16px rgba(0,0,0,.15);} }
  @media print{ @page{size:A4 portrait;margin:12mm;} .doc{padding:0;max-width:none;box-shadow:none;margin:0;} .print-bar{display:none;} body{-webkit-print-color-adjust:exact;print-color-adjust:exact;} }
</style></head>
<body>
  <div class="print-bar">
    <button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button>
    
  </div>
  <div class="doc">
    <div class="head">
      <div class="head-left">
        ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
        ${s.schoolName ? `<div style="font-weight:700;">${escapeHtml(s.schoolName)}</div>` : ''}
      </div>
      <div class="head-right">
        <div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
        <div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
        <div class="deco">៚</div>
      </div>
    </div>
    <div class="title">លទ្ធផលនៃការសិក្សាប្រចាំខែ${monthLabel}</div>
    <div class="subtitle">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</div>
    <div class="info">
      <span>គោត្តនាម និងនាម ៖ <span class="b">${escapeHtml(student.nameKh || '')}</span></span>
      <span>ភេទ ៖ <span class="b">${escapeHtml(student.gender || '')}</span></span>
    </div>
    <div class="info">
      <span>ថ្ងៃខែឆ្នាំកំណើត ៖ <span class="b">${fmtDob(student.dob)}</span></span>
      <span>រៀននៅ ៖ <span class="b">${escapeHtml(s.className || '')}</span></span>
    </div>
    <table>
      <thead><tr>
        <th style="width:6%;">ល.រ</th>
        <th colspan="2" style="width:30%;">មុខវិជ្ជា</th>
        <th style="width:14%;">ពិន្ទុអតិបរមា</th>
        <th style="width:14%;">ពិន្ទុទទួលបាន</th>
        <th style="width:12%;">លទ្ធផល</th>
        <th style="width:12%;">និទ្ទេស</th>
        <th style="width:12%;">ផ្សេងៗ</th>
      </tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="sum">
      <div>ចំនួនពិន្ទុសរុប ៖ <span class="b blue">${toKhmerNum((totalScore || 0).toFixed(0))}</span>
        &nbsp;&nbsp;&nbsp;ចំនួនមធ្យមភាគ ៖ <span class="b blue">${avg !== null ? toKhmerNum(avg.toFixed(2)) : '–'}</span>
        &nbsp;&nbsp;&nbsp;ចំណាត់ថ្នាក់ ៖ <span class="b" style="color:#c00;">${rankTxt}</span>
        &nbsp;&nbsp;&nbsp;លទ្ធផលប្រចាំខែ ៖ <span class="b" style="color:${overall.passed === false ? '#c62828' : '#1a7f37'};">${overallRes}</span></div>
      <div>អវត្តមានមានច្បាប់ ៖ <span class="b blue">${toKhmerNum2(abs.permission)}</span> ដង
        &nbsp;&nbsp;&nbsp;អវត្តមានឥតច្បាប់ ៖ <span class="b blue">${toKhmerNum2(abs.absent)}</span> ដង
        &nbsp;&nbsp;&nbsp;អវត្តមានសរុប ៖ <span class="b blue">${toKhmerNum2(abs.total)}</span> ដង
        &nbsp;&nbsp;&nbsp;និទ្ទេសប្រចាំខែ ៖ <span class="b blue">${escapeHtml(overall.label || '–')}</span></div>
    </div>
    <div class="date-line"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${s.schoolName ? escapeHtml(s.schoolName) + ', ' : ''}${dateStr}</div>
    <div class="signs">
      <div class="sign"><div>បានឃើញ និងឯកភាព</div><div>នាយកសាលា</div><div class="sp"></div><div style="font-weight:700;">${escapeHtml(s.principalName || '')}</div></div>
      <div class="sign"><div>អ្នកគ្រប់គ្រងថ្នាក់</div><div class="sp"></div><div style="font-weight:700;">${escapeHtml(s.teacherName || '')}</div></div>
    </div>
    <div class="parent-comment">
      <div class="pc-title">មតិរបស់មាតាបិតា-អាណាព្យាបាលសិស្ស</div>
      <div class="pc-line"></div>
      <div class="pc-line"></div>
    </div>
  </div>
</body></html>`;

  openPrintWindow(html, 900, 1100);
}

/* ========================================================
   តារាង​ស្រង់​ពិន្ទុ​តាម​មុខវិជ្ជា (Score tally by subject — ១០ មុខវិជ្ជា)
   ======================================================== */
const TALLY_SUBJECTS = [
  { label: 'ភាសាខ្មែរ',     aliases: ['ភាសាខ្មែរ'] },
  { label: 'សីលធម៌-ពលរដ្ឋ', aliases: ['សីលធម៌-ពលរដ្ឋ', 'សីលធម៌', 'សីលធម៌ពលរដ្ឋ', 'ពលរដ្ឋ'] },
  { label: 'ប្រវត្តិវិទ្យា',  aliases: ['ប្រវត្តិវិទ្យា', 'ប្រវត្តិ'] },
  { label: 'ភូមិវិទ្យា',     aliases: ['ភូមិវិទ្យា', 'ភូមិសាស្ត្រ'] },
  { label: 'គណិតវិទ្យា',     aliases: ['គណិតវិទ្យា', 'គណិត'] },
  { label: 'រូបវិទ្យា',      aliases: ['រូបវិទ្យា'] },
  { label: 'គីមីវិទ្យា',     aliases: ['គីមីវិទ្យា', 'គីមី'] },
  { label: 'ជីវវិទ្យា',      aliases: ['ជីវវិទ្យា', 'ជីវៈ', 'ជីវសាស្ត្រ'] },
  { label: 'ផែនដីវិទ្យា',    aliases: ['ផែនដីវិទ្យា', 'ផែនដី'] },
  { label: 'ភាសាបរទេស',     aliases: ['ភាសាបរទេស', 'ភាសាអង់គ្លេស', 'អង់គ្លេស', 'ភាសាបារាំង'] }
];
const TALLY_BINS = ['0', '1-10', '11-20', '21-30', '31-40', '41-50', '51-60', '61-70', '71-80', '81-90', '91-100', '101-110', '111-120', '121-130', '131-140', '141-150'];

function tallyBinIndex(score) {
  const v = Math.round(score);
  if (v <= 0) return 0;
  return Math.min(15, Math.floor((v - 1) / 10) + 1);
}

// រក​មុខវិជ្ជា​ដែល​ត្រូវ​នឹង​ជួរ​ស្ថិតិ​មួយ — ត្រូវ​នឹង​ឈ្មោះ​ពេញ ឬ​ឈ្មោះ​មូលដ្ឋាន (មុន​វង់ក្រចក)
// ដូច្នេះ​ភាសាខ្មែរ​ដែល​បែងចែក "ភាសាខ្មែរ (សរសេរតាមអាន)" + "ភាសាខ្មែរ (តែងសេចក្ដី)" ត្រូវ​បាន​ចាប់​ទាំង​ពីរ
function tallyMatchSubjects(def) {
  return appData.subjects.filter(sub => {
    const name = (sub.name || '').trim();
    if (def.aliases.includes(name)) return true;
    const base = name.replace(/\s*\(.*\)\s*$/, '').trim();
    return def.aliases.includes(base);
  });
}

// គណនា​ស្ថិតិ​មុខវិជ្ជា​មួយ តាម​ភេទ — ពិន្ទុ = (ឆមាសទី១ + ឆមាសទី២) ÷ ២
// បើ​មុខវិជ្ជា​បែងចែក​ជា​ច្រើន​ផ្នែក (ឧ. ភាសាខ្មែរ) → ពិន្ទុ = ផលបូក​ពិន្ទុ​គ្រប់​ផ្នែក
function computeSubjectTally(matched) {
  const res = { 'ស្រី': { bins: Array(16).fill(0), total: 0, pass: 0 }, 'ប្រុស': { bins: Array(16).fill(0), total: 0, pass: 0 } };
  const list = Array.isArray(matched) ? matched : (matched ? [matched] : []);
  if (list.length === 0) return res;
  const maxSum = list.reduce((a, s) => a + (s.maxScore || 0), 0) || 100;
  appData.students.forEach(st => {
    const g = (st.gender === 'ស្រី') ? 'ស្រី' : 'ប្រុស';
    let score = 0, hasAny = false;
    list.forEach(sub => {
      const ex = getExamData(st.id, sub.name);
      const vals = [parseFloat(ex.sem1), parseFloat(ex.sem2)].filter(v => !isNaN(v));
      if (vals.length === 0) return;
      score += vals.reduce((a, b) => a + b, 0) / vals.length; // មធ្យមភាគ​ឆមាស​នៃ​ផ្នែក​នេះ
      hasAny = true;
    });
    if (!hasAny) return;
    res[g].bins[tallyBinIndex(score)]++;
    res[g].total++;
    if (score >= maxSum / 2) res[g].pass++;
  });
  return res;
}

// ខ្លឹមសារ​តារាង (ប្រើ​ទាំង​លើ​អេក្រង់ និង​ពេល​ព្រីន)
function buildSubjectTallyTableHtml(forPrint) {
  const bd = 'border:1px solid #000;padding:2px 3px;color:#000;';
  const hbg = 'background:#c9d6e8;';
  const binFs = forPrint ? '9px' : '0.7rem';
  const head = `<thead>
    <tr>
      <th rowspan="2" style="${bd}${hbg}text-align:center;min-width:96px;">មុខវិជ្ជា</th>
      <th colspan="${TALLY_BINS.length + 1}" style="${bd}${hbg}text-align:center;">មធ្យមភាគពិន្ទុ (ពិន្ទុប្រឡងឆមាសទី១+ពិន្ទុប្រឡងឆមាសទី២) ÷ចែកនឹង២</th>
      <th rowspan="2" style="${bd}${hbg}text-align:center;min-width:36px;">សរុប</th>
      <th rowspan="2" style="${bd}${hbg}text-align:center;min-width:46px;">សរុបសិស្សជាប់</th>
    </tr>
    <tr>
      <th style="${bd}${hbg}text-align:center;min-width:34px;">ភេទ</th>
      ${TALLY_BINS.map(b => `<th style="${bd}${hbg}text-align:center;min-width:32px;font-size:${binFs};">${escapeHtml(b)}</th>`).join('')}
    </tr>
  </thead>`;

  const rows = TALLY_SUBJECTS.map(def => {
    const matched = tallyMatchSubjects(def);
    const t = computeSubjectTally(matched);
    const cellsFor = (g) => `
      <td style="${bd}text-align:center;background:#eef2f8;">${g}</td>
      ${t[g].bins.map(n => `<td style="${bd}text-align:center;">${toKhmerNum(n)}</td>`).join('')}
      <td style="${bd}text-align:center;font-weight:600;">${toKhmerNum(t[g].total)}</td>
      <td style="${bd}text-align:center;">${toKhmerNum(t[g].pass)}</td>`;
    return `<tr>
        <td rowspan="2" style="${bd}padding:3px 6px;text-align:center;background:#dbe4f0;font-weight:600;">${escapeHtml(def.label)}</td>
        ${cellsFor('ស្រី')}
      </tr><tr>${cellsFor('ប្រុស')}</tr>`;
  }).join('');

  return `<table style="width:100%;border-collapse:collapse;font-size:${forPrint ? '10px' : '0.78rem'};">${head}<tbody>${rows}</tbody></table>`;
}

// ផ្នែក​ព័ត៌មាន​ខាង​លើ (លេខកូដ​សាលា ខេត្ត សាលា ថ្នាក់ ...)
function subjectTallyInfoHtml() {
  const s = appData.settings;
  const dot = '<span style="display:inline-block;min-width:120px;border-bottom:1px dotted #000;">&nbsp;</span>';
  const val = v => v ? `<strong style="color:#1565c0;">${escapeHtml(v)}</strong>` : dot;
  return `<div style="display:flex;flex-wrap:wrap;font-size:13px;line-height:2;margin:6px 0 10px;">
      <div style="flex:1 1 33%;">លេខកូដសាលា ៖ ${dot}</div>
      <div style="flex:1 1 33%;">ឈ្មោះរាជធានីខេត្ត ៖ ${val(s.provinceName)}</div>
      <div style="flex:1 1 33%;">ឈ្មោះក្រុង/ស្រុក/ខណ្ឌ ៖ ${dot}</div>
      <div style="flex:1 1 33%;">ឈ្មោះឃុំ/សង្កាត់ ៖ ${dot}</div>
      <div style="flex:1 1 33%;">ឈ្មោះសាលា ៖ ${val(s.schoolName)}</div>
      <div style="flex:1 1 33%;">លេខទូរស័ព្ទអ្នកបំពេញ ៖ ${dot}</div>
      <div style="flex:1 1 33%;">សម្រាប់ថ្នាក់ទី ៖ ${val(s.className)}</div>
    </div>`;
}

function renderSubjectTally() {
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">តារាងស្រង់ពិន្ទុតាមមុខវិជ្ជា</h2>
      <div class="page-actions">
        <button class="btn btn-success neon-runner" style="display:inline-flex; align-items:center; gap:6px;" onclick="printSubjectTallyDoc()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg> ព្រីនឯកសារផ្លូវការ
        </button>
      </div>
    </div>
    ${printHeader(`តារាងស្រង់ពិន្ទុតាមមុខវិជ្ជា — ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${appData.settings.schoolYear}`)}
    <div class="card" style="padding:14px 18px;">${subjectTallyInfoHtml()}</div>
    <div class="table-wrapper" style="margin-top:12px;">${buildSubjectTallyTableHtml(false)}</div>
    <div class="card" style="margin-top:10px;padding:12px 18px;font-size:0.82rem;color:var(--text-secondary);">
      <i class="fas fa-circle-info official-icon" style="color:var(--accent);"></i>ពិន្ទុ​ដែល​ប្រើ ៖ មធ្យមភាគ (ឆមាសទី១ + ឆមាសទី២) ÷ ២ ក្នុង​មួយ​មុខវិជ្ជា ។
      <strong>សរុបសិស្សជាប់</strong> ៖ សិស្ស​ដែល​បាន​ពិន្ទុ ≥ ៥០% នៃ​ពិន្ទុ​អតិបរមា ។ (រាប់​តែ​សិស្ស​ដែល​មាន​ពិន្ទុ​ឆមាស)
    </div>
  `;
}

/* ព្រីន​ឯកសារ​ផ្លូវការ — តារាង​ស្រង់​ពិន្ទុ (A4 ផ្ដេក) */
function printSubjectTallyDoc() {
  if (appData.students.length === 0) { showToast('⚠️ មិន​ទាន់​មាន​សិស្ស', true); return; }
  const s = appData.settings;
  const html = `<!DOCTYPE html>
<html lang="km"><head><meta charset="UTF-8">
<title>តារាងស្រង់ពិន្ទុតាមមុខវិជ្ជា</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box;}
  body{font-family:'Noto Sans Khmer',sans-serif;color:#000;font-size:11px;background:#fff;}
  .doc{padding:8mm;}
  .title{text-align:center;font-family:'Noto Serif Khmer',serif;font-weight:700;font-size:15px;color:#1a237e;background:#dbe4f0;padding:6px;margin-bottom:8px;}
  .print-bar{background:#1a237e;color:#fff;padding:10px;text-align:center;}
  .print-bar button{background:#ffd54f;color:#1a237e;border:none;padding:7px 18px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;margin:0 4px;}
  @media screen{ body{background:#e9edf5;} .doc{max-width:297mm;margin:14px auto;background:#fff;box-shadow:0 2px 16px rgba(0,0,0,.15);} }
  @media print{ @page{size:A4 landscape;margin:7mm;} .doc{padding:0;} .print-bar{display:none;} body{-webkit-print-color-adjust:exact;print-color-adjust:exact;} }
</style></head><body>
  <div class="print-bar"><button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button></div>
  <div class="doc">
    <div class="title">តារាងស្រង់ពិន្ទុតាមមុខវិជ្ជាសម្រាប់ក្នុងសាលាមធ្យមសិក្សា&nbsp;&nbsp;ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</div>
    ${subjectTallyInfoHtml()}
    ${buildSubjectTallyTableHtml(true)}
    <div style="display:flex;justify-content:flex-end;margin-top:16px;font-size:12px;line-height:2.3;">
      <div style="text-align:left;">
        <div>បំពេញនៅថ្ងៃទី ៖ <span style="display:inline-block;min-width:170px;border-bottom:1px dotted #000;"></span></div>
        <div>បំពេញដោយ ៖ <span style="display:inline-block;min-width:170px;border-bottom:1px dotted #000;"></span></div>
        <div>ហត្ថលេខា ៖ <span style="display:inline-block;min-width:170px;border-bottom:1px dotted #000;"></span></div>
      </div>
    </div>
  </div>
</body></html>`;
  openPrintWindow(html, 1200, 800);
}

/* ========================================================
   ព្រឹត្តិបត្រ​ពិន្ទុ​ប្រចាំ​ឆ្នាំ (Annual bulletin — single student)
   ======================================================== */
// មធ្យមភាគ​ពិន្ទុ​ខែ​ក្នុង​ឆមាស​មួយ​សម្រាប់​មុខវិជ្ជា (which=1 → m1,m2,m3 ; which=2 → m4,m5,m6)
function ab_monthlyAvg(ex, which) {
  const keys = which === 1 ? ['m1', 'm2', 'm3'] : ['m4', 'm5', 'm6'];
  const vals = keys.map(k => parseFloat(ex[k])).filter(v => !isNaN(v));
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : NaN;
}
// មេគុណសរុប "គោលដៅ" សម្រាប់មធ្យមភាគខែ (ab_monthlyAvg) ក្នុងឆមាសណាមួយ = មេគុណខ្ពស់បំផុតដែលសិស្សណាម្នាក់ក្នុងថ្នាក់សម្រេចបាន
function ab_getMonCoefMax(which) {
  let maxCoef = 0;
  appData.students.forEach(s => {
    let coefSum = 0;
    appData.subjects.forEach(sub => {
      const ex = getExamData(s.id, sub.name);
      if (!isNaN(ab_monthlyAvg(ex, which))) coefSum += (sub.coefficient || 1);
    });
    if (coefSum > maxCoef) maxCoef = coefSum;
  });
  return maxCoef;
}
// គណនា​ស្ថិតិ​ប្រចាំ​ឆ្នាំ​សម្រាប់​សិស្ស​ម្នាក់
function ab_compute(studentId) {
  let s1Mon = 0, s1MonHas = false, s2Mon = 0, s2MonHas = false;
  let s1Exam = 0, s1ExamHas = false, s2Exam = 0, s2ExamHas = false;
  let sumS1 = 0, sumS2 = 0;
  const s1MonCoefMax = ab_getMonCoefMax(1);
  const s2MonCoefMax = ab_getMonCoefMax(2);
  const s1ExamCoefMax = getExaminedCoef(appData.subjects, 'sem1');
  const s2ExamCoefMax = getExaminedCoef(appData.subjects, 'sem2');
  const perSubj = {};
  appData.subjects.forEach(sub => {
    const ex = getExamData(studentId, sub.name);
    const c = sub.coefficient || 1;
    const e1 = parseFloat(ex.sem1), e2 = parseFloat(ex.sem2);
    const m1 = ab_monthlyAvg(ex, 1), m2 = ab_monthlyAvg(ex, 2);
    if (!isNaN(e1)) { s1Exam += e1 * c; s1ExamHas = true; sumS1 += e1; }
    if (!isNaN(e2)) { s2Exam += e2 * c; s2ExamHas = true; sumS2 += e2; }
    if (!isNaN(m1)) { s1Mon += m1 * c; s1MonHas = true; }
    if (!isNaN(m2)) { s2Mon += m2 * c; s2MonHas = true; }
    const yvals = [e1, e2].filter(v => !isNaN(v));
    perSubj[sub.name] = {
      sem1: isNaN(e1) ? null : e1,
      sem2: isNaN(e2) ? null : e2,
      year: yvals.length ? yvals.reduce((a, b) => a + b, 0) / yvals.length : null
    };
  });
  const s1MonAvg = s1MonHas && s1MonCoefMax ? s1Mon / s1MonCoefMax : 0;
  const s2MonAvg = s2MonHas && s2MonCoefMax ? s2Mon / s2MonCoefMax : 0;
  const s1ExamAvg = s1ExamHas && s1ExamCoefMax ? s1Exam / s1ExamCoefMax : 0;
  const s2ExamAvg = s2ExamHas && s2ExamCoefMax ? s2Exam / s2ExamCoefMax : 0;
  const s1Avg = (s1MonAvg + s1ExamAvg) / 2;
  const s2Avg = (s2MonAvg + s2ExamAvg) / 2;
  return {
    perSubj,
    s1MonAvg, s2MonAvg, yMonAvg: (s1MonAvg + s2MonAvg) / 2,
    s1ExamAvg, s2ExamAvg, yExamAvg: (s1ExamAvg + s2ExamAvg) / 2,
    s1Avg, s2Avg, yAvg: (s1Avg + s2Avg) / 2,
    sumS1, sumS2, sumY: (sumS1 + sumS2) / 2,
    hasAny: s1ExamHas || s2ExamHas || s1MonHas || s2MonHas
  };
}
// ចំណាត់ថ្នាក់ ៖ ១ + ចំនួន​សិស្ស​ដែល​មាន​តម្លៃ​ខ្ពស់​ជាង (ស្មើ → ដូចគ្នា)
function ab_rank(values, v) {
  if (v === null || v === undefined || isNaN(v)) return null;
  let greater = 0;
  values.forEach(x => { if (x !== null && !isNaN(x) && x > v) greater++; });
  return greater + 1;
}
// និទ្ទេស​មុខវិជ្ជា (តាម​ពិន្ទុ​ធៀប /៥០) — ៤ កម្រិត ដូច​គម្រូ
function ab_descriptor(norm) {
  if (isNaN(norm) || norm === null) return '–';
  if (norm >= 40) return 'ល្អ';
  if (norm >= 30) return 'ល្អបង្គួរ';
  if (norm >= 25) return 'មធ្យម';
  return 'ខ្សោយ';
}

function ab_buildTableHtml(student, forPrint) {
  const all = appData.students.map(st => ({ id: st.id, c: ab_compute(st.id) }));
  const me = all.find(x => x.id === student.id).c;
  const fs = forPrint ? '11px' : '0.8rem';
  const bd = 'border:1px solid #000;padding:2px 5px;';
  const hbg = "background:#fff59d;color:#000;font-family:'Khmer OS Muol Light','Khmer OS Muol','Moul','Noto Serif Khmer',serif;";
  const km = v => (v === null || v === undefined || isNaN(v)) ? '–' : toKhmerNum(v.toFixed(0));
  const km2 = v => (v === null || v === undefined || isNaN(v)) ? '–' : toKhmerNum(v.toFixed(2));
  const rk = v => v === null ? '' : `<span style="color:#c00;font-weight:600;">${toKhmerNum(v)}</span>`;

  // ជួរ​មុខវិជ្ជា
  const subjRows = appData.subjects.map(sub => {
    const ps = me.perSubj[sub.name];
    const max = sub.maxScore || 100;
    const s1Vals = all.map(x => x.c.perSubj[sub.name].sem1);
    const s2Vals = all.map(x => x.c.perSubj[sub.name].sem2);
    const yVals = all.map(x => x.c.perSubj[sub.name].year);
    const normYear = ps.year === null ? NaN : (ps.year / max) * 50;
    return `<tr>
      <td style="${bd}padding-left:8px;">${escapeHtml(sub.name)}</td>
      <td style="${bd}text-align:center;">${km(ps.sem1)}</td>
      <td style="${bd}text-align:center;">${rk(ab_rank(s1Vals, ps.sem1))}</td>
      <td style="${bd}text-align:center;">${km(ps.sem2)}</td>
      <td style="${bd}text-align:center;">${rk(ab_rank(s2Vals, ps.sem2))}</td>
      <td style="${bd}text-align:center;">${km(ps.year)}</td>
      <td style="${bd}text-align:center;">${rk(ab_rank(yVals, ps.year))}</td>
      <td style="${bd}text-align:center;">${ab_descriptor(normYear)}</td>
      <td style="${bd}"></td>
    </tr>`;
  }).join('');

  // ជួរ​សង្ខេប (មាន​ចំណាត់ថ្នាក់)
  function sumRow(label, s1, s2, y, arrS1, arrS2, arrY, dec) {
    const f = dec ? km2 : km;
    return `<tr style="background:#f3f6fb;color:#000;font-weight:600;">
      <td style="${bd}padding-left:8px;">${label}</td>
      <td style="${bd}text-align:center;">${f(s1)}</td>
      <td style="${bd}text-align:center;">${rk(ab_rank(arrS1, s1))}</td>
      <td style="${bd}text-align:center;">${f(s2)}</td>
      <td style="${bd}text-align:center;">${rk(ab_rank(arrS2, s2))}</td>
      <td style="${bd}text-align:center;">${f(y)}</td>
      <td style="${bd}text-align:center;">${rk(ab_rank(arrY, y))}</td>
      <td style="${bd}"></td><td style="${bd}"></td>
    </tr>`;
  }
  const A = { sumS1: all.map(x => x.c.sumS1), sumS2: all.map(x => x.c.sumS2), sumY: all.map(x => x.c.sumY),
    s1Mon: all.map(x => x.c.s1MonAvg), s2Mon: all.map(x => x.c.s2MonAvg), yMon: all.map(x => x.c.yMonAvg),
    s1Ex: all.map(x => x.c.s1ExamAvg), s2Ex: all.map(x => x.c.s2ExamAvg), yEx: all.map(x => x.c.yExamAvg),
    s1Av: all.map(x => x.c.s1Avg), s2Av: all.map(x => x.c.s2Avg), yAv: all.map(x => x.c.yAvg) };
  const sumRows =
    sumRow('សរុបពិន្ទុប្រឡងឆមាស', me.sumS1, me.sumS2, me.sumY, A.sumS1, A.sumS2, A.sumY, false) +
    sumRow('ម.ពិន្ទុខែប្រចាំឆមាស', me.s1MonAvg, me.s2MonAvg, me.yMonAvg, A.s1Mon, A.s2Mon, A.yMon, true) +
    sumRow('ម.ពិន្ទុប្រឡងឆមាស', me.s1ExamAvg, me.s2ExamAvg, me.yExamAvg, A.s1Ex, A.s2Ex, A.yEx, true) +
    sumRow('ម.ពិន្ទុប្រចាំឆមាស', me.s1Avg, me.s2Avg, me.yAvg, A.s1Av, A.s2Av, A.yAv, true);

  return `<table style="width:100%;border-collapse:collapse;font-size:${fs};background:#fff;color:#000;font-family:'Khmer OS Siemreap','Noto Sans Khmer',sans-serif;">
    <thead>
      <tr>
        <th rowspan="2" style="${bd}${hbg}text-align:center;min-width:120px;">មុខវិជ្ជា</th>
        <th colspan="2" style="${bd}${hbg}text-align:center;">ឆមាសទី១</th>
        <th colspan="2" style="${bd}${hbg}text-align:center;">ឆមាសទី២</th>
        <th colspan="2" style="${bd}${hbg}text-align:center;">ប្រចាំឆ្នាំ</th>
        <th rowspan="2" style="${bd}${hbg}text-align:center;">និទ្ទេស</th>
        <th rowspan="2" style="${bd}${hbg}text-align:center;min-width:120px;">ហត្ថលេខា និងឈ្មោះគ្រូមុខវិជ្ជា</th>
      </tr>
      <tr>
        <th style="${bd}${hbg}text-align:center;">ពិន្ទុ</th><th style="${bd}${hbg}text-align:center;">ចំ.ថ្នាក់</th>
        <th style="${bd}${hbg}text-align:center;">ពិន្ទុ</th><th style="${bd}${hbg}text-align:center;">ចំ.ថ្នាក់</th>
        <th style="${bd}${hbg}text-align:center;">ពិន្ទុ</th><th style="${bd}${hbg}text-align:center;">ចំ.ថ្នាក់</th>
      </tr>
    </thead>
    <tbody>${subjRows}${sumRows}</tbody>
  </table>`;
}

// ផ្នែក​ព័ត៌មាន​សិស្ស + បាត (សីលធម៌ / អវត្តមាន)
function ab_infoTop(student) {
  const s = appData.settings;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  function fmtDob(v) {
    if (!v) return '..........................';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${toKhmerNum(parseInt(m[3],10))} ${khMonths[parseInt(m[2],10)-1]||''} ${toKhmerNum(m[1])}`;
    return escapeHtml(String(v));
  }
  return `<div style="display:flex;justify-content:space-between;font-size:13.5px;margin:5px 0;padding:0 6px;">
      <span>គោត្តនាម និងនាម ៖ <strong style="color:#1565c0;">${escapeHtml(student.nameKh || '')}</strong></span>
      <span>ភេទ ៖ <strong style="color:#1565c0;">${escapeHtml(student.gender || '')}</strong></span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:13.5px;margin:5px 0 10px;padding:0 6px;">
      <span>ថ្ងៃខែឆ្នាំកំណើត ៖ <strong style="color:#1565c0;">${fmtDob(student.dob)}</strong></span>
      <span>រៀននៅ ៖ <strong style="color:#1565c0;">${escapeHtml(s.className || '')}</strong></span>
    </div>`;
}
function ab_infoBottom(student) {
  // អវត្តមាន​ប្រចាំ​ឆ្នាំ (សរុប​គ្រប់​ខែ​ដែល​មាន​កំណត់​ត្រា)
  let permission = 0, absent = 0;
  Object.keys(appData.attendance).forEach(d => {
    const day = appData.attendance[d] || {};
    ATT_SESSIONS.forEach(sess => {
      const stt = (day[sess.key] || {})[student.id];
      if (stt === 'absent') absent++;
      else if (stt === 'permission') permission++;
    });
  });
  const dot = '<span style="display:inline-block;min-width:70px;border-bottom:1px dotted #000;">&nbsp;</span>';
  return `<div style="display:flex;flex-wrap:wrap;font-size:13px;line-height:2.2;margin-top:12px;padding:0 6px;">
      <div style="flex:1 1 33%;">សីលធម៌សម្បទា ៖ ${dot}</div>
      <div style="flex:1 1 33%;">ពលកម្មបង្កបង្កើនផល ៖ ${dot}</div>
      <div style="flex:1 1 33%;">សុខភាព អនាម័យ ៖ ${dot}</div>
      <div style="flex:1 1 33%;">អវត្តមានមានច្បាប់ ៖ <strong style="color:#1565c0;">${toKhmerNum2(permission)}</strong> ដង</div>
      <div style="flex:1 1 33%;">អវត្តមានឥតច្បាប់ ៖ <strong style="color:#1565c0;">${toKhmerNum2(absent)}</strong> ដង</div>
      <div style="flex:1 1 33%;">អវត្តមានសរុបចំនួន ៖ <strong style="color:#1565c0;">${toKhmerNum2(permission + absent)}</strong> ដង</div>
    </div>`;
}

let _abSelectedId = null;
function renderAnnualBulletin() {
  const opts = appData.students.map(st => `<option value="${escapeHtml(st.nameKh || '')}"></option>`).join('');
  const selected = _abSelectedId ? appData.students.find(s => s.id === _abSelectedId) : null;
  document.getElementById('main-content').innerHTML = `
    <div class="page-header page-header--sticky">
      <h2 class="page-title">ព្រឹត្តិបត្រពិន្ទុប្រចាំឆ្នាំ</h2>
      <div class="page-actions">
        <input id="ab-search" list="ab-list" autocomplete="off" placeholder="🔍 ស្វែងរក​ឈ្មោះ​សិស្ស..."
          onkeydown="if(event.key==='Enter'){event.preventDefault();abSelectStudent();}"
          style="padding:9px 12px;border:1px solid var(--border);border-radius:6px;font-family:inherit;font-size:0.9rem;min-width:200px;background:var(--bg-secondary);color:var(--text-primary);" />
        <datalist id="ab-list">${opts}</datalist>
        <button class="btn btn-secondary" onclick="abSelectStudent()">បង្ហាញ</button>
        ${selected ? `<button class="btn btn-success neon-runner" onclick="printAnnualBulletinDoc()"><i class="fas fa-file-lines official-icon"></i>ព្រីនឯកសារផ្លូវការ</button>` : ''}
      </div>
    </div>
    ${selected ? `
      <div class="card" style="padding:16px 20px;">
        ${ab_infoTop(selected)}
        <div class="table-wrapper" style="margin-top:8px;">${ab_buildTableHtml(selected, false)}</div>
        ${ab_infoBottom(selected)}
      </div>
      <div class="card" style="margin-top:10px;padding:12px 18px;font-size:0.82rem;color:var(--text-secondary);">
        <i class="fas fa-circle-info official-icon" style="color:var(--accent);"></i>ពិន្ទុ​ប្រចាំ​ឆ្នាំ = (ឆមាសទី១ + ឆមាសទី២) ÷ ២ ។ ម.ពិន្ទុ​ប្រចាំ​ឆមាស = (ម.ពិន្ទុ​ខែ + ម.ពិន្ទុ​ប្រឡង) ÷ ២ ។
        ផ្នែក​សីលធម៌​សម្បទា/ពលកម្ម/សុខភាព ទុក​ឲ្យ​បំពេញ​ដោយ​ដៃ (ប្រព័ន្ធ​មិន​រក្សា​ទុក​ពិន្ទុ​ឫកពារ)។
      </div>` : `
      <div class="card" style="padding:40px;text-align:center;color:var(--text-secondary);">
        សូម​វាយ ឬ​ជ្រើស​ឈ្មោះ​សិស្ស​ខាង​លើ ដើម្បី​បង្ហាញ​ព្រឹត្តិបត្រ​ពិន្ទុ​ប្រចាំ​ឆ្នាំ។
      </div>`}
  `;
  if (selected && document.getElementById('ab-search')) document.getElementById('ab-search').value = selected.nameKh || '';
}
function abSelectStudent() {
  const q = (document.getElementById('ab-search')?.value || '').trim();
  if (!q) { showToast('⚠️ សូម​វាយ ឬ​ជ្រើស​ឈ្មោះ​សិស្ស', true); return; }
  let st = appData.students.find(x => (x.nameKh || '').trim() === q);
  if (!st) { const m = appData.students.filter(x => (x.nameKh || '').includes(q)); if (m.length === 1) st = m[0]; }
  if (!st) { showToast('⚠️ រក​មិន​ឃើញ​សិស្ស​ឈ្មោះ​នេះ', true); return; }
  _abSelectedId = st.id;
  renderAnnualBulletin();
}

function printAnnualBulletinDoc() {
  const student = _abSelectedId ? appData.students.find(s => s.id === _abSelectedId) : null;
  if (!student) { showToast('⚠️ សូម​ជ្រើស​សិស្ស​មុន', true); return; }
  const s = appData.settings;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const today = new Date();
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;
  const html = `<!DOCTYPE html>
<html lang="km"><head><meta charset="UTF-8"><title>ព្រឹត្តិបត្រពិន្ទុប្រចាំឆ្នាំ - ${escapeHtml(student.nameKh || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box;}
  body{font-family:'Khmer OS Siemreap','Noto Sans Khmer',sans-serif;color:#000;font-size:12px;background:#fff;}
  .doc{padding:12mm 12mm;}
  .head{display:flex;justify-content:space-between;align-items:flex-start;}
  .head div{text-align:center;line-height:1.7;}
  .kingdom{font-family:'Moul','Noto Serif Khmer',serif;font-size:15px;}
  .motto{font-family:'Moul','Noto Serif Khmer',serif;font-size:13px;}
  .deco{font-size:18px;}
  .title{text-align:center;font-family:'Moul','Noto Serif Khmer',serif;font-size:19px;color:#c0157d;margin:14px 0 2px;}
  .subtitle{text-align:center;font-size:14px;font-weight:600;color:#1565c0;margin-bottom:10px;}
  .print-bar{background:#1a237e;color:#fff;padding:10px;text-align:center;}
  .print-bar button{background:#ffd54f;color:#1a237e;border:none;padding:7px 18px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;margin:0 4px;}
  .signs{display:flex;justify-content:space-between;margin-top:24px;text-align:center;font-size:13px;}
  .sign{width:46%;}
  .sign .sp{height:50px;}
  @media screen{ body{background:#e9edf5;} .doc{max-width:210mm;margin:14px auto;background:#fff;box-shadow:0 2px 16px rgba(0,0,0,.15);} }
  @media print{ @page{size:A4 portrait;margin:10mm;} .doc{padding:0;max-width:none;box-shadow:none;margin:0;} .print-bar{display:none;} body{-webkit-print-color-adjust:exact;print-color-adjust:exact;} }
</style></head><body>
  <div class="print-bar"><button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button></div>
  <div class="doc">
    <div class="head">
      <div>
        ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
        ${s.schoolName ? `<div style="font-weight:700;">${escapeHtml(s.schoolName)}</div>` : ''}
      </div>
      <div><div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div><div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div><div class="deco">៚</div></div>
    </div>
    <div class="title">ព្រឹត្តិបត្រពិន្ទុប្រចាំឆ្នាំសិក្សា</div>
    <div class="subtitle">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</div>
    ${ab_infoTop(student)}
    ${ab_buildTableHtml(student, true)}
    ${ab_infoBottom(student)}
    <div style="text-align:right;font-style:italic;margin-top:16px;font-size:12px;"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${s.schoolName ? escapeHtml(s.schoolName) + ', ' : ''}${dateStr}</div>
    <div class="signs">
      <div class="sign"><div>បានឃើញ និងឯកភាព</div><div>នាយកសាលា</div><div class="sp"></div><div style="font-weight:700;">${escapeHtml(s.principalName || '')}</div></div>
      <div class="sign"><div>អ្នកគ្រប់គ្រងថ្នាក់</div><div class="sp"></div><div style="font-weight:700;">${escapeHtml(s.teacherName || '')}</div></div>
    </div>
  </div>
</body></html>`;
  openPrintWindow(html, 900, 1100);
}

/* ========================================================
   ស្ថិតិ​សិស្ស​តាម​អាយុ (Student age distribution)
   ======================================================== */
function _kh2ar(str) { // បំលែង​លេខ​ខ្មែរ → អារ៉ាប់
  const map = { '០':'0','១':'1','២':'2','៣':'3','៤':'4','៥':'5','៦':'6','៧':'7','៨':'8','៩':'9' };
  return String(str || '').replace(/[០-៩]/g, d => map[d]);
}
function _ageRefYear() {
  const m = _kh2ar(appData.settings.schoolYear).match(/\d{4}/);
  return m ? parseInt(m[0], 10) : new Date().getFullYear();
}
function ageStats_compute() {
  const ref = _ageRefYear();
  const labels = ['<=12', '13', '14', '15', '16', '17', '18', '19', '20', '21+'];
  const blank = () => ({ np: { t: 0, f: 0 }, rp: { t: 0, f: 0 }, tot: { t: 0, f: 0 } });
  const rows = {};
  labels.forEach(l => rows[l] = blank());
  const totalRow = blank();
  let noDob = 0;
  appData.students.forEach(st => {
    const by = parseInt(_kh2ar(st.dob).slice(0, 4), 10);
    if (isNaN(by)) { noDob++; return; }
    const age = ref - by;
    let key;
    if (age <= 12) key = '<=12';
    else if (age >= 21) key = '21+';
    else key = String(age);
    if (!rows[key]) key = '21+';
    const isF = st.gender === 'ស្រី';
    const cat = st.isRepeater === true ? 'rp' : 'np';
    rows[key][cat].t++; if (isF) rows[key][cat].f++;
    rows[key].tot.t++; if (isF) rows[key].tot.f++;
    totalRow[cat].t++; if (isF) totalRow[cat].f++;
    totalRow.tot.t++; if (isF) totalRow.tot.f++;
  });
  return { ref, labels, rows, totalRow, noDob };
}

function ageStats_tableHtml(forPrint) {
  const d = ageStats_compute();
  const bd = forPrint 
    ? "border: 1px solid #000; padding: 4px 8px; color: #000; font-family:'Khmer OS Siemreap', sans-serif;" 
    : "border: 1px solid var(--border); padding: 8px 14px; color: var(--text-primary); font-family:'Siemreap', sans-serif;";
  const hbg = forPrint
    ? "background: #f1f5f9; color: #000; font-weight: 700; font-family:'Moul', serif;"
    : "background: var(--bg-primary); color: var(--text-primary); font-weight: 700; font-family:'Siemreap', sans-serif;";
  const num = n => forPrint ? `<span style="color:#000;">${toKhmerNum2(n)}</span>` : `<span style="color:var(--accent); font-weight:600;">${toKhmerNum2(n)}</span>`;
  const blk = n => toKhmerNum2(n);
  const rowHtml = (label, r, bold) => `<tr${bold ? ` style="font-weight:700; background:${forPrint ? '#f1f5f9' : 'rgba(180,83,9,0.05)'};"` : ''}>
      <td style="${bd}text-align:center;${bold ? 'font-weight:700;' : ''}">${escapeHtml(label)}</td>
      <td style="${bd}text-align:center;">${blk(r.np.t)}</td>
      <td style="${bd}text-align:center;">${num(r.np.f)}</td>
      <td style="${bd}text-align:center;">${blk(r.rp.t)}</td>
      <td style="${bd}text-align:center;">${num(r.rp.f)}</td>
      <td style="${bd}text-align:center;">${blk(r.tot.t)}</td>
      <td style="${bd}text-align:center;">${num(r.tot.f)}</td>
    </tr>`;
  const body = d.labels.map(l => rowHtml(l, d.rows[l], false)).join('') + rowHtml('សរុប', d.totalRow, true);
  const fs = forPrint ? '12px' : '0.9rem';
  const ageMin = forPrint ? 70 : 60;
  const colMin = forPrint ? 48 : 55;
  const table = `<table style="border-collapse:collapse;width:100%;max-width:800px;font-size:${fs};background:var(--bg-secondary);color:var(--text-primary);margin:0 auto;box-shadow:var(--shadow);border-radius:8px;overflow:hidden;">
    <thead>
      <tr>
        <th rowspan="3" style="${bd}${hbg}text-align:center;min-width:${ageMin}px;">អាយុ (ឆ្នាំ)</th>
        <th colspan="6" style="${bd}${hbg}text-align:center;font-weight:700;">ចំនួនសិស្ស</th>
      </tr>
      <tr>
        <th colspan="2" style="${bd}${hbg}text-align:center;">សិស្សថ្មី/ឡើងថ្នាក់</th>
        <th colspan="2" style="${bd}${hbg}text-align:center;">សិស្សត្រួតថ្នាក់</th>
        <th colspan="2" style="${bd}${hbg}text-align:center;">សរុប</th>
      </tr>
      <tr>
        <th style="${bd}${hbg}text-align:center;min-width:${colMin}px;">សរុប</th><th style="${bd}${hbg}text-align:center;min-width:${colMin}px;">ស្រី</th>
        <th style="${bd}${hbg}text-align:center;min-width:${colMin}px;">សរុប</th><th style="${bd}${hbg}text-align:center;min-width:${colMin}px;">ស្រី</th>
        <th style="${bd}${hbg}text-align:center;min-width:${colMin}px;">សរុប</th><th style="${bd}${hbg}text-align:center;min-width:${colMin}px;">ស្រី</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
  </table>`;
  if (forPrint) return table;
  return `<div style="width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:4px;">${table}</div>`;
}

// ក្ដារពណ៌សម្រាប់ក្រាប/ដ្យាក្រាម
function ageStats_palette() {
  return ['#3B82F6','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#14B8A6','#F97316','#6366F1','#84CC16'];
}

// ក្រាបផ្លិត (Bar chart) បង្ហាញចំនួន + ភាគរយសិស្សតាមអាយុ
function ageStats_barChartHtml(d) {
  const total = d.totalRow.tot.t || 0;
  const palette = ageStats_palette();
  const maxVal = Math.max(1, ...d.labels.map(l => d.rows[l].tot.t));
  const bars = d.labels.map((l, i) => {
    const v = d.rows[l].tot.t;
    const pct = total ? (v / total * 100) : 0;
    const h = total ? Math.max(v ? 3 : 0, Math.round((v / maxVal) * 100)) : 0;
    const color = palette[i % palette.length];
    return `
      <div style="display:flex;flex-direction:column;align-items:center;flex:1;min-width:30px;">
        <div style="font-size:0.7rem;font-weight:700;color:${color};margin-bottom:3px;white-space:nowrap;">${v ? toKhmerNum2(v) : ''}</div>
        <div style="width:100%;max-width:32px;height:150px;display:flex;align-items:flex-end;background:var(--border);border-radius:6px 6px 2px 2px;overflow:hidden;">
          <div style="width:100%;height:${h}%;background:linear-gradient(180deg, ${color}, ${color}99);border-radius:6px 6px 2px 2px;" title="អាយុ ${l}: ${v} (${pct.toFixed(1)}%)"></div>
        </div>
        <div style="font-size:0.68rem;color:var(--text-secondary);margin-top:5px;">${l}</div>
        <div style="font-size:0.64rem;color:${color};font-weight:700;">${pct ? toKhmerNum(pct.toFixed(1)) + '%' : ''}</div>
      </div>`;
  }).join('');
  return `
    <div class="card" style="padding:18px;margin-top:10px;">
      <h3 style="margin:0 0 14px;font-size:1rem;color:var(--text-primary);"><i class="fas fa-chart-bar official-icon" style="color:var(--accent-dark);"></i>ក្រាបផ្លិត — ចំនួន​សិស្ស​តាម​អាយុ</h3>
      <div style="display:flex;align-items:flex-end;gap:8px;overflow-x:auto;padding-bottom:6px;">${bars}</div>
    </div>`;
}

// ដ្យាក្រាមរាង​ដូណាត់ (Donut chart) បង្ហាញភាគរយសិស្សតាមអាយុ
function ageStats_donutChartHtml(d) {
  const total = d.totalRow.tot.t || 0;
  const palette = ageStats_palette();
  const cx = 90, cy = 90, r = 72, rInner = 44;
  let angle = -90;
  const segs = [];
  const legend = [];
  d.labels.forEach((l, i) => {
    const v = d.rows[l].tot.t;
    const color = palette[i % palette.length];
    if (v && total) {
      const pct = v / total * 100;
      const sweep = pct / 100 * 360;
      const end = angle + sweep;
      const largeArc = sweep > 180 ? 1 : 0;
      const rad = x => x * Math.PI / 180;
      const x1 = cx + r * Math.cos(rad(angle)), y1 = cy + r * Math.sin(rad(angle));
      const x2 = cx + r * Math.cos(rad(end)), y2 = cy + r * Math.sin(rad(end));
      const xi1 = cx + rInner * Math.cos(rad(end)), yi1 = cy + rInner * Math.sin(rad(end));
      const xi2 = cx + rInner * Math.cos(rad(angle)), yi2 = cy + rInner * Math.sin(rad(angle));
      const path = `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L ${xi1.toFixed(2)} ${yi1.toFixed(2)} A ${rInner} ${rInner} 0 ${largeArc} 0 ${xi2.toFixed(2)} ${yi2.toFixed(2)} Z`;
      segs.push(`<path d="${path}" fill="${color}" stroke="var(--bg-secondary)" stroke-width="1.5"><title>អាយុ ${l}: ${toKhmerNum2(v)} (${pct.toFixed(1)}%)</title></path>`);
      angle = end;
    }
    if (v) {
      const pct = total ? (v / total * 100) : 0;
      legend.push(`
        <div style="display:flex;align-items:center;gap:7px;font-size:0.78rem;">
          <span style="width:11px;height:11px;border-radius:3px;background:${color};display:inline-block;flex:0 0 auto;"></span>
          <span style="color:var(--text-primary);">អាយុ ${l}</span>
          <span style="margin-left:auto;font-weight:700;color:${color};">${toKhmerNum(pct.toFixed(1))}%</span>
          <span style="color:var(--text-secondary);min-width:36px;text-align:right;">(${toKhmerNum2(v)})</span>
        </div>`);
    }
  });
  return `
    <div class="card" style="padding:18px;margin-top:10px;display:flex;flex-wrap:wrap;gap:24px;align-items:center;justify-content:center;">
      <div style="position:relative;width:180px;height:180px;flex:0 0 auto;">
        <svg viewBox="0 0 180 180" width="180" height="180">${segs.join('') || `<circle cx="90" cy="90" r="72" fill="var(--border)"/>`}</svg>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;">
          <div style="font-size:1.35rem;font-weight:700;color:var(--text-primary);">${toKhmerNum2(total)}</div>
          <div style="font-size:0.7rem;color:var(--text-secondary);">សិស្សសរុប</div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:7px;min-width:210px;flex:1;">
        <h3 style="margin:0 0 4px;font-size:1rem;color:var(--text-primary);"><i class="fas fa-chart-pie official-icon" style="color:var(--accent-dark);"></i>ដ្យាក្រាម​ភាគរយ​សិស្ស​តាម​អាយុ</h3>
        ${legend.join('') || `<div style="color:var(--text-secondary);font-size:0.8rem;">គ្មាន​ទិន្នន័យ</div>`}
      </div>
    </div>`;
}

// ស្លាកតួលេខសង្ខេប (KPI) ជាមួយភាគរយ
function ageStats_kpiHtml(d) {
  const total = d.totalRow.tot.t || 0;
  const female = d.totalRow.tot.f || 0;
  const rp = d.totalRow.rp.t || 0;
  const np = d.totalRow.np.t || 0;
  const pct = n => total ? toKhmerNum((n / total * 100).toFixed(1)) + '%' : '—';
  const items = [
    { label: 'សិស្សសរុប', val: toKhmerNum2(total), sub: '១០០%', color: 'var(--accent)', icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>' },
    { label: 'សិស្សស្រី', val: toKhmerNum2(female), sub: pct(female), color: '#EC4899', icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>' },
    { label: 'ថ្មី/ឡើងថ្នាក់', val: toKhmerNum2(np), sub: pct(np), color: 'var(--success)', icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>' },
    { label: 'ត្រួតថ្នាក់', val: toKhmerNum2(rp), sub: pct(rp), color: 'var(--warning)', icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"></polyline><polyline points="23 20 23 14 17 14"></polyline><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"></path></svg>' },
  ];
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px;margin-top:10px;">
      ${items.map(it => `
        <div class="shell-card" style="padding:18px;text-align:center;border-top:3.5px solid ${it.color};position:relative;overflow:hidden; display:flex; flex-direction:column; align-items:center;">
          <div style="width:48px;height:48px;margin:0 auto 12px auto;border-radius:50%;background:${it.color}15;display:flex;align-items:center;justify-content:center;color:${it.color};">
            ${it.icon}
          </div>
          <div style="font-size:1.4rem;font-weight:700;color:var(--text-primary);line-height:1.2;font-family:'Moul', 'Khmer OS Muol', serif;">${it.val}</div>
          <div style="font-size:0.75rem;color:var(--text-secondary);font-weight:500;margin-top:4px;font-family:'Siemreap', sans-serif;">${it.label}</div>
          <div style="font-size:0.8rem;font-weight:700;color:${it.color};margin-top:10px;background:${it.color}10;display:inline-block;padding:2px 10px;border-radius:12px;font-family:'Siemreap', sans-serif;">${it.sub}</div>
        </div>`).join('')}
    </div>`;
}

function renderStudentAgeStats() {
  const d = ageStats_compute();
  document.getElementById('main-content').innerHTML = `
    <div class="page-header" style="margin-bottom: 24px; border-bottom: 1.5px solid var(--border); padding-bottom: 14px;">
      <h2 class="page-title" style="font-family: 'Moul', 'Khmer OS Muol', serif; color: var(--accent); font-size: 1.6rem; margin: 0;">ស្ថិតិសិស្សតាមអាយុ</h2>
    </div>
    ${printHeader(`ស្ថិតិសិស្សតាមអាយុ — ថ្នាក់ទី ${appData.settings.className}`, `ឆ្នាំសិក្សា ${toKhmerNum(appData.settings.schoolYear)}`)}
    ${ageStats_kpiHtml(d)}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-top:16px;">
      <div class="shell-card" style="padding:18px;height:340px;position:relative;"><canvas id="ageStatsBarChart"></canvas></div>
      <div class="shell-card" style="padding:18px;height:340px;position:relative;"><canvas id="ageStatsDonutChart"></canvas></div>
    </div>
    <div class="shell-card" style="margin-top:16px;padding:24px;display:flex;justify-content:center;">${ageStats_tableHtml(false)}</div>
    <div class="shell-card" style="margin-top:16px;padding:16px 20px;font-size:0.85rem;color:var(--text-secondary);border-left:4px solid var(--accent);line-height:1.6;font-family:'Siemreap',sans-serif;">
      <i class="fas fa-circle-info official-icon" style="color:var(--accent);"></i>អាយុ = ${toKhmerNum(d.ref)} (ឆ្នាំ​ចាប់ផ្ដើម​នៃ​ឆ្នាំ​សិក្សា) − ឆ្នាំ​កំណើត​សិស្ស ។<br>
      ${d.noDob > 0 ? `<strong style="color:var(--danger);"><i class="fas fa-triangle-exclamation official-icon"></i>មាន​សិស្ស ${toKhmerNum2(d.noDob)} នាក់​គ្មាន​ថ្ងៃ​កំណើត</strong> — មិន​បាន​រាប់​ក្នុង​តារាង (សូម​បំពេញ​ថ្ងៃ​កំណើត​ក្នុង​បញ្ជី​សិស្ស)។<br> ` : ''}
      ជួរ <strong>សិស្សត្រួតថ្នាក់</strong> ៖ បច្ចុប្បន្ន​បញ្ជី​សិស្ស​មិន​មាន​សញ្ញា​សម្គាល់​សិស្ស​ត្រួត​ថ្នាក់​ទេ ដូច្នេះ​សិស្ស​ទាំងអស់​ស្ថិត​ក្នុង "ថ្មី/ឡើងថ្នាក់"។
    </div>
  `;
  setTimeout(() => initAgeStatsCharts(d), 0);
}

let ageBarChart = null;
let agePieChart = null;

function initAgeStatsCharts(d) {
  if (typeof Chart === 'undefined') {
    console.error('Chart.js is not loaded.');
    return;
  }
  
  if (ageBarChart) ageBarChart.destroy();
  if (agePieChart) agePieChart.destroy();

  const labels = d.labels;
  const data = labels.map(l => d.rows[l].tot.t);
  const colors = ageStats_palette();

  const barCtx = document.getElementById('ageStatsBarChart');
  if (barCtx) {
    ageBarChart = new Chart(barCtx, {
      type: 'bar',
      data: {
        labels: labels.map(l => 'អាយុ ' + l),
        datasets: [{
          label: 'ចំនួនសិស្ស',
          data: data,
          backgroundColor: colors,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          title: { display: true, text: 'ក្រាបសសរ — ចំនួនសិស្សតាមអាយុ', font: { family: 'Noto Serif Khmer', size: 15 } }
        },
        scales: {
          y: { beginAtZero: true, ticks: { stepSize: 1 } }
        }
      }
    });
  }

  const pieCtx = document.getElementById('ageStatsDonutChart');
  if (pieCtx) {
    agePieChart = new Chart(pieCtx, {
      type: 'pie',
      data: {
        labels: labels.map(l => 'អាយុ ' + l),
        datasets: [{
          data: data,
          backgroundColor: colors,
          borderWidth: 2,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'right', labels: { font: { family: 'Noto Serif Khmer', size: 13 } } },
          title: { display: true, text: 'ក្រាបផ្លិត — ភាគរយសិស្សតាមអាយុ', font: { family: 'Noto Serif Khmer', size: 15 } },
          tooltip: {
            callbacks: {
              label: function(context) {
                let sum = 0;
                let dataArr = context.chart.data.datasets[0].data;
                dataArr.forEach(data => { sum += data; });
                const value = context.raw;
                const percentage = sum > 0 ? ((value * 100) / sum).toFixed(1) + '%' : '0%';
                return ` ${value} នាក់ (${percentage})`;
              }
            }
          }
        }
      }
    });
  }
}

function printStudentAgeStatsDoc() {
  if (appData.students.length === 0) { showToast('⚠️ មិន​ទាន់​មាន​សិស្ស', true); return; }
  const s = appData.settings;
  const khMonths = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const today = new Date();
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${khMonths[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;
  const html = `<!DOCTYPE html>
<html lang="km"><head><meta charset="UTF-8"><title>ស្ថិតិសិស្សតាមអាយុ</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Noto+Serif+Khmer:wght@400;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box;}
  body{font-family:'Khmer OS Siemreap','Noto Sans Khmer',sans-serif;color:#000;font-size:12px;background:#fff;}
  .doc{padding:14mm 16mm;}
  .head{display:flex;justify-content:space-between;align-items:flex-start;}
  .head div{text-align:center;line-height:1.7;}
  .kingdom{font-family:'Moul','Noto Serif Khmer',serif;font-size:15px;}
  .motto{font-family:'Moul','Noto Serif Khmer',serif;font-size:13px;}
  .deco{font-size:18px;}
  .title{text-align:center;font-family:'Moul','Noto Serif Khmer',serif;font-size:18px;color:#1a237e;margin:14px 0 2px;}
  .subtitle{text-align:center;font-size:14px;font-weight:600;margin-bottom:12px;}
  .print-bar{background:#1a237e;color:#fff;padding:10px;text-align:center;}
  .print-bar button{background:#ffd54f;color:#1a237e;border:none;padding:7px 18px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;margin:0 4px;}
  .signs{display:flex;justify-content:flex-end;margin-top:24px;text-align:center;font-size:13px;}
  .sign{width:42%;}.sign .sp{height:54px;}
  @media screen{ body{background:#e9edf5;} .doc{max-width:210mm;margin:14px auto;background:#fff;box-shadow:0 2px 16px rgba(0,0,0,.15);} }
  @media print{ @page{size:A4 portrait;margin:12mm;} .doc{padding:0;max-width:none;box-shadow:none;margin:0;} .print-bar{display:none;} body{-webkit-print-color-adjust:exact;print-color-adjust:exact;} }
</style></head><body>
  <div class="print-bar"><button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button></div>
  <div class="doc">
    <div class="head">
      <div>
        ${s.departmentName ? `<div>${escapeHtml(s.departmentName)}${s.provinceName ? ' ' + escapeHtml(s.provinceName) : ''}</div>` : ''}
        ${s.schoolName ? `<div style="font-weight:700;">${escapeHtml(s.schoolName)}</div>` : ''}
      </div>
      <div><div class="kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div><div class="motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div><div class="deco">៚</div></div>
    </div>
    <div class="title">ស្ថិតិសិស្សតាមអាយុ</div>
    <div class="subtitle">ថ្នាក់ទី ${escapeHtml(s.className || '')} &nbsp; ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</div>
    <div style="display:flex;justify-content:center;">${ageStats_tableHtml(true)}</div>
    <div style="text-align:right;font-style:italic;margin-top:16px;"><div class="kh-lunar-line" style="font-style:italic;">${khLunar(today)}</div>${schoolNameForDate ? escapeHtml(schoolNameForDate) + ', ' : ''}${dateStr}</div>
    <div class="signs"><div class="sign"><div>អ្នកគ្រប់គ្រងថ្នាក់</div><div class="sp"></div><div style="font-weight:700;">${escapeHtml(s.teacherName || '')}</div></div></div>
  </div>
</body></html>`;
  openPrintWindow(html, 900, 1100);
}

/* ========================================================
   ព្រីនកាតសិស្ស (Student ID Cards — 9 កាត / សន្លឹក A4)
   ======================================================== */
// និមិត្តសញ្ញាជាតិ (SVG លំនាំ) — ប្រើពេលគ្មានឡូហ្គោផ្ទាល់ (settings.schoolLogo)
const KH_EMBLEM_SVG = `<svg viewBox="0 0 120 134" xmlns="http://www.w3.org/2000/svg"><g fill="#c79a2f" stroke="#9c7415" stroke-width="0.7" stroke-linejoin="round"><rect x="32" y="120" width="56" height="7" rx="1.5"/><rect x="38" y="111" width="44" height="8" rx="1.5"/><rect x="45" y="102" width="30" height="8" rx="1.5"/><path d="M40 102 Q60 93 80 102 L74 98 Q60 91 46 98 Z"/><circle cx="60" cy="96" r="3.4"/><rect x="58.2" y="58" width="3.6" height="36" rx="1.2"/><rect x="50" y="66" width="20" height="3.2" rx="1.4"/><path d="M60 44 L66 60 H54 Z"/><path d="M60 30 q5.5 9 0 15 q-5.5 -6 0 -15 Z" fill="#d9b24a"/><g><rect x="25.4" y="60" width="2.8" height="44"/><path d="M8 60 q18.6 -13 37 0 Z"/><path d="M11.5 51 q15 -11 30 0 Z"/><path d="M14.8 43 q11.7 -9 23.4 0 Z"/></g><g><rect x="91.8" y="60" width="2.8" height="44"/><path d="M75 60 q18.6 -13 37 0 Z"/><path d="M78.5 51 q15 -11 30 0 Z"/><path d="M81.8 43 q11.7 -9 23.4 0 Z"/></g></g></svg>`;

function sc_emblem() {
  const logo = (appData.settings && appData.settings.schoolLogo) ? appData.settings.schoolLogo : 'Logo.png';
  return `<img src="${logo}" alt="School Logo">`;
}

// dob "YYYY-MM-DD" (ISO) → "ថ្ងៃ ខែ ឆ្នាំ" ជាលេខខ្មែរ
function sc_formatDob(dob) {
  const kh = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const m = String(dob || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return escapeHtml(dob || '');
  return `${toKhmerNum2(+m[3])} ${kh[(+m[2]) - 1] || ''} ${toKhmerNum(+m[1])}`;
}

function sc_abbrevSchoolName(name) {
  if (!name) return '';
  return String(name)
    .replace(/អនុវិទ្យាល័យ/gu, 'អនុវិ.')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// CSS កាត (រួមគ្នាសម្រាប់ preview និង print)
const SC_CARD_CSS = `
  .scard{position:relative;width:63mm;height:88mm;box-sizing:border-box;background:#fff;overflow:hidden;
    border:0.6mm solid #1565c0;border-radius:1.8mm;color:#000;
    font-family:'Siemreap', sans-serif;}
  .scard *{box-sizing:border-box;}
  .sc-wm{position:absolute;inset:0;z-index:1;display:flex;align-items:center;justify-content:center;opacity:0.07;pointer-events:none;}
  .sc-wm svg,.sc-wm img{width:64%;height:auto;}
  .sc-inner{position:relative;z-index:2;height:100%;padding:2mm 2.4mm 1.8mm;display:flex;flex-direction:column;}
  .sc-head{display:flex;gap:1.4mm;align-items:center;border-bottom:0.3mm solid #1565c0;padding-bottom:1.2mm;}
  .sc-emb{width:12mm;height:13.5mm;flex:0 0 auto;}
  .sc-emb svg,.sc-emb img{width:100%;height:100%;object-fit:contain;}
  .sc-htxt{flex:1;text-align:center;line-height:1.25;}
  .sc-kingdom{font-weight:700;font-size:8pt;font-family:'Moul', cursive;font-style:normal;}
  .sc-motto{font-size:6.2pt;font-family:'Moul', cursive;font-style:normal;}
  .sc-div{font-size:5pt;color:#1565c0;margin:0.4mm 0;letter-spacing:0.5pt;}
  .sc-dept{font-weight:700;font-size:6.4pt;color:#1565c0;}
  .sc-title{text-align:center;font-weight:700;font-size:12.5pt;color:#0d1b6b;margin-top:1.4mm;line-height:1.1;}
  .sc-year{text-align:center;font-size:7pt;font-weight:600;}
  .sc-class{text-align:center;font-size:7pt;font-weight:600;margin-bottom:1.2mm;}
  .sc-info{font-size:6.8pt;line-height:1.75;}
  .sc-row{margin-bottom:0.2mm;}
  .sc-l{font-weight:400;}
  .sc-v{font-weight:700;color:#0d47a1;}
  .sc-name{color:#b71c1c;}
  .sc-bottom{display:flex;gap:2mm;margin-top:auto;align-items:flex-start;}
  .sc-pwrap{flex:0 0 auto;text-align:center;}
  .sc-idlabel{font-size:6pt;color:#1565c0;border:0.2mm solid #1565c0;border-radius:0.8mm;padding:0.2mm 1mm;margin-bottom:0.7mm;display:inline-block;}
  .sc-photo{width:22mm;height:28.3mm;border:0.3mm solid #1565c0;overflow:hidden;background:#e8eef7;}
  .sc-photo img{width:100%;height:100%;object-fit:cover;}
  .sc-noimg{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:17pt;color:#90a4ae;}
  .sc-sign{flex:1;text-align:center;font-size:6pt;line-height:1.4;display:flex;flex-direction:column;}
  .sc-asstud{font-weight:700;color:#b71c1c;font-size:6.8pt;}
  .sc-lunar{font-style:italic;font-size:5.4pt;margin-top:0.5mm;}
  .sc-gdate{font-size:5.4pt;font-family:'Noto Serif Khmer', sans-serif;font-style:italic;}
  .sc-dir{font-weight:700;font-size:6.4pt;margin-top:auto;margin-bottom:13mm;}
  .sc-sp{height:0;}
  .sc-principal{font-weight:700;font-size:7pt;color:#0d47a1;}
`;

// បង្កើតកាតមួយ (HTML) ពីសិស្សម្នាក់
function studentCardHtml(st) {
  const s = appData.settings;
  const kh = ['មករា','កុម្ភៈ','មីនា','មេសា','ឧសភា','មិថុនា','កក្កដា','សីហា','កញ្ញា','តុលា','វិច្ឆិកា','ធ្នូ'];
  const today = new Date();
  const dateStr = `ថ្ងៃទី${toKhmerNum2(today.getDate())} ខែ${kh[today.getMonth()]} ឆ្នាំ${toKhmerNum(today.getFullYear())}`;
  const schoolNameForDate = s.schoolName ? sc_abbrevSchoolName(s.schoolName) : '';
  const photo = `<img src="${getStudentPhotoSrc(st)}" alt="" style="object-fit:${st.photo ? 'cover' : 'contain'};background:#fff;">`;
  const dept = [s.departmentName, s.provinceName].filter(Boolean).map(escapeHtml).join(' ') || 'មន្ទីរអប់រំ យុវជន និងកីឡា';
  const father = (st.parents && st.parents.fatherName) || '';
  const mother = (st.parents && st.parents.motherName) || '';
  return `
  <div class="scard">
    <div class="sc-wm">${sc_emblem()}</div>
    <div class="sc-inner">
      <div class="sc-head">
        <div class="sc-emb">${sc_emblem()}</div>
        <div class="sc-htxt">
          <div class="sc-kingdom">ព្រះរាជាណាចក្រកម្ពុជា</div>
          <div class="sc-motto">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
          <div class="sc-div">━━━◈━━━</div>
          <div class="sc-dept">${dept}</div>
        </div>
      </div>
      <div class="sc-title">បណ្ណសម្គាល់ខ្លួនសិស្ស</div>
      <div class="sc-year">ឆ្នាំសិក្សា ${escapeHtml(s.schoolYear || '')}</div>
      <div class="sc-class">ថ្នាក់ទី ${escapeHtml(s.className || '')}</div>
      <div class="sc-info">
        <div class="sc-row"><span class="sc-l">គោត្តនាម នាម៖</span> <span class="sc-v sc-name">${escapeHtml(st.nameKh || '')}</span> &nbsp;<span class="sc-l">ភេទ៖</span> <span class="sc-v">${escapeHtml(st.gender || '')}</span></div>
        <div class="sc-row"><span class="sc-l">ថ្ងៃខែឆ្នាំកំណើត៖</span> <span class="sc-v">${sc_formatDob(st.dob)}</span></div>
        <div class="sc-row"><span class="sc-l">ទីកន្លែងកំណើត៖</span> <span class="sc-v">${escapeHtml(st.address || '')}</span></div>
        <div class="sc-row"><span class="sc-l">ឪពុកឈ្មោះ៖</span> <span class="sc-v">${escapeHtml(father)}</span> &nbsp;<span class="sc-l">ម្ដាយ៖</span> <span class="sc-v">${escapeHtml(mother)}</span></div>
      </div>
      <div class="sc-bottom">
        <div class="sc-pwrap">
          <div class="sc-idlabel">ID:${escapeHtml(st.studentId || '')}</div>
          <div class="sc-photo">${photo}</div>
        </div>
        <div class="sc-sign">
          <div class="sc-asstud">ជាសិស្ស ${escapeHtml(s.schoolName || '')}</div>
          <div class="sc-lunar">${khLunar(today)}</div>
          <div class="sc-gdate">${schoolNameForDate ? escapeHtml(schoolNameForDate) + ', ' : ''}${dateStr}</div>
          <div class="sc-dir">នាយកសាលា</div>
          <div class="sc-sp"></div>
          <div class="sc-principal">${escapeHtml(s.principalName || '')}</div>
        </div>
      </div>
    </div>
  </div>`;
}

// ============ ការ​ជ្រើស​សិស្ស​សម្រាប់​ព្រីន​កាត ============
let _scSelected = new Set();

// ទំព័រ​ស្វែងរក & ជ្រើស​សិស្ស ដើម្បី​ព្រីន​កាត
function renderStudentCards() {
  // លុប id ដែល​លែង​មាន (ឧ. សិស្ស​ត្រូវ​បាន​លុប) ចេញ​ពី​ការ​ជ្រើស
  const ids = new Set(appData.students.map(s => s.id));
  _scSelected = new Set([..._scSelected].filter(id => ids.has(id)));
  document.getElementById('main-content').innerHTML = `
    <div class="page-header">
      <h2 class="page-title">ព្រីនកាតសិស្ស</h2>
      <div class="page-actions">
        <button class="btn btn-success neon-runner" style="display:inline-flex;align-items:center;gap:6px;" onclick="printStudentCardsDoc()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg> ព្រីនកាត​ដែល​ជ្រើស (A4 · ៩កាត/សន្លឹក)
        </button>
      </div>
    </div>
    <div class="card" style="margin-bottom:12px;padding:14px 18px;">
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <div style="position:relative;flex:1;min-width:220px;">
          <svg style="position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--text-secondary);pointer-events:none;" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input id="sc-search" type="text" placeholder="ស្វែងរក​ឈ្មោះ ឬ​អត្តលេខ..." oninput="scRenderList()"
            style="width:100%;padding:9px 13px 9px 40px;border:1px solid var(--border);border-radius:8px;font-family:inherit;font-size:0.92rem;background:var(--bg-card);color:inherit;height:44px;box-sizing:border-box;">
        </div>
        <button class="btn btn-secondary btn-sm" style="display:inline-flex;align-items:center;gap:6px;height:44px;" onclick="scSelectAllFiltered()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg> ជ្រើស​ទាំងអស់​ដែល​បង្ហាញ
        </button>
        <button class="btn btn-secondary btn-sm" style="display:inline-flex;align-items:center;gap:6px;height:44px;" onclick="scClearSelection()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="9" x2="15" y2="15"></line><line x1="15" y1="9" x2="9" y2="15"></line></svg> ដោះ​ការ​ជ្រើស
        </button>
      </div>
      <div id="sc-count" style="margin-top:10px;font-size:0.88rem;color:var(--text-secondary);"></div>
    </div>
    <style>
      .sc-list{display:grid;font-family:'Siemreap', sans-serif; font-style:italic;grid-template-columns:repeat(4, 1fr);gap:10px;}
      @media (max-width: 768px) { .sc-list { grid-template-columns:repeat(2, 1fr); } }
      @media (max-width: 480px) { .sc-list { grid-template-columns:repeat(1, 1fr); } }
      .sc-item{display:flex;align-items:center;gap:12px;padding:8px 12px;border:1px solid var(--border);border-radius:10px;cursor:pointer;background:var(--bg-card);transition:background .12s,border-color .12s;margin:0;min-width:0;}
      .sc-item:hover{background:var(--bg-sidebar-hover);}
      .sc-item.sel{border-color:var(--accent);background:rgba(21,101,192,0.10);}
      .sc-item input{width:18px;height:18px;cursor:pointer;flex:0 0 auto;accent-color:var(--accent);}
      .sc-thumb{width:33px;height:42px;border-radius:5px;object-fit:cover;border:1px solid var(--border);flex:0 0 auto;background:#e8eef7;}
      .sc-thumb-ph{display:flex;align-items:center;justify-content:center;font-weight:700;color:#90a4ae;font-size:1.1rem;}
      .sc-meta{flex:1;min-width:0;}
      .sc-meta .nm{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
      .sc-meta .sub{font-size:0.78rem;color:var(--text-secondary);}
      .sc-badge{font-size:0.72rem;padding:2px 8px;border-radius:20px;background:rgba(198,40,40,0.12);color:#c62828;font-weight:600;flex:0 0 auto;}
      .sc-empty{padding:22px;text-align:center;color:var(--text-secondary);}
    </style>
    <div class="card" style="padding:12px;"><div id="sc-list" class="sc-list"></div></div>
  `;
  scRenderList();
}

// សិស្ស​ដែល​ត្រូវ​នឹង​ការ​ស្វែងរក (តម្រៀប​តាម​ឈ្មោះ)
function scFilteredStudents() {
  const el = document.getElementById('sc-search');
  const q = (el ? el.value : '').trim().toLowerCase();
  let list = sortStudentsByName(appData.students);
  if (q) list = list.filter(s =>
    (s.nameKh || '').toLowerCase().includes(q) ||
    (s.nameEn || '').toLowerCase().includes(q) ||
    (s.studentId || '').toLowerCase().includes(q));
  return list;
}

// បង្ហាញ​បញ្ជី​ដែល​អាច​ធីក​ជ្រើស
function scRenderList() {
  const cont = document.getElementById('sc-list');
  if (!cont) return;
  const list = scFilteredStudents();
  if (appData.students.length === 0) {
    cont.innerHTML = `<div class="sc-empty"><i class="fas fa-triangle-exclamation official-icon" style="color:var(--warning);"></i>មិន​ទាន់​មាន​សិស្ស — សូម​បញ្ចូល​នៅ "បញ្ជីសិស្ស" ជា​មុន​សិន។</div>`;
  } else if (list.length === 0) {
    cont.innerHTML = `<div class="sc-empty"><i class="fas fa-magnifying-glass official-icon"></i>រក​មិន​ឃើញ​សិស្ស​ត្រូវ​នឹង​ការ​ស្វែងរក។</div>`;
  } else {
    cont.innerHTML = list.map(s => {
      const sel = _scSelected.has(s.id);
      const thumb = `<img src="${getStudentPhotoSrc(s)}" class="sc-thumb" style="object-fit:${s.photo ? 'cover' : 'contain'};background:#fff;" alt="">`;
      return `<label class="sc-item${sel ? ' sel' : ''}" data-id="${escapeHtml(s.id)}">
        <input type="checkbox" ${sel ? 'checked' : ''} onchange="scToggle(this)">
        ${thumb}
        <div class="sc-meta">
          <div class="nm">${escapeHtml(s.nameKh || '(គ្មានឈ្មោះ)')}</div>
          <div class="sub">អត្តលេខ ${escapeHtml(s.studentId || '-')} · ${escapeHtml(s.gender || '')}</div>
        </div>
        ${s.photo ? '' : '<span class="sc-badge">គ្មានរូប</span>'}
      </label>`;
    }).join('');
  }
  scUpdateBar();
}

// ធីក/ដោះ​ធីក​សិស្ស​ម្នាក់
function scToggle(el) {
  const row = el.closest('.sc-item');
  if (!row) return;
  const id = row.dataset.id;
  if (el.checked) _scSelected.add(id); else _scSelected.delete(id);
  row.classList.toggle('sel', el.checked);
  scUpdateBar();
}

// ជ្រើស​ទាំងអស់​ដែល​កំពុង​បង្ហាញ (តាម​ការ​ស្វែងរក)
function scSelectAllFiltered() {
  scFilteredStudents().forEach(s => _scSelected.add(s.id));
  scRenderList();
}

// ដោះ​ការ​ជ្រើស​ទាំងអស់
function scClearSelection() {
  _scSelected.clear();
  scRenderList();
}

// ធ្វើ​បច្ចុប្បន្នភាព​អត្ថបទ​ចំនួន​ដែល​បាន​ជ្រើស
function scUpdateBar() {
  const el = document.getElementById('sc-count');
  if (!el) return;
  const n = _scSelected.size;
  const pages = Math.ceil(n / 9);
  el.innerHTML = n === 0
    ? `មិន​ទាន់​ជ្រើស​សិស្ស​ណា​ទេ — ធីក​ប្រអប់​ដើម្បី​ជ្រើស (សិស្ស​សរុប ${toKhmerNum2(appData.students.length)} នាក់)។`
    : `<i class="fas fa-circle-check official-icon" style="color:var(--success);"></i>បាន​ជ្រើស <strong>${toKhmerNum2(n)}</strong> / ${toKhmerNum2(appData.students.length)} នាក់ — ព្រីន​បាន <strong>${toKhmerNum2(pages)}</strong> សន្លឹក A4 (៩ កាត/សន្លឹក)។`;
}

// ព្រីន​ឯកសារ A4 — ៩ កាត​ក្នុង​មួយ​សន្លឹក (តែ​សិស្ស​ដែល​បាន​ជ្រើស)
function printStudentCardsDoc() {
  const chosen = sortStudentsByName(appData.students.filter(s => _scSelected.has(s.id)));
  if (chosen.length === 0) { showToast('⚠️ សូម​ជ្រើស​សិស្ស​ដែល​ត្រូវ​ព្រីន​ជា​មុន​សិន', true); return; }
  const perPage = 9;
  let pages = '';
  for (let i = 0; i < chosen.length; i += perPage) {
    pages += `<div class="sc-page">${chosen.slice(i, i + perPage).map(studentCardHtml).join('')}</div>`;
  }
  const html = `<!DOCTYPE html>
<html lang="km"><head><meta charset="UTF-8"><title>កាតសិស្ស — ${escapeHtml(appData.settings.className || '')}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&family=Moul&family=Siemreap&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;}
  ${SC_CARD_CSS}
  .sc-page{box-sizing:border-box;display:grid;grid-template-columns:repeat(3,63mm);grid-auto-rows:88mm;gap:1.6mm;justify-content:center;align-content:start;}
  .sc-toolbar{background:#1a237e;color:#fff;padding:10px;text-align:center;position:sticky;top:0;z-index:50;}
  .sc-toolbar button{background:#ffd54f;color:#1a237e;border:none;padding:7px 18px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;margin:0 4px;}
  @media screen{
    body{background:#e9edf5;font-family:'Khmer OS Content','Noto Sans Khmer',sans-serif;}
    .sc-page{width:210mm;min-height:297mm;padding:6mm;margin:12px auto;background:#fff;box-shadow:0 2px 16px rgba(0,0,0,.18);}
  }
  @media print{
    @page{size:A4 portrait;margin:6mm;}
    body{background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    .sc-toolbar{display:none;}
    .sc-page{padding:0;margin:0;background:transparent;box-shadow:none;width:auto;min-height:0;page-break-after:always;}
    .sc-page:last-child{page-break-after:auto;}
  }
</style></head><body>
  <div class="sc-toolbar"><button onclick="window.print()">🖨️ ព្រីន / រក្សាជា PDF</button></div>
  ${pages}
</body></html>`;
  openPrintWindow(html, 980, 1180);
}

/* ========================================================
   INIT
   ======================================================== */
loadTheme();
(async () => {
  await loadData();
  // Call initAuth again if we fetched fresh data and need to redirect
  if (getAuth()?.loggedIn) {
    updateSidebarLabels();
  }
})();
initAuth();

function togglePasswordVisibility(id, btn) {
  const input = document.getElementById(id);
  if (input.type === 'password') {
    input.type = 'text';
    btn.innerHTML = '<i class="fas fa-eye-slash"></i>';
  } else {
    input.type = 'password';
    btn.innerHTML = '<i class="fas fa-eye"></i>';
  }
}

/* ========================================================
   USERS MANAGEMENT
   ======================================================== */
async function renderUsersManagement() {
  const container = document.getElementById('main-content');
  container.innerHTML = `
    <div class="page-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
      <h2 class="page-title" style="margin:0;">គ្រប់គ្រងគណនី</h2>
      <button class="btn btn-primary" onclick="openCreateUserModal()"><i class="fas fa-user-plus official-icon"></i>បង្កើតគណនីថ្មី</button>
    </div>
    <div style="padding: 20px; background: white; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">
      <div id="users-loading">កំពុងទាញយកទិន្នន័យ...</div>
      <div id="users-error" style="color: red; display: none; margin-bottom: 10px;"></div>
      <div class="table-responsive" style="display: none; overflow-x: auto; -webkit-overflow-scrolling: touch;" id="users-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>ឈ្មោះគណនី (Username)</th>
              <th>ឈ្មោះអ្នកគ្រប់គ្រង (Admin)</th>
              <th>សិទ្ធិ (Role)</th>
              <th>ពាក្យសម្ងាត់ (Password)</th>
              <th>ថ្នាក់ទី</th>
              <th>កាលបរិច្ឆេទបង្កើត</th>
              <th style="width:250px; text-align:center;">សកម្មភាព</th>
            </tr>
          </thead>
          <tbody id="users-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  const auth = getAuth();
  if (!auth || !auth.loggedIn) return;

  if (auth.role !== 'admin' && auth.role !== 'superadmin') {
    container.innerHTML = `<div style="padding:20px; text-align:center; color:red;">អ្នកមិនមានសិទ្ធិចូលមើលទំព័រនេះទេ (Admins Only)</div>`;
    return;
  }

  try {
    const res = await fetchWithTimeout('/api/users/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash })
    });
    const data = await res.json();
    document.getElementById('users-loading').style.display = 'none';

    if (res.ok && data.success) {
      document.getElementById('users-table-container').style.display = 'block';
      const tbody = document.getElementById('users-tbody');
      tbody.innerHTML = '';
      data.users.forEach(u => {
        const dateStr = u.createdAt ? new Date(u.createdAt).toLocaleDateString('km-KH') : '';
        const className = (u.appData && u.appData.settings && u.appData.settings.className) || '';
        const isMe = auth._id ? (u._id === auth._id) : (u.username === auth.username);
        
        let roleStr = '';
        if (u.role === 'superadmin') {
          roleStr = '<span style="color:#e91e63;font-weight:bold;">Super Admin</span>';
        } else if (u.role === 'admin') {
          roleStr = '<span style="color:#d32f2f;font-weight:bold;">Admin</span>';
        } else {
          roleStr = '<span style="color:#1976d2;">User</span>';
        }

        const isTargetSuper = u.role === 'superadmin';
        const isCallerSuper = auth.role === 'superadmin';
        const disableActions = isTargetSuper && !isCallerSuper;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${escapeHtml(u.username)}</strong> ${isMe ? '<span style="color:var(--primary);font-size:0.8rem;">(អ្នក)</span>' : ''}</td>
          <td>${escapeHtml(u.teacherName || '')}</td>
          <td>${roleStr}</td>
          <td><span style="color:#888;font-size:0.8rem;">******** (Encrypted)</span></td>
          <td>${escapeHtml(className)}</td>
          <td>${dateStr}</td>
          <td style="text-align:center;">
            <button class="btn btn-primary btn-sm" style="margin-bottom:4px;" ${disableActions ? 'disabled title="មិនអាចកែប្រែអ្នកគ្រប់គ្រងកំពូលបានទេ"' : ''} onclick="openEditUserModal('${u._id}', '${escapeHtml(u.username)}', '${escapeHtml(u.teacherName || '')}', '${u.role || 'user'}')">
              កែប្រែ
            </button>
            <button class="btn btn-secondary btn-sm" style="margin-bottom:4px;" ${disableActions ? 'disabled title="មិនអាចកែប្រែអ្នកគ្រប់គ្រងកំពូលបានទេ"' : ''} onclick="promptResetPassword('${u._id}', '${escapeHtml(u.username)}')">
              Reset Pass
            </button>
            ${!isMe ? `
            <button class="btn btn-danger btn-sm" ${disableActions ? 'disabled title="មិនអាចលុបអ្នកគ្រប់គ្រងកំពូលបានទេ"' : ''} onclick="submitDeleteUser('${u._id}', '${escapeHtml(u.username)}')">
              លុបគណនី
            </button>` : ''}
          </td>
        `;
        tbody.appendChild(tr);
      });
    } else {
      document.getElementById('users-error').textContent = data.error || 'មានបញ្ហាក្នុងការទាញយក';
      document.getElementById('users-error').style.display = 'block';
    }
  } catch (err) {
    document.getElementById('users-loading').style.display = 'none';
    document.getElementById('users-error').textContent = 'មិនអាចភ្ជាប់ទៅកាន់ Server បានទេ';
    document.getElementById('users-error').style.display = 'block';
  }
}

function openCreateUserModal() {
  const auth = getAuth();
  const showSuperOption = auth && auth.role === 'superadmin';
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">បង្កើតគណនីថ្មី</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div class="form-group" style="margin-bottom: 12px;">
      <label>ឈ្មោះគណនី (Username) *</label>
      <input type="text" id="create-user-username" placeholder="ឧ. vthe_teacher" autocomplete="off">
    </div>
    <div class="form-group" style="margin-bottom: 12px;">
      <label>ពាក្យសម្ងាត់ (Password) *</label>
      <div class="password-wrapper">
        <input type="password" id="create-user-password" placeholder="បញ្ចូលពាក្យសម្ងាត់">
        <button type="button" class="toggle-password" onclick="togglePasswordVisibility('create-user-password', this)"><i class="fas fa-eye"></i></button>
      </div>
    </div>
    <div class="form-group" style="margin-bottom: 12px;">
      <label>ឈ្មោះអ្នកគ្រប់គ្រង/គ្រូ (Teacher Name) *</label>
      <input type="text" id="create-user-name" placeholder="ឧ. វីធេ">
    </div>
    <div class="form-group" style="margin-bottom: 12px;">
      <label>ថ្នាក់ទី (e.g. ៧A, ៨B) *</label>
      <input type="text" id="create-user-class" placeholder="ឧ. ៧A">
    </div>
    <div class="form-group" style="margin-bottom: 15px;">
      <label>សិទ្ធិ (Role) *</label>
      <select id="create-user-role" style="width:100%; padding:8px; border-radius:6px; border:1px solid var(--border);">
        <option value="user">User (គ្រូបង្រៀន)</option>
        <option value="admin">Admin (អ្នកគ្រប់គ្រង)</option>
        ${showSuperOption ? '<option value="superadmin">Super Admin (អ្នកគ្រប់គ្រងកំពូល)</option>' : ''}
      </select>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
      <button class="btn btn-primary" onclick="submitCreateUser()">បង្កើត</button>
    </div>
  `);
}

async function submitCreateUser() {
  const newUsername = document.getElementById('create-user-username').value.trim();
  const password = document.getElementById('create-user-password').value;
  const newTeacherName = document.getElementById('create-user-name').value.trim();
  const newClassName = document.getElementById('create-user-class').value.trim();
  const newRole = document.getElementById('create-user-role').value;

  if (!newUsername || !password || !newTeacherName || !newClassName) {
    alert('សូមបំពេញព័ត៌មានដែលចាំបាច់ទាំងអស់ (*)');
    return;
  }

  const auth = getAuth();
  if (!auth || !auth.loggedIn) return;

  const btn = document.querySelector('.modal-footer .btn-primary');
  btn.disabled = true;
  btn.textContent = 'កំពុងបង្កើត...';

  try {
    const newPasswordHash = await hashPassword(password);
    const res = await fetchWithTimeout('/api/users/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: auth.username,
        passwordHash: auth.passwordHash,
        newUsername,
        newPasswordHash,
        newTeacherName,
        newClassName,
        newRole
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast('✅ បង្កើតគណនីថ្មីបានជោគជ័យ');
      closeModal();
      renderUsersManagement(); // Refresh list
    } else {
      alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      btn.disabled = false;
      btn.textContent = 'បង្កើត';
    }
  } catch (err) {
    alert('Server Error: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'បង្កើត';
  }
}

function openEditUserModal(targetId, targetUsername, currentName, currentRole) {
  const auth = getAuth();
  const showSuperOption = auth && auth.role === 'superadmin';
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">កែប្រែគណនី</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div class="form-group" style="margin-bottom: 12px;">
      <label>ឈ្មោះគណនី: <strong>${escapeHtml(targetUsername)}</strong></label>
    </div>
    <div class="form-group" style="margin-bottom: 12px;">
      <label>ឈ្មោះអ្នកគ្រប់គ្រង/គ្រូ (Teacher Name) *</label>
      <input type="text" id="edit-user-name" value="${escapeHtml(currentName)}">
    </div>
    <div class="form-group" style="margin-bottom: 15px;">
      <label>សិទ្ធិ (Role) *</label>
      <select id="edit-user-role" style="width:100%; padding:8px; border-radius:6px; border:1px solid var(--border);">
        <option value="user" ${currentRole === 'user' ? 'selected' : ''}>User (គ្រូបង្រៀន)</option>
        <option value="admin" ${currentRole === 'admin' ? 'selected' : ''}>Admin (អ្នកគ្រប់គ្រង)</option>
        ${showSuperOption ? `<option value="superadmin" ${currentRole === 'superadmin' ? 'selected' : ''}>Super Admin (អ្នកគ្រប់គ្រងកំពូល)</option>` : ''}
      </select>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
      <button class="btn btn-primary" onclick="submitEditUser('${targetId}')">រក្សាទុក</button>
    </div>
  `);
}

async function submitEditUser(targetId) {
  const newTeacherName = document.getElementById('edit-user-name').value.trim();
  const newRole = document.getElementById('edit-user-role').value;

  if (!newTeacherName) {
    alert('សូមបញ្ចូលឈ្មោះអ្នកគ្រប់គ្រង/គ្រូ');
    return;
  }

  const auth = getAuth();
  if (!auth || !auth.loggedIn) return;

  const btn = document.querySelector('.modal-footer .btn-primary');
  btn.disabled = true;
  btn.textContent = 'កំពុងរក្សាទុក...';

  try {
    const res = await fetchWithTimeout('/api/users/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: auth.username,
        passwordHash: auth.passwordHash,
        targetId,
        newTeacherName,
        newRole
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast('✅ រក្សាទុកការកែប្រែបានជោគជ័យ');
      closeModal();
      
      // If updating our own account, refresh the view/settings
      if (targetId === auth._id) {
        auth.role = newRole;
        saveAuth(auth);
      }
      
      renderUsersManagement(); // Refresh list
    } else {
      alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      btn.disabled = false;
      btn.textContent = 'រក្សាទុក';
    }
  } catch (err) {
    alert('Server Error: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'រក្សាទុក';
  }
}

function promptResetPassword(targetId, targetUsername) {
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">Reset Password</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div class="form-group" style="margin-bottom: 15px;">
      <label>គណនី: <strong>${escapeHtml(targetUsername)}</strong></label>
    </div>
    <div class="form-group" style="margin-bottom: 15px;">
      <label>ពាក្យសម្ងាត់ថ្មី *</label>
      <div class="password-wrapper">
        <input type="password" id="reset-new-password" placeholder="បញ្ចូលពាក្យសម្ងាត់ថ្មី">
        <button type="button" class="toggle-password" onclick="togglePasswordVisibility('reset-new-password', this)"><i class="fas fa-eye"></i></button>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
      <button class="btn btn-primary" onclick="submitResetPassword('${targetId}', '${escapeHtml(targetUsername)}')">ផ្លាស់ប្តូរ</button>
    </div>
  `);
}

async function submitResetPassword(targetId, targetUsername) {
  const newPassword = document.getElementById('reset-new-password').value;
  if (!newPassword) {
    alert('សូមបញ្ចូលពាក្យសម្ងាត់ថ្មី');
    return;
  }
  
  const auth = getAuth();
  if (!auth || !auth.loggedIn) return;

  const btn = document.querySelector('.modal-footer .btn-primary');
  btn.disabled = true;
  btn.textContent = 'កំពុងដំណើរការ...';

  try {
    const newPasswordHash = await hashPassword(newPassword);
    const res = await fetchWithTimeout('/api/users/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: auth.username,
        passwordHash: auth.passwordHash,
        targetId,
        newPasswordHash
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast('✅ ផ្លាស់ប្តូរពាក្យសម្ងាត់បានជោគជ័យ');
      closeModal();
      
      // If user reset their own password, update local auth storage
      if (targetUsername === auth.username) {
        auth.passwordHash = newPasswordHash;
        saveAuth(auth);
      }
    } else {
      alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      btn.disabled = false;
      btn.textContent = 'ផ្លាស់ប្តូរ';
    }
  } catch (err) {
    alert('Server Error: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'ផ្លាស់ប្តូរ';
  }
}

function submitDeleteUser(targetId, targetUsername) {
  showConfirmModal(`តើអ្នកពិតជាចង់លុបគណនី "${targetUsername}" មែនទេ?\nការលុបនេះនឹងលុបទិន្នន័យសិស្ស និងពិន្ទុទាំងអស់របស់គណនីនេះចោលជាអចិន្ត្រៃយ៍! មិនអាចត្រឡប់វិញបានទេ។`, async () => {
    const auth = getAuth();
    if (!auth || !auth.loggedIn) return;

    try {
      const res = await fetchWithTimeout('/api/users/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: auth.username,
          passwordHash: auth.passwordHash,
          targetId
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('✅ លុបគណនីបានជោគជ័យ');
        renderUsersManagement(); // Refresh the list
      } else {
        alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      }
    } catch (err) {
      alert('Server Error: ' + err.message);
    }
  });
}

/* ========================================================
   MONITOR (ប្រធានថ្នាក់) MANAGEMENT — teacher-facing
   ======================================================== */
async function renderMonitorManagement() {
  const container = document.getElementById('main-content');
  const auth = getAuth();
  if (!auth || !auth.loggedIn) return;
  if (auth.role === 'monitor') {
    container.innerHTML = `<div style="padding:20px; text-align:center; color:red;">អ្នកមិនមានសិទ្ធិចូលមើលទំព័រនេះទេ</div>`;
    return;
  }

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title"><i class="fas fa-user-tie official-icon" style="color:var(--accent);"></i>គណនីប្រធានថ្នាក់</h2>
      <div class="page-actions">
        <button class="btn btn-primary" onclick="openCreateMonitorModal()"><i class="fas fa-user-plus official-icon"></i>បង្កើតគណនីថ្មី</button>
      </div>
    </div>
    <div class="card" style="margin:0;">
      <p style="color:#666; margin-bottom:14px; font-size:0.9rem; line-height:1.6;">
        គណនីប្រធានថ្នាក់អាចជួយ<strong>បញ្ចូលពិន្ទុ</strong> (ប្រចាំខែ និងឆមាស) ជំនួសអ្នកគ្រប់គ្រងថ្នាក់។
        ពួកគេឃើញតែម៉ឺនុយបញ្ចូលពិន្ទុ ហើយ<strong>មិនអាច</strong>កែបញ្ជីសិស្ស ឬការកំណត់បានទេ។
      </p>
      <div id="monitors-loading">កំពុងទាញយក...</div>
      <div id="monitors-error" style="color:red; display:none; margin-bottom:10px;"></div>
      <div class="table-responsive" style="display:none; overflow-x:auto; -webkit-overflow-scrolling:touch;" id="monitors-table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>ឈ្មោះគណនី</th>
              <th>ឈ្មោះប្រធានថ្នាក់</th>
              <th>បង្កើតនៅ</th>
              <th style="width:200px; text-align:center;">សកម្មភាព</th>
            </tr>
          </thead>
          <tbody id="monitors-tbody"></tbody>
        </table>
      </div>
      <div id="monitors-empty" style="display:none; text-align:center; padding:30px; color:#888;">
        មិនទាន់មានគណនីប្រធានថ្នាក់ទេ។ ចុច "បង្កើតគណនីថ្មី" ដើម្បីចាប់ផ្តើម។
      </div>
    </div>
  `;

  await loadMonitorList();
}

async function loadMonitorList() {
  const auth = getAuth();
  try {
    const res = await fetchWithTimeout('/api/monitor/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash })
    });
    const data = await res.json();
    const loading = document.getElementById('monitors-loading');
    if (loading) loading.style.display = 'none';
    if (res.ok && data.success) {
      const list = data.monitors || [];
      const tbody = document.getElementById('monitors-tbody');
      const tableC = document.getElementById('monitors-table-container');
      const empty = document.getElementById('monitors-empty');
      if (!list.length) {
        if (empty) empty.style.display = 'block';
        if (tableC) tableC.style.display = 'none';
        return;
      }
      if (empty) empty.style.display = 'none';
      if (tableC) tableC.style.display = 'block';
      tbody.innerHTML = '';
      list.forEach(m => {
        const dateStr = m.createdAt ? new Date(m.createdAt).toLocaleDateString('km-KH') : '';
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><strong>${escapeHtml(m.username)}</strong></td>
          <td>${escapeHtml(m.monitorName || m.teacherName || '')}</td>
          <td>${dateStr}</td>
          <td style="text-align:center;">
            <button class="btn btn-primary btn-sm" style="margin-bottom:4px;" onclick="promptResetMonitorPassword('${m._id}','${escapeHtml(m.username)}')">ប្តូរពាក្យសម្ងាត់</button>
            <button class="btn btn-danger btn-sm" onclick="submitDeleteMonitor('${m._id}','${escapeHtml(m.username)}')">លុប</button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    } else {
      const err = document.getElementById('monitors-error');
      if (err) { err.textContent = data.error || 'មានបញ្ហា'; err.style.display = 'block'; }
    }
  } catch (e) {
    const loading = document.getElementById('monitors-loading');
    if (loading) loading.style.display = 'none';
    const err = document.getElementById('monitors-error');
    if (err) { err.textContent = 'មិនអាចភ្ជាប់ទៅ Server បានទេ'; err.style.display = 'block'; }
  }
}

function openCreateMonitorModal() {
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">បង្កើតគណនីប្រធានថ្នាក់</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div class="form-group" style="margin-bottom:12px;">
      <label>ឈ្មោះប្រធានថ្នាក់</label>
      <input type="text" id="cm-name" placeholder="ឧ. សុខ សីលា" autocomplete="off">
    </div>
    <div class="form-group" style="margin-bottom:12px;">
      <label>ឈ្មោះគណនី (Username) *</label>
      <input type="text" id="cm-username" placeholder="ឧ. class7a_monitor" autocomplete="off">
    </div>
    <div class="form-group" style="margin-bottom:12px;">
      <label>ពាក្យសម្ងាត់ *</label>
      <div class="password-wrapper">
        <input type="password" id="cm-password" placeholder="យ៉ាងតិច ៤ តួ" autocomplete="new-password">
        <button type="button" class="toggle-password" onclick="togglePasswordVisibility('cm-password', this)"><i class="fas fa-eye"></i></button>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
      <button class="btn btn-primary" onclick="submitCreateMonitor()">បង្កើត</button>
    </div>
  `);
}

async function submitCreateMonitor() {
  const name = document.getElementById('cm-name').value.trim();
  const monitorUsername = document.getElementById('cm-username').value.trim();
  const password = document.getElementById('cm-password').value;
  if (!monitorUsername) { alert('សូមបញ្ចូលឈ្មោះគណនី'); return; }
  if (password.length < 4) { alert('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួ'); return; }

  const auth = getAuth();
  const btn = document.querySelector('.modal-footer .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'កំពុងបង្កើត...'; }
  try {
    const monitorPasswordHash = await hashPassword(password);
    const res = await fetchWithTimeout('/api/monitor/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: auth.username, passwordHash: auth.passwordHash,
        monitorUsername, monitorPasswordHash, monitorName: name
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      closeModal();
      showToast('✅ បង្កើតគណនីប្រធានថ្នាក់បានជោគជ័យ');
      loadMonitorList();
    } else {
      alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      if (btn) { btn.disabled = false; btn.textContent = 'បង្កើត'; }
    }
  } catch (e) {
    alert('Server Error: ' + e.message);
    if (btn) { btn.disabled = false; btn.textContent = 'បង្កើត'; }
  }
}

function submitDeleteMonitor(targetId, targetUsername) {
  showConfirmModal(`តើអ្នកពិតជាចង់លុបគណនីប្រធានថ្នាក់ "${targetUsername}" មែនទេ?`, async () => {
    const auth = getAuth();
    try {
      const res = await fetchWithTimeout('/api/monitor/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash, targetId })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('✅ លុបបានជោគជ័យ');
        loadMonitorList();
      } else {
        alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      }
    } catch (e) { alert('Server Error: ' + e.message); }
  });
}

function promptResetMonitorPassword(targetId, targetUsername) {
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">ប្តូរពាក្យសម្ងាត់</h2>
      <button class="close-btn" onclick="closeModal()" aria-label="បិទ"><i class="fas fa-xmark"></i></button>
    </div>
    <div class="form-group" style="margin-bottom:15px;">
      <label>គណនី: <strong>${escapeHtml(targetUsername)}</strong></label>
    </div>
    <div class="form-group" style="margin-bottom:15px;">
      <label>ពាក្យសម្ងាត់ថ្មី *</label>
      <div class="password-wrapper">
        <input type="password" id="rm-new-password" placeholder="យ៉ាងតិច ៤ តួ" autocomplete="new-password">
        <button type="button" class="toggle-password" onclick="togglePasswordVisibility('rm-new-password', this)"><i class="fas fa-eye"></i></button>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="closeModal()">បោះបង់</button>
      <button class="btn btn-primary" onclick="submitResetMonitorPassword('${targetId}')">ផ្លាស់ប្តូរ</button>
    </div>
  `);
}

async function submitResetMonitorPassword(targetId) {
  const newPassword = document.getElementById('rm-new-password').value;
  if (newPassword.length < 4) { alert('ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួ'); return; }
  const auth = getAuth();
  const btn = document.querySelector('.modal-footer .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'កំពុងដំណើរការ...'; }
  try {
    const newPasswordHash = await hashPassword(newPassword);
    const res = await fetchWithTimeout('/api/monitor/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: auth.username, passwordHash: auth.passwordHash, targetId, newPasswordHash })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      closeModal();
      showToast('✅ ប្តូរពាក្យសម្ងាត់បានជោគជ័យ');
    } else {
      alert('បរាជ័យ: ' + (data.error || 'មានបញ្ហា'));
      if (btn) { btn.disabled = false; btn.textContent = 'ផ្លាស់ប្តូរ'; }
    }
  } catch (e) {
    alert('Server Error: ' + e.message);
    if (btn) { btn.disabled = false; btn.textContent = 'ផ្លាស់ប្តូរ'; }
  }
}

