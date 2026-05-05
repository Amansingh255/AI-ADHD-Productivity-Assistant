/* ═══ Statistics & Achievements ═══ */

const ALL_ACHIEVEMENTS = [
    { id: 'first_task', icon: '🌱', name: 'First Steps', desc: 'Complete your first task' },
    { id: 'focus_5', icon: '⏱️', name: 'Focus Novice', desc: 'Complete 5 focus sessions' },
    { id: 'streak_3', icon: '🔥', name: 'Consistency', desc: 'Reach a 3-day streak' },
    { id: 'streak_7', icon: '⚡', name: 'Unstoppable', desc: 'Reach a 7-day streak' },
    { id: 'level_5', icon: '🌟', name: 'Rising Star', desc: 'Reach Level 5' },
    { id: 'level_10', icon: '👑', name: 'Productivity King', desc: 'Reach Level 10' },
    { id: 'mood_logger', icon: '😊', name: 'Self-Aware', desc: 'Log your mood 5 times' },
    { id: 'brain_dump', icon: '🧠', name: 'Mind Cleared', desc: 'Use the AI Organizer' }
];

async function loadStats() {
    try {
        const [statsRes, gamRes] = await Promise.all([
            fetch('/api/stats'), 
            fetch('/api/gamification')
        ]);
        const stats = await statsRes.json();
        const gamification = await gamRes.json();
        
        renderStatsCharts(stats);
        renderAchievements(gamification);
        checkNewAchievements(stats, gamification);
    } catch (e) {
        console.error('Stats load error:', e);
    }
}

function renderStatsCharts(stats) {
    // Tasks Chart
    const tasksChart = document.getElementById('stats-tasks-chart');
    if (stats.weekly_tasks && stats.weekly_tasks.length > 0) {
        const maxTasks = Math.max(...stats.weekly_tasks.map(d => d.count), 1);
        tasksChart.innerHTML = stats.weekly_tasks.map(day => {
            const h = (day.count / maxTasks) * 100;
            return `
            <div class="chart-bar-group">
                <div class="chart-value">${day.count}</div>
                <div class="chart-bar" style="height:${h}%; background:var(--violet)"></div>
                <div class="chart-label">${day.day}</div>
            </div>`;
        }).join('');
    } else {
        tasksChart.innerHTML = '<p class="empty-state">No data yet</p>';
    }

    // Focus Chart
    const focusChart = document.getElementById('stats-focus-chart');
    if (stats.weekly_focus && stats.weekly_focus.length > 0) {
        const maxFocus = Math.max(...stats.weekly_focus.map(d => d.minutes), 1);
        focusChart.innerHTML = stats.weekly_focus.map(day => {
            const h = (day.minutes / maxFocus) * 100;
            return `
            <div class="chart-bar-group">
                <div class="chart-value">${day.minutes}m</div>
                <div class="chart-bar" style="height:${h}%; background:var(--cyan)"></div>
                <div class="chart-label">${day.day}</div>
            </div>`;
        }).join('');
    } else {
        focusChart.innerHTML = '<p class="empty-state">No data yet</p>';
    }

    // Mood Chart
    const moodChart = document.getElementById('stats-mood-chart');
    if (stats.weekly_mood && stats.weekly_mood.length > 0) {
        moodChart.innerHTML = stats.weekly_mood.map(day => {
            const h = (day.mood / 5) * 100;
            let color = 'var(--cyan)';
            if (day.mood >= 4) color = 'var(--emerald)';
            if (day.mood > 0 && day.mood <= 2) color = 'var(--rose)';
            if (day.mood === 0) color = 'rgba(255,255,255,0.1)'; // No data

            return `
            <div class="chart-bar-group">
                <div class="chart-value">${day.mood > 0 ? day.mood : '-'}</div>
                <div class="chart-bar" style="height:${h > 0 ? h : 5}%; background:${color}"></div>
                <div class="chart-label">${day.day}</div>
            </div>`;
        }).join('');
    } else {
        moodChart.innerHTML = '<p class="empty-state">No data yet</p>';
    }
}

function renderAchievements(gamification) {
    const grid = document.getElementById('achievements-grid');
    const unlockedIds = gamification.achievements || [];
    
    grid.innerHTML = ALL_ACHIEVEMENTS.map(ach => {
        const isUnlocked = unlockedIds.includes(ach.id);
        const lockedClass = isUnlocked ? '' : 'locked';
        return `
        <div class="achievement ${lockedClass}">
            <div class="ach-icon">${ach.icon}</div>
            <div class="ach-name">${ach.name}</div>
            <div class="ach-desc">${ach.desc}</div>
        </div>`;
    }).join('');
}

// Automatically unlock achievements if criteria are met
async function checkNewAchievements(stats, gam) {
    const unlocked = gam.achievements || [];
    const newlyUnlocked = [];

    const unlock = async (id, xpBonus) => {
        if (!unlocked.includes(id)) {
            newlyUnlocked.push(id);
            await api('/api/gamification/achievements', 'POST', { achievement_id: id, xp_bonus: xpBonus });
            const ach = ALL_ACHIEVEMENTS.find(a => a.id === id);
            showToast(`Achievement Unlocked: ${ach.name}! +${xpBonus} XP 🏆`, 'xp');
        }
    };

    if (gam.tasks_completed >= 1) await unlock('first_task', 50);
    // Rough estimate for focus_5 based on total focus minutes (assume avg 25 min)
    if (gam.focus_minutes >= 125) await unlock('focus_5', 100); 
    if (gam.longest_streak >= 3) await unlock('streak_3', 150);
    if (gam.longest_streak >= 7) await unlock('streak_7', 300);
    if (gam.level >= 5) await unlock('level_5', 200);
    if (gam.level >= 10) await unlock('level_10', 500);

    if (newlyUnlocked.length > 0) {
        // Reload to update UI
        loadGamification();
        setTimeout(loadStats, 1000); // Reload stats after a delay
    }
}
