const KEY_SCHOOLS = "esp_schools_v3";
const KEY_LOGS = "esp_logs_v3";
const KEY_OTPS = "esp_otps_v3";
const KEY_SESSION = "esp_session_v3";

let currentSchool = null;
let selectedExamCycleId = 'default';
let isAdminImpersonating = false;

const _memStore = {};
let sbClient = null;
let isCloudEnabled = false;

(function initSupabaseClient() {
    try {
        const cfg = window.APP_CONFIG || {};
        const schemaName = cfg.SUPABASE_SCHEMA || "exam_seating";
        if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase) {
            sbClient = window.supabase.createClient(
                cfg.SUPABASE_URL.trim(),
                cfg.SUPABASE_ANON_KEY.trim(),
                { db: { schema: schemaName } }
            );
            isCloudEnabled = true;
        }
    } catch (e) {
        isCloudEnabled = false;
    }
})();

function updateCloudBadge() {
    const badge = document.getElementById('cloudStatusBadge');
    const detail = document.getElementById('admCloudDetailText');
    if (isCloudEnabled) {
        if (badge) {
            badge.className = "bg-emerald-500/20 text-emerald-200 px-2 py-0.5 rounded border border-emerald-400/50 font-semibold";
            badge.textContent = "☁️ Cloud Sync Active (SchoolMgt / exam_seating)";
        }
        if (detail) {
            detail.textContent = "✅ Supabase Cloud Database இணைக்கப்பட்டுள்ளது. அனைத்துப் பள்ளிகளின் தரவுகளும் பாதுகாப்பாக Cloud-ல் சேமிக்கப்படுகின்றன.";
        }
    } else {
        if (badge) {
            badge.className = "bg-amber-500/20 text-amber-200 px-2 py-0.5 rounded border border-amber-400/40";
            badge.textContent = "💻 Local Browser Mode (config.js-ல் Supabase இணைக்கலாம்)";
        }
    }
}

function getData(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : (_memStore[key] !== undefined ? _memStore[key] : fallback);
    } catch (e) {
        return _memStore[key] !== undefined ? _memStore[key] : fallback;
    }
}

function setData(key, val) {
    _memStore[key] = val;
    try {
        localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}

    if (isCloudEnabled && sbClient) {
        if (key === KEY_SCHOOLS && Array.isArray(val)) {
            val.forEach(s => {
                sbClient.from('schools').upsert({
                    id: s.id, name: s.name, code: s.code, phone: s.phone,
                    pass: s.pass, active: s.active, created_at: s.createdAt, last_login: s.lastLogin
                }).then(() => {});
            });
        } else if (key.startsWith('esp_sdata_')) {
            const parts = key.split('_');
            const schId = parts.slice(2, -1).join('_');
            sbClient.from('school_data').upsert({
                data_key: key,
                school_id: schId,
                payload: val,
                updated_at: new Date().toISOString()
            }).then(() => {});
        } else if (key === KEY_OTPS && val && typeof val === 'object') {
            Object.entries(val).forEach(([ph, code]) => {
                sbClient.from('otps').upsert({ phone: ph, otp: String(code) }).then(() => {});
            });
        }
    }
}

function nowStr() {
    return new Date().toLocaleString('en-IN');
}

function formatDisplayDate(dStr) {
    if (!dStr) return '';
    const parts = String(dStr).trim().split('-');
    if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return dStr;
}

function logActivity(schoolId, schoolName, action) {
    const entry = { time: nowStr(), schoolId, schoolName, action };
    const logs = getData(KEY_LOGS, []);
    logs.unshift(entry);
    setData(KEY_LOGS, logs.slice(0, 200));

    if (isCloudEnabled && sbClient) {
        sbClient.from('logs').insert({
            time: entry.time,
            school_id: schoolId,
            school_name: schoolName,
            action: action
        }).then(() => {});
    }
}
function extractSchoolIdFromDataKey(key) {
    if (typeof currentSchool !== 'undefined' && currentSchool?.id) {
        return currentSchool.id;
    }
    const str = String(key || '');
    if (!str.startsWith('esp_sdata_')) return null;
    const rest = str.slice('esp_sdata_'.length);
    const knownSuffixes = [
        '_teachers', '_subjects_master', '_classes_master',
        '_rooms', '_exam_cycles', '_timetable',
        '_strength', '_duty', '_duty_matrix', '_saved_seating'
    ];
    for (const suf of knownSuffixes) {
        const idx = rest.indexOf(suf);
        if (idx > 0) {
            return rest.slice(0, idx);
        }
    }
    return rest.split('_')[0] || null;
}

function setData(key, val) {
    _memStore[key] = val;
    try {
        localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}

    if (isCloudEnabled && sbClient) {
        if (key === KEY_SCHOOLS && Array.isArray(val)) {
            val.forEach(s => {
                sbClient.from('schools').upsert({
                    id: s.id,
                    name: s.name,
                    code: s.code,
                    phone: s.phone,
                    pass: s.pass,
                    active: s.active,
                    created_at: s.createdAt,
                    last_login: s.lastLogin
                }).then(() => {});
            });
        } else if (String(key).startsWith('esp_sdata_')) {
            const schId = extractSchoolIdFromDataKey(key);
            if (schId) {
                sbClient.from('school_data').upsert({
                    data_key: key,
                    school_id: schId,
                    payload: val,
                    updated_at: new Date().toISOString()
                }).then(() => {});
            }
        } else if (key === KEY_OTPS && val && typeof val === 'object') {
            Object.entries(val).forEach(([ph, code]) => {
                sbClient.from('otps').upsert({ phone: ph, otp: String(code) }).then(() => {});
            });
        }
    }
}

async function pullSchoolWorkspaceFromCloud(schoolId) {
    if (!isCloudEnabled || !sbClient || !schoolId) return;
    try {
        const { data, error } = await sbClient
            .from('school_data')
            .select('*')
            .eq('school_id', schoolId);

        if (!error && Array.isArray(data)) {
            data.forEach(row => {
                if (!row.data_key) return;
                _memStore[row.data_key] = row.payload;
                try {
                    localStorage.setItem(row.data_key, JSON.stringify(row.payload));
                } catch (e) {}
            });

            const cyclesKey = `esp_sdata_${schoolId}_exam_cycles`;
            const syncedCycles = _memStore[cyclesKey];
            if (Array.isArray(syncedCycles) && syncedCycles.length > 0) {
                const activeCycle = syncedCycles.find(c => c.status === 'active') || syncedCycles[0];
                if (activeCycle && typeof selectedExamCycleId !== 'undefined') {
                    selectedExamCycleId = activeCycle.id;
                }
            }
        }
    } catch (e) {}
}
function schoolDataKey(suffix) {
    const masterSuffixes = ['teachers', 'subjects_master', 'classes_master', 'rooms', 'exam_cycles'];
    if (masterSuffixes.includes(suffix) || !selectedExamCycleId || selectedExamCycleId === 'default') {
        return `esp_sdata_${currentSchool.id}_${suffix}`;
    }
    return `esp_sdata_${currentSchool.id}_${selectedExamCycleId}_${suffix}`;
}

async function pullSchoolsFromCloud() {
    if (!isCloudEnabled || !sbClient) return;
    try {
        const { data, error } = await sbClient.from('schools').select('*');
        if (!error && Array.isArray(data) && data.length > 0) {
            const mapped = data.map(r => ({
                id: r.id, name: r.name, code: r.code, phone: r.phone,
                pass: r.pass, active: r.active, createdAt: r.created_at, lastLogin: r.last_login
            }));
            _memStore[KEY_SCHOOLS] = mapped;
            try { localStorage.setItem(KEY_SCHOOLS, JSON.stringify(mapped)); } catch (e) {}
        }
    } catch (e) {}
}

async function pullSchoolWorkspaceFromCloud(schoolId) {
    if (!isCloudEnabled || !sbClient || !schoolId) return;
    try {
        const { data, error } = await sbClient.from('school_data').select('*').eq('school_id', schoolId);
        if (!error && Array.isArray(data)) {
            data.forEach(row => {
                _memStore[row.data_key] = row.payload;
                try { localStorage.setItem(row.data_key, JSON.stringify(row.payload)); } catch (e) {}
            });
        }
    } catch (e) {}
}

async function syncAllFromCloud(showAlert = false) {
    if (!isCloudEnabled || !sbClient) {
        if (showAlert) alert("config.js கோப்பில் இன்னும் Supabase URL மற்றும் Key இணைக்கப்படவில்லை.");
        return;
    }
    await pullSchoolsFromCloud();
    try {
        const { data: logsData } = await sbClient.from('logs').select('*').order('id', { ascending: false }).limit(200);
        if (Array.isArray(logsData)) {
            const mappedLogs = logsData.map(l => ({
                time: l.time, schoolId: l.school_id, schoolName: l.school_name, action: l.action
            }));
            _memStore[KEY_LOGS] = mappedLogs;
            try { localStorage.setItem(KEY_LOGS, JSON.stringify(mappedLogs)); } catch (e) {}
        }
    } catch (e) {}
    if (typeof renderAdminDashboard === 'function') renderAdminDashboard();
    if (showAlert) alert("✅ Supabase Cloud-லிருந்து அனைத்துப் பள்ளிகளின் நேரடித் தரவும் புதுப்பிக்கப்பட்டது!");
}

// Seed sample demo school
(function seedDemo() {
    const schools = getData(KEY_SCHOOLS, []);
    if (schools.length === 0) {
        const demoSchool = {
            id: "sch_1",
            name: "அரசு மேல்நிலைப்பள்ளி - தேவனாங்குறிச்சி",
            code: "ghss_dvk",
            phone: "ghssdvk@gmail.com",
            pass: "1234",
            active: true,
            createdAt: nowStr(),
            lastLogin: nowStr()
        };
        setData(KEY_SCHOOLS, [demoSchool]);

        setData("esp_sdata_sch_1_teachers", [
            { id: 1, fullName: "R. VIMAL", shortCode: "RV", dept: "PG Asst (Computer Science)" },
            { id: 2, fullName: "S. KARTHIKEYAN", shortCode: "SK", dept: "PG Asst (Physics)" },
            { id: 3, fullName: "M. REVATHI", shortCode: "MR", dept: "PG Asst (Chemistry)" },
            { id: 4, fullName: "E. MADHAVAN", shortCode: "EM", dept: "PG Asst (Economics)" }
        ]);

        setData("esp_sdata_sch_1_classes_master", [
            { id: 1, className: "12-A1", medium: "EM" },
            { id: 2, className: "12-A", medium: "TM" },
            { id: 3, className: "12-C", medium: "TM" },
            { id: 4, className: "11-A1", medium: "EM" }
        ]);

        setData("esp_sdata_sch_1_subjects_master", [
            { id: 1, fullName: "ENGLISH", shortCode: "ENG" },
            { id: 2, fullName: "COMPUTER SCIENCE", shortCode: "CS" },
            { id: 3, fullName: "COM. APPLICATION", shortCode: "CA" },
            { id: 4, fullName: "PHYSICS", shortCode: "PHY" },
            { id: 5, fullName: "CHEMISTRY", shortCode: "CHE" }
        ]);

        setData("esp_sdata_sch_1_strength", [
            { id: 1, className: "12-A1", medium: "EM", gStart: 12101, gEnd: 12111, gCount: 11, bStart: 12112, bEnd: 12133, bCount: 22 },
            { id: 2, className: "12-A", medium: "TM", gStart: 12201, gEnd: 12205, gCount: 5, bStart: 12206, bEnd: 12211, bCount: 6 },
            { id: 3, className: "12-C", medium: "TM", gStart: 12501, gEnd: 12508, gCount: 8, bStart: 12509, bEnd: 12513, bCount: 5 },
            { id: 4, className: "11-A1", medium: "EM", gStart: 11101, gEnd: 11119, gCount: 19, bStart: 11120, bEnd: 11140, bCount: 21 }
        ]);

        setData("esp_sdata_sch_1_rooms", [
            { id: 1, roomNo: "2", cols: 2, colRows: [12, 12], perBench: 2, capacity: 48 },
            { id: 2, roomNo: "3", cols: 2, colRows: [12, 12], perBench: 2, capacity: 48 },
            { id: 3, roomNo: "4", cols: 3, colRows: [8, 8, 8], perBench: 3, capacity: 72 }
        ]);

        setData("esp_sdata_sch_1_timetable", [
            { id: 1, title: "அரையாண்டுத் தேர்வு - 2026", date: "2026-12-11", session: "FN", className: "12-A1", subjectCode: "CS", subjectFull: "COMPUTER SCIENCE" },
            { id: 2, title: "அரையாண்டுத் தேர்வு - 2026", date: "2026-12-11", session: "FN", className: "12-A", subjectCode: "CS", subjectFull: "COMPUTER SCIENCE" },
            { id: 3, title: "அரையாண்டுத் தேர்வு - 2026", date: "2026-12-11", session: "FN", className: "12-C", subjectCode: "CA", subjectFull: "COM. APPLICATION" },
            { id: 4, title: "அரையாண்டுத் தேர்வு - 2026", date: "2026-12-11", session: "FN", className: "11-A1", subjectCode: "CS", subjectFull: "COMPUTER SCIENCE" }
        ]);

        logActivity("sch_1", demoSchool.name, "மாதிரி பள்ளி தரவு உருவாக்கப்பட்டது (Demo Ready)");
    }


// =========================================================================
// MULTI-LAPTOP CLOUD SYNC FOR NEW EXAMS & EXAM CYCLE SELECTION
// =========================================================================
async function pullSchoolWorkspaceFromCloud(schoolId) {
    if (!isCloudEnabled || !sbClient || !schoolId) return;
    try {
        const { data, error } = await sbClient
            .from('school_data')
            .select('*')
            .eq('school_id', schoolId);

        if (!error && Array.isArray(data)) {
            data.forEach(row => {
                _memStore[row.data_key] = row.payload;
                try {
                    localStorage.setItem(row.data_key, JSON.stringify(row.payload));
                } catch (e) {}
            });

            const cyclesKey = `esp_sdata_${schoolId}_exam_cycles`;
            const syncedCycles = _memStore[cyclesKey];
            if (Array.isArray(syncedCycles) && syncedCycles.length > 0) {
                const activeCycle = syncedCycles.find(c => c.status === 'active') || syncedCycles[0];
                if (activeCycle && typeof selectedExamCycleId !== 'undefined') {
                    selectedExamCycleId = activeCycle.id;
                }
            }
        }
    } catch (e) {}
}

async function syncLatestExamsFromCloud() {
    if (!currentSchool) return;
    await pullSchoolWorkspaceFromCloud(currentSchool.id);
    if (typeof renderExamCycleSelector === 'function') {
        renderExamCycleSelector();
    }
    const currTab = document.getElementById('workTabDropdown')?.value || 'allocate';
    if (typeof switchWorkTab === 'function') {
        switchWorkTab(currTab);
    }
    alert("✅ Cloud-லிருந்து புதிய தேர்வுகள் & தரவுகள் புதுப்பிக்கப்பட்டன!");
}})();
