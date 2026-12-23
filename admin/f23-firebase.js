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
  const showDoor = (msg, err = '') => { gate.hidden = false; gmsg.textContent = msg; if (err || !gerr.textContent.startsWith('Sign-in did not finish')) gerr.textContent = err; gbtn.hidden = !configured; };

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

  /* Plain-language reasons for the sign-in errors we can expect */
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const why = (code) => ({
    'auth/web-storage-unsupported': 'This browser is blocking the storage Google sign-in needs.',
    'auth/network-request-failed': 'The connection dropped. Check your internet and try again.',
    'auth/unauthorized-domain': 'This web address is not on Firebase\u2019s allowed list.',
    'auth/popup-blocked': 'The browser blocked the Google window.',
    'auth/missing-initial-state': 'The browser lost track of the sign-in on the way back from Google.',
    'auth/internal-error': 'Google sign-in hit an error on the way back.',
  }[code] || '');
  const fail = (e) => {
    const code = e?.code || 'error';
    const tip = standalone
      ? ' Open kirumira.com/admin in Chrome or Safari (not the home-screen app) and sign in there.'
      : ' Try Chrome on a computer, not a private window.';
    gerr.textContent = 'Sign-in did not finish. ' + (why(code) || '') + tip + ' (' + code + ')';
    gbtn.hidden = false;
  };

  gbtn.onclick = async () => {
    gerr.textContent = '';
    gmsg.textContent = 'Opening Google\u2026';
    try { keepToken(await popupThenRedirect((how) => (how === 'popup' ? auth.signInWithPopup(provider) : auth.signInWithRedirect(provider)))); }
    catch (e) { gmsg.textContent = 'Owner sign-in only.'; if (e?.code !== 'auth/popup-closed-by-user' && e?.code !== 'auth/cancelled-popup-request') fail(e); }
  };
  auth.getRedirectResult().then(keepToken).catch(fail);
  /* Never leave the door stuck on "Checking who you are" */
  setTimeout(() => { if (!gate.hidden && gmsg.textContent.startsWith('Checking')) showDoor('Owner sign-in only.', 'Sign-in is taking too long. Tap the button to try again.'); }, 12000);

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
