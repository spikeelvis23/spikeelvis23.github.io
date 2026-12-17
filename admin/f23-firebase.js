/* Foundry 23 · kirumira.com/admin
   Front door + plugs. Only the owner's Google account gets in; the database rules
   (firestore.rules) enforce the same thing on Google's side, so the lock holds
   even if someone copies this page. No passwords or keys live here: the Firebase
   web config is a public project ID, not a secret. */
(() => {
  const OWNER = '23venturesmedia@gmail.com';
  const SCOPES = ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly'];
  const TOKEN_KEY = 'f23-gtoken';
  const cfg = window.F23_FIREBASE || {};
  const configured = !!(cfg.apiKey && cfg.projectId && !String(cfg.apiKey).includes('PASTE'));

  /* ---------- front door ---------- */
  const gate = document.createElement('div');
  gate.id = 'gate';
  gate.innerHTML = `<div class="gatebox"><div class="brand">FOUNDRY <b>23</b></div><p class="muted" id="gmsg">Checking who you are…</p><button class="btn" id="gbtn" hidden>Sign in with Google</button><p class="red" id="gerr" role="alert"></p></div>`;
  document.body.appendChild(gate);
  const gmsg = gate.querySelector('#gmsg'), gbtn = gate.querySelector('#gbtn'), gerr = gate.querySelector('#gerr');
  const showDoor = (msg, err = '') => { gate.hidden = false; gmsg.textContent = msg; gerr.textContent = err; gbtn.hidden = !configured; };

  if (!configured) { showDoor('This page is not hooked up to Firebase yet.'); window.F23 = { ready: () => new Promise(() => {}) }; return; }

  firebase.initializeApp(cfg);
  const auth = firebase.auth();
  const provider = new firebase.auth.GoogleAuthProvider();
  SCOPES.forEach((s) => provider.addScope(s));
  provider.setCustomParameters({ login_hint: OWNER, prompt: 'select_account' });

  /* Gmail access token from the Google sign-in (lasts about an hour) */
  const keepToken = (result) => {
    const t = result?.credential?.accessToken;
    if (t) try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ t, exp: Date.now() + 55 * 60e3 })); } catch {}
  };
  const token = () => { try { const v = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); return v && v.exp > Date.now() ? v.t : ''; } catch { return ''; } };
  const popupThenRedirect = async (fn) => {
    try { return await fn('popup'); }
    catch (e) { if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') return fn('redirect'); throw e; }
  };

  gbtn.onclick = async () => {
    gerr.textContent = '';
    try { keepToken(await popupThenRedirect((how) => (how === 'popup' ? auth.signInWithPopup(provider) : auth.signInWithRedirect(provider)))); }
    catch (e) { if (e?.code !== 'auth/popup-closed-by-user') gerr.textContent = 'Sign-in did not finish. Try again. (' + (e?.code || 'error') + ')'; }
  };
  auth.getRedirectResult().then(keepToken).catch(() => {});

  let resolveReady;
  const ready = new Promise((r) => (resolveReady = r));
  auth.onAuthStateChanged(async (user) => {
    if (!user) return showDoor('Owner sign-in only.');
    if ((user.email || '').toLowerCase() !== OWNER || !user.emailVerified) {
      await auth.signOut();
      try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
      return showDoor('Owner sign-in only.', 'That Google account is not allowed in here.');
    }
    gate.hidden = true;
    resolveReady({ db: firebase.firestore(), mcp: gmail, user });
  });

  /* ---------- Gmail plug (same shape the app already uses) ---------- */
  const err = (code, message = '') => Object.assign(new Error(message || code), { code });
  async function freshToken() {
    let t = token();
    if (t) return t;
    // runs straight from the Approve tap, so the browser allows the Google window
    const r = await popupThenRedirect((how) => (how === 'popup' ? auth.currentUser.reauthenticateWithPopup(provider) : auth.currentUser.reauthenticateWithRedirect(provider)));
    keepToken(r);
    if (r?.user?.email?.toLowerCase() !== OWNER) throw err('needs_reauth');
    t = token();
    if (!t) throw err('needs_reauth');
    return t;
  }
  async function api(path, init = {}) {
    const t = await freshToken();
    let res;
    try { res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { ...init, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(init.headers || {}) } }); }
    catch { throw err('server_unavailable'); }
    if (res.status === 401) { try { sessionStorage.removeItem(TOKEN_KEY); } catch {} throw err('needs_reauth'); }
    if (res.status === 403) throw err('not_allowed');
    if (!res.ok) throw err('upstream_error');
    return res.json();
  }
  const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const header = (v) => String(v).replace(/[\r\n]+/g, ' ');
  const subj = (s) => (/^[\x20-\x7e]*$/.test(s) ? header(s) : '=?UTF-8?B?' + btoa(unescape(encodeURIComponent(header(s)))) + '?=');
  const gmail = {
    async callTool(_server, tool, input) {
      if (tool === 'send_message') {
        const to = (input.to || []).map(header).join(', ');
        const raw = [`From: ${OWNER}`, `To: ${to}`, `Subject: ${subj(input.subject || '')}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '', input.body || ''].join('\r\n');
        const p = await api('messages/send', { method: 'POST', body: JSON.stringify({ raw: b64url(raw) }) });
        return { payload: { id: p.id, threadId: p.threadId } };
      }
      if (tool === 'search_threads') {
        const p = await api('threads?maxResults=' + (input.pageSize || 3) + '&q=' + encodeURIComponent(input.query || ''));
        return { payload: { threads: p.threads || [] } };
      }
      throw err('tool_error', 'Unknown action');
    },
    async listTools() { return { servers: [{ server: 'Gmail f18a0933', authStatus: token() ? 'connected' : 'ready', tools: [] }] }; },
  };

  window.F23 = { ready: () => ready, signOut: async () => { try { sessionStorage.removeItem(TOKEN_KEY); } catch {} await auth.signOut(); location.reload(); } };
})();
