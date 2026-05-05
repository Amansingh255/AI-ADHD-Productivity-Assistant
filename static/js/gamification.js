/* ═══ Gamification ═══ */

const ACHIEVEMENTS = [
    { id: 'first_task', icon: '🎯', name: 'First Step', desc: 'Complete your first task', check: d => d.tasks_completed >= 1 },
    { id: 'ten_tasks', icon: '🔟', name: 'Decathlon', desc: 'Complete 10 tasks', check: d => d.tasks_completed >= 10 },
    { id: 'fifty_tasks', icon: '💪', name: 'Unstoppable', desc: 'Complete 50 tasks', check: d => d.tasks_completed >= 50 },
    { id: 'hundred_tasks', icon: '💯', name: 'Centurion', desc: 'Complete 100 tasks', check: d => d.tasks_completed >= 100 },
    { id: 'streak_3', icon: '🔥', name: 'On Fire', desc: '3-day streak', check: d => d.longest_streak >= 3 },
    { id: 'streak_7', icon: '⚡', name: 'Week Warrior', desc: '7-day streak', check: d => d.longest_streak >= 7 },
    { id: 'streak_14', icon: '🌟', name: 'Fortnight Focus', desc: '14-day streak', check: d => d.longest_streak >= 14 },
    { id: 'streak_30', icon: '👑', name: 'Monthly Master', desc: '30-day streak', check: d => d.longest_streak >= 30 },
    { id: 'focus_60', icon: '🧘', name: 'Deep Focus', desc: '60 min total focus', check: d => d.focus_minutes >= 60 },
    { id: 'focus_300', icon: '🚀', name: 'Focus Rocket', desc: '5 hours total focus', check: d => d.focus_minutes >= 300 },
    { id: 'focus_600', icon: '🌌', name: 'Flow State', desc: '10 hours total focus', check: d => d.focus_minutes >= 600 },
    { id: 'level_5', icon: '⭐', name: 'Rising Star', desc: 'Reach level 5', check: d => d.level >= 5 },
    { id: 'level_10', icon: '✨', name: 'Legendary', desc: 'Reach level 10', check: d => d.level >= 10 },
    { id: 'xp_500', icon: '💎', name: 'Diamond Mind', desc: 'Earn 500 XP', check: d => d.total_xp >= 500 },
    { id: 'xp_1000', icon: '🏆', name: 'Champion', desc: 'Earn 1000 XP', check: d => d.total_xp >= 1000 },
];

async function checkAchievements() {
    if (!gamificationData || !gamificationData.achievements) return;
    const unlocked = gamificationData.achievements;
    for (const ach of ACHIEVEMENTS) {
        if (!unlocked.includes(ach.id) && ach.check(gamificationData)) {
            await api('/api/gamification/achievements', 'POST', { achievement_id: ach.id, xp_bonus: 50 });
            showToast(`Achievement unlocked: ${ach.name} ${ach.icon} (+50 XP)`, 'xp');
            fireConfetti();
            await loadGamification();
        }
    }
}

function renderAchievements() {
    const grid = document.getElementById('achievements-grid');
    if (!grid) return;
    const unlocked = gamificationData.achievements || [];
    grid.innerHTML = ACHIEVEMENTS.map(a => `
        <div class="achievement ${unlocked.includes(a.id) ? '' : 'locked'}">
            <div class="ach-icon">${a.icon}</div>
            <div class="ach-name">${a.name}</div>
            <div class="ach-desc">${a.desc}</div>
        </div>`).join('');
}

// Check achievements periodically
setInterval(() => { if (gamificationData.level) checkAchievements(); }, 10000);
