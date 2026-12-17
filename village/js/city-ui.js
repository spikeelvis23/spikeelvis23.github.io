// city-ui.js — the buttons, View menu, building card and room viewer for the 3D city page.

(() => {
  const V = window.Village;
  const city = V.city;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const hint = $('hint'), panel = $('panel'), menu = $('view-menu'), pad = $('pad'), tip = $('enter-tip');
  const HINTS = {
    jet: 'Jet mode · W/S fly, A/D slide, Space or E up, Q down, Shift boost, drag to look · L lands on a roof or the street · J exits',
    orbit: 'Drag to turn · Right-drag or two fingers to slide · Scroll or pinch to zoom · Click a building · V to walk',
    walk: 'W / S or ▲ ▼ walk · A / D or ◀ ▶ turn · Drag to look · Shift to run · E at a door to go in · C to switch character · V to fly again',
    follow: 'Riding along · Pick another view from the menu to get off',
  };

  // ---------- room viewer ----------
  const roomView = $('room-view'), roomImg = $('room-img'), roomName = $('room-name');
  let roomIndex = -1;
  const showRoom = (b) => {
    roomIndex = V.buildings.indexOf(b);
    roomImg.onerror = () => { roomImg.onerror = null; roomImg.src = 'assets/rooms/trading.jpg'; };
    roomImg.src = `assets/rooms/${b.id}.jpg`; roomImg.alt = `Inside ${b.name}`;
    roomName.textContent = `${b.name} — empty`;
    roomView.classList.remove('hidden'); panel.classList.add('hidden'); menu.value = `room:${b.id}`;
  };
  const stepRoom = (dir) => showRoom(V.buildings[(roomIndex + dir + V.buildings.length) % V.buildings.length]);
  const closeRoom = () => { roomView.classList.add('hidden'); roomIndex = -1; menu.value = ''; };
  $('room-prev').addEventListener('click', () => stepRoom(-1));
  $('room-next').addEventListener('click', () => stepRoom(1));
  $('room-exit').addEventListener('click', closeRoom);
  let swipe = null;
  roomView.addEventListener('touchstart', (e) => { swipe = e.touches[0].clientX; }, { passive: true });
  roomView.addEventListener('touchend', (e) => { if (swipe === null) return; const dx = e.changedTouches[0].clientX - swipe; swipe = null; if (Math.abs(dx) > 60) stepRoom(dx < 0 ? 1 : -1); }, { passive: true });
  city.onEnter = showRoom;

  // ---------- building card ----------
  const openCard = (b) => {
    panel.textContent = '';
    if (!b) { panel.classList.add('hidden'); return; }
    panel.appendChild(el('h2', '', b.name));
    if (b.resident) panel.appendChild(el('p', 'who', b.resident));
    if (b.role) panel.appendChild(el('p', '', b.role));
    panel.appendChild(el('p', 'status', b.status || 'Empty for now. No agent is connected yet.'));
    const row = el('div', 'actions');
    const mk = (text, cls, fn) => { const bt = el('button', cls, text); bt.addEventListener('click', fn); row.appendChild(bt); };
    mk('Go inside', 'btn primary', () => showRoom(b));
    mk('Fly there', 'btn', () => city.goTo(b));
    mk('Walk there', 'btn', () => { panel.classList.add('hidden'); city.walkTo(b); });
    if (b.app_url) mk('🚀 Open Live App', 'btn primary', () => { location.href = b.app_url; });
    panel.appendChild(row);
    if (b.agents && b.agents.length) {
      const box = el('div', ''); box.style.cssText = 'margin-top:10px;border-top:1px solid rgba(255,255,255,.15);padding-top:8px;';
      const sel = document.createElement('select'); sel.style.cssText = 'width:100%;margin-bottom:6px;padding:4px;background:#111;color:#fff;border:1px solid #334;';
      b.agents.forEach(ag => { const o = el('option', '', `${ag.name} · ${ag.role}`); o.value = ag.id; sel.appendChild(o); });
      const inp = document.createElement('input'); inp.placeholder = 'Talk to hired staff...'; inp.style.cssText = 'width:100%;margin-bottom:6px;padding:6px;background:#111;color:#fff;border:1px solid #334;';
      const sb = el('button', 'btn primary', 'Ask Staff'); const rep = el('p', 'status', '');
      sb.onclick = async () => { if (!inp.value.trim()) return; rep.textContent = 'Thinking...'; const r = await (await fetch('/api/city/agent-chat', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({building_id:b.id, agent_id:sel.value, prompt:inp.value}) })).json(); rep.textContent = r.ok ? `${r.agent}: ${r.reply}` : (r.error || 'Error'); };
      box.append(sel, inp, sb, rep); panel.appendChild(box);
    }
    panel.classList.remove('hidden');
  };
  city.onPick = openCard;

  // ---------- View menu ----------
  const group = (label, items) => { const g = document.createElement('optgroup'); g.label = label; items.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; g.appendChild(o); }); menu.appendChild(g); };
  { const o = el('option', '', 'View…'); o.value = ''; menu.appendChild(o); }
  group('City views', [['view:sprawl', 'Whole sprawl · both districts'], ['view:sr_spire', 'Spire Row'], ['view:sr_bridge', 'Bridge of Lanterns'], ['view:sr_skyline', 'Spire Row skyline'], ['view:ap_airport', 'Nyota International airport'], ['view:ap_runway', 'Airport runway'], ['view:ap_terminal', 'Airport terminal'], ['view:ap_tower', 'Control tower'], ['view:overview', 'Lowtown (1)'], ['view:skyline', 'Skyline (2)'], ['view:plaza', 'Plaza and fountain (3)'], ['view:street', 'Street level (4)'], ['view:top', 'Top-down (T)']]);
  group('Walk as', Object.entries(V.CHARACTERS).map(([id, c]) => [`as:${id}`, `${c.name} · ${c.role}`]));
  group('Move and ride', [['jet:', 'Jet mode · fly anywhere (J)'], ['walk:', 'Walk (V)'], ['sammie:', 'Find Sammie J'], ['car:0', 'Ride a street car'], ['car:3', 'Ride another car'], ['flyer:0', 'Ride a flying car'], ['blimp:0', 'Ride the blimp']]);
  group('Fly to a building', V.buildings.map((b) => [`go:${b.id}`, b.name]));
  group('Rooms', V.buildings.map((b) => [`room:${b.id}`, `Inside: ${b.name}`]));
  const run = (value) => {
    const [kind, arg] = value.split(':'); const b = V.buildings.find((q) => q.id === arg);
    if (kind !== 'room') closeRoom();
    if (kind === 'view') city.view(arg);
    if (kind === 'walk') city.walk();
    if (kind === 'jet') city.jet();
    if (kind === 'as') { city.walkAs(arg); syncWalker(); }
    if (kind === 'sammie') city.seeSammie();
    if (kind === 'car') city.followCar(Number(arg));
    if (kind === 'flyer') city.followFlyer(Number(arg));
    if (kind === 'blimp') city.followBlimp(Number(arg));
    if (kind === 'go') { city.goTo(b); openCard(b); }
    if (kind === 'room') showRoom(b);
  };
  menu.addEventListener('change', () => { const v = menu.value; if (!v.startsWith('room:')) menu.value = ''; run(v); menu.blur(); });

  // ---------- buttons, keys, touch pad ----------
  const walkBtn = $('walk-btn');
  // Character picker: who you walk the streets as.
  const walkerMenu = $('walker-menu');
  Object.entries(V.CHARACTERS).forEach(([id, c]) => { const o = el('option', '', c.name); o.value = id; walkerMenu.appendChild(o); });
  const syncWalker = () => { walkerMenu.value = city.getWalker(); };
  walkerMenu.addEventListener('change', () => { city.walkAs(walkerMenu.value); walkerMenu.blur(); });
  syncWalker();
  city.onMode = (mode) => { hint.textContent = HINTS[mode]; walkBtn.classList.toggle('on', mode === 'walk'); pad.classList.toggle('hidden', mode !== 'walk' && mode !== 'jet'); if (mode !== 'walk') tip.classList.add('hidden'); if (mode !== 'orbit') panel.classList.add('hidden'); };
  city.onMode(city.state.mode);
  walkBtn.addEventListener('click', () => (city.state.mode === 'walk' ? city.view('overview') : city.walk()));
  const rainBtn = $('rain-btn');
  rainBtn.addEventListener('click', () => { const on = !rainBtn.classList.contains('on'); rainBtn.classList.toggle('on', on); city.setRain(on); });
  // Deep links: city.html#view=ap_airport (Jarvis "open the airport"), #view=sr_spire, etc.
  const hv = (location.hash.match(/view=([a-z_]+)/) || [])[1];
  if (hv) setTimeout(() => city.view(hv), 400);
  // Quality: remember the viewer's own choice; otherwise test the frame rate once and drop to Fast if it's choppy.
  const qSel = $('quality');
  let qSaved = null; try { qSaved = localStorage.getItem('city-quality'); } catch (e) {}
  const qParam = new URLSearchParams(location.search).get('quality'); // e.g. city.html?quality=low|high|ultra
  if (qParam && [...qSel.options].some((o) => o.value === qParam)) qSaved = qParam;
  if (qSaved && [...qSel.options].some((o) => o.value === qSaved)) { qSel.value = qSaved; city.quality(qSaved); }
  qSel.addEventListener('change', (e) => { city.quality(e.target.value); try { localStorage.setItem('city-quality', e.target.value); } catch (er) {} });
  if (!qSaved && !/[?&]quality=keep/.test(location.search)) setTimeout(() => {
    let n = 0; const t0 = performance.now();
    const f = () => { n += 1; if (performance.now() - t0 < 4000) return requestAnimationFrame(f);
      const fps = n / ((performance.now() - t0) / 1000);
      if (fps < 20 && qSel.value !== 'low') { qSel.value = 'low'; city.quality('low'); hint.textContent = `Switched to Fast so it moves smoothly (${fps.toFixed(0)} fps on HD). Change it any time in the quality menu.`; }
    };
    requestAnimationFrame(f);
  }, 6000);
  let doorB = null;
  city.onNearDoor = (b) => { doorB = b; tip.classList.toggle('hidden', !b); if (b) tip.textContent = `Go inside ${b.name} (E)`; };
  tip.addEventListener('click', () => doorB && showRoom(doorB));
  pad.querySelectorAll('button').forEach((bt) => {
    const on = () => { if (bt.dataset.f) city.pad.f = Number(bt.dataset.f); if (bt.dataset.t) city.pad.t = Number(bt.dataset.t); };
    const off = () => { if (bt.dataset.f) city.pad.f = 0; if (bt.dataset.t) city.pad.t = 0; };
    bt.addEventListener('pointerdown', on); ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => bt.addEventListener(ev, off));
  });
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (roomIndex >= 0) { if (e.key === 'ArrowLeft') stepRoom(-1); if (e.key === 'ArrowRight') stepRoom(1); if (e.key === 'Escape') closeRoom(); return; }
    if (k === 'v') (city.state.mode === 'walk' ? city.view('overview') : city.walk());
    if (k === 'c') { const ids = city.characters(); const next = ids[(ids.indexOf(city.getWalker()) + 1) % ids.length]; city.walkAs(next); syncWalker(); hint.textContent = `Now walking as ${V.CHARACTERS[next].name} · C for the next one`; }
    if (k === 'j') { if (city.state.mode === 'jet') city.view('sprawl'); else city.jet(); return; }
    if (e.key === 'Escape') { if (city.state.mode !== 'orbit') city.view('overview'); panel.classList.add('hidden'); }
    if (city.state.mode === 'walk' || city.state.mode === 'jet') return;
    const quick = { 1: 'overview', 2: 'skyline', 3: 'plaza', 4: 'street', t: 'top' }[k];
    if (quick) city.view(quick);
  });
})();
