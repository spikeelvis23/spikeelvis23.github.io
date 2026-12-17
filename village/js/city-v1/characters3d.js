// characters3d.js — the two founders as 3D characters, built from Spike's approved character sheet.
// Sammie J (chief of staff): long blonde high ponytail, pink scrunchie, gold hoops, black jacket with purple, black cargos, purple sneakers.
// SpikeDaDon (creative director): gold-tipped locs, beard, black jacket with gold trim, gold chain, black cargos, white and gold sneakers.
// Each character is about 2 units tall and faces +z. Scale it down to place it in the city.

(() => {
  const V = (window.Village = window.Village || {});
  const mats = new Map();
  const mat = (color, o = {}) => { const k = color + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.65, metalness: o.m ?? 0, envMapIntensity: o.env ?? 0.5 })); return mats.get(k); };
  const glow = (color, i = 1.6) => { const k = `g${color}${i}`; if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: '#050506', emissive: color, emissiveIntensity: i, roughness: 0.5 })); return mats.get(k); };
  const GOLD = mat('#d4af61', { r: 0.25, m: 1, env: 1 });

  // Per-character look. Spike and Sammie match the approved character sheet; the other four follow their dashboard art.
  V.LOOKS = {
    spike:      { skin: '#6b452f', trim: 'gold',    glow: '#d4af61', shoe: '#ebe6da', shoeAccent: '#d4af61', eye: '#2a1a10', hair: 'locs',  chain: true },
    sammie:     { skin: '#e2b48e', trim: '#8a4fd8', glow: '#9a6cff', shoe: '#7a3fd0', shoeAccent: '#19e3f2', eye: '#2aa7a0', hair: 'pony',  chain: true },
    malik:      { skin: '#5e3c28', trim: '#19c8e0', glow: '#19e3f2', shoe: '#1a1a22', shoeAccent: '#19e3f2', eye: '#2a1a10', hair: 'curls', puff: 1.1, headset: true },
    claudy:     { skin: '#5e3c28', trim: '#19c8e0', glow: '#19e3f2', shoe: '#1a1a22', shoeAccent: '#19e3f2', eye: '#2a1a10', hair: 'curls', puff: 1.15, beard: 'goatee' },
    moneybagyo: { skin: '#5e3c28', trim: 'gold',    glow: '#d4af61', shoe: '#1a1a22', shoeAccent: '#ebe6da', eye: '#2a1a10', hair: 'curls', puff: 1.0 },
    scouty:     { skin: '#5e3c28', trim: '#a8329a', glow: '#e83fa8', shoe: '#3a1f4a', shoeAccent: '#e83fa8', eye: '#2a1a10', hair: 'curls', puff: 0.95 },
  };

  V.makeCharacter = (who) => {
    const g = new THREE.Group();
    const add = (geo, m, x, y, z, rot, scale) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rot) o.rotation.set(...rot); if (scale) o.scale.set(...scale); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
    const cap = (r, len, m, x, y, z, rot, scale) => add(new THREE.CapsuleGeometry(r, len, 8, 16), m, x, y, z, rot, scale);
    const sph = (r, m, x, y, z, scale) => add(new THREE.SphereGeometry(r, 24, 18), m, x, y, z, null, scale);
    const bx = (w, h, d, m, x, y, z, rot) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, rot);
    const tor = (r, t, m, x, y, z, rot, arc = Math.PI * 2) => add(new THREE.TorusGeometry(r, t, 10, 32, arc), m, x, y, z, rot);

    const L = V.LOOKS[who] || V.LOOKS.spike;
    const S = who === 'sammie';
    const skin = mat(L.skin, { r: 0.6 });
    const black = mat('#15151a', { r: 0.6 }), black2 = mat('#1f1f26', { r: 0.75 });
    const trim = L.trim === 'gold' ? GOLD : mat(L.trim, { r: 0.45 });
    const trimGlow = glow(L.glow, 1.1);

    // Sneakers.
    [-0.13, 0.13].forEach((x) => {
      bx(0.2, 0.05, 0.38, mat('#ebe6da', { r: 0.5 }), x, 0.025, 0.05);
      add(new THREE.BoxGeometry(0.19, 0.11, 0.36), mat(L.shoe, { r: 0.5 }), x, 0.1, 0.05);
      sph(0.095, mat(S ? '#ebe6da' : '#ebe6da', { r: 0.5 }), x, 0.1, 0.2, [1, 0.75, 1]);
      bx(0.2, 0.035, 0.12, trim, x, 0.13, -0.02); bx(0.1, 0.02, 0.14, mat(L.shoeAccent, { r: 0.4 }), x, 0.165, 0.1);
    });
    // Cargo trousers.
    [-0.13, 0.13].forEach((x, i) => {
      cap(0.115, 0.5, black2, x, 0.48, 0, null, [1, 1, 1.05]);
      bx(0.07, 0.2, 0.17, black, x + (i ? 0.1 : -0.1), 0.52, 0.0); bx(0.075, 0.03, 0.18, trim, x + (i ? 0.1 : -0.1), 0.61, 0.0);
      bx(0.24, 0.05, 0.25, black, x, 0.2, 0); // gathered cuff
      if (!S) bx(0.012, 0.5, 0.03, trim, x + (i ? 0.118 : -0.118), 0.5, -0.06);
    });
    bx(0.5, 0.2, 0.3, black2, 0, 0.84, 0);
    bx(0.5, 0.05, 0.31, mat('#101014', { r: 0.4 }), 0, 0.93, 0); bx(0.07, 0.06, 0.02, GOLD, 0, 0.93, 0.16);
    if (!S) { bx(0.012, 0.22, 0.012, mat('#ebe6da'), -0.03, 0.8, 0.16); bx(0.012, 0.22, 0.012, mat('#ebe6da'), 0.03, 0.8, 0.16); }
    // Body: skin at the waist for Sammie's crop top, tee for Spike.
    cap(0.19, 0.3, S ? skin : black, 0, 1.14, 0, null, [1, 1, 0.72]);
    cap(0.2, 0.12, black, 0, 1.25, 0.005, null, [1, 1, 0.76]);
    // Jacket: two open panels, back, collar and shoulders.
    [-1, 1].forEach((s) => {
      cap(0.13, 0.26, black2, s * 0.13, 1.17, 0.02, null, [1, 1, 1.15]);
      bx(0.02, 0.44, 0.02, trim, s * 0.062, 1.17, 0.168);
      sph(0.115, black2, s * 0.27, 1.36, 0, [1.1, 0.95, 1.1]);
      bx(0.1, 0.09, 0.03, trim, s * 0.31, 1.3, 0.09); bx(0.1, 0.025, 0.032, S ? GOLD : mat('#15151a'), s * 0.31, 1.25, 0.09);
      // Arms bent, hands in pockets.
      cap(0.078, 0.2, black2, s * 0.325, 1.19, 0, [0, 0, s * 0.18]); cap(0.07, 0.2, black2, s * 0.335, 0.98, 0.05, [-0.5, 0, s * -0.12]);
      bx(0.15, 0.035, 0.15, trim, s * 0.332, 0.915, 0.095, [-0.5, 0, 0]);
      sph(0.06, skin, s * 0.31, 0.88, 0.13);
    });
    cap(0.215, 0.3, black2, 0, 1.15, -0.03, null, [1.02, 1, 0.62]);
    bx(0.42, 0.03, 0.27, trim, 0, 0.975, -0.01);
    tor(0.13, 0.05, S ? mat('#2a2a33', { r: 0.95 }) : black2, 0, 1.43, -0.02, [Math.PI / 2 - 0.25, 0, 0]);
    if (S) { bx(0.2, 0.05, 0.02, GOLD, 0, 1.36, -0.165); bx(0.2, 0.02, 0.02, trim, 0, 1.3, -0.165); }
    else { bx(0.17, 0.17, 0.02, trim, 0, 1.18, -0.168); bx(0.09, 0.09, 0.025, mat('#15151a'), 0, 1.18, -0.17, [0, 0, Math.PI / 4]); sph(0.13, black2, 0, 1.42, -0.15, [1.2, 0.7, 0.7]); }
    // Neck, chain.
    add(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 16), skin, 0, 1.47, 0);
    if (L.chain) tor(0.105, 0.012, GOLD, 0, 1.4, 0.07, [Math.PI / 2 - 0.75, 0, 0]);
    if (!L.chain) {} else if (!S) bx(0.04, 0.05, 0.015, GOLD, 0, 1.3, 0.158); else tor(0.085, 0.01, mat('#c9ccd4', { r: 0.2, m: 1 }), 0, 1.43, 0.06, [Math.PI / 2 - 0.6, 0, 0]);
    // Head and face.
    const HY = 1.74;
    sph(0.25, skin, 0, HY, 0, [0.95, 1.04, 0.95]);
    [-1, 1].forEach((s) => {
      sph(0.045, mat('#f4f1ea', { r: 0.3 }), s * 0.092, HY + 0.02, 0.2, [1, 0.8, 0.5]);
      sph(0.026, mat(L.eye, { r: 0.2 }), s * 0.092, HY + 0.02, 0.222, [1, 1, 0.5]); sph(0.012, mat('#050506', { r: 0.2 }), s * 0.092, HY + 0.02, 0.234, [1, 1, 0.5]);
      bx(0.085, S ? 0.014 : 0.022, 0.02, mat(S ? '#8a6a3a' : '#1c120c'), s * 0.092, HY + (S ? 0.1 : 0.09), 0.215, [0, 0, s * (S ? -0.04 : 0.1)]);
      if (S) bx(0.095, 0.012, 0.02, mat('#1c120c'), s * 0.098, HY + 0.052, 0.218, [0, 0, s * 0.22]);
      sph(0.04, skin, s * 0.235, HY - 0.01, 0, [0.5, 1, 0.8]);
      if (S) tor(0.055, 0.009, GOLD, s * 0.245, HY - 0.09, 0, [0, Math.PI / 2, 0]);
    });
    sph(0.03, skin, 0, HY - 0.035, 0.235, [1, 0.9, 0.8]);
    if (S) { tor(0.05, 0.014, mat('#d9537a', { r: 0.4 }), 0, HY - 0.085, 0.208, [0, 0, 0], Math.PI).rotation.z = Math.PI; } else bx(0.1, 0.016, 0.02, mat('#3a2018', { r: 0.4 }), 0, HY - 0.105, 0.212);

    if (S) {
      // Hair: swept-back blonde with a high, very long ponytail and a pink scrunchie.
      const hair = mat('#e3b96a', { r: 0.55 }), hairDark = mat('#b98a45', { r: 0.6 });
      add(new THREE.SphereGeometry(0.262, 24, 18, 0, Math.PI * 2, 0, 1.75), hair, 0, HY + 0.012, -0.022, [-0.42, 0, 0], [0.97, 1.04, 0.98]);
      for (let i = -3; i <= 3; i += 1) cap(0.012, 0.36, hairDark, i * 0.055, HY + 0.2 - Math.abs(i) * 0.012, -0.03, [0.95, 0, 0]);
      tor(0.075, 0.035, mat('#ff5fa8', { r: 0.8 }), 0, HY + 0.265, -0.115, [Math.PI / 2 - 0.5, 0, 0]);
      const pts = [[0, 0.25, -0.2, 0.1], [0, 0.22, -0.33, 0.125], [0, 0.12, -0.43, 0.135], [0, 0.02, -0.47, 0.13], [0, -0.2, -0.46, 0.12], [0, -0.42, -0.42, 0.11], [0, -0.62, -0.4, 0.095], [0, -0.8, -0.4, 0.075], [0, -0.94, -0.42, 0.05]];
      pts.forEach(([x, y, z, r], i) => { sph(r, hair, x, HY + y, z, [1.05, 1.25, 0.85]); if (i > 1) [-1, 1].forEach((s) => sph(r * 0.55, hairDark, s * r * 0.75, HY + y - 0.04, z + 0.02 * s, [0.8, 1.6, 0.8])); });
      // Purple pouch on the hip and a belt chain.
      bx(0.13, 0.15, 0.08, trim, -0.26, 0.74, 0.08); bx(0.13, 0.05, 0.085, mat('#6a3ab0'), -0.26, 0.79, 0.08); bx(0.03, 0.03, 0.01, GOLD, -0.26, 0.76, 0.125);
      tor(0.12, 0.01, GOLD, 0.16, 0.86, 0.13, [0, 0, 0], Math.PI).rotation.z = Math.PI;
      bx(0.09, 0.012, 0.012, trimGlow, -0.31, 1.21, 0.108); bx(0.09, 0.012, 0.012, trimGlow, 0.31, 1.21, 0.108);
    } else if (L.hair === 'curls') {
      // Hair: big round curly puff (the crew art), built from clustered curls over a dark cap.
      const curl = mat('#17110d', { r: 0.95 }), curl2 = mat('#241a13', { r: 0.9 });
      add(new THREE.SphereGeometry(0.262, 24, 18, 0, Math.PI * 2, 0, 1.6), curl, 0, HY + 0.02, -0.02, [-0.25, 0, 0], [1, 1.05, 1]);
      let sd = who.length * 97 + 11; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
      const puff = L.puff || 1;
      for (let i = 0; i < 90; i += 1) {
        const th = rnd() * Math.PI * 2, ph = rnd() * 1.45;
        const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
        if (dir.z > 0.55 && dir.y < 0.55) continue; // keep the forehead and face clear
        const r = 0.255 + 0.06 * puff * (0.6 + rnd() * 0.4);
        sph(0.05 + rnd() * 0.03, i % 3 ? curl : curl2, dir.x * r * 1.05, HY + 0.07 + dir.y * r * 0.95, -0.03 + dir.z * r);
      }
      const beard = mat('#1c120c', { r: 0.95 });
      if (L.beard === 'goatee') { sph(0.045, beard, 0, HY - 0.16, 0.2, [1, 1.1, 0.7]); bx(0.11, 0.018, 0.02, beard, 0, HY - 0.075, 0.222); }
      if (L.stud) sph(0.014, mat('#e8f6ff', { r: 0.1, m: 0.9 }), -0.245, HY - 0.07, 0);
      if (L.headset) { tor(0.27, 0.012, mat('#2a2a33'), 0, HY + 0.02, 0, [0, Math.PI / 2, 0], Math.PI); sph(0.035, trimGlow, 0.25, HY - 0.02, 0.02); }
      bx(0.09, 0.012, 0.012, trimGlow, -0.31, 1.21, 0.108); bx(0.09, 0.012, 0.012, trimGlow, 0.31, 1.21, 0.108);
    } else {
      // Hair: short dark sides with gold-tipped locs on top; full beard.
      const root = mat('#2a1c12', { r: 0.9 }), tip = mat('#d9b25a', { r: 0.6 }), tip2 = mat('#b98a3a', { r: 0.6 });
      add(new THREE.SphereGeometry(0.256, 24, 18, 0, Math.PI * 2, 0, 1.5), root, 0, HY + 0.012, -0.02, [-0.3, 0, 0], [0.96, 1.03, 0.97]);
      let sd = 7; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
      for (let i = 0; i < 54; i += 1) {
        const th = rnd() * Math.PI * 2, ph = 0.15 + rnd() * 0.95; const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th) - 0.06).normalize();
        const droop = new THREE.Vector3(dir.x * 1.25, dir.y - 0.25 - ph * 0.35, dir.z * 1.25).normalize(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), droop);
        const base = new THREE.Vector3(0, HY + 0.03, -0.02).addScaledVector(dir, 0.235); const len = 0.11 + rnd() * 0.07;
        const a = cap(0.026, len * 0.5, root, base.x + droop.x * len * 0.3, base.y + droop.y * len * 0.3, base.z + droop.z * len * 0.3); a.quaternion.copy(q);
        const b = cap(0.027, len * 0.6, i % 3 ? tip : tip2, base.x + droop.x * len * 0.95, base.y + droop.y * len * 0.95, base.z + droop.z * len * 0.95); b.quaternion.copy(q);
      }
      const beard = mat('#1c120c', { r: 0.95 });
      tor(0.185, 0.05, beard, 0, HY - 0.075, 0.03, [Math.PI / 2 + 0.25, 0, 0], Math.PI).rotation.z = Math.PI; sph(0.09, beard, 0, HY - 0.19, 0.14, [1.2, 0.8, 0.8]);
      bx(0.14, 0.02, 0.02, beard, 0, HY - 0.075, 0.214);
      sph(0.012, mat('#ebe6da', { r: 0.2, m: 0.8 }), -0.245, HY - 0.07, 0);
      bx(0.09, 0.012, 0.012, trimGlow, -0.31, 1.21, 0.108); bx(0.09, 0.012, 0.012, trimGlow, 0.31, 1.21, 0.108);
    }
    return g;
  };
  V.CHARACTERS = {
    spike: { name: 'SpikeDaDon', role: 'Creative Director' }, sammie: { name: 'Sammie J', role: 'Chief of Staff' },
    malik: { name: 'Malik', role: 'Outreach & Inbox' }, claudy: { name: 'Claudy B', role: 'Software Developer' },
    moneybagyo: { name: 'Moneybagyo', role: 'Finance Lead' }, scouty: { name: 'Scouty To Hotty', role: 'Research & Intel' },
  };
})();
