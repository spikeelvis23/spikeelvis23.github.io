// city3d.js — My AI Village as a live 3D night city, in the same crisp style as the rooms.
// It reads the same town data as the classic page (js/buildings.js, js/signs.js, js/paths.js).
// One tile is one unit. x runs east, z runs south. Nothing here talks to the internet.

(() => {
  const V = window.Village;
  const N = V.N;
  const HALF = N / 2;
  const C = { gold: '#d4af61', bone: '#ebe6da', cyan: '#19e3f2', magenta: '#ff3fa4', purple: '#9a6cff', green: '#4fe07a', amber: '#ffb24c', red: '#ff3b3b', rust: '#c0562f' };
  const NEONS = [C.cyan, C.magenta, C.purple, C.green, C.amber];

  let seed = 20261111;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (list) => list[Math.floor(rnd() * list.length)];

  // ---------- renderer ----------
  const canvas = document.getElementById('city');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#170b28', 0.0085);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
  const composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.6, 0.92);
  composer.addPass(bloom);
  composer.addPass(new THREE.OutputPass());
  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight, pr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);

  // ---------- materials and small tools ----------
  const mats = new Map();
  const mat = (color, o = {}) => {
    const key = color + JSON.stringify(o);
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.6, metalness: o.m ?? 0, envMapIntensity: o.env ?? 0.5, transparent: o.a !== undefined, opacity: o.a ?? 1 }));
    return mats.get(key);
  };
  const glow = (color, i = 2.2) => {
    const key = `g${color}${i}`;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: '#050506', emissive: color, emissiveIntensity: i, roughness: 0.5 }));
    return mats.get(key);
  };
  const GOLD = mat(C.gold, { r: 0.25, m: 1, env: 1 }), CHROME = mat('#c9ccd4', { r: 0.2, m: 1, env: 1 }), DARK = mat('#15151a', { r: 0.4, m: 0.3 });
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const world = new THREE.Group(); scene.add(world);
  const mesh = (geo, m, parent = world, shadow = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; };
  // box by centre: x, z on the ground, width (x), depth (z), height, lift.
  const box = (p, x, z, w, d, h, m, y0 = 0, shadow = true) => { const o = mesh(new THREE.BoxGeometry(w, h, d), m, p, shadow); o.position.set(x, y0 + h / 2, z); return o; };
  const cyl = (p, x, z, r, h, m, y0 = 0, rTop = r, seg = 20) => { const o = mesh(new THREE.CylinderGeometry(rTop, r, h, seg), m, p); o.position.set(x, y0 + h / 2, z); return o; };
  const T = (tx, ty) => [tx - HALF, ty - HALF]; // tile position to world position
  const lights = [];
  const lamp = (x, y, z, color, power = 14, dist = 9) => { const l = new THREE.PointLight(color, power, dist, 1.7); l.position.set(x, y, z); world.add(l); lights.push(l); return l; };

  // Windows: a grid of lit and dark panes, used on every tower and building.
  const winTexes = {};
  const winTex = (colors, lit = 0.45, key = colors.join() + lit) => {
    if (!winTexes[key]) winTexes[key] = tex(128, 128, (x, W, H) => {
      x.fillStyle = '#07070b'; x.fillRect(0, 0, W, H);
      for (let r = 0; r < 16; r += 1) for (let c = 0; c < 8; c += 1) {
        const on = rnd() < lit; x.fillStyle = on ? pick(colors) : '#0c0d14'; x.globalAlpha = on ? 0.35 + rnd() * 0.65 : 1;
        x.fillRect(2 + c * 16, 2 + r * 8, 11, 4.5); x.globalAlpha = 1;
      }
      x.fillStyle = '#05050a'; for (let c = 0; c <= 8; c += 2) x.fillRect(c * 16 - 1, 0, 2, H);
    });
    return winTexes[key];
  };
  const windowMat = (wallColor, colors, uRep, vRep, lit) => {
    const t = winTex(colors, lit).clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(uRep, vRep); t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.35, metalness: 0.5, envMapIntensity: 0.6, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 1.0 });
  };
  // A block with windows on its four sides and a plain roof.
  const windowBlock = (p, x, z, w, d, h, y0, wall, colors, lit = 0.45, roof = '#0c0c11') => {
    const sx = windowMat(wall, colors, Math.max(1, Math.round(d / 2.6)), Math.max(1, Math.round(h / 4.2)), lit);
    const sz = windowMat(wall, colors, Math.max(1, Math.round(w / 2.6)), Math.max(1, Math.round(h / 4.2)), lit);
    const top = mat(roof, { r: 0.8 });
    const o = mesh(new THREE.BoxGeometry(w, h, d), [sx, sx, top, top, sz, sz], p); o.position.set(x, y0 + h / 2, z); return o;
  };
  // A sign: words drawn on a glowing panel.
  const signTex = (lines, color, vertical = false) => tex(vertical ? 128 : 512, vertical ? 512 : 160, (x, W, H) => {
    x.fillStyle = '#05060a'; x.fillRect(0, 0, W, H); x.strokeStyle = color; x.lineWidth = 8; x.strokeRect(6, 6, W - 12, H - 12);
    x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = color; x.shadowBlur = 14;
    if (vertical) { const chars = [...lines[0]]; const fs = Math.min(84, (H - 40) / chars.length); x.font = `900 ${fs}px "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif`; chars.forEach((ch, i) => x.fillText(ch, W / 2, 20 + fs / 2 + i * ((H - 40) / chars.length))); }
    else { const fs = lines.length > 1 ? 58 : 84; x.font = `900 ${fs}px "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif`; lines.forEach((ln, i) => { let s = fs; x.font = `900 ${s}px "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif`; while (x.measureText(ln).width > W - 40 && s > 18) { s -= 4; x.font = `900 ${s}px "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif`; } x.fillText(ln, W / 2, H / 2 + (i - (lines.length - 1) / 2) * (fs + 6)); }); }
  });
  const sign = (p, lines, color, w, h, vertical = false) => {
    const m = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: signTex(lines, color, vertical), emissiveIntensity: 1.7, side: THREE.DoubleSide });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.add(o); return o;
  };

  // ---------- ground: wet streets, plaza, pavements ----------
  const GT = 2048, U = GT / N;
  const groundTex = tex(GT, GT, (x) => {
    x.fillStyle = '#0b0b10'; x.fillRect(0, 0, GT, GT);
    for (let ty = 0; ty < N; ty += 1) for (let tx = 0; tx < N; tx += 1) {
      const road = V.isRoad(tx, ty), plaza = V.isPlaza && V.isPlaza(tx, ty), walk = V.isWalkway && V.isWalkway(tx, ty);
      x.fillStyle = road ? '#0a0a0e' : plaza ? '#1c1a26' : walk ? '#22212c' : '#14141b';
      x.fillRect(tx * U, ty * U, U, U);
      if (!road) { x.strokeStyle = plaza ? '#2e2a40' : '#1c1c26'; x.lineWidth = 1.5; x.strokeRect(tx * U + 1, ty * U + 1, U - 2, U - 2); if (plaza || walk) { x.strokeRect(tx * U + 1, ty * U + 1, U / 2 - 1, U / 2 - 1); x.strokeRect(tx * U + U / 2, ty * U + U / 2, U / 2 - 1, U / 2 - 1); } }
    }
    // Kerb glow and lane lines.
    for (let ty = 0; ty < N; ty += 1) for (let tx = 0; tx < N; tx += 1) {
      if (!V.isRoad(tx, ty)) continue;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const nx = tx + dx, ny = ty + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N || V.isRoad(nx, ny)) return;
        x.fillStyle = '#19e3f2'; x.globalAlpha = 0.55;
        if (dx) x.fillRect((dx > 0 ? tx + 1 : tx) * U - 2, ty * U, 4, U); else x.fillRect(tx * U, (dy > 0 ? ty + 1 : ty) * U - 2, U, 4);
        x.globalAlpha = 1;
      });
    }
    x.fillStyle = '#d4af61';
    const dash = (x0, y0, x1, y1) => { const len = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(len / 0.8); for (let i = 0; i < n; i += 1) { const t = (i + 0.2) / n; x.save(); x.translate((x0 + (x1 - x0) * t) * U, (y0 + (y1 - y0) * t) * U); x.rotate(Math.atan2(y1 - y0, x1 - x0)); x.fillRect(0, -1.5, 0.4 * U, 3); x.restore(); } };
    dash(15.5, 15.5, 32.5, 15.5); dash(32.5, 15.5, 32.5, 32.5); dash(32.5, 32.5, 15.5, 32.5); dash(15.5, 32.5, 15.5, 15.5);
    dash(24.5, 0, 24.5, 14); dash(24.5, 34, 24.5, 48); dash(0, 24.5, 14, 24.5); dash(34, 24.5, 48, 24.5);
    // Crossings where the spokes meet the ring.
    x.fillStyle = '#ebe6da'; x.globalAlpha = 0.8;
    [[23, 13.2, 1], [23, 34.1, 1], [13.2, 23, 0], [34.1, 23, 0]].forEach(([cx, cy, horiz]) => { for (let i = 0; i < 6; i += 1) { if (horiz) x.fillRect((cx + 0.15 + i * 0.5) * U, cy * U, 0.25 * U, 0.7 * U); else x.fillRect(cx * U, (cy + 0.15 + i * 0.5) * U, 0.7 * U, 0.25 * U); } });
    // Puddles and wear.
    x.globalAlpha = 0.25; for (let i = 0; i < 260; i += 1) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 30 + rnd() * 70); g.addColorStop(0, '#000'); g.addColorStop(1, '#0000'); x.save(); x.translate(rnd() * GT, rnd() * GT); x.scale(1 + rnd() * 2, 0.6); x.fillStyle = g; x.fillRect(-120, -120, 240, 240); x.restore(); }
    x.globalAlpha = 1;
  });
  // Where the ground is wet and mirror-like (roads) and where it is matt (pavement).
  const roughTex = tex(512, 512, (x) => {
    const u = 512 / N;
    for (let ty = 0; ty < N; ty += 1) for (let tx = 0; tx < N; tx += 1) { x.fillStyle = V.isRoad(tx, ty) ? '#3a3a3a' : (V.isPlaza && V.isPlaza(tx, ty)) ? '#555' : '#8a8a8a'; x.fillRect(tx * u, ty * u, u + 1, u + 1); }
    for (let i = 0; i < 160; i += 1) { x.fillStyle = '#1c1c1c'; x.globalAlpha = 0.6; x.beginPath(); x.ellipse(rnd() * 512, rnd() * 512, 4 + rnd() * 14, 2 + rnd() * 6, rnd() * 3, 0, 6.3); x.fill(); }
  });
  roughTex.colorSpace = THREE.NoColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshStandardMaterial({ map: groundTex, roughnessMap: roughTex, roughness: 1, metalness: 0.35, envMapIntensity: 0.55 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; world.add(ground);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat('#07070b', { r: 0.6, m: 0.3 })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; world.add(apron);

  // Sky: a dark dome with city haze on the horizon.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: tex(16, 512, (x, W, H) => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#04040a'); g.addColorStop(0.42, '#0a0716'); g.addColorStop(0.5, '#3a1650'); g.addColorStop(0.53, '#7a2a5a'); g.addColorStop(0.56, '#150a24'); g.addColorStop(1, '#05050a'); x.fillStyle = g; x.fillRect(0, 0, W, H); }) }));
  scene.add(sky);

  // ---------- occupancy: where things may not be placed ----------
  const solid = new Set();
  const key = (x, y) => `${x},${y}`;
  const footprints = [];
  [...V.buildings, ...V.towers].forEach((b) => { footprints.push({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d }); for (let y = Math.floor(b.y); y < b.y + b.d; y += 1) for (let x = Math.floor(b.x); x < b.x + b.w; x += 1) solid.add(key(x, y)); });
  const free = (x, y) => x >= 0 && y >= 0 && x < N && y < N && !solid.has(key(x, y)) && !V.isRoad(x, y) && !(V.isWalkway && V.isWalkway(x, y));
  const used = new Set();
  const claim = (x, y) => { if (!free(x, y) || used.has(key(x, y))) return false; used.add(key(x, y)); return true; };

  // ---------- buildings ----------
  const doors = []; // where each front door is, for walking in
  const pickable = [];
  const SIDE_ROT = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  const makeBuilding = (b, idx) => {
    const g = new THREE.Group(); const [cx, cz] = T(b.x + b.w / 2, b.y + b.d / 2); g.position.set(cx, 0, cz); g.rotation.y = SIDE_ROT[b.doorSide || 0]; world.add(g);
    const odd = (b.doorSide || 0) % 2 === 1; const w = (odd ? b.d : b.w) - 0.5, d = (odd ? b.w : b.d) - 0.5; // local size, door on local +z
    const tall = b.shape === 'tower';
    const H = Math.max(2.6, ((b.h + (b.extra || 0) * 0.5) / 14) * (tall ? 1.7 : 1));
    const neon = b.neon || C.cyan, glowC = b.glow || C.amber, glow2 = b.glow2 || C.cyan;
    const colors = [glowC, glow2, '#ffe9c4', neon];
    // Podium, main block, setback crown.
    box(g, 0, 0, w + 0.1, d + 0.1, 0.25, mat('#1a1a22', { r: 0.4, m: 0.4 }));
    const h1 = H * 0.62; windowBlock(g, 0, 0, w, d, h1, 0.25, b.wall || '#22222a', colors, 0.5);
    const h2 = H - h1; windowBlock(g, 0, -0.1, w * 0.74, d * 0.74, h2, 0.25 + h1, b.roof || '#2a2a33', colors, 0.42);
    // Neon edge lines.
    [[0.25 + h1, w, d, neon], [0.25 + H, w * 0.74, d * 0.74, glow2]].forEach(([y, ww, dd, c]) => { box(g, 0, dd / 2 - (ww === w ? 0 : 0.1), ww + 0.06, 0.06, 0.07, glow(c, 2.4), y, false); box(g, 0, -dd / 2 - (ww === w ? 0 : 0.1), ww + 0.06, 0.06, 0.07, glow(c, 2.4), y, false); box(g, ww / 2, ww === w ? 0 : -0.1, 0.06, dd + 0.06, 0.07, glow(c, 2.4), y, false); box(g, -ww / 2, ww === w ? 0 : -0.1, 0.06, dd + 0.06, 0.07, glow(c, 2.4), y, false); });
    [[-w / 2, d / 2], [w / 2, d / 2]].forEach(([x, z]) => box(g, x, z, 0.07, 0.07, h1, glow(neon, 1.6), 0.25, false));
    // Front door: lit glass doors, canopy, name sign.
    const door = b.doorGlow || C.amber;
    box(g, 0, d / 2 + 0.02, 1.5, 0.08, 1.25, DARK, 0.25); box(g, -0.36, d / 2 + 0.07, 0.66, 0.03, 1.1, glow(door, 1.5), 0.3, false); box(g, 0.36, d / 2 + 0.07, 0.66, 0.03, 1.1, glow(door, 1.5), 0.3, false);
    box(g, 0, d / 2 + 0.45, 2.1, 0.9, 0.08, mat('#101016', { r: 0.3, m: 0.6 }), 1.6); box(g, 0, d / 2 + 0.9, 2.1, 0.04, 0.05, glow(neon, 2.4), 1.58, false);
    box(g, 0, d / 2 + 0.55, 1.7, 1.1, 0.06, mat('#22212c', { r: 0.8 }), 0.0, false);
    const sg = sign(g, [b.name.toUpperCase()], neon, Math.min(w - 0.3, 4.4), Math.min(w - 0.3, 4.4) * 0.3); sg.position.set(0, 2.5, d / 2 + 0.06);
    // A tall side sign in English, Japanese or Luganda.
    const vs = sign(g, [V.VERTICAL_SIGNS[idx % V.VERTICAL_SIGNS.length]], NEONS[idx % NEONS.length], 0.55, Math.min(h1 - 1.2, 3.4), true); vs.position.set(w / 2 + 0.3, 0.25 + h1 * 0.55, d / 2 - 0.5); box(g, w / 2 + 0.15, d / 2 - 0.5, 0.3, 0.05, 0.05, CHROME, 0.25 + h1 * 0.55, false);
    // Roof kit.
    const ry = 0.25 + H, rw = w * 0.74, rd = d * 0.74;
    for (let i = 0; i < 3; i += 1) box(g, (rnd() - 0.5) * rw * 0.6, -0.1 + (rnd() - 0.5) * rd * 0.6, 0.6 + rnd() * 0.5, 0.5 + rnd() * 0.4, 0.3 + rnd() * 0.3, mat('#2c2e36', { r: 0.5, m: 0.5 }), ry);
    cyl(g, rw * 0.3, -0.1 - rd * 0.3, 0.03, 1.8 + rnd() * 1.4, CHROME, ry); const beacon = mesh(new THREE.SphereGeometry(0.07, 8, 8), glow(C.red, 3), g, false); beacon.position.set(rw * 0.3, ry + 1.9, -0.1 - rd * 0.3); beacons.push(beacon);
    // Signature pieces.
    if (b.id === 'townhall') {
      const dome = mesh(new THREE.SphereGeometry(Math.min(rw, rd) * 0.36, 32, 16, 0, 6.3, 0, 1.57), new THREE.MeshStandardMaterial({ color: '#0e3a44', emissive: C.cyan, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.6 }), g); dome.position.set(0, ry, -0.1);
      cyl(g, 0, -0.1, 0.05, 1.4, GOLD, ry + Math.min(rw, rd) * 0.36);
      for (let i = -2; i <= 2; i += 1) if (i) cyl(g, i * 0.62, d / 2 + 0.86, 0.11, 1.4, GOLD, 0.2);
      box(g, 0, d / 2 + 0.4, 3.4, 1.2, 0.1, mat('#1c1a26', { r: 0.4 }), 0.1);
    }
    if (b.id === 'blandsheep') {
      const oni = ['..o......o..', '.oo......oo.', '.gggggggggg.', 'gggggggggggg', 'ggkkggggkkgg', 'ggwkggggwkgg', 'gggggddggggg', 'ggggggggggg.', '.gwgwwwwgwg.', '..gggggggg..'];
      const oc = { g: C.green, d: '#1c8a40', o: C.gold, w: C.bone };
      oni.forEach((row, ry2) => [...row].forEach((ch, rx) => { if (oc[ch]) box(g, (rx - 5.5) * 0.17, d / 2 + 0.08, 0.16, 0.05, 0.16, glow(oc[ch], ch === 'g' ? 1.5 : 2), 3.1 + (9 - ry2) * 0.17, false); }));
    }
    if (b.shape === 'factory') [[-0.9, -0.6], [0.3, -0.9]].forEach(([x, z]) => { cyl(g, x, z, 0.26, 2.6, mat('#3a3038', { r: 0.6, m: 0.4 }), ry, 0.2); const s = mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 20), glow(C.amber, 2.2), g, false); s.position.set(x, ry + 2.6, z); s.rotation.x = Math.PI / 2; steamAt.push([g, x, ry + 2.7, z]); });
    if (b.shape === 'home') { const roof = mesh(new THREE.ConeGeometry(Math.max(rw, rd) * 0.78, 1.2, 4), mat('#6b3a30', { r: 0.7 }), g); roof.position.set(0, ry + 0.6, -0.1); roof.rotation.y = Math.PI / 4; }
    if (b.id === 'ramen') for (let i = -2; i <= 2; i += 1) { const l = mesh(new THREE.SphereGeometry(0.16, 12, 10), glow('#ff5a3a', 2.2), g, false); l.position.set(i * 0.42, 1.35, d / 2 + 0.92); l.scale.y = 1.3; }
    // Door light and door position in the world.
    const dp = new THREE.Vector3(0, 0, d / 2 + 1.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(g.position);
    lamp(dp.x, 1.5, dp.z, door, 10, 7);
    doors.push({ b, x: dp.x, z: dp.z });
    g.traverse((o) => { if (o.isMesh) { o.userData.building = b; pickable.push(o); } });
    return g;
  };
  const beacons = [], steamAt = [];
  V.buildings.forEach(makeBuilding);

  // Skyscrapers: the tall towers inside the town, and a skyline of megatowers around it.
  const tower = (cx, cz, w, d, H, i) => {
    const g = new THREE.Group(); g.position.set(cx, 0, cz); world.add(g);
    const wall = pick(['#14141c', '#191722', '#11161c', '#1a1418']); const cols = [pick(NEONS), '#ffe9c4', pick(NEONS)];
    windowBlock(g, 0, 0, w, d, H * 0.7, 0, wall, cols, 0.28); windowBlock(g, 0, 0, w * 0.8, d * 0.8, H * 0.22, H * 0.7, wall, cols, 0.24); windowBlock(g, 0, 0, w * 0.5, d * 0.5, H * 0.08, H * 0.92, wall, cols, 0.2);
    const c = NEONS[i % NEONS.length];
    [0.7, 0.92, 1].forEach((f, k) => { const ww = w * [1, 0.8, 0.5][k], dd = d * [1, 0.8, 0.5][k]; box(g, 0, dd / 2, ww, 0.07, 0.09, glow(c, 2.2), H * f, false); box(g, 0, -dd / 2, ww, 0.07, 0.09, glow(c, 2.2), H * f, false); box(g, ww / 2, 0, 0.07, dd, 0.09, glow(c, 2.2), H * f, false); box(g, -ww / 2, 0, 0.07, dd, 0.09, glow(c, 2.2), H * f, false); });
    box(g, w / 2 + 0.03, d / 2 + 0.03, 0.08, 0.08, H * 0.7, glow(c, 1.5), 0, false);
    cyl(g, 0, 0, 0.05, H * 0.12, CHROME, H); const bc = mesh(new THREE.SphereGeometry(0.12, 8, 8), glow(C.red, 3), g, false); bc.position.set(0, H * 1.12, 0); beacons.push(bc);
    if (i % 2 === 0 && H > 9) { const ad = V.ADS[i % V.ADS.length]; const s = sign(g, ad.lines, NEONS[(i + 1) % NEONS.length], Math.min(w * 0.9, 9), Math.min(w * 0.9, 9) * 0.32); const face = i % 4 === 0; s.position.set(face ? 0 : w / 2 + 0.08, H * 0.52, face ? d / 2 + 0.08 : 0); if (!face) s.rotation.y = Math.PI / 2; }
    return g;
  };
  V.towers.forEach((t, i) => { const [cx, cz] = T(t.x + t.w / 2, t.y + t.d / 2); tower(cx, cz, t.w - 0.4, t.d - 0.4, 5 + t.h / 7 + (i % 3) * 2.5, i); });
  for (let i = 0; i < 80; i += 1) {
    const a = (i / 80) * Math.PI * 2 + rnd() * 0.08, r = 64 + rnd() * 70; const w = 7 + rnd() * 9, d = 7 + rnd() * 9;
    tower(Math.cos(a) * r, Math.sin(a) * r, w, d, 22 + rnd() * 50 + (r > 100 ? 25 : 0), i + 20);
  }

  // ---------- props: each one built on its own, then placed ----------
  const PROPS = {
    bench: (g) => { box(g, 0, 0, 0.9, 0.3, 0.05, mat('#5a3d2c', { r: 0.6 }), 0.22); box(g, 0, -0.14, 0.9, 0.04, 0.26, mat('#5a3d2c', { r: 0.6 }), 0.26); [-0.38, 0.38].forEach((x) => box(g, x, 0, 0.05, 0.3, 0.22, GOLD)); box(g, 0, 0.16, 0.9, 0.02, 0.02, glow(C.cyan, 1.8), 0.19, false); },
    lamp: (g, color = C.amber) => { cyl(g, 0, 0, 0.1, 0.12, DARK); cyl(g, 0, 0, 0.035, 2.3, DARK, 0.1); box(g, 0.22, 0, 0.5, 0.06, 0.05, DARK, 2.36); box(g, 0.4, 0, 0.26, 0.12, 0.04, glow(color, 3), 2.3, false); box(g, 0, 0, 0.05, 0.05, 0.5, glow(C.cyan, 1.4), 0.5, false); },
    barrel: (g) => { cyl(g, 0, 0, 0.2, 0.52, mat(pick([C.rust, '#2e4a5a', '#5a4a2a']), { r: 0.4, m: 0.6 })); [0.14, 0.36].forEach((y) => cyl(g, 0, 0, 0.21, 0.03, CHROME, y)); },
    crate: (g) => { const c = pick(['#6a4a36', '#2e4a5a', C.rust]); box(g, 0, 0, 0.5, 0.5, 0.42, mat(c, { r: 0.7 })); box(g, 0, 0, 0.52, 0.06, 0.44, mat('#1a1a20', { r: 0.6 })); if (rnd() < 0.5) box(g, 0.08, 0.05, 0.36, 0.36, 0.3, mat(pick(['#6a4a36', C.rust]), { r: 0.7 }), 0.42); },
    flowerbed: (g) => { box(g, 0, 0, 0.9, 0.5, 0.2, mat('#1c1c24', { r: 0.4 })); box(g, 0, 0, 0.82, 0.42, 0.04, mat('#2a1c14', { r: 1 }), 0.2); for (let i = 0; i < 9; i += 1) { const x = (rnd() - 0.5) * 0.7, z = (rnd() - 0.5) * 0.3; const s = mesh(new THREE.SphereGeometry(0.07, 8, 6), mat('#2f7a44', { r: 0.8 }), g); s.position.set(x, 0.28, z); const f = mesh(new THREE.SphereGeometry(0.04, 8, 6), glow(pick([C.magenta, C.amber, C.purple, C.cyan]), 0.7), g, false); f.position.set(x, 0.36, z); } box(g, 0, 0.26, 0.9, 0.02, 0.02, glow(C.magenta, 1.6), 0.02, false); },
    bush: (g) => { for (let i = 0; i < 6; i += 1) { const s = mesh(new THREE.SphereGeometry(0.16 + rnd() * 0.12, 10, 8), mat(pick(['#1f5a32', '#2f7a44', '#1a4a2a']), { r: 0.8 }), g); s.position.set((rnd() - 0.5) * 0.4, 0.16 + rnd() * 0.18, (rnd() - 0.5) * 0.4); s.scale.y = 0.8; } },
    fence: (g) => { [-0.45, 0, 0.45].forEach((x) => box(g, x, 0, 0.05, 0.05, 0.5, DARK)); [0.18, 0.4].forEach((y) => box(g, 0, 0, 0.95, 0.03, 0.03, CHROME, y)); box(g, 0, 0, 0.95, 0.02, 0.02, glow(C.cyan, 1.6), 0.48, false); },
    vending: (g) => { box(g, 0, 0, 0.6, 0.5, 1.25, mat('#c0392b', { r: 0.3, m: 0.3 })); box(g, 0, 0.255, 0.5, 0.01, 0.62, glow('#ffd9c9', 1.3), 0.52, false); for (let r = 0; r < 3; r += 1) for (let c = 0; c < 4; c += 1) cyl(g, -0.18 + c * 0.12, 0.27, 0.035, 0.13, mat(pick([C.cyan, C.magenta, C.amber, C.green]), { r: 0.3, m: 0.4 }), 0.56 + r * 0.19, 0.035, 10); const s = sign(g, ['BLAND POP'], C.bone, 0.52, 0.17); s.position.set(0, 1.12, 0.256); box(g, 0, 0.255, 0.3, 0.01, 0.12, DARK, 0.18, false); box(g, 0.21, 0.26, 0.05, 0.01, 0.16, glow(C.amber, 2), 0.36, false); },
  };
  const propCount = {};
  const place = (name, wx, wz, rot = 0, ...args) => { const g = new THREE.Group(); g.position.set(wx, 0, wz); g.rotation.y = rot; world.add(g); PROPS[name](g, ...args); propCount[name] = (propCount[name] || 0) + 1; return g; };
  // Street lamps along every pavement edge that faces a road.
  let lampN = 0;
  for (let ty = 0; ty < N; ty += 1) for (let tx = 0; tx < N; tx += 1) {
    if (!free(tx, ty)) continue;
    const nb = [[1, 0, -Math.PI / 2 + Math.PI / 2], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]].find(([dx, dy]) => V.isRoad(tx + dx, ty + dy));
    if (!nb || (tx * 3 + ty * 5) % 4 !== 0 || !claim(tx, ty)) continue;
    const [wx, wz] = T(tx + 0.5 + nb[0] * 0.3, ty + 0.5 + nb[1] * 0.3); const col = lampN % 3 === 0 ? C.cyan : C.amber;
    place('lamp', wx, wz, Math.atan2(-nb[1], nb[0]), col); if (lampN % 2 === 0) lamp(wx + nb[0] * 0.3, 2.1, wz + nb[1] * 0.3, col, 16, 9); lampN += 1;
  }
  // The fountain in the middle of the plaza.
  const fountain = new THREE.Group(); { const [fx, fz] = T(24, 28.5); fountain.position.set(fx, 0, fz); fountain.scale.setScalar(0.85); world.add(fountain); }
  cyl(fountain, 0, 0, 1.7, 0.3, mat('#2a2834', { r: 0.3, m: 0.4 }), 0, 1.6, 48); cyl(fountain, 0, 0, 1.45, 0.06, new THREE.MeshStandardMaterial({ color: '#0e3a4a', emissive: C.cyan, emissiveIntensity: 0.18, roughness: 0.05, metalness: 0.8 }), 0.26, 1.45, 48);
  cyl(fountain, 0, 0, 0.5, 0.7, mat('#2a2834', { r: 0.3, m: 0.4 }), 0.3, 0.3, 32); cyl(fountain, 0, 0, 0.75, 0.08, GOLD, 1.0, 0.75, 32);
  { const r = mesh(new THREE.TorusGeometry(1.62, 0.025, 8, 80), glow(C.cyan, 1.5), fountain, false); r.rotation.x = Math.PI / 2; r.position.y = 0.33; const k = mesh(new THREE.TorusKnotGeometry(0.3, 0.09, 80, 12), GOLD, fountain); k.position.y = 1.55; fountain.userData.knot = k; }
  const jets = []; for (let i = 0; i < 8; i += 1) { const a = (i / 8) * 6.283; const j = mesh(new THREE.CylinderGeometry(0.015, 0.03, 1, 6), new THREE.MeshStandardMaterial({ color: '#bff', emissive: C.cyan, emissiveIntensity: 0.7, transparent: true, opacity: 0.55 }), fountain, false); j.position.set(Math.cos(a) * 0.9, 0.8, Math.sin(a) * 0.9); j.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); jets.push(j); }
  lamp(fountain.position.x, 2.2, fountain.position.z, C.cyan, 7, 9);
  propCount.fountain = 1;
  for (let x = 22; x <= 26; x += 1) for (let y = 25; y <= 30; y += 1) used.add(key(x, y));
  // Benches and flower beds around the plaza; everything else scattered on free pavement.
  const tryPlace = (name, tx, ty, rot) => { if (!claim(tx, ty)) return false; const [wx, wz] = T(tx + 0.5, ty + 0.5); place(name, wx, wz, rot); return true; };
  [[20, 26, Math.PI / 2], [28, 26, -Math.PI / 2], [20, 29, Math.PI / 2], [28, 29, -Math.PI / 2], [22, 30, Math.PI], [26, 30, Math.PI], [19, 24, 0], [29, 24, 0]].forEach(([x, y, r]) => tryPlace('bench', x, y, r));
  [[18, 26], [30, 26], [18, 29], [30, 29], [21, 24], [27, 24], [23, 30], [25, 30]].forEach(([x, y]) => tryPlace('flowerbed', x, y, 0));
  [[19, 22, 0], [29, 22, 0], [12, 20, 0], [36, 30, 0], [12, 30, 0], [36, 20, 0]].forEach(([x, y, r]) => tryPlace('vending', x, y, r));
  const spots = []; for (let ty = 1; ty < N - 1; ty += 1) for (let tx = 1; tx < N - 1; tx += 1) if (free(tx, ty) && !used.has(key(tx, ty))) spots.push([tx, ty]);
  for (let i = spots.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const nearSolid = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => solid.has(key(tx + dx, ty + dy)));
  let quota = { bench: 14, barrel: 26, crate: 26, flowerbed: 16, bush: 46, fence: 22, vending: 5 };
  spots.forEach(([tx, ty]) => {
    const wall = nearSolid(tx, ty);
    const order = wall ? ['crate', 'barrel', 'vending', 'bush'] : ['bush', 'bench', 'flowerbed', 'fence'];
    const name = order.find((n) => quota[n] > 0 && rnd() < 0.5); if (!name) return;
    if (tryPlace(name, tx, ty, Math.floor(rnd() * 4) * (Math.PI / 2))) quota[name] -= 1;
  });
  V.propCount = propCount;

  // ---------- traffic, flying cars, blimps, rain ----------
  const carMesh = (color) => { const g = new THREE.Group(); box(g, 0, 0, 0.42, 0.95, 0.16, mat(color, { r: 0.2, m: 0.7, env: 1.2 }), 0.1); box(g, 0, -0.02, 0.36, 0.5, 0.13, mat('#0c1820', { r: 0.05, m: 0.9, env: 1.5 }), 0.26); box(g, -0.14, 0.48, 0.1, 0.02, 0.05, glow(C.bone, 3), 0.15, false); box(g, 0.14, 0.48, 0.1, 0.02, 0.05, glow(C.bone, 3), 0.15, false); box(g, 0, -0.48, 0.38, 0.02, 0.04, glow(C.red, 2.6), 0.17, false); box(g, 0, 0, 0.44, 0.9, 0.02, glow(C.cyan, 1.6), 0.07, false); world.add(g); return g; };
  const cars = [];
  V.carPaths.forEach((p, pi) => { const pts = p.pts.map(([x, y]) => new THREE.Vector2(...T(x, y))); const lens = pts.map((a, i) => a.distanceTo(pts[(i + 1) % pts.length])); const total = lens.reduce((s, l) => s + l, 0); for (let i = 0; i < p.cars; i += 1) cars.push({ pts, lens, total, off: (i / p.cars) * total, speed: p.speed, m: carMesh(pick(['#b0222a', '#1c2a4a', '#2a2a30', '#5a2f6a', '#c9a24b'])) }); });
  const along = (c, dist) => { let d = ((dist % c.total) + c.total) % c.total; for (let i = 0; i < c.pts.length; i += 1) { if (d <= c.lens[i]) { const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length]; const t = d / c.lens[i]; return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, Math.atan2(b.x - a.x, b.y - a.y)]; } d -= c.lens[i]; } return [0, 0, 0]; };
  const flyers = V.drones.map((d, i) => { const m = carMesh(pick(['#2a2a30', '#b0222a', '#1c2a4a'])); m.scale.setScalar(1.3); return { d, m, alt: 5 + (i % 4) * 2.5 }; });
  const blimps = V.blimps.map((b, i) => { const g = new THREE.Group(); const body = mesh(new THREE.SphereGeometry(1, 24, 16), mat('#22222c', { r: 0.4, m: 0.5 }), g); body.scale.set(3.4, 1, 1); const ad = V.ADS[b.ad % V.ADS.length]; [1, -1].forEach((s) => { const sg = sign(g, ad.lines, NEONS[i % NEONS.length], 3.6, 1.1); sg.position.set(0, 0, s * 1.02); if (s < 0) sg.rotation.y = Math.PI; }); box(g, 0, 0, 1.2, 0.5, 0.35, DARK, -1.3); world.add(g); return { b, g, alt: 16 + i * 5 }; });
  const RAIN = 2600; const rainGeo = new THREE.BufferGeometry(); const rp = new Float32Array(RAIN * 6); const rs = [];
  for (let i = 0; i < RAIN; i += 1) rs.push([(rnd() - 0.5) * 70, rnd() * 30, (rnd() - 0.5) * 70, 14 + rnd() * 10]);
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#9fc8ff', transparent: true, opacity: 0.22 })); rain.frustumCulled = false; scene.add(rain);

  // ---------- light ----------
  scene.add(new THREE.HemisphereLight('#5a6cff', '#2a1030', 0.5));
  const moon = new THREE.DirectionalLight('#9fb4ff', 0.75); moon.position.set(-30, 60, -20); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 160 }); moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.05; scene.add(moon);
  const fillL = new THREE.DirectionalLight(C.magenta, 0.22); fillL.position.set(40, 20, 30); scene.add(fillL);

  // ---------- The crew: six independent agents. Each walks the town on its own, following its real status from /village/state
  // (working -> at their own building, meeting -> at the meeting spot, idle -> wandering). You can take control of any of them
  // wherever they are; the one you leave goes back to its own goals.
  const CREW = [
    { id: 'spike', at: 'spike', ring: C.gold }, { id: 'sammie', at: 'townhall', ring: C.purple }, { id: 'malik', at: 'malik', ring: C.cyan },
    { id: 'claudy', at: 'claudy', ring: C.cyan }, { id: 'moneybagyo', at: 'moneybagyo', ring: C.gold }, { id: 'scouty', at: 'scouty', ring: C.magenta },
  ];
  const ringMesh = (color, parent) => { const r = mesh(new THREE.TorusGeometry(0.24, 0.012, 6, 40), glow(color, 1.6), parent, false); r.rotation.x = Math.PI / 2; r.position.y = 0.02; return r; };
  const doorOf = (bid) => doors.find((q) => q.b.id === bid);
  // Floating name tag: name on top, current task/status under it.
  const makeLabel = () => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const tex = new THREE.CanvasTexture(cv); if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    sp.scale.set(1.1, 0.275, 1); sp.position.y = 0.98; sp.renderOrder = 5;
    sp.userData.draw = (name, sub, color) => {
      const x = cv.getContext('2d'); x.clearRect(0, 0, 512, 128);
      x.fillStyle = 'rgba(7,8,13,0.72)'; x.beginPath(); x.roundRect(16, 8, 480, 112, 28); x.fill();
      x.strokeStyle = color; x.lineWidth = 4; x.stroke();
      x.textAlign = 'center'; x.fillStyle = '#edebe6'; x.font = '700 44px Inter, sans-serif'; x.fillText(name, 256, 56);
      x.fillStyle = color; x.font = '500 30px Inter, sans-serif'; x.fillText(sub.length > 30 ? sub.slice(0, 29) + '…' : sub, 256, 98);
      tex.needsUpdate = true;
    };
    return sp;
  };
  const rndf = (a, b) => a + Math.random() * (b - a);
  const agents = CREW.map((c, i) => {
    const home = doorOf(c.at) || { x: 0, z: 0 };
    const g = new THREE.Group(); const body = V.makeCharacter(c.id); body.scale.setScalar(0.36); g.add(body); ringMesh(c.ring, g);
    const label = makeLabel(); g.add(label);
    const x = home.x + 0.9, z = home.z - 0.35; g.position.set(x, 0, z); world.add(g);
    const a = { ...c, name: (V.CHARACTERS[c.id] || {}).name || c.id, g, body, label, x, z, yaw: 0.35, tx: x, tz: z, status: 'idle', task: '', target: c.at, wait: 2 + i * 1.7, moving: false, stuck: 0, labelKey: '' };
    return a;
  });
  const byId = (id) => agents.find((a) => a.id === id);
  const statusText = (a) => (a.task ? a.task : a.status === 'working' ? 'working' : a.status === 'meeting' ? `meeting · ${a.target}` : a.moving ? 'out for a walk' : 'idle');
  const refreshLabel = (a) => {
    const sub = a === ctrl && state.mode === 'walk' ? 'you' : statusText(a);
    const key = a.name + sub; if (key === a.labelKey) return; a.labelKey = key;
    a.label.userData.draw(a.name, sub, a.ring);
  };
  // Pick where an agent wants to go next, based on its status.
  const chooseGoal = (a, i) => {
    const home = doorOf(a.at);
    if (a.status === 'working' && home) { a.tx = home.x + 0.9; a.tz = home.z - 0.35; return; }
    if (a.status === 'meeting') { const d = doorOf(a.target) || home; if (d) { a.tx = d.x + Math.cos(i * 1.05) * 1.1; a.tz = d.z + Math.sin(i * 1.05) * 1.1; } return; }
    const r = Math.random();
    if (r < 0.35) { const ang = rndf(0, Math.PI * 2); a.tx = fountain.position.x + Math.cos(ang) * 2.4; a.tz = fountain.position.z + Math.sin(ang) * 2.4; }
    else if (r < 0.6 && home) { a.tx = home.x + 0.9; a.tz = home.z - 0.35; }
    else { const d = doors[Math.floor(Math.random() * doors.length)]; a.tx = d.x + rndf(-0.6, 0.6); a.tz = d.z + rndf(-0.6, 0.6); }
  };
  // Step toward the goal, steering around buildings by trying a few side angles when the straight line is blocked.
  const stepAgent = (a, i, dt, t) => {
    const dx = a.tx - a.x, dz = a.tz - a.z, dist = Math.hypot(dx, dz);
    if (dist < 0.15) {
      a.moving = false; a.wait -= dt;
      if (a.wait <= 0) { chooseGoal(a, i); a.wait = a.status === 'idle' ? rndf(6, 14) : 3; }
    } else {
      const want = Math.atan2(dx, dz), sp = (a.status === 'idle' ? 1.0 : 1.5) * dt;
      let moved = false;
      for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
        const ang = want + off, nx = a.x + Math.sin(ang) * sp, nz = a.z + Math.cos(ang) * sp;
        if (!blocked(nx, nz)) { a.x = nx; a.z = nz; a.yaw += (((ang - a.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 8); moved = true; break; }
      }
      a.moving = moved;
      a.stuck = moved ? 0 : a.stuck + dt;
      if (a.stuck > 1.2) { a.stuck = 0; chooseGoal(a, i); }
    }
    a.g.position.set(a.x, 0, a.z); a.g.rotation.y = a.yaw;
    a.body.position.y = a.moving ? Math.abs(Math.sin(t * 9 + i)) * 0.025 : 0;
    a.body.rotation.z = a.moving ? Math.sin(t * 9 + i) * 0.04 : 0;
  };
  // Live status from the server every 3 seconds.
  const syncAgents = async () => {
    try {
      const d = await (await fetch('/village/state')).json();
      (d.villagers || []).forEach((v) => {
        const a = byId(v.id); if (!a) return;
        const status = v.connected ? v.status : 'idle';
        if (status !== a.status || v.target !== a.target) { a.status = status; a.target = v.target || a.at; a.wait = 0; a.tx = a.x; a.tz = a.z; }
        a.task = (v.task || '').replace(/\s+/g, ' ').trim();
      });
    } catch (e) {}
  };
  syncAgents(); setInterval(syncAgents, 3000);

  // The agent you are walking as. Switching jumps to that character wherever they are in town.
  let ctrl = agents[0];
  const me = { x: ctrl.x, z: ctrl.z, yaw: ctrl.yaw };
  const setWalker = (id) => {
    ctrl = byId(id) || agents[0];
    me.x = ctrl.x; me.z = ctrl.z; me.yaw = ctrl.yaw;
    try { localStorage.setItem('city.walker', ctrl.id); } catch (e) {}
  };
  { let saved = 'spike'; try { saved = localStorage.getItem('city.walker') || 'spike'; } catch (e) {} setWalker(saved); }
  // Used by the "Find Sammie J" menu item.
  const sammie = byId('sammie').g;
  const blocked = (wx, wz) => { const tx = wx + HALF, ty = wz + HALF; if (tx < 0.3 || ty < 0.3 || tx > N - 0.3 || ty > N - 0.3) return true; if (Math.hypot(wx - fountain.position.x, wz - fountain.position.z) < 1.6) return true; return footprints.some((f) => tx > f.x0 + 0.1 && tx < f.x1 - 0.1 && ty > f.y0 + 0.1 && ty < f.y1 - 0.1); };

  // ---------- camera and views ----------
  const orbit = new THREE.OrbitControls(camera, canvas);
  orbit.enableDamping = true; orbit.dampingFactor = 0.08; orbit.maxPolarAngle = Math.PI * 0.495; orbit.minDistance = 2; orbit.maxDistance = 58; orbit.screenSpacePanning = false;
  const state = { mode: 'orbit', follow: null, rain: true, nearDoor: null, fly: null };
  const flyCam = (pos, target) => { state.fly = { p0: camera.position.clone(), t0: orbit.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...target), t: 0 }; };
  const VIEWS = {
    overview: () => flyCam([24, 26, 38], [0, 1, 1]), skyline: () => flyCam([34, 5, 44], [0, 9, 0]), top: () => flyCam([0.01, 78, 0.02], [0, 0, 0]),
    plaza: () => flyCam([7, 4, 13], [0, 1.4, 3.5]), street: () => flyCam([-8.2, 0.9, 16], [-8.4, 1.6, 2]),
  };
  const setMode = (mode, arg) => {
    state.mode = mode; state.follow = arg || null; orbit.enabled = mode === 'orbit';
    document.body.dataset.mode = mode; if (mode !== 'orbit') state.fly = null;
    if (V.city && V.city.onMode) V.city.onMode(mode);
  };
  camera.position.set(24, 26, 38); orbit.target.set(0, 1, 1);

  // ---------- input ----------
  const keys = new Set();
  window.addEventListener('keydown', (e) => { if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return; keys.add(e.key.toLowerCase()); });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  let dragLook = null;
  canvas.addEventListener('pointerdown', (e) => { dragLook = { x: e.clientX, y: e.clientY, moved: false }; });
  window.addEventListener('pointermove', (e) => { if (!dragLook) return; const dx = e.clientX - dragLook.x; if (Math.abs(dx) > 3) dragLook.moved = true; if (state.mode === 'walk') { me.yaw -= dx * 0.006; dragLook.x = e.clientX; } });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  window.addEventListener('pointerup', (e) => {
    const wasDrag = dragLook && dragLook.moved; dragLook = null;
    if (wasDrag || e.target !== canvas || state.mode !== 'orbit') return;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickable, false)[0];
    if (V.city.onPick) V.city.onPick(hit ? hit.object.userData.building : null);
  });

  // ---------- every frame ----------
  const clock = new THREE.Clock(); const tmp = new THREE.Vector3();
  const tick = () => {
    const raw = clock.getDelta(), dt = Math.min(0.05, raw), t = clock.elapsedTime;
    cars.forEach((c) => { const [x, z, a] = along(c, c.off + t * c.speed); c.m.position.set(x, 0, z); c.m.rotation.y = a; });
    flyers.forEach((f) => { const a = t * f.d.speed * 0.6; const [cx, cz] = T(f.d.cx, f.d.cy); f.m.position.set(cx + Math.cos(a) * f.d.r * 1.6, f.alt, cz + Math.sin(a) * f.d.r * 1.6); f.m.rotation.y = -a + (f.d.speed > 0 ? 0 : Math.PI); });
    blimps.forEach((bl) => { const span = 90; const x = (((t * bl.b.speed * 1.2 + bl.b.y) % span) + span) % span - span / 2; bl.g.position.set(x, bl.alt, bl.b.y - HALF); bl.g.rotation.y = bl.b.speed > 0 ? 0 : Math.PI; });
    beacons.forEach((b, i) => { b.visible = Math.sin(t * 2.2 + i) > -0.2; });
    jets.forEach((j, i) => { j.scale.y = 0.8 + Math.sin(t * 3 + i) * 0.25; }); if (fountain.userData.knot) fountain.userData.knot.rotation.y = t * 0.5;
    agents.forEach((a, i) => { if (!(a === ctrl && state.mode === 'walk')) stepAgent(a, i, dt, t); refreshLabel(a); });
    rain.visible = state.rain;
    if (state.rain) { const cx = camera.position.x, cz = camera.position.z; for (let i = 0; i < RAIN; i += 1) { const r = rs[i]; r[1] -= r[3] * dt; if (r[1] < 0) r[1] = 28 + Math.random() * 4; const x = cx + r[0], z = cz + r[2]; rp.set([x, r[1], z, x + 0.03, r[1] + 0.55, z], i * 6); } rainGeo.attributes.position.needsUpdate = true; }
    if (state.mode === 'walk') {
      const fwd = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + (V.city.pad ? V.city.pad.f : 0);
      const turn = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0) + (V.city.pad ? V.city.pad.t : 0);
      me.yaw += turn * 2.2 * dt; const sp = (keys.has('shift') ? 5.5 : 2.6) * fwd * dt;
      const nx = me.x + Math.sin(me.yaw) * sp, nz = me.z + Math.cos(me.yaw) * sp;
      if (!blocked(nx, me.z)) me.x = nx; if (!blocked(me.x, nz)) me.z = nz;
      ctrl.x = me.x; ctrl.z = me.z; ctrl.yaw = me.yaw; ctrl.tx = me.x; ctrl.tz = me.z; ctrl.wait = 4;
      ctrl.moving = Math.abs(fwd) > 0.01; ctrl.body.position.y = ctrl.moving ? Math.abs(Math.sin(t * 9)) * 0.025 : 0;
      ctrl.g.position.set(me.x, 0, me.z); ctrl.g.rotation.y = me.yaw;
      tmp.set(me.x - Math.sin(me.yaw) * 2.1, 1.15, me.z - Math.cos(me.yaw) * 2.1); camera.position.lerp(tmp, 0.12); camera.lookAt(me.x + Math.sin(me.yaw) * 2, 0.75, me.z + Math.cos(me.yaw) * 2);
      const near = doors.find((d) => Math.hypot(d.x - me.x, d.z - me.z) < 1.5) || null;
      if (near !== state.nearDoor) { state.nearDoor = near; if (V.city.onNearDoor) V.city.onNearDoor(near ? near.b : null); }
      if (near && keys.has('e')) { keys.delete('e'); V.city.onEnter(near.b); }
    } else if (state.mode === 'follow' && state.follow) {
      const m = state.follow.m || state.follow.g; const a = m.rotation.y; const back = state.follow.g ? 9 : 2.6, up = state.follow.g ? 3 : state.follow.alt ? 1.2 : 1.0;
      tmp.set(m.position.x - Math.sin(a) * back, m.position.y + up, m.position.z - Math.cos(a) * back); camera.position.lerp(tmp, 0.1); camera.lookAt(m.position.x + Math.sin(a) * 3, m.position.y + 0.3, m.position.z + Math.cos(a) * 3);
    } else {
      if (state.fly) { const f = state.fly; f.t = Math.min(1, f.t + Math.min(raw, 0.5) / 1.1); const e = f.t < 0.5 ? 2 * f.t * f.t : 1 - ((-2 * f.t + 2) ** 2) / 2; camera.position.lerpVectors(f.p0, f.p1, e); orbit.target.lerpVectors(f.t0, f.t1, e); if (f.t >= 1) state.fly = null; }
      orbit.update();
    }
    sky.position.copy(camera.position);
    composer.render();
    requestAnimationFrame(tick);
  };

  // ---------- what the page controls call ----------
  V.city = {
    state, doors, VIEWS, renderer, camera, orbit, pad: { f: 0, t: 0 }, onPick: null, onNearDoor: null, onEnter: () => {}, onMode: null,
    view: (name) => { setMode('orbit'); VIEWS[name](); },
    walk: () => { setMode('walk'); camera.position.set(me.x - Math.sin(me.yaw) * 2.1, 1.15, me.z - Math.cos(me.yaw) * 2.1); },
    setWalker: (id) => { setWalker(id); }, walkAs: (id) => { setWalker(id); V.city.walk(); }, getWalker: () => ctrl.id, agents: () => agents.map((a) => ({ id: a.id, name: a.name, status: a.status, task: a.task })), characters: () => CREW.map((c) => c.id),
    followCar: (i = 0) => setMode('follow', cars[i % cars.length]),
    followFlyer: (i = 0) => setMode('follow', flyers[i % flyers.length]),
    followBlimp: (i = 0) => setMode('follow', blimps[i % blimps.length]),
    seeSammie: () => { setMode('orbit'); flyCam([sammie.position.x + 1.6, 1.0, sammie.position.z + 2.6], [sammie.position.x, 0.45, sammie.position.z]); },
    goTo: (b) => { const d = doors.find((q) => q.b === b); if (!d) return; setMode('orbit'); const [cx, cz] = T(b.x + b.w / 2, b.y + b.d / 2); const dir = new THREE.Vector3(d.x - cx, 0, d.z - cz).normalize(); flyCam([d.x + dir.x * 7 + dir.z * 3, 4.2, d.z + dir.z * 7 - dir.x * 3], [cx, 2.2, cz]); },
    walkTo: (b) => { const d = doors.find((q) => q.b === b); if (!d) return; me.x = d.x; me.z = d.z; const [cx, cz] = T(b.x + b.w / 2, b.y + b.d / 2); me.yaw = Math.atan2(cx - d.x, cz - d.z); setMode('walk'); },
    setRain: (on) => { state.rain = on; },
    quality: (q) => { renderer.shadowMap.enabled = q !== 'low'; bloom.enabled = q !== 'low'; const pr = q === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(pr); composer.setPixelRatio(pr); },
    renderOnce: () => composer.render(),
  };
  resize(); setMode('orbit'); tick();
})();
