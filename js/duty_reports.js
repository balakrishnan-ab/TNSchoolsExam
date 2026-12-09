// ---------------------------------------------------------
// PAGE 8: INVIGILATOR DUTY ABSTRACT, MATRIX & WHATSAPP SHARE
// ---------------------------------------------------------
function getExamSessionColumnsForDuty() {
    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);
    const rooms = getData(schoolDataKey('rooms'), []);

    const totalCap = rooms.reduce((acc, r) => acc + (parseInt(r.capacity) || 30), 0);
    const avgRoomCap = rooms.length > 0 ? Math.max(1, Math.round(totalCap / rooms.length)) : 30;

    const sessMap = new Map();
    tt.forEach(t => {
        const key = `${t.date}|${t.session}`;
        if (!sessMap.has(key)) {
            sessMap.set(key, {
                key,
                date: t.date,
                session: t.session,
                title: t.title || '',
                classes: new Set(),
                students: 0
            });
        }
        const entry = sessMap.get(key);
        const clsName = t.className || t.classLabel;
        if (!entry.classes.has(clsName)) {
            entry.classes.add(clsName);
            const matchingStr = strengths.filter(s => s.className === clsName);
            const stuCnt = matchingStr.reduce((sum, s) => sum + (parseInt(s.gCount) || 0) + (parseInt(s.bCount) || 0), 0);
            entry.students += stuCnt;
        }
    });

    const cols = Array.from(sessMap.values()).sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.session === b.session) return 0;
        return a.session === 'FN' ? -1 : 1;
    });

    cols.forEach(c => {
        c.estRooms = c.students > 0 ? Math.ceil(c.students / avgRoomCap) : 0;
        c.defaultNeeded = c.estRooms;
    });
    return cols;
}

function getDutyMatrixStore() {
    return getData(schoolDataKey('duty_matrix'), { neededOverride: {}, assignments: {} });
}

function saveDutyMatrixStore(store) {
    setData(schoolDataKey('duty_matrix'), store);
}

function renderDutyAbstractMatrix() {
    const titleEl = document.getElementById('dutyAbstractSchoolTitle');
    if (titleEl && currentSchool) titleEl.textContent = currentSchool.name;

    const cols = getExamSessionColumnsForDuty();
    const teachers = getData(schoolDataKey('teachers'), []);
    const store = getDutyMatrixStore();
    if (!store.neededOverride) store.neededOverride = {};
    if (!store.assignments) store.assignments = {};

    let totalDutiesNeeded = 0;
    cols.forEach(c => {
        const ov = store.neededOverride[c.key];
        c.neededTeachers = (ov !== undefined && ov !== null && ov !== '') ? Math.max(0, parseInt(ov) || 0) : c.defaultNeeded;
        totalDutiesNeeded += c.neededTeachers;
    });

    document.getElementById('absTotalSessions').textContent = cols.length;
    document.getElementById('absTotalDutiesNeeded').textContent = totalDutiesNeeded;
    document.getElementById('absTotalTeachers').textContent = teachers.length;
    const avgD = teachers.length > 0 ? (totalDutiesNeeded / teachers.length).toFixed(1) : '0';
    document.getElementById('absAvgDuties').textContent = avgD;

    const thead = document.getElementById('dutyMatrixHead');
    const tbody = document.getElementById('dutyMatrixBody');
    if (!thead || !tbody) return;

    if (cols.length === 0) {
        thead.innerHTML = '';
        tbody.innerHTML = `<tr><td class="p-4 text-slate-500">முதலில் <b>'5️⃣ தேர்வு அட்டவணை (TimeTable)'</b> பகுதியில் தேர்வு விவரங்களை உள்ளிடவும்.</td></tr>`;
        return;
    }

    const dateGroups = [];
    cols.forEach(c => {
        const last = dateGroups[dateGroups.length - 1];
        if (last && last.date === c.date) {
            last.span += 1;
        } else {
            dateGroups.push({ date: c.date, span: 1 });
        }
    });

    const dateHeaderCells = dateGroups.map(dg => `<th colspan="${dg.span}" class="font-black bg-slate-200">${formatDisplayDate(dg.date)}</th>`).join('');
    const sessHeaderCells = cols.map(c => `<th class="font-bold">${c.session === 'FN' ? 'கா (FN)' : 'மா (AN)'}</th>`).join('');
    const stuRowCells = cols.map(c => `<td class="font-bold text-slate-700">${c.students}</td>`).join('');
    const roomRowCells = cols.map(c => `<td class="font-bold text-blue-900">${c.estRooms} அறை</td>`).join('');
    const neededRowCells = cols.map(c => `
        <td class="bg-amber-50 font-black">
            <input type="number" min="0" max="99" value="${c.neededTeachers}"
                   onchange="updateSessionNeededCount('${c.key}', this.value)"
                   class="w-11 text-center font-black border border-amber-400 rounded bg-white py-0.5 text-xs no-print">
            <span class="hidden print:inline font-black text-sm">${c.neededTeachers}</span>
        </td>
    `).join('');

    thead.innerHTML = `
        <tr>
            <th rowspan="2" style="min-width:34px;">வ.எண்</th>
            <th rowspan="2" style="min-width:95px;">ஆசிரியர்<br>(Code / Name)</th>
            ${dateHeaderCells}
            <th rowspan="2" class="bg-blue-100">மொத்தம்<br>(TOT)</th>
            <th rowspan="2" class="bg-emerald-50">காலை<br>(FN)</th>
            <th rowspan="2" class="bg-amber-50">மாலை<br>(AN)</th>
        </tr>
        <tr>
            ${sessHeaderCells}
        </tr>
        <tr class="bg-slate-50">
            <td colspan="2" class="font-bold text-right pr-2">மொத்த மாணவர்கள்:</td>
            ${stuRowCells}
            <td colspan="3" class="bg-slate-100"></td>
        </tr>
        <tr class="bg-slate-50">
            <td colspan="2" class="font-bold text-right pr-2">தேவைப்படும் அறைகள்:</td>
            ${roomRowCells}
            <td colspan="3" class="bg-slate-100"></td>
        </tr>
        <tr class="bg-amber-50">
            <td colspan="2" class="font-black text-right pr-2">தேவைப்படும் ஆசிரியர்கள்:</td>
            ${neededRowCells}
            <td class="font-black bg-blue-100 text-sm">${totalDutiesNeeded}</td>
            <td colspan="2" class="bg-slate-100 text-[10px]">(மாற்றலாம்)</td>
        </tr>
    `;

    if (teachers.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${cols.length + 5}" class="p-4 text-slate-500">முதலில் <b>'1️⃣ ஆசிரியர்கள் (Teachers)'</b> பகுதியில் ஆசிரியர்களைச் சேர்க்கவும்.</td></tr>`;
        return;
    }

    const colAssignedCounts = {};
    cols.forEach(c => colAssignedCounts[c.key] = 0);

    const teacherRowsHtml = teachers.map((t, idx) => {
        const tKey = String(t.id);
        const tAssign = store.assignments[tKey] || {};
        let tot = 0, fnCnt = 0, anCnt = 0;

        const cellsHtml = cols.map(c => {
            const isAssigned = !!tAssign[c.key];
            if (isAssigned) {
                tot++;
                if (c.session === 'FN') fnCnt++;
                else anCnt++;
                colAssignedCounts[c.key]++;
            }
            return `
                <td onclick="toggleTeacherDutyCell('${tKey}', '${c.key}')"
                    title="${t.shortCode} (${t.fullName}) - ${formatDisplayDate(c.date)} ${c.session} (கிளிக் செய்து மாற்றவும்)"
                    class="cursor-pointer select-none font-black text-sm transition ${isAssigned ? 'bg-emerald-100 text-emerald-950' : 'hover:bg-slate-100 text-slate-300'}">
                    ${isAssigned ? 'X' : ''}
                </td>
            `;
        }).join('');

        return `
            <tr>
                <td class="font-bold">${idx + 1}</td>
                <td class="font-extrabold text-left px-1.5 whitespace-nowrap" title="${t.fullName}">${t.shortCode} <span class="text-[10px] font-normal text-slate-600">(${t.fullName.split(' ')[0]})</span></td>
                ${cellsHtml}
                <td class="font-black bg-blue-50 text-sm">${tot}</td>
                <td class="font-bold">${fnCnt}</td>
                <td class="font-bold">${anCnt}</td>
            </tr>
        `;
    }).join('');

    const verifyCells = cols.map(c => {
        const got = colAssignedCounts[c.key] || 0;
        const need = c.neededTeachers;
        const ok = (got === need);
        return `<td class="font-black text-xs ${ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}">${got}/${need}</td>`;
    }).join('');

    const totalAssignedAll = Object.values(colAssignedCounts).reduce((a, b) => a + b, 0);

    tbody.innerHTML = teacherRowsHtml + `
        <tr class="bg-slate-100 font-black">
            <td colspan="2" class="text-right pr-2">ஒதுக்கப்பட்டவை / தேவை:</td>
            ${verifyCells}
            <td class="bg-blue-100 text-sm">${totalAssignedAll}/${totalDutiesNeeded}</td>
            <td colspan="2"></td>
        </tr>
    `;
}

function updateSessionNeededCount(sessKey, val) {
    const store = getDutyMatrixStore();
    if (!store.neededOverride) store.neededOverride = {};
    store.neededOverride[sessKey] = Math.max(0, parseInt(val) || 0);
    saveDutyMatrixStore(store);
    renderDutyAbstractMatrix();
}

function toggleTeacherDutyCell(teacherId, sessKey) {
    const store = getDutyMatrixStore();
    if (!store.assignments) store.assignments = {};
    if (!store.assignments[teacherId]) store.assignments[teacherId] = {};
    store.assignments[teacherId][sessKey] = !store.assignments[teacherId][sessKey];
    if (!store.assignments[teacherId][sessKey]) {
        delete store.assignments[teacherId][sessKey];
    }
    saveDutyMatrixStore(store);
    renderDutyAbstractMatrix();
}

function autoGenerateDutyMatrix() {
    const cols = getExamSessionColumnsForDuty();
    const teachers = getData(schoolDataKey('teachers'), []);
    if (cols.length === 0 || teachers.length === 0) {
        alert("முதலில் ஆசிரியர்கள் மற்றும் தேர்வு அட்டவணை விவரங்களை உள்ளிடவும்.");
        return;
    }

    const store = getDutyMatrixStore();
    if (!store.neededOverride) store.neededOverride = {};
    const newAssignments = {};
    const tStats = {};
    teachers.forEach(t => {
        const k = String(t.id);
        newAssignments[k] = {};
        tStats[k] = { tot: 0, fn: 0, an: 0, lastDate: '' };
    });

    cols.forEach((c, colIdx) => {
        const ov = store.neededOverride[c.key];
        const need = (ov !== undefined && ov !== null && ov !== '') ? Math.max(0, parseInt(ov) || 0) : c.defaultNeeded;
        if (need <= 0) return;

        const candidates = [...teachers].sort((a, b) => {
            const sa = tStats[String(a.id)];
            const sb = tStats[String(b.id)];
            if (sa.tot !== sb.tot) return sa.tot - sb.tot;
            const aSameDay = (sa.lastDate === c.date) ? 1 : 0;
            const bSameDay = (sb.lastDate === c.date) ? 1 : 0;
            if (aSameDay !== bSameDay) return aSameDay - bSameDay;
            const aSessCnt = (c.session === 'FN') ? sa.fn : sa.an;
            const bSessCnt = (c.session === 'FN') ? sb.fn : sb.an;
            if (aSessCnt !== bSessCnt) return aSessCnt - bSessCnt;
            return ((a.id + colIdx) % teachers.length) - ((b.id + colIdx) % teachers.length);
        });

        const picked = candidates.slice(0, Math.min(need, teachers.length));
        picked.forEach(t => {
            const k = String(t.id);
            newAssignments[k][c.key] = true;
            tStats[k].tot += 1;
            if (c.session === 'FN') tStats[k].fn += 1;
            else tStats[k].an += 1;
            tStats[k].lastDate = c.date;
        });
    });

    store.assignments = newAssignments;
    saveDutyMatrixStore(store);
    logActivity(currentSchool.id, currentSchool.name, "கண்காணிப்பாளர் பணி சுழற்சி அட்டவணை தானாக உருவாக்கப்பட்டது");
    renderDutyAbstractMatrix();
    alert("✅ அனைத்து ஆசிரியர்களுக்கும் சமவிகிதத்தில் கண்காணிப்புப் பணி ஒதுக்கீடு உருவாக்கப்பட்டது! தேவைப்படின் எந்தக் கட்டத்தையும் கிளிக் செய்து மாற்றிக்கொள்ளலாம்.");
}

function syncMatrixToRoomDuties() {
    const cols = getExamSessionColumnsForDuty();
    const teachers = getData(schoolDataKey('teachers'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    const store = getDutyMatrixStore();
    const assignments = store.assignments || {};

    if (cols.length === 0 || teachers.length === 0) {
        alert("ஆசிரியர்கள் அல்லது தேர்வு அட்டவணை விவரங்கள் இல்லை.");
        return;
    }

    const newDutiesList = [];
    let idCounter = Date.now();

    cols.forEach(c => {
        const assignedTeachers = teachers.filter(t => assignments[String(t.id)] && assignments[String(t.id)][c.key]);
        assignedTeachers.forEach((t, idx) => {
            const roomObj = rooms[idx];
            const roomNo = roomObj ? roomObj.roomNo : `Extra-${idx + 1}`;
            const role = roomObj ? "அறை கண்காணிப்பாளர் (Invigilator)" : "மாற்றுப் பணி (Reliever)";
            newDutiesList.push({
                id: idCounter++,
                date: c.date,
                session: c.session,
                roomNo: roomNo,
                shortCode: t.shortCode,
                teacherName: t.fullName,
                role: role
            });
        });
    });

    setData(schoolDataKey('duty'), newDutiesList);
    renderDutyTable();
    logActivity(currentSchool.id, currentSchool.name, `அப்ஸ்ட்ராக்ட் அட்டவணையிலிருந்து ${newDutiesList.length} அறை கண்காணிப்புப் பணிகள் இணைக்கப்பட்டன`);
    alert(`✅ ${newDutiesList.length} கண்காணிப்புப் பணிகள் அறை வாரியாக கீழே உள்ள பட்டியலில் இணைக்கப்பட்டுவிட்டன!`);
}

function printDutyAbstractOnly() {
    window.print();
}

function openWhatsAppWithText(msgText) {
    const encoded = encodeURIComponent(msgText);
    const waUrl = `https://wa.me/?text=${encoded}`;
    window.open(waUrl, '_blank');
}

function shareAllocationToWhatsApp() {
    if (!lastGeneratedSummary || lastGeneratedSummary.length === 0) {
        alert("முதலில் 'Generate Notice Board & Visual Seating Map' பொத்தானை அழுத்தி அறை ஒதுக்கீட்டை உருவாக்கவும்.");
        return;
    }
    const examVal = document.getElementById('allocExamSelect').value || '';
    const [selDate, selSess, selTitle] = examVal.split('|');
    const dispDate = formatDisplayDate(selDate);

    let lines = [];
    lines.push(`🏫 *${currentSchool.name}*`);
    lines.push(`📋 *${selTitle}*`);
    lines.push(`📅 தேதி: *${dispDate}* | வேளை: *${selSess}*`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);

    const roomGroups = new Map();
    let grandTot = 0;
    lastGeneratedSummary.forEach(rec => {
        if (!roomGroups.has(rec.room)) roomGroups.set(rec.room, []);
        roomGroups.get(rec.room).push(rec);
        grandTot += rec.count;
    });

    roomGroups.forEach((items, rNo) => {
        const rTot = items.reduce((s, x) => s + x.count, 0);
        lines.push(`🚪 *ROOM NO: ${rNo}* (மொத்தம்: *${rTot}*)`);
        items.forEach(it => {
            lines.push(`   • ${it.classLabel} [${it.subject}] (${it.gender}): *${it.start} - ${it.end}* (${it.count})`);
        });
    });

    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`👥 *மொத்த மாணவர்கள்: ${grandTot}*`);
    openWhatsAppWithText(lines.join('\n'));
}

function shareDutyAbstractToWhatsApp() {
    const cols = getExamSessionColumnsForDuty();
    const teachers = getData(schoolDataKey('teachers'), []);
    const store = getDutyMatrixStore();
    const assignments = store.assignments || {};

    if (cols.length === 0 || teachers.length === 0) {
        alert("பகிர்வதற்கு தேர்வு அட்டவணை மற்றும் ஆசிரியர் விவரங்கள் தேவை.");
        return;
    }

    let lines = [];
    lines.push(`🏫 *${currentSchool.name}*`);
    lines.push(`🧑‍🏫 *தேர்வு அறை கண்காணிப்பாளர் பணி அப்ஸ்ட்ராக்ட்*`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`📅 *நாள் & வேளை வாரியான விவரம்:*`);

    cols.forEach(c => {
        const ov = store.neededOverride && store.neededOverride[c.key];
        const need = (ov !== undefined && ov !== null && ov !== '') ? parseInt(ov) : c.defaultNeeded;
        const assignedCodes = teachers
            .filter(t => assignments[String(t.id)] && assignments[String(t.id)][c.key])
            .map(t => t.shortCode);
        lines.push(`• *${formatDisplayDate(c.date)} (${c.session})*: ${c.estRooms} அறை | தேவை: ${need} | ஆசிரியர்கள்: *${assignedCodes.join(', ') || '-'}*`);
    });

    lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`👤 *ஆசிரியர் வாரியான மொத்த பணி (TOT / FN / AN):*`);
    teachers.forEach((t, i) => {
        const tAssign = assignments[String(t.id)] || {};
        let tot = 0, fn = 0, an = 0;
        const myDates = [];
        cols.forEach(c => {
            if (tAssign[c.key]) {
                tot++;
                if (c.session === 'FN') fn++; else an++;
                myDates.push(`${formatDisplayDate(c.date).slice(0, 5)}(${c.session})`);
            }
        });
        lines.push(`${i + 1}. *${t.shortCode}* (${t.fullName}): *${tot}* (FN:${fn}, AN:${an}) → ${myDates.join(', ') || '-'}`);
    });

    openWhatsAppWithText(lines.join('\n'));
}

function setupDutyView() {
    const tt = getData(schoolDataKey('timetable'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    const teachers = getData(schoolDataKey('teachers'), []);
    const uniqueSessions = [...new Set(tt.map(t => `${t.date}|${t.session}`))];

    document.getElementById('dutyExamSelect').innerHTML = uniqueSessions.length
        ? uniqueSessions.map(u => {
            const [d, s] = u.split('|');
            return `<option value="${u}">${d} (${s})</option>`;
        }).join('')
        : `<option value="">-- தேர்வு அட்டவணை இல்லை --</option>`;

    document.getElementById('dutyRoomSelect').innerHTML = rooms.length
        ? rooms.map(r => `<option value="${r.roomNo}">Room ${r.roomNo}</option>`).join('')
        : `<option value="">-- அறைகள் இல்லை --</option>`;

    document.getElementById('dutyTeacherDropdown').innerHTML = teachers.length
        ? teachers.map(t => `<option value="${t.shortCode}|${t.fullName}">${t.shortCode} - ${t.fullName}</option>`).join('')
        : `<option value="">-- முதலில் '1️⃣ ஆசிரியர்கள்' பகுதியில் சேர்க்கவும் --</option>`;

    renderDutyAbstractMatrix();
    renderDutyTable();
}

function saveDuty() {
    const editId = document.getElementById('dutyEditId').value;
    const examVal = document.getElementById('dutyExamSelect').value;
    const roomNo = document.getElementById('dutyRoomSelect').value;
    const tchVal = document.getElementById('dutyTeacherDropdown').value;
    const role = document.getElementById('dutyRoleSelect').value;

    if (!examVal || !roomNo || !tchVal) {
        alert("தேர்வு, அறை மற்றும் ஆசிரியர் ஆகியவற்றைத் தேர்ந்தெடுக்கவும்.");
        return;
    }
    const [date, session] = examVal.split('|');
    const [shortCode, teacherName] = tchVal.split('|');
    const duties = getData(schoolDataKey('duty'), []);

    if (editId) {
        const idx = duties.findIndex(x => String(x.id) === String(editId));
        if (idx > -1) duties[idx] = { ...duties[idx], date, session, roomNo, shortCode, teacherName, role };
    } else {
        duties.unshift({ id: Date.now(), date, session, roomNo, shortCode, teacherName, role });
        logActivity(currentSchool.id, currentSchool.name, `கண்காணிப்பாளர் பணி ஒதுக்கீடு: Room ${roomNo} - ${shortCode}`);
    }
    setData(schoolDataKey('duty'), duties);
    cancelDutyEdit();
    renderDutyTable();
}

function editDuty(id) {
    const duties = getData(schoolDataKey('duty'), []);
    const d = duties.find(x => x.id === id);
    if (!d) return;
    document.getElementById('dutyEditId').value = d.id;
    document.getElementById('dutyExamSelect').value = `${d.date}|${d.session}`;
    document.getElementById('dutyRoomSelect').value = d.roomNo;
    document.getElementById('dutyTeacherDropdown').value = `${d.shortCode}|${d.teacherName}`;
    document.getElementById('dutyRoleSelect').value = d.role;
    document.getElementById('dutySaveBtn').textContent = "💾 புதுப்பி";
    document.getElementById('dutyCancelBtn').classList.remove('hidden');
}

function cancelDutyEdit() {
    document.getElementById('dutyEditId').value = '';
    document.getElementById('dutySaveBtn').textContent = "சேர்";
    document.getElementById('dutyCancelBtn').classList.add('hidden');
}

function renderDutyTable() {
    const duties = getData(schoolDataKey('duty'), []);
    document.getElementById('dutyTableBody').innerHTML = duties.map(d => `
        <tr class="border-b">
            <td class="p-2 border">${d.date} (${d.session})</td>
            <td class="p-2 border font-bold">${d.roomNo}</td>
            <td class="p-2 border font-bold text-blue-800">${d.shortCode || '-'}</td>
            <td class="p-2 border font-semibold">${d.teacherName}</td>
            <td class="p-2 border">${d.role}</td>
            <td class="p-2 border space-x-1">
                <button onclick="editDuty(${d.id})" class="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold text-xs">✏️ திருத்து</button>
                <button onclick="deleteDuty(${d.id})" class="bg-red-100 text-red-700 px-2 py-0.5 rounded font-bold text-xs">🗑️ நீக்கு</button>
            </td>
        </tr>
    `).join('');
}

function deleteDuty(id) {
    if (!confirm("இந்தப் பணி ஒதுக்கீட்டை நீக்க வேண்டுமா?")) return;
    const duties = getData(schoolDataKey('duty'), []).filter(x => x.id !== id);
    setData(schoolDataKey('duty'), duties);
    renderDutyTable();
}

// ---------------------------------------------------------
// PAGE 9: DEDICATED REPORTS & EXAM MASTER FILE
// ---------------------------------------------------------
function renderReportsPage() {
    const container = document.getElementById('printableReportsArea');
    if (!container) return;

    const currExam = getCurrentExamCycleObj();
    const examTitle = currExam ? currExam.title : 'தேர்வு அறிக்கை';
    const showTt = document.getElementById('repChkTimetable') ? document.getElementById('repChkTimetable').checked : true;
    const showStr = document.getElementById('repChkStrength') ? document.getElementById('repChkStrength').checked : true;
    const showRooms = document.getElementById('repChkRooms') ? document.getElementById('repChkRooms').checked : false;

    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);
    const rooms = getData(schoolDataKey('rooms'), []);

    const sortedTt = [...tt].sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.session !== b.session) return a.session === 'FN' ? -1 : 1;
        return String(a.className || '').localeCompare(String(b.className || ''));
    });

    let htmlOut = `
        <div class="border-b-2 border-black pb-2 mb-4 text-center">
            <h2 class="text-lg md:text-xl font-extrabold uppercase">${currentSchool.name}</h2>
            <p class="text-base font-black text-blue-950 mt-0.5">${examTitle}</p>
            <p class="text-xs font-bold text-slate-700">ஒருங்கிணைந்த தேர்வு அட்டவணை & மாணவர் விவரக் கோப்பு (CONSOLIDATED EXAM REPORT)</p>
        </div>
    `;

    if (showTt) {
        let ttRows = '';
        if (sortedTt.length === 0) {
            ttRows = `<tr><td colspan="5" class="p-3 text-slate-500">இந்தத் தேர்விற்கு இன்னும் தேர்வு அட்டவணை உள்ளிடப்படவில்லை.</td></tr>`;
        } else {
            const dateMap = new Map();
            sortedTt.forEach(t => {
                if (!dateMap.has(t.date)) dateMap.set(t.date, { FN: [], AN: [] });
                const sessKey = (t.session === 'AN') ? 'AN' : 'FN';
                dateMap.get(t.date)[sessKey].push(t);
            });

            dateMap.forEach((sessionsObj, dateStr) => {
                const sessionBlocks = [];
                ['FN', 'AN'].forEach(sKey => {
                    const entries = sessionsObj[sKey];
                    if (!entries || entries.length === 0) return;

                    const subjGroupMap = new Map();
                    entries.forEach(e => {
                        const subTitle = e.subjectFull ? `${e.subjectFull} (${e.subjectCode})` : e.subjectCode;
                        if (!subjGroupMap.has(subTitle)) {
                            subjGroupMap.set(subTitle, { subjectDisplay: subTitle, classes: [], totalStudents: 0 });
                        }
                        const grp = subjGroupMap.get(subTitle);
                        if (!grp.classes.includes(e.className)) {
                            grp.classes.push(e.className);
                            const matchingStr = strengths.filter(s => s.className === e.className);
                            const stuCnt = matchingStr.reduce((sum, s) => sum + (parseInt(s.gCount) || 0) + (parseInt(s.bCount) || 0), 0);
                            grp.totalStudents += stuCnt;
                        }
                    });

                    sessionBlocks.push({
                        sessionKey: sKey,
                        sessionLabel: sKey === 'FN' ? 'காலை (FN)' : 'மாலை (AN)',
                        rows: Array.from(subjGroupMap.values())
                    });
                });

                const totalDateRowSpan = sessionBlocks.reduce((acc, sb) => acc + sb.rows.length, 0);
                let isFirstRowOfDate = true;

                sessionBlocks.forEach(sb => {
                    sb.rows.forEach((rItem, rIdx) => {
                        const dateCellHtml = isFirstRowOfDate
                            ? `<td rowspan="${totalDateRowSpan}" class="font-black text-base bg-slate-100 align-middle" style="min-width:95px;">${formatDisplayDate(dateStr)}</td>`
                            : '';
                        isFirstRowOfDate = false;

                        const sessCellHtml = (rIdx === 0)
                            ? `<td rowspan="${sb.rows.length}" class="font-extrabold text-sm ${sb.sessionKey === 'FN' ? 'bg-amber-50/70' : 'bg-blue-50/70'} align-middle" style="min-width:88px;">${sb.sessionLabel}</td>`
                            : '';

                        ttRows += `
                            <tr>
                                ${dateCellHtml}
                                ${sessCellHtml}
                                <td class="font-extrabold text-left px-2.5">${rItem.classes.join(', ')}</td>
                                <td class="font-black text-left px-2.5 text-blue-950">${rItem.subjectDisplay}</td>
                                <td class="font-extrabold">${rItem.totalStudents > 0 ? rItem.totalStudents : '-'}</td>
                            </tr>
                        `;
                    });
                });
            });
        }

        htmlOut += `
            <div class="space-y-2 avoid-break">
                <h3 class="font-extrabold text-sm md:text-base text-slate-900 border-l-4 border-blue-800 pl-2">1️⃣ தேர்வு அட்டவணை விவரம் (EXAMINATION TIMETABLE)</h3>
                <table class="official-tbl">
                    <thead>
                        <tr>
                            <th>தேதி (Date)</th>
                            <th>வேளை (காலை / மாலை)</th>
                            <th>வகுப்புகள் (Classes)</th>
                            <th>தேதிக்கு ஏற்ற பாடம் (Subject)</th>
                            <th>மாணவர் எண்ணிக்கை</th>
                        </tr>
                    </thead>
                    <tbody>${ttRows}</tbody>
                </table>
            </div>
        `;
    }

    if (showStr) {
        let totGirls = 0, totBoys = 0;
        const strRows = strengths.length > 0 ? strengths.map((s, idx) => {
            const gc = parseInt(s.gCount) || 0;
            const bc = parseInt(s.bCount) || 0;
            totGirls += gc;
            totBoys += bc;
            return `
                <tr>
                    <td class="font-bold">${idx + 1}</td>
                    <td class="font-black">${s.className}</td>
                    <td class="font-bold">${s.medium}</td>
                    <td class="font-extrabold">${gc > 0 ? s.gStart : '-'}</td>
                    <td class="font-extrabold">${gc > 0 ? s.gEnd : '-'}</td>
                    <td class="font-black text-pink-900">${gc}</td>
                    <td class="font-extrabold">${bc > 0 ? s.bStart : '-'}</td>
                    <td class="font-extrabold">${bc > 0 ? s.bEnd : '-'}</td>
                    <td class="font-black text-blue-900">${bc}</td>
                    <td class="font-black bg-slate-100 text-base">${gc + bc}</td>
                </tr>
            `;
        }).join('') : `<tr><td colspan="10" class="p-3 text-slate-500">மாணவர் எண்ணிக்கை விவரங்கள் உள்ளிடப்படவில்லை.</td></tr>`;

        htmlOut += `
            <div class="space-y-2 ${showTt ? 'pt-3' : ''}">
                <h3 class="font-extrabold text-sm md:text-base text-slate-900 border-l-4 border-emerald-700 pl-2">2️⃣ வகுப்பு வாரியான மாணவ, மாணவியர் எண்ணிக்கை & தேர்வு எண் பட்டியல் (CLASS-WISE ROLL NUMBER & STRENGTH)</h3>
                <table class="official-tbl">
                    <thead>
                        <tr>
                            <th rowspan="2">வ.எண்</th>
                            <th rowspan="2">வகுப்பு<br>(Class)</th>
                            <th rowspan="2">வழி<br>(Med)</th>
                            <th colspan="3" style="background-color:#fce7f3;">👧 மாணவியர் (Girls)</th>
                            <th colspan="3" style="background-color:#dbeafe;">👦 மாணவர்கள் (Boys)</th>
                            <th rowspan="2">வகுப்பு<br>மொத்தம்</th>
                        </tr>
                        <tr>
                            <th style="background-color:#fce7f3;">தொடக்க எண்</th>
                            <th style="background-color:#fce7f3;">இறுதி எண்</th>
                            <th style="background-color:#fce7f3;">எண்ணிக்கை</th>
                            <th style="background-color:#dbeafe;">தொடக்க எண்</th>
                            <th style="background-color:#dbeafe;">இறுதி எண்</th>
                            <th style="background-color:#dbeafe;">எண்ணிக்கை</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${strRows}
                        <tr class="bg-slate-200 font-black">
                            <td colspan="5" style="text-align:right;">மொத்த எண்ணிக்கை (Grand Total):</td>
                            <td class="text-base">${totGirls}</td>
                            <td colspan="2"></td>
                            <td class="text-base">${totBoys}</td>
                            <td class="text-lg">${totGirls + totBoys}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        `;
    }

    if (showRooms) {
        let totCap = 0;
        const rmRows = rooms.length > 0 ? rooms.map((r, idx) => {
            totCap += (parseInt(r.capacity) || 0);
            return `
                <tr>
                    <td class="font-bold">${idx + 1}</td>
                    <td class="font-black text-base">Room ${r.roomNo}</td>
                    <td>${r.cols}</td>
                    <td>${(r.colRows || []).join(' + ')}</td>
                    <td>${r.perBench || 2}</td>
                    <td class="font-black">${r.capacity}</td>
                </tr>
            `;
        }).join('') : `<tr><td colspan="6" class="p-3 text-slate-500">அறை விவரங்கள் இல்லை.</td></tr>`;

        htmlOut += `
            <div class="space-y-2 pt-3">
                <h3 class="font-extrabold text-sm md:text-base text-slate-900 border-l-4 border-amber-600 pl-2">3️⃣ தேர்வு அறைகள் & இருக்கை கொள்ளளவு விவரம் (EXAM ROOMS CAPACITY)</h3>
                <table class="official-tbl">
                    <thead>
                        <tr>
                            <th>வ.எண்</th><th>அறை எண் (Room No)</th><th>நெடுவரிசைகள்</th><th>பெஞ்ச் அமைப்பு</th><th>பெஞ்சிற்கு மாணவர்கள்</th><th>மொத்த இருக்கைகள்</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rmRows}
                        <tr class="bg-slate-200 font-black">
                            <td colspan="5" style="text-align:right;">மொத்த இருக்கை கொள்ளளவு (Total Capacity):</td>
                            <td class="text-base">${totCap}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        `;
    }

    if (!showTt && !showStr && !showRooms) {
        htmlOut += `<div class="p-6 text-center text-slate-500 text-sm">மேலே உள்ள தேர்வுப் பெட்டிகளில் (Checkboxes) அச்சிட வேண்டிய அறிக்கையைத் தேர்ந்தெடுக்கவும்.</div>`;
    }

    container.innerHTML = htmlOut;
}

function printSelectedReports() {
    window.print();
}

function downloadExamMasterCSV() {
    const currExam = getCurrentExamCycleObj();
    const examTitle = currExam ? currExam.title : 'Exam_Master';
    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);

    let csv = `\uFEFF"${currentSchool.name} - ${examTitle}"\n\n`;
    csv += `"1. தேர்வு அட்டவணை (EXAM TIMETABLE)"\n`;
    csv += `"Date","Session","Class","Subject Code","Subject Full Name"\n`;
    tt.forEach(t => {
        csv += `"${formatDisplayDate(t.date)}","${t.session}","${t.className}","${t.subjectCode}","${t.subjectFull || t.subjectCode}"\n`;
    });

    csv += `\n"2. வகுப்பு வாரியான மாணவ, மாணவியர் எண்ணிக்கை & தேர்வு எண் (CLASS STRENGTH & ROLL NUMBERS)"\n`;
    csv += `"Class","Medium","Girls Start","Girls End","Girls Count","Boys Start","Boys End","Boys Count","Total"\n`;
    strengths.forEach(s => {
        const gc = parseInt(s.gCount) || 0;
        const bc = parseInt(s.bCount) || 0;
        csv += `"${s.className}","${s.medium}","${gc > 0 ? s.gStart : '-'}","${gc > 0 ? s.gEnd : '-'}","${gc}","${bc > 0 ? s.bStart : '-'}","${bc > 0 ? s.bEnd : '-'}","${bc}","${gc + bc}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${examTitle.replace(/\s+/g, '_')}_Master_File.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

function shareReportsToWhatsApp() {
    const currExam = getCurrentExamCycleObj();
    const examTitle = currExam ? currExam.title : 'தேர்வு அறிக்கை';
    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);

    let lines = [];
    lines.push(`🏫 *${currentSchool.name}*`);
    lines.push(`📑 *${examTitle} - ஒருங்கிணைந்த அறிக்கை*`);
    lines.push(`━━━━━━━━━━━━━━━━━━━━`);

    if (tt.length > 0) {
        lines.push(`📅 *தேர்வு அட்டவணை:*`);
        tt.forEach(t => {
            lines.push(`• ${formatDisplayDate(t.date)} (${t.session}) - *${t.className}*: ${t.subjectCode}`);
        });
        lines.push(`━━━━━━━━━━━━━━━━━━━━`);
    }

    if (strengths.length > 0) {
        lines.push(`👥 *வகுப்பு வாரியான மாணவர் & தேர்வு எண்கள்:*`);
        let gSum = 0, bSum = 0;
        strengths.forEach(s => {
            const gc = parseInt(s.gCount) || 0;
            const bc = parseInt(s.bCount) || 0;
            gSum += gc; bSum += bc;
            lines.push(`• *${s.className} (${s.medium})*: Girls ${gc > 0 ? `${s.gStart}-${s.gEnd} (${gc})` : '0'} | Boys ${bc > 0 ? `${s.bStart}-${s.bEnd} (${bc})` : '0'} | மொத்தம்: *${gc + bc}*`);
        });
        lines.push(`━━━━━━━━━━━━━━━━━━━━`);
        lines.push(`📊 *மொத்த மாணவியர்: ${gSum} | மொத்த மாணவர்கள்: ${bSum} | மொத்தம்: ${gSum + bSum}*`);
    }

    openWhatsAppWithText(lines.join('\n'));
}
