// ══════════════════════════════════════
//   TASKLY — server.js
//   Node.js + Express + SQLite
// ══════════════════════════════════════

const express  = require('express');
const Database = require('better-sqlite3');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');
const path     = require('path');
require('dotenv').config();

const app  = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET  = process.env.JWT_SECRET  || 'taskly-secret-change-in-production';
const CLAUDE_KEY  = process.env.ANTHROPIC_API_KEY || '';

// ── MIDDLEWARE ─────────────────────────
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── DATABASE SETUP ─────────────────────
const db = new Database(path.join(__dirname, 'taskly.db'));

db.exec(`
  PRAGMA journal_mode=WAL;

  CREATE TABLE IF NOT EXISTS users (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    email     TEXT    UNIQUE NOT NULL,
    name      TEXT    NOT NULL,
    password  TEXT    NOT NULL,
    avatar    TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    title      TEXT    NOT NULL,
    description TEXT   DEFAULT '',
    category   TEXT    DEFAULT 'work',
    priority   TEXT    DEFAULT 'media',
    due_date   TEXT,
    due_time   TEXT,
    done       INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS pomodoro_sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    task_id    INTEGER,
    mode       TEXT    DEFAULT 'focus',
    duration   INTEGER DEFAULT 25,
    completed  INTEGER DEFAULT 0,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// ── AUTH MIDDLEWARE ─────────────────────
function auth(req, res, next) {
  const header = req.headers['authorization'];
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido.' });
  }
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido ou expirado.' });
  }
}

// ══════════════════════════════════════
//   AUTH ROUTES
// ══════════════════════════════════════

// REGISTER
app.post('/api/register', async (req, res) => {
  const { name, email, password, avatar } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Nome, email e senha são obrigatórios.' });
  if (password.length < 6) return res.status(400).json({ error: 'Senha precisa ter mínimo 6 caracteres.' });
  const emailLower = email.toLowerCase().trim();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(emailLower);
  if (existing) return res.status(409).json({ error: 'Este email já está cadastrado.' });
  const hash = await bcrypt.hash(password, 10);
  const result = db.prepare('INSERT INTO users (name, email, password, avatar) VALUES (?,?,?,?)').run(name, emailLower, hash, avatar || null);
  // Seed default tasks
  const userId = result.lastInsertRowid;
  seedDefaultTasks(userId);
  const token = jwt.sign({ id: userId, email: emailLower, name }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: userId, name, email: emailLower, avatar: avatar || null } });
});

// LOGIN
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email e senha são obrigatórios.' });
  const emailLower = email.toLowerCase().trim();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(emailLower);
  if (!user) return res.status(401).json({ error: 'Conta não encontrada. Crie uma conta.' });
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(401).json({ error: 'Senha incorreta.' });
  const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, avatar: user.avatar } });
});

// GET ME
app.get('/api/me', auth, (req, res) => {
  const user = db.prepare('SELECT id, name, email, avatar, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json(user);
});

// ══════════════════════════════════════
//   TASK ROUTES
// ══════════════════════════════════════

// GET ALL TASKS
app.get('/api/tasks', auth, (req, res) => {
  const tasks = db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY due_date ASC, due_time ASC, created_at DESC').all(req.user.id);
  res.json(tasks.map(formatTask));
});

// CREATE TASK
app.post('/api/tasks', auth, (req, res) => {
  const { title, description, category, priority, due_date, due_time } = req.body;
  if (!title) return res.status(400).json({ error: 'Título é obrigatório.' });
  const result = db.prepare(
    'INSERT INTO tasks (user_id, title, description, category, priority, due_date, due_time) VALUES (?,?,?,?,?,?,?)'
  ).run(req.user.id, title, description || '', category || 'work', priority || 'media', due_date || null, due_time || null);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(formatTask(task));
});

// UPDATE TASK
app.patch('/api/tasks/:id', auth, (req, res) => {
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
  const { title, description, category, priority, due_date, due_time, done } = req.body;
  db.prepare(`
    UPDATE tasks SET
      title       = COALESCE(?, title),
      description = COALESCE(?, description),
      category    = COALESCE(?, category),
      priority    = COALESCE(?, priority),
      due_date    = COALESCE(?, due_date),
      due_time    = COALESCE(?, due_time),
      done        = COALESCE(?, done)
    WHERE id = ? AND user_id = ?
  `).run(title ?? null, description ?? null, category ?? null, priority ?? null, due_date ?? null, due_time ?? null, done !== undefined ? (done ? 1 : 0) : null, req.params.id, req.user.id);
  const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
  res.json(formatTask(updated));
});

// DELETE TASK
app.delete('/api/tasks/:id', auth, (req, res) => {
  const result = db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Tarefa não encontrada.' });
  res.json({ ok: true });
});

// ══════════════════════════════════════
//   STATS ROUTES
// ══════════════════════════════════════

app.get('/api/stats', auth, (req, res) => {
  const total   = db.prepare('SELECT COUNT(*) as c FROM tasks WHERE user_id = ?').get(req.user.id).c;
  const done    = db.prepare('SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND done = 1').get(req.user.id).c;
  const today   = new Date().toISOString().split('T')[0];
  const todayDone = db.prepare('SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND done = 1 AND due_date = ?').get(req.user.id, today).c;
  const todayTotal = db.prepare('SELECT COUNT(*) as c FROM tasks WHERE user_id = ? AND due_date = ?').get(req.user.id, today).c;
  const pomToday = db.prepare("SELECT COUNT(*) as c FROM pomodoro_sessions WHERE user_id = ? AND completed = 1 AND DATE(started_at) = DATE('now')").get(req.user.id).c;
  const pomTotal = db.prepare('SELECT COUNT(*) as c FROM pomodoro_sessions WHERE user_id = ? AND completed = 1').get(req.user.id).c;
  res.json({ total, done, todayDone, todayTotal, pomToday, pomTotal, completionRate: total > 0 ? Math.round(done / total * 100) : 0 });
});

// SAVE POMODORO SESSION
app.post('/api/pomodoro', auth, (req, res) => {
  const { task_id, mode, duration, completed } = req.body;
  const result = db.prepare('INSERT INTO pomodoro_sessions (user_id, task_id, mode, duration, completed) VALUES (?,?,?,?,?)').run(req.user.id, task_id || null, mode || 'focus', duration || 25, completed ? 1 : 0);
  res.status(201).json({ id: result.lastInsertRowid });
});

// ══════════════════════════════════════
//   AI ROUTE (Claude API proxy)
// ══════════════════════════════════════

app.post('/api/ai', async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ error: 'Mensagem não fornecida.' });
  if (!CLAUDE_KEY) {
    return res.json({ text: '⚠️ IA indisponível. Configure a variável ANTHROPIC_API_KEY no servidor para ativar o Claude.' });
  }
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        system: 'Você é Taskly AI, assistente de produtividade pessoal para brasileiros. Dê respostas práticas, motivadoras e concisas em português brasileiro. Crie planos concretos com horários quando relevante. Seja como um coach de produtividade. Máximo 6 linhas.',
        messages: [{ role: 'user', content: message }],
      }),
    });
    const data = await response.json();
    const text = data.content?.[0]?.text || 'Não consegui processar sua solicitação.';
    res.json({ text });
  } catch (e) {
    console.error('Claude API error:', e.message);
    res.status(500).json({ error: 'Erro ao contatar a IA.' });
  }
});

// ══════════════════════════════════════
//   HELPERS
// ══════════════════════════════════════

function formatTask(t) {
  return {
    id:          t.id,
    title:       t.title,
    desc:        t.description,
    cat:         t.category,
    pri:         t.priority,
    date:        t.due_date,
    time:        t.due_time,
    done:        t.done === 1,
    created_at:  t.created_at,
  };
}

function seedDefaultTasks(userId) {
  const tasks = [
    ['Fazer trabalho de Matemática', 'Capítulos 5 e 6',       'escola', 'alta',  '2026-04-02', '08:00', 0],
    ['Reunião de alinhamento',       'Discutir metas do Q2',  'work',   'media', '2026-04-02', '14:30', 0],
    ['Aula de React Avançado',       'Module 7: Context API', 'curso',  'media', '2026-04-02', '15:00', 0],
    ['Treino B — peito e tríceps',   'Série + cardio',        'gym',    'baixa', '2026-04-02', '19:00', 0],
    ['Entrega projeto cliente',      'Revisão final',         'freela', 'alta',  '2026-04-03', '17:00', 0],
    ['Revisão de Física',            'Eletromagnetismo',      'escola', 'alta',  '2026-04-02', '21:00', 1],
  ];
  const stmt = db.prepare('INSERT INTO tasks (user_id, title, description, category, priority, due_date, due_time, done) VALUES (?,?,?,?,?,?,?,?)');
  tasks.forEach(t => stmt.run(userId, ...t));
}

// ── SPA FALLBACK ──────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚀 Taskly rodando em http://localhost:${PORT}`);
  console.log(`📊 Banco de dados: taskly.db`);
  console.log(`🤖 IA: ${CLAUDE_KEY ? 'ATIVADA ✅' : 'DESATIVADA ⚠️  (configure ANTHROPIC_API_KEY)'}\n`);
});

module.exports = app;
