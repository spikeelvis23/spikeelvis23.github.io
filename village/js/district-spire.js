// district-spire.js — "Spire Row" high-rise district and the "Bridge of Lanterns" for Nyota Sprawl.
// window.SpireRow.build(THREE, opts) -> { group, solids, isWalkable, groundY, carLoops, busLoop, busStops, roofs, views, update }
// One tile is one unit, x east, z south. The layout is fixed to the default slot: district x 36..96, z -30..30,
// bridge x 22..36, z -1..2. solids / roofs use CENTRE x,z with full width w (x) and depth d (z).
// Draw calls stay low: one merged tower mesh, one instanced "dark box" mesh, one instanced "glow box" mesh.
(() => {
  function build(THREE, opts = {}) {
    const P = Object.assign({ cyan: '#19e3f2', magenta: '#ff3fa4', purple: '#9a6cff', green: '#4fe07a', amber: '#ffb24c', gold: '#d4af61' }, opts.palette || {});
    const HI = opts.quality !== 'low';
    const X0 = 36, Z0 = -30, S = 60, PX = 65.5, PZ = 0.5; // district origin, size, plaza centre
    const NEONS = [P.cyan, P.magenta, P.purple, P.green, P.amber];
    let seed = 90210;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const pick = (l) => l[Math.floor(rnd() * l.length)];
    const group = new THREE.Group(); group.name = 'SpireRow';
    const solids = [], roofs = [], dark = [], glow = [], beacons = [], pads = [], spans = [];
    const D = (x, y, z, sx, sy, sz, c) => dark.push([x, y, z, sx, sy, sz, c, 1]);
    const G = (x, y, z, sx, sy, sz, c, k = 1) => glow.push([x, y, z, sx, sy, sz, c, k]);
    const canvasTex = (w, h, draw) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    };
    const arch = (x) => (x <= 22 || x >= 36) ? 0 : 1.5 * Math.sin(Math.PI * (x - 22) / 14);

    // ---------- ground, roads, plaza ----------
    D(66, -0.05, 0, S, 0.1, S, '#13111d');
    const road = (x, z, w, d) => {
      D(x, 0.01, z, w, 0.02, d, '#07080e');
      if (w > d) G(x, 0.03, z, w, 0.012, 0.08, P.purple, 0.35); else G(x, 0.03, z, 0.08, 0.012, d, P.purple, 0.35);
    };
    [39.5, 56.5, 74.5, 91.5].forEach((x) => road(x, 0, 3, S));
    road(65.5, -19.5, 55, 3); road(65.5, 20.5, 55, 3); road(47, 0.5, 22, 3); road(83, 0.5, 20, 3);
    D(PX, 0.015, PZ, 15, 0.03, 17, '#1c1730');

    // ---------- towers (one merged mesh, one shared window texture) ----------
    const winTex = canvasTex(256, 512, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, 256, 512);
      const tones = ['#ffd9a0', '#ffe9c8', '#9fefff', '#ffb24c', '#ff9ad0', '#c9b8ff'];
      for (let r = 0; r < 16; r++) {
        const band = pick(tones), busy = 0.25 + rnd() * 0.5;
        for (let c = 0; c < 16; c++) {
          if (rnd() > busy) continue;
          g.globalAlpha = 0.35 + rnd() * 0.65; g.fillStyle = rnd() < 0.7 ? band : pick(tones);
          g.fillRect(c * 16 + 3, r * 32 + 6, 10, 20);
        }
      }
    });
    winTex.anisotropy = 4;
    const acc = { pos: [], nor: [], uv: [], idx: [] };
    // add a box to the merged tower geometry; uv = {ou, ov} gives it windows, null leaves it dark.
    const tbox = (w, h, d, x, y, z, uv) => {
      const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, base = acc.pos.length / 3;
      for (let i = 0; i < p.count; i++) {
        acc.pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); acc.nor.push(n.getX(i), n.getY(i), n.getZ(i));
        const face = Math.floor(i / 4);
        if (uv && face !== 2 && face !== 3) {
          const fw = face < 2 ? d : w;
          acc.uv.push(uv.ou + u.getX(i) * Math.max(1, Math.round(fw / 0.6)) / 16, uv.ov + u.getY(i) * Math.max(1, Math.round(h / 0.9)) / 16);
        } else acc.uv.push(0.002, 0.002);
      }
      for (let k = 0; k < g.index.count; k++) acc.idx.push(g.index.getX(k) + base);
      g.dispose();
    };
    const towers = [], byId = {};
    const cols = [[41, 55], [58, 73], [76, 90]], rows = [[-30, -21], [-18, -1], [2, 19], [22, 30]];
    cols.forEach((cx, ci) => rows.forEach((rz, ri) => {
      let z1 = rz[0] + 1, z2 = rz[1] - 1;
      if (ci === 1 && ri === 1) z2 = -10; // the plaza takes the middle of the centre column
      if (ci === 1 && ri === 2) z1 = 11;
      const x1 = cx[0] + 1, x2 = cx[1] - 1, nz = (z2 - z1) > 10 ? 2 : 1, cw = (x2 - x1) / 2, cd = (z2 - z1) / nz;
      for (let ix = 0; ix < 2; ix++) for (let iz = 0; iz < nz; iz++) {
        const id = '' + ci + ri + ix + iz, lm = id === '1100' || id === '2200' || id === '0111';
        const h = lm ? 55 + rnd() * 15 : (rnd() < 0.45 ? 15 + rnd() * 10 : 30 + rnd() * 15);
        const w = (cw - 1) * (0.82 + rnd() * 0.18), d = (cd - 1) * (0.82 + rnd() * 0.18);
        const x = x1 + cw * (ix + 0.5), z = z1 + cd * (iz + 0.5), pad = !lm && towers.length % 3 === 1;
        const uv = { ou: Math.floor(rnd() * 16) / 16, ov: Math.floor(rnd() * 16) / 16 }, col = pick(NEONS);
        // sections: [footprint scale, top as a fraction of h] — setbacks then a stepped crown
        const secs = HI ? (pad ? [[1, 0.6], [0.86, 0.88], [0.74, 1]] : [[1, 0.6], [0.82, 0.85], [0.6, 0.94], [0.4, 1]])
          : (pad ? [[1, 0.8], [0.75, 1]] : [[1, 0.75], [0.55, 1]]);
        let y0 = 0;
        secs.forEach(([s, f]) => { const hh = f * h - y0; tbox(w * s, hh, d * s, x, y0 + hh / 2, z, uv); y0 = f * h; });
        const ts = secs[secs.length - 1][0], hb = secs[0][1] * h, mh = lm ? 9 : 3 + rnd() * 4;
        const mx = pad ? x + w * ts / 2 - 0.25 : x, mz = pad ? z + d * ts / 2 - 0.25 : z;
        tbox(0.14, mh, 0.14, mx, h + mh / 2, mz, null);
        beacons.push([mx, h + mh + 0.1, mz, rnd()]);
        for (let k = 0; k < 4; k += HI ? 1 : 3) G(x + (k & 1 ? 1 : -1) * w / 2, hb / 2, z + (k & 2 ? 1 : -1) * d / 2, 0.12, hb, 0.12, col);
        if (HI) for (const sgn of [-1, 1]) { G(x, hb, z + sgn * d / 2, w, 0.1, 0.1, col); G(x + sgn * w / 2, hb, z, 0.1, 0.1, d, col); }
        if (lm) for (const sgn of [-1, 1]) G(x + sgn * w * ts / 2, h - 0.2, z, 0.12, 0.3, d * ts, P.gold);
        if (pad) pads.push([x - 0.2, h + 0.04, z - 0.2, Math.min(w, d) * ts * 0.8]);
        const t = { id, x, z, w, d, h, lm };
        towers.push(t); byId[id] = t;
        solids.push({ x, z, w, d }); roofs.push({ x, z, w: w * ts, d: d * ts, h, pad });
      }
    }));
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
    tg.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
    tg.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
    tg.setIndex(acc.idx);
    group.add(new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: '#0b0d18', roughness: 0.35, metalness: 0.6, envMapIntensity: 0.6, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 1.1 })));

    // ---------- sky-bridges (high quality only) ----------
    if (HI) [['0100', '0110'], ['2101', '2111'], ['0201', '0211'], ['0101', '0200'], ['2111', '2210'], ['1100', '1110']].forEach(([a, b], i) => {
      const A = byId[a], B = byId[b]; if (!A || !B) return;
      const y = Math.min(A.h, B.h) * 0.5, alongX = Math.abs(A.z - B.z) < 0.01, len = alongX ? Math.abs(A.x - B.x) : Math.abs(A.z - B.z);
      const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, c = NEONS[i % 5];
      D(mx, y, mz, alongX ? len : 1.2, 0.8, alongX ? 1.2 : len, '#141826');
      for (const s of [-0.38, 0.38]) G(mx, y + s, mz, alongX ? len : 1.26, 0.05, alongX ? 1.26 : len, c, 0.9);
      spans.push([A.x, A.z, B.x, B.z, y - 0.5]);
    });

    // ---------- street level: shops and noodle stalls ----------
    const shopCols = ['#1a1626', '#141a2a', '#221526', '#1b2024'];
    const shop = (x, z, w, d, fx, fz) => {
      const h = 2 + rnd() * 2, c = pick(NEONS);
      D(x, h / 2, z, w, h, d, pick(shopCols)); solids.push({ x, z, w, d }); roofs.push({ x, z, w, d, h, pad: false });
      if (fx) { G(x + fx * (w / 2 + 0.04), h - 0.4, z, 0.06, 0.42, d * 0.8, c); G(x + fx * (w / 2 + 0.02), 0.85, z, 0.04, 0.9, d * 0.62, P.amber, 0.55); }
      else { G(x, h - 0.4, z + fz * (d / 2 + 0.04), w * 0.8, 0.42, 0.06, c); G(x, 0.85, z + fz * (d / 2 + 0.02), w * 0.62, 0.9, 0.04, P.amber, 0.55); }
      if (rnd() < 0.5) G(x + fx * (w / 2 + 0.25), h + 0.5, z + fz * (d / 2 + 0.25), 0.1, 1.4, 0.1, pick(NEONS)); // blade sign
    };
    for (let z = -27; z <= 27; z += 4.5) { if (z < -5 || z > 6) shop(36.9, z, 1.4, 3, 1, 0); shop(94.6, z, 1.6, 3.2, -1, 0); }
    [60.5, 63.5, 67.5, 70.5].forEach((x) => { shop(x, -7.2, 2.4, 1.4, 0, 1); shop(x, 8.2, 2.4, 1.4, 0, -1); });

    // ---------- plaza holo-statue ----------
    D(PX, 0.35, PZ, 1.8, 0.7, 1.8, '#20202c'); solids.push({ x: PX, z: PZ, w: 1.8, d: 1.8 });
    const holoMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), holoMat(P.cyan, 0.9)); holo.material.wireframe = true;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), holoMat(P.magenta, 0.7));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.3, 3.4, 16, 1, true), holoMat(P.cyan, 0.16));
    holo.position.set(PX, 4.4, PZ); core.position.copy(holo.position); beam.position.set(PX, 2.4, PZ);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.4, 48), holoMat(P.magenta, 0.9));
    ring.rotation.x = -Math.PI / 2; ring.position.set(PX, 0.05, PZ);
    group.add(holo, core, beam, ring);

    // ---------- Bridge of Lanterns ----------
    const dg = new THREE.PlaneGeometry(14, 3, 28, 1); dg.rotateX(-Math.PI / 2); dg.translate(29, 0, 0.5);
    for (let i = 0, p = dg.attributes.position; i < p.count; i++) p.setY(i, arch(p.getX(i)) + 0.03);
    dg.computeVertexNormals();
    group.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: '#1b1a2c', roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide })));
    const cable = [];
    for (let x = 22; x <= 36; x += 2) for (const z of [-0.9, 1.9]) { D(x, arch(x) + 0.6, z, 0.08, 1.2, 0.08, '#2a2630'); G(x, arch(x) + 1.3, z, 0.24, 0.32, 0.24, P.amber); }
    for (let x = 22.5; x < 36; x += 1) for (const z of [-1, 2]) G(x, arch(x) + 0.08, z, 0.6, 0.05, 0.06, P.gold, 0.8);
    [26.5, 31.5].forEach((px) => {
      for (const z of [-1.5, 2.5]) {
        D(px, 5, z, 0.5, 12, 0.5, '#23212e'); G(px, 5.5, z + (z < 0 ? -0.27 : 0.27), 0.1, 9, 0.04, P.amber, 0.7);
        beacons.push([px, 11.2, z, rnd()]);
        const zs = z < 0 ? -1 : 2;
        for (let k = -3; k <= 3; k++) { if (!k) continue; const dx = Math.min(36, Math.max(22, px + k * 1.6)); cable.push(px, 10.8, z, dx, arch(dx) + 0.05, zs); }
      }
      D(px, 10, 0.5, 0.4, 0.4, 4, '#23212e');
    });
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3));
    group.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#8a744a' })));

    // ---------- river ----------
    const shimmer = canvasTex(128, 256, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 90; i++) { g.globalAlpha = 0.15 + rnd() * 0.45; g.fillStyle = pick([P.cyan, P.magenta, P.amber, P.purple]); g.fillRect(rnd() * 128, rnd() * 256, 6 + rnd() * 26, 1 + rnd() * 2); }
    });
    shimmer.repeat.set(2, 6);
    const river = new THREE.Mesh(new THREE.PlaneGeometry(12, 60), new THREE.MeshStandardMaterial({ color: '#05081a', roughness: 0.15, metalness: 0.8, emissive: '#ffffff', emissiveMap: shimmer, emissiveIntensity: 0.45 }));
    river.rotation.x = -Math.PI / 2; river.position.set(30, -0.6, 0); group.add(river);

    // ---------- instanced boxes ----------
    const unit = new THREE.BoxGeometry(1, 1, 1), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), col = new THREE.Color();
    const inst = (geo, mat, list) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((b, i) => { m.setMatrixAt(i, M.compose(V.set(b[0], b[1], b[2]), Q, SC.set(b[3], b[4], b[5]))); m.setColorAt(i, col.set(b[6]).multiplyScalar(b[7])); });
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      group.add(m); return m;
    };
    inst(unit, new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.15, envMapIntensity: 0.4 }), dark);
    inst(unit, new THREE.MeshBasicMaterial({ toneMapped: false }), glow);
    const beaconMesh = inst(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), beacons.map((b) => [b[0], b[1], b[2], 1, 1, 1, '#ff2020', 1]));
    const runMesh = spans.length ? inst(unit, new THREE.MeshBasicMaterial({ toneMapped: false }), spans.map(() => [0, 0, 0, 0.45, 0.12, 0.45, '#ffffff', 1])) : null;
    if (runMesh) runMesh.frustumCulled = false;

    // ---------- landing pads (ring + H + chevrons) ----------
    const padTex = canvasTex(128, 128, (g) => {
      g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(48, 44); g.lineTo(48, 84); g.moveTo(80, 44); g.lineTo(80, 84); g.moveTo(48, 64); g.lineTo(80, 64); g.stroke();
      g.lineWidth = 4; g.beginPath(); g.moveTo(52, 30); g.lineTo(64, 20); g.lineTo(76, 30); g.moveTo(52, 98); g.lineTo(64, 108); g.lineTo(76, 98); g.stroke();
    });
    const padMat = new THREE.MeshBasicMaterial({ map: padTex, color: P.green, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const padGeo = new THREE.PlaneGeometry(1, 1); padGeo.rotateX(-Math.PI / 2);
    if (pads.length) inst(padGeo, padMat, pads.map((p) => [p[0], p[1], p[2], p[3], 1, p[3], '#ffffff', 1]));

    // ---------- holo-billboards (EN / JA / LG) ----------
    const ADS = [['BLANDSHEEP', '静かな羊', 'Yambala emirembe', P.magenta], ['BLAND POP', '無味炭酸', 'Nywa ku BLAND POP', P.cyan],
      ['HOLLOW GRID', '空洞電網', 'Tukwaniriza', P.purple], ['NOODLE 25H', '夜ラーメン', 'Emmere ewooma', P.amber],
      ['SPIRE ROW', '尖塔通り', 'Webale kujja', P.green], ['NYOTA SPRAWL', '星の都', "Ekibuga ky'ekiro", P.gold]];
    const bills = [];
    towers.slice().sort((a, b) => Math.hypot(a.x - PX, a.z - PZ) - Math.hypot(b.x - PX, b.z - PZ)).slice(0, HI ? 6 : 3).forEach((t, i) => {
      const a = ADS[i], dx = PX - t.x, dz = PZ - t.z, ax = Math.abs(dx) > Math.abs(dz), ux = ax ? Math.sign(dx) : 0, uz = ax ? 0 : Math.sign(dz);
      const tex = canvasTex(256, 512, (g) => {
        g.globalAlpha = 0.2; g.fillStyle = a[3]; g.fillRect(0, 0, 256, 512); g.globalAlpha = 1;
        g.strokeStyle = a[3]; g.lineWidth = 6; g.strokeRect(8, 8, 240, 496); g.textAlign = 'center';
        g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.fillText(a[0], 128, 62, 220);
        g.fillStyle = a[3]; g.font = 'bold 64px sans-serif'; [...a[1]].forEach((ch, k) => g.fillText(ch, 128, 150 + k * 72));
        g.fillStyle = '#fff'; g.font = '22px sans-serif'; g.fillText(a[2], 128, 478, 220);
      });
      const bw = (ax ? t.d : t.w) * 0.85, bh = Math.min(t.h * 0.4, bw * 2.2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.position.set(t.x + ux * (t.w / 2 + 0.15), Math.max(t.h * 0.33, bh / 2 + 4.5), t.z + uz * (t.d / 2 + 0.15)); m.rotation.y = Math.atan2(ux, uz);
      group.add(m); bills.push({ m, tex });
    });

    // ---------- navigation data ----------
    const onDeck = (x, z) => x >= 22 && x <= 36 && z >= -1 && z <= 2;
    const isWalkable = (x, z) => {
      if (onDeck(x, z)) return true;
      if (x < X0 || x > X0 + S || z < Z0 || z > Z0 + S) return false;
      for (let i = 0; i < solids.length; i++) { const s = solids[i]; if (Math.abs(x - s.x) < s.w / 2 && Math.abs(z - s.z) < s.d / 2) return false; }
      return true;
    };
    const groundY = (x, z) => (onDeck(x, z) ? arch(x) + 0.03 : 0); // deck height over the arch, 0 elsewhere
    const carLoops = [
      [[18, 0.5], [22, 0.5], [25.5, 0.5], [29, 0.5], [32.5, 0.5], [36, 0.5], [39.5, 0.5], [39.5, -19.5], [91.5, -19.5], [91.5, 20.5], [39.5, 20.5], [39.5, 0.5], [36, 0.5], [32.5, 0.5], [29, 0.5], [25.5, 0.5], [22, 0.5]],
      [[56.5, -19.5], [74.5, -19.5], [74.5, 20.5], [56.5, 20.5]],
      [[74.5, 0.5], [91.5, 0.5], [91.5, -19.5], [74.5, -19.5]],
    ];
    const busLoop = [[18, 0.5], [22, 0.5], [25.5, 0.5], [29, 0.5], [32.5, 0.5], [36, 0.5], [39.5, 0.5], [56.5, 0.5], [56.5, -19.5], [74.5, -19.5], [74.5, 0.5], [91.5, 0.5], [91.5, 20.5], [39.5, 20.5], [39.5, 0.5], [36, 0.5], [32.5, 0.5], [29, 0.5], [25.5, 0.5], [22, 0.5]];
    const busStops = [[20, 0.5], [48, 0.5], [65.5, -19.5], [83, 0.5], [65.5, 20.5]];
    const L = byId['1100'];
    const views = {
      spire: [[70.5, 1.8, 5.5], [L.x, L.h * 0.62, L.z]],
      bridge: [[23.5, 5, 10], [33, 2.5, -1]],
      skyline: [[8, 24, 30], [PX, 26, 0]],
    };

    // ---------- animation ----------
    function update(t) {
      for (let i = 0; i < beacons.length; i++) {
        const on = ((t * 0.8 + beacons[i][3]) % 1) < 0.3;
        beaconMesh.setColorAt(i, on ? col.setRGB(1, 0.06, 0.04) : col.setRGB(0.07, 0.004, 0.004));
      }
      beaconMesh.instanceColor.needsUpdate = true;
      if (runMesh) {
        for (let i = 0; i < spans.length; i++) {
          const s = spans[i], k = 0.5 + 0.5 * Math.sin(t * 0.7 + i * 1.9);
          runMesh.setMatrixAt(i, M.compose(V.set(s[0] + (s[2] - s[0]) * k, s[4], s[1] + (s[3] - s[1]) * k), Q, SC.set(0.45, 0.12, 0.45)));
        }
        runMesh.instanceMatrix.needsUpdate = true;
      }
      bills.forEach((b, i) => {
        if (i % 2) b.tex.offset.y = t * 0.02;
        else b.m.material.opacity = (0.82 + 0.13 * Math.sin(t * 2.3 + i)) * (Math.sin(t * 19 + i * 7) > 0.97 ? 0.35 : 1);
      });
      holo.rotation.y = t * 0.4; holo.rotation.x = t * 0.13; core.rotation.y = -t * 0.9;
      holo.position.y = core.position.y = 4.4 + Math.sin(t * 1.1) * 0.25;
      beam.material.opacity = 0.13 + 0.05 * Math.sin(t * 3.1);
      shimmer.offset.y = t * 0.012; shimmer.offset.x = Math.sin(t * 0.25) * 0.03;
      padMat.opacity = 0.7 + 0.3 * Math.sin(t * 2.2);
    }
    update(0);
    return { group, solids, isWalkable, groundY, carLoops, busLoop, busStops, roofs, views, update };
  }
  window.SpireRow = { build };
})();
