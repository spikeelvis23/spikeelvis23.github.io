// Music player in the village header: replaces the old ♪ town-speaker button (kept hidden so ui.js still finds it).
(() => {
  const sp = document.getElementById('speaker-btn');
  if (!sp || document.getElementById('music-bar')) return;
  const m = document.createElement('span'); m.id = 'music-bar';
  sp.style.display = 'none'; sp.after(m);
  if (window.Village && Village.speaker && Village.speaker.isPlaying && Village.speaker.isPlaying()) Village.speaker.toggle();
  const sc = document.createElement('script'); sc.src = '/js/music-bar.js'; document.body.appendChild(sc);
})();
(() => {
  let live = null;
  async function sync() {
    try {
      live = await (await fetch('/village/state')).json();
      const map = Object.fromEntries((live.villagers || []).map(v => [v.building, v]));
      const conn = (live.villagers || []).filter(v => v.connected).length;
      const tag = document.querySelector('.topbar .tag');
      if (tag) tag.textContent = `${conn}/6 connected · ${live.gathering === 'normal' ? 'Live town' : 'Meeting at ' + live.gathering}`;

      const panel = document.getElementById('panel');
      if (!panel || panel.classList.contains('hidden') || !Village.state?.selected) return;
      const b = Village.state.selected;
      if (b.id === 'townhall') {
        panel.querySelectorAll('.row').forEach(r => {
          const k = r.querySelector('.label')?.textContent?.toLowerCase();
          const v = r.querySelector('.value');
          if (!v) return;
          if (k === 'village status') v.textContent = `${conn} of 6 residents connected · ${live.gathering === 'normal' ? 'On duty' : 'Gathering at ' + live.gathering}`;
          if (k === 'morning meeting') v.textContent = live.latest_agenda ? `[${live.agenda_at}] ${live.latest_agenda}` : 'Ready — click Town Hall Agenda in Jarvis to run today’s briefing.';
        });
        panel.querySelectorAll('.dir-btn').forEach(btn => {
          const name = btn.querySelector('.dir-name')?.textContent;
          const hit = (live.villagers || []).find(x => x.name === name);
          const st = btn.querySelector('.dir-status');
          if (hit && st) { st.textContent = `${hit.status} · ${hit.lane.split(':')[0]}`; st.style.color = hit.connected ? '#7fd06a' : '#e83fa8'; }
        });
      } else if (map[b.id]) {
        const hit = map[b.id];
        panel.querySelectorAll('.row').forEach(r => {
          const k = r.querySelector('.label')?.textContent?.toLowerCase();
          const v = r.querySelector('.value');
          if (!v) return;
          if (k === 'status') v.textContent = hit.connected ? `${hit.status.toUpperCase()}${hit.task ? ': ' + hit.task : ''}` : 'Offline';
          if (k === 'agent') v.textContent = hit.lane;
        });
      }
    } catch (e) {}
  }
  setInterval(sync, 2500);
  window.addEventListener('click', () => setTimeout(sync, 60));
  sync();
})();
