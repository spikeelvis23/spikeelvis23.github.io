/* Foundry 23 · Company OS — data-driven admin.
   One render engine: every page is built from saved records (projects, leads, drafts, tasks, files, revenue, activity). */
const GMAIL = 'Gmail f18a0933'; // the Gmail connector signed in as 23venturesmedia@gmail.com
const COLLECTIONS = ['projects', 'leads', 'drafts', 'tasks', 'files', 'revenue'];
const STAGES = [['qualified', 'Qualified'], ['contacted', 'Contacted'], ['replied', 'Replied'], ['proposal', 'Proposal'], ['won', 'Won'], ['lost', 'Lost']];
const TASK_STATUS = [['todo', 'To do'], ['working', 'Working'], ['review', 'Review'], ['done', 'Done']];
const PROJECT_STATUS = [['active', 'Active'], ['building', 'Building'], ['idea', 'Idea'], ['paused', 'Paused']];
const OWNERS = ['Voodoo', 'Lead Agent', 'Research Agent', 'Content Agent', 'Web Agent'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');
const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString();
const when = (t) => (t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const opts = (list, val) => list.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('');

const S = { projects: [], leads: [], drafts: [], tasks: [], files: [], revenue: [], activity: [], settings: {} };
const loaded = new Set();
let db = null, mcp = null, sample = null, dbState = 'loading', route = { page: 'dashboard', id: null }, pendingRender = false;

/* ---------- data helpers (one write per user action) ---------- */
const settings = () => ({ sender: 'Spike Kirumira', business: '23 Ventures Media', site: 'https://kirumira.com', address: '', ...S.settings });
const proj = (id) => S.projects.find((p) => p.id === id);
const projName = (id) => proj(id)?.name || 'Unassigned';
const byProject = (col, id) => S[col].filter((x) => x.projectId === id);
const primary = () => S.projects.find((p) => p.primary) || S.projects[0];

async function add(col, data) {
  if (!db) return toast('Storage is not available right now.', 'err');
  try { const ref = db.collection(col).doc(); await ref.set({ ...data, createdAt: Date.now(), updatedAt: Date.now() }); return ref.id; }
  catch (e) { toast(dbMsg(e), 'err'); }
}
async function put(col, id, data) {
  if (!db) return toast('Storage is not available right now.', 'err');
  try { await db.collection(col).doc(id).update({ ...data, updatedAt: Date.now() }); return true; }
  catch (e) { toast(dbMsg(e), 'err'); }
}
async function del(col, id) {
  try { await db.collection(col).doc(id).delete(); return true; } catch (e) { toast(dbMsg(e), 'err'); }
}
const log = (text, projectId = '', who = 'Voodoo') => add('activity', { text, projectId, who, ts: Date.now() });
const dbMsg = (e) => ({ quota_exceeded: 'Storage is full. Delete some old items.', resource_exhausted: 'Too many changes at once. Try again in a moment.', revoked: 'Lost connection to storage. Reopen the page.' }[e?.code] || 'Could not save that. Try again.');

/* ---------- small UI pieces ---------- */
function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 4500);
}
const status = (cls, text) => `<span class="status s-${cls}">${esc(text)}</span>`;
const stageCls = (s) => ({ qualified: 'blue', contacted: 'amber', replied: 'green', proposal: 'blue', won: 'green', lost: 'red' }[s] || 'blue');
const header = (eyebrow, title, right = '') => `<div class="top"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1></div><div class="tools">${right}</div></div>`;
const section = (title, sub, body, right = '') => `<div class="section"><div class="sectionhead"><div><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${right}</div>${body}</div>`;
const empty = (text) => `<div class="card empty">${esc(text)}</div>`;

/* Generic form modal: fields = [{name,label,type,options,value,required}] */
function openForm({ title, fields, submitLabel = 'Save', onSubmit }) {
  const m = $('#modal');
  m.innerHTML = `<h2>${esc(title)}</h2><form id="mform">${fields.map((f) => `<div class="field"><label for="f-${f.name}">${esc(f.label)}</label>${
    f.type === 'select' ? `<select id="f-${f.name}" name="${f.name}">${opts(f.options, f.value)}</select>`
    : f.type === 'textarea' ? `<textarea id="f-${f.name}" name="${f.name}">${esc(f.value)}</textarea>`
    : `<input id="f-${f.name}" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value)}"${f.required ? ' required' : ''}${f.type === 'number' ? ' step="any"' : ''}>`}</div>`).join('')}
    <p class="red" id="ferr" role="alert"></p><div class="actions"><button type="button" class="ghost" data-act="close">Cancel</button><button class="btn" type="submit">${esc(submitLabel)}</button></div></form>`;
  $('#overlay').classList.add('show');
  m.querySelector('input,select,textarea')?.focus();
  $('#mform').onsubmit = async (e) => {
    e.preventDefault();
    const vals = Object.fromEntries(new FormData(e.target).entries());
    const err = await onSubmit(vals);
    if (err) { $('#ferr').textContent = err; return; }
    closeModal();
  };
}
const closeModal = () => $('#overlay').classList.remove('show');
function confirmBox(text, onYes) {
  $('#modal').innerHTML = `<h2>Are you sure?</h2><p class="muted">${esc(text)}</p><div class="actions"><button class="ghost" data-act="close">Cancel</button><button class="danger" id="yes">Delete</button></div>`;
  $('#overlay').classList.add('show');
  $('#yes').onclick = async () => { closeModal(); await onYes(); };
  $('#yes').focus();
}

/* ---------- pages (all built from data) ---------- */
const pages = {
  canvas() {
    return `${header('Kirumira', 'Canvas Studio')}<div class="card panel"><h3>Landing page generator</h3><p class="muted">Open the same photo-to-landing-page room that visitors see on Kirumira.com. Build concepts, export HTML, and review customer design requests. Confirm permission before saving contact details in the sales pipeline.</p><div class="actions"><a class="btn" href="/canvas/" target="_blank" rel="noopener">Open Canvas Studio</a><button class="ghost" data-go="buyers">Sales pipeline</button></div></div><iframe src="/canvas/" title="Kirumira Canvas Studio" referrerpolicy="no-referrer" style="display:block;width:100%;height:760px;border:1px solid var(--line);border-radius:14px;margin-top:16px;background:#0b0d10" loading="lazy"></iframe>`;
  },

  dashboard() {
    const leads = S.leads, openTasks = S.tasks.filter((t) => t.status !== 'done');
    const pending = S.drafts.filter((d) => d.status === 'pending');
    const revenue = S.revenue.reduce((a, r) => a + (Number(r.amount) || 0), 0);
    const hour = new Date().getHours(), greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const attention = [
      ...pending.map((d) => ({ cls: 'amber', tag: 'REVIEW', text: `Approve outreach to ${d.leadName || 'a lead'}`, sub: `${d.agent || 'Lead Agent'} · draft ready`, go: 'approvals' })),
      ...S.leads.filter((l) => l.stage === 'replied').map((l) => ({ cls: 'green', tag: 'REPLY', text: `${l.name} wrote back`, sub: 'Follow up in your 23venturesmedia inbox', go: 'lead', id: l.id })),
      ...openTasks.filter((t) => t.priority === 'High').map((t) => ({ cls: 'blue', tag: 'NEXT', text: t.title, sub: `${projName(t.projectId)} · ${t.owner}`, go: 'tasks' })),
    ].slice(0, 5);
    const p = primary();
    return `${header('Foundry 23 · Company OS', `${greet}, Voodoo.`, `<input class="cmd" id="command" placeholder="Search projects, leads, pages…" autocomplete="off" aria-label="Search"><button class="ghost theme">☀ Light</button>`)}
    <div class="grid4">
      <div class="card metric"><span class="muted">Qualified leads</span><b class="blue">${leads.filter((l) => l.stage === 'qualified').length}</b></div>
      <div class="card metric"><span class="muted">Open tasks</span><b class="blue">${openTasks.length}</b></div>
      <div class="card metric"><span class="muted">Awaiting approval</span><b class="amber">${pending.length}</b></div>
      <div class="card metric"><span class="muted">Tracked revenue</span><b class="green">${money(revenue)}</b></div></div>
    ${section('Needs attention', 'Blue means act. Amber means review. Green means a reply came in.', `<div class="grid2"><div class="card queue">${attention.length ? attention.map((a) => `<div class="item">${status(a.cls, a.tag)}<div class="grow">${esc(a.text)}<small>${esc(a.sub)}</small></div><button class="btn" data-go="${a.go}"${a.id ? ` data-id="${esc(a.id)}"` : ''}>Open</button></div>`).join('') : '<div class="empty">Nothing waiting on you right now.</div>'}</div>
      <div class="card panel"><div class="eyebrow">Operating rule</div><h3 style="font-size:20px;margin-top:8px">AI prepares. You control the gate.</h3><p class="muted">Agents research leads and write drafts. Nothing reaches a client until you tap Approve in the Approval Center.</p><div class="actions"><button class="btn" data-go="approvals">Approval Center</button><button class="ghost" data-go="workforce">Workforce</button></div></div></div>`, '<button class="ghost" data-go="tasks">All tasks</button>')}
    ${section('Active company', 'Projects, sales and workers in motion.', `<div class="grid3">
      <div class="card panel"><div class="eyebrow">Primary project</div><h3 style="font-size:20px;margin-top:8px">${esc(p?.name || 'No projects yet')}</h3><p class="muted">${esc(p?.tagline || '')}</p>${p ? `<button class="btn" data-go="project" data-id="${esc(p.id)}">Open project</button>` : ''}</div>
      <div class="card panel"><div class="eyebrow">Sales</div><h3 style="font-size:20px;margin-top:8px">Find the Buyers</h3><p class="muted">${leads.filter((l) => l.stage === 'qualified').length} qualified · ${leads.filter((l) => l.stage === 'contacted').length} contacted · ${leads.filter((l) => l.stage === 'won').length} won.</p><button class="btn" data-go="buyers">Open pipeline</button></div>
      <div class="card panel"><div class="eyebrow">Workforce</div><h3 style="font-size:20px;margin-top:8px">${OWNERS.length} workers</h3><p class="muted">Voodoo + Lead, Research, Content and Web agents.</p><button class="btn" data-go="workforce">Control room</button></div></div>`)}
    ${section('Projects', `${S.projects.length} workspaces`, projectGrid(S.projects.slice(0, 6)), '<button class="ghost" data-go="projects">All projects</button>')}`;
  },

  projects() {
    return `${header('Websites / Projects', 'Foundry builds', '<button class="btn" data-act="new-project">+ Project</button>')}${projectGrid(S.projects)}`;
  },

  project() {
    const p = proj(route.id);
    if (!p) return `${header('Project', 'Not found')}${empty('This project was deleted or has not loaded yet.')}`;
    const tasks = byProject('tasks', p.id), leads = byProject('leads', p.id), files = byProject('files', p.id), rev = byProject('revenue', p.id);
    const acts = S.activity.filter((a) => a.projectId === p.id).slice(0, 8);
    return `${header('Project workspace', p.name, `<select class="inline" data-edit="projects/${esc(p.id)}/status" aria-label="Project status">${opts(PROJECT_STATUS, p.status)}</select><button class="ghost" data-act="edit-project" data-id="${esc(p.id)}">Edit</button>`)}
    <div class="grid4">
      <div class="card metric"><span class="muted">Open tasks</span><b class="blue">${tasks.filter((t) => t.status !== 'done').length}</b></div>
      <div class="card metric"><span class="muted">Leads</span><b class="blue">${leads.length}</b></div>
      <div class="card metric"><span class="muted">Files / links</span><b>${files.length}</b></div>
      <div class="card metric"><span class="muted">Revenue</span><b class="green">${money(rev.reduce((a, r) => a + (Number(r.amount) || 0), 0))}</b></div></div>
    ${section('About', '', `<div class="card panel"><p class="muted" style="margin-top:0">${esc(p.tagline || 'No description yet.')}</p>${safeUrl(p.url) ? `<p><a class="blue" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.url)}</a></p>` : ''}<div class="field" style="margin:14px 0 0"><label for="pnotes">Notes</label><textarea id="pnotes" data-edit="projects/${esc(p.id)}/notes" placeholder="Ideas, next steps, anything to remember">${esc(p.notes)}</textarea></div></div>`)}
    ${section('Tasks', '', taskTable(tasks, false), `<button class="btn" data-act="new-task" data-project="${esc(p.id)}">+ Task</button>`)}
    ${leads.length || p.primary ? section('Leads', 'Find the Buyers pipeline for this project.', leadList(leads), `<button class="btn" data-act="new-lead" data-project="${esc(p.id)}">+ Lead</button>`) : ''}
    ${section('Files / links', '', fileList(files), `<button class="btn" data-act="new-file" data-project="${esc(p.id)}">+ Link</button>`)}
    ${section('Revenue', '', revenueList(rev), `<button class="btn" data-act="new-revenue" data-project="${esc(p.id)}">+ Payment</button>`)}
    ${section('History', '', activityList(acts))}
    <div class="section"><button class="danger" data-act="delete-project" data-id="${esc(p.id)}">Delete project</button></div>`;
  },

  clients() {
    const won = S.leads.filter((l) => l.stage === 'won');
    return `${header('Client 360', 'Clients', '')}${won.length ? leadList(won) : empty('No clients yet. Leads you mark Won in the pipeline show up here.')}`;
  },

  hustle() {
    const svc = [['Find the Buyers', 'Lead generation + sales-ready outreach.', 'buyers'], ['Find the Signal', 'Research and market intelligence.', ''], ['Stay Visible', 'AI content and campaign production.', '']];
    return `${header('Services', 'Hustle Services')}<div class="grid3">${svc.map(([t, d, g]) => `<div class="card panel"><h3>${esc(t)}</h3><p class="muted">${esc(d)}</p>${g ? `<button class="btn" data-go="${g}">Open</button>` : status('blue', 'PLANNED')}</div>`).join('')}</div>`;
  },

  buyers() {
    const p = primary();
    return `${header('Hustle Services / Find the Buyers', 'Sales pipeline', `<button class="btn" data-act="new-lead" data-project="${esc(p?.id || '')}">+ Lead</button>`)}
    <div class="pipeline">${STAGES.filter(([s]) => s !== 'lost').map(([s, label]) => {
      const list = S.leads.filter((l) => l.stage === s || (s === 'won' && l.stage === 'lost'));
      return `<div class="col"><div class="muted">${esc(s === 'won' ? 'Won / Lost' : label)} · ${list.length}</div>${list.map(leadCard).join('')}</div>`;
    }).join('')}</div>`;
  },

  lead() {
    const l = S.leads.find((x) => x.id === route.id);
    if (!l) return `${header('Lead', 'Not found')}${empty('This lead was deleted or has not loaded yet.')}`;
    const drafts = S.drafts.filter((d) => d.leadId === l.id);
    const f = (field, label, type = 'text') => `<div class="field"><label for="l-${field}">${label}</label><input id="l-${field}" type="${type}" data-edit="leads/${esc(l.id)}/${field}" value="${esc(l[field])}"></div>`;
    return `${header(`Lead · ${projName(l.projectId)}`, l.name, `<select class="inline" data-edit="leads/${esc(l.id)}/stage" aria-label="Stage">${opts(STAGES, l.stage)}</select><button class="btn" data-act="agent-draft" data-id="${esc(l.id)}">${sample ? 'Lead Agent: research + draft' : 'Draft outreach'}</button>`)}
    <div class="grid2"><div class="card panel">${f('email', 'Contact email', 'email')}${f('website', 'Website')}${f('phone', 'Phone')}${f('type', 'Business type')}${f('value', 'Deal size')}
      <div class="field"><label for="l-notes">Notes</label><textarea id="l-notes" data-edit="leads/${esc(l.id)}/notes">${esc(l.notes)}</textarea></div></div>
    <div class="card panel"><div class="eyebrow">Lead Agent research</div><p class="muted">${esc(l.research || 'No research yet.')}</p>${sourceLinks(l.sources)}
      <div class="kv" style="margin-top:14px"><span>Stage</span><span>${esc(STAGES.find(([s]) => s === l.stage)?.[1] || l.stage)}</span><span>Contacted</span><span>${esc(when(l.contactedAt) || '—')}</span><span>Replied</span><span>${esc(when(l.repliedAt) || '—')}</span></div></div></div>
    ${section('Drafts', '', drafts.length ? `<div class="grid2">${drafts.map(draftCard).join('')}</div>` : empty('No drafts yet.'))}
    <div class="section"><button class="danger" data-act="delete-lead" data-id="${esc(l.id)}">Delete lead</button></div>`;
  },

  tasks() {
    return `${header('Operations', 'Tasks', '<button class="btn" data-act="new-task">+ New task</button>')}${taskTable(S.tasks, true)}`;
  },

  approvals() {
    const pending = S.drafts.filter((d) => d.status === 'pending'), done = S.drafts.filter((d) => d.status !== 'pending').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 12);
    return `${header('Control gate', 'Approval Center', status('amber', `${pending.length} WAITING`))}
    <div class="card notice" style="margin-bottom:16px">Approve &amp; send emails it right away from <b>23venturesmedia@gmail.com</b>, with your sign-off and the “reply stop” line shown under each draft. Edit anything first. Nothing goes out without your tap.</div>
    ${pending.length ? `<div class="grid2">${pending.map(draftCard).join('')}</div>` : empty('No drafts waiting. Open a lead and tap “Draft outreach”.')}
    ${section('Recent decisions', '', done.length ? `<div class="card queue">${done.map((d) => `<div class="item">${status(d.status === 'sent' ? 'green' : d.status === 'rejected' ? 'red' : 'amber', d.status.toUpperCase())}<div class="grow">${esc(d.subject)}<small>${esc(d.leadName || '')} · ${esc(d.to || '')} · ${esc(when(d.sentAt || d.updatedAt))}</small>${d.error ? `<small class="red">${esc(d.error)}</small>` : ''}</div></div>`).join('')}</div>` : empty('Nothing sent yet.'))}`;
  },

  workforce() {
    const roles = { 'Voodoo': 'Owner/Admin · full control · approvals · closing', 'Lead Agent': 'Research · contact finding · outreach drafts', 'Research Agent': 'Find the Signal · market intelligence', 'Content Agent': 'Stay Visible · campaigns · content packs', 'Web Agent': 'Audits · builds · maintenance' };
    return `${header('People + agents', 'Workforce Control Room')}<div class="grid3">${OWNERS.map((o) => {
      const open = S.tasks.filter((t) => t.owner === o && t.status !== 'done').length, drafts = o === 'Lead Agent' ? S.drafts.filter((d) => d.status === 'pending').length : 0;
      return `<div class="card worker"><b><span class="dot"></span>${esc(o)}</b><p class="muted">${esc(roles[o])}</p>${status(open || drafts ? 'amber' : 'green', open || drafts ? `${open} TASKS${drafts ? ` · ${drafts} DRAFTS` : ''}` : 'AVAILABLE')}</div>`;
    }).join('')}</div>`;
  },

  connectors() {
    return `${header('Integration layer', 'Connectors')}
    <div class="card notice" style="margin-bottom:16px">You sign in with Google as 23venturesmedia. No passwords are stored in this page, and Google’s database rules only let that one account read or change anything.</div>
    <div class="grid3">
      <div class="card connector"><div><strong>Private database</strong><small>Projects, leads, drafts, tasks</small></div>${status(dbState === 'ok' ? 'green' : dbState === 'loading' ? 'amber' : 'red', dbState === 'ok' ? 'CONNECTED' : dbState === 'loading' ? 'LOADING' : 'OFFLINE')}</div>
      <div class="card connector"><div><strong>Gmail · 23venturesmedia</strong><small>Sends approved outreach, checks replies</small></div><span id="gmailStatus">${status(mcp ? 'amber' : 'red', mcp ? 'CHECKING' : 'UNAVAILABLE')}</span></div>
      <div class="card connector"><div><strong>Firebase sign-in</strong><small>Google · 23venturesmedia only</small></div>${status('green', 'LOCKED')}</div>
      <div class="card connector"><div><strong>Gmail · BlandSheep</strong><small>Brand + store inbox</small></div>${status('blue', 'NEXT')}</div>
      <div class="card connector"><div><strong>GitHub</strong><small>kirumira.com and project repos</small></div>${status('blue', 'NEXT')}</div>
      <div class="card connector"><div><strong>Phone alerts</strong><small>Twice-daily agent run pings your phone</small></div>${status('blue', 'NEXT')}</div></div>`;
  },

  automations() {
    return `${header('Rules', 'Automations')}<div class="grid2">
      <div class="card panel"><h3>Lead Agent run</h3><p class="muted">Twice a day: research qualified leads without a draft, write drafts into the Approval Center, check for replies, and ping your phone.</p>${status('blue', 'BEING SET UP')}</div>
      <div class="card panel"><h3>Approval gate</h3><p class="muted">Every client-facing email waits here for your tap. The agent run never sends on its own.</p>${status('green', 'ON')}</div></div>`;
  },

  messages() {
    const contacted = S.leads.filter((l) => ['contacted', 'replied'].includes(l.stage));
    return `${header('Communications', 'Messages', `<button class="btn" data-act="check-replies"${contacted.length ? '' : ' disabled'}>Check for replies</button>`)}
    ${contacted.length ? `<div class="card queue">${contacted.map((l) => `<div class="item">${status(stageCls(l.stage), l.stage.toUpperCase())}<div class="grow">${esc(l.name)}<small>${esc(l.email || '')} · contacted ${esc(when(l.contactedAt))}${l.repliedAt ? ` · replied ${esc(when(l.repliedAt))}` : ''}</small></div><button class="ghost" data-go="lead" data-id="${esc(l.id)}">Open</button></div>`).join('')}</div>` : empty('No outreach sent yet. Approved emails show up here so you can track replies.')}`;
  },

  files() {
    return `${header('Deliverables', 'Files / Deliverables', '<button class="btn" data-act="new-file">+ Link</button>')}${fileList(S.files, true)}`;
  },

  revenue() {
    const total = S.revenue.reduce((a, r) => a + (Number(r.amount) || 0), 0);
    const pipe = S.leads.filter((l) => ['qualified', 'contacted', 'replied', 'proposal'].includes(l.stage)).length;
    return `${header('Finance', 'Revenue', '<button class="btn" data-act="new-revenue">+ Payment</button>')}
    <div class="grid3"><div class="card metric"><span class="muted">Tracked revenue</span><b class="green">${money(total)}</b></div><div class="card metric"><span class="muted">Deals won</span><b>${S.leads.filter((l) => l.stage === 'won').length}</b></div><div class="card metric"><span class="muted">Open deals</span><b class="blue">${pipe}</b></div></div>
    ${section('Payments', '', revenueList(S.revenue, true))}`;
  },

  proof() {
    const won = S.leads.filter((l) => l.stage === 'won');
    return `${header('Evidence', 'Proof / Case Studies')}${won.length ? leadList(won) : empty('No made-up numbers. Real wins appear here once a lead is marked Won.')}`;
  },

  audit() {
    return `${header('Accountability', 'Audit History')}${activityList(S.activity)}`;
  },

  settings() {
    const s = settings(), f = (k, label, hint = '') => `<div class="field"><label for="s-${k}">${label}</label><input id="s-${k}" data-setting="${k}" value="${esc(s[k])}" placeholder="${esc(hint)}"></div>`;
    return `${header('Controls', 'Settings')}<div class="grid2">
      <div class="card panel"><h3 style="margin-bottom:14px">Email sign-off</h3>${f('sender', 'Your name')}${f('business', 'Business name')}${f('site', 'Website link', 'https://kirumira.com')}${f('address', 'Mailing address (recommended for cold email)', 'Business or PO box address')}
        <p class="muted" style="font-size:12px">Added under every outreach email, with a line saying they can reply “stop”.</p></div>
      <div class="card panel"><h3>Roles &amp; permissions</h3><p class="muted">Only you can open Foundry 23 and read or change its data. Agents prepare work; client-facing emails always stop at the Approval Center.</p><h3 style="margin-top:18px">Theme</h3><button class="ghost theme" style="margin-top:8px">☀ Light</button></div>
      <div class="card panel"><h3>Backup</h3><p class="muted">Save everything to a file on your device, or bring in a backup file.</p><div class="actions" style="justify-content:flex-start"><button class="btn" data-act="export-backup">Download backup</button><button class="ghost" data-act="import-backup">Import backup</button></div><input type="file" id="backupFile" accept=".json,application/json" hidden></div>
      <div class="card panel"><h3>Account</h3><p class="muted">Signed in as 23venturesmedia@gmail.com.</p><button class="ghost" data-act="sign-out">Sign out</button></div></div>`;
  },
};

/* ---------- shared fragments ---------- */
function projectGrid(list) {
  if (!list.length) return empty(dbState === 'loading' ? 'Loading projects…' : 'No projects yet.');
  return `<div class="grid3">${list.map((p) => {
    const t = byProject('tasks', p.id).filter((x) => x.status !== 'done').length, l = byProject('leads', p.id).length;
    return `<div class="card proj clickable" data-go="project" data-id="${esc(p.id)}" tabindex="0" role="button"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(p.name)}</h3>${status(p.status === 'active' ? 'green' : p.status === 'paused' ? 'red' : p.status === 'idea' ? 'amber' : 'blue', (p.status || 'idea').toUpperCase())}</div><p class="muted" style="margin:0">${esc(p.tagline)}</p><div class="row"><span class="chip">${t} open tasks</span>${l ? `<span class="chip">${l} leads</span>` : ''}</div></div>`;
  }).join('')}</div>`;
}
const leadCard = (l) => `<div class="lead" data-go="lead" data-id="${esc(l.id)}" tabindex="0" role="button"><strong>${esc(l.name)}</strong><span class="muted">${esc(l.value || '')}</span><small>${esc(l.email || 'No email yet')}${S.drafts.some((d) => d.leadId === l.id && d.status === 'pending') ? ' · draft waiting' : ''}</small></div>`;
const leadList = (list) => (list.length ? `<div class="card queue">${list.map((l) => `<div class="item">${status(stageCls(l.stage), (l.stage || '').toUpperCase())}<div class="grow">${esc(l.name)}<small>${esc(l.type || '')} · ${esc(l.value || '')}</small></div><button class="ghost" data-go="lead" data-id="${esc(l.id)}">Open</button></div>`).join('')}</div>` : empty('No leads yet.'));
function taskTable(list, showProject) {
  if (!list.length) return empty('No tasks yet.');
  const sorted = [...list].sort((a, b) => (a.status === 'done') - (b.status === 'done') || ['High', 'Medium', 'Low'].indexOf(a.priority) - ['High', 'Medium', 'Low'].indexOf(b.priority));
  return `<div class="card table"><div class="tr"><b>Task</b><b class="hide-sm">${showProject ? 'Project' : 'Owner'}</b><b class="hide-sm">Priority</b><b>Status</b><span></span></div>${sorted.map((t) => `<div class="tr"><span>${esc(t.title)}<small class="muted" style="display:block">${esc(showProject ? t.owner : '')}</small></span><span class="hide-sm">${esc(showProject ? projName(t.projectId) : t.owner)}</span><span class="hide-sm ${t.priority === 'High' ? 'blue' : ''}">${esc(t.priority)}</span><select class="inline" data-edit="tasks/${esc(t.id)}/status" aria-label="Task status">${opts(TASK_STATUS, t.status)}</select><button class="ghost" data-act="delete-task" data-id="${esc(t.id)}" aria-label="Delete task">✕</button></div>`).join('')}</div>`;
}
const fileList = (list, showProject) => (list.length ? `<div class="card queue">${list.map((f) => `<div class="item"><div class="grow">${safeUrl(f.url) ? `<a class="blue" href="${esc(safeUrl(f.url))}" target="_blank" rel="noopener">${esc(f.title)}</a>` : esc(f.title)}<small>${esc(showProject ? projName(f.projectId) + ' · ' : '')}${esc(f.url)}</small></div><button class="ghost" data-act="delete-file" data-id="${esc(f.id)}" aria-label="Delete link">✕</button></div>`).join('')}</div>` : empty('No files or links yet.'));
const revenueList = (list, showProject) => (list.length ? `<div class="card queue">${[...list].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((r) => `<div class="item"><b class="green">${money(r.amount)}</b><div class="grow">${esc(r.note || 'Payment')}<small>${esc(showProject ? projName(r.projectId) + ' · ' : '')}${esc(when(r.createdAt))}</small></div><button class="ghost" data-act="delete-revenue" data-id="${esc(r.id)}" aria-label="Delete payment">✕</button></div>`).join('')}</div>` : empty('No payments recorded yet.'));
const activityList = (list) => (list.length ? `<div class="card queue audit">${list.map((a) => `<div class="item"><div class="grow">${esc(a.text)}<small>${esc(a.who || 'Voodoo')}${a.projectId ? ' · ' + esc(projName(a.projectId)) : ''}</small></div><span class="muted">${esc(when(a.ts))}</span></div>`).join('')}</div>` : empty('No history yet.'));
const sourceLinks = (srcs) => (Array.isArray(srcs) && srcs.some(safeUrl) ? `<div class="sources">Sources: ${srcs.filter(safeUrl).slice(0, 4).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\/(www\.)?/, '').slice(0, 40))}</a>`).join('')}</div>` : '');
function footer() {
  const s = settings();
  return `\n\n—\n${s.sender}\n${s.business} · ${s.site}${s.address ? '\n' + s.address : ''}\nIf you'd rather not hear from me, just reply "stop" and I won't email again.`;
}
function draftCard(d) {
  const editable = d.status === 'pending';
  const fld = (k, label, tag = 'input') => `<div class="field"><label for="d-${esc(d.id)}-${k}">${label}</label>${tag === 'textarea' ? `<textarea id="d-${esc(d.id)}-${k}" data-edit="drafts/${esc(d.id)}/${k}"${editable ? '' : ' readonly'}>${esc(d[k])}</textarea>` : `<input id="d-${esc(d.id)}-${k}" data-edit="drafts/${esc(d.id)}/${k}" value="${esc(d[k])}"${editable ? '' : ' readonly'}>`}</div>`;
  return `<div class="card draft"><div class="meta">${status(editable ? 'amber' : d.status === 'sent' ? 'green' : 'red', editable ? 'OUTREACH' : d.status.toUpperCase())}<b>${esc(d.leadName || '')}</b><span class="muted">· ${esc(d.agent || 'Lead Agent')} · ${esc(when(d.createdAt))}</span></div>
    ${fld('to', 'To')}${d.to ? '' : '<p class="amber" style="margin-top:-6px;font-size:12px">No public email found yet. Add one before sending.</p>'}${fld('subject', 'Subject')}${fld('body', 'Message', 'textarea')}
    <div class="foot-preview">${esc(footer().trim())}</div>${sourceLinks(d.sources)}${d.error ? `<p class="red" style="font-size:12px">${esc(d.error)}</p>` : ''}
    ${editable ? `<div class="actions"><button class="btn" data-act="send" data-id="${esc(d.id)}">Approve &amp; send</button><button class="ghost" data-act="reject" data-id="${esc(d.id)}">Reject</button></div>` : ''}</div>`;
}

/* ---------- render engine ---------- */
function render() {
  const a = document.activeElement;
  if (pointerDown || (a && $('#view').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { pendingRender = true; return; }
  pendingRender = false;
  const page = pages[route.page] ? route.page : 'dashboard';
  $('#view').innerHTML = `<div class="page">${dbState === 'off' ? '<div class="banner err">Can’t reach your Firebase database, so nothing can be saved. Check your connection and reload.</div>' : dbState === 'slow' ? '<div class="banner">Still connecting to your data…</div>' : ''}${pages[page]()}</div>`;
  const navPage = { project: 'projects', lead: 'buyers' }[page] || page;
  document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('active', b.dataset.go === navPage));
  const counts = { projects: S.projects.length, clients: S.leads.filter((l) => l.stage === 'won').length, sales: S.leads.filter((l) => l.stage === 'qualified').length, tasks: S.tasks.filter((t) => t.status !== 'done').length, approvals: S.drafts.filter((d) => d.status === 'pending').length };
  document.querySelectorAll('[data-badge]').forEach((b) => { const n = counts[b.dataset.badge]; b.textContent = n || ''; b.hidden = !n; });
  syncTheme();
  if (page === 'connectors') checkGmail();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) render(); }, 0));
/* hold redraws while a finger or mouse is down, so a tap right after typing isn't lost */
let pointerDown = false;
document.addEventListener('pointerdown', () => (pointerDown = true), true);
const release = () => setTimeout(() => { pointerDown = false; if (pendingRender) render(); }, 0);
document.addEventListener('pointerup', release, true);
document.addEventListener('pointercancel', release, true);

function go(page, id = null) {
  route = { page, id };
  render();
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('#cmdResults').classList.remove('show');
}

/* ---------- events (one delegated listener) ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-go],[data-act],.theme');
  if (!el) { if (!e.target.closest('#cmdResults,#command')) $('#cmdResults').classList.remove('show'); return; }
  if (el.classList.contains('theme')) return setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  if (el.dataset.go) return go(el.dataset.go, el.dataset.id || null);
  const act = el.dataset.act, id = el.dataset.id;
  if (act === 'close') return closeModal();
  if (act === 'new-project' || act === 'edit-project') {
    const p = act === 'edit-project' ? proj(id) : {};
    return openForm({ title: p.id ? 'Edit project' : 'New project', fields: [{ name: 'name', label: 'Name', value: p.name, required: true }, { name: 'tagline', label: 'What it is', value: p.tagline }, { name: 'url', label: 'Link (https://…)', value: p.url }, { name: 'status', label: 'Status', type: 'select', options: PROJECT_STATUS, value: p.status || 'idea' }],
      onSubmit: async (v) => { if (!v.name.trim()) return 'Give the project a name.'; if (v.url && !safeUrl(v.url)) return 'Links must start with https://';
        if (p.id) { await put('projects', p.id, { name: v.name.trim(), tagline: v.tagline, url: v.url, status: v.status }); log(`Project updated: ${v.name.trim()}`, p.id); }
        else { const nid = await add('projects', { name: v.name.trim(), tagline: v.tagline, url: v.url, status: v.status, notes: '', primary: false, order: S.projects.length + 1 }); if (nid) { log(`Project created: ${v.name.trim()}`, nid); go('project', nid); } } } });
  }
  if (act === 'new-task') return openForm({ title: 'New task', fields: [{ name: 'title', label: 'Task', required: true }, { name: 'projectId', label: 'Project', type: 'select', options: S.projects.map((p) => [p.id, p.name]), value: el.dataset.project || primary()?.id }, { name: 'owner', label: 'Owner', type: 'select', options: OWNERS.map((o) => [o, o]), value: 'Voodoo' }, { name: 'priority', label: 'Priority', type: 'select', options: [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low']], value: 'Medium' }],
    onSubmit: async (v) => { if (!v.title.trim()) return 'Describe the task.'; await add('tasks', { ...v, title: v.title.trim(), status: 'todo' }); log(`Task added: ${v.title.trim()}`, v.projectId); } });
  if (act === 'new-lead') return openForm({ title: 'New lead', fields: [{ name: 'name', label: 'Business name', required: true }, { name: 'type', label: 'Business type', value: '' }, { name: 'value', label: 'Deal size', value: '' }, { name: 'email', label: 'Contact email (if known)', type: 'email' }, { name: 'website', label: 'Website (if any)' }, { name: 'projectId', label: 'Project', type: 'select', options: S.projects.map((p) => [p.id, p.name]), value: el.dataset.project || primary()?.id }],
    onSubmit: async (v) => { if (!v.name.trim()) return 'Add the business name.'; if (v.email && !EMAIL_RE.test(v.email)) return 'That email does not look right.'; await add('leads', { ...v, name: v.name.trim(), stage: 'qualified', notes: '', research: '', sources: [] }); log(`Lead added: ${v.name.trim()}`, v.projectId); } });
  if (act === 'new-file') return openForm({ title: 'Add a file or link', fields: [{ name: 'title', label: 'Title', required: true }, { name: 'url', label: 'Link (https://…)', required: true }, { name: 'projectId', label: 'Project', type: 'select', options: S.projects.map((p) => [p.id, p.name]), value: el.dataset.project || primary()?.id }],
    onSubmit: async (v) => { if (!safeUrl(v.url)) return 'Links must start with https://'; await add('files', v); log(`Link added: ${v.title}`, v.projectId); } });
  if (act === 'new-revenue') return openForm({ title: 'Record a payment', fields: [{ name: 'amount', label: 'Amount ($)', type: 'number', required: true }, { name: 'note', label: 'What for' }, { name: 'projectId', label: 'Project', type: 'select', options: S.projects.map((p) => [p.id, p.name]), value: el.dataset.project || primary()?.id }],
    onSubmit: async (v) => { const n = Number(v.amount); if (!(n > 0)) return 'Enter an amount above $0.'; await add('revenue', { ...v, amount: Math.round(n * 100) / 100 }); log(`Payment recorded: ${money(n)}`, v.projectId); } });
  const ask = (what, fn) => confirmBox(`Delete this ${what}? This can’t be undone.`, fn);
  if (act === 'delete-task') return ask('task', () => del('tasks', id));
  if (act === 'delete-file') return ask('link', () => del('files', id));
  if (act === 'delete-revenue') return ask('payment', () => del('revenue', id));
  if (act === 'delete-lead') return ask('lead', async () => { const l = S.leads.find((x) => x.id === id); if (await del('leads', id)) { log(`Lead deleted: ${l?.name}`, l?.projectId); go('buyers'); } });
  if (act === 'delete-project') return ask('project (its tasks, leads and links stay, marked Unassigned)', async () => { const p = proj(id); if (await del('projects', id)) { log(`Project deleted: ${p?.name}`); go('projects'); } });
  if (act === 'reject') { const d = S.drafts.find((x) => x.id === id); await put('drafts', id, { status: 'rejected' }); log(`Draft rejected: ${d?.leadName}`, d?.projectId); return; }
  if (act === 'send') return sendDraft(id, el);
  if (act === 'sign-out') return F23.signOut();
  if (act === 'export-backup') return exportBackup();
  if (act === 'import-backup') return $('#backupFile').click();
  if (act === 'agent-draft') return agentDraft(id, el);
  if (act === 'check-replies') return checkReplies(el);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); $('#cmdResults').classList.remove('show'); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-go]')) { e.preventDefault(); e.target.click(); }
});
/* inline edits: save once per change */
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.setting) { const next = { ...S.settings, [el.dataset.setting]: el.value.trim() }; if (db) { try { await db.doc('settings/main').set(next); toast('Saved', 'ok'); } catch (err) { toast(dbMsg(err), 'err'); } } return; }
  if (!el.dataset.edit) return;
  const [col, id, field] = el.dataset.edit.split('/');
  const val = el.value;
  if (field === 'email' && val && !EMAIL_RE.test(val.trim())) return toast('That email does not look right.', 'err');
  if (field === 'website' && val && !safeUrl(val) && !/^[\w.-]+\.[a-z]{2,}/i.test(val)) return toast('Enter a website like https://example.com', 'err');
  const ok = await put(col, id, { [field]: field === 'email' || field === 'to' ? val.trim() : val });
  if (ok && (field === 'stage' || field === 'status')) {
    const item = S[col]?.find((x) => x.id === id);
    log(`${col === 'leads' ? 'Lead' : col === 'tasks' ? 'Task' : 'Project'} “${item?.name || item?.title || ''}” → ${val}`, item?.projectId || (col === 'projects' ? id : ''));
    if (col === 'leads' && val === 'replied') await put('leads', id, { repliedAt: Date.now() });
  }
});
/* search */
document.addEventListener('input', (e) => {
  if (e.target.id !== 'command') return;
  const q = e.target.value.trim().toLowerCase(), box = $('#cmdResults');
  const pagesList = [['canvas', 'Canvas Studio'], ['tasks', 'Tasks'], ['approvals', 'Approval Center'], ['buyers', 'Find the Buyers'], ['projects', 'All projects'], ['connectors', 'Connectors'], ['revenue', 'Revenue'], ['settings', 'Settings']];
  const hits = [...pagesList.filter(([, l]) => l.toLowerCase().includes(q)).map(([p, l]) => [p, null, `Open ${l}`]), ...S.projects.filter((p) => p.name.toLowerCase().includes(q)).map((p) => ['project', p.id, `Project · ${p.name}`]), ...S.leads.filter((l) => l.name.toLowerCase().includes(q)).map((l) => ['lead', l.id, `Lead · ${l.name}`])].slice(0, 8);
  box.innerHTML = hits.length ? hits.map(([p, id, label]) => `<button data-go="${p}"${id ? ` data-id="${esc(id)}"` : ''}>${esc(label)}</button>`).join('') : '<div class="empty">No matches</div>';
  box.classList.toggle('show', !!q);
});

/* ---------- agents + Gmail ---------- */
async function templateDraft(l) {
  const s = settings(), first = (s.sender || 'Spike').split(' ')[0];
  const body = `Hi ${l.name} team,\n\nI'm ${first}, a web designer with ${s.business}. I build websites for local businesses that bring in more customers.\n\nI'd like to make you a free homepage mockup for ${l.name}, no strings attached. If you like it, we can talk. If not, it's yours to keep.\n\nYou can see my work here: ${s.site}\n\nWould that be worth a quick look?`;
  const id = await add('drafts', { leadId: l.id, leadName: l.name, projectId: l.projectId || '', to: l.email || '', subject: `A free homepage idea for ${l.name}`, body, status: 'pending', agent: 'Template', sources: [] });
  if (!id) return;
  log(`Outreach draft started for ${l.name}`, l.projectId);
  toast('Draft ready in the Approval Center. Read it and make it personal before sending.', 'ok');
}

async function agentDraft(leadId, btn) {
  const l = S.leads.find((x) => x.id === leadId);
  if (!l) return;
  if (!sample) return templateDraft(l);
  btn.disabled = true; btn.textContent = 'Lead Agent is working…';
  try {
    const lim = await sample.limits().catch(() => ({}));
    const prompt = `You are the Lead Agent for 23 Ventures Media, a one-person web design studio run by Spike Kirumira (portfolio: https://kirumira.com).
Write a short first-contact email offering a website build or refresh to this business.
Business: ${l.name}
Type: ${l.type || 'local business'}
Known website: ${l.website || 'unknown'}
Known email: ${l.email || 'unknown'}
Notes: ${l.notes || 'none'}
${lim.webSearch ? 'Search the web for this business (assume Eugene or Springfield, Oregon unless the notes say otherwise). Find its current website or social page and a PUBLIC business email if one is listed. Never guess or construct an email address.' : 'You cannot browse. Do not invent facts or an email address.'}
Rules: under 120 words; plain text; warm and specific; mention one true, concrete observation about their current web presence if you found one; offer a free quick homepage mockup; include https://kirumira.com once; no made-up stats, no pressure, no greeting placeholders, no sign-off or signature (it is added later).
Return only JSON: {"email": "public email or empty string", "website": "https URL or empty string", "observation": "one sentence", "subject": "short subject", "body": "email body starting with a greeting", "sources": ["https URLs you used"]}`;
    const out = await sample.json(prompt, { webSearch: !!lim.webSearch, modelTier: 'default' });
    const found = typeof out?.email === 'string' && EMAIL_RE.test(out.email.trim()) ? out.email.trim() : '';
    const sources = Array.isArray(out?.sources) ? out.sources.filter(safeUrl).slice(0, 5) : [];
    const leadPatch = { research: String(out?.observation || '').slice(0, 600), sources };
    if (!l.email && found) leadPatch.email = found;
    if (!l.website && safeUrl(out?.website)) leadPatch.website = out.website;
    await put('leads', l.id, leadPatch);
    await add('drafts', { leadId: l.id, leadName: l.name, projectId: l.projectId || '', to: l.email || found, subject: String(out?.subject || `A quick idea for ${l.name}`).slice(0, 140), body: String(out?.body || '').slice(0, 4000), status: 'pending', agent: 'Lead Agent', sources });
    log(`Lead Agent drafted outreach for ${l.name}`, l.projectId, 'Lead Agent');
    toast('Draft ready in the Approval Center', 'ok');
  } catch (e) {
    toast(e?.code === 'not_granted' ? 'AI access was not allowed for this page.' : e?.code === 'rate_limited' ? 'AI is busy. Try again in a minute.' : 'The Lead Agent could not finish. Try again.', 'err');
  } finally { btn.disabled = false; btn.textContent = 'Lead Agent: research + draft'; }
}

function gmailError(e) {
  return ({ needs_reauth: 'Google needs you to sign in again as 23venturesmedia. Tap the button again.', not_allowed: 'Google blocked Gmail for this site. Check that the Gmail API is turned on in Google Cloud.', server_not_connected: 'Gmail (23venturesmedia) isn’t connected. Connect it in Claude’s connector settings.', selection_required: 'Pick which Gmail account to use when Claude asks.', not_in_manifest: 'Gmail was turned off for this page. Allow it to send.', approval_required: 'Sending needs your OK. Tap Approve & send again and allow Gmail.', blocked_by_policy: 'Sending isn’t available for this account.', server_unavailable: 'Gmail didn’t answer. Check your Sent folder before trying again.', upstream_error: 'Gmail had a problem. Check your Sent folder before trying again.', tool_error: 'Gmail refused the message: ' + (e?.message || '') }[e?.code] || 'Could not reach Gmail. Check your Sent folder before trying again.');
}

async function sendDraft(id, btn) {
  const d = S.drafts.find((x) => x.id === id);
  if (!d || d.status !== 'pending') return;
  const to = (document.getElementById(`d-${id}-to`)?.value || d.to || '').trim();
  const subject = (document.getElementById(`d-${id}-subject`)?.value || d.subject || '').trim();
  const body = (document.getElementById(`d-${id}-body`)?.value || d.body || '').trim();
  if (!EMAIL_RE.test(to)) return toast('Add a valid email address before sending.', 'err');
  if (!subject || !body) return toast('The draft needs a subject and a message.', 'err');
  if (!mcp) return toast('Gmail isn’t ready yet. Reload the page.', 'err');
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const r = await mcp.callTool(GMAIL, 'send_message', { to: [to], subject, body: body + footer() });
    const p = r?.payload || {};
    await put('drafts', id, { status: 'sent', to, subject, body, sentAt: Date.now(), threadId: p.threadId || '', messageId: p.id || '', error: '' });
    if (d.leadId) await put('leads', d.leadId, { stage: 'contacted', contactedAt: Date.now(), threadId: p.threadId || '', email: to });
    log(`Outreach sent to ${d.leadName} (${to})`, d.projectId);
    toast(`Sent to ${to}`, 'ok');
  } catch (e) {
    const msg = gmailError(e);
    await put('drafts', id, { error: msg });
    toast(msg, 'err');
    btn.disabled = false; btn.textContent = 'Approve & send';
  }
}

async function checkReplies(btn) {
  if (!mcp) return toast('Gmail isn’t available in this view.', 'err');
  const list = S.leads.filter((l) => l.stage === 'contacted' && EMAIL_RE.test(l.email || ''));
  btn.disabled = true; btn.textContent = 'Checking…';
  let found = 0;
  try {
    for (const l of list) {
      const after = new Date(l.contactedAt || Date.now() - 30 * 864e5);
      const q = `from:${l.email} after:${after.getFullYear()}/${after.getMonth() + 1}/${after.getDate()}`;
      const r = await mcp.callTool(GMAIL, 'search_threads', { query: q, pageSize: 3, view: 'THREAD_VIEW_IDS_ONLY' });
      if ((r?.payload?.threads || []).length) { found++; await put('leads', l.id, { stage: 'replied', repliedAt: Date.now() }); log(`${l.name} replied`, l.projectId, 'Lead Agent'); }
    }
    toast(found ? `${found} new ${found === 1 ? 'reply' : 'replies'}!` : 'No new replies yet.', found ? 'ok' : '');
  } catch (e) { toast(gmailError(e), 'err'); }
  finally { btn.disabled = false; btn.textContent = 'Check for replies'; }
}

async function checkGmail() {
  const el = document.getElementById('gmailStatus');
  if (!el || !mcp) return;
  try {
    const { servers } = await mcp.listTools();
    const s = servers.find((x) => x.server === GMAIL);
    el.innerHTML = !s ? status('red', 'NOT CONNECTED') : s.authStatus === 'needs_reauth' ? status('red', 'RECONNECT') : status('green', s.authStatus === 'connected' ? 'CONNECTED' : 'READY');
  } catch { el.innerHTML = status('amber', 'UNKNOWN'); }
}

/* ---------- backup ---------- */
const ALL = [...COLLECTIONS, 'activity'];
function exportBackup() {
  const data = { app: 'foundry23', at: new Date().toISOString(), settings: S.settings };
  ALL.forEach((c) => (data[c] = S[c]));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = `foundry23-backup-${data.at.slice(0, 10)}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast('That file isn’t a Foundry backup.', 'err'); }
  if (!data || data.app !== 'foundry23') return toast('That file isn’t a Foundry backup.', 'err');
  const items = ALL.flatMap((c) => (Array.isArray(data[c]) ? data[c] : []).filter((r) => r && typeof r.id === 'string' && /^[\w-]{1,80}$/.test(r.id)).map((r) => [c, r]));
  try {
    for (let i = 0; i < items.length; i += 400) {
      const batch = db.batch();
      items.slice(i, i + 400).forEach(([c, { id, ...rest }]) => batch.set(db.collection(c).doc(id), rest));
      await batch.commit();
    }
    if (data.settings && typeof data.settings === 'object') await db.doc('settings/main').set(data.settings);
    toast(`Imported ${items.length} items`, 'ok');
  } catch (e) { toast(dbMsg(e), 'err'); }
}
document.addEventListener('change', (e) => { if (e.target.id === 'backupFile' && e.target.files[0]) { importBackup(e.target.files[0]); e.target.value = ''; } });

/* ---------- theme + sidebar ---------- */
const root = document.documentElement;
function syncTheme() { document.querySelectorAll('.theme').forEach((b) => (b.textContent = root.dataset.theme === 'dark' ? '☀ Light' : '☾ Dark')); }
function setTheme(t) { root.dataset.theme = t; syncTheme(); try { localStorage.setItem('f23-theme', t); } catch {} }
try { setTheme(localStorage.getItem('f23-theme') || 'dark'); } catch { setTheme('dark'); }
const collapse = $('#collapse');
collapse.onclick = () => { $('#app').classList.toggle('collapsed'); collapse.textContent = $('#app').classList.contains('collapsed') ? '›' : '‹'; try { localStorage.setItem('f23-collapse', $('#app').classList.contains('collapsed') ? '1' : '0'); } catch {} };
try { if (localStorage.getItem('f23-collapse') === '1') { $('#app').classList.add('collapsed'); collapse.textContent = '›'; } } catch {}
$('#overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay') closeModal(); });

/* ---------- boot: subscribe once per collection ---------- */
render();
(async () => {
  const slow = setTimeout(() => {}, 0);
  const ctx = await F23.ready();
  clearTimeout(slow); dbState = 'loading'; render();
  db = ctx.db; mcp = ctx.mcp;
  if (!db) { dbState = 'off'; render(); }
  else {
    const slow2 = setTimeout(() => { if (dbState === 'loading') { dbState = 'slow'; render(); } }, 10000);
    const done = (name) => { loaded.add(name); if (loaded.size >= COLLECTIONS.length + 2) { clearTimeout(slow2); dbState = 'ok'; } render(); };
    const fail = () => { clearTimeout(slow2); dbState = 'off'; render(); };
    COLLECTIONS.forEach((c) => db.collection(c).onSnapshot((snap) => {
      S[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || (a.createdAt || 0) - (b.createdAt || 0));
      if (!snap.metadata.fromCache) done(c); else render();
    }, fail));
    db.collection('activity').orderBy('ts', 'desc').limit(80).onSnapshot((snap) => { S.activity = snap.docs.map((d) => ({ id: d.id, ...d.data() })); if (!snap.metadata.fromCache) done('activity'); else render(); }, fail);
    db.doc('settings/main').onSnapshot((snap) => { S.settings = snap.exists ? { ...snap.data() } : {}; if (!snap.metadata.fromCache) done('settings'); else render(); }, fail);
  }
})();
