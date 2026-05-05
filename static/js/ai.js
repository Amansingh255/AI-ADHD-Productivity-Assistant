/* ═══ AI Chat ═══ */

document.addEventListener('DOMContentLoaded', () => {
    const sendBtn = document.getElementById('send-chat-btn');
    const chatInput = document.getElementById('chat-input');

    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });

    // Auto-resize textarea
    chatInput.addEventListener('input', () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
    });
});

async function sendMessage() {
    const input = document.getElementById('chat-input');
    const msg = input.value.trim();
    if (!msg) return;

    const messages = document.getElementById('chat-messages');
    // Add user message
    messages.innerHTML += `<div class="chat-msg user">
        <div class="chat-avatar">👤</div>
        <div class="chat-bubble">${escapeHtml(msg)}</div>
    </div>`;
    input.value = '';
    input.style.height = 'auto';
    messages.scrollTop = messages.scrollHeight;

    // Show typing indicator
    const typingId = 'typing-' + Date.now();
    messages.innerHTML += `<div class="chat-msg bot" id="${typingId}">
        <div class="chat-avatar">🤖</div>
        <div class="chat-bubble"><span class="spinner"></span> Thinking...</div>
    </div>`;
    messages.scrollTop = messages.scrollHeight;

    try {
        // Gather context
        let context = '';
        try {
            const [tasksRes, gamRes, statsRes] = await Promise.all([
                fetch('/api/tasks'), fetch('/api/gamification'), fetch('/api/stats')
            ]);
            const tasks = await tasksRes.json();
            const gam = await gamRes.json();
            const stats = await statsRes.json();
            const pending = tasks.filter(t => t.status === 'pending');
            context = `User has ${pending.length} pending tasks. Level ${gam.level} (${gam.total_xp} XP). ` +
                `${gam.current_streak}-day streak. ${stats.tasks_today} tasks done today. ` +
                `${stats.focus_today} min focus today. Pending tasks: ${pending.slice(0, 5).map(t => t.title).join(', ')}`;
        } catch (e) {}

        const res = await api('/api/ai/chat', 'POST', { message: msg, context });
        const typing = document.getElementById(typingId);

        if (res.error) {
            typing.querySelector('.chat-bubble').innerHTML = `⚠️ ${escapeHtml(res.error)}`;
        } else {
            // Simple markdown-like formatting
            let formatted = escapeHtml(res.response)
                .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*(.*?)\*/g, '<em>$1</em>')
                .replace(/\n- /g, '<br>• ')
                .replace(/\n/g, '<br>');
            typing.querySelector('.chat-bubble').innerHTML = formatted;
        }
    } catch (e) {
        const typing = document.getElementById(typingId);
        if (typing) typing.querySelector('.chat-bubble').innerHTML = '⚠️ Failed to connect. Check your API key in Settings.';
    }
    messages.scrollTop = messages.scrollHeight;
}


// AI Task Breakdown
async function breakTask(task) {
  const res = await fetch('/api/ai/break-task', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({task})
  });

  const data = await res.json();
  return data.result;
}

// Smart Suggestion
function getSmartSuggestion(userData) {
  const { mood, energy, pendingTasks } = userData;

  if (mood <= 3) return "Start with a small easy task.";
  if (energy >= 7) return "Do your hardest task now.";
  if (pendingTasks > 5) return "Focus on 1 task only.";

  return "Keep going!";
}
