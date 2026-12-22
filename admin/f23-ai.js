/* Foundry 23 · AI plug for kirumira.com/admin
   Lets the agents talk using Spike's own Anthropic API key.
   The key is pasted in Settings and kept ONLY in this browser (localStorage).
   It is never written to GitHub or to the Firebase database.
   It gives the app the same `sample` shape the Claude version uses:
   sample(prompt, { onText, webSearch, modelTier }) -> { text, sources }
   sample.json(prompt, opts) -> parsed JSON
   sample.limits() -> { webSearch } */
(() => {
  const KEY = 'f23-ai-key';
  const MODELS = { quick: 'claude-haiku-5-5', default: 'claude-sonnet-5-6', complex: 'claude-opus-5-6' };
  let memKey = ''; // used only if this browser blocks storage
  const getKey = () => { try { return localStorage.getItem(KEY) || memKey; } catch { return memKey; } };
  const fail = (code, message) => Object.assign(new Error(message || code), { code });
  let searchOk = true; // turned off if the account refuses the web search tool

  async function call(prompt, opts = {}, useSearch = false) {
    const key = getKey();
    if (!key) throw fail('not_granted', 'No AI key saved');
    const stream = typeof opts.onText === 'function';
    const body = {
      model: MODELS[opts.modelTier] || MODELS.default,
      max_tokens: opts.maxTokens || 1500,
      messages: typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt,
      stream,
    };
    if (useSearch) body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }];
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: opts.signal,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify(body),
      });
    } catch { throw fail('upstream_error', 'Could not reach the AI'); }
    if (!res.ok) {
      let msg = ''; try { msg = (await res.json())?.error?.message || ''; } catch {}
      if (useSearch && res.status === 400 && /web_search|tool/i.test(msg)) { searchOk = false; return call(prompt, opts, false); }
      if (res.status === 401 || res.status === 403) throw fail('bad_key', msg);
      if (res.status === 429 || res.status === 529) throw fail('rate_limited', msg);
      if (res.status === 400 && /credit|billing/i.test(msg)) throw fail('no_credit', msg);
      throw fail('upstream_error', msg);
    }
    const sources = [], seen = new Set();
    const addSrc = (c) => { if (c && /^https:\/\//.test(c.url || '') && !seen.has(c.url)) { seen.add(c.url); sources.push({ url: c.url, title: c.title || c.url }); } };
    if (!stream) {
      const j = await res.json();
      const text = (j.content || []).filter((b) => b.type === 'text').map((b) => { (b.citations || []).forEach(addSrc); return b.text; }).join('');
      return { text, truncated: j.stop_reason === 'max_tokens', sources };
    }
    // streaming: read server-sent events and pass the growing text to onText
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '', text = '', stop = '';
    opts.onText({ text: 'Thinking...', delta: '' });
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { text += ev.delta.text; opts.onText({ text, delta: ev.delta.text }); }
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'citations_delta') addSrc(ev.delta.citation);
        if (ev.type === 'message_delta') stop = ev.delta?.stop_reason || stop;
        if (ev.type === 'error') throw fail(ev.error?.type === 'overloaded_error' ? 'rate_limited' : 'upstream_error', ev.error?.message);
      }
    }
    return { text, truncated: stop === 'max_tokens', sources };
  }

  function make() {
    if (!getKey()) return null;
    const sample = (prompt, opts = {}) => call(prompt, opts, !!opts.webSearch && searchOk);
    sample.json = async (prompt, opts = {}) => {
      const { text } = await call(String(prompt) + '\n\nReply with only the JSON, no other words.', { ...opts, onText: undefined }, !!opts.webSearch && searchOk);
      const m = text.match(/[\[{][\s\S]*[\]}]/);
      try { return JSON.parse(m ? m[0] : text); } catch { throw fail('upstream_error', 'The AI did not return JSON'); }
    };
    sample.limits = async () => ({ webSearch: searchOk, images: false });
    return sample;
  }

  window.F23AI = {
    make,
    hasKey: () => !!getKey(),
    save: (k) => { memKey = String(k).trim(); try { localStorage.setItem(KEY, memKey); } catch {} },
    clear: () => { memKey = ''; try { localStorage.removeItem(KEY); } catch {} },
  };
})();
