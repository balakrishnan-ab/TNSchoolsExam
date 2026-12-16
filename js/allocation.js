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
    initAllocationMatrix();
}

function toggleAllAllocRooms(flag) {
    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach(cb => cb.checked = flag);
    const cntEl = document.getElementById('allocRoomCount');
    if (cntEl) cntEl.value = flag ? cbs.length : 0;
    refreshRoomPillStyles();
    initAllocationMatrix();
}

function applyRoomCountSelection() {
    const count = Math.max(0, parseInt(document.getElementById('allocRoomCount')?.value) || 0);
    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach((cb, i) => cb.checked = (i < count));
    refreshRoomPillStyles();
    initAllocationMatrix();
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

function initAllocationMatrix() {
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

    if (Array.isArray(savedDayRooms) && savedDayRooms.length > 0) {
        document.querySelectorAll('.alloc-rm-cb').forEach(cb => {
            cb.checked = savedDayRooms.includes(cb.value);
        });
        const cntEl = document.getElementById('allocRoomCount');
        if (cntEl) cntEl.value = savedDayRooms.length;
        refreshRoomPillStyles();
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

        // 1. Exact column key match first
        let targetCol = matrixColumns.find(c => c.key === oldKey);

        // 2. Match by classLabel + gender (preserves exact class & section across different subjects)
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

        // 3. Match by strength ID + gender
        if (!targetCol && info.strengthId) {
            targetCol = matrixColumns.find(c => {
                if (usedTargetKeys.has(c.key)) return false;
                const tInfo = extractClassAndGenderFromKey(c.key);
                return tInfo.strengthId === info.strengthId &&
                    (info.gender === 'All' || c.gender === info.gender || c.gender === 'All');
            });
        }

        // 4. Match by subject code + gender
        if (!targetCol && info.subjectCode) {
            targetCol = matrixColumns.find(c =>
                !usedTargetKeys.has(c.key) &&
                String(c.subjectCode || '').toUpperCase() === String(info.subjectCode || '').toUpperCase() &&
                (info.gender === 'All' || c.gender === info.gender || c.gender === 'All')
            );
        }

        // 5. Fallback to matching gender column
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

function renderMatrixTable() {
    const headEl = document.getElementById('matrixHead');
    const bodyEl = document.getElementById('matrixBody');
    if (!headEl || !bodyEl) return;

    const activeRooms = getActiveRooms();
    const girlsCols = matrixColumns.filter(c => c.gender === 'Girls');
    const boysCols = matrixColumns.filter(c => c.gender === 'Boys');
    const allCols = matrixColumns.filter(c => c.gender === 'All');

    const remMap = {};
    matrixColumns.forEach(col => {
        let used = 0;
        activeRooms.forEach(rm => used += (parseInt(matrixState[rm.roomNo]?.[col.key]) || 0));
        remMap[col.key] = col.maxCount - used;
    });

    let groupHeaderHtml = '';
    if (allCols.length > 0) {
        groupHeaderHtml = `<th colspan="${allCols.length}" class="border border-slate-400 p-1.5 bg-indigo-100 text-indigo-950 font-black text-sm">வகுப்பு மொத்தம் (Continuous Roll No)</th>`;
    } else {
        groupHeaderHtml = `
            ${girlsCols.length ? `<th colspan="${girlsCols.length}" class="border border-slate-400 p-1.5 bg-pink-100 text-pink-950 font-black text-sm">Girls (மாணவிகள்)</th>` : ''}
            ${boysCols.length ? `<th colspan="${boysCols.length}" class="border border-slate-400 p-1.5 bg-blue-100 text-blue-950 font-black text-sm">Boys (மாணவர்கள்)</th>` : ''}
        `;
    }

    headEl.innerHTML = `
        <tr class="bg-slate-200 font-bold">
            <th rowspan="3" class="sticky-room-col bg-slate-200 border border-slate-400 px-1.5 py-1 text-sm font-black" style="width:46px; min-width:46px;">Room</th>
            <th rowspan="3" class="border border-slate-400 px-1.5 py-1 text-sm font-black" style="width:48px;">Cap</th>
            <th rowspan="3" class="border border-slate-400 px-1.5 py-1 text-sm font-black" style="width:56px;">Rows</th>
            ${groupHeaderHtml}
            <th rowspan="3" class="sticky-total-col bg-emerald-100 border border-slate-400 px-1.5 py-1 text-sm font-black" style="width:54px; min-width:54px;">Total</th>
        </tr>
        <tr class="bg-amber-100 font-semibold">
            ${matrixColumns.map(c => `
                <th class="border border-slate-400 px-1 py-1.5 text-sm font-black text-slate-950" style="min-width:74px; max-width:90px;">
                    <div class="leading-tight">${c.classLabel}</div>
                    <div class="text-xs font-extrabold text-slate-700">[${c.subjectCode}]</div>
                    <div class="flex justify-center gap-1 mt-1 no-print">
                        <button type="button" onclick="moveMatrixColumn('${c.key}', -1)" title="இடதுபுறம் நகர்த்து" class="bg-white hover:bg-blue-100 border border-slate-300 rounded px-1 text-[11px] font-black text-blue-900">⬅️</button>
                        <button type="button" onclick="moveMatrixColumn('${c.key}', 1)" title="வலதுபுறம் நகர்த்து" class="bg-white hover:bg-blue-100 border border-slate-300 rounded px-1 text-[11px] font-black text-blue-900">➡️</button>
                    </div>
                </th>
            `).join('')}
        </tr>
        <tr class="bg-slate-50 text-xs">
            ${matrixColumns.map(c => {
                const rem = remMap[c.key];
                const badgeCls = rem === 0 ? 'text-emerald-700 font-black text-sm' : (rem < 0 ? 'text-red-600 font-black text-sm' : 'text-amber-900 font-black text-sm');
                return `<th class="border border-slate-400 px-1 py-1"><span class="text-sm font-black text-slate-900">மொ: ${c.maxCount}</span><br><span class="${badgeCls}">மீ: ${rem}</span></th>`;
            }).join('')}
        </tr>
    `;

    bodyEl.innerHTML = activeRooms.map(rm => {
        let rowSum = 0;
        const cells = matrixColumns.map(col => {
            const val = parseInt(matrixState[rm.roomNo]?.[col.key]) || 0;
            rowSum += val;
            return `<td class="border border-slate-400 p-0.5 bg-white">
                <input type="text" inputmode="numeric" pattern="[0-9]*" value="${val}"
                    onfocus="this.select()"
                    onkeydown="if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();}"
                    onwheel="this.blur()"
                    onchange="updateMatrixCell('${rm.roomNo}', '${col.key}', this.value)"
                    class="no-spin w-12 text-center border rounded py-1 px-0.5 font-black text-base ${val > 0 ? 'bg-yellow-50 border-amber-400 text-slate-950' : 'text-slate-500'}">
            </td>`;
        }).join('');

        const cRows = rm.colRows || Array(rm.cols).fill(rm.rows || 6);
        const overCap = rowSum > rm.capacity;
        return `
            <tr>
                <td class="sticky-room-col bg-slate-100 border border-slate-400 px-1.5 py-1 font-black text-base">${rm.roomNo}</td>
                <td class="border border-slate-400 px-1 py-1 font-extrabold bg-white text-sm">${rm.capacity}</td>
                <td class="border border-slate-400 px-1 py-1 text-xs font-bold bg-white whitespace-nowrap">${cRows.join('+')}</td>
                ${cells}
                <td class="sticky-total-col border border-slate-400 px-1.5 py-1 font-black text-base ${overCap ? 'bg-red-200 text-red-900' : 'bg-emerald-50 text-emerald-900'}">
                    ${rowSum}${overCap ? '⚠️' : ''}
                </td>
            </tr>
        `;
    }).join('');
}

function updateMatrixCell(roomNo, colKey, val) {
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
    if (customName === null) return
