/* ═══ FocusFlow — Core App ═══ */

let currentPage = 'dashboard';
let gamificationData = {};

// ─── Navigation ────────────────────────────────────
function navigateTo(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    const pageEl = document.getElementById('page-' + page);
    const linkEl = document.querySelector(`[data-page="${page}"]`);
    if (pageEl) { pageEl.classList.add('active'); currentPage = page; }
    if (linkEl) linkEl.classList.add('active');
    // Close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');
    // Load page data
    if (page === 'dashboard') loadDashboard();
    else if (page === 'tasks') loadTasks();
    else if (page === 'timer') initTimer();
    else if (page === 'planner') loadPlanner();
    else if (page === 'mood') loadMood();
    else if (page === 'stats') loadStats();
    else if (page === 'settings') loadSettings();
}

// ─── Toast Notifications ───────────────────────────
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ─── Confetti ──────────────────────────────────────
function fireConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const particles = [];
    const colors = ['#7c3aed', '#06b6d4', '#10b981', '#f59e0b', '#f43f5e', '#fbbf24'];
    for (let i = 0; i < 80; i++) {
        particles.push({
            x: Math.random() * canvas.width, y: canvas.height + 10,
            vx: (Math.random() - 0.5) * 8, vy: -(Math.random() * 12 + 6),
            size: Math.random() * 6 + 3, color: colors[Math.floor(Math.random() * colors.length)],
            rotation: Math.random() * 360, rotSpeed: (Math.random() - 0.5) * 10, gravity: 0.15
        });
    }
    let frame = 0;
    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let alive = false;
        particles.forEach(p => {
            p.x += p.vx; p.y += p.vy; p.vy += p.gravity; p.rotation += p.rotSpeed;
            if (p.y < canvas.height + 50) alive = true;
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rotation * Math.PI / 180);
            ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
            ctx.restore();
        });
        frame++;
        if (alive && frame < 120) requestAnimationFrame(animate);
        else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    animate();
}

// ─── Level Up Modal ────────────────────────────────
function showLevelUp(level, title) {
    document.getElementById('levelup-level-text').textContent = 'Level ' + level;
    document.getElementById('levelup-title-text').textContent = title;
    document.getElementById('levelup-modal').style.display = 'flex';
    fireConfetti();
}
function closeLevelUp() {
    document.getElementById('levelup-modal').style.display = 'none';
}

// ─── Load Gamification Data ────────────────────────
async function loadGamification() {
    try {
        const res = await fetch('/api/gamification');
        gamificationData = await res.json();
        updateGamificationUI();
    } catch (e) { console.error('Gamification load error:', e); }
}

function updateGamificationUI() {
    const d = gamificationData;
    if (!d || !d.level) return;
    const pct = (d.xp_for_current_level / d.xp_for_next_level * 100).toFixed(0);
    // Sidebar
    const sLvl = document.getElementById('sidebar-level');
    const sXp = document.getElementById('sidebar-xp');
    const mLvl = document.getElementById('mobile-level');
    if (sLvl) sLvl.textContent = 'Lv. ' + d.level;
    if (sXp) sXp.style.width = pct + '%';
    if (mLvl) mLvl.textContent = 'Lv. ' + d.level;
    // Dashboard
    const dLvl = document.getElementById('dash-level-num');
    const dTitle = document.getElementById('dash-level-title');
    const dFill = document.getElementById('dash-xp-fill');
    const dText = document.getElementById('dash-xp-text');
    if (dLvl) dLvl.textContent = d.level;
    if (dTitle) dTitle.textContent = d.level_title;
    if (dFill) dFill.style.width = pct + '%';
    if (dText) dText.textContent = d.xp_for_current_level + ' / ' + d.xp_for_next_level + ' XP';
}

// ─── Load Dashboard ────────────────────────────────
async function loadDashboard() {
    try {
        const [statsRes, tasksRes] = await Promise.all([fetch('/api/stats'), fetch('/api/tasks')]);
        const stats = await statsRes.json();
        const tasks = await tasksRes.json();
        document.getElementById('dash-tasks-today').textContent = stats.tasks_today;
        document.getElementById('dash-focus-today').textContent = stats.focus_today + 'm';
        document.getElementById('dash-streak').textContent = gamificationData.current_streak || 0;
        document.getElementById('dash-xp').textContent = gamificationData.total_xp || 0;
        // Pending tasks
        const pending = tasks.filter(t => t.status === 'pending').slice(0, 5);
        const list = document.getElementById('dash-pending-list');
        if (pending.length === 0) {
            list.innerHTML = '<p class="empty-state">No pending tasks! 🎉</p>';
        } else {
            list.innerHTML = pending.map(t => `
                <div class="mini-task-item" onclick="navigateTo('tasks')">
                    <span class="task-tag priority-${t.priority}">${t.priority}</span>
                    <span>${escapeHtml(t.title)}</span>
                </div>`).join('');
        }
        // Greeting
        const hour = new Date().getHours();
        let greeting = hour < 12 ? 'Good morning!' : hour < 17 ? 'Good afternoon!' : 'Good evening!';
        document.getElementById('greeting-text').textContent = greeting + " Let's make today count.";
    } catch (e) { console.error('Dashboard load error:', e); }
}

// ─── Settings ──────────────────────────────────────
async function loadSettings() {
    try {
        const res = await fetch('/api/settings');
        const settings = await res.json();
        if (settings.gemini_api_key) {
            document.getElementById('api-key-input').value = settings.gemini_api_key;
        }
        if (settings.focus_duration) {
            document.getElementById('setting-focus-duration').value = settings.focus_duration;
        }
        if (settings.break_duration) {
            document.getElementById('setting-break-duration').value = settings.break_duration;
        }
    } catch (e) { console.error('Settings load error:', e); }
}

// ─── Utility ───────────────────────────────────────
function escapeHtml(text) {
    const d = document.createElement('div');
    d.textContent = text;
    return d.innerHTML;
}

// ─── API helper ────────────────────────────────────
async function api(url, method = 'GET', body = null) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    return res.json();
}

// ─── Init ──────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    // Nav links
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', e => {
            if (link.dataset.page) {
                e.preventDefault();
                navigateTo(link.dataset.page);
            }
        });
    });
    // Mobile menu
    document.getElementById('menu-toggle').addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('open');
    });
    // Settings save
    document.getElementById('save-api-key-btn').addEventListener('click', async () => {
        const key = document.getElementById('api-key-input').value.trim();
        if (!key) return showToast('Please enter an API key', 'error');
        await api('/api/settings', 'POST', { gemini_api_key: key });
        showToast('API key saved! ✨');
    });
    // Load initial data
    await loadGamification();
    loadDashboard();
});
