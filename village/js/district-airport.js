// district-airport.js — "Nyota International", the big airport on flat ground west of Lowtown.
// window.NyotaAirport.build(THREE, opts) -> { group, isWalkable, excludes, carLoops, views, update, setDepartures }
// World units: 1 unit = 1 town tile, x east, z south, y up. Lowtown spans x,z -24..24; the west road leaves town at z = 0.5.
// The airport zone is x -112..-26, z -40..32, all flat (y = 0).
// Honesty rule: the departure board lists ONLY agents that /village/state says are connected AND working, with their real task.
// The airliner that lands and takes off is background traffic (like the cars); it is not an agent.
(() => {
  function build(THREE, opts = {}) {
    const P = Object.assign({ cyan: '#19e3f2', magenta: '#ff3fa4', purple: '#9a6cff', green: '#4fe07a', amber: '#ffb24c', gold: '#d4af61', red: '#ff3b3b', bone: '#ebe6da' }, opts.palette || {});
    const maxAniso = opts.maxAniso || 8;
    const group = new THREE.Group(); group.name = 'NyotaAirport';
    const ZONE = { x0: -112, x1: -26, z0: -40, z1: 32 };
    const RW = { x0: -98, x1: -36, z: -24, w: 3.8 }; // main runway (27 / 09)
    const TW = { z: -17.5, w: 1.6 };                   // parallel taxiway
    const solids = [];
    let seed = 7700;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    // ---------- tools ----------
    const canvasTex = (w, h, draw, srgb = true) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t;
    };
    const mats = new Map();
    const std = (color, r = 0.6, m = 0.2, extra = {}) => {
      const k = color + r + m + JSON.stringify(extra);
      if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: r, metalness: m }, extra)));
      return mats.get(k);
    };
    const glowM = (color) => { const k = 'g' + color; if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial({ color, toneMapped: false })); return mats.get(k); };
    const addM = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const mesh = (geo, m, parent = group, cast = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };
    const box = (p, x, y, z, w, h, d, m, cast = true) => { const o = mesh(new THREE.BoxGeometry(w, h, d), m, p, cast); o.position.set(x, y + h / 2, z); return o; };
    const flat = (x, z, w, d, m, y = 0.01) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); o.receiveShadow = true; group.add(o); return o; };
    const solid = (x, z, w, d) => solids.push({ x, z, w, d });
    const pool = (x, z, r, color, op = 0.16) => { const o = flat(x, z, r * 2, r * 2, Object.assign(addM(color, op), { map: poolTex }), 0.03); o.renderOrder = 2; return o; };
    const poolTex = canvasTex(128, 128, (x, W) => { const g = x.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#888'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, W, W); });

    // ---------- ground: grass field, apron concrete, roads ----------
    const field = canvasTex(1024, 1024, (x, W, H) => {
      x.fillStyle = '#0b120e'; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 9000; i += 1) { x.fillStyle = ['#0e1712', '#09100c', '#121c15', '#0a0f0b'][i % 4]; x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 5, 1 + rnd() * 3); }
    });
    field.wrapS = field.wrapT = THREE.RepeatWrapping; field.repeat.set(6, 5);
    flat((ZONE.x0 + ZONE.x1) / 2, (ZONE.z0 + ZONE.z1) / 2, ZONE.x1 - ZONE.x0, ZONE.z1 - ZONE.z0, new THREE.MeshStandardMaterial({ map: field, roughness: 0.95, metalness: 0 }), 0.004);

    // Runway with painted markings (piano keys, numbers, centreline, touchdown zones), drawn once at high resolution.
    const RL = RW.x1 - RW.x0;
    const rwTex = canvasTex(4096, 256, (x, W, H) => {
      x.fillStyle = '#0d0d11'; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 26000; i += 1) { x.fillStyle = rnd() < 0.5 ? '#121218' : '#0a0a0d'; x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 1 + rnd() * 2); }
      // Tyre marks near both touchdown zones.
      x.globalAlpha = 0.35; x.fillStyle = '#050506';
      for (let i = 0; i < 60; i += 1) { const end = i % 2 ? 0.12 : 0.88; x.fillRect((end + (rnd() - 0.5) * 0.12) * W, H * (0.38 + rnd() * 0.24), 30 + rnd() * 140, 3 + rnd() * 4); }
      x.globalAlpha = 1; x.fillStyle = '#e8e6df';
      x.fillRect(0, 8, W, 5); x.fillRect(0, H - 13, W, 5); // edge lines
      for (let px = 300; px < W - 300; px += 110) x.fillRect(px, H / 2 - 3, 60, 6); // centreline
      [[18, 1], [W - 18 - 64, -1]].forEach(([px]) => { for (let k = 0; k < 8; k += 1) x.fillRect(px, 24 + k * 26 + (k >= 4 ? 14 : 0), 64, 14); }); // piano keys
      [[0.1, 1], [0.9, -1]].forEach(([f]) => { for (let s = 0; s < 3; s += 1) { const px = f * W + (f < 0.5 ? 1 : -1) * s * 90; x.fillRect(px - 20, 46, 40, 10); x.fillRect(px - 20, H - 56, 40, 10); } }); // touchdown zones
      x.font = '900 120px "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.save(); x.translate(150, H / 2); x.rotate(Math.PI / 2); x.fillText('09', 0, 0); x.restore();
      x.save(); x.translate(W - 150, H / 2); x.rotate(-Math.PI / 2); x.fillText('27', 0, 0); x.restore();
    });
    const rwRough = canvasTex(1024, 64, (x, W, H) => { x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, W, H); x.fillStyle = '#2a2a2a'; for (let i = 0; i < 220; i += 1) { x.globalAlpha = 0.6; x.beginPath(); x.ellipse(rnd() * W, rnd() * H, 4 + rnd() * 18, 1 + rnd() * 4, 0, 0, 6.3); x.fill(); } }, false);
    flat((RW.x0 + RW.x1) / 2, RW.z, RL, RW.w, new THREE.MeshStandardMaterial({ map: rwTex, roughnessMap: rwRough, roughness: 1, metalness: 0.3 }), 0.012);

    // Taxiway, connectors and apron.
    const asphalt = std('#101015', 0.7, 0.25);
    flat((RW.x0 + RW.x1) / 2, TW.z, RL - 4, TW.w, asphalt, 0.011);
    [-92, -74, -56, -42].forEach((cx) => flat(cx, (RW.z + TW.z) / 2, TW.w, TW.z - RW.z, asphalt, 0.0105));
    const apronTex = canvasTex(2048, 512, (x, W, H) => {
      x.fillStyle = '#1a1a21'; x.fillRect(0, 0, W, H);
      x.strokeStyle = '#23232c'; x.lineWidth = 2; for (let px = 0; px < W; px += 64) { x.beginPath(); x.moveTo(px, 0); x.lineTo(px, H); x.stroke(); } for (let py = 0; py < H; py += 64) { x.beginPath(); x.moveTo(0, py); x.lineTo(W, py); x.stroke(); }
      for (let i = 0; i < 90; i += 1) { x.fillStyle = '#121218'; x.globalAlpha = 0.5; x.beginPath(); x.ellipse(rnd() * W, rnd() * H, 10 + rnd() * 40, 4 + rnd() * 14, rnd() * 3, 0, 6.3); x.fill(); }
      x.globalAlpha = 1; x.strokeStyle = '#e0b43c'; x.lineWidth = 6;
      for (let g = 0; g < 5; g += 1) { const gx = ((g * 8 + 6) / 52) * W; x.beginPath(); x.moveTo(gx, H); x.lineTo(gx, H * 0.18); x.quadraticCurveTo(gx, 4, gx - 120, 4); x.stroke(); }
      x.beginPath(); x.moveTo(0, H * 0.06); x.lineTo(W, H * 0.06); x.stroke();
    });
    flat(-66, -5.5, 52, 13, new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.55, metalness: 0.25 }), 0.009);
    flat(-66, (TW.z + -12) / 2, 52, Math.abs(TW.z + 12), std('#16161c', 0.6, 0.2), 0.0085);

    // Roads: access road from the Lowtown west spoke, terminal curb road, car park.
    const roadTex = canvasTex(1024, 64, (x, W, H) => { x.fillStyle = '#0b0b0f'; x.fillRect(0, 0, W, H); x.fillStyle = '#d4af61'; for (let px = 0; px < W; px += 48) x.fillRect(px, H / 2 - 2, 26, 4); x.fillStyle = '#19e3f2'; x.globalAlpha = 0.5; x.fillRect(0, 1, W, 2); x.fillRect(0, H - 3, W, 2); });
    roadTex.wrapS = THREE.RepeatWrapping;
    const road = (x0, z0, x1, z1, w = 3) => {
      const len = Math.hypot(x1 - x0, z1 - z0); const t = roadTex.clone(); t.needsUpdate = true; t.repeat.set(len / 8, 1);
      const o = flat((x0 + x1) / 2, (z0 + z1) / 2, len, w, new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.4 }), 0.013);
      o.rotation.z = -Math.atan2(z1 - z0, x1 - x0);
    };
    road(-24, 0.5, -34.5, 0.5); road(-34.5, 0.5, -34.5, 28); road(-34.5, 16.5, -88, 16.5); road(-88, 16.5, -88, 28); road(-88, 28, -34.5, 28);
    const parkTex = canvasTex(1024, 180, (x, W, H) => { x.fillStyle = '#121217'; x.fillRect(0, 0, W, H); x.strokeStyle = '#ebe6da'; x.lineWidth = 3; for (let px = 10; px < W; px += 34) { x.beginPath(); x.moveTo(px, 6); x.lineTo(px, 60); x.moveTo(px, H - 60); x.lineTo(px, H - 6); x.stroke(); } });
    flat(-62, 22.5, 46, 8, new THREE.MeshStandardMaterial({ map: parkTex, roughness: 0.6, metalness: 0.2 }), 0.012);

    // ---------- airfield lights (one instanced mesh, colours per light) ----------
    const lights = [];
    const L = (x, z, color, kind = 'steady') => lights.push({ x, z, color, kind });
    for (let x = RW.x0; x <= RW.x1; x += 2) { L(x, RW.z - RW.w / 2 - 0.15, '#fff4dc'); L(x, RW.z + RW.w / 2 + 0.15, '#fff4dc'); }
    for (let k = -1.6; k <= 1.6; k += 0.4) { L(RW.x0 - 0.2, RW.z + k, P.green); L(RW.x1 + 0.2, RW.z + k, P.red); }
    for (let x = RW.x0 + 2; x <= RW.x1 - 2; x += 2.5) { L(x, TW.z - TW.w / 2 - 0.1, '#2f6bff'); L(x, TW.z + TW.w / 2 + 0.1, '#2f6bff'); L(x, TW.z, P.green); }
    const rabbit = [];
    for (let i = 1; i <= 12; i += 1) { rabbit.push(lights.length); L(RW.x0 - i * 1.6, RW.z, '#ffffff', 'rabbit'); }
    const lgeo = new THREE.SphereGeometry(0.07, 8, 6);
    const lmesh = new THREE.InstancedMesh(lgeo, new THREE.MeshBasicMaterial({ toneMapped: false }), lights.length);
    const M4 = new THREE.Matrix4(), col = new THREE.Color();
    lights.forEach((l, i) => { M4.makeTranslation(l.x, 0.08, l.z); lmesh.setMatrixAt(i, M4); lmesh.setColorAt(i, col.set(l.color).multiplyScalar(2.2)); });
    group.add(lmesh);

    // Floodlight masts over the apron: glowing heads + soft light pools on the concrete (no real lights; keeps it fast).
    [-88, -74, -60, -46].forEach((fx) => {
      box(group, fx, 0, -13, 0.18, 7, 0.18, std('#2a2a33', 0.4, 0.7));
      box(group, fx, 7, -13, 1.2, 0.25, 0.4, glowM('#fff1d0'), false);
      pool(fx, -8, 6, '#ffe7c0', 0.13);
    });

    // ---------- terminal: glass hall with a wave roof, jet bridges ----------
    const term = new THREE.Group(); term.position.set(-66, 0, 9); group.add(term); solid(-66, 9, 42, 7);
    const glass = new THREE.MeshPhysicalMaterial({ color: '#0b1a22', roughness: 0.04, metalness: 0.9, clearcoat: 1, envMapIntensity: 1.4, emissive: '#ffffff', emissiveIntensity: 0.9,
      emissiveMap: canvasTex(2048, 256, (x, W, H) => {
        x.fillStyle = '#05080b'; x.fillRect(0, 0, W, H);
        for (let c = 0; c < 64; c += 1) { const warm = rnd() < 0.75; x.fillStyle = warm ? `rgba(255,${200 + rnd() * 40 | 0},${140 + rnd() * 50 | 0},${0.35 + rnd() * 0.45})` : 'rgba(25,227,242,0.35)'; x.fillRect(c * 32 + 2, 30, 28, H - 60); }
        x.fillStyle = '#0b0d12'; for (let c = 0; c <= 64; c += 1) x.fillRect(c * 32 - 1, 0, 3, H); x.fillRect(0, H / 2 - 2, W, 4);
        x.fillStyle = 'rgba(0,0,0,0.6)'; for (let i = 0; i < 40; i += 1) x.fillRect(rnd() * W, H * 0.62, 6, H * 0.28); // people silhouettes
      }) });
    box(term, 0, 0, 0, 42, 0.4, 7, std('#1a1a22', 0.5, 0.4));
    box(term, 0, 0.4, 0, 41.6, 3.4, 6.6, [std('#15151c', 0.4, 0.5), std('#15151c', 0.4, 0.5), std('#15151c'), std('#15151c'), glass, glass]);
    // Wave roof: an extruded arc profile, repeated as 3 swells. Brushed gunmetal with ribs, not mirror chrome.
    const ribTex = canvasTex(512, 64, (x, W, H) => { x.fillStyle = '#3a3d48'; x.fillRect(0, 0, W, H); for (let i = 0; i < 2000; i += 1) { x.fillStyle = rnd() < 0.5 ? '#41444f' : '#333640'; x.fillRect(rnd() * W, rnd() * H, 20 + rnd() * 60, 1); } x.fillStyle = '#1e2028'; for (let px = 0; px < W; px += 32) x.fillRect(px, 0, 3, H); });
    ribTex.wrapS = ribTex.wrapT = THREE.RepeatWrapping; ribTex.repeat.set(0.25, 0.25);
    const roofMat = new THREE.MeshStandardMaterial({ map: ribTex, color: '#8a8e9a', roughness: 0.55, metalness: 0.7, envMapIntensity: 0.5 });
    for (let s = 0; s < 3; s += 1) {
      const sh = new THREE.Shape(); sh.moveTo(-4.4, 0); sh.quadraticCurveTo(0, 2.2, 4.4, 0); sh.lineTo(4.4, 0.25); sh.quadraticCurveTo(0, 2.45, -4.4, 0.25); sh.lineTo(-4.4, 0);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 14, bevelEnabled: false }); g.translate(0, 0, -7); g.rotateY(Math.PI / 2);
      const roof = mesh(g, roofMat, term); roof.position.set(-14 + s * 14, 3.8, 0);
      box(term, -14 + s * 14, 3.8 + 1.15, -4.35, 13.6, 0.06, 0.06, glowM(P.cyan), false);
    }
    box(term, 0, 3.8, 3.4, 42, 0.08, 0.08, glowM(P.magenta), false);
    // Name sign on the curb side.
    const nameTex = canvasTex(2048, 256, (x, W, H) => { x.fillStyle = '#04050a'; x.fillRect(0, 0, W, H); x.font = '900 150px "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = P.cyan; x.shadowBlur = 30; x.fillStyle = P.cyan; x.fillText('NYOTA INTERNATIONAL', W / 2, H / 2 + 6); });
    const nameSign = new THREE.Mesh(new THREE.PlaneGeometry(18, 2.25), new THREE.MeshBasicMaterial({ map: nameTex, toneMapped: false })); nameSign.position.set(0, 5.1, 3.52); term.add(nameSign);
    box(term, 0, 0, 4.6, 42, 0.08, 2.2, std('#202029', 0.5, 0.3), false); // curb canopy floor
    box(term, 0, 2.6, 4.6, 42, 0.12, 2.4, std('#1b1b24', 0.3, 0.7));
    for (let i = -20; i <= 20; i += 4) box(term, i, 0, 5.6, 0.12, 2.6, 0.12, std('#c9ccd4', 0.2, 1));
    pool(-66, 14, 10, '#ffd9a8', 0.1);

    // Departure board inside the curbside glass (real agent tasks only).
    const boardCv = document.createElement('canvas'); boardCv.width = 1024; boardCv.height = 384;
    const boardTex = new THREE.CanvasTexture(boardCv); boardTex.colorSpace = THREE.SRGBColorSpace; boardTex.anisotropy = maxAniso;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false })); board.position.set(9, 1.95, 3.42); term.add(board);
    const boardBack = board.clone(); boardBack.rotation.y = Math.PI; boardBack.position.set(9, 1.95, -3.42); term.add(boardBack);
    let lastBoard = '';
    const setDepartures = (villagers = []) => {
      const live = villagers.filter((v) => v.connected === true && v.status === 'working' && (v.task || '').trim());
      const rows = live.map((v) => [v.name, (v.task || '').replace(/\s+/g, ' ').trim()]);
      const sig = JSON.stringify(rows); if (sig === lastBoard) return; lastBoard = sig;
      const x = boardCv.getContext('2d'), W = boardCv.width, H = boardCv.height;
      x.fillStyle = '#05060a'; x.fillRect(0, 0, W, H); x.fillStyle = '#0d1220'; x.fillRect(0, 0, W, 64);
      x.font = '800 38px "Segoe UI", sans-serif'; x.fillStyle = P.amber; x.textBaseline = 'middle'; x.fillText('DEPARTURES · GHOSTLINE RUNNERS', 24, 34);
      x.font = '700 30px "JetBrains Mono", monospace';
      if (!rows.length) { x.fillStyle = '#8a8fa0'; x.fillText('NO RUNNER DEPARTURES', 24, 140); x.fillText('All crew in town', 24, 190); }
      rows.slice(0, 5).forEach(([n, task], i) => {
        const y = 110 + i * 56; x.fillStyle = P.cyan; x.fillText(n.toUpperCase().slice(0, 16), 24, y);
        x.fillStyle = '#e8e6df'; let s = task; while (x.measureText(s).width > 560 && s.length > 4) s = s.slice(0, -2); if (s !== task) s += '…'; x.fillText(s, 330, y);
        x.fillStyle = P.green; x.fillText('BOARDING', W - 190, y);
      });
      boardTex.needsUpdate = true;
    };
    setDepartures([]);

    const winStrip = canvasTex(1024, 32, (x, W, H) => { x.clearRect(0, 0, W, H); for (let px = 8; px < W - 8; px += 18) { x.fillStyle = rnd() < 0.85 ? '#ffe6b8' : '#3a3a44'; x.fillRect(px, 8, 10, 16); } });
    // Jet bridges and parked airliners at 5 gates.
    const planes = [];
    const gateX = [-84, -75, -66, -57, -48];
    gateX.forEach((gx, i) => {
      const jb = new THREE.Group(); jb.position.set(gx, 0, 5.4); group.add(jb);
      box(jb, 0, 1.3, -1.6, 0.9, 0.9, 3.2, std('#2a2c36', 0.4, 0.6));
      box(jb, 0, 0, -2.9, 0.25, 1.3, 0.25, std('#3a3c46', 0.5, 0.6));
      box(jb, 0, 1.85, -1.6, 0.92, 0.04, 3.2, glowM(i % 2 ? P.cyan : P.amber), false);
      const liv = ['#e8e6df', '#1c2a4a', '#e8e6df', '#2a2a30', '#e8e6df'][i], tail = [P.magenta, P.amber, P.cyan, P.green, P.purple][i];
      const pl = airliner(liv, tail); pl.position.set(gx, 0, -2.2); pl.rotation.y = 0; group.add(pl); planes.push(pl);
      solid(gx, -2.2, 8, 9);
    });

    // ---------- control tower with spinning radar ----------
    const tw = new THREE.Group(); tw.position.set(-40, 0, 8); group.add(tw); solid(-40, 8, 3, 3);
    const shaft = mesh(new THREE.CylinderGeometry(0.75, 1.1, 13, 24), std('#1d1e26', 0.35, 0.6), tw); shaft.position.y = 6.5;
    for (let k = 1; k < 13; k += 2) { const ring = mesh(new THREE.TorusGeometry(0.85 - k * 0.02, 0.03, 6, 32), glowM(P.cyan), tw, false); ring.rotation.x = Math.PI / 2; ring.position.y = k; }
    // Cab: dark tilted glass with controllers' consoles glowing inside.
    const cabTex = canvasTex(1024, 128, (x, W, H) => { x.fillStyle = '#04080c'; x.fillRect(0, 0, W, H); for (let i = 0; i < 40; i += 1) { x.fillStyle = rnd() < 0.6 ? 'rgba(25,227,242,0.8)' : 'rgba(255,190,110,0.8)'; x.fillRect(rnd() * W, H * 0.62 + rnd() * H * 0.2, 6 + rnd() * 18, 3 + rnd() * 6); } x.fillStyle = 'rgba(0,0,0,0.7)'; for (let i = 0; i < 6; i += 1) x.fillRect(rnd() * W, H * 0.4, 10, H * 0.45); x.fillStyle = '#0d1016'; for (let px = 0; px < W; px += 128) x.fillRect(px, 0, 6, H); });
    const cab = mesh(new THREE.CylinderGeometry(2.1, 1.6, 2, 8, 1, true), new THREE.MeshPhysicalMaterial({ color: '#081218', roughness: 0.04, metalness: 0.85, clearcoat: 1, envMapIntensity: 1.3, emissive: '#ffffff', emissiveMap: cabTex, emissiveIntensity: 1.2, side: THREE.DoubleSide }), tw); cab.position.y = 14;
    const cabRoof = mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.3, 8), std('#c9ccd4', 0.3, 0.9), tw); cabRoof.position.y = 15.15;
    const cabFloor = mesh(new THREE.CylinderGeometry(1.7, 1.2, 0.5, 8), std('#2a2a33', 0.4, 0.6), tw); cabFloor.position.y = 12.8;
    const radar = new THREE.Group(); radar.position.y = 15.6; tw.add(radar);
    box(radar, 0, 0, 0, 0.15, 0.6, 0.15, std('#3a3c46', 0.4, 0.8));
    const dish = box(radar, 0, 0.55, 0, 2.2, 0.5, 0.12, std('#c9ccd4', 0.25, 1)); dish.rotation.x = -0.3;
    const beaconCol = new THREE.Color('#ff2a2a'); const beacon = mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false }), tw, false); beacon.position.y = 16.6;
    pool(-40, 8, 4, P.cyan, 0.08);

    // ---------- hangars ----------
    [[-104, -10], [-104, 0], [-104, 10]].forEach(([hx, hz], i) => {
      const h = new THREE.Group(); h.position.set(hx, 0, hz); h.rotation.y = Math.PI / 2; group.add(h); solid(hx, hz, 8, 8.4);
      const shell = mesh(new THREE.CylinderGeometry(4, 4, 8, 32, 1, true, Math.PI / 2, Math.PI), std('#2a2c34', 0.45, 0.7, { side: THREE.DoubleSide }), h); shell.rotation.x = Math.PI / 2;
      const back = mesh(new THREE.CircleGeometry(4, 32, 0, Math.PI), std('#1b1c22', 0.6, 0.4, { side: THREE.DoubleSide }), h); back.position.set(0, 0, -4);
      const inner = flat(hx, hz, 7.6, 7.6, addM('#ffd9a8', 0.12), 0.02); inner.renderOrder = 2;
      const arch = mesh(new THREE.TorusGeometry(3.98, 0.06, 6, 40, Math.PI), glowM(i === 1 ? P.magenta : P.amber), h, false); arch.position.z = 4;
      const lit = new THREE.Mesh(new THREE.CircleGeometry(3.9, 32, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#3a2a1a', toneMapped: false, side: THREE.DoubleSide })); lit.position.z = -3.9; h.add(lit);
      if (i === 1) { const pl = airliner('#2a2a30', P.magenta, 0.62); pl.position.set(0, 0, 0.5); h.add(pl); }
      pool(hx + 6, hz, 4, '#ffd9a8', 0.1);
    });

    // Windsock.
    const sock = new THREE.Group(); sock.position.set(-36, 0, -30); group.add(sock);
    box(sock, 0, 0, 0, 0.08, 3, 0.08, std('#c9ccd4', 0.3, 1));
    const sockCone = mesh(new THREE.CylinderGeometry(0.12, 0.28, 1.4, 12, 1, true), std('#ff6a1a', 0.7, 0, { side: THREE.DoubleSide, emissive: '#ff4a00', emissiveIntensity: 0.4 }), sock); sockCone.rotation.z = Math.PI / 2; sockCone.position.set(0.7, 2.9, 0);

    // ---------- airliner builder (forward = +z) ----------
    function airliner(livery, tailColor, s = 1) {
      const g = new THREE.Group(); g.scale.setScalar(s);
      const body = std(livery, 0.32, 0.55, { envMapIntensity: 1.2 });
      const fus = mesh(new THREE.CapsuleGeometry(0.42, 7.2, 6, 20), body, g); fus.rotation.x = Math.PI / 2; fus.position.y = 1.05;
      const winTex = winStrip; const wins = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.14), new THREE.MeshBasicMaterial({ map: winTex, transparent: true, toneMapped: false }));
      [1, -1].forEach((sd) => { const w = wins.clone(); w.position.set(sd * 0.425, 1.15, 0.1); w.rotation.y = sd * Math.PI / 2; g.add(w); });
      const cock = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, 1.2), std('#0a1218', 0.05, 0.9)); cock.position.set(0, 1.22, 3.7); cock.rotation.x = 1.1; cock.scale.set(1.15, 0.5, 1); g.add(cock);
      // Swept wings (one extruded shape each side).
      const ws = new THREE.Shape(); ws.moveTo(0, 0.9); ws.lineTo(4.1, -0.9); ws.lineTo(4.1, -1.45); ws.lineTo(0, -1.0); ws.lineTo(0, 0.9);
      [1, -1].forEach((sd) => {
        const geo = new THREE.ExtrudeGeometry(ws, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02, bevelSegments: 1 });
        const w = mesh(geo, body, g); w.rotation.x = Math.PI / 2; w.position.set(0, 0.85, 0.4); w.scale.x = sd;
        const eng = mesh(new THREE.CylinderGeometry(0.26, 0.22, 1.0, 16), std('#b8bcc6', 0.25, 0.9), g); eng.rotation.x = Math.PI / 2; eng.position.set(sd * 1.5, 0.6, 0.6);
        const intake = mesh(new THREE.TorusGeometry(0.24, 0.035, 6, 20), std('#1a1a20', 0.3, 0.8), g, false); intake.position.set(sd * 1.5, 0.6, 1.1);
        const tip = mesh(new THREE.SphereGeometry(0.07, 8, 6), glowM(sd > 0 ? '#ff2a2a' : '#2aff6a'), g, false); tip.position.set(sd * 4.1, 0.86, -0.8);
        const hs = mesh(new THREE.BoxGeometry(1.5, 0.05, 0.7), body, g); hs.position.set(sd * 0.8, 1.3, -3.55); hs.rotation.y = sd * -0.35;
      });
      // Tail fin with the airline colour.
      const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.lineTo(-1.3, 0); fs.lineTo(-2.0, 1.7); fs.lineTo(-1.45, 1.7); fs.lineTo(0, 0);
      const fin = mesh(new THREE.ExtrudeGeometry(fs, { depth: 0.08, bevelEnabled: false }), std(tailColor, 0.35, 0.4, { emissive: tailColor, emissiveIntensity: 0.25 }), g); fin.rotation.y = -Math.PI / 2; fin.position.set(-0.04, 1.35, -2.6);
      const strobe = mesh(new THREE.SphereGeometry(0.06, 8, 6), glowM('#ffffff'), g, false); strobe.position.set(0, 3.1, -4.55);
      const belly = mesh(new THREE.SphereGeometry(0.08, 8, 6), glowM('#ff2020'), g, false); belly.position.set(0, 0.6, 0);
      // Landing gear.
      [[0, 3.0], [0.55, 0.1], [-0.55, 0.1]].forEach(([gx, gz]) => { box(g, gx, 0, gz, 0.06, 0.62, 0.06, std('#3a3c46', 0.4, 0.8), false); const wh = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 14), std('#111114', 0.8, 0.1), g, false); wh.rotation.z = Math.PI / 2; wh.position.set(gx, 0.17, gz); });
      g.userData.strobe = strobe; g.userData.belly = belly;
      return g;
    }

    // ---------- the airliner that lands, turns, and takes off again ----------
    const flyer = airliner('#e8e6df', P.cyan); group.add(flyer);
    const landBeam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 9, 20, 1, true), addM('#fff6e0', 0.07)); landBeam.rotation.x = -Math.PI / 2; landBeam.position.set(0, 0.8, 8.6); landBeam.renderOrder = 3; flyer.add(landBeam);
    const flyPool = pool(0, 0, 3.2, '#fff1d6', 0.0);
    const CYCLE = 70;
    // Returns [x, y, z, heading, pitch, beamOn] for time t.
    const flight = (t) => {
      const u = ((t % CYCLE) + CYCLE) % CYCLE;
      const td = RW.x0 + 6, stop = RW.x1 - 3, z = RW.z;
      if (u < 16) { const k = u / 16; const e = k; return [-360 + (td + 360) * e, 44 * (1 - e) * (1 - e), z, Math.PI / 2, 0.04 * (1 - k), 1]; } // approach from the west, eastbound
      if (u < 28) { const k = (u - 16) / 12; const e = 1 - (1 - k) * (1 - k); return [td + (stop - td) * e, 0, z, Math.PI / 2, 0, 1]; } // roll-out
      if (u < 34) { const k = (u - 28) / 6; return [stop + Math.sin(k * Math.PI) * 1.2, 0, z, Math.PI / 2 + k * Math.PI, 0, 0]; } // 180° turn on the pad
      if (u < 38) return [stop, 0, z, -Math.PI / 2, 0, 0]; // hold
      if (u < 48) { const k = (u - 38) / 10; return [stop - (stop - (RW.x0 + 22)) * k * k, 0, z, -Math.PI / 2, 0, 1]; } // take-off roll, westbound
      const k = (u - 48) / 22; const x0 = RW.x0 + 22; return [x0 - 400 * k * (0.6 + 0.4 * k), 70 * k * k + 6 * k, z, -Math.PI / 2, 0.12 * Math.min(1, k * 6), k < 0.4 ? 1 : 0]; // climb away into the fog
    };

    // ---------- navigation and planning data ----------
    const isWalkable = (x, z) => {
      if (x >= -36 && x <= -23 && z >= -1 && z <= 2) return true; // access road from Lowtown
      if (x < ZONE.x0 + 1 || x > ZONE.x1 || z < ZONE.z0 + 1 || z > ZONE.z1 - 1) return false;
      for (let i = 0; i < solids.length; i++) { const s = solids[i]; if (Math.abs(x - s.x) < s.w / 2 && Math.abs(z - s.z) < s.d / 2) return false; }
      return true;
    };
    // True if a skyline tower at (x, z) with size w x d would sit in the airport or under the approach / climb-out path.
    const excludes = (x, z, w = 0, d = 0) => {
      const r = Math.max(w, d) / 2 + 2;
      if (x + r > ZONE.x0 - 8 && x - r < ZONE.x1 && z + r > ZONE.z0 - 8 && z - r < ZONE.z1 + 8) return true;
      if (x - r < ZONE.x0 && Math.abs(z - RW.z) < r + 14) return true;
      return false;
    };
    const carLoops = [[[-24, 0.5], [-34.5, 0.5], [-34.5, 16.5], [-88, 16.5], [-88, 28], [-34.5, 28], [-34.5, 16.5], [-34.5, 0.5]]];
    const views = {
      airport: [[-36, 42, 52], [-68, 0, -8]],
      runway: [[-40, 2.2, -29], [-80, 1.5, -24]],
      terminal: [[-52, 4.2, 30], [-66, 3, 9]],
      tower: [[-38.5, 15.4, 9.5], [-70, 2, -16]],
    };

    // ---------- every frame ----------
    const ROT = new THREE.Euler();
    function update(t) {
      radar.rotation.y = t * 1.6;
      beacon.material.color.copy(beaconCol).multiplyScalar(((t * 1.2) % 1) < 0.25 ? 3 : 0.15);
      sockCone.rotation.y = Math.sin(t * 0.7) * 0.25; sockCone.scale.y = 0.94 + Math.sin(t * 4.3) * 0.06;
      const step = Math.floor((t * 14) % (rabbit.length + 6));
      rabbit.forEach((idx, i) => { lmesh.setColorAt(idx, col.set('#ffffff').multiplyScalar(rabbit.length - 1 - i === step ? 6 : 0.2)); });
      lmesh.instanceColor.needsUpdate = true;
      const strobeOn = (t % 1.1) < 0.07;
      planes.forEach((p) => { p.userData.strobe.visible = strobeOn; p.userData.belly.visible = ((t * 0.9) % 1) < 0.4; });
      const [fx, fy, fz, hd, pitch, beam] = flight(t);
      flyer.position.set(fx, fy, fz); ROT.set(-pitch, hd, 0, 'YXZ'); flyer.rotation.copy(ROT);
      flyer.userData.strobe.visible = strobeOn; flyer.userData.belly.visible = ((t * 0.9) % 1) < 0.4;
      landBeam.visible = !!beam;
      const low = Math.max(0, 1 - fy / 12);
      flyPool.position.set(fx + Math.sin(hd) * 6, 0.03, fz + Math.cos(hd) * 6); flyPool.material.opacity = beam ? 0.18 * low : 0;
    }
    update(0);
    return { group, isWalkable, excludes, carLoops, views, update, setDepartures, zone: ZONE };
  }
  window.NyotaAirport = { build };
})();
