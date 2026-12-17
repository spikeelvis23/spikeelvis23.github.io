/* neural-objects.js — procedural, code-drawn 3D objects for the knowledge galaxy.
   No global THREE: every factory takes the three.js namespace as `T`. */
(function () {
  'use strict';
  var TAU = Math.PI * 2, caches = new WeakMap(), live = [], lastPrune = 0;
  var STAR_LIGHT = 20000; // candela per unit star size
  var NEON = ['#00d9f5', '#e83fa8', '#e2c27f', '#a874de', '#7fd06a'];

  function rng(seed) { // mulberry32
    var a = (seed | 0) + 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function col(T, c, toWhite) { return new T.Color(c).lerp(new T.Color(0xffffff), toWhite || 0); }
  function css(T, c, dh, ds, dl) {
    var k = new T.Color(c);
    if (dh || ds || dl) k.offsetHSL(dh || 0, ds || 0, dl || 0);
    return '#' + k.getHexString();
  }
  // Cached canvas texture. draw(ctx, w, h) paints it once per (T, key).
  function tex(T, key, w, h, draw) {
    var m = caches.get(T);
    if (!m) caches.set(T, (m = new Map()));
    if (m.has(key)) return m.get(key);
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    var t = new T.CanvasTexture(cv);
    if ('colorSpace' in t) t.colorSpace = 'srgb'; else if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
    m.set(key, t);
    return t;
  }
  function radial(g, w, stops) {
    var gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(function (s) { gr.addColorStop(s[0], 'rgba(255,255,255,' + s[1] + ')'); });
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }
  // --- white textures (tinted through material.color, so recolouring is free) ---
  // ---------- real planet photos (assets/galaxy/textures, see CREDITS.md) ----------
  // manifest.json names a photo per kind. Objects are drawn with the code-made look first, then the photo
  // is swapped in when it finishes loading. If a photo is missing, the code-made look simply stays.
  var REAL_DIR = '/assets/galaxy/textures/', realReady = null;
  function manifest() {
    if (!realReady) realReady = fetch(REAL_DIR + 'manifest.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return realReady;
  }
  function realTex(T, file, srgb) {
    var m = caches.get(T); if (!m) caches.set(T, (m = new Map()));
    var key = 'real:' + file + (srgb === false ? ':lin' : '');
    if (m.has(key)) return m.get(key);
    var t = new T.TextureLoader().load(REAL_DIR + file);
    if (srgb !== false) { if ('colorSpace' in t) t.colorSpace = 'srgb'; else if (T.sRGBEncoding) t.encoding = T.sRGBEncoding; }
    t.anisotropy = 8; t.wrapS = T.RepeatWrapping;
    m.set(key, t);
    return t;
  }
  // Calls fn(texture, manifest) once the manifest is known, if it has a photo for this slot. seed picks one from a list.
  function withReal(T, slot, seed, fn) {
    manifest().then(function (mf) {
      var v = mf && mf[slot]; if (!v) return;
      var f = Array.isArray(v) ? v[(seed >>> 0) % v.length] : v;
      try { fn(realTex(T, f), mf); } catch (e) { /* keep the code-drawn look */ }
    });
  }
  // Atmosphere: a thin shell that glows at the planet's edge (Fresnel rim), like the blue line seen from orbit.
  function atmosphere(T, R, color, power, strength) {
    var m = new T.ShaderMaterial({
      uniforms: { c: { value: new T.Color(color) }, p: { value: power }, s: { value: strength } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 c; uniform float p; uniform float s; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), p) * s; gl_FragColor = vec4(c * f, f); }',
      transparent: true, blending: T.AdditiveBlending, depthWrite: false
    });
    var o = new T.Mesh(new T.SphereGeometry(R * 1.035, 64, 40), m);
    o.renderOrder = 2;
    return o;
  }
  function glowTex(T) {
    return tex(T, 'glow', 128, 128, function (g, w) { radial(g, w, [[0, 1], [0.2, 0.6], [0.5, 0.16], [1, 0]]); });
  }
  function coronaTex(T) {
    return tex(T, 'corona', 256, 256, function (g, w) {
      var r = rng(7), i, a, d;
      radial(g, w, [[0, 1], [0.22, 0.85], [0.45, 0.3], [1, 0]]);
      g.globalCompositeOperation = 'lighter';
      for (i = 0; i < 70; i++) { // plasma filaments
        a = r() * TAU; d = 30 + r() * 80;
        g.strokeStyle = 'rgba(255,255,255,' + (0.05 + r() * 0.12) + ')';
        g.lineWidth = 1 + r() * 5;
        g.beginPath(); g.arc(w / 2, w / 2, d, a, a + 0.3 + r() * 0.9); g.stroke();
      }
      g.globalCompositeOperation = 'destination-in';
      radial(g, w, [[0, 1], [0.55, 0.8], [1, 0]]);
    });
  }
  function flareTex(T, v) {
    return tex(T, 'flare' + v, 256, 256, function (g, w) {
      var r = rng(31 + v * 13), n = 5 + v * 3, i, len, wd, gr;
      g.translate(w / 2, w / 2); g.globalCompositeOperation = 'lighter';
      for (i = 0; i < n; i++) {
        len = 60 + r() * 66; wd = 2 + r() * 7;
        g.save(); g.rotate((i / n) * TAU + r() * 0.5);
        gr = g.createLinearGradient(0, 0, len, 0);
        gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, -wd); g.quadraticCurveTo(len * 0.4, -wd * 0.3, len, 0);
        g.quadraticCurveTo(len * 0.4, wd * 0.3, 0, wd); g.fill(); g.restore();
      }
    });
  }
  function ringTex(T) { // RingGeometry UVs are planar, so concentric bands map 1:1
    return tex(T, 'ring', 256, 256, function (g, w) {
      var r = rng(5), rad;
      for (rad = 76; rad < 127; rad += 1.5) {
        g.strokeStyle = 'rgba(255,255,255,' + (r() < 0.18 ? 0.03 : 0.15 + r() * 0.7) + ')';
        g.lineWidth = 1.6; g.beginPath(); g.arc(w / 2, w / 2, rad, 0, TAU); g.stroke();
      }
    });
  }
  function limbTex(T) { // matcap = view-space lookup, so this gives true limb darkening (hot centre, orange-red rim)
    return tex(T, 'limb', 128, 128, function (g, w) {
      var gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#fff0d2'); gr.addColorStop(0.78, '#ffb060'); gr.addColorStop(1, '#c2401a');
      g.fillStyle = '#c2401a'; g.fillRect(0, 0, w, w); g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
  }
  function granTex(T) { // convection cells (granulation); wraps in U
    return tex(T, 'gran', 256, 128, function (g, w, h) {
      var r = rng(11), i;
      g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, w, h);
      for (i = 0; i < 420; i++) {
        g.fillStyle = r() < 0.55 ? 'rgba(255,255,255,' + (0.1 + r() * 0.3) + ')' : 'rgba(120,60,30,' + (0.06 + r() * 0.2) + ')';
        blob(g, w, r() * w, r() * h, 2 + r() * 6, 1.5 + r() * 4);
      }
    });
  }
  // --- coloured surface textures (keyed by colour + seed variant) ---
  function blob(g, w, x, y, rx, ry) { // ellipse that wraps across the U seam
    for (var k = -1; k <= 1; k++) { g.beginPath(); g.ellipse(x + k * w, y, rx, ry, 0, 0, TAU); g.fill(); }
  }
  function surfaceTex(T, kind, color, seed, emit) { // emit: black map holding only the glowing lights / veins
    var c = css(T, color), v = ((seed % 6) + 6) % 6;
    return tex(T, kind + c + v + (emit ? 'e' : ''), 256, 128, function (g, w, h) {
      var r = rng(v * 97 + kind.length), i, y, x;
      if (kind === 'giant') {
        for (y = 0; y < h;) { // gas bands
          var bh = 2 + r() * 9;
          g.fillStyle = css(T, color, (r() - 0.5) * 0.08, -r() * 0.25, (r() - 0.6) * 0.42);
          g.fillRect(0, y, w, bh + 1); y += bh;
        }
        for (i = 0; i < 26; i++) { // streaks and storms
          g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(17,17,20,0.16)';
          blob(g, w, r() * w, r() * h, 10 + r() * 46, 1 + r() * 3.5);
        }
        g.fillStyle = css(T, color, 0.5, 0, 0.1); g.globalAlpha = 0.75;
        blob(g, w, r() * w, h * (0.3 + r() * 0.4), 13, 6); g.globalAlpha = 1;
        var sh = g.createLinearGradient(0, 0, 0, h); // darker poles + soft ring-shadow band
        [[0, 0.5], [0.28, 0], [0.43, 0], [0.5, 0.4], [0.57, 0], [0.72, 0], [1, 0.5]].forEach(function (q) {
          sh.addColorStop(q[0], 'rgba(0,0,0,' + q[1] + ')');
        });
        g.fillStyle = sh; g.fillRect(0, 0, w, h);
      } else if (kind === 'planet') {
        var gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#343446'); gr.addColorStop(0.5, css(T, color, 0, -0.2, -0.2)); gr.addColorStop(1, '#2a2a34');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (i = 0; i < 34; i++) { // continents
          g.fillStyle = r() < 0.5 ? 'rgba(17,17,20,0.5)' : css(T, color, (r() - 0.5) * 0.1, -0.1, -0.08 - r() * 0.12);
          blob(g, w, r() * w, 14 + r() * (h - 28), 5 + r() * 24, 3 + r() * 11);
        }
        if (!emit) return; // lit albedo stops here; the emissive map keeps only the lights
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
        for (i = 0; i < 9; i++) { // neon city clusters + circuit traces
          var cx = r() * w, cy = 20 + r() * (h - 40), nc = r() < 0.55 ? css(T, color, 0, 0.2, 0.2) : NEON[(r() * NEON.length) | 0];
          g.fillStyle = nc; g.strokeStyle = nc;
          for (var j = 0; j < 34; j++) {
            x = cx + (r() - 0.5) * 34 * r(); y = cy + (r() - 0.5) * 20 * r();
            g.globalAlpha = 0.5 + r() * 0.5; g.fillRect((x + w) % w, y, r() < 0.2 ? 2 : 1, 1);
          }
          g.globalAlpha = 0.35; g.lineWidth = 0.6; g.beginPath();
          g.moveTo(cx, cy); g.lineTo(cx + 14 + r() * 30, cy); g.lineTo(cx + 40 + r() * 20, cy + (r() - 0.5) * 22); g.stroke();
        }
      } else { // asteroid rock
        g.fillStyle = '#4a484e'; g.fillRect(0, 0, w, h);
        for (i = 0; i < 260; i++) {
          g.fillStyle = r() < 0.12 ? 'rgba(169,80,50,0.5)' : 'rgba(' + (r() < 0.5 ? '0,0,0' : '150,150,165') + ',' + r() * 0.28 + ')';
          blob(g, w, r() * w, r() * h, 1 + r() * 7, 1 + r() * 5);
        }
        if (!emit) return;
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'lighter'; g.strokeStyle = css(T, color, 0, 0.1, 0.1); g.lineWidth = 1;
        for (i = 0; i < 5; i++) { // glowing ore veins
          x = r() * w; y = r() * h; g.globalAlpha = 0.5 + r() * 0.4; g.beginPath(); g.moveTo(x, y);
          for (j = 0; j < 4; j++) { x += (r() - 0.5) * 34; y += (r() - 0.5) * 22; g.lineTo(x, y); }
          g.stroke();
        }
      }
    });
  }
  function crateTex(T) {
    return tex(T, 'crate', 64, 64, function (g) {
      g.fillStyle = '#34343c'; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(3, 3, 58, 58);
      g.lineWidth = 2; g.beginPath(); g.moveTo(6, 6); g.lineTo(58, 58); g.moveTo(58, 6); g.lineTo(6, 58); g.stroke();
      g.fillStyle = '#fff'; g.fillRect(26, 26, 12, 12);
    });
  }
  // --- builders ---
  function make(T, kind) {
    var g = new T.Group();
    g.userData.kind = kind; g.userData.no = { tints: [], ph: Math.random() * 100, t0: 0 };
    live.push(typeof WeakRef === 'function' ? new WeakRef(g) : { deref: function () { return g; } });
    return g;
  }
  // Additive sprite; registered as a tint so setColor/highlight can reach it.
  function sprite(T, g, map, color, scale, opacity, white) {
    var m = new T.SpriteMaterial({ map: map, color: col(T, color, white), transparent: true, opacity: opacity,
      blending: T.AdditiveBlending, depthWrite: false });
    var s = new T.Sprite(m);
    s.scale.set(scale, scale, 1); s.userData.s = scale;
    if (g.userData.no) g.userData.no.tints.push({ m: m, w: white || 0, o: opacity });
    g.add(s);
    return s;
  }
  function basic(T, g, opts, white) {
    var m = new T.MeshBasicMaterial(opts);
    if (white !== undefined) g.userData.no.tints.push({ m: m, w: white, o: m.opacity });
    return m;
  }
  function star(T, color, size) {
    var s = size || 1, R = 9 * s, g = make(T, 'star'), u = g.userData.no, i;
    var cm = new T.MeshMatcapMaterial({ matcap: limbTex(T), map: granTex(T), color: col(T, color, 0.82) });
    u.tints.push({ m: cm, w: 0.82, o: 1 });
    u.core = new T.Mesh(new T.SphereGeometry(R, 64, 40), cm);
    withReal(T, 'star', 0, function (t) { cm.map = t; cm.needsUpdate = true; }); // real Sun photo under the limb-darkening
    // Physically-based falloff (decay 2): ~1x albedo at 80 units, so planets get a lit day side and a dark night side.
    u.light = new T.PointLight(col(T, color, 0.3), STAR_LIGHT * s, 0, 2);
    u.tints.push({ m: u.light, w: 0.3, o: null }); // setColor retints the light too
    g.add(u.light);
    g.add(u.core);
    u.inner = sprite(T, g, glowTex(T), color, R * 3.4, 0.95, 0.55);
    u.corona = sprite(T, g, coronaTex(T), color, R * 5.6, 0.8, 0.12);
    u.halo = sprite(T, g, glowTex(T), color, R * 9, 0.28, 0);
    u.flares = [];
    for (i = 0; i < 5; i++) {
      var f = sprite(T, g, flareTex(T, i % 3), color, R * (5 + i * 0.9), 0.5 - i * 0.05, i < 2 ? 0.45 : 0.1);
      f.userData.sp = (i % 2 ? -1 : 1) * (0.05 + i * 0.035); f.userData.fq = 0.7 + i * 0.37;
      u.flares.push(f);
    }
    return g;
  }
  function planet(T, color, kind, seed) {
    kind = kind === 'giant' || kind === 'asteroid' ? kind : 'planet';
    seed = seed | 0;
    var g = make(T, kind), u = g.userData.no, r = rng(seed), R = kind === 'giant' ? 7 : kind === 'planet' ? 4.5 : 2, geo;
    if (kind === 'asteroid') {
      geo = new T.IcosahedronGeometry(R, 3);
      var p = geo.attributes && geo.attributes.position, a = r() * 9, b = r() * 9, c = r() * 9;
      for (var i = 0; p && i < p.count; i++) { // position-based jitter keeps duplicated verts welded
        var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        var k = 1 + 0.26 * Math.sin(x * 1.9 + a) * Math.cos(y * 2.3 + b) + 0.2 * Math.sin(z * 2.7 + c + x);
        p.setXYZ(i, x * k * (0.8 + 0.4 * (a / 9)), y * k, z * k * (0.8 + 0.4 * (b / 9)));
      }
    } else geo = new T.SphereGeometry(R, kind === 'giant' ? 72 : 64, kind === 'giant' ? 44 : 40);
    var glows = kind !== 'giant', mo = { map: surfaceTex(T, kind, color, seed), roughness: 0.85, metalness: 0,
      flatShading: kind === 'asteroid' };
    if (glows) { // city lights / ore veins stay visible on the night side
      mo.emissive = new T.Color(0xffffff); mo.emissiveMap = surfaceTex(T, kind, color, seed, true);
      mo.emissiveIntensity = u.ei = 0.8;
    }
    u.body = new T.Mesh(geo, new T.MeshStandardMaterial(mo));
    u.body.rotation.z = (r() - 0.5) * 0.7;
    u.remap = function (c2) {
      var m = u.body.material;
      if (u.real) m.color.copy(col(T, c2, 0.68)); else m.map = surfaceTex(T, kind, c2, seed);
      if (glows) m.emissiveMap = surfaceTex(T, kind, c2, seed, true);
      if (u.shell) u.shell.material.uniforms.c.value.copy(col(T, c2, 0.25));
      m.needsUpdate = true;
    };
    // Swap in a real photo (Mars, Jupiter, the Moon...), lightly tinted with the folder colour so groups stay readable.
    withReal(T, kind, seed, function (t) {
      var m = u.body.material; m.map = t; m.color.copy(col(T, color, 0.68)); u.real = true;
      if (kind !== 'giant') { m.bumpMap = t; m.bumpScale = kind === 'asteroid' ? 2.5 : 1.5; } // craters and ridges catch the star light
      if (glows) m.emissiveIntensity = u.ei = 0.45; // neon city lights / ore veins stay, softer over a real surface
      m.flatShading = false; m.needsUpdate = true;
    });
    if (kind !== 'asteroid') { u.shell = atmosphere(T, R, col(T, color, 0.25), kind === 'giant' ? 2.6 : 3.2, kind === 'giant' ? 1.1 : 1.4); g.add(u.shell); }
    u.spin = (kind === 'asteroid' ? 0.5 : kind === 'giant' ? 0.12 : 0.2) * (0.6 + r() * 0.8) * (r() < 0.5 ? -1 : 1);
    g.add(u.body);
    u.atmo = sprite(T, g, glowTex(T), color, R * (kind === 'asteroid' ? 3.2 : 3), kind === 'asteroid' ? 0.22 : 0.5, 0.1);
    if (kind === 'giant') {
      u.ring = new T.Mesh(new T.RingGeometry(R * 1.38, R * 2.3, 48), basic(T, g, { map: ringTex(T), color: col(T, color, 0.35),
        transparent: true, opacity: 0.85, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }, 0.35));
      u.ring.rotation.set(Math.PI / 2 - 0.35 - r() * 0.4, (r() - 0.5) * 0.6, 0);
      g.add(u.ring);
    }
    return g;
  }
  // Home planet Nyota: real Earth (NASA-based maps), city lights on the night side, drifting clouds, blue atmosphere.
  function home(T) {
    var g = planet(T, '#00d9f5', 'planet', 7), u = g.userData.no;
    manifest().then(function (mf) {
      if (!mf || !mf.home) return;
      var m = u.body.material; u.real = true;
      m.map = realTex(T, mf.home); m.color.set(0xffffff); m.roughness = 0.7;
      if (mf.homeNight) { m.emissive = new T.Color('#ffc98a'); m.emissiveMap = realTex(T, mf.homeNight); m.emissiveIntensity = u.ei = 1.1; }
      m.needsUpdate = true;
      u.remap = function () {}; // Nyota keeps its real colours
      if (mf.homeClouds && !u.clouds) {
        var ct = realTex(T, mf.homeClouds, false);
        u.clouds = new T.Mesh(new T.SphereGeometry(4.5 * 1.012, 64, 40), new T.MeshStandardMaterial({ alphaMap: ct, color: 0xffffff, transparent: true, depthWrite: false, roughness: 1, opacity: 0.9 }));
        u.body.add(u.clouds); u.clouds.rotation.z = 0;
      }
      if (u.shell) u.shell.material.uniforms.c.value.set('#5fb8ff');
    });
    return g;
  }
  function ship(T, color) {
    var g = make(T, 'ship'), u = g.userData.no, H = Math.PI / 2, N = 16, i;
    function part(geo, mat, z, sx, sz) {
      var m = new T.Mesh(geo, mat); m.rotation.x = H; m.position.z = z; m.scale.set(sx || 1, 1, sz || 1); g.add(m); return m;
    }
    var hull = new T.MeshBasicMaterial({ color: 0xd4d7e2 }), accent = basic(T, g, { color: col(T, color, 0.15) }, 0.15);
    part(new T.CylinderGeometry(0.34, 0.26, 1.5, 8), hull, -0.15);
    part(new T.ConeGeometry(0.34, 1.2, 8), hull, 1.2);
    part(new T.ConeGeometry(1.25, 1.3, 3), accent, -0.35, 1, 0.1);            // delta wing
    part(new T.ConeGeometry(0.2, 0.7, 6), accent, 0.35, 1, 1).position.y = 0.3; // cockpit fin
    part(new T.CylinderGeometry(0.2, 0.3, 0.3, 8), new T.MeshBasicMaterial({ color: 0x111114 }), -1.0);
    u.engine = sprite(T, g, glowTex(T), color, 2.4, 0.95, 0.4);
    u.engine.position.z = -1.25;
    var trail = new T.Group(), pts = [], mats = [];
    for (i = 0; i < N; i++) {
      var tm = new T.SpriteMaterial({ map: glowTex(T), color: col(T, color, 0.2), transparent: true, opacity: 0,
        blending: T.AdditiveBlending, depthWrite: false });
      var ts = new T.Sprite(tm), sc = 1.7 * (1 - i / N) + 0.3;
      ts.scale.set(sc, sc, 1); ts.visible = false; trail.add(ts); mats.push(tm);
      u.tints.push({ m: tm, w: 0.2, o: null });
    }
    g.userData.trailObject = trail;
    g.userData.pushTrail = function (p) {
      var l = pts[0];
      if (l && Math.abs(p.x - l[0]) + Math.abs(p.y - l[1]) + Math.abs(p.z - l[2]) < 0.5) return;
      pts.unshift([p.x, p.y, p.z]); if (pts.length > N) pts.pop();
      for (var k = 0; k < N; k++) {
        var s = trail.children[k], q = pts[k];
        s.visible = !!q; if (!q) continue;
        s.position.set(q[0], q[1], q[2]); mats[k].opacity = 0.75 * Math.pow(1 - k / N, 1.6);
      }
    };
    g.userData.trail = { object: trail, points: pts, push: g.userData.pushTrail };
    return g;
  }
  function beacon(T, color) {
    var g = make(T, 'beacon'), u = g.userData.no;
    u.body = new T.Group();
    u.body.add(new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 1.55, 4), basic(T, g, { map: crateTex(T), color: col(T, color, 0.3) }, 0.3)));
    u.body.add(new T.Mesh(new T.IcosahedronGeometry(1.75, 0), basic(T, g, { color: col(T, color, 0), wireframe: true,
      transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }, 0)));
    g.add(u.body);
    u.atmo = sprite(T, g, glowTex(T), color, 6.5, 0.55, 0.1);
    return g;
  }
  // --- runtime ---
  function highlight(g, on) {
    var u = g && g.userData && g.userData.no; if (!u) return;
    u.hl = !!on; g.scale.setScalar((g.userData.base || 1) * (on ? 1.35 : 1));
    u.tints.forEach(function (t) { if (t.o != null) t.m.opacity = Math.min(1, t.o * (on ? 1.8 : 1)); });
    if (u.ei) u.body.material.emissiveIntensity = u.ei * (on ? 1.8 : 1);
  }
  function setColor(g, color) {
    var u = g && g.userData && g.userData.no; if (!u) return;
    u.tints.forEach(function (t) { t.m.color.set(color); if (t.w) t.m.color.lerp(t.m.color.clone().set(0xffffff), t.w); });
    if (u.remap) u.remap(color);
  }
  function pulse(s, k) { var b = s.userData.s * k; s.scale.set(b, b, 1); }
  function animate(timeMs) {
    var t = (timeMs || 0) / 1000, prune = timeMs - lastPrune > 5000, i, g, u, x;
    if (prune) lastPrune = timeMs;
    for (i = live.length - 1; i >= 0; i--) {
      g = live[i].deref();
      if (!g || !g.parent) { // drop collected objects, and ones detached across two prune passes
        if (!g || (prune && g.userData.no.det)) live.splice(i, 1); else if (prune) g.userData.no.det = true;
        continue;
      }
      u = g.userData.no; u.det = false; x = t + u.ph;
      switch (g.userData.kind) {
        case 'star':
          u.core.scale.setScalar(1 + 0.03 * Math.sin(x * 2.3));
          u.core.rotation.y = x * 0.05; u.core.rotation.x = 0.2 * Math.sin(x * 0.13); // drifting granulation
          u.corona.material.rotation = x * 0.06; pulse(u.corona, 1 + 0.06 * Math.sin(x * 1.3));
          pulse(u.inner, 1 + 0.08 * Math.sin(x * 3.1)); pulse(u.halo, 1 + 0.1 * Math.sin(x * 0.6));
          u.flares.forEach(function (f, n) {
            f.material.rotation = n * 1.3 + x * f.userData.sp;
            pulse(f, 1 + 0.2 * Math.sin(x * f.userData.fq + n * 2) + 0.06 * Math.sin(x * 7.3 + n));
          });
          break;
        case 'asteroid': u.body.rotation.x = x * u.spin * 0.7; /* falls through */
        case 'giant': case 'planet':
          u.body.rotation.y = x * u.spin;
          if (u.clouds) u.clouds.rotation.y = x * u.spin * 1.35;
          if (u.ring) u.ring.rotation.z = x * 0.07;
          pulse(u.atmo, 1 + 0.05 * Math.sin(x * 1.7));
          break;
        case 'ship': pulse(u.engine, 1 + 0.22 * Math.sin(x * 31) + 0.12 * Math.sin(x * 47.3)); break;
        case 'beacon':
          u.body.rotation.y = x * 0.9; u.body.rotation.x = x * 0.37 + 0.6;
          pulse(u.atmo, 1 + 0.18 * Math.sin(x * 3));
          break;
      }
    }
  }
  window.NeuralObjects = { star: star, planet: planet, home: home, ship: ship, beacon: beacon,
    highlight: highlight, animate: animate, setColor: setColor };
})();
