/* SharpLine demo: answers the app's /api calls in the browser with sample data,
   so the real pages can be clicked through on a static site (no server needed). */
(() => {
  const KEY = 'apex_demo_state';
  const now = () => { const d = new Date(); return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const clock = () => new Date().toLocaleTimeString('en-US');
  const fresh = () => ({
    user: { email: 'demo@kirumira.com', is_admin: false, plan: 'pro', locked: false, billing_alert: '', days_left: 30, bankroll: 1000, total_won: 0, total_paid: 49.99, watched_wallets: [], bets: [
      { id: 1, ts: '12/15 18:20', market: 'Will the Fed cut rates at its next meeting?', side: 'NO', prob: 38, stake: 40, status: 'WON +$24.52' },
      { id: 2, ts: '12/16 09:05', market: 'Bitcoin above $100k on Jan 1?', side: 'YES', prob: 44, stake: 25, status: 'OPEN' } ] },
    bot: { enabled: true, bankroll: 1012.4, last_scan: '07:45:10 PM', picks: [
      { id: 11, ts: '12/16 19:45', market_id: 'k3', source: 'kalshi', market: 'Will US inflation (CPI) come in under 2.8% this month?', side: 'YES', prob: 52, stake: 31.2, score: 74, risk: 41, reason: 'Recent price data trending softer than the market is pricing.', status: 'OPEN' },
      { id: 12, ts: '12/15 14:10', market_id: 'p2', source: 'polymarket', market: 'Ethereum above $4,000 by end of month?', side: 'NO', prob: 61, stake: 25, score: 70, risk: 48, reason: 'Funding rates stretched; odds look too high.', status: 'WON +$15.98' } ],
      learnings: [{ ts: '12/15 14:10', outcome: 'WON +$15.98', lesson: 'Fade crowded crypto YES odds when funding rates run hot.' }] }
  });
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { return fresh(); } };
  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  try { if (!localStorage.getItem('apex_tok')) localStorage.setItem('apex_tok', 'demo-token'); } catch {}

  const M = (id, source, question, category, yes, vol) => ({ id, source, question, category, yes_prob: yes, no_prob: Math.round((100 - yes) * 10) / 10, volume24h: vol, slug: '', live_url: source === 'kalshi' ? 'https://kalshi.com' : 'https://polymarket.com' });
  const markets = [
    M('k1', 'kalshi', 'Will the Fed cut rates at its next meeting?', 'Politics & Macro', 38, 412000),
    M('k2', 'kalshi', 'Will US GDP growth beat 2% this quarter?', 'Politics & Macro', 57, 188000),
    M('k3', 'kalshi', 'Will US inflation (CPI) come in under 2.8% this month?', 'Politics & Macro', 52, 264000),
    M('p1', 'polymarket', 'Bitcoin above $100k on Jan 1?', 'Crypto', 44, 1950000),
    M('p2', 'polymarket', 'Ethereum above $4,000 by end of month?', 'Crypto', 39, 870000),
    M('p3', 'polymarket', 'Solana flips $250 before February?', 'Crypto', 27, 340000),
    M('p4', 'polymarket', 'Will the home team win the championship game?', 'Sports', 61, 720000),
    M('k4', 'kalshi', 'Will the season MVP be a guard?', 'Sports', 66, 95000),
    M('p5', 'polymarket', 'Will a new tariff package pass this year?', 'Politics & Macro', 31, 505000),
    M('p6', 'polymarket', 'Will the S&P 500 close the year higher?', 'Markets', 72, 610000),
    M('k5', 'kalshi', 'Will gas average under $3 by spring?', 'Markets', 48, 77000),
    M('p7', 'polymarket', 'XRP above $3 by March?', 'Crypto', 22, 290000)
  ];
  const coins = [
    ['bitcoin', 'BTC', 'Bitcoin', 97250, 1.8], ['ethereum', 'ETH', 'Ethereum', 3720, -2.4], ['solana', 'SOL', 'Solana', 214.6, 5.1], ['ripple', 'XRP', 'XRP', 2.31, -0.7],
    ['dogecoin', 'DOGE', 'Dogecoin', 0.38, -4.6], ['cardano', 'ADA', 'Cardano', 0.98, 0.9], ['avalanche-2', 'AVAX', 'Avalanche', 44.1, 3.2], ['chainlink', 'LINK', 'Chainlink', 24.7, 4.4]
  ].map(([id, symbol, name, price, chg24]) => ({ id, symbol, name, price, chg24, signal: chg24 <= -4 ? 'Dip Watch' : chg24 >= 4 ? 'Breakout' : 'DCA / Range' }));
  const reports = [
    { ticker: 'NVDA', date: '2026-12-15', rating: 'Buy', summary: 'Data-center demand still outrunning supply; valuation is the main risk.' },
    { ticker: 'TSLA', date: '2026-12-15', rating: 'Hold', summary: 'Delivery growth slowing; the story leans on software and energy.' },
    { ticker: 'COIN', date: '2026-12-14', rating: 'Buy', summary: 'Trading volume tracks crypto prices; strong quarter if the rally holds.' }
  ];
  const full = (t) => { const r = reports.find((x) => x.ticker === t); if (!r) return null; return { ...r, models: { analyst: 'sample', reviewer: 'sample' }, sections: [
    { title: 'Bull case', body: `Sample report for the SharpLine demo. The bull case for ${t} rests on growth outpacing what the price already assumes.` },
    { title: 'Bear case', body: 'Sample text. Valuation, competition and a slower economy are the main things that could go wrong.' },
    { title: 'Verdict', body: `${r.rating}. ${r.summary}` } ] }; };

  const analyzeMath = (market, mp, tp, bankroll) => {
    mp = Math.max(2, Math.min(98, +mp)) / 100; tp = Math.max(2, Math.min(98, +tp)) / 100;
    const side = tp >= mp ? 'YES' : 'NO'; const [p, price] = side === 'YES' ? [tp, mp] : [1 - tp, 1 - mp];
    const dec = 1 / price, b = (1 - price) / price, edge = Math.round((p - price) * 1000) / 10, ev = Math.round((p * dec - 1) * 1000) / 10;
    const hk = Math.round(Math.min(10, Math.max(0, (b * p - (1 - p)) / b) * 50) * 10) / 10, stake = (bankroll * hk / 100).toFixed(2);
    const verdict = edge >= 4 ? `LEAN ${side}` : 'PASS (Edge < 4%)';
    return `Market: ${market}\nBest Side: ${side} @ ${Math.round(price * 1000) / 10}c (${dec.toFixed(2)}x)\nEdge: +${edge}% | Expected ROI: ${ev >= 0 ? '+' : ''}${ev.toFixed(1)}%\nHalf-Kelly (<=10%): ${hk}% = $${stake}\nVerdict: ${verdict}\n\n(Demo: the live app adds an AI news brief here.)`;
  };

  const routes = {
    'GET /api/public-config': () => ({ settings: { brand: 'SHARPLINE', sub_price: 49.99, banner_note: 'Live Market Edge & Kelly Terminal', mascot_name: 'Volt', mascot_tip: 'Demo mode: sample markets, real math.', accent: '#00e676', stripe_url: '', cashtag: '' }, ads: [], affiliates: [
      { id: 'polymarket', name: 'Polymarket', base_url: 'https://polymarket.com', ref_param: 'via', ref_code: '', promo: 'Trade live event odds directly', active: true },
      { id: 'kalshi', name: 'Kalshi', base_url: 'https://kalshi.com', ref_param: 'r', ref_code: '', promo: 'US CFTC-regulated event contracts', active: true },
      { id: 'coinbase', name: 'Coinbase', base_url: 'https://www.coinbase.com/join', ref_param: 'ref', ref_code: '', promo: 'Buy/stake crypto + USDC rewards', active: true } ], demo_pay: true, stripe_url: '' }),
    'GET /api/me': () => ({ user: S.user, payments: [{ ts: '12/01 10:00', amount: 49.99, note: 'Demo monthly payment' }] }),
    'GET /api/feeds': () => ({ markets, crypto: { bitcoin: { usd: 97250, usd_24h_change: 1.8 }, ethereum: { usd: 3720, usd_24h_change: -2.4 }, solana: { usd: 214.6, usd_24h_change: 5.1 } }, updated: clock() }),
    'GET /api/bot/state': () => ({ ...S.bot, locked_preview: false, pick_count: S.bot.picks.length }),
    'GET /api/crypto/coins': () => ({ coins }),
    'GET /api/research': () => ({ updated: '2026-12-15', reports }),
    'GET /api/health': () => ({ ok: true, service: 'sharpline-demo' }),
    'POST /api/register': () => ({ ok: true, token: 'demo-token', user: S.user }),
    'POST /api/login': () => ({ ok: true, token: 'demo-token', user: S.user }),
    'POST /api/upgrade': () => ({ ok: true, user: S.user }),
    'POST /api/account/pay': () => ({ ok: true, user: S.user, payments: [] }),
    'POST /api/account/wallet': (b) => { const a = Math.max(0, +b.amount || 0); if (!a) return { ok: false, error: 'Enter an amount above $0.' }; if (b.kind === 'withdraw' && a > S.user.bankroll) return { ok: false, error: 'Not enough paper balance.' }; S.user.bankroll = Math.round((S.user.bankroll + (b.kind === 'withdraw' ? -a : a)) * 100) / 100; save(); return { ok: true, user: S.user }; },
    'POST /api/bet': (b) => { const st = Math.max(1, Math.min(+b.stake || 25, S.user.bankroll)); S.user.bankroll = Math.round((S.user.bankroll - st) * 100) / 100; S.user.bets.unshift({ id: Date.now(), ts: now(), market: String(b.market || '').slice(0, 100), side: b.side || 'YES', prob: +b.prob || 50, stake: Math.round(st * 100) / 100, status: 'OPEN' }); save(); return { ok: true, user: S.user }; },
    'POST /api/settle': (b) => { const x = S.user.bets.find((y) => y.id === b.id && y.status === 'OPEN'); if (x) { const odds = x.side === 'YES' ? 100 / x.prob : 100 / (100 - x.prob); if (b.outcome === 'WON') { const pay = Math.round(x.stake * odds * 100) / 100; S.user.bankroll = Math.round((S.user.bankroll + pay) * 100) / 100; x.status = `WON +$${(pay - x.stake).toFixed(2)}`; } else x.status = `LOST -$${x.stake}`; save(); } return { ok: true, user: S.user }; },
    'POST /api/analyze': (b) => ({ ok: true, analysis: analyzeMath(b.market || '', b.mp ?? 50, b.tp ?? 50, S.user.bankroll) }),
    'POST /api/bot/toggle': () => { S.bot.enabled = !S.bot.enabled; save(); return routes['GET /api/bot/state'](); },
    'POST /api/bot/scan': () => { const open = new Set(S.bot.picks.filter((p) => p.status === 'OPEN').map((p) => p.market_id)); const mk = markets.find((m) => !open.has(m.id) && m.volume24h >= 5000); if (mk && S.bot.bankroll >= 25) { const side = mk.yes_prob < 50 ? 'YES' : 'NO', pr = side === 'YES' ? mk.yes_prob : 100 - mk.yes_prob, stake = Math.round(Math.max(10, S.bot.bankroll * 0.03) * 100) / 100; S.bot.bankroll = Math.round((S.bot.bankroll - stake) * 100) / 100; S.bot.picks.unshift({ id: Date.now(), ts: now(), market_id: mk.id, source: mk.source, market: mk.question, side, prob: pr, stake, score: 71, risk: 44, reason: 'Sample pick: odds look off versus recent news (demo).', status: 'OPEN' }); } S.bot.last_scan = clock(); save(); return { ok: true, added: mk ? 1 : 0, state: routes['GET /api/bot/state']() }; },
    'POST /api/bot/settle': (b) => { const pk = S.bot.picks.find((p) => p.id === b.id && p.status === 'OPEN'); if (pk) { if (String(b.outcome).toUpperCase() === 'WON') { const pay = Math.round(pk.stake * 100 / Math.max(5, pk.prob) * 100) / 100; S.bot.bankroll = Math.round((S.bot.bankroll + pay) * 100) / 100; pk.status = `WON +$${(pay - pk.stake).toFixed(2)}`; } else pk.status = `LOST -$${pk.stake}`; S.bot.learnings.unshift({ ts: now(), outcome: pk.status, lesson: `${pk.status.startsWith('WON') ? 'Keep' : 'Tighten'} filter on ${pk.source} (${pk.status}).` }); save(); } return routes['GET /api/bot/state'](); },
    'POST /api/crypto/analyze': () => ({ ok: true, analysis: coins.slice(0, 6).map((c) => `- ${c.symbol}: $${c.price} (${c.chg24 >= 0 ? '+' : ''}${c.chg24.toFixed(2)}%) [${c.signal}]`).join('\n') + '\n\n(Demo: the live app adds an AI crypto brief here.)' }),
    'POST /api/crypto/wallet-check': (b) => { const a = String(b.address || '').trim(); if (/^0x[a-fA-F0-9]{40}$/.test(a)) return { ok: true, chain: 'Ethereum', address: a, holdings: [{ asset: 'ETH', amount: 1.25, usd: Math.round(1.25 * 3720 * 100) / 100 }] }; if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return { ok: true, chain: 'Solana', address: a, holdings: [{ asset: 'SOL', amount: 18.4, usd: Math.round(18.4 * 214.6 * 100) / 100 }] }; return { ok: false, error: 'Enter a valid public 0x ETH or Solana address.' }; },
    'POST /api/crypto/wallet-save': (b) => { S.user.watched_wallets = (b.wallets || []).slice(0, 10); save(); return { ok: true }; },
    'POST /api/ads/click': () => ({ ok: true }),
    'POST /api/affiliates/click': () => ({ ok: true })
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = (input, opts = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const path = new URL(url, location.href).pathname.replace(/^.*?(\/api\/)/, '/api/');
    if (!path.startsWith('/api/')) return realFetch(input, opts);
    const method = (opts.method || 'GET').toUpperCase();
    let body = {}; try { body = opts.body ? JSON.parse(opts.body) : {}; } catch {}
    let data;
    if (method === 'GET' && path.startsWith('/api/research/')) { const r = full(decodeURIComponent(path.slice(14)).toUpperCase()); data = r ? { ok: true, report: r } : { ok: false, error: 'Report not found.' }; }
    else { const h = routes[`${method} ${path}`]; data = h ? h(body) : { ok: false, error: 'Not available in the demo.' }; }
    return new Promise((res) => setTimeout(() => res(new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })), 180));
  };

  const banner = () => {
    const b = document.createElement('div');
    b.setAttribute('role', 'note');
    b.style.cssText = 'position:sticky;top:0;z-index:9999;background:#00e676;color:#06140b;font:600 13px/1.4 system-ui,sans-serif;text-align:center;padding:8px 12px';
    b.textContent = 'Demo mode: sample markets and prices, real SharpLine math. Nothing here is live data or financial advice. ';
    const r = document.createElement('button');
    r.type = 'button'; r.textContent = 'Reset demo';
    r.style.cssText = 'margin-left:8px;border:1px solid #06140b;background:transparent;color:inherit;border-radius:6px;padding:2px 8px;cursor:pointer;font:inherit';
    r.addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch {} location.reload(); });
    b.append(r);
    document.body.prepend(b);
  };
  if (document.body) banner(); else document.addEventListener('DOMContentLoaded', banner);
})();
