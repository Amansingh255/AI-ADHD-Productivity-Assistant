/* ═══ Task Management ═══ */

let allTasks = [];
let taskFilter = 'all';

async function loadTasks() {
    try {
        const res = await fetch('/api/tasks');
        allTasks = await res.json();
        renderTasks();
    } catch (e) { console.error('Tasks load error:', e); }
}

function renderTasks() {
    const list = document.getElementById('task-list');
    let filtered = allTasks;
    if (taskFilter === 'pending') filtered = allTasks.filter(t => t.status === 'pending');
    else if (taskFilter === 'completed') filtered = allTasks.filter(t => t.status === 'completed');

    if (filtered.length === 0) {
        list.innerHTML = '<p class="empty-state">No tasks here yet. Add one above! ✨</p>';
        return;
    }
    list.innerHTML = filtered.map(t => renderTaskItem(t)).join('');
}

function renderTaskItem(t) {
    const checked = t.status === 'completed' ? 'checked' : '';
    const completedClass = t.status === 'completed' ? 'completed' : '';
    const subtasksHtml = (t.subtasks && t.subtasks.length > 0) ?
        `<div class="subtask-list">${t.subtasks.map(s => `
            <div class="subtask-item ${s.status === 'completed' ? 'completed' : ''}">
                <button class="subtask-check ${s.status === 'completed' ? 'checked' : ''}" 
                    onclick="toggleSubtask(${s.id}, '${s.status}')">✓</button>
                <span>${escapeHtml(s.title)}</span>
            </div>`).join('')}</div>` : '';
    const dueHtml = t.due_date ? `<span class="task-tag priority-medium">📅 ${t.due_date}</span>` : '';

    return `<div class="task-item ${completedClass}" data-id="${t.id}">
        <button class="task-check ${checked}" onclick="toggleTask(${t.id}, '${t.status}')">✓</button>
        <div class="task-body">
            <div class="task-title">${escapeHtml(t.title)}</div>
            ${t.description ? `<div class="task-desc">${escapeHtml(t.description)}</div>` : ''}
            <div class="task-meta">
                <span class="task-tag priority-${t.priority}">${t.priority}</span>
                ${dueHtml}
                <span class="task-tag" style="background:rgba(255,255,255,0.05);color:var(--gold)">+${t.xp_value} XP</span>
            </div>
            ${subtasksHtml}
        </div>
        <div class="task-actions">
            <button class="task-action-btn" onclick="breakdownTask(${t.id}, '${escapeHtml(t.title)}', '${escapeHtml(t.description || '')}')" title="AI Breakdown">🤖</button>
            <button class="task-action-btn" onclick="deleteTask(${t.id})" title="Delete">🗑️</button>
        </div>
    </div>`;
}

async function toggleTask(id, currentStatus) {
    const newStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    const oldLevel = gamificationData.level;
    await api('/api/tasks/' + id, 'PUT', { status: newStatus });
    if (newStatus === 'completed') {
        showToast('Task completed! 🎉', 'xp');
        fireConfetti();
    }
    await loadGamification();
    if (gamificationData.level > oldLevel) {
        showLevelUp(gamificationData.level, gamificationData.level_title);
    }
    loadTasks();
    if (currentPage === 'dashboard') loadDashboard();
}

async function toggleSubtask(id, currentStatus) {
    const newStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    await api('/api/tasks/' + id, 'PUT', { status: newStatus });
    if (newStatus === 'completed') showToast('Sub-task done! ✅', 'xp');
    await loadGamification();
    loadTasks();
}

async function deleteTask(id) {
    if (!confirm('Delete this task?')) return;
    await api('/api/tasks/' + id, 'DELETE');
    showToast('Task deleted');
    loadTasks();
}

async function breakdownTask(id, title, description) {
    showToast('AI is breaking down your task...', 'success');
    try {
        const res = await api('/api/ai/breakdown', 'POST', { title, description });
        if (res.error) { showToast(res.error, 'error'); return; }
        for (const step of res.steps) {
            await api('/api/tasks', 'POST', { title: step, parent_id: id, priority: 'medium' });
        }
        showToast(`Broken into ${res.steps.length} sub-tasks! 🧩`);
        loadTasks();
    } catch (e) { showToast('AI breakdown failed. Check API key.', 'error'); }
}

// ─── Event Listeners ───────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('add-task-btn').addEventListener('click', async () => {
        const title = document.getElementById('task-title-input').value.trim();
        if (!title) return showToast('Please enter a task title', 'error');
        await api('/api/tasks', 'POST', {
            title,
            description: document.getElementById('task-desc-input').value.trim(),
            priority: document.getElementById('task-priority-input').value,
            due_date: document.getElementById('task-due-input').value || null
        });
        document.getElementById('task-title-input').value = '';
        document.getElementById('task-desc-input').value = '';
        document.getElementById('task-due-input').value = '';
        showToast('Task added! 📝');
        loadTasks();
    });

    // Enter key to add task
    document.getElementById('task-title-input').addEventListener('keypress', e => {
        if (e.key === 'Enter') document.getElementById('add-task-btn').click();
    });

    // Filters
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            taskFilter = btn.dataset.filter;
            renderTasks();
        });
    });
});
