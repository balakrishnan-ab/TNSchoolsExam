// ---------------------------------------------------------
// PAGE 6 & 7: ROOM ALLOCATION MATRIX, VISUAL SEATING & SAVED PLANS
// ---------------------------------------------------------
let matrixColumns = [];
let matrixState = {};
let lastGeneratedSummary = [];
let currentLoadedPlanId = null;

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
            const fullKey = `${dNorm}|${sNorm}|${t.title || ''}`;
            uniqueSessions.push({ key: fullKey, label: `${formatDisplayDate(dNorm)} (${sNorm})` });
        }
    });

    const sel = document.getElementById('allocExamSelect');
    sel.innerHTML = uniqueSessions.map(u => `<option value="${u.key}">${u.label}</option>`).join('');

    document.getElementById('allocRoomCount').value = Math.min(5, rooms.length || 1);
    document.getElementById('allocRoomCheckboxes').innerHTML = rooms.map((r, idx) => {
        const isChk = idx < 5;
        return `
            <label class="alloc-rm-pill cursor-pointer border px-2.5 py-1 rounded-md text-xs font-bold transition select-none inline-flex items-center gap-1.5 ${isChk ? 'bg-blue-100 border-blue-500 text-blue-950' : 'bg-white border-slate-300 text-slate-600'}">
                <input type="checkbox" class="alloc-rm-cb accent-blue-700" value="${r.roomNo}" ${isChk ? 'checked' : ''} onchange="onRoomCheckboxToggle()">
                <span>Room ${r.roomNo}</span>
                <span class="text-[10px] font-semibold opacity-80">(${r.capacity} | ${r.perBench || 2}/b)</span>
            </label>
        `;
    }).join('');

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
    const checkedCount = document.querySelectorAll('.alloc-rm-cb:checked').length;
    document.getElementById('allocRoomCount').value = checkedCount;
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

function clearAllocationMatrix() {
    const activeRooms = getActiveRooms();
    activeRooms.forEach(rm => {
        matrixState[rm.roomNo] = {};
        matrixColumns.forEach(col => matrixState[rm.roomNo][col.key] = 0);
    });
    renderMatrixTable();
}

function getActiveRooms() {
    const rooms = getData(schoolDataKey('rooms'), []);
    const checkedNos = Array.from(document.querySelectorAll('.alloc-rm-cb:checked')).map(cb => cb.value);
    return rooms.filter(r => checkedNos.includes(r.roomNo));
}

function normClsName(str) {
    return String(str || '').trim().toUpperCase().replace(/\s+/g, '');
}

function extractGradeKey(classLabel) {
    const m = String(classLabel || '').trim().match(/^(\d+)/);
    return m ? m[1] : String(classLabel || '').split('-')[0].trim();
}

function initAllocationMatrix() {
    const examVal = document.getElementById('allocExamSelect').value;
    if (!examVal) return;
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
    const activeRooms = getActiveRooms();
    const ruleEl = document.querySelector('input[name="genderRule"]:checked');
    const rule = ruleEl ? ruleEl.value : 'strict';

    matrixColumns = [];
    let totGirls = 0, totBoys = 0;

    const findMatchingStrengths = (clsName) => {
        const target = normClsName(clsName);
        return strengths.filter(s => normClsName(s.className) === target);
    };

    if (rule === 'continuous') {
        tt.forEach(t => {
            const sCode = t.subjectCode || t.subject;
            const sFull = t.subjectFull || sCode;
            const stList = findMatchingStrengths(t.className);
            stList.forEach(st => {
                const gc = parseInt(st.gCount) || 0;
                const bc = parseInt(st.bCount) || 0;
                totGirls += gc;
                totBoys += bc;
                const combinedTot = gc + bc;
                if (combinedTot > 0) {
                    const firstRoll = gc > 0 ? st.gStart : st.bStart;
                    matrixColumns.push({
                        key: `C_${st.id}_${sCode}`,
                        gender: 'All',
                        classLabel: `${st.className.trim()}(${st.medium})`,
                        subjectCode: sCode,
                        subjectFull: sFull,
                        startRoll: firstRoll,
                        maxCount: combinedTot
                    });
                }
            });
        });
    } else {
        tt.forEach(t => {
            const sCode = t.subjectCode || t.subject;
            const sFull = t.subjectFull || sCode;
            const stList = findMatchingStrengths(t.className);
            stList.forEach(st => {
                const gc = parseInt(st.gCount) || 0;
                if (gc > 0) {
                    totGirls += gc;
                    matrixColumns.push({
                        key: `G_${st.id}_${sCode}`,
                        gender: 'Girls',
                        classLabel: `${st.className.trim()}(${st.medium})`,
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
            const stList = findMatchingStrengths(t.className);
            stList.forEach(st => {
                const bc = parseInt(st.bCount) || 0;
                if (bc > 0) {
                    totBoys += bc;
                    matrixColumns.push({
                        key: `B_${st.id}_${sCode}`,
                        gender: 'Boys',
                        classLabel: `${st.className.trim()}(${st.medium})`,
                        subjectCode: sCode,
                        subjectFull: sFull,
                        startRoll: st.bStart,
                        maxCount: bc
                    });
                }
            });
        });
    }

    const totCap = activeRooms.reduce((acc, r) => acc + r.capacity, 0);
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
            if (matrixState[rm.roomNo][col.key] === undefined) {
                matrixState[rm.roomNo][col.key] = 0;
            }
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
        activeRooms.forEach(rm => used += (parseInt(matrixState[rm.roomNo] && matrixState[rm.roomNo][col.key]) || 0));
        remMap[col.key] = col.maxCount - used;
    });

    let groupHeaderHtml = '';
    if (allCols.length > 0) {
        groupHeaderHtml = `<th colspan="${allCols.length}" class="border border-slate-400 p-1 bg-indigo-100 text-indigo-950 font-extrabold">வகுப்பு மொத்தம் (Continuous Roll No)</th>`;
    } else {
        groupHeaderHtml = `
            ${girlsCols.length ? `<th colspan="${girlsCols.length}" class="border border-slate-400 p-1 bg-pink-100 text-pink-900">Girls (மாணவிகள்)</th>` : ''}
            ${boysCols.length ? `<th colspan="${boysCols.length}" class="border border-slate-400 p-1 bg-blue-100 text-blue-900">Boys (மாணவர்கள்)</th>` : ''}
        `;
    }

    let headHtml = `
        <tr class="bg-slate-200 font-bold">
            <th rowspan="3" class="sticky-room-col bg-slate-200 border border-slate-400 px-1.5 py-1" style="width:42px; min-width:42px;">Room</th>
            <th rowspan="3" class="border border-slate-400 px-1.5 py-1" style="width:46px;">Cap</th>
            <th rowspan="3" class="border border-slate-400 px-1.5 py-1" style="width:54px;">Rows</th>
            ${groupHeaderHtml}
            <th rowspan="3" class="sticky-total-col bg-emerald-100 border border-slate-400 px-1.5 py-1" style="width:50px; min-width:50px;">Total</th>
        </tr>
        <tr class="bg-amber-100 font-semibold">
            ${matrixColumns.map(c => `<th class="border border-slate-400 px-1 py-1" style="min-width:62px; max-width:74px;">${c.classLabel}<br><span class="text-[10px] text-slate-700">[${c.subjectCode}]</span></th>`).join('')}
        </tr>
        <tr class="bg-slate-50 text-[10px]">
            ${matrixColumns.map(c => {
                const rem = remMap[c.key];
                const badgeCls = rem === 0 ? 'text-emerald-700 font-extrabold' : (rem < 0 ? 'text-red-600 font-extrabold' : 'text-amber-800 font-extrabold');
                return `<th class="border border-slate-400 px-1 py-0.5">மொ: ${c.maxCount}<br><span class="${badgeCls}">மீ: ${rem}</span></th>`;
            }).join('')}
        </tr>
    `;
    document.getElementById('matrixHead').innerHTML = headHtml;

    let bodyHtml = activeRooms.map(rm => {
        let rowSum = 0;
        const cells = matrixColumns.map(col => {
            const val = parseInt(matrixState[rm.roomNo] && matrixState[rm.roomNo][col.key]) || 0;
            rowSum += val;
            return `<td class="border border-slate-400 p-0.5 bg-white">
                <input type="text" inputmode="numeric" pattern="[0-9]*" value="${val}"
                    onfocus="this.select()"
                    onkeydown="if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();}"
                    onwheel="this.blur()"
                    onchange="updateMatrixCell('${rm.roomNo}', '${col.key}', this.value)"
                    class="no-spin w-11 text-center border rounded py-0.5 px-0.5 font-extrabold text-xs ${val > 0 ? 'bg-yellow-50 border-amber-400 text-slate-950' : 'text-slate-500'}">
            </td>`;
        }).join('');

        const cRows = rm.colRows || Array(rm.cols).fill(rm.rows || 5);
        const overCap = rowSum > rm.capacity;
        return `
            <tr>
                <td class="sticky-room-col bg-slate-100 border border-slate-400 px-1 py-1 font-black text-xs">${rm.roomNo}</td>
                <td class="border border-slate-400 px-1 py-1 font-semibold bg-white text-[11px]">${rm.capacity}</td>
                <td class="border border-slate-400 px-1 py-1 text-[10px] bg-white whitespace-nowrap">${cRows.join('+')}</td>
                ${cells}
                <td class="sticky-total-col border border-slate-400 px-1 py-1 font-black text-xs ${overCap ? 'bg-red-200 text-red-900' : 'bg-emerald-50 text-emerald-900'}">
                    ${rowSum}${overCap ? '⚠️' : ''}
                </td>
            </tr>
        `;
    }).join('');
    document.getElementById('matrixBody').innerHTML = bodyHtml;
}

function evalMiniExcelCalc(lineNo) {
    const inp = document.getElementById(`excelCalcExpr${lineNo}`);
    const resEl = document.getElementById(`excelCalcRes${lineNo}`);
    if (!inp || !resEl) return;
    let expr = String(inp.value || '').trim();
    if (!expr) { resEl.textContent = '0'; return; }
    if (expr.startsWith('=')) expr = expr.slice(1).trim();
    if (!/^[0-9+\-*/().\s]+$/.test(expr)) { resEl.textContent = 'Err'; return; }
    try {
        const val = Function('"use strict"; return (' + expr + ')')();
        if (typeof val === 'number' && isFinite(val)) {
            resEl.textContent = Number.isInteger(val) ? String(val) : val.toFixed(2);
        } else {
            resEl.textContent = 'Err';
        }
    } catch (e) {
        resEl.textContent = '...';
    }
}

function updateMatrixCell(roomNo, colKey, val) {
    if (!matrixState[roomNo]) matrixState[roomNo] = {};
    matrixState[roomNo][colKey] = parseInt(val) || 0;
    renderMatrixTable();
}

function distributeColsEquallyAcrossRooms(targetRooms, colsList, rem, roomCapRem) {
    if (!targetRooms.length || !colsList.length) return;
    const totalStudents = colsList.reduce((s, c) => s + rem[c.key], 0);
    if (totalStudents <= 0) return;

    const totalCap = targetRooms.reduce((s, rm) => s + roomCapRem[rm.roomNo], 0);
    if (totalCap <= 0) return;

    const equalShare = Math.ceil(totalStudents / targetRooms.length);
    const roomTargetQuota = {};
    let assignedTargetSum = 0;

    targetRooms.forEach(rm => {
        const cap = roomCapRem[rm.roomNo];
        const q = Math.min(cap, equalShare);
        roomTargetQuota[rm.roomNo] = q;
        assignedTargetSum += q;
    });

    let leftoverToAssign = Math.min(totalStudents, totalCap) - assignedTargetSum;
    while (leftoverToAssign > 0) {
        let progressed = false;
        for (const rm of targetRooms) {
            if (leftoverToAssign <= 0) break;
            if (roomTargetQuota[rm.roomNo] < roomCapRem[rm.roomNo]) {
                roomTargetQuota[rm.roomNo] += 1;
                leftoverToAssign -= 1;
                progressed = true;
            }
        }
        if (!progressed) break;
    }

    targetRooms.forEach(rm => {
        const targetForThisRoom = roomTargetQuota[rm.roomNo];
        if (targetForThisRoom <= 0) return;
        const tempCapMap = { [rm.roomNo]: targetForThisRoom };
        fillRoomGradeBalanced(rm, colsList, rem, tempCapMap);
        const actuallyTaken = targetForThisRoom - tempCapMap[rm.roomNo];
        roomCapRem[rm.roomNo] -= actuallyTaken;
    });

    let remAfter = colsList.reduce((s, c) => s + rem[c.key], 0);
    while (remAfter > 0) {
        let anyPlaced = false;
        for (const rm of targetRooms) {
            if (roomCapRem[rm.roomNo] <= 0) continue;
            const c = colsList.find(col => rem[col.key] > 0);
            if (!c) break;
            matrixState[rm.roomNo][c.key] += 1;
            rem[c.key] -= 1;
            roomCapRem[rm.roomNo] -= 1;
            remAfter -= 1;
            anyPlaced = true;
        }
        if (!anyPlaced) break;
    }
}

function fillRoomGradeBalanced(rm, colsList, rem, roomCapRem) {
    if (roomCapRem[rm.roomNo] <= 0) return;
    const activeCols = colsList.filter(c => rem[c.key] > 0);
    if (activeCols.length === 0) return;

    const gradeGroups = {};
    activeCols.forEach(c => {
        const g = extractGradeKey(c.classLabel);
        if (!gradeGroups[g]) gradeGroups[g] = [];
        gradeGroups[g].push(c);
    });
    const grades = Object.keys(gradeGroups);

    const perGradeTarget = Math.ceil(roomCapRem[rm.roomNo] / grades.length);
    grades.forEach(g => {
        let gradeQuota = Math.min(perGradeTarget, roomCapRem[rm.roomNo]);
        if (gradeQuota <= 0) return;

        const subjGroups = {};
        gradeGroups[g].forEach(c => {
            const sub = c.subjectCode || 'SUB';
            if (!subjGroups[sub]) subjGroups[sub] = [];
            subjGroups[sub].push(c);
        });
        const subKeys = Object.keys(subjGroups);
        const perSubjTarget = Math.max(1, Math.ceil(gradeQuota / subKeys.length));

        subKeys.forEach(sub => {
            let subjQuota = Math.min(perSubjTarget, gradeQuota, roomCapRem[rm.roomNo]);
            subjGroups[sub].forEach(c => {
                if (subjQuota <= 0 || gradeQuota <= 0 || roomCapRem[rm.roomNo] <= 0) return;
                const take = Math.min(rem[c.key], subjQuota, gradeQuota, roomCapRem[rm.roomNo]);
                matrixState[rm.roomNo][c.key] += take;
                rem[c.key] -= take;
                roomCapRem[rm.roomNo] -= take;
                gradeQuota -= take;
                subjQuota -= take;
            });
        });

        if (gradeQuota > 0 && roomCapRem[rm.roomNo] > 0) {
            gradeGroups[g].forEach(c => {
                if (gradeQuota <= 0 || roomCapRem[rm.roomNo] <= 0 || rem[c.key] <= 0) return;
                const take = Math.min(rem[c.key], gradeQuota, roomCapRem[rm.roomNo]);
                matrixState[rm.roomNo][c.key] += take;
                rem[c.key] -= take;
                roomCapRem[rm.roomNo] -= take;
                gradeQuota -= take;
            });
        }
    });

    colsList.forEach(c => {
        if (roomCapRem[rm.roomNo] <= 0 || rem[c.key] <= 0) return;
        const take = Math.min(rem[c.key], roomCapRem[rm.roomNo]);
        matrixState[rm.roomNo][c.key] += take;
        rem[c.key] -= take;
        roomCapRem[rm.roomNo] -= take;
    });
}

function autoFillMatrix() {
    const activeRooms = getActiveRooms();
    if (activeRooms.length === 0) return;
    const rule = document.querySelector('input[name="genderRule"]:checked').value;

    activeRooms.forEach(rm => {
        matrixState[rm.roomNo] = {};
        matrixColumns.forEach(col => matrixState[rm.roomNo][col.key] = 0);
    });

    const rem = {};
    matrixColumns.forEach(col => rem[col.key] = col.maxCount);
    const roomCapRem = {};
    activeRooms.forEach(rm => roomCapRem[rm.roomNo] = rm.capacity);

    const girlsCols = matrixColumns.filter(c => c.gender === 'Girls');
    const boysCols = matrixColumns.filter(c => c.gender === 'Boys');

    if (rule === 'strict') {
        const totG = girlsCols.reduce((s, c) => s + rem[c.key], 0);
        const totB = boysCols.reduce((s, c) => s + rem[c.key], 0);
        const totAll = totG + totB;

        if (totAll > 0 && activeRooms.length > 1) {
            let gRoomCount = totG > 0 ? Math.max(1, Math.round((totG / totAll) * activeRooms.length)) : 0;
            if (totB > 0 && gRoomCount >= activeRooms.length) gRoomCount = activeRooms.length - 1;
            if (totG === 0) gRoomCount = 0;

            while (gRoomCount < activeRooms.length - (totB > 0 ? 1 : 0)) {
                const gCap = activeRooms.slice(0, gRoomCount).reduce((s, r) => s + r.capacity, 0);
                if (gCap >= totG) break;
                gRoomCount++;
            }

            const girlsRooms = activeRooms.slice(0, gRoomCount);
            const boysRooms = activeRooms.slice(gRoomCount);
            distributeColsEquallyAcrossRooms(girlsRooms, girlsCols, rem, roomCapRem);
            distributeColsEquallyAcrossRooms(boysRooms, boysCols, rem, roomCapRem);
        } else {
            distributeColsEquallyAcrossRooms(activeRooms, girlsCols, rem, roomCapRem);
            distributeColsEquallyAcrossRooms(activeRooms, boysCols, rem, roomCapRem);
        }
    } else if (rule === 'hybrid') {
        const totG = girlsCols.reduce((s, c) => s + rem[c.key], 0);
        const totB = boysCols.reduce((s, c) => s + rem[c.key], 0);
        const totAll = totG + totB;
        let gRoomCount = (totAll > 0 && totG > 0) ? Math.max(1, Math.round((totG / totAll) * activeRooms.length)) : 0;
        if (totB > 0 && gRoomCount >= activeRooms.length) gRoomCount = Math.max(1, activeRooms.length - 1);

        const girlsRooms = activeRooms.slice(0, gRoomCount);
        const boysRooms = activeRooms.slice(gRoomCount);
        distributeColsEquallyAcrossRooms(girlsRooms, girlsCols, rem, roomCapRem);
        distributeColsEquallyAcrossRooms(boysRooms, boysCols, rem, roomCapRem);
        distributeColsEquallyAcrossRooms(activeRooms, girlsCols, rem, roomCapRem);
        distributeColsEquallyAcrossRooms(activeRooms, boysCols, rem, roomCapRem);
    } else {
        const sortedByRoll = [...matrixColumns].sort((a, b) => a.startRoll - b.startRoll);
        distributeColsEquallyAcrossRooms(activeRooms, sortedByRoll, rem, roomCapRem);
    }

    renderMatrixTable();
}

// ---------------------------------------------------------
// SAVED SEATING PLANS (CLOUD SYNCED, MAX 3 PER DATE+SESSION)
// ---------------------------------------------------------
function toggleQpSummaryVisibility() {
    const cb = document.getElementById('includeQpSummaryPrint');
    const wrap = document.getElementById('qpSummaryPrintWrapper');
    if (cb && wrap) {
        if (cb.checked) wrap.classList.remove('hidden');
        else wrap.classList.add('hidden');
    }
}

function updateSavedPlanIndicator(planObj) {
    const badge = document.getElementById('activeSavedPlanBadge');
    const updBtn = document.getElementById('updateSavedPlanBtn');
    if (planObj) {
        currentLoadedPlanId = planObj.id;
        if (badge) {
            badge.classList.remove('hidden');
            badge.textContent = `📌 தற்போது திறக்கப்பட்டுள்ள சேமித்த அமைப்பு: ${planObj.planName} (${formatDisplayDate(planObj.date)} ${planObj.session})`;
        }
        if (updBtn) updBtn.classList.remove('hidden');
    } else {
        currentLoadedPlanId = null;
        if (badge) badge.classList.add('hidden');
        if (updBtn) updBtn.classList.add('hidden');
    }
}

async function saveCurrentSeatingPlan(isUpdateExisting = false) {
    const examVal = document.getElementById('allocExamSelect').value;
    if (!examVal || !window.roomVisualData || Object.keys(window.roomVisualData).length === 0) {
        alert("முதலில் 'Generate Notice Board & Visual Seating Map' பொத்தானை அழுத்தி இருக்கை அமைப்பை உருவாக்கவும்.");
        return;
    }
    const [selDate, selSess, selTitle] = examVal.split('|');

    await pullSchoolWorkspaceFromCloud(currentSchool.id);
    let savedPlans = getData(schoolDataKey('saved_seating'), []);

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
                benchOrderMode: document.querySelector('input[name="benchOrderMode"]:checked').value,
                useShortSub: document.getElementById('useShortSubjectPrint').checked,
                useShortTch: document.getElementById('useShortTeacherPrint').checked,
                roomVisualData: JSON.parse(JSON.stringify(window.roomVisualData))
            };
            setData(schoolDataKey('saved_seating'), savedPlans);
            updateSavedPlanIndicator(savedPlans[idx]);
            logActivity(currentSchool.id, currentSchool.name, `சேமித்த இருக்கை அமைப்பு புதுப்பிக்கப்பட்டது: ${savedPlans[idx].planName} (${selDate} ${selSess})`);
            alert("✅ சேமித்த இருக்கை அமைப்பு Cloud-ல் வெற்றிகரமாகப் புதுப்பிக்கப்பட்டது!");
            return;
        }
    }

    const sameSessionPlans = savedPlans.filter(p => p.date === selDate && p.session === selSess);
    if (sameSessionPlans.length >= 3) {
        const goSaved = confirm(
            `⚠️ வரம்பு எட்டப்பட்டது (Maximum 3 Saved Versions)!\n\n` +
            `${formatDisplayDate(selDate)} (${selSess}) தேர்வுக்கு ஏற்கனவே 3 இருக்கை அமைப்புகள் சேமிக்கப்பட்டுள்ளன.\n\n` +
            `புதிய அமைப்பைச் சேமிக்க வேண்டுமெனில், 'சேமிக்கப்பட்ட இருக்கை அமைப்புகள்' பக்கத்திற்குச் சென்று பழையவற்றில் ஒன்றை நீக்கிவிட்டு (Delete) எத்தனை முறை வேண்டுமானாலும் சேமித்துக்கொள்ளலாம்.\n\n` +
            `இப்போது 'சேமிக்கப்பட்ட இருக்கை அமைப்புகள்' பக்கத்திற்குச் செல்லலாமா?`
        );
        if (goSaved) switchWorkTab('saved');
        return;
    }

    const defaultName = `${formatDisplayDate(selDate)} - ${selSess} | ${sameSessionPlans.length + 1}/3`;
    const customName = prompt(`இந்த இருக்கை அமைப்பிற்கு ஒரு பெயர் தரவும் (${formatDisplayDate(selDate)} - ${selSess} | ${sameSessionPlans.length + 1}/3):`, defaultName);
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
        benchOrderMode: document.querySelector('input[name="benchOrderMode"]:checked').value,
        useShortSub: document.getElementById('useShortSubjectPrint').checked,
        useShortTch: document.getElementById('useShortTeacherPrint').checked,
        roomVisualData: JSON.parse(JSON.stringify(window.roomVisualData))
    };

    savedPlans.unshift(planObj);
    setData(schoolDataKey('saved_seating'), savedPlans);
    updateSavedPlanIndicator(planObj);
    logActivity(currentSchool.id, currentSchool.name, `புதிய இருக்கை அமைப்பு சேமிக்கப்பட்டது: ${planObj.planName} (${selDate} ${selSess})`);
    alert(`🎉 "${planObj.planName}" Cloud-ல் சேமிக்கப்பட்டது! (${sameSessionPlans.length + 1}/3)\nஇனி பள்ளியிலிருந்தோ அல்லது வேறு எந்தக் கணினியிலிருந்தோ '7️⃣ சேமிக்கப்பட்ட இருக்கை அமைப்புகள்' பக்கத்தில் திறந்து பார்க்கலாம் / திருத்தலாம்.`);
}

async function refreshSavedPlansView() {
    const container = document.getElementById('savedPlansContainer');
    if (container) container.innerHTML = `<div class="text-center text-sm text-slate-500 py-6">⏳ Cloud-லிருந்து சேமிக்கப்பட்ட அமைப்புகள் பெறப்படுகின்றன...</div>`;
    await pullSchoolWorkspaceFromCloud(currentSchool.id);

    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const filterSel = document.getElementById('savedFilterSession');
    if (filterSel) {
        const prevVal = filterSel.value;
        const sessionMap = new Map();
        savedPlans.forEach(p => {
            const k = `${p.date}|${p.session}`;
            sessionMap.set(k, `${formatDisplayDate(p.date)} (${p.session}) - ${p.title}`);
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
    const filterVal = document.getElementById('savedFilterSession') ? document.getElementById('savedFilterSession').value : 'ALL';

    const filtered = filterVal === 'ALL'
        ? savedPlans
        : savedPlans.filter(p => `${p.date}|${p.session}` === filterVal);

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2 bg-slate-50">
                <div class="text-3xl">📭</div>
                <div class="font-bold text-slate-700">இதுவரை எந்த இருக்கை அமைப்பும் சேமிக்கப்படவில்லை</div>
                <p class="text-xs text-slate-500">'6️⃣ அறை ஒதுக்கீடு & வரைபடம்' பக்கத்தில் இருக்கை ஒதுக்கீட்டை உருவாக்கிய பிறகு <b>"💾 புதிய அமைப்பாக Cloud-ல் சேமி"</b> பொத்தானை அழுத்தவும்.</p>
            </div>
        `;
        return;
    }

    const sessionCounts = {};
    savedPlans.forEach(p => {
        const k = `${p.date}|${p.session}`;
        sessionCounts[k] = (sessionCounts[k] || 0) + 1;
    });

    container.innerHTML = filtered.map(p => {
        const sKey = `${p.date}|${p.session}`;
        const cntForSession = sessionCounts[sKey] || 1;
        const totalStudents = Object.values(p.roomVisualData || {}).reduce((acc, r) => acc + (r.studentCount || 0), 0);
        const roomsList = (p.activeRoomNos || []).join(', ');

        return `
            <div class="border-2 border-slate-200 hover:border-blue-400 rounded-xl p-4 bg-white shadow-sm flex flex-wrap justify-between items-center gap-4">
                <div class="space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="text-base font-extrabold text-blue-950">📋 ${p.planName}</span>
                        <span class="text-xs font-bold px-2.5 py-0.5 rounded-full ${cntForSession >= 3 ? 'bg-amber-100 text-amber-900 border border-amber-400' : 'bg-emerald-100 text-emerald-900 border border-emerald-300'}">
                            ${formatDisplayDate(p.date)} (${p.session}) : ${cntForSession} / 3 அமைப்புகள்
                        </span>
                    </div>
                    <div class="text-xs font-semibold text-slate-700">${p.title}</div>
                    <div class="text-xs text-slate-600">
                        🏫 அறைகள்: <b>${roomsList}</b> &nbsp;|&nbsp; 👥 மொத்த மாணவர்கள்: <b>${totalStudents}</b> &nbsp;|&nbsp; 🕒 சேமித்த நேரம்: ${p.updatedAt || p.savedAt}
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
    const targetKey = `${plan.date}|${plan.session}|${plan.title}`;
    if (sel) {
        const optExists = Array.from(sel.options).some(o => o.value === targetKey);
        if (!optExists) {
            const opt = document.createElement('option');
            opt.value = targetKey;
            opt.textContent = `${plan.date} (${plan.session}) - ${plan.title}`;
            sel.appendChild(opt);
        }
        sel.value = targetKey;
    }

    const cbs = document.querySelectorAll('.alloc-rm-cb');
    cbs.forEach(cb => {
        cb.checked = (plan.activeRoomNos || []).includes(cb.value);
    });
    document.getElementById('allocRoomCount').value = (plan.activeRoomNos || []).length || 1;
    refreshRoomPillStyles();

    initAllocationMatrix();
    matrixState = JSON.parse(JSON.stringify(plan.matrixState || {}));
    renderMatrixTable();

    if (plan.benchOrderMode) {
        const rad = document.querySelector(`input[name="benchOrderMode"][value="${plan.benchOrderMode}"]`);
        if (rad) rad.checked = true;
    }
    if (typeof plan.useShortSub === 'boolean') document.getElementById('useShortSubjectPrint').checked = plan.useShortSub;
    if (typeof plan.useShortTch === 'boolean') document.getElementById('useShortTeacherPrint').checked = plan.useShortTch;

    generateFinalOutputs();

    if (plan.roomVisualData && Object.keys(plan.roomVisualData).length > 0) {
        window.roomVisualData = JSON.parse(JSON.stringify(plan.roomVisualData));
        renderAllVisualRooms();
    }

    updateSavedPlanIndicator(plan);
    logActivity(currentSchool.id, currentSchool.name, `சேமித்த அமைப்பு திறக்கப்பட்டது: ${plan.planName} (${plan.date} ${plan.session})`);

    if (autoPrint) {
        setTimeout(() => window.print(), 250);
    }
}

function deleteSavedSeatingPlan(planId) {
    const savedPlans = getData(schoolDataKey('saved_seating'), []);
    const target = savedPlans.find(p => p.id === planId);
    if (!target) return;

    if (!confirm(`🗑️ "${target.planName}" (${formatDisplayDate(target.date)} ${target.session}) என்ற சேமித்த அமைப்பை நீக்க விரும்புகிறீர்களா?`)) {
        return;
    }

    const updated = savedPlans.filter(p => p.id !== planId);
    setData(schoolDataKey('saved_seating'), updated);
    if (currentLoadedPlanId === planId) {
        updateSavedPlanIndicator(null);
    }
    logActivity(currentSchool.id, currentSchool.name, `சேமித்த அமைப்பு நீக்கப்பட்டது: ${target.planName}`);
    renderSavedPlansList();
}

// ---------------------------------------------------------
// GENERATE NOTICE BOARD, EXAM COMMITTEE & VISUAL SEATING MAPS
// ---------------------------------------------------------
function generateFinalOutputs() {
    updateSavedPlanIndicator(null);
    const examVal = document.getElementById('allocExamSelect').value;
    if (!examVal) return;
    const [selDate, selSess, selTitle] = examVal.split('|');
    const activeRooms = getActiveRooms();
    const benchOrderMode = document.querySelector('input[name="benchOrderMode"]:checked').value;
    const useShortSub = document.getElementById('useShortSubjectPrint').checked;
    const useShortTch = document.getElementById('useShortTeacherPrint').checked;

    logActivity(currentSchool.id, currentSchool.name, `அறை ஒதுக்கீடு & வரைபடம் உருவாக்கப்பட்டது (${selDate} ${selSess})`);

    const runningRoll = {};
    matrixColumns.forEach(c => runningRoll[c.key] = c.startRoll);

    const summaryGroups = [];
    const roomSeatMap = {};
    const usedSubjectsMap = new Map();
    lastGeneratedSummary = [];

    activeRooms.forEach(rm => {
        const items = [];
        let roomTotal = 0;
        roomSeatMap[rm.roomNo] = [];

        matrixColumns.forEach(col => {
            const cnt = parseInt(matrixState[rm.roomNo] && matrixState[rm.roomNo][col.key]) || 0;
            if (cnt > 0) {
                const st = runningRoll[col.key];
                const en = st + cnt - 1;
                runningRoll[col.key] = en + 1;
                roomTotal += cnt;
                usedSubjectsMap.set(col.subjectCode, col.subjectFull);

                const subjDisplay = useShortSub ? col.subjectCode : col.subjectFull;
                const gradeMatch = col.classLabel.match(/^(\d+)/);
                const gradePrefix = gradeMatch ? gradeMatch[1] + "th" : col.classLabel.split('-')[0];
                const medMatch = col.classLabel.match(/\(([^)]+)\)/);
                const medLabel = medMatch ? medMatch[1] : "";
                const qpKey = `${gradePrefix} ${subjDisplay}${medLabel ? '(' + medLabel + ')' : ''}`;

                const rec = {
                    room: rm.roomNo,
                    classLabel: col.classLabel,
                    subject: subjDisplay,
                    qpKey: qpKey,
                    gender: col.gender,
                    start: st,
                    end: en,
                    count: cnt
                };
                items.push(rec);
                lastGeneratedSummary.push(rec);

                const gradeKey = extractGradeKey(col.classLabel);
                for (let rNum = st; rNum <= en; rNum++) {
                    roomSeatMap[rm.roomNo].push({
                        roll: rNum,
                        grade: gradeKey,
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

    let grandTotal = 0;
    const allQpKeysSet = new Set();
    summaryGroups.forEach(grp => {
        grp.qpBreakdown = {};
        grp.items.forEach(it => {
            grp.qpBreakdown[it.qpKey] = (grp.qpBreakdown[it.qpKey] || 0) + it.count;
            allQpKeysSet.add(it.qpKey);
        });
    });
    const allQpKeys = Array.from(allQpKeysSet);
    const dispDate = formatDisplayDate(selDate);

    let studentRowsHtml = summaryGroups.map(grp => {
        grandTotal += grp.roomTotal;
        return grp.items.map((it, idx) => `
            <tr>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-no font-black text-slate-950 bg-slate-100" style="font-size:48px; line-height:0.95; width:46px; min-width:46px; padding:1px 2px;">${grp.roomNo}</td>` : ''}
                <td class="print-data-cell font-extrabold text-base">${it.classLabel}</td>
                <td class="print-data-cell font-black text-base">${it.subject}</td>
                <td class="print-data-cell font-bold text-base">${it.gender}</td>
                <td class="print-roll-num font-black text-slate-950" style="font-size:18.5px; letter-spacing:0.3px;">${it.start}</td>
                <td class="print-roll-num font-black text-slate-950" style="font-size:18.5px; letter-spacing:0.3px;">${it.end}</td>
                <td class="print-data-cell font-black text-lg">${it.count}</td>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-total font-black text-slate-950 bg-slate-50" style="font-size:20px; width:50px; min-width:50px; padding:1px 2px;">${grp.roomTotal}</td>` : ''}
            </tr>
        `).join('');
    }).join('');

    let committeeRowsHtml = summaryGroups.map(grp => {
        const qpLines = Object.entries(grp.qpBreakdown)
            .map(([k, v]) => `<div class="whitespace-nowrap"><span class="font-extrabold text-slate-900">${k}</span> = <span class="font-black text-blue-950 underline" style="font-size:1.06em;">${v}</span></div>`)
            .join('');
        const qpWithRoomTotalHtml = `
            <table style="width:100%; border-collapse:collapse; border:none; margin:0; padding:0;">
                <tr>
                    <td style="border:none !important; padding:0 6px 0 0 !important; text-align:left !important; vertical-align:middle !important; background:transparent !important;">
                        ${qpLines}
                    </td>
                    <td style="border:none !important; padding:0 !important; text-align:right !important; vertical-align:middle !important; width:1%; white-space:nowrap; background:transparent !important;">
                        <span style="display:inline-block; border:2.5px solid #000; padding:4px 9px; font-weight:900; font-size:20px; line-height:1; background:#fff; color:#000; text-align:center; min-width:46px;" title="அறை மொத்த வினாத்தாள்கள்">
                            ${grp.roomTotal}
                        </span>
                    </td>
                </tr>
            </table>
        `;
        return grp.items.map((it, idx) => `
            <tr>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-no font-black text-slate-950 bg-slate-100" style="font-size:48px; line-height:0.95; width:44px; min-width:44px; padding:1px 2px;">${grp.roomNo}</td>` : ''}
                <td class="print-data-cell font-extrabold text-base">${it.classLabel}</td>
                <td class="print-data-cell font-black text-base">${it.subject}</td>
                <td class="print-data-cell font-bold text-base">${it.gender}</td>
                <td class="print-roll-num font-black text-slate-950" style="font-size:18.5px; letter-spacing:0.3px;">${it.start}</td>
                <td class="print-roll-num font-black text-slate-950" style="font-size:18.5px; letter-spacing:0.3px;">${it.end}</td>
                <td class="print-data-cell font-black text-lg">${it.count}</td>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-total font-black text-slate-950 bg-slate-50" style="font-size:20px; width:50px; min-width:50px; padding:1px 2px;">${grp.roomTotal}</td>` : ''}
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-qp-box" style="text-align:left; background-color:#f8fafc; font-size:14.5px; line-height:1.18; padding:2px 6px;">${qpWithRoomTotalHtml}</td>` : ''}
            </tr>
        `).join('');
    }).join('');

    const overallQpTotals = {};
    allQpKeys.forEach(k => overallQpTotals[k] = 0);
    let qpMatrixRowsHtml = summaryGroups.map(grp => {
        const cells = allQpKeys.map(k => {
            const v = grp.qpBreakdown[k] || 0;
            overallQpTotals[k] += v;
            return `<td>${v > 0 ? `<b>${v}</b>` : '-'}</td>`;
        }).join('');
        return `<tr><td class="font-bold">Room ${grp.roomNo}</td>${cells}<td class="font-bold bg-slate-100">${grp.roomTotal}</td></tr>`;
    }).join('');

    const includeQpSummary = document.getElementById('includeQpSummaryPrint') ? document.getElementById('includeQpSummaryPrint').checked : false;
    const qpSummaryTableHtml = allQpKeys.length > 0 ? `
        <div id="qpSummaryPrintWrapper" class="${includeQpSummary ? '' : 'hidden'}">
            <h3 class="font-bold text-sm mt-3 mb-1">📦 அறை வாரியான & மொத்த வினாத்தாள் தொகுப்பு (Question Paper Packing Summary - Subject & Medium Wise)</h3>
            <table class="official-tbl">
                <thead>
                    <tr>
                        <th>Room No</th>
                        ${allQpKeys.map(k => `<th>${k}</th>`).join('')}
                        <th>அறை மொத்தம்</th>
                    </tr>
                </thead>
                <tbody>
                    ${qpMatrixRowsHtml}
                    <tr class="bg-slate-200 font-bold">
                        <td>மொத்த வினாத்தாள்கள் (Total QP)</td>
                        ${allQpKeys.map(k => `<td>${overallQpTotals[k]}</td>`).join('')}
                        <td>${grandTotal}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    ` : '';

    let subLegendHtml = '';
    if (useShortSub && usedSubjectsMap.size > 0) {
        const pairs = Array.from(usedSubjectsMap.entries()).map(([code, full]) => `<b>${code}</b> = ${full}`);
        subLegendHtml = `<div class="mt-3 p-2 bg-slate-50 border border-slate-400 text-xs"><b>பாடக் குறியீடுகள் (Subject Abbreviations):</b> ${pairs.join(' &nbsp;|&nbsp; ')}</div>`;
    }

    const duties = getData(schoolDataKey('duty'), []).filter(d => d.date === selDate && d.session === selSess);
    let dutyHtml = '';
    if (duties.length > 0) {
        const usedTeachersMap = new Map();
        duties.forEach(d => {
            if (d.shortCode) usedTeachersMap.set(d.shortCode, d.teacherName);
        });
        let tchLegendHtml = '';
        if (useShortTch && usedTeachersMap.size > 0) {
            const tPairs = Array.from(usedTeachersMap.entries()).map(([code, full]) => `<b>${code}</b> = ${full}`);
            tchLegendHtml = `<div class="mt-2 p-2 bg-slate-50 border border-slate-400 text-xs"><b>ஆசிரியர் குறியீடுகள் (Teacher Abbreviations):</b> ${tPairs.join(' &nbsp;|&nbsp; ')}</div>`;
        }

        dutyHtml = `
            <h3 class="font-bold text-sm mt-5 mb-2">🧑‍🏫 அறை கண்காணிப்பாளர் பணி ஒதுக்கீடு (Invigilator Duty List)</h3>
            <table class="official-tbl">
                <thead>
                    <tr><th>Room No</th><th>ஆசிரியர் (Invigilator)</th><th>பணி (Role)</th><th>கையொப்பம் (Signature)</th></tr>
                </thead>
                <tbody>
                    ${duties.map(d => {
                        const tchLabel = (useShortTch && d.shortCode) ? `<b>${d.shortCode}</b>` : d.teacherName;
                        return `<tr><td class="font-bold">${d.roomNo}</td><td>${tchLabel}</td><td>${d.role}</td><td></td></tr>`;
                    }).join('')}
                </tbody>
            </table>
            ${tchLegendHtml}
        `;
    }

    const examBannerHtml = `
        <div class="border-b-2 border-black pb-1 mb-1.5">
            <h2 class="text-center text-lg md:text-xl font-extrabold uppercase leading-tight">${currentSchool.name}</h2>
            <div style="display:grid; grid-template-columns: 1fr auto 1fr; align-items:center;" class="mt-0.5 text-sm md:text-base font-extrabold text-slate-950">
                <div class="text-left">தேதி : <span class="font-black">${dispDate}</span></div>
                <div class="text-center px-2 font-black text-base md:text-lg">${selTitle}</div>
                <div class="text-right">வேளை : <span class="font-black">${selSess}</span></div>
            </div>
        </div>
    `;

    document.getElementById('printableNoticeBoard').innerHTML = `
        <div class="print-compact-card pb-2 mb-2">
            ${examBannerHtml}
            <table class="official-tbl">
                <thead>
                    <tr>
                        <th style="width:46px; padding:2px;">Room</th>
                        <th>Class</th>
                        <th>Subject</th>
                        <th>Gender</th>
                        <th>Start</th>
                        <th>End</th>
                        <th style="width:44px;">Count</th>
                        <th style="width:52px; padding:2px;">Room<br>Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${studentRowsHtml}
                    <tr class="bg-slate-100 font-black">
                        <td colspan="6" style="text-align:right; font-size:14px;">மொத்த மாணவ, மாணவிகள் எண்ணிக்கை (Grand Total):</td>
                        <td class="print-data-cell text-lg">${grandTotal}</td>
                        <td class="print-room-total text-xl">${grandTotal}</td>
                    </tr>
                </tbody>
            </table>
            ${subLegendHtml}
        </div>

        <div class="page-break print-compact-card pt-0.5">
            ${examBannerHtml}
            <table class="official-tbl">
                <thead>
                    <tr>
                        <th style="width:44px; padding:2px;">Room</th>
                        <th>Class</th>
                        <th>Subject</th>
                        <th>Gender</th>
                        <th>Start</th>
                        <th>End</th>
                        <th style="width:40px;">Cnt</th>
                        <th style="width:48px; padding:2px;">Room<br>Total</th>
                        <th style="background-color:#dbeafe;">வினாத்தாள் விவரம் (QP Count)</th>
                    </tr>
                </thead>
                <tbody>
                    ${committeeRowsHtml}
                    <tr class="bg-slate-100 font-black">
                        <td colspan="6" style="text-align:right; font-size:14px;">மொத்த மாணவ, மாணவிகள் எண்ணிக்கை (Grand Total):</td>
                        <td class="print-data-cell text-lg">${grandTotal}</td>
                        <td class="print-room-total text-xl">${grandTotal}</td>
                        <td class="bg-blue-50 font-black text-base">மொத்தம்: ${grandTotal}</td>
                    </tr>
                </tbody>
            </table>
            ${qpSummaryTableHtml}
            ${subLegendHtml}
            ${dutyHtml}
        </div>
    `;

    window.roomVisualData = {};
    window.selectedSeatSwap = null;

    activeRooms.forEach(rm => {
        const students = roomSeatMap[rm.roomNo] || [];
        if (students.length === 0) return;

        const perBench = rm.perBench || 2;
        const cRows = rm.colRows || Array(rm.cols).fill(rm.rows || 6);
        let ordered = [...students];

        const effectiveColRows = [...cRows];
        const configuredBenches = effectiveColRows.reduce((a, b) => a + b, 0);
        const totalSlots = configuredBenches * perBench;
        let overflowWarningHtml = '';

        const benchGrid = Array.from({ length: configuredBenches }, () => Array(perBench).fill(null));

        if (benchOrderMode === 'continuous') {
            ordered.sort((a, b) => a.roll - b.roll);
            for (let i = 0; i < Math.min(ordered.length, totalSlots); i++) {
                const b = Math.floor(i / perBench);
                const s = i % perBench;
                benchGrid[b][s] = ordered[i];
            }
        } else {
            ordered.sort((a, b) => {
                if (a.grade !== b.grade) return String(b.grade).localeCompare(String(a.grade), undefined, { numeric: true });
                if (a.subject !== b.subject) return String(a.subject).localeCompare(String(b.subject));
                if (a.classLabel !== b.classLabel) return String(a.classLabel).localeCompare(String(b.classLabel));
                return a.roll - b.roll;
            });

            const gradeMap = new Map();
            ordered.forEach(stu => {
                if (!gradeMap.has(stu.grade)) gradeMap.set(stu.grade, []);
                gradeMap.get(stu.grade).push(stu);
            });
            const gradeGroups = Array.from(gradeMap.values()).sort((a, b) => b.length - a.length);

            if (gradeGroups.length === 2 && perBench === 3) {
                const gMajor = gradeGroups[0];
                const gMinor = gradeGroups[1];
                const halfMajor = Math.ceil(gMajor.length / 2);
                const splitGroups = [gMajor.slice(0, halfMajor), gMinor, gMajor.slice(halfMajor)].filter(g => g.length > 0);
                gradeGroups.length = 0;
                gradeGroups.push(...splitGroups);
            } else if (gradeGroups.length === 1) {
                const subjMap = new Map();
                ordered.forEach(stu => {
                    if (!subjMap.has(stu.subject)) subjMap.set(stu.subject, []);
                    subjMap.get(stu.subject).push(stu);
                });
                const subjGroups = Array.from(subjMap.values()).sort((a, b) => b.length - a.length);
                if (subjGroups.length > 1) {
                    gradeGroups.length = 0;
                    gradeGroups.push(...subjGroups);
                }
            }

            const laneCursors = Array(perBench).fill(0);
            const unplacedStudents = [];

            gradeGroups.forEach((grp, gIdx) => {
                let targetLane = gIdx % perBench;
                if (laneCursors[targetLane] >= configuredBenches) {
                    let bestLane = -1;
                    let minUsed = configuredBenches;
                    for (let s = 0; s < perBench; s++) {
                        if (laneCursors[s] < minUsed) {
                            minUsed = laneCursors[s];
                            bestLane = s;
                        }
                    }
                    if (bestLane !== -1) targetLane = bestLane;
                }

                grp.forEach(stu => {
                    if (laneCursors[targetLane] < configuredBenches) {
                        benchGrid[laneCursors[targetLane]][targetLane] = stu;
                        laneCursors[targetLane]++;
                    } else {
                        let fallbackLane = -1;
                        for (let s = 0; s < perBench; s++) {
                            if (laneCursors[s] < configuredBenches) {
                                fallbackLane = s;
                                break;
                            }
                        }
                        if (fallbackLane !== -1) {
                            benchGrid[laneCursors[fallbackLane]][fallbackLane] = stu;
                            laneCursors[fallbackLane]++;
                        } else {
                            unplacedStudents.push(stu);
                        }
                    }
                });
            });

            if (unplacedStudents.length > 0) {
                overflowWarningHtml = `<div class="mb-2 p-1.5 bg-red-50 border border-red-400 text-red-900 text-[11px] rounded text-center font-bold">⚠️ எச்சரிக்கை: அறையின் அதிகபட்ச கொள்ளளவை (${totalSlots}) விட ${unplacedStudents.length} மாணவர்கள் அதிகமாக உள்ளனர்!</div>`;
            }
        }

        const slots = [];
        for (let b = 0; b < configuredBenches; b++) {
            for (let s = 0; s < perBench; s++) {
                slots.push(benchGrid[b][s] || null);
            }
        }

        const roomGrp = summaryGroups.find(g => String(g.roomNo) === String(rm.roomNo));
        window.roomVisualData[rm.roomNo] = {
            rm: rm,
            roomItems: roomGrp ? roomGrp.items : [],
            studentCount: students.length,
            selTitle: selTitle,
            selDate: dispDate,
            selSess: selSess,
            perBench: perBench,
            effectiveColRows: effectiveColRows,
            totalRenderedBenches: configuredBenches,
            overflowWarningHtml: overflowWarningHtml,
            slots: slots,
            initialSlots: slots.map(x => x ? { ...x } : null)
        };
    });

    renderAllVisualRooms();
    document.getElementById('generatedOutputArea').classList.remove('hidden');
    document.getElementById('generatedOutputArea').scrollIntoView({ behavior: 'smooth' });
}

function renderAllVisualRooms() {
    if (!window.roomVisualData) return;
    const roomNos = Object.keys(window.roomVisualData);
    let htmlOut = '';
    roomNos.forEach(rNo => {
        htmlOut += `<div id="roomCardContainer_${rNo}" class="page-break">${buildSingleRoomHtml(rNo)}</div>`;
    });
    document.getElementById('printableVisualCharts').innerHTML = htmlOut;
}

const CLASS_COLOR_PALETTE = [
    { bg: "#dbeafe", border: "#2563eb", text: "#1e3a8a", badge: "#1d4ed8" },
    { bg: "#fef3c7", border: "#d97706", text: "#78350f", badge: "#b45309" },
    { bg: "#d1fae5", border: "#059669", text: "#064e3b", badge: "#047857" },
    { bg: "#f3e8ff", border: "#9333ea", text: "#581c87", badge: "#7e22ce" },
    { bg: "#ffe4e6", border: "#e11d48", text: "#881337", badge: "#be123c" },
    { bg: "#cffafe", border: "#0891b2", text: "#164e63", badge: "#0e7490" },
    { bg: "#ffedd5", border: "#ea580c", text: "#7c2d12", badge: "#c2410c" },
    { bg: "#ccfbf1", border: "#0d9488", text: "#134e4a", badge: "#0f766e" },
    { bg: "#e0e7ff", border: "#4f46e5", text: "#312e81", badge: "#4338ca" },
    { bg: "#ecfccb", border: "#65a30d", text: "#365314", badge: "#4d7c0f" },
    { bg: "#fae8ff", border: "#c026d3", text: "#701a75", badge: "#a21caf" },
    { bg: "#e0f2fe", border: "#0284c7", text: "#0c4a6e", badge: "#0369a1" }
];

function buildSingleRoomHtml(rNo) {
    const data = window.roomVisualData[rNo];
    if (!data) return '';
    const { rm, roomItems, studentCount, selTitle, selDate, selSess, perBench, effectiveColRows, overflowWarningHtml, slots } = data;

    const uniqueClasses = [];
    slots.forEach(stu => {
        if (stu && !uniqueClasses.includes(stu.classLabel)) uniqueClasses.push(stu.classLabel);
    });
    const classColorMap = {};
    uniqueClasses.forEach((cls, idx) => {
        classColorMap[cls] = {
            palette: CLASS_COLOR_PALETTE[idx % CLASS_COLOR_PALETTE.length],
            bwAccent: (idx % 2 === 1)
        };
    });

    const legendItemsHtml = uniqueClasses.map(cls => {
        const p = classColorMap[cls].palette;
        return `<span style="background-color:${p.bg}; border:1.5px solid ${p.border}; color:${p.text};" class="px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1">
            <span style="background-color:${p.badge};" class="w-2.5 h-2.5 rounded-full inline-block"></span>${cls}
        </span>`;
    }).join('');

    let seatIdx = 0;
    let colsHtml = '';

    for (let c = 0; c < rm.cols; c++) {
        const rowsInThisCol = effectiveColRows[c] || 0;
        let benchesHtml = '';
        for (let r = 0; r < rowsInThisCol; r++) {
            let seatsInnerHtml = '';
            for (let s = 0; s < perBench; s++) {
                const currentIdx = seatIdx++;
                const stu = slots[currentIdx];
                const isSelected = window.selectedSeatSwap && window.selectedSeatSwap.roomNo === rNo && window.selectedSeatSwap.idx === currentIdx;
                const clsInfo = stu ? classColorMap[stu.classLabel] : null;
                const inlineSeatStyle = stu
                    ? `background-color:${clsInfo.palette.bg}; border-color:${clsInfo.palette.border}; color:${clsInfo.palette.text};`
                    : `background-color:#ffffff; border-style:dashed; border-color:#cbd5e1; color:#94a3b8;`;
                const badgeStyle = stu ? `background-color:${clsInfo.palette.badge};` : `background-color:#64748b;`;
                const bwAccentCls = (stu && clsInfo.bwAccent) ? 'seat-bw-accent' : '';
                const activeRing = isSelected ? "ring-4 ring-rose-600 scale-105" : "hover:ring-2 hover:ring-blue-600";

                seatsInnerHtml += `
                    <div draggable="true"
                         ondragstart="onSeatDragStart(event, '${rNo}', ${currentIdx})"
                         ondragover="onSeatDragOver(event)"
                         ondrop="onSeatDrop(event, '${rNo}', ${currentIdx})"
                         onclick="handleSeatClick('${rNo}', ${currentIdx})"
                         style="${inlineSeatStyle}"
                         title="இருக்கை ${s + 1}${stu ? ' - ' + stu.classLabel + ' (' + stu.roll + ')' : ''} - மாற்ற கிளிக் செய்யவும் அல்லது இழுத்து விடவும்"
                         class="${activeRing} ${bwAccentCls} seat-cell-print border rounded py-0 px-0.5 cursor-pointer transition select-none flex items-center gap-0.5 overflow-hidden">
                        <span style="${badgeStyle}" class="seat-num-badge inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-white text-[9px] font-bold shrink-0">${s + 1}</span>
                        <div class="flex-1 text-center leading-tight truncate">
                            ${stu ? `<div class="text-xs font-extrabold">${stu.roll}</div><div class="text-[9px] font-bold truncate">${stu.classLabel} [${stu.subject}]</div>` : '<span class="text-[10px]">---</span>'}
                        </div>
                    </div>
                `;
            }
            benchesHtml += `
                <div class="bench-card-print border border-slate-800 rounded p-0.5 mb-0.5 bg-slate-50 flex items-stretch gap-1">
                    <div class="bench-row-badge w-4 shrink-0 bg-slate-800 text-white rounded flex items-center justify-center text-[9.5px] font-extrabold select-none" title="வரிசை / பெஞ்ச் எண் ${r + 1}">
                        ${r + 1}
                    </div>
                    <div class="flex-1" style="display:grid; grid-template-columns: repeat(${perBench}, minmax(0, 1fr)); gap: 2px;">
                        ${seatsInnerHtml}
                    </div>
                </div>
            `;
        }
        colsHtml += `
            <div>
                <div class="bw-print-box text-center font-bold text-[11px] mb-1 bg-slate-200 border border-slate-500 py-0.5 rounded">
                    வரிசை ${c + 1} (Col ${c + 1}: ${rowsInThisCol}×${perBench}=${rowsInThisCol * perBench})
                </div>
                ${benchesHtml}
            </div>
        `;
    }

    return `
        <div class="bg-white p-3 md:p-4 rounded-xl shadow border-2 border-black print-compact-card avoid-break">
            <div class="flex flex-wrap justify-between items-center gap-2 mb-1.5 no-print">
                <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-[11px] font-bold text-slate-700">🎨 வகுப்பு வண்ணங்கள்:</span>
                    ${legendItemsHtml}
                </div>
                <button onclick="resetRoomSeats('${rNo}')" class="text-xs bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold px-2.5 py-0.5 rounded">🔄 மீட்டமை (Reset)</button>
            </div>

            <div class="border-b-2 border-black pb-1 mb-1.5">
                <div class="flex items-center justify-between gap-2">
                    <div class="bw-print-box bg-slate-900 text-white px-4 py-1 rounded border-2 border-black text-center shrink-0">
                        <div class="text-[9px] uppercase font-bold leading-none">ROOM NO</div>
                        <div style="font-size:48px; line-height:0.95;" class="font-black">${rm.roomNo}</div>
                    </div>
                    <div class="flex-1 text-center">
                        <h3 class="font-extrabold text-base md:text-lg leading-tight uppercase">${currentSchool.name}</h3>
                        <div style="display:grid; grid-template-columns: 1fr auto 1fr; align-items:center;" class="mt-0.5 text-xs md:text-sm font-extrabold text-slate-950">
                            <div class="text-left">தேதி : <span class="font-black">${selDate}</span></div>
                            <div class="text-center px-2 font-black">${selTitle}</div>
                            <div class="text-right">வேளை : <span class="font-black">${selSess}</span></div>
                        </div>
                    </div>
                </div>
            </div>

            ${roomItems && roomItems.length > 0 ? `
            <div class="mb-1.5">
                <table class="room-mini-tbl">
                    <thead>
                        <tr>
                            <th>Class</th><th>Subject</th><th>Gender</th><th>Start Roll</th><th>End Roll</th><th>Count</th><th>Room Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${roomItems.map((it, i) => `
                            <tr>
                                <td>${it.classLabel}</td>
                                <td>${it.subject}</td>
                                <td>${it.gender}</td>
                                <td style="font-size:13.5px; font-weight:900;">${it.start}</td>
                                <td style="font-size:13.5px; font-weight:900;">${it.end}</td>
                                <td>${it.count}</td>
                                ${i === 0 ? `<td rowspan="${roomItems.length}" style="font-size:16px; font-weight:900; background-color:#f8fafc;">${studentCount}</td>` : ''}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            ` : ''}

            ${overflowWarningHtml}

            <div class="bw-print-box text-center border border-dashed border-slate-700 py-0.5 mb-2 font-bold text-[11px] bg-slate-100">
                [ கரும்பலகை / ஆசிரியர் மேசை - BLACKBOARD ]
            </div>

            <div style="display:grid; grid-template-columns: repeat(${rm.cols}, minmax(0, 1fr)); gap: 8px;">
                ${colsHtml}
            </div>
        </div>
    `;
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
        window.selectedSeatSwap = { roomNo: rNo, idx: idx };
        const container = document.getElementById(`roomCardContainer_${rNo}`);
        if (container) container.innerHTML = buildSingleRoomHtml(rNo);
    } else if (window.selectedSeatSwap.roomNo === rNo) {
        if (window.selectedSeatSwap.idx === idx) {
            window.selectedSeatSwap = null;
            const container = document.getElementById(`roomCardContainer_${rNo}`);
            if (container) container.innerHTML = buildSingleRoomHtml(rNo);
        } else {
            swapSeatsInRoom(rNo, window.selectedSeatSwap.idx, idx);
        }
    } else {
        const prevRoom = window.selectedSeatSwap.roomNo;
        window.selectedSeatSwap = { roomNo: rNo, idx: idx };
        const prevCont = document.getElementById(`roomCardContainer_${prevRoom}`);
        if (prevCont) prevCont.innerHTML = buildSingleRoomHtml(prevRoom);
        const currCont = document.getElementById(`roomCardContainer_${rNo}`);
        if (currCont) currCont.innerHTML = buildSingleRoomHtml(rNo);
    }
}

function onSeatDragStart(ev, rNo, idx) {
    ev.dataTransfer.setData("text/plain", JSON.stringify({ roomNo: rNo, idx: idx }));
}

function onSeatDragOver(ev) {
    ev.preventDefault();
}

function onSeatDrop(ev, targetRoomNo, targetIdx) {
    ev.preventDefault();
    try {
        const raw = ev.dataTransfer.getData("text/plain");
        const src = JSON.parse(raw);
        if (src && src.roomNo === targetRoomNo) {
            swapSeatsInRoom(targetRoomNo, src.idx, targetIdx);
        }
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

function downloadCSV() {
    if (!lastGeneratedSummary.length) return;
    let csv = "Room,Class,Subject,Gender,Start,End,Count\n";
    lastGeneratedSummary.forEach(r => {
        csv += `${r.room},${r.classLabel},${r.subject},${r.gender},${r.start},${r.end},${r.count}\n`;
    });
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "Exam_Room_Allocation.csv";
    link.click();
}
// =========================================================================
// FIXED: COLUMN REORDERING (12, 10, 8, 6), LARGE FONTS & STRICT MAX GRADES/ROOM
// =========================================================================

function getColOrderStorageKey() {
    const schoolId = (typeof currentSchool !== 'undefined' && currentSchool?.id) ? currentSchool.id : 'default';
    const sessionKey = document.getElementById('allocExamSelect')?.value || 'default';
    return `esp_matrix_col_order_${schoolId}_${sessionKey}`;
}

function getSavedColOrder() {
    try {
        return JSON.parse(localStorage.getItem(getColOrderStorageKey()) || '[]');
    } catch (e) {
        return [];
    }
}

function saveCurrentColOrder() {
    const thead = document.getElementById('matrixHead');
    if (!thead) return;
    const keys = Array.from(thead.querySelectorAll('th[data-col-key]')).map(th => th.dataset.colKey);
    localStorage.setItem(getColOrderStorageKey(), JSON.stringify(keys));
}

window.resetCustomRowOrder = function () {
    localStorage.removeItem(getColOrderStorageKey());
    if (typeof initAllocationMatrix === 'function') {
        initAllocationMatrix();
    }
};

// Extract Grade Level (e.g., "12" from "12-A1(EM)", "10" from "10-A(EM)", "8" from "8-A(EM)")
function extractGradeLevel(label) {
    const clean = String(label || '').trim();
    const match = clean.match(/^(\d+)/);
    return match ? match[1] : clean.split(/[-\s(]/)[0].trim();
}

// Move a class column left (-1) or right (+1) within its gender group
window.moveMatrixClassCol = function (btn, direction) {
    const th = btn.closest('th[data-col-key]');
    if (!th) return;
    const table = document.getElementById('matrixTable');
    const colIndex = th.cellIndex;
    const targetIndex = colIndex + direction;

    // Prevent moving across Room/Cap/Rows or Total columns or across Girls/Boys boundary
    const targetTh = th.parentElement.cells[targetIndex];
    if (!targetTh || !targetTh.dataset.colKey) return;
    if (th.dataset.gender !== targetTh.dataset.gender) return;

    Array.from(table.rows).forEach(row => {
        // Skip top group header row if it uses colspan
        if (row.parentElement.tagName === 'THEAD' && row.rowIndex === 0) return;
        const cells = row.cells;
        if (!cells[colIndex] || !cells[targetIndex]) return;
        if (direction === -1) {
            row.insertBefore(cells[colIndex], cells[targetIndex]);
        } else {
            row.insertBefore(cells[targetIndex], cells[colIndex]);
        }
    });

    saveCurrentColOrder();
};

// Enhance Matrix Header & Cells (Large fonts + Left/Right column reorder buttons)
function enhanceMatrixTableColumns() {
    const table = document.getElementById('matrixTable');
    const thead = document.getElementById('matrixHead');
    const tbody = document.getElementById('matrixBody');
    if (!table || !thead || !tbody) return;

    const headRows = Array.from(thead.querySelectorAll('tr'));
    if (headRows.length < 2) return;

    // Class headers are typically in the 2nd row of thead (below Girls / Boys banner)
    const classHeaderRow = headRows[1];
    const countHeaderRow = headRows[2] || null;
    const firstBodyRow = tbody.querySelector('tr');
    if (!firstBodyRow) return;

    // Map each class header cell to its exact column index in tbody
    // Note: Room, Cap, Rows usually have rowspan in headRows[0], so classHeaderRow starts at class 0
    const offset = firstBodyRow.cells.length - classHeaderRow.cells.length - 1; // -1 for Total column

    Array.from(classHeaderRow.cells).forEach((th, idx) => {
        if (th.dataset.enhanced === '1') return;
        const rawText = th.textContent.replace(/\s+/g, ' ').trim();
        if (!rawText || /total|மொத்தம்/i.test(rawText)) return;

        const bodyColIdx = offset + idx;
        const sampleCell = firstBodyRow.cells[bodyColIdx];
        const sampleInp = sampleCell ? sampleCell.querySelector('input') : null;
        const gender = sampleInp?.dataset?.gender || (idx < classHeaderRow.cells.length / 2 ? 'G' : 'B');
        const colKey = `${gender}_${rawText}`;

        th.dataset.colKey = colKey;
        th.dataset.gender = gender;
        th.dataset.enhanced = '1';
        th.classList.add('text-base', 'font-black', 'px-2', 'py-1.5');

        // Add subtle Left / Right reorder buttons inside class header
        const navWrap = document.createElement('div');
        navWrap.className = 'flex justify-center gap-1 mt-1 no-print';
        navWrap.innerHTML = `
            <button type="button" onclick="moveMatrixClassCol(this, -1)" title="இடதுபுறம் நகர்த்து" class="bg-white hover:bg-blue-100 border border-slate-300 rounded px-1.5 py-0 text-[11px] font-black text-blue-900">⬅️</button>
            <button type="button" onclick="moveMatrixClassCol(this, 1)" title="வலதுபுறம் நகர்த்து" class="bg-white hover:bg-blue-100 border border-slate-300 rounded px-1.5 py-0 text-[11px] font-black text-blue-900">➡️</button>
        `;
        th.appendChild(navWrap);
    });

    // Make count sub-headers ("மொ: 5 / மீ: 0") larger and bolder
    if (countHeaderRow) {
        Array.from(countHeaderRow.cells).forEach(th => {
            th.classList.add('text-sm', 'font-extrabold');
        });
    }

    // Make body inputs and totals larger
    Array.from(tbody.querySelectorAll('tr')).forEach(tr => {
        if (tr.cells[0]) tr.cells[0].classList.add('text-base', 'font-black');
        const lastCell = tr.cells[tr.cells.length - 1];
        if (lastCell) lastCell.classList.add('text-base', 'font-black');
        tr.querySelectorAll('input').forEach(inp => {
            inp.classList.add('text-base', 'font-extrabold');
        });
    });
}

// Hook into initAllocationMatrix
if (typeof window.initAllocationMatrix === 'function' && !window._origInitAllocationMatrix) {
    window._origInitAllocationMatrix = window.initAllocationMatrix;
    window.initAllocationMatrix = function (...args) {
        const res = window._origInitAllocationMatrix.apply(this, args);
        enhanceMatrixTableColumns();
        return res;
    };
}

// =========================================================================
// STRICT MAX-CLASSES-PER-ROOM AUTO-FILL (FIXES 4-CLASS OVERFLOW IN ROOM 2)
// =========================================================================
window.autoFillMatrix = function () {
    const tbody = document.getElementById('matrixBody');
    const thead = document.getElementById('matrixHead');
    if (!tbody || !thead) return;

    const maxClasses = parseInt(document.getElementById('maxClassesPerRoom')?.value || '3', 10);
    const genderRule = document.querySelector('input[name="genderRule"]:checked')?.value || 'strict';

    const roomRows = Array.from(tbody.querySelectorAll('tr'));
    if (roomRows.length === 0) return;

    const headRows = Array.from(thead.querySelectorAll('tr'));
    const classHeaderCells = headRows[1] ? Array.from(headRows[1].cells) : [];
    const countHeaderCells = headRows[2] ? Array.from(headRows[2].cells) : [];

    // 1. Clear all existing room inputs
    roomRows.forEach(tr => {
        tr.querySelectorAll('input[type="number"], input[type="text"]').forEach(inp => {
            if (!inp.readOnly && !inp.disabled) inp.value = 0;
        });
    });

    // 2. Build Room States (each row in tbody is a Room)
    const rooms = roomRows.map((tr, rIdx) => {
        const capText = (tr.cells[1]?.textContent || '').replace(/\D/g, '');
        const cap = parseInt(capText || '36', 10);
        const inputs = Array.from(tr.querySelectorAll('input')).filter(i => !i.readOnly && !i.disabled);
        return {
            rIdx,
            tr,
            cap,
            rem: cap,
            grades: new Set(), // Tracks distinct Grades (e.g., "12", "10", "8") in this room
            gender: null,      // 'G' or 'B' when genderRule === 'strict'
            inputs
        };
    });

    const numCols = rooms[0]?.inputs?.length || 0;
    if (numCols === 0) return;

    // 3. Build Class/Section Columns Queue in exact left-to-right table order
    const columns = [];
    for (let c = 0; c < numCols; c++) {
        // Extract class name from header (excluding arrow button text)
        const thClone = classHeaderCells[c]?.cloneNode(true);
        if (thClone) {
            thClone.querySelectorAll('button, .no-print').forEach(el => el.remove());
        }
        const classTitle = (thClone?.textContent || '').replace(/\s+/g, ' ').trim();
        const grade = extractGradeLevel(classTitle);

        // Extract total student count from "மொ: 5" in countHeaderCells
        const countText = countHeaderCells[c]?.textContent || '';
        const totMatch = countText.match(/மொ\s*:\s*(\d+)/) || countText.match(/(\d+)/);
        const totalStudents = totMatch ? parseInt(totMatch[1], 10) : 0;

        // Determine gender ('G' for first half / Girls, 'B' for second half / Boys)
        const inpGender = rooms[0].inputs[c]?.dataset?.gender;
        const gender = inpGender || (c < numCols / 2 ? 'G' : 'B');

        columns.push({
            cIdx: c,
            classTitle,
            grade,
            gender,
            remaining: totalStudents
        });
    }

    // 4. Allocate strictly obeying maxClasses (Grades) per room
    // Group columns by Grade in order of appearance so sections of the same grade (e.g. 12-A, 12-A1) pair naturally
    for (const col of columns) {
        if (col.remaining <= 0) continue;

        for (const rm of rooms) {
            if (col.remaining <= 0) break;
            if (rm.rem <= 0) continue;

            // Rule A: Strict Gender separation
            if (genderRule === 'strict' && rm.gender && rm.gender !== col.gender) {
                continue;
            }

            // Rule B: Strict Max Grades per Room (e.g. max 3 grades: 12, 10, 8 — NEVER 4)
            const gradeAlreadyPresent = rm.grades.has(col.grade);
            if (!gradeAlreadyPresent && rm.grades.size >= maxClasses) {
                continue;
            }

            // Balanced share per grade so 3 different classes (e.g. 12, 10, 8) fit together in one 36-seat room
            const sharePerGrade = Math.floor(rm.cap / maxClasses);
            const currentGradeSeats = columns
                .filter(other => other.grade === col.grade && other.gender === col.gender)
                .reduce((sum, other) => sum + (parseInt(rm.inputs[other.cIdx]?.value || '0', 10)), 0);

            const allowedForThisGrade = Math.max(1, sharePerGrade - currentGradeSeats);
            const toAssign = Math.min(col.remaining, rm.rem, allowedForThisGrade);

            if (toAssign > 0) {
                const cur = parseInt(rm.inputs[col.cIdx].value || '0', 10);
                rm.inputs[col.cIdx].value = cur + toAssign;
                col.remaining -= toAssign;
                rm.rem -= toAssign;
                rm.grades.add(col.grade);
                if (!rm.gender) rm.gender = col.gender;
            }
        }
    }

    // 5. Second Pass: Fill any remaining seats in rooms ONLY with grades ALREADY inside that room (or if room still has < maxClasses)
    for (const col of columns) {
        if (col.remaining <= 0) continue;

        for (const rm of rooms) {
            if (col.remaining <= 0) break;
            if (rm.rem <= 0) continue;
            if (genderRule === 'strict' && rm.gender && rm.gender !== col.gender) continue;

            // STRICT CHECK: Never exceed maxClasses distinct grades in a room
            if (!rm.grades.has(col.grade) && rm.grades.size >= maxClasses) {
                continue;
            }

            const toAssign = Math.min(col.remaining, rm.rem);
            if (toAssign > 0) {
                const cur = parseInt(rm.inputs[col.cIdx].value || '0', 10);
                rm.inputs[col.cIdx].value = cur + toAssign;
                col.remaining -= toAssign;
                rm.rem -= toAssign;
                rm.grades.add(col.grade);
                if (!rm.gender) rm.gender = col.gender;
            }
        }
    }

    // Trigger existing table recalculation (Remaining "மீ:" and Room "Total")
    const anyInput = rooms[0]?.inputs[0];
    if (anyInput) {
        anyInput.dispatchEvent(new Event('input', { bubbles: true }));
        anyInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (typeof updateMatrixTotals === 'function') updateMatrixTotals();
    if (typeof recalcMatrix === 'function') recalcMatrix();
};
// =========================================================================
// OVERRIDE autoFillMatrix AT THE VERY END OF js/allocation.js
// =========================================================================
window.autoFillMatrix = function () {
    const tbody = document.getElementById('matrixBody');
    const thead = document.getElementById('matrixHead');
    if (!tbody || !thead) {
        alert('அட்டவணை கிடைக்கவில்லை (#matrixBody / #matrixHead)');
        return;
    }

    const maxClasses = parseInt(document.getElementById('maxClassesPerRoom')?.value || '3', 10);
    const genderRule = document.querySelector('input[name="genderRule"]:checked')?.value || 'strict';

    const roomTrs = Array.from(tbody.querySelectorAll('tr')).filter(tr => tr.querySelector('input'));
    if (roomTrs.length === 0) {
        alert('அறை வரிசைகள் எதுவும் இல்லை!');
        return;
    }

    const rooms = roomTrs.map(tr => {
        const capText = (tr.cells[1]?.textContent || tr.dataset.cap || '36').replace(/\D/g, '');
        const cap = parseInt(capText || '36', 10);
        const inputs = Array.from(tr.querySelectorAll('input')).filter(i => !i.disabled);
        inputs.forEach(i => { i.value = 0; });
        return { tr, cap, rem: cap, grades: new Set(), gender: null, inputs };
    });

    const numCols = rooms[0].inputs.length;
    const headRows = Array.from(thead.querySelectorAll('tr'));
    const classCells = headRows[1] ? Array.from(headRows[1].cells) : [];
    const countCells = headRows[2] ? Array.from(headRows[2].cells) : [];

    const clsOffset = Math.max(0, classCells.length - numCols);
    const cntOffset = Math.max(0, countCells.length - numCols);

    const cols = [];
    for (let i = 0; i < numCols; i++) {
        const rawLabel = (classCells[clsOffset + i]?.textContent || '')
            .replace(/⬅️|➡️/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        const gradeMatch = rawLabel.match(/^(\d+)/);
        const grade = gradeMatch ? gradeMatch[1] : rawLabel;

        const cntRaw = countCells[cntOffset + i]?.textContent || '';
        const totMatch = cntRaw.match(/மொ\s*:\s*(\d+)/) || cntRaw.match(/(\d+)/);
        const total = totMatch ? parseInt(totMatch[1], 10) : 0;

        const gender = rooms[0].inputs[i]?.dataset?.gender ||
            (/boy|மாணவர்|\(b\)/i.test(rawLabel) ? 'B' : 'G');

        cols.push({ idx: i, label: rawLabel, grade, gender, rem: total });
    }

    for (const col of cols) {
        if (col.rem <= 0) continue;
        for (const rm of rooms) {
            if (col.rem <= 0) break;
            if (rm.rem <= 0) continue;
            if (genderRule === 'strict' && rm.gender && rm.gender !== col.gender) continue;
            if (!rm.grades.has(col.grade) && rm.grades.size >= maxClasses) continue;

            const shareLimit = maxClasses < 99 ? Math.max(1, Math.floor(rm.cap / maxClasses)) : rm.cap;
            const alreadyGradeInRoom = cols
                .filter(c => c.grade === col.grade && c.gender === col.gender)
                .reduce((sum, c) => sum + (parseInt(rm.inputs[c.idx]?.value || '0', 10) || 0), 0);

            const canTake = Math.min(col.rem, rm.rem, Math.max(1, shareLimit - alreadyGradeInRoom));
            if (canTake > 0) {
                const inp = rm.inputs[col.idx];
                inp.value = (parseInt(inp.value || '0', 10) + canTake);
                col.rem -= canTake;
                rm.rem -= canTake;
                rm.grades.add(col.grade);
                if (!rm.gender) rm.gender = col.gender;
            }
        }
    }

    // Second pass for leftover students in allowed rooms
    for (const col of cols) {
        if (col.rem <= 0) continue;
        for (const rm of rooms) {
            if (col.rem <= 0) break;
            if (rm.rem <= 0) continue;
            if (genderRule === 'strict' && rm.gender && rm.gender !== col.gender) continue;
            if (!rm.grades.has(col.grade) && rm.grades.size >= maxClasses) continue;

            const canTake = Math.min(col.rem, rm.rem);
            if (canTake > 0) {
                const inp = rm.inputs[col.idx];
                inp.value = (parseInt(inp.value || '0', 10) + canTake);
                col.rem -= canTake;
                rm.rem -= canTake;
                rm.grades.add(col.grade);
                if (!rm.gender) rm.gender = col.gender;
            }
        }
    }

    rooms.forEach(rm => {
        rm.inputs.forEach(inp => inp.dispatchEvent(new Event('input', { bubbles: true })));
    });
};
