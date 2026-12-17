/*
 * vehicles3d.js  --  the traffic of Nyota Sprawl
 * ------------------------------------------------------------------
 * WHAT THIS FILE IS (plain English):
 *   This file is a little "car factory". The rest of the game asks it
 *   for a vehicle and it hands back a ready-made 3D model:
 *
 *     Village.Vehicles.car('#c2185b', 'coupe')  -> one car
 *     Village.Vehicles.bus()                    -> the gold city bus
 *     Village.Vehicles.flyer('#d8dde6')         -> a hover car
 *     Village.Vehicles.randomKind(Math.random())-> 'sedan' / 'taxi' / ...
 *
 *   It does NOT move the vehicles or put them in the scene. Other code
 *   does that. This file only builds the shapes.
 *
 * HOW A CAR IS BUILT:
 *   1. We draw the car's SIDE VIEW as an outline (bonnet, windscreen,
 *      roof, boot), then "extrude" it - push that outline sideways so
 *      it becomes a solid, like squeezing clay through a cut-out.
 *   2. The windows are a second, darker, shinier solid on top.
 *   3. Wheels, mirrors, lights are small boxes and cylinders.
 *   4. Light is FAKED. Real lights are slow, and the city already has
 *      lots. Instead we use very bright colours (the bloom effect makes
 *      them glow) and see-through "additive" sheets on the road that
 *      look like pools of light.
 *
 * SIZES AND DIRECTIONS (other files rely on these):
 *   - 1 unit = 1 town tile.
 *   - The model sits on the ground: y = 0 is the road, y goes up.
 *   - The FRONT of every vehicle points to +z (headlights at +z).
 *
 * WHY THE "CACHE" MAPS:
 *   There are about 40 vehicles on screen. Building 40 copies of the
 *   same shape wastes memory, so each shape and each paint colour is
 *   built once, stored in a Map, and shared.
 *
 * EXTRA HANDLES FOR ANIMATION (all optional):
 *   group.userData.kind       'sedan' | 'coupe' | 'suv' | 'taxi' | 'police' | 'bus' | 'flyer'
 *   group.userData.blink      police only: [redMesh, blueMesh]
 *   group.userData.thrusters  flyer only: [4 glowing ring meshes]
 *   mesh.userData.fx === true marks the fake-light sheets (beams, glows)
 *
 * Needs: the global THREE (three.js r160) loaded before this script.
 */
(() => {
  'use strict';

  const T = THREE;
  const PI = Math.PI;

  // ------------------------------------------------------------------
  // Caches: build once, reuse everywhere
  // ------------------------------------------------------------------
  const geoCache = new Map();   // name -> geometry (or bundle of geometries)
  const matCache = new Map();   // name -> material
  const texCache = new Map();   // name -> texture

  function cached(map, key, make) {
    let v = map.get(key);
    if (!v) { v = make(); map.set(key, v); }
    return v;
  }

  // ------------------------------------------------------------------
  // Small geometry helpers
  // ------------------------------------------------------------------

  // Glue several geometries into ONE (fewer meshes = faster drawing).
  // three.js has a helper for this but it is not in our bundle.
  function merge(list) {
    const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
    let count = 0;
    for (const p of parts) count += p.getAttribute('position').count;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    let o = 0;
    for (const p of parts) {
      const n = p.getAttribute('position').count;
      pos.set(p.getAttribute('position').array.subarray(0, n * 3), o * 3);
      const pn = p.getAttribute('normal');
      if (pn) nor.set(pn.array.subarray(0, n * 3), o * 3);
      const pu = p.getAttribute('uv');
      if (pu) uv.set(pu.array.subarray(0, n * 2), o * 2);
      o += n;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return out;
  }

  // A box already moved to where it belongs.
  function box(w, h, d, x, y, z) {
    return new T.BoxGeometry(w, h, d).translate(x, y, z);
  }

  // A flat sheet lying on the ground, facing up.
  function floorPlane(w, d, x, y, z) {
    return new T.PlaneGeometry(w, d).rotateX(-PI / 2).translate(x, y, z);
  }

  // A four-cornered sheet from 4 points. a,b = bright (near) edge; c,d = far edge.
  function quad(a, b, c, d) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([
      a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2],
      a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2],
    ], 3));
    g.setAttribute('normal', new T.Float32BufferAttribute([
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    ], 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([
      0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0,
    ], 2));
    return g;
  }

  // Push a side-view outline sideways to make a solid of total width `width`.
  // In the outline, x means "along the car" (front = +) and y means "up".
  function extrudeShape(shape, width, bevel) {
    const depth = Math.max(0.001, width - 2 * bevel);
    const g = new T.ExtrudeGeometry(shape, {
      depth,
      steps: 1,
      curveSegments: 10,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,     // keeps the outline at the size we drew it
      bevelSegments: 2,
    });
    g.rotateY(-PI / 2);        // outline x -> car z (forward)
    g.translate(depth / 2, 0, 0); // centre it left/right
    return g;
  }

  function polyShape(points) {
    const s = new T.Shape();
    s.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
    s.closePath();
    return s;
  }

  function extrudePoly(points, width, bevel) {
    return extrudeShape(polyShape(points), width, bevel);
  }

  // Body outline with round wheel arches cut out of the bottom edge.
  // `top` runs from the rear-bottom corner, over the roofline, to the
  // front-bottom corner. `axles` are wheel positions, front first.
  function bodyShape(top, clear, axles, wr, ra) {
    const s = new T.Shape();
    s.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i++) s.lineTo(top[i][0], top[i][1]);
    const a0 = Math.asin(Math.max(-1, Math.min(1, (clear - wr) / ra)));
    for (const z of axles) {
      s.lineTo(z + ra * Math.cos(a0), clear);
      s.absarc(z, wr, ra, a0, PI - a0, false);
    }
    s.closePath();
    return s;
  }

  // All tyres of a vehicle as one geometry, and all rims as another.
  function wheelGeoms(W, tw, wr, axles) {
    const tyres = [];
    const rims = [];
    const x = W / 2 - tw / 2 - 0.008;   // tucked slightly inside the arch
    for (const z of axles) {
      for (const side of [-1, 1]) {
        tyres.push(new T.CylinderGeometry(wr, wr, tw, 18).rotateZ(PI / 2).translate(side * x, wr, z));
        rims.push(new T.CylinderGeometry(wr * 0.62, wr * 0.62, tw + 0.008, 12).rotateZ(PI / 2).translate(side * x, wr, z));
      }
    }
    return { tyres: merge(tyres), rims: merge(rims) };
  }

  // Two headlight beams fanning forward and down onto the road.
  function beamGeom(hx, hy, front, len, spread) {
    const out = [];
    for (const side of [-1, 1]) {
      const x0 = side * hx;
      out.push(quad(
        [x0 - 0.05, hy, front], [x0 + 0.05, hy, front],
        [x0 + spread, 0.03, front + len], [x0 - spread, 0.03, front + len]
      ));
    }
    return merge(out);
  }

  // ------------------------------------------------------------------
  // Textures (drawn in code, no image files)
  // ------------------------------------------------------------------

  // Soft round blob: white in the middle fading to black at the edge.
  function glowTex() {
    return cached(texCache, 'glow', () => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#000';
      x.fillRect(0, 0, 128, 128);
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgb(255,255,255)');
      g.addColorStop(0.45, 'rgb(170,170,170)');
      g.addColorStop(0.8, 'rgb(40,40,40)');
      g.addColorStop(1, 'rgb(0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    });
  }

  // Beam: bright at the lamp end, fading with distance, soft at the sides.
  function beamTex() {
    return cached(texCache, 'beam', () => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#000';
      x.fillRect(0, 0, 64, 128);
      const v = x.createLinearGradient(0, 0, 0, 128);
      v.addColorStop(0, 'rgb(255,255,255)');
      v.addColorStop(0.35, 'rgb(120,120,120)');
      v.addColorStop(1, 'rgb(0,0,0)');
      x.fillStyle = v;
      x.fillRect(0, 0, 64, 128);
      const h = x.createLinearGradient(0, 0, 64, 0);
      h.addColorStop(0, 'rgba(0,0,0,1)');
      h.addColorStop(0.35, 'rgba(0,0,0,0)');
      h.addColorStop(0.65, 'rgba(0,0,0,0)');
      h.addColorStop(1, 'rgba(0,0,0,1)');
      x.fillStyle = h;
      x.fillRect(0, 0, 64, 128);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    });
  }

  // The LED destination board on the front of the bus.
  function routeTex() {
    return cached(texCache, 'route', () => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#060402';
      x.fillRect(0, 0, 256, 64);
      x.font = 'bold 44px monospace';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.shadowColor = '#ff9a1f';
      x.shadowBlur = 8;
      x.fillStyle = '#ffb436';
      x.fillText('NYOTA 7', 128, 34);
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      return t;
    });
  }

  // ------------------------------------------------------------------
  // Materials
  // ------------------------------------------------------------------

  function colorKey(color) {
    return new T.Color(color).getHexString();
  }

  // Wet, glossy car paint.
  function paintMat(color) {
    const key = 'paint:' + colorKey(color);
    return cached(matCache, key, () => new T.MeshPhysicalMaterial({
      color: new T.Color(color),
      metalness: 0.6,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
    }));
  }

  function glassMat() {
    return cached(matCache, 'glass', () => new T.MeshPhysicalMaterial({
      color: 0x0a1218,
      metalness: 0.9,
      roughness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.6,
    }));
  }

  // Bus side windows: see-through so the warm cabin light shows.
  function busGlassMat() {
    return cached(matCache, 'busGlass', () => new T.MeshPhysicalMaterial({
      color: 0x0a1218,
      metalness: 0.9,
      roughness: 0.05,
      clearcoat: 1,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }));
  }

  function rubberMat() {
    return cached(matCache, 'rubber', () => new T.MeshStandardMaterial({
      color: 0x0b0b0d, metalness: 0, roughness: 0.92,
    }));
  }

  function rimMat() {
    return cached(matCache, 'rim', () => new T.MeshStandardMaterial({
      color: 0x8d949e, metalness: 1, roughness: 0.22, envMapIntensity: 1.4,
    }));
  }

  // Underbody, inside of the wheel arches.
  function chassisMat() {
    return cached(matCache, 'chassis', () => new T.MeshStandardMaterial({
      color: 0x08090b, metalness: 0.2, roughness: 0.85,
    }));
  }

  // Black plastic / dark metal bits: mirrors, grille, pillars.
  function trimMat() {
    return cached(matCache, 'trim', () => new T.MeshStandardMaterial({
      color: 0x111317, metalness: 0.7, roughness: 0.35,
    }));
  }

  // Solid bright colour for lamps. `boost` > 1 pushes it past white so
  // the bloom effect picks it up.
  function glowMat(color, boost) {
    const b = boost || 1;
    const key = 'glow:' + colorKey(color) + ':' + b;
    return cached(matCache, key, () => {
      const m = new T.MeshBasicMaterial({ color: new T.Color(color), toneMapped: false });
      m.color.multiplyScalar(b);
      return m;
    });
  }

  // See-through sheet that ADDS its colour to whatever is behind it.
  function addMat(color, opacity, texName, doubleSided) {
    const key = 'add:' + colorKey(color) + ':' + opacity + ':' + texName + ':' + (doubleSided ? 2 : 1);
    return cached(matCache, key, () => new T.MeshBasicMaterial({
      color: new T.Color(color),
      map: texName === 'beam' ? beamTex() : glowTex(),
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,       // stops flicker against the road surface
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      ...(doubleSided ? { side: T.DoubleSide } : {}),
    }));
  }

  // A lamp the caller can animate (police bar, thrusters). NOT cached:
  // each vehicle gets its own so they can flash out of step.
  function blinkMat(color) {
    return new T.MeshStandardMaterial({
      color: 0x050505,
      emissive: new T.Color(color),
      emissiveIntensity: 3,
      roughness: 0.4,
      metalness: 0,
      toneMapped: false,
    });
  }

  // Pick a neon underglow colour that suits the paint.
  function underglowColor(color) {
    const c = new T.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    if (hsl.s < 0.25 || hsl.l < 0.06 || hsl.l > 0.9) {
      // grey / black / white cars get cyan or magenta
      return (c.getHex() % 2 === 0) ? 0x19e6ff : 0xff2bd6;
    }
    return new T.Color().setHSL(hsl.h, 1, 0.55).getHex();
  }

  // ------------------------------------------------------------------
  // Mesh helpers
  // ------------------------------------------------------------------
  function add(group, geo, mat, name) {
    const m = new T.Mesh(geo, mat);
    m.name = name;
    group.add(m);
    return m;
  }

  // Fake-light sheet: drawn after the solid stuff, never casts shadows.
  function addFx(group, geo, mat, name) {
    const m = add(group, geo, mat, name);
    m.renderOrder = 10;
    m.userData.fx = true;
    return m;
  }

  // ------------------------------------------------------------------
  // CAR SHAPES. Numbers are [z (along the car), y (height)].
  //   top   : body outline, rear-bottom -> over the top -> front-bottom
  //   cabin : window block [rear base, rear top, front top, front base]
  // ------------------------------------------------------------------
  const CAR_SPECS = {
    sedan: {
      W: 0.42, cabinW: 0.35, clear: 0.065, wr: 0.075, ra: 0.092, tw: 0.05,
      axles: [0.30, -0.29], front: 0.475, rear: -0.475,
      top: [
        [-0.455, 0.065], [-0.475, 0.10], [-0.472, 0.205], [-0.44, 0.222],
        [-0.30, 0.232], [0.19, 0.228], [0.40, 0.195], [0.462, 0.165],
        [0.475, 0.13], [0.47, 0.085], [0.445, 0.065],
      ],
      cabin: [[-0.33, 0.215], [-0.18, 0.362], [0.04, 0.368], [0.215, 0.215]],
      hl: [0.148, 0.462], tl: [0.185, -0.462],
    },
    coupe: {
      W: 0.42, cabinW: 0.34, clear: 0.055, wr: 0.072, ra: 0.087, tw: 0.055,
      axles: [0.31, -0.30], front: 0.475, rear: -0.475,
      top: [
        [-0.455, 0.055], [-0.475, 0.09], [-0.47, 0.19], [-0.43, 0.207],
        [-0.20, 0.21], [0.14, 0.20], [0.40, 0.175], [0.462, 0.145],
        [0.475, 0.11], [0.468, 0.07], [0.445, 0.055],
      ],
      cabin: [[-0.38, 0.195], [-0.13, 0.283], [0.02, 0.288], [0.20, 0.19]],
      hl: [0.128, 0.46], tl: [0.168, -0.46],
    },
    suv: {
      W: 0.44, cabinW: 0.38, clear: 0.085, wr: 0.09, ra: 0.108, tw: 0.058,
      axles: [0.30, -0.30], front: 0.475, rear: -0.475,
      top: [
        [-0.455, 0.085], [-0.475, 0.12], [-0.475, 0.26], [-0.45, 0.275],
        [0.20, 0.27], [0.42, 0.25], [0.468, 0.225],
        [0.475, 0.16], [0.47, 0.11], [0.445, 0.085],
      ],
      cabin: [[-0.46, 0.26], [-0.415, 0.405], [0.07, 0.412], [0.215, 0.26]],
      hl: [0.198, 0.461], tl: [0.235, -0.463],
      rails: true,
    },
  };

  // Which body shape each kind uses, and any forced paint colour.
  const KINDS = {
    sedan: { shape: 'sedan' },
    coupe: { shape: 'coupe' },
    suv: { shape: 'suv' },
    taxi: { shape: 'sedan', paint: 0xf5b81c },
    police: { shape: 'sedan', paint: 0x0c1630 },
  };

  // Build (once) every geometry a given car shape needs.
  function carGeoms(shapeName) {
    return cached(geoCache, 'car:' + shapeName, () => {
      const s = CAR_SPECS[shapeName];
      const [A, B, C, D] = s.cabin;
      const roofY = Math.max(B[1], C[1]) + 0.012;
      const L = s.front - s.rear;

      const body = extrudeShape(bodyShape(s.top, s.clear, s.axles, s.wr, s.ra), s.W, 0.014);
      const cabin = extrudePoly(s.cabin, s.cabinW, 0.012);
      // painted roof panel sitting on top of the glass
      const roof = extrudePoly([
        [B[0] - 0.03, B[1] - 0.02], [B[0] - 0.006, B[1] + 0.012],
        [C[0] + 0.006, C[1] + 0.012], [C[0] + 0.035, C[1] - 0.022],
      ], s.cabinW + 0.008, 0.005);

      const chW = s.W - 2 * (s.tw + 0.014);
      const chTop = A[1] - 0.02;
      const chassis = box(chW, chTop - (s.clear - 0.012), L - 0.07, 0, (chTop + s.clear - 0.012) / 2, 0);

      const wheels = wheelGeoms(s.W, s.tw, s.wr, s.axles);

      const beltY = D[1];
      const trimParts = [
        box(0.028, 0.02, 0.03, s.W / 2 + 0.004, beltY + 0.018, D[0] - 0.035),   // mirrors
        box(0.028, 0.02, 0.03, -s.W / 2 - 0.004, beltY + 0.018, D[0] - 0.035),
        box(s.W * 0.55, 0.032, 0.014, 0, s.clear + 0.036, s.front - 0.006),     // grille
        box(s.W - 0.05, 0.012, 0.04, 0, s.clear + 0.004, s.front - 0.02),       // front splitter
        box(s.W * 0.7, 0.03, 0.014, 0, s.clear + 0.03, s.rear + 0.006),         // rear diffuser
        box(s.cabinW + 0.012, roofY - beltY - 0.01, 0.016, 0, (roofY + beltY) / 2 - 0.004, (B[0] + C[0]) / 2 - 0.02), // B pillar
      ];
      if (s.rails) {
        trimParts.push(box(0.012, 0.012, (C[0] - B[0]) * 0.8, s.cabinW / 2 - 0.03, roofY + 0.006, (B[0] + C[0]) / 2));
        trimParts.push(box(0.012, 0.012, (C[0] - B[0]) * 0.8, -s.cabinW / 2 + 0.03, roofY + 0.006, (B[0] + C[0]) / 2));
      }

      const hx = s.W / 2 - 0.075;
      const head = merge([
        box(0.1, 0.02, 0.03, hx, s.hl[0], s.hl[1]),
        box(0.1, 0.02, 0.03, -hx, s.hl[0], s.hl[1]),
        box(s.W - 0.16, 0.005, 0.026, 0, s.hl[0] - 0.004, s.hl[1]),   // thin light bar between them
      ]);
      const tail = box(s.W - 0.05, 0.016, 0.03, 0, s.tl[0], s.tl[1]);

      return {
        spec: s, roofY, roofZ: (B[0] + C[0]) / 2,
        body, cabin, roof, chassis,
        tyres: wheels.tyres, rims: wheels.rims,
        trim: merge(trimParts), head, tail,
        beam: beamGeom(hx, s.hl[0], s.front, 0.95, 0.27),
        pool: floorPlane(0.8, 1.0, 0, 0.02, s.front + 0.55),
        tailGlow: floorPlane(0.55, 0.42, 0, 0.02, s.rear - 0.14),
        under: floorPlane(s.W * 1.9, L * 1.3, 0, 0.016, 0),
      };
    });
  }

  function taxiGeoms(g) {
    return cached(geoCache, 'taxiExtras', () => ({
      sign: box(0.15, 0.042, 0.055, 0, g.roofY + 0.019, g.roofZ),
      // one box slightly wider than the body shows as a stripe on both sides
      stripe: box(g.spec.W + 0.004, 0.022, 0.52, 0, 0.172, -0.02),
    }));
  }

  function policeGeoms(g) {
    return cached(geoCache, 'policeExtras', () => ({
      base: box(0.27, 0.01, 0.05, 0, g.roofY + 0.004, g.roofZ),
      red: box(0.12, 0.026, 0.042, -0.068, g.roofY + 0.021, g.roofZ),
      blue: box(0.12, 0.026, 0.042, 0.068, g.roofY + 0.021, g.roofZ),
      doors: box(g.spec.W + 0.004, 0.105, 0.34, 0, 0.158, -0.03),   // white door panels
    }));
  }

  // ------------------------------------------------------------------
  // car(color, kind)
  // ------------------------------------------------------------------
  function car(color, kind) {
    const k = KINDS[kind] ? kind : 'sedan';
    const def = KINDS[k];
    const paintColor = def.paint !== undefined ? def.paint : (color !== undefined && color !== null ? color : 0x2a6cff);
    const g = carGeoms(def.shape);
    const group = new T.Group();
    group.name = 'car-' + k;
    group.userData.kind = k;

    const body = add(group, g.body, paintMat(paintColor), 'body');
    body.castShadow = true;
    body.receiveShadow = true;
    add(group, g.cabin, glassMat(), 'glass');
    add(group, g.roof, paintMat(k === 'police' ? 0xe9edf2 : paintColor), 'roof');
    add(group, g.chassis, chassisMat(), 'chassis');
    add(group, g.tyres, rubberMat(), 'tyres');
    add(group, g.rims, rimMat(), 'rims');
    add(group, g.trim, trimMat(), 'trim');

    const head = add(group, g.head, glowMat(0xd6e6ff, 2.4), 'headlights');
    const tail = add(group, g.tail, glowMat(0xff1024, 2.2), 'taillights');

    addFx(group, g.beam, addMat(0xcfe2ff, 0.14, 'beam', true), 'beam');
    addFx(group, g.pool, addMat(0xcfe2ff, 0.16, 'glow', false), 'lightPool');
    addFx(group, g.tailGlow, addMat(0xff1428, 0.18, 'glow', false), 'tailGlow');
    const under = addFx(group, g.under, addMat(underglowColor(paintColor), 0.3, 'glow', false), 'underglow');

    group.userData.lights = { head, tail, underglow: under };

    if (k === 'taxi') {
      const x = taxiGeoms(g);
      add(group, x.sign, glowMat(0xffc23a, 1.8), 'taxiSign');
      add(group, x.stripe, trimMat(), 'taxiStripe');
    } else if (k === 'police') {
      const x = policeGeoms(g);
      add(group, x.doors, paintMat(0xe9edf2), 'policeDoors');
      add(group, x.base, trimMat(), 'lightBarBase');
      const red = add(group, x.red, blinkMat(0xff1020), 'lightBarRed');
      const blue = add(group, x.blue, blinkMat(0x1e5bff), 'lightBarBlue');
      group.userData.blink = [red, blue];
    }
    return group;
  }

  // ------------------------------------------------------------------
  // bus()
  // ------------------------------------------------------------------
  function busGeoms() {
    return cached(geoCache, 'bus', () => {
      const W = 0.6, F = 1.3, R = -1.3, clear = 0.1, wr = 0.115, ra = 0.14, tw = 0.07;
      const axles = [0.86, -0.58, -0.9];
      const top = [
        [-1.27, clear], [R, 0.16], [R, 0.62], [-1.285, 0.675], [-1.24, 0.705],
        [1.23, 0.705], [1.28, 0.68], [F, 0.63], [F, 0.16], [1.27, clear],
      ];
      const body = extrudeShape(bodyShape(top, clear, axles, wr, ra), W, 0.022);
      const chW = W - 2 * (tw + 0.014);
      const chassis = box(chW, 0.24, 2.5, 0, 0.2, 0);
      const wheels = wheelGeoms(W, tw, wr, axles);

      // window band: warm light strip, then tinted glass over it
      const interior = box(W + 0.004, 0.22, 2.3, 0, 0.49, -0.02);
      const sideGlass = box(W + 0.012, 0.26, 2.36, 0, 0.49, -0.02);
      const endGlass = merge([
        box(0.52, 0.27, 0.012, 0, 0.4, F),        // windscreen
        box(0.48, 0.2, 0.012, 0, 0.5, R),         // rear window
      ]);

      const trimParts = [
        box(0.58, 0.06, 0.024, 0, 0.165, F),      // front bumper
        box(0.58, 0.06, 0.024, 0, 0.165, R),      // rear bumper
        box(0.03, 0.07, 0.02, W / 2 + 0.012, 0.5, 1.22),   // mirrors
        box(0.03, 0.07, 0.02, -W / 2 - 0.012, 0.5, 1.22),
        box(0.4, 0.105, 0.012, 0, 0.588, F),      // sign housing
        box(W + 0.006, 0.03, 2.5, 0, 0.325, 0),   // dark belt stripe under the windows
      ];
      for (let z = -1.2; z <= 1.17; z += 0.295) {
        trimParts.push(box(W + 0.02, 0.26, 0.022, 0, 0.49, z));   // window pillars
      }

      const ac = merge([
        new T.RoundedBoxGeometry(0.4, 0.08, 0.5, 2, 0.02).translate(0, 0.737, 0.5),
        new T.RoundedBoxGeometry(0.4, 0.08, 0.42, 2, 0.02).translate(0, 0.737, -0.55),
      ]);

      const sign = new T.PlaneGeometry(0.34, 0.085).translate(0, 0.588, F + 0.008);

      const head = merge([
        box(0.12, 0.03, 0.03, 0.2, 0.215, F - 0.002),
        box(0.12, 0.03, 0.03, -0.2, 0.215, F - 0.002),
      ]);
      const tail = merge([
        box(0.5, 0.018, 0.03, 0, 0.3, R + 0.002),
        box(0.025, 0.12, 0.03, 0.27, 0.42, R + 0.002),
        box(0.025, 0.12, 0.03, -0.27, 0.42, R + 0.002),
      ]);
      // amber marker lights: roof corners + a thin LED line down each side
      const markers = merge([
        box(0.04, 0.012, 0.012, 0.2, 0.685, F - 0.012),
        box(0.04, 0.012, 0.012, -0.2, 0.685, F - 0.012),
        box(W + 0.008, 0.006, 2.44, 0, 0.345, 0),
      ]);

      return {
        body, chassis, tyres: wheels.tyres, rims: wheels.rims,
        interior, sideGlass, endGlass, trim: merge(trimParts), ac, sign,
        head, tail, markers,
        beam: beamGeom(0.2, 0.215, F, 1.2, 0.32),
        pool: floorPlane(1.0, 1.3, 0, 0.02, F + 0.7),
        tailGlow: floorPlane(0.8, 0.5, 0, 0.02, R - 0.17),
        under: floorPlane(W * 1.8, 2.6 * 1.15, 0, 0.016, 0),
      };
    });
  }

  function bus() {
    const g = busGeoms();
    const group = new T.Group();
    group.name = 'bus';
    group.userData.kind = 'bus';

    const body = add(group, g.body, paintMat(0xc9a24b), 'body');
    body.castShadow = true;
    body.receiveShadow = true;
    add(group, g.chassis, chassisMat(), 'chassis');
    add(group, g.tyres, rubberMat(), 'tyres');
    add(group, g.rims, rimMat(), 'rims');
    add(group, g.interior, glowMat(0xffb463, 0.9), 'interiorGlow');
    const sg = add(group, g.sideGlass, busGlassMat(), 'sideGlass');
    sg.renderOrder = 5;
    add(group, g.endGlass, glassMat(), 'endGlass');
    add(group, g.trim, trimMat(), 'trim');
    add(group, g.ac, cached(matCache, 'busAC', () => new T.MeshStandardMaterial({
      color: 0x2a2d33, metalness: 0.6, roughness: 0.5,
    })), 'acPods');
    add(group, g.sign, cached(matCache, 'busSign', () => {
      const m = new T.MeshBasicMaterial({ map: routeTex(), toneMapped: false });
      m.color.multiplyScalar(1.6);
      return m;
    }), 'routeSign');

    const head = add(group, g.head, glowMat(0xd6e6ff, 2.4), 'headlights');
    const tail = add(group, g.tail, glowMat(0xff1024, 2.2), 'taillights');
    add(group, g.markers, glowMat(0xffa02a, 1.6), 'markerLights');

    addFx(group, g.beam, addMat(0xcfe2ff, 0.14, 'beam', true), 'beam');
    addFx(group, g.pool, addMat(0xcfe2ff, 0.16, 'glow', false), 'lightPool');
    addFx(group, g.tailGlow, addMat(0xff1428, 0.18, 'glow', false), 'tailGlow');
    const under = addFx(group, g.under, addMat(0xffa733, 0.24, 'glow', false), 'underglow');

    group.userData.lights = { head, tail, underglow: under };
    return group;
  }

  // ------------------------------------------------------------------
  // flyer(color)
  // ------------------------------------------------------------------
  const POD_X = 0.185;
  const POD_Z = [0.2, -0.3];

  function flyerGeoms() {
    return cached(geoCache, 'flyer', () => {
      // central hull + flat side wings, both painted, glued into one
      const hull = extrudePoly([
        [-0.47, 0.055], [-0.525, 0.1], [-0.5, 0.17], [-0.36, 0.2],
        [0.12, 0.185], [0.42, 0.12], [0.525, 0.085], [0.5, 0.06],
        [0.3, 0.04], [-0.3, 0.04],
      ], 0.3, 0.014);
      const wing = extrudePoly([
        [-0.42, 0.07], [-0.45, 0.1], [-0.38, 0.125], [0.1, 0.12],
        [0.3, 0.095], [0.28, 0.075], [0.1, 0.065],
      ], 0.5, 0.006);
      const body = merge([hull, wing]);

      const canopy = extrudePoly([
        [-0.3, 0.185], [-0.12, 0.262], [0.03, 0.258], [0.3, 0.15],
      ], 0.22, 0.012);

      const pods = [];
      const beams = [];
      const discs = [floorPlane(0.95, 1.5, 0, -0.004, 0)];   // big cyan underglow
      for (const z of POD_Z) {
        for (const side of [-1, 1]) {
          const x = side * POD_X;
          pods.push(new T.CylinderGeometry(0.058, 0.05, 0.075, 14).translate(x, 0.0455, z));
          discs.push(floorPlane(0.2, 0.2, x, -0.002, z));
          // two crossed sheets pointing down = a cone of thrust
          beams.push(quad([x - 0.05, 0.004, z], [x + 0.05, 0.004, z], [x + 0.09, -0.24, z], [x - 0.09, -0.24, z]));
          beams.push(quad([x, 0.004, z - 0.05], [x, 0.004, z + 0.05], [x, -0.24, z + 0.09], [x, -0.24, z - 0.09]));
        }
      }

      const trim = merge([
        box(0.012, 0.085, 0.14, 0.11, 0.232, -0.41),    // tail fins
        box(0.012, 0.085, 0.14, -0.11, 0.232, -0.41),
        box(0.2, 0.02, 0.014, 0, 0.064, 0.5),           // nose intake
        box(0.5, 0.008, 0.03, 0, 0.098, -0.2),          // wing seam
      ]);

      return {
        body, canopy, pods: merge(pods), trim,
        ring: new T.TorusGeometry(0.042, 0.009, 6, 18).rotateX(PI / 2),
        thrust: merge(beams),
        under: merge(discs),
        head: box(0.2, 0.012, 0.03, 0, 0.092, 0.512),
        tail: box(0.26, 0.016, 0.03, 0, 0.132, -0.505),
        beam: beamGeom(0.07, 0.09, 0.525, 0.8, 0.22),
      };
    });
  }

  function flyer(color) {
    const paintColor = color !== undefined && color !== null ? color : 0xd8dde6;
    const g = flyerGeoms();
    const group = new T.Group();
    group.name = 'flyer';
    group.userData.kind = 'flyer';

    const body = add(group, g.body, paintMat(paintColor), 'body');
    body.castShadow = true;
    body.receiveShadow = true;
    add(group, g.canopy, glassMat(), 'canopy');
    add(group, g.pods, trimMat(), 'pods');
    add(group, g.trim, trimMat(), 'trim');

    // four glowing rings, one per pod, sharing this flyer's own material
    const ringMat = blinkMat(0x2ff3ff);
    const thrusters = [];
    for (const z of POD_Z) {
      for (const side of [-1, 1]) {
        const r = add(group, g.ring, ringMat, 'thruster');
        r.position.set(side * POD_X, 0.009, z);
        thrusters.push(r);
      }
    }
    group.userData.thrusters = thrusters;

    const head = add(group, g.head, glowMat(0xd6e6ff, 2.4), 'headlights');
    const tail = add(group, g.tail, glowMat(0xff1024, 2.2), 'taillights');

    const thrust = addFx(group, g.thrust, addMat(0x2ff3ff, 0.3, 'beam', true), 'thrustGlow');
    const under = addFx(group, g.under, addMat(0x19e6ff, 0.32, 'glow', true), 'underglow');
    addFx(group, g.beam, addMat(0xcfe2ff, 0.1, 'beam', true), 'beam');

    group.userData.lights = { head, tail, underglow: under, thrust };
    return group;
  }

  // ------------------------------------------------------------------
  // randomKind(r): r is a number from 0 up to (not including) 1
  // ------------------------------------------------------------------
  function randomKind(r) {
    const v = Number(r) || 0;
    if (v < 0.36) return 'sedan';
    if (v < 0.60) return 'coupe';
    if (v < 0.84) return 'suv';
    if (v < 0.96) return 'taxi';
    return 'police';
  }

  window.Village = window.Village || {};
  window.Village.Vehicles = { car, bus, flyer, randomKind };
})();
