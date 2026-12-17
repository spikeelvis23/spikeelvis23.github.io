/* SweepGuard demo: a stand-in for Chrome's extension APIs so the real dashboard runs on a normal web page.
   Sample laptop: 8 GB memory, 4 cores, 14 tabs, 6 extensions. Nothing on the visitor's computer is read or changed. */
(() => {
  if (window.chrome && window.chrome.management) return; // running as the real extension
  const LS = 'sg_demo_';
  const read = (area) => { try { return JSON.parse(localStorage.getItem(LS + area) || '{}'); } catch { return {}; } };
  const write = (area, o) => { try { localStorage.setItem(LS + area, JSON.stringify(o)); } catch {} };
  const listeners = [];
  const area = (name) => ({
    get: async (k) => { const all = read(name); if (k == null) return all; if (typeof k === 'string') return { [k]: all[k] }; if (Array.isArray(k)) return Object.fromEntries(k.map((x) => [x, all[x]])); return Object.fromEntries(Object.entries(k).map(([x, d]) => [x, all[x] ?? d])); },
    set: async (o) => { const all = { ...read(name), ...o }; write(name, all); listeners.forEach((f) => { try { f(Object.fromEntries(Object.keys(o).map((x) => [x, { newValue: o[x] }])), name); } catch {} }); },
    remove: async (k) => { const all = read(name); [].concat(k).forEach((x) => delete all[x]); write(name, all); },
    clear: async () => write(name, {}),
  });
  const evt = () => ({ addListener() {}, removeListener() {}, hasListener: () => false });
  const ext = (id, name, perms, hosts, extra = {}) => ({ id, name, shortName: name, enabled: true, type: 'extension', installType: 'normal', mayDisable: true, version: '1.0.0', permissions: perms, hostPermissions: hosts, description: '', icons: [], ...extra });
  let exts = [
    ext('aaaacouponfinderproaaaaaaaaaaaaa', 'Coupon Finder Pro', ['tabs', 'cookies', 'webRequest', 'storage', 'scripting'], ['<all_urls>']),
    ext('bbbbquickpdfconverterbbbbbbbbbbb', 'Quick PDF Converter', ['downloads', 'history', 'tabs'], ['<all_urls>']),
    ext('ccccgrammarhelpercccccccccccccccc', 'Grammar Helper', ['storage', 'contextMenus'], ['https://*/*']),
    ext('ddddcolorpickerddddddddddddddddd', 'Color Picker', ['activeTab', 'storage'], []),
    ext('ghbmnnjooekpmoecnnnilnnbdlolhkhi', 'Google Docs Offline', ['storage', 'unlimitedStorage'], ['https://docs.google.com/*']),
    ext('eimadpbcbfnmbkopoojfekhnkhdbieeh', 'Dark Reader', ['storage', 'tabs', 'scripting'], ['<all_urls>']),
  ];
  const tabs = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, windowId: 1, index: i, active: i === 0, pinned: i < 1, audible: i === 3, discarded: i > 10, frozen: false, url: ['https://mail.google.com/', 'https://docs.google.com/', 'https://www.youtube.com/', 'https://open.spotify.com/', 'https://github.com/', 'https://www.indeed.com/', 'https://claude.ai/', 'https://news.ycombinator.com/', 'https://www.reddit.com/', 'https://shopify.com/', 'https://canva.com/', 'https://maps.google.com/', 'https://weather.com/', 'https://espn.com/'][i], title: `Tab ${i + 1}`, lastAccessed: Date.now() - i * 600000 }));
  let cpuTick = 0;
  const cpu = () => { cpuTick++; return { numOfProcessors: 4, archName: 'x86_64', modelName: 'Intel Celeron N4500 (sample)', features: [], processors: Array.from({ length: 4 }, (_, i) => ({ usage: { kernel: 0, user: 0, idle: 100000 + cpuTick * (700 + i * 40), total: 100000 + cpuTick * 1000 } })) }; };
  const setting = (value) => { let v = value; return { get: async () => ({ value: v, levelOfControl: 'controllable_by_this_extension' }), set: async ({ value }) => { v = value; }, clear: async () => { v = value; }, onChange: evt() }; };
  window.chrome = {
    runtime: { id: 'sweepguarddemo', getURL: (p) => p, getManifest: () => ({ version: '1.2.0', name: 'SweepGuard' }), sendMessage: async () => ({ ok: true }), onMessage: evt(), onMessageExternal: evt(), onStartup: evt(), onInstalled: evt(), lastError: undefined, getContexts: async () => [] },
    storage: { local: area('local'), sync: area('sync'), session: area('session'), onChanged: { addListener: (f) => listeners.push(f), removeListener() {} } },
    system: { memory: { getInfo: async () => ({ capacity: 8 * 1024 ** 3, availableCapacity: 2.6 * 1024 ** 3 }) }, cpu: { getInfo: async () => cpu() } },
    tabs: { query: async () => tabs.map((t) => ({ ...t })), discard: async (id) => { const t = tabs.find((x) => x.id === id); if (t) t.discarded = true; return t; }, create: async ({ url }) => { if (/^https:\/\//.test(url || '')) window.open(url, '_blank', 'noopener'); return {}; }, update: async () => ({}), onUpdated: evt() },
    windows: { update: async () => ({}), create: async () => ({}) },
    browsingData: { remove: async () => {} },
    management: { getAll: async () => exts.map((e) => ({ ...e })), getSelf: async () => ext('sweepguarddemo', 'SweepGuard', [], []), setEnabled: async (id, on) => { const e = exts.find((x) => x.id === id); if (e) e.enabled = on; }, uninstall: async (id) => { if (confirm('Demo: remove this sample extension?')) exts = exts.filter((x) => x.id !== id); }, onUninstalled: evt(), onInstalled: evt() },
    privacy: {
      network: { networkPredictionEnabled: setting(true), webRTCIPHandlingPolicy: setting('default') },
      services: { safeBrowsingEnabled: setting(true) },
      websites: { adMeasurementEnabled: setting(true), fledgeEnabled: setting(true), hyperlinkAuditingEnabled: setting(true), thirdPartyCookiesAllowed: setting(true), topicsEnabled: setting(true) },
    },
    proxy: { settings: { get: async () => ({ value: { mode: 'system' }, levelOfControl: 'controllable_by_this_extension' }), set: async () => {}, clear: async () => {} } },
    permissions: { request: async () => true, contains: async () => true, onAdded: evt(), onRemoved: evt() },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    notifications: { create: async () => '', clear: async () => true },
    alarms: { create() {}, onAlarm: evt() },
  };
  const tag = () => { const b = document.createElement('div'); b.setAttribute('role', 'note'); b.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:9999;background:#0a6b85;color:#fff;font:600 12px/1.4 system-ui,sans-serif;padding:6px 12px;border-radius:99px;box-shadow:0 6px 20px #0004'; b.textContent = 'Demo · sample laptop, nothing on yours is changed'; document.body.append(b); };
  if (document.body) tag(); else document.addEventListener('DOMContentLoaded', tag);
})();
