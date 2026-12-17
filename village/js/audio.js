// audio.js — the town speaker: music and broadcasts.
// The built-in music is synthwave made live by your browser (no files, no cost).
// Your own songs: list them in signs.js (Village.MUSIC.tracks) or add them in the speaker panel.
// Broadcasts are read aloud with your browser's built-in voice (free, no API key).

window.Village = window.Village || {};

(() => {
  let ac = null;
  let master = null;
  let musicGain = null;
  let playing = false;
  let source = 'synth'; // 'synth' or 'tracks'
  let volume = 0.6;
  let timer = null;
  let step = 0;
  let nextTime = 0;
  const audioEl = new Audio();
  let playlist = [...(Village.MUSIC.tracks || [])];
  let trackIndex = 0;
  let onChange = () => {};

  const ensure = () => {
    if (ac) return;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = 1;
    master.connect(ac.destination);
    musicGain = ac.createGain();
    musicGain.gain.value = volume;
    musicGain.connect(master);
    const el = ac.createMediaElementSource(audioEl);
    el.connect(musicGain);
  };

  // ---------- synthwave loop ----------
  const BPM = 98;
  const STEP = 60 / BPM / 4; // 16th notes
  // A minor, F, C, G — one bar each.
  const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  const bassNotes = [45, 41, 36, 43];
  const midi = (n) => 440 * 2 ** ((n - 69) / 12);

  const tone = (type, freq, t, dur, gain, cutoff = 4000) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(musicGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  };

  let noiseBuf = null;
  const noise = (t, dur, gain, hp) => {
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    }
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(musicGain);
    s.start(t);
    s.stop(t + dur + 0.05);
  };

  const kick = (t) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g); g.connect(musicGain);
    o.start(t); o.stop(t + 0.3);
  };

  const scheduleStep = (s, t) => {
    const bar = Math.floor(s / 16) % 4;
    const pos = s % 16;
    const chord = chords[bar];
    if (pos === 0) chord.forEach((n) => tone('sawtooth', midi(n), t, STEP * 16, 0.035, 1200));
    if (pos % 2 === 0) tone('square', midi(bassNotes[bar] + (pos % 8 === 6 ? 12 : 0)), t, STEP * 1.8, 0.07, 700);
    const arp = [0, 1, 2, 1][pos % 4];
    tone('triangle', midi(chord[arp] + 12 + (pos >= 8 ? 12 : 0)), t, STEP * 0.9, 0.05, 3000);
    if (pos % 4 === 0) kick(t);
    if (pos === 4 || pos === 12) noise(t, 0.18, 0.25, 1500);
    if (pos % 2 === 1) noise(t, 0.04, 0.08, 7000);
  };

  const tick = () => {
    while (nextTime < ac.currentTime + 0.12) {
      scheduleStep(step, nextTime);
      step += 1;
      nextTime += STEP;
    }
  };

  const startSynth = () => {
    nextTime = ac.currentTime + 0.05;
    timer = setInterval(tick, 25);
  };
  const stopSynth = () => { clearInterval(timer); timer = null; };

  // ---------- your own songs ----------
  const playTrack = () => {
    if (!playlist.length) return false;
    audioEl.src = playlist[trackIndex % playlist.length];
    audioEl.play().catch(() => {});
    return true;
  };
  audioEl.addEventListener('ended', () => { trackIndex += 1; playTrack(); onChange(); });

  // ---------- controls ----------
  const start = () => {
    ensure();
    ac.resume();
    if (playing) return;
    playing = true;
    if (source === 'tracks' && playTrack()) { /* playing a song */ } else { source = 'synth'; startSynth(); }
    onChange();
  };
  const stop = () => {
    playing = false;
    stopSynth();
    audioEl.pause();
    onChange();
  };

  // Music gets quieter as you move the view away from the speaker.
  setInterval(() => {
    if (!musicGain) return;
    const dist = Village.listenerDistance ? Village.listenerDistance() : 0;
    const near = Math.max(0.25, Math.min(1, 1.25 - dist / 30));
    musicGain.gain.setTargetAtTime(volume * near * (ducked ? 0.25 : 1), ac.currentTime, 0.3);
  }, 300);

  // ---------- broadcasts ----------
  let ducked = false;
  const chime = () => {
    ensure();
    ac.resume();
    const t = ac.currentTime + 0.02;
    [[76, 0], [72, 0.22], [79, 0.44]].forEach(([n, off]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = midi(n);
      g.gain.setValueAtTime(0.0001, t + off);
      g.gain.linearRampToValueAtTime(0.25, t + off + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.6);
      o.connect(g); g.connect(master);
      o.start(t + off); o.stop(t + off + 0.7);
    });
  };

  const broadcast = (text, speak = true) => {
    chime();
    if (speak && 'speechSynthesis' in window) {
      ducked = true;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1;
      u.pitch = 0.9;
      u.onend = () => { ducked = false; };
      u.onerror = () => { ducked = false; };
      setTimeout(() => window.speechSynthesis.speak(u), 900);
    }
  };

  // A small pop for fireworks (only when the speaker has been turned on once).
  const pop = () => {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime;
    noise(t, 0.25, 0.12, 300);
  };

  Village.speaker = {
    start,
    stop,
    toggle: () => (playing ? stop() : start()),
    isPlaying: () => playing,
    setVolume: (v) => { volume = v; },
    getVolume: () => volume,
    setSource: (s) => { const was = playing; stop(); source = s; if (was) start(); },
    getSource: () => source,
    addFiles: (files) => {
      [...files].forEach((f) => playlist.push(URL.createObjectURL(f)));
      onChange();
    },
    trackCount: () => playlist.length,
    next: () => { trackIndex += 1; if (playing && source === 'tracks') playTrack(); onChange(); },
    broadcast,
    pop,
    onChange: (fn) => { onChange = fn; },
  };
})();
