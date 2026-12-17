// 23VM Social Hub: saves to this computer (localStorage)
{
  const $ = (s) => document.querySelector(s);

  const STEPS = ['Account created', 'Profile photo (23 logo)', 'Bio pasted', 'Link in bio added', 'Business / pro account turned on', 'First post up'];
  const DEFAULTS = [
    {id:'x', name:'X', color:'#111111', letter:'X', url:'https://x.com/i/flow/signup', profile:'https://x.com/',
     tip:'Pin your best post to the top of your profile.'},
    {id:'instagram', name:'Instagram', color:'#c13584', letter:'IG', url:'https://www.instagram.com/accounts/emailsignup/', profile:'https://www.instagram.com/',
     tip:'Switch to a Professional account in Settings to see stats and add a contact button.'},
    {id:'tiktok', name:'TikTok', color:'#25f4ee', letter:'TT', url:'https://www.tiktok.com/signup', profile:'https://www.tiktok.com/@',
     tip:'Turn on a Business account to add a website link sooner. Post your clips here first.'},
    {id:'facebook', name:'Facebook Page', color:'#1877f2', letter:'FB', url:'https://www.facebook.com/pages/create', profile:'https://www.facebook.com/',
     tip:'A Page needs your personal Facebook login first. Then link the Page to Instagram in Meta Business Suite.'}
  ];

  const KEY = 'hub23';
  const FRESH = {brand:'23 Ventures Media', handle:'23venturesmedia', bio:'23 Ventures Media · hip-hop, fashion and diaspora stories · Eugene, OR · new drops weekly', platforms:[]};
  let data = FRESH;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && Array.isArray(saved.platforms)) data = saved;
  } catch {}
  DEFAULTS.forEach((d) => {
    if (!data.platforms.find((p) => p.id === d.id)) data.platforms.push({...d, handle:'', email:'', link:'', notes:'', done:[]});
  });

  const setSave = (m) => { $('#save').textContent = m; };
  setSave('Saves automatically on this computer.');
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 1800); };
  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg); } catch { toast('Copy blocked, select it by hand'); } };
  const safeUrl = (u) => /^https:\/\//i.test(u || '') ? u : '';

  let timer;
  const persist = () => {
    clearTimeout(timer);
    setSave('Saving…');
    timer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(data)); setSave('Saved on this computer.'); }
      catch { setSave('Could not save. Use Copy backup to keep your work.'); }
    }, 400);
  };

  const ideas = () => [data.handle, '23venturesmedia', '23vmedia', 'the23media', '23ventures.media', 'twothreemedia'].filter((v, i, a) => v && a.indexOf(v) === i);

  const renderTop = () => {
    $('#ideas').replaceChildren(...ideas().map((h) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip' + (h === data.handle ? ' on' : ''); b.textContent = '@' + h;
      b.addEventListener('click', () => { data.handle = h; renderTop(); renderCards(); persist(); });
      return b;
    }));
    $('#bio').value = data.bio || '';
    const live = data.platforms.filter((p) => p.done.length === STEPS.length).length;
    const total = data.platforms.length * STEPS.length;
    const doneSteps = data.platforms.reduce((n, p) => n + p.done.length, 0);
    const pct = total ? Math.round(doneSteps / total * 100) : 0;
    $('#pct').textContent = pct + '%';
    $('#live').textContent = `${live} of ${data.platforms.length} live`;
    $('#ring').setAttribute('stroke-dashoffset', String(264 - 264 * pct / 100));
  };

  const field = (labelText, value, onInput, opts = {}) => {
    const l = document.createElement('label');
    if (opts.full) l.className = 'full';
    l.append(labelText);
    const el = document.createElement(opts.area ? 'textarea' : 'input');
    if (!opts.area) el.type = opts.type || 'text';
    el.value = value || ''; if (opts.ph) el.placeholder = opts.ph;
    el.addEventListener('input', () => { onInput(el.value.trim()); persist(); });
    l.append(el);
    return l;
  };

  const renderCards = () => {
    $('#cards').replaceChildren(...data.platforms.map((p, idx) => {
      const card = document.createElement('article'); card.className = 'card';

      const top = document.createElement('div'); top.className = 'top';
      const logo = document.createElement('div'); logo.className = 'logo';
      logo.style.background = p.color || '#d4a72c'; logo.textContent = p.letter || p.name.slice(0, 2).toUpperCase();
      if (p.id === 'tiktok') logo.style.color = '#0a0a0a';
      const g = document.createElement('div'); g.className = 'grow';
      const h = document.createElement('h3'); h.textContent = p.name;
      const sub = document.createElement('div'); sub.className = 'muted mono'; sub.style.fontSize = '14px';
      sub.textContent = p.handle ? '@' + p.handle.replace(/^@/, '') : 'No handle saved yet';
      g.append(h, sub);
      const st = document.createElement('span');
      const isLive = p.done.length === STEPS.length;
      st.className = 'status' + (isLive ? ' done' : '');
      st.textContent = isLive ? 'Live' : p.done.length ? `${p.done.length}/${STEPS.length}` : 'Not started';
      top.append(logo, g, st);

      const bar = document.createElement('div'); bar.className = 'bar';
      const fill = document.createElement('i'); fill.style.width = (p.done.length / STEPS.length * 100) + '%'; bar.append(fill);

      const btns = document.createElement('div'); btns.className = 'btns';
      const make = document.createElement('a'); make.className = 'btn solid'; make.textContent = 'Create account';
      make.href = safeUrl(p.url) || '#'; make.target = '_blank'; make.rel = 'noopener';
      const prof = document.createElement('a'); prof.className = 'btn'; prof.textContent = 'Open my profile';
      const link = safeUrl(p.link) || (p.handle && p.profile ? p.profile + p.handle.replace(/^@/, '') : '');
      if (link) { prof.href = link; prof.target = '_blank'; prof.rel = 'noopener'; } else prof.setAttribute('aria-disabled', 'true');
      const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'btn'; cp.textContent = 'Copy handle';
      cp.addEventListener('click', () => copy(p.handle || data.handle, 'Handle copied'));
      btns.append(make, prof, cp);

      const f = document.createElement('div'); f.className = 'fields';
      f.append(
        field('Handle you got', p.handle, (v) => { p.handle = v.replace(/^@/, ''); sub.textContent = p.handle ? '@' + p.handle : 'No handle saved yet'; }, {ph: data.handle}),
        field('Email used to sign up', p.email, (v) => { p.email = v; }, {type:'email', ph:'you@email.com'}),
        field('Profile link', p.link, (v) => { p.link = v; }, {full:true, ph:(p.profile || 'https://') + (data.handle || '')}),
        field('Notes', p.notes, (v) => { p.notes = v; }, {full:true, area:true, ph:p.tip || 'Anything to remember'})
      );

      const ul = document.createElement('ul'); ul.className = 'checks';
      STEPS.forEach((s) => {
        const li = document.createElement('li'); const l = document.createElement('label');
        const c = document.createElement('input'); c.type = 'checkbox'; c.checked = p.done.includes(s);
        c.addEventListener('change', () => {
          p.done = c.checked ? [...new Set([...p.done, s])] : p.done.filter((x) => x !== s);
          renderTop(); renderCards(); persist();
        });
        l.append(c, s); li.append(l); ul.append(li);
      });

      const tip = document.createElement('p'); tip.className = 'muted'; tip.style.cssText = 'margin:0;font-size:14px';
      tip.textContent = p.tip || '';

      card.append(top, bar, btns, f, ul, tip);
      if (!DEFAULTS.find((d) => d.id === p.id)) {
        const del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = 'Remove ' + p.name;
        del.addEventListener('click', () => { data.platforms.splice(idx, 1); renderTop(); renderCards(); persist(); });
        card.append(del);
      }
      return card;
    }));
  };

  $('#bio').addEventListener('input', (e) => { data.bio = e.target.value; persist(); });
  $('#copyBio').addEventListener('click', () => copy(data.bio || '', 'Bio copied'));
  $('#copyHandle').addEventListener('click', () => copy(data.handle || '', 'Handle copied'));
  $('#addBtn').addEventListener('click', () => {
    const name = $('#newName').value.trim(); const url = $('#newUrl').value.trim();
    if (!name) { toast('Give the platform a name'); return; }
    if (url && !safeUrl(url)) { toast('Link must start with https://'); return; }
    data.platforms.push({id:'c' + Date.now(), name, color:'#d4a72c', letter:name.slice(0, 2).toUpperCase(), url, profile:'', handle:'', email:'', link:'', notes:'', done:[], tip:''});
    $('#newName').value = ''; $('#newUrl').value = '';
    renderTop(); renderCards(); persist();
  });
  $('#exp').addEventListener('click', () => copy(JSON.stringify(data, null, 2), 'Backup copied'));
  $('#impBtn').addEventListener('click', () => {
    try {
      const d = JSON.parse($('#imp').value);
      if (!Array.isArray(d.platforms)) throw new Error();
      d.platforms.forEach((p) => { p.done = Array.isArray(p.done) ? p.done : []; });
      data = d; renderTop(); renderCards(); persist(); toast('Restored');
    } catch { toast('That backup could not be read'); }
  });

  renderTop(); renderCards();
}
