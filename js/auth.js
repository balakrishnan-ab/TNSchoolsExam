// ---------------------------------------------------------
// AUTHENTICATION LOGIC (LOGIN / REGISTER / OTP / RESET)
// ---------------------------------------------------------
function switchAuthTab(tab) {
    document.querySelectorAll(".auth-tab-content").forEach(el => el.classList.add("hidden"));
    document.querySelectorAll(".auth-tab-btn").forEach(el => {
        el.classList.remove("border-b-2", "border-blue-700", "text-blue-800", "bg-white");
        el.classList.add("text-slate-600");
    });
    document.getElementById(`authTab-${tab}`).classList.remove("hidden");
    const btn = document.getElementById(`tabBtn-${tab}`);
    btn.classList.add("border-b-2", "border-blue-700", "text-blue-800", "bg-white");
    btn.classList.remove("text-slate-600");
}

async function sendOtp(mode) {
    const email = document.getElementById(mode === 'reg' ? 'regEmail' : 'recEmail').value.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        alert("சரியான மின்னஞ்சல் முகவரியை (Email ID) உள்ளிடவும். எ.கா: school@gmail.com");
        return;
    }
    await pullSchoolsFromCloud();
    const schools = getData(KEY_SCHOOLS, []);
    const existing = schools.find(s => (s.phone || '').toLowerCase() === email);

    if (mode === 'reg' && existing) {
        alert("⚠️ இந்த மின்னஞ்சல் முகவரியில் ஏற்கனவே ஒரு பள்ளி பதிவு செய்யப்பட்டுள்ளது! ஒரு மின்னஞ்சலுக்கு ஒரு பள்ளி மட்டுமே அனுமதிக்கப்படும்.");
        return;
    }
    if (mode === 'rec' && !existing) {
        alert("இந்த மின்னஞ்சல் முகவரியில் எந்தப் பள்ளியும் பதிவு செய்யப்படவில்லை.");
        return;
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otps = getData(KEY_OTPS, {});
    otps[email] = otp;
    setData(KEY_OTPS, otps);

    const banner = document.getElementById(mode === 'reg' ? 'regOtpBanner' : 'recOtpBanner');
    banner.classList.remove("hidden");
    banner.className = "bg-blue-50 border border-blue-300 text-blue-900 p-3 rounded-lg text-sm font-semibold";
    banner.innerHTML = `⏳ <b>${email}</b> முகவரிக்கு OTP மின்னஞ்சல் அனுப்பப்படுகிறது...`;

    const scriptUrl = (window.APP_CONFIG && window.APP_CONFIG.GOOGLE_SCRIPT_OTP_URL) || "";

    try {
        const res = await fetch('/api/send-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email,
                otp,
                schoolCode: existing ? existing.code : '',
                scriptUrl
            })
        });
        const data = await res.json();
        if (data && data.sent) {
            banner.className = "bg-emerald-50 border border-emerald-400 text-emerald-900 p-3 rounded-lg text-sm font-semibold";
            banner.innerHTML = mode === 'reg'
                ? `✅ <b>${email}</b> மின்னஞ்சலுக்கு 6 இலக்க OTP அனுப்பப்பட்டுள்ளது! (Inbox / Spam பகுதியைப் பார்க்கவும்)`
                : `✅ <b>${email}</b> மின்னஞ்சலுக்கு OTP அனுப்பப்பட்டுள்ளது! | பள்ளி குறியீடு: <b>${existing.code}</b>`;
            return;
        }
    } catch (e) {}

    // Fallback to Demo Mode OTP banner if Email script/key is not configured yet
    banner.className = "bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-lg text-sm font-semibold";
    banner.innerHTML = mode === 'reg'
        ? `📧 Demo Mode OTP (${email}): <span class="underline text-lg">${otp}</span> <span class="text-xs font-normal">(GOOGLE_SCRIPT_OTP_URL இணைத்தால் நேராக Gmail-க்கு OTP செல்லும்)</span>`
        : `📧 மீட்டமைப்பு Demo OTP (${email}): <span class="underline text-lg">${otp}</span> | பள்ளி குறியீடு: <b>${existing.code}</b>`;
}

function handleSchoolRegister() {
    const email = document.getElementById('regEmail').value.trim().toLowerCase();
    const otpIn = document.getElementById('regOtpInput').value.trim();
    const code = document.getElementById('regCode').value.trim();
    const name = document.getElementById('regName').value.trim();
    const pass = document.getElementById('regPass').value;
    const pass2 = document.getElementById('regPass2').value;

    if (!email || !otpIn || !code || !name || !pass) {
        alert("அனைத்து விவரங்களையும் பூர்த்தி செய்யவும்.");
        return;
    }
    if (pass !== pass2) {
        alert("கடவுச்சொற்கள் பொருந்தவில்லை!");
        return;
    }
    const otps = getData(KEY_OTPS, {});
    if (otps[email] !== otpIn) {
        alert("தவறான OTP எண்!");
        return;
    }
    const schools = getData(KEY_SCHOOLS, []);
    if (schools.some(s => (s.phone || '').toLowerCase() === email)) {
        alert("இந்த மின்னஞ்சல் முகவரிக்கு ஏற்கனவே பள்ளி உள்ளது!");
        return;
    }
    if (schools.some(s => s.code.toLowerCase() === code.toLowerCase())) {
        alert("இந்த பள்ளி குறியீடு ஏற்கனவே பயன்பாட்டில் உள்ளது. வேறு குறியீடு தரவும்.");
        return;
    }

    const newSchool = {
        id: "sch_" + Date.now(),
        name, code, phone: email, pass,
        active: true,
        createdAt: nowStr(),
        lastLogin: nowStr()
    };
    schools.push(newSchool);
    setData(KEY_SCHOOLS, schools);
    logActivity(newSchool.id, name, `புதிய பள்ளி உருவாக்கப்பட்டது (Email: ${email})`);
    alert("🎉 பள்ளி வெற்றிகரமாக உருவாக்கப்பட்டது! இப்போது உள்நுழையலாம்.");
    switchAuthTab('login');
    document.getElementById('loginCode').value = code;
}

async function handleSchoolLogin() {
    const code = document.getElementById('loginCode').value.trim();
    const pass = document.getElementById('loginPass').value;

    if (code.toLowerCase() === "admin" && pass === "admin123") {
        setData(KEY_SESSION, { role: 'admin' });
        await syncAllFromCloud(false);
        enterAdminDashboard();
        return;
    }

    await pullSchoolsFromCloud();
    const schools = getData(KEY_SCHOOLS, []);
    const found = schools.find(s => s.code.toLowerCase() === code.toLowerCase());

    if (!found) {
        alert("இந்தப் பள்ளி குறியீடு பதிவு செய்யப்படவில்லை.");
        return;
    }
    if (!found.active) {
        alert("உங்கள் பள்ளிக் கணக்கு அட்மினால் தற்காலிகமாக நிறுத்தி வைக்கப்பட்டுள்ளது.");
        return;
    }
    if (found.pass !== pass) {
        alert("தவறான கடவுச்சொல்!");
        return;
    }

    found.lastLogin = nowStr();
    setData(KEY_SCHOOLS, schools);
    currentSchool = found;
    setData(KEY_SESSION, { role: 'school', schoolId: found.id });
    await pullSchoolWorkspaceFromCloud(found.id);
    logActivity(found.id, found.name, "பள்ளி கணக்கில் உள்நுழைந்தார் (Logged In)");
    enterSchoolWorkspace();
}

function handlePasswordReset() {
    const email = document.getElementById('recEmail').value.trim().toLowerCase();
    const otpIn = document.getElementById('recOtpInput').value.trim();
    const newPass = document.getElementById('recNewPass').value;
    const otps = getData(KEY_OTPS, {});

    if (otps[email] !== otpIn || !newPass) {
        alert("தவறான OTP அல்லது புதிய கடவுச்சொல்.");
        return;
    }
    const schools = getData(KEY_SCHOOLS, []);
    const found = schools.find(s => (s.phone || '').toLowerCase() === email);
    if (found) {
        found.pass = newPass;
        setData(KEY_SCHOOLS, schools);
        logActivity(found.id, found.name, "Email OTP மூலம் கடவுச்சொல் மீட்டமைக்கப்பட்டது");
        alert("கடவுச்சொல் மாற்றப்பட்டது! இப்போது உள்நுழையலாம்.");
        switchAuthTab('login');
    }
}

function logout() {
    if (currentSchool && !isAdminImpersonating) {
        logActivity(currentSchool.id, currentSchool.name, "வெளியேறினார் (Logged Out)");
    }
    isAdminImpersonating = false;
    currentSchool = null;
    localStorage.removeItem(KEY_SESSION);
    document.getElementById('authSection').classList.remove('hidden');
    document.getElementById('adminSection').classList.add('hidden');
    document.getElementById('schoolSection').classList.add('hidden');
    document.getElementById('userBadgeArea').classList.add('hidden');
}

// ---------------------------------------------------------
// SUPER ADMIN DASHBOARD
// ---------------------------------------------------------
function enterAdminDashboard() {
    document.getElementById('authSection').classList.add('hidden');
    document.getElementById('schoolSection').classList.add('hidden');
    document.getElementById('adminSection').classList.remove('hidden');
    document.getElementById('userBadgeArea').classList.remove('hidden');
    document.getElementById('loggedSchoolBadge').textContent = "🛡️ Admin Control";
    renderAdminDashboard();
}

function renderAdminDashboard() {
    const schools = getData(KEY_SCHOOLS, []);
    const logs = getData(KEY_LOGS, []);

    document.getElementById('admTotalSchools').textContent = schools.length;
    document.getElementById('admActiveSchools').textContent = schools.filter(s => s.active).length;
    document.getElementById('admTotalLogs').textContent = logs.length;

    document.getElementById('admLogsBody').innerHTML = logs.map(l => `
        <tr class="border-b hover:bg-slate-50">
            <td class="p-2 text-xs text-slate-500">${l.time}</td>
            <td class="p-2 font-semibold">${l.schoolName}</td>
            <td class="p-2 text-blue-800">${l.action}</td>
        </tr>
    `).join('');

    document.getElementById('admSchoolsBody').innerHTML = schools.map(s => `
        <tr class="border-b hover:bg-slate-50">
            <td class="p-2 font-semibold">${s.name}</td>
            <td class="p-2 font-mono text-xs">${s.code}</td>
            <td class="p-2 text-xs">${s.phone}</td>
            <td class="p-2 text-xs">${s.lastLogin || '-'}</td>
            <td class="p-2">${s.active ? '<span class="text-emerald-700 font-bold">Active</span>' : '<span class="text-red-600 font-bold">Blocked</span>'}</td>
            <td class="p-2">
                <div class="flex flex-wrap gap-1.5">
                    <button onclick="adminInspectSchool('${s.id}')" class="px-2.5 py-1 rounded text-xs font-bold bg-blue-100 hover:bg-blue-200 text-blue-900 border border-blue-300" title="தேர்வு அட்டவணை மற்றும் அறை ஒதுக்கீட்டைப் பார்க்க / திருத்த">
                        👁️ பார்வையிடு / திருத்து
                    </button>
                    <button onclick="toggleSchoolStatus('${s.id}')" class="px-2.5 py-1 rounded text-xs font-semibold ${s.active ? 'bg-amber-100 hover:bg-amber-200 text-amber-800' : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'}">
                        ${s.active ? '⛔ நிறுத்து' : '✅ இயக்கு'}
                    </button>
                    <button onclick="deleteSchoolByAdmin('${s.id}')" class="px-2.5 py-1 rounded text-xs font-bold bg-red-600 hover:bg-red-700 text-white" title="இந்தப் பள்ளியை நிரந்தரமாக நீக்க">
                        🗑️ நீக்கு
                    </button>
                </div>
            </td>
        </tr>
    `).join('');
}

function toggleSchoolStatus(id) {
    const schools = getData(KEY_SCHOOLS, []);
    const s = schools.find(x => x.id === id);
    if (s) {
        s.active = !s.active;
        setData(KEY_SCHOOLS, schools);
        renderAdminDashboard();
    }
}

async function adminInspectSchool(schoolId) {
    const schools = getData(KEY_SCHOOLS, []);
    const target = schools.find(s => s.id === schoolId);
    if (!target) return;

    await pullSchoolWorkspaceFromCloud(target.id);
    isAdminImpersonating = true;
    currentSchool = target;
    logActivity('admin', 'Super Admin', `பள்ளி விவரங்களைப் பார்வையிடுகிறார் / திருத்துகிறார்: ${target.name} (${target.code})`);
    enterSchoolWorkspace();
}

async function exitAdminSchoolInspect() {
    isAdminImpersonating = false;
    currentSchool = null;
    await syncAllFromCloud(false);
    enterAdminDashboard();
}

async function deleteSchoolByAdmin(schoolId) {
    const schools = getData(KEY_SCHOOLS, []);
    const target = schools.find(s => s.id === schoolId);
    if (!target) return;

    const ok1 = confirm(`⚠️ எச்சரிக்கை: "${target.name}" (${target.code}) என்ற பள்ளியை நீக்க விரும்புகிறீர்களா?\n\nஇப்பள்ளியின் ஆசிரியர்கள், வகுப்புகள், தேர்வு அட்டவணை மற்றும் அறை ஒதுக்கீடு அனைத்தும் நீக்கப்படும்.`);
    if (!ok1) return;

    const updatedSchools = schools.filter(s => s.id !== schoolId);
    _memStore[KEY_SCHOOLS] = updatedSchools;
    try { localStorage.setItem(KEY_SCHOOLS, JSON.stringify(updatedSchools)); } catch (e) {}

    const suffixes = ['teachers', 'subjects', 'classes', 'strength', 'rooms', 'timetable', 'duty', 'saved_seating', 'duty_matrix'];
    suffixes.forEach(suf => {
        const k = `esp_sdata_${schoolId}_${suf}`;
        delete _memStore[k];
        try { localStorage.removeItem(k); } catch (e) {}
    });

    if (isCloudEnabled && sbClient) {
        try {
            await sbClient.from('school_data').delete().eq('school_id', schoolId);
            await sbClient.from('schools').delete().eq('id', schoolId);
        } catch (e) {}
    }

    logActivity('admin', 'Super Admin', `பள்ளி நீக்கப்பட்டது (Deleted): ${target.name} (${target.code})`);
    renderAdminDashboard();
    alert(`🗑️ "${target.name}" பள்ளி வெற்றிகரமாக நீக்கப்பட்டது.`);
}

// ---------------------------------------------------------
// SCHOOL SETTINGS
// ---------------------------------------------------------
function updateSchoolProfile() {
    const newName = document.getElementById('setSchoolName').value.trim();
    const newPass = document.getElementById('setNewPass').value;
    if (!newName) return;

    const schools = getData(KEY_SCHOOLS, []);
    const s = schools.find(x => x.id === currentSchool.id);
    if (s) {
        s.name = newName;
        if (newPass) s.pass = newPass;
        setData(KEY_SCHOOLS, schools);
        currentSchool = s;
        document.getElementById('loggedSchoolBadge').textContent = `🏫 ${s.name}`;
        logActivity(s.id, s.name, "பள்ளி பெயர் / கடவுச்சொல் புதுப்பிக்கப்பட்டது");
        alert("விவரங்கள் வெற்றிகரமாக மாற்றப்பட்டன!");
    }
}
