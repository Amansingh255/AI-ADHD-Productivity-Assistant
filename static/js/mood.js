/* ═══ Mood Tracker ═══ */

let currentMood = 0;
let moodEntries = [];

async function loadMood() {
    try {
        const res = await fetch('/api/mood');
        moodEntries = await res.json();
        renderMoodHistory();
        renderMoodChart();
    } catch (e) {
        console.error('Mood load error:', e);
    }
}

function renderMoodHistory() {
    const list = document.getElementById('mood-history');
    if (moodEntries.length === 0) {
        list.innerHTML = '<p class="empty-state">No check-ins yet. How are you feeling today?</p>';
        return;
    }

    const moodIcons = { 1: '😴', 2: '😐', 3: '😊', 4: '🔥', 5: '⚡' };
    
    list.innerHTML = moodEntries.slice(0, 5).map(entry => {
        const d = new Date(entry.created_at);
        const timeStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return `
        <div class="mood-entry">
            <div class="mood-emoji">${moodIcons[entry.mood] || '😊'}</div>
            <div class="mood-entry-info">
                <div>Energy: ${entry.energy}/5</div>
                ${entry.note ? `<div style="font-size:0.8rem;color:var(--text-dim);margin-top:2px;">"${escapeHtml(entry.note)}"</div>` : ''}
            </div>
            <div class="mood-entry-date">${timeStr}</div>
        </div>`;
    }).join('');
}

function renderMoodChart() {
    const chart = document.getElementById('mood-chart');
    if (moodEntries.length === 0) {
        chart.innerHTML = '<div style="color:var(--text-dim);text-align:center;width:100%">Not enough data</div>';
        return;
    }

    // Group by day for the last 7 days from the entries (they are returned descending)
    // For a simple chart, just show the last 7 entries' mood values
    const recent = [...moodEntries].reverse().slice(-7);
    
    chart.innerHTML = recent.map(entry => {
        const heightPct = (entry.mood / 5) * 100;
        let color = 'var(--cyan)';
        if (entry.mood >= 4) color = 'var(--emerald)';
        if (entry.mood <= 2) color = 'var(--rose)';
        
        const d = new Date(entry.created_at);
        const label = d.toLocaleDateString(undefined, { weekday: 'short' });
        
        return `
        <div class="chart-bar-group">
            <div class="chart-value">${entry.mood}</div>
            <div class="chart-bar" style="height:${heightPct}%; background:${color}"></div>
            <div class="chart-label">${label}</div>
        </div>`;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    // Mood selection
    document.querySelectorAll('.mood-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentMood = parseInt(btn.dataset.mood);
            document.getElementById('save-mood-btn').disabled = false;
        });
    });

    // Save mood
    document.getElementById('save-mood-btn').addEventListener('click', async () => {
        if (!currentMood) return;
        
        const energy = document.getElementById('energy-slider').value;
        const note = document.getElementById('mood-note').value.trim();
        
        await api('/api/mood', 'POST', { mood: currentMood, energy: parseInt(energy), note });
        
        showToast('Check-in saved! +5 XP ✨', 'xp');
        
        // Reset form
        document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
        currentMood = 0;
        document.getElementById('energy-slider').value = 3;
        document.getElementById('mood-note').value = '';
        document.getElementById('save-mood-btn').disabled = true;
        
        loadMood();
        loadGamification(); // Refresh XP globally
    });
});
