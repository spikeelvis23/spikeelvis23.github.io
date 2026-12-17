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
  // Starting quality, read BEFORE building so weak devices never pay for the HD extras: ?quality=low|high|ultra, else the saved choice.
  const Q0 = (() => { const ok = ['low', 'high', 'ultra']; const p = new URLSearchParams(location.search).get('quality'); if (ok.includes(p)) return p; try { const v = localStorage.getItem('city-quality'); if (ok.includes(v)) return v; } catch (e) {} return 'high'; })();
  const LOWQ = Q0 === 'low'; // Fast: smaller painted textures and no reflection photo, so weak devices start quickly
  renderer.shadowMap.enabled = Q0 !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#1a0e2c', 0.0062); // purple-magenta haze, like a humid neon night
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
  const MAX_ANISO = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 8;
  const IS_GL2 = renderer.capabilities.isWebGL2 !== false;
  // The bloom pipeline draws into its own buffer, which skips the screen's anti-aliasing. Give that buffer
  // 4x MSAA in HD so tower edges, cars and signs are smooth instead of stair-stepped.
  const msaaTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: IS_GL2 && Q0 !== 'low' ? 4 : 0 });
  const composer = new THREE.EffectComposer(renderer, msaaTarget);
  composer.addPass(new THREE.RenderPass(scene, camera));
  const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.42, 0.88);
  composer.addPass(bloom); bloom.enabled = Q0 !== 'low';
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
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  const world = new THREE.Group(); scene.add(world);
  const mesh = (geo, m, parent = world, shadow = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; };
  // box by centre: x, z on the ground, width (x), depth (z), height, lift.
  const box = (p, x, z, w, d, h, m, y0 = 0, shadow = true) => { const o = mesh(new THREE.BoxGeometry(w, h, d), m, p, shadow); o.position.set(x, y0 + h / 2, z); return o; };
  const cyl = (p, x, z, r, h, m, y0 = 0, rTop = r, seg = 20) => { const o = mesh(new THREE.CylinderGeometry(rTop, r, h, seg), m, p); o.position.set(x, y0 + h / 2, z); return o; };
  const T = (tx, ty) => [tx - HALF, ty - HALF]; // tile position to world position
  const lights = [];
  const lamp = (x, y, z, color, power = 14, dist = 9) => { const l = new THREE.PointLight(color, power, dist, 1.7); l.position.set(x, y, z); world.add(l); lights.push(l); return l; };

  // Windows: one 1024 px tile = 8 floors x 6 bays. Most lit windows are warm or cool office white with blinds,
  // ceiling lights and furniture shadows; a few carry the building's neon colour. Thin metal mullions frame them.
  const winTexes = {};
  const OFFICE = ['#ffe2b0', '#ffd79a', '#fff2dc', '#dce8ff', '#c9dcff', '#ffeccc'];
  const winTex = (colors, lit = 0.45, key = (colors.find((c) => NEONS.includes(c)) || C.amber) + (lit > 0.35 ? 'hi' : 'lo')) => { // ~10 shared 1024px tiles, kind to graphics memory
    if (!winTexes[key]) winTexes[key] = tex(LOWQ ? 512 : 1024, LOWQ ? 512 : 1024, (x, W, H) => {
      const FL = 8, BAY = 6, fh = H / FL, bw = W / BAY;
      x.fillStyle = '#06070b'; x.fillRect(0, 0, W, H);
      for (let f = 0; f < FL; f += 1) {
        const floorLit = rnd() < lit * 0.95; // whole floors tend to be on or off together, like real offices
        for (let b = 0; b < BAY; b += 1) {
          const x0 = b * bw + 10, y0 = f * fh + 20, w = bw - 20, h = fh - 36;
          const on = floorLit ? rnd() < 0.7 : rnd() < lit * 0.18;
          if (!on) { const g = x.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, '#0c1018'); g.addColorStop(1, '#07090e'); x.fillStyle = g; x.fillRect(x0, y0, w, h); x.fillStyle = 'rgba(120,150,200,0.06)'; x.beginPath(); x.moveTo(x0, y0 + h); x.lineTo(x0 + w * 0.45, y0); x.lineTo(x0 + w * 0.7, y0); x.lineTo(x0 + w * 0.25, y0 + h); x.fill(); continue; }
          const c = rnd() < 0.12 ? pick(colors) : pick(OFFICE), k = 0.35 + rnd() * 0.5;
          const g = x.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, c); g.addColorStop(0.55, c); g.addColorStop(1, '#2a2218');
          x.globalAlpha = k; x.fillStyle = g; x.fillRect(x0, y0, w, h);
          x.globalAlpha = 0.9 * k; x.fillStyle = '#ffffff'; x.fillRect(x0 + w * 0.15, y0 + 4, w * 0.7, 3); // ceiling light
          if (rnd() < 0.45) { x.globalAlpha = 0.55; x.fillStyle = '#1a1712'; const bl = h * (0.15 + rnd() * 0.55); for (let s2 = 0; s2 < bl; s2 += 5) x.fillRect(x0, y0 + s2, w, 3); } // blinds
          x.globalAlpha = 0.5; x.fillStyle = '#0a0806'; for (let i = 0; i < 3; i += 1) if (rnd() < 0.6) x.fillRect(x0 + rnd() * w * 0.8, y0 + h * 0.6, 8 + rnd() * 24, h * 0.4); // desks, plants, people
          x.globalAlpha = 1;
        }
        x.fillStyle = '#121620'; x.fillRect(0, f * fh, W, 14); x.fillStyle = '#1d2230'; x.fillRect(0, f * fh + 12, W, 2); // floor slab + highlight
      }
      x.fillStyle = '#0d1018'; for (let b = 0; b <= BAY; b += 1) x.fillRect(b * bw - 3, 0, 6, H); // mullions
      x.fillStyle = 'rgba(160,190,255,0.10)'; for (let b = 0; b <= BAY; b += 1) x.fillRect(b * bw - 3, 0, 1, H);
    });
    return winTexes[key];
  };
  // Matching roughness map: glass is glossy (reflects the neon city), frames and slabs are matte.
  const winRough = tex(256, 256, (x, W, H) => { x.fillStyle = '#d0d0d0'; x.fillRect(0, 0, W, H); const fh = H / 8, bw = W / 6; x.fillStyle = '#1e1e1e'; for (let f = 0; f < 8; f += 1) for (let b = 0; b < 6; b += 1) x.fillRect(b * bw + 2, f * fh + 4, bw - 4, fh - 8); });
  winRough.colorSpace = THREE.NoColorSpace;
  const windowMat = (wallColor, colors, uRep, vRep, lit) => {
    const t = winTex(colors, lit).clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(uRep, vRep); t.needsUpdate = true;
    const r = winRough.clone(); r.wrapS = r.wrapT = THREE.RepeatWrapping; r.repeat.set(uRep, vRep); r.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ color: wallColor, roughness: 1, roughnessMap: r, metalness: 0.75, envMapIntensity: 1.0, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.85 });
  };
  // A block with windows on its four sides and a plain roof.
  const windowBlock = (p, x, z, w, d, h, y0, wall, colors, lit = 0.45, roof = '#0c0c11') => {
    const sx = windowMat(wall, colors, Math.max(1, Math.round(d / 2.8)), Math.max(1, Math.round(h / 3.4)), lit);
    const sz = windowMat(wall, colors, Math.max(1, Math.round(w / 2.8)), Math.max(1, Math.round(h / 3.4)), lit);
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
  const GT = LOWQ ? 2048 : 4096, U = GT / N;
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
  const RT = LOWQ ? 1024 : 2048;
  const roughTex = tex(RT, RT, (x) => {
    const u = RT / N;
    for (let ty = 0; ty < N; ty += 1) for (let tx = 0; tx < N; tx += 1) { x.fillStyle = V.isRoad(tx, ty) ? '#3a3a3a' : (V.isPlaza && V.isPlaza(tx, ty)) ? '#555' : '#8a8a8a'; x.fillRect(tx * u, ty * u, u + 1, u + 1); }
    for (let i = 0; i < 160; i += 1) { x.fillStyle = '#1c1c1c'; x.globalAlpha = 0.6; x.beginPath(); x.ellipse(rnd() * RT, rnd() * RT, (16 + rnd() * 56) * RT / 2048, (8 + rnd() * 24) * RT / 2048, rnd() * 3, 0, 6.3); x.fill(); }
  });
  roughTex.colorSpace = THREE.NoColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshStandardMaterial({ map: groundTex, roughnessMap: roughTex, roughness: 1, metalness: 0.35, envMapIntensity: 0.55 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; world.add(ground);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat('#07070b', { r: 0.6, m: 0.3 })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02; world.add(apron);

  // Sky: a dark dome with city haze on the horizon.
  // Night sky (2048 x 1024, wraps all the way round): city-lit storm clouds, a hazy moon, a few stars that survive
  // the light pollution, and a far skyline band on the horizon so the sprawl seems endless.
  const skyTex = tex(2048, 1024, (x, W, H) => {
    const HZ = H * 0.5; // horizon line (sphere equator)
    let g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#020208'); g.addColorStop(0.3, '#08061a'); g.addColorStop(0.44, '#2a1040'); g.addColorStop(0.49, '#6a2350'); g.addColorStop(0.5, '#8a3a4a'); g.addColorStop(0.52, '#1a0c22'); g.addColorStop(1, '#05050a');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i += 1) { const sy = rnd() * HZ * 0.62; x.globalAlpha = 0.25 + rnd() * 0.6; x.fillStyle = pick(['#ffffff', '#cfe0ff', '#ffe6cc']); const r = rnd() < 0.08 ? 1.6 : 0.9; x.fillRect(rnd() * W, sy, r, r); }
    x.globalAlpha = 1;
    // Moon with a soft halo.
    const mx = W * 0.62, my = H * 0.2;
    g = x.createRadialGradient(mx, my, 0, mx, my, 140); g.addColorStop(0, 'rgba(210,220,255,0.35)'); g.addColorStop(1, 'rgba(210,220,255,0)'); x.fillStyle = g; x.fillRect(mx - 140, my - 140, 280, 280);
    g = x.createRadialGradient(mx - 5, my - 5, 2, mx, my, 22); g.addColorStop(0, '#f4f2ea'); g.addColorStop(1, '#b8bccb'); x.fillStyle = g; x.beginPath(); x.arc(mx, my, 20, 0, 6.3); x.fill();
    x.fillStyle = 'rgba(120,125,140,0.35)'; [[-6, -4, 5], [5, 3, 4], [-2, 8, 3]].forEach(([dx, dy, r]) => { x.beginPath(); x.arc(mx + dx, my + dy, r, 0, 6.3); x.fill(); });
    // Clouds: many soft blobs, darker on top, lit magenta/orange underneath by the city. Drawn twice across the seam.
    const blob = (cx, cy, rx, ry, col, a) => { [cx, cx - W, cx + W].forEach((bx) => { const gg = x.createRadialGradient(bx, cy, 0, bx, cy, rx); gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.globalAlpha = a; x.translate(bx, cy); x.scale(1, ry / rx); x.translate(-bx, -cy); x.fillStyle = gg; x.fillRect(bx - rx, cy - rx, rx * 2, rx * 2); x.restore(); }); };
    for (let i = 0; i < 520; i += 1) { const cy = HZ * (0.18 + rnd() * 0.78), lowness = cy / HZ; blob(rnd() * W, cy, 40 + rnd() * 140, 14 + rnd() * 40, '#0c0a18', 0.35 + rnd() * 0.3); if (lowness > 0.55) blob(rnd() * W, cy + 8, 50 + rnd() * 120, 10 + rnd() * 26, pick(['#ff3fa4', '#ff8a4a', '#9a6cff', '#ff5a6a']), 0.05 + 0.1 * lowness); }
    // Light-pollution glow and the far skyline band.
    g = x.createLinearGradient(0, HZ - 70, 0, HZ + 4); g.addColorStop(0, 'rgba(255,90,150,0)'); g.addColorStop(1, 'rgba(255,120,140,0.35)'); x.fillStyle = g; x.fillRect(0, HZ - 70, W, 74);
    let bx = 0; while (bx < W) { const bw = 6 + rnd() * 22, bh = 6 + rnd() * (rnd() < 0.1 ? 60 : 30); x.fillStyle = pick(['#0a0812', '#0d0a16', '#08070e']); x.fillRect(bx, HZ - bh, bw, bh + 3); for (let k = 0; k < bw * bh / 30; k += 1) { x.fillStyle = pick(['#ffd79a', '#9fd8ff', '#ff6ab8', '#ffe9c4']); x.globalAlpha = 0.5 + rnd() * 0.5; x.fillRect(bx + 1 + rnd() * (bw - 2), HZ - bh + 2 + rnd() * (bh - 3), 1, 1); } x.globalAlpha = 1; if (rnd() < 0.08) { x.fillStyle = '#ff2a2a'; x.fillRect(bx + bw / 2, HZ - bh - 2, 1.5, 1.5); } bx += bw + rnd() * 3; }
  });
  skyTex.wrapS = THREE.RepeatWrapping;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 64, 32), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: skyTex, depthWrite: false }));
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
  // Nyota International airport (js/district-airport.js): flat ground west of Lowtown, linked by the west road.
  const airport = window.NyotaAirport ? (() => { try { return NyotaAirport.build(THREE, { palette: C, maxAniso: MAX_ANISO }); } catch (e) { console.warn('Airport could not be built:', e); return null; } })() : null;
  if (airport) scene.add(airport.group);
  for (let i = 0; i < 80; i += 1) {
    const a = (i / 80) * Math.PI * 2 + rnd() * 0.08, r = 64 + rnd() * 70; const w = 7 + rnd() * 9, d = 7 + rnd() * 9;
    if (airport && airport.excludes(Math.cos(a) * r, Math.sin(a) * r, w, d)) { rnd(); continue; } // keep the airfield and its flight path clear
    tower(Math.cos(a) * r, Math.sin(a) * r, w, d, 22 + rnd() * 50 + (r > 100 ? 25 : 0), i + 20);
  }

  // ---------- props: each one built on its own, then placed ----------
  // Soft cone of light under each street lamp, visible in the rain (the hazy GTA night look). Shared geometry, no real lights.
  const coneGeo = new THREE.ConeGeometry(0.85, 2.25, 20, 1, true); coneGeo.translate(0, -1.125, 0);
  const coneTex = tex(64, 256, (x, W, H) => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#555'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, W, H); });
  const coneMats = {};
  const lampCone = (g, color) => {
    if (!coneMats[color]) coneMats[color] = new THREE.MeshBasicMaterial({ color, map: coneTex, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const c = new THREE.Mesh(coneGeo, coneMats[color]); c.position.set(0.4, 2.28, 0); c.renderOrder = 3; g.add(c);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.85, 24), coneMats[color]); pool.rotation.x = -Math.PI / 2; pool.position.set(0.4, 0.02, 0); g.add(pool);
  };
  const PROPS = {
    bench: (g) => { box(g, 0, 0, 0.9, 0.3, 0.05, mat('#5a3d2c', { r: 0.6 }), 0.22); box(g, 0, -0.14, 0.9, 0.04, 0.26, mat('#5a3d2c', { r: 0.6 }), 0.26); [-0.38, 0.38].forEach((x) => box(g, x, 0, 0.05, 0.3, 0.22, GOLD)); box(g, 0, 0.16, 0.9, 0.02, 0.02, glow(C.cyan, 1.8), 0.19, false); },
    lamp: (g, color = C.amber) => { lampCone(g, color); cyl(g, 0, 0, 0.1, 0.12, DARK); cyl(g, 0, 0, 0.035, 2.3, DARK, 0.1); box(g, 0.22, 0, 0.5, 0.06, 0.05, DARK, 2.36); box(g, 0.4, 0, 0.26, 0.12, 0.04, glow(color, 3), 2.3, false); box(g, 0, 0, 0.05, 0.05, 0.5, glow(C.cyan, 1.4), 0.5, false); },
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
  // Detailed vehicles (js/vehicles3d.js). The old box car stays as a fallback if that file is missing.
  const VEH = V.Vehicles;
  const vehicle = (color, kind) => { if (!VEH) return carMesh(color); try { const g = kind === 'bus' ? VEH.bus() : kind === 'flyer' ? VEH.flyer(color) : VEH.car(color, kind || VEH.randomKind(rnd())); world.add(g); return g; } catch (e) { console.warn('vehicle fallback', e); return carMesh(color); } };
  const CAR_COLORS = ['#b0222a', '#1c2a4a', '#2a2a30', '#5a2f6a', '#c9a24b', '#e8e6df', '#0f5a52', '#101014'];
  const cars = [];
  V.carPaths.forEach((p, pi) => { const pts = p.pts.map(([x, y]) => new THREE.Vector2(...T(x, y))); const lens = pts.map((a, i) => a.distanceTo(pts[(i + 1) % pts.length])); const total = lens.reduce((s, l) => s + l, 0); for (let i = 0; i < p.cars; i += 1) cars.push({ pts, lens, total, off: (i / p.cars) * total, speed: p.speed, m: vehicle(pick(CAR_COLORS)) }); });
  // ---------- Spire Row (js/district-spire.js): the tower district across the Bridge of Lanterns ----------
  const spire = window.SpireRow ? (() => { try { return SpireRow.build(THREE, { x0: 36, z0: -30, size: 60, quality: 'high', palette: C }); } catch (e) { console.warn('Spire Row could not be built:', e); return null; } })() : null;
  if (spire) {
    scene.add(spire.group);
    const loops = [...(spire.carLoops || []).map((l) => ({ l, bus: false })), ...(spire.busLoop ? [{ l: spire.busLoop, bus: true }] : [])];
    loops.forEach(({ l, bus }) => {
      const pts = l.map(([x, z]) => new THREE.Vector2(x, z)); const lens = pts.map((a, i) => a.distanceTo(pts[(i + 1) % pts.length])); const total = lens.reduce((q, n) => q + n, 0); const n = bus ? 2 : 4;
      for (let i = 0; i < n; i += 1) { const m = bus ? vehicle('#c9a24b', 'bus') : vehicle(pick(CAR_COLORS)); if (bus && !VEH) m.scale.set(1.5, 1.7, 2.8); cars.push({ pts, lens, total, off: (i / n) * total, speed: bus ? 2.2 : 3.2, m, bus }); }
    });
  }
  if (airport) airport.carLoops.forEach((l) => {
    const pts = l.map(([x, z]) => new THREE.Vector2(x, z)); const lens = pts.map((a, i) => a.distanceTo(pts[(i + 1) % pts.length])); const total = lens.reduce((q, n) => q + n, 0);
    for (let i = 0; i < 6; i += 1) cars.push({ pts, lens, total, off: (i / 6) * total, speed: 3, m: i === 2 ? vehicle('#c9a24b', 'bus') : vehicle(pick(CAR_COLORS), i === 4 ? 'taxi' : undefined) });
  });
  const onRoof = (x, z) => spire && (spire.roofs || []).some((r) => Math.abs(r.h - me.y) < 0.6 && x > r.x - r.w / 2 + 0.3 && x < r.x + r.w / 2 - 0.3 && z > r.z - r.d / 2 + 0.3 && z < r.z + r.d / 2 - 0.3);
  const along = (c, dist) => { let d = ((dist % c.total) + c.total) % c.total; for (let i = 0; i < c.pts.length; i += 1) { if (d <= c.lens[i]) { const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length]; const t = d / c.lens[i]; return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, Math.atan2(b.x - a.x, b.y - a.y)]; } d -= c.lens[i]; } return [0, 0, 0]; };
  const flyers = V.drones.map((d, i) => { const m = vehicle(pick(['#2a2a30', '#b0222a', '#1c2a4a', '#e8e6df']), 'flyer'); m.scale.setScalar(1.3); return { d, m, alt: 5 + (i % 4) * 2.5 }; });
  const blimps = V.blimps.map((b, i) => { const g = new THREE.Group(); const body = mesh(new THREE.SphereGeometry(1, 24, 16), mat('#22222c', { r: 0.4, m: 0.5 }), g); body.scale.set(3.4, 1, 1); const ad = V.ADS[b.ad % V.ADS.length]; [1, -1].forEach((s) => { const sg = sign(g, ad.lines, NEONS[i % NEONS.length], 3.6, 1.1); sg.position.set(0, 0, s * 1.02); if (s < 0) sg.rotation.y = Math.PI; }); box(g, 0, 0, 1.2, 0.5, 0.35, DARK, -1.3); world.add(g); return { b, g, alt: 16 + i * 5 }; });
  const RAIN = 2600; const rainGeo = new THREE.BufferGeometry(); const rp = new Float32Array(RAIN * 6); const rs = [];
  for (let i = 0; i < RAIN; i += 1) rs.push([(rnd() - 0.5) * 70, rnd() * 30, (rnd() - 0.5) * 70, 14 + rnd() * 10]);
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#9fc8ff', transparent: true, opacity: 0.22 })); rain.frustumCulled = false; scene.add(rain);

  // ---------- light ----------
  scene.add(new THREE.HemisphereLight('#5a6cff', '#2a1030', 0.5));
  const moon = new THREE.DirectionalLight('#9fb4ff', 0.75); moon.position.set(-30, 60, -20); moon.castShadow = true; moon.shadow.mapSize.set(Q0 === 'low' ? 2048 : 4096, Q0 === 'low' ? 2048 : 4096);
  Object.assign(moon.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 }); moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.05; scene.add(moon);
  const fillL = new THREE.DirectionalLight(C.magenta, 0.22); fillL.position.set(40, 20, 30); scene.add(fillL);

  // ---------- The crew: six independent agents. Each walks the town on its own, following its real status from /village/state
  // (working -> at their own building, meeting -> at the meeting spot, idle -> wandering). You can take control of any of them
  // wherever they are; the one you leave goes back to its own goals.
  const CREW = [
    { id: 'spike', at: 'spike', ring: C.gold }, { id: 'sammie', at: 'townhall', ring: C.purple }, { id: 'malik', at: 'malik', ring: C.cyan },
    { id: 'claudy', at: 'claudy', ring: C.cyan }, { id: 'moneybagyo', at: 'moneybagyo', ring: C.gold }, { id: 'scouty', at: 'scouty', ring: C.magenta },
    ...(V.HIRED_CREW || []),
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
      if (airport) airport.setDepartures(d.villagers || []);
    } catch (e) {}
  };
  syncAgents(); setInterval(syncAgents, 3000);

  // The agent you are walking as. Switching jumps to that character wherever they are in town.
  let ctrl = agents[0];
  const me = { x: ctrl.x, z: ctrl.z, yaw: ctrl.yaw, y: 0 };
  const setWalker = (id) => {
    ctrl = byId(id) || agents[0];
    me.x = ctrl.x; me.z = ctrl.z; me.yaw = ctrl.yaw;
    try { localStorage.setItem('city.walker', ctrl.id); } catch (e) {}
  };
  { let saved = 'spike'; try { saved = localStorage.getItem('city.walker') || 'spike'; } catch (e) {} setWalker(saved); }
  // Used by the "Find Sammie J" menu item.
  const sammie = byId('sammie').g;
  const blocked = (wx, wz) => { if (me.y > 0.01) return !onRoof(wx, wz); if (spire && (wx > 24 || (wx > 23 && wz > -1 && wz < 2))) return !spire.isWalkable(wx, wz); if (airport && (wx < -24 || (wx < -23 && wz > -1 && wz < 2))) return !airport.isWalkable(wx, wz); const tx = wx + HALF, ty = wz + HALF; if (tx < 0.3 || ty < 0.3 || tx > N - 0.3 || ty > N - 0.3) return true; if (Math.hypot(wx - fountain.position.x, wz - fountain.position.z) < 1.6) return true; return footprints.some((f) => tx > f.x0 + 0.1 && tx < f.x1 - 0.1 && ty > f.y0 + 0.1 && ty < f.y1 - 0.1); };

  // ---------- camera and views ----------
  const orbit = new THREE.OrbitControls(camera, canvas);
  orbit.enableDamping = true; orbit.dampingFactor = 0.08; orbit.maxPolarAngle = Math.PI * 0.495; orbit.minDistance = 2; orbit.maxDistance = 170; orbit.screenSpacePanning = false;
  const state = { mode: 'orbit', follow: null, rain: true, nearDoor: null, fly: null, jet: null };
  const flyCam = (pos, target) => { state.fly = { p0: camera.position.clone(), t0: orbit.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...target), t: 0 }; };
  const VIEWS = {
    overview: () => flyCam([24, 26, 38], [0, 1, 1]), skyline: () => flyCam([34, 5, 44], [0, 9, 0]), top: () => flyCam([0.01, 78, 0.02], [0, 0, 0]),
    plaza: () => flyCam([7, 4, 13], [0, 1.4, 3.5]), street: () => flyCam([-8.2, 0.9, 16], [-8.4, 1.6, 2]),
  };
  if (spire && spire.views) Object.entries(spire.views).forEach(([k, v]) => { VIEWS['sr_' + k] = () => flyCam(v[0], v[1]); });
  if (airport) Object.entries(airport.views).forEach(([k, v]) => { VIEWS['ap_' + k] = () => flyCam(v[0], v[1]); });
  VIEWS.sprawl = () => flyCam([20, 70, 95], [32, 0, 0]);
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
  window.addEventListener('pointermove', (e) => { if (!dragLook) return; const dx = e.clientX - dragLook.x; if (Math.abs(dx) > 3) dragLook.moved = true; if (state.mode === 'walk') { me.yaw -= dx * 0.006; dragLook.x = e.clientX; } else if (state.mode === 'jet' && state.jet) { state.jet.yaw -= dx * 0.006; state.jet.pitch = Math.max(-1.3, Math.min(1.1, state.jet.pitch - (e.clientY - (dragLook.y || e.clientY)) * 0.004)); dragLook.x = e.clientX; dragLook.y = e.clientY; } });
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
    cars.forEach((c) => { const [x, z, a] = along(c, c.off + t * c.speed); c.m.position.set(x, spire && spire.groundY ? spire.groundY(x, z) : 0, z); c.m.rotation.y = a; });
    flyers.forEach((f) => { const a = t * f.d.speed * 0.6; const [cx, cz] = T(f.d.cx, f.d.cy); f.m.position.set(cx + Math.cos(a) * f.d.r * 1.6, f.alt, cz + Math.sin(a) * f.d.r * 1.6); f.m.rotation.y = -a + (f.d.speed > 0 ? 0 : Math.PI); });
    blimps.forEach((bl) => { const span = 90; const x = (((t * bl.b.speed * 1.2 + bl.b.y) % span) + span) % span - span / 2; bl.g.position.set(x, bl.alt, bl.b.y - HALF); bl.g.rotation.y = bl.b.speed > 0 ? 0 : Math.PI; });
    beacons.forEach((b, i) => { b.visible = Math.sin(t * 2.2 + i) > -0.2; });
    jets.forEach((j, i) => { j.scale.y = 0.8 + Math.sin(t * 3 + i) * 0.25; }); if (fountain.userData.knot) fountain.userData.knot.rotation.y = t * 0.5;
    if (spire && spire.update) spire.update(t);
    if (airport) airport.update(t);
    cars.forEach((c) => { const ud = c.m.userData; if (ud && ud.blink) { const on = Math.floor(t * 6) % 2; ud.blink[0].visible = !!on; ud.blink[1].visible = !on; } });
    flyers.forEach((f) => { const th = f.m.userData && f.m.userData.thrusters; if (th) th.forEach((m, k) => { m.scale.setScalar(0.9 + 0.15 * Math.sin(t * 20 + k)); }); });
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
      const gy = me.y + (me.y < 0.01 && spire && spire.groundY ? spire.groundY(me.x, me.z) : 0);
      ctrl.g.position.set(me.x, gy, me.z); ctrl.g.rotation.y = me.yaw;
      tmp.set(me.x - Math.sin(me.yaw) * 2.1, gy + 1.15, me.z - Math.cos(me.yaw) * 2.1); camera.position.lerp(tmp, 0.12); camera.lookAt(me.x + Math.sin(me.yaw) * 2, gy + 0.75, me.z + Math.cos(me.yaw) * 2);
      const near = doors.find((d) => Math.hypot(d.x - me.x, d.z - me.z) < 1.5) || null;
      if (near !== state.nearDoor) { state.nearDoor = near; if (V.city.onNearDoor) V.city.onNearDoor(near ? near.b : null); }
      if (near && keys.has('e')) { keys.delete('e'); V.city.onEnter(near.b); }
    } else if (state.mode === 'jet' && state.jet) {
      // Jet mode: free flight. W/S forward/back, A/D strafe, Space or E up, Q down, Shift boost, drag to look, L to land.
      const J = state.jet, pad = V.city.pad || { f: 0, t: 0 };
      const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + pad.f;
      const sd = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0); const up = (keys.has(' ') || keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
      J.yaw += ((keys.has('arrowleft') ? 1 : 0) - (keys.has('arrowright') ? 1 : 0) + pad.t) * 1.8 * dt;
      const sp = (keys.has('shift') ? 34 : 13) * dt;
      J.x += (Math.sin(J.yaw) * f - Math.cos(J.yaw) * sd) * sp; J.z += (Math.cos(J.yaw) * f + Math.sin(J.yaw) * sd) * sp;
      J.y = Math.max(0.8, Math.min(140, J.y + (up + Math.sin(J.pitch) * f) * sp * 0.8));
      J.x = Math.max(-60, Math.min(130, J.x)); J.z = Math.max(-70, Math.min(70, J.z));
      camera.position.set(J.x, J.y, J.z); camera.lookAt(J.x + Math.sin(J.yaw) * Math.cos(J.pitch), J.y + Math.sin(J.pitch), J.z + Math.cos(J.yaw) * Math.cos(J.pitch));
      if (keys.has('l')) { keys.delete('l'); V.city.land(); }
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
    view: (name) => { setMode('orbit'); (VIEWS[name] || VIEWS.overview)(); },
    jet: () => { const d = new THREE.Vector3(); camera.getWorldDirection(d); state.jet = { x: camera.position.x, y: Math.max(3, camera.position.y), z: camera.position.z, yaw: Math.atan2(d.x, d.z), pitch: Math.max(-1.2, Math.min(1, Math.asin(d.y))) }; setMode('jet'); },
    // Land from jet mode: on a rooftop if one is under you, otherwise on the street (if it's walkable).
    land: () => { const J = state.jet; if (!J) return false; const r = spire && (spire.roofs || []).find((q) => Math.abs(J.x - q.x) < q.w / 2 && Math.abs(J.z - q.z) < q.d / 2 && J.y > q.h - 1 && J.y - q.h < 14);
      if (r) { me.x = J.x; me.z = J.z; me.y = r.h; } else { me.y = 0; if (blocked(J.x, J.z)) return false; me.x = J.x; me.z = J.z; }
      me.yaw = J.yaw; setMode('walk'); return true; },
    hasSpire: !!spire,
    walk: () => { if (state.mode !== 'walk' && !onRoof(me.x, me.z)) me.y = 0; setMode('walk'); camera.position.set(me.x - Math.sin(me.yaw) * 2.1, 1.15, me.z - Math.cos(me.yaw) * 2.1); },
    setWalker: (id) => { setWalker(id); }, walkAs: (id) => { setWalker(id); V.city.walk(); }, getWalker: () => ctrl.id, agents: () => agents.map((a) => ({ id: a.id, name: a.name, status: a.status, task: a.task })), characters: () => CREW.map((c) => c.id),
    followCar: (i = 0) => setMode('follow', cars[i % cars.length]),
    followFlyer: (i = 0) => setMode('follow', flyers[i % flyers.length]),
    followBlimp: (i = 0) => setMode('follow', blimps[i % blimps.length]),
    seeSammie: () => { setMode('orbit'); flyCam([sammie.position.x + 1.6, 1.0, sammie.position.z + 2.6], [sammie.position.x, 0.45, sammie.position.z]); },
    goTo: (b) => { const d = doors.find((q) => q.b === b); if (!d) return; setMode('orbit'); const [cx, cz] = T(b.x + b.w / 2, b.y + b.d / 2); const dir = new THREE.Vector3(d.x - cx, 0, d.z - cz).normalize(); flyCam([d.x + dir.x * 7 + dir.z * 3, 4.2, d.z + dir.z * 7 - dir.x * 3], [cx, 2.2, cz]); },
    walkTo: (b) => { const d = doors.find((q) => q.b === b); if (!d) return; me.y = 0; me.x = d.x; me.z = d.z; const [cx, cz] = T(b.x + b.w / 2, b.y + b.d / 2); me.yaw = Math.atan2(cx - d.x, cz - d.z); setMode('walk'); },
    setRain: (on) => { state.rain = on; },
    // Fast = old light settings for weak machines. HD = 4x MSAA + 4096 shadows. Ultra (4K) = HD rendered at up to 2x pixels.
    quality: (q) => {
      renderer.shadowMap.enabled = q !== 'low'; bloom.enabled = q !== 'low';
      const dpr = window.devicePixelRatio || 1;
      const pr = q === 'low' ? 1 : q === 'ultra' ? Math.min(Math.max(dpr, 1.5), 2) : Math.min(dpr, 2);
      const samples = q === 'low' || !IS_GL2 ? 0 : 4;
      if (composer.renderTarget1.samples !== samples) { [composer.renderTarget1, composer.renderTarget2].forEach((rt) => { rt.samples = samples; rt.dispose(); }); } // dispose = rebuilt with the new sample count on the next frame
      const sm = q === 'low' ? 2048 : 4096;
      if (moon.shadow.mapSize.x !== sm) { moon.shadow.mapSize.set(sm, sm); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; } }
      renderer.setPixelRatio(pr); composer.setPixelRatio(pr); resize();
    },
    renderOnce: () => composer.render(),
  };
  resize(); setMode('orbit'); tick();
  // Real neon reflections: once the city is built, photograph it from the plaza in all 6 directions and use that
  // as the environment, so wet roads, glass and car paint reflect magenta and cyan instead of a grey studio.
  if (!LOWQ) setTimeout(() => {
    try {
      const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
      const cubeCam = new THREE.CubeCamera(0.3, 450, cubeRT); cubeCam.position.set(0, 3.2, 4);
      const rainWas = rain.visible; rain.visible = false;
      cubeCam.update(renderer, scene);
      rain.visible = rainWas;
      const env = pmrem.fromCubemap(cubeRT.texture);
      scene.environment = env.texture; cubeRT.dispose();
    } catch (e) { console.warn('City reflections skipped:', e); }
  }, 1200);
})();
