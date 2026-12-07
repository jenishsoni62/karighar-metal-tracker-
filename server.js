'use strict';
// Karigar Metal Tracker – give metal to a worker (karigar), record what comes back, see the balance and the wastage.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const express = require('express'), bcrypt = require('bcryptjs'), { DatabaseSync } = require('node:sqlite');

// ---------- where the data lives (kept OUTSIDE the app folder so a redeploy never wipes it) ----------
function pickData() {
  const tries = [process.env.DATA_DIR, path.join(__dirname, '..', 'karigar-data'), path.join(__dirname, 'data')].filter(Boolean);
  for (const d of tries) { try { fs.mkdirSync(d, { recursive: true }); fs.accessSync(d, fs.constants.W_OK); return d; } catch (e) { /* try next */ } }
  throw new Error('No writable data folder');
}
const DATA = pickData(); console.log('Data folder:', DATA);
const db = new DatabaseSync(path.join(DATA, 'karigar.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'staff', must_change INTEGER DEFAULT 1, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS metals(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, purity REAL NOT NULL, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS workers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT DEFAULT '', skill TEXT DEFAULT '', wastage_pct REAL DEFAULT 1.0, active INTEGER DEFAULT 1, demo INTEGER DEFAULT 0, note TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, job_no TEXT UNIQUE NOT NULL, worker_id INTEGER NOT NULL REFERENCES workers(id), metal_id INTEGER NOT NULL REFERENCES metals(id), design TEXT DEFAULT '', order_ref TEXT DEFAULT '', due_date TEXT, status TEXT NOT NULL DEFAULT 'open', opened_on TEXT NOT NULL, closed_on TEXT, loss_mg INTEGER, demo INTEGER DEFAULT 0, created_by INTEGER);
CREATE TABLE IF NOT EXISTS moves(id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('issue','finished','scrap')), weight_mg INTEGER NOT NULL, on_date TEXT NOT NULL, note TEXT DEFAULT '', created_by INTEGER, created_at INTEGER);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, at INTEGER, user_name TEXT, action TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS ix_moves_job ON moves(job_id); CREATE INDEX IF NOT EXISTS ix_jobs_worker ON jobs(worker_id);
`);

// ---------- first-run setup ----------
if (!db.prepare('SELECT 1 FROM users').get()) {
  db.prepare('INSERT INTO users(name,login,password_hash,role,must_change) VALUES(?,?,?,?,1)').run('Owner', 'owner', bcrypt.hashSync('owner123', 10), 'admin');
  console.log('First run: login "owner" / password "owner123" (you must change it at first login)');
}
if (!db.prepare('SELECT 1 FROM metals').get()) {
  const m = db.prepare('INSERT INTO metals(name,purity) VALUES(?,?)');
  [['Gold 24K (99.9)', 99.9], ['Gold 22K (91.6)', 91.6], ['Gold 18K (75)', 75], ['Gold 14K (58.5)', 58.5], ['Silver 999', 99.9], ['Silver 925 (Sterling)', 92.5]].forEach(x => m.run(...x));
}
const mg = g => Math.round(Number(g) * 1000), grams = v => Math.round(v) / 1000, today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const audit = (u, action, detail) => db.prepare('INSERT INTO audit(at,user_name,action,detail) VALUES(?,?,?,?)').run(Date.now(), u ? u.name : 'system', action, String(detail || '').slice(0, 300));

// ---------- tiny helpers ----------
const app = express(); app.use(express.json({ limit: '1mb' }));
const fail = (c, m) => { const e = new Error(m); e.status = c; throw e; };
const wrap = fn => (req, res) => { try { const r = fn(req, res); if (r !== undefined && !res.headersSent) res.json(r); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong' }); } };
const auth = (req, res, next) => {
  const t = (req.headers.authorization || '').replace(/^Bearer /, ''), s = t && db.prepare('SELECT user_id FROM sessions WHERE token=? AND expires>?').get(t, Date.now());
  const u = s && db.prepare('SELECT id,name,login,role,must_change,active FROM users WHERE id=?').get(s.user_id);
  if (!u || !u.active) return res.status(401).json({ error: 'Please sign in' }); req.user = u; req.token = t; next();
};
const admin = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Only the owner can do this' });
const ok = (req) => { if (req.user.must_change) fail(403, 'Please change your password first'); };

// ---------- login ----------
const tries = {};
app.post('/api/login', wrap(req => {
  const { login = '', password = '' } = req.body || {}, k = String(login).toLowerCase(); const t = tries[k] || { n: 0, at: 0 };
  if (t.n >= 8 && Date.now() - t.at < 10 * 60000) fail(429, 'Too many tries. Wait 10 minutes.');
  const u = db.prepare('SELECT * FROM users WHERE lower(login)=? AND active=1').get(k);
  if (!u || !bcrypt.compareSync(String(password), u.password_hash)) { tries[k] = { n: t.n + 1, at: Date.now() }; fail(401, 'Wrong login or password'); }
  delete tries[k]; const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(token, u.id, Date.now() + 30 * 864e5);
  db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); audit(u, 'Signed in', '');
  return { token, user: { id: u.id, name: u.name, role: u.role, must_change: u.must_change } };
}));
app.get('/api/me', auth, wrap(req => ({ user: req.user })));
app.post('/api/logout', auth, wrap(req => { db.prepare('DELETE FROM sessions WHERE token=?').run(req.token); return { ok: true }; }));
app.post('/api/password', auth, wrap(req => {
  const { old_password = '', new_password = '' } = req.body || {}, u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!bcrypt.compareSync(String(old_password), u.password_hash)) fail(400, 'Current password is wrong');
  if (String(new_password).length < 6) fail(400, 'New password must be at least 6 characters'); if (new_password === old_password) fail(400, 'Choose a different password');
  db.prepare('UPDATE users SET password_hash=?, must_change=0 WHERE id=?').run(bcrypt.hashSync(String(new_password), 10), u.id); audit(u, 'Password changed', ''); return { ok: true };
}));

// ---------- reference data ----------
app.get('/api/meta', auth, wrap(req => ({
  metals: db.prepare('SELECT * FROM metals ORDER BY id').all(),
  workers: db.prepare('SELECT * FROM workers ORDER BY name').all(),
  today: today(), demo: !!db.prepare('SELECT 1 FROM workers WHERE demo=1').get()
})));
app.post('/api/metals', auth, admin, wrap(req => {
  const n = String(req.body.name || '').trim(), p = Number(req.body.purity); if (!n) fail(400, 'Write the metal name'); if (!(p > 0 && p <= 100)) fail(400, 'Purity must be between 1 and 100');
  try { const r = db.prepare('INSERT INTO metals(name,purity) VALUES(?,?)').run(n, p); return { id: Number(r.lastInsertRowid) }; } catch (e) { fail(400, 'That metal already exists'); }
}));
app.put('/api/metals/:id', auth, admin, wrap(req => {
  const n = String(req.body.name || '').trim(), p = Number(req.body.purity); if (!n || !(p > 0 && p <= 100)) fail(400, 'Check the name and purity');
  try { db.prepare('UPDATE metals SET name=?, purity=?, active=? WHERE id=?').run(n, p, req.body.active === 0 ? 0 : 1, +req.params.id); } catch (e) { fail(400, 'That name is already used'); } return { ok: true };
}));
app.post('/api/workers', auth, wrap(req => {
  ok(req); const b = req.body || {}, n = String(b.name || '').trim(); if (!n) fail(400, 'Write the karigar name');
  const r = db.prepare('INSERT INTO workers(name,phone,skill,wastage_pct,note) VALUES(?,?,?,?,?)').run(n, String(b.phone || '').trim(), String(b.skill || '').trim(), Math.max(0, Number(b.wastage_pct) || 0), String(b.note || '').trim());
  audit(req.user, 'Karigar added', n); return { id: Number(r.lastInsertRowid) };
}));
app.put('/api/workers/:id', auth, wrap(req => {
  ok(req); const b = req.body || {}, n = String(b.name || '').trim(); if (!n) fail(400, 'Write the karigar name');
  db.prepare('UPDATE workers SET name=?, phone=?, skill=?, wastage_pct=?, note=?, active=? WHERE id=?').run(n, String(b.phone || '').trim(), String(b.skill || '').trim(), Math.max(0, Number(b.wastage_pct) || 0), String(b.note || '').trim(), b.active === 0 ? 0 : 1, +req.params.id);
  audit(req.user, 'Karigar edited', n); return { ok: true };
}));

// ---------- job maths ----------
const SUMS = `COALESCE(SUM(CASE WHEN m.kind='issue' THEN m.weight_mg END),0) issued, COALESCE(SUM(CASE WHEN m.kind='finished' THEN m.weight_mg END),0) finished, COALESCE(SUM(CASE WHEN m.kind='scrap' THEN m.weight_mg END),0) scrap`;
const JOBSQL = `SELECT j.*, w.name worker_name, w.wastage_pct allowed_pct, mt.name metal_name, mt.purity, ${SUMS}
  FROM jobs j JOIN workers w ON w.id=j.worker_id JOIN metals mt ON mt.id=j.metal_id LEFT JOIN moves m ON m.job_id=j.id`;
function shape(j) {
  const withw = j.status === 'closed' ? 0 : j.issued - j.finished - j.scrap, loss = j.status === 'closed' ? (j.loss_mg || 0) : null;
  const base = j.issued || 1, lossPct = loss === null ? null : Math.round(loss / base * 10000) / 100;
  const overdue = j.status === 'open' && j.due_date && j.due_date < today();
  return { id: j.id, job_no: j.job_no, worker_id: j.worker_id, worker_name: j.worker_name, metal_id: j.metal_id, metal_name: j.metal_name, purity: j.purity, design: j.design, order_ref: j.order_ref,
    due_date: j.due_date, status: j.status, opened_on: j.opened_on, closed_on: j.closed_on, demo: j.demo, allowed_pct: j.allowed_pct,
    issued: grams(j.issued), finished: grams(j.finished), scrap: grams(j.scrap), with_worker: grams(withw), fine_with_worker: grams(withw * j.purity / 100),
    loss: loss === null ? null : grams(loss), loss_pct: lossPct, over_limit: lossPct !== null && lossPct > j.allowed_pct + 1e-9, overdue: !!overdue,
    age_days: j.status === 'open' ? Math.max(0, Math.round((Date.parse(today()) - Date.parse(j.opened_on)) / 864e5)) : null };
}
const getJob = id => { const j = db.prepare(JOBSQL + ' WHERE j.id=? GROUP BY j.id').get(id); if (!j) fail(404, 'Job not found'); return j; };
app.get('/api/jobs', auth, wrap(req => {
  const q = req.query, w = [], a = [];
  if (q.status === 'open' || q.status === 'closed') { w.push('j.status=?'); a.push(q.status); }
  if (q.worker) { w.push('j.worker_id=?'); a.push(+q.worker); } if (q.metal) { w.push('j.metal_id=?'); a.push(+q.metal); }
  if (q.q) { w.push("(j.job_no LIKE ? OR j.design LIKE ? OR j.order_ref LIKE ? OR w.name LIKE ?)"); const s = '%' + q.q + '%'; a.push(s, s, s, s); }
  let rows = db.prepare(JOBSQL + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' GROUP BY j.id ORDER BY j.status ASC, j.opened_on DESC, j.id DESC LIMIT 1000').all(...a).map(shape);
  if (q.overdue === '1') rows = rows.filter(r => r.overdue); return rows;
}));
app.post('/api/jobs', auth, wrap(req => {
  ok(req); const b = req.body || {}, wk = db.prepare('SELECT * FROM workers WHERE id=? AND active=1').get(+b.worker_id), mt = db.prepare('SELECT * FROM metals WHERE id=? AND active=1').get(+b.metal_id), w = mg(b.weight);
  if (!wk) fail(400, 'Choose the karigar'); if (!mt) fail(400, 'Choose the metal'); if (!(w > 0)) fail(400, 'Write the weight you are giving (in grams)');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : today(), n = (db.prepare("SELECT COALESCE(MAX(CAST(substr(job_no,3) AS INTEGER)),0) n FROM jobs").get().n) + 1, no = 'J-' + String(n).padStart(4, '0');
  let id; db.exec('BEGIN'); try {
    id = Number(db.prepare('INSERT INTO jobs(job_no,worker_id,metal_id,design,order_ref,due_date,opened_on,created_by) VALUES(?,?,?,?,?,?,?,?)').run(no, wk.id, mt.id, String(b.design || '').trim(), String(b.order_ref || '').trim(), b.due_date || null, date, req.user.id).lastInsertRowid);
    db.prepare("INSERT INTO moves(job_id,kind,weight_mg,on_date,note,created_by,created_at) VALUES(?,'issue',?,?,?,?,?)").run(id, w, date, 'First issue', req.user.id, Date.now()); db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  audit(req.user, 'Metal issued', `${no}: ${grams(w)} g ${mt.name} to ${wk.name}`); return { id, job_no: no };
}));
app.get('/api/jobs/:id', auth, wrap(req => {
  const j = getJob(+req.params.id), moves = db.prepare('SELECT m.*, u.name by_name FROM moves m LEFT JOIN users u ON u.id=m.created_by WHERE job_id=? ORDER BY on_date, id').all(j.id).map(m => ({ id: m.id, kind: m.kind, weight: grams(m.weight_mg), on_date: m.on_date, note: m.note, by: m.by_name }));
  return { job: shape(j), moves };
}));
app.put('/api/jobs/:id', auth, wrap(req => {
  ok(req); const j = getJob(+req.params.id), b = req.body || {};
  db.prepare('UPDATE jobs SET design=?, order_ref=?, due_date=? WHERE id=?').run(String(b.design ?? j.design).trim(), String(b.order_ref ?? j.order_ref).trim(), b.due_date || null, j.id); return { ok: true };
}));
app.post('/api/jobs/:id/move', auth, wrap(req => {
  ok(req); const j = getJob(+req.params.id), b = req.body || {}, w = mg(b.weight), kind = b.kind;
  if (j.status !== 'open') fail(400, 'This job is closed. Re-open it to add entries.'); if (!['issue', 'finished', 'scrap'].includes(kind)) fail(400, 'Choose what this entry is'); if (!(w > 0)) fail(400, 'Write the weight in grams');
  if (kind !== 'issue' && j.issued - j.finished - j.scrap - w < -1) fail(400, `The karigar only has ${grams(j.issued - j.finished - j.scrap)} g on this job. Give more metal first if they used extra.`);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : today();
  db.prepare('INSERT INTO moves(job_id,kind,weight_mg,on_date,note,created_by,created_at) VALUES(?,?,?,?,?,?,?)').run(j.id, kind, w, date, String(b.note || '').trim(), req.user.id, Date.now());
  audit(req.user, { issue: 'More metal issued', finished: 'Finished piece received', scrap: 'Scrap received' }[kind], `${j.job_no}: ${grams(w)} g`); return { ok: true };
}));
app.delete('/api/moves/:id', auth, admin, wrap(req => {
  const m = db.prepare('SELECT m.*, j.status, j.job_no FROM moves m JOIN jobs j ON j.id=m.job_id WHERE m.id=?').get(+req.params.id); if (!m) fail(404, 'Entry not found'); if (m.status !== 'open') fail(400, 'Re-open the job first');
  if (m.kind === 'issue' && db.prepare("SELECT COUNT(*) n FROM moves WHERE job_id=? AND kind='issue'").get(m.job_id).n < 2) fail(400, 'A job needs its first issue. Delete the whole job instead.');
  db.prepare('DELETE FROM moves WHERE id=?').run(m.id); audit(req.user, 'Entry deleted', `${m.job_no}: ${m.kind} ${grams(m.weight_mg)} g`); return { ok: true };
}));
app.post('/api/jobs/:id/close', auth, wrap(req => {
  ok(req); const j = getJob(+req.params.id); if (j.status !== 'open') fail(400, 'Already closed');
  const rem = j.issued - j.finished - j.scrap; if (rem < -1) fail(400, 'Returns are more than the metal issued. Check the entries.');
  db.prepare("UPDATE jobs SET status='closed', closed_on=?, loss_mg=? WHERE id=?").run(today(), Math.max(0, rem), j.id);
  const s = shape(getJob(j.id)); audit(req.user, 'Job closed', `${j.job_no}: loss ${s.loss} g (${s.loss_pct}%)`); return { ok: true, loss: s.loss, loss_pct: s.loss_pct, over_limit: s.over_limit };
}));
app.post('/api/jobs/:id/reopen', auth, admin, wrap(req => { const j = getJob(+req.params.id); db.prepare("UPDATE jobs SET status='open', closed_on=NULL, loss_mg=NULL WHERE id=?").run(j.id); audit(req.user, 'Job re-opened', j.job_no); return { ok: true }; }));
app.delete('/api/jobs/:id', auth, admin, wrap(req => { const j = getJob(+req.params.id); db.prepare('DELETE FROM jobs WHERE id=?').run(j.id); audit(req.user, 'Job deleted', j.job_no); return { ok: true }; }));

// ---------- dashboard ----------
app.get('/api/dashboard', auth, wrap(req => {
  const jobs = db.prepare(JOBSQL + ' GROUP BY j.id').all().map(shape), open = jobs.filter(j => j.status === 'open'), closed = jobs.filter(j => j.status === 'closed');
  const byMetal = {}; open.forEach(j => { const m = byMetal[j.metal_name] = byMetal[j.metal_name] || { metal: j.metal_name, gross: 0, fine: 0, jobs: 0 }; m.gross += j.with_worker; m.fine += j.fine_with_worker; m.jobs++; });
  const byWorker = {}; open.forEach(j => { const w = byWorker[j.worker_id] = byWorker[j.worker_id] || { id: j.worker_id, name: j.worker_name, jobs: 0, oldest: 0, metals: {}, overdue: 0 }; w.jobs++; w.oldest = Math.max(w.oldest, j.age_days || 0); w.overdue += j.overdue ? 1 : 0; w.metals[j.metal_name] = (w.metals[j.metal_name] || 0) + j.with_worker; });
  const month = today().slice(0, 7), mv = db.prepare("SELECT kind, SUM(weight_mg) s FROM moves WHERE substr(on_date,1,7)=? GROUP BY kind").all(month), ms = Object.fromEntries(mv.map(x => [x.kind, grams(x.s)]));
  const since = new Date(Date.now() + 19800000 - 90 * 864e5).toISOString().slice(0, 10), wl = {};
  closed.filter(j => j.closed_on >= since).forEach(j => { const w = wl[j.worker_id] = wl[j.worker_id] || { name: j.worker_name, issued: 0, loss: 0, allowed: j.allowed_pct, jobs: 0 }; w.issued += j.issued; w.loss += j.loss; w.jobs++; });
  const r3 = x => Math.round(x * 1000) / 1000;
  return { open_jobs: open.length, overdue: open.filter(j => j.overdue).length, closed_jobs: closed.length,
    by_metal: Object.values(byMetal).map(m => ({ ...m, gross: r3(m.gross), fine: r3(m.fine) })),
    by_worker: Object.values(byWorker).map(w => ({ ...w, metals: Object.entries(w.metals).map(([k, v]) => ({ metal: k, gross: r3(v) })) })).sort((a, b) => b.jobs - a.jobs),
    month: { issued: ms.issue || 0, finished: ms.finished || 0, scrap: ms.scrap || 0 },
    wastage: Object.values(wl).map(w => ({ ...w, issued: r3(w.issued), loss: r3(w.loss), pct: w.issued ? Math.round(w.loss / w.issued * 10000) / 100 : 0 })).sort((a, b) => b.pct - a.pct),
    overdue_jobs: open.filter(j => j.overdue).slice(0, 20) };
}));
app.get('/api/workers/:id/statement', auth, wrap(req => {
  const w = db.prepare('SELECT * FROM workers WHERE id=?').get(+req.params.id); if (!w) fail(404, 'Karigar not found');
  const jobs = db.prepare(JOBSQL + ' WHERE j.worker_id=? GROUP BY j.id ORDER BY j.opened_on, j.id').all(w.id).map(shape);
  const moves = db.prepare('SELECT m.*, j.job_no, mt.name metal_name FROM moves m JOIN jobs j ON j.id=m.job_id JOIN metals mt ON mt.id=j.metal_id WHERE j.worker_id=? ORDER BY m.on_date, m.id').all(w.id).map(m => ({ on_date: m.on_date, job_no: m.job_no, metal: m.metal_name, kind: m.kind, weight: grams(m.weight_mg), note: m.note }));
  return { worker: w, jobs, moves };
}));

// ---------- Excel export ----------
app.get('/api/export.xlsx', auth, wrap((req, res) => {
  const XL = require('xlsx'), jobs = db.prepare(JOBSQL + ' GROUP BY j.id ORDER BY j.id').all().map(shape);
  const wb = XL.utils.book_new();
  XL.utils.book_append_sheet(wb, XL.utils.json_to_sheet(jobs.map(j => ({ 'Job no': j.job_no, Karigar: j.worker_name, Metal: j.metal_name, Design: j.design, 'Order ref': j.order_ref, Opened: j.opened_on, Due: j.due_date || '', Status: j.status, 'Issued (g)': j.issued, 'Finished (g)': j.finished, 'Scrap (g)': j.scrap, 'With karigar (g)': j.with_worker, 'Loss (g)': j.loss ?? '', 'Loss %': j.loss_pct ?? '', 'Allowed %': j.allowed_pct, Closed: j.closed_on || '' }))), 'Jobs');
  const mv = db.prepare('SELECT m.on_date, j.job_no, w.name worker, mt.name metal, m.kind, m.weight_mg, m.note FROM moves m JOIN jobs j ON j.id=m.job_id JOIN workers w ON w.id=j.worker_id JOIN metals mt ON mt.id=j.metal_id ORDER BY m.on_date, m.id').all();
  XL.utils.book_append_sheet(wb, XL.utils.json_to_sheet(mv.map(m => ({ Date: m.on_date, 'Job no': m.job_no, Karigar: m.worker, Metal: m.metal, Entry: m.kind === 'issue' ? 'Metal given' : m.kind === 'finished' ? 'Finished piece back' : 'Scrap back', 'Weight (g)': grams(m.weight_mg), Note: m.note }))), 'All entries');
  const buf = XL.write(wb, { type: 'buffer', bookType: 'xlsx' }); res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); res.setHeader('Content-Disposition', 'attachment; filename="karigar-ledger.xlsx"'); res.end(buf);
}));

// ---------- users & settings (owner only) ----------
app.get('/api/users', auth, admin, wrap(() => db.prepare('SELECT id,name,login,role,active FROM users ORDER BY id').all()));
app.post('/api/users', auth, admin, wrap(req => {
  const b = req.body || {}, n = String(b.name || '').trim(), l = String(b.login || '').trim().toLowerCase(), p = String(b.password || '');
  if (!n || !l) fail(400, 'Write the name and a login'); if (p.length < 6) fail(400, 'Password must be at least 6 characters');
  try { db.prepare('INSERT INTO users(name,login,password_hash,role,must_change) VALUES(?,?,?,?,1)').run(n, l, bcrypt.hashSync(p, 10), b.role === 'admin' ? 'admin' : 'staff'); } catch (e) { fail(400, 'That login is already used'); }
  audit(req.user, 'User added', l); return { ok: true };
}));
app.put('/api/users/:id', auth, admin, wrap(req => {
  const b = req.body || {}, id = +req.params.id; if (id === req.user.id && (b.active === 0 || b.role === 'staff')) fail(400, 'You cannot remove your own owner access');
  if (b.password) { if (String(b.password).length < 6) fail(400, 'Password must be at least 6 characters'); db.prepare('UPDATE users SET password_hash=?, must_change=1 WHERE id=?').run(bcrypt.hashSync(String(b.password), 10), id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); }
  db.prepare('UPDATE users SET name=COALESCE(?,name), role=COALESCE(?,role), active=COALESCE(?,active) WHERE id=?').run(b.name ? String(b.name).trim() : null, b.role === 'admin' || b.role === 'staff' ? b.role : null, b.active === 0 || b.active === 1 ? b.active : null, id);
  audit(req.user, 'User edited', id); return { ok: true };
}));
app.get('/api/audit', auth, admin, wrap(() => db.prepare('SELECT at, user_name, action, detail FROM audit ORDER BY id DESC LIMIT 200').all()));
app.post('/api/demo/clear', auth, admin, wrap(req => {
  db.exec('BEGIN'); try { db.exec('DELETE FROM jobs WHERE demo=1; DELETE FROM workers WHERE demo=1'); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  audit(req.user, 'Demo data cleared', ''); return { ok: true };
}));

// ---------- daily backup of the database ----------
function backup() {
  try { const dir = path.join(DATA, 'backups'); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, 'karigar-' + today() + '.db'); if (!fs.existsSync(f)) { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); fs.copyFileSync(path.join(DATA, 'karigar.db'), f); }
    fs.readdirSync(dir).filter(x => /^karigar-.*\.db$/.test(x)).sort().slice(0, -30).forEach(x => fs.unlinkSync(path.join(dir, x))); } catch (e) { console.error('Backup failed:', e.message); }
}
backup(); setInterval(backup, 6 * 3600 * 1000).unref();

// ---------- demo data (only on a brand-new database) ----------
if (!db.prepare('SELECT 1 FROM workers').get() && process.env.NO_DEMO !== '1') require('./demo')(db, { mg, today });

app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0, etag: true }));
app.get('*', (req, res) => req.path.startsWith('/api/') ? res.status(404).json({ error: 'Not found' }) : res.sendFile(path.join(__dirname, 'public', 'index.html')));
const PORT = process.env.PORT || 3000; app.listen(PORT, () => console.log('Karigar Metal Tracker running → http://localhost:' + PORT));
