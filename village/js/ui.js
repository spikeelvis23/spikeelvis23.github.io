// ui.js — panels, the sign editor, seasons, fireworks and the town speaker controls.
// The town has no residents yet: no agents are connected, and nothing pretends they are.

(() => {
  const { buildings, state, PALETTE: P } = Village;

  const panel = document.getElementById('panel');
  const interiorBar = document.getElementById('interior-bar');
  const interiorName = document.getElementById('interior-name');
  const viewMenu = document.getElementById('view-menu');
  const hint = document.getElementById('hint');
  const zoomLabel = document.getElementById('zoom-level');
  const seasonSelect = document.getElementById('season');
  const bubble = document.getElementById('bubble');
  const ticker = document.getElementById('ticker');
  const tickerText = document.getElementById('ticker-text');

  const townHint = 'Drag to move · Scroll to zoom · Right-drag or Shift-drag to look around · Q / E turn · R / F tilt';
  const roomHint = 'Left / Right arrows or swipe to change rooms · Esc or Exit to go back outside';

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const infoRow = (label, value) => {
    const row = el('div', 'row');
    row.appendChild(el('span', 'label', label));
    row.appendChild(el('span', 'value', value));
    return row;
  };
  const button = (text, cls, onClick) => {
    const b = el('button', cls, text);
    b.addEventListener('click', onClick);
    return b;
  };
  const header = (title) => {
    const h = el('div', 'panel-header');
    h.appendChild(el('h2', '', title));
    const close = button('×', 'icon-btn', closePanel);
    close.setAttribute('aria-label', 'Close');
    h.appendChild(close);
    return h;
  };

  function closePanel() {
    panel.classList.add('hidden');
    state.selected = null;
  }

  // ---------- building panel ----------
  const enterBuilding = (b) => {
    state.mode = 'interior';
    state.interior = b;
    state.hovered = null;
    panel.classList.add('hidden');
    interiorName.textContent = `${b.name} — empty`;
    if (viewMenu) viewMenu.value = `room:${b.id}`;
    interiorBar.classList.remove('hidden');
    hint.textContent = roomHint;
  };
  // Step to the next or previous room without going outside.
  const stepRoom = (dir) => {
    if (state.mode !== 'interior') return;
    const list = Village.buildings;
    const i = list.indexOf(state.interior);
    enterBuilding(list[(i + dir + list.length) % list.length]);
  };
  const exitBuilding = () => {
    if (state.mode !== 'interior') return;
    const b = state.interior;
    state.mode = 'town';
    state.interior = null;
    interiorBar.classList.add('hidden');
    hint.textContent = townHint;
    if (viewMenu) viewMenu.value = '';
    if (b) openBuilding(b);
  };

  function openBuilding(b) {
    state.selected = b;
    panel.replaceChildren(header(b.name));
    if (b.id === 'townhall') {
      const ev = Village.todaysEvent();
      panel.appendChild(infoRow('Founders', b.resident));
      panel.appendChild(infoRow('Department', b.department));
      panel.appendChild(infoRow('Village status', '0 of 6 residents moved in · 0 agents connected'));
      panel.appendChild(infoRow('Season', Village.SEASONS[Village.season()].label + (ev ? ` · Today: ${ev.name}` : '')));
      panel.appendChild(infoRow('Morning meeting', 'Day, week and month agenda. Not running yet: no agents are connected.'));
      panel.appendChild(el('h3', '', 'Directory'));
      const list = el('ul', 'directory');
      buildings.filter((x) => x.id !== 'townhall').forEach((r) => {
        const item = el('li');
        const btn = el('button', 'dir-btn');
        btn.appendChild(el('span', 'dir-name', r.resident));
        btn.appendChild(el('span', 'dir-role', `${r.role} · ${r.name}`));
        btn.appendChild(el('span', 'dir-status', r.store ? 'Store' : r.status ? 'Hiring' : r.place ? 'Town spot' : 'Not moved in'));
        btn.addEventListener('click', () => { Village.flyTo(r); openBuilding(r); });
        item.appendChild(btn);
        list.appendChild(item);
      });
      panel.appendChild(list);
    } else if (b.place) {
      panel.appendChild(infoRow('Type', b.role));
      panel.appendChild(infoRow('Used for', b.use));
      panel.appendChild(infoRow('Status', b.status || 'Empty. Nobody is here yet.'));
    } else if (b.store) {
      panel.appendChild(infoRow('Owner', b.resident));
      panel.appendChild(infoRow('Type', b.role));
      panel.appendChild(infoRow('Status', 'Open for window shopping. No products connected yet.'));
    } else {
      panel.appendChild(infoRow('Resident', `${b.resident} — ${b.role}`));
      panel.appendChild(infoRow('Department', b.department));
      panel.appendChild(infoRow('Status', `Empty. ${b.resident} hasn't moved in yet.`));
      panel.appendChild(infoRow('Agent', 'Not connected'));
    }
    const actions = el('div', 'actions');
    actions.appendChild(button('Top-down view', 'btn primary', () => enterBuilding(b)));
    // Buildings with real art have their sign painted in, so the sign editor is only for code-drawn ones.
    if (!b.art && !b.shape) actions.appendChild(button('Edit sign', 'btn', () => openSignEditor(b)));
    panel.appendChild(actions);
    panel.classList.remove('hidden');
  }

  // ---------- sign editor ----------
  // Shrink an uploaded picture so it fits in browser storage.
  const shrinkImage = (file, max) => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  function openSignEditor(b) {
    state.selected = b;
    const current = Village.signFor(b.id);
    const draft = { symbol: current.symbol, color: current.color, image: current.image || null, windowImage: current.windowImage || null };
    const seasonKey = Village.season();
    panel.replaceChildren(header(`Edit sign · ${b.name}`));

    // Symbol.
    const symRow = el('label', 'field');
    symRow.appendChild(el('span', 'label', 'Symbol'));
    const symSel = el('select');
    Object.keys(Village.ISO.SYMBOLS).forEach((name) => {
      const o = el('option', '', name);
      o.value = name;
      if (name === draft.symbol) o.selected = true;
      symSel.appendChild(o);
    });
    symSel.addEventListener('change', () => { draft.symbol = symSel.value; });
    symRow.appendChild(symSel);
    panel.appendChild(symRow);

    // Neon color.
    const colRow = el('div', 'field');
    colRow.appendChild(el('span', 'label', 'Neon color'));
    const swatches = el('div', 'swatches');
    const custom = el('input');
    custom.type = 'color';
    custom.value = draft.color;
    const pick = (c) => {
      draft.color = c;
      custom.value = c;
      [...swatches.children].forEach((s) => s.classList.toggle('on', s.dataset.c === c));
    };
    [P.goldLight, P.cyan, P.magenta, P.purpleLight, P.green, P.bone, '#E2A04F', '#9fe7ff'].forEach((c) => {
      const s = el('button', 'swatch');
      s.style.background = c;
      s.dataset.c = c;
      s.setAttribute('aria-label', c);
      s.addEventListener('click', () => pick(c));
      swatches.appendChild(s);
    });
    custom.addEventListener('input', () => pick(custom.value));
    swatches.appendChild(custom);
    colRow.appendChild(swatches);
    panel.appendChild(colRow);
    pick(draft.color);

    // Pictures.
    const picField = (label, key, max) => {
      const row = el('div', 'field');
      row.appendChild(el('span', 'label', label));
      const wrap = el('div', 'pic');
      const status = el('span', 'pic-status', draft[key] ? 'Picture set' : 'None');
      const input = el('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.addEventListener('change', async () => {
        if (!input.files[0]) return;
        draft[key] = await shrinkImage(input.files[0], max);
        status.textContent = 'Picture set';
      });
      wrap.appendChild(input);
      wrap.appendChild(status);
      wrap.appendChild(button('Remove', 'btn small', () => { draft[key] = null; status.textContent = 'None'; input.value = ''; }));
      row.appendChild(wrap);
      panel.appendChild(row);
    };
    picField('Sign picture', 'image', 160);
    if (b.store) picField('Window display', 'windowImage', 160);

    // Scope.
    const scopeRow = el('label', 'field');
    scopeRow.appendChild(el('span', 'label', 'Apply to'));
    const scopeSel = el('select');
    [['all', 'Every season'], [seasonKey, `Only ${Village.SEASONS[seasonKey].label}`]].forEach(([v, t]) => {
      const o = el('option', '', t);
      o.value = v;
      scopeSel.appendChild(o);
    });
    scopeRow.appendChild(scopeSel);
    panel.appendChild(scopeRow);
    panel.appendChild(el('p', 'note', 'Tip: switch the season at the top to give each season its own sign.'));

    const actions = el('div', 'actions');
    actions.appendChild(button('Save', 'btn primary', () => {
      Village.saveSign(b.id, draft, scopeSel.value);
      openBuilding(b);
    }));
    actions.appendChild(button('Reset to default', 'btn', () => { Village.resetSign(b.id); openBuilding(b); }));
    panel.appendChild(actions);
    panel.classList.remove('hidden');
  }

  // ---------- town speaker ----------
  const recent = (() => { try { return JSON.parse(localStorage.getItem('aiVillageBroadcasts')) || []; } catch (e) { return []; } })();
  let bubbleTimer = null;

  const showBroadcast = (text) => {
    bubble.textContent = text;
    bubble.classList.remove('hidden');
    tickerText.textContent = `📢 ${text}`;
    ticker.classList.remove('hidden');
    tickerText.style.animation = 'none';
    // Restart the scroll.
    void tickerText.offsetWidth;
    tickerText.style.animation = '';
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { bubble.classList.add('hidden'); ticker.classList.add('hidden'); }, 14000);
  };

  function openSpeaker() {
    state.selected = null;
    const sp = Village.speaker;
    panel.replaceChildren(header('Town Speaker'));

    const playRow = el('div', 'actions');
    const playBtn = button(sp.isPlaying() ? 'Stop music' : 'Play music', 'btn primary', () => { sp.toggle(); openSpeaker(); });
    playRow.appendChild(playBtn);
    if (sp.getSource() === 'tracks') playRow.appendChild(button('Next song', 'btn', () => sp.next()));
    panel.appendChild(playRow);

    const srcRow = el('label', 'field');
    srcRow.appendChild(el('span', 'label', 'Music'));
    const srcSel = el('select');
    [['synth', 'Synthwave loop (built in)'], ['tracks', `My songs (${sp.trackCount()})`]].forEach(([v, t]) => {
      const o = el('option', '', t);
      o.value = v;
      if (v === sp.getSource()) o.selected = true;
      srcSel.appendChild(o);
    });
    srcSel.addEventListener('change', () => { sp.setSource(srcSel.value); openSpeaker(); });
    srcRow.appendChild(srcSel);
    panel.appendChild(srcRow);

    const addRow = el('div', 'field');
    addRow.appendChild(el('span', 'label', 'Add songs'));
    const files = el('input');
    files.type = 'file';
    files.accept = 'audio/*';
    files.multiple = true;
    files.addEventListener('change', () => { sp.addFiles(files.files); sp.setSource('tracks'); openSpeaker(); });
    addRow.appendChild(files);
    panel.appendChild(addRow);

    const volRow = el('label', 'field');
    volRow.appendChild(el('span', 'label', 'Volume'));
    const vol = el('input');
    vol.type = 'range';
    vol.min = '0';
    vol.max = '1';
    vol.step = '0.05';
    vol.value = String(sp.getVolume());
    vol.addEventListener('input', () => sp.setVolume(Number(vol.value)));
    volRow.appendChild(vol);
    panel.appendChild(volRow);
    panel.appendChild(el('p', 'note', 'Music gets quieter as you move away from the speaker.'));

    panel.appendChild(el('h3', '', 'Broadcast a message'));
    const msg = el('textarea');
    msg.rows = 3;
    msg.maxLength = 200;
    msg.placeholder = 'Type a message for the whole town…';
    panel.appendChild(msg);
    const speakRow = el('label', 'check');
    const speak = el('input');
    speak.type = 'checkbox';
    speak.checked = true;
    speakRow.appendChild(speak);
    speakRow.appendChild(el('span', '', 'Read it out loud'));
    panel.appendChild(speakRow);
    const bActions = el('div', 'actions');
    bActions.appendChild(button('Broadcast', 'btn primary', () => {
      const text = msg.value.trim();
      if (!text) return;
      sp.broadcast(text, speak.checked);
      showBroadcast(text);
      recent.unshift({ text, at: new Date().toLocaleString() });
      recent.splice(10);
      try { localStorage.setItem('aiVillageBroadcasts', JSON.stringify(recent)); } catch (e) { /* ignore */ }
      openSpeaker();
    }));
    panel.appendChild(bActions);

    if (recent.length) {
      panel.appendChild(el('h3', '', 'Recent broadcasts'));
      const list = el('ul', 'recent');
      recent.forEach((r) => {
        const li = el('li');
        li.appendChild(el('span', 'dir-role', r.at));
        li.appendChild(el('span', 'value', r.text));
        list.appendChild(li);
      });
      panel.appendChild(list);
    }
    panel.classList.remove('hidden');
  }

  // ---------- wiring ----------
  Village.events.onTap = (item) => {
    if (!item) return closePanel();
    if (item.type === 'speaker') return openSpeaker();
    return openBuilding(item);
  };
  Village.events.onEnter = (b) => enterBuilding(b);

  document.getElementById('exit-btn').addEventListener('click', exitBuilding);
  document.getElementById('room-prev').addEventListener('click', () => stepRoom(-1));
  document.getElementById('room-next').addEventListener('click', () => stepRoom(1));

  // The View menu: town camera angles first, then every room by name.
  const Q = Math.PI / 2;
  const TOWN_VIEWS = [
    ['front', 'Front (1)', 0, Village.ISO.BASE_ELEV], ['right', 'Right side (2)', -Q, Village.ISO.BASE_ELEV],
    ['back', 'Back (3)', -2 * Q, Village.ISO.BASE_ELEV], ['left', 'Left side (4)', -3 * Q, Village.ISO.BASE_ELEV],
    ['top', 'Top-down (T)', null, 1.25], ['low', 'Street level (G)', null, 0.3],
  ];
  const goTownView = (key) => {
    if (state.mode === 'interior') exitBuilding();
    closePanel();
    if (key === 'whole') return Village.resetView();
    const v = TOWN_VIEWS.find((t) => t[0] === key);
    if (v) Village.lookFrom(v[2] === null ? Village.ISO.cam.yaw : v[2], v[3]);
  };
  const addGroup = (label, items) => {
    const g = document.createElement('optgroup');
    g.label = label;
    items.forEach(([value, text]) => { const o = el('option', '', text); o.value = value; g.appendChild(o); });
    viewMenu.appendChild(g);
  };
  { const o = el('option', '', 'View…'); o.value = ''; viewMenu.appendChild(o); }
  addGroup('Town', [['town:whole', 'Whole town (Home)'], ...TOWN_VIEWS.map((t) => [`town:${t[0]}`, t[1]])]);
  addGroup('Rooms', Village.buildings.map((b) => [`room:${b.id}`, b.name]));
  viewMenu.addEventListener('change', () => {
    const [kind, key] = viewMenu.value.split(':');
    if (kind === 'town') { goTownView(key); viewMenu.value = ''; }
    if (kind === 'room') enterBuilding(Village.buildings.find((b) => b.id === key));
    viewMenu.blur();
  });

  // Swipe left or right inside a room to change rooms.
  let swipe = null;
  window.addEventListener('touchstart', (e) => { if (state.mode === 'interior' && e.touches.length === 1) swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  window.addEventListener('touchend', (e) => {
    if (!swipe || state.mode !== 'interior') { swipe = null; return; }
    const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) stepRoom(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.getElementById('zoom-in').addEventListener('click', () => Village.zoomAt(1.25));
  document.getElementById('zoom-out').addEventListener('click', () => Village.zoomAt(0.8));
  document.getElementById('zoom-reset').addEventListener('click', () => Village.resetView());
  document.getElementById('spin-left').addEventListener('click', () => Village.spin(-1));
  document.getElementById('spin-right').addEventListener('click', () => Village.spin(1));
  const orbitBtn = document.getElementById('orbit-btn');
  orbitBtn.addEventListener('click', () => {
    const on = !orbitBtn.classList.contains('on');
    orbitBtn.classList.toggle('on', on);
    Village.setOrbitMode(on);
  });
  document.getElementById('fireworks').addEventListener('click', () => Village.launchFirework(8));
  document.getElementById('speaker-btn').addEventListener('click', openSpeaker);

  // Season picker: Auto follows today's date.
  const autoKey = Village.seasonForMonth(new Date().getMonth() + 1);
  [['auto', `Auto (${Village.SEASONS[autoKey].label})`], ...Object.entries(Village.SEASONS).map(([k, v]) => [k, v.label])].forEach(([v, t]) => {
    const o = el('option', '', t);
    o.value = v;
    seasonSelect.appendChild(o);
  });
  seasonSelect.addEventListener('change', () => {
    Village.setSeason(seasonSelect.value);
    if (state.selected) openBuilding(state.selected);
  });

  Village.speaker.onChange(() => {
    const btn = document.getElementById('speaker-btn');
    btn.classList.toggle('on', Village.speaker.isPlaying());
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key === 'Escape') {
      if (state.mode === 'interior') exitBuilding();
      else closePanel();
    }
    if (e.key === 'Enter' && state.mode === 'town' && state.selected) enterBuilding(state.selected);
    if (state.mode === 'interior' && e.key === 'ArrowLeft') stepRoom(-1);
    if (state.mode === 'interior' && e.key === 'ArrowRight') stepRoom(1);
    if (state.mode === 'town') {
      const k = e.key.toLowerCase();
      if (['1', '2', '3', '4'].includes(k)) goTownView(TOWN_VIEWS[Number(k) - 1][0]);
      if (k === 't') goTownView('top');
      if (k === 'g') goTownView('low');
      if (e.key === 'Home') goTownView('whole');
    }
  });

  // Keep the zoom readout and the broadcast bubble in place.
  const loop = () => {
    zoomLabel.textContent = `${Village.camera.zoom.toFixed(1)}×`;
    if (!bubble.classList.contains('hidden')) {
      const p = Village.speakerScreenPos();
      bubble.style.left = `${p.x}px`;
      bubble.style.top = `${p.y}px`;
      bubble.style.display = state.mode === 'town' ? '' : 'none';
    }
    requestAnimationFrame(loop);
  };

  hint.textContent = townHint;
  const ev = Village.todaysEvent();
  if (ev && ev.fireworks) setTimeout(() => Village.launchFirework(6), 1500);
  loop();
})();
