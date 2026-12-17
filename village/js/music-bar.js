// music-bar.js — Spike's music player for the galaxy header (Page 1) and the village header (/village).
// Put <span id="music-bar"></span> where it should appear. Songs come from assets/music/playlist.json.
// Play/pause, skip, track title and volume. The song, position and volume are remembered in this browser,
// so going from the galaxy to the village keeps the same song going (it resumes on your first tap there).
// MusicBar.duck(true) lowers the music while Jarvis listens or speaks.
(() => {
  const host = document.getElementById('music-bar');
  if (!host) return;
  const css = document.createElement('style');
  css.textContent = `
  #music-bar { display:inline-flex; align-items:center; gap:4px; padding:3px 10px 3px 4px; border-radius:999px; background:rgba(7,8,13,.6); border:1px solid rgba(226,194,127,.22); backdrop-filter:blur(10px); font-family:"JetBrains Mono",ui-monospace,monospace; color:#edebe6; max-width:100%; }
  #music-bar button { width:26px; height:26px; flex:none; border-radius:50%; border:none; background:transparent; color:inherit; cursor:pointer; font-size:12px; line-height:1; display:grid; place-items:center; }
  #music-bar button:hover { background:rgba(255,255,255,.12); }
  #music-bar button.mb-play { background:#e2c27f; color:#111; }
  #music-bar .mb-title { width:130px; overflow:hidden; white-space:nowrap; font-size:10px; font-weight:600; color:#8c8a93; mask-image:linear-gradient(90deg,transparent,#000 8px,#000 calc(100% - 8px),transparent); }
  #music-bar .mb-title span { display:inline-block; padding-left:8px; }
  #music-bar.on .mb-title { color:#00d9f5; }
  #music-bar.on .mb-title.long span { animation:mb-scroll 12s linear infinite; }
  @keyframes mb-scroll { 0%,15% { transform:translateX(0); } 85%,100% { transform:translateX(calc(-100% + 120px)); } }
  #music-bar input[type=range] { -webkit-appearance:none; appearance:none; width:80px; height:4px; border-radius:4px; background:linear-gradient(90deg,#00d9f5 var(--v,50%),rgba(255,255,255,.18) var(--v,50%)); outline:none; cursor:pointer; margin:0 2px; }
  #music-bar input[type=range]::-webkit-slider-thumb { -webkit-appearance:none; width:12px; height:12px; border-radius:50%; background:#e2c27f; box-shadow:0 0 8px rgba(226,194,127,.8); }
  #music-bar input[type=range]::-moz-range-thumb { width:12px; height:12px; border:none; border-radius:50%; background:#e2c27f; }
  #music-bar .mb-eq { display:none; gap:1px; align-items:flex-end; height:12px; margin-left:2px; }
  #music-bar.on .mb-eq { display:inline-flex; }
  #music-bar .mb-eq i { width:2px; background:#e83fa8; animation:mb-eq .9s ease-in-out infinite alternate; }
  #music-bar .mb-eq i:nth-child(2) { animation-delay:-.3s; } #music-bar .mb-eq i:nth-child(3) { animation-delay:-.6s; }
  @keyframes mb-eq { from { height:3px; } to { height:12px; } }
  @media (max-width:640px) { #music-bar .mb-title { width:72px; } #music-bar input[type=range] { width:54px; } }
  @media (prefers-reduced-motion: reduce) { #music-bar .mb-title span, #music-bar .mb-eq i { animation:none !important; } }`;
  document.head.appendChild(css);
  host.title = 'Music';
  host.innerHTML = '<button class="mb-play" type="button" aria-label="Play music">▶</button><button class="mb-next" type="button" aria-label="Skip to next song" title="Skip">⏭</button><span class="mb-title"><span>Music</span></span><span class="mb-eq" aria-hidden="true"><i></i><i></i><i></i></span><input class="mb-vol" type="range" min="0" max="100" aria-label="Music volume" />';
  const playBtn = host.querySelector('.mb-play'), nextBtn = host.querySelector('.mb-next'), titleEl = host.querySelector('.mb-title'), vol = host.querySelector('.mb-vol');

  const KEY = 'musicBar.v1';
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  const st = { idx: saved.idx || 0, t: saved.t || 0, vol: saved.vol ?? 0.5, wantPlay: !!saved.playing, ducked: false };
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({ idx: st.idx, t: audio.currentTime || 0, vol: st.vol, playing: !audio.paused })); } catch (e) {} };
  const audio = new Audio(); audio.preload = 'none';
  let list = [], fails = 0;
  const listeners = [];

  const applyVol = () => { audio.volume = Math.max(0, Math.min(1, st.vol * (st.ducked ? 0.15 : 1))); listeners.forEach((f) => f(st.vol)); };
  function paint() {
    const on = !audio.paused;
    host.classList.toggle('on', on);
    playBtn.textContent = on ? '⏸' : '▶'; playBtn.setAttribute('aria-label', on ? 'Pause music' : 'Play music');
    const t = list[st.idx] ? list[st.idx].title : (list.length ? '' : 'No songs found');
    titleEl.firstChild.textContent = t; titleEl.title = t;
    titleEl.classList.toggle('long', t.length > 18);
    const p = Math.round(st.vol * 100); vol.value = p; vol.style.setProperty('--v', p + '%');
  }
  function load(i, at) {
    if (!list.length) return;
    st.idx = ((i % list.length) + list.length) % list.length;
    audio.src = list[st.idx].src;
    if (at) audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = at; } catch (e) {} }, { once: true });
    paint();
  }
  const play = () => { if (!list.length) return; if (!audio.src) load(st.idx, st.t); audio.play().then(() => { fails = 0; }).catch(() => {}); };
  const next = () => { const was = !audio.paused || st.wantPlay; load(st.idx + 1); if (was) play(); persist(); };

  playBtn.addEventListener('click', () => { st.wantPlay = false; if (audio.paused) play(); else audio.pause(); });
  nextBtn.addEventListener('click', () => { st.wantPlay = false; next(); });
  vol.addEventListener('input', () => { st.vol = vol.value / 100; applyVol(); paint(); persist(); });
  audio.addEventListener('play', () => { paint(); persist(); });
  audio.addEventListener('pause', () => { paint(); persist(); });
  audio.addEventListener('ended', next);
  audio.addEventListener('error', () => { if (++fails < list.length) next(); else paint(); }); // skip a broken file, but never loop forever
  addEventListener('pagehide', persist);
  setInterval(() => { if (!audio.paused) persist(); }, 5000);
  // Browsers block sound until the first tap, so a song that was playing on the other page resumes on that tap.
  const resume = (e) => { if (st.wantPlay && !host.contains(e.target)) { st.wantPlay = false; play(); } };
  addEventListener('pointerdown', resume, { once: true, capture: true });

  window.MusicBar = {
    duck(on) { st.ducked = !!on; applyVol(); },
    get volume() { return st.vol; },
    isPlaying: () => !audio.paused,
    onVolume(f) { listeners.push(f); f(st.vol); },
    onPlayState(f) { audio.addEventListener('play', () => f(true)); audio.addEventListener('pause', () => f(false)); },
  };

  applyVol(); paint();
  fetch('/assets/music/playlist.json').then((r) => r.json()).then((l) => {
    list = Array.isArray(l) ? l.filter((x) => x && x.src) : [];
    if (st.idx >= list.length) st.idx = 0;
    paint();
    if (list.length) { load(st.idx, st.t); if (st.wantPlay) audio.play().then(() => { st.wantPlay = false; }).catch(() => {}); }
  }).catch(() => { list = []; paint(); });
})();
