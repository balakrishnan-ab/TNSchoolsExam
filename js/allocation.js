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
    if (sel) {
        sel.innerHTML = uniqueSessions.map(u => `<option value="${u.key}">${u.label}</option>`).join('');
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
        matrixColumns.sort((a, b) => {
            const pa = posMap.has(a.key) ? posMap.get(a.key) : 9999;
            const pb = posMap.has(b.key) ? posMap.get(b.key) : 9999;
            return pa - pb;
        });
    } catch (e) {}
}

function saveColumnOrderToStorage() {
    try {
        const keys = matrixColumns.map(c => c.key);
        localStorage.setItem(getColOrderStorageKey(), JSON.stringify(keys));
    } catch (e) {}
}

function resetCustomRowOrder() {
    localStorage.removeItem(getColOrderStorageKey());
    initAllocationMatrix();
}

function moveMatrixColumn(colKey, direction) {
    const idx = matrixColumns.findIndex(c => c.key === colKey);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= matrixColumns.length) return;
    if (matrixColumns[idx].gender !== matrixColumns[targetIdx].gender) return;

    const temp = matrixColumns[idx];
    matrixColumns[idx] = matrixColumns[targetIdx];
    matrixColumns[targetIdx] = temp;

    saveColumnOrderToStorage();
    renderMatrixTable();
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

    applySavedColumnOrder();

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
        groupHeaderHtml = `<th colspan="${allCols.length}" class="border border-slate-400 p-1.5 bg-indigo-100 text-indigo-950 font-black text-sm">வகுப்பு மொத்தம் (Continuous Roll No)</th>`;
    } else {
        groupHeaderHtml = `
            ${girlsCols.length ? `<th colspan="${girlsCols.length}" class="border border-slate-400 p-1.5 bg-pink-100 text-pink-950 font-black text-sm">Girls (மாணவிகள்)</th>` : ''}
            ${boysCols.length ? `<th colspan="${boysCols.length}" class="border border-slate-400 p-1.5 bg-blue-100 text-blue-950 font-black text-sm">Boys (மாணவர்கள்)</th>` : ''}
        `;
    }

    let headHtml = `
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
                    class="no-spin w-12 text-center border rounded py-1 px-0.5 font-black text-base ${val > 0 ? 'bg-yellow-50 border-amber-400 text-slate-950' : 'text-slate-500'}">
            </td>`;
        }).join('');

        const cRows = rm.colRows || Array(rm.cols).fill(rm.rows || 5);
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

function autoFillMatrix() {
    const activeRooms = getActiveRooms();
    if (activeRooms.length === 0 || matrixColumns.length === 0) return;

    const ruleEl = document.querySelector('input[name="genderRule"]:checked');
    const rule = ruleEl ? ruleEl.value : 'strict';
    const maxClasses = parseInt(document.getElementById('maxClassesPerRoom')?.value || '3', 10);

    activeRooms.forEach(rm => {
        matrixState[rm.roomNo] = {};
        matrixColumns.forEach(col => {
            matrixState[rm.roomNo][col.key] = 0;
        });
    });

    const rem = {};
    matrixColumns.forEach(col => {
        rem[col.key] = Math.max(0, parseInt(col.maxCount) || 0);
    });

    const groupsToProcess = [];
    if (rule === 'continuous') {
        groupsToProcess.push({
            gender: 'All',
            rooms: activeRooms,
            cols: [...matrixColumns].sort((a, b) => (parseInt(a.startRoll) || 0) - (parseInt(b.startRoll) || 0))
        });
    } else {
        const gCols = matrixColumns.filter(c => c.gender === 'Girls');
        const bCols = matrixColumns.filter(c => c.gender === 'Boys');
        const gTotal = gCols.reduce((s, c) => s + rem[c.key], 0);
        const bTotal = bCols.reduce((s, c) => s + rem[c.key], 0);
        const allTotal = gTotal + bTotal;

        if (rule === 'strict' && gTotal > 0 && bTotal > 0 && activeRooms.length > 1) {
            let gRoomCnt = Math.max(1, Math.min(activeRooms.length - 1, Math.round((gTotal / Math.max(1, allTotal)) * activeRooms.length)));
            while (gRoomCnt < activeRooms.length - 1) {
                const capG = activeRooms.slice(0, gRoomCnt).reduce((s, r) => s + (parseInt(r.capacity) || 0), 0);
                if (capG >= gTotal) break;
                gRoomCnt++;
            }
            groupsToProcess.push({ gender: 'Girls', rooms: activeRooms.slice(0, gRoomCnt), cols: gCols });
            groupsToProcess.push({ gender: 'Boys', rooms: activeRooms.slice(gRoomCnt), cols: bCols });
        } else {
            if (gTotal > 0) groupsToProcess.push({ gender: 'Girls', rooms: activeRooms, cols: gCols });
            if (bTotal > 0) groupsToProcess.push({ gender: 'Boys', rooms: activeRooms, cols: bCols });
        }
    }

    function getColsForGrade(cols, grade) {
        return cols.filter(c => extractGradeKey(c.classLabel) === grade && rem[c.key] > 0);
    }

    function pullFromGrade(rmState, cols, grade, targetQty) {
        if (targetQty <= 0 || rmState.remCap <= 0) return 0;
        let placed = 0;
        const gCols = getColsForGrade(cols, grade);
        for (const col of gCols) {
            if (placed >= targetQty || rmState.remCap <= 0 || rem[col.key] <= 0) break;
            const take = Math.min(targetQty - placed, rmState.remCap, rem[col.key]);
            if (take > 0) {
                matrixState[rmState.rm.roomNo][col.key] = (parseInt(matrixState[rmState.rm.roomNo][col.key]) || 0) + take;
                rem[col.key] -= take;
                rmState.remCap -= take;
                rmState.grades.add(grade);
                placed += take;
            }
        }
        return placed;
    }

    groupsToProcess.forEach(grp => {
        const roomStates = grp.rooms.map(rm => ({
            rm,
            remCap: Math.max(0, parseInt(rm.capacity) || 0),
            grades: new Set()
        }));

        const distinctGrades = [];
        grp.cols.forEach(c => {
            const g = extractGradeKey(c.classLabel);
            if (!distinctGrades.includes(g)) distinctGrades.push(g);
        });

        for (const rs of roomStates) {
            if (rs.remCap <= 0) continue;

            const candidateGrades = [];
            for (const g of distinctGrades) {
                const availInGrade = getColsForGrade(grp.cols, g).reduce((s, c) => s + rem[c.key], 0);
                if (availInGrade > 0) {
                    candidateGrades.push(g);
                    if (candidateGrades.length >= maxClasses) break;
                }
            }
            if (candidateGrades.length === 0) continue;

            const equalQuota = maxClasses < 99
                ? Math.max(1, Math.floor(rs.rm.capacity / maxClasses))
                : Math.max(1, Math.floor(rs.rm.capacity / candidateGrades.length));

            for (const g of candidateGrades) {
                if (rs.remCap <= 0) break;
                pullFromGrade(rs, grp.cols, g, equalQuota);
            }
        }

        for (const rs of roomStates) {
            if (rs.remCap <= 0) continue;

            while (rs.remCap > 0 && rs.grades.size < maxClasses) {
                const nextGrade = distinctGrades.find(g =>
                    !rs.grades.has(g) &&
                    getColsForGrade(grp.cols, g).reduce((s, c) => s + rem[c.key], 0) > 0
                );
                if (!nextGrade) break;
                const added = pullFromGrade(rs, grp.cols, nextGrade, rs.remCap);
                if (added === 0) break;
            }

            for (const g of Array.from(rs.grades)) {
                if (rs.remCap <= 0) break;
                pullFromGrade(rs, grp.cols, g, rs.remCap);
            }
        }

        for (const col of grp.cols) {
            if (rem[col.key] <= 0) continue;
            const g = extractGradeKey(col.classLabel);

            for (const rs of roomStates) {
                if (rem[col.key] <= 0) break;
                if (rs.remCap <= 0) continue;
                if (!rs.grades.has(g) && rs.grades.size >= maxClasses) continue;
                pullFromGrade(rs, grp.cols, g, rem[col.key]);
            }

            if (rem[col.key] > 0) {
                for (const rs of roomStates) {
                    if (rem[col.key] <= 0) break;
                    if (rs.remCap <= 0) continue;
                    const take = Math.min(rem[col.key], rs.remCap);
                    matrixState[rs.rm.roomNo][col.key] = (parseInt(matrixState[rs.rm.roomNo][col.key]) || 0) + take;
                    rem[col.key] -= take;
                    rs.remCap -= take;
                }
            }
        }
    });

    matrixColumns.forEach(col => {
        if (rem[col.key] <= 0) return;
        for (const rm of activeRooms) {
            if (rem[col.key] <= 0) break;
            const usedInRoom = matrixColumns.reduce((s, c) => s + (parseInt(matrixState[rm.roomNo]?.[c.key]) || 0), 0);
            const freeInRoom = Math.max(0, (parseInt(rm.capacity) || 0) - usedInRoom);
            if (freeInRoom > 0) {
                const take = Math.min(rem[col.key], freeInRoom);
                matrixState[rm.roomNo][col.key] = (parseInt(matrixState[rm.roomNo][col.key]) || 0) + take;
                rem[col.key] -= take;
            }
        }
    });

    renderMatrixTable();
}

// ---------------------------------------------------------
// PRINT 2 ROOMS PER PAGE + ASSIGN SEATING TO OTHER EXAM DAYS
// ---------------------------------------------------------
function togglePrintTwoRoomsPerPage() {
    const cb = document.getElementById('printTwoRoomsPerPage');
    if (cb && cb.checked) {
        document.body.classList.add('print-two-rooms-per-page');
    } else {
        document.body.classList.remove('print-two-rooms-per-page');
    }
}

function openAssignOtherDaysModal() {
    if (!window.roomVisualData || Object.keys(window.roomVisualData).length === 0) {
        alert("முதலில் இருக்கை ஒதுக்கீட்டை உருவாக்கவும் (Generate).");
        return;
    }

    const currentExamVal = document.getElementById('allocExamSelect')?.value || '';
    const [curDate, curSess] = currentExamVal.split('|');

    const tt = getData(schoolDataKey('timetable'), []);
    const sessionMap = new Map();
    tt.forEach(t => {
        const d = String(t.date || '').trim();
        const s = String(t.session || '').trim();
        if (!d || !s) return;
        const key = `${d}|${s}|${t.title || ''}`;
        if (!sessionMap.has(key)) {
            sessionMap.set(key, {
                key,
                date: d,
                session: s,
                title: t.title || '',
                subjects: new Set()
            });
        }
        if (t.subjectCode || t.subject) {
            sessionMap.get(key).subjects.add(t.subjectCode || t.subject);
        }
    });

    const otherSessions = Array.from(sessionMap.values()).filter(
        item => !(item.date === curDate && item.session === curSess)
    );

    if (otherSessions.length === 0) {
        alert("தேர்வு அட்டவணையில் (TimeTable) வேறு தேர்வு தேதிகள் / வேளைகள் எதுவும் இல்லை.");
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
        <div class="bg-white rounded-xl shadow-2xl max-w-lg w-full p-5 space-y-4 border-2 border-indigo-900 text-slate-800">
            <div class="flex justify-between items-center border-b pb-2">
                <h3 class="text-base font-extrabold text-indigo-950">📅 பிற தேர்வு நாட்களுக்கு இருக்கைகளை Assign செய்தல்</h3>
                <button onclick="closeAssignOtherDaysModal()" class="text-slate-500 hover:text-red-600 font-bold">✖</button>
            </div>
            <p class="text-xs text-slate-700 leading-relaxed">
                தற்போதைய நாள் (<b>${formatDisplayDate(curDate)} - ${curSess}</b>) இருக்கை அமைப்பை அதே மாணவர்கள் தேர்வு எழுதும் கீழ்க்கண்ட நாட்களுக்கும் ஒதுக்கி சேமிக்கலாம்:
            </p>
            <div class="space-y-2 max-h-64 overflow-y-auto border rounded-lg p-2.5 bg-slate-50">
                ${otherSessions.map((item, i) => {
                    const subList = Array.from(item.subjects).join(', ');
                    return `
                        <label class="flex items-start gap-2.5 p-2 bg-white rounded border border-slate-200 hover:border-indigo-400 cursor-pointer text-xs">
                            <input type="checkbox" class="assign-day-cb mt-0.5 w-4 h-4 accent-indigo-700" data-key="${encodeURIComponent(item.key)}" ${i === 0 ? 'checked' : ''}>
                            <div class="flex-1">
                                <div class="font-black text-slate-900">${formatDisplayDate(item.date)} (${item.session})</div>
                                <div class="text-slate-600 font-semibold">${item.title}</div>
                                ${subList ? `<div class="text-[11px] text-indigo-800 font-bold mt-0.5">பாடங்கள்: ${subList}</div>` : ''}
                            </div>
                        </label>
                    `;
                }).join('')}
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t">
                <button onclick="closeAssignOtherDaysModal()" class="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-4 py-2 rounded-lg text-xs">ரத்து</button>
                <button onclick="applySeatingToSelectedDays()" class="bg-indigo-700 hover:bg-indigo-800 text-white font-bold px-4 py-2 rounded-lg text-xs shadow">✅ தேர்ந்தெடுத்த நாட்களுக்கு Assign செய்</button>
            </div>
        </div>
    `;
    modal.classList.remove('hidden');
}

function closeAssignOtherDaysModal() {
    const modal = document.getElementById('assignOtherDaysModal');
    if (modal) modal.classList.add('hidden');
}

async function applySeatingToSelectedDays() {
    const checkedBoxes = Array.from(document.querySelectorAll('.assign-day-cb:checked'));
    if (checkedBoxes.length === 0) {
        alert("குறைந்தது ஒரு தேர்வு நாளையாவது டிக் செய்யவும்.");
        return;
    }

    await pullSchoolWorkspaceFromCloud(currentSchool.id);
    let savedPlans = getData(schoolDataKey('saved_seating'), []);

    const activeRoomNos = getActiveRooms().map(r => r.roomNo);
    const benchMode = document.querySelector('input[name="benchOrderMode"]:checked')?.value || 'interleave';
    const useShortSub = document.getElementById('useShortSubjectPrint')?.checked ?? true;
    const useShortTch = document.getElementById('useShortTeacherPrint')?.checked ?? true;

    const appliedLabels = [];

    checkedBoxes.forEach(cb => {
        const fullKey = decodeURIComponent(cb.dataset.key || '');
        const [tDate, tSess, tTitle] = fullKey.split('|');
        if (!tDate || !tSess) return;

        const clonedVisual = JSON.parse(JSON.stringify(window.roomVisualData));
        Object.keys(clonedVisual).forEach(rNo => {
            clonedVisual[rNo].selDate = formatDisplayDate(tDate);
            clonedVisual[rNo].selSess = tSess;
            clonedVisual[rNo].selTitle = tTitle || clonedVisual[rNo].selTitle;
        });

        const planName = `${formatDisplayDate(tDate)} - ${tSess} (Assigned)`;

        const existingIdx = savedPlans.findIndex(p => p.date === tDate && p.session === tSess && p.planName.endsWith('(Assigned)'));
        const newPlanObj = {
            id: existingIdx !== -1 ? savedPlans[existingIdx].id : ("plan_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
            planName,
            date: tDate,
            session: tSess,
            title: tTitle || '',
            savedAt: nowStr(),
            updatedAt: nowStr(),
            activeRoomNos,
            matrixState: JSON.parse(JSON.stringify(matrixState)),
            benchOrderMode: benchMode,
            useShortSub,
            useShortTch,
            roomVisualData: clonedVisual
        };

        if (existingIdx !== -1) {
            savedPlans[existingIdx] = newPlanObj;
        } else {
            const sameCnt = savedPlans.filter(p => p.date === tDate && p.session === tSess).length;
            if (sameCnt >= 3) {
                const lastSameIdx = savedPlans.map((p, idx) => (p.date === tDate && p.session === tSess) ? idx : -1).filter(i => i !== -1).pop();
                if (lastSameIdx !== undefined) savedPlans[lastSameIdx] = newPlanObj;
            } else {
                savedPlans.unshift(newPlanObj);
            }
        }

        appliedLabels.push(`${formatDisplayDate(tDate)} (${tSess})`);
    });

    setData(schoolDataKey('saved_seating'), savedPlans);
    closeAssignOtherDaysModal();
    logActivity(currentSchool.id, currentSchool.name, `இருக்கை அமைப்பு பிற நாட்களுக்கு Assign செய்யப்பட்டது: ${appliedLabels.join(', ')}`);
    alert(`✅ கீழ்க்கண்ட தேர்வு நாட்களுக்கு இருக்கை அமைப்பு வெற்றிகரமாக Assign செய்யப்பட்டது:\n\n• ${appliedLabels.join('\n• ')}\n\n'7️⃣ சேமிக்கப்பட்ட இருக்கை அமைப்புகள்' பக்கத்தில் அவற்றைத் திறந்து பார்க்கலாம் / அச்சிடலாம்.`);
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
    togglePrintTwoRoomsPerPage();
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

    const totalTableRows = summaryGroups.reduce((sum, g) => sum + g.items.length, 0);
    const page1DensityCls = totalTableRows > 26 ? 'density-high' : (totalTableRows > 18 ? 'density-medium' : 'density-normal');

    let studentRowsHtml = summaryGroups.map(grp => {
        grandTotal += grp.roomTotal;
        return grp.items.map((it, idx) => `
            <tr>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-no font-black text-slate-950 bg-slate-100">${grp.roomNo}</td>` : ''}
                <td class="print-data-cell font-extrabold">${it.classLabel}</td>
                <td class="print-data-cell font-black">${it.subject}</td>
                <td class="print-data-cell font-bold">${it.gender}</td>
                <td class="print-roll-num font-black text-slate-950">${it.start}</td>
                <td class="print-roll-num font-black text-slate-950">${it.end}</td>
                <td class="print-data-cell font-black">${it.count}</td>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-total font-black text-slate-950 bg-slate-50">${grp.roomTotal}</td>` : ''}
            </tr>
        `).join('');
    }).join('');

    let committeeRowsHtml = summaryGroups.map(grp => {
        const qpLines = Object.entries(grp.qpBreakdown)
            .map(([k, v]) => `<div class="whitespace-nowrap"><span class="font-extrabold text-slate-900">${k}</span> = <span class="font-black text-blue-950 underline">${v}</span></div>`)
            .join('');
        const qpWithRoomTotalHtml = `
            <table style="width:100%; border-collapse:collapse; border:none; margin:0; padding:0;">
                <tr>
                    <td style="border:none !important; padding:0 4px 0 0 !important; text-align:left !important; vertical-align:middle !important; background:transparent !important;">
                        ${qpLines}
                    </td>
                    <td style="border:none !important; padding:0 !important; text-align:right !important; vertical-align:middle !important; width:1%; white-space:nowrap; background:transparent !important;">
                        <span style="display:inline-block; border:2px solid #000; padding:2px 6px; font-weight:900; font-size:15px; line-height:1.1; background:#fff; color:#000; text-align:center;" title="அறை மொத்த வினாத்தாள்கள்">
                            ${grp.roomTotal}
                        </span>
                    </td>
                </tr>
            </table>
        `;
        return grp.items.map((it, idx) => `
            <tr>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-no font-black text-slate-950 bg-slate-100">${grp.roomNo}</td>` : ''}
                <td class="print-data-cell font-extrabold">${it.classLabel}</td>
                <td class="print-data-cell font-black">${it.subject}</td>
                <td class="print-data-cell font-bold">${it.gender}</td>
                <td class="print-roll-num font-black text-slate-950">${it.start}</td>
                <td class="print-roll-num font-black text-slate-950">${it.end}</td>
                <td class="print-data-cell font-black">${it.count}</td>
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-room-total font-black text-slate-950 bg-slate-50">${grp.roomTotal}</td>` : ''}
                ${idx === 0 ? `<td rowspan="${grp.items.length}" class="print-qp-box" style="text-align:left; background-color:#f8fafc; font-size:12.5px; line-height:1.15; padding:2px 4px;">${qpWithRoomTotalHtml}</td>` : ''}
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
            <h3 class="font-bold text-xs mt-2 mb-1">📦 அறை வாரியான & மொத்த வினாத்தாள் தொகுப்பு (Question Paper Packing Summary)</h3>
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
        subLegendHtml = `<div class="mt-1 p-1 bg-slate-50 border border-slate-400 text-[11px]"><b>பாடக் குறியீடுகள்:</b> ${pairs.join(' &nbsp;|&nbsp; ')}</div>`;
    }

    const duties = getData(schoolDataKey('duty'), []).filter(d => d.date === selDate && d.session === selSess);
    const page2TotalRows = totalTableRows + (duties.length > 0 ? duties.length + 2 : 0) + (includeQpSummary ? summaryGroups.length + 2 : 0);
    const page2DensityCls = page2TotalRows > 24 ? 'density-high' : (page2TotalRows > 16 ? 'density-medium' : 'density-normal');

    let dutyHtml = '';
    if (duties.length > 0) {
        const usedTeachersMap = new Map();
        duties.forEach(d => {
            if (d.shortCode) usedTeachersMap.set(d.shortCode, d.teacherName);
        });
        let tchLegendHtml = '';
        if (useShortTch && usedTeachersMap.size > 0) {
            const tPairs = Array.from(usedTeachersMap.entries()).map(([code, full]) => `<b>${code}</b> = ${full}`);
            tchLegendHtml = `<div class="mt-1 p-1 bg-slate-50 border border-slate-400 text-[11px]"><b>ஆசிரியர் குறியீடுகள்:</b> ${tPairs.join(' &nbsp;|&nbsp; ')}</div>`;
        }

        dutyHtml = `
            <h3 class="font-bold text-xs mt-2 mb-1">🧑‍🏫 அறை கண்காணிப்பாளர் பணி ஒதுக்கீடு (Invigilator Duty List)</h3>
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
        <div class="border-b-2 border-black pb-1 mb-1">
            <h2 class="text-center text-base md:text-lg font-extrabold uppercase leading-tight">${currentSchool.name}</h2>
            <div style="display:grid; grid-template-columns: 1fr auto 1fr; align-items:center;" class="mt-0.5 text-xs md:text-sm font-extrabold text-slate-950">
                <div class="text-left">தேதி : <span class="font-black">${dispDate}</span></div>
                <div class="text-center px-2 font-black text-sm md:text-base">${selTitle}</div>
                <div class="text-right">வேளை : <span class="font-black">${selSess}</span></div>
            </div>
        </div>
    `;

    document.getElementById('printableNoticeBoard').innerHTML = `
        <div class="print-sheet-page print-compact-card ${page1DensityCls} pb-1 mb-2">
            ${examBannerHtml}
            <table class="official-tbl">
                <colgroup>
                    <col style="width: 48px;">
                    <col style="width: 125px;">
                    <col style="width: 56px;">
                    <col style="width: 62px;">
                    <col style="width: 78px;">
                    <col style="width: 78px;">
                    <col style="width: 52px;">
                    <col style="width: 66px;">
                </colgroup>
                <thead>
                    <tr>
                        <th>Room</th>
                        <th>Class</th>
                        <th>Sub</th>
                        <th>Gender</th>
                        <th>Start</th>
                        <th>End</th>
                        <th>Cnt</th>
                        <th>Room<br>Tot</th>
                    </tr>
                </thead>
                <tbody>
                    ${studentRowsHtml}
                    <tr class="bg-slate-100 font-black">
                        <td colspan="6" style="text-align:right; font-size:14px; font-weight:900;">மொத்த மாணவ, மாணவிகள் எண்ணிக்கை:</td>
                        <td class="print-data-cell">${grandTotal}</td>
                        <td class="print-room-total">${grandTotal}</td>
                    </tr>
                </tbody>
            </table>
            ${subLegendHtml}
        </div>

        <div class="print-sheet-page page-break print-compact-card ${page2DensityCls} pt-0.5">
            ${examBannerHtml}
            <table class="official-tbl">
                <colgroup>
                    <col style="width: 46px;">
                    <col style="width: 112px;">
                    <col style="width: 52px;">
                    <col style="width: 58px;">
                    <col style="width: 72px;">
                    <col style="width: 72px;">
                    <col style="width: 48px;">
                    <col style="width: 60px;">
                    <col style="width: 195px;">
                </colgroup>
                <thead>
                    <tr>
                        <th>Room</th>
                        <th>Class</th>
                        <th>Sub</th>
                        <th>Gender</th>
                        <th>Start</th>
                        <th>End</th>
                        <th>Cnt</th>
                        <th>Room<br>Tot</th>
                        <th style="background-color:#dbeafe;">வினாத்தாள் விவரம் (QP Count)</th>
                    </tr>
                </thead>
                <tbody>
                    ${committeeRowsHtml}
                    <tr class="bg-slate-100 font-black">
                        <td colspan="6" style="text-align:right; font-size:14px; font-weight:900;">மொத்த மாணவ, மாணவிகள் எண்ணிக்கை:</td>
                        <td class="print-data-cell">${grandTotal}</td>
                        <td class="print-room-total">${grandTotal}</td>
                        <td class="bg-blue-50 font-black" style="font-size:15px;">மொத்தம்: ${grandTotal}</td>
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
                        <div style="font-size:44px; line-height:0.95;" class="font-black">${rm.roomNo}</div>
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
// EXCEL RESIZE + COLUMN-WISE FONT SIZE + DEFAULT FIT WIDTH & FIT HEIGHT
// + AUTO FONT SCALING BY COLUMN WIDTH
// =========================================================================
const P1_KEYS = ['room', 'cls', 'sub', 'gender', 'start', 'end', 'cnt', 'roomTot'];
const P2_KEYS = ['room', 'cls', 'sub', 'gender', 'start', 'end', 'cnt', 'roomTot', 'qp'];

const DEFAULT_PRINT_MASTER_CFG = {
    autoFitWidth: true,      // கொடாநிலையாக அகலம் Fit-to-Page
    autoFitHeight: true,     // கொடாநிலையாக உயரம் Fit-to-Page
    scaleFontWithWidth: true, // அகலத்திற்கு ஏற்ப எழுத்தின் அளவு மாறும்
    p1Width: { room: 48, cls: 125, sub: 56, gender: 62, start: 78, end: 78, cnt: 52, roomTot: 66 },
    p2Width: { room: 46, cls: 112, sub: 52, gender: 58, start: 72, end: 72, cnt: 48, roomTot: 60, qp: 195 },
    p1Font: { room: 28, cls: 14, sub: 14, gender: 14, start: 15, end: 15, cnt: 15, roomTot: 17 },
    p2Font: { room: 28, cls: 14, sub: 14, gender: 14, start: 15, end: 15, cnt: 15, roomTot: 17, qp: 13 }
};

function getPrintMasterStorageKey() {
    const schoolId = (typeof currentSchool !== 'undefined' && currentSchool?.id) ? currentSchool.id : 'default';
    return `esp_print_master_v2_${schoolId}`;
}

function getPrintMasterConfig() {
    try {
        const raw = JSON.parse(localStorage.getItem(getPrintMasterStorageKey()) || 'null') || {};
        return {
            autoFitWidth: raw.autoFitWidth !== undefined ? Boolean(raw.autoFitWidth) : DEFAULT_PRINT_MASTER_CFG.autoFitWidth,
            autoFitHeight: raw.autoFitHeight !== undefined ? Boolean(raw.autoFitHeight) : DEFAULT_PRINT_MASTER_CFG.autoFitHeight,
            scaleFontWithWidth: raw.scaleFontWithWidth !== undefined ? Boolean(raw.scaleFontWithWidth) : DEFAULT_PRINT_MASTER_CFG.scaleFontWithWidth,
            p1Width: { ...DEFAULT_PRINT_MASTER_CFG.p1Width, ...(raw.p1Width || {}) },
            p2Width: { ...DEFAULT_PRINT_MASTER_CFG.p2Width, ...(raw.p2Width || {}) },
            p1Font: { ...DEFAULT_PRINT_MASTER_CFG.p1Font, ...(raw.p1Font || {}) },
            p2Font: { ...DEFAULT_PRINT_MASTER_CFG.p2Font, ...(raw.p2Font || {}) }
        };
    } catch (e) {
        return {
            ...DEFAULT_PRINT_MASTER_CFG,
            p1Width: { ...DEFAULT_PRINT_MASTER_CFG.p1Width },
            p2Width: { ...DEFAULT_PRINT_MASTER_CFG.p2Width },
            p1Font: { ...DEFAULT_PRINT_MASTER_CFG.p1Font },
            p2Font: { ...DEFAULT_PRINT_MASTER_CFG.p2Font }
        };
    }
}

function savePrintMasterConfig(cfg) {
    localStorage.setItem(getPrintMasterStorageKey(), JSON.stringify(cfg));
}

function computeEffectiveColFontSize(baseFontPx, currentWidthPx, defaultWidthPx, scaleWithWidth) {
    const base = Math.max(9, Number(baseFontPx) || 14);
    if (!scaleWithWidth) return base;
    const defW = Math.max(24, Number(defaultWidthPx) || 60);
    const curW = Math.max(24, Number(currentWidthPx) || defW);
    const ratio = curW / defW;
    // Smooth proportional scaling clamped between 0.75x and 1.65x
    const clampedRatio = Math.max(0.75, Math.min(1.65, ratio));
    return Math.max(9, Math.min(48, Math.round(base * clampedRatio * 10) / 10));
}

function applyColumnStylesToSheet(sheet, sIdx, cfg) {
    const tbl = sheet.querySelector('table.official-tbl');
    if (!tbl) return;

    const keys = sIdx === 0 ? P1_KEYS : P2_KEYS;
    const widthObj = sIdx === 0 ? cfg.p1Width : cfg.p2Width;
    const defWidthObj = sIdx === 0 ? DEFAULT_PRINT_MASTER_CFG.p1Width : DEFAULT_PRINT_MASTER_CFG.p2Width;
    const fontObj = sIdx === 0 ? cfg.p1Font : cfg.p2Font;

    const cols = tbl.querySelectorAll('colgroup col');
    let totalPx = 0;
    const colFontMap = {};

    keys.forEach((k, idx) => {
        const px = Math.max(28, Number(widthObj[k]) || 60);
        totalPx += px;
        if (cols[idx]) {
            cols[idx].style.width = `${px}px`;
        }
        colFontMap[k] = computeEffectiveColFontSize(fontObj[k], px, defWidthObj[k], cfg.scaleFontWithWidth);
    });

    tbl.style.width = `${totalPx}px`;
    tbl.style.maxWidth = '100%';
    tbl.style.tableLayout = 'fixed';

    // Apply column-wise font sizes across body rows (respecting rowspans like Room & Room Total)
    const tbodyRows = Array.from(tbl.querySelectorAll('tbody tr'));
    const activeSpans = []; // tracks { remainingRows, colKey }

    tbodyRows.forEach(tr => {
        // Skip grand total footer row
        if (tr.classList.contains('bg-slate-100')) {
            Array.from(tr.cells).forEach(td => {
                if (td.classList.contains('print-room-total')) {
                    td.style.fontSize = `${colFontMap.roomTot || 17}px`;
                } else if (td.classList.contains('print-data-cell')) {
                    td.style.fontSize = `${colFontMap.cnt || 15}px`;
                }
            });
            return;
        }

        let visualColIdx = 0;
        let spanPointer = 0;

        // Advance past any active rowspan cells at the start of this row
        while (spanPointer < activeSpans.length && activeSpans[spanPointer].remainingRows > 0) {
            activeSpans[spanPointer].remainingRows--;
            visualColIdx++;
            spanPointer++;
        }

        Array.from(tr.cells).forEach(td => {
            while (spanPointer < activeSpans.length && activeSpans[spanPointer].remainingRows > 0) {
                activeSpans[spanPointer].remainingRows--;
                visualColIdx++;
                spanPointer++;
            }

            const key = keys[visualColIdx];
            if (key && colFontMap[key]) {
                td.style.fontSize = `${colFontMap[key]}px`;
                td.style.fontWeight = '900';
            }

            const rs = parseInt(td.getAttribute('rowspan') || '1', 10);
            if (rs > 1 && key) {
                activeSpans.push({ remainingRows: rs - 1, colKey: key });
            }
            visualColIdx++;
        });
    });

    attachExcelDragHandlesToTable(tbl, sIdx);
}

function applyPrintMasterConfigToDOM() {
    const cfg = getPrintMasterConfig();
    const noticeBoard = document.getElementById('printableNoticeBoard');
    if (!noticeBoard) return;

    const sheets = noticeBoard.querySelectorAll('.print-sheet-page');
    sheets.forEach((sheet, sIdx) => {
        applyColumnStylesToSheet(sheet, sIdx, cfg);

        // Default Fit-to-Page (Width & Height) independent controls
        if (cfg.autoFitWidth) {
            sheet.style.width = '100%';
            sheet.style.maxWidth = '100%';
        } else {
            sheet.style.width = 'auto';
            sheet.style.maxWidth = 'none';
        }

        if (cfg.autoFitHeight) {
            sheet.style.maxHeight = '278mm';
            sheet.style.overflow = 'hidden';
        } else {
            sheet.style.maxHeight = 'none';
            sheet.style.overflow = 'visible';
        }
    });
}

function attachExcelDragHandlesToTable(tbl, pageIdx) {
    const thRow = tbl.querySelector('thead tr');
    if (!thRow) return;

    const keys = pageIdx === 0 ? P1_KEYS : P2_KEYS;
    const ths = Array.from(thRow.cells);

    ths.forEach((th, colIdx) => {
        const key = keys[colIdx];
        if (!key) return;

        th.style.position = 'relative';
        if (th.querySelector('.excel-col-resizer')) return;

        const handle = document.createElement('span');
        handle.className = 'excel-col-resizer no-print';
        handle.title = 'எக்செல் போல இழுத்து அகலத்தை மாற்றவும்';
        handle.style.cssText = `
            position: absolute;
            top: 0;
            right: -3px;
            width: 7px;
            height: 100%;
            cursor: col-resize;
            user-select: none;
            z-index: 20;
            background: transparent;
        `;

        handle.addEventListener('mouseenter', () => {
            handle.style.background = 'rgba(37, 99, 235, 0.45)';
        });
        handle.addEventListener('mouseleave', () => {
            handle.style.background = 'transparent';
        });

        handle.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();

            const cfg = getPrintMasterConfig();
            const widthObj = pageIdx === 0 ? cfg.p1Width : cfg.p2Width;
            const startX = e.clientX;
            const startWidth = Number(widthObj[key]) || th.getBoundingClientRect().width || 60;

            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';

            function onMouseMove(ev) {
                const delta = ev.clientX - startX;
                widthObj[key] = Math.max(28, Math.round(startWidth + delta));
                applyPrintMasterConfigToDOM();
            }

            function onMouseUp() {
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                savePrintMasterConfig(cfg);
            }

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });

        th.appendChild(handle);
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

    const renderPageBlock = (prefix, titleText, keysList, wObj, fObj) => `
        <div class="border border-slate-300 rounded-xl p-3 bg-slate-50 space-y-2">
            <div class="text-xs font-black text-blue-950">${titleText}</div>
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-xs">
                ${keysList.map(k => `
                    <div class="bg-white p-2 rounded border border-slate-200 space-y-1">
                        <div class="font-black text-slate-900 uppercase">${k}</div>
                        <div>
                            <label class="text-[10px] font-bold text-slate-500">அகலம் (px)</label>
                            <input type="number" step="1" min="28" max="500" id="${prefix}_w_${k}" value="${wObj[k]}" class="w-full border rounded px-1.5 py-0.5 font-extrabold text-slate-950">
                        </div>
                        <div>
                            <label class="text-[10px] font-bold text-blue-700">எழுத்து (px)</label>
                            <input type="number" step="0.5" min="9" max="48" id="${prefix}_f_${k}" value="${fObj[k]}" class="w-full border border-blue-200 rounded px-1.5 py-0.5 font-extrabold text-blue-950">
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;

    modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-5 space-y-4 border-2 border-blue-900 text-slate-800 max-h-[92vh] overflow-y-auto">
            <div class="flex justify-between items-center border-b pb-2">
                <h3 class="text-base font-extrabold text-blue-950">📏 நெடுவரிசை அகலம் & எழுத்து அளவு (Page 1 & Page 2)</h3>
                <button onclick="closeManualColWidthModal()" class="text-slate-500 hover:text-red-600 font-bold">✖</button>
            </div>

            <div class="bg-blue-50 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center gap-4 text-xs font-bold text-slate-900">
                <label class="inline-flex items-center gap-1.5 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-blue-300">
                    <input type="checkbox" id="cfg_fit_width" ${cfg.autoFitWidth ? 'checked' : ''} class="w-4 h-4 accent-blue-700">
                    ↔️ Fit to Page (அகலம்)
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-emerald-300">
                    <input type="checkbox" id="cfg_fit_height" ${cfg.autoFitHeight ? 'checked' : ''} class="w-4 h-4 accent-emerald-700">
                    ↕️ Fit to Page (உயரம்)
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-amber-400">
                    <input type="checkbox" id="cfg_scale_font" ${cfg.scaleFontWithWidth ? 'checked' : ''} class="w-4 h-4 accent-amber-600">
                    🔤 அகலத்திற்கு ஏற்ப எழுத்து அளவு மாறும்
                </label>
            </div>

            ${renderPageBlock('p1', '📄 முதல் பக்கம் (Page 1 - Notice Board)', P1_KEYS, cfg.p1Width, cfg.p1Font)}
            ${renderPageBlock('p2', '📄 இரண்டாம் பக்கம் (Page 2 - QP & Committee)', P2_KEYS, cfg.p2Width, cfg.p2Font)}

            <div class="flex justify-between items-center pt-2 border-t gap-2">
                <button type="button" onclick="resetManualColWidths()" class="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-3 py-1.5 rounded-lg text-xs">🔃 இயல்பு நிலை (Default Fit)</button>
                <div class="flex gap-2">
                    <button type="button" onclick="closeManualColWidthModal()" class="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-1.5 rounded-lg text-xs">ரத்து</button>
                    <button type="button" onclick="saveManualColWidths()" class="bg-blue-700 hover:bg-blue-800 text-white font-bold px-4 py-1.5 rounded-lg text-xs shadow">✅ அப்ளை செய்</button>
                </div>
            </div>
        </div>
    `;
    modal.classList.remove('hidden');
}

function closeManualColWidthModal() {
    const modal = document.getElementById('manualColWidthModal');
    if (modal) modal.classList.add('hidden');
}

function saveManualColWidths() {
    const readPx = (id, fallback) => {
        const v = parseFloat(document.getElementById(id)?.value);
        return (!isNaN(v) && v > 0) ? v : fallback;
    };

    const p1Width = {};
    const p1Font = {};
    P1_KEYS.forEach(k => {
        p1Width[k] = readPx(`p1_w_${k}`, DEFAULT_PRINT_MASTER_CFG.p1Width[k]);
        p1Font[k] = readPx(`p1_f_${k}`, DEFAULT_PRINT_MASTER_CFG.p1Font[k]);
    });

    const p2Width = {};
    const p2Font = {};
    P2_KEYS.forEach(k => {
        p2Width[k] = readPx(`p2_w_${k}`, DEFAULT_PRINT_MASTER_CFG.p2Width[k]);
        p2Font[k] = readPx(`p2_f_${k}`, DEFAULT_PRINT_MASTER_CFG.p2Font[k]);
    });

    const updated = {
        autoFitWidth: Boolean(document.getElementById('cfg_fit_width')?.checked),
        autoFitHeight: Boolean(document.getElementById('cfg_fit_height')?.checked),
        scaleFontWithWidth: Boolean(document.getElementById('cfg_scale_font')?.checked),
        p1Width,
        p2Width,
        p1Font,
        p2Font
    };

    savePrintMasterConfig(updated);
    applyPrintMasterConfigToDOM();
    closeManualColWidthModal();
}

function resetManualColWidths() {
    localStorage.removeItem(getPrintMasterStorageKey());
    applyPrintMasterConfigToDOM();
    closeManualColWidthModal();
}

(function attachPrintMasterHook() {
    function injectButton() {
        const outArea = document.getElementById('generatedOutputArea');
        if (!outArea || document.getElementById('btnManualColWidth')) return;
        const btnRow = outArea.querySelector('.no-print .flex.flex-wrap.gap-1\\.5') || outArea.querySelector('.no-print > div:first-child > div:last-child');
        if (!btnRow) return;

        const btn = document.createElement('button');
        btn.id = 'btnManualColWidth';
        btn.type = 'button';
        btn.onclick = openManualColWidthModal;
        btn.className = 'bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs shadow';
        btn.textContent = '📏 அகலம் & எழுத்து';
        btnRow.appendChild(btn);
    }

    if (typeof window.generateFinalOutputs === 'function' && !window._origGenerateFinalOutputsMaster) {
        window._origGenerateFinalOutputsMaster = window.generateFinalOutputs;
        window.generateFinalOutputs = function (...args) {
            const res = window._origGenerateFinalOutputsMaster.apply(this, args);
            injectButton();
            applyPrintMasterConfigToDOM();
            return res;
        };
    }

    setTimeout(() => {
        injectButton();
        applyPrintMasterConfigToDOM();
    }, 300);
})();
