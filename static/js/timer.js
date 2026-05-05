/* ═══ Focus Timer ═══ */

let timerInterval = null;
let timerSeconds = 25 * 60;
let timerTotal = 25 * 60;
let timerRunning = false;
let timerInitialized = false;

function initTimer() {
    if (timerInitialized) { updateTimerDisplay(); return; }
    timerInitialized = true;

    // Add SVG gradient
    const svg = document.querySelector('.timer-ring svg');
    if (svg && !document.getElementById('timer-gradient')) {
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        defs.innerHTML = `<linearGradient id="timer-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:#7c3aed"/><stop offset="100%" style="stop-color:#06b6d4"/></linearGradient>`;
        svg.prepend(defs);
    }

    document.getElementById('timer-start').addEventListener('click', startTimer);
    document.getElementById('timer-pause').addEventListener('click', pauseTimer);
    document.getElementById('timer-reset').addEventListener('click', resetTimer);

    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const mins = parseInt(btn.dataset.minutes);
            timerSeconds = mins * 60;
            timerTotal = mins * 60;
            timerRunning = false;
            clearInterval(timerInterval);
            document.getElementById('timer-start').style.display = '';
            document.getElementById('timer-pause').style.display = 'none';
            document.getElementById('timer-label').textContent = mins <= 5 ? 'Break Time' : 'Focus Time';
            updateTimerDisplay();
        });
    });
    updateTimerDisplay();
    loadSessionStats();
}

function startTimer() {
    if (timerRunning) return;
    timerRunning = true;
    document.getElementById('timer-start').style.display = 'none';
    document.getElementById('timer-pause').style.display = '';
    document.querySelector('.timer-ring-wrapper').classList.add('active');
    timerInterval = setInterval(() => {
        timerSeconds--;
        updateTimerDisplay();
        if (timerSeconds <= 0) {
            clearInterval(timerInterval);
            timerRunning = false;
            completeSession();
        }
    }, 1000);
}

function pauseTimer() {
    timerRunning = false;
    clearInterval(timerInterval);
    document.getElementById('timer-start').style.display = '';
    document.getElementById('timer-pause').style.display = 'none';
    document.querySelector('.timer-ring-wrapper').classList.remove('active');
}

function resetTimer() {
    pauseTimer();
    timerSeconds = timerTotal;
    updateTimerDisplay();
}

function updateTimerDisplay() {
    const mins = Math.floor(timerSeconds / 60);
    const secs = timerSeconds % 60;
    document.getElementById('timer-time').textContent =
        String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    // Update progress ring
    const circumference = 2 * Math.PI * 120; // r=120
    const progress = (timerTotal - timerSeconds) / timerTotal;
    const offset = circumference * (1 - progress);
    const ring = document.getElementById('timer-progress');
    if (ring) ring.style.strokeDashoffset = offset;
}

async function completeSession() {
    const mins = Math.round(timerTotal / 60);
    document.querySelector('.timer-ring-wrapper').classList.remove('active');
    document.getElementById('timer-start').style.display = '';
    document.getElementById('timer-pause').style.display = 'none';

    const oldLevel = gamificationData.level;
    await api('/api/sessions', 'POST', {
        duration_minutes: mins,
        completed: 1,
        session_type: mins <= 5 ? 'break' : 'focus',
        ended_at: new Date().toISOString()
    });
    showToast(`Session complete! +${mins * 2} XP 🎯`, 'xp');
    fireConfetti();
    await loadGamification();
    if (gamificationData.level > oldLevel) {
        showLevelUp(gamificationData.level, gamificationData.level_title);
    }
    loadSessionStats();
    timerSeconds = timerTotal;
    updateTimerDisplay();
}

async function loadSessionStats() {
    try {
        const res = await fetch('/api/stats');
        const stats = await res.json();
        document.getElementById('sessions-completed').textContent =
            stats.weekly_focus ? stats.weekly_focus.reduce((a, b) => a + (b.minutes > 0 ? 1 : 0), 0) : 0;
        document.getElementById('focus-minutes-today').textContent = stats.focus_today || 0;
    } catch (e) {}
}
