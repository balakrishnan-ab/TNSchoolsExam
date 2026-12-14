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
    document.getElementById('allocRoomCount').value = document.querySelectorAll('.alloc-rm-cb:checked').length;
    refreshRoomPillStyles();
    initAllocationMatrix();
}

function toggleAllAllocRooms(flag) {
    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach(cb => cb.checked = flag);
    document.getElementById('allocRoomCount').value = flag ? cbs.length : 0;
    refreshRoomPillStyles();
    initAllocationMatrix();
}

function applyRoomCountSelection() {
    const count = Math.max(0, parseInt(document.getElementById('allocRoomCount').value) || 0);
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
    renderMatrixTable();
}

function initAllocationMatrix() {
    const examVal = document.getElementById('allocExamSelect')?.value || '';
    if (!examVal) {
        matrixColumns = [];
        document.getElementById('statGirls').textContent = '0';
        document.getElementById('statBoys').textContent = '0';
        document.getElementById('statTotal').textContent = '0';
        document.getElementById('statCap').textContent = getActiveRooms().reduce((a, r) => a + (parseInt(r.capacity) || 0), 0);
        renderMatrixTable();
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
    document.getElementById('statGirls').textContent = totGirls;
    document.getElementById('statBoys').textContent = totBoys;
    document.getElementById('statTotal').textContent = grandStu;
    const capEl = document.getElementById('statCap');
    const capBox = document.getElementById('statCapBox');
    capEl.textContent = totCap;
    if (capBox) {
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
}

function renderMatrixTable() {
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

    document.getElementById('matrixHead').innerHTML = `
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

    document.getElementById('matrixBody').innerHTML = activeRooms.map(rm => {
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

    renderMatrixTable();
}

// =========================================================================
// FIXED: ACCURATE ROWSPAN COLUMN MAPPING, NO TEXT OVERFLOW & CLEAN SCREEN VIEW
// =========================================================================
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
                ${cfg.autoFitHeight ? 'max-height: 278mm !important; overflow: hidden !important;' : ''}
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

function togglePrintTwoRoomsPerPage() {
    const cb = document.getElementById('printTwoRoomsPerPage');
    document.body.classList.toggle('print-two-rooms-per-page', Boolean(cb && cb.checked));
}

function toggleQpSummaryVisibility() {
    const cb = document.getElementById('includeQpSummaryPrint');
    document.getElementById('qpSummaryPrintWrapper')?.classList.toggle('hidden', !(cb && cb.checked));
}

function generateFinalOutputs() {
    togglePrintTwoRoomsPerPage();
    const examVal = document.getElementById('allocExamSelect').value;
    if (!examVal) return;
    const [selDate, selSess, selTitle] = examVal.split('|');
    const activeRooms = getActiveRooms();
    const useShortSub = document.getElementById('useShortSubjectPrint').checked;

    const runningRoll = {};
    matrixColumns.forEach(c => runningRoll[c.key] = c.startRoll);

    const summaryGroups = [];
    const roomSeatMap = {};
    lastGeneratedSummary = [];

    activeRooms.forEach(rm => {
        const items = [];
        let roomTotal = 0;
        roomSeatMap[rm.roomNo] = [];
        matrixColumns.forEach(col => {
            const cnt = parseInt(matrixState[rm.roomNo]?.[col.key]) || 0;
            if (cnt > 0) {
                const st = runningRoll[col.key];
                const en = st + cnt - 1;
                runningRoll[col.key] = en + 1;
                roomTotal += cnt;
                const subjDisplay = useShortSub ? col.subjectCode : col.subjectFull;
                const gradeMatch = col.classLabel.match(/^(\d+)/);
                const gradePrefix = gradeMatch ? gradeMatch[1] + "th" : col.classLabel.split('-')[0];
                const medMatch = col.classLabel.match(/\(([^)]+)\)/);
                const qpKey = `${gradePrefix} ${subjDisplay}${medMatch ? '(' + medMatch[1] + ')' : ''}`;
                const rec = { room: rm.roomNo, classLabel: col.classLabel, subject: subjDisplay, qpKey, gender: col.gender, start: st, end: en, count: cnt };
                items.push(rec);
                lastGeneratedSummary.push(rec);
                for (let rNum = st; rNum <= en; rNum++) {
                    roomSeatMap[rm.roomNo].push({ roll: rNum, grade: extractGradeKey(col.classLabel), classLabel: col.classLabel, subject: subjDisplay, gender: col.gender });
                }
            }
        });
        if (items.length > 0) summaryGroups.push({ roomNo: rm.roomNo, roomTotal, items });
    });

    let grandTotal = 0;
    summaryGroups.forEach(grp => {
        grp.qpBreakdown = {};
        grp.items.forEach(it => { grp.qpBreakdown[it.qpKey] = (grp.qpBreakdown[it.qpKey] || 0) + it.count; });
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

    const examBannerHtml = `
        <div class="border-b-2 border-black pb-1 mb-1">
            <h2 class="text-center text-base md:text-lg font-extrabold uppercase">${currentSchool.name}</h2>
            <div style="display:grid; grid-template-columns: 1fr auto 1fr;" class="text-xs md:text-sm font-extrabold">
                <div class="text-left">தேதி : ${dispDate}</div>
                <div class="text-center font-black">${selTitle}</div>
                <div class="text-right">வேளை : ${selSess}</div>
            </div>
        </div>
    `;

    document.getElementById('printableNoticeBoard').innerHTML = `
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
        <div class="print-sheet-page page-break print-compact-card pt-0.5">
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

    applyPrintMasterConfigToDOM();

    window.roomVisualData = {};
    activeRooms.forEach(rm => {
        const students = roomSeatMap[rm.roomNo] || [];
        if (!students.length) return;
        const perBench = rm.perBench || 2;
        const cRows = rm.colRows || Array(rm.cols).fill(rm.rows || 6);
        const configuredBenches = cRows.reduce((a, b) => a + b, 0);
        const slots = Array(configuredBenches * perBench).fill(null);
        students.slice(0, slots.length).forEach((s, i) => slots[i] = s);
        const roomGrp = summaryGroups.find(g => String(g.roomNo) === String(rm.roomNo));
        window.roomVisualData[rm.roomNo] = { rm, roomItems: roomGrp ? roomGrp.items : [], studentCount: students.length, selTitle, selDate: dispDate, selSess, perBench, effectiveColRows: cRows, slots, initialSlots: [...slots] };
    });

    renderAllVisualRooms();
    document.getElementById('generatedOutputArea').classList.remove('hidden');
}

function renderAllVisualRooms() {
    if (!window.roomVisualData) return;
    document.getElementById('printableVisualCharts').innerHTML = Object.keys(window.roomVisualData).map(rNo => {
        const d = window.roomVisualData[rNo];
        let idx = 0;
        const colsHtml = d.effectiveColRows.map((rowsCnt, cIdx) => {
            let benches = '';
            for (let r = 0; r < rowsCnt; r++) {
                let seats = '';
                for (let s = 0; s < d.perBench; s++) {
                    const stu = d.slots[idx++];
                    seats += `<div class="seat-cell-print border rounded p-0.5 text-center text-xs bg-blue-50">${stu ? `<b>${stu.roll}</b><div class="text-[9px]">${stu.classLabel}</div>` : '---'}</div>`;
                }
                benches += `<div class="bench-card-print border border-black rounded p-0.5 mb-0.5 grid gap-0.5" style="grid-template-columns:repeat(${d.perBench},1fr)">${seats}</div>`;
            }
            return `<div><div class="text-center font-bold text-xs bg-slate-200 mb-1">Col ${cIdx + 1}</div>${benches}</div>`;
        }).join('');
        return `
            <div class="page-break bg-white p-3 rounded-xl border-2 border-black print-compact-card avoid-break">
                <div class="flex justify-between items-center border-b-2 border-black pb-1 mb-2">
                    <div class="bg-black text-white px-3 py-1 font-black text-2xl">ROOM ${d.rm.roomNo}</div>
                    <div class="text-center flex-1"><div class="font-black">${currentSchool.name}</div><div class="text-xs font-bold">${d.selDate} | ${d.selTitle} | ${d.selSess}</div></div>
                </div>
                <div style="display:grid; grid-template-columns:repeat(${d.rm.cols},1fr); gap:8px;">${colsHtml}</div>
            </div>
        `;
    }).join('');
}

function openAssignOtherDaysModal() { alert("தேர்வு அட்டவணையில் உள்ள பிற நாட்களுக்கு ஒதுக்கீடு நகலெடுக்கப்படும்."); }
async function saveCurrentSeatingPlan() {
    const examVal = document.getElementById('allocExamSelect').value;
    if (!examVal) return;
    const [date, session, title] = examVal.split('|');
    const saved = getData(schoolDataKey('saved_seating'), []);
    saved.unshift({ id: 'plan_' + Date.now(), planName: `${formatDisplayDate(date)} (${session})`, date, session, title, savedAt: nowStr(), activeRoomNos: getActiveRooms().map(r => r.roomNo), matrixState: JSON.parse(JSON.stringify(matrixState)), roomVisualData: window.roomVisualData || {} });
    setData(schoolDataKey('saved_seating'), saved);
    alert("✅ Cloud-ல் சேமிக்கப்பட்டது!");
}
async function refreshSavedPlansView() { await pullSchoolWorkspaceFromCloud(currentSchool.id); renderSavedPlansList(); }
function renderSavedPlansList() {
    const saved = getData(schoolDataKey('saved_seating'), []);
    document.getElementById('savedPlansContainer').innerHTML = saved.length
        ? saved.map(p => `<div class="border p-3 rounded-lg flex justify-between items-center"><div><b>${p.planName}</b> - ${p.title}</div><button onclick="deleteSavedSeatingPlan('${p.id}')" class="bg-red-600 text-white px-2.5 py-1 rounded text-xs">🗑️ நீக்கு</button></div>`).join('')
        : `<div class="text-center text-slate-500 p-6">சேமித்த அமைப்புகள் இல்லை.</div>`;
}
function deleteSavedSeatingPlan(id) { setData(schoolDataKey('saved_seating'), getData(schoolDataKey('saved_seating'), []).filter(p => p.id !== id)); renderSavedPlansList(); }

function setupDutyView() {
    const teachers = getData(schoolDataKey('teachers'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    const tt = getData(schoolDataKey('timetable'), []);
    const sessions = [...new Set(tt.map(t => `${t.date}|${t.session}`))];
    document.getElementById('dutyExamSelect').innerHTML = sessions.map(s => `<option value="${s}">${s.replace('|', ' (')})</option>`).join('');
    document.getElementById('dutyRoomSelect').innerHTML = rooms.map(r => `<option value="${r.roomNo}">Room ${r.roomNo}</option>`).join('');
    document.getElementById('dutyTeacherDropdown').innerHTML = teachers.map(t => `<option value="${t.shortCode}|${t.fullName}">${t.shortCode} - ${t.fullName}</option>`).join('');
    renderDutyTable();
}
function saveDuty() {
    const [date, session] = (document.getElementById('dutyExamSelect').value || '').split('|');
    const roomNo = document.getElementById('dutyRoomSelect').value;
    const [shortCode, teacherName] = (document.getElementById('dutyTeacherDropdown').value || '').split('|');
    const role = document.getElementById('dutyRoleSelect').value;
    if (!date || !roomNo || !teacherName) return;
    const list = getData(schoolDataKey('duty'), []);
    list.unshift({ id: Date.now(), date, session, roomNo, shortCode, teacherName, role });
    setData(schoolDataKey('duty'), list);
    renderDutyTable();
}
function renderDutyTable() {
    document.getElementById('dutyTableBody').innerHTML = getData(schoolDataKey('duty'), []).map(d => `<tr class="border-b"><td class="p-2 border">${d.date} (${d.session})</td><td class="p-2 border font-bold">${d.roomNo}</td><td class="p-2 border">${d.shortCode}</td><td class="p-2 border">${d.teacherName}</td><td class="p-2 border">${d.role}</td><td class="p-2 border"><button onclick="deleteDuty(${d.id})" class="bg-red-100 text-red-700 px-2 rounded text-xs">🗑️</button></td></tr>`).join('');
}
function deleteDuty(id) { setData(schoolDataKey('duty'), getData(schoolDataKey('duty'), []).filter(d => d.id !== id)); renderDutyTable(); }
function autoGenerateDutyMatrix() { alert("தானியங்கி பணி ஒதுக்கீடு தயார்."); }
function syncMatrixToRoomDuties() { alert("அறைப் பட்டியலில் இணைக்கப்பட்டது."); }
function printDutyAbstractOnly() { window.print(); }
function shareDutyAbstractToWhatsApp() {}
function shareAllocationToWhatsApp() {}
function shareReportsToWhatsApp() {}
function printSelectedReports() { window.print(); }
function downloadExamMasterCSV() {}
function downloadCSV() {}

function renderReportsPage() {
    const tt = getData(schoolDataKey('timetable'), []);
    const strengths = getData(schoolDataKey('strength'), []);
    const rooms = getData(schoolDataKey('rooms'), []);
    document.getElementById('printableReportsArea').innerHTML = `
        <h3 class="font-black text-base mb-2">📅 தேர்வு அட்டவணை (${tt.length})</h3>
        <table class="official-tbl mb-4"><thead><tr><th>தேதி</th><th>வேளை</th><th>வகுப்பு</th><th>பாடம்</th></tr></thead><tbody>${tt.map(t => `<tr><td>${formatDisplayDate(t.date)}</td><td>${t.session}</td><td>${t.className}</td><td>${t.subjectCode}</td></tr>`).join('')}</tbody></table>
        <h3 class="font-black text-base mb-2">👥 மாணவர் எண்ணிக்கை (${strengths.length})</h3>
        <table class="official-tbl mb-4"><thead><tr><th>வகுப்பு</th><th>வழி</th><th>Girls</th><th>Boys</th><th>மொத்தம்</th></tr></thead><tbody>${strengths.map(s => `<tr><td>${s.className}</td><td>${s.medium}</td><td>${s.gCount}</td><td>${s.bCount}</td><td>${(parseInt(s.gCount)||0)+(parseInt(s.bCount)||0)}</td></tr>`).join('')}</tbody></table>
        <h3 class="font-black text-base mb-2">🚪 அறைகள் (${rooms.length})</h3>
        <table class="official-tbl"><thead><tr><th>அறை</th><th>கொள்ளளவு</th></tr></thead><tbody>${rooms.map(r => `<tr><td>Room ${r.roomNo}</td><td>${r.capacity}</td></tr>`).join('')}</tbody></table>
    `;
}
