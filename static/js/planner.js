/* ═══ Daily Planner & Brain Dump ═══ */

let currentSchedule = [];

async function loadPlanner() {
    try {
        const res = await fetch('/api/daily-plan');
        currentSchedule = await res.json();
        renderSchedule();
    } catch (e) {
        console.error('Planner load error:', e);
    }
}

function renderSchedule() {
    const list = document.getElementById('schedule-list');
    if (currentSchedule.length === 0) {
        list.innerHTML = '<p class="empty-state">Nothing scheduled yet!</p>';
        return;
    }

    list.innerHTML = currentSchedule.map(item => {
        const isChecked = item.completed ? 'checked' : '';
        const isCompletedClass = item.completed ? 'completed' : '';
        
        // Convert 09:00 to 9:00 AM format
        let [hours, mins] = item.time_block.split(':');
        hours = parseInt(hours);
        const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12 || 12;
        const timeFormatted = `${hours}:${mins} ${ampm}`;

        return `
        <div class="schedule-item ${isCompletedClass}">
            <button class="schedule-check ${isChecked}" onclick="toggleSchedule(${item.id}, ${item.completed})">✓</button>
            <div class="schedule-time">${timeFormatted}</div>
            <div class="schedule-task-text">${escapeHtml(item.task_title)}</div>
            <button class="schedule-del" onclick="deleteSchedule(${item.id})">✖</button>
        </div>`;
    }).join('');
}

async function toggleSchedule(id, isCompleted) {
    await api('/api/daily-plan/' + id, 'PUT', { completed: isCompleted ? 0 : 1 });
    loadPlanner();
}

async function deleteSchedule(id) {
    if (!confirm('Remove this schedule block?')) return;
    await api('/api/daily-plan/' + id, 'DELETE');
    loadPlanner();
}

// ─── Event Listeners ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    // Add Schedule Block
    document.getElementById('add-schedule-btn').addEventListener('click', async () => {
        const taskTitle = document.getElementById('schedule-task-input').value.trim();
        const timeBlock = document.getElementById('time-block-select').value;
        if (!taskTitle) return showToast('Please enter a task', 'error');

        await api('/api/daily-plan', 'POST', { time_block: timeBlock, task_title: taskTitle });
        document.getElementById('schedule-task-input').value = '';
        showToast('Added to schedule! 📅');
        loadPlanner();
    });

    // Enter key for schedule
    document.getElementById('schedule-task-input').addEventListener('keypress', e => {
        if (e.key === 'Enter') document.getElementById('add-schedule-btn').click();
    });

    // Save Brain Dump
    document.getElementById('save-dump-btn').addEventListener('click', async () => {
        const content = document.getElementById('brain-dump-input').value.trim();
        if (!content) return showToast('Dump is empty!', 'error');

        await api('/api/braindump', 'POST', { content });
        document.getElementById('brain-dump-input').value = '';
        showToast('Brain dump saved! 💾');
    });

    // AI Organize Dump
    document.getElementById('organize-dump-btn').addEventListener('click', async () => {
        const content = document.getElementById('brain-dump-input').value.trim();
        if (!content) return showToast('Enter some thoughts first!', 'error');

        showToast('AI is organizing your thoughts...', 'success');
        const tasksContainer = document.getElementById('organized-tasks');
        tasksContainer.innerHTML = '<div style="text-align:center"><span class="spinner"></span></div>';

        try {
            const res = await api('/api/ai/organize-dump', 'POST', { content });
            if (res.error) {
                tasksContainer.innerHTML = '';
                return showToast(res.error, 'error');
            }

            if (!res.tasks || res.tasks.length === 0) {
                tasksContainer.innerHTML = '<p class="empty-state">No actionable tasks found.</p>';
                return;
            }

            tasksContainer.innerHTML = res.tasks.map((t, index) => `
                <div class="org-task-item" id="org-task-${index}">
                    <div style="flex:1">
                        <strong>${escapeHtml(t.title)}</strong> <span class="task-tag priority-${t.priority.toLowerCase()}">${t.priority}</span>
                        ${t.description ? `<div style="font-size:0.8rem;color:var(--text-dim)">${escapeHtml(t.description)}</div>` : ''}
                    </div>
                    <button class="btn btn-sm btn-primary" onclick="addOrganizedTask('${escapeHtml(t.title)}', '${escapeHtml(t.description || '')}', '${t.priority.toLowerCase()}', ${index})">Add Task</button>
                </div>
            `).join('');
            
            showToast('Done! Add the tasks you want to keep. ✨');
        } catch (e) {
            tasksContainer.innerHTML = '';
            showToast('Failed to connect to AI. Check API key.', 'error');
        }
    });
});

async function addOrganizedTask(title, description, priority, index) {
    await api('/api/tasks', 'POST', { title, description, priority });
    document.getElementById(`org-task-${index}`).style.display = 'none';
    showToast('Task added! ✅');
    if (currentPage === 'tasks') loadTasks(); // Refresh if needed
}
