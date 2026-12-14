// ---------------------------------------------------------
// MULTI-EXAM CYCLE MANAGEMENT (ACTIVE VS COMPLETED READ-ONLY)
// ---------------------------------------------------------
function getExamCyclesList() {
    let cycles = getData(schoolDataKey('exam_cycles'), []);
    if (!Array.isArray(cycles) || cycles.length === 0) {
        const existingTt = getData(`esp_sdata_${currentSchool.id}_timetable`, []);
        const firstTitle = (existingTt.length > 0 && existingTt[0].title)
            ? existingTt[0].title
            : "நடப்புத் தேர்வு - 2026 (Active Exam)";
        cycles = [{
            id: 'default',
            title: firstTitle,
            status: 'active',
            createdAt: nowStr()
        }];
        setData(schoolDataKey('exam_cycles'), cycles);
    }
    return cycles;
}

function getCurrentExamCycleObj() {
    const cycles = getExamCyclesList();
    return cycles.find(c => c.id === selectedExamCycleId) || cycles[0];
}

function initExamCycles() {
    const cycles = getExamCyclesList();
    const activeOne = cycles.find(c => c.status === 'active') || cycles[0];
    selectedExamCycleId = activeOne.id;
    renderExamCycleSelector();
}

function renderExamCycleSelector() {
    const cycles = getExamCyclesList();
    const sel = document.getElementById('activeExamCycleSelect');
    if (!sel) return;

    sel.innerHTML = cycles.map(c => {
        const tag = c.status === 'active' ? '🟢 [நடப்பு - Active]' : '🔒 [முடிவுற்றது - Read-Only]';
        return `<option value="${c.id}">${tag} ${c.title}</option>`;
    }).join('');
    sel.value = selectedExamCycleId;

    const curr = getCurrentExamCycleObj();
    const pill = document.getElementById('examCycleStatusPill');
    const btnAct = document.getElementById('menuBtnSetActive');
    const btnComp = document.getElementById('menuBtnLockExam');
    const roBanner = document.getElementById('completedExamReadOnlyBanner');

    if (curr && curr.status === 'active') {
        if (pill) {
            pill.textContent = "🟢 நடப்புத் தேர்வு (Active)";
            pill.className = "px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-500 text-white";
        }
        if (btnAct) btnAct.classList.add('hidden');
        if (btnComp) btnComp.classList.remove('hidden');
        if (roBanner) roBanner.classList.add('hidden');
    } else {
        if (pill) {
            pill.textContent = "🔒 முடிவுற்ற தேர்வு (Read-Only)";
            pill.className = "px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-400 text-slate-950";
        }
        if (btnAct) btnAct.classList.remove('hidden');
        if (btnComp) btnComp.classList.add('hidden');
        if (roBanner) roBanner.classList.remove('hidden');
    }

    const ttTitleInp = document.getElementById('ttTitle');
    if (ttTitleInp && curr) {
        ttTitleInp.value = curr.title;
    }
    applyExamReadOnlyLock();
}

function applyExamReadOnlyLock() {
    const curr = getCurrentExamCycleObj();
    const isLocked = curr && curr.status !== 'active';

    const lockedViews = ['workView-strength', 'workView-timetable', 'workView-allocate', 'workView-duty'];
    lockedViews.forEach(vId => {
        const viewEl = document.getElementById(vId);
        if (!viewEl) return;
        viewEl.querySelectorAll('input, select, textarea, button').forEach(el => {
            const txt = (el.textContent || '') + ' ' + (el.id || '');
            const isViewOrPrintSafe =
                el.id === 'allocExamSelect' ||
                el.id === 'includeQpSummaryPrint' ||
                el.id === 'useShortSubjectPrint' ||
                el.id === 'useShortTeacherPrint' ||
                txt.includes('அச்சிடு') ||
                txt.includes('Print') ||
                txt.includes('வாட்ஸ்அப்') ||
                txt.includes('WhatsApp') ||
                txt.includes('CSV') ||
                txt.includes('Generate');
            if (isViewOrPrintSafe) {
                el.disabled = false;
                el.style.opacity = '';
            } else {
                el.disabled = isLocked;
                el.style.opacity = isLocked ? '0.55' : '';
            }
        });
    });

    const savePlanBtn = document.querySelector('button[onclick="saveCurrentSeatingPlan(false)"]');
    if (savePlanBtn) savePlanBtn.style.display = isLocked ? 'none' : '';
}

function onExamCycleChange(newId) {
    selectedExamCycleId = newId;
    renderExamCycleSelector();
    const dd = document.getElementById('workTabDropdown');
    switchWorkTab(dd ? dd.value : 'timetable');
}

function setSelectedExamAsActive() {
    const cycles = getExamCyclesList();
    cycles.forEach(c => {
        c.status = (c.id === selectedExamCycleId) ? 'active' : 'completed';
    });
    setData(schoolDataKey('exam_cycles'), cycles);
    renderExamCycleSelector();
    logActivity(currentSchool.id, currentSchool.name, `நடப்புத் தேர்வு மாற்றப்பட்டது: ${getCurrentExamCycleObj().title}`);
    alert(`✅ "${getCurrentExamCycleObj().title}" இப்போது நடப்புத் தேர்வாக (Active) மாற்றப்பட்டுள்ளது!`);
}

function markSelectedExamCompleted() {
    const curr = getCurrentExamCycleObj();
    if (!curr) return;
    if (!confirm(`🔒 "${curr.title}" தேர்வை முடிவுற்ற தேர்வாக (Completed) பூட்ட விரும்புகிறீர்களா?\n\nபூட்டிய பிறகு இதில் மாற்றங்கள் செய்ய இயலாது; பார்வையிடவும் அச்சிடவும் மட்டுமே முடியும்.`)) {
        return;
    }
    const cycles = getExamCyclesList();
    const target = cycles.find(c => c.id === curr.id);
    if (target) target.status = 'completed';
    setData(schoolDataKey('exam_cycles'), cycles);
    renderExamCycleSelector();
    logActivity(currentSchool.id, currentSchool.name, `தேர்வு முடிவுற்று பூட்டப்பட்டது: ${curr.title}`);
}

function openNewExamCycleModal() {
    autoFillNewExamTitle();
    document.getElementById('newExamCycleModal').classList.remove('hidden');
}

function closeNewExamCycleModal() {
    document.getElementById('newExamCycleModal').classList.add('hidden');
}

function autoFillNewExamTitle() {
    const typeVal = document.getElementById('newExamTypeSelect').value;
    const cleanBase = typeVal.split('(')[0].trim();
    const yr = new Date().getFullYear();
    document.getElementById('newExamTitleInput').value = `${cleanBase} - ${yr}`;
}

function createNewExamCycle() {
    const title = document.getElementById('newExamTitleInput').value.trim();
    const copyStrength = document.getElementById('copyRollNumbersFromCurrent').checked;
    if (!title) {
        alert("தேர்வின் பெயரை உள்ளிடவும்.");
        return;
    }

    const prevStrength = copyStrength ? JSON.parse(JSON.stringify(getData(schoolDataKey('strength'), []))) : [];
    const cycles = getExamCyclesList();
    cycles.forEach(c => c.status = 'completed');

    const newId = 'exam_' + Date.now();
    cycles.unshift({
        id: newId,
        title: title,
        status: 'active',
        createdAt: nowStr()
    });
    setData(schoolDataKey('exam_cycles'), cycles);

    selectedExamCycleId = newId;
    if (copyStrength && prevStrength.length > 0) {
        setData(schoolDataKey('strength'), prevStrength);
    }

    closeNewExamCycleModal();
    renderExamCycleSelector();
    logActivity(currentSchool.id, currentSchool.name, `புதிய தேர்வு உருவாக்கப்பட்டது (Active): ${title}`);
    alert(`🎉 "${title}" உருவாக்கப்பட்டு நடப்புத் தேர்வாக (Active) அமைக்கப்பட்டுள்ளது!`);
    switchWorkTab('timetable');
}

// ---------------------------------------------------------
// PAGE 1: TEACHERS MASTER (SAVE / EDIT / DELETE)
// ---------------------------------------------------------
function saveTeacher() {
    const editId = document.getElementById('tchEditId').value;
    const fullName = document.getElementById('tchFullName').value.trim();
    const shortCode = document.getElementById('tchShortCode').value.trim().toUpperCase();
    const dept = document.getElementById('tchDept').value.trim();

    if (!fullName || !shortCode) {
        alert("ஆசிரியர் முழுப் பெயர் மற்றும் சுருக்கக் குறியீடு இரண்டையும் உள்ளிடவும்.");
        return;
    }
    const list = getData(schoolDataKey('teachers'), []);
    if (editId) {
        const idx = list.findIndex(t => String(t.id) === String(editId));
        if (idx > -1) {
            list[idx] = { ...list[idx], fullName, shortCode, dept };
            logActivity(currentSchool.id, currentSchool.name, `ஆசிரியர் விவரம் திருத்தப்பட்டது: ${shortCode} - ${fullName}`);
        }
    } else {
        if (list.some(t => t.shortCode.toUpperCase() === shortCode)) {
            alert(`'${shortCode}' என்ற சுருக்கக் குறியீடு ஏற்கனவே உள்ளது!`);
            return;
        }
        list.unshift({ id: Date.now(), fullName, shortCode, dept });
        logActivity(currentSchool.id, currentSchool.name, `ஆசிரியர் சேர்க்கப்பட்டார்: ${shortCode} - ${fullName}`);
    }
    setData(schoolDataKey('teachers'), list);
    cancelTeacherEdit();
    renderTeachersTable();
}

function editTeacher(id) {
    const list = getData(schoolDataKey('teachers'), []);
    const t = list.find(x => x.id === id);
    if (!t) return;
    document.getElementById('tchEditId').value = t.id;
    document.getElementById('tchFullName').value = t.fullName;
    document.getElementById('tchShortCode').value = t.shortCode;
    document.getElementById('tchDept').value = t.dept || '';
    document.getElementById('tchSaveBtn').textContent = "💾 புதுப்பி (Update)";
    document.getElementById('tchCancelBtn').classList.remove('hidden');
}

function cancelTeacherEdit() {
    document.getElementById('tchEditId').value = '';
    document.getElementById('tchFullName').value = '';
    document.getElementById('tchShortCode').value = '';
    document.getElementById('tchDept').value = '';
    document.getElementById('tchSaveBtn').textContent = "➕ சேமி";
    document.getElementById('tchCancelBtn').classList.add('hidden');
}

function renderTeachersTable() {
    const list = getData(schoolDataKey('teachers'), []);
    document.getElementById('teachersTableBody').innerHTML = list.map((t, idx) => `
        <tr class="border-b">
            <td class="p-2 border">${idx + 1}</td>
            <td class="p-2 border font-bold text-blue-800">${t.shortCode}</td>
            <td class="p-2 border font-semibold">${t.fullName}</td>
            <td class="p-2 border text-slate-600">${t.dept || '-'}</td>
            <td class="p-2 border space-x-2">
                <button onclick="editTeacher(${t.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold text-xs">✏️ திருத்து</button>
                <button onclick="deleteTeacher(${t.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold text-xs">🗑️ நீக்கு</button>
            </td>
        </tr>
    `).join('');
}

function deleteTeacher(id) {
    if (!confirm("இந்த ஆசிரியர் பதிவை நீக்க வேண்டுமா?")) return;
    const list = getData(schoolDataKey('teachers'), []).filter(x => x.id !== id);
    setData(schoolDataKey('teachers'), list);
    renderTeachersTable();
}

// ---------------------------------------------------------
// PAGE 2: CLASSES & SUBJECTS MASTER
// ---------------------------------------------------------
function saveClassMaster() {
    const editId = document.getElementById('clsEditId').value;
    const className = document.getElementById('clsMasterName').value.trim();
    const medium = document.getElementById('clsMasterMedium').value;
    if (!className) { alert("வகுப்பு பெயரை உள்ளிடவும்."); return; }

    const list = getData(schoolDataKey('classes_master'), []);
    if (editId) {
        const idx = list.findIndex(c => String(c.id) === String(editId));
        if (idx > -1) list[idx] = { ...list[idx], className, medium };
    } else {
        if (list.some(c => c.className.toLowerCase() === className.toLowerCase() && c.medium === medium)) {
            alert("இந்த வகுப்பு ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது.");
            return;
        }
        list.unshift({ id: Date.now(), className, medium });
    }
    setData(schoolDataKey('classes_master'), list);
    cancelClassEdit();
    renderClassesAndSubjectsMaster();
}

function editClassMaster(id) {
    const list = getData(schoolDataKey('classes_master'), []);
    const c = list.find(x => x.id === id);
    if (!c) return;
    document.getElementById('clsEditId').value = c.id;
    document.getElementById('clsMasterName').value = c.className;
    document.getElementById('clsMasterMedium').value = c.medium;
    document.getElementById('clsSaveBtn').textContent = "💾 புதுப்பி";
    document.getElementById('clsCancelBtn').classList.remove('hidden');
}

function cancelClassEdit() {
    document.getElementById('clsEditId').value = '';
    document.getElementById('clsMasterName').value = '';
    document.getElementById('clsSaveBtn').textContent = "➕ சேர்";
    document.getElementById('clsCancelBtn').classList.add('hidden');
}

function deleteClassMaster(id) {
    if (!confirm("இந்த வகுப்பை நீக்க வேண்டுமா?")) return;
    const list = getData(schoolDataKey('classes_master'), []).filter(x => x.id !== id);
    setData(schoolDataKey('classes_master'), list);
    renderClassesAndSubjectsMaster();
}

function saveSubjectMaster() {
    const editId = document.getElementById('subEditId').value;
    const fullName = document.getElementById('subFullName').value.trim().toUpperCase();
    const shortCode = document.getElementById('subShortCode').value.trim().toUpperCase();
    if (!fullName || !shortCode) {
        alert("பாடம் முழுப் பெயர் மற்றும் சுருக்கக் குறியீடு இரண்டையும் உள்ளிடவும்.");
        return;
    }
    const list = getData(schoolDataKey('subjects_master'), []);
    if (editId) {
        const idx = list.findIndex(s => String(s.id) === String(editId));
        if (idx > -1) list[idx] = { ...list[idx], fullName, shortCode };
    } else {
        if (list.some(s => s.shortCode.toUpperCase() === shortCode)) {
            alert(`'${shortCode}' என்ற பாடக் குறியீடு ஏற்கனவே உள்ளது.`);
            return;
        }
        list.unshift({ id: Date.now(), fullName, shortCode });
    }
    setData(schoolDataKey('subjects_master'), list);
    cancelSubjectEdit();
    renderClassesAndSubjectsMaster();
}

function editSubjectMaster(id) {
    const list = getData(schoolDataKey('subjects_master'), []);
    const s = list.find(x => x.id === id);
    if (!s) return;
    document.getElementById('subEditId').value = s.id;
    document.getElementById('subFullName').value = s.fullName;
    document.getElementById('subShortCode').value = s.shortCode;
    document.getElementById('subSaveBtn').textContent = "💾 புதுப்பி";
    document.getElementById('subCancelBtn').classList.remove('hidden');
}

function cancelSubjectEdit() {
    document.getElementById('subEditId').value = '';
    document.getElementById('subFullName').value = '';
    document.getElementById('subShortCode').value = '';
    document.getElementById('subSaveBtn').textContent = "➕ சேர்";
    document.getElementById('subCancelBtn').classList.add('hidden');
}

function deleteSubjectMaster(id) {
    if (!confirm("இந்தப் பாடத்தை நீக்க வேண்டுமா?")) return;
    const list = getData(schoolDataKey('subjects_master'), []).filter(x => x.id !== id);
    setData(schoolDataKey('subjects_master'), list);
    renderClassesAndSubjectsMaster();
}

function renderClassesAndSubjectsMaster() {
    const classes = getData(schoolDataKey('classes_master'), []);
    document.getElementById('classMasterBody').innerHTML = classes.map(c => `
        <tr class="border-b">
            <td class="p-2 border font-bold">${c.className}</td>
            <td class="p-2 border">${c.medium}</td>
            <td class="p-2 border space-x-1">
                <button onclick="editClassMaster(${c.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold">✏️ திருத்து</button>
                <button onclick="deleteClassMaster(${c.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold">🗑️ நீக்கு</button>
            </td>
        </tr>
    `).join('');

    const subjects = getData(schoolDataKey('subjects_master'), []);
    document.getElementById('subjectMasterBody').innerHTML = subjects.map(s => `
        <tr class="border-b">
            <td class="p-2 border font-bold text-emerald-800">${s.shortCode}</td>
            <td class="p-2 border font-semibold">${s.fullName}</td>
            <td class="p-2 border space-x-1">
                <button onclick="editSubjectMaster(${s.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold">✏️ திருத்து</button>
                <button onclick="deleteSubjectMaster(${s.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold">🗑️ நீக்கு</button>
            </td>
        </tr>
    `).join('');
}

// ---------------------------------------------------------
// PAGE 3: STRENGTH DETAILS
// ---------------------------------------------------------
function setupStrengthView() {
    const classes = getData(schoolDataKey('classes_master'), []);
    const dd = document.getElementById('strClassDropdown');
    if (classes.length === 0) {
        dd.innerHTML = `<option value="">-- முதலில் '2️⃣ வகுப்புகள் & பாடங்கள்' பகுதியில் வகுப்புகளைச் சேர்க்கவும் --</option>`;
    } else {
        dd.innerHTML = classes.map(c => `<option value="${c.className}|${c.medium}">${c.className} (${c.medium})</option>`).join('');
    }
    renderStrengthTable();
}

function autoCalcRollNumbers() {
    const gCount = parseInt(document.getElementById('strGCount').value) || 0;
    const bCount = parseInt(document.getElementById('strBCount').value) || 0;
    const baseStart = parseInt(document.getElementById('strBaseStart').value) || 0;

    if (baseStart <= 0) return;

    let nextRoll = baseStart;
    if (gCount > 0) {
        document.getElementById('strGStart').value = nextRoll;
        document.getElementById('strGEnd').value = nextRoll + gCount - 1;
        nextRoll = nextRoll + gCount;
    } else {
        document.getElementById('strGStart').value = 0;
        document.getElementById('strGEnd').value = 0;
    }

    if (bCount > 0) {
        document.getElementById('strBStart').value = nextRoll;
        document.getElementById('strBEnd').value = nextRoll + bCount - 1;
    } else {
        document.getElementById('strBStart').value = 0;
        document.getElementById('strBEnd').value = 0;
    }
}

function syncCountFromManualRoll() {
    const gStart = parseInt(document.getElementById('strGStart').value) || 0;
    const gEnd = parseInt(document.getElementById('strGEnd').value) || 0;
    const bStart = parseInt(document.getElementById('strBStart').value) || 0;
    const bEnd = parseInt(document.getElementById('strBEnd').value) || 0;

    document.getElementById('strGCount').value = (gEnd >= gStart && gStart > 0) ? (gEnd - gStart + 1) : 0;
    document.getElementById('strBCount').value = (bEnd >= bStart && bStart > 0) ? (bEnd - bStart + 1) : 0;
}

function saveStrength() {
    const editId = document.getElementById('strEditId').value;
    const clsVal = document.getElementById('strClassDropdown').value;
    if (!clsVal) {
        alert("முதலில் '2️⃣ வகுப்புகள் & பாடங்கள்' பகுதியில் வகுப்புகளைச் சேர்த்துவிட்டுத் தேர்ந்தெடுக்கவும்.");
        return;
    }
    const [className, medium] = clsVal.split('|');
    const gStart = parseInt(document.getElementById('strGStart').value) || 0;
    const gEnd = parseInt(document.getElementById('strGEnd').value) || 0;
    const bStart = parseInt(document.getElementById('strBStart').value) || 0;
    const bEnd = parseInt(document.getElementById('strBEnd').value) || 0;

    const gCount = (gEnd >= gStart && gStart > 0) ? (gEnd - gStart + 1) : 0;
    const bCount = (bEnd >= bStart && bStart > 0) ? (bEnd - bStart + 1) : 0;

    if (gCount === 0 && bCount === 0) {
        alert("மாணவியர் அல்லது மாணவர்கள் எண்ணிக்கை மற்றும் தேர்வு எண்களை உள்ளிடவும்.");
        return;
    }

    const list = getData(schoolDataKey('strength'), []);
    if (editId) {
        const idx = list.findIndex(x => String(x.id) === String(editId));
        if (idx > -1) list[idx] = { ...list[idx], className, medium, gStart, gEnd, gCount, bStart, bEnd, bCount };
        logActivity(currentSchool.id, currentSchool.name, `மாணவர் எண்ணிக்கை திருத்தப்பட்டது: ${className} (${medium})`);
    } else {
        list.unshift({ id: Date.now(), className, medium, gStart, gEnd, gCount, bStart, bEnd, bCount });
        logActivity(currentSchool.id, currentSchool.name, `மாணவியர்/மாணவர் எண்ணிக்கை சேர்க்கப்பட்டது: ${className} (${medium})`);
    }
    setData(schoolDataKey('strength'), list);
    cancelStrengthEdit();
    renderStrengthTable();
}

function editStrength(id) {
    const list = getData(schoolDataKey('strength'), []);
    const r = list.find(x => x.id === id);
    if (!r) return;
    document.getElementById('strEditId').value = r.id;
    document.getElementById('strClassDropdown').value = `${r.className}|${r.medium}`;
    document.getElementById('strGCount').value = r.gCount;
    document.getElementById('strBCount').value = r.bCount;
    document.getElementById('strBaseStart').value = r.gStart || r.bStart || '';
    document.getElementById('strGStart').value = r.gStart;
    document.getElementById('strGEnd').value = r.gEnd;
    document.getElementById('strBStart').value = r.bStart;
    document.getElementById('strBEnd').value = r.bEnd;
    document.getElementById('strSaveBtn').textContent = "💾 புதுப்பி (Update)";
    document.getElementById('strCancelBtn').classList.remove('hidden');
}

function cancelStrengthEdit() {
    document.getElementById('strEditId').value = '';
    document.getElementById('strGCount').value = 0;
    document.getElementById('strBCount').value = 0;
    document.getElementById('strBaseStart').value = '';
    document.getElementById('strGStart').value = '';
    document.getElementById('strGEnd').value = '';
    document.getElementById('strBStart').value = '';
    document.getElementById('strBEnd').value = '';
    document.getElementById('strSaveBtn').textContent = "➕ சேமி";
    document.getElementById('strCancelBtn').classList.add('hidden');
}

function renderStrengthTable() {
    const list = getData(schoolDataKey('strength'), []);
    document.getElementById('strengthTableBody').innerHTML = list.map(r => `
        <tr class="border-b">
            <td class="p-2 border font-bold">${r.className}</td>
            <td class="p-2 border">${r.medium}</td>
            <td class="p-2 border bg-pink-50/40">${r.gCount > 0 ? `${r.gStart} - ${r.gEnd}` : '-'}</td>
            <td class="p-2 border font-semibold text-pink-700 bg-pink-50/40">${r.gCount}</td>
            <td class="p-2 border bg-blue-50/40">${r.bCount > 0 ? `${r.bStart} - ${r.bEnd}` : '-'}</td>
            <td class="p-2 border font-semibold text-blue-700 bg-blue-50/40">${r.bCount}</td>
            <td class="p-2 border font-bold">${r.gCount + r.bCount}</td>
            <td class="p-2 border space-x-1">
                <button onclick="editStrength(${r.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold text-xs">✏️ திருத்து</button>
                <button onclick="deleteStrength(${r.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold text-xs">🗑️ நீக்கு</button>
            </td>
        </tr>
    `).join('');
}

function deleteStrength(id) {
    if (!confirm("இந்த வகுப்பு எண்ணிக்கை விவரத்தை நீக்க வேண்டுமா?")) return;
    const list = getData(schoolDataKey('strength'), []).filter(x => x.id !== id);
    setData(schoolDataKey('strength'), list);
    renderStrengthTable();
}

// ---------------------------------------------------------
// PAGE 4: ROOMS MASTER
// ---------------------------------------------------------
let draggedRoomIdx = null;

function renderRoomColRowInputs(existingColRows = null) {
    const cols = Math.max(1, Math.min(8, parseInt(document.getElementById('rmCols').value) || 2));
    const container = document.getElementById('roomColRowsContainer');
    let html = '';
    for (let i = 0; i < cols; i++) {
        const val = (existingColRows && existingColRows[i] !== undefined) ? existingColRows[i] : 6;
        html += `
            <div class="flex items-center gap-1 bg-slate-50 border rounded px-1.5 py-0.5">
                <span class="text-[10px] font-bold text-slate-600">C${i + 1}:</span>
                <input type="number" min="1" max="30" value="${val}" oninput="recalcRoomMaxCapFromCols()" class="rm-col-row-inp w-11 border rounded py-0.5 text-center font-bold text-xs bg-white">
            </div>
        `;
    }
    container.innerHTML = html;
    recalcRoomMaxCapFromCols();
}

function recalcRoomMaxCapFromCols() {
    const perBench = parseInt(document.getElementById('rmPerBench').value) || 2;
    const rowInputs = Array.from(document.querySelectorAll('.rm-col-row-inp'));
    const totalBenches = rowInputs.reduce((sum, inp) => sum + (parseInt(inp.value) || 0), 0);
    document.getElementById('rmMaxCap').value = totalBenches * perBench;
}

function saveRoom() {
    const editId = document.getElementById('rmEditId').value;
    const roomNo = document.getElementById('rmNo').value.trim();
    const cols = parseInt(document.getElementById('rmCols').value) || 2;
    const perBench = parseInt(document.getElementById('rmPerBench').value) || 2;
    const colRows = Array.from(document.querySelectorAll('.rm-col-row-inp')).map(inp => parseInt(inp.value) || 1);
    const capacity = parseInt(document.getElementById('rmMaxCap').value) || (colRows.reduce((a, b) => a + b, 0) * perBench);

    if (!roomNo) { alert("அறை எண்ணை உள்ளிடவும்."); return; }

    const rooms = getData(schoolDataKey('rooms'), []);
    if (editId) {
        const idx = rooms.findIndex(r => String(r.id) === String(editId));
        if (idx > -1) rooms[idx] = { ...rooms[idx], roomNo, cols, colRows, perBench, capacity };
        logActivity(currentSchool.id, currentSchool.name, `அறை விவரம் திருத்தப்பட்டது: Room ${roomNo}`);
    } else {
        if (rooms.some(r => r.roomNo.toLowerCase() === roomNo.toLowerCase())) {
            alert(`Room ${roomNo} ஏற்கனவே உள்ளது!`);
            return;
        }
        rooms.push({ id: Date.now(), roomNo, cols, colRows, perBench, capacity });
        logActivity(currentSchool.id, currentSchool.name, `அறை சேர்க்கப்பட்டது: Room ${roomNo} (Max Cap: ${capacity})`);
    }
    setData(schoolDataKey('rooms'), rooms);
    cancelRoomEdit();
    renderRoomsTable();
}

function editRoom(id) {
    const rooms = getData(schoolDataKey('rooms'), []);
    const r = rooms.find(x => x.id === id);
    if (!r) return;
    document.getElementById('rmEditId').value = r.id;
    document.getElementById('rmNo').value = r.roomNo;
    document.getElementById('rmCols').value = r.cols;
    document.getElementById('rmPerBench').value = r.perBench || 2;
    const cRows = r.colRows || Array(r.cols).fill(r.rows || 6);
    renderRoomColRowInputs(cRows);
    document.getElementById('rmMaxCap').value = r.capacity;
    document.getElementById('rmSaveBtn').textContent = "💾 புதுப்பி";
    document.getElementById('rmCancelBtn').classList.remove('hidden');
}

function cancelRoomEdit() {
    document.getElementById('rmEditId').value = '';
    document.getElementById('rmNo').value = '';
    document.getElementById('rmCols').value = 2;
    document.getElementById('rmPerBench').value = 2;
    renderRoomColRowInputs([6, 6]);
    document.getElementById('rmSaveBtn').textContent = "➕ சேமி";
    document.getElementById('rmCancelBtn').classList.add('hidden');
}

function moveRoomOrder(idx, direction) {
    const rooms = getData(schoolDataKey('rooms'), []);
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= rooms.length) return;
    const temp = rooms[idx];
    rooms[idx] = rooms[targetIdx];
    rooms[targetIdx] = temp;
    setData(schoolDataKey('rooms'), rooms);
    renderRoomsTable();
}

function sortRoomsNaturally() {
    const rooms = getData(schoolDataKey('rooms'), []);
    rooms.sort((a, b) => String(a.roomNo).localeCompare(String(b.roomNo), undefined, { numeric: true, sensitivity: 'base' }));
    setData(schoolDataKey('rooms'), rooms);
    renderRoomsTable();
}

function onRoomRowDragStart(e, idx) {
    draggedRoomIdx = idx;
    e.dataTransfer.effectAllowed = 'move';
}

function onRoomRowDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
}

function onRoomRowDrop(e, targetIdx) {
    e.preventDefault();
    if (draggedRoomIdx === null || draggedRoomIdx === targetIdx) return;
    const rooms = getData(schoolDataKey('rooms'), []);
    const [movedItem] = rooms.splice(draggedRoomIdx, 1);
    rooms.splice(targetIdx, 0, movedItem);
    draggedRoomIdx = null;
    setData(schoolDataKey('rooms'), rooms);
    renderRoomsTable();
}

function renderRoomsTable() {
    const rooms = getData(schoolDataKey('rooms'), []);
    document.getElementById('roomsTableBody').innerHTML = rooms.map((r, idx) => {
        const cRows = r.colRows || Array(r.cols).fill(r.rows || 6);
        const cRowsText = cRows.map((cnt, cIdx) => `Col ${cIdx + 1}: <b>${cnt}</b>`).join(' | ');
        return `
            <tr draggable="true"
                ondragstart="onRoomRowDragStart(event, ${idx})"
                ondragover="onRoomRowDragOver(event)"
                ondrop="onRoomRowDrop(event, ${idx})"
                class="border-b hover:bg-blue-50/50 cursor-move transition">
                <td class="p-2 border whitespace-nowrap">
                    <span class="text-slate-400 font-bold mr-1" title="இழுத்து வரிசை மாற்றலாம்">☰</span>
                    <button onclick="moveRoomOrder(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} class="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 disabled:opacity-30 text-xs font-bold" title="மேலே நகர்த்து">⬆️</button>
                    <button onclick="moveRoomOrder(${idx}, 1)" ${idx === rooms.length - 1 ? 'disabled' : ''} class="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-slate-300 disabled:opacity-30 text-xs font-bold" title="கீழே நகர்த்து">⬇️</button>
                    <span class="font-black text-blue-950 ml-1">${r.roomNo}</span>
                </td>
                <td class="p-2 border">${r.cols}</td>
                <td class="p-2 border text-xs">${cRowsText}</td>
                <td class="p-2 border">${r.perBench || 2}</td>
                <td class="p-2 border font-bold text-emerald-700 bg-emerald-50">${r.capacity}</td>
                <td class="p-2 border space-x-1">
                    <button onclick="editRoom(${r.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold text-xs">✏️ திருத்து</button>
                    <button onclick="deleteRoom(${r.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold text-xs">🗑️ நீக்கு</button>
                </td>
            </tr>
        `;
    }).join('');
}

function deleteRoom(id) {
    if (!confirm("இந்த அறையை நீக்க வேண்டுமா?")) return;
    const rooms = getData(schoolDataKey('rooms'), []).filter(x => x.id !== id);
    setData(schoolDataKey('rooms'), rooms);
    renderRoomsTable();
}

// ---------------------------------------------------------
// PAGE 5: EXAM TIMETABLE
// ---------------------------------------------------------
function setupTimetableView() {
    const subjects = getData(schoolDataKey('subjects_master'), []);
    const subDd = document.getElementById('ttSubjectDropdown');
    if (subjects.length === 0) {
        subDd.innerHTML = `<option value="">-- முதலில் '2️⃣ வகுப்புகள் & பாடங்கள்' பகுதியில் பாடங்களைச் சேர்க்கவும் --</option>`;
    } else {
        subDd.innerHTML = subjects.map(s => `<option value="${s.shortCode}|${s.fullName}">${s.shortCode} - ${s.fullName}</option>`).join('');
    }

    const classesMaster = getData(schoolDataKey('classes_master'), []);
    const uniqueClasses = [...new Set(classesMaster.map(c => c.className))];
    const container = document.getElementById('ttClassCheckboxes');

    if (!uniqueClasses.length) {
        container.innerHTML = `<span class="text-red-600 text-xs font-bold col-span-full">முதலில் '2️⃣ வகுப்புகள் & பாடங்கள்' பகுதியில் வகுப்புகளைச் சேர்க்கவும்.</span>`;
    } else {
        const gradeGroups = new Map();
        uniqueClasses.forEach(cls => {
            const m = String(cls).trim().match(/^(\d+)/);
            const gKey = m ? m[1] : String(cls).split('-')[0].trim();
            if (!gradeGroups.has(gKey)) gradeGroups.set(gKey, []);
            gradeGroups.get(gKey).push(cls);
        });

        const sortedGrades = Array.from(gradeGroups.keys()).sort((a, b) => {
            const na = parseInt(a), nb = parseInt(b);
            if (!isNaN(na) && !isNaN(nb)) return nb - na;
            return String(a).localeCompare(String(b));
        });

        container.innerHTML = sortedGrades.map(gKey => {
            const sections = gradeGroups.get(gKey);
            const isNum = /^\d+$/.test(gKey);
            const groupTitle = isNum ? `${gKey}-ஆம் வகுப்பு` : `${gKey} குழு`;
            const secHtml = sections.map(sec => `
                <label class="cursor-pointer inline-flex items-center gap-1 bg-slate-50 hover:bg-blue-50 border border-slate-300 px-2.5 py-1 rounded text-xs font-bold text-slate-800 select-none">
                    <input type="checkbox" class="tt-cls-cb accent-blue-700" data-grade="${gKey}" value="${sec}" onchange="syncGradeMasterCheckbox('${gKey}')">
                    <span>${sec}</span>
                </label>
            `).join('');

            return `
                <div class="bg-white border-2 border-slate-200 rounded-lg p-2.5 shadow-2xs space-y-2">
                    <div class="flex items-center justify-between border-b border-slate-100 pb-1.5">
                        <span class="text-xs font-extrabold text-blue-950">🎓 ${groupTitle} <span class="text-[10px] font-semibold text-slate-500">(${sections.length} பிரிவுகள்)</span></span>
                        <label title="இந்த வகுப்பின் அனைத்துப் பிரிவுகளையும் தேர்வு செய் / நீக்கு" class="cursor-pointer inline-flex items-center justify-center bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 p-1 rounded select-none">
                            <input type="checkbox" id="ttGradeMaster_${gKey}" class="tt-grade-master-cb w-4 h-4 accent-emerald-700 cursor-pointer" onchange="toggleGradeGroupCheckboxes('${gKey}', this.checked)">
                        </label>
                    </div>
                    <div class="flex flex-wrap gap-1.5">${secHtml}</div>
                </div>
            `;
        }).join('');
    }
    renderTimetableTable();
}

function toggleGradeGroupCheckboxes(gKey, isChecked) {
    document.querySelectorAll(`.tt-cls-cb[data-grade="${gKey}"]`).forEach(cb => cb.checked = isChecked);
}

function syncGradeMasterCheckbox(gKey) {
    const allSecs = Array.from(document.querySelectorAll(`.tt-cls-cb[data-grade="${gKey}"]`));
    const masterCb = document.getElementById(`ttGradeMaster_${gKey}`);
    if (masterCb && allSecs.length > 0) masterCb.checked = allSecs.every(cb => cb.checked);
}

function syncAllGradeMasterCheckboxes() {
    const grades = new Set(Array.from(document.querySelectorAll('.tt-cls-cb')).map(cb => cb.getAttribute('data-grade')));
    grades.forEach(g => syncGradeMasterCheckbox(g));
}

function toggleAllTimetableGrades(flag) {
    document.querySelectorAll('.tt-cls-cb').forEach(cb => cb.checked = flag);
    document.querySelectorAll('.tt-grade-master-cb').forEach(cb => cb.checked = flag);
}

function saveTimetable() {
    const editId = document.getElementById('ttEditId').value;
    const title = document.getElementById('ttTitle').value.trim();
    const date = document.getElementById('ttDate').value;
    const session = document.getElementById('ttSession').value;
    const subVal = document.getElementById('ttSubjectDropdown').value;
    const selected = Array.from(document.querySelectorAll('.tt-cls-cb:checked')).map(cb => cb.value);

    if (!date || !subVal || selected.length === 0) {
        alert("தேதி, பாடம் மற்றும் வகுப்புகளைத் தேர்ந்தெடுக்கவும்.");
        return;
    }
    const [subjectCode, subjectFull] = subVal.split('|');
    const tt = getData(schoolDataKey('timetable'), []);

    if (editId) {
        const idx = tt.findIndex(x => String(x.id) === String(editId));
        if (idx > -1) {
            tt[idx] = { ...tt[idx], title, date, session, className: selected[0], subjectCode, subjectFull };
        }
    } else {
        const newEntries = selected.map((cls, idx) => ({
            id: Date.now() + idx, title, date, session, className: cls, subjectCode, subjectFull
        }));
        tt.unshift(...newEntries);
        logActivity(currentSchool.id, currentSchool.name, `தேர்வு அட்டவணை சேர்க்கப்பட்டது: ${date} ${session} (${subjectCode})`);
    }
    setData(schoolDataKey('timetable'), tt);
    cancelTimetableEdit();
    renderTimetableTable();
}

function editTimetable(id) {
    const tt = getData(schoolDataKey('timetable'), []);
    const t = tt.find(x => x.id === id);
    if (!t) return;
    document.getElementById('ttEditId').value = t.id;
    document.getElementById('ttTitle').value = t.title;
    document.getElementById('ttDate').value = t.date;
    document.getElementById('ttSession').value = t.session;
    document.getElementById('ttSubjectDropdown').value = `${t.subjectCode}|${t.subjectFull}`;
    document.querySelectorAll('.tt-cls-cb').forEach(cb => cb.checked = (cb.value === t.className));
    syncAllGradeMasterCheckboxes();
    document.getElementById('ttSaveBtn').textContent = "💾 புதுப்பி";
    document.getElementById('ttCancelBtn').classList.remove('hidden');
}

function cancelTimetableEdit() {
    document.getElementById('ttEditId').value = '';
    document.querySelectorAll('.tt-cls-cb, .tt-grade-master-cb').forEach(cb => cb.checked = false);
    document.getElementById('ttSaveBtn').textContent = "➕ அட்டவணையில் சேர்";
    document.getElementById('ttCancelBtn').classList.add('hidden');
}

function renderTimetableTable() {
    const tt = getData(schoolDataKey('timetable'), []);
    document.getElementById('timetableBody').innerHTML = tt.map(t => `
        <tr class="border-b">
            <td class="p-2 border">${t.title}</td>
            <td class="p-2 border font-semibold">${t.date}</td>
            <td class="p-2 border">${t.session}</td>
            <td class="p-2 border font-bold">${t.className}</td>
            <td class="p-2 border text-blue-800 font-semibold">${t.subjectCode} (${t.subjectFull})</td>
            <td class="p-2 border space-x-1">
                <button onclick="editTimetable(${t.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold text-xs">✏️ திருத்து</button>
                <button onclick="deleteTimetable(${t.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold text-xs">🗑️ நீக்கு</button>
            </td>
        </tr>
    `).join('');
}

function deleteTimetable(id) {
    if (!confirm("இந்த அட்டவணைப் பதிவை நீக்க வேண்டுமா?")) return;
    const tt = getData(schoolDataKey('timetable'), []).filter(x => x.id !== id);
    setData(schoolDataKey('timetable'), tt);
    renderTimetableTable();
    
}


// ---------------------------------------------------------
// COMMON ORDERING & ACTION BUTTONS FOR ALL MASTER LISTS
// ---------------------------------------------------------
function moveMasterRow(suffix, idx, direction, rerenderFn) {
    const list = getData(schoolDataKey(suffix), []);
    const targetIdx = idx + direction;
    if (!Array.isArray(list) || idx < 0 || idx >= list.length) return;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;

    setData(schoolDataKey(suffix), list);
    if (typeof rerenderFn === 'function') rerenderFn();
}

function renderMasterRowActions(suffix, id, idx, totalCount, editFnName, deleteFnName, rerenderFnName) {
    return `
        <div class="inline-flex items-center justify-center gap-1 whitespace-nowrap">
            <button type="button" onclick="${editFnName}(${id})" title="திருத்து" class="bg-amber-100 hover:bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded font-bold text-xs">✏️</button>
            <button type="button" onclick="${deleteFnName}(${id})" title="நீக்கு" class="bg-red-100 hover:bg-red-200 text-red-700 px-1.5 py-0.5 rounded font-bold text-xs">🗑️</button>
            <button type="button" onclick="moveMasterRow('${suffix}', ${idx}, -1, ${rerenderFnName})" ${idx === 0 ? 'disabled' : ''} title="மேலே நகர்த்து" class="bg-slate-100 hover:bg-blue-100 disabled:opacity-30 text-slate-800 px-1.5 py-0.5 rounded font-bold text-xs">⬆️</button>
            <button type="button" onclick="moveMasterRow('${suffix}', ${idx}, 1, ${rerenderFnName})" ${idx === totalCount - 1 ? 'disabled' : ''} title="கீழே நகர்த்து" class="bg-slate-100 hover:bg-blue-100 disabled:opacity-30 text-slate-800 px-1.5 py-0.5 rounded font-bold text-xs">⬇️</button>
        </div>
    `;
}
