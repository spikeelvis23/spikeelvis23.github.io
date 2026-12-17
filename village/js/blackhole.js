/* blackhole.js — procedural supermassive black hole (horizon, photon ring, lensing halo,
   accretion disk, lensed arc, infalling "information" particles).
   No global THREE: everything is built from the namespace passed in as `T` (r160 API). */
(function () {
  'use strict';
  var TAU = Math.PI * 2, SPIN = 2.4; // SPIN: angular speed (rad/s) at radius = 1 horizon radius
  var NOISE = [
    'float bhHash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0;',
    '  return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float bhNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(bhHash(i), bhHash(i + vec3(1,0,0)), f.x), mix(bhHash(i + vec3(0,1,0)), bhHash(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(bhHash(i + vec3(0,0,1)), bhHash(i + vec3(1,0,1)), f.x), mix(bhHash(i + vec3(0,1,1)), bhHash(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float bhFbm(vec3 p){ float v = 0.0, a = 0.5;',
    '  for (int i = 0; i < 4; i++) { v += a * bhNoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }'
  ].join('\n');
  var FRAG_HEAD = '#include <logdepthbuf_pars_fragment>\n';
  var FRAG_END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
  // Shared by the disk and the lensed arc: vP = ring-plane position in horizon radii.
  var RING_VERT = [
    '#include <common>', '#include <logdepthbuf_pars_vertex>',
    'uniform float uR; varying vec2 vP;',
    'void main(){ vP = position.xy / uR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '#include <logdepthbuf_vertex>', '}'
  ].join('\n');
  var DISK_FRAG = FRAG_HEAD + [
    'uniform float uTime; uniform vec2 uCam; varying vec2 vP;', NOISE,
    // one flow layer: noise sheared by Keplerian rotation for `ph` seconds
    'float layer(float rad, float ang, float ph, float seed){',
    '  float a = ang - ph * ' + SPIN.toFixed(2) + ' * pow(rad, -1.5);',
    '  return bhFbm(vec3(cos(a) * 2.6, sin(a) * 2.6, rad * 3.2 + seed)); }',
    'void main(){',
    '#include <logdepthbuf_fragment>',
    '  float rad = length(vP), ang = atan(vP.y, vP.x), x = clamp((rad - 1.6) / 4.4, 0.0, 1.0);',
    '  const float P = 14.0;', // two layers cross-fade so the shear never winds up
    '  float t1 = fract(uTime / P), t2 = fract(uTime / P + 0.5), w = abs(2.0 * t1 - 1.0);',
    '  float n = mix(layer(rad, ang, (t1 - 0.5) * P, 0.0), layer(rad, ang, (t2 - 0.5) * P, 31.7), w);',
    '  n = smoothstep(0.22, 0.78, n);',
    '  vec3 c = mix(mix(vec3(1.0, 0.96, 0.82), vec3(1.0, 0.52, 0.12), smoothstep(0.0, 0.4, x)),',
    '               vec3(0.55, 0.06, 0.02), smoothstep(0.35, 1.0, x));',
    '  float I = (pow(1.0 - x, 1.6) * 2.2 + 0.08) * (0.28 + 1.6 * n * n);',
    '  I *= smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.7, 1.0, x));',
    '  vec2 vel = vec2(-vP.y, vP.x) / rad;', // orbital direction; uCam = line of sight in the disk plane
    '  float beam = pow(1.0 + 0.55 * mix(1.0, 0.6, x) * dot(vel, uCam), 2.5);', // doppler beaming
    '  gl_FragColor = vec4(c * I * beam, 1.0);'
  ].join('\n') + FRAG_END;
  var ARC_FRAG = FRAG_HEAD + [
    'uniform float uTime; varying vec2 vP;', NOISE,
    'void main(){',
    '#include <logdepthbuf_fragment>',
    '  float rad = length(vP), ang = atan(vP.y, vP.x), top = smoothstep(-0.35, 0.7, sin(ang));',
    '  float I = exp(-(rad - 1.05) / mix(0.1, 0.55, top)) * smoothstep(1.02, 1.1, rad)',
    '          * (1.0 - smoothstep(2.2, 2.6, rad)) * mix(0.3, 1.0, top);',
    '  float a = ang - uTime * 0.35;',
    '  I *= (0.45 + 1.1 * bhFbm(vec3(cos(a) * 3.0, sin(a) * 3.0, rad * 5.0 + uTime * 0.15))) * (1.0 - 0.3 * cos(ang));',
    '  vec3 c = mix(vec3(1.0, 0.93, 0.78), vec3(1.0, 0.5, 0.14), clamp(rad - 1.05, 0.0, 1.0));',
    '  gl_FragColor = vec4(c * I * 0.6, 1.0);'
  ].join('\n') + FRAG_END;
  var PT_VERT = [
    '#include <common>', '#include <logdepthbuf_pars_vertex>',
    'attribute vec3 aColor; attribute float aSize; attribute float aFade; attribute float aGlyph;',
    'uniform float uR; uniform float uHalfH;',
    'varying vec3 vC; varying vec2 vDir; varying float vHeat; varying float vA; varying float vG;',
    'void main(){',
    '  float rad = max(length(position.xy), 0.0001), x = rad / uR;',
    '  vHeat = 1.0 - smoothstep(1.2, 7.0, x);',
    // travel direction (orbit + infall), projected to the screen so the streak can align with it
    '  vec3 d3 = vec3(-position.y, position.x, 0.0) / rad - position / rad * (0.15 + 0.5 * vHeat);',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  vec4 p0 = projectionMatrix * mv, p1 = projectionMatrix * modelViewMatrix * vec4(position + d3 * uR * 0.05, 1.0);',
    '  vec2 d = p1.xy / p1.w - p0.xy / p0.w; d.x *= projectionMatrix[1][1] / projectionMatrix[0][0];',
    '  vDir = length(d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);',
    '  vC = mix(aColor, vec3(1.0), min(1.0, 0.55 * vHeat * vHeat + 0.5 * aGlyph));',
    '  vA = aFade * smoothstep(1.02, 1.4, x) * (0.4 + 1.8 * vHeat); vG = aGlyph;',
    '  gl_PointSize = max(mix(1.5, 2.5, aGlyph), aSize * (1.0 + 2.6 * vHeat * (1.0 - aGlyph))',
    '               * projectionMatrix[1][1] * uHalfH / max(1.0, -mv.z));',
    '  gl_Position = p0;',
    '#include <logdepthbuf_vertex>', '}'
  ].join('\n');
  var PT_FRAG = FRAG_HEAD + [
    'varying vec3 vC; varying vec2 vDir; varying float vHeat; varying float vA; varying float vG;',
    'void main(){',
    '#include <logdepthbuf_fragment>',
    '  vec2 c = gl_PointCoord - 0.5; c.y = -c.y;',
    '  float al = dot(c, vDir), ac = dot(c, vec2(-vDir.y, vDir.x));',
    '  float soft = pow(max(0.0, 1.0 - 2.0 * length(vec2(al, ac * mix(1.0, 4.5, vHeat)))), 2.0);', // streak
    '  float bit = step(max(abs(al), abs(ac) * 2.0), 0.4);',                                        // glyph dash
    '  float sh = mix(soft, bit, step(0.5, vG)) * vA;',
    '  if (sh < 0.004) discard;',
    '  gl_FragColor = vec4(vC * sh, 1.0);'
  ].join('\n') + FRAG_END;

  function canvasTex(T, size, draw) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = size;
    draw(cv.getContext('2d'), size);
    var t = new T.CanvasTexture(cv);
    if ('colorSpace' in t) t.colorSpace = 'srgb';
    return t;
  }
  function glowSprite(T, map, color, scale, opacity) {
    var s = new T.Sprite(new T.SpriteMaterial({ map: map, color: color, transparent: true, opacity: opacity,
      blending: T.AdditiveBlending, depthWrite: false }));
    s.scale.set(scale, scale, 1);
    return s;
  }
  function shader(T, vert, frag, uniforms) {
    return new T.ShaderMaterial({ uniforms: uniforms, vertexShader: vert, fragmentShader: frag, transparent: true,
      blending: T.AdditiveBlending, side: T.DoubleSide, depthWrite: false });
  }

  function create(T, opts) {
    opts = opts || {};
    var r = opts.radius || 60, N = opts.count || 1800;
    var palette = (opts.palette && opts.palette.length ? opts.palette : ['#00d9f5', '#e83fa8', '#e2c27f', '#a874de', '#7fd06a'])
      .map(function (h) { return new T.Color(h); });
    var tilt = (opts.tilt === undefined ? 75 : opts.tilt) * Math.PI / 180;
    var group = new T.Group(), pivot = new T.Group(), i;
    pivot.rotation.x = -tilt; // disk normal sits `tilt` away from the +z view axis (near edge-on)
    group.add(pivot);

    // 1. event horizon: opaque black, writes depth so everything behind it is hidden
    group.add(new T.Mesh(new T.SphereGeometry(r, 48, 32), new T.MeshBasicMaterial({ color: 0x000000, depthWrite: true })));

    // 2. photon ring (thin, sharp) + 3. lensing halo (soft); sprites always face the camera
    var HALO = 3.4, RING = 1.25;
    var photon = glowSprite(T, canvasTex(T, 512, function (g, w) {
      g.strokeStyle = '#fff'; g.shadowColor = '#ffd9a0'; g.shadowBlur = 14; g.lineWidth = 3;
      for (var k = 0; k < 2; k++) { g.beginPath(); g.arc(w / 2, w / 2, (w / 2) * (1.035 / RING), 0, TAU); g.stroke(); }
    }), 0xfff1d6, 2 * RING * r, 1);
    var halo = glowSprite(T, canvasTex(T, 256, function (g, w) {
      var gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2), h = 1 / HALO;
      [[0, 0], [h * 0.92, 0], [h * 1.06, 0.6], [h * 1.4, 0.22], [h * 2.2, 0.06], [1, 0]].forEach(function (s) {
        gr.addColorStop(s[0], 'rgba(255,255,255,' + s[1] + ')');
      });
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    }), 0xffb878, 2 * HALO * r, 0.9);
    group.add(photon, halo);

    // 4. accretion disk + 5. lensed far-side arc over the top of the shadow
    var diskU = { uTime: { value: 0 }, uR: { value: r }, uCam: { value: new T.Vector2(0, -1) } };
    var disk = new T.Mesh(new T.RingGeometry(1.6 * r, 6 * r, 128, 1), shader(T, RING_VERT, DISK_FRAG, diskU));
    pivot.add(disk);
    var arcU = { uTime: { value: 0 }, uR: { value: r } };
    var arc = new T.Mesh(new T.RingGeometry(1.03 * r, 2.6 * r, 96, 1), shader(T, RING_VERT, ARC_FRAG, arcU));
    group.add(arc);

    // 6. infalling information: CPU-integrated spiral, one Points draw call
    var pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), size = new Float32Array(N),
      fade = new Float32Array(N), glyph = new Float32Array(N);
    var rad = new Float32Array(N), ang = new Float32Array(N), hgt = new Float32Array(N),
      spd = new Float32Array(N), age = new Float32Array(N), tmp = new T.Color();
    function spawn(k, init) {
      rad[k] = init ? 1.3 + Math.random() * 12.7 : 8 + Math.random() * 6; // in horizon radii
      ang[k] = Math.random() * TAU; age[k] = init ? 9 : 0;
      hgt[k] = (Math.random() + Math.random() + Math.random() - 1.5) * 0.09; // flattened
    }
    for (i = 0; i < N; i++) {
      spawn(i, true);
      spd[i] = 0.7 + Math.random() * 0.6;
      glyph[i] = Math.random() < 0.15 ? 1 : 0;
      size[i] = glyph[i] ? r * 0.02 : r * (0.035 + Math.random() * 0.04);
      tmp.copy(palette[(Math.random() * palette.length) | 0]).lerp(palette[(Math.random() * palette.length) | 0], Math.random() * 0.5);
      colr[i * 3] = tmp.r; colr[i * 3 + 1] = tmp.g; colr[i * 3 + 2] = tmp.b;
    }
    var geo = new T.BufferGeometry(), posA = new T.BufferAttribute(pos, 3), fadeA = new T.BufferAttribute(fade, 1);
    posA.setUsage(T.DynamicDrawUsage); fadeA.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position', posA); geo.setAttribute('aFade', fadeA);
    geo.setAttribute('aColor', new T.BufferAttribute(colr, 3));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    geo.setAttribute('aGlyph', new T.BufferAttribute(glyph, 1));
    var ptU = { uR: { value: r }, uHalfH: { value: 540 } };
    var points = new T.Points(geo, shader(T, PT_VERT, PT_FRAG, ptU));
    points.frustumCulled = false; // positions change every frame; skip bounds upkeep
    pivot.add(points);

    function stepParticles(dt) {
      for (var k = 0; k < N; k++) {
        var x = rad[k];
        ang[k] += SPIN * Math.pow(x, -1.5) * dt;          // Keplerian: inner orbits faster
        x -= spd[k] * (0.3 + 7 / (x * x)) * dt;           // infall accelerates near the horizon
        age[k] += dt;
        if (x < 1.04) { spawn(k, false); x = rad[k]; } else rad[k] = x;
        var d = x * r;
        pos[k * 3] = Math.cos(ang[k]) * d; pos[k * 3 + 1] = Math.sin(ang[k]) * d;
        pos[k * 3 + 2] = hgt[k] * d * Math.min(1, x / 4);
        fade[k] = Math.min(1, age[k] * 0.8);
      }
      posA.needsUpdate = true; fadeA.needsUpdate = true;
    }
    stepParticles(0);

    var last = null, v = new T.Vector3();
    function update(t, camera) {
      t = t || 0;
      var dt = last === null ? 0 : Math.min(0.05, Math.max(0, t - last));
      last = t;
      diskU.uTime.value = t; arcU.uTime.value = t;
      stepParticles(dt);
      var k = 2 * HALO * r * (1 + 0.03 * Math.sin(t * 0.7));
      halo.scale.set(k, k, 1); halo.material.rotation = t * 0.02;
      photon.material.opacity = 0.88 + 0.12 * Math.sin(t * 1.9);
      if (typeof window !== 'undefined') ptU.uHalfH.value = window.innerHeight * 0.5 * Math.min(window.devicePixelRatio || 1, 2);
      if (!camera) return;
      camera.getWorldPosition(v);
      arc.lookAt(v);                                    // lensed arc stays face-on to the viewer
      pivot.updateWorldMatrix(true, false);
      pivot.worldToLocal(v).normalize();                // line of sight in disk space, for doppler beaming
      diskU.uCam.value.set(v.x, v.y);
    }
    return { group: group, update: update };
  }
  window.BlackHole = { create: create };
})();
