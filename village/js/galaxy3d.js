/* Living 3D galaxy behind Jarvis's notes graph (roadmap Part 4).
 * Own WebGL canvas (#galaxy3d, z-index 0) using the local lib/three.bundle.js.
 * Layers: distant star shell, rotating particle spiral galaxy with core + nebula glow,
 * three layers of stars streaming past the camera, and fleets of ships migrating along curved lanes with engine trails.
 * HD/Fast toggle: Fast (default on small machines) = fewer particles, lower resolution, 30 fps cap.
 * Load AFTER 3d-force-graph: that library adopts window.THREE if it already exists when it loads.
 * API: Galaxy3D.setPalette(colors), Galaxy3D.toggleQuality(), Galaxy3D.quality
 */
(function () {
  const canvas = document.getElementById('galaxy3d');
  if (!canvas || !window.THREE) return;
  const T = window.THREE;

  const QUALITY = {
    fast: { galaxy: 16000, shell: 1200, stream: 500, nebulae: 12, fleets: 4, ships: 7, trail: 12, fps: 30, pr: () => Math.min(devicePixelRatio || 1, 1) * 0.75 },
    hd:   { galaxy: 60000, shell: 4000, stream: 1600, nebulae: 36, fleets: 7, ships: 13, trail: 22, fps: 60, pr: () => Math.min(devicePixelRatio || 1, 1.5) },
  };
  const KEY = 'jarvis.galaxyQuality';
  const store = { get() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }, set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} } };
  const weak = (navigator.hardwareConcurrency || 2) <= 4 || (navigator.deviceMemory || 4) <= 4;
  let quality = store.get() || (weak ? 'fast' : 'hd');
  if (!QUALITY[quality]) quality = 'fast';
  let palette = ['#00d9f5', '#e83fa8', '#e2c27f', '#a874de', '#7fd06a', '#a95032'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' });
  } catch (e) { console.warn('[galaxy3d] WebGL unavailable, keeping the photo backdrop', e); return; }
  renderer.setClearColor(0x07080d, 1);
  let dead = false;
  function fallback(why) { // anything wrong on this GPU -> back to the photo backdrop, never a black screen
    if (dead) return; dead = true; console.warn('[galaxy3d] falling back to the photo backdrop:', why);
    document.body.classList.remove('g3d'); canvas.style.display = 'none';
    const b = document.getElementById('gq-btn'); if (b) b.style.display = 'none';
  }
  renderer.debug.onShaderError = (gl, program, vs, fs) => fallback('shader compile error: ' + (gl.getProgramInfoLog(program) || '').trim());
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fallback('WebGL context lost'); });
  document.body.classList.add('g3d');

  const scene = new T.Scene();
  scene.fog = null;
  const camera = new T.PerspectiveCamera(60, innerWidth / innerHeight, 1, 8000);
  scene.add(camera); // stream stars ride along with the camera

  // ---------- helpers ----------
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const gauss = r => { let u = 0; for (let i = 0; i < 3; i++) u += r(); return (u - 1.5) / 1.5; };
  const col = h => new T.Color(h);

  function glowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.45)'); gr.addColorStop(0.6, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }
  const GLOW = glowTexture();

  const DOT_FRAG = `
    varying vec3 vColor; varying float vAlpha;
    void main(){ float d = length(gl_PointCoord - 0.5); float f = 1.0 - smoothstep(0.0, 0.5, d); f *= f; gl_FragColor = vec4(vColor * f * vAlpha, 1.0); }`;
  const uniforms = { uTime: { value: 0 }, uPR: { value: 1 } };

  function pointsMat(vertex, extra) {
    return new T.ShaderMaterial({
      uniforms: Object.assign({}, uniforms, extra || {}), // same uTime/uPR objects in every material
      vertexShader: vertex, fragmentShader: DOT_FRAG,
      blending: T.AdditiveBlending, depthWrite: false, transparent: true,
    });
  }

  // Static / twinkling points: position, aColor, aSize, aSeed
  const TWINKLE_VERT = `
    attribute vec3 aColor; attribute float aSize; attribute float aSeed;
    uniform float uTime; uniform float uPR;
    varying vec3 vColor; varying float vAlpha;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = min(aSize * uPR * (300.0 / -mv.z), 48.0 * uPR);
      gl_Position = projectionMatrix * mv;
      vColor = aColor;
      vAlpha = 0.65 + 0.35 * sin(uTime * (0.6 + aSeed * 1.8) + aSeed * 40.0);
    }`;

  // Stars streaming toward the camera (in camera space; camera looks down -Z)
  const STREAM_VERT = `
    attribute float aSize; attribute vec3 aColor;
    uniform float uTime; uniform float uPR; uniform float uSpeed; uniform float uDepth;
    varying vec3 vColor; varying float vAlpha;
    void main(){
      vec3 p = position;
      p.z = mod(p.z + uTime * uSpeed, uDepth) - uDepth;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = min(aSize * uPR * (220.0 / -mv.z), 6.0 * uPR);
      gl_Position = projectionMatrix * mv;
      vColor = aColor;
      vAlpha = smoothstep(-uDepth, -uDepth * 0.75, p.z) * (1.0 - smoothstep(-40.0, -4.0, p.z));
    }`;

  function pointCloud(n, fill, vert, extra) {
    const pos = new Float32Array(n * 3), colr = new Float32Array(n * 3), size = new Float32Array(n), seed = new Float32Array(n);
    const c = new T.Color();
    for (let i = 0; i < n; i++) fill(i, pos, c, size, seed), colr.set([c.r, c.g, c.b], i * 3);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new T.BufferAttribute(colr, 3));
    g.setAttribute('aSize', new T.BufferAttribute(size, 1));
    g.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
    const p = new T.Points(g, pointsMat(vert, extra)); p.frustumCulled = false;
    return p;
  }

  // ---------- world (rebuilt on quality / palette change) ----------
  let world = null;

  function build() {
    if (world) dispose(world.root);
    const Q = QUALITY[quality], r = rng(2077);
    const root = new T.Group(); scene.add(root);
    const galaxy = new T.Group(); galaxy.rotation.set(0.42, 0, 0.12); root.add(galaxy);
    const spin = new T.Group(); galaxy.add(spin);
    const R = 620, ARMS = 4;
    const pc = palette.map(col), core = col('#ffe9c4'), white = col('#ffffff');

    // Spiral galaxy: logarithmic arms, dense warm core, palette-tinted arms.
    spin.add(pointCloud(Q.galaxy, (i, pos, c, size, seed) => {
      const rr = Math.pow(r(), 1.7) * R, arm = (i % ARMS) / ARMS * Math.PI * 2;
      const a = arm + rr * 0.011 + gauss(r) * (0.35 - rr / R * 0.2);
      const spread = 6 + rr * 0.12;
      pos[i * 3] = Math.cos(a) * rr + gauss(r) * spread;
      pos[i * 3 + 1] = gauss(r) * (4 + 22 * Math.exp(-rr / 120));
      pos[i * 3 + 2] = Math.sin(a) * rr + gauss(r) * spread;
      const k = Math.min(1, rr / (R * 0.55));
      c.copy(core).lerp(pc[i % 2 ? 0 : 1], k * (0.55 + 0.45 * r()));
      if (r() < 0.08) c.copy(white);
      size[i] = (r() < 0.03 ? 4.5 : 1.6 + r() * 1.6) * (1.3 - k * 0.5);
      seed[i] = r();
    }, TWINKLE_VERT));

    // Core and nebula glow sprites along the arms.
    const sprite = (color, scale, opacity, x, y, z) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: GLOW, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false }));
      s.scale.set(scale, scale, 1); s.position.set(x, y, z); spin.add(s); return s;
    };
    sprite(core, 420, 0.55, 0, 0, 0); sprite(col(palette[2]), 900, 0.12, 0, 0, 0);
    for (let i = 0; i < Q.nebulae; i++) {
      const rr = 120 + r() * (R - 120), a = (i % ARMS) / ARMS * Math.PI * 2 + rr * 0.011 + gauss(r) * 0.25;
      sprite(pc[[0, 1, 3][i % 3]], 160 + r() * 260, 0.06 + r() * 0.08, Math.cos(a) * rr, gauss(r) * 10, Math.sin(a) * rr);
    }

    // Distant star shell.
    root.add(pointCloud(Q.shell, (i, pos, c, size, seed) => {
      const u = r() * 2 - 1, th = r() * Math.PI * 2, rad = 2600 + r() * 1400, s = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(th) * s * rad; pos[i * 3 + 1] = u * rad; pos[i * 3 + 2] = Math.sin(th) * s * rad;
      c.copy(r() < 0.12 ? pc[i % pc.length] : white); size[i] = 5 + r() * 9; seed[i] = r();
    }, TWINKLE_VERT));

    // Streaming star layers attached to the camera: near/fast, mid, far/slow.
    const streams = [];
    [[90, 520, 1.0], [45, 900, 0.8], [18, 1500, 0.6]].forEach(([speed, depth, bright], li) => {
      const p = pointCloud(Math.round(Q.stream * (1 - li * 0.2)), (i, pos, c, size, seed) => {
        const w = depth * 0.75;
        let x = (r() * 2 - 1) * w, y = (r() * 2 - 1) * w * 0.6;
        if (Math.abs(x) < 12 && Math.abs(y) < 12) x += 30; // keep the lane in front of the lens clear
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = -r() * depth;
        c.copy(r() < 0.15 ? pc[li % pc.length] : white).multiplyScalar(bright); size[i] = 1.2 + r() * 1.6; seed[i] = r();
      }, STREAM_VERT, { uSpeed: { value: speed }, uDepth: { value: depth } });
      camera.add(p); streams.push(p);
    });

    // Ship migration: closed curved lanes looping around and through the galaxy.
    const fleets = [];
    const shipGeo = new T.ConeGeometry(1.6, 7, 5); shipGeo.rotateX(Math.PI / 2); // nose along +Z
    const shipCount = Q.fleets * Q.ships;
    const ships = new T.InstancedMesh(shipGeo, new T.MeshBasicMaterial({ color: 0xdfe6f2 }), shipCount);
    ships.frustumCulled = false; root.add(ships);
    const trailN = shipCount * Q.trail;
    const tPos = new Float32Array(trailN * 3), tCol = new Float32Array(trailN * 3), tSize = new Float32Array(trailN), tSeed = new Float32Array(trailN);
    for (let f = 0; f < Q.fleets; f++) {
      const pts = [], n = 7, base = 380 + r() * 420, tilt = (r() - 0.5) * 0.9, phase = r() * 6.28;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2 + (r() - 0.5) * 0.5, rad = base * (0.75 + r() * 0.5);
        pts.push(new T.Vector3(Math.cos(a) * rad, Math.sin(a + phase) * rad * tilt + (r() - 0.5) * 140, Math.sin(a) * rad));
      }
      const curve = new T.CatmullRomCurve3(pts, true, 'centripetal');
      const LUT = curve.getSpacedPoints(720), len = curve.getLength();
      const engine = pc[[0, 1, 2, 4][f % 4]];
      const members = [];
      for (let s = 0; s < Q.ships; s++) {
        members.push({ off: new T.Vector3(gauss(r) * 14, gauss(r) * 8, gauss(r) * 14), lag: s * (0.006 + r() * 0.004) });
        for (let k = 0; k < Q.trail; k++) {
          const j = ((f * Q.ships + s) * Q.trail + k), fade = 1 - k / Q.trail;
          const cc = engine.clone().lerp(white, k === 0 ? 0.6 : 0).multiplyScalar(fade * fade);
          tCol.set([cc.r, cc.g, cc.b], j * 3); tSize[j] = (k === 0 ? 7 : 4.5) * (0.4 + 0.6 * fade); tSeed[j] = r();
        }
      }
      fleets.push({ LUT, speed: (18 + r() * 16) / len, u0: r(), members, dir: r() < 0.5 ? 1 : -1 });
    }
    const tg = new T.BufferGeometry();
    tg.setAttribute('position', new T.BufferAttribute(tPos, 3).setUsage(T.DynamicDrawUsage));
    tg.setAttribute('aColor', new T.BufferAttribute(tCol, 3)); tg.setAttribute('aSize', new T.BufferAttribute(tSize, 1)); tg.setAttribute('aSeed', new T.BufferAttribute(tSeed, 1));
    const trails = new T.Points(tg, pointsMat(TWINKLE_VERT)); trails.frustumCulled = false; root.add(trails);

    // Supermassive black hole at the galactic core (js/blackhole.js), swallowing streams of data. Sits behind the neural network.
    let hole = null;
    if (window.BlackHole) { try { hole = BlackHole.create(T, { radius: 60, palette }); root.add(hole.group); } catch (e) { hole = null; } }
    world = { root, spin, streams, fleets, ships, trails, Q, hole };
    resize();
  }

  function dispose(obj) {
    obj.traverse(o => { o.geometry && o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); });
    scene.remove(obj);
    if (world) world.streams.forEach(p => { camera.remove(p); p.geometry.dispose(); p.material.dispose(); });
  }

  // ---------- animation ----------
  const tmp = new T.Vector3(), tmp2 = new T.Vector3(), dummy = new T.Object3D();
  function lanePoint(LUT, u, out) {
    u = ((u % 1) + 1) % 1; const f = u * (LUT.length - 1), i = Math.floor(f);
    return out.copy(LUT[i]).lerp(LUT[Math.min(i + 1, LUT.length - 1)], f - i);
  }

  function step(t) {
    const W = world, Q = W.Q;
    W.spin.rotation.y = t * 0.012;
    // One universe: when the page passes its neural-network camera in (Galaxy3D.follow), this camera looks from the SAME
    // direction at the galactic core, so the whole galaxy turns exactly with the planets (orbit, drag, zoom-to-node).
    // Without it: the old slow flight around the galaxy.
    const rad = 820 + 120 * Math.sin(t * 0.011);
    if (follow) {
      const L = Math.hypot(follow.x, follow.y, follow.z) || 1;
      camera.position.set(follow.x / L * rad, follow.y / L * rad + 60, follow.z / L * rad);
      camera.lookAt(0, -10, 0);
    } else {
      const a = t * 0.018;
      camera.position.set(Math.cos(a) * rad, 150 + 110 * Math.sin(t * 0.013), Math.sin(a) * rad);
      camera.lookAt(Math.cos(a + 1.2) * 90, -30, Math.sin(a + 1.2) * 90);
    }
    if (W.hole) W.hole.update(t, camera);

    const tp = W.trails.geometry.attributes.position.array;
    let si = 0;
    for (const fl of W.fleets) {
      for (const m of fl.members) {
        const u = fl.u0 + fl.dir * (t * fl.speed - m.lag);
        lanePoint(fl.LUT, u, tmp).add(m.off);
        lanePoint(fl.LUT, u + fl.dir * 0.002, tmp2).add(m.off);
        dummy.position.copy(tmp); dummy.lookAt(tmp2); dummy.updateMatrix();
        W.ships.setMatrixAt(si, dummy.matrix);
        for (let k = 0; k < Q.trail; k++) {
          lanePoint(fl.LUT, u - fl.dir * k * 0.0016, tmp2).add(m.off);
          tp.set([tmp2.x, tmp2.y, tmp2.z], (si * Q.trail + k) * 3);
        }
        si++;
      }
    }
    W.ships.instanceMatrix.needsUpdate = true;
    W.trails.geometry.attributes.position.needsUpdate = true;
  }

  let last = 0, simT = 0, prevNow = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    if (dead) return;
    if (document.hidden || !world) { prevNow = now; return; }
    const minDt = 1000 / world.Q.fps;
    if (now - last < minDt - 1) return;
    last = now;
    simT += Math.min(0.1, (now - prevNow) / 1000) * (reduced ? 0.25 : 1); prevNow = now;
    uniforms.uTime.value = simT;
    try { step(simT); renderer.render(scene, camera); } catch (e) { fallback(e); }
  }

  function resize() {
    const pr = QUALITY[quality].pr();
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    uniforms.uPR.value = pr;
  }
  addEventListener('resize', resize);

  function label() {
    const b = document.getElementById('gq-btn');
    if (b) { b.textContent = quality === 'hd' ? '✨ HD' : '⚡ Fast'; b.title = `Galaxy quality: ${quality === 'hd' ? 'HD (full detail)' : 'Fast (lighter for the Chromebook)'}. Click to switch.`; }
  }

  let follow = null;
  window.Galaxy3D = {
    follow(v) { follow = v ? { x: v.x, y: v.y, z: v.z } : null; },
    get quality() { return quality; },
    setQuality(q) { if (!QUALITY[q] || q === quality) return; quality = q; store.set(q); build(); label(); },
    toggleQuality() { this.setQuality(quality === 'hd' ? 'fast' : 'hd'); return quality; },
    setPalette(cols) { if (Array.isArray(cols) && cols.length >= 5) { palette = cols.slice(); build(); } },
  };

  build(); label();
  requestAnimationFrame(loop);
})();
