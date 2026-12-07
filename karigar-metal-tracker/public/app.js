'use strict';
const $ = (s, r = document) => r.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const g3 = n => (n == null ? '—' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })), dt = d => { if (!d) return '—'; const [y, m, x] = d.split('-'); return x + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1] + ' ' + y.slice(2); };
let TOKEN = ''; try { TOKEN = localStorage.getItem('kt_token') || ''; } catch (e) { }
const S = { user: null, meta: null };
async function api(path, o = {}) {
  const r = await fetch('/api' + path, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
  if (r.status === 401 && TOKEN && path !== '/login') { setToken(''); S.user = null; render(); throw new Error('Please sign in again'); }
  if (o.raw) return r; const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j;
}
function setToken(t) { TOKEN = t; try { t ? localStorage.setItem('kt_token', t) : localStorage.removeItem('kt_token'); } catch (e) { } }
let tt; function toast(m, err) { const t = $('#toast'); t.textContent = m; t.className = 'on' + (err ? ' err' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = '', 3200); }

// ---------- modal form ----------
function form(title, fields, ok = 'Save', note = '') {
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal';
    const fh = f => { const v = f.value ?? '', req = f.required ? ' required' : '';
      const c = f.type === 'select' ? `<select name="${f.name}"${req}>${f.blank ? `<option value="">${esc(f.blank)}</option>` : ''}${f.options.map(o => `<option value="${esc(o.v)}"${String(o.v) === String(v) ? ' selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`
        : f.type === 'textarea' ? `<textarea name="${f.name}" rows="2">${esc(v)}</textarea>`
        : f.type === 'password' ? `<span class="pw-wrap"><input name="${f.name}" type="password" autocomplete="new-password"${req}></span>`
        : `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}"${f.step ? ` step="${f.step}"` : ''}${f.min != null ? ` min="${f.min}"` : ''}${f.inputmode ? ` inputmode="${f.inputmode}"` : ''}${req}>`;
      return `<div ${f.half ? '' : ''}><label>${esc(f.label)}</label>${c}${f.hint ? `<div class="sm mut">${esc(f.hint)}</div>` : ''}</div>`; };
    m.innerHTML = `<form class="sheet"><h3>${esc(title)}</h3>${note ? `<p class="mut sm">${esc(note)}</p>` : ''}${fields.map(fh).join('')}<div class="acts"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">${esc(ok)}</button></div></form>`;
    document.body.appendChild(m); eyes(m); const f = $('form', m), first = f.querySelector('input,select,textarea'); setTimeout(() => first && first.focus(), 50);
    const close = v => { m.remove(); res(v); };
    m.addEventListener('click', e => { if (e.target === m || e.target.dataset.x !== undefined) close(null); });
    f.addEventListener('submit', e => { e.preventDefault(); const o = {}; new FormData(f).forEach((v, k) => o[k] = v); close(o); });
  });
}
const confirmBox = (title, text, ok = 'Yes') => form(title, [], ok, text);
function eyes(root = document) {
  const eye = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>', off = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19C5 19 1 12 1 12a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.1 9.1 0 0 1 12 5c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';
  root.querySelectorAll('.pw-wrap').forEach(w => { if (w.querySelector('.pw-eye')) return; const i = w.querySelector('input'), b = document.createElement('button'); b.type = 'button'; b.className = 'pw-eye'; b.title = 'Show password'; b.innerHTML = eye;
    b.onclick = () => { const s = i.type === 'password'; i.type = s ? 'text' : 'password'; b.innerHTML = s ? off : eye; b.title = s ? 'Hide password' : 'Show password'; i.focus(); }; w.appendChild(b); });
}
const metalOpts = () => S.meta.metals.filter(m => m.active).map(m => ({ v: m.id, l: m.name })), workerOpts = (all) => S.meta.workers.filter(w => all || w.active).map(w => ({ v: w.id, l: w.name }));

// ---------- shell ----------
const NAV = [['#/', '◆', 'Home'], ['#/jobs', '⚖', 'Jobs'], ['#/workers', '👤', 'Karigars'], ['#/settings', '⚙', 'Settings']];
function shell(inner, hash) {
  return `<div class="shell"><nav class="side"><div class="brand"><span class="gem">◆</span>Karigar Tracker</div>${NAV.map(n => `<a href="${n[0]}" class="${hash === n[0] ? 'on' : ''}"><i>${n[1]}</i>${n[2]}</a>`).join('')}
  <div class="who">${esc(S.user.name)} · ${S.user.role === 'admin' ? 'owner access' : 'staff'}<br><button class="btn sm" data-act="logout">Sign out</button></div></nav>
  <main class="main"><div class="mtop"><span class="gem">◆</span> Karigar Metal Tracker</div>${inner}</main></div>`;
}
const ACT = {};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) { e.preventDefault(); ACT[b.dataset.act](b.dataset, b); } const r = e.target.closest('tr[data-href]'); if (r && !e.target.closest('button,a')) location.hash = r.dataset.href; });
ACT.logout = async () => { try { await api('/logout', { method: 'POST' }); } catch (e) { } setToken(''); S.user = null; render(); };

// ---------- login & forced password change ----------
function loginView() {
  $('#app').innerHTML = `<div class="login"><form class="card" id="lf"><div class="brand" style="color:var(--ink);padding:0 0 14px"><span class="gem">◆</span>Karigar Metal Tracker</div><h2>Sign in</h2><p class="mut sm">Track the metal you give to your karigars and what they return.</p>
  <label>Login</label><input name="login" autocomplete="username" autocapitalize="none" required><label>Password</label><span class="pw-wrap"><input name="password" type="password" autocomplete="current-password" required></span>
  <button class="btn pri" style="width:100%;justify-content:center;margin-top:18px">Sign in</button><p class="sm mut" id="le" style="color:var(--bad)"></p></form></div>`; eyes($('#app'));
  $('#lf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); try { const r = await api('/login', { method: 'POST', body: { login: f.get('login'), password: f.get('password') } }); setToken(r.token); await boot(); } catch (x) { $('#le').textContent = x.message; } };
}
function changePwView() {
  $('#app').innerHTML = `<div class="login"><form class="card" id="pf"><h2>Choose a new password</h2><p class="mut sm">For safety, set your own password before you continue.</p>
  <label>Current password</label><span class="pw-wrap"><input name="o" type="password" required></span><label>New password (min 6)</label><span class="pw-wrap"><input name="n" type="password" required minlength="6"></span>
  <button class="btn pri" style="width:100%;justify-content:center;margin-top:18px">Save password</button><p class="sm" id="pe" style="color:var(--bad)"></p></form></div>`; eyes($('#app'));
  $('#pf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); try { await api('/password', { method: 'POST', body: { old_password: f.get('o'), new_password: f.get('n') } }); toast('Password changed'); await boot(); } catch (x) { $('#pe').textContent = x.message; } };
}

// ---------- pages ----------
const P = {};
P.home = async () => {
  const d = await api('/dashboard'), m = d.month, tot = d.by_metal.reduce((a, x) => a + x.gross, 0);
  const bars = (rows, k, v, f) => { const mx = Math.max(1, ...rows.map(r => r[v])); return rows.map(r => `<div class="row"><span>${esc(r[k])}</span><div class="tr"><div class="fl" style="width:${Math.max(3, r[v] / mx * 100)}%"></div></div><span class="num">${f(r[v])}</span></div>`).join(''); };
  return `<div class="top"><div><h2>Home</h2><p class="mut">Where your metal is right now.</p></div><div class="noprint"><button class="btn gold" data-act="newJob">+ Give metal</button></div></div>
  <div class="grid g4"><div class="card tile"><div class="k">Metal with karigars</div><div class="v">${g3(tot)} g</div><div class="s">${d.open_jobs} open jobs</div></div>
  <div class="card tile ${d.overdue ? 'red' : 'green'}"><div class="k">Overdue jobs</div><div class="v">${d.overdue}</div><div class="s">past their due date</div></div>
  <div class="card tile blue"><div class="k">Given this month</div><div class="v">${g3(m.issued)} g</div><div class="s">metal issued</div></div>
  <div class="card tile green"><div class="k">Back this month</div><div class="v">${g3(m.finished + m.scrap)} g</div><div class="s">${g3(m.finished)} g finished · ${g3(m.scrap)} g scrap</div></div></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><h3>Metal with karigars, by metal</h3>${d.by_metal.length ? `<div class="bars" style="margin-top:8px">${bars(d.by_metal, 'metal', 'gross', g3)}</div><p class="sm mut">Fine (pure) weight: ${d.by_metal.map(x => esc(x.metal.split(' (')[0]) + ' ' + g3(x.fine) + ' g').join(' · ')}</p>` : '<div class="empty">Nothing is with a karigar right now.</div>'}</div>
  <div class="card"><h3>Wastage – last 90 days</h3><p class="sm mut">Loss on closed jobs against the % you allow each karigar.</p>${d.wastage.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Karigar</th><th class="num">Given</th><th class="num">Loss</th><th class="num">Wastage</th></tr></thead><tbody>${d.wastage.map(w => `<tr><td data-l="Karigar">${esc(w.name)}</td><td data-l="Given" class="num">${g3(w.issued)} g</td><td data-l="Loss" class="num">${g3(w.loss)} g</td><td data-l="Wastage" class="num"><span class="pill ${w.pct > w.allowed ? 'bad' : 'ok'}">${w.pct}% / ${w.allowed}%</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No closed jobs yet.</div>'}</div></div>
  <div class="card" style="margin-top:14px"><h3>Each karigar – what they hold now</h3>${d.by_worker.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Karigar</th><th>Open jobs</th><th>Holding</th><th class="num">Oldest job</th></tr></thead><tbody>${d.by_worker.map(w => `<tr class="link" data-href="#/jobs?worker=${w.id}&status=open"><td data-l="Karigar"><b>${esc(w.name)}</b></td><td data-l="Open jobs">${w.jobs}${w.overdue ? ` <span class="pill bad">${w.overdue} overdue</span>` : ''}</td><td data-l="Holding">${w.metals.map(x => esc(x.metal.split(' (')[0]) + ' ' + g3(x.gross) + ' g').join('<br>')}</td><td data-l="Oldest job" class="num">${w.oldest} days</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No open jobs. Tap “Give metal” to start one.</div>'}</div>`;
};
P.jobs = async q => {
  const st = q.status || 'open', qs = new URLSearchParams({ status: st === 'all' ? '' : st, worker: q.worker || '', metal: q.metal || '', q: q.q || '', overdue: q.overdue || '' }); const rows = await api('/jobs?' + qs);
  const sel = (n, label, opts) => `<select onchange="setQ('${n}',this.value)"><option value="">${label}</option>${opts.map(o => `<option value="${o.v}"${String(q[n] || '') === String(o.v) ? ' selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;
  return `<div class="top"><div><h2>Jobs</h2><p class="mut">Every lot of metal given to a karigar.</p></div><div class="noprint"><button class="btn gold" data-act="newJob">+ Give metal</button></div></div>
  <div class="bar noprint"><select onchange="setQ('status',this.value)">${[['open', 'Open jobs'], ['closed', 'Closed jobs'], ['all', 'All jobs']].map(o => `<option value="${o[0]}"${st === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>${sel('worker', 'All karigars', workerOpts(true))}${sel('metal', 'All metals', S.meta.metals.map(m => ({ v: m.id, l: m.name })))}
  <input type="search" placeholder="Search job, design, order…" value="${esc(q.q || '')}" onchange="setQ('q',this.value)">${q.overdue ? '<span class="pill bad">Overdue only</span>' : ''}<a class="btn sm" href="#/jobs">Clear</a><a class="btn sm" href="#" data-act="exportXl">⬇ Excel</a></div>
  <div class="card scroll">${rows.length ? `<table class="stack"><thead><tr><th>Job</th><th>Karigar</th><th>Metal / design</th><th class="num">Given</th><th class="num">Back</th><th class="num">With karigar</th><th>Status</th></tr></thead><tbody>${rows.map(j => `<tr class="link" data-href="#/job/${j.id}"><td data-l="Job"><b>${j.job_no}</b><div class="sm mut">${dt(j.opened_on)}</div></td><td data-l="Karigar">${esc(j.worker_name)}</td><td data-l="Metal">${esc(j.metal_name)}<div class="sm mut">${esc(j.design)}</div></td><td data-l="Given" class="num">${g3(j.issued)}</td><td data-l="Back" class="num">${g3(j.finished + j.scrap)}</td><td data-l="With karigar" class="num"><b>${g3(j.with_worker)}</b></td><td data-l="Status">${j.status === 'closed' ? `<span class="pill ${j.over_limit ? 'bad' : 'ok'}">Closed · ${j.loss_pct}%</span>` : j.overdue ? '<span class="pill bad">Overdue</span>' : '<span class="pill">Open</span>'}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No jobs match.</div>'}</div>`;
};
P.job = async id => {
  const { job: j, moves } = await api('/jobs/' + id), open = j.status === 'open', adm = S.user.role === 'admin', K = { issue: 'Metal given', finished: 'Finished piece back', scrap: 'Scrap back' };
  return `<div class="top"><div><a href="#/jobs" class="mut sm noprint">← All jobs</a><h2>${j.job_no} · ${esc(j.worker_name)}</h2><p class="mut">${esc(j.metal_name)} ${j.design ? '· ' + esc(j.design) : ''} ${j.order_ref ? '· ' + esc(j.order_ref) : ''}</p></div>
  <div class="noprint">${open ? `<button class="btn" data-act="addMove" data-id="${j.id}" data-kind="issue">+ Give more</button> <button class="btn pri" data-act="addMove" data-id="${j.id}" data-kind="finished">Receive finished</button> <button class="btn" data-act="addMove" data-id="${j.id}" data-kind="scrap">Receive scrap</button>` : ''}</div></div>
  <div class="grid g4"><div class="card tile"><div class="k">Given</div><div class="v">${g3(j.issued)} g</div></div><div class="card tile green"><div class="k">Finished back</div><div class="v">${g3(j.finished)} g</div></div><div class="card tile blue"><div class="k">Scrap back</div><div class="v">${g3(j.scrap)} g</div></div>
  ${open ? `<div class="card tile ${j.with_worker > 0 ? '' : 'green'}"><div class="k">Still with karigar</div><div class="v">${g3(j.with_worker)} g</div><div class="s">fine ${g3(j.fine_with_worker)} g</div></div>` : `<div class="card tile ${j.over_limit ? 'red' : 'green'}"><div class="k">Loss (wastage)</div><div class="v">${g3(j.loss)} g</div><div class="s">${j.loss_pct}% · allowed ${j.allowed_pct}%</div></div>`}</div>
  <div class="card" style="margin-top:14px"><div class="kv"><b>Opened</b><span>${dt(j.opened_on)}</span><b>Due</b><span>${dt(j.due_date)} ${j.overdue ? '<span class="pill bad">Overdue</span>' : ''}</span><b>Status</b><span>${open ? 'Open · ' + j.age_days + ' days with karigar' : 'Closed on ' + dt(j.closed_on)}</span></div>
  <div class="noprint" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">${open ? `<button class="btn gold" data-act="closeJob" data-id="${j.id}">Close job (count the rest as loss)</button><button class="btn" data-act="editJob" data-id="${j.id}" data-d="${esc(j.design)}" data-o="${esc(j.order_ref)}" data-due="${j.due_date || ''}">Edit details</button>` : adm ? `<button class="btn" data-act="reopenJob" data-id="${j.id}">Re-open</button>` : ''}${adm ? `<button class="btn red" data-act="delJob" data-id="${j.id}">Delete job</button>` : ''}<button class="btn" onclick="window.print()">🖨 Print</button></div></div>
  <div class="card scroll" style="margin-top:14px"><h3 style="margin-bottom:6px">Entries</h3><table class="stack"><thead><tr><th>Date</th><th>Entry</th><th class="num">Weight (g)</th><th>Note</th><th>By</th><th class="noprint"></th></tr></thead><tbody>${moves.map(m => `<tr><td data-l="Date">${dt(m.on_date)}</td><td data-l="Entry"><span class="pill ${m.kind === 'issue' ? '' : m.kind === 'finished' ? 'ok' : 'warn'}">${K[m.kind]}</span></td><td data-l="Weight" class="num">${g3(m.weight)}</td><td data-l="Note">${esc(m.note)}</td><td data-l="By">${esc(m.by || '')}</td><td class="noprint">${adm && open ? `<button class="btn sm red" data-act="delMove" data-id="${m.id}">✕</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
};
P.workers = async () => {
  const d = await api('/dashboard'), hold = Object.fromEntries(d.by_worker.map(w => [w.id, w])), adm = true;
  return `<div class="top"><div><h2>Karigars</h2><p class="mut">Your workers and how much wastage you allow each.</p></div><div class="noprint"><button class="btn gold" data-act="addWorker">+ Add karigar</button></div></div>
  <div class="card scroll">${S.meta.workers.length ? `<table class="stack"><thead><tr><th>Name</th><th>Skill</th><th>Phone</th><th class="num">Allowed wastage</th><th>Holding now</th><th></th></tr></thead><tbody>${S.meta.workers.map(w => `<tr><td data-l="Name"><b>${esc(w.name)}</b>${w.active ? '' : ' <span class="pill warn">inactive</span>'}${w.demo ? ' <span class="pill">demo</span>' : ''}</td><td data-l="Skill">${esc(w.skill)}</td><td data-l="Phone">${esc(w.phone)}</td><td data-l="Allowed" class="num">${w.wastage_pct}%</td><td data-l="Holding">${hold[w.id] ? hold[w.id].metals.map(x => esc(x.metal.split(' (')[0]) + ' ' + g3(x.gross) + ' g').join('<br>') : '—'}</td><td class="noprint" style="white-space:nowrap"><a class="btn sm" href="#/statement/${w.id}">Statement</a> <button class="btn sm" data-act="editWorker" data-id="${w.id}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No karigars yet. Add your first one.</div>'}</div>`;
};
P.statement = async id => {
  const { worker: w, jobs, moves } = await api('/workers/' + id + '/statement'), K = { issue: 'Given', finished: 'Finished back', scrap: 'Scrap back' }, hold = jobs.filter(j => j.status === 'open').reduce((a, j) => { a[j.metal_name] = (a[j.metal_name] || 0) + j.with_worker; return a; }, {});
  return `<div class="top"><div><a href="#/workers" class="mut sm noprint">← Karigars</a><h2>Statement – ${esc(w.name)}</h2><p class="mut">${esc(w.skill)} ${w.phone ? '· ' + esc(w.phone) : ''} · printed ${dt(S.meta.today)}</p></div><div class="noprint"><button class="btn pri" onclick="window.print()">🖨 Print / Save PDF</button></div></div>
  <div class="card"><h3>Holding now</h3>${Object.keys(hold).length ? Object.entries(hold).map(([k, v]) => `<p><b>${esc(k)}</b>: ${g3(v)} g</p>`).join('') : '<p class="mut">Nothing – all jobs are closed.</p>'}</div>
  <div class="card scroll" style="margin-top:14px"><h3 style="margin-bottom:6px">Jobs</h3><table><thead><tr><th>Job</th><th>Metal</th><th class="num">Given</th><th class="num">Finished</th><th class="num">Scrap</th><th class="num">With karigar</th><th class="num">Loss</th></tr></thead><tbody>${jobs.map(j => `<tr><td>${j.job_no}<div class="sm mut">${dt(j.opened_on)} ${esc(j.design)}</div></td><td>${esc(j.metal_name)}</td><td class="num">${g3(j.issued)}</td><td class="num">${g3(j.finished)}</td><td class="num">${g3(j.scrap)}</td><td class="num">${g3(j.with_worker)}</td><td class="num">${j.loss == null ? '—' : g3(j.loss) + ' (' + j.loss_pct + '%)'}</td></tr>`).join('')}</tbody></table></div>
  <div class="card scroll" style="margin-top:14px"><h3 style="margin-bottom:6px">All entries</h3><table><thead><tr><th>Date</th><th>Job</th><th>Metal</th><th>Entry</th><th class="num">Weight (g)</th><th>Note</th></tr></thead><tbody>${moves.map(m => `<tr><td>${dt(m.on_date)}</td><td>${m.job_no}</td><td>${esc(m.metal)}</td><td>${K[m.kind]}</td><td class="num">${g3(m.weight)}</td><td>${esc(m.note)}</td></tr>`).join('')}</tbody></table></div>`;
};
P.settings = async () => {
  const adm = S.user.role === 'admin', users = adm ? await api('/users') : [], log = adm ? await api('/audit') : [];
  return `<div class="top"><div><h2>Settings</h2></div></div><div class="grid g2"><div class="card"><h3>My account</h3><p class="mut sm">${esc(S.user.name)} · ${adm ? 'Owner' : 'Staff'}</p><button class="btn" data-act="myPw">Change my password</button></div>
  ${adm ? `<div class="card"><h3>Data</h3><p class="mut sm">Download everything as Excel, or remove the sample karigars and jobs.</p><a class="btn" href="#" data-act="exportXl">⬇ Download Excel</a> ${S.meta.demo ? '<button class="btn red" data-act="clearDemo">Clear demo data</button>' : ''}</div>` : ''}</div>
  ${adm ? `<div class="card scroll" style="margin-top:14px"><div class="top" style="margin:0 0 8px"><h3>Metals & purity</h3><button class="btn sm" data-act="addMetal">+ Add metal</button></div><table class="stack"><thead><tr><th>Metal</th><th class="num">Purity %</th><th></th></tr></thead><tbody>${S.meta.metals.map(m => `<tr><td data-l="Metal">${esc(m.name)}${m.active ? '' : ' <span class="pill warn">hidden</span>'}</td><td data-l="Purity" class="num">${m.purity}</td><td><button class="btn sm" data-act="editMetal" data-id="${m.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>
  <div class="card scroll" style="margin-top:14px"><div class="top" style="margin:0 0 8px"><h3>People who can sign in</h3><button class="btn sm" data-act="addUser">+ Add person</button></div><table class="stack"><thead><tr><th>Name</th><th>Login</th><th>Access</th><th></th></tr></thead><tbody>${users.map(u => `<tr><td data-l="Name">${esc(u.name)}${u.active ? '' : ' <span class="pill warn">off</span>'}</td><td data-l="Login">${esc(u.login)}</td><td data-l="Access">${u.role === 'admin' ? 'Owner' : 'Staff'}</td><td><button class="btn sm" data-act="editUser" data-id="${u.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>
  <div class="card scroll" style="margin-top:14px"><h3>Recent activity</h3><table class="stack"><tbody>${log.slice(0, 40).map(a => `<tr><td data-l="When">${new Date(a.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td><td data-l="Who">${esc(a.user_name)}</td><td data-l="What">${esc(a.action)} <span class="mut">${esc(a.detail)}</span></td></tr>`).join('')}</tbody></table></div>` : ''}`;
};
window.setQ = (k, v) => { const [, qs] = location.hash.split('?'), p = new URLSearchParams(qs || ''); v ? p.set(k, v) : p.delete(k); location.hash = '#/jobs?' + p.toString(); };

// ---------- actions ----------
const reload = () => render();
ACT.newJob = async () => {
  const r = await form('Give metal to a karigar', [{ name: 'worker_id', label: 'Karigar', type: 'select', options: workerOpts(), blank: 'Choose…', required: true }, { name: 'metal_id', label: 'Metal', type: 'select', options: metalOpts(), blank: 'Choose…', required: true }, { name: 'weight', label: 'Weight given (grams)', type: 'number', step: '0.001', min: '0', inputmode: 'decimal', required: true }, { name: 'design', label: 'What is being made', hint: 'e.g. Bangle set, Chain 22K' }, { name: 'order_ref', label: 'Order / customer ref (optional)' }, { name: 'due_date', label: 'Due date (optional)', type: 'date' }, { name: 'date', label: 'Date given', type: 'date', value: S.meta.today }], 'Give metal');
  if (!r) return; try { const x = await api('/jobs', { method: 'POST', body: r }); toast(x.job_no + ' created'); location.hash = '#/job/' + x.id; } catch (e) { toast(e.message, 1); }
};
ACT.addMove = async d => {
  const T = { issue: ['Give more metal', 'Weight given (grams)'], finished: ['Receive finished piece', 'Weight of finished piece (grams)'], scrap: ['Receive scrap / filings', 'Weight of scrap returned (grams)'] }[d.kind];
  const r = await form(T[0], [{ name: 'weight', label: T[1], type: 'number', step: '0.001', min: '0', inputmode: 'decimal', required: true }, { name: 'date', label: 'Date', type: 'date', value: S.meta.today }, { name: 'note', label: 'Note (optional)' }], 'Save');
  if (!r) return; try { await api('/jobs/' + d.id + '/move', { method: 'POST', body: { ...r, kind: d.kind } }); toast('Saved'); reload(); } catch (e) { toast(e.message, 1); }
};
ACT.closeJob = async d => { if (!await confirmBox('Close this job?', 'Whatever metal is still not returned will be counted as loss (wastage). You can see it in the report.', 'Close job')) return; try { const r = await api('/jobs/' + d.id + '/close', { method: 'POST' }); toast(`Closed · loss ${g3(r.loss)} g (${r.loss_pct}%)${r.over_limit ? ' – above the allowed limit' : ''}`, r.over_limit); reload(); } catch (e) { toast(e.message, 1); } };
ACT.reopenJob = async d => { try { await api('/jobs/' + d.id + '/reopen', { method: 'POST' }); reload(); } catch (e) { toast(e.message, 1); } };
ACT.delJob = async d => { if (!await confirmBox('Delete this job?', 'The job and all its entries are removed for good.', 'Delete')) return; try { await api('/jobs/' + d.id, { method: 'DELETE' }); location.hash = '#/jobs'; } catch (e) { toast(e.message, 1); } };
ACT.delMove = async d => { if (!await confirmBox('Delete this entry?', 'This changes the balance of the job.', 'Delete')) return; try { await api('/moves/' + d.id, { method: 'DELETE' }); reload(); } catch (e) { toast(e.message, 1); } };
ACT.editJob = async d => { const r = await form('Edit job details', [{ name: 'design', label: 'What is being made', value: d.d }, { name: 'order_ref', label: 'Order / customer ref', value: d.o }, { name: 'due_date', label: 'Due date', type: 'date', value: d.due }]); if (!r) return; try { await api('/jobs/' + d.id, { method: 'PUT', body: r }); reload(); } catch (e) { toast(e.message, 1); } };
const workerForm = (w = {}) => form(w.id ? 'Edit karigar' : 'Add karigar', [{ name: 'name', label: 'Name', value: w.name, required: true }, { name: 'skill', label: 'Work they do', value: w.skill, hint: 'Casting, filing, stone setting, polish…' }, { name: 'phone', label: 'Phone', value: w.phone, type: 'tel' }, { name: 'wastage_pct', label: 'Allowed wastage (%)', type: 'number', step: '0.01', min: '0', value: w.wastage_pct ?? 1, hint: 'Loss above this is flagged in red.' }, ...(w.id ? [{ name: 'active', label: 'Working with you', type: 'select', value: w.active, options: [{ v: 1, l: 'Yes' }, { v: 0, l: 'No (hide from lists)' }] }] : [])]);
ACT.addWorker = async () => { const r = await workerForm(); if (!r) return; try { await api('/workers', { method: 'POST', body: r }); await loadMeta(); reload(); } catch (e) { toast(e.message, 1); } };
ACT.editWorker = async d => { const w = S.meta.workers.find(x => x.id == d.id), r = await workerForm(w); if (!r) return; try { await api('/workers/' + d.id, { method: 'PUT', body: { ...r, active: +r.active } }); await loadMeta(); reload(); } catch (e) { toast(e.message, 1); } };
const metalForm = (m = {}) => form(m.id ? 'Edit metal' : 'Add metal', [{ name: 'name', label: 'Name', value: m.name, required: true, hint: 'e.g. Gold 22K (91.6)' }, { name: 'purity', label: 'Purity (%)', type: 'number', step: '0.01', value: m.purity, required: true }, ...(m.id ? [{ name: 'active', label: 'Show in lists', type: 'select', value: m.active, options: [{ v: 1, l: 'Yes' }, { v: 0, l: 'Hide' }] }] : [])]);
ACT.addMetal = async () => { const r = await metalForm(); if (!r) return; try { await api('/metals', { method: 'POST', body: r }); await loadMeta(); reload(); } catch (e) { toast(e.message, 1); } };
ACT.editMetal = async d => { const m = S.meta.metals.find(x => x.id == d.id), r = await metalForm(m); if (!r) return; try { await api('/metals/' + d.id, { method: 'PUT', body: { ...r, active: +r.active } }); await loadMeta(); reload(); } catch (e) { toast(e.message, 1); } };
ACT.addUser = async () => { const r = await form('Add a person', [{ name: 'name', label: 'Name', required: true }, { name: 'login', label: 'Login (what they type to sign in)', required: true }, { name: 'password', label: 'First password (min 6)', type: 'password', required: true }, { name: 'role', label: 'Access', type: 'select', options: [{ v: 'staff', l: 'Staff – can give and receive metal' }, { v: 'admin', l: 'Owner – full access' }] }], 'Add', 'They will be asked to choose their own password when they first sign in.'); if (!r) return; try { await api('/users', { method: 'POST', body: r }); reload(); } catch (e) { toast(e.message, 1); } };
ACT.editUser = async d => { const r = await form('Edit person', [{ name: 'role', label: 'Access', type: 'select', options: [{ v: 'staff', l: 'Staff' }, { v: 'admin', l: 'Owner' }] }, { name: 'active', label: 'Can sign in', type: 'select', options: [{ v: 1, l: 'Yes' }, { v: 0, l: 'No' }] }, { name: 'password', label: 'Set a new password (leave empty to keep)', type: 'password' }]); if (!r) return; try { await api('/users/' + d.id, { method: 'PUT', body: { role: r.role, active: +r.active, ...(r.password ? { password: r.password } : {}) } }); toast('Saved'); reload(); } catch (e) { toast(e.message, 1); } };
ACT.myPw = async () => { const r = await form('Change my password', [{ name: 'o', label: 'Current password', type: 'password', required: true }, { name: 'n', label: 'New password (min 6)', type: 'password', required: true }]); if (!r) return; try { await api('/password', { method: 'POST', body: { old_password: r.o, new_password: r.n } }); toast('Password changed'); } catch (e) { toast(e.message, 1); } };
ACT.clearDemo = async () => { if (!await confirmBox('Clear the demo data?', 'This removes the sample karigars and jobs. Your own entries stay.', 'Clear')) return; try { await api('/demo/clear', { method: 'POST' }); await loadMeta(); toast('Demo data removed'); reload(); } catch (e) { toast(e.message, 1); } };
ACT.exportXl = async () => { try { const r = await api('/export.xlsx', { raw: true }); if (!r.ok) throw new Error('Could not download'); const b = await r.blob(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'karigar-ledger.xlsx'; a.click(); } catch (e) { toast(e.message, 1); } };

// ---------- router ----------
async function loadMeta() { S.meta = await api('/meta'); }
async function render() {
  if (!TOKEN || !S.user) return loginView(); if (S.user.must_change) return changePwView();
  const [path, qs] = (location.hash || '#/').split('?'), q = Object.fromEntries(new URLSearchParams(qs || '')), parts = path.split('/'); let html, nav = '#/';
  try {
    if (parts[1] === 'jobs') { html = await P.jobs(q); nav = '#/jobs'; } else if (parts[1] === 'job') { html = await P.job(+parts[2]); nav = '#/jobs'; } else if (parts[1] === 'workers') { html = await P.workers(); nav = '#/workers'; }
    else if (parts[1] === 'statement') { html = await P.statement(+parts[2]); nav = '#/workers'; } else if (parts[1] === 'settings') { html = await P.settings(); nav = '#/settings'; } else html = await P.home();
  } catch (e) { html = `<div class="card empty">${esc(e.message)}</div>`; }
  $('#app').innerHTML = shell(html, nav); window.scrollTo(0, 0);
}
async function boot() { try { const m = await api('/me'); S.user = m.user; if (!S.user.must_change) await loadMeta(); } catch (e) { S.user = null; } render(); }
window.addEventListener('hashchange', render); boot();
