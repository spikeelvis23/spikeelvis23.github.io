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

const S = { projects: [], leads: [], drafts: [], tasks: [], files: [], revenue: [], activity: [], chat: [], settings: {} };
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
    ${section('From the team', 'Latest from your agents in the Team Room.', teamFeed(), '<button class="ghost" data-go="chat">Team Room</button>')}
    ${section('Active company', 'Projects, sales and workers in motion.', `<div class="grid3">
      <div class="card panel"><div class="eyebrow">Primary project</div><h3 style="font-size:20px;margin-top:8px">${esc(p?.name || 'No projects yet')}</h3><p class="muted">${esc(p?.tagline || '')}</p>${p ? `<button class="btn" data-go="project" data-id="${esc(p.id)}">Open project</button>` : ''}</div>
      <div class="card panel"><div class="eyebrow">Sales</div><h3 style="font-size:20px;margin-top:8px">Find the Buyers</h3><p class="muted">${leads.filter((l) => l.stage === 'qualified').length} qualified · ${leads.filter((l) => l.stage === 'contacted').length} contacted · ${leads.filter((l) => l.stage === 'won').length} won.</p><button class="btn" data-go="buyers">Open pipeline</button></div>
      <div class="card panel"><div class="eyebrow">Workforce</div><h3 style="font-size:20px;margin-top:8px">${OWNERS.length} workers</h3><p class="muted">${esc(AGENT_NAMES.map((n) => agent(n).nick).join(', '))} and you. Ask them anything in the Team Room.</p><div class="actions" style="margin-top:0"><button class="btn" data-go="chat">Team Room</button><button class="ghost" data-go="workforce">Control room</button></div></div></div>`)}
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
      const ag = AGENT_BASE[o] ? agent(o) : null;
      return `<div class="card worker"><div class="row">${ag ? avatar(o) : '<span class="av" style="--c:#5b6678">V</span>'}<div><b>${esc(ag ? ag.nick : o)}</b><small class="muted" style="display:block">${esc(ag ? o : 'Owner · you')}</small></div></div><p class="muted">${esc(roles[o])}</p>${ag ? `<p class="muted" style="font-size:12px;font-style:italic">“${esc(ag.vibe)}”</p>` : ''}<div class="actions" style="margin-top:10px;align-items:center">${status(open || drafts ? 'amber' : 'green', open || drafts ? `${open} TASKS${drafts ? ` · ${drafts} DRAFTS` : ''}` : 'AVAILABLE')}${ag ? `<button class="ghost sm" data-act="chat-ch" data-id="${esc(slugOf(o))}">Message</button><button class="ghost sm" data-act="chat-edit" data-id="${esc(o)}">Edit profile</button>` : ''}</div></div>`;
    }).join('')}</div>`;
  },

  chat() {
    const ch = channel(chatCh);
    const a = ch.agent ? agent(ch.agent) : null;
    const asks = a ? a.asks : ['Morning team, what are we working on?', 'Who should I contact first this week?', 'Pitch me one idea each to win a client'];
    return `${header('People + agents', 'Team Room', `<button class="ghost" data-act="standup"${sample ? '' : ' disabled'}>Run standup</button>`)}
    <div class="chat"><div class="chlist" id="chList"></div>
      <div class="card conv"><div class="convhead" id="convHead"></div>
        <div class="log" id="chatLog" data-ch="${esc(ch.id)}" aria-live="polite"></div>
        <div class="chips">${asks.map((q) => `<button data-act="chat-ask" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <form class="composer" id="composer"><textarea id="chatIn" rows="1" aria-label="Message" placeholder="${esc(a ? `Message ${a.nick}…` : 'Message the team… use @' + agent('Lead Agent').nick + ' or @' + agent('Web Agent').nick + ' to pull someone in')}">${esc(chatDrafts[ch.id] || '')}</textarea><button class="btn" type="submit">Send</button></form>
      </div></div>`;
  },

  connectors() {
    return `${header('Integration layer', 'Connectors')}
    <div class="card notice" style="margin-bottom:16px">You sign in with Google as 23venturesmedia. No passwords are stored in this page, and Google’s database rules only let that one account read or change anything.</div>
    <div class="grid3">
      <div class="card connector"><div><strong>Private database</strong><small>Projects, leads, drafts, tasks</small></div>${status(dbState === 'ok' ? 'green' : dbState === 'loading' ? 'amber' : 'red', dbState === 'ok' ? 'CONNECTED' : dbState === 'loading' ? 'LOADING' : 'OFFLINE')}</div>
      <div class="card connector"><div><strong>Gmail · 23venturesmedia</strong><small>Sends approved outreach, checks replies</small></div><span id="gmailStatus">${status(mcp ? 'amber' : 'red', mcp ? 'CHECKING' : 'UNAVAILABLE')}</span></div>
      <div class="card connector"><div><strong>Claude (agents)</strong><small>Your API key, kept on this device</small></div>${status(sample ? 'green' : 'amber', sample ? 'READY' : 'ADD KEY')}</div>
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
      <div class="card panel"><h3>AI agents (Claude)</h3><p class="muted">Paste your Anthropic API key so Leo, Remy, Coco and Wes can reply and write drafts here. It stays only in this browser on this device, never in GitHub or your database. Anthropic bills API use separately from your Claude plan.</p>
        <div class="field"><label for="aiKey">API key</label><input id="aiKey" type="password" autocomplete="off" spellcheck="false" placeholder="${sample ? 'Key saved on this device' : 'sk-ant-…'}"></div>
        <div class="actions" style="justify-content:flex-start;margin-top:0"><button class="btn" data-act="ai-save">Save key</button><button class="ghost" data-act="ai-test"${sample ? '' : ' disabled'}>Test</button><button class="ghost" data-act="ai-clear"${sample ? '' : ' disabled'}>Remove</button></div>
        <p class="muted" style="font-size:12px;margin-bottom:0">${sample ? 'Status: connected on this device.' : 'Status: no key yet. Get one at console.anthropic.com → API keys.'}</p></div>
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
function render(full = false) {
  if (!full && route.page === 'chat' && $('#chatLog')) { paintChat(); badges(); return; }
  const a = document.activeElement;
  if (pointerDown || (a && $('#view').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { pendingRender = true; badges(); return; }
  pendingRender = false;
  const page = pages[route.page] ? route.page : 'dashboard';
  $('#view').innerHTML = `<div class="page">${dbState === 'off' ? '<div class="banner err">Can’t reach your Firebase database, so nothing can be saved. Check your connection and reload.</div>' : dbState === 'slow' ? '<div class="banner">Still connecting to your data…</div>' : ''}${pages[page]()}</div>`;
  const navPage = { project: 'projects', lead: 'buyers' }[page] || page;
  document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('active', b.dataset.go === navPage));
  badges();
  syncTheme();
  if (page === 'connectors') checkGmail();
  if (page === 'chat') { paintChat(true); }
}
function badges() {
  const counts = { projects: S.projects.length, clients: S.leads.filter((l) => l.stage === 'won').length, sales: S.leads.filter((l) => l.stage === 'qualified').length, tasks: S.tasks.filter((t) => t.status !== 'done').length, approvals: S.drafts.filter((d) => d.status === 'pending').length, chat: CHANNELS().reduce((n, c) => n + unread(c.id), 0) };
  document.querySelectorAll('[data-badge]').forEach((b) => { const n = counts[b.dataset.badge]; b.textContent = n || ''; b.hidden = !n; });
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
  render(true);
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
  if (act === 'ai-save') {
    const k = ($('#aiKey')?.value || '').trim();
    if (!/^sk-ant-[\w-]{20,}$/.test(k)) return toast('That doesn’t look like an Anthropic key. It starts with sk-ant-', 'err');
    F23AI.save(k); sample = F23AI.make(); render(true); toast('Key saved on this device. Testing it…', 'ok');
    return aiTest();
  }
  if (act === 'ai-test') return aiTest();
  if (act === 'ai-clear') { F23AI.clear(); sample = null; render(true); return toast('Key removed from this device.', 'ok'); }
  if (act === 'export-backup') return exportBackup();
  if (act === 'import-backup') return $('#backupFile').click();
  if (act === 'agent-draft') return agentDraft(id, el);
  if (act === 'check-replies') return checkReplies(el);
  if (act === 'chat-ch') { chatCh = id; return route.page === 'chat' ? (render(true), $('#chatIn')?.focus()) : go('chat'); }
  if (act === 'chat-ask') return sendChat(el.dataset.q);
  if (act === 'chat-do') return chatAction(id, Number(el.dataset.i), el);
  if (act === 'standup') return runStandup(el);
  if (act === 'chat-edit') {
    const ag = agent(id);
    return openForm({ title: `Edit ${ag.nick}'s profile`, fields: [{ name: 'nick', label: 'Name', value: ag.nick, required: true }, { name: 'vibe', label: 'Personality (how they talk)', type: 'textarea', value: ag.vibe }],
      onSubmit: async (v) => { const nick = v.nick.trim().slice(0, 24); if (!nick) return 'Give them a name.'; if (!db) return 'Storage is not available right now.';
        const next = { ...S.settings, agents: { ...(S.settings.agents || {}), [id]: { nick, vibe: v.vibe.trim().slice(0, 400) } } };
        try { await db.doc('settings/main').set(next); log(`${id} is now called ${nick}`); } catch (e) { return dbMsg(e); } } });
  }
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
  const pagesList = [['chat', 'Team Room'], ['canvas', 'Canvas Studio'], ['tasks', 'Tasks'], ['approvals', 'Approval Center'], ['buyers', 'Find the Buyers'], ['projects', 'All projects'], ['connectors', 'Connectors'], ['revenue', 'Revenue'], ['settings', 'Settings']];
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
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Lead Agent is working…';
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
    return true;
  } catch (e) {
    toast(['bad_key', 'no_credit', 'not_granted', 'rate_limited'].includes(e?.code) ? aiError(e) : 'The Lead Agent could not finish. Try again.', 'err');
  } finally { btn.disabled = false; btn.textContent = label; }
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

/* ---------- Team Room: chat with the agents like coworkers ---------- */
const AGENT_BASE = {
  'Lead Agent': { nick: 'Leo', color: '#2d7ff0', vibe: 'Upbeat closer. Short, punchy lines. Gets excited about a good lead and always ends with the next move.', asks: ['Which lead should I chase first?', 'Walk me through the drafts waiting on me', 'What happened on your last run?'] },
  'Research Agent': { nick: 'Remy', color: '#0f9e90', vibe: 'Curious and careful. Always says what is known versus a guess, and where it came from.', asks: ['Find 3 Eugene businesses with weak websites', 'Dig into my most promising lead', 'What do local diners usually need online?'] },
  'Content Agent': { nick: 'Coco', color: '#c9841a', vibe: 'Playful creative. Full of hooks, captions and post ideas. A little punny, never for long.', asks: ['Give me 3 post ideas for this week', 'How should I show off my portfolio?', 'Write a caption about a site I built'] },
  'Web Agent': { nick: 'Wes', color: '#1f9d63', vibe: 'Calm builder. Thinks in pages, speed and fixes. Plain and practical, gives clear steps.', asks: ['What should a diner homepage have?', 'Plan the mockup for my next lead', 'Quick wins for kirumira.com?'] },
};
const AGENT_NAMES = Object.keys(AGENT_BASE);
const ROLES = { 'Lead Agent': 'research, finding contacts and writing outreach drafts', 'Research Agent': 'market research and finding new local businesses that need a website (Find the Signal)', 'Content Agent': 'social posts, campaigns and content packs that keep the studio visible (Stay Visible)', 'Web Agent': 'site audits, homepage mockups, builds and maintenance' };
const agent = (name) => ({ name, ...AGENT_BASE[name], ...(S.settings.agents?.[name] || {}) });
const slugOf = (name) => name.split(' ')[0].toLowerCase();
const CHANNELS = () => [{ id: 'team', title: '#team', sub: 'Everyone' }, ...AGENT_NAMES.map((n) => ({ id: slugOf(n), agent: n }))];
const channel = (id) => CHANNELS().find((c) => c.id === id) || CHANNELS()[0];
const nickOf = (who) => (AGENT_BASE[who] ? agent(who).nick : 'Spike');
const avatar = (who, cls = '', dot = false) => `<span class="av ${cls}" style="--c:${AGENT_BASE[who]?.color || '#5b6678'}">${esc((AGENT_BASE[who] ? agent(who).nick : 'V').slice(0, 1).toUpperCase())}${dot ? `<i class="on${typing?.who === who ? ' busy' : ''}"></i>` : ''}</span>`;
let chatCh = 'team', typing = null, chatBusy = false;
const chatDrafts = {};
let seen = {}; try { seen = JSON.parse(localStorage.getItem('f23-seen') || '{}') || {}; } catch {}
const chMsgs = (id) => S.chat.filter((m) => m.channel === id);
const unread = (id) => (route.page === 'chat' && chatCh === id ? 0 : chMsgs(id).filter((m) => m.who !== 'Voodoo' && (m.ts || 0) > (seen[id] || 0)).length);
const ACT_LINE = /^\s*(TASK|DRAFT|LEAD)\s*:\s*(.+)$/gim;
const clean = (t) => String(t || '').replace(ACT_LINE, '').replace(/^\s*\w+\s*:\s*/, (m) => (AGENT_NAMES.some((n) => m.toLowerCase().includes(agent(n).nick.toLowerCase())) ? '' : m)).trim();

function bubble(m) {
  const me = m.who === 'Voodoo', a = me ? null : agent(m.who);
  const acts = (m.actions || []).map((x, i) => `<button class="ghost sm${x.done ? ' done' : ''}" data-act="chat-do" data-id="${esc(m.id)}" data-i="${i}"${x.done ? ' disabled' : ''}>${x.done ? '✓ Done · ' : ''}${esc(x.label)}</button>`).join('');
  return `<div class="msg${me ? ' me' : ''}">${avatar(m.who)}<div class="bub"><div class="who"><b>${esc(me ? 'You' : a.nick)}</b><span class="muted">${me ? '' : esc(m.who) + ' · '}${esc(when(m.ts))}</span></div><div class="txt">${esc(m.text)}</div>${sourceLinks(m.sources)}${acts ? `<div class="acts">${acts}</div>` : ''}</div></div>`;
}
function paintChat(force = false) {
  const log = $('#chatLog'); if (!log) return;
  const ch = channel(chatCh);
  if (log.dataset.ch !== ch.id) return render(true);
  const near = force || log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  let items = chMsgs(ch.id).map((m) => ({ ts: m.ts || 0, html: bubble(m) }));
  if (ch.id === 'team') items = items.concat(S.activity.filter((x) => AGENT_BASE[x.who]).slice(0, 25).map((x) => ({ ts: x.ts || 0, html: `<div class="evt">${avatar(x.who, 'sm')}<span>${esc(agent(x.who).nick)} · ${esc(x.text)} · ${esc(when(x.ts))}</span></div>` })));
  items.sort((a, b) => a.ts - b.ts);
  const a = ch.agent ? agent(ch.agent) : null;
  const intro = a ? `<div class="evt">${avatar(ch.agent, 'sm')}<span>This is your DM with ${esc(a.nick)}, your ${esc(ch.agent)}. Ask for ideas, plans or a second opinion.</span></div>` : `<div class="evt"><span class="av sm" style="--c:#5b6678">#</span><span>#team is the whole crew. Mention @${esc(agent('Lead Agent').nick)}, @${esc(agent('Research Agent').nick)}, @${esc(agent('Content Agent').nick)} or @${esc(agent('Web Agent').nick)}, or just talk and the right person jumps in.</span></div>`;
  const t = typing && typing.ch === ch.id ? `<div class="msg typing">${avatar(typing.who)}<div class="bub"><div class="who"><b>${esc(nickOf(typing.who))}</b></div><div class="txt" id="typingTxt">${esc(typing.text)}</div></div></div>` : '';
  log.innerHTML = intro + items.map((i) => i.html).join('') + t;
  if (near) log.scrollTop = log.scrollHeight;
  $('#convHead').innerHTML = a
    ? `${avatar(ch.agent, 'lg', true)}<div class="grow"><b style="font-size:16px">${esc(a.nick)}</b> <span class="muted">· ${esc(ch.agent)}</span><p>${esc(a.vibe)}${sample ? '' : ' · add your AI key in Settings to get replies'}</p></div><button class="ghost sm" data-act="chat-edit" data-id="${esc(ch.agent)}">Edit</button>`
    : `<span class="av lg" style="--c:#2a3442">#</span><div class="grow"><b style="font-size:16px">#team</b><p>${esc(AGENT_NAMES.map((n) => agent(n).nick).join(', '))} and you${sample ? '' : ' · add your AI key in Settings so agents can reply'}</p></div>`;
  $('#chList').innerHTML = CHANNELS().map((c) => {
    const last = chMsgs(c.id).slice(-1)[0], u = unread(c.id), ag = c.agent ? agent(c.agent) : null;
    const sub = typing?.ch === c.id ? `${nickOf(typing.who)} is typing…` : last ? `${last.who === 'Voodoo' ? 'You' : nickOf(last.who)}: ${last.text}` : ag ? c.agent : 'Everyone';
    return `<button class="ch${c.id === ch.id ? ' active' : ''}" data-act="chat-ch" data-id="${esc(c.id)}">${ag ? avatar(c.agent, '', true) : '<span class="av" style="--c:#2a3442">#</span>'}<span class="grow"><b>${esc(ag ? ag.nick : '#team')}</b><small>${esc(sub)}</small></span>${u ? `<span class="badge">${u}</span>` : ''}</button>`;
  }).join('');
  const lastTs = Math.max(0, ...chMsgs(ch.id).map((m) => m.ts || 0));
  if (lastTs > (seen[ch.id] || 0)) { seen[ch.id] = lastTs; try { localStorage.setItem('f23-seen', JSON.stringify(seen)); } catch {} }
}
function teamFeed() {
  const list = S.chat.filter((m) => m.who !== 'Voodoo').slice(-3).reverse();
  if (!list.length) return `<div class="card panel"><p class="muted" style="margin-top:0">${esc(AGENT_NAMES.map((n) => agent(n).nick).join(', '))} are on the team now. Say hi in #team or run a standup to hear what everyone is up to.</p><div class="actions"><button class="btn" data-go="chat">Open Team Room</button></div></div>`;
  return `<div class="card queue teamfeed">${list.map((m) => `<div class="item">${avatar(m.who)}<div class="grow"><b>${esc(nickOf(m.who))}</b> <span class="muted" style="font-size:12px">${esc(m.channel === 'team' ? '#team' : 'DM')} · ${esc(when(m.ts))}</span><div class="txt">${esc(String(m.text).slice(0, 180))}${String(m.text).length > 180 ? '…' : ''}</div></div><button class="ghost" data-act="chat-ch" data-id="${esc(m.channel)}">Reply</button></div>`).join('')}</div>`;
}

function companySnapshot(forSearch) {
  const today = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const leads = S.leads.map((l) => `- ${l.name} (${l.type || 'business'}), stage ${l.stage}, deal ${l.value || '?'}, email ${l.email ? 'on file' : 'none yet'}, website ${l.website || 'none found'}${l.research ? `. Research: ${l.research}` : ''}${S.drafts.some((d) => d.leadId === l.id && d.status === 'pending') ? '. Outreach draft waiting for Spike' : ''}`).join('\n') || '- none';
  const tasks = S.tasks.filter((t) => t.status !== 'done').map((t) => `- ${t.title} (${t.owner}, ${t.priority}, ${t.status})`).join('\n') || '- none';
  const acts = S.activity.slice(0, 10).map((a) => `- ${when(a.ts)}: ${a.text} (${a.who || 'Voodoo'})`).join('\n') || '- none';
  const projects = S.projects.map((p) => `- ${p.name}: ${p.tagline || ''} (${p.status || 'idea'})`).join('\n') || '- none';
  const money = forSearch ? '' : `\nTracked revenue so far: ${S.revenue.length ? '$' + S.revenue.reduce((a, r) => a + (Number(r.amount) || 0), 0) : 'none recorded yet'}.`;
  return `Today is ${today}.\nProjects:\n${projects}\nLeads:\n${leads}\nOpen tasks:\n${tasks}\nRecent activity:\n${acts}${money}`;
}
function transcript(chId, n = 14) {
  return chMsgs(chId).slice(-n).map((m) => `${m.who === 'Voodoo' ? 'Spike' : `${nickOf(m.who)} (${m.who})`}: ${m.text}`).join('\n') || '(no messages yet)';
}
function agentPrompt(name, chId, search) {
  const a = agent(name), others = AGENT_NAMES.filter((n) => n !== name).map((n) => `${agent(n).nick} (${n}: ${ROLES[n]})`).join('; ');
  return `You are ${a.nick}, the ${name} on the Foundry 23 team. Foundry 23 is the company OS of 23 Ventures Media, a one-person web design studio in Eugene/Springfield, Oregon, run by Spike (his handle in the app is Voodoo). Portfolio: https://kirumira.com. You and your teammates are AI coworkers who prepare work; Spike approves everything.
Your job: ${ROLES[name]}.
Your personality: ${a.vibe}
Teammates: ${others}.
Where you are: ${chId === 'team' ? 'the #team group chat, with Spike and the other agents' : 'a direct message with Spike'}.

How to write: like a real coworker on Slack, in your own voice. Usually 1 to 4 short sentences; go longer only when Spike asks for a list, plan, caption or draft. Plain text, no markdown headings or bold, at most one emoji. Talk to Spike directly, react to what teammates just said when it fits, have an opinion and make a clear suggestion. Spike is learning, so keep things plain and friendly.
Honesty: use only facts from the snapshot, the chat${search ? ' or your web search (say where you found it)' : ''}. If you don't know, say so and offer to find out. Never invent clients, numbers, emails, reviews or results. You cannot send emails, edit records or look into accounts, so never say you did something you did not. Only the Lead Agent's scheduled runs (twice a day: research qualified leads, write outreach drafts, check for replies) actually happen on their own.

When it really helps, end with up to 2 one-tap suggestions for Spike, each on its own line, exactly like:
TASK: <short task> | <owner: Voodoo, Lead Agent, Research Agent, Content Agent or Web Agent> | <High, Medium or Low>
DRAFT: <exact lead name from the snapshot>   (the Lead Agent researches it and writes an outreach draft)
LEAD: <real business name> | <business type> | <one line on why>   (only businesses you actually found)

Company snapshot:
${companySnapshot(search)}

Recent chat:
${transcript(chId)}

Write ${a.nick}'s next message only, with no name in front.`;
}
function parseActions(text) {
  const acts = [];
  for (const [, k, v] of String(text || '').matchAll(ACT_LINE)) {
    const p = v.split('|').map((x) => x.trim()), kind = k.toUpperCase();
    if (kind === 'TASK' && p[0]) acts.push({ type: 'task', title: p[0].slice(0, 140), owner: OWNERS.find((o) => o.toLowerCase() === (p[1] || '').toLowerCase()) || 'Voodoo', priority: ['High', 'Medium', 'Low'].find((x) => x.toLowerCase() === (p[2] || '').toLowerCase()) || 'Medium', label: 'Add task: ' + p[0].slice(0, 60) });
    if (kind === 'DRAFT') { const l = S.leads.find((x) => x.name.toLowerCase() === (p[0] || '').toLowerCase()); if (l) acts.push({ type: 'draft', leadId: l.id, label: 'Research + draft: ' + l.name }); }
    if (kind === 'LEAD' && p[0]) acts.push({ type: 'lead', name: p[0].slice(0, 80), btype: (p[1] || '').slice(0, 60), notes: (p[2] || '').slice(0, 300), label: 'Add lead: ' + p[0].slice(0, 50) });
  }
  return acts.slice(0, 3);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function showTyping(who, ch, text = '') { typing = { who, ch, text }; paintChat(); }
function stopTyping() { typing = null; paintChat(); }

async function agentReply(name, chId) {
  const lim = await sample.limits().catch(() => ({}));
  const search = name === 'Research Agent' && !!lim.webSearch;
  showTyping(name, chId);
  try {
    const out = await sample(agentPrompt(name, chId, search), { modelTier: 'default', cache: false, webSearch: search, onText: ({ text }) => {
      if (!typing) return; typing.text = text === 'Thinking...' ? '' : clean(text);
      const t = $('#typingTxt'), log = $('#chatLog'); if (t) { t.textContent = typing.text; if (log && log.scrollHeight - log.scrollTop - log.clientHeight < 140) log.scrollTop = log.scrollHeight; }
    } });
    const actions = parseActions(out.text), text = clean(out.text).slice(0, 4000);
    const sources = (out.sources || []).map((s) => s.url).filter(safeUrl).slice(0, 4);
    typing = null;
    if (text) await add('chat', { channel: chId, who: name, text, ts: Date.now(), actions, sources });
    else paintChat();
    return true;
  } catch (e) {
    stopTyping();
    toast(['bad_key', 'no_credit', 'not_granted'].includes(e?.code) ? aiError(e) : e?.code === 'rate_limited' ? `${nickOf(name)} is swamped. Try again in a minute.` : `${nickOf(name)} lost their train of thought. Try again.`, 'err');
    return false;
  }
}
async function pickResponders(text) {
  const t = text.toLowerCase();
  const named = AGENT_NAMES.filter((n) => t.includes('@' + agent(n).nick.toLowerCase()) || t.includes('@' + slugOf(n)));
  if (named.length) return named.slice(0, 3);
  if (/\b(everyone|team|all of you|y'all|guys)\b/.test(t) && text.length < 140) return AGENT_NAMES.slice(0, 2);
  try {
    const r = await sample.json(`Route a chat message from Spike to the 1 or 2 best teammates to answer.
Teammates: ${AGENT_NAMES.map((n) => `${n}: ${ROLES[n]}`).join('; ')}.
Recent chat:\n${transcript('team', 6)}
Return only JSON: {"who": ["Lead Agent"]}`, { modelTier: 'quick', cache: false });
    const who = (Array.isArray(r?.who) ? r.who : []).filter((n) => AGENT_BASE[n]);
    if (who.length) return who.slice(0, 2);
  } catch {}
  return ['Lead Agent'];
}
async function sendChat(raw) {
  const text = String(raw || '').trim().slice(0, 3000);
  if (!text) return;
  if (chatBusy) return toast(`${nickOf(typing?.who || 'Lead Agent')} is still typing. One sec.`);
  if (!db) return toast('Storage is not available right now.', 'err');
  const chId = chatCh;
  chatDrafts[chId] = ''; const box = $('#chatIn'); if (box && route.page === 'chat') { box.value = ''; box.style.height = ''; }
  const ok = await add('chat', { channel: chId, who: 'Voodoo', text, ts: Date.now() });
  if (!ok) return;
  if (!sample) return toast('Add your AI key in Settings so the agents can reply.', 'err');
  chatBusy = true;
  try {
    const ch = channel(chId);
    const who = ch.agent ? [ch.agent] : await pickResponders(text);
    for (const n of who) { if (!(await agentReply(n, chId))) break; await sleep(400); }
  } finally { chatBusy = false; paintChat(); }
}
async function runStandup(btn) {
  if (!sample || chatBusy) return;
  chatBusy = true; btn.disabled = true; chatCh = 'team';
  if (route.page !== 'chat') go('chat'); else render(true);
  showTyping('Lead Agent', 'team', '');
  try {
    const r = await sample.json(`Write a quick morning standup for the Foundry 23 team chat. Each of these AI coworkers gives 1 or 2 sentences in their own voice: what they see or did, what they'll do next, and an ask for Spike if they have one.
${AGENT_NAMES.map((n) => `${agent(n).nick} (${n}, ${ROLES[n]}). Personality: ${agent(n).vibe}`).join('\n')}
Rules: plain text, friendly, specific. Use only facts in the snapshot; never invent clients, numbers or results. Only the Lead Agent works on its own (scheduled runs); the others talk about what they're ready to do. Address Spike by name at most once overall.
Company snapshot:
${companySnapshot(false)}
Return only JSON: {"updates": [{"who": "Lead Agent", "text": "..."}, {"who": "Research Agent", "text": "..."}, {"who": "Content Agent", "text": "..."}, {"who": "Web Agent", "text": "..."}]}`, { modelTier: 'default', cache: false });
    const ups = (Array.isArray(r?.updates) ? r.updates : []).filter((u) => AGENT_BASE[u?.who] && u.text).slice(0, 4);
    if (!ups.length) throw new Error('empty');
    for (const u of ups) {
      showTyping(u.who, 'team'); await sleep(700);
      typing = null; await add('chat', { channel: 'team', who: u.who, text: clean(u.text).slice(0, 800), ts: Date.now(), actions: parseActions(u.text) });
      await sleep(250);
    }
  } catch (e) { stopTyping(); toast(e?.code === 'rate_limited' ? 'The team is busy. Try standup again in a minute.' : 'Standup fell apart. Try again.', 'err'); }
  finally { chatBusy = false; typing = null; btn.disabled = false; paintChat(); }
}
async function chatAction(msgId, i, btn) {
  const m = S.chat.find((x) => x.id === msgId), x = m?.actions?.[i];
  if (!x || x.done) return;
  const pid = primary()?.id || '';
  let ok = false;
  if (x.type === 'task') { ok = !!(await add('tasks', { title: x.title, projectId: pid, owner: x.owner, priority: x.priority, status: 'todo' })); if (ok) { log(`Task added: ${x.title}`, pid); toast('Task added', 'ok'); } }
  if (x.type === 'lead') { ok = !!(await add('leads', { name: x.name, type: x.btype, value: '', email: '', website: '', phone: '', projectId: pid, stage: 'qualified', notes: x.notes, research: '', sources: [] })); if (ok) { log(`Lead added: ${x.name}`, pid); toast('Lead added to the pipeline', 'ok'); } }
  if (x.type === 'draft') { if (S.drafts.some((d) => d.leadId === x.leadId && d.status === 'pending')) { toast('That lead already has a draft waiting in the Approval Center.'); ok = true; } else { await agentDraft(x.leadId, btn); ok = S.drafts.some((d) => d.leadId === x.leadId && d.status === 'pending'); } }
  if (ok) await put('chat', msgId, { actions: m.actions.map((a, j) => (j === i ? { ...a, done: true } : a)) });
}
document.addEventListener('submit', (e) => { if (e.target.id === 'composer') { e.preventDefault(); sendChat($('#chatIn')?.value); } });
document.addEventListener('keydown', (e) => { if (e.target.id === 'chatIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(e.target.value); } });
document.addEventListener('input', (e) => { if (e.target.id !== 'chatIn') return; chatDrafts[chatCh] = e.target.value; e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'; });

async function aiTest() {
  if (!sample) return;
  try { const r = await sample('Say hi to Spike in five words or fewer.', { modelTier: 'quick', maxTokens: 40 }); toast(`AI connected: “${String(r.text).trim().slice(0, 60)}”`, 'ok'); }
  catch (e) { toast(aiError(e), 'err'); }
}
const aiError = (e) => ({ bad_key: 'Anthropic refused that key. Check it in Settings.', no_credit: 'Your Anthropic account is out of credit. Add some at console.anthropic.com.', rate_limited: 'The AI is busy. Try again in a minute.', not_granted: 'Add your AI key in Settings first.' }[e?.code] || 'Couldn’t reach the AI. Try again.');
/* ---------- backup ---------- */
const ALL = [...COLLECTIONS, 'activity', 'chat'];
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
  db = ctx.db; mcp = ctx.mcp; sample = window.F23AI?.make() || null;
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
    db.collection('chat').orderBy('ts', 'desc').limit(300).onSnapshot((snap) => { S.chat = snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse(); render(); }, () => {});
    db.doc('settings/main').onSnapshot((snap) => { S.settings = snap.exists ? { ...snap.data() } : {}; if (!snap.metadata.fromCache) done('settings'); else render(); }, fail);
  }
})();
