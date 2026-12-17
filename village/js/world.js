// world.js — draws the angled (isometric) town, its traffic and robots, and runs the camera.
// Buildings with art listed in buildings.js use real pictures from assets/buildings; the rest are drawn by code.

(() => {
  const { N, PALETTE: P, ISO } = Village;
  const {
    proj, rotPoint, rotBox, rotDir, visibleSides, shade, rect, fillPoly, line, box,
    faceRect, faceImage, faceBitmap, groundPoly, SYMBOLS, ONI,
  } = ISO;

  const makeRng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const withAlpha = (ctx, a, fn) => { ctx.save(); ctx.globalAlpha = a; fn(); ctx.restore(); };

  // ---------- state ----------
  const state = {
    rotation: 0,
    seasonChoice: 'auto',
    mode: 'town',
    hovered: null,
    selected: null,
    interior: null,
    version: 0, // bumps whenever signs or season change, so drawings refresh
  };

  // ---------- seasons, events and signs ----------
  const today = () => new Date();
  const mmdd = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todaysEvent = () => Village.EVENTS.find((e) => e.date === mmdd(today())) || null;
  const season = () => (state.seasonChoice === 'auto' ? Village.seasonForMonth(today().getMonth() + 1) : state.seasonChoice);

  const SAVE_KEY = 'aiVillageSigns';
  const loadSaved = () => {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { return {}; }
  };
  let saved = loadSaved();

  const signFor = (id) => {
    const s = season();
    const ev = todaysEvent();
    return {
      ...(Village.SIGNS[id] || { symbol: 'star', color: P.cyan }),
      ...((Village.SEASONS[s].signs || {})[id] || {}),
      ...((ev && ev.signs && ev.signs[id]) || {}),
      ...((saved.all && saved.all[id]) || {}),
      ...((saved[s] && saved[s][id]) || {}),
    };
  };

  const saveSign = (id, changes, scope) => {
    saved[scope] = saved[scope] || {};
    saved[scope][id] = { ...(saved[scope][id] || {}), ...changes };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch (e) { /* storage full or blocked */ }
    refresh();
  };
  const resetSign = (id) => {
    Object.keys(saved).forEach((k) => { if (saved[k]) delete saved[k][id]; });
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ }
    refresh();
  };

  // Pictures for signs and windows load in the background, then the town redraws.
  const images = new Map();
  const getImage = (src) => {
    if (!src) return null;
    if (images.has(src)) {
      const img = images.get(src);
      return img.complete && img.naturalWidth ? img : null;
    }
    const img = new Image();
    img.onload = () => refresh();
    img.src = src;
    images.set(src, img);
    return null;
  };

  // ---------- real building art ----------
  // Which picture to show depends on which wall faces the lower left after a spin.
  const VIEWS = ['front', 'right', 'back', 'left'];
  const artSrc = (b, view) => `assets/buildings/${b.id}-${view}.png`;
  const artFor = (b) => {
    if (!b.art) return null;
    const leftSide = (4 - state.rotation) % 4;
    let view = VIEWS[(leftSide - b.doorSide + 4) % 4];
    // No picture for this side yet? Borrow the opposite side's picture so the building never turns into a plain box.
    if (!b.art.includes(view)) view = VIEWS[(VIEWS.indexOf(view) + 2) % 4];
    if (!b.art.includes(view)) return null;
    const img = getImage(artSrc(b, view));
    return img ? { img, view, key: artSrc(b, view) } : null;
  };
  // Art is shrunk once per sharpness level and reused, so it stays crisp and fast.
  const artCache = new Map();
  const scaledArt = (sp, S) => {
    const key = `${sp.art.key}|${S}`;
    if (artCache.has(key)) return artCache.get(key);
    const c = document.createElement('canvas');
    c.width = sp.w * S;
    c.height = sp.h * S;
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(sp.art.img, 0, 0, c.width, c.height);
    artCache.set(key, c);
    return c;
  };

  // ---------- background towers get random looks ----------
  const towerRng = makeRng(77);
  const towerWalls = ['#262329', '#22252b', '#2a2524', '#24212d', '#1f2427'];
  const neons = [P.cyan, P.magenta, P.purpleLight, P.goldLight];
  const symbolNames = ['star', 'bolt', 'heart', 'code', 'emblem'];
  Village.towers.forEach((t, i) => {
    const wall = towerWalls[i % towerWalls.length];
    Object.assign(t, {
      id: `tower${i}`, filler: true, wall, roof: shade(wall, 0.12),
      glow: neons[Math.floor(towerRng() * 4)], glow2: neons[Math.floor(towerRng() * 4)],
      neon: neons[i % 4], doorSide: Math.floor(towerRng() * 4),
      billboard: { side: Math.floor(towerRng() * 4), symbol: symbolNames[i % symbolNames.length], color: neons[(i + 1) % 4] },
      props: [['vents', 0.3, 0.3], [towerRng() < 0.5 ? 'dish' : 'antenna', 0.7, 0.3], [i % 2 ? 'tank' : 'vents', 0.25, 0.7]],
      vsign: { side: Math.floor(towerRng() * 4), text: Village.VERTICAL_SIGNS[i % Village.VERTICAL_SIGNS.length], color: neons[(i + 2) % 4] },
      escape: Math.floor(towerRng() * 4),
      ad: t.w >= 3 ? i : undefined,
      extra: 44,
    });
    if (i % 3 !== 2 && t.w >= 4) t.tier = { inset: 0.7, h: 12 + (i % 4) * 5 };
  });

  // ---------- building drawing ----------
  const rotFrac = (fx, fy, r) => {
    let x = fx, y = fy;
    for (let i = 0; i < r; i += 1) { const nx = y; y = 1 - x; x = nx; }
    return [x, y];
  };

  const drawRoofProp = (ctx, kind, x, y, z, rng) => {
    const dark = '#141418';
    switch (kind) {
      case 'vents':
        box(ctx, x - 0.35, y - 0.3, 0.7, 0.6, z, 6, { top: '#5a5662', left: '#4b4752', right: '#37343d' });
        break;
      case 'dish': {
        box(ctx, x - 0.08, y - 0.08, 0.16, 0.16, z, 6, { top: '#55515e', left: '#55515e', right: '#3d3a44' }, null);
        const c = proj(x, y, z + 10);
        for (let dy = -5; dy <= 5; dy += 1) {
          const dx = Math.floor(Math.sqrt(25 - dy * dy) * 1.6);
          rect(ctx, c.x - dx, c.y + dy * 0.6, dx * 2, 1, dy < -1 ? '#c4bfcc' : '#8a8494');
        }
        rect(ctx, c.x - 1, c.y - 1, 2, 2, '#4a4652');
        break;
      }
      case 'antenna': {
        const a = proj(x, y, z), b = proj(x, y, z + 24);
        line(ctx, a, b, '#77727f');
        line(ctx, proj(x - 0.2, y, z + 16), proj(x + 0.2, y, z + 16), '#77727f');
        rect(ctx, b.x - 1, b.y - 2, 2, 2, P.magenta);
        withAlpha(ctx, 0.25, () => rect(ctx, b.x - 3, b.y - 4, 6, 6, P.magenta));
        break;
      }
      case 'dome': {
        const c = proj(x, y, z + 6);
        for (let dy = -12; dy <= 0; dy += 1) {
          const dx = Math.floor(Math.sqrt(144 - dy * dy) * 1.5);
          rect(ctx, c.x - dx, c.y + dy, dx * 2, 1, dy < -8 ? '#b3adbd' : dy < -4 ? '#8a8496' : '#6f6a7a');
        }
        rect(ctx, c.x - 18, c.y, 36, 1, P.cyan);
        withAlpha(ctx, 0.3, () => rect(ctx, c.x - 18, c.y - 1, 36, 3, P.cyan));
        break;
      }
      case 'garden':
        box(ctx, x - 0.6, y - 0.4, 1.2, 0.8, z, 3, { top: '#2c4a33', left: '#3b2f28', right: '#2b221d' });
        for (let i = 0; i < 5; i += 1) {
          const p = proj(x - 0.45 + i * 0.22, y - 0.1 + (i % 2) * 0.2, z + 5);
          rect(ctx, p.x - 2, p.y - 2, 4, 3, i % 2 ? '#3a6040' : '#5c8a52');
        }
        break;
      case 'speakers':
        box(ctx, x - 0.3, y - 0.25, 0.6, 0.5, z, 14, { top: '#2a2830', left: '#1d1b20', right: '#151418' });
        [5, 10].forEach((v) => { const p = proj(x - 0.05, y + 0.25, z + 14 - v); rect(ctx, p.x - 2, p.y - 1, 4, 3, '#3b3742'); rect(ctx, p.x - 1, p.y, 1, 1, P.gold); });
        break;
      case 'servers':
        for (let i = 0; i < 3; i += 1) {
          const f = box(ctx, x - 0.6 + i * 0.4, y - 0.2, 0.3, 0.4, z, 12, { top: '#2a333a', left: '#1d2226', right: '#15191c' });
          for (let v = 2; v < 11; v += 3) faceRect(ctx, f.left, 1 + (v % 2), v, 1, 1, rng() < 0.7 ? P.cyan : P.magenta);
        }
        break;
      case 'tank': {
        [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(([dx, dy]) => { const a = proj(x + dx, y + dy, z); rect(ctx, a.x, a.y - 8, 1, 8, '#3e3b45'); });
        box(ctx, x - 0.4, y - 0.4, 0.8, 0.8, z + 8, 12, { top: '#6a4a36', left: '#7a5540', right: '#4a3226' });
        const tp = proj(x, y, z + 20);
        rect(ctx, tp.x - 5, tp.y - 9, 10, 2, '#4a3226');
        rect(ctx, tp.x - 2, tp.y - 12, 4, 3, '#4a3226');
        break;
      }
      case 'solar':
        box(ctx, x - 0.7, y - 0.45, 1.4, 0.9, z + 2, 1, { top: '#22264a', left: '#3a3d5a', right: '#2a2d48' });
        break;
      default:
        break;
    }
    return dark;
  };

  const paintFace = (ctx, face, b, side, rng, sign) => {
    const { w, h } = face;
    const wallBase = b.wall;
    // Panel seams and grit.
    for (let u = 12; u < w; u += 16) faceRect(ctx, face, u, 0, 1, h, shade(wallBase, -0.4));
    for (let i = 0; i < (w * h) / 60; i += 1) faceRect(ctx, face, Math.floor(rng() * w), Math.floor(rng() * h), 1, 1, shade(wallBase, 0.1));
    // Brick band and dark base.
    faceRect(ctx, face, 0, h - 7, w, 5, P.brick);
    for (let u = 0; u < w; u += 5) faceRect(ctx, face, u, h - 7 + ((u / 5) % 2 ? 2 : 0), 1, 3, shade(P.brick, -0.4));
    faceRect(ctx, face, 0, h - 2, w, 2, shade(wallBase, -0.5));

    const isDoor = side === b.doorSide && !b.noDoor;
    const isMural = b.mural === side;

    // Windows.
    const topRows = h - (isDoor ? 34 : 18);
    for (let v = 7; v + 9 < topRows; v += 13) {
      for (let u = 9; u + 7 < w - 4; u += 11) {
        if (isDoor && v + 9 > h - 46 && Math.abs(u + 3 - w / 2) < 18) continue;
        const lit = rng() < 0.8;
        const col = rng() < 0.3 ? b.glow2 : b.glow;
        faceRect(ctx, face, u, v, 7, 9, P.obsidian);
        faceRect(ctx, face, u + 1, v + 1, 5, 7, lit ? col : '#18181d');
        if (lit) {
          faceRect(ctx, face, u + 1, v + 1, 5, 1, shade(col, 0.45));
          faceRect(ctx, face, u + 3, v + 1, 1, 7, shade(col, -0.35));
        }
      }
    }

    // Neon corner strip.
    faceRect(ctx, face, 3, 5, 2, h - 14, b.neon);
    withAlpha(ctx, 0.22, () => faceRect(ctx, face, 1, 5, 6, h - 14, b.neon));

    // Tall narrow sign read top to bottom, and a fire escape.
    if (b.vsign && b.vsign.side === side && w >= 40 && h >= 40) {
      const len = Math.min([...b.vsign.text].length, Math.floor((h - 26) / 8));
      const su = w - 15;
      faceRect(ctx, face, su - 1, 7, 12, len * 8 + 5, b.vsign.color);
      faceRect(ctx, face, su, 8, 10, len * 8 + 3, '#0b0b0e');
      faceText(ctx, face, [...b.vsign.text].slice(0, len).join(''), su + 5, 10, 7, b.vsign.color, true);
    }
    if (b.escape === side && b.filler && w >= 48 && !b.garage) {
      for (let v = 18, k = 0; v < h - 14; v += 13, k += 1) {
        faceRect(ctx, face, 8, v, 18, 1, '#6a6673');
        faceRect(ctx, face, 8, v - 5, 1, 5, '#55515e');
        faceRect(ctx, face, 25, v - 5, 1, 5, '#55515e');
        faceRect(ctx, face, 8, v - 5, 18, 1, '#55515e');
        faceRect(ctx, face, k % 2 ? 11 : 21, v, 2, 13, '#3e3b45');
      }
    }
    // Background tower billboards.
    if (false && b.billboard) {
      const bw = 18, bh = 30, bu = w - bw - 8, bv = 10;
      faceRect(ctx, face, bu - 1, bv - 1, bw + 2, bh + 2, b.billboard.color);
      faceRect(ctx, face, bu, bv, bw, bh, P.obsidian);
      faceBitmap(ctx, face, SYMBOLS[b.billboard.symbol], bu + 4, bv + 10, 1, { x: b.billboard.color });
      withAlpha(ctx, 0.15, () => faceRect(ctx, face, bu - 3, bv - 3, bw + 6, bh + 6, b.billboard.color));
    }

    if (isMural && w >= 48) {
      const mu = Math.round(w / 2 - 22), mv = Math.max(4, Math.round(h / 2 - 22));
      faceRect(ctx, face, mu - 3, mv - 3, 50, 46, shade(P.brick, -0.15));
      faceBitmap(ctx, face, ONI, mu, mv, 4, { g: '#3fae5a', d: '#22663a', o: '#E2A04F', k: P.obsidian, w: P.bone });
    }

    if (b.garage && side === b.doorSide) {
      const du = Math.round(w / 2 - 20);
      faceRect(ctx, face, du - 2, h - 26, 44, 24, '#4a443b');
      for (let v = h - 24; v < h - 2; v += 3) faceRect(ctx, face, du, v, 40, 1, '#2a2620');
      for (let u = 0; u < 44; u += 8) faceRect(ctx, face, du - 2 + u, h - 28, 4, 2, P.goldLight);
      return;
    }

    if (!isDoor) return;

    // Door with a gold frame and a little awning.
    const du = Math.round(w / 2 - 6);
    faceRect(ctx, face, du - 2, h - 19, 16, 17, P.gold);
    faceRect(ctx, face, du, h - 17, 12, 15, b.doorGlow);
    faceRect(ctx, face, du, h - 17, 12, 2, shade(P.gold, 0.5));
    faceRect(ctx, face, du + 6, h - 17, 1, 15, shade(P.gold, -0.4));
    faceRect(ctx, face, du - 6, h - 23, 24, 3, shade(wallBase, -0.2));
    faceRect(ctx, face, du - 6, h - 23, 24, 1, P.gold);
    withAlpha(ctx, 0.2, () => faceRect(ctx, face, du - 4, h - 19, 20, 20, b.doorGlow));

    if (b.filler) return;

    // Store display windows (or a custom window picture).
    if (b.store) {
      const winImg = getImage(sign.windowImage);
      [[du - 30, 0], [du + 18, 1]].forEach(([u, k]) => {
        faceRect(ctx, face, u - 1, h - 22, 26, 18, P.obsidian);
        if (winImg) faceImage(ctx, face, winImg, u, h - 21, 24, 16);
        else {
          faceRect(ctx, face, u, h - 21, 24, 16, '#d9d0bf');
          [4, 12, 19].forEach((m, j) => {
            const c = [P.obsidian, '#3fae5a', P.gold][(j + k) % 3];
            faceRect(ctx, face, u + m, h - 18, 3, 3, '#a59d8f');
            faceRect(ctx, face, u + m - 1, h - 15, 5, 7, c);
            faceRect(ctx, face, u + m, h - 8, 3, 3, '#2a2830');
          });
        }
        withAlpha(ctx, 0.15, () => faceRect(ctx, face, u - 2, h - 24, 28, 22, sign.color));
      });
    }

    // The sign panel above the door: a picture if one is set, otherwise a glowing symbol.
    const sw = 26, sh = 16;
    const su = Math.round(w / 2 - sw / 2), sv = Math.max(3, h - 44);
    faceRect(ctx, face, su - 1, sv - 1, sw + 2, sh + 2, sign.color);
    faceRect(ctx, face, su, sv, sw, sh, P.obsidian);
    const img = getImage(sign.image);
    if (img) faceImage(ctx, face, img, su + 1, sv + 1, sw - 2, sh - 2);
    else {
      const bmp = SYMBOLS[sign.symbol] || SYMBOLS.star;
      faceBitmap(ctx, face, bmp, Math.round(su + sw / 2 - bmp[0].length / 2), Math.round(sv + sh / 2 - bmp.length / 2), 1, { x: sign.color });
    }
    withAlpha(ctx, 0.18, () => faceRect(ctx, face, su - 4, sv - 4, sw + 8, sh + 8, sign.color));
  };

  // Text on a wall, slanted to match the wall. Used for billboards and tall signs.
  const FONT = '"Arial Black", "Noto Sans JP", "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", sans-serif';
  const faceText = (ctx, face, text, u, v, size, color, vertical, maxW) => {
    if (!face.w) return;
    ctx.save();
    ctx.transform(face.m[0], face.m[1], 0, face.m[3], face.m[4], face.m[5]);
    ctx.translate(u, v);
    ctx.font = `bold ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    if (vertical) [...text].forEach((ch, i) => ctx.fillText(ch, 0, i * (size + 1), size + 1));
    else ctx.fillText(text, 0, 0, maxW);
    ctx.restore();
  };
  const faceDisc = (ctx, face, cu, cv, rad, color) => {
    for (let du = -rad; du <= rad; du += 1) {
      const hh = Math.floor(Math.sqrt(rad * rad - du * du));
      faceRect(ctx, face, cu + du, cv - hh, 1, hh * 2 + 1, color);
    }
  };
  // A rooftop billboard on legs. It always faces the viewer.
  const drawBillboard = (ctx, rb, topZ, ad) => {
    const c = proj(rb.x + rb.w / 2, rb.y + rb.d / 2, topZ);
    const bw = Math.round(Math.min(rb.w - 0.4, 3.4) * 15), bh = 26;
    const x0 = Math.round(c.x - bw / 2), y0 = Math.round(c.y - 8 - bh);
    rect(ctx, x0 + 4, y0 + bh, 2, 8, '#55515e');
    rect(ctx, x0 + bw - 6, y0 + bh, 2, 8, '#55515e');
    rect(ctx, x0 - 1, y0 - 1, bw + 2, bh + 2, ad.color);
    rect(ctx, x0, y0, bw, bh, '#0b0b0e');
    const n = ad.lines.length;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ad.lines.forEach((ln, i) => {
      ctx.font = `bold ${n === 1 ? 11 : 9}px ${FONT}`;
      ctx.fillStyle = i === 0 ? ad.color : P.bone;
      ctx.fillText(ln, x0 + bw / 2, y0 + (n === 1 ? 7 : 3 + i * 11), bw - 6);
    });
    ctx.restore();
    withAlpha(ctx, 0.1, () => rect(ctx, x0 - 3, y0 - 3, bw + 6, bh + 6, ad.color));
  };

  // ---------- original building shapes (drawn by code, correct from every side) ----------
  const shapeDoor = (ctx, face, color) => {
    const du = Math.round(face.w / 2 - 6);
    faceRect(ctx, face, du - 2, face.h - 19, 16, 19, P.gold);
    faceRect(ctx, face, du, face.h - 17, 12, 17, color);
    faceRect(ctx, face, du + 6, face.h - 17, 1, 17, P.obsidian);
  };
  const SHAPES = {
    // Finance Office: a black-and-gold vault with a round vault door and coin stacks on the roof.
    vault: (ctx, b, rb, sides, rngFor) => {
      const wall = '#1c1b1f';
      const f = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: '#2a2622', left: wall, right: shade(wall, -0.3) });
      f.faces.forEach((face) => {
        const rng = rngFor(face.side);
        const side = face.side;
        faceRect(ctx, face, 0, 0, face.w, 4, P.gold);
        faceRect(ctx, face, 0, 4, face.w, 1, shade(P.gold, -0.4));
        faceRect(ctx, face, 0, face.h - 7, face.w, 7, P.gold);
        faceRect(ctx, face, 0, face.h - 7, face.w, 1, P.goldLight);
        for (let u = 5; u < face.w; u += 16) faceRect(ctx, face, u, 5, 3, face.h - 12, '#2e2c33');
        if (side === b.doorSide) {
          const cu = Math.round(face.w / 2), cv = face.h - 27;
          faceDisc(ctx, face, cu, cv, 19, P.gold);
          faceDisc(ctx, face, cu, cv, 16, '#4a3f2c');
          faceDisc(ctx, face, cu, cv, 13, P.goldLight);
          faceDisc(ctx, face, cu, cv, 5, '#4a3f2c');
          [[-9, 0], [9, 0], [0, -9], [0, 9]].forEach(([a, c2]) => faceRect(ctx, face, cu + a - 1, cv + c2 - 1, 3, 3, '#4a3f2c'));
        } else {
          for (let u = 12; u + 8 < face.w; u += 16) {
            faceRect(ctx, face, u, 14, 8, 16, P.obsidian);
            faceRect(ctx, face, u + 1, 15, 6, 14, P.goldLight);
            [2, 4, 6].forEach((q) => faceRect(ctx, face, u + q, 15, 1, 14, P.obsidian));
          }
        }
      });
      box(ctx, rb.x + 1.2, rb.y + 1.2, rb.w - 2.4, rb.d - 2.4, b.h, 16, { top: '#2a2622', left: '#232126', right: '#17161a', edge: P.gold });
      [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].forEach(([fx, fy], i) => {
        const p = proj(rb.x + fx * rb.w, rb.y + fy * rb.d, b.h);
        for (let j = 0; j < 3 + (i % 2) * 2; j += 1) {
          rect(ctx, p.x - 6, p.y - 3 - j * 3, 12, 3, shade(P.gold, -0.35));
          rect(ctx, p.x - 6, p.y - 4 - j * 3, 12, 2, P.goldLight);
        }
      });
    },
    // Newsroom: a wall of screens, a news ticker band, a globe hologram and a broadcast mast.
    newsroom: (ctx, b, rb, sides, rngFor) => {
      const wall = '#1d1a2b';
      const f = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: '#2a2640', left: wall, right: shade(wall, -0.3) });
      f.faces.forEach((face) => {
        const rng = rngFor(face.side);
        const side = face.side;
        for (let v = 6; v + 10 < face.h - 28; v += 13) {
          for (let u = 5; u + 12 < face.w; u += 15) {
            const c = [P.cyan, P.purpleLight, P.magenta, '#7FEFFF'][Math.floor(rng() * 4)];
            faceRect(ctx, face, u, v, 12, 10, P.obsidian);
            faceRect(ctx, face, u + 1, v + 1, 10, 8, shade(c, -0.6));
            faceRect(ctx, face, u + 2, v + 2 + Math.floor(rng() * 2), 3 + Math.floor(rng() * 5), 1, c);
            faceRect(ctx, face, u + 2, v + 6, 6, 1, c);
          }
        }
        faceRect(ctx, face, 0, face.h - 26, face.w, 7, P.obsidian);
        for (let u = 2; u < face.w - 3; u += 5) faceRect(ctx, face, u, face.h - 24, 3, 3, rng() < 0.5 ? P.cyan : P.purpleLight);
        faceRect(ctx, face, 0, face.h - 4, face.w, 4, '#12101c');
        if (side === b.doorSide) shapeDoor(ctx, face, P.cyan);
      });
      const c = proj(rb.x + rb.w * 0.35, rb.y + rb.d * 0.55, b.h);
      rect(ctx, c.x - 5, c.y - 5, 11, 4, '#3a3842');
      for (let dy = -11; dy <= 11; dy += 1) {
        const dx = Math.floor(Math.sqrt(121 - dy * dy));
        if (dy % 4 === 0) rect(ctx, c.x - dx, c.y - 22 + dy, dx * 2, 1, shade(P.cyan, -0.5));
        rect(ctx, c.x - dx, c.y - 22 + dy, 1, 1, P.cyan);
        rect(ctx, c.x + dx, c.y - 22 + dy, 1, 1, P.cyan);
        rect(ctx, c.x - Math.floor(dx / 2), c.y - 22 + dy, 1, 1, shade(P.cyan, -0.3));
        rect(ctx, c.x + Math.floor(dx / 2), c.y - 22 + dy, 1, 1, shade(P.cyan, -0.3));
      }
      withAlpha(ctx, 0.12, () => rect(ctx, c.x - 14, c.y - 36, 28, 28, P.cyan));
      const m = proj(rb.x + rb.w * 0.78, rb.y + rb.d * 0.3, b.h);
      rect(ctx, m.x, m.y - 58, 1, 58, '#9aa3ab');
      [18, 32, 46].forEach((zz, i) => { const w2 = 9 - i * 3; rect(ctx, m.x - w2, m.y - zz, w2 * 2 + 1, 1, P.purpleLight); });
      rect(ctx, m.x - 1, m.y - 60, 3, 3, P.magenta);
    },
    // Maker Factory: a zigzag roof with glass, a loading dock, a conveyor window and smoking chimneys.
    factory: (ctx, b, rb, sides, rngFor) => {
      const wall = '#3a2c26';
      const f = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: '#2a2420', left: wall, right: shade(wall, -0.3) });
      f.faces.forEach((face) => {
        const rng = rngFor(face.side);
        const side = face.side;
        for (let u = 0; u < face.w; u += 6) faceRect(ctx, face, u, 0, 1, face.h, shade(wall, -0.25));
        faceRect(ctx, face, 0, face.h - 6, face.w, 6, P.brick);
        if (side === b.doorSide) {
          const du = Math.round(face.w / 2 - 18);
          faceRect(ctx, face, du - 2, face.h - 30, 40, 30, P.rust);
          faceRect(ctx, face, du, face.h - 28, 36, 28, '#4a443b');
          for (let v = face.h - 26; v < face.h - 2; v += 3) faceRect(ctx, face, du, v, 36, 1, '#2a2620');
          for (let u = 0; u < 40; u += 8) faceRect(ctx, face, du - 2 + u, face.h - 32, 4, 2, P.goldLight);
        } else {
          const wu = 8, ww = face.w - 16;
          faceRect(ctx, face, wu - 1, 10, ww + 2, 20, P.obsidian);
          faceRect(ctx, face, wu, 11, ww, 18, '#123038');
          faceRect(ctx, face, wu, 25, ww, 2, '#6a6672');
          for (let u = wu + 3; u + 6 < wu + ww; u += 11) faceRect(ctx, face, u, 19, 6, 6, [P.cyan, P.rust, P.goldLight][Math.floor(rng() * 3)]);
        }
      });
      const z = b.h, n = 3, tw = rb.w / n, th = 16;
      const parts = [];
      for (let i = 0; i < n; i += 1) {
        const xa = rb.x + i * tw, xb = xa + tw, ya = rb.y, yb = rb.y + rb.d;
        parts.push({ d: ISO.depth((xa + xb) / 2, (ya + yb) / 2) - 0.2, draw: () => fillPoly(ctx, [proj(xa, ya, z), proj(xb, ya, z + th), proj(xb, yb, z + th), proj(xa, yb, z)], '#55433a') });
        parts.push({ d: ISO.depth(xb, (ya + yb) / 2), draw: () => { fillPoly(ctx, [proj(xb, ya, z + th), proj(xb, yb, z + th), proj(xb, yb, z), proj(xb, ya, z)], '#1f6f7a'); line(ctx, proj(xb, ya, z + th), proj(xb, yb, z + th), P.cyan); } });
        parts.push({ d: ISO.depth((xa + xb) / 2, yb), draw: () => fillPoly(ctx, [proj(xa, yb, z), proj(xb, yb, z + th), proj(xb, yb, z)], wall) });
        parts.push({ d: ISO.depth((xa + xb) / 2, ya), draw: () => fillPoly(ctx, [proj(xa, ya, z), proj(xb, ya, z + th), proj(xb, ya, z)], shade(wall, -0.3)) });
      }
      parts.sort((a, b2) => a.d - b2.d).forEach((p) => p.draw());
      [[0.08, 0.1], [0.3, 0.05]].forEach(([fx, fy], i) => {
        box(ctx, rb.x + fx * rb.w, rb.y + fy * rb.d, 0.4, 0.4, z, 40 + i * 10, { top: '#2a2420', left: P.rust, right: shade(P.rust, -0.35) });
        const sp = proj(rb.x + fx * rb.w + 0.2, rb.y + fy * rb.d + 0.2, z + 44 + i * 10);
        withAlpha(ctx, 0.5, () => { rect(ctx, sp.x, sp.y - 4, 3, 2, P.bone); rect(ctx, sp.x + 2, sp.y - 9, 4, 3, P.bone); rect(ctx, sp.x + 5, sp.y - 15, 3, 2, P.bone); });
      });
    },
    // Trading Tower: a thin glass tower with a band of candlestick bars and a spire.
    tower: (ctx, b, rb, sides, rngFor) => {
      const glass = '#12303a';
      const f = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: '#1b2a30', left: glass, right: shade(glass, -0.3) });
      f.faces.forEach((face) => {
        const rng = rngFor(face.side);
        const bv = Math.round(face.h * 0.38);
        for (let v = 4; v + 6 < face.h - 22; v += 8) {
          if (v + 6 > bv - 2 && v < bv + 22) continue;
          for (let u = 3; u + 5 < face.w; u += 7) {
            const lit = rng() < 0.55;
            faceRect(ctx, face, u, v, 5, 6, lit ? (rng() < 0.5 ? '#3fd0c0' : '#7FD06A') : '#1a4450');
            if (lit) faceRect(ctx, face, u, v, 5, 1, '#c8fff4');
          }
        }
        faceRect(ctx, face, 0, bv, face.w, 20, P.obsidian);
        for (let u = 3; u + 3 < face.w; u += 6) {
          const up = rng() < 0.6;
          const hgt = 4 + Math.floor(rng() * 9);
          const top = bv + 3 + Math.floor(rng() * (14 - hgt));
          faceRect(ctx, face, u + 1, top - 2, 1, hgt + 4, up ? '#7FD06A' : P.magenta);
          faceRect(ctx, face, u, top, 3, hgt, up ? '#7FD06A' : P.magenta);
        }
        faceRect(ctx, face, 0, bv - 1, face.w, 1, '#7FD06A');
        faceRect(ctx, face, 0, bv + 20, face.w, 1, P.magenta);
        faceRect(ctx, face, 0, face.h - 4, face.w, 4, '#0c1d23');
        if (face.side === b.doorSide) shapeDoor(ctx, face, '#7FD06A');
      });
      box(ctx, rb.x + 0.5, rb.y + 0.5, rb.w - 1, rb.d - 1, b.h, 10, { top: '#22363d', left: '#1d4a55', right: '#143640' });
      const c = proj(rb.x + rb.w / 2, rb.y + rb.d / 2, b.h + 10);
      rect(ctx, c.x - 1, c.y - 16, 3, 16, '#6a6672');
      rect(ctx, c.x, c.y - 44, 1, 44, '#9aa3ab');
      rect(ctx, c.x - 1, c.y - 46, 3, 3, P.magenta);
      withAlpha(ctx, 0.25, () => rect(ctx, c.x - 4, c.y - 49, 9, 9, P.magenta));
    },
    // The Home: the only pitched roof in town, with warm windows and string lights.
    home: (ctx, b, rb, sides, rngFor) => {
      const wall = '#6b4638';
      const f = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: '#3a2a22', left: wall, right: shade(wall, -0.3) });
      f.faces.forEach((face) => {
        const rng = rngFor(face.side);
        const side = face.side;
        faceRect(ctx, face, 0, face.h - 5, face.w, 5, '#3b2a22');
        for (let u = 8; u + 9 < face.w; u += 18) {
          if (side === b.doorSide && Math.abs(u + 4 - face.w / 2) < 14) continue;
          faceRect(ctx, face, u - 1, 11, 11, 13, P.bone);
          faceRect(ctx, face, u, 12, 9, 11, '#F2B24C');
          faceRect(ctx, face, u + 4, 12, 1, 11, '#8a5a22');
          faceRect(ctx, face, u, 17, 9, 1, '#8a5a22');
        }
        if (side === b.doorSide) {
          shapeDoor(ctx, face, '#F2B24C');
          faceRect(ctx, face, Math.round(face.w / 2) - 12, face.h - 24, 24, 2, P.bone);
        }
        for (let u = 2; u < face.w; u += 5) faceRect(ctx, face, u, 5 + (u % 10 === 2 ? 1 : 0), 1, 2, [P.magenta, P.goldLight, P.cyan, '#7FD06A'][Math.floor(u / 5) % 4]);
      });
      const z = b.h, rh = 24, o = 0.25, roof = '#A95032';
      const x0 = rb.x - o, x1 = rb.x + rb.w + o, y0 = rb.y - o, y1 = rb.y + rb.d + o;
      const tiles = (a, bq, c, d, col) => {
        fillPoly(ctx, [a, bq, c, d], col);
        for (let t = 0.2; t < 1; t += 0.2) line(ctx, { x: a.x + (d.x - a.x) * t, y: a.y + (d.y - a.y) * t }, { x: bq.x + (c.x - bq.x) * t, y: bq.y + (c.y - bq.y) * t }, shade(col, -0.3));
      };
      const ym = (y0 + y1) / 2;
      const R1 = proj(x0, ym, z + rh), R2 = proj(x1, ym, z + rh);
      // Two roof slopes and two end walls, drawn far to near so it looks right from any angle.
      [
        { d: ISO.depth((x0 + x1) / 2, y0), draw: () => tiles(R1, R2, proj(x1, y0, z), proj(x0, y0, z), shade(roof, -0.25)) },
        { d: ISO.depth((x0 + x1) / 2, y1), draw: () => tiles(R1, R2, proj(x1, y1, z), proj(x0, y1, z), roof) },
        { d: ISO.depth(x0, ym), draw: () => fillPoly(ctx, [proj(x0 + o, y0 + o, z), proj(x0 + o, y1 - o, z), proj(x0 + o, ym, z + rh - 2)], wall) },
        { d: ISO.depth(x1, ym), draw: () => fillPoly(ctx, [proj(x1 - o, y0 + o, z), proj(x1 - o, y1 - o, z), proj(x1 - o, ym, z + rh - 2)], shade(wall, -0.3)) },
      ].sort((a, b2) => a.d - b2.d).forEach((p) => p.draw());
      line(ctx, R1, R2, P.obsidian);
      const ch = box(ctx, rb.x + rb.w * 0.62, rb.y + rb.d * 0.22, 0.45, 0.45, z + 10, rh + 6, { top: '#2a2420', left: P.brick, right: shade(P.brick, -0.3) });
      const sm = proj(rb.x + rb.w * 0.62 + 0.2, rb.y + rb.d * 0.22 + 0.2, z + rh + 18);
      withAlpha(ctx, 0.5, () => { rect(ctx, sm.x, sm.y - 4, 3, 2, P.bone); rect(ctx, sm.x + 2, sm.y - 9, 4, 3, P.bone); rect(ctx, sm.x + 5, sm.y - 15, 3, 2, P.bone); });
      return ch;
    },
    // Signal Station: megaphone horns on every corner, a ringed mast and paper planes.
    station: (ctx, b, rb, sides, rngFor) => {
      const wall = '#2c2333';
      const f = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: '#3a2f44', left: wall, right: shade(wall, -0.3) });
      f.faces.forEach((face) => {
        const rng = rngFor(face.side);
        const side = face.side;
        faceRect(ctx, face, 0, 2, face.w, 2, P.magenta);
        faceRect(ctx, face, 0, face.h - 4, face.w, 4, P.gold);
        if (side === b.doorSide) {
          const du = Math.round(face.w / 2 - 12);
          faceRect(ctx, face, du - 2, face.h - 24, 28, 24, P.gold);
          faceRect(ctx, face, du, face.h - 22, 24, 22, '#F2B24C');
          faceRect(ctx, face, du - 8, face.h - 29, 40, 4, P.magenta);
          [du - 8, du + 29].forEach((u) => faceRect(ctx, face, u, face.h - 18, 3, 5, P.goldLight));
        } else {
          for (let u = 8; u + 8 < face.w; u += 14) {
            faceRect(ctx, face, u, 9, 8, 10, P.obsidian);
            faceRect(ctx, face, u + 1, 10, 6, 8, rng() < 0.8 ? P.magenta : P.goldLight);
          }
        }
      });
      [[0.15, 0.15, -1], [0.85, 0.15, 1], [0.15, 0.85, -1], [0.85, 0.85, 1]].forEach(([fx, fy, dir]) => {
        const p = proj(rb.x + fx * rb.w, rb.y + fy * rb.d, b.h);
        rect(ctx, p.x, p.y - 10, 1, 10, '#6a6672');
        for (let i = 0; i < 7; i += 1) rect(ctx, p.x + dir * i, p.y - 12 - Math.ceil(i / 2), 1, 3 + i, i === 6 ? P.goldLight : '#c9ccd4');
      });
      const c = proj(rb.x + rb.w / 2, rb.y + rb.d / 2, b.h);
      rect(ctx, c.x, c.y - 46, 1, 46, '#9aa3ab');
      [14, 26, 38].forEach((zz, i) => {
        const w2 = 10 - i * 3;
        rect(ctx, c.x - w2, c.y - zz, w2 * 2 + 1, 1, P.magenta);
        rect(ctx, c.x - w2 + 1, c.y - zz + 1, w2 * 2 - 1, 1, shade(P.magenta, -0.4));
      });
      rect(ctx, c.x - 1, c.y - 48, 3, 3, P.goldLight);
      [[-18, -30], [14, -40], [24, -22]].forEach(([dx, dy]) => {
        rect(ctx, c.x + dx, c.y + dy, 4, 1, P.bone);
        rect(ctx, c.x + dx + 1, c.y + dy + 1, 2, 1, P.bone);
        rect(ctx, c.x + dx + 3, c.y + dy - 1, 1, 1, P.bone);
      });
    },
  };

  const drawBuilding = (ctx, b, r) => {
    const rng = makeRng(Math.round(b.x * 131 + b.y * 17));
    const rb = rotBox(b.x, b.y, b.w, b.d, r);
    const sides = visibleSides(r);
    const sign = b.filler ? null : signFor(b.id);
    const s = Village.SEASONS[season()];

    // Shadow to the lower right.
    withAlpha(ctx, 0.45, () => fillPoly(ctx, [
      proj(rb.x + rb.w, rb.y), proj(rb.x + rb.w + 1.2, rb.y + 0.3), proj(rb.x + rb.w + 1.2, rb.y + rb.d + 0.6), proj(rb.x + 0.3, rb.y + rb.d + 0.6), proj(rb.x, rb.y + rb.d),
    ], P.obsidian));

    if (b.shape && SHAPES[b.shape]) { SHAPES[b.shape](ctx, b, rb, sides, (sd) => makeRng(Math.round(b.x * 131 + b.y * 17) + (sd + 1) * 977), r); return; }

    const faces = box(ctx, rb.x, rb.y, rb.w, rb.d, 0, b.h, { top: b.roof, left: b.wall, right: shade(b.wall, -0.32) });
    faces.faces.forEach((face, k) => {
      const wallB = k === 0 ? b : { ...b, wall: shade(b.wall, -0.32) };
      paintFace(ctx, face, wallB, face.side, makeRng(Math.round(b.x * 131 + b.y * 17) + (face.side + 1) * 977), sign);
    });

    // Roof: parapet rim and neon edge.
    fillPoly(ctx, [
      proj(rb.x + 0.25, rb.y + 0.25, b.h), proj(rb.x + rb.w - 0.25, rb.y + 0.25, b.h),
      proj(rb.x + rb.w - 0.25, rb.y + rb.d - 0.25, b.h), proj(rb.x + 0.25, rb.y + rb.d - 0.25, b.h),
    ], shade(b.roof, -0.15));
    line(ctx, proj(rb.x, rb.y + rb.d, b.h), proj(rb.x + rb.w, rb.y + rb.d, b.h), b.neon);
    line(ctx, proj(rb.x + rb.w, rb.y + rb.d, b.h), proj(rb.x + rb.w, rb.y, b.h), b.neon);

    let topZ = b.h;
    let area = rb;
    if (b.tier) {
      const t = b.tier;
      const tb = { x: rb.x + t.inset, y: rb.y + t.inset, w: rb.w - t.inset * 2, d: rb.d - t.inset * 2 };
      const tf = box(ctx, tb.x, tb.y, tb.w, tb.d, b.h, t.h, { top: shade(b.roof, 0.06), left: shade(b.wall, 0.06), right: shade(b.wall, -0.28) });
      [tf.left, tf.right].forEach((f) => {
        for (let u = 6; u + 6 < f.w; u += 10) {
          faceRect(ctx, f, u, 6, 6, 7, P.obsidian);
          faceRect(ctx, f, u + 1, 7, 4, 5, rng() < 0.8 ? b.glow : '#18181d');
        }
        faceRect(ctx, f, 0, t.h - 3, f.w, 1, b.neon);
      });
      topZ = b.h + t.h;
      area = tb;
    }

    // Winter: snow on the roof and string lights along the edge.
    if (s.snow) {
      for (let i = 0; i < area.w * area.d * 10; i += 1) {
        const p = proj(area.x + rng() * area.w, area.y + rng() * area.d, topZ);
        rect(ctx, p.x, p.y, 2, 1, P.bone);
      }
      line(ctx, proj(rb.x, rb.y + rb.d, b.h + 1), proj(rb.x + rb.w, rb.y + rb.d, b.h + 1), P.bone);
    }
    if (s.lights) {
      const lights = [P.magenta, P.goldLight, P.cyan, '#7FD06A'];
      for (let i = 0; i < rb.w * 3; i += 1) {
        const p = proj(rb.x + (i + 0.5) / 3, rb.y + rb.d, b.h - 3);
        rect(ctx, p.x, p.y, 1, 2, lights[i % 4]);
      }
      for (let i = 0; i < rb.d * 3; i += 1) {
        const p = proj(rb.x + rb.w, rb.y + (i + 0.5) / 3, b.h - 3);
        rect(ctx, p.x, p.y, 1, 2, lights[i % 4]);
      }
    }

    // Roof gear.
    (b.props || []).forEach(([kind, fx, fy]) => {
      const [ax, ay] = rotFrac(fx, fy, r);
      drawRoofProp(ctx, kind, area.x + ax * area.w, area.y + ay * area.d, topZ, rng);
    });
    if (b.ad !== undefined) drawBillboard(ctx, area, topZ, Village.ADS[b.ad % Village.ADS.length]);
  };

  // Each building is drawn once into its own picture, then reused every frame.
  const spriteCache = new Map();
  const buildingSprite = (b) => {
    const rb = { x: b.x, y: b.y, w: b.w, d: b.d };
    const art = artFor(b);
    if (!art) return { rb };
    // A picture can't turn, so it stands upright on its lot and swaps to its nearest side as the camera turns.
    const inset = (b.artInset && b.artInset[art.view]) || [0, 0];
    const baseW = (b.w + b.d) * 16;
    const w = Math.round(baseW / (1 - inset[0] - inset[1]));
    const h = Math.round((w * art.img.naturalHeight) / art.img.naturalWidth);
    const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.d], [b.x, b.y + b.d]].map(([x, y]) => proj(x, y));
    const cx = proj(b.x + b.w / 2, b.y + b.d / 2).x;
    const bottom = Math.max(...corners.map((p) => p.y));
    return { art, left: Math.round(cx - baseW / 2 - inset[0] * w), top: Math.round(bottom) + 2 - h, w, h, rb };
  };

  // Outline of a building on screen, for clicking and highlighting.
  const hull = (rb, H) => ISO.hullOf(rb, H);

  // ---------- ground ----------
  const footprints = [...Village.buildings, ...Village.towers];
  const inFootprint = (x, y) => footprints.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.d);
  const tileType = (x, y) => {
    if (Village.isRoad(x, y)) return 'road';
    if (Village.isPlaza(x, y)) return 'plaza';
    if (inFootprint(x, y)) return 'pad';
    const nearRoad = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => Village.isRoad(x + dx, y + dy));
    if (nearRoad) return 'sidewalk';
    return 'ground';
  };
  const types = [];
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) types.push(tileType(x, y));
  const typeAt = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 'edge' : types[y * N + x]);

  const groundCache = new Map();
  const groundLayer = () => {
    const key = `${state.version}`;
    if (groundCache.has(key)) return groundCache.get(key);
    const savedCam = ISO.pushCanon();
    const r = 0;
    const left = -N * 16 - 8, top = -16, width = N * 32 + 16, height = N * 16 + 60;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-left, -top);
    const rng = makeRng(99);
    const s = Village.SEASONS[season()];

    // Tiles.
    const colors = {
      road: ['#29282f', '#2c2b32', '#26252b'],
      sidewalk: ['#3a3741', '#36333d', '#3d3a44'],
      plaza: ['#3a3440', '#332e39'],
      pad: ['#25232a'],
      ground: ['#201f25', '#1d1c22', '#232229', '#22281f'],
    };
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        const t = typeAt(x, y);
        const list = colors[t];
        let c = t === 'plaza' ? list[(x + y) % 2] : list[Math.floor(rng() * list.length)];
        // Walkways from front doors are paved so the route is easy to see.
        const walk = Village.isWalkway(x, y) && t !== 'road' && t !== 'plaza';
        if (walk) c = (x + y) % 2 ? '#4a4248' : '#443c42';
        groundPoly(ctx, [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], r, 0, c);
        if (walk) groundPoly(ctx, [[x + 0.42, y + 0.42], [x + 0.58, y + 0.42], [x + 0.58, y + 0.58], [x + 0.42, y + 0.58]], r, 0, P.gold);
        if (t === 'sidewalk') groundPoly(ctx, [[x, y], [x + 1, y], [x + 1, y + 0.04], [x, y + 0.04]], r, 0, '#2c2a33');
        if (t === 'road' && rng() < 0.15) {
          const px = x + rng(), py = y + rng();
          groundPoly(ctx, [[px, py], [px + 0.3, py + 0.05], [px + 0.32, py + 0.1], [px, py + 0.06]], r, 0, '#1a191e');
        }
      }
    }

    // Lane dashes down the middle of each street.
    const dash = (x, y, dx, dy) => {
      const ex = x + dx * 0.45, ey = y + dy * 0.45;
      const nx = -dy * 0.05, ny = dx * 0.05;
      groundPoly(ctx, [[x + nx, y + ny], [ex + nx, ey + ny], [ex - nx, ey - ny], [x - nx, y - ny]], r, 0, '#8a7a55');
    };
    for (let i = 17; i < 31; i += 1) { dash(15.5, i, 0, 1); dash(32.5, i, 0, 1); dash(i, 15.5, 1, 0); dash(i, 32.5, 1, 0); }
    for (let i = 0; i < 14; i += 1) { dash(24.5, i, 0, 1); dash(24.5, 34 + i, 0, 1); dash(i, 24.5, 1, 0); dash(34 + i, 24.5, 1, 0); }

    // Glowing curb strips wherever a road meets something else.
    let k = 0;
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        if (typeAt(x, y) !== 'road') continue;
        const color = () => ((k += 1) % 6 === 0 ? P.magenta : P.cyan);
        if (!['road', 'edge'].includes(typeAt(x, y - 1))) groundPoly(ctx, [[x, y], [x + 1, y], [x + 1, y + 0.06], [x, y + 0.06]], r, 0, color());
        if (!['road', 'edge'].includes(typeAt(x, y + 1))) groundPoly(ctx, [[x, y + 0.94], [x + 1, y + 0.94], [x + 1, y + 1], [x, y + 1]], r, 0, color());
        if (!['road', 'edge'].includes(typeAt(x - 1, y))) groundPoly(ctx, [[x, y], [x + 0.06, y], [x + 0.06, y + 1], [x, y + 1]], r, 0, color());
        if (!['road', 'edge'].includes(typeAt(x + 1, y))) groundPoly(ctx, [[x + 0.94, y], [x + 1, y], [x + 1, y + 1], [x + 0.94, y + 1]], r, 0, color());
      }
    }

    // Crosswalks where the spokes meet the ring road.
    const stripes = (x0, y0, alongX) => {
      for (let i = 0; i < 5; i += 1) {
        const o = 0.2 + i * 0.55;
        if (alongX) groundPoly(ctx, [[x0 + o, y0], [x0 + o + 0.3, y0], [x0 + o + 0.3, y0 + 1], [x0 + o, y0 + 1]], r, 0, '#8d8576');
        else groundPoly(ctx, [[x0, y0 + o], [x0 + 1, y0 + o], [x0 + 1, y0 + o + 0.3], [x0, y0 + o + 0.3]], r, 0, '#8d8576');
      }
    };
    stripes(23, 13, true); stripes(23, 34, true); stripes(13, 23, false); stripes(34, 23, false);

    // Plaza: gold ring and glowing paths around the hologram.
    const hx = Village.hologram.x, hy = Village.hologram.y;
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      const [px, py] = rotPoint(hx + Math.cos(rad) * 2.8, hy + Math.sin(rad) * 2.8, r);
      const p = proj(px, py);
      rect(ctx, p.x, p.y, 2, 1, P.gold);
    }
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
      for (let s2 = 1.2; s2 < 2.6; s2 += 0.1) {
        const [px, py] = rotPoint(hx + dx * s2, hy + dy * s2, r);
        const p = proj(px, py);
        rect(ctx, p.x, p.y, 1, 1, P.cyan);
      }
    });

    // Seasonal ground details: petals, leaves or snow.
    if (s.specks) {
      const count = s.snow ? 5000 : 1400;
      for (let i = 0; i < count; i += 1) {
        const x = rng() * N, y = rng() * N;
        if (!s.snow && typeAt(Math.floor(x), Math.floor(y)) === 'road') continue;
        const [px, py] = rotPoint(x, y, r);
        const p = proj(px, py);
        rect(ctx, p.x, p.y, s.snow ? 1 : 2, 1, s.specks);
      }
    }

    ISO.popCanon(savedCam);
    const layer = { canvas, left, top };
    groundCache.set(key, layer);
    return layer;
  };

  // ---------- props and moving things (drawn every frame) ----------
  const treeColors = () => Village.SEASONS[season()].trees;

  const drawTree = (ctx, x, y) => {
    const tones = treeColors();
    box(ctx, x - 0.25, y - 0.25, 0.5, 0.5, 0, 4, { top: '#2a2420', left: '#55505c', right: '#3a3640' });
    const base = proj(x, y, 4);
    rect(ctx, base.x - 1, base.y - 10, 2, 10, '#3b2a22');
    const c = proj(x, y, 20);
    const blob = (cx, cy, rad, col) => {
      ctx.fillStyle = col;
      for (let dy = -rad; dy <= rad; dy += 1) {
        const dx = Math.floor(Math.sqrt(rad * rad - dy * dy) * 1.1);
        ctx.fillRect(Math.round(cx - dx), Math.round(cy + dy), dx * 2 + 1, 1);
      }
    };
    blob(c.x, c.y, 9, P.obsidian);
    blob(c.x, c.y, 8, tones[0]);
    blob(c.x - 1, c.y - 1, 6, tones[1]);
    blob(c.x - 3, c.y - 3, 3, tones[2]);
    rect(ctx, c.x - 4, c.y - 5, 1, 1, tones[3]);
    rect(ctx, c.x - 2, c.y - 4, 1, 1, tones[3]);
    rect(ctx, c.x + 3, c.y - 1, 1, 1, tones[2]);
  };

  const drawLamp = (ctx, x, y, color) => {
    const a = proj(x, y, 0), b = proj(x, y, 26);
    rect(ctx, a.x - 1, a.y - 1, 3, 2, '#3e3b45');
    rect(ctx, a.x, b.y, 1, a.y - b.y, '#55515e');
    rect(ctx, b.x - 2, b.y - 2, 5, 2, '#55515e');
    rect(ctx, b.x - 1, b.y, 3, 1, color);
    withAlpha(ctx, 0.12, () => { rect(ctx, b.x - 6, b.y - 3, 13, 8, color); rect(ctx, b.x - 10, b.y - 1, 21, 4, color); });
    withAlpha(ctx, 0.08, () => rect(ctx, a.x - 8, a.y - 3, 17, 5, color));
  };

  const drawBench = (ctx, x, y) => box(ctx, x - 0.4, y - 0.12, 0.8, 0.24, 2, 2, { top: P.rust, left: shade(P.rust, -0.2), right: shade(P.rust, -0.4) });

  const drawCar = (ctx, x, y, dir, color, t, moving) => {
    const along = Math.abs(dir[0]) > Math.abs(dir[1]);
    const L = 1.05, W = 0.5;
    const bx = along ? x - L / 2 : x - W / 2, by = along ? y - W / 2 : y - L / 2;
    const bw = along ? L : W, bd = along ? W : L;
    const z = 3 + (moving ? Math.round(Math.sin(t / 180 + x) ) : 0);
    // Underglow on the ground.
    withAlpha(ctx, 0.35, () => fillPoly(ctx, [proj(bx - 0.1, by - 0.1), proj(bx + bw + 0.1, by - 0.1), proj(bx + bw + 0.1, by + bd + 0.1), proj(bx - 0.1, by + bd + 0.1)], color === P.magenta ? P.cyan : P.magenta));
    box(ctx, bx, by, bw, bd, z, 4, { top: shade(color, 0.1), left: color, right: shade(color, -0.35) });
    const cx = along ? bx + bw * 0.25 : bx + 0.06, cy = along ? by + 0.06 : by + bd * 0.25;
    box(ctx, cx, cy, along ? bw * 0.5 : bw - 0.12, along ? bd - 0.12 : bd * 0.5, z + 4, 3, { top: '#1b2430', left: '#22303e', right: '#16202a' });
    const lp = proj(along ? bx + bw : bx + bw / 2, along ? by + bd / 2 : by + bd, z + 2);
    rect(ctx, lp.x - 1, lp.y - 1, 2, 1, P.bone);
  };

  const drawBot = (ctx, x, y, t) => {
    const z = Math.round(Math.abs(Math.sin(t / 160 + x * 3)) * 1);
    box(ctx, x - 0.17, y - 0.17, 0.34, 0.34, 1 + z, 7, { top: '#e6ebef', left: '#cfd6dc', right: '#9aa3ab' });
    const e = proj(x - 0.05, y + 0.17, 6 + z);
    rect(ctx, e.x - 1, e.y, 3, 1, P.cyan);
    const w1 = proj(x - 0.12, y + 0.17, 0), w2 = proj(x + 0.17, y - 0.1, 0);
    rect(ctx, w1.x - 1, w1.y - 2, 2, 2, P.obsidian);
    rect(ctx, w2.x - 1, w2.y - 2, 2, 2, P.obsidian);
    const ant = proj(x, y, 9 + z);
    rect(ctx, ant.x, ant.y - 3, 1, 3, '#77727f');
    rect(ctx, ant.x, ant.y - 4, 1, 1, Math.floor(t / 400) % 2 ? P.magenta : P.cyan);
  };

  const drawDrone = (ctx, x, y, z, t) => {
    const sh = proj(x, y, 0);
    withAlpha(ctx, 0.3, () => rect(ctx, sh.x - 4, sh.y - 1, 8, 2, P.obsidian));
    box(ctx, x - 0.2, y - 0.2, 0.4, 0.4, z, 3, { top: '#3a3842', left: '#2a2830', right: '#1d1b22' });
    const p = proj(x, y, z + 4);
    const spin = Math.floor(t / 60) % 2;
    rect(ctx, p.x - 9, p.y - 1, 6, 1, spin ? '#8a8494' : '#55515e');
    rect(ctx, p.x + 3, p.y - 1, 6, 1, spin ? '#55515e' : '#8a8494');
    const l = proj(x, y + 0.2, z + 1);
    rect(ctx, l.x - 1, l.y, 2, 1, Math.floor(t / 300) % 2 ? P.cyan : P.magenta);
    withAlpha(ctx, 0.12, () => {
      // Searchlight cone.
      const g0 = proj(x, y, 0);
      for (let i = 0; i < 6; i += 1) rect(ctx, g0.x - 3 - i, l.y + (g0.y - l.y) * (i / 6), 6 + i * 2, (g0.y - l.y) / 6, P.cyan);
    });
  };

  const drawMech = (ctx, x, y, t) => {
    const arm = Math.round(Math.sin(t / 500) * 4);
    box(ctx, x - 0.3, y - 0.15, 0.18, 0.3, 0, 14, { top: '#4a443b', left: '#5a5348', right: '#3a352d' });
    box(ctx, x + 0.12, y - 0.15, 0.18, 0.3, 0, 14, { top: '#4a443b', left: '#5a5348', right: '#3a352d' });
    const f = box(ctx, x - 0.4, y - 0.3, 0.8, 0.6, 14, 14, { top: '#8a6a3a', left: P.rust, right: shade(P.rust, -0.35) });
    faceRect(ctx, f.left, 4, 3, 6, 3, P.cyan);
    faceRect(ctx, f.left, 0, 10, f.w, 1, P.goldLight);
    box(ctx, x + 0.4, y - 0.1, 0.2, 0.2, 14 + arm, 12, { top: '#5a5348', left: '#6a6256', right: '#3a352d' });
  };

  const drawSpeakerTower = (ctx, x, y, t) => {
    box(ctx, x - 0.12, y - 0.12, 0.24, 0.24, 0, 40, { top: '#3a3842', left: '#4b4752', right: '#2a2830' });
    // LED screen: moving bars (shapes, not words).
    const scr = box(ctx, x - 0.45, y - 0.05, 0.9, 0.1, 22, 12, { top: '#1a191e', left: '#0e1418', right: '#0a0d10' });
    for (let i = 0; i < 12; i += 1) {
      const hgt = 2 + Math.round((Math.sin(t / 220 + i) + 1) * 3.5);
      faceRect(ctx, scr.left, 2 + i * 1.2, 11 - hgt, 1, hgt, i % 3 === 0 ? P.magenta : P.cyan);
    }
    withAlpha(ctx, 0.15, () => faceRect(ctx, scr.left, -2, -2, scr.left.w + 4, 16, Village.speaker && Village.speaker.isPlaying() ? P.cyan : P.purpleLight));
    // Speaker cabinet on top.
    const cab = box(ctx, x - 0.35, y - 0.3, 0.7, 0.6, 40, 14, { top: '#2a2830', left: '#1d1b20', right: '#151418' });
    const pulse = Village.speaker && Village.speaker.isPlaying() ? Math.round(Math.abs(Math.sin(t / 120))) : 0;
    [3, 9].forEach((v) => {
      faceRect(ctx, cab.left, 6 - pulse, v - pulse, 6 + pulse * 2, 4 + pulse, '#3b3742');
      faceRect(ctx, cab.left, 8, v + 1, 2, 2, P.gold);
    });
    const top = proj(x, y, 56);
    rect(ctx, top.x, top.y - 4, 1, 4, '#77727f');
    rect(ctx, top.x, top.y - 5, 1, 1, P.magenta);
  };

  const drawHologram = (ctx, x, y, t) => {
    box(ctx, x - 0.5, y - 0.5, 1, 1, 0, 4, { top: '#5a5363', left: '#4a4452', right: '#2a2630' });
    const p = proj(x, y, 4);
    withAlpha(ctx, 0.3, () => rect(ctx, p.x - 1, p.y - 22, 3, 22, P.cyan));
    const bob = Math.round(Math.sin(t / 600) * 2);
    withAlpha(ctx, 0.55 + Math.sin(t / 400) * 0.25, () => {
      const bmp = SYMBOLS.emblem;
      bmp.forEach((row, ry) => [...row].forEach((c, rx) => {
        if (c === 'x') rect(ctx, p.x - 9 + rx * 2, p.y - 40 + bob + ry * 2, 2, 2, P.cyan);
      }));
    });
    withAlpha(ctx, 0.1, () => rect(ctx, p.x - 14, p.y - 44 + bob, 28, 22, P.cyan));
  };

  const drawVending = (ctx, x, y, t) => {
    const f = box(ctx, x - 0.3, y - 0.2, 0.6, 0.4, 0, 16, { top: '#3a3842', left: '#2b2832', right: '#1d1b22' });
    faceRect(ctx, f.left, 2, 2, 6, 6, Math.floor(t / 700) % 2 ? P.goldLight : P.cyan);
    faceRect(ctx, f.left, 2, 10, 6, 3, '#1a191e');
    const e = proj(x, y, 19);
    rect(ctx, e.x - 1, e.y, 3, 1, P.cyan);
  };

  const drawContainer = (ctx, x, y, color) => {
    const f = box(ctx, x, y, 2, 1, 0, 14, { top: shade(color, 0.15), left: color, right: shade(color, -0.35) });
    for (let u = 2; u < f.left.w; u += 4) faceRect(ctx, f.left, u, 0, 1, 14, shade(color, -0.25));
  };

  // Elevated rail with a train.
  const railSegments = [];
  for (let x = 0; x < N; x += 1) railSegments.push(x);
  const drawRailSeg = (ctx, x0, r) => {
    const ry = Village.rail.y, z = Village.rail.z;
    const rb = rotBox(x0, ry, 1, 0.5, r);
    box(ctx, rb.x, rb.y, rb.w, rb.d, z, 4, { top: '#3a3842', left: '#2a2830', right: '#1d1b22', edge: P.cyan }, null);
    if (x0 % 4 === 1) {
      const pb = rotBox(x0 + 0.4, ry + 0.1, 0.2, 0.3, r);
      box(ctx, pb.x, pb.y, pb.w, pb.d, 0, z, { top: '#4b4752', left: '#4b4752', right: '#2f2c35' });
    }
  };
  const drawTrainCar = (ctx, x0, r, i) => {
    const ry = Village.rail.y, z = Village.rail.z + 4;
    const rb = rotBox(x0, ry - 0.05, 2.1, 0.6, r);
    const f = box(ctx, rb.x, rb.y, rb.w, rb.d, z, 9, { top: '#cfd6dc', left: '#b8c0c8', right: '#7f8890' });
    [f.left, f.right].forEach((face) => {
      if (face.w < 20) return;
      for (let u = 3; u + 4 < face.w; u += 6) faceRect(ctx, face, u, 2, 4, 3, i === 0 ? P.goldLight : P.cyan);
      faceRect(ctx, face, 0, 7, face.w, 1, P.magenta);
    });
  };

  // ---------- moving things ----------
  const pathPoint = (pts, dist) => {
    const segs = pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);
    const lens = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
    const total = lens.reduce((s, l) => s + l, 0);
    let d = ((dist % total) + total) % total;
    for (let i = 0; i < segs.length; i += 1) {
      if (d <= lens[i]) {
        const [a, b] = segs[i];
        const t = d / lens[i];
        return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dir: [(b[0] - a[0]) / lens[i], (b[1] - a[1]) / lens[i]], total };
      }
      d -= lens[i];
    }
    return { x: pts[0][0], y: pts[0][1], dir: [1, 0], total };
  };
  // Back-and-forth paths (2 points) for robots.
  const pingPong = (pts, dist) => (pts.length === 2 ? pathPoint([pts[0], pts[1]], dist) : pathPoint(pts, dist));

  const carColors = [P.magenta, P.cyan, P.goldLight, '#e6ebef', P.purpleLight, P.rust, '#7FD06A', P.brick, '#2e4a5a'];

  // ---------- fireworks ----------
  const fireworks = { rockets: [], sparks: [], autoTimer: 0 };
  const fwColors = [P.magenta, P.cyan, P.goldLight, P.purpleLight, '#7FD06A', P.bone];
  const launchFirework = (count = 6) => {
    for (let i = 0; i < count; i += 1) {
      const spots = [[24, 27], [24, 20], [8, 7], [36, 7], [8, 40], [36, 40], [15, 5], [29, 5]];
      const [sx, sy] = spots[Math.floor(Math.random() * spots.length)];
      setTimeout(() => {
        const [rx, ry] = rotPoint(sx, sy, state.rotation);
        const p = proj(rx, ry, 60);
        fireworks.rockets.push({ x: p.x, y: p.y, vy: -2.2 - Math.random(), peak: p.y - 120 - Math.random() * 90, color: fwColors[Math.floor(Math.random() * fwColors.length)] });
      }, i * 380);
    }
  };
  const stepFireworks = (dt) => {
    fireworks.rockets = fireworks.rockets.filter((r) => {
      r.y += r.vy * dt * 60;
      if (r.y <= r.peak) {
        const n = 36;
        for (let i = 0; i < n; i += 1) {
          const a = (i / n) * Math.PI * 2;
          const sp = 0.8 + Math.random() * 0.9;
          fireworks.sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, life: 1, color: Math.random() < 0.2 ? P.bone : r.color });
        }
        if (Village.speaker) Village.speaker.pop();
        return false;
      }
      return true;
    });
    fireworks.sparks = fireworks.sparks.filter((s) => {
      s.x += s.vx * dt * 60;
      s.y += s.vy * dt * 60;
      s.vy += 0.025 * dt * 60;
      s.vx *= 0.99;
      s.life -= dt * 0.55;
      return s.life > 0;
    });
    const ev = todaysEvent();
    if (ev && ev.fireworks) {
      fireworks.autoTimer -= dt;
      if (fireworks.autoTimer <= 0) { launchFirework(4); fireworks.autoTimer = 12; }
    }
  };
  const drawFireworks = (ctx) => {
    fireworks.rockets.forEach((r) => {
      rect(ctx, r.x, r.y, 1, 3, P.bone);
      withAlpha(ctx, 0.4, () => rect(ctx, r.x, r.y + 3, 1, 6, r.color));
    });
    fireworks.sparks.forEach((s) => {
      withAlpha(ctx, Math.max(0, s.life), () => {
        rect(ctx, s.x, s.y, 2, 2, s.color);
        withAlpha(ctx, 0.3 * s.life, () => rect(ctx, s.x - 2, s.y - 2, 6, 6, s.color));
      });
    });
  };

  // ---------- camera ----------
  const canvas = document.getElementById('world');
  const ctx = canvas.getContext('2d');
  const buffer = document.createElement('canvas');
  const bctx = buffer.getContext('2d');
  const camera = { x: 0, y: N * 8 - 40, zoom: 1, minZoom: 0.4, maxZoom: 8 };
  let cssW = 0, cssH = 0, dpr = 1;

  const resize = () => {
    dpr = window.devicePixelRatio || 1;
    cssW = window.innerWidth;
    cssH = window.innerHeight;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  };

  const WORLD_LEFT = -N * 14, WORLD_RIGHT = N * 14, WORLD_TOP = -N * 4, WORLD_BOTTOM = N * 28;
  const clampCamera = () => {
    camera.zoom = Math.min(camera.maxZoom, Math.max(camera.minZoom, camera.zoom));
    camera.x = Math.min(WORLD_RIGHT, Math.max(WORLD_LEFT, camera.x));
    camera.y = Math.min(WORLD_BOTTOM, Math.max(WORLD_TOP, camera.y));
  };
  const fitZoom = () => Math.max(camera.minZoom, Math.min((cssW - 20) / (N * 32), (cssH - 120) / (N * 16 + 220)));
  const resetView = () => {
    ISO.setCam(0, ISO.BASE_ELEV);
    state.spin = null;
    camera.zoom = fitZoom();
    camera.x = 0;
    camera.y = N * 8 - 60;
    clampCamera();
  };
  const screenToWorld = (sx, sy) => ({ x: camera.x + (sx - cssW / 2) / camera.zoom, y: camera.y + (sy - cssH / 2) / camera.zoom });
  const zoomAt = (factor, sx = cssW / 2, sy = cssH / 2) => {
    const before = screenToWorld(sx, sy);
    camera.zoom *= factor;
    clampCamera();
    const after = screenToWorld(sx, sy);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
    clampCamera();
  };
  // Ground point (tiles) under a world pixel position.
  const unproject = (wx, wy) => ISO.unproject(wx, wy);

  // Turn or tilt the camera while keeping the same spot of ground in the middle of the screen.
  const orbitTo = (yaw, elev, pivot) => {
    ISO.setCam(yaw, elev);
    const p = proj(pivot.x, pivot.y);
    camera.x = p.x;
    camera.y = p.y;
    clampCamera();
  };
  // Glide a quarter turn to the next classic angle.
  const spin = (dir) => {
    const from = ISO.cam.yaw;
    const to = (Math.round(from / (Math.PI / 2)) - dir) * (Math.PI / 2);
    state.spin = { from, to, t0: performance.now(), pivot: unproject(camera.x, camera.y) };
    state.hovered = null;
  };
  const tilt = (delta) => orbitTo(ISO.cam.yaw, ISO.cam.elev + delta, unproject(camera.x, camera.y));

  const flyTo = (b) => {
    const [vx, vy] = rotPoint(b.x + b.w / 2, b.y + b.d / 2, state.rotation);
    const p = proj(vx, vy, b.h / 2);
    camera.x = p.x;
    camera.y = p.y;
    camera.zoom = Math.max(camera.zoom, 2);
    clampCamera();
  };

  // ---------- clicking ----------
  const pointInPoly = (pt, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const a = poly[i], b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  const speakerItem = { id: 'speaker', name: 'Town Speaker', type: 'speaker' };
  const clickables = () => {
    const r = state.rotation;
    const list = Village.buildings.map((b) => {
      const rb = rotBox(b.x, b.y, b.w, b.d, r);
      return { item: b, poly: hull(rb, b.h + (b.tier ? b.tier.h : 0)), depth: ISO.depth(b.x + b.w / 2, b.y + b.d / 2) };
    });
    const st = Village.speakerTower;
    const [sx, sy] = rotPoint(st.x, st.y, r);
    list.push({ item: speakerItem, poly: hull({ x: sx - 0.45, y: sy - 0.35, w: 0.9, d: 0.7 }, 58), depth: ISO.depth(sx, sy) + 0.5 });
    return list.sort((a, b) => b.depth - a.depth);
  };
  const itemAt = (sx, sy) => {
    const w = screenToWorld(sx, sy);
    const hit = clickables().find((c) => pointInPoly(w, c.poly));
    return hit ? hit.item : null;
  };

  // ---------- drawing a frame ----------
  let last = performance.now();
  const drawTown = (t, dt) => {
    const zp = camera.zoom * dpr;
    const bw = Math.ceil(canvas.width / zp) + 2, bh = Math.ceil(canvas.height / zp) + 2;
    // Sharpness: draw the town at up to 4x detail when zoomed in, so real art keeps its detail.
    const S = Math.max(1, Math.min(4, Math.floor(zp)));
    if (buffer.width !== bw * S || buffer.height !== bh * S) { buffer.width = bw * S; buffer.height = bh * S; }
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.imageSmoothingEnabled = false;
    bctx.fillStyle = '#0c0c0f';
    bctx.fillRect(0, 0, bw * S, bh * S);
    const ox = Math.round(bw / 2 - camera.x), oy = Math.round(bh / 2 - camera.y);
    bctx.setTransform(S, 0, 0, S, ox * S, oy * S);

    const r = state.rotation;
    const gl = groundLayer();
    // The slab under the town, then the ground laid flat on top of it.
    box(bctx, 0, 0, N, N, -28, 28, { top: '#1d1c22', left: '#1b1a20', right: '#141318', edge: P.cyan });
    const gO = proj(0, 0), gA = proj(1, 0), gB = proj(0, 1);
    const gax = gA.x - gO.x, gay = gA.y - gO.y, gbx = gB.x - gO.x, gby = gB.y - gO.y;
    bctx.save();
    bctx.transform((gax - gbx) / 32, (gay - gby) / 32, (gax + gbx) / 16, (gay + gby) / 16, gO.x, gO.y);
    bctx.imageSmoothingEnabled = ISO.cam.yaw % (Math.PI / 2) !== 0 || ISO.cam.elev !== ISO.BASE_ELEV;
    bctx.drawImage(gl.canvas, gl.left, gl.top);
    bctx.restore();
    bctx.imageSmoothingEnabled = false;

    // Collect everything that stands up and sort back to front.
    const items = [];
    const add = (x, y, fn, bias = 0) => {
      items.push({ d: ISO.depth(x, y) + bias, fn: () => fn(x, y) });
    };
    [...Village.buildings, ...Village.towers].forEach((b) => {
      const sp = buildingSprite(b);
      items.push({
        d: ISO.depth(b.x + b.w / 2, b.y + b.d / 2),
        fn: () => (sp.art ? bctx.drawImage(scaledArt(sp, S), sp.left, sp.top, sp.w, sp.h) : drawBuilding(bctx, b, 0)),
      });
    });
    Village.trees.forEach(([x, y]) => add(x, y, (vx, vy) => drawTree(bctx, vx, vy)));
    Village.lamps.forEach(([x, y], i) => add(x, y, (vx, vy) => drawLamp(bctx, vx, vy, [P.cyan, P.magenta, P.goldLight][i % 3])));
    Village.benches.forEach(([x, y]) => add(x, y, (vx, vy) => drawBench(bctx, vx, vy)));
    Village.containers.forEach((c) => add(c.x + 1, c.y + 0.5, () => {
      const rb = rotBox(c.x, c.y, 2, 1, r);
      drawContainer(bctx, rb.x, rb.y, c.color);
    }));
    Village.parkedCars.forEach((c) => add(c.x, c.y, (vx, vy) => drawCar(bctx, vx, vy, rotDir(c.dir ? 0 : 1, c.dir ? 1 : 0, r), c.color, t, false)));
    add(Village.speakerTower.x, Village.speakerTower.y, (vx, vy) => drawSpeakerTower(bctx, vx, vy, t));
    add(Village.hologram.x, Village.hologram.y, (vx, vy) => drawHologram(bctx, vx, vy, t));
    add(Village.mech.x, Village.mech.y, (vx, vy) => drawMech(bctx, vx, vy, t));
    add(Village.vendingBot.x, Village.vendingBot.y, (vx, vy) => drawVending(bctx, vx, vy, t));

    // Rail and train.
    railSegments.forEach((x0) => add(x0 + 0.5, Village.rail.y + 0.25, () => drawRailSeg(bctx, x0, r), 0.2));
    const trainX = ((t / 1000) * 3) % (N + 8) - 8;
    for (let i = 0; i < 3; i += 1) {
      const x0 = trainX + i * 2.25;
      if (x0 > -2.2 && x0 < N) add(x0 + 1.05, Village.rail.y + 0.25, () => drawTrainCar(bctx, x0, r, i), 0.3);
    }

    // Traffic.
    let ci = 0;
    Village.carPaths.forEach((path) => {
      const total = pathPoint(path.pts, 0).total;
      for (let k = 0; k < path.cars; k += 1) {
        const p = pathPoint(path.pts, (t / 1000) * path.speed + (total / path.cars) * k);
        const color = carColors[ci % carColors.length];
        ci += 1;
        add(p.x, p.y, (vx, vy) => drawCar(bctx, vx, vy, rotDir(p.dir[0], p.dir[1], r), color, t, true));
      }
    });
    Village.robotPaths.forEach((path, i) => {
      const p = pingPong(path.pts, (t / 1000) * path.speed + i * 3);
      add(p.x, p.y, (vx, vy) => drawBot(bctx, vx, vy, t));
    });
    Village.drones.forEach((dr, i) => {
      const a = (t / 1000) * dr.speed + i;
      add(dr.cx + Math.cos(a) * dr.r, dr.cy + Math.sin(a) * dr.r, (vx, vy) => drawDrone(bctx, vx, vy, dr.z, t), 3);
    });

    if (Village.drawSims) Village.drawSims(bctx, add, t, dt);
    items.sort((a, b) => a.d - b.d).forEach((it) => it.fn());

    // Highlights.
    const outline = (b, color) => {
      const rb = rotBox(b.x, b.y, b.w, b.d, r);
      const poly = hull(rb, b.h + (b.tier ? b.tier.h : 0));
      poly.forEach((a, i) => line(bctx, a, poly[(i + 1) % poly.length], color));
    };
    if (state.hovered && state.hovered.type !== 'speaker' && state.hovered !== state.selected) {
      withAlpha(bctx, 0.6 + Math.sin(t / 150) * 0.3, () => outline(state.hovered, P.cyan));
    }
    if (state.selected && state.selected.type !== 'speaker') outline(state.selected, P.goldLight);

    // Blimps drift above everything, carrying ads.
    Village.blimps.forEach((bl, i) => {
      const L = N + 44;
      const px = ((((t / 1000) * bl.speed + i * 31) % L) + L) % L - 22;
      const [vx, vy] = rotPoint(px, bl.y, r);
      const ad = Village.ADS[bl.ad % Village.ADS.length];
      const g0 = proj(vx, vy, 0), c = proj(vx, vy, bl.z + Math.sin(t / 1300 + i) * 3);
      c.x = Math.round(c.x); c.y = Math.round(c.y);
      withAlpha(bctx, 0.18, () => { for (let dy = -4; dy <= 4; dy += 1) { const dx = Math.floor(Math.sqrt(1 - (dy / 5) ** 2) * 26); rect(bctx, g0.x - dx, g0.y + dy, dx * 2, 1, P.obsidian); } });
      rect(bctx, c.x - 38, c.y - 9, 8, 18, '#6f7680');
      rect(bctx, c.x - 40, c.y - 2, 6, 4, '#8a919b');
      for (let dy = -11; dy <= 11; dy += 1) {
        const dx = Math.floor(Math.sqrt(1 - (dy / 11.5) ** 2) * 34);
        rect(bctx, c.x - dx, c.y + dy, dx * 2, 1, dy < -5 ? '#e3e6ea' : dy < 4 ? '#b4bac3' : '#7f8690');
      }
      rect(bctx, c.x - 9, c.y + 11, 18, 5, '#2a2830');
      [-6, -1, 4].forEach((o) => rect(bctx, c.x + o, c.y + 12, 3, 2, P.goldLight));
      rect(bctx, c.x - 25, c.y - 7, 50, 13, ad.color);
      rect(bctx, c.x - 24, c.y - 6, 48, 11, '#0b0b0e');
      bctx.save();
      bctx.font = `bold 7px ${FONT}`;
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.fillStyle = ad.color;
      bctx.fillText(ad.lines.join(' '), c.x, c.y, 44);
      bctx.restore();
      rect(bctx, c.x + 33, c.y - 1, 2, 2, Math.floor(t / 500) % 2 ? P.magenta : '#5a2040');
    });

    stepFireworks(dt);
    drawFireworks(bctx);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buffer, 0, 0, bw * S, bh * S, 0, 0, bw * zp, bh * zp);
  };

  const drawInteriorView = () => {
    const b = state.interior;
    const sign = signFor(b.id);
    const room = Village.getInterior({ ...b, symbol: sign.symbol, symbolColor: sign.color }, `${b.id}|${sign.symbol}|${sign.color}`);
    const topBar = 60 * dpr;
    const availW = canvas.width - 32 * dpr;
    const availH = canvas.height - topBar - 70 * dpr;
    const fit = Math.min(availW / Village.ROOM.w, availH / Village.ROOM.h);
    const hd = room.width > Village.ROOM.w; // an HD 3D picture, not the pixel fallback
    const scale = hd || fit < 1 ? fit : Math.floor(fit);
    const w = Village.ROOM.w * scale, h = Village.ROOM.h * scale;
    const x = Math.round((canvas.width - w) / 2);
    const y = Math.round(topBar + (canvas.height - topBar - 50 * dpr - h) / 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0c0c0f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = hd;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(room, x, y, w, h);
    ctx.imageSmoothingEnabled = false;
  };

  const keys = new Set();
  const frame = (t) => {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (canvas.width !== Math.round(window.innerWidth * (window.devicePixelRatio || 1))) resize();
    if (state.spin) {
      const k = Math.min(1, (performance.now() - state.spin.t0) / 450);
      const e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
      orbitTo(state.spin.from + (state.spin.to - state.spin.from) * e, ISO.cam.elev, state.spin.pivot);
      if (k >= 1) state.spin = null;
    }
    state.rotation = ISO.quadrant();
    if (state.mode === 'town' && keys.size) {
      const step = (500 * dt) / camera.zoom;
      if (keys.has('ArrowLeft') || keys.has('a')) camera.x -= step;
      if (keys.has('ArrowRight') || keys.has('d')) camera.x += step;
      if (keys.has('ArrowUp') || keys.has('w')) camera.y -= step;
      if (keys.has('ArrowDown') || keys.has('s')) camera.y += step;
      clampCamera();
    }
    if (state.mode === 'town') drawTown(t, dt);
    else drawInteriorView();
    requestAnimationFrame(frame);
  };

  // ---------- mouse, touch and keys ----------
  const pointers = new Map();
  let drag = null;
  let pinch = null;
  let lastTap = { time: 0, id: null };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      drag = { startX: e.clientX, startY: e.clientY, camX: camera.x, camY: camera.y, moved: false, orbit: e.button === 2 || e.shiftKey || state.orbitMode, yaw0: ISO.cam.yaw, elev0: ISO.cam.elev, pivot: unproject(camera.x, camera.y) };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: camera.zoom };
      drag = null;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.mode !== 'town') return;
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((pinch.zoom * (dist / pinch.dist)) / camera.zoom, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
      if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved && drag.orbit) {
        // Side to side turns the town; up and down tilts the camera.
        state.spin = null;
        orbitTo(drag.yaw0 - dx * 0.006, drag.elev0 + dy * 0.004, drag.pivot);
        canvas.style.cursor = 'move';
        return;
      }
      if (drag.moved) {
        camera.x = drag.camX - dx / camera.zoom;
        camera.y = drag.camY - dy / camera.zoom;
        clampCamera();
        canvas.style.cursor = 'grabbing';
        return;
      }
    }
    const hit = itemAt(e.clientX, e.clientY);
    if (hit !== state.hovered) state.hovered = hit;
    canvas.style.cursor = hit ? 'pointer' : 'grab';
  });

  const endPointer = (e) => {
    const wasDrag = drag && drag.moved;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    canvas.style.cursor = state.hovered ? 'pointer' : 'grab';
    if (e.type === 'pointerup' && drag && !wasDrag && state.mode === 'town') {
      const hit = itemAt(e.clientX, e.clientY);
      const now = performance.now();
      if (hit && hit.type !== 'speaker' && lastTap.id === hit.id && now - lastTap.time < 350) {
        Village.events.onEnter(hit);
        lastTap = { time: 0, id: null };
      } else {
        Village.events.onTap(hit);
        lastTap = { time: now, id: hit ? hit.id : null };
      }
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (state.mode === 'town') zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
    keys.add(k);
    if (state.mode !== 'town') return;
    if (k === '+' || k === '=') zoomAt(1.25);
    if (k === '-' || k === '_') zoomAt(0.8);
    if (k === 'q') spin(-1);
    if (k === 'e') spin(1);
    if (k === 'r') tilt(0.12);
    if (k === 'f') tilt(-0.12);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('resize', () => { resize(); clampCamera(); });

  // ---------- shared with ui.js and audio.js ----------
  const refresh = () => {
    state.version += 1;
    spriteCache.clear();
    groundCache.clear();
    if (Village.clearInteriors) Village.clearInteriors();
  };

  Village.state = state;
  Village.camera = camera;
  Village.zoomAt = zoomAt;
  Village.resetView = resetView;
  Village.flyTo = flyTo;
  Village.spin = spin;
  Village.tilt = tilt;
  // Jump straight to a view: turn (yaw) and tilt (elev), keeping the same spot in the middle.
  Village.lookFrom = (yaw, elev) => { state.spin = null; orbitTo(yaw, elev, unproject(camera.x, camera.y)); };
  Village.setOrbitMode = (on) => { state.orbitMode = on; };
  Village.orbitTo = (yaw, elev) => orbitTo(yaw, elev, unproject(camera.x, camera.y));
  Village.season = season;
  Village.todaysEvent = todaysEvent;
  Village.setSeason = (choice) => { state.seasonChoice = choice; refresh(); };
  Village.signFor = signFor;
  Village.saveSign = saveSign;
  Village.resetSign = resetSign;
  Village.savedSigns = () => saved;
  Village.launchFirework = launchFirework;
  Village.speakerScreenPos = () => {
    const [vx, vy] = rotPoint(Village.speakerTower.x, Village.speakerTower.y, state.rotation);
    const p = proj(vx, vy, 60);
    return { x: (p.x - camera.x) * camera.zoom + cssW / 2, y: (p.y - camera.y) * camera.zoom + cssH / 2 };
  };
  // How far the view center is from the speaker, in tiles (for music volume).
  Village.listenerDistance = () => {
    const g0 = unproject(camera.x, camera.y);
    const [vx, vy] = rotPoint(Village.speakerTower.x, Village.speakerTower.y, state.rotation);
    return Math.hypot(g0.x - vx, g0.y - vy);
  };
  Village.events = { onTap: () => {}, onEnter: () => {} };

  // Load all building art up front so spinning doesn't pop.
  Village.buildings.forEach((b) => (b.art || []).forEach((view) => getImage(artSrc(b, view))));

  resize();
  resetView();
  requestAnimationFrame(frame);
})();
