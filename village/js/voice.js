const FINISH_MS = 1100; // Auto-send after 1.1s of silence once you finish speaking

(() => {
  const IS_MUTED = new URLSearchParams(window.location.search).get('mute') === '1';
  let audioUnlocked = false, preferredVoice = null, isListening = false, isSpeaking = false;
  let speakerMuted = IS_MUTED, activeAudio = null, currentUrl = null, speakSeq = 0;
  let mediaStream = null, recorder = null, chunks = [], vadTimer = null, audioCtx = null;
  let onStatus = () => {}, onDispatch = () => {};

  ['pointerdown', 'keydown', 'click'].forEach(e => window.addEventListener(e, () => { audioUnlocked = true; }, { once: true, capture: true }));

  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    const vs = window.speechSynthesis.getVoices() || [];
    return vs.find(v => /uk.*male|british.*male|ryan|daniel|george|oliver|arthur/i.test(v.name)) || vs.find(v => /male|guy|david|mark|alex/i.test(v.name) && /^en/i.test(v.lang)) || vs.find(v => /^en[-_]GB$/i.test(v.lang) && !/female/i.test(v.name)) || vs.find(v => /^en/i.test(v.lang)) || vs[0] || null;
  }
  if ('speechSynthesis' in window) { preferredVoice = pickVoice(); window.speechSynthesis.onvoiceschanged = () => { preferredVoice = pickVoice(); }; }

  function stopSpeaking() {
    speakSeq++;
    isSpeaking = false;
    if (activeAudio) { activeAudio.pause(); activeAudio = null; }
    if (currentUrl) { URL.revokeObjectURL(currentUrl); currentUrl = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (!isListening) onStatus('idle');
  }

  function browserSpeak(clean, onDone) {
    if (!('speechSynthesis' in window)) { isSpeaking = false; onStatus('idle'); if (onDone) onDone(); return; }
    setTimeout(() => {
      const u = new SpeechSynthesisUtterance(clean);
      if (!preferredVoice) preferredVoice = pickVoice();
      if (preferredVoice) u.voice = preferredVoice;
      u.lang = preferredVoice ? preferredVoice.lang : 'en-GB';
      u.rate = 1.0; u.pitch = 0.94;
      const done = () => { isSpeaking = false; onStatus('idle'); if (onDone) onDone(); };
      u.onend = done; u.onerror = done;
      window.speechSynthesis.speak(u);
    }, 45);
  }

  async function speak(text, onDone) {
    const clean = (text || '').trim();
    if (IS_MUTED || speakerMuted || !audioUnlocked || !clean) {
      if ((IS_MUTED || speakerMuted) && clean) onStatus('idle', IS_MUTED ? 'muted (?mute=1)' : 'voice muted');
      if (onDone) onDone();
      return;
    }
    stopSpeaking();
    const mySeq = ++speakSeq;
    isSpeaking = true;
    onStatus('speaking', 'en-GB-RyanNeural');
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean }) });
      if (r.status === 200) {
        const blob = await r.blob();
        if (mySeq !== speakSeq || !isSpeaking) return;
        currentUrl = URL.createObjectURL(blob);
        activeAudio = new Audio(currentUrl);
        activeAudio.onended = () => { stopSpeaking(); if (onDone) onDone(); };
        activeAudio.onerror = () => { stopSpeaking(); browserSpeak(clean, onDone); };
        await activeAudio.play();
        return;
      }
    } catch (e) {}
    if (mySeq !== speakSeq || !isSpeaking) return;
    browserSpeak(clean, onDone);
  }

  function cleanupVad() {
    if (vadTimer) { clearInterval(vadTimer); vadTimer = null; }
    if (audioCtx) { try { audioCtx.close(); } catch (e) {} audioCtx = null; }
  }

  function blobToBase64(blob) {
    return new Promise((res, rej) => {
      const rd = new FileReader();
      rd.onloadend = () => res(String(rd.result).split(',')[1] || '');
      rd.onerror = rej; rd.readAsDataURL(blob);
    });
  }

  let cancelNext = false, hasSpoken = false;

  function finishListening(sendIt) {
    isListening = false; cleanupVad(); cancelNext = !sendIt;
    if (recorder && recorder.state !== 'inactive') {
      if (sendIt) onStatus('thinking', 'transcribing…');
      else onStatus('idle', 'paused');
      try { recorder.stop(); } catch (e) {}
    } else onStatus('idle');
  }

  async function toggleListening() {
    audioUnlocked = true;
    if (isListening) { finishListening(true); return false; }
    stopSpeaking();
    try {
      if (!mediaStream || !mediaStream.active) {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      }
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' :
                   (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4');
      chunks = []; cancelNext = false; hasSpoken = false;
      recorder = new MediaRecorder(mediaStream, { mimeType: mime });
      recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = async () => {
        cleanupVad();
        if (cancelNext) return;
        const blob = new Blob(chunks, { type: mime.split(';')[0] });
        if (blob.size < 1000) { onStatus('idle', 'too short'); return; }
        try {
          const b64 = await blobToBase64(blob);
          const r = await (await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio_b64: b64, mime_type: mime.split(';')[0] }) })).json();
          const text = (r.text || '').trim();
          if (!text) { onStatus('idle', r.error ? ('stt: ' + String(r.error).slice(0, 45)) : 'heard silence'); return; }
          onStatus('thinking'); onDispatch(text);
        } catch (err) { onStatus('idle', 'stt error'); }
      };

      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaStreamSource(mediaStream);
      const analyser = audioCtx.createAnalyser(); analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const startedAt = Date.now(); let lastSpeechAt = startedAt;

      recorder.start();
      isListening = true;
      onStatus('listening', 'speak now…');

      vadTimer = setInterval(() => {
        if (!isListening) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        const now = Date.now();
        if (rms > 0.005) { hasSpoken = true; lastSpeechAt = now; onStatus('listening', 'hearing you…'); }
        else if (hasSpoken && (now - lastSpeechAt >= FINISH_MS)) { finishListening(true); }
        else if (!hasSpoken && (now - startedAt >= 8000)) { finishListening(false); }
      }, 80);
      return true;
    } catch (e) {
      isListening = false; cleanupVad();
      onStatus('idle', 'mic blocked or unavailable');
      return false;
    }
  }

  window.JarvisVoice = {
    FINISH_MS, isMuted: () => IS_MUTED || speakerMuted, isListening: () => isListening,
    setSpeakerMuted: (m) => { speakerMuted = !!m; if (speakerMuted) stopSpeaking(); },
    init: (cbs) => { onStatus = cbs.onStatus || onStatus; onDispatch = cbs.onDispatch || onDispatch; if (IS_MUTED) onStatus('idle', 'muted (?mute=1)'); },
    speak, stopSpeaking, toggleListening, setStatus: (s, d = '') => onStatus(s, d),
  };
})();
