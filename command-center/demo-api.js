/* Command Center demo: answers the dashboard's /api calls in the browser with sample data,
   so it runs on a static site with no server. Changes are kept in this browser only. */
(() => {
  const KEY = 'cc_demo_state';
  const fresh = () => ({
    sprints: { sprint: 'Week 3 — Ship the portfolio', tasks: [
      { id: 1, title: 'Put World one on kirumira.com', status: 'done', project: 'KIRUMIRA' },
      { id: 2, title: 'Real photos for the template sites', status: 'done', project: 'KIRUMIRA' },
      { id: 3, title: 'Lead Agent drafts for 5 local leads', status: 'doing', project: 'Foundry 23' },
      { id: 4, title: 'SharpLine demo mode', status: 'done', project: 'SharpLine' },
      { id: 5, title: 'Nyota Sprawl night city polish', status: 'todo', project: 'My AI Village' } ] },
    agents: [
      { id: 1, name: 'Core', icon: '⚙️', role: 'System Architect', status: 'active' },
      { id: 2, name: 'Hype', icon: '📣', role: 'BLANDSHEEP socials', status: 'active' },
      { id: 3, name: 'Scout', icon: '🔎', role: 'Lead research', status: 'active' },
      { id: 4, name: 'Reel', icon: '🎬', role: 'Shorts + media mixer', status: 'idle' } ],
    links: [
      { title: 'Portfolio', url: 'https://spikeelvis23.github.io/' },
      { title: 'My AI Village', url: 'https://spikeelvis23.github.io/village/' },
      { title: 'SharpLine demo', url: 'https://spikeelvis23.github.io/sharpline/' } ],
    ideas: [
      { id: 1, idea: 'Quick-launch command bar (Ctrl+K)', category: 'Feature' },
      { id: 2, idea: 'Run Agent buttons on every project card', category: 'Agentic' },
      { id: 3, idea: 'Daily shorts from new portfolio builds', category: 'Content' } ],
    notes: {
      'Welcome.md': '# Welcome to the Brain\nThis is the center of the knowledge graph.\n\nTry [[Projects.md]] to see the big builds. #start',
      'Projects.md': '# Projects\nWhere I track my big builds.\n\n- [[KIRUMIRA]]: portfolio + Hustle Services\n- [[SharpLine]]: market analyzer\n- [[My AI Village]]: the agents\' town\n\nBack to [[Welcome.md]]. #builds' }
  });
  let S; try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { S = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const tree = { name: 'command-center', path: '/', type: 'folder', children: [
    { name: 'public', path: '/public', type: 'folder', children: ['index.html', 'app.js', 'style.css'].map((n) => ({ name: n, path: '/public/' + n, type: 'file', size: 4000 })) },
    { name: 'data', path: '/data', type: 'folder', children: ['sprints.json', 'agents.json', 'ideas.json', 'links.json'].map((n) => ({ name: n, path: '/data/' + n, type: 'file', size: 400 })) },
    { name: 'server.js', path: '/server.js', type: 'file', size: 9000 } ] };
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const real = window.fetch.bind(window);
  window.fetch = async (input, opts = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const p = url.pathname.replace(/^.*?\/api\//, '/api/');
    if (!p.startsWith('/api/')) return real(input, opts);
    const method = (opts.method || 'GET').toUpperCase();
    let body = {}; try { body = opts.body ? JSON.parse(opts.body) : {}; } catch {}
    const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
    await new Promise((r) => setTimeout(r, 120));
    if (parts[1] === 'data' && parts[2]) {
      if (method === 'POST') { S[parts[2]] = body; save(); return json({ ok: true }); }
      return json(S[parts[2]] ?? []);
    }
    if (parts[1] === 'search') { const q = (url.searchParams.get('q') || '').toLowerCase(); return json(Object.entries(S.notes).filter(([, t]) => t.toLowerCase().includes(q)).map(([name, t]) => ({ name, tags: t.match(/#\w+/g) || [], snippet: t.slice(0, 100) + '...' }))); }
    if (parts[1] === 'vault' && !parts[2]) return json(Object.keys(S.notes));
    if (parts[1] === 'vault') { const name = parts[2]; if (!(name in S.notes)) return json({ error: 'Note not found' }, 404); return json({ name, text: S.notes[name], backlinks: Object.keys(S.notes).filter((n) => n !== name && (S.notes[n].includes(`[[${name}]]`) || S.notes[n].includes(`[[${name.replace('.md', '')}]]`))) }); }
    if (parts[1] === 'save-note') { if (!body.title || !body.text) return json({ error: 'Title and text are required' }, 400); S.notes[body.title + '.md'] = body.text; save(); return json({ ok: true, name: body.title + '.md' }); }
    if (parts[1] === 'file-tree') return json(tree);
    if (parts[1] === 'docs' && !parts[2]) return json(['README.md']);
    if (parts[1] === 'docs') return json({ text: '# Command Center\nDemo build of my 23VM Command Center: sprints, agents, ideas and a linked-notes brain in one dashboard.' });
    if (parts[1] === 'ask') return json({ answer: 'Demo mode: in the live Command Center this box asks Claude. Here it just shows where the answer appears.' });
    if (parts[1] === 'save-artifact') return json({ ok: true });
    return json({ error: 'Not in the demo' }, 404);
  };
  const note = () => { const b = document.createElement('div'); b.setAttribute('role', 'note'); b.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:9999;background:#ff6a3d;color:#fff;font:600 12px/1.4 system-ui,sans-serif;padding:6px 12px;border-radius:99px;box-shadow:0 6px 20px #0004'; b.textContent = 'Demo · sample data'; document.body.append(b); };
  if (document.body) note(); else document.addEventListener('DOMContentLoaded', note);
})();
