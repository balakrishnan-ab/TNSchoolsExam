// ---------------------------------------------------------
// DESKTOP MENU BAR, NAVIGATION, SMART TOOLTIPS & APP BOOT
// ---------------------------------------------------------
const WORK_TAB_ORDER = ['teachers', 'subjects', 'strength', 'rooms', 'timetable', 'allocate', 'saved', 'duty', 'reports', 'settings'];

function toggleAppMenu(menuId) {
    const target = document.getElementById(menuId);
    const wasHidden = target ? target.classList.contains('hidden') : true;
    closeAllAppMenus();
    if (target && wasHidden) {
        target.classList.remove('hidden');
    }
}

function closeAllAppMenus() {
    document.querySelectorAll('.app-dropdown-menu').forEach(el => el.classList.add('hidden'));
}

document.addEventListener('click', function(e) {
    if (!e.target.closest('.menu-group')) {
        closeAllAppMenus();
    }
});

function openQuickReport(mode) {
    switchWorkTab('reports');
    const cTt = document.getElementById('repChkTimetable');
    const cSt = document.getElementById('repChkStrength');
    const cRm = document.getElementById('repChkRooms');
    if (cTt && cSt && cRm) {
        if (mode === 'timetable') {
            cTt.checked = true; cSt.checked = false; cRm.checked = false;
        } else if (mode === 'strength') {
            cTt.checked = false; cSt.checked = true; cRm.checked = false;
        } else if (mode === 'rooms') {
            cTt.checked = false; cSt.checked = false; cRm.checked = true;
        } else {
            cTt.checked = true; cSt.checked = true; cRm.checked = true;
        }
    }
    renderReportsPage();
}

function openAboutFaqModal() {
    const m = document.getElementById('aboutFaqModal');
    if (m) m.classList.remove('hidden');
}

function closeAboutFaqModal() {
    const m = document.getElementById('aboutFaqModal');
    if (m) m.classList.add('hidden');
}

function enterSchoolWorkspace() {
    document.getElementById('authSection').classList.add('hidden');
    document.getElementById('adminSection').classList.add('hidden');
    document.getElementById('schoolSection').classList.remove('hidden');
    document.getElementById('userBadgeArea').classList.remove('hidden');

    const impBanner = document.getElementById('adminImpersonateBanner');
    const impText = document.getElementById('adminImpersonateSchoolText');
    if (isAdminImpersonating) {
        if (impBanner) impBanner.classList.remove('hidden');
        if (impText) impText.textContent = `தேர்ந்தெடுக்கப்பட்ட பள்ளி: ${currentSchool.name} (${currentSchool.code}) — நீங்கள் இப்போது இப்பள்ளியின் தேர்வு அட்டவணை, அறை ஒதுக்கீடு மற்றும் அனைத்து விவரங்களையும் பார்க்கவும் மாற்றவும் முடியும்.`;
        document.getElementById('loggedSchoolBadge').textContent = `🛡️ Admin → ${currentSchool.name}`;
    } else {
        if (impBanner) impBanner.classList.add('hidden');
        document.getElementById('loggedSchoolBadge').textContent = `🏫 ${currentSchool.name}`;
    }

    document.getElementById('setSchoolName').value = currentSchool.name;
    initExamCycles();
    switchWorkTab('teachers');
}

function stepWorkTab(delta) {
    const dd = document.getElementById('workTabDropdown');
    const curr = dd ? dd.value : 'teachers';
    const idx = WORK_TAB_ORDER.indexOf(curr);
    const nextIdx = (idx + delta + WORK_TAB_ORDER.length) % WORK_TAB_ORDER.length;
    switchWorkTab(WORK_TAB_ORDER[nextIdx]);
}

function switchWorkTab(tabName) {
    document.querySelectorAll('.work-view').forEach(el => el.classList.add('hidden'));
    const targetView = document.getElementById(`workView-${tabName}`);
    if (targetView) targetView.classList.remove('hidden');

    const dd = document.getElementById('workTabDropdown');
    if (dd) dd.value = tabName;

    if (tabName === 'teachers') renderTeachersTable();
    if (tabName === 'subjects') renderClassesAndSubjectsMaster();
    if (tabName === 'strength') setupStrengthView();
    if (tabName === 'rooms') { renderRoomColRowInputs(); renderRoomsTable(); }
    if (tabName === 'timetable') setupTimetableView();
    if (tabName === 'allocate') setupAllocationView();
    if (tabName === 'saved') refreshSavedPlansView();
    if (tabName === 'duty') setupDutyView();
    if (tabName === 'reports') renderReportsPage();

    applyExamReadOnlyLock();
}

// Smart Floating Tip Popup on Hover & Focus
(function initSmartTipPopups() {
    const popup = document.getElementById('smartTipPopup');
    if (!popup) return;

    function showTip(el) {
        const msg = el.getAttribute('data-tip');
        if (!msg) return;
        popup.innerHTML = `<span class="tip-badge">TIP</span>${msg}`;
        popup.classList.add('visible');

        const rect = el.getBoundingClientRect();
        const popRect = popup.getBoundingClientRect();
        let top = rect.top - popRect.height - 8;
        if (top < 8) top = rect.bottom + 8;
        let left = rect.left;
        if (left + popRect.width > window.innerWidth - 12) {
            left = window.innerWidth - popRect.width - 12;
        }
        if (left < 8) left = 8;

        popup.style.top = `${top}px`;
        popup.style.left = `${left}px`;
    }

    function hideTip() {
        popup.classList.remove('visible');
    }

    document.addEventListener('mouseover', (e) => {
        const target = e.target.closest('[data-tip]');
        if (target) showTip(target);
    });
    document.addEventListener('mouseout', (e) => {
        const target = e.target.closest('[data-tip]');
        if (target) hideTip();
    });
    document.addEventListener('focusin', (e) => {
        const target = e.target.closest('[data-tip]');
        if (target) showTip(target);
    });
    document.addEventListener('focusout', (e) => {
        const target = e.target.closest('[data-tip]');
        if (target) hideTip();
    });
})();

window.onload = async function() {
    updateCloudBadge();
    await pullSchoolsFromCloud();
    const sess = getData(KEY_SESSION, null);
    if (sess) {
        if (sess.role === 'admin') {
            await syncAllFromCloud(false);
            enterAdminDashboard();
        } else if (sess.role === 'school') {
            const schools = getData(KEY_SCHOOLS, []);
            const found = schools.find(s => s.id === sess.schoolId && s.active);
            if (found) {
                currentSchool = found;
                await pullSchoolWorkspaceFromCloud(found.id);
                enterSchoolWorkspace();
            }
        }
    }
};
