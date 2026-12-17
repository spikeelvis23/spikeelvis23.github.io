// interiors3d.js — walk-in 3D rooms for every Lowtown building on the 3D city page (city.html).
// Plain English: each building gets a real room you can walk around in, with furniture you can use.
// Units are metres (a person is about 1.75 m). The door is in the middle of the front wall (+z).
// Rooms are built only when someone first walks in. A wall that faces the camera hides itself (doll-house view).
// Honesty: computers and boards only show the real status the city passes in through opt.agents().
// Trading screens and the news wall say "no live feed connected" — nothing here invents prices, news or work.

window.Village = window.Village || {};

(() => {
  const V = window.Village;
  const NEON = { cyan: '#19e3f2', magenta: '#ff2bd6', gold: '#e2c27f', amber: '#ffb347', purple: '#9a6cff', green: '#3dff8a', red: '#ff3b4f', bone: '#ebe6da' };

  const build = (THREE, b, opt = {}) => {
    const lowq = !!opt.lowq, ANISO = opt.aniso || 4, TS = lowq ? 256 : 512;
    const agents = opt.agents || (() => []);
    const owned = { geos: [], mats: [], texs: [] };
    const g = new THREE.Group(); g.name = `room:${b.id}`;
    const rnd = (() => { let s = [...b.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

    // ---------- materials, shapes, textures ----------
    const mats = new Map();
    const mat = (color, o = {}) => {
      const k = color + JSON.stringify(o);
      if (!mats.has(k)) { const m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.7, metalness: o.m ?? 0, envMapIntensity: o.env ?? 0.7, transparent: o.a !== undefined, opacity: o.a ?? 1, depthWrite: o.a === undefined }); mats.set(k, m); owned.mats.push(m); }
      return mats.get(k);
    };
    const glow = (color, i = 2) => { const k = `glow${color}${i}`; if (!mats.has(k)) { const m = new THREE.MeshStandardMaterial({ color: '#060608', emissive: color, emissiveIntensity: i, roughness: 0.5 }); mats.set(k, m); owned.mats.push(m); } return mats.get(k); };
    const texMat = (t, o = {}) => { const m = new THREE.MeshStandardMaterial({ map: o.emissive ? null : t, emissiveMap: o.emissive ? t : null, emissive: o.emissive ? '#ffffff' : '#000000', emissiveIntensity: o.emissive ? (o.ei ?? 1.2) : 0, color: o.emissive ? '#000000' : '#ffffff', roughness: o.r ?? 0.8, metalness: o.m ?? 0, envMapIntensity: 0.5 }); owned.mats.push(m); return m; };
    const tex = (w, h, draw) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (x) draw(x, w, h);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; owned.texs.push(t); t.userData.ctx = x; t.userData.draw = draw; return t;
    };
    const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, lowq ? 12 : 22), SPH = new THREE.SphereGeometry(1, lowq ? 12 : 20, lowq ? 8 : 14), PLANE = new THREE.PlaneGeometry(1, 1);
    owned.geos.push(BOX, CYL, SPH, PLANE);
    const add = (p, geo, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); p.add(o); return o; };
    const box = (p, x, y, z, w, h, d, m) => add(p, BOX, m, x, y + h / 2, z, w, h, d); // y = bottom
    const cyl = (p, x, y, z, r, h, m) => add(p, CYL, m, x, y + h / 2, z, r, h, r);
    const sph = (p, x, y, z, r, m) => add(p, SPH, m, x, y, z, r, r, r);
    const plane = (p, x, y, z, w, h, m, ry = 0) => { const o = add(p, PLANE, m, x, y, z, w, h, 1); o.rotation.y = ry; return o; };

    // ---------- room size and grid ----------
    const W = Math.max(8.5, Math.min(13, b.w * 1.9)), D = Math.max(7, Math.min(11, b.d * 1.5)), HC = 3.2, WT = 0.16;
    const blockers = []; // [x0, z0, x1, z1]
    const spots = [];    // places a character can stand or sit
    const items = [];    // things you can click and use
    const anims = [];    // (t, dt) => void
    const lights = [];
    const live = [];     // screens that show real status; redrawn every 2 s
    const block = (x, z, w, d) => blockers.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    // Furniture is built in its own little group at (x, z) turned by ry (multiples of 90°).
    const rot = (ry, lx, lz) => [lx * Math.cos(ry) + lz * Math.sin(ry), -lx * Math.sin(ry) + lz * Math.cos(ry)];
    const piece = (x, z, ry = 0) => { const p = new THREE.Group(); p.position.set(x, 0, z); p.rotation.y = ry; g.add(p); p.at = (lx, lz) => { const [a, c] = rot(ry, lx, lz); return [x + a, z + c]; }; p.blk = (lx, lz, w, d) => { const [a, c] = p.at(lx, lz); const odd = Math.round(ry / (Math.PI / 2)) % 2 !== 0; block(a, c, odd ? d : w, odd ? w : d); }; return p; };
    const spot = (s) => { spots.push(s); return s; };
    const item = (meshes, def) => { const it = { ...def, meshes: [] }; meshes.forEach((m) => m.traverse((o) => { if (o.isMesh) { o.userData.item = it; it.meshes.push(o); } })); items.push(it); return it; };
    const statusLine = (a) => (a.status === 'working' ? `working${a.task ? ': ' + a.task : ''}` : a.status === 'meeting' ? 'in a meeting' : 'idle · not on a task');
    const who = (id) => agents().find((a) => a.id === id);

    // ---------- textures ----------
    const floorTex = (kind) => {
      const t = tex(TS, TS, (x, w, h) => {
        if (kind === 'wood') { for (let i = 0; i < 8; i += 1) { x.fillStyle = ['#3a2618', '#43301f', '#32211a', '#4a3322'][i % 4]; x.fillRect(0, (i * h) / 8, w, h / 8); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, (i * h) / 8, w, 2); x.fillRect(((i * 37) % 8) * (w / 8), (i * h) / 8, 2, h / 8); } }
        else if (kind === 'checker') { const n = 8; for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) { x.fillStyle = (i + j) % 2 ? '#e7e2d8' : '#17161c'; x.fillRect((i * w) / n, (j * h) / n, w / n, h / n); } }
        else if (kind === 'marble') { x.fillStyle = '#d9d4ca'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(120,110,100,.35)'; for (let i = 0; i < 14; i += 1) { x.lineWidth = 1 + rnd() * 2; x.beginPath(); x.moveTo(rnd() * w, 0); x.bezierCurveTo(rnd() * w, h * 0.3, rnd() * w, h * 0.7, rnd() * w, h); x.stroke(); } x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(w / 2 - 1, 0, 2, h); x.fillRect(0, h / 2 - 1, w, 2); }
        else if (kind === 'carpet') { x.fillStyle = '#1d2a33'; x.fillRect(0, 0, w, h); for (let i = 0; i < 2500; i += 1) { x.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`; x.fillRect(rnd() * w, rnd() * h, 2, 2); } }
        else { x.fillStyle = '#2b2c31'; x.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i += 1) { x.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * 0.08})`; x.fillRect(rnd() * w, rnd() * h, 3, 3); } x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, h / 2, w, 2); x.fillRect(w / 2, 0, 2, h); }
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(W / 3, D / 3); return t;
    };
    // A screen: an emissive canvas that can be redrawn (live status, animated games).
    const screen = (p, x, y, z, w, h, draw, ry = 0, cw = 256) => {
      const ch = Math.max(32, Math.round((cw * h) / w));
      const t = tex(cw, ch, (c, cw2, ch2) => draw(c, cw2, ch2, 0));
      const m = plane(p, x, y, z, w, h, texMat(t, { emissive: true, ei: 1.15 }), ry);
      m.userData.redraw = (tt) => { const c = t.userData.ctx; if (!c) return; draw(c, t.image.width, t.image.height, tt); t.needsUpdate = true; };
      return m;
    };
    const text = (c, lines, w, h, o = {}) => {
      c.fillStyle = o.bg || '#05070c'; c.fillRect(0, 0, w, h);
      const fs = o.size || Math.round(h / 9); c.font = `${o.bold ? '700 ' : ''}${fs}px ${o.mono === false ? 'Inter, sans-serif' : 'monospace'}`; c.textBaseline = 'top';
      lines.forEach((ln, i) => { c.fillStyle = Array.isArray(ln) ? ln[1] : (o.color || NEON.cyan); c.fillText(Array.isArray(ln) ? ln[0] : ln, fs * 0.6, fs * 0.5 + i * fs * 1.25); });
    };

    // ---------- shell: floor, walls with door, back window ----------
    const TH = THEMES[b.id] || THEMES._default;
    const floor = plane(g, 0, 0, 0, W, D, texMat(floorTex(TH.floor), { r: TH.floor === 'marble' || TH.floor === 'checker' ? 0.25 : 0.75 }));
    floor.rotation.x = -Math.PI / 2; floor.userData.floor = true;
    const wallM = mat(TH.wall, { r: 0.85 }), trimM = mat('#101015', { r: 0.4, m: 0.4 }), neonM = glow(TH.neon || NEON.cyan, 2.2);
    const walls = [];
    const wall = (nx, nz) => { const up = new THREE.Group(); g.add(up); const w = { nx, nz, cx: nx * (W / 2), cz: nz * (D / 2), up }; walls.push(w); return w; };
    const STUB = 0.45; // low part that always stays, so you can see the room's outline
    const wallSeg = (w, x, z, sx, sz, y0 = 0, y1 = HC) => {
      if (y0 < STUB) box(g, x, y0, z, sx, Math.min(y1, STUB) - y0, sz, wallM);
      if (y1 > STUB) box(w.up, x, Math.max(y0, STUB), z, sx, y1 - Math.max(y0, STUB), sz, wallM);
      box(g, x, Math.min(y1, STUB) - 0.04, z, sx + 0.01, 0.05, sz + 0.01, trimM);
    };
    const back = wall(0, -1), front = wall(0, 1), left = wall(-1, 0), right = wall(1, 0);
    wallSeg(back, 0, -D / 2 - WT / 2, W + WT * 2, WT); wallSeg(left, -W / 2 - WT / 2, 0, WT, D); wallSeg(right, W / 2 + WT / 2, 0, WT, D);
    const DW = 1.5, DH = 2.4;
    wallSeg(front, -(W / 2 + DW / 2) / 2 - WT / 2, D / 2 + WT / 2, W / 2 - DW / 2 + WT, WT); wallSeg(front, (W / 2 + DW / 2) / 2 + WT / 2, D / 2 + WT / 2, W / 2 - DW / 2 + WT, WT);
    box(front.up, 0, DH, D / 2 + WT / 2, DW, HC - DH, WT, wallM);
    // Door frame glows; a mat on the floor marks the way out.
    [[-DW / 2, 0.06, DH], [DW / 2, 0.06, DH]].forEach(([x, w, h]) => box(g, x, 0, D / 2 + WT / 2, w, h, WT + 0.04, glow(TH.door || NEON.amber, 1.8)));
    box(front.up, 0, DH, D / 2 + WT / 2, DW + 0.12, 0.06, WT + 0.04, glow(TH.door || NEON.amber, 1.8));
    const doorMat = box(g, 0, 0, D / 2 - 0.45, 1.3, 0.015, 0.7, mat('#2a1d14', { r: 1 }));
    // Neon line along the top of the back and side walls, plus skirting.
    box(back.up, 0, HC - 0.12, -D / 2 + 0.01, W, 0.04, 0.04, neonM); box(left.up, -W / 2 + 0.01, HC - 0.12, 0, 0.04, 0.04, D, neonM); box(right.up, W / 2 - 0.01, HC - 0.12, 0, 0.04, 0.04, D, neonM);
    // Back window: the city at night outside.
    const winT = tex(TS, TS / 2, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b0820'); gr.addColorStop(0.7, '#3a1240'); gr.addColorStop(1, '#ff4fa0'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i += 1) { const bw = 10 + rnd() * 30, bh = 30 + rnd() * h * 0.7, bx = rnd() * w; x.fillStyle = '#07060c'; x.fillRect(bx, h - bh, bw, bh); for (let k = 0; k < 18; k += 1) { x.fillStyle = rnd() < 0.5 ? '#ffd79a' : rnd() < 0.5 ? NEON.cyan : NEON.magenta; x.globalAlpha = 0.7; x.fillRect(bx + 2 + rnd() * (bw - 4), h - bh + 4 + rnd() * (bh - 8), 2, 2); x.globalAlpha = 1; } }
    });
    if (!TH.noWindow) { const ww = Math.min(4.2, W * 0.36), wx = TH.windowX ?? W * 0.22; plane(back.up, wx, 1.75, -D / 2 + 0.02, ww, 1.5, texMat(winT, { emissive: true, ei: 0.9 })); [[0, 0.75 + 1.5, ww + 0.1, 0.06], [0, 0.95, ww + 0.1, 0.06]].forEach(([dx, y, w2, h2]) => box(back.up, wx + dx, y, -D / 2 + 0.04, w2, h2, 0.05, trimM)); box(back.up, wx, 1.0, -D / 2 + 0.04, 0.05, 1.5, 0.05, trimM); }
    // Room lights (no shadows: kind to the Chromebook).
    g.add(new THREE.HemisphereLight('#c9c4ff', '#1a120c', 0.55));
    const light = (x, y, z, color, power = 26, dist = 11) => { const l = new THREE.PointLight(color, power, dist, 1.6); l.position.set(x, y, z); g.add(l); lights.push(l); return l; };
    (TH.lights || [[0, 2.7, 0, '#ffe4c4']]).forEach(([x, y, z, c, p]) => light(x * W, y, z * D, c, p));
    light(0, 2.2, D / 2 - 0.8, TH.door || NEON.amber, 8, 4);
    // Ceiling-light fittings hanging from the top of the wall line, so the light has a source.
    (TH.lights || [[0, 2.7, 0]]).forEach(([x, y, z, c]) => { if (y > 2.4) { cyl(g, x * W, y + 0.05, z * D, 0.02, HC - y + 0.3, trimM); const sh = cyl(g, x * W, y - 0.12, z * D, 0.28, 0.16, mat('#1b1b22', { r: 0.4, m: 0.6 })); sph(g, x * W, y - 0.14, z * D, 0.1, glow(c || '#ffe4c4', 3)); } });

    // ---------- the furniture kit ----------
    const KIT = {
      chair(p, lx, lz, ry, color = '#202028') {
        const c = new THREE.Group(); c.position.set(lx, 0, lz); c.rotation.y = ry; p.add(c);
        box(c, 0, 0.42, 0, 0.48, 0.07, 0.46, mat(color, { r: 0.6 })); box(c, 0, 0.49, -0.21, 0.46, 0.5, 0.06, mat(color, { r: 0.6 }));
        cyl(c, 0, 0.05, 0, 0.03, 0.37, mat('#9aa0aa', { r: 0.3, m: 0.9 })); cyl(c, 0, 0, 0, 0.24, 0.05, mat('#111', { r: 0.5 }));
        return c;
      },
      desk(x, z, ry, o = {}) {
        const p = piece(x, z, ry), top = mat(o.top || '#2b2420', { r: 0.45, m: 0.1 }), leg = mat('#121216', { r: 0.4, m: 0.6 });
        const w = o.w || 1.7;
        box(p, 0, 0.72, 0, w, 0.05, 0.78, top); [[-w / 2 + 0.06, -0.33], [w / 2 - 0.06, -0.33], [-w / 2 + 0.06, 0.33], [w / 2 - 0.06, 0.33]].forEach(([a, c]) => box(p, a, 0, c, 0.05, 0.72, 0.05, leg));
        box(p, 0, 0.2, -0.36, w - 0.12, 0.5, 0.03, leg);
        const n = o.monitors || 1, mons = [];
        for (let i = 0; i < n; i += 1) {
          const mx = (i - (n - 1) / 2) * 0.62; box(p, mx, 0.77, -0.24, 0.06, 0.18, 0.06, leg); box(p, mx, 0.92, -0.27, 0.58, 0.36, 0.03, mat('#0b0b0e', { r: 0.3, m: 0.5 }));
          const scr = screen(p, mx, 1.10, -0.252, 0.54, 0.32, o.draw || ((c, cw, ch, t) => drawCode(c, cw, ch, t, o.owner)), 0, 192); mons.push(scr); if (o.owner || o.draw) live.push(scr);
        }
        box(p, 0, 0.77, 0.06, 0.46, 0.02, 0.15, mat('#1a1a20', { r: 0.5 })); box(p, 0.36, 0.77, 0.08, 0.07, 0.02, 0.1, mat('#1a1a20', { r: 0.5 }));
        if (o.lamp !== false) { cyl(p, -w / 2 + 0.18, 0.77, -0.22, 0.07, 0.02, leg); box(p, -w / 2 + 0.18, 0.79, -0.22, 0.02, 0.34, 0.02, leg); sph(p, -w / 2 + 0.18, 1.15, -0.18, 0.06, glow('#ffd79a', 2.4)); }
        if (o.mug !== false) cyl(p, w / 2 - 0.25, 0.77, -0.05, 0.045, 0.1, mat(o.mugColor || '#e2c27f', { r: 0.4 }));
        KIT.chair(p, 0, 0.62, Math.PI, o.chair || '#1d1d26');
        p.blk(0, 0, w, 0.8);
        const [sx, sz] = p.at(0, 0.62);
        const seat = spot({ x: sx, z: sz, face: ry + Math.PI, sit: 0.42, kind: 'seat', desk: true, owner: o.owner, label: o.owner ? `${(V.CHARACTERS && V.CHARACTERS[o.owner] || {}).name || o.owner}'s desk` : 'desk' });
        item(mons, { label: o.label || 'Computer', verb: 'Use computer', spot: seat, use: o.use || (() => computerInfo(o.owner)) });
        return p;
      },
      sofa(x, z, ry, color = '#5a2a4a', seats = 2) {
        const p = piece(x, z, ry), m = mat(color, { r: 0.9 }), w = 0.9 * seats + 0.3;
        box(p, 0, 0.12, 0, w, 0.32, 0.86, m); box(p, 0, 0.12, -0.33, w, 0.78, 0.2, m); box(p, -w / 2 + 0.1, 0.12, 0, 0.2, 0.55, 0.86, m); box(p, w / 2 - 0.1, 0.12, 0, 0.2, 0.55, 0.86, m);
        for (let i = 0; i < seats; i += 1) box(p, (i - (seats - 1) / 2) * 0.9, 0.44, 0.05, 0.84, 0.1, 0.66, mat(color, { r: 1 }));
        [[-w / 2 + 0.08, -0.36], [w / 2 - 0.08, -0.36], [-w / 2 + 0.08, 0.36], [w / 2 - 0.08, 0.36]].forEach(([a, c]) => cyl(p, a, 0, c, 0.03, 0.12, mat('#d4af61', { r: 0.3, m: 1 })));
        p.blk(0, -0.33, w, 0.22); p.blk(-w / 2 + 0.1, 0, 0.2, 0.86); p.blk(w / 2 - 0.1, 0, 0.2, 0.86);
        const ss = []; for (let i = 0; i < seats; i += 1) { const [sx, sz] = p.at((i - (seats - 1) / 2) * 0.9, 0.12); ss.push(spot({ x: sx, z: sz, face: ry, sit: 0.42, kind: 'seat', lounge: true, label: 'sofa' })); }
        item([p], { label: 'Sofa', verb: 'Sit down', spot: ss[0], seat: true, use: () => ({ title: 'Sofa', lines: ['You take a seat. Move to get up.'] }) });
        return p;
      },
      table(x, z, w, d, o = {}) {
        const p = piece(x, z, 0), top = mat(o.top || '#1c1a22', { r: 0.3, m: 0.4 });
        if (o.round) { cyl(p, 0, 0.72, 0, w / 2, 0.05, top); cyl(p, 0, 0, 0, 0.08, 0.72, mat('#111', { r: 0.4, m: 0.6 })); cyl(p, 0, 0, 0, 0.35, 0.03, mat('#111', { r: 0.4, m: 0.6 })); }
        else { box(p, 0, 0.72, 0, w, 0.06, d, top); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, c]) => box(p, a * (w / 2 - 0.1), 0, c * (d / 2 - 0.1), 0.07, 0.72, 0.07, mat('#111', { r: 0.4, m: 0.6 }))); if (o.glowEdge) box(p, 0, 0.71, 0, w + 0.02, 0.015, d + 0.02, glow(o.glowEdge, 1.8)); }
        block(x, z, w, d);
        const seats = [];
        const n = o.chairs || 0;
        const place = (lx, lz, ry) => { KIT.chair(p, lx, lz, ry, o.chair || '#24222c'); seats.push(spot({ x: x + lx, z: z + lz, face: ry, sit: 0.42, kind: 'seat', meet: !!o.meet, label: o.meet ? 'meeting table' : 'table' })); };
        if (o.round) for (let i = 0; i < n; i += 1) { const a = (i / n) * Math.PI * 2; place(Math.sin(a) * (w / 2 + 0.35), Math.cos(a) * (w / 2 + 0.35), a + Math.PI); }
        else { const per = Math.ceil(n / 2); for (let i = 0; i < per; i += 1) { const lx = (i - (per - 1) / 2) * Math.min(0.8, (w - 0.3) / per); place(lx, d / 2 + 0.4, Math.PI); if (seats.length < n) place(lx, -d / 2 - 0.4, 0); } if (o.ends) { place(-w / 2 - 0.45, 0, Math.PI / 2); place(w / 2 + 0.45, 0, -Math.PI / 2); } }
        p.seats = seats; return p;
      },
      shelf(x, z, ry, w = 1.6, h = 2.1) {
        const p = piece(x, z, ry), m = mat('#1d1712', { r: 0.7 });
        box(p, 0, 0, 0, w, h, 0.05, m); [-w / 2, w / 2].forEach((a) => box(p, a, 0, 0.17, 0.04, h, 0.36, m));
        for (let s = 0; s < 5; s += 1) { const y = 0.08 + s * (h - 0.12) / 4.6; box(p, 0, y, 0.17, w, 0.03, 0.36, m); if (s < 4) { let bx = -w / 2 + 0.06; while (bx < w / 2 - 0.12) { const bw = 0.04 + rnd() * 0.06, bh = 0.22 + rnd() * 0.16; box(p, bx + bw / 2, y + 0.03, 0.17, bw, bh, 0.24, mat(['#7a2a2a', '#2a4a7a', '#d4af61', '#2f6a4a', '#5a3a7a', '#c9c4bb'][Math.floor(rnd() * 6)], { r: 0.8 })); bx += bw + 0.01 + (rnd() < 0.1 ? 0.15 : 0); } } }
        p.blk(0, 0.17, w, 0.42); return p;
      },
      plant(x, z, s = 1) {
        const p = piece(x, z); cyl(p, 0, 0, 0, 0.2 * s, 0.4 * s, mat('#2a2a30', { r: 0.6 }));
        for (let i = 0; i < 7; i += 1) { const a = i * 0.9, r = 0.12 * s; const l = sph(p, Math.cos(a) * r, (0.6 + rnd() * 0.5) * s, Math.sin(a) * r, (0.16 + rnd() * 0.08) * s, mat(i % 2 ? '#2f6a3a' : '#3d8a4a', { r: 0.8 })); l.scale.y *= 1.4; }
        block(x, z, 0.45 * s, 0.45 * s); return p;
      },
      // A wall-mounted screen. side: 'back' | 'left' | 'right'. along = position along that wall.
      wallScreen(side, along, y, w, h, draw, o = {}) {
        const ws = side === 'back' ? back : side === 'left' ? left : right;
        const [x, z, ry] = side === 'back' ? [along, -D / 2 + 0.03, 0] : side === 'left' ? [-W / 2 + 0.03, along, Math.PI / 2] : [W / 2 - 0.03, along, -Math.PI / 2];
        const fr = new THREE.Group(); fr.position.set(x, 0, z); fr.rotation.y = ry; ws.up.add(fr);
        box(fr, 0, y - h / 2 - 0.05, 0.01, w + 0.1, h + 0.1, 0.04, mat('#0b0b0e', { r: 0.3, m: 0.6 }));
        const s = screen(fr, 0, y, 0.035, w, h, draw, 0, o.res || 384); if (o.live !== false) live.push(s); if (o.anim) anims.push((t) => s.userData.redraw(t));
        const [fx, fz] = side === 'back' ? [along, -D / 2 + 1.0] : side === 'left' ? [-W / 2 + 1.0, along] : [W / 2 - 1.0, along];
        const sp = spot({ x: fx, z: fz, face: side === 'back' ? Math.PI : side === 'left' ? -Math.PI / 2 : Math.PI / 2, kind: 'stand', label: o.label || 'screen' });
        if (o.use) item([s], { label: o.label || 'Screen', verb: o.verb || 'Look', spot: sp, use: o.use });
        return s;
      },
      rack(x, z, ry) {
        const p = piece(x, z, ry); box(p, 0, 0, 0, 0.62, 2.0, 0.9, mat('#121318', { r: 0.4, m: 0.7 }));
        const leds = []; for (let i = 0; i < 9; i += 1) { box(p, 0, 0.15 + i * 0.2, 0.452, 0.54, 0.14, 0.01, mat('#1b1d24', { r: 0.4, m: 0.6 })); for (let k = 0; k < 4; k += 1) leds.push(box(p, -0.2 + k * 0.05, 0.2 + i * 0.2, 0.46, 0.02, 0.02, 0.01, glow(k % 3 ? NEON.green : NEON.cyan, 3))); }
        anims.push((t) => leds.forEach((l, i) => { l.visible = Math.sin(t * (3 + (i % 5)) + i * 1.7) > -0.3; }));
        p.blk(0, 0, 0.62, 0.9); return p;
      },
      coffee(x, z, ry) {
        const p = piece(x, z, ry); box(p, 0, 0, 0, 0.9, 0.9, 0.55, mat('#1a1716', { r: 0.6 })); box(p, 0, 0.9, -0.05, 0.36, 0.42, 0.32, mat('#c9ccd4', { r: 0.2, m: 1 })); box(p, 0, 1.0, 0.115, 0.2, 0.06, 0.01, glow(NEON.red, 2));
        const cup = cyl(p, 0, 0.92, 0.06, 0.04, 0.08, mat('#ebe6da', { r: 0.4 })); cup.visible = false;
        const steam = []; for (let i = 0; i < 4; i += 1) { const s = sph(p, 0, 1.0, 0.06, 0.03, mat('#ffffff', { a: 0.25 })); s.visible = false; steam.push(s); }
        let brew = 0; anims.push((t, dt) => { if (brew > 0) { brew -= dt; steam.forEach((s, i) => { const k = ((t * 0.6 + i / 4) % 1); s.visible = true; s.position.y = 1.0 + k * 0.4; s.scale.setScalar(0.03 + k * 0.05); s.material.opacity = 0.3 * (1 - k); }); } else steam.forEach((s) => { s.visible = false; }); });
        p.blk(0, 0, 0.9, 0.55); const [sx, sz] = p.at(0, 0.75);
        item([p], { label: 'Coffee machine', verb: 'Make coffee', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: 'coffee' }), use: () => { cup.visible = true; brew = 6; return { title: 'Coffee machine', lines: ['Brewing a fresh cup. ☕'] }; } });
        return p;
      },
      counter(x, z, w, ry, o = {}) {
        const p = piece(x, z, ry); box(p, 0, 0, 0, w, 0.95, 0.62, mat(o.color || '#1b1a20', { r: 0.5, m: 0.3 })); box(p, 0, 0.95, 0, w + 0.06, 0.05, 0.7, mat(o.top || '#d9d4ca', { r: 0.2, m: 0.1 })); box(p, 0, 0.05, 0.315, w, 0.04, 0.01, glow(o.neon || NEON.magenta, 2));
        p.blk(0, 0, w + 0.06, 0.7); const stools = [];
        if (o.stools) for (let i = 0; i < o.stools; i += 1) { const lx = (i - (o.stools - 1) / 2) * (w / o.stools); cyl(p, lx, 0, 0.7, 0.03, 0.66, mat('#9aa0aa', { r: 0.3, m: 0.9 })); cyl(p, lx, 0.66, 0.7, 0.19, 0.06, mat(o.stool || '#8a1a2a', { r: 0.6 })); cyl(p, lx, 0, 0.7, 0.18, 0.03, mat('#111', { r: 0.5 })); const [sx, sz] = p.at(lx, 0.7); stools.push(spot({ x: sx, z: sz, face: ry + Math.PI, sit: 0.66, kind: 'seat', label: o.label || 'counter' })); }
        p.stools = stools; return p;
      },
      arcade(x, z, ry, color, game) {
        const p = piece(x, z, ry), m = mat('#101016', { r: 0.4, m: 0.4 });
        box(p, 0, 0, 0, 0.72, 1.85, 0.75, m); box(p, 0, 0.95, 0.38, 0.72, 0.12, 0.25, m); box(p, 0, 1.75, 0.3, 0.74, 0.22, 0.2, glow(color, 2.4));
        [-0.37, 0.37].forEach((a) => box(p, a, 0, 0, 0.02, 1.85, 0.76, glow(color, 1.6)));
        cyl(p, -0.15, 1.07, 0.42, 0.02, 0.08, mat('#111', {})); sph(p, -0.15, 1.17, 0.42, 0.035, glow(NEON.red, 2)); [0.05, 0.15, 0.25].forEach((a, i) => cyl(p, a, 1.07, 0.42, 0.03, 0.02, glow([NEON.cyan, NEON.gold, NEON.magenta][i], 2.2)));
        let playing = 0, score = 0;
        const scr = screen(p, 0, 1.38, 0.381, 0.6, 0.48, (c, w, h, t) => drawGame(c, w, h, t, game, color, playing > 0, score), 0, 160);
        scr.rotation.x = -0.12; anims.push((t, dt) => { if (playing > 0) { playing -= dt; score += Math.round(dt * 137); } scr.userData.redraw(t); });
        p.blk(0, 0, 0.72, 0.75); const [sx, sz] = p.at(0, 0.85);
        item([p], { label: `${game} arcade machine`, verb: 'Play', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: game }), use: () => { playing = 12; return { title: `${game}`, lines: [`Insert coin… playing ${game} for a round.`, `Score so far: ${score}`] }; } });
        return p;
      },
      vault(along) {
        const fr = new THREE.Group(); fr.position.set(along, 1.3, -D / 2 + 0.05); back.up.add(fr);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.1, 10, 40), mat('#3a3a42', { r: 0.4, m: 0.9 })); owned.geos.push(ring.geometry); fr.add(ring);
        const inner = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), glow(NEON.gold, 0.8)); owned.geos.push(inner.geometry); inner.position.z = -0.02; fr.add(inner);
        const hinge = new THREE.Group(); hinge.position.set(-1.0, 0, 0.06); fr.add(hinge);
        const disc = add(hinge, CYL, mat('#8a8f9a', { r: 0.25, m: 1, env: 1.2 }), 1.0, 0, 0.1, 0.98, 0.2, 0.98); disc.rotation.x = Math.PI / 2;
        const wheel = new THREE.Group(); wheel.position.set(1.0, 0, 0.24); hinge.add(wheel);
        for (let i = 0; i < 3; i += 1) { const sp = add(wheel, BOX, mat('#d4af61', { r: 0.2, m: 1 }), 0, 0, 0, 0.05, 0.8, 0.05); sp.rotation.z = (i * Math.PI) / 3; }
        add(wheel, CYL, mat('#d4af61', { r: 0.2, m: 1 }), 0, 0, 0.02, 0.1, 0.08, 0.1).rotation.x = Math.PI / 2;
        let open = false, a = 0; anims.push((t, dt) => { a += ((open ? -1.6 : 0) - a) * Math.min(1, dt * 2); hinge.rotation.y = a; if (open) wheel.rotation.z = t * 0.5; });
        const sp = spot({ x: along, z: -D / 2 + 1.5, face: Math.PI, kind: 'stand', label: 'vault' });
        item([fr], { label: 'Vault door', verb: 'Open / close', spot: sp, use: () => { open = !open; return { title: 'The vault', lines: [open ? 'The vault swings open. Gold glow inside.' : 'Vault closed and locked.', 'Decoration only: no real money or accounts are connected here.'] }; } });
      },
      gold(x, z) { const p = piece(x, z); box(p, 0, 0, 0, 0.8, 0.12, 0.5, mat('#1a1a20', {})); for (let i = 0; i < 9; i += 1) box(p, -0.25 + (i % 3) * 0.25, 0.12 + Math.floor(i / 3) * 0.07, ((i % 2) - 0.5) * 0.18, 0.22, 0.07, 0.1, mat('#e2b84f', { r: 0.2, m: 1, env: 1.3 })); block(x, z, 0.8, 0.5); },
      clothesRack(x, z, ry, colors) {
        const p = piece(x, z, ry), metal = mat('#c9ccd4', { r: 0.2, m: 1 }); [-0.75, 0.75].forEach((a) => box(p, a, 0, 0, 0.04, 1.6, 0.04, metal)); box(p, 0, 1.58, 0, 1.54, 0.03, 0.03, metal); [-0.75, 0.75].forEach((a) => box(p, a, 0, 0, 0.04, 0.03, 0.5, metal));
        colors.forEach((c, i) => { const j = box(p, -0.62 + i * (1.24 / Math.max(1, colors.length - 1)), 0.85, 0, 0.1, 0.7, 0.42, mat(c, { r: 0.85 })); j.scale.x = 0.08; });
        p.blk(0, 0, 1.6, 0.5); const [sx, sz] = p.at(0, 0.7);
        item([p], { label: 'Clothes rack', verb: 'Browse', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: 'rack' }), use: () => ({ title: 'BLANDSHEEP rack', lines: ['Jackets in black, gold, purple and cyan.', 'Virtual store display: no real checkout is connected.'] }) });
      },
      mannequin(x, z, ry, color) {
        const p = piece(x, z, ry), skin = mat('#d9d4ca', { r: 0.3, m: 0.1 }); cyl(p, 0, 0, 0, 0.22, 0.04, mat('#111', {})); cyl(p, 0, 0.04, 0, 0.02, 0.85, mat('#c9ccd4', { r: 0.2, m: 1 }));
        const top = new THREE.Group(); p.add(top); const jm = new THREE.MeshStandardMaterial({ color, roughness: 0.8 }); owned.mats.push(jm);
        add(top, CYL, jm, 0, 1.25, 0, 0.2, 0.62, 0.14); add(top, CYL, mat('#15151a', { r: 0.8 }), 0, 0.78, 0, 0.17, 0.36, 0.12); sph(top, 0, 1.7, 0, 0.12, skin); [-0.24, 0.24].forEach((a) => add(top, CYL, jm, a, 1.25, 0, 0.055, 0.55, 0.055));
        const cols = ['#15151a', '#d4af61', '#7a3fd0', '#19c8e0', '#e83fa8', '#3dff8a']; let ci = 0, spin = 0;
        anims.push((t, dt) => { if (spin > 0) { spin -= dt; top.rotation.y += dt * 3; } });
        block(x, z, 0.5, 0.5); const [sx, sz] = p.at(0, 0.8);
        item([p], { label: 'Mannequin', verb: 'Change outfit', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: 'mannequin' }), use: () => { ci = (ci + 1) % cols.length; jm.color.set(cols[ci]); spin = 1.2; return { title: 'Mannequin', lines: ['New jacket colour on display.'] }; } });
      },
      workbench(x, z, ry) {
        const p = piece(x, z, ry); box(p, 0, 0.85, 0, 2.0, 0.08, 0.8, mat('#5a3a22', { r: 0.8 })); [[-0.92, -0.32], [0.92, -0.32], [-0.92, 0.32], [0.92, 0.32]].forEach(([a, c]) => box(p, a, 0, c, 0.08, 0.85, 0.08, mat('#26262c', { r: 0.4, m: 0.7 })));
        box(p, 0, 0.25, 0, 1.84, 0.04, 0.7, mat('#26262c', { r: 0.4, m: 0.7 })); box(p, -0.7, 0.93, 0, 0.22, 0.18, 0.16, mat('#3a5a8a', { r: 0.4, m: 0.7 })); box(p, 0.3, 0.93, 0.1, 0.4, 0.06, 0.06, mat('#c9ccd4', { r: 0.3, m: 1 })); cyl(p, 0.7, 0.93, -0.1, 0.1, 0.2, mat('#d43a2a', { r: 0.5 }));
        const sparks = []; for (let i = 0; i < 14; i += 1) { const s = box(p, 0, 0.95, 0, 0.02, 0.02, 0.02, glow(i % 2 ? NEON.amber : '#fff4c0', 4)); s.visible = false; sparks.push(s); }
        let weld = 0; anims.push((t, dt) => { if (weld > 0) { weld -= dt; sparks.forEach((s, i) => { const k = (t * 2 + i / 14) % 1; s.visible = true; s.position.set(0.3 + Math.sin(i * 7.1) * k * 0.4, 1.0 + k * 0.3 - k * k * 0.5, 0.1 + Math.cos(i * 3.3) * k * 0.3); }); } else sparks.forEach((s) => { s.visible = false; }); });
        p.blk(0, 0, 2.0, 0.8); const [sx, sz] = p.at(0, 0.75);
        item([p], { label: 'Workbench', verb: 'Weld', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: 'workbench' }), use: () => { weld = 5; return { title: 'Workbench', lines: ['Sparks fly. Building something new. 🔧'] }; } });
        return p;
      },
      pegboard(side, along) { const ws = side === 'back' ? back : side === 'left' ? left : right; const [x, z, ry] = side === 'back' ? [along, -D / 2 + 0.03, 0] : side === 'left' ? [-W / 2 + 0.03, along, Math.PI / 2] : [W / 2 - 0.03, along, -Math.PI / 2]; const fr = new THREE.Group(); fr.position.set(x, 0, z); fr.rotation.y = ry; ws.up.add(fr); box(fr, 0, 1.0, 0.01, 2.2, 1.2, 0.03, mat('#6a5a40', { r: 0.9 })); for (let i = 0; i < 9; i += 1) box(fr, -0.9 + (i % 5) * 0.45, 1.2 + Math.floor(i / 5) * 0.55, 0.05, 0.06 + rnd() * 0.12, 0.3 + rnd() * 0.15, 0.03, mat(['#d43a2a', '#c9ccd4', '#e2b84f', '#2a4a7a'][i % 4], { r: 0.4, m: 0.6 })); },
      carLift(x, z) {
        const p = piece(x, z, Math.PI / 2), post = mat('#d4af61', { r: 0.4, m: 0.8 }); [[-1.3, -1.1], [1.3, -1.1], [-1.3, 1.1], [1.3, 1.1]].forEach(([a, c]) => box(p, a, 0, c, 0.16, 2.2, 0.16, post));
        const lift = new THREE.Group(); p.add(lift); box(lift, 0, 0.1, -0.5, 2.4, 0.06, 0.25, mat('#26262c', { m: 0.8, r: 0.4 })); box(lift, 0, 0.1, 0.5, 2.4, 0.06, 0.25, mat('#26262c', { m: 0.8, r: 0.4 }));
        if (V.Vehicles && V.Vehicles.car) { try { const car = V.Vehicles.car('#c22a4a', 'coupe'); car.scale.setScalar(3.6); car.rotation.y = Math.PI / 2; car.position.y = 0.16; lift.add(car); } catch (e) {} }
        else box(lift, 0, 0.16, 0, 3.0, 0.9, 1.4, mat('#c22a4a', { r: 0.3, m: 0.6 }));
        let up = false, h = 0; anims.push((t, dt) => { h += ((up ? 1.0 : 0) - h) * Math.min(1, dt * 1.5); lift.position.y = h; });
        block(x, z, 2.8, 3.4); const sp = spot({ x: x + 1.9, z, face: -Math.PI / 2, kind: 'stand', label: 'car lift' });
        item([p], { label: 'Car lift', verb: 'Raise / lower', spot: sp, use: () => { up = !up; return { title: 'Car lift', lines: [up ? 'Raising the car for a look underneath.' : 'Lowering the car.'] }; } });
      },
      easel(x, z, ry) {
        const p = piece(x, z, ry), wood = mat('#6a4a2a', { r: 0.8 }); [[-0.35, 0.2, -0.15], [0.35, 0.2, 0.15]].forEach(([a, c, r]) => { const l = box(p, a, 0, c, 0.05, 1.9, 0.05, wood); l.rotation.z = r; }); const bk = box(p, 0, 0, -0.3, 0.05, 1.8, 0.05, wood); bk.rotation.x = -0.3;
        box(p, 0, 0.78, 0.17, 0.85, 0.04, 0.08, wood);
        const art = tex(256, 192, (c, w, h) => paint(c, w, h)); const cv = plane(p, 0, 1.18, 0.2, 0.8, 0.6, texMat(art, { r: 0.9 })); cv.rotation.x = -0.08;
        block(x, z, 0.9, 0.6); const [sx, sz] = p.at(0, 0.8);
        item([p], { label: 'Easel', verb: 'Paint', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: 'easel' }), use: () => { const c = art.userData.ctx; if (c) { paint(c, 256, 192); art.needsUpdate = true; } return { title: 'Easel', lines: ['A fresh painting. 🎨'] }; } });
      },
      bed(x, z, ry) { const p = piece(x, z, ry); box(p, 0, 0, 0, 1.6, 0.3, 2.1, mat('#2a2026', { r: 0.7 })); box(p, 0, 0.3, 0.1, 1.5, 0.22, 1.9, mat('#ebe6da', { r: 0.95 })); box(p, 0, 0.5, 0.35, 1.52, 0.06, 1.3, mat('#5a3a7a', { r: 0.95 })); [-0.4, 0.4].forEach((a) => box(p, a, 0.5, -0.75, 0.6, 0.14, 0.32, mat('#f4f0e8', { r: 1 }))); box(p, 0, 0, -1.05, 1.7, 1.1, 0.08, mat('#3a2a22', { r: 0.6 })); p.blk(0, 0, 1.6, 2.15); const [sx, sz] = p.at(0.95, 0.2); item([p], { label: 'Bed', verb: 'Rest', spot: spot({ x: sx, z: sz, face: ry - Math.PI / 2, kind: 'stand', label: 'bed' }), use: () => ({ title: 'Bed', lines: ['A quick power nap. 😴'] }) }); },
      kitchen(side, along, len) {
        const [x, z, ry] = side === 'back' ? [along, -D / 2 + 0.33, 0] : side === 'left' ? [-W / 2 + 0.33, along, Math.PI / 2] : [W / 2 - 0.33, along, -Math.PI / 2];
        const p = KIT.counter(x, z, len, ry, { color: '#2a2a30', top: '#ebe6da', neon: NEON.cyan });
        box(p, len / 2 + 0.45, 0, 0, 0.8, 1.9, 0.66, mat('#c9ccd4', { r: 0.25, m: 0.9 })); p.blk(len / 2 + 0.45, 0, 0.8, 0.66);
        [-0.3, 0.1].forEach((a) => cyl(p, a, 1.0, 0, 0.1, 0.01, glow(NEON.red, 1.2)));
        return p;
      },
      tv(x, z, ry, draw) {
        const p = piece(x, z, ry); box(p, 0, 0, 0, 1.8, 0.5, 0.45, mat('#1a1716', { r: 0.5 })); box(p, 0, 0.5, -0.05, 1.6, 0.92, 0.05, mat('#08080a', { r: 0.3, m: 0.5 }));
        const s = screen(p, 0, 0.96, -0.02, 1.52, 0.84, draw, 0, 384); live.push(s); p.blk(0, 0, 1.8, 0.45);
        const [sx, sz] = p.at(0, 1.6);
        item([s], { label: 'TV', verb: 'Watch', spot: spot({ x: sx, z: sz, face: ry + Math.PI, kind: 'stand', label: 'tv' }), use: () => ({ title: 'TV', lines: ['Showing the village crew status.', ...agents().map((a) => `${a.name}: ${statusLine(a)}`)] }) });
        return p;
      },
      holoTable(x, z) {
        const p = piece(x, z); cyl(p, 0, 0, 0, 0.9, 0.9, mat('#121318', { r: 0.4, m: 0.7 })); const top = tex(256, 256, (c, w, h) => { c.fillStyle = '#020a10'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(25,227,242,.35)'; for (let i = 0; i <= 16; i += 1) { c.beginPath(); c.moveTo((i * w) / 16, 0); c.lineTo((i * w) / 16, h); c.stroke(); c.beginPath(); c.moveTo(0, (i * h) / 16); c.lineTo(w, (i * h) / 16); c.stroke(); } (V.buildings || []).forEach((q) => { c.fillStyle = NEON.magenta; c.fillRect((q.x / 48) * w, (q.y / 48) * h, (q.w / 48) * w, (q.d / 48) * h); }); });
        const tp = new THREE.Mesh(new THREE.CircleGeometry(0.88, 40), texMat(top, { emissive: true, ei: 1.3 })); owned.geos.push(tp.geometry); tp.rotation.x = -Math.PI / 2; tp.position.y = 0.91; p.add(tp);
        const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), new THREE.MeshBasicMaterial({ color: NEON.cyan, wireframe: true, transparent: true, opacity: 0.6 })); owned.geos.push(holo.geometry); owned.mats.push(holo.material); holo.position.y = 1.55; p.add(holo);
        anims.push((t) => { holo.rotation.y = t * 0.6; holo.rotation.x = t * 0.25; holo.position.y = 1.55 + Math.sin(t * 1.3) * 0.05; });
        block(x, z, 1.8, 1.8);
        item([p], { label: 'Holo map', verb: 'Scan the town', spot: spot({ x, z: z + 1.4, face: Math.PI, kind: 'stand', label: 'holo map' }), use: () => ({ title: 'Holo map of Lowtown', lines: (V.buildings || []).map((q) => `${q.name} — ${q.resident || 'empty'}`) }) });
      },
      podium(x, z) { const p = piece(x, z, 0); box(p, 0, 0, 0, 0.7, 1.15, 0.5, mat('#1c1a26', { r: 0.4, m: 0.3 })); box(p, 0, 0.6, 0.255, 0.4, 0.4, 0.01, glow(NEON.gold, 1.6)); cyl(p, 0.15, 1.15, -0.1, 0.01, 0.3, mat('#111', {})); sph(p, 0.15, 1.47, -0.05, 0.04, mat('#222', { m: 0.8, r: 0.3 })); p.blk(0, 0, 0.7, 0.5); item([p], { label: 'Podium', verb: 'Give a speech', spot: spot({ x, z: z - 0.6, face: 0, kind: 'stand', label: 'podium' }), use: () => ({ title: 'Town Hall podium', lines: ['🎤 "Welcome to Nyota Sprawl, crew."', ...agents().map((a) => `${a.name}: ${statusLine(a)}`)] }) }); },
      antenna(x, z) { const p = piece(x, z); box(p, 0, 0, 0, 0.8, 0.5, 0.8, mat('#1b1d24', { r: 0.4, m: 0.7 })); cyl(p, 0, 0.5, 0, 0.04, 2.0, mat('#c9ccd4', { r: 0.2, m: 1 })); const rings = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.25 + i * 0.18, 0.012, 6, 32), glow(NEON.magenta, 2.5)); owned.geos.push(r.geometry); r.rotation.x = Math.PI / 2; r.position.y = 2.3; p.add(r); return r; }); anims.push((t) => rings.forEach((r, i) => { const k = (t * 0.6 + i / 3) % 1; r.scale.setScalar(0.4 + k * 1.6); r.material.emissiveIntensity = 2.5 * (1 - k); })); block(x, z, 0.8, 0.8); },
      crate(x, z, s = 0.7, color = '#6a4a2a') { box(g, x, 0, z, s, s, s, mat(color, { r: 0.9 })); block(x, z, s, s); },
      rug(x, z, w, d, color) { const r = box(g, x, 0, z, w, 0.012, d, mat(color, { r: 1 })); box(g, x, 0.002, z, w - 0.25, 0.012, d - 0.25, mat('#000000', { r: 1, a: 0.2 })); return r; },
      lamp(x, z, color = '#ffd79a') { const p = piece(x, z); cyl(p, 0, 0, 0, 0.18, 0.03, mat('#111', {})); cyl(p, 0, 0.03, 0, 0.02, 1.5, mat('#9aa0aa', { m: 0.9, r: 0.3 })); const sh = cyl(p, 0, 1.45, 0, 0.2, 0.28, mat('#ebe6da', { r: 0.9, a: 0.9 })); sph(p, 0, 1.55, 0, 0.06, glow(color, 3)); block(x, z, 0.36, 0.36); },
      neonSign(side, along, y, lines, color) {
        const ws = side === 'back' ? back : side === 'left' ? left : right; const [x, z, ry] = side === 'back' ? [along, -D / 2 + 0.04, 0] : side === 'left' ? [-W / 2 + 0.04, along, Math.PI / 2] : [W / 2 - 0.04, along, -Math.PI / 2];
        const t = tex(512, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.font = '700 64px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = color; c.shadowBlur = 18; c.fillStyle = color; c.fillText(lines, w / 2, h / 2); c.shadowBlur = 0; c.fillStyle = '#ffffff'; c.globalAlpha = 0.5; c.fillText(lines, w / 2, h / 2); c.globalAlpha = 1; });
        const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }); owned.mats.push(m);
        const s = add(ws.up, PLANE, m, x, y, z, 2.4, 0.6, 1); s.rotation.y = ry; return s;
      },
    };

    // ---------- screen drawings ----------
    function drawCode(c, w, h, t, owner) {
      const a = owner && who(owner);
      if (a) { text(c, [[a.name, NEON.gold], [a.status === 'working' ? 'WORKING' : a.status === 'meeting' ? 'IN A MEETING' : 'IDLE', a.status === 'working' ? NEON.green : a.status === 'meeting' ? NEON.purple : '#8a8fa0'], ...wrap(a.status === 'working' ? (a.task || 'task running') : 'no task right now', 22).slice(0, 4)], w, h, { size: Math.round(h / 8) }); return; }
      c.fillStyle = '#05070c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 9; i += 1) { c.fillStyle = [NEON.cyan, NEON.magenta, '#8a8fa0', NEON.gold][i % 4]; c.globalAlpha = 0.8; c.fillRect(10 + (i % 3) * 12, 10 + i * (h / 10), 30 + ((i * 53) % 90), 5); } c.globalAlpha = 1;
    }
    function wrap(s, n) { const out = []; let line = ''; String(s).split(/\s+/).forEach((wd) => { if ((line + ' ' + wd).trim().length > n) { if (line) out.push(line); line = wd; } else line = (line + ' ' + wd).trim(); }); if (line) out.push(line); return out; }
    function drawGame(c, w, h, t, game, color, playing, score) {
      c.fillStyle = '#04030a'; c.fillRect(0, 0, w, h);
      if (game === 'NEON RACER') { for (let i = 0; i < 10; i += 1) { const k = ((t * (playing ? 1.6 : 0.6) + i / 10) % 1); c.fillStyle = color; c.globalAlpha = k; c.fillRect(w / 2 - k * w * 0.5, h * 0.4 + k * h * 0.6, k * w, 2); } c.globalAlpha = 1; c.fillStyle = NEON.gold; c.fillRect(w / 2 - 8 + Math.sin(t * 2) * 20, h * 0.82, 16, 10); }
      else if (game === 'STATIC INVADERS') { for (let i = 0; i < 18; i += 1) { c.fillStyle = i % 2 ? NEON.green : color; c.fillRect(14 + (i % 6) * 22 + Math.sin(t * 1.5) * 10, 12 + Math.floor(i / 6) * 16, 12, 8); } c.fillStyle = NEON.cyan; c.fillRect(w / 2 - 8 + Math.sin(t * 1.1) * 40, h - 16, 16, 6); if (playing) { c.fillRect(w / 2 + Math.sin(t * 1.1) * 40, h - 16 - ((t * 120) % h), 2, 6); } }
      else { const bx = w / 2 + Math.sin(t * 2.3) * (w / 2 - 10), by = h / 2 + Math.cos(t * 3.1) * (h / 2 - 10); c.fillStyle = color; c.fillRect(6, by - 14, 4, 28); c.fillRect(w - 10, h - by - 14, 4, 28); c.fillStyle = '#fff'; c.fillRect(bx - 3, by - 3, 6, 6); for (let y = 0; y < h; y += 12) c.fillRect(w / 2 - 1, y, 2, 6); }
      c.fillStyle = '#fff'; c.font = '700 12px monospace'; c.fillText(playing ? `SCORE ${score}` : 'INSERT COIN', 8, 14);
    }
    function paint(c, w, h) { c.fillStyle = ['#f4efe4', '#1b1630', '#0d2630'][Math.floor(rnd() * 3)]; c.fillRect(0, 0, w, h); for (let i = 0; i < 14; i += 1) { c.strokeStyle = [NEON.magenta, NEON.cyan, NEON.gold, '#ff5a3a', '#3d8a4a'][Math.floor(rnd() * 5)]; c.lineWidth = 4 + rnd() * 14; c.lineCap = 'round'; c.beginPath(); c.moveTo(rnd() * w, rnd() * h); c.quadraticCurveTo(rnd() * w, rnd() * h, rnd() * w, rnd() * h); c.stroke(); } }
    const boardDraw = (title) => (c, w, h) => text(c, [[title, NEON.gold], ...agents().map((a) => [`${a.name.padEnd(12).slice(0, 12)} ${a.status === 'working' ? 'WORKING' : a.status === 'meeting' ? 'MEETING' : 'idle'}`, a.status === 'working' ? NEON.green : a.status === 'meeting' ? NEON.purple : '#8a8fa0'])], w, h, { size: Math.round(h / 9) });
    const noFeed = (title, color) => (c, w, h, t = 0) => { text(c, [[title, color], ['NO LIVE FEED CONNECTED', '#8a8fa0'], ['(nothing here is made up)', '#5a5f70']], w, h, { size: Math.round(h / 8) }); c.strokeStyle = color; c.globalAlpha = 0.35; c.beginPath(); for (let x = 0; x < w; x += 4) c.lineTo(x, h * 0.78 + Math.sin(x * 0.05 + t) * 3); c.stroke(); c.globalAlpha = 1; };
    const boardUse = (title) => () => ({ title, lines: agents().map((a) => `${a.name}: ${statusLine(a)}`) });
    const computerInfo = (owner) => { const a = owner && who(owner); if (!a) return { title: 'Computer', lines: ['Nobody owns this desk yet.', 'Ask Jarvis in the cockpit to put an agent to work.'], link: ['Open Jarvis', '/'] }; return { title: `${a.name}'s computer`, lines: [`Status: ${statusLine(a)}`, a.status === 'working' ? 'This is the real task from the village server.' : 'Not connected to a task right now, so nothing is running here.'], link: ['Ask Jarvis', '/'] }; };

    // ---------- room layouts ----------
    const L = TH.layout || (() => {});
    L({ KIT, W, D, b, spot, item, block, boardDraw, boardUse, noFeed, NEON, mat, box, g, anims });

    // Light switch by the door (on the low stub so it never hides).
    const sw = box(g, -DW / 2 - 0.35, 1.0, D / 2 - 0.02, 0.1, 0.16, 0.04, mat('#ebe6da', { r: 0.5 }));
    sw.position.y = 1.08; const swD = box(g, -DW / 2 - 0.35, 1.04, D / 2 - 0.05, 0.03, 0.06, 0.03, glow(NEON.green, 2));
    let lightsOn = true;
    item([sw, swD], { label: 'Light switch', verb: 'Lights on / off', spot: spot({ x: -DW / 2 - 0.35, z: D / 2 - 0.7, face: 0, kind: 'stand', label: 'switch', noIdle: true }), use: () => { lightsOn = !lightsOn; lights.forEach((l) => { l.visible = lightsOn; }); return { title: 'Lights', lines: [lightsOn ? 'Lights on.' : 'Lights off. Neon only.'] }; } });
    const exit = spot({ x: 0, z: D / 2 - 0.55, face: 0, kind: 'exit', label: 'door', noIdle: true });
    item([doorMat], { label: 'Door', verb: 'Leave', spot: exit, exit: true, use: () => ({ exit: true }) });

    // ---------- walking grid ----------
    const CELL = 0.2, NX = Math.ceil(W / CELL), NZ = Math.ceil(D / CELL), R = 0.26;
    const free = (x, z) => {
      if (Math.abs(x) > W / 2 - 0.3) return false;
      if (z < -D / 2 + 0.3) return false;
      if (z > D / 2 - 0.3 && !(Math.abs(x) < DW / 2 - 0.2 && z < D / 2 + 0.2)) return false;
      for (const q of blockers) if (x > q[0] - R && x < q[2] + R && z > q[1] - R && z < q[3] + R) return false;
      return true;
    };
    // Seats sit next to (or under) furniture edges, so a seat is always walkable for whoever is going to sit in it.
    const nearSpot = (x, z) => spots.some((s) => Math.hypot(s.x - x, s.z - z) < 0.22);
    const isWalkable = (x, z) => free(x, z) || nearSpot(x, z);
    const cellOf = (x, z) => [Math.max(0, Math.min(NX - 1, Math.floor((x + W / 2) / CELL))), Math.max(0, Math.min(NZ - 1, Math.floor((z + D / 2) / CELL)))];
    const centre = (i, j) => [-W / 2 + (i + 0.5) * CELL, -D / 2 + (j + 0.5) * CELL];
    const walk = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j += 1) for (let i = 0; i < NX; i += 1) { const [x, z] = centre(i, j); walk[j * NX + i] = free(x, z) ? 1 : 0; }
    const nearestFree = (x, z) => { const [ci, cj] = cellOf(x, z); let best = null, bd = 1e9; for (let r = 0; r < 14 && !best; r += 1) for (let j = cj - r; j <= cj + r; j += 1) for (let i = ci - r; i <= ci + r; i += 1) { if (i < 0 || j < 0 || i >= NX || j >= NZ || !walk[j * NX + i]) continue; const [cx, cz] = centre(i, j); const d = Math.hypot(cx - x, cz - z); if (d < bd) { bd = d; best = [i, j]; } } return best; };
    const clear = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.08); for (let k = 1; k < n; k += 1) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; if (!free(x, z)) return false; } return true; };
    const path = (fx, fz, tx, tz) => {
      const s = nearestFree(fx, fz), e = nearestFree(tx, tz); if (!s || !e) return null;
      const prev = new Int32Array(NX * NZ).fill(-1), si = s[1] * NX + s[0], ei = e[1] * NX + e[0]; prev[si] = si; const q = [si];
      for (let h = 0; h < q.length && prev[ei] < 0; h += 1) { const c = q[h], ci = c % NX, cj = (c / NX) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NX || j >= NZ) continue; const n = j * NX + i; if (prev[n] >= 0 || !walk[n]) continue; if (di && dj && (!walk[cj * NX + i] || !walk[j * NX + ci])) continue; prev[n] = c; q.push(n); } }
      if (prev[ei] < 0) return null;
      const cells = []; for (let c = ei; c !== si; c = prev[c]) cells.push(c); cells.reverse();
      const pts = cells.map((c) => centre(c % NX, (c / NX) | 0)); pts.push([tx, tz]);
      // Smooth: skip corners that have a clear straight line.
      const out = []; let ax = fx, az = fz, k = 0;
      while (k < pts.length) { let far = k; for (let m = pts.length - 1; m > k; m -= 1) if (clear(ax, az, pts[m][0], pts[m][1])) { far = m; break; } out.push(pts[far]); [ax, az] = pts[far]; k = far + 1; }
      return out;
    };

    // ---------- every frame ----------
    let liveT = 0;
    const update = (t, dt, cam) => {
      anims.forEach((f) => f(t, dt));
      if (cam) walls.forEach((w) => { w.up.visible = (cam.x - w.cx) * w.nx + (cam.z - w.cz) * w.nz < 0.2; });
      liveT -= dt; if (liveT <= 0) { liveT = 2; live.forEach((s) => s.userData.redraw(t)); }
    };
    const pickables = [floor]; items.forEach((it) => it.meshes.forEach((m) => pickables.push(m)));
    const dispose = () => { owned.geos.forEach((x) => x.dispose()); owned.mats.forEach((x) => x.dispose()); owned.texs.forEach((x) => x.dispose()); };
    let meshes = 0; g.traverse((o) => { if (o.isMesh) meshes += 1; });
    return { group: g, W, D, H: HC, name: b.name, door: { x: 0, z: D / 2 - 0.55 }, exit, spots, items, pickables, floor, isWalkable, free, path, update, dispose, meshes, lights, theme: TH };
  };

  // ---------- one layout per building ----------
  // layout({ KIT, W, D, ... }) places furniture in metres; (0,0) is the room centre, the door is at +z.
  const THEMES = {
    _default: { floor: 'wood', wall: '#2a2630', layout: ({ KIT, W, D }) => { KIT.desk(0, -D / 2 + 1.2, 0, {}); KIT.sofa(-W / 2 + 1.4, 0.5, Math.PI / 2); KIT.plant(W / 2 - 0.6, -D / 2 + 0.6); } },
    townhall: { floor: 'marble', wall: '#2c2836', neon: NEON.gold, door: NEON.gold, windowX: 0, lights: [[-0.25, 2.8, -0.15, '#ffe4c4'], [0.25, 2.8, -0.15, '#ffe4c4'], [0, 2.8, 0.25, '#ffd6a0']],
      layout: ({ KIT, W, D, boardDraw, boardUse, NEON }) => {
        KIT.rug(0, -0.3, 5.6, 3.6, '#4a1a2a'); KIT.table(0, -0.3, 4.2, 1.5, { chairs: 8, ends: true, meet: true, glowEdge: NEON.gold, top: '#241e18' });
        KIT.podium(0, -D / 2 + 1.1); KIT.wallScreen('left', -1.2, 1.8, 2.6, 1.5, boardDraw('VILLAGE STATUS'), { label: 'Village status board', verb: 'Read', use: boardUse('Village status (live from the server)') });
        KIT.desk(W / 2 - 1.3, D / 2 - 2.0, -Math.PI / 2, { owner: 'sammie', chair: '#3a2a5a' });
        KIT.shelf(W / 2 - 0.3, -D / 2 + 1.6, -Math.PI / 2, 1.8); KIT.plant(-W / 2 + 0.6, -D / 2 + 0.6, 1.3); KIT.plant(W / 2 - 0.6, -D / 2 + 0.6, 1.3); KIT.plant(-W / 2 + 0.6, D / 2 - 0.8); KIT.coffee(-W / 2 + 0.5, D / 2 - 2.2, Math.PI / 2);
        KIT.neonSign('back', -W / 2 + 2.2, 2.4, 'TOWN HALL', NEON.gold);
      } },
    malik: { floor: 'concrete', wall: '#262a30', neon: NEON.cyan, lights: [[-0.25, 2.8, 0, '#d8ecff'], [0.25, 2.8, 0, '#d8ecff']],
      layout: ({ KIT, W, D, NEON }) => {
        KIT.desk(-W / 2 + 1.6, -D / 2 + 1.2, 0, { owner: 'malik', monitors: 2 }); KIT.workbench(1.4, -D / 2 + 1.0, 0); KIT.workbench(1.4, 0.8, Math.PI);
        KIT.pegboard('back', 1.4); KIT.shelf(W / 2 - 0.3, 0.4, -Math.PI / 2, 2.0); KIT.crate(-W / 2 + 0.6, D / 2 - 1.0); KIT.crate(-W / 2 + 0.6, D / 2 - 1.75, 0.6, '#5a4024'); KIT.crate(-W / 2 + 1.35, D / 2 - 1.0, 0.55, '#3a5a8a');
        KIT.coffee(-W / 2 + 0.5, 0.2, Math.PI / 2); KIT.neonSign('left', -0.6, 2.3, 'MAKER FACTORY', NEON.cyan);
      } },
    moneybagyo: { floor: 'carpet', wall: '#1f2a26', neon: NEON.gold, door: NEON.gold, windowX: -2.2, lights: [[0, 2.8, 0, '#ffe8b0', 30]],
      layout: ({ KIT, W, D, NEON }) => {
        KIT.vault(W / 2 - 2.2); KIT.desk(-W / 2 + 2.0, -0.2, Math.PI / 2 * 0, { owner: 'moneybagyo', top: '#3a2414', chair: '#2a3a2a', mugColor: '#d4af61' });
        KIT.gold(W / 2 - 0.8, -D / 2 + 2.1); KIT.gold(W / 2 - 0.8, -D / 2 + 2.8); KIT.sofa(W / 2 - 1.2, D / 2 - 1.6, Math.PI, '#1f3a2a', 2); KIT.rug(W / 2 - 1.6, D / 2 - 2.1, 2.6, 1.6, '#2a1a0a');
        KIT.shelf(-W / 2 + 0.3, D / 2 - 2.0, Math.PI / 2, 1.6); KIT.plant(-W / 2 + 0.6, -D / 2 + 0.6, 1.2); KIT.neonSign('left', -1.4, 2.3, '$ FINANCE', NEON.gold);
      } },
    claudy: { floor: 'concrete', wall: '#1c2230', neon: NEON.cyan, lights: [[-0.25, 2.8, 0.05, '#cfe2ff'], [0.25, 2.8, 0.05, '#cfe2ff']], noWindow: true,
      layout: ({ KIT, W, D, noFeed, NEON }) => {
        KIT.wallScreen('back', 0, 1.8, 4.2, 2.0, noFeed('NYOTA NEWS · AI', NEON.cyan), { label: 'News wall', verb: 'Watch', use: () => ({ title: 'News wall', lines: ['No live news feed is connected, so nothing is shown.', 'Claudy can fetch real AI news when you ask Jarvis.'] }) });
        KIT.desk(-1.8, 0.2, 0, { owner: 'claudy', monitors: 2 }); KIT.desk(1.8, 0.2, 0, { monitors: 1 }); KIT.desk(0, 2.0, Math.PI, { monitors: 1 });
        KIT.rack(W / 2 - 0.5, -D / 2 + 1.4, -Math.PI / 2); KIT.rack(W / 2 - 0.5, -D / 2 + 2.4, -Math.PI / 2); KIT.coffee(-W / 2 + 0.5, D / 2 - 1.8, Math.PI / 2); KIT.plant(-W / 2 + 0.6, -D / 2 + 0.6);
      } },
    scouty: { floor: 'carpet', wall: '#24202e', neon: NEON.magenta, lights: [[0, 2.8, -0.1, '#e8d8ff', 22]],
      layout: ({ KIT, W, D, boardDraw, boardUse, NEON }) => {
        KIT.holoTable(0, -0.3); KIT.desk(-W / 2 + 1.6, -D / 2 + 1.2, 0, { owner: 'scouty', monitors: 2, chair: '#4a1a3a' });
        KIT.wallScreen('right', -0.8, 1.7, 2.6, 1.4, boardDraw('INTEL · CREW'), { label: 'Intel board', verb: 'Read', use: boardUse('Intel board (live crew status)') });
        KIT.shelf(W / 2 - 1.3, -D / 2 + 0.3, 0, 1.8); KIT.sofa(-W / 2 + 1.3, D / 2 - 1.8, Math.PI / 2, '#3a1a3a'); KIT.lamp(W / 2 - 0.6, D / 2 - 1.2, '#ff9ae6'); KIT.neonSign('left', -1.2, 2.3, 'INTEL', NEON.magenta);
      } },
    blandsheep: { floor: 'checker', wall: '#1a1a20', neon: NEON.green, door: NEON.green, lights: [[-0.2, 2.8, -0.1, '#ffffff', 22], [0.2, 2.8, 0.1, '#ffffff', 22]],
      layout: ({ KIT, W, D, NEON }) => {
        KIT.clothesRack(-W / 2 + 1.6, -0.6, Math.PI / 2, ['#15151a', '#d4af61', '#7a3fd0', '#19c8e0', '#15151a', '#e83fa8']); KIT.clothesRack(-W / 2 + 1.6, 1.4, Math.PI / 2, ['#ebe6da', '#15151a', '#3dff8a', '#15151a', '#d4af61']);
        KIT.mannequin(-0.6, -D / 2 + 1.2, 0, '#15151a'); KIT.mannequin(0.6, -D / 2 + 1.2, 0, '#d4af61'); KIT.mannequin(1.8, -D / 2 + 1.2, 0, '#7a3fd0');
        const c = KIT.counter(W / 2 - 1.2, 0.8, 2.0, -Math.PI / 2, { neon: NEON.green, top: '#15151a', color: '#1b1a20' });
        KIT.neonSign('back', -W / 2 + 2.0, 2.3, 'BLANDSHEEP', NEON.green); KIT.plant(W / 2 - 0.6, -D / 2 + 0.6); KIT.rug(0.4, 0.6, 2.2, 2.2, '#2a2a30');
        KIT.sofa(0.6, D / 2 - 1.3, Math.PI, '#2a2a30', 2);
      } },
    spike: { floor: 'wood', wall: '#2a2228', neon: NEON.gold, door: NEON.gold, lights: [[-0.2, 2.8, -0.1, '#ffe0b8'], [0.25, 2.8, 0.15, '#ffd0e8', 18]],
      layout: ({ KIT, W, D, NEON }) => {
        KIT.desk(-W / 2 + 1.8, -D / 2 + 1.2, 0, { owner: 'spike', monitors: 2, chair: '#3a2a14', mugColor: '#d4af61' }); KIT.easel(1.2, -D / 2 + 1.4, 0); KIT.easel(2.6, -D / 2 + 1.7, -0.5);
        KIT.sofa(-W / 2 + 1.3, D / 2 - 2.0, Math.PI / 2, '#5a3a1a', 2); KIT.rug(-W / 2 + 2.4, D / 2 - 2.0, 2.4, 2.6, '#3a1a2a'); KIT.lamp(-W / 2 + 0.6, D / 2 - 0.8);
        KIT.shelf(W / 2 - 0.3, 0.6, -Math.PI / 2, 2.0); KIT.plant(W / 2 - 0.6, -D / 2 + 0.6, 1.2); KIT.neonSign('left', -1.6, 2.3, 'CREATE', NEON.gold);
      } },
    sammie: { floor: 'marble', wall: '#28202e', neon: NEON.purple, door: NEON.purple, lights: [[0, 2.8, 0, '#f0e0ff', 28]],
      layout: ({ KIT, W, D, boardDraw, boardUse, NEON }) => {
        KIT.desk(0, -D / 2 + 1.5, 0, { owner: 'sammie', w: 2.2, monitors: 2, top: '#1a1420', chair: '#4a2a6a' });
        KIT.wallScreen('left', -0.8, 1.7, 2.4, 1.4, boardDraw('CREW SCHEDULE'), { label: 'Crew board', verb: 'Read', use: boardUse('Crew status (live)') });
        KIT.table(W / 2 - 1.8, D / 2 - 2.0, 1.4, 1.4, { round: true, chairs: 4, meet: true }); KIT.shelf(W / 2 - 0.3, -D / 2 + 1.4, -Math.PI / 2, 1.6);
        KIT.plant(-W / 2 + 0.6, D / 2 - 0.8, 1.2); KIT.coffee(-W / 2 + 0.5, 0.6, Math.PI / 2); KIT.neonSign('back', W / 2 - 2.0, 2.4, 'EXECUTIVE', NEON.purple);
      } },
    arcade: { floor: 'carpet', wall: '#120e1e', neon: NEON.magenta, door: NEON.magenta, noWindow: true, lights: [[0, 2.8, 0, '#b06cff', 16]],
      layout: ({ KIT, W, D, NEON }) => {
        ['NEON RACER', 'STATIC INVADERS', 'GRID PONG', 'NEON RACER', 'STATIC INVADERS'].forEach((gm, i) => KIT.arcade(-W / 2 + 1.0 + i * 1.0, -D / 2 + 0.55, 0, [NEON.magenta, NEON.cyan, NEON.gold, NEON.green, NEON.purple][i], gm));
        KIT.arcade(W / 2 - 0.55, -0.4, -Math.PI / 2, NEON.cyan, 'GRID PONG'); KIT.arcade(W / 2 - 0.55, 0.7, -Math.PI / 2, NEON.magenta, 'NEON RACER');
        KIT.counter(-W / 2 + 0.5, 1.2, 2.2, Math.PI / 2, { stools: 0, neon: NEON.cyan, label: 'prize counter' }); KIT.sofa(0.2, D / 2 - 1.4, Math.PI, '#3a1a5a', 3); KIT.neonSign('back', W / 2 - 1.6, 2.5, 'ARCADE', NEON.magenta);
      } },
    ramen: { floor: 'wood', wall: '#2a1a16', neon: '#ff5a3a', door: '#ff5a3a', lights: [[-0.2, 2.6, -0.1, '#ffc890'], [0.2, 2.6, -0.1, '#ffc890']],
      layout: ({ KIT, W, D, NEON, mat, box, g, item, anims }) => {
        const c = KIT.counter(0, -D / 2 + 1.9, W - 3.0, 0, { stools: 5, neon: '#ff5a3a', top: '#6a4a2a', color: '#2a1a14', stool: '#8a1a1a', label: 'ramen counter' });
        KIT.kitchen('back', -0.4, W - 3.4);
        const bowls = c.stools.map((s) => { const bw = box(g, s.x, 0.99, s.z - 0.48, 0.26, 0.09, 0.26, mat('#ebe6da', { r: 0.4 })); const soup = box(g, s.x, 1.075, s.z - 0.48, 0.22, 0.02, 0.22, mat('#c8742a', { r: 0.3 })); const st = box(g, s.x, 1.12, s.z - 0.48, 0.07, 0.07, 0.07, mat('#ffffff', { a: 0.22 })); [bw, soup, st].forEach((m) => { m.visible = false; }); return [bw, soup, st]; });
        let served = 0; anims.push((t, dt) => { if (served > 0) served -= dt; bowls.forEach(([bw, soup, st], i) => { const on = served > 0; bw.visible = soup.visible = st.visible = on; if (on) { const k = (t * 0.7 + i / 5) % 1; st.position.y = 1.12 + k * 0.35; st.scale.setScalar(0.07 + k * 0.08); } }); });
        item([c], { label: 'Ramen counter', verb: 'Order ramen', spot: c.stools[2], use: () => { served = 40; return { title: 'Ramen Shop', lines: ['🍜 Five bowls of tonkotsu coming right up.'] }; } });
        KIT.table(-W / 2 + 1.4, D / 2 - 1.7, 0.9, 0.9, { round: true, chairs: 3, chair: '#5a2a1a' }); KIT.table(W / 2 - 1.4, D / 2 - 1.7, 0.9, 0.9, { round: true, chairs: 3, chair: '#5a2a1a' });
        KIT.neonSign('left', -0.8, 2.3, 'RAMEN ラーメン', '#ff5a3a');
      } },
    workshop: { floor: 'concrete', wall: '#2a2620', neon: NEON.amber, door: NEON.amber, lights: [[0, 2.85, 0, '#fff0d8', 32]],
      layout: ({ KIT, W, D }) => { KIT.carLift(0.4, -0.6); KIT.workbench(-W / 2 + 1.6, D / 2 - 1.5, Math.PI); KIT.pegboard('left', -0.8); KIT.shelf(W / 2 - 0.3, D / 2 - 1.6, -Math.PI / 2, 1.8); KIT.crate(W / 2 - 0.6, -D / 2 + 0.6, 0.7, '#3a3a42'); KIT.coffee(-W / 2 + 0.5, -D / 2 + 1.0, Math.PI / 2); } },
    trading: { floor: 'carpet', wall: '#141a24', neon: NEON.green, door: NEON.green, lights: [[0, 2.8, 0, '#d8f0ff', 22]],
      layout: ({ KIT, W, D, noFeed, NEON }) => {
        KIT.desk(0, -D / 2 + 1.3, 0, { monitors: 3, w: 2.2, draw: noFeed('MARKETS', NEON.green), label: 'Trading screens', use: () => ({ title: 'Trading screens', lines: ['No live market data is connected, so no prices are shown.', 'Ask Jarvis for a free quick stock or crypto snapshot.'] , link: ['Ask Jarvis', '/'] }) });
        KIT.wallScreen('right', -0.4, 1.8, 2.4, 1.2, noFeed('TICKER', NEON.green), { label: 'Ticker wall', verb: 'Watch', use: () => ({ title: 'Ticker wall', lines: ['No live feed connected.'] }) });
        KIT.sofa(-W / 2 + 1.3, 0.8, Math.PI / 2, '#1a2a3a', 2); KIT.plant(W / 2 - 0.6, D / 2 - 0.9);
      } },
    family: { floor: 'wood', wall: '#3a2e2a', neon: NEON.amber, door: NEON.amber, lights: [[-0.2, 2.6, -0.1, '#ffd8a8'], [0.25, 2.6, 0.2, '#ffd8a8', 18]],
      layout: ({ KIT, W, D, boardDraw }) => {
        KIT.sofa(-1.0, 0.9, Math.PI, '#6a3a2a', 3); KIT.tv(-1.0, -D / 2 + 0.5, 0, boardDraw('FAMILY TV · CREW')); KIT.rug(-1.0, -0.2, 3.0, 2.0, '#5a2a1a');
        KIT.bed(W / 2 - 1.0, -D / 2 + 1.3, 0); KIT.kitchen('left', D / 2 - 2.2, 1.6); KIT.table(1.6, D / 2 - 1.5, 1.2, 0.8, { chairs: 2, chair: '#4a3020' }); KIT.plant(-W / 2 + 0.6, -D / 2 + 0.6); KIT.lamp(W / 2 - 0.5, D / 2 - 0.7);
      } },
    outreach: { floor: 'concrete', wall: '#1a1e26', neon: NEON.magenta, door: NEON.magenta, lights: [[0, 2.8, 0, '#e0e0ff', 20]],
      layout: ({ KIT, W, D, noFeed, NEON }) => {
        KIT.antenna(W / 2 - 1.0, -D / 2 + 1.0);
        KIT.desk(-1.2, -D / 2 + 1.3, 0, { monitors: 2, draw: noFeed('SIGNALS', NEON.magenta), label: 'Radio console', use: () => ({ title: 'Signal Station', lines: ['No outreach channel is connected yet (open position).', 'Nothing is sent from here.'] }) });
        KIT.rack(-W / 2 + 0.5, 0.6, Math.PI / 2); KIT.sofa(1.0, D / 2 - 1.3, Math.PI, '#2a2a3a', 2); KIT.neonSign('left', -1.2, 2.3, 'SIGNAL', NEON.magenta);
      } },
  };

  V.Interiors3D = { build, THEMES };
})();
