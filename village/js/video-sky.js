// video-sky.js — background themes for the galaxy page (Page 1).
// Each theme is its own moving background behind the three.js galaxy + neural network:
//   v1 Classic Galaxy (three.js only), v2 Video Galaxy (all clips crossfading), each single clip, and your uploads.
// Pick one in the 🌌 drop-down. "+ Upload video…" saves a video in this browser (IndexedDB) as a new theme.
// Clips load as blob URLs (server.py has no Range support); two <video> tags crossfade so nothing hard-cuts.
// Volume follows the music bar's slider (js/music-bar.js). 🔊 turns clip sound on/off; 🎬 pauses the video.
// Clip sound starts muted (browser rule) and comes on at the first tap; it drops to 35% while music plays.
// VideoSky.duck(true) silences it while the mic listens or Jarvis talks, so it can't leak into speech-to-text.
(() => {
  const CLIPS = [1, 2, 3, 4].map((n) => `/assets/galaxy/galaxy-loop-${n}.mp4`);
  const BUILTIN = [
    { id: 'classic', name: 'v1 · Classic Galaxy', clips: [] },
    { id: 'mix', name: 'v2 · Video Galaxy (all clips)', clips: CLIPS },
    ...CLIPS.map((c, i) => ({ id: 'clip' + (i + 1), name: `Video clip ${i + 1}`, clips: [c] })),
  ];
  const FADE = 0.8;
  const URL_MUTED = new URLSearchParams(location.search).get('mute') === '1';
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const vids = [$('vA'), $('vB')], muteBtn = $('snd-mute'), playBtn = $('snd-play'), bar = $('snd'), sel = $('theme-sel');
  if (!vids[0] || !vids[1]) return;

  const load = (k, d) => { try { const v = localStorage.getItem('galaxySound.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem('galaxySound.' + k, JSON.stringify(v)); } catch (e) {} };
  const st = { vol: 0.5, music: false, muted: URL_MUTED || load('muted', false), paused: REDUCED || load('paused', false), ducked: false, unlocked: false, theme: load('theme', 'mix') };
  let srcs = [], idx = 0, cur = 0, fading = false, fadeT0 = 0, run = 0, uploads = [];
  const blobCache = new Map();

  // ---- uploads live in this browser only (IndexedDB) ----
  const db = () => new Promise((res, rej) => { try { const r = indexedDB.open('galaxyThemes', 1); r.onupgradeneeded = () => r.result.createObjectStore('videos', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
  const idb = (mode, fn) => db().then((d) => new Promise((res, rej) => { const tx = d.transaction('videos', mode), out = fn(tx.objectStore('videos')); tx.oncomplete = () => res(out && out.result); tx.onerror = () => rej(tx.error); }));
  const listUploads = () => idb('readonly', (s) => s.getAll()).catch(() => []);

  const themes = () => [...BUILTIN, ...uploads.map((u) => ({ id: 'up:' + u.id, name: `⬆ ${u.name}`, blob: u.blob }))];
  function fillMenu() {
    if (!sel) return;
    const cur = st.theme;
    sel.innerHTML = themes().map((t) => `<option value="${t.id}">${t.name.replace(/[<&]/g, '')}</option>`).join('') +
      '<option value="__upload">+ Upload video…</option>' + (cur.startsWith('up:') ? '<option value="__remove">🗑 Remove this upload</option>' : '');
    sel.value = cur;
  }

  const target = () => (st.muted || URL_MUTED || st.ducked || !st.unlocked) ? 0 : st.vol * (st.music ? 0.35 : 1);
  function applyVolume() {
    const t = target(), k = fading ? Math.min(1, (performance.now() - fadeT0) / (FADE * 1000)) : 1;
    vids.forEach((v, i) => { const share = i === cur ? k : (fading ? 1 - k : 0); v.volume = Math.max(0, Math.min(1, t * share)); v.muted = t === 0; });
  }
  function paintBar() {
    const off = st.muted || URL_MUTED;
    muteBtn.textContent = off ? '🔇' : '🔊';
    muteBtn.title = URL_MUTED ? 'Galaxy sound muted by ?mute=1' : off ? 'Turn galaxy video sound on' : 'Turn galaxy video sound off';
    playBtn.textContent = st.paused ? '▶️' : '🎬';
    playBtn.title = st.paused ? 'Play galaxy video' : 'Pause galaxy video';
    bar.classList.toggle('duck', st.ducked && !off);
    muteBtn.style.display = playBtn.style.display = srcs.length ? '' : 'none';
  }

  function playClip(v, i) { v.src = srcs[i]; v.currentTime = 0; return v.play().catch(() => {}); }
  function advance() {
    if (fading || st.paused || !srcs.length) return;
    const next = 1 - cur; idx = (idx + 1) % srcs.length;
    playClip(vids[next], idx);
    vids[next].classList.add('on'); vids[cur].classList.remove('on');
    cur = next; fading = true; fadeT0 = performance.now();
    setTimeout(() => { fading = false; vids[1 - cur].pause(); applyVolume(); }, FADE * 1000 + 50);
  }
  (function tick() {
    const v = vids[cur];
    if (srcs.length && !st.paused && v.duration && v.currentTime >= v.duration - FADE) advance();
    if (fading) applyVolume();
    requestAnimationFrame(tick);
  })();

  const blobUrl = (u) => blobCache.get(u) || fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.blob(); }).then((b) => { const o = URL.createObjectURL(b); blobCache.set(u, o); return o; });
  function applyTheme(id) {
    const t = themes().find((x) => x.id === id) || BUILTIN[1];
    st.theme = t.id; save('theme', t.id); fillMenu();
    const my = ++run;
    vids.forEach((v) => { v.pause(); v.classList.remove('on'); });
    srcs = []; fading = false; idx = 0; cur = 0;
    const urls = t.blob ? Promise.resolve([URL.createObjectURL(t.blob)]) : Promise.all(t.clips.map(blobUrl));
    urls.then((list) => {
      if (my !== run) return;
      srcs = list; document.body.classList.toggle('vid', list.length > 0);
      if (list.length) { vids[0].classList.add('on'); applyVolume(); if (!st.paused) playClip(vids[0], 0); else vids[0].src = srcs[0]; }
      paintBar();
    }).catch(() => { if (my === run) { document.body.classList.remove('vid'); paintBar(); } });
    paintBar();
  }

  function setPaused(p) { st.paused = p; save('paused', p); if (p) vids.forEach((v) => v.pause()); else if (srcs.length) vids[cur].play().catch(() => {}); paintBar(); }
  const unlock = () => { if (st.unlocked) return; st.unlocked = true; applyVolume(); paintBar(); };

  muteBtn.addEventListener('click', () => { unlock(); if (URL_MUTED) return; st.muted = !st.muted; save('muted', st.muted); applyVolume(); paintBar(); });
  playBtn.addEventListener('click', () => { unlock(); setPaused(!st.paused); });
  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('keydown', unlock, { once: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) vids.forEach((v) => v.pause()); else if (!st.paused && srcs.length) vids[cur].play().catch(() => {}); });
  if (window.MusicBar) { MusicBar.onVolume((v) => { st.vol = v; applyVolume(); }); MusicBar.onPlayState((on) => { st.music = on; applyVolume(); }); st.music = MusicBar.isPlaying(); }

  if (sel) sel.addEventListener('change', () => {
    const v = sel.value;
    if (v === '__upload') {
      sel.value = st.theme;
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*';
      inp.onchange = () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        const rec = { id: Date.now().toString(36), name: f.name.replace(/\.[^.]+$/, '').slice(0, 40), blob: f };
        idb('readwrite', (s) => s.put(rec)).then(listUploads).then((l) => { uploads = l; applyTheme('up:' + rec.id); })
          .catch(() => { uploads.push(rec); applyTheme('up:' + rec.id); }); // storage blocked -> still play it for this visit
      };
      inp.click(); return;
    }
    if (v === '__remove') {
      const id = st.theme.slice(3);
      idb('readwrite', (s) => s.delete(id)).catch(() => {}).then(listUploads).then((l) => { uploads = l; applyTheme('mix'); });
      return;
    }
    applyTheme(v);
  });

  window.VideoSky = {
    duck(on) { if (st.ducked === !!on) return; st.ducked = !!on; applyVolume(); paintBar(); },
    setTheme: applyTheme,
    get state() { return { ...st, clip: idx, clips: srcs.length }; },
  };

  paintBar();
  // Start a built-in theme right away; never wait on IndexedDB (it can hang or be blocked in private windows).
  const want = st.theme;
  applyTheme(want.startsWith('up:') ? 'mix' : want);
  Promise.race([listUploads(), new Promise((r) => setTimeout(() => r([]), 4000))]).then((l) => {
    uploads = l || []; if (want.startsWith('up:') && uploads.some((u) => 'up:' + u.id === want)) applyTheme(want); else fillMenu();
  });
})();
