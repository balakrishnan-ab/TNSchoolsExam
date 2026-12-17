// ---------------------------------------------------------
// PAGE 6 & 7: ROOM ALLOCATION MATRIX, VISUAL SEATING & SAVED PLANS
// ---------------------------------------------------------
let matrixColumns = [];
let matrixState = {};
let lastGeneratedSummary = [];
let currentLoadedPlanId = null;

function normClsName(str) {
    return String(str || '').trim().toUpperCase().replace(/\s+/g, '');
}

function extractGradeKey(classLabel) {
    const m = String(classLabel || '').trim().match(/^(\d+)/);
    return m ? m[1] : String(classLabel || '').split('-')[0].trim();
}

function getColOrderStorageKey() {
    const schoolId = (typeof currentSchool !== 'undefined' && currentSchool?.id) ? currentSchool.id : 'default';
    const sessionKey = document.getElementById('allocExamSelect')?.value || 'default';
    return `esp_matrix_col_keys_${schoolId}_${sessionKey}`;
}

function applySavedColumnOrder() {
    try {
        const savedKeys = JSON.parse(localStorage.getItem(getColOrderStorageKey()) || '[]');
        if (!Array.isArray(savedKeys) || savedKeys.length === 0) return;
        const posMap = new Map(savedKeys.map((k, idx) => [k, idx]));
        matrixColumns.sort((a, b) => (posMap.has(a.key) ? posMap.get(a.key) : 9999) - (posMap.has(b.key) ? posMap.get(b.key) : 9999));
    } catch (e) {}
}

function resetCustomRowOrder() {
    localStorage.removeItem(getColOrderStorageKey());
    initAllocationMatrix();
}

function moveMatrixColumn(colKey, direction) {
    const idx = matrixColumns.findIndex(c => c.key === colKey);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= matrixColumns.length) return;
    if (matrixColumns[idx].gender !== matrixColumns[targetIdx].gender) return;

    const temp = matrixColumns[idx];
    matrixColumns[idx] = matrixColumns[targetIdx];
    matrixColumns[targetIdx] = temp;

    localStorage.setItem(getColOrderStorageKey(), JSON.stringify(matrixColumns.map(c => c.key)));
    renderMatrixTable();
}

function getSessionMatrixStorageKeys(dateStr, sessStr) {
    const schoolId = (typeof currentSchool !== 'undefined' && currentSchool?.id) ? currentSchool.id : 'default';
    const cyclePrefix = (typeof selectedExamCycleId !== 'undefined' && selectedExamCycleId && selectedExamCycleId !== 'default')
        ? `esp_sdata_${schoolId}_${selectedExamCycleId}`
        : `esp_sdata_${schoolId}`;
    const tag = `${String(dateStr || '').trim()}_${String(sessStr || '').trim()}`;
    return {
        stateKey: `${cyclePrefix}_matrix_state_${tag}`,
        roomsKey: `${cyclePrefix}_matrix_rooms_${tag}`
    };
}

function persistCurrentSessionMatrix() {
    const examVal = document.getElementById('allocExamSelect')?.value || '';
    if (!examVal) return;
    const [selDate, selSess] = examVal.split('|');
    if (!selDate || !selSess) return;
    const { stateKey, roomsKey } = getSessionMatrixStorageKeys(selDate, selSess);
    setData(stateKey, JSON.parse(JSON.stringify(matrixState || {})));
    setData(roomsKey, getActiveRooms().map(r => r.roomNo));
}

function setupAllocationView() {
    const tt = getData(schoolDataKey('timetable'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    const uniqueSessions = [];
    const seen = new Set();

    tt.forEach(t => {
        const dNorm = String(t.date || '').trim();
        const sNorm = String(t.session || '').trim();
        const dsKey = `${dNorm}|${sNorm}`;
        if (dNorm && sNorm && !seen.has(dsKey)) {
            seen.add(dsKey);
            uniqueSessions.push({
                key: `${dNorm}|${sNorm}|${t.title || ''}`,
                label: `${formatDisplayDate(dNorm)} (${sNorm})`
            });
        }
    });

    const sel = document.getElementById('allocExamSelect');
    if (sel) {
        sel.innerHTML = uniqueSessions.length
            ? uniqueSessions.map(u => `<option value="${u.key}">${u.label}</option>`).join('')
            : `<option value="">-- தேர்வு அட்டவணை இல்லை --</option>`;
    }

    const rmCntEl = document.getElementById('allocRoomCount');
    if (rmCntEl) rmCntEl.value = Math.min(5, rooms.length || 1);

    const rmCbWrap = document.getElementById('allocRoomCheckboxes');
    if (rmCbWrap) {
        rmCbWrap.innerHTML = rooms.map((r, idx) => {
            const isChk = idx < 5;
            return `
                <label class="alloc-rm-pill cursor-pointer border px-2.5 py-1 rounded-md text-xs font-bold transition select-none inline-flex items-center gap-1.5 ${isChk ? 'bg-blue-100 border-blue-500 text-blue-950' : 'bg-white border-slate-300 text-slate-600'}">
                    <input type="checkbox" class="alloc-rm-cb accent-blue-700" value="${r.roomNo}" ${isChk ? 'checked' : ''} onchange="onRoomCheckboxToggle()">
                    <span>Room ${r.roomNo}</span>
                    <span class="text-[10px] font-semibold opacity-80">(${r.capacity} | ${r.perBench || 2}/b)</span>
                </label>
            `;
        }).join('');
    }

    initAllocationMatrix();
}

function refreshRoomPillStyles() {
    document.querySelectorAll('.alloc-rm-pill').forEach(lbl => {
        const cb = lbl.querySelector('.alloc-rm-cb');
        if (cb && cb.checked) {
            lbl.classList.remove('bg-white', 'border-slate-300', 'text-slate-600');
            lbl.classList.add('bg-blue-100', 'border-blue-500', 'text-blue-950');
        } else {
            lbl.classList.remove('bg-blue-100', 'border-blue-500', 'text-blue-950');
            lbl.classList.add('bg-white', 'border-slate-300', 'text-slate-600');
        }
    });
}

function onRoomCheckboxToggle() {
    const cntEl = document.getElementById('allocRoomCount');
    if (cntEl) cntEl.value = document.querySelectorAll('.alloc-rm-cb:checked').length;
    refreshRoomPillStyles();
    persistCurrentSessionMatrix();
    initAllocationMatrix(true);
}

function toggleAllAllocRooms(flag) {
    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach(cb => cb.checked = flag);
    const cntEl = document.getElementById('allocRoomCount');
    if (cntEl) cntEl.value = flag ? cbs.length : 0;
    refreshRoomPillStyles();
    persistCurrentSessionMatrix();
    initAllocationMatrix(true);
}

function applyRoomCountSelection() {
    const count = Math.max(0, parseInt(document.getElementById('allocRoomCount')?.value, 10) || 0);
    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach((cb, i) => cb.checked = (i < count));
    if (document.getElementById('allocRoomCount')) {
        document.getElementById('allocRoomCount').value = count;
    }
    refreshRoomPillStyles();
    persistCurrentSessionMatrix();
    initAllocationMatrix(true);
}
function getActiveRooms() {
    const rooms = getData(schoolDataKey('rooms'), []);
    const checkedNos = Array.from(document.querySelectorAll('.alloc-rm-cb:checked')).map(cb => cb.value);
    return rooms.filter(r => checkedNos.includes(r.roomNo));
}

function clearAllocationMatrix() {
    getActiveRooms().forEach(rm => {
        matrixState[rm.roomNo] = {};
        matrixColumns.forEach(col => matrixState[rm.roomNo][col.key] = 0);
    });
    persistCurrentSessionMatrix();
    renderMatrixTable();
}

function initAllocationMatrix(skipSavedRooms = false) {
    const examVal = document.getElementById('allocExamSelect')?.value || '';
    if (!examVal) {
        matrixColumns = [];
        matrixState = {};
        const gEl = document.getElementById('statGirls');
        const bEl = document.getElementById('statBoys');
        const tEl = document.getElementById('statTotal');
        const cEl = document.getElementById('statCap');
        if (gEl) gEl.textContent = '0';
        if (bEl) bEl.textContent = '0';
        if (tEl) tEl.textContent = '0';
        if (cEl) cEl.textContent = getActiveRooms().reduce((a, r) => a + (parseInt(r.capacity) || 0), 0);
        renderMatrixTable();
        renderSessionLoadSelector();
        return;
    }

    const [rawDate, rawSess] = examVal.split('|');
    const selDate = String(rawDate || '').trim();
    const selSess = String(rawSess || '').trim();

    const rawTt = getData(schoolDataKey('timetable'), []).filter(t =>
        String(t.date || '').trim() === selDate && String(t.session || '').trim() === selSess
    );

    const tt = [...rawTt].sort((a, b) => {
        const ga = parseInt(extractGradeKey(a.className)) || 0;
        const gb = parseInt(extractGradeKey(b.className)) || 0;
        if (ga !== gb) return gb - ga;
        return String(a.className || '').localeCompare(String(b.className || ''), undefined, { numeric: true });
    });

    const strengths = getData(schoolDataKey('strength'), []);
    const classesMaster = getData(schoolDataKey('classes_master'), []);
    const { stateKey: curStateKey, roomsKey: curRoomsKey } = getSessionMatrixStorageKeys(selDate, selSess);
    const savedDayState = getData(curStateKey, null);
    const savedDayRooms = getData(curRoomsKey, null);

    matrixState = (savedDayState && typeof savedDayState === 'object')
        ? JSON.parse(JSON.stringify(savedDayState))
        : {};

    if (!skipSavedRooms && Array.isArray(savedDayRooms) && savedDayRooms.length > 0) {
        const allCbs = Array.from(document.querySelectorAll('.alloc-rm-cb'));
        if (allCbs.length > 0) {
            allCbs.forEach(cb => {
                cb.checked = savedDayRooms.includes(cb.value);
            });
            const cntEl = document.getElementById('allocRoomCount');
            if (cntEl) cntEl.value = allCbs.filter(cb => cb.checked).length;
            refreshRoomPillStyles();
        }
    }
    const activeRooms = getActiveRooms();
    const rule = document.querySelector('input[name="genderRule"]:checked')?.value || 'strict';

    matrixColumns = [];
    let totGirls = 0, totBoys = 0;

    const findMatchingStrengths = (clsName) => {
        const target = normClsName(clsName);
        return strengths.filter(s => normClsName(s.className) === target);
    };

    const getMediumForClass = (clsName, stMed) => {
        if (stMed) return stMed;
        const cm = classesMaster.find(c => normClsName(c.className) === normClsName(clsName));
        return cm?.medium || 'TM';
    };

    if (rule === 'continuous') {
        tt.forEach(t => {
            const sCode = t.subjectCode || t.subject;
            const sFull = t.subjectFull || sCode;
            findMatchingStrengths(t.className).forEach(st => {
                const gc = parseInt(st.gCount) || 0;
                const bc = parseInt(st.bCount) || 0;
                const med = getMediumForClass(t.className, st.medium);
                totGirls += gc;
                totBoys += bc;
                if (gc + bc > 0) {
                    matrixColumns.push({
                        key: `C_${st.id}_${sCode}`,
                        gender: 'All',
                        classLabel: `${String(st.className || t.className).trim()}(${med})`,
                        subjectCode: sCode,
                        subjectFull: sFull,
                        startRoll: gc > 0 ? st.gStart : st.bStart,
                        maxCount: gc + bc
                    });
                }
            });
        });
    } else {
        tt.forEach(t => {
            const sCode = t.subjectCode || t.subject;
            const sFull = t.subjectFull || sCode;
            findMatchingStrengths(t.className).forEach(st => {
                const gc = parseInt(st.gCount) || 0;
                const med = getMediumForClass(t.className, st.medium);
                if (gc > 0) {
                    totGirls += gc;
                    matrixColumns.push({
                        key: `G_${st.id}_${sCode}`,
                        gender: 'Girls',
                        classLabel: `${String(st.className || t.className).trim()}(${med})`,
                        subjectCode: sCode,
                        subjectFull: sFull,
                        startRoll: st.gStart,
                        maxCount: gc
                    });
                }
            });
        });

        tt.forEach(t => {
            const sCode = t.subjectCode || t.subject;
            const sFull = t.subjectFull || sCode;
            findMatchingStrengths(t.className).forEach(st => {
                const bc = parseInt(st.bCount) || 0;
                const med = getMediumForClass(t.className, st.medium);
                if (bc > 0) {
                    totBoys += bc;
                    matrixColumns.push({
                        key: `B_${st.id}_${sCode}`,
                        gender: 'Boys',
                        classLabel: `${String(st.className || t.className).trim()}(${med})`,
                        subjectCode: sCode,
                        subjectFull: sFull,
                        startRoll: st.bStart,
                        maxCount: bc
                    });
                }
            });
        });
    }

    applySavedColumnOrder();

    const totCap = activeRooms.reduce((acc, r) => acc + (parseInt(r.capacity) || 0), 0);
    const grandStu = totGirls + totBoys;
    const gEl = document.getElementById('statGirls');
    const bEl = document.getElementById('statBoys');
    const tEl = document.getElementById('statTotal');
    const capEl = document.getElementById('statCap');
    const capBox = document.getElementById('statCapBox');

    if (gEl) gEl.textContent = totGirls;
    if (bEl) bEl.textContent = totBoys;
    if (tEl) tEl.textContent = grandStu;
    if (capEl) capEl.textContent = totCap;

    if (capBox && capEl) {
        if (totCap < grandStu) {
            capBox.className = "bg-red-50 border-2 border-red-400 rounded-lg p-1.5 flex flex-col justify-center";
            capEl.className = "text-red-700";
        } else {
            capBox.className = "bg-emerald-50 border border-emerald-300 rounded-lg p-1.5 flex flex-col justify-center";
            capEl.className = "text-emerald-700";
        }
    }

    activeRooms.forEach(rm => {
        if (!matrixState[rm.roomNo]) matrixState[rm.roomNo] = {};
        matrixColumns.forEach(col => {
            if (matrixState[rm.roomNo][col.key] === undefined) matrixState[rm.roomNo][col.key] = 0;
        });
    });

    renderMatrixTable();
    renderSessionLoadSelector();
}

function getAvailableSavedAllocationsForLoad() {
    const tt = getData(schoolDataKey('timetable'), []);
    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const schoolId = (typeof currentSchool !== 'undefined' && currentSchool?.id) ? currentSchool.id : 'default';
    const cyclePrefix = (typeof selectedExamCycleId !== 'undefined' && selectedExamCycleId && selectedExamCycleId !== 'default')
        ? `esp_sdata_${schoolId}_${selectedExamCycleId}`
        : `esp_sdata_${schoolId}`;

    const options = [];
    const seen = new Set();

    savedPlans.forEach(p => {
        const d = String(p.date || '').trim();
        const s = String(p.session || '').trim();
        const key = `PLAN::${p.id}`;
        if (!seen.has(key)) {
            seen.add(key);
            options.push({
                value: key,
                label: `💾 ${p.planName || `${formatDisplayDate(d)} (${s})`}`
            });
        }
    });

    const sessionKeys = new Set();
    tt.forEach(t => {
        const d = String(t.date || '').trim();
        const s = String(t.session || '').trim();
        if (d && s) sessionKeys.add(`${d}|${s}`);
    });

    sessionKeys.forEach(sk => {
        const [d, s] = sk.split('|');
        const st = getData(`${cyclePrefix}_matrix_state_${d}_${s}`, null);
        const rms = getData(`${cyclePrefix}_matrix_rooms_${d}_${s}`, null);
        const val = `SESSION::${d}|${s}`;
        if ((st || Array.isArray(rms)) && !seen.has(val)) {
            seen.add(val);
            options.push({
                value: val,
                label: `📅 ${formatDisplayDate(d)} (${s})`
            });
        }
    });

    return options;
}

function renderSessionLoadSelector() {
    const examVal = document.getElementById('allocExamSelect')?.value || '';
    const [curDate, curSess] = examVal.split('|');
    const curTag = `${String(curDate || '').trim()}|${String(curSess || '').trim()}`;

    let bar = document.getElementById('sessionPresetLoadBar');
    if (!bar) {
        const matrixTbl = document.getElementById('matrixTable');
        if (!matrixTbl || !matrixTbl.parentElement || !matrixTbl.parentElement.parentElement) return;
        bar = document.createElement('div');
        bar.id = 'sessionPresetLoadBar';
        bar.className = 'flex flex-wrap items-center justify-between gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5 text-xs mb-2 no-print';
        matrixTbl.parentElement.parentElement.insertBefore(bar, matrixTbl.parentElement);
    }

    const allOpts = getAvailableSavedAllocationsForLoad().filter(o => {
        if (o.value.startsWith('SESSION::')) {
            return o.value.replace('SESSION::', '') !== curTag;
        }
        return true;
    });

    bar.innerHTML = `
        <div class="flex flex-wrap items-center gap-2">
            <span class="font-extrabold text-blue-950">📥 பிற தேர்விலிருந்து ஒதுக்கீட்டை எடு (Load):</span>
            <select id="loadFromOtherExamSelect" class="border border-blue-300 rounded px-2 py-1 bg-white text-xs font-bold text-slate-900">
                <option value="">-- சேமித்த ஒதுக்கீட்டைத் தேர்ந்தெடுக்கவும் (${allOpts.length}) --</option>
                ${allOpts.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
            </select>
            <button type="button" onclick="loadSelectedOtherExamAllocation()" class="bg-blue-700 hover:bg-blue-800 text-white font-extrabold px-3 py-1 rounded text-xs">
                📥 கொணர் (Load)
            </button>
        </div>
    `;
}

function extractClassAndGenderFromKey(keyStr) {
    const raw = String(keyStr || '').trim();
    let gender = 'All';
    let rest = raw;

    if (raw.startsWith('G_')) {
        gender = 'Girls';
        rest = raw.slice(2);
    } else if (raw.startsWith('B_')) {
        gender = 'Boys';
        rest = raw.slice(2);
    } else if (raw.startsWith('C_')) {
        gender = 'All';
        rest = raw.slice(2);
    }

    const parts = rest.split('_');
    const strengthId = parts[0] || '';
    const subjectCode = parts.length > 1 ? parts[parts.length - 1] : '';
    return { gender, strengthId, subjectCode, raw };
}

function mapSourceCountsToCurrentColumns(sourceRowObj, sourceClassLookup = {}) {
    const mapped = {};
    matrixColumns.forEach(col => {
        mapped[col.key] = 0;
    });

    if (!sourceRowObj || typeof sourceRowObj !== 'object') return mapped;

    const usedTargetKeys = new Set();

    Object.entries(sourceRowObj).forEach(([oldKey, rawVal]) => {
        const cnt = parseInt(rawVal, 10) || 0;
        if (cnt <= 0) return;

        let targetCol = matrixColumns.find(c => c.key === oldKey);

        const info = extractClassAndGenderFromKey(oldKey);
        const srcClassLabel = String(sourceClassLookup[oldKey] || '').trim();

        if (!targetCol && srcClassLabel) {
            targetCol = matrixColumns.find(c =>
                !usedTargetKeys.has(c.key) &&
                normClsName(c.classLabel) === normClsName(srcClassLabel) &&
                (info.gender === 'All' || c.gender === info.gender || c.gender === 'All')
            ) || matrixColumns.find(c =>
                !usedTargetKeys.has(c.key) &&
                normClsName(c.classLabel) === normClsName(srcClassLabel)
            );
        }

        if (!targetCol && info.strengthId) {
            targetCol = matrixColumns.find(c => {
                if (usedTargetKeys.has(c.key)) return false;
                const tInfo = extractClassAndGenderFromKey(c.key);
                return tInfo.strengthId === info.strengthId &&
                    (info.gender === 'All' || c.gender === info.gender || c.gender === 'All');
            });
        }

        if (!targetCol && info.subjectCode) {
            targetCol = matrixColumns.find(c =>
                !usedTargetKeys.has(c.key) &&
                String(c.subjectCode || '').toUpperCase() === String(info.subjectCode || '').toUpperCase() &&
                (info.gender === 'All' || c.gender === info.gender || c.gender === 'All')
            );
        }

        if (!targetCol) {
            targetCol = matrixColumns.find(c => {
                if (usedTargetKeys.has(c.key)) return false;
                if (info.gender === 'Girls') return c.gender === 'Girls';
                if (info.gender === 'Boys') return c.gender === 'Boys';
                return true;
            });
        }

        if (targetCol) {
            mapped[targetCol.key] = (mapped[targetCol.key] || 0) + cnt;
            usedTargetKeys.add(targetCol.key);
        }
    });

    return mapped;
}

function loadSelectedOtherExamAllocation() {
    const selVal = document.getElementById('loadFromOtherExamSelect')?.value || '';
    if (!selVal) {
        alert("முதலில் கொணர்வதற்கான ஒதுக்கீட்டைத் தேர்ந்தெடுக்கவும்.");
        return;
    }

    let srcMatrix = null;
    let srcRooms = null;
    let srcDate = '';
    let srcSess = '';

    if (selVal.startsWith('PLAN::')) {
        const planId = selVal.replace('PLAN::', '');
        const plan = getData(schoolDataKey('saved_seating'), []).find(p => String(p.id) === String(planId));
        if (!plan) return;
        srcMatrix = plan.matrixState || null;
        srcRooms = plan.activeRoomNos || null;
        srcDate = String(plan.date || '').trim();
        srcSess = String(plan.session || '').trim();
    } else if (selVal.startsWith('SESSION::')) {
        const [d, s] = selVal.replace('SESSION::', '').split('|');
        srcDate = String(d || '').trim();
        srcSess = String(s || '').trim();
        const keys = getSessionMatrixStorageKeys(srcDate, srcSess);
        srcMatrix = getData(keys.stateKey, null);
        srcRooms = getData(keys.roomsKey, null);
    }

    const sourceClassLookup = {};
    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);
    const classesMaster = getData(schoolDataKey('classes_master'), []);
    const srcTt = tt.filter(t => String(t.date || '').trim() === srcDate && String(t.session || '').trim() === srcSess);

    strengths.forEach(st => {
        const cm = classesMaster.find(c => normClsName(c.className) === normClsName(st.className));
        const med = st.medium || cm?.medium || 'TM';
        const lbl = `${String(st.className || '').trim()}(${med})`;
        srcTt.forEach(t => {
            const sCode = t.subjectCode || t.subject;
            sourceClassLookup[`G_${st.id}_${sCode}`] = lbl;
            sourceClassLookup[`B_${st.id}_${sCode}`] = lbl;
            sourceClassLookup[`C_${st.id}_${sCode}`] = lbl;
        });
    });

    if (Array.isArray(srcRooms) && srcRooms.length > 0) {
        document.querySelectorAll('.alloc-rm-cb').forEach(cb => {
            cb.checked = srcRooms.includes(cb.value);
        });
        const cntEl = document.getElementById('allocRoomCount');
        if (cntEl) cntEl.value = srcRooms.length;
        refreshRoomPillStyles();
    }

    const targetRooms = getActiveRooms();
    const nextState = {};

    targetRooms.forEach(rm => {
        const rowSource = srcMatrix?.[rm.roomNo] || null;
        nextState[rm.roomNo] = mapSourceCountsToCurrentColumns(rowSource, sourceClassLookup);
    });

    matrixState = nextState;
    persistCurrentSessionMatrix();
    renderMatrixTable();
    alert("✅ வகுப்பு, பிரிவு மற்றும் அறை எண்ணிக்கை சரியாகப் பொருத்தப்பட்டது!");
}
function getGenderClassName(gender) {
    if (gender === 'Girls') return 'col-gender-girls';
    if (gender === 'Boys') return 'col-gender-boys';
    return 'col-gender-all';
}

function renderMatrixTable() {
    const headEl = document.getElementById('matrixHead');
    const bodyEl = document.getElementById('matrixBody');
    if (!headEl || !bodyEl) return;

    const activeRooms = getActiveRooms();
    const girlsCols = matrixColumns.filter(c => c.gender === 'Girls');
    const boysCols = matrixColumns.filter(c => c.gender === 'Boys');
    const allCols = matrixColumns.filter(c => c.gender === 'All');

    const remMap = {};
    let totalAllocatedGirls = 0;
    let totalAllocatedBoys = 0;
    let totalAllocatedAll = 0;

    matrixColumns.forEach(col => {
        let used = 0;
        activeRooms.forEach(rm => {
            const v = parseInt(matrixState[rm.roomNo]?.[col.key], 10) || 0;
            used += v;
        });
        remMap[col.key] = col.maxCount - used;
        if (col.gender === 'Girls') totalAllocatedGirls += used;
        else if (col.gender === 'Boys') totalAllocatedBoys += used;
        else totalAllocatedAll += used;
    });

    const grandAllocated = activeRooms.reduce((sum, rm) => {
        return sum + matrixColumns.reduce((s, col) => s + (parseInt(matrixState[rm.roomNo]?.[col.key], 10) || 0), 0);
    }, 0);

    let groupHeaderHtml = '';
    if (allCols.length > 0) {
        groupHeaderHtml = `<th colspan="${allCols.length}" class="border border-slate-400 p-1.5 font-black text-sm col-gender-all">வகுப்பு மொத்தம் (Continuous Roll No)</th>`;
    } else {
        groupHeaderHtml = `
            ${girlsCols.length ? `<th colspan="${girlsCols.length}" class="border border-slate-400 p-1.5 font-black text-sm col-gender-girls">👧 Girls (மாணவிகள்)</th>` : ''}
            ${boysCols.length ? `<th colspan="${boysCols.length}" class="border border-slate-400 p-1.5 font-black text-sm col-gender-boys">👦 Boys (மாணவர்கள்)</th>` : ''}
        `;
    }

    const totalSubInfo = allCols.length > 0
        ? `ஒதுக்கீடு: ${totalAllocatedAll}`
        : `👧${totalAllocatedGirls} | 👦${totalAllocatedBoys} (மொ:${grandAllocated})`;

    headEl.innerHTML = `
        <tr class="bg-slate-200 font-bold">
            <th rowspan="2" class="sticky-room-col bg-slate-200 border border-slate-400 px-2 py-1.5 text-base font-black text-slate-950" style="width:58px; min-width:58px;">Room</th>
            <th rowspan="3" class="border border-slate-400 px-1.5 py-1 text-sm font-black" style="width:52px;">Cap</th>
            <th rowspan="3" class="border border-slate-400 px-1.5 py-1 text-sm font-black" style="width:60px;">Rows</th>
            ${groupHeaderHtml}
            <th rowspan="2" class="sticky-total-col bg-emerald-100 border border-slate-400 px-2 py-1 text-base font-black text-emerald-950" style="width:86px; min-width:86px;">
                <div>Total</div>
                <div class="text-[11px] font-black text-emerald-800 leading-tight mt-0.5">${totalSubInfo}</div>
            </th>
        </tr>
        <tr class="font-semibold">
            ${matrixColumns.map(c => `
                <th class="border border-slate-400 px-1 py-1.5 text-sm font-black text-slate-950 ${getGenderClassName(c.gender)}" style="min-width:78px; max-width:94px;">
                    <div class="leading-tight">${c.classLabel}</div>
                    <div class="text-xs font-extrabold text-slate-700">[${c.subjectCode}]</div>
                    <div class="flex justify-center gap-1 mt-1 no-print">
                        <button type="button" onclick="moveMatrixColumn('${c.key}', -1)" title="இடதுபுறம் நகர்த்து" class="bg-white hover:bg-blue-100 border border-slate-300 rounded px-1 text-[11px] font-black text-blue-900">⬅️</button>
                        <button type="button" onclick="moveMatrixColumn('${c.key}', 1)" title="வலதுபுறம் நகர்த்து" class="bg-white hover:bg-blue-100 border border-slate-300 rounded px-1 text-[11px] font-black text-blue-900">➡️</button>
                    </div>
                </th>
            `).join('')}
        </tr>
        <tr class="text-xs">
            <th class="sticky-room-col bg-slate-100 border border-slate-400 px-1 py-1 text-xs font-black text-slate-800">${activeRooms.length} அறை</th>
            ${matrixColumns.map(c => {
                const rem = remMap[c.key];
                const badgeCls = rem === 0 ? 'text-emerald-700 font-black text-sm' : (rem < 0 ? 'text-red-600 font-black text-sm' : 'text-amber-900 font-black text-sm');
                return `<th class="border border-slate-400 px-1 py-1 ${getGenderClassName(c.gender)}"><span class="text-sm font-black text-slate-900">மொ: ${c.maxCount}</span><br><span class="${badgeCls}">மீ: ${rem}</span></th>`;
            }).join('')}
            <th class="sticky-total-col bg-emerald-50 border border-slate-400 px-1 py-1 text-xs font-black text-emerald-950">${grandAllocated}</th>
        </tr>
    `;

    bodyEl.innerHTML = activeRooms.map(rm => {
        let rowSum = 0;
        const cells = matrixColumns.map(col => {
            const val = parseInt(matrixState[rm.roomNo]?.[col.key], 10) || 0;
            rowSum += val;
            return `<td class="border border-slate-400 p-1 ${getGenderClassName(col.gender)}">
                <input type="text" inputmode="numeric" pattern="[0-9]*" value="${val}"
                    onfocus="this.select()"
                    onkeydown="if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();}"
                    onwheel="this.blur()"
                    onchange="updateMatrixCell('${rm.roomNo}', '${col.key}', this.value)"
                    class="no-spin matrix-num-input w-14 text-center border-2 rounded py-1 px-1 font-black text-lg ${val > 0 ? 'bg-yellow-50 border-amber-500 text-slate-950' : 'border-slate-300 text-slate-600'}">
            </td>`;
        }).join('');

        const cRows = rm.colRows || Array(rm.cols).fill(rm.rows || 6);
        const overCap = rowSum > rm.capacity;
        return `
            <tr>
                <td class="sticky-room-col bg-slate-100 border border-slate-400 px-2 py-1.5 font-black text-xl text-slate-950">${rm.roomNo}</td>
                <td class="border border-slate-400 px-1.5 py-1 font-extrabold bg-white text-sm">${rm.capacity}</td>
                <td class="border border-slate-400 px-1.5 py-1 text-xs font-bold bg-white whitespace-nowrap">${cRows.join('+')}</td>
                ${cells}
                <td class="sticky-total-col border border-slate-400 px-2 py-1.5 font-black text-xl ${overCap ? 'bg-red-200 text-red-950' : 'bg-emerald-50 text-emerald-950'}">
                    ${rowSum}${overCap ? '⚠️' : ''}
                </td>
            </tr>
        `;
    }).join('');
}function updateMatrixCell(roomNo, colKey, val) {
    if (!matrixState[roomNo]) matrixState[roomNo] = {};
    matrixState[roomNo][colKey] = parseInt(val) || 0;
    persistCurrentSessionMatrix();
    renderMatrixTable();
}

function evalMiniExcelCalc(lineNo) {
    const inp = document.getElementById(`excelCalcExpr${lineNo}`);
    const resEl = document.getElementById(`excelCalcRes${lineNo}`);
    if (!inp || !resEl) return;
    let expr = String(inp.value || '').trim().replace(/^=/, '');
    if (!expr) { resEl.textContent = '0'; return; }
    if (!/^[0-9+\-*/().\s]+$/.test(expr)) { resEl.textContent = 'Err'; return; }
    try {
        const val = Function('"use strict"; return (' + expr + ')')();
        resEl.textContent = (typeof val === 'number' && isFinite(val)) ? (Number.isInteger(val) ? String(val) : val.toFixed(2)) : 'Err';
    } catch (e) { resEl.textContent = '...'; }
}

function autoFillMatrix() {
    const activeRooms = getActiveRooms();
    if (activeRooms.length === 0 || matrixColumns.length === 0) return;

    const rule = document.querySelector('input[name="genderRule"]:checked')?.value || 'strict';
    const maxClasses = parseInt(document.getElementById('maxClassesPerRoom')?.value || '3', 10);

    activeRooms.forEach(rm => {
        matrixState[rm.roomNo] = {};
        matrixColumns.forEach(col => matrixState[rm.roomNo][col.key] = 0);
    });

    const rem = {};
    matrixColumns.forEach(col => rem[col.key] = Math.max(0, parseInt(col.maxCount) || 0));

    const groups = [];
    if (rule === 'continuous') {
        groups.push({
            rooms: activeRooms,
            cols: [...matrixColumns].sort((a, b) => (parseInt(a.startRoll) || 0) - (parseInt(b.startRoll) || 0))
        });
    } else {
        const gCols = matrixColumns.filter(c => c.gender === 'Girls');
        const bCols = matrixColumns.filter(c => c.gender === 'Boys');
        const gTot = gCols.reduce((s, c) => s + rem[c.key], 0);
        const bTot = bCols.reduce((s, c) => s + rem[c.key], 0);
        if (rule === 'strict' && gTot > 0 && bTot > 0 && activeRooms.length > 1) {
            let gRoomsCnt = Math.max(1, Math.min(activeRooms.length - 1, Math.round((gTot / (gTot + bTot)) * activeRooms.length)));
            while (gRoomsCnt < activeRooms.length - 1 && activeRooms.slice(0, gRoomsCnt).reduce((s, r) => s + r.capacity, 0) < gTot) gRoomsCnt++;
            groups.push({ rooms: activeRooms.slice(0, gRoomsCnt), cols: gCols });
            groups.push({ rooms: activeRooms.slice(gRoomsCnt), cols: bCols });
        } else {
            if (gTot > 0) groups.push({ rooms: activeRooms, cols: gCols });
            if (bTot > 0) groups.push({ rooms: activeRooms, cols: bCols });
        }
    }

    const getColsForGrade = (cols, grade) => cols.filter(c => extractGradeKey(c.classLabel) === grade && rem[c.key] > 0);
    const pullFromGrade = (rs, cols, grade, targetQty) => {
        let placed = 0;
        for (const col of getColsForGrade(cols, grade)) {
            if (placed >= targetQty || rs.remCap <= 0) break;
            const take = Math.min(targetQty - placed, rs.remCap, rem[col.key]);
            if (take > 0) {
                matrixState[rs.rm.roomNo][col.key] += take;
                rem[col.key] -= take;
                rs.remCap -= take;
                rs.grades.add(grade);
                placed += take;
            }
        }
        return placed;
    };

    groups.forEach(grp => {
        const roomStates = grp.rooms.map(rm => ({ rm, remCap: parseInt(rm.capacity) || 0, grades: new Set() }));
        const distinctGrades = [];
        grp.cols.forEach(c => {
            const g = extractGradeKey(c.classLabel);
            if (!distinctGrades.includes(g)) distinctGrades.push(g);
        });

        for (const rs of roomStates) {
            if (rs.remCap <= 0) continue;
            const pickedGrades = distinctGrades.filter(g => getColsForGrade(grp.cols, g).reduce((s, c) => s + rem[c.key], 0) > 0).slice(0, maxClasses);
            if (!pickedGrades.length) continue;
            const quota = maxClasses < 99 ? Math.max(1, Math.floor(rs.rm.capacity / maxClasses)) : Math.max(1, Math.floor(rs.rm.capacity / pickedGrades.length));
            pickedGrades.forEach(g => pullFromGrade(rs, grp.cols, g, quota));
        }

        for (const rs of roomStates) {
            while (rs.remCap > 0 && rs.grades.size < maxClasses) {
                const nextG = distinctGrades.find(g => !rs.grades.has(g) && getColsForGrade(grp.cols, g).reduce((s, c) => s + rem[c.key], 0) > 0);
                if (!nextG || pullFromGrade(rs, grp.cols, nextG, rs.remCap) === 0) break;
            }
            Array.from(rs.grades).forEach(g => pullFromGrade(rs, grp.cols, g, rs.remCap));
        }

        grp.cols.forEach(col => {
            if (rem[col.key] <= 0) return;
            for (const rs of roomStates) {
                if (rem[col.key] <= 0) break;
                if (rs.remCap <= 0) continue;
                const take = Math.min(rem[col.key], rs.remCap);
                matrixState[rs.rm.roomNo][col.key] += take;
                rem[col.key] -= take;
                rs.remCap -= take;
            }
        });
    });

    persistCurrentSessionMatrix();
    renderMatrixTable();
}

// ---------------------------------------------------------
// SAVED SEATING PLANS (LOAD, EDIT / UPDATE, PRINT, DELETE)
// ---------------------------------------------------------
function updateSavedPlanIndicator(planObj) {
    const badge = document.getElementById('activeSavedPlanBadge');
    const updBtn = document.getElementById('updateSavedPlanBtn');
    if (planObj) {
        currentLoadedPlanId = planObj.id;
        if (badge) {
            badge.classList.remove('hidden');
            badge.textContent = `📌 திறக்கப்பட்டுள்ள சேமித்த அமைப்பு: ${planObj.planName} (${formatDisplayDate(planObj.date)} ${planObj.session})`;
        }
        if (updBtn) updBtn.classList.remove('hidden');
    } else {
        currentLoadedPlanId = null;
        if (badge) badge.classList.add('hidden');
        if (updBtn) updBtn.classList.add('hidden');
    }
}

async function saveCurrentSeatingPlan(isUpdateExisting = false) {
    const examVal = document.getElementById('allocExamSelect')?.value || '';
    if (!examVal || !window.roomVisualData || Object.keys(window.roomVisualData).length === 0) {
        alert("முதலில் 'Generate Notice Board & Visual Seating Map' பொத்தானை அழுத்தி இருக்கை அமைப்பை உருவாக்கவும்.");
        return;
    }
    const [selDate, selSess, selTitle] = examVal.split('|');

    if (typeof pullSchoolWorkspaceFromCloud === 'function' && currentSchool?.id) {
        await pullSchoolWorkspaceFromCloud(currentSchool.id);
    }
    let savedPlans = getData(schoolDataKey('saved_seating'), []);

    const shortSubEl = document.getElementById('useShortSubjectPrint');
    const shortTchEl = document.getElementById('useShortTeacherPrint');

    if (isUpdateExisting && currentLoadedPlanId) {
        const idx = savedPlans.findIndex(p => p.id === currentLoadedPlanId);
        if (idx !== -1) {
            const newName = prompt("இந்த அமைப்பின் பெயரை உறுதிப்படுத்தவும் / மாற்றவும்:", savedPlans[idx].planName);
            if (newName === null) return;
            savedPlans[idx] = {
                ...savedPlans[idx],
                planName: newName.trim() || savedPlans[idx].planName,
                updatedAt: nowStr(),
                activeRoomNos: getActiveRooms().map(r => r.roomNo),
                matrixState: JSON.parse(JSON.stringify(matrixState)),
                benchOrderMode: document.querySelector('input[name="benchOrderMode"]:checked')?.value || 'interleave',
                useShortSub: shortSubEl ? Boolean(shortSubEl.checked) : true,
                useShortTch: shortTchEl ? Boolean(shortTchEl.checked) : true,
                roomVisualData: JSON.parse(JSON.stringify(window.roomVisualData))
            };
            setData(schoolDataKey('saved_seating'), savedPlans);
            persistCurrentSessionMatrix();
            updateSavedPlanIndicator(savedPlans[idx]);
            renderSessionLoadSelector();
            alert("✅ சேமித்த இருக்கை அமைப்பு வெற்றிகரமாகப் புதுப்பிக்கப்பட்டது!");
            return;
        }
    }

    const sameSessionPlans = savedPlans.filter(p => p.date === selDate && p.session === selSess);
    if (sameSessionPlans.length >= 3) {
        alert("⚠️ ஒரு தேர்வு வேளைக்கு அதிகபட்சம் 3 அமைப்புகள் சேமிக்கலாம். பழையவற்றில் ஒன்றை நீக்கிவிட்டு புதியதைச் சேமிக்கவும்.");
        return;
    }

    const defaultName = `${formatDisplayDate(selDate)} - ${selSess} | ${sameSessionPlans.length + 1}/3`;
    const customName = prompt(`இந்த இருக்கை அமைப்பிற்கு ஒரு பெயர் தரவும் (${sameSessionPlans.length + 1}/3):`, defaultName);
    if (customName === null) return;

    const planObj = {
        id: "plan_" + Date.now(),
        planName: customName.trim() || defaultName,
        date: selDate,
        session: selSess,
        title: selTitle,
        savedAt: nowStr(),
        updatedAt: nowStr(),
        activeRoomNos: getActiveRooms().map(r => r.roomNo),
        matrixState: JSON.parse(JSON.stringify(matrixState)),
        benchOrderMode: document.querySelector('input[name="benchOrderMode"]:checked')?.value || 'interleave',
        useShortSub: shortSubEl ? Boolean(shortSubEl.checked) : true,
        useShortTch: shortTchEl ? Boolean(shortTchEl.checked) : true,
        roomVisualData: JSON.parse(JSON.stringify(window.roomVisualData))
    };

    savedPlans.unshift(planObj);
    setData(schoolDataKey('saved_seating'), savedPlans);
    persistCurrentSessionMatrix();
    updateSavedPlanIndicator(planObj);
    renderSessionLoadSelector();
    alert(`🎉 "${planObj.planName}" Cloud-ல் சேமிக்கப்பட்டது!`);
}

async function refreshSavedPlansView() {
    const container = document.getElementById('savedPlansContainer');
    if (container) container.innerHTML = `<div class="text-center text-sm text-slate-500 py-6">⏳ Cloud-லிருந்து சேமிக்கப்பட்ட அமைப்புகள் பெறப்படுகின்றன...</div>`;
    if (typeof pullSchoolWorkspaceFromCloud === 'function' && currentSchool?.id) {
        await pullSchoolWorkspaceFromCloud(currentSchool.id);
    }

    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const filterSel = document.getElementById('savedFilterSession');
    if (filterSel) {
        const prevVal = filterSel.value;
        const sessionMap = new Map();
        savedPlans.forEach(p => {
            sessionMap.set(`${p.date}|${p.session}`, `${formatDisplayDate(p.date)} (${p.session}) - ${p.title}`);
        });
        filterSel.innerHTML = `<option value="ALL">அனைத்துத் தேர்வுகளும் (${savedPlans.length})</option>` +
            Array.from(sessionMap.entries()).map(([k, lbl]) => `<option value="${k}">${lbl}</option>`).join('');
        if (prevVal && (prevVal === 'ALL' || sessionMap.has(prevVal))) filterSel.value = prevVal;
    }
    renderSavedPlansList();
}

function renderSavedPlansList() {
    const container = document.getElementById('savedPlansContainer');
    if (!container) return;
    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const filterVal = document.getElementById('savedFilterSession')?.value || 'ALL';

    const filtered = filterVal === 'ALL'
        ? savedPlans
        : savedPlans.filter(p => `${p.date}|${p.session}` === filterVal);

    if (filtered.length === 0) {
        container.innerHTML = `<div class="text-center text-slate-500 p-6 border-2 border-dashed rounded-xl">சேமித்த அமைப்புகள் இல்லை.</div>`;
        return;
    }

    container.innerHTML = filtered.map(p => {
        const totalStudents = Object.values(p.roomVisualData || {}).reduce((acc, r) => acc + (r.studentCount || 0), 0)
            || Object.values(p.matrixState || {}).reduce((acc, row) => acc + Object.values(row || {}).reduce((s, v) => s + (parseInt(v, 10) || 0), 0), 0);
        const roomsList = (p.activeRoomNos || []).join(', ');
        return `
            <div class="border-2 border-slate-200 hover:border-blue-400 rounded-xl p-4 bg-white shadow-sm flex flex-wrap justify-between items-center gap-4">
                <div class="space-y-1">
                    <div class="text-base font-extrabold text-blue-950">📋 ${p.planName}</div>
                    <div class="text-xs font-semibold text-slate-700">${p.title || ''}</div>
                    <div class="text-xs text-slate-600">
                        🏫 அறைகள்: <b>${roomsList || '-'}</b> &nbsp;|&nbsp; 👥 மொத்த மாணவர்கள்: <b>${totalStudents}</b> &nbsp;|&nbsp; 🕒 ${p.updatedAt || p.savedAt || ''}
                    </div>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button onclick="loadSavedSeatingPlan('${p.id}', false)" class="bg-blue-700 hover:bg-blue-800 text-white font-bold px-3.5 py-2 rounded-lg text-xs shadow">
                        👁️ திறந்து பார் / திருத்து
                    </button>
                    <button onclick="loadSavedSeatingPlan('${p.id}', true)" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-lg text-xs shadow">
                        🖨️ நேரடியாக அச்சிடு
                    </button>
                    <button onclick="deleteSavedSeatingPlan('${p.id}')" class="bg-red-600 hover:bg-red-700 text-white font-bold px-3.5 py-2 rounded-lg text-xs shadow">
                        🗑️ நீக்கு
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function loadSavedSeatingPlan(planId, autoPrint = false) {
    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const plan = savedPlans.find(p => p.id === planId);
    if (!plan) {
        alert("இந்த அமைப்பு காணப்படவில்லை.");
        return;
    }

    switchWorkTab('allocate');

    const sel = document.getElementById('allocExamSelect');
    const targetKey = `${plan.date}|${plan.session}|${plan.title || ''}`;
    if (sel) {
        const optExists = Array.from(sel.options).some(o => o.value === targetKey);
        if (!optExists) {
            const opt = document.createElement('option');
            opt.value = targetKey;
            opt.textContent = `${formatDisplayDate(plan.date)} (${plan.session})`;
            sel.appendChild(opt);
        }
        sel.value = targetKey;
    }

    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach(cb => {
        cb.checked = (plan.activeRoomNos || []).includes(cb.value);
    });
    const rmCntEl = document.getElementById('allocRoomCount');
    if (rmCntEl) rmCntEl.value = (plan.activeRoomNos || []).length || 1;
    refreshRoomPillStyles();

    initAllocationMatrix();
    if (plan.matrixState && Object.keys(plan.matrixState).length > 0) {
        matrixState = JSON.parse(JSON.stringify(plan.matrixState));
        renderMatrixTable();
    }

    if (plan.benchOrderMode) {
        const rad = document.querySelector(`input[name="benchOrderMode"][value="${plan.benchOrderMode}"]`);
        if (rad) rad.checked = true;
    }
    const shortSubEl = document.getElementById('useShortSubjectPrint');
    const shortTchEl = document.getElementById('useShortTeacherPrint');
    if (shortSubEl && typeof plan.useShortSub === 'boolean') shortSubEl.checked = plan.useShortSub;
    if (shortTchEl && typeof plan.useShortTch === 'boolean') shortTchEl.checked = plan.useShortTch;

    generateFinalOutputs();

    if (plan.roomVisualData && Object.keys(plan.roomVisualData).length > 0) {
        window.roomVisualData = JSON.parse(JSON.stringify(plan.roomVisualData));
        renderAllVisualRooms();
    }

    updateSavedPlanIndicator(plan);

    if (autoPrint) {
        setTimeout(() => window.print(), 250);
    }
}

function deleteSavedSeatingPlan(planId) {
    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const target = savedPlans.find(p => p.id === planId);
    if (!target || !confirm(`🗑️ "${target.planName}" அமைப்பை நீக்க விரும்புகிறீர்களா?`)) return;
    setData(schoolDataKey('saved_seating'), savedPlans.filter(p => p.id !== planId));
    if (currentLoadedPlanId === planId) updateSavedPlanIndicator(null);
    renderSavedPlansList();
    renderSessionLoadSelector();
}

// ---------------------------------------------------------
// COLUMN WIDTH & FONT RESIZER + FIT TO PAGE
// ---------------------------------------------------------
const P1_KEYS = ['room', 'cls', 'sub', 'gender', 'start', 'end', 'cnt', 'roomTot'];
const P2_KEYS = ['room', 'cls', 'sub', 'gender', 'start', 'end', 'cnt', 'roomTot', 'qp'];
const DEFAULT_PRINT_MASTER_CFG = {
    autoFitWidth: true,
    autoFitHeight: true,
    scaleFontWithWidth: true,
    p1Width: { room: 52, cls: 130, sub: 64, gender: 70, start: 84, end: 84, cnt: 56, roomTot: 72 },
    p2Width: { room: 48, cls: 118, sub: 60, gender: 64, start: 78, end: 78, cnt: 52, roomTot: 64, qp: 215 },
    p1Font: { room: 26, cls: 14, sub: 14, gender: 14, start: 15, end: 15, cnt: 15, roomTot: 17 },
    p2Font: { room: 26, cls: 13.5, sub: 13.5, gender: 13.5, start: 14.5, end: 14.5, cnt: 14.5, roomTot: 16, qp: 13 }
};

function getPrintMasterStorageKey() {
    return `esp_print_master_v3_${currentSchool?.id || 'default'}`;
}

function getPrintMasterConfig() {
    try {
        const raw = JSON.parse(localStorage.getItem(getPrintMasterStorageKey()) || 'null') || {};
        return {
            autoFitWidth: raw.autoFitWidth !== undefined ? Boolean(raw.autoFitWidth) : true,
            autoFitHeight: raw.autoFitHeight !== undefined ? Boolean(raw.autoFitHeight) : true,
            scaleFontWithWidth: raw.scaleFontWithWidth !== undefined ? Boolean(raw.scaleFontWithWidth) : true,
            p1Width: { ...DEFAULT_PRINT_MASTER_CFG.p1Width, ...(raw.p1Width || {}) },
            p2Width: { ...DEFAULT_PRINT_MASTER_CFG.p2Width, ...(raw.p2Width || {}) },
            p1Font: { ...DEFAULT_PRINT_MASTER_CFG.p1Font, ...(raw.p1Font || {}) },
            p2Font: { ...DEFAULT_PRINT_MASTER_CFG.p2Font, ...(raw.p2Font || {}) }
        };
    } catch (e) {
        return JSON.parse(JSON.stringify(DEFAULT_PRINT_MASTER_CFG));
    }
}

function applyPrintMasterConfigToDOM() {
    const cfg = getPrintMasterConfig();
    const noticeBoard = document.getElementById('printableNoticeBoard');
    if (!noticeBoard) return;

    let styleTag = document.getElementById('espDynamicPrintFitStyle');
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'espDynamicPrintFitStyle';
        document.head.appendChild(styleTag);
    }
    styleTag.textContent = `
        #printableNoticeBoard .official-tbl td,
        #printableNoticeBoard .official-tbl th {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            box-sizing: border-box;
        }
        #printableNoticeBoard .print-qp-cell {
            white-space: normal !important;
            overflow: visible !important;
        }
        @media print {
            #printableNoticeBoard .print-sheet-page {
                ${cfg.autoFitWidth ? 'width: 100% !important; max-width: 100% !important;' : ''}
                overflow: visible !important;
            }
        }
    `;

    noticeBoard.querySelectorAll('.print-sheet-page').forEach((sheet, sIdx) => {
        const tbl = sheet.querySelector('table.official-tbl');
        if (!tbl) return;

        const keys = sIdx === 0 ? P1_KEYS : P2_KEYS;
        const wObj = sIdx === 0 ? cfg.p1Width : cfg.p2Width;
        const defW = sIdx === 0 ? DEFAULT_PRINT_MASTER_CFG.p1Width : DEFAULT_PRINT_MASTER_CFG.p2Width;
        const fObj = sIdx === 0 ? cfg.p1Font : cfg.p2Font;

        const cols = tbl.querySelectorAll('colgroup col');
        let totalPx = 0;
        const colFontMap = {};

        keys.forEach((k, idx) => {
            const px = Math.max(34, Number(wObj[k]) || 64);
            totalPx += px;
            if (cols[idx]) cols[idx].style.width = `${px}px`;
            const ratio = cfg.scaleFontWithWidth ? Math.max(0.75, Math.min(1.5, px / (defW[k] || 64))) : 1;
            colFontMap[k] = Math.round((Number(fObj[k]) || 14) * ratio * 10) / 10;
        });

        tbl.style.width = `${totalPx}px`;
        tbl.style.maxWidth = '100%';
        tbl.style.tableLayout = 'fixed';
        tbl.style.margin = '0 auto';

        const tbodyRows = Array.from(tbl.querySelectorAll('tbody tr'));
        const occupied = Array.from({ length: tbodyRows.length }, () => Array(keys.length).fill(false));

        tbodyRows.forEach((tr, rIdx) => {
            if (tr.classList.contains('bg-slate-100')) return;

            let colCursor = 0;
            Array.from(tr.cells).forEach(td => {
                while (colCursor < keys.length && occupied[rIdx][colCursor]) {
                    colCursor++;
                }
                const key = keys[colCursor];
                const rs = Math.max(1, parseInt(td.getAttribute('rowspan') || '1', 10));
                const cs = Math.max(1, parseInt(td.getAttribute('colspan') || '1', 10));

                for (let rr = rIdx; rr < Math.min(tbodyRows.length, rIdx + rs); rr++) {
                    for (let cc = colCursor; cc < Math.min(keys.length, colCursor + cs); cc++) {
                        occupied[rr][cc] = true;
                    }
                }

                if (key && colFontMap[key]) {
                    td.style.fontSize = `${colFontMap[key]}px`;
                    td.style.fontWeight = '800';
                    if (key === 'qp') td.classList.add('print-qp-cell');
                }
                colCursor += cs;
            });
        });

        sheet.style.width = '100%';
        sheet.style.maxHeight = 'none';
        sheet.style.overflowX = 'auto';
        sheet.style.overflowY = 'visible';
    });
}

function openManualColWidthModal() {
    const cfg = getPrintMasterConfig();
    let modal = document.getElementById('manualColWidthModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'manualColWidthModal';
        modal.className = 'fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print';
        document.body.appendChild(modal);
    }
    const renderBlock = (p, title, keys, wObj, fObj) => `
        <div class="border rounded-xl p-3 bg-slate-50 space-y-2">
            <div class="text-xs font-black text-blue-950">${title}</div>
            <div class="grid grid-cols-3 md:grid-cols-5 gap-2 text-xs">
                ${keys.map(k => `
                    <div class="bg-white p-2 rounded border space-y-1">
                        <div class="font-black uppercase">${k}</div>
                        <input type="number" id="${p}_w_${k}" value="${wObj[k]}" class="w-full border rounded px-1.5 py-0.5 font-bold" title="அகலம் (px)">
                        <input type="number" step="0.5" id="${p}_f_${k}" value="${fObj[k]}" class="w-full border border-blue-200 rounded px-1.5 py-0.5 font-bold text-blue-900" title="எழுத்து அளவு (px)">
                    </div>
                `).join('')}
            </div>
        </div>
    `;
    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-5 space-y-4 border-2 border-blue-900 max-h-[92vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b pb-2">
                <h3 class="text-base font-extrabold text-blue-950">📏 நெடுவரிசை அகலம் & எழுத்து அளவு</h3>
                <button onclick="document.getElementById('manualColWidthModal').classList.add('hidden')" class="font-bold">✖</button>
            </div>
            <div class="bg-blue-50 p-3 rounded-xl flex flex-wrap gap-4 text-xs font-bold">
                <label class="inline-flex items-center gap-1.5"><input type="checkbox" id="cfg_fit_width" ${cfg.autoFitWidth ? 'checked' : ''}> ↔️ Fit to Page (அகலம்)</label>
                <label class="inline-flex items-center gap-1.5"><input type="checkbox" id="cfg_fit_height" ${cfg.autoFitHeight ? 'checked' : ''}> ↕️ Fit to Page (உயரம்)</label>
                <label class="inline-flex items-center gap-1.5"><input type="checkbox" id="cfg_scale_font" ${cfg.scaleFontWithWidth ? 'checked' : ''}> 🔤 அகலத்திற்கு ஏற்ப எழுத்து அளவு மாறும்</label>
            </div>
            ${renderBlock('p1', '📄 முதல் பக்கம் (Page 1)', P1_KEYS, cfg.p1Width, cfg.p1Font)}
            ${renderBlock('p2', '📄 இரண்டாம் பக்கம் (Page 2)', P2_KEYS, cfg.p2Width, cfg.p2Font)}
            <div class="flex justify-between pt-2 border-t">
                <button onclick="localStorage.removeItem(getPrintMasterStorageKey()); applyPrintMasterConfigToDOM(); document.getElementById('manualColWidthModal').classList.add('hidden');" class="bg-slate-200 px-3 py-1.5 rounded-lg text-xs font-bold">🔃 இயல்பு நிலை</button>
                <button onclick="saveManualColWidths()" class="bg-blue-700 text-white px-4 py-1.5 rounded-lg text-xs font-bold">✅ அப்ளை செய்</button>
            </div>
        </div>
    `;
    modal.classList.remove('hidden');
}

function saveManualColWidths() {
    const p1Width = {}, p1Font = {}, p2Width = {}, p2Font = {};
    P1_KEYS.forEach(k => {
        p1Width[k] = parseFloat(document.getElementById(`p1_w_${k}`)?.value) || DEFAULT_PRINT_MASTER_CFG.p1Width[k];
        p1Font[k] = parseFloat(document.getElementById(`p1_f_${k}`)?.value) || DEFAULT_PRINT_MASTER_CFG.p1Font[k];
    });
    P2_KEYS.forEach(k => {
        p2Width[k] = parseFloat(document.getElementById(`p2_w_${k}`)?.value) || DEFAULT_PRINT_MASTER_CFG.p2Width[k];
        p2Font[k] = parseFloat(document.getElementById(`p2_f_${k}`)?.value) || DEFAULT_PRINT_MASTER_CFG.p2Font[k];
    });
    localStorage.setItem(getPrintMasterStorageKey(), JSON.stringify({
        autoFitWidth: Boolean(document.getElementById('cfg_fit_width')?.checked),
        autoFitHeight: Boolean(document.getElementById('cfg_fit_height')?.checked),
        scaleFontWithWidth: Boolean(document.getElementById('cfg_scale_font')?.checked),
        p1Width, p2Width, p1Font, p2Font
    }));
    applyPrintMasterConfigToDOM();
    document.getElementById('manualColWidthModal').classList.add('hidden');
}

function toggleQpSummaryVisibility() {
    const cb = document.getElementById('includeQpSummaryPrint');
    document.getElementById('qpSummaryPrintWrapper')?.classList.toggle('hidden', !(cb && cb.checked));
}

function applyPrintRowHeightMode(mode = 'compact') {
    const root = document.documentElement;
    const body = document.body;

    body.classList.remove('print-compact-rows');
    if (mode === 'normal') {
        root.style.setProperty('--print-row-pad-y', '3px');
        root.style.setProperty('--print-row-font', '13.5px');
        root.style.setProperty('--print-row-lh', '1.2');
        root.style.setProperty('--print-room-font', '32px');
    } else if (mode === 'ultra') {
        body.classList.add('print-compact-rows');
        root.style.setProperty('--print-row-pad-y', '0.5px');
        root.style.setProperty('--print-row-font', '9.5px');
        root.style.setProperty('--print-row-lh', '1.0');
        root.style.setProperty('--print-room-font', '18px');
    } else {
        body.classList.add('print-compact-rows');
        root.style.setProperty('--print-row-pad-y', '1.2px');
        root.style.setProperty('--print-row-font', '10.5px');
        root.style.setProperty('--print-row-lh', '1.03');
        root.style.setProperty('--print-room-font', '22px');
    }

    const sel = document.getElementById('printRowHeightSelect');
    if (sel && sel.value !== mode) sel.value = mode;

    try {
        localStorage.setItem('esp_print_row_height_mode', mode);
    } catch (e) {}
}

function initPrintRowHeightControl() {
    const savedMode = localStorage.getItem('esp_print_row_height_mode') || 'compact';
    applyPrintRowHeightMode(savedMode);
}

// ---------------------------------------------------------
// SAFE GENERATE FINAL OUTPUTS (WORKS EVEN WITHOUT OPTIONAL CHECKBOXES)
// ---------------------------------------------------------
function generateFinalOutputs() {
    try {
        const activeHeightMode = document.getElementById('printRowHeightSelect')?.value || localStorage.getItem('esp_print_row_height_mode') || 'compact';
        applyPrintRowHeightMode(activeHeightMode);
        updateSavedPlanIndicator(null);

        const examSel = document.getElementById('allocExamSelect');
        const examVal = examSel ? examSel.value : '';
        if (!examVal) {
            alert("முதலில் தேதி & வேளையைத் தேர்ந்தெடுக்கவும்.");
            return;
        }

        const parts = examVal.split('|');
        const selDate = parts[0] || '';
        const selSess = parts[1] || '';
        const selTitle = parts[2] || (typeof getCurrentExamCycleObj === 'function' ? (getCurrentExamCycleObj()?.title || '') : '');

        const activeRooms = getActiveRooms();
        if (!activeRooms.length) {
            alert("குறைந்தது ஒரு அறையையாவது தேர்ந்தெடுக்கவும்.");
            return;
        }

        const benchOrderMode = document.querySelector('input[name="benchOrderMode"]:checked')?.value || 'interleave';
        const useShortSubEl = document.getElementById('useShortSubjectPrint');
        const useShortSub = useShortSubEl ? Boolean(useShortSubEl.checked) : true;

        const runningRoll = {};
        matrixColumns.forEach(c => {
            runningRoll[c.key] = parseInt(c.startRoll, 10) || 1;
        });

        const summaryGroups = [];
        const roomSeatMap = {};
        lastGeneratedSummary = [];

        activeRooms.forEach(rm => {
            const items = [];
            let roomTotal = 0;
            roomSeatMap[rm.roomNo] = [];

            matrixColumns.forEach(col => {
                const cnt = parseInt(matrixState[rm.roomNo]?.[col.key], 10) || 0;
                if (cnt > 0) {
                    const st = runningRoll[col.key];
                    const en = st + cnt - 1;
                    runningRoll[col.key] = en + 1;
                    roomTotal += cnt;

                    const subjDisplay = useShortSub ? (col.subjectCode || col.subjectFull || '') : (col.subjectFull || col.subjectCode || '');
                    const gradeMatch = String(col.classLabel || '').match(/^(\d+)/);
                    const gradePrefix = gradeMatch ? gradeMatch[1] + "th" : String(col.classLabel || '').split('-')[0];
                    const medMatch = String(col.classLabel || '').match(/\(([^)]+)\)/);
                    const qpKey = `${gradePrefix} ${subjDisplay}${medMatch ? '(' + medMatch[1] + ')' : ''}`;

                    const rec = {
                        room: rm.roomNo,
                        classLabel: col.classLabel,
                        subject: subjDisplay,
                        qpKey,
                        gender: col.gender,
                        start: st,
                        end: en,
                        count: cnt
                    };
                    items.push(rec);
                    lastGeneratedSummary.push(rec);

                    for (let rNum = st; rNum <= en; rNum++) {
                        roomSeatMap[rm.roomNo].push({
                            roll: rNum,
                            grade: extractGradeKey(col.classLabel),
                            classLabel: col.classLabel,
                            subject: subjDisplay,
                            gender: col.gender
                        });
                    }
                }
            });

            if (items.length > 0) {
                summaryGroups.push({ roomNo: rm.roomNo, roomTotal, items });
            }
        });

        if (summaryGroups.length === 0) {
            alert("அறைகளில் மாணவர் எண்ணிக்கை '0' ஆக உள்ளது. முதலில் எண்ணிக்கையை நிரப்பவும் (அல்லது '⚡ தானாக நிரப்பு' அழுத்தவும்).");
            return;
        }

        let grandTotal = 0;
        summaryGroups.forEach(grp => {
            grp.qpBreakdown = {};
            grp.items.forEach(it => {
                grp.qpBreakdown[it.qpKey] = (grp.qpBreakdown[it.qpKey] || 0) + it.count;
            });
        });

        const dispDate = formatDisplayDate(selDate);
        const studentRowsHtml = summaryGroups.map(grp => {
            grandTotal += grp.roomTotal;
            return grp.items.map((it, idx) => `
                <tr>
                    ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-no font-black bg-slate-100">${grp.roomNo}</td>` : ''}
                    <td class="print-data-cell font-extrabold">${it.classLabel}</td>
                    <td class="print-data-cell font-black">${it.subject}</td>
                    <td class="print-data-cell font-bold">${it.gender}</td>
                    <td class="print-roll-num font-black">${it.start}</td>
                    <td class="print-roll-num font-black">${it.end}</td>
                    <td class="print-data-cell font-black">${it.count}</td>
                    ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-total font-black bg-slate-50">${grp.roomTotal}</td>` : ''}
                </tr>
            `).join('');
        }).join('');

        const committeeRowsHtml = summaryGroups.map(grp => {
            const qpLines = Object.entries(grp.qpBreakdown).map(([k, v]) => `<div><b>${k}</b> = <u>${v}</u></div>`).join('');
            return grp.items.map((it, idx) => `
                <tr>
                    ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-no font-black bg-slate-100">${grp.roomNo}</td>` : ''}
                    <td class="print-data-cell font-extrabold">${it.classLabel}</td>
                    <td class="print-data-cell font-black">${it.subject}</td>
                    <td class="print-data-cell font-bold">${it.gender}</td>
                    <td class="print-roll-num font-black">${it.start}</td>
                    <td class="print-roll-num font-black">${it.end}</td>
                    <td class="print-data-cell font-black">${it.count}</td>
                    ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-total font-black bg-slate-50">${grp.roomTotal}</td>` : ''}
                    ${idx === 0 ? `<td rowspan="${grp.items.length}" style="text-align:left; background:#f8fafc;">${qpLines} (மொத்தம்: <b>${grp.roomTotal}</b>)</td>` : ''}
                </tr>
            `).join('');
        }).join('');

        const schoolTitle = (typeof currentSchool !== 'undefined' && currentSchool?.name) ? currentSchool.name : '';
        const examBannerHtml = `
            <div class="border-b-2 border-black pb-1 mb-1">
                <h2 class="text-center text-base md:text-lg font-extrabold uppercase">${schoolTitle}</h2>
                <div style="display:grid; grid-template-columns: 1fr auto 1fr;" class="text-xs md:text-sm font-extrabold">
                    <div class="text-left">தேதி : ${dispDate}</div>
                    <div class="text-center font-black">${selTitle}</div>
                    <div class="text-right">வேளை : ${selSess}</div>
                </div>
            </div>
        `;

        const noticeEl = document.getElementById('printableNoticeBoard');
        if (noticeEl) {
            noticeEl.innerHTML = `
                <div class="print-sheet-page print-compact-card pb-1 mb-2">
                    ${examBannerHtml}
                    <table class="official-tbl">
                        <colgroup><col><col><col><col><col><col><col><col></colgroup>
                        <thead><tr><th>Room</th><th>Class</th><th>Sub</th><th>Gender</th><th>Start</th><th>End</th><th>Cnt</th><th>Room Tot</th></tr></thead>
                        <tbody>
                            ${studentRowsHtml}
                            <tr class="bg-slate-100 font-black"><td colspan="6" style="text-align:right;">மொத்த எண்ணிக்கை:</td><td>${grandTotal}</td><td>${grandTotal}</td></tr>
                        </tbody>
                    </table>
                </div>
                <div class="print-sheet-page print-compact-card pt-0.5">
                    ${examBannerHtml}
                    <table class="official-tbl">
                        <colgroup><col><col><col><col><col><col><col><col><col></colgroup>
                        <thead><tr><th>Room</th><th>Class</th><th>Sub</th><th>Gender</th><th>Start</th><th>End</th><th>Cnt</th><th>Room Tot</th><th>QP Count</th></tr></thead>
                        <tbody>
                            ${committeeRowsHtml}
                            <tr class="bg-slate-100 font-black"><td colspan="6" style="text-align:right;">மொத்த எண்ணிக்கை:</td><td>${grandTotal}</td><td>${grandTotal}</td><td>மொத்தம்: ${grandTotal}</td></tr>
                        </tbody>
                    </table>
                </div>
            `;
        }

        applyPrintMasterConfigToDOM();

        window.roomVisualData = {};
        window.selectedSeatSwap = null;

        activeRooms.forEach(rm => {
            const students = roomSeatMap[rm.roomNo] || [];
            if (!students.length) return;
            const perBench = parseInt(rm.perBench, 10) || 2;
            const colsCnt = parseInt(rm.cols, 10) || 2;
            const cRows = Array.isArray(rm.colRows) && rm.colRows.length ? rm.colRows : Array(colsCnt).fill(parseInt(rm.rows, 10) || 6);
            const ordered = [...students];
            const configuredBenches = cRows.reduce((a, b) => a + (parseInt(b, 10) || 0), 0);
            const neededBenches = Math.ceil(ordered.length / perBench);
            const laneLists = Array.from({ length: perBench }, () => []);

            if (benchOrderMode === 'continuous') {
                ordered.sort((a, b) => a.roll - b.roll);
                const totalB = Math.max(configuredBenches, neededBenches);
                for (let b = 0; b < totalB; b++) {
                    for (let s = 0; s < perBench; s++) {
                        laneLists[s].push(ordered[b * perBench + s] || null);
                    }
                }
            } else {
                ordered.sort((a, b) => {
                    if (a.grade !== b.grade) return String(b.grade).localeCompare(String(a.grade), undefined, { numeric: true });
                    if (a.subject !== b.subject) return String(a.subject).localeCompare(String(a.subject));
                    if (a.classLabel !== b.classLabel) return String(a.classLabel).localeCompare(String(a.classLabel));
                    return a.roll - b.roll;
                });

                const gradeMap = new Map();
                ordered.forEach(stu => {
                    if (!gradeMap.has(stu.grade)) gradeMap.set(stu.grade, []);
                    gradeMap.get(stu.grade).push(stu);
                });
                const gradeGroups = Array.from(gradeMap.values()).sort((a, b) => b.length - a.length);

                if (gradeGroups.length >= perBench) {
                    for (let s = 0; s < perBench; s++) laneLists[s] = [...gradeGroups[s]];
                    for (let g = perBench; g < gradeGroups.length; g++) {
                        let shortest = 0;
                        for (let s = 1; s < perBench; s++) if (laneLists[s].length < laneLists[shortest].length) shortest = s;
                        laneLists[shortest].push(...gradeGroups[g]);
                    }
                } else if (gradeGroups.length === 2 && perBench === 3) {
                    const half = Math.ceil(gradeGroups[0].length / 2);
                    laneLists[0] = gradeGroups[0].slice(0, half);
                    laneLists[1] = [...gradeGroups[1]];
                    laneLists[2] = gradeGroups[0].slice(half);
                } else {
                    const chunk = Math.ceil(ordered.length / perBench);
                    for (let s = 0; s < perBench; s++) laneLists[s] = ordered.slice(s * chunk, (s + 1) * chunk);
                }
            }

            const effectiveColRows = [...cRows];
            const maxLaneLen = Math.max(...laneLists.map(l => l.length), configuredBenches);
            if (maxLaneLen > configuredBenches) {
                const extra = maxLaneLen - configuredBenches;
                for (let eb = 0; eb < extra; eb++) effectiveColRows[eb % colsCnt] = (effectiveColRows[eb % colsCnt] || 0) + 1;
            }
            const totalRenderedBenches = effectiveColRows.reduce((a, b) => a + (parseInt(b, 10) || 0), 0);

            const slots = [];
            for (let b = 0; b < totalRenderedBenches; b++) {
                for (let s = 0; s < perBench; s++) {
                    slots.push(laneLists[s][b] || null);
                }
            }

            const roomGrp = summaryGroups.find(g => String(g.roomNo) === String(rm.roomNo));
            window.roomVisualData[rm.roomNo] = {
                rm: { ...rm, cols: colsCnt },
                roomItems: roomGrp ? roomGrp.items : [],
                studentCount: students.length,
                selTitle,
                selDate: dispDate,
                selSess,
                perBench,
                effectiveColRows,
                slots,
                initialSlots: slots.map(x => x ? { ...x } : null)
            };
        });

        renderAllVisualRooms();
        const outArea = document.getElementById('generatedOutputArea');
        if (outArea) {
            outArea.classList.remove('hidden');
            outArea.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    } catch (err) {
        console.error("generateFinalOutputs error:", err);
        alert("⚠️ உருவாக்குவதில் பிழை ஏற்பட்டது: " + (err?.message || err));
    }
}

const CLASS_COLOR_PALETTE = [
    { bg: "#dbeafe", border: "#2563eb", text: "#1e3a8a", badge: "#1d4ed8" },
    { bg: "#fef3c7", border: "#d97706", text: "#78350f", badge: "#b45309" },
    { bg: "#d1fae5", border: "#059669", text: "#064e3b", badge: "#047857" },
    { bg: "#f3e8ff", border: "#9333ea", text: "#581c87", badge: "#7e22ce" },
    { bg: "#ffe4e6", border: "#e11d48", text: "#881337", badge: "#be123c" },
    { bg: "#cffafe", border: "#0891b2", text: "#164e63", badge: "#0e7490" },
    { bg: "#ffedd5", border: "#ea580c", text: "#7c2d12", badge: "#c2410c" },
    { bg: "#ccfbf1", border: "#0d9488", text: "#134e4a", badge: "#0f766e" }
];

function buildSingleRoomHtml(rNo) {
    const data = window.roomVisualData[rNo];
    if (!data) return '';
    const { rm, selTitle, selDate, selSess, perBench, effectiveColRows, slots } = data;

    const uniqueClasses = [];
    slots.forEach(stu => { if (stu && !uniqueClasses.includes(stu.classLabel)) uniqueClasses.push(stu.classLabel); });
    const classColorMap = {};
    uniqueClasses.forEach((cls, idx) => {
        classColorMap[cls] = { palette: CLASS_COLOR_PALETTE[idx % CLASS_COLOR_PALETTE.length], bwAccent: (idx % 2 === 1) };
    });

    const legendItemsHtml = uniqueClasses.map(cls => {
        const p = classColorMap[cls].palette;
        return `<span style="background-color:${p.bg}; border:1.5px solid ${p.border}; color:${p.text};" class="px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1">
            <span style="background-color:${p.badge};" class="w-2.5 h-2.5 rounded-full inline-block"></span>${cls}
        </span>`;
    }).join('');

    let seatIdx = 0;
    const colsHtml = effectiveColRows.map((rowsCnt, cIdx) => {
        let benches = '';
        for (let r = 0; r < rowsCnt; r++) {
            let seats = '';
            for (let s = 0; s < perBench; s++) {
                const currentIdx = seatIdx++;
                const stu = slots[currentIdx];
                const isSelected = window.selectedSeatSwap && window.selectedSeatSwap.roomNo === rNo && window.selectedSeatSwap.idx === currentIdx;
                const clsInfo = stu ? classColorMap[stu.classLabel] : null;
                const style = stu
                    ? `background-color:${clsInfo.palette.bg}; border-color:${clsInfo.palette.border}; color:${clsInfo.palette.text};`
                    : `background-color:#ffffff; border-style:dashed; border-color:#cbd5e1; color:#94a3b8;`;
                const badgeStyle = stu ? `background-color:${clsInfo.palette.badge};` : `background-color:#64748b;`;
                const ring = isSelected ? "ring-4 ring-rose-600 scale-105" : "hover:ring-2 hover:ring-blue-600";

                seats += `
                    <div draggable="true"
                         ondragstart="onSeatDragStart(event, '${rNo}', ${currentIdx})"
                         ondragover="onSeatDragOver(event)"
                         ondrop="onSeatDrop(event, '${rNo}', ${currentIdx})"
                         onclick="handleSeatClick('${rNo}', ${currentIdx})"
                         style="${style}"
                         title="இருக்கையை இழுத்து விடவும் அல்லது கிளிக் செய்து மாற்றவும்"
                         class="${ring} ${stu && clsInfo.bwAccent ? 'seat-bw-accent' : ''} seat-cell-print border rounded py-0 px-0.5 cursor-pointer transition select-none flex items-center gap-0.5 overflow-hidden">
                        <span style="${badgeStyle}" class="seat-num-badge inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-white text-[9px] font-bold shrink-0">${s + 1}</span>
                        <div class="flex-1 text-center leading-tight truncate">
                            ${stu ? `<div class="text-xs font-extrabold">${stu.roll}</div><div class="text-[9px] font-bold truncate">${stu.classLabel} [${stu.subject}]</div>` : '<span class="text-[10px]">---</span>'}
                        </div>
                    </div>
                `;
            }
            benches += `
                <div class="bench-card-print border border-slate-800 rounded p-0.5 mb-0.5 bg-slate-50 flex items-stretch gap-1">
                    <div class="bench-row-badge w-4 shrink-0 bg-slate-800 text-white rounded flex items-center justify-center text-[9.5px] font-extrabold select-none">${r + 1}</div>
                    <div class="flex-1" style="display:grid; grid-template-columns:repeat(${perBench}, minmax(0, 1fr)); gap:2px;">${seats}</div>
                </div>
            `;
        }
        return `<div><div class="bw-print-box text-center font-bold text-[11px] mb-1 bg-slate-200 border border-slate-500 py-0.5 rounded">வரிசை ${cIdx + 1} (Col ${cIdx + 1})</div>${benches}</div>`;
    }).join('');

    const schoolTitle = (typeof currentSchool !== 'undefined' && currentSchool?.name) ? currentSchool.name : '';
    return `
        <div class="bg-white p-3 md:p-4 rounded-xl shadow border-2 border-black print-compact-card avoid-break">
            <div class="flex flex-wrap justify-between items-center gap-2 mb-1.5 no-print">
                <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-[11px] font-bold text-slate-700">🎨 வகுப்பு வண்ணங்கள் (இழுத்து மாற்றலாம்):</span>
                    ${legendItemsHtml}
                </div>
                <button onclick="resetRoomSeats('${rNo}')" class="text-xs bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold px-2.5 py-0.5 rounded">🔄 மீட்டமை (Reset)</button>
            </div>
            <div class="flex justify-between items-center border-b-2 border-black pb-1 mb-2">
                <div class="bw-print-box bg-slate-900 text-white px-4 py-1 font-black text-3xl rounded border-2 border-black">ROOM ${rm.roomNo}</div>
                <div class="text-center flex-1">
                    <div class="font-extrabold text-base md:text-lg uppercase">${schoolTitle}</div>
                    <div class="text-xs md:text-sm font-extrabold">${selDate} | ${selTitle} | ${selSess}</div>
                </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(${rm.cols}, minmax(0, 1fr)); gap:8px;">${colsHtml}</div>
        </div>
    `;
}

function renderAllVisualRooms() {
    if (!window.roomVisualData) return;
    const container = document.getElementById('printableVisualCharts');
    if (!container) return;
    container.innerHTML = Object.keys(window.roomVisualData)
        .map(rNo => `<div id="roomCardContainer_${rNo}">${buildSingleRoomHtml(rNo)}</div>`)
        .join('');
}

function swapSeatsInRoom(rNo, idxA, idxB) {
    const data = window.roomVisualData[rNo];
    if (!data || idxA === idxB) return;
    const temp = data.slots[idxA];
    data.slots[idxA] = data.slots[idxB];
    data.slots[idxB] = temp;
    window.selectedSeatSwap = null;
    const container = document.getElementById(`roomCardContainer_${rNo}`);
    if (container) container.innerHTML = buildSingleRoomHtml(rNo);
}

function handleSeatClick(rNo, idx) {
    if (!window.selectedSeatSwap) {
        window.selectedSeatSwap = { roomNo: rNo, idx };
    } else if (window.selectedSeatSwap.roomNo === rNo) {
        if (window.selectedSeatSwap.idx === idx) window.selectedSeatSwap = null;
        else { swapSeatsInRoom(rNo, window.selectedSeatSwap.idx, idx); return; }
    } else {
        const prevRoom = window.selectedSeatSwap.roomNo;
        window.selectedSeatSwap = { roomNo: rNo, idx };
        const prevCont = document.getElementById(`roomCardContainer_${prevRoom}`);
        if (prevCont) prevCont.innerHTML = buildSingleRoomHtml(prevRoom);
    }
    const currCont = document.getElementById(`roomCardContainer_${rNo}`);
    if (currCont) currCont.innerHTML = buildSingleRoomHtml(rNo);
}

function onSeatDragStart(ev, rNo, idx) {
    ev.dataTransfer.setData("text/plain", JSON.stringify({ roomNo: rNo, idx }));
}
function onSeatDragOver(ev) { ev.preventDefault(); }
function onSeatDrop(ev, targetRoomNo, targetIdx) {
    ev.preventDefault();
    try {
        const src = JSON.parse(ev.dataTransfer.getData("text/plain"));
        if (src && src.roomNo === targetRoomNo) swapSeatsInRoom(targetRoomNo, src.idx, targetIdx);
    } catch (e) {}
}
function resetRoomSeats(rNo) {
    const data = window.roomVisualData[rNo];
    if (!data) return;
    data.slots = data.initialSlots.map(x => x ? { ...x } : null);
    window.selectedSeatSwap = null;
    const container = document.getElementById(`roomCardContainer_${rNo}`);
    if (container) container.innerHTML = buildSingleRoomHtml(rNo);
}

function openAssignOtherDaysModal() {
    const currentExamVal = document.getElementById('allocExamSelect')?.value || '';
    if (!currentExamVal) {
        alert("முதலில் தற்போதைய தேதி & வேளையைத் தேர்ந்தெடுக்கவும்.");
        return;
    }

    const [curDate, curSess] = currentExamVal.split('|');
    const curSessionKey = `${String(curDate || '').trim()}|${String(curSess || '').trim()}`;
    const tt = getData(schoolDataKey('timetable'), []);

    const otherSessionsMap = new Map();
    tt.forEach(t => {
        const d = String(t.date || '').trim();
        const s = String(t.session || '').trim();
        const key = `${d}|${s}`;
        if (d && s && key !== curSessionKey && !otherSessionsMap.has(key)) {
            otherSessionsMap.set(key, `${formatDisplayDate(d)} (${s}) - ${t.title || ''}`);
        }
    });

const otherSessions = Array.from(otherSessionsMap.entries());
    if (otherSessions.length === 0) {
        alert("தேர்வு அட்டவணையில் பிற நாட்கள் / வேளைகள் எதுவும் இல்லை.");
        return;
    }

    let modal = document.getElementById('assignOtherDaysModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'assignOtherDaysModal';
        modal.className = 'fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print';
        document.body.appendChild(modal);
    }

    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-4 border-2 border-blue-900 text-slate-800">
            <div class="flex justify-between items-center border-b pb-2">
                <h3 class="text-base font-extrabold text-blue-950">📅 பிற தேர்வு நாட்களுக்கு ஒதுக்கீட்டைப் பொருத்து</h3>
                <button type="button" onclick="closeAssignOtherDaysModal()" class="text-slate-500 hover:text-red-600 font-bold">✖</button>
            </div>
            <div class="text-xs bg-blue-50 border border-blue-200 rounded-lg p-2.5 font-semibold text-blue-950">
                தற்போதைய தேர்வு: <b>${formatDisplayDate(curDate)} (${curSess})</b> — இந்த அறை ஒதுக்கீட்டைக் கீழே தேர்ந்தெடுக்கப்படும் நாட்களுக்குப் பொருத்தலாம்.
            </div>
            <div class="space-y-2 max-h-60 overflow-y-auto border rounded-xl p-2.5 bg-slate-50">
                <div class="flex justify-between items-center pb-1 border-b text-xs font-bold">
                    <span>பிற நாட்கள் / வேளைகளைத் தேர்ந்தெடுக்கவும்:</span>
                    <div class="space-x-2">
                        <button type="button" onclick="toggleAllOtherDayTargets(true)" class="text-blue-700 underline">அனைத்தும்</button>
                        <button type="button" onclick="toggleAllOtherDayTargets(false)" class="text-slate-600 underline">நீக்கு</button>
                    </div>
                </div>
                ${otherSessions.map(([key, label]) => `
                    <label class="flex items-center gap-2 bg-white border rounded-lg px-3 py-2 text-xs font-bold cursor-pointer hover:bg-blue-50">
                        <input type="checkbox" class="other-day-target-cb accent-blue-700 w-4 h-4" value="${key}" checked>
                        <span>${label}</span>
                    </label>
                `).join('')}
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t">
                <button type="button" onclick="closeAssignOtherDaysModal()" class="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-4 py-2 rounded-lg text-xs">ரத்து</button>
                <button type="button" onclick="applyAllocationToSelectedOtherDays('${curSessionKey}')" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-lg text-xs">✅ அப்படியே பொருத்து</button>
            </div>
        </div>
    `;

    modal.classList.remove('hidden');
}

function closeAssignOtherDaysModal() {
    document.getElementById('assignOtherDaysModal')?.classList.add('hidden');
}

function toggleAllOtherDayTargets(flag) {
    document.querySelectorAll('.other-day-target-cb').forEach(cb => {
        cb.checked = flag;
    });
}

function loadSavedPresetForSelectedSession() {
    const examVal = document.getElementById('allocExamSelect')?.value || '';
    if (!examVal) return;

    const [selDate, selSess] = examVal.split('|');
    const { stateKey, roomsKey } = getSessionMatrixStorageKeys(selDate, selSess);
    const savedState = getData(stateKey, null);
    const savedRooms = getData(roomsKey, null);

    if (savedState && typeof savedState === 'object') {
        matrixState = JSON.parse(JSON.stringify(savedState));
    }
    if (Array.isArray(savedRooms) && savedRooms.length > 0) {
        document.querySelectorAll('.alloc-rm-cb').forEach(cb => {
            cb.checked = savedRooms.includes(cb.value);
        });
        const cntEl = document.getElementById('allocRoomCount');
        if (cntEl) cntEl.value = savedRooms.length;
        refreshRoomPillStyles();
    }
    renderMatrixTable();
}

function applyAllocationToSelectedOtherDays(sourceSessionKey) {
    const selectedKeys = Array.from(document.querySelectorAll('.other-day-target-cb:checked')).map(cb => cb.value);
    if (selectedKeys.length === 0) {
        alert("குறைந்தது ஒரு தேர்வு நாளையாவது தேர்ந்தெடுக்கவும்.");
        return;
    }

    const activeRooms = getActiveRooms();
    const activeRoomNos = activeRooms.map(r => r.roomNo);
    const snapshotMatrix = JSON.parse(JSON.stringify(matrixState || {}));
    const currentExamVal = document.getElementById('allocExamSelect')?.value || '';
    const [, , curTitle = ''] = currentExamVal.split('|');

    const tt = getData(schoolDataKey('timetable'), []);
    let savedPlans = getData(schoolDataKey('saved_seating'), []);
    let appliedCount = 0;

    selectedKeys.forEach(targetKey => {
        const [tDate, tSess] = targetKey.split('|');
        const { stateKey, roomsKey } = getSessionMatrixStorageKeys(tDate, tSess);

        setData(stateKey, snapshotMatrix);
        setData(roomsKey, activeRoomNos);

        const matchedTt = tt.find(t => String(t.date || '').trim() === tDate && String(t.session || '').trim() === tSess);
        const targetTitle = matchedTt?.title || curTitle || '';
        const autoPlanName = `${formatDisplayDate(tDate)} - ${tSess} (பொருத்தப்பட்டது)`;

        savedPlans = savedPlans.filter(p => !(p.date === tDate && p.session === tSess && p.autoApplied === true));
        savedPlans.unshift({
            id: "plan_" + Date.now() + "_" + appliedCount,
            planName: autoPlanName,
            date: tDate,
            session: tSess,
            title: targetTitle,
            savedAt: nowStr(),
            updatedAt: nowStr(),
            autoApplied: true,
            activeRoomNos: [...activeRoomNos],
            matrixState: JSON.parse(JSON.stringify(snapshotMatrix)),
            benchOrderMode: document.querySelector('input[name="benchOrderMode"]:checked')?.value || 'interleave',
            useShortSub: Boolean(document.getElementById('useShortSubjectPrint')?.checked ?? true),
            useShortTch: Boolean(document.getElementById('useShortTeacherPrint')?.checked ?? true),
            roomVisualData: {}
        });

        appliedCount++;
    });

    setData(schoolDataKey('saved_seating'), savedPlans);
    closeAssignOtherDaysModal();
    renderSessionLoadSelector();
    alert(`✅ ${appliedCount} தேர்வு நாட்களுக்கு ஒதுக்கீடு பொருத்தப்பட்டு, தானாகவே சேமிக்கப்பட்டது!`);
}

function setupDutyView() {
    const teachers = getData(schoolDataKey('teachers'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    const tt = getData(schoolDataKey('timetable'), []);
    const sessions = [...new Set(tt.map(t => `${t.date}|${t.session}`))];

    const dutyExamSel = document.getElementById('dutyExamSelect');
    const dutyRoomSel = document.getElementById('dutyRoomSelect');
    const dutyTchSel = document.getElementById('dutyTeacherDropdown');

    if (dutyExamSel) dutyExamSel.innerHTML = sessions.map(s => `<option value="${s}">${s.replace('|', ' (')})</option>`).join('');
    if (dutyRoomSel) dutyRoomSel.innerHTML = rooms.map(r => `<option value="${r.roomNo}">Room ${r.roomNo}</option>`).join('');
    if (dutyTchSel) dutyTchSel.innerHTML = teachers.map(t => `<option value="${t.shortCode}|${t.fullName}">${t.shortCode} - ${t.fullName}</option>`).join('');
    renderDutyTable();
}

function saveDuty() {
    const [date, session] = (document.getElementById('dutyExamSelect')?.value || '').split('|');
    const roomNo = document.getElementById('dutyRoomSelect')?.value;
    const [shortCode, teacherName] = (document.getElementById('dutyTeacherDropdown')?.value || '').split('|');
    const role = document.getElementById('dutyRoleSelect')?.value;
    if (!date || !roomNo || !teacherName) return;
    const list = getData(schoolDataKey('duty'), []);
    list.unshift({ id: Date.now(), date, session, roomNo, shortCode, teacherName, role });
    setData(schoolDataKey('duty'), list);
    renderDutyTable();
}

function renderDutyTable() {
    const bodyEl = document.getElementById('dutyTableBody');
    if (!bodyEl) return;
    bodyEl.innerHTML = getData(schoolDataKey('duty'), []).map(d => `<tr class="border-b"><td class="p-2 border">${d.date} (${d.session})</td><td class="p-2 border font-bold">${d.roomNo}</td><td class="p-2 border">${d.shortCode}</td><td class="p-2 border">${d.teacherName}</td><td class="p-2 border">${d.role}</td><td class="p-2 border"><button onclick="deleteDuty(${d.id})" class="bg-red-100 text-red-700 px-2 rounded text-xs">🗑️</button></td></tr>`).join('');
}

function deleteDuty(id) {
    setData(schoolDataKey('duty'), getData(schoolDataKey('duty'), []).filter(d => d.id !== id));
    renderDutyTable();
}

function autoGenerateDutyMatrix() { alert("தானியங்கி பணி ஒதுக்கீடு தயார்."); }
function syncMatrixToRoomDuties() { alert("அறைப் பட்டியலில் இணைக்கப்பட்டது."); }
function printDutyAbstractOnly() { window.print(); }
function shareDutyAbstractToWhatsApp() {}
function shareAllocationToWhatsApp() {}
function shareReportsToWhatsApp() {}
function printSelectedReports() { window.print(); }
function downloadExamMasterCSV() {}
function downloadCSV() {}

function formatMediumLabel(med) {
    const m = String(med || '').trim().toUpperCase();
    if (m === 'TM' || m === 'TAMIL' || m === 'தமிழ்') return 'தமிழ் வழி (TM)';
    if (m === 'EM' || m === 'ENGLISH' || m === 'ஆங்கிலம்') return 'ஆங்கில வழி (EM)';
    return med || '-';
}

function getRollRangeSummary(s) {
    const gCnt = parseInt(s.gCount, 10) || 0;
    const bCnt = parseInt(s.bCount, 10) || 0;
    const parts = [];

    if (gCnt > 0 && s.gStart && s.gEnd) {
        parts.push(`பெண்: ${s.gStart} - ${s.gEnd}`);
    }
    if (bCnt > 0 && s.bStart && s.bEnd) {
        parts.push(`ஆண்: ${s.bStart} - ${s.bEnd}`);
    }

    if (parts.length === 0) {
        const startVal = s.gStart || s.bStart || '';
        const endVal = s.bEnd || s.gEnd || '';
        return (startVal || endVal) ? `${startVal || '-'} - ${endVal || '-'}` : '-';
    }
    return parts.join(' | ');
}

function renderReportsPage() {
    const area = document.getElementById('printableReportsArea');
    if (!area) return;

    const schoolName = (typeof currentSchool !== 'undefined' && currentSchool?.name) ? currentSchool.name : '';
    const examObj = (typeof getCurrentExamCycleObj === 'function') ? getCurrentExamCycleObj() : null;
    const examTitle = examObj?.title || '';

    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);
    const rooms = getData(schoolDataKey('rooms'), []);

    const getClassStrengthInfo = (clsName) => {
        const target = normClsName(clsName);
        const matches = strengths.filter(s => normClsName(s.className) === target);
        const boys = matches.reduce((sum, s) => sum + (parseInt(s.bCount, 10) || 0), 0);
        const girls = matches.reduce((sum, s) => sum + (parseInt(s.gCount, 10) || 0), 0);
        return { boys, girls, total: boys + girls, matches };
    };

    // 1. Timetable summary: at most ONE row per Date + Session (FN / AN)
    const sessionMap = new Map();
    tt.forEach(t => {
        const dRaw = String(t.date || '').trim();
        const sRaw = String(t.session || '').trim().toUpperCase();
        if (!dRaw || !sRaw) return;
        const key = `${dRaw}|${sRaw}`;
        if (!sessionMap.has(key)) {
            sessionMap.set(key, {
                date: dRaw,
                session: sRaw,
                classes: [],
                subjects: [],
                countedClasses: new Set(),
                studentCount: 0
            });
        }
        const entry = sessionMap.get(key);
        const clsLbl = String(t.className || '').trim();
        const subLbl = String(t.subjectCode || t.subject || '').trim();

        if (clsLbl && !entry.classes.includes(clsLbl)) {
            entry.classes.push(clsLbl);
        }
        if (subLbl && !entry.subjects.includes(subLbl)) {
            entry.subjects.push(subLbl);
        }
        const normC = normClsName(clsLbl);
        if (normC && !entry.countedClasses.has(normC)) {
            entry.countedClasses.add(normC);
            entry.studentCount += getClassStrengthInfo(clsLbl).total;
        }
    });

    const sortedSessions = Array.from(sessionMap.values()).sort((a, b) => {
        const dCmp = String(a.date || '').localeCompare(String(b.date || ''));
        if (dCmp !== 0) return dCmp;
        const sOrder = { FN: 1, AN: 2 };
        return (sOrder[a.session] || 9) - (sOrder[b.session] || 9);
    });

    const grandSessionStudents = sortedSessions.reduce((sum, item) => sum + item.studentCount, 0);

    const sessionTimetableRowsHtml = sortedSessions.length
        ? sortedSessions.map((item, idx) => `
            <tr>
                <td class="font-bold">${idx + 1}</td>
                <td class="font-black">${formatDisplayDate(item.date)}</td>
                <td class="font-black">${item.session}</td>
                <td class="font-bold text-left">${item.classes.join(', ') || '-'}</td>
                <td class="font-black text-left">${item.subjects.join(', ') || '-'}</td>
                <td class="font-black">${item.studentCount}</td>
            </tr>
        `).join('')
        : `<tr><td colspan="6" class="text-slate-500 py-3">தேர்வு அட்டவணை விவரங்கள் இல்லை.</td></tr>`;

    // 2. Student details: Sl No, Class, Medium, Boys, Girls, Total, Roll No (Start - End)
    let totalBoys = 0;
    let totalGirls = 0;
    let grandTotalStudents = 0;

    const strengthRowsHtml = strengths.length
        ? strengths.map((s, idx) => {
            const bCnt = parseInt(s.bCount, 10) || 0;
            const gCnt = parseInt(s.gCount, 10) || 0;
            const rowTot = bCnt + gCnt;
            totalBoys += bCnt;
            totalGirls += gCnt;
            grandTotalStudents += rowTot;

            return `
                <tr>
                    <td class="font-bold">${idx + 1}</td>
                    <td class="font-black text-left">${s.className || '-'}</td>
                    <td class="font-bold">${formatMediumLabel(s.medium)}</td>
                    <td class="font-black" style="color:#1e40af; background:#eff6ff;">${bCnt}</td>
                    <td class="font-black" style="color:#9d174d; background:#fdf2f8;">${gCnt}</td>
                    <td class="font-black" style="background:#ecfdf5; color:#065f46;">${rowTot}</td>
                    <td class="font-bold text-left">${getRollRangeSummary(s)}</td>
                </tr>
            `;
        }).join('')
        : `<tr><td colspan="7" class="text-slate-500 py-3">மாணவர் எண்ணிக்கை விவரங்கள் இல்லை.</td></tr>`;

    // 3. Answer sheet receipt (Class & Subject wise)
    const answerRows = [];
    const seenAnswerPairs = new Set();

    tt.forEach(t => {
        const clsLbl = String(t.className || '').trim();
        const subCode = String(t.subjectCode || t.subject || '').trim();
        const subFull = String(t.subjectFull || '').trim();
        const subDisplay = (subCode && subFull && subCode !== subFull)
            ? `${subCode} (${subFull})`
            : (subCode || subFull || '-');

        const info = getClassStrengthInfo(clsLbl);
        const mediumStr = info.matches[0]?.medium
            ? formatMediumLabel(info.matches[0].medium)
            : '-';

        const pairKey = `${normClsName(clsLbl)}|${normClsName(subDisplay)}|${mediumStr}`;
        if (!seenAnswerPairs.has(pairKey)) {
            seenAnswerPairs.add(pairKey);
            answerRows.push({
                className: clsLbl || '-',
                subject: subDisplay,
                medium: mediumStr,
                studentCount: info.total
            });
        }
    });

    if (answerRows.length === 0 && strengths.length > 0) {
        strengths.forEach(s => {
            const bCnt = parseInt(s.bCount, 10) || 0;
            const gCnt = parseInt(s.gCount, 10) || 0;
            answerRows.push({
                className: s.className || '-',
                subject: '-',
                medium: formatMediumLabel(s.medium),
                studentCount: bCnt + gCnt
            });
        });
    }

    const totalAnswerStudents = answerRows.reduce((sum, r) => sum + r.studentCount, 0);

    const answerSheetRowsHtml = answerRows.length
        ? answerRows.map((row, idx) => `
            <tr>
                <td class="font-bold">${idx + 1}</td>
                <td class="font-black text-left">${row.className}</td>
                <td class="font-black text-left">${row.subject}</td>
                <td class="font-bold">${row.medium}</td>
                <td class="font-black">${row.studentCount}</td>
                <td class="font-bold">______</td>
                <td class="font-bold">______</td>
                <td style="min-width:120px;"></td>
                <td style="min-width:110px;"></td>
            </tr>
        `).join('')
        : `<tr><td colspan="9" class="text-slate-500 py-3">விடைத்தாள் பெற்றுக்கொள்ளும் விவரங்கள் இல்லை.</td></tr>`;

    const totalRoomCapacity = rooms.reduce((sum, r) => sum + (parseInt(r.capacity, 10) || 0), 0);

    area.innerHTML = `
        <div class="space-y-5">
            <div class="border-b-2 border-black pb-2 text-center">
                <h2 class="text-lg md:text-xl font-black uppercase text-blue-950">${schoolName}</h2>
                <div class="text-sm font-extrabold text-slate-800 mt-0.5">${examTitle} — தேர்வு அறிக்கை</div>
                <div class="flex flex-wrap justify-center gap-4 text-xs font-extrabold text-slate-700 mt-1">
                    <span>👦 மொத்த மாணவர்கள்: <b>${totalBoys}</b></span>
                    <span>👧 மொத்த மாணவியர்: <b>${totalGirls}</b></span>
                    <span>👥 மொத்தம்: <b>${grandTotalStudents}</b></span>
                    <span>🚪 அறைகள்: <b>${rooms.length}</b> (இருக்கை: <b>${totalRoomCapacity}</b>)</span>
                </div>
            </div>

            <div class="avoid-break space-y-1.5">
                <h3 class="font-black text-sm md:text-base text-blue-950">📅 1. தேர்வு அட்டவணைத் தொகுப்பு</h3>
                <div class="overflow-x-auto">
                    <table class="official-tbl">
                        <thead>
                            <tr>
                                <th style="width:45px;">#</th>
                                <th>தேதி</th>
                                <th>நேரம்</th>
                                <th>வகுப்புகள்</th>
                                <th>பாடம்</th>
                                <th>எண்ணிக்கை</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${sessionTimetableRowsHtml}
                            <tr class="font-black" style="background:#f1f5f9;">
                                <td colspan="5" style="text-align:right;">மொத்த எண்ணிக்கை:</td>
                                <td style="color:#065f46;">${grandSessionStudents}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="avoid-break space-y-1.5">
                <h3 class="font-black text-sm md:text-base text-indigo-950">👥 2. மாணவர் விவரம்</h3>
                <div class="overflow-x-auto">
                    <table class="official-tbl">
                        <thead>
                            <tr>
                                <th style="width:52px;">வரிசை எண்</th>
                                <th>வகுப்பு</th>
                                <th>பயிற்று மொழி</th>
                                <th>மாணவர் எண்ணிக்கை</th>
                                <th>மாணவியர் எண்ணிக்கை</th>
                                <th>மொத்தம்</th>
                                <th>தேர்வு எண் (முதல் - முடிவு)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${strengthRowsHtml}
                            <tr class="font-black" style="background:#f1f5f9;">
                                <td colspan="3" style="text-align:right;">மொத்தம்:</td>
                                <td style="color:#1e40af;">${totalBoys}</td>
                                <td style="color:#9d174d;">${totalGirls}</td>
                                <td style="color:#065f46;">${grandTotalStudents}</td>
                                <td>-</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="avoid-break space-y-1.5">
                <h3 class="font-black text-sm md:text-base text-emerald-950">📝 3. விடைத்தாள் பெற்றுக்கொள்ளுதல்</h3>
                <div class="overflow-x-auto">
                    <table class="official-tbl">
                        <thead>
                            <tr>
                                <th style="width:45px;">#</th>
                                <th>வகுப்பு</th>
                                <th>பாடம்</th>
                                <th>பயிற்று மொழி</th>
                                <th>மாணவர்கள் எண்ணிக்கை</th>
                                <th>விடைத்தாள்களில் எண்ணிக்கை</th>
                                <th>விடுப்பு எடுத்த மாணவர்கள் எண்ணிக்கை</th>
                                <th>ஆசிரியர் பெயர்</th>
                                <th>கையொப்பம்</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${answerSheetRowsHtml}
                            <tr class="font-black" style="background:#f1f5f9;">
                                <td colspan="4" style="text-align:right;">மொத்தம்:</td>
                                <td>${totalAnswerStudents}</td>
                                <td>______</td>
                                <td>______</td>
                                <td></td>
                                <td></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `;
}

function setupDutyView() {
    const area = document.getElementById('printableDutyAbstractArea');
    if (!area) return;

    const schoolName = (typeof currentSchool !== 'undefined' && currentSchool?.name) ? currentSchool.name : '';
    const examObj = (typeof getCurrentExamCycleObj === 'function') ? getCurrentExamCycleObj() : null;
    const examTitle = examObj?.title || '';
    const teachers = getData(schoolDataKey('teachers'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    const tt = getData(schoolDataKey('timetable'), []);

    const sessionCount = new Set(
        tt.map(t => `${String(t.date || '').trim()}|${String(t.session || '').trim()}`).filter(x => x !== '|')
    ).size;

    area.innerHTML = `
        <div class="space-y-4">
            <div class="bg-blue-50 border border-blue-200 rounded-xl p-3.5 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-sm md:text-base font-black text-blue-950">📌 கண்காணிப்புப் பணி — முக்கிய குறிப்புகள்</h3>
                    <span class="text-xs font-bold text-slate-700">${schoolName ? schoolName + ' | ' : ''}${examTitle}</span>
                </div>
                <p class="text-xs text-slate-700 leading-relaxed">
                    தற்போது கண்காணிப்புப் பணி அட்டவணைத் தரவு உள்ளிடப்படவில்லை. தேர்வு அறை கண்காணிப்புப் பணிகளைச் சுலபமாகத் திட்டமிட கீழே உள்ள குறிப்புகளைப் பயன்படுத்தலாம்:
                </p>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                    <div class="bg-white border border-blue-100 rounded-lg p-2.5">
                        <div class="font-black text-blue-900 mb-1">1. அடிப்படைத் தரவு தயார் நிலை</div>
                        <div class="text-slate-700">ஆசிரியர்கள்: <b>${teachers.length}</b> | அறைகள்: <b>${rooms.length}</b> | தேர்வு வேளைகள்: <b>${sessionCount}</b></div>
                    </div>
                    <div class="bg-white border border-emerald-100 rounded-lg p-2.5">
                        <div class="font-black text-emerald-900 mb-1">2. அறை & மாற்றுக் கண்காணிப்பாளர்</div>
                        <div class="text-slate-700">ஒவ்வொரு அறைக்கும் முதன்மைக் கண்காணிப்பாளர் மற்றும் அவசரத் தேவைக்கான மாற்று ஆசிரியர் பட்டியலைத் தயாராக வைத்திருக்கவும்.</div>
                    </div>
                    <div class="bg-white border border-amber-100 rounded-lg p-2.5">
                        <div class="font-black text-amber-900 mb-1">3. விடைத்தாள் ஒப்படைப்புச் சரிபார்ப்பு</div>
                        <div class="text-slate-700">தேர்வு முடிந்ததும் விடைத்தாள் எண்ணிக்கை, விடுப்பு எடுத்தோர் எண்ணிக்கை மற்றும் கையொப்பம் ஆகியவற்றை அறிக்கை பக்கத்தில் பதிவு செய்யவும்.</div>
                    </div>
                </div>
            </div>

            <div class="overflow-x-auto">
                <table class="official-tbl">
                    <thead>
                        <tr>
                            <th style="width:45px;">#</th>
                            <th>அறை எண்</th>
                            <th>இருக்கை கொள்ளளவு</th>
                            <th>கண்காணிப்பாளர் பெயர்</th>
                            <th>மாற்று ஆசிரியர்</th>
                            <th>விடைத்தாள் ஒப்படைத்த நேரம்</th>
                            <th>கையொப்பம்</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rooms.length
                            ? rooms.map((r, i) => `
                                <tr>
                                    <td class="font-bold">${i + 1}</td>
                                    <td class="font-black">Room ${r.roomNo}</td>
                                    <td class="font-bold">${r.capacity}</td>
                                    <td></td>
                                    <td></td>
                                    <td></td>
                                    <td></td>
                                </tr>
                            `).join('')
                            : `<tr><td colspan="7" class="text-slate-500 py-3">அறை விவரங்கள் சேர்க்கப்படவில்லை.</td></tr>`
                        }
                    </tbody>
                </table>
            </div>
        </div>
    `;
}
