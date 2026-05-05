import os
import json
import sqlite3
from datetime import datetime, date, timedelta
from functools import wraps
from flask import Flask, render_template, request, jsonify, g, session, redirect, url_for
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = 'adhd-productivity-assistant-secret-key'

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'adhd_assistant.db')

# ─── Database Helpers ───────────────────────────────────────────────

def get_db():
    if 'db' not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA journal_mode=WAL")
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db

@app.teardown_appcontext
def close_db(exception):
    db = g.pop('db', None)
    if db is not None:
        db.close()

def init_db():
    db = sqlite3.connect(DATABASE)
    
    db.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            priority TEXT DEFAULT 'medium',
            status TEXT DEFAULT 'pending',
            due_date TEXT,
            parent_id INTEGER,
            position INTEGER DEFAULT 0,
            xp_value INTEGER DEFAULT 10,
            created_at TEXT DEFAULT (datetime('now')),
            completed_at TEXT,
            FOREIGN KEY (parent_id) REFERENCES tasks(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS focus_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            task_id INTEGER,
            duration_minutes INTEGER NOT NULL,
            completed INTEGER DEFAULT 0,
            session_type TEXT DEFAULT 'focus',
            started_at TEXT DEFAULT (datetime('now')),
            ended_at TEXT,
            FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS mood_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            mood INTEGER NOT NULL,
            energy INTEGER NOT NULL,
            note TEXT DEFAULT '',
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS gamification (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            total_xp INTEGER DEFAULT 0,
            level INTEGER DEFAULT 1,
            current_streak INTEGER DEFAULT 0,
            longest_streak INTEGER DEFAULT 0,
            last_active_date TEXT,
            tasks_completed INTEGER DEFAULT 0,
            focus_minutes INTEGER DEFAULT 0,
            achievements TEXT DEFAULT '[]',
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS brain_dumps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            content TEXT NOT NULL,
            processed INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            key TEXT,
            value TEXT NOT NULL,
            UNIQUE(user_id, key),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS daily_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            plan_date TEXT NOT NULL,
            time_block TEXT NOT NULL,
            task_title TEXT NOT NULL,
            completed INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
    ''')
    db.commit()
    db.close()

# ─── Initialize DB on startup ──────────────────────────────────────
init_db()

# ─── Authentication Decorator ────────────────────────────────────────

def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            if request.path.startswith('/api/'):
                return jsonify({'error': 'Unauthorized'}), 401
            return redirect(url_for('login'))
        return f(*args, **kwargs)
    return decorated_function

# ─── Page Routes ────────────────────────────────────────────────────

@app.route('/')
@login_required
def index():
    return render_template('index.html', username=session.get('username'))

@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form['username']
        password = request.form['password']
        
        db = get_db()
        user = db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        
        if user and check_password_hash(user['password_hash'], password):
            session['user_id'] = user['id']
            session['username'] = user['username']
            return redirect(url_for('index'))
            
        return render_template('login.html', error='Invalid credentials')
    return render_template('login.html')

@app.route('/register', methods=['GET', 'POST'])
def register():
    if request.method == 'POST':
        username = request.form['username']
        password = request.form['password']
        
        db = get_db()
        existing = db.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
        if existing:
            return render_template('register.html', error='Username already exists')
            
        hashed_password = generate_password_hash(password)
        cursor = db.execute("INSERT INTO users (username, password_hash) VALUES (?, ?)", (username, hashed_password))
        user_id = cursor.lastrowid
        
        # Initialize gamification for new user
        db.execute(
            "INSERT INTO gamification (user_id, total_xp, level, current_streak, longest_streak, last_active_date, tasks_completed, focus_minutes, achievements) VALUES (?, 0, 1, 0, 0, ?, 0, 0, '[]')", 
            (user_id, date.today().isoformat())
        )
        db.commit()
        
        session['user_id'] = user_id
        session['username'] = username
        return redirect(url_for('index'))
    return render_template('register.html')

@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))

# ─── Task API ───────────────────────────────────────────────────────

@app.route('/api/tasks', methods=['GET'])
@login_required
def get_tasks():
    user_id = session['user_id']
    db = get_db()
    tasks = db.execute(
        "SELECT * FROM tasks WHERE user_id = ? AND parent_id IS NULL ORDER BY position, created_at DESC", (user_id,)
    ).fetchall()
    result = []
    for task in tasks:
        t = dict(task)
        subtasks = db.execute(
            "SELECT * FROM tasks WHERE user_id = ? AND parent_id = ? ORDER BY position", (user_id, t['id'])
        ).fetchall()
        t['subtasks'] = [dict(s) for s in subtasks]
        result.append(t)
    return jsonify(result)

@app.route('/api/tasks', methods=['POST'])
@login_required
def create_task():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    priority = data.get('priority', 'medium')
    xp_map = {'urgent': 25, 'high': 20, 'medium': 15, 'low': 10}
    xp_value = xp_map.get(priority, 10)
    cursor = db.execute(
        "INSERT INTO tasks (user_id, title, description, priority, due_date, parent_id, xp_value) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user_id, data['title'], data.get('description', ''), priority,
         data.get('due_date'), data.get('parent_id'), xp_value)
    )
    db.commit()
    task = db.execute("SELECT * FROM tasks WHERE id = ? AND user_id = ?", (cursor.lastrowid, user_id)).fetchone()
    return jsonify(dict(task)), 201

@app.route('/api/tasks/<int:task_id>', methods=['PUT'])
@login_required
def update_task(task_id):
    user_id = session['user_id']
    db = get_db()
    data = request.json
    task = db.execute("SELECT * FROM tasks WHERE id = ? AND user_id = ?", (task_id, user_id)).fetchone()
    if not task:
        return jsonify({'error': 'Task not found'}), 404

    if data.get('status') == 'completed' and task['status'] != 'completed':
        data['completed_at'] = datetime.now().isoformat()
        # Award XP
        xp = task['xp_value']
        db.execute(
            "UPDATE gamification SET total_xp = total_xp + ?, tasks_completed = tasks_completed + 1 WHERE user_id = ?",
            (xp, user_id)
        )
        # Update level
        gam = db.execute("SELECT * FROM gamification WHERE user_id = ?", (user_id,)).fetchone()
        new_level = 1 + gam['total_xp'] // 100
        if new_level != gam['level']:
            db.execute("UPDATE gamification SET level = ? WHERE user_id = ?", (new_level, user_id))
        # Update streak
        update_streak(db, user_id)

    fields = []
    values = []
    for key in ['title', 'description', 'priority', 'status', 'due_date', 'position', 'completed_at']:
        if key in data:
            fields.append(f"{key} = ?")
            values.append(data[key])
    if fields:
        values.extend([task_id, user_id])
        db.execute(f"UPDATE tasks SET {', '.join(fields)} WHERE id = ? AND user_id = ?", values)
        db.commit()

    updated = db.execute("SELECT * FROM tasks WHERE id = ? AND user_id = ?", (task_id, user_id)).fetchone()
    return jsonify(dict(updated))

@app.route('/api/tasks/<int:task_id>', methods=['DELETE'])
@login_required
def delete_task(task_id):
    user_id = session['user_id']
    db = get_db()
    db.execute("DELETE FROM tasks WHERE parent_id = ? AND user_id = ?", (task_id, user_id))
    db.execute("DELETE FROM tasks WHERE id = ? AND user_id = ?", (task_id, user_id))
    db.commit()
    return jsonify({'success': True})

# ─── Focus Session API ──────────────────────────────────────────────

@app.route('/api/sessions', methods=['GET'])
@login_required
def get_sessions():
    user_id = session['user_id']
    db = get_db()
    sessions = db.execute(
        "SELECT * FROM focus_sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 50", (user_id,)
    ).fetchall()
    return jsonify([dict(s) for s in sessions])

@app.route('/api/sessions', methods=['POST'])
@login_required
def create_session():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    cursor = db.execute(
        "INSERT INTO focus_sessions (user_id, task_id, duration_minutes, completed, session_type, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
        (user_id, data.get('task_id'), data['duration_minutes'], data.get('completed', 0),
         data.get('session_type', 'focus'), data.get('ended_at'))
    )
    if data.get('completed'):
        xp = data['duration_minutes'] * 2
        db.execute(
            "UPDATE gamification SET total_xp = total_xp + ?, focus_minutes = focus_minutes + ? WHERE user_id = ?",
            (xp, data['duration_minutes'], user_id)
        )
        gam = db.execute("SELECT * FROM gamification WHERE user_id = ?", (user_id,)).fetchone()
        new_level = 1 + gam['total_xp'] // 100
        if new_level != gam['level']:
            db.execute("UPDATE gamification SET level = ? WHERE user_id = ?", (new_level, user_id))
        update_streak(db, user_id)
    db.commit()
    session_rec = db.execute("SELECT * FROM focus_sessions WHERE id = ? AND user_id = ?", (cursor.lastrowid, user_id)).fetchone()
    return jsonify(dict(session_rec)), 201

# ─── Mood API ───────────────────────────────────────────────────────

@app.route('/api/mood', methods=['GET'])
@login_required
def get_mood():
    user_id = session['user_id']
    db = get_db()
    entries = db.execute(
        "SELECT * FROM mood_entries WHERE user_id = ? ORDER BY created_at DESC LIMIT 30", (user_id,)
    ).fetchall()
    return jsonify([dict(e) for e in entries])

@app.route('/api/mood', methods=['POST'])
@login_required
def create_mood():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    cursor = db.execute(
        "INSERT INTO mood_entries (user_id, mood, energy, note) VALUES (?, ?, ?, ?)",
        (user_id, data['mood'], data['energy'], data.get('note', ''))
    )
    # Award XP for check-in
    db.execute("UPDATE gamification SET total_xp = total_xp + 5 WHERE user_id = ?", (user_id,))
    db.commit()
    entry = db.execute("SELECT * FROM mood_entries WHERE id = ? AND user_id = ?", (cursor.lastrowid, user_id)).fetchone()
    return jsonify(dict(entry)), 201

# ─── Gamification API ───────────────────────────────────────────────

@app.route('/api/gamification', methods=['GET'])
@login_required
def get_gamification():
    user_id = session['user_id']
    db = get_db()
    gam = db.execute("SELECT * FROM gamification WHERE user_id = ?", (user_id,)).fetchone()
    if gam:
        data = dict(gam)
        data['achievements'] = json.loads(data['achievements'])
        # Calculate level progress
        data['xp_for_current_level'] = data['total_xp'] % 100
        data['xp_for_next_level'] = 100
        data['level_title'] = get_level_title(data['level'])
        return jsonify(data)
    return jsonify({})

@app.route('/api/gamification/achievements', methods=['POST'])
@login_required
def unlock_achievement():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    gam = db.execute("SELECT * FROM gamification WHERE user_id = ?", (user_id,)).fetchone()
    achievements = json.loads(gam['achievements'])
    achievement_id = data['achievement_id']
    if achievement_id not in achievements:
        achievements.append(achievement_id)
        db.execute(
            "UPDATE gamification SET achievements = ?, total_xp = total_xp + ? WHERE user_id = ?",
            (json.dumps(achievements), data.get('xp_bonus', 50), user_id)
        )
        db.commit()
    return jsonify({'achievements': achievements})

# ─── Brain Dump API ─────────────────────────────────────────────────

@app.route('/api/braindump', methods=['GET'])
@login_required
def get_brain_dumps():
    user_id = session['user_id']
    db = get_db()
    dumps = db.execute(
        "SELECT * FROM brain_dumps WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", (user_id,)
    ).fetchall()
    return jsonify([dict(d) for d in dumps])

@app.route('/api/braindump', methods=['POST'])
@login_required
def create_brain_dump():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    cursor = db.execute(
        "INSERT INTO brain_dumps (user_id, content) VALUES (?, ?)", (user_id, data['content'])
    )
    db.commit()
    dump = db.execute("SELECT * FROM brain_dumps WHERE id = ? AND user_id = ?", (cursor.lastrowid, user_id)).fetchone()
    return jsonify(dict(dump)), 201

# ─── Daily Plan API ─────────────────────────────────────────────────

@app.route('/api/daily-plan', methods=['GET'])
@login_required
def get_daily_plan():
    user_id = session['user_id']
    db = get_db()
    plan_date = request.args.get('date', date.today().isoformat())
    plans = db.execute(
        "SELECT * FROM daily_plans WHERE user_id = ? AND plan_date = ? ORDER BY time_block",
        (user_id, plan_date)
    ).fetchall()
    return jsonify([dict(p) for p in plans])

@app.route('/api/daily-plan', methods=['POST'])
@login_required
def create_daily_plan():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    cursor = db.execute(
        "INSERT INTO daily_plans (user_id, plan_date, time_block, task_title) VALUES (?, ?, ?, ?)",
        (user_id, data.get('plan_date', date.today().isoformat()), data['time_block'], data['task_title'])
    )
    db.commit()
    plan = db.execute("SELECT * FROM daily_plans WHERE id = ? AND user_id = ?", (cursor.lastrowid, user_id)).fetchone()
    return jsonify(dict(plan)), 201

@app.route('/api/daily-plan/<int:plan_id>', methods=['PUT'])
@login_required
def update_daily_plan(plan_id):
    user_id = session['user_id']
    db = get_db()
    data = request.json
    db.execute(
        "UPDATE daily_plans SET completed = ? WHERE id = ? AND user_id = ?",
        (data.get('completed', 0), plan_id, user_id)
    )
    db.commit()
    return jsonify({'success': True})

@app.route('/api/daily-plan/<int:plan_id>', methods=['DELETE'])
@login_required
def delete_daily_plan(plan_id):
    user_id = session['user_id']
    db = get_db()
    db.execute("DELETE FROM daily_plans WHERE id = ? AND user_id = ?", (plan_id, user_id))
    db.commit()
    return jsonify({'success': True})

# ─── Settings API ───────────────────────────────────────────────────

@app.route('/api/settings', methods=['GET'])
@login_required
def get_settings():
    user_id = session['user_id']
    db = get_db()
    settings = db.execute("SELECT * FROM settings WHERE user_id = ?", (user_id,)).fetchall()
    return jsonify({s['key']: s['value'] for s in settings})

@app.route('/api/settings', methods=['POST'])
@login_required
def update_settings():
    user_id = session['user_id']
    db = get_db()
    data = request.json
    for key, value in data.items():
        db.execute(
            "INSERT OR REPLACE INTO settings (user_id, key, value) VALUES (?, ?, ?)",
            (user_id, key, str(value))
        )
    db.commit()
    return jsonify({'success': True})

# ─── AI API ─────────────────────────────────────────────────────────

@app.route('/api/ai/chat', methods=['POST'])
@login_required
def ai_chat():
    user_id = session['user_id']
    data = request.json
    message = data.get('message', '')
    context = data.get('context', '')

    db = get_db()
    settings = db.execute("SELECT * FROM settings WHERE user_id = ? AND key = 'gemini_api_key'", (user_id,)).fetchone()
    if not settings:
        return jsonify({'error': 'API key not configured. Please add your Gemini API key in Settings.'}), 400

    api_key = settings['value']

    try:
        import google.generativeai as genai
        genai.configure(api_key=api_key)
        model = genai.GenerativeModel('gemini-2.0-flash')

        system_prompt = """You are an ADHD Productivity Assistant — warm, encouraging, and understanding.
You specialize in helping people with ADHD manage tasks, focus, and productivity.
Keep responses concise, actionable, and supportive. Use bullet points and short paragraphs.
Never be judgmental. Celebrate small wins. Break things down into tiny steps.
If the user shares their task list or mood, give specific, personalized advice."""

        full_prompt = f"{system_prompt}\n\nUser context:\n{context}\n\nUser message: {message}"
        response = model.generate_content(full_prompt)
        return jsonify({'response': response.text})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/ai/breakdown', methods=['POST'])
@login_required
def ai_breakdown():
    user_id = session['user_id']
    data = request.json
    task_title = data.get('title', '')
    task_description = data.get('description', '')

    db = get_db()
    settings = db.execute("SELECT * FROM settings WHERE user_id = ? AND key = 'gemini_api_key'", (user_id,)).fetchone()
    if not settings:
        return jsonify({'error': 'API key not configured'}), 400

    api_key = settings['value']

    try:
        import google.generativeai as genai
        genai.configure(api_key=api_key)
        model = genai.GenerativeModel('gemini-2.0-flash')

        prompt = f"""Break down this task into 3-6 small, actionable sub-steps for someone with ADHD.
Each step should be:
- Very specific and concrete
- Achievable in 5-15 minutes
- Start with an action verb

Task: {task_title}
Description: {task_description}

Return ONLY a JSON array of strings, each being a sub-step. Example:
["Step 1", "Step 2", "Step 3"]"""

        response = model.generate_content(prompt)
        text = response.text.strip()
        # Extract JSON from response
        if '```' in text:
            text = text.split('```')[1]
            if text.startswith('json'):
                text = text[4:]
            text = text.strip()
        steps = json.loads(text)
        return jsonify({'steps': steps})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/ai/organize-dump', methods=['POST'])
@login_required
def ai_organize_dump():
    user_id = session['user_id']
    data = request.json
    dump_content = data.get('content', '')

    db = get_db()
    settings = db.execute("SELECT * FROM settings WHERE user_id = ? AND key = 'gemini_api_key'", (user_id,)).fetchone()
    if not settings:
        return jsonify({'error': 'API key not configured'}), 400

    api_key = settings['value']

    try:
        import google.generativeai as genai
        genai.configure(api_key=api_key)
        model = genai.GenerativeModel('gemini-2.0-flash')

        prompt = f"""Organize this brain dump into actionable tasks for someone with ADHD.
Group related items, prioritize them, and make each task specific and achievable.

Brain dump:
{dump_content}

Return ONLY a JSON array of objects with: title, priority (urgent/high/medium/low), description.
Example: [{{"title": "...", "priority": "medium", "description": "..."}}]"""

        response = model.generate_content(prompt)
        text = response.text.strip()
        if '```' in text:
            text = text.split('```')[1]
            if text.startswith('json'):
                text = text[4:]
            text = text.strip()
        tasks = json.loads(text)
        return jsonify({'tasks': tasks})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ─── Stats API ──────────────────────────────────────────────────────

@app.route('/api/stats', methods=['GET'])
@login_required
def get_stats():
    user_id = session['user_id']
    db = get_db()
    today = date.today().isoformat()
    week_ago = (date.today() - timedelta(days=7)).isoformat()

    tasks_today = db.execute(
        "SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND status = 'completed' AND date(completed_at) = ?", (user_id, today)
    ).fetchone()['count']

    tasks_week = db.execute(
        "SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND status = 'completed' AND date(completed_at) >= ?", (user_id, week_ago)
    ).fetchone()['count']

    focus_today = db.execute(
        "SELECT COALESCE(SUM(duration_minutes), 0) as total FROM focus_sessions WHERE user_id = ? AND completed = 1 AND date(started_at) = ?", (user_id, today)
    ).fetchone()['total']

    focus_week = db.execute(
        "SELECT COALESCE(SUM(duration_minutes), 0) as total FROM focus_sessions WHERE user_id = ? AND completed = 1 AND date(started_at) >= ?", (user_id, week_ago)
    ).fetchone()['total']

    pending_tasks = db.execute(
        "SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND status = 'pending' AND parent_id IS NULL", (user_id,)
    ).fetchone()['count']

    # Weekly data for charts
    weekly_tasks = []
    weekly_focus = []
    weekly_mood = []
    for i in range(6, -1, -1):
        d = (date.today() - timedelta(days=i)).isoformat()
        day_name = (date.today() - timedelta(days=i)).strftime('%a')

        tc = db.execute(
            "SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND status = 'completed' AND date(completed_at) = ?", (user_id, d)
        ).fetchone()['count']
        weekly_tasks.append({'day': day_name, 'count': tc})

        fm = db.execute(
            "SELECT COALESCE(SUM(duration_minutes), 0) as total FROM focus_sessions WHERE user_id = ? AND completed = 1 AND date(started_at) = ?", (user_id, d)
        ).fetchone()['total']
        weekly_focus.append({'day': day_name, 'minutes': fm})

        mood = db.execute(
            "SELECT COALESCE(AVG(mood), 0) as avg_mood, COALESCE(AVG(energy), 0) as avg_energy FROM mood_entries WHERE user_id = ? AND date(created_at) = ?", (user_id, d)
        ).fetchone()
        weekly_mood.append({'day': day_name, 'mood': round(mood['avg_mood'], 1), 'energy': round(mood['avg_energy'], 1)})

    return jsonify({
        'tasks_today': tasks_today,
        'tasks_week': tasks_week,
        'focus_today': focus_today,
        'focus_week': focus_week,
        'pending_tasks': pending_tasks,
        'weekly_tasks': weekly_tasks,
        'weekly_focus': weekly_focus,
        'weekly_mood': weekly_mood
    })

# ─── Helper Functions ───────────────────────────────────────────────

def update_streak(db, user_id):
    gam = db.execute("SELECT * FROM gamification WHERE user_id = ?", (user_id,)).fetchone()
    if not gam:
        return
    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    last_active = gam['last_active_date']

    if last_active == today:
        return
    elif last_active == yesterday:
        new_streak = gam['current_streak'] + 1
        longest = max(gam['longest_streak'], new_streak)
        db.execute(
            "UPDATE gamification SET current_streak = ?, longest_streak = ?, last_active_date = ? WHERE user_id = ?",
            (new_streak, longest, today, user_id)
        )
    else:
        db.execute(
            "UPDATE gamification SET current_streak = 1, last_active_date = ? WHERE user_id = ?",
            (today, user_id)
        )

def get_level_title(level):
    titles = {
        1: "Focus Seedling 🌱",
        2: "Task Sprout 🌿",
        3: "Focus Apprentice ⚡",
        4: "Productivity Explorer 🧭",
        5: "Task Warrior ⚔️",
        6: "Focus Adept 🎯",
        7: "Momentum Builder 🚀",
        8: "Zen Master 🧘",
        9: "Hyperfocus Hero 💫",
        10: "Productivity Legend 👑",
    }
    if level > 10:
        return f"Ascended Legend ✨ (Lv.{level})"
    return titles.get(level, f"Level {level}")

# ─── Run ────────────────────────────────────────────────────────────

if __name__ == '__main__':
    app.run(debug=True, port=5000)




import requests

@app.route('/api/ai/break-task', methods=['POST'])
def break_task():
    data = request.get_json()
    task = data.get('task', '')

    try:
        response = requests.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": "Bearer YOUR_API_KEY",
                "Content-Type": "application/json"
            },
            json={
                "model": "gpt-4o-mini",
                "messages": [
                    {"role": "system", "content": "You are an ADHD productivity assistant. Break tasks into small simple steps."},
                    {"role": "user", "content": f"Break this task into steps: {task}"}
                ]
            }
        )

        result = response.json()
        output = result["choices"][0]["message"]["content"]

        return jsonify({"result": output})

    except Exception as e:
        return jsonify({"error": str(e)})
