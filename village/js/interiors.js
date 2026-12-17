// interiors.js — the inside of every building, drawn by code (no outside art needed).
// Room rules: a standing person is one twelfth of the room's height, so furniture is small with open floor.
// The room fills the picture. The back wall is a thin strip at the top; one door sits in the middle of a
// thin wall at the bottom. No people: characters are added on top later. Each room has one owner's desk and chair.

window.Village = window.Village || {};

(() => {
  const P = Village.PALETTE;
  const W = 480, H = 320;          // room size in pixels
  const WALL = 20, SIDE = 6, BOT = 8;
  const PERSON = Math.round(H / 12); // how tall a standing person will be (about 27 px)

  const makeRng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shade = (hex, amt) => {
    const n = parseInt(hex.slice(1), 16);
    const mix = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
    return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
  };
  const rect = (ctx, x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const dot = (ctx, x, y, color) => rect(ctx, x, y, 1, 1, color);
  const circle = (ctx, cx, cy, r, color) => {
    ctx.fillStyle = color;
    for (let dy = -r; dy <= r; dy += 1) {
      const dx = Math.floor(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(Math.round(cx - dx), Math.round(cy + dy), dx * 2 + 1, 1);
    }
  };
  const ring = (ctx, cx, cy, r, color) => {
    for (let a = 0; a < 360; a += 2) { const t = (a * Math.PI) / 180; dot(ctx, cx + Math.cos(t) * r, cy + Math.sin(t) * r, color); }
  };
  const withAlpha = (ctx, a, fn) => { ctx.save(); ctx.globalAlpha = a; fn(); ctx.restore(); };
  // A soft pool of light on the floor (stepped, not blurred).
  const pool = (ctx, cx, cy, r, color, a = 0.06) => withAlpha(ctx, a, () => { for (let i = r; i > 0; i -= Math.max(2, Math.floor(r / 5))) circle(ctx, cx, cy, i, color); });
  const shadow = (ctx, x, y, w, h) => withAlpha(ctx, 0.35, () => rect(ctx, x + 2, y + 2, w, h, P.obsidian));

  // ---------- floors ----------
  const FLOORS = {
    marble: (ctx, rng, base, vein) => {
      rect(ctx, 0, 0, W, H, base);
      for (let y = 0; y < H; y += 40) for (let x = 0; x < W; x += 40) if (((x + y) / 40) % 2) rect(ctx, x, y, 40, 40, shade(base, 0.035));
      withAlpha(ctx, 0.3, () => {
        for (let i = 0; i < 26; i += 1) {
          let x = rng() * W, y = rng() * H;
          const dir = rng() < 0.5 ? 1 : -1;
          for (let s = 0; s < 30 + rng() * 60; s += 1) { dot(ctx, x, y, vein); x += dir; y += rng() < 0.55 ? 1 : 0; if (rng() < 0.1) x += dir; }
        }
      });
      for (let v = 40; v < W; v += 40) withAlpha(ctx, 0.5, () => rect(ctx, v, 0, 1, H, shade(base, -0.3)));
      for (let v = 40; v < H; v += 40) withAlpha(ctx, 0.5, () => rect(ctx, 0, v, W, 1, shade(base, -0.3)));
    },
    wood: (ctx, rng, base) => {
      for (let y = 0; y < H; y += 8) {
        rect(ctx, 0, y, W, 8, shade(base, (rng() - 0.5) * 0.14));
        rect(ctx, 0, y, W, 1, shade(base, -0.3));
        for (let x = rng() * 70; x < W; x += 50 + rng() * 60) rect(ctx, x, y, 1, 8, shade(base, -0.3));
      }
    },
    concrete: (ctx, rng, base) => {
      rect(ctx, 0, 0, W, H, base);
      for (let i = 0; i < 1800; i += 1) dot(ctx, rng() * W, rng() * H, shade(base, rng() < 0.5 ? 0.07 : -0.12));
      for (let v = 80; v < W; v += 80) rect(ctx, v, 0, 1, H, shade(base, -0.3));
      for (let v = 80; v < H; v += 80) rect(ctx, 0, v, W, 1, shade(base, -0.3));
    },
    tile: (ctx, rng, base, alt) => {
      for (let y = 0; y < H; y += 20) for (let x = 0; x < W; x += 20) {
        rect(ctx, x, y, 20, 20, ((x + y) / 20) % 2 ? base : alt);
        rect(ctx, x, y, 20, 1, shade(base, -0.3));
        rect(ctx, x, y, 1, 20, shade(base, -0.3));
      }
    },
  };

  // The empty room: polished floor, thin back wall, side walls, thin bottom wall with one centered door.
  const shell = (ctx, b, floor, base, second, opt = {}) => {
    const rng = makeRng(Math.round(b.x * 7 + b.y * 13) + 5);
    FLOORS[floor](ctx, rng, base, second || shade(base, 0.25));
    // Polished sheen.
    withAlpha(ctx, 0.035, () => { [60, 210, 330].forEach((o) => { for (let y = WALL; y < H - BOT; y += 1) rect(ctx, o + (H - y) * 0.55, y, 30, 1, '#ffffff'); }); });
    // Darker toward the walls, so the middle of the room glows.
    for (let i = 0; i < 5; i += 1) withAlpha(ctx, 0.045, () => { const k = i * 9; rect(ctx, 0, 0, W, WALL + 14 + k, P.obsidian); rect(ctx, 0, H - 22 - k, W, 22 + k, P.obsidian); rect(ctx, 0, 0, 16 + k, H, P.obsidian); rect(ctx, W - 16 - k, 0, 16 + k, H, P.obsidian); });
    pool(ctx, W / 2, H / 2 + 10, 170, '#ffffff', 0.02);
    // Inlay border set into the floor.
    const inlay = opt.inlay || P.gold;
    const m = 14;
    rect(ctx, SIDE + m, WALL + m, W - (SIDE + m) * 2, 1, inlay);
    rect(ctx, SIDE + m, H - BOT - m, W - (SIDE + m) * 2, 1, inlay);
    rect(ctx, SIDE + m, WALL + m, 1, H - WALL - BOT - m * 2, inlay);
    rect(ctx, W - SIDE - m - 1, WALL + m, 1, H - WALL - BOT - m * 2 + 1, inlay);
    { const q = m + 4, c2 = shade(inlay, -0.45);
      rect(ctx, SIDE + q, WALL + q, W - (SIDE + q) * 2, 1, c2); rect(ctx, SIDE + q, H - BOT - q, W - (SIDE + q) * 2, 1, c2);
      rect(ctx, SIDE + q, WALL + q, 1, H - WALL - BOT - q * 2, c2); rect(ctx, W - SIDE - q - 1, WALL + q, 1, H - WALL - BOT - q * 2 + 1, c2);
      [[SIDE + m, WALL + m], [W - SIDE - m - 5, WALL + m], [SIDE + m, H - BOT - m - 4], [W - SIDE - m - 5, H - BOT - m - 4]].forEach(([x, y]) => { rect(ctx, x, y, 5, 5, inlay); rect(ctx, x + 1, y + 1, 3, 3, shade(inlay, -0.5)); }); }
    // Back wall: a thin strip.
    const wall = opt.wall || b.wall || '#26232c';
    rect(ctx, 0, 0, W, WALL, wall);
    for (let x = 24; x < W; x += 24) rect(ctx, x, 0, 1, WALL, shade(wall, -0.25));
    rect(ctx, 0, 0, W, 2, shade(wall, 0.3));
    rect(ctx, 0, WALL - 2, W, 1, P.gold);
    rect(ctx, 0, WALL - 1, W, 1, b.neon || P.cyan);
    withAlpha(ctx, 0.18, () => rect(ctx, 0, WALL, W, 4, b.neon || P.cyan));
    // Side walls and the thin bottom wall.
    rect(ctx, 0, WALL, SIDE, H - WALL, shade(wall, -0.2));
    rect(ctx, W - SIDE, WALL, SIDE, H - WALL, shade(wall, -0.4));
    rect(ctx, SIDE, WALL, 1, H - WALL - BOT, P.gold);
    rect(ctx, W - SIDE - 1, WALL, 1, H - WALL - BOT, shade(P.gold, -0.3));
    rect(ctx, 0, H - BOT, W, BOT, shade(wall, -0.5));
    rect(ctx, 0, H - BOT, W, 1, P.gold);
    // One door, centered in the bottom wall, with a welcome mat inside.
    const dw = 32, dx = W / 2 - dw / 2;
    rect(ctx, dx - 2, H - BOT, dw + 4, BOT, P.gold);
    rect(ctx, dx, H - BOT + 1, dw, BOT - 1, b.doorGlow || P.goldLight);
    rect(ctx, W / 2, H - BOT + 1, 1, BOT - 1, shade(P.gold, -0.5));
    rect(ctx, dx - 2, H - BOT - 9, dw + 4, 7, shade(inlay, -0.45));
    rect(ctx, dx, H - BOT - 8, dw, 5, shade(inlay, -0.2));
    pool(ctx, W / 2, H - BOT - 8, 26, b.doorGlow || P.goldLight, 0.05);
    // Wall lights: sconces down both sides and downlights under the back wall.
    const glow = opt.glow || b.neon || P.goldLight;
    for (let y = WALL + 34; y < H - BOT - 20; y += 56) { [SIDE, W - SIDE - 3].forEach((x, k) => { rect(ctx, x, y, 3, 6, P.gold); rect(ctx, x + (k ? 0 : 1), y + 1, 2, 4, P.bone); pool(ctx, x + (k ? -4 : 6), y + 3, 18, glow, 0.035); }); }
    for (let x = 48; x < W; x += 64) withAlpha(ctx, 0.05, () => { for (let k = 0; k < 14; k += 1) rect(ctx, x - 3 - k / 2, WALL + k, 6 + k, 1, glow); });
    (opt.art || []).forEach(([x, w, c1, c2]) => { rect(ctx, x - 1, 3, w + 2, WALL - 8, P.gold); rect(ctx, x, 4, w, WALL - 10, c1); rect(ctx, x + 2, 6, Math.floor(w / 2), WALL - 14, c2); rect(ctx, x + w - 5, 5, 3, 3, P.bone); withAlpha(ctx, 0.08, () => rect(ctx, x - 3, WALL, w + 6, 6, P.bone)); });
    // The building's symbol on the back wall.
    const bmp = Village.ISO.SYMBOLS[b.symbol] || Village.ISO.SYMBOLS.star;
    const sx = Math.round(W / 2 - bmp[0].length), sy = Math.max(2, Math.round((WALL - 2 - bmp.length * 2) / 2));
    rect(ctx, sx - 5, 1, bmp[0].length * 2 + 10, WALL - 4, P.obsidian);
    bmp.forEach((row, ry) => [...row].forEach((c, rx) => { if (c === 'x') rect(ctx, sx + rx * 2, sy + ry * 2, 2, 2, b.symbolColor || P.goldLight); }));
    return rng;
  };

  // ---------- furniture, all sized for a 27 px person ----------
  const chair = (ctx, x, y, c, backAt = 'top') => {
    shadow(ctx, x, y, 9, 9);
    rect(ctx, x, y, 9, 9, c);
    rect(ctx, x + 1, y + 1, 7, 7, shade(c, 0.15));
    if (backAt === 'top') rect(ctx, x, y, 9, 3, shade(c, -0.35));
    if (backAt === 'bottom') rect(ctx, x, y + 6, 9, 3, shade(c, -0.35));
    if (backAt === 'left') rect(ctx, x, y, 3, 9, shade(c, -0.35));
    if (backAt === 'right') rect(ctx, x + 6, y, 3, 9, shade(c, -0.35));
  };
  const stool = (ctx, x, y, c) => { shadow(ctx, x - 3, y - 3, 7, 7); circle(ctx, x, y, 3, shade(c, -0.3)); circle(ctx, x, y - 1, 2, c); };
  const desk = (ctx, x, y, w, h, top, trim) => {
    shadow(ctx, x, y, w, h + 4);
    rect(ctx, x, y + h, w, 4, shade(top, -0.45));
    rect(ctx, x, y, w, h, top);
    rect(ctx, x, y, w, 1, shade(top, 0.3));
    if (trim) { rect(ctx, x, y + h - 1, w, 1, trim); rect(ctx, x, y, 1, h, trim); rect(ctx, x + w - 1, y, 1, h, trim); }
  };
  const monitor = (ctx, x, y, c) => { rect(ctx, x, y, 9, 6, P.obsidian); rect(ctx, x + 1, y + 1, 7, 4, c); dot(ctx, x + 2, y + 2, P.bone); rect(ctx, x + 4, y + 6, 1, 1, '#55515e'); };
  // The owner's spot: rug, spotlight, gold-trimmed desk, screens and one chair.
  const ownerDesk = (ctx, cx, y, c = {}) => {
    const w = c.w || 44;
    rect(ctx, cx - w / 2 - 14, y - 16, w + 28, 44, shade(c.rug || P.purple, -0.35));
    rect(ctx, cx - w / 2 - 12, y - 14, w + 24, 40, c.rug || P.purple);
    rect(ctx, cx - w / 2 - 12, y - 14, w + 24, 1, P.gold);
    rect(ctx, cx - w / 2 - 12, y + 25, w + 24, 1, P.gold);
    pool(ctx, cx, y + 4, 34, c.light || P.goldLight, 0.07);
    chair(ctx, cx - 5, y - 11, c.chair || '#3a3038', 'top');
    desk(ctx, cx - w / 2, y, w, 13, c.top || '#2a2228', P.gold);
    (c.screens || [P.cyan]).forEach((col, i, arr) => monitor(ctx, cx - (arr.length * 11) / 2 + i * 11 + 1, y + 2, col));
    rect(ctx, cx + w / 2 - 6, y + 3, 3, 3, P.goldLight);
  };
  const sofa = (ctx, x, y, w, c) => {
    shadow(ctx, x, y, w, 14);
    rect(ctx, x, y, w, 14, shade(c, -0.3));
    rect(ctx, x + 3, y + 4, w - 6, 9, c);
    for (let i = x + 3 + (w - 6) / 3; i < x + w - 4; i += (w - 6) / 3) rect(ctx, i, y + 4, 1, 9, shade(c, -0.25));
    rect(ctx, x + 3, y + 4, w - 6, 1, shade(c, 0.25));
  };
  const table = (ctx, x, y, w, h, top) => { shadow(ctx, x, y, w, h + 3); rect(ctx, x, y + h, w, 3, shade(top, -0.45)); rect(ctx, x, y, w, h, top); rect(ctx, x, y, w, 1, shade(top, 0.3)); rect(ctx, x + 2, y + 2, w - 4, 1, shade(top, 0.12)); };
  const roundTable = (ctx, cx, cy, r, top) => { withAlpha(ctx, 0.35, () => circle(ctx, cx + 2, cy + 3, r, P.obsidian)); circle(ctx, cx, cy + 2, r, shade(top, -0.45)); circle(ctx, cx, cy, r, top); circle(ctx, cx - 1, cy - 1, r - 3, shade(top, 0.1)); };
  const plant = (ctx, x, y) => {
    withAlpha(ctx, 0.35, () => circle(ctx, x + 2, y + 3, 7, P.obsidian));
    rect(ctx, x - 4, y, 9, 7, '#17161b'); rect(ctx, x - 4, y, 9, 1, P.gold); rect(ctx, x - 4, y + 6, 9, 1, P.gold);
    circle(ctx, x, y - 4, 7, '#16301f'); circle(ctx, x - 2, y - 5, 5, '#22472c'); circle(ctx, x + 2, y - 2, 4, '#2f5a38');
    [[-5, -7], [4, -8], [-1, -10], [6, -3], [-6, -2], [1, -5], [3, -1]].forEach(([dx, dy], i) => dot(ctx, x + dx, y + dy, i % 2 ? '#7FD06A' : '#5c8a52'));
  };
  const rug = (ctx, x, y, w, h, c) => { rect(ctx, x, y, w, h, shade(c, -0.35)); rect(ctx, x + 2, y + 2, w - 4, h - 4, c); rect(ctx, x + 5, y + 5, w - 10, 1, shade(c, 0.25)); rect(ctx, x + 5, y + h - 6, w - 10, 1, shade(c, 0.25)); };
  // A built-in shelf against the back wall, with rows of small coloured things.
  const shelf = (ctx, x, w, colors, body = '#3a2c24') => {
    shadow(ctx, x, WALL + 1, w, 10);
    rect(ctx, x, WALL + 1, w, 10, body);
    rect(ctx, x, WALL + 1, w, 1, shade(body, 0.3));
    for (let i = x + 2, k = 0; i + 3 < x + w; i += 4, k += 1) rect(ctx, i, WALL + 3, 3, 6, colors[k % colors.length]);
    rect(ctx, x, WALL + 10, w, 1, P.gold);
  };
  // A slim screen mounted on the back wall.
  const wallScreen = (ctx, x, w, c, bars = true) => {
    rect(ctx, x - 1, 3, w + 2, WALL - 7, P.obsidian);
    rect(ctx, x, 4, w, WALL - 9, shade(c, -0.7));
    if (bars) for (let i = 0; i * 4 + 3 < w; i += 1) { const bh = 2 + ((i * 5) % (WALL - 13)); rect(ctx, x + 2 + i * 4, WALL - 6 - bh, 2, bh, i % 3 ? c : P.magenta); }
    withAlpha(ctx, 0.1, () => rect(ctx, x - 3, WALL, w + 6, 6, c));
  };
  const crate = (ctx, x, y, s, c) => { shadow(ctx, x, y, s, s); rect(ctx, x, y, s, s, c); rect(ctx, x, y, s, 1, shade(c, 0.3)); rect(ctx, x + s / 2, y, 1, s, shade(c, -0.3)); rect(ctx, x, y + s - 2, s, 2, shade(c, -0.4)); };
  const glassCase = (ctx, x, y, w, h, inner) => { shadow(ctx, x, y, w, h); rect(ctx, x, y, w, h, '#2a2830'); rect(ctx, x + 1, y + 1, w - 2, h - 2, '#16323a'); inner(); withAlpha(ctx, 0.25, () => rect(ctx, x + 1, y + 1, w - 2, 2, '#c8fff4')); rect(ctx, x, y + h - 1, w, 1, P.gold); };
  // A dress form: a torso on a stand, used to show clothes without drawing a person.
  const dressForm = (ctx, x, y, c) => { circle(ctx, x + 3, y + 13, 4, '#d9d0bf'); circle(ctx, x + 3, y + 12, 3, P.bone); rect(ctx, x + 3, y + 6, 1, 6, '#6a6672'); rect(ctx, x, y, 7, 7, c); rect(ctx, x, y, 7, 1, shade(c, 0.3)); rect(ctx, x + 2, y - 1, 3, 1, '#6a6672'); };

  const seats = (ctx, x, y, n, gap, c, backAt) => { for (let i = 0; i < n; i += 1) chair(ctx, x + i * gap, y, c, backAt); };

  // A low cabinet against a side wall, with small objects on top.
  const credenza = (ctx, side, y, h, items, body = '#2a2228') => {
    const x = side === 'L' ? SIDE + 1 : W - SIDE - 11;
    shadow(ctx, x, y, 10, h); rect(ctx, x, y, 10, h, body); rect(ctx, x, y, 10, 1, shade(body, 0.3));
    rect(ctx, side === 'L' ? x + 9 : x, y, 1, h, P.gold);
    for (let i = 0, yy = y + 3; yy + 5 < y + h; yy += 8, i += 1) { rect(ctx, x + 3, yy, 4, 5, items[i % items.length]); dot(ctx, x + 3, yy, P.bone); }
  };
  const floorLamp = (ctx, x, y, c = P.goldLight) => { pool(ctx, x, y, 20, c, 0.06); circle(ctx, x, y, 3, '#17161b'); circle(ctx, x, y, 2, c); dot(ctx, x, y, P.bone); };
  // A plinth with one lit object on it.
  const pedestal = (ctx, x, y, c) => { pool(ctx, x + 5, y + 5, 14, P.bone, 0.06); shadow(ctx, x, y, 10, 10); rect(ctx, x, y, 10, 10, '#1d1b20'); rect(ctx, x, y, 10, 1, P.gold); rect(ctx, x, y + 9, 10, 1, P.gold); circle(ctx, x + 5, y + 4, 3, shade(c, -0.3)); circle(ctx, x + 4, y + 3, 2, c); dot(ctx, x + 3, y + 2, P.bone); };
  // The glow of a ceiling chandelier on the floor below it.
  const lightRing = (ctx, cx, cy, r, c = P.goldLight) => { pool(ctx, cx, cy, r, c, 0.035); for (let a = 0; a < 8; a += 1) { const t = (a * Math.PI) / 4; withAlpha(ctx, 0.5, () => dot(ctx, cx + Math.cos(t) * r * 0.5, cy + Math.sin(t) * r * 0.5, c)); } };
  const line = (ctx, x0, y0, x1, y1, c, t = 1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i += 1) rect(ctx, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, t, t, c); };

  // ---------- the rooms ----------
  const ROOMS = {
    // Town Hall: the chief of staff's command hall and the morning meeting table.
    townhall: (ctx, b) => {
      shell(ctx, b, 'marble', '#17161b', '#b89a63');
      [40, 96, 344, 400].forEach((x, i) => wallScreen(ctx, x, 40, i % 2 ? P.purpleLight : P.cyan));
      ownerDesk(ctx, 240, 58, { rug: '#3a2548', screens: [P.goldLight, P.cyan], w: 52 });
      rug(ctx, 138, 148, 204, 84, '#2e1f3c'); rect(ctx, 144, 154, 192, 1, P.gold); rect(ctx, 144, 225, 192, 1, P.gold);
      rug(ctx, 20, 254, 88, 34, '#2e1f3c'); rug(ctx, 372, 254, 88, 34, '#2e1f3c');
      ring(ctx, 240, 190, 78, P.gold); ring(ctx, 240, 190, 74, shade(P.gold, -0.4));
      table(ctx, 165, 180, 150, 20, '#2b2430');
      rect(ctx, 165, 189, 150, 1, P.gold);
      seats(ctx, 172, 167, 5, 30, P.purple, 'top');
      seats(ctx, 172, 205, 5, 30, P.purple, 'bottom');
      sofa(ctx, 28, 262, 60, '#3a2548'); sofa(ctx, 392, 262, 60, '#3a2548');
      [[28, 46], [452, 46], [28, 236], [452, 236]].forEach(([x, y]) => plant(ctx, x, y));
      pool(ctx, 240, 190, 90, P.goldLight, 0.03);
    },
    // Creative Studio: music, video and art for the creative director.
    spike: (ctx, b) => {
      shell(ctx, b, 'wood', '#2a1f1c', null, { inlay: P.magenta });
      [150, 172, 194, 280, 302, 324].forEach((x) => { circle(ctx, x, 9, 6, P.obsidian); circle(ctx, x, 9, 5, P.gold); circle(ctx, x, 9, 2, '#1d1b20'); });
      ownerDesk(ctx, 240, 62, { rug: '#5e2449', screens: [P.magenta, P.goldLight, P.magenta], w: 64, light: P.magenta });
      for (let i = 0; i < 12; i += 1) rect(ctx, 212 + i * 5, 71, 2, 2, i % 3 ? P.goldLight : P.cyan);
      [[196, 58], [278, 58]].forEach(([x, y]) => { shadow(ctx, x, y, 8, 14); rect(ctx, x, y, 8, 14, '#1d1b20'); circle(ctx, x + 4, y + 4, 2, '#3b3742'); circle(ctx, x + 4, y + 10, 2, '#3b3742'); dot(ctx, x + 4, y + 4, P.gold); });
      // Glass vocal booth with a microphone.
      rect(ctx, 26, 30, 62, 50, '#16323a'); rect(ctx, 26, 30, 62, 1, '#7FEFFF'); rect(ctx, 26, 79, 62, 1, '#7FEFFF'); rect(ctx, 26, 30, 1, 50, '#7FEFFF'); rect(ctx, 87, 30, 1, 50, '#7FEFFF');
      withAlpha(ctx, 0.15, () => rect(ctx, 28, 32, 58, 6, '#c8fff4'));
      rect(ctx, 56, 44, 1, 16, '#9aa3ab'); circle(ctx, 56, 43, 3, '#c9ccd4'); circle(ctx, 56, 62, 4, '#3a3842');
      // Filming corner: backdrop, ring light and camera.
      rug(ctx, 372, 34, 82, 62, '#e8e1d5');
      ring(ctx, 398, 104, 7, P.bone); ring(ctx, 398, 104, 6, P.goldLight); rect(ctx, 398, 111, 1, 8, '#6a6672');
      rect(ctx, 424, 100, 10, 7, '#1d1b20'); rect(ctx, 427, 97, 4, 3, '#3b3742'); dot(ctx, 432, 102, P.magenta); rect(ctx, 428, 107, 1, 10, '#6a6672'); rect(ctx, 424, 117, 9, 1, '#6a6672');
      // Art corner and lounge.
      rect(ctx, 36, 196, 2, 22, '#5a3d2c'); rect(ctx, 52, 196, 2, 22, '#5a3d2c'); rect(ctx, 30, 186, 30, 22, P.bone); rect(ctx, 33, 189, 10, 8, P.magenta); rect(ctx, 42, 194, 12, 10, P.gold); rect(ctx, 35, 199, 7, 6, P.cyan);
      rug(ctx, 170, 196, 140, 76, '#5e2449');
      sofa(ctx, 200, 204, 80, '#7a2f60'); roundTable(ctx, 240, 244, 11, '#1d1b20');
      [[452, 236], [28, 262]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Sammie J's house: executive administration and the inbox.
    sammie: (ctx, b) => {
      shell(ctx, b, 'marble', '#1c1826', '#a874de');
      // The inbox wall: glowing cubbies, lit ones are unread.
      rect(ctx, 30, 3, 150, WALL - 7, P.obsidian);
      for (let i = 0; i < 18; i += 1) for (let r = 0; r < 2; r += 1) rect(ctx, 33 + i * 8, 5 + r * 5, 6, 3, (i * 3 + r) % 4 === 0 ? P.magenta : (i + r) % 3 === 0 ? P.cyan : '#2a2636');
      wallScreen(ctx, 300, 60, P.purpleLight); wallScreen(ctx, 372, 60, P.cyan);
      ownerDesk(ctx, 240, 60, { rug: '#3a2548', screens: [P.magenta, P.purpleLight], w: 50, light: P.magenta });
      roundTable(ctx, 370, 190, 20, '#2b2238'); rect(ctx, 356, 190, 28, 1, P.gold);
      chair(ctx, 344, 186, P.purple, 'left'); chair(ctx, 388, 186, P.purple, 'right'); chair(ctx, 366, 162, P.purple, 'top'); chair(ctx, 366, 212, P.purple, 'bottom');
      rug(ctx, 46, 168, 120, 84, '#3a2548'); sofa(ctx, 66, 178, 80, '#6a3f8a'); roundTable(ctx, 106, 218, 10, '#1c1826');
      // Coordination board: a table of sorted trays.
      table(ctx, 196, 252, 88, 18, '#2a2236'); [P.magenta, P.purpleLight, P.cyan, P.goldLight, P.bone].forEach((c, i) => rect(ctx, 201 + i * 16, 255, 12, 10, c));
      [[28, 46], [452, 46], [452, 262], [28, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Finance Office: a private bank for the financial advisor.
    moneybagyo: (ctx, b) => {
      shell(ctx, b, 'marble', '#131a17', '#b89a63');
      // Vault door set into the back wall.
      circle(ctx, 240, 20, 19, P.obsidian); circle(ctx, 240, 20, 17, P.gold); circle(ctx, 240, 20, 14, '#4a3f2c'); circle(ctx, 240, 20, 11, P.goldLight); circle(ctx, 240, 20, 4, '#4a3f2c');
      [[-8, 0], [8, 0], [0, 8]].forEach(([dx, dy]) => rect(ctx, 239 + dx, 19 + dy, 3, 3, '#4a3f2c'));
      pool(ctx, 240, 44, 40, P.goldLight, 0.06);
      [50, 110, 340, 400].forEach((x) => wallScreen(ctx, x, 44, P.goldLight));
      ownerDesk(ctx, 240, 96, { rug: '#1f3d2e', screens: [P.goldLight, P.green], w: 56, top: '#17161b' });
      // Glass cases of gold bars.
      [[60, 150], [60, 204], [392, 150], [392, 204]].forEach(([x, y]) => glassCase(ctx, x, y, 30, 22, () => { for (let r = 0; r < 3; r += 1) for (let k = 0; k < 3 - r; k += 1) { rect(ctx, x + 5 + k * 7 + r * 3, y + 14 - r * 4, 6, 3, P.gold); rect(ctx, x + 5 + k * 7 + r * 3, y + 14 - r * 4, 6, 1, P.goldLight); } }));
      rug(ctx, 176, 196, 128, 70, '#1f3d2e'); sofa(ctx, 200, 206, 80, '#2f5a44'); roundTable(ctx, 240, 244, 10, '#17161b');
      [[28, 46], [452, 46], [28, 276], [452, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Intelligence Bureau: research.
    scouty: (ctx, b) => {
      shell(ctx, b, 'tile', '#161a2a', '#1a1f33', { inlay: P.cyan });
      shelf(ctx, 26, 130, [P.purpleLight, '#3a3352', P.cyan, P.bone, '#5a4f72'], '#262a40'); shelf(ctx, 324, 130, [P.cyan, '#3a3352', P.purpleLight, P.bone], '#262a40');
      wallScreen(ctx, 176, 44, P.purpleLight); wallScreen(ctx, 262, 44, P.cyan);
      ownerDesk(ctx, 240, 66, { rug: '#262a40', screens: [P.cyan, P.purpleLight, P.cyan], w: 60, light: P.cyan });
      // Round hologram map table.
      roundTable(ctx, 240, 196, 30, '#262a40'); circle(ctx, 240, 195, 23, '#0f2633');
      for (let i = 0; i < 26; i += 1) { const a = i * 1.7; dot(ctx, 240 + Math.cos(a) * (4 + (i * 3) % 18), 195 + Math.sin(a) * (3 + (i * 2) % 16), i % 4 ? P.cyan : P.magenta); }
      ring(ctx, 240, 195, 23, P.cyan); pool(ctx, 240, 195, 46, P.cyan, 0.05);
      [[196, 190, 'left'], [275, 190, 'right'], [236, 152, 'top'], [236, 232, 'bottom']].forEach(([x, y, d]) => chair(ctx, x, y, '#3a3352', d));
      // Telescope under a skylight.
      rect(ctx, 384, 150, 60, 44, '#1a2540'); withAlpha(ctx, 0.2, () => rect(ctx, 384, 150, 60, 44, P.cyan)); rect(ctx, 384, 150, 60, 1, P.cyan);
      rect(ctx, 412, 166, 2, 16, '#6a6672'); rect(ctx, 404, 182, 18, 2, '#6a6672'); rect(ctx, 398, 160, 30, 6, '#7a6c96'); rect(ctx, 398, 160, 30, 1, '#a59ac2'); dot(ctx, 427, 162, P.cyan);
      sofa(ctx, 36, 240, 70, '#3a3352');
      [[28, 46], [452, 46], [452, 262]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Maker Factory: products.
    malik: (ctx, b) => {
      shell(ctx, b, 'concrete', '#2a2928', null, { inlay: P.rust });
      shelf(ctx, 26, 150, [P.rust, P.cyan, P.goldLight, P.bone, '#55515e'], '#3a2c26');
      // Materials wall.
      for (let i = 0; i < 12; i += 1) rect(ctx, 300 + i * 12, 4, 9, WALL - 9, [P.rust, P.brick, P.gold, '#2e4a5a', P.bone, '#3a3842'][i % 6]);
      ownerDesk(ctx, 110, 80, { rug: '#3a2c26', screens: [P.cyan], w: 50, light: P.goldLight });
      rect(ctx, 122, 83, 16, 8, P.bone); rect(ctx, 124, 85, 10, 1, P.cyan); rect(ctx, 124, 88, 7, 1, P.rust);
      // Prototype bench with a robot arm.
      table(ctx, 196, 150, 90, 22, '#3b3a3f'); rect(ctx, 206, 156, 12, 8, P.cyan); rect(ctx, 224, 156, 8, 8, P.goldLight);
      circle(ctx, 262, 160, 6, '#6a6672'); rect(ctx, 262, 144, 3, 16, P.rust); rect(ctx, 252, 142, 13, 3, P.rust); rect(ctx, 250, 142, 3, 7, '#c9ccd4');
      // Conveyor with finished boxes.
      shadow(ctx, 392, 60, 22, 200); rect(ctx, 392, 60, 22, 200, '#1d1b20'); for (let y = 62; y < 258; y += 5) rect(ctx, 394, y, 18, 1, '#3b3742'); rect(ctx, 392, 60, 1, 200, '#6a6672'); rect(ctx, 413, 60, 1, 200, '#6a6672');
      [74, 112, 150, 188, 226].forEach((y, i) => crate(ctx, 397, y, 12, [P.rust, P.cyan, P.goldLight][i % 3]));
      // Finished goods on a display plinth.
      rug(ctx, 60, 200, 110, 66, '#3a2c26'); [[76, 214], [104, 214], [132, 214], [90, 238], [118, 238]].forEach(([x, y], i) => crate(ctx, x, y, 14, [P.cyan, P.rust, P.goldLight, P.bone, P.cyan][i]));
      [[452, 46], [28, 276], [452, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Newsroom: AI news.
    claudy: (ctx, b) => {
      shell(ctx, b, 'tile', '#191626', '#1d1a2b', { inlay: P.purpleLight });
      // Wall of screens.
      rect(ctx, 26, 2, 168, WALL - 5, P.obsidian); rect(ctx, 286, 2, 168, WALL - 5, P.obsidian);
      for (let i = 0; i < 14; i += 1) { const c = [P.cyan, P.purpleLight, P.magenta, '#7FEFFF'][i % 4]; [28, 288].forEach((x0) => { rect(ctx, x0 + i * 12, 4, 10, WALL - 9, shade(c, -0.6)); rect(ctx, x0 + 1 + i * 12, 6 + (i % 3), 5 + (i % 4), 1, c); rect(ctx, x0 + 1 + i * 12, 11, 7, 1, c); }); }
      // The anchor desk under studio lights.
      ownerDesk(ctx, 240, 84, { rug: '#2a2640', screens: [P.cyan, P.purpleLight], w: 70, light: P.cyan });
      [200, 240, 280].forEach((x) => { rect(ctx, x - 2, 32, 5, 4, '#3a3842'); pool(ctx, x, 60, 18, P.bone, 0.05); });
      // Camera on a tripod facing the desk.
      rect(ctx, 234, 150, 12, 8, '#1d1b20'); rect(ctx, 238, 146, 4, 4, '#3b3742'); dot(ctx, 244, 152, P.magenta); rect(ctx, 239, 158, 2, 10, '#6a6672'); rect(ctx, 234, 168, 12, 1, '#6a6672');
      // Globe hologram.
      circle(ctx, 86, 190, 14, '#2a2640'); circle(ctx, 86, 188, 12, '#3a3655'); ring(ctx, 86, 176, 13, P.cyan); for (let d = -8; d <= 8; d += 8) rect(ctx, 86 - Math.sqrt(169 - d * d), 176 + d, Math.sqrt(169 - d * d) * 2, 1, shade(P.cyan, -0.4)); rect(ctx, 86, 163, 1, 26, shade(P.cyan, -0.4)); pool(ctx, 86, 180, 30, P.cyan, 0.06);
      // Server racks.
      [150, 182, 214].forEach((y) => { shadow(ctx, 420, y, 26, 22); rect(ctx, 420, y, 26, 22, '#161a1e'); for (let r = 0; r < 4; r += 1) { rect(ctx, 423, y + 3 + r * 5, 20, 2, '#262c31'); dot(ctx, 440, y + 3 + r * 5, r % 2 ? P.cyan : P.magenta); } });
      sofa(ctx, 190, 250, 100, '#3a3655');
      [[28, 46], [452, 46], [28, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // BLANDSHEEP Store: a luxury streetwear boutique.
    blandsheep: (ctx, b) => {
      shell(ctx, b, 'marble', '#1a1d1a', '#7fd06a', { inlay: P.green });
      // Sneaker wall.
      rect(ctx, 28, 2, 160, WALL - 5, P.obsidian); for (let i = 0; i < 16; i += 1) for (let r = 0; r < 2; r += 1) { rect(ctx, 31 + i * 10, 4 + r * 6, 7, 3, [P.bone, P.green, P.gold, '#3a3842'][(i + r) % 4]); dot(ctx, 31 + i * 10, 6 + r * 6, P.obsidian); }
      // Fitting room with a curtain.
      rect(ctx, 392, 22, 62, 46, '#252a25'); rect(ctx, 392, 67, 62, 2, P.gold); for (let x = 394; x < 452; x += 4) rect(ctx, x, 56, 3, 11, x % 8 ? '#2f5a38' : '#3f7a4a'); rect(ctx, 414, 28, 18, 22, '#9fb7c4'); rect(ctx, 414, 28, 18, 1, P.bone);
      // Oni mural set into the floor as an inlay.
      const oni = Village.ISO.ONI, cols = { g: '#3fae5a', d: '#22663a', o: '#E2A04F', k: P.obsidian, w: P.bone };
      ring(ctx, 240, 176, 44, P.green); ring(ctx, 240, 176, 41, shade(P.green, -0.5));
      oni.forEach((row, ry) => [...row].forEach((c, rx) => { if (cols[c]) rect(ctx, 207 + rx * 6, 148 + ry * 6, 6, 6, cols[c]); }));
      withAlpha(ctx, 0.5, () => rect(ctx, 200, 140, 80, 74, '#1a1d1a'));
      // Clothing racks.
      [[52, 110], [52, 190], [360, 110], [360, 190]].forEach(([x, y], k) => { shadow(ctx, x, y, 68, 12); rect(ctx, x, y, 68, 2, '#c9ccd4'); rect(ctx, x, y, 2, 14, '#9aa3ab'); rect(ctx, x + 66, y, 2, 14, '#9aa3ab'); for (let j = 0; j < 9; j += 1) { const c = [P.obsidian, P.gold, '#3fae5a', P.bone, '#2a2830', P.rust][(j + k) % 6]; rect(ctx, x + 4 + j * 7, y + 2, 5, 9, c); rect(ctx, x + 4 + j * 7, y + 2, 5, 1, shade(c, 0.3)); } });
      // Dress forms on plinths (torsos on stands, not people).
      [[150, 96, P.obsidian], [320, 96, '#3fae5a'], [150, 236, P.gold], [320, 236, P.bone]].forEach(([x, y, c]) => { rect(ctx, x - 4, y + 12, 16, 8, '#2a2830'); rect(ctx, x - 4, y + 12, 16, 1, P.gold); dressForm(ctx, x, y, c); pool(ctx, x + 3, y + 10, 16, P.bone, 0.05); });
      // Cash desk by the door for the shop keeper.
      ownerDesk(ctx, 240, 262, { rug: '#22332a', screens: [P.green], w: 46, light: P.green });
      [[28, 46], [28, 276], [452, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Ramen Shop: where the whole team debriefs at night.
    ramen: (ctx, b) => {
      shell(ctx, b, 'wood', '#3a2a20', null, { inlay: '#E2A04F', wall: '#2a2522', art: [[60, 30, '#873E35', '#E2A04F'], [130, 22, '#1f3a26', P.bone], [330, 22, '#1f3a26', P.bone], [390, 30, '#873E35', '#E2A04F']] });
      // Open kitchen along the back wall.
      rect(ctx, 26, WALL, 428, 12, '#55515e'); rect(ctx, 26, WALL, 428, 1, '#c9ccd4');
      [60, 110, 160, 320, 370, 420].forEach((x, i) => { circle(ctx, x, WALL + 6, 4, '#1d1b20'); circle(ctx, x, WALL + 6, 3, i % 2 ? P.rust : '#E2A04F'); });
      rect(ctx, 220, WALL + 2, 40, 8, '#2a2830'); for (let x = 224; x < 258; x += 6) rect(ctx, x, WALL + 4, 4, 4, '#3fae5a');
      // Counter with stools.
      table(ctx, 40, 56, 400, 12, '#6a4a36'); rect(ctx, 40, 67, 400, 1, P.gold);
      for (let x = 60; x <= 420; x += 30) { stool(ctx, x, 80, '#873E35'); circle(ctx, x, 61, 3, P.bone); circle(ctx, x, 61, 2, '#E2A04F'); }
      [50, 240, 430].forEach((x) => { rect(ctx, x - 3, 38, 7, 9, '#E2A04F'); rect(ctx, x - 3, 38, 7, 1, P.bone); pool(ctx, x, 52, 20, '#E2A04F', 0.07); });
      // The big debrief table.
      rug(ctx, 130, 138, 220, 96, '#5a2a22');
      table(ctx, 160, 174, 160, 22, '#4a3226'); rect(ctx, 160, 184, 160, 1, P.gold);
      seats(ctx, 168, 161, 5, 32, P.brick, 'top'); seats(ctx, 168, 200, 5, 32, P.brick, 'bottom');
      for (let i = 0; i < 5; i += 1) { circle(ctx, 172 + i * 32, 179, 2, P.bone); circle(ctx, 172 + i * 32, 190, 2, P.bone); }
      pool(ctx, 240, 184, 80, '#E2A04F', 0.04);
      // Small booths at the sides.
      [[36, 130], [36, 200], [406, 130], [406, 200]].forEach(([x, y]) => { table(ctx, x + 8, y + 10, 22, 14, '#4a3226'); chair(ctx, x + 14, y - 2, P.brick, 'top'); chair(ctx, x + 14, y + 30, P.brick, 'bottom'); });
      // Host desk by the door.
      ownerDesk(ctx, 150, 272, { rug: '#5a2a22', screens: ['#E2A04F'], w: 36, light: '#E2A04F' });
      [[28, 276], [452, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Arcade.
    arcade: (ctx, b) => {
      shell(ctx, b, 'tile', '#1c1826', '#241d33', { inlay: P.magenta, art: [[60, 40, '#241d33', P.magenta], [120, 40, '#241d33', P.cyan], [320, 40, '#241d33', P.goldLight], [380, 40, '#241d33', P.purpleLight]] });
      const cab = (x, y, c) => { shadow(ctx, x, y, 14, 16); rect(ctx, x, y, 14, 16, shade(c, -0.55)); rect(ctx, x + 2, y + 2, 10, 6, P.obsidian); rect(ctx, x + 3, y + 3, 8, 4, c); rect(ctx, x + 2, y + 10, 10, 3, '#18161d'); dot(ctx, x + 4, y + 11, P.goldLight); dot(ctx, x + 9, y + 11, P.magenta); pool(ctx, x + 7, y + 20, 10, c, 0.06); };
      for (let i = 0; i < 9; i += 1) { cab(40 + i * 22, 30, [P.magenta, P.cyan, P.purpleLight][i % 3]); cab(250 + i * 22, 30, [P.cyan, P.magenta, P.goldLight][i % 3]); }
      for (let i = 0; i < 5; i += 1) { cab(30, 100 + i * 30, [P.cyan, P.magenta][i % 2]); cab(436, 100 + i * 30, [P.magenta, P.cyan][i % 2]); }
      // Air hockey and a dance pad.
      table(ctx, 120, 150, 70, 36, '#1e3a44'); rect(ctx, 154, 152, 1, 32, P.bone); circle(ctx, 140, 168, 2, P.magenta); rect(ctx, 122, 152, 66, 1, P.cyan);
      rug(ctx, 290, 146, 72, 46, '#241d33'); for (let i = 0; i < 3; i += 1) for (let j = 0; j < 2; j += 1) rect(ctx, 298 + i * 20, 152 + j * 18, 16, 14, [P.magenta, P.cyan, P.goldLight, P.purpleLight, P.cyan, P.magenta][i + j * 3]);
      // Lounge and prize counter.
      sofa(ctx, 190, 226, 100, '#5a2f6a'); roundTable(ctx, 240, 208, 9, '#1c1826');
      ownerDesk(ctx, 380, 262, { rug: '#3a2548', screens: [P.magenta], w: 44, light: P.magenta });
      [[28, 284], [150, 284]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Repair Workshop.
    workshop: (ctx, b) => {
      shell(ctx, b, 'concrete', '#28292c', null, { inlay: P.goldLight });
      // Tool wall.
      rect(ctx, 30, 2, 150, WALL - 5, '#3a352d'); for (let i = 0; i < 22; i += 1) rect(ctx, 34 + i * 6.5, 4, 3, 5 + (i % 4) * 2, i % 2 ? P.goldLight : '#c9ccd4');
      wallScreen(ctx, 320, 60, P.cyan);
      // Lift pad with hazard stripes.
      rect(ctx, 170, 124, 140, 90, '#33343a'); for (let x = 170; x < 310; x += 12) { rect(ctx, x, 124, 6, 3, P.goldLight); rect(ctx, x, 211, 6, 3, P.goldLight); } rect(ctx, 170, 124, 2, 90, P.goldLight); rect(ctx, 308, 124, 2, 90, P.goldLight);
      rect(ctx, 200, 150, 14, 38, '#4a4b52'); rect(ctx, 266, 150, 14, 38, '#4a4b52'); pool(ctx, 240, 168, 46, P.cyan, 0.05);
      // Workbenches and parts.
      table(ctx, 40, 50, 90, 14, '#4a443b'); monitor(ctx, 50, 52, P.cyan); rect(ctx, 70, 54, 14, 5, P.rust); rect(ctx, 92, 53, 6, 7, '#c9ccd4');
      table(ctx, 350, 50, 90, 14, '#4a443b'); rect(ctx, 360, 54, 10, 5, '#9aa3ab'); rect(ctx, 380, 53, 16, 6, P.cyan);
      [[40, 140], [58, 150], [40, 170]].forEach(([x, y], i) => crate(ctx, x, y, 16, [P.rust, '#2e4a5a', P.brick][i]));
      [[414, 140], [404, 164]].forEach(([x, y]) => { circle(ctx, x + 8, y + 8, 9, '#1d1b20'); circle(ctx, x + 8, y + 8, 5, '#3b3742'); circle(ctx, x + 8, y + 8, 2, '#9aa3ab'); });
      ownerDesk(ctx, 110, 262, { rug: '#3a352d', screens: [P.goldLight], w: 44 });
      plant(ctx, 452, 276);
    },
    // Trading Tower.
    trading: (ctx, b) => {
      shell(ctx, b, 'marble', '#10201f', '#7fd06a', { inlay: P.green, wall: '#12303a' });
      // Ticker wall of candlestick bars.
      rect(ctx, 26, 2, 180, WALL - 5, P.obsidian); rect(ctx, 274, 2, 180, WALL - 5, P.obsidian);
      for (let i = 0; i < 28; i += 1) { const up = (i * 7) % 5 > 1, hh = 3 + (i * 3) % 8; [29, 277].forEach((x0) => { rect(ctx, x0 + 1 + i * 6.2, 15 - hh - 1, 1, hh + 2, up ? P.green : P.magenta); rect(ctx, x0 + i * 6.2, 15 - hh, 3, hh, up ? P.green : P.magenta); }); }
      ownerDesk(ctx, 240, 80, { rug: '#14332e', screens: [P.green, P.cyan, P.green, P.magenta], w: 76, light: P.green });
      // Analyst pods.
      [[70, 150], [70, 210], [360, 150], [360, 210]].forEach(([x, y]) => { desk(ctx, x, y, 50, 12, '#162a2a', P.green); monitor(ctx, x + 8, y + 2, P.green); monitor(ctx, x + 30, y + 2, P.cyan); chair(ctx, x + 20, y + 18, '#1f4a44', 'bottom'); });
      roundTable(ctx, 240, 190, 16, '#162a2a'); ring(ctx, 240, 190, 10, P.green); pool(ctx, 240, 190, 30, P.green, 0.05);
      sofa(ctx, 195, 250, 90, '#1f4a44');
      [[28, 46], [452, 46], [28, 276], [452, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // The Home: family.
    family: (ctx, b) => {
      shell(ctx, b, 'wood', '#4a3226', null, { inlay: '#F2B24C', wall: '#6b4638', art: [[196, 26, '#2e4a5a', '#F2B24C'], [380, 22, '#2f5a44', P.bone], [416, 30, '#873E35', '#F2B24C']] });
      // Kitchen along the back wall, and a fireplace.
      rect(ctx, 26, WALL, 150, 12, P.bone); rect(ctx, 26, WALL + 11, 150, 1, P.gold); rect(ctx, 40, WALL + 2, 16, 8, '#2a2830'); [44, 51].forEach((x) => circle(ctx, x, WALL + 6, 2, '#6a6672')); rect(ctx, 96, WALL + 2, 22, 8, '#9fb7c4'); rect(ctx, 140, WALL + 2, 20, 8, '#c9ccd4');
      rect(ctx, 300, WALL, 60, 14, P.brick); rect(ctx, 312, WALL + 2, 36, 10, P.obsidian); rect(ctx, 320, WALL + 6, 20, 6, '#E2A04F'); rect(ctx, 326, WALL + 4, 8, 6, P.goldLight); pool(ctx, 330, WALL + 26, 40, '#E2A04F', 0.09);
      // Living room.
      rug(ctx, 270, 60, 130, 84, '#873E35'); sofa(ctx, 290, 112, 90, '#c9a37a'); roundTable(ctx, 334, 88, 11, '#3b2a22');
      chair(ctx, 276, 78, '#c9a37a', 'left'); chair(ctx, 384, 78, '#c9a37a', 'right');
      // Dining table for six.
      table(ctx, 60, 110, 100, 26, '#6a4a36'); seats(ctx, 68, 97, 3, 36, '#873E35', 'top'); seats(ctx, 68, 140, 3, 36, '#873E35', 'bottom'); [78, 110, 142].forEach((x) => circle(ctx, x, 123, 3, P.bone));
      // Piano and a play corner.
      shadow(ctx, 380, 200, 60, 22); rect(ctx, 380, 200, 60, 22, '#17161b'); rect(ctx, 384, 214, 52, 6, P.bone); for (let x = 387; x < 434; x += 5) rect(ctx, x, 214, 2, 4, P.obsidian); stool(ctx, 410, 232, '#3b2a22');
      rug(ctx, 50, 196, 80, 60, '#2f5a44'); [[62, 208, P.magenta], [84, 226, P.cyan], [104, 210, P.goldLight]].forEach(([x, y, c]) => crate(ctx, x, y, 9, c)); circle(ctx, 76, 238, 4, P.rust);
      // The family planner's desk.
      ownerDesk(ctx, 240, 232, { rug: '#5a3a2c', screens: ['#F2B24C'], w: 46, light: '#F2B24C', top: '#3b2a22' });
      [[452, 46], [28, 276], [452, 276], [200, 46]].forEach(([x, y]) => plant(ctx, x, y));
    },
    // Signal Station: outreach.
    outreach: (ctx, b) => {
      shell(ctx, b, 'tile', '#221a2a', '#2c2333', { inlay: P.magenta });
      // World map screen.
      rect(ctx, 150, 2, 180, WALL - 5, P.obsidian); for (let i = 0; i < 46; i += 1) dot(ctx, 156 + (i * 37) % 168, 5 + (i * 11) % 9, i % 5 ? P.magenta : P.goldLight); for (let i = 0; i < 6; i += 1) rect(ctx, 160 + i * 28, 6 + (i % 3) * 2, 14, 1, shade(P.magenta, -0.4));
      ownerDesk(ctx, 240, 64, { rug: '#3a2548', screens: [P.magenta, P.goldLight], w: 52, light: P.magenta });
      // Call pods.
      [[40, 44], [40, 110], [40, 176]].forEach(([x, y]) => { rect(ctx, x, y, 44, 40, '#2c2333'); rect(ctx, x, y, 44, 1, P.magenta); rect(ctx, x, y + 39, 44, 1, P.magenta); rect(ctx, x, y, 1, 40, P.magenta); desk(ctx, x + 6, y + 6, 30, 8, '#1d1b20'); monitor(ctx, x + 16, y + 6, P.magenta); chair(ctx, x + 17, y + 20, '#5a2f6a', 'bottom'); });
      // Mail-out table with paper planes.
      table(ctx, 360, 60, 84, 24, '#2c2333'); [[370, 66], [392, 70], [414, 64], [430, 72]].forEach(([x, y]) => { rect(ctx, x, y, 7, 1, P.bone); rect(ctx, x + 2, y + 1, 4, 1, P.bone); dot(ctx, x + 5, y - 1, P.bone); });
      [[372, 100], [400, 100], [428, 100]].forEach(([x, y]) => crate(ctx, x, y, 12, P.bone));
      // Welcome lounge by the door.
      rug(ctx, 150, 170, 180, 96, '#3a2548'); sofa(ctx, 170, 180, 60, '#8a2f6a'); sofa(ctx, 250, 180, 60, '#8a2f6a'); roundTable(ctx, 240, 224, 12, '#1d1b20');
      chair(ctx, 200, 236, '#8a2f6a', 'bottom'); chair(ctx, 272, 236, '#8a2f6a', 'bottom');
      [[390, 190], [430, 230]].forEach(([x, y]) => { rect(ctx, x - 1, y - 12, 5, 12, P.goldLight); pool(ctx, x + 1, y, 16, P.goldLight, 0.07); });
      [[452, 46], [28, 276], [452, 276]].forEach(([x, y]) => plant(ctx, x, y));
    },
  };

  // Extra fit-out for each room: the things that make it rich and plainly about its job.
  const EXTRAS = {
    townhall: (ctx) => {
      credenza(ctx, 'L', 96, 60, [P.goldLight, P.cyan, P.bone]); credenza(ctx, 'R', 96, 60, [P.goldLight, P.purpleLight, P.bone]);
      // Day, week and month agenda boards.
      [[352, P.goldLight], [384, P.cyan], [416, P.purpleLight]].forEach(([x, c]) => { pool(ctx, x + 11, 120, 16, c, 0.06); shadow(ctx, x, 104, 22, 7); rect(ctx, x, 104, 22, 7, P.obsidian); rect(ctx, x + 1, 105, 20, 4, shade(c, -0.5)); for (let i = 0; i < 4; i += 1) rect(ctx, x + 2 + i * 5, 106, 3, 2, c); });
      // Model of the town on a round table.
      roundTable(ctx, 84, 118, 17, '#2b2430'); circle(ctx, 84, 117, 12, '#14222a'); [[78, 112, 4, P.cyan], [86, 110, 3, P.magenta], [82, 120, 5, P.goldLight], [90, 118, 3, P.purpleLight], [76, 121, 3, P.green]].forEach(([x, y, z, c]) => { rect(ctx, x, y, z, z, shade(c, -0.4)); rect(ctx, x, y, z, 1, c); });
      lightRing(ctx, 240, 190, 64); pedestal(ctx, 186, 284, P.gold); pedestal(ctx, 284, 284, P.gold);
      floorLamp(ctx, 98, 270); floorLamp(ctx, 382, 270);
      chair(ctx, 150, 186, P.purple, 'left'); chair(ctx, 321, 186, P.purple, 'right');
    },
    spike: (ctx) => {
      // Filming sweep: a seamless backdrop that fades down the floor, with two softboxes.
      for (let y = 0; y < 62; y += 1) rect(ctx, 372, 34 + y, 82, 1, shade('#e8e1d5', -0.5 * (y / 62)));
      rect(ctx, 370, 30, 86, 5, '#c9c2b4'); rect(ctx, 370, 30, 86, 1, P.bone); rect(ctx, 411, 62, 5, 1, P.magenta); rect(ctx, 413, 60, 1, 5, P.magenta);
      [[362, 84], [456, 84]].forEach(([x, y]) => { rect(ctx, x, y, 8, 10, P.bone); rect(ctx, x, y, 8, 1, '#3b3742'); rect(ctx, x + 3, y + 10, 1, 6, '#6a6672'); pool(ctx, x + 4, y - 6, 16, P.bone, 0.06); });
      // Keyboard, guitars and vinyl.
      shadow(ctx, 120, 118, 50, 11); rect(ctx, 120, 118, 50, 11, '#17161b'); rect(ctx, 122, 123, 46, 5, P.bone); for (let x = 124; x < 167; x += 4) rect(ctx, x, 123, 2, 3, P.obsidian); stool(ctx, 145, 138, '#7a2f60');
      [[108, 40, P.rust], [122, 40, P.gold], [136, 40, P.cyan]].forEach(([x, y, c]) => { rect(ctx, x - 1, y - 9, 2, 11, '#c9a37a'); rect(ctx, x - 2, y - 11, 4, 3, '#17161b'); circle(ctx, x, y + 5, 4, shade(c, -0.35)); circle(ctx, x, y + 4, 3, c); circle(ctx, x, y + 1, 2, c); dot(ctx, x, y + 4, P.obsidian); });
      [[324, 34], [340, 34]].forEach(([x, y]) => { crate(ctx, x, y, 13, '#5a3d2c'); for (let i = 0; i < 5; i += 1) rect(ctx, x + 1 + i * 2.4, y + 1, 1, 9, [P.magenta, P.gold, P.cyan, P.bone, P.purpleLight][i]); });
      credenza(ctx, 'R', 150, 56, [P.gold, P.magenta, P.goldLight]); credenza(ctx, 'L', 100, 60, [P.cyan, P.gold, P.magenta]);
      floorLamp(ctx, 322, 206, P.magenta); floorLamp(ctx, 158, 206, P.goldLight); lightRing(ctx, 240, 232, 50, P.magenta);
      chair(ctx, 180, 236, '#7a2f60', 'left'); chair(ctx, 291, 236, '#7a2f60', 'right');
      pedestal(ctx, 100, 250, P.gold); pedestal(ctx, 372, 250, P.magenta);
    },
    sammie: (ctx) => {
      credenza(ctx, 'L', 56, 84, [P.bone, P.magenta, P.purpleLight, P.cyan]); credenza(ctx, 'R', 56, 84, [P.bone, P.goldLight, P.purpleLight]);
      chair(ctx, 212, 94, P.purple, 'bottom'); chair(ctx, 260, 94, P.purple, 'bottom');
      lightRing(ctx, 370, 190, 36); floorLamp(ctx, 54, 180, P.magenta); floorLamp(ctx, 158, 180, P.magenta);
      // Mail trolley and a month planner laid into the floor.
      shadow(ctx, 300, 250, 30, 16); rect(ctx, 300, 250, 30, 16, '#2a2236'); rect(ctx, 300, 250, 30, 1, P.gold); rect(ctx, 300, 265, 30, 1, P.gold); for (let i = 0; i < 6; i += 1) { rect(ctx, 303 + i * 4, 253, 3, 9, i % 2 ? P.bone : '#e7c9f0'); dot(ctx, 304 + i * 4, 255, P.magenta); }
      rect(ctx, 196, 150, 88, 62, '#231d31'); for (let r = 0; r < 4; r += 1) for (let c = 0; c < 7; c += 1) { rect(ctx, 199 + c * 12, 153 + r * 14.5, 10, 12, '#2f2742'); if ((r * 7 + c) % 5 === 0) rect(ctx, 201 + c * 12, 156 + r * 14.5, 6, 2, (r + c) % 2 ? P.magenta : P.cyan); if ((r * 7 + c) % 9 === 3) rect(ctx, 201 + c * 12, 160 + r * 14.5, 4, 2, P.goldLight); }
      rect(ctx, 196, 150, 88, 1, P.gold); rect(ctx, 196, 211, 88, 1, P.gold);
      pedestal(ctx, 436, 250, P.magenta); pedestal(ctx, 36, 120, P.bone);
    },
    moneybagyo: (ctx) => {
      credenza(ctx, 'L', 50, 90, [P.gold, P.goldLight, '#4a3f2c']); credenza(ctx, 'R', 50, 90, [P.gold, P.goldLight, '#4a3f2c']);
      chair(ctx, 214, 130, '#2f5a44', 'bottom'); chair(ctx, 258, 130, '#2f5a44', 'bottom');
      // Cash counting table and a balance scale.
      table(ctx, 96, 70, 46, 16, '#17161b'); for (let i = 0; i < 5; i += 1) { rect(ctx, 100 + i * 8, 73, 6, 9, '#2f6a44'); rect(ctx, 100 + i * 8, 76, 6, 2, P.bone); }
      table(ctx, 340, 70, 46, 16, '#17161b'); rect(ctx, 362, 72, 1, 10, P.gold); rect(ctx, 350, 74, 26, 1, P.gold); circle(ctx, 351, 79, 3, P.goldLight); circle(ctx, 375, 79, 3, P.goldLight);
      floorLamp(ctx, 166, 208); floorLamp(ctx, 314, 208); lightRing(ctx, 240, 232, 46);
      pedestal(ctx, 124, 268, P.gold); pedestal(ctx, 346, 268, P.gold);
      chair(ctx, 186, 236, '#2f5a44', 'left'); chair(ctx, 285, 236, '#2f5a44', 'right');
    },
    scouty: (ctx) => {
      // Observatory corner: star floor, telescope on a tripod.
      rect(ctx, 384, 150, 60, 44, '#101830'); rect(ctx, 384, 150, 60, 1, P.cyan); rect(ctx, 384, 193, 60, 1, P.cyan); rect(ctx, 384, 150, 1, 44, P.cyan); rect(ctx, 443, 150, 1, 44, P.cyan);
      for (let i = 0; i < 22; i += 1) dot(ctx, 387 + (i * 23) % 54, 153 + (i * 17) % 38, i % 3 ? '#a59ac2' : P.bone);
      circle(ctx, 404, 182, 5, '#3a3352'); line(ctx, 402, 180, 428, 160, '#7a6c96', 5); line(ctx, 402, 180, 428, 160, '#a59ac2', 2); circle(ctx, 431, 160, 3, P.cyan); dot(ctx, 430, 159, P.bone);
      // Evidence table: pinned notes joined by string.
      table(ctx, 50, 120, 70, 36, '#5a4636'); [[56, 126, P.bone], [76, 124, P.goldLight], [100, 128, P.bone], [62, 142, P.cyan], [88, 144, P.bone], [106, 142, P.magenta]].forEach(([x, y, c]) => rect(ctx, x, y, 8, 6, c));
      line(ctx, 60, 129, 80, 127, P.magenta); line(ctx, 80, 127, 104, 131, P.magenta); line(ctx, 80, 127, 66, 145, P.magenta); line(ctx, 104, 131, 92, 147, P.magenta);
      credenza(ctx, 'R', 56, 76, ['#7a6c96', P.cyan, P.bone]); credenza(ctx, 'L', 170, 56, ['#7a6c96', P.purpleLight, P.bone]);
      chair(ctx, 116, 244, '#3a3352', 'right'); floorLamp(ctx, 28, 236, P.cyan); roundTable(ctx, 70, 270, 7, '#262a40');
      // Reading nook and a globe.
      rug(ctx, 330, 226, 104, 62, '#262a40'); sofa(ctx, 346, 236, 72, '#3a3352'); roundTable(ctx, 382, 268, 8, '#161a2a'); floorLamp(ctx, 428, 240, P.cyan);
      pedestal(ctx, 150, 60, P.cyan); pedestal(ctx, 320, 60, P.purpleLight);
    },
    malik: (ctx) => {
      // 3D printers.
      [200, 230, 260].forEach((x, i) => { shadow(ctx, x, 44, 20, 20); rect(ctx, x, 44, 20, 20, '#1d1b20'); rect(ctx, x + 2, 46, 16, 16, '#0f2633'); rect(ctx, x + 2, 50 + i * 3, 16, 1, '#9aa3ab'); rect(ctx, x + 7, 54, 6, 6, [P.cyan, P.rust, P.goldLight][i]); pool(ctx, x + 10, 54, 12, P.cyan, 0.07); rect(ctx, x, 44, 20, 1, P.rust); });
      // Product photo set.
      rect(ctx, 296, 214, 50, 40, '#d9d0bf'); for (let y = 0; y < 40; y += 1) rect(ctx, 296, 214 + y, 50, 1, shade('#e8e1d5', -0.35 * (y / 40))); crate(ctx, 314, 228, 12, P.cyan);
      [[286, 250], [348, 250]].forEach(([x, y]) => { rect(ctx, x, y, 8, 8, P.bone); pool(ctx, x + 4, y - 4, 14, P.bone, 0.06); });
      // Pallets of boxed stock.
      [[424, 100], [424, 150], [424, 200]].forEach(([x, y], i) => { rect(ctx, x - 2, y - 2, 26, 30, '#5a3d2c'); crate(ctx, x, y, 11, P.rust); crate(ctx, x + 11, y, 11, [P.cyan, P.goldLight, P.bone][i]); crate(ctx, x + 5, y + 13, 11, P.rust); });
      credenza(ctx, 'L', 120, 64, [P.rust, P.cyan, P.goldLight, P.bone], '#3a2c26');
      chair(ctx, 236, 178, '#55515e', 'bottom'); floorLamp(ctx, 180, 206); lightRing(ctx, 240, 160, 44, P.cyan);
      // Sketch wall table.
      table(ctx, 300, 120, 60, 16, '#3b3a3f'); [[304, 123, P.bone], [320, 123, '#bfe9ff'], [338, 123, P.bone]].forEach(([x, y, c]) => { rect(ctx, x, y, 12, 9, c); rect(ctx, x + 2, y + 2, 7, 1, P.rust); rect(ctx, x + 2, y + 5, 5, 1, '#2e4a5a'); });
      pedestal(ctx, 196, 270, P.rust); pedestal(ctx, 274, 270, P.cyan);
    },
    claudy: (ctx) => {
      ring(ctx, 240, 96, 58, shade(P.purpleLight, -0.3)); ring(ctx, 240, 96, 61, shade(P.cyan, -0.5));
      [[182, 148], [290, 148]].forEach(([x, y]) => { rect(ctx, x, y, 10, 7, '#1d1b20'); dot(ctx, x + 8, y + 2, P.magenta); rect(ctx, x + 4, y + 7, 2, 8, '#6a6672'); rect(ctx, x, y + 15, 10, 1, '#6a6672'); });
      // Edit bay and a green room.
      table(ctx, 40, 240, 70, 14, '#2a2640'); [46, 60, 74, 88].forEach((x, i) => monitor(ctx, x, 242, [P.cyan, P.magenta, P.purpleLight, P.cyan][i]));
      rug(ctx, 170, 232, 140, 62, '#2a2640'); sofa(ctx, 190, 250, 100, '#3a3655'); roundTable(ctx, 240, 280, 7, '#191626'); chair(ctx, 176, 264, '#3a3655', 'left'); chair(ctx, 295, 264, '#3a3655', 'right');
      credenza(ctx, 'L', 56, 70, [P.gold, P.cyan, P.purpleLight]); floorLamp(ctx, 164, 240, P.cyan); floorLamp(ctx, 316, 240, P.cyan);
      // Headline table with tablets.
      table(ctx, 330, 100, 60, 16, '#2a2640'); [334, 350, 366].forEach((x, i) => { rect(ctx, x, 103, 12, 9, P.obsidian); rect(ctx, x + 1, 104, 10, 2, [P.magenta, P.cyan, P.purpleLight][i]); rect(ctx, x + 1, 108, 7, 1, '#6a6672'); });
      pedestal(ctx, 60, 110, P.cyan); pedestal(ctx, 372, 262, P.purpleLight);
    },
    blandsheep: (ctx) => {
      lightRing(ctx, 240, 176, 60, P.green);
      // Folded tees on marble tables, a shoe bench, a mirror and a glass case of jewellery.
      [[196, 60], [196, 226]].forEach(([x, y], k) => { if (k) return; table(ctx, x, y, 88, 16, '#d9d0bf'); for (let i = 0; i < 7; i += 1) { const c = [P.obsidian, '#3fae5a', P.gold, P.bone, '#2a2830', P.rust, '#3fae5a'][i]; rect(ctx, x + 4 + i * 12, y + 3, 9, 9, c); rect(ctx, x + 4 + i * 12, y + 3, 9, 2, shade(c, 0.3)); } });
      table(ctx, 52, 246, 60, 12, '#2a2830'); for (let i = 0; i < 5; i += 1) { rect(ctx, 56 + i * 11, 249, 8, 4, [P.bone, P.green, P.gold, P.bone, '#3fae5a'][i]); rect(ctx, 56 + i * 11, 253, 8, 1, P.obsidian); }
      rect(ctx, 378, 30, 5, 30, P.gold); rect(ctx, 379, 31, 3, 28, '#bfe9ff'); rect(ctx, 379, 31, 1, 28, P.bone);
      glassCase(ctx, 366, 246, 60, 16, () => { for (let i = 0; i < 6; i += 1) { circle(ctx, 373 + i * 9, 254, 2, i % 2 ? P.gold : P.bone); dot(ctx, 373 + i * 9, 253, P.goldLight); } });
      credenza(ctx, 'L', 130, 50, [P.bone, P.green, P.gold], '#252a25'); credenza(ctx, 'R', 130, 50, [P.gold, P.bone, P.green], '#252a25');
      sofa(ctx, 300, 40, 60, '#22332a'); floorLamp(ctx, 292, 46, P.green);
    },
    ramen: (ctx) => {
      lightRing(ctx, 240, 184, 70, '#E2A04F');
      // Waiting bench, bonsai and a sake wall.
      sofa(ctx, 276, 268, 80, '#873E35'); pedestal(ctx, 364, 270, '#3fae5a'); pedestal(ctx, 94, 270, '#3fae5a');
      credenza(ctx, 'L', 100, 20, [P.bone, '#E2A04F'], '#4a3226'); credenza(ctx, 'R', 100, 20, [P.bone, '#E2A04F'], '#4a3226');
      credenza(ctx, 'L', 236, 30, ['#7FD06A', P.bone, P.rust], '#4a3226'); credenza(ctx, 'R', 236, 30, ['#7FD06A', P.bone, P.rust], '#4a3226');
      [[100, 116], [380, 116], [100, 240], [380, 240]].forEach(([x, y]) => { rect(ctx, x - 3, y - 4, 7, 9, '#c0392b'); rect(ctx, x - 3, y - 4, 7, 1, P.gold); rect(ctx, x - 3, y + 4, 7, 1, P.gold); pool(ctx, x, y, 18, '#E2A04F', 0.07); });
      chair(ctx, 148, 181, P.brick, 'left'); chair(ctx, 323, 181, P.brick, 'right');
    },
    arcade: (ctx) => {
      // Pool table, claw machines and a prize wall.
      shadow(ctx, 206, 82, 68, 36); rect(ctx, 206, 82, 68, 36, '#5a3d2c'); rect(ctx, 209, 85, 62, 30, '#1f6a4a'); [[209, 85], [238, 85], [268, 85], [209, 112], [238, 112], [268, 112]].forEach(([x, y]) => rect(ctx, x, y, 3, 3, P.obsidian)); [[226, 98, P.bone], [250, 96, P.magenta], [254, 100, P.goldLight], [256, 95, P.cyan]].forEach(([x, y, c]) => rect(ctx, x, y, 2, 2, c)); pool(ctx, 240, 100, 36, P.bone, 0.04);
      [[76, 110], [96, 110]].forEach(([x, y], i) => { shadow(ctx, x, y, 16, 20); rect(ctx, x, y, 16, 20, '#3a2548'); rect(ctx, x + 2, y + 2, 12, 12, '#16323a'); [[4, 9, P.magenta], [8, 10, P.goldLight], [10, 7, P.cyan], [5, 6, P.bone]].forEach(([dx, dy, c]) => rect(ctx, x + dx, y + dy, 3, 3, c)); rect(ctx, x, y, 16, 1, i ? P.cyan : P.magenta); });
      credenza(ctx, 'R', 248, 50, [P.magenta, P.cyan, P.goldLight, P.purpleLight]);
      ring(ctx, 240, 168, 96, shade(P.magenta, -0.5)); ring(ctx, 240, 168, 100, shade(P.cyan, -0.6));
      chair(ctx, 176, 230, '#5a2f6a', 'left'); chair(ctx, 295, 230, '#5a2f6a', 'right');
      // Racing seats.
      [[70, 250], [100, 250]].forEach(([x, y]) => { shadow(ctx, x, y, 18, 26); rect(ctx, x, y, 18, 12, P.obsidian); rect(ctx, x + 2, y + 2, 14, 7, P.cyan); rect(ctx, x + 4, y + 14, 10, 10, '#c0392b'); rect(ctx, x + 4, y + 21, 10, 3, '#7a1f18'); circle(ctx, x + 9, y + 12, 2, '#6a6672'); });
    },
    workshop: (ctx) => {
      // A hover car up on the lift.
      shadow(ctx, 208, 152, 64, 30); rect(ctx, 208, 154, 64, 26, '#17161b'); rect(ctx, 212, 152, 56, 30, '#2a2830'); rect(ctx, 214, 154, 52, 26, '#3b3a44'); rect(ctx, 228, 157, 24, 20, '#0f2633'); rect(ctx, 230, 159, 20, 16, P.cyan); withAlpha(ctx, 0.5, () => rect(ctx, 230, 159, 20, 5, P.bone)); rect(ctx, 214, 156, 2, 5, P.magenta); rect(ctx, 214, 173, 2, 5, P.magenta); rect(ctx, 264, 156, 2, 5, P.goldLight); rect(ctx, 264, 173, 2, 5, P.goldLight); rect(ctx, 214, 166, 52, 1, P.magenta);
      // Tool chests, charging bays, drums and parts shelves.
      [196, 220, 244, 268].forEach((x) => { shadow(ctx, x, 40, 20, 13); rect(ctx, x, 40, 20, 13, '#c0392b'); rect(ctx, x, 40, 20, 1, '#ff7a6a'); [44, 48].forEach((y) => { rect(ctx, x + 2, y, 16, 1, '#7a1f18'); rect(ctx, x + 8, y + 1, 4, 1, '#c9ccd4'); }); });
      [200, 236].forEach((y) => { rect(ctx, 420, y, 28, 28, '#1d2a33'); ring(ctx, 434, y + 14, 10, P.cyan); circle(ctx, 434, y + 14, 3, P.cyan); rect(ctx, 444, y + 2, 3, 8, P.goldLight); pool(ctx, 434, y + 14, 16, P.cyan, 0.07); });
      [[300, 250, P.rust], [314, 258, '#2e4a5a'], [326, 248, P.goldLight]].forEach(([x, y, c]) => { circle(ctx, x, y, 6, shade(c, -0.4)); circle(ctx, x, y, 5, c); circle(ctx, x, y, 2, shade(c, -0.5)); });
      credenza(ctx, 'L', 196, 44, ['#c9ccd4', P.goldLight, P.rust], '#3a352d'); credenza(ctx, 'R', 60, 60, ['#c9ccd4', P.cyan, P.rust], '#3a352d');
      for (let x = 30; x < 450; x += 10) rect(ctx, x, 100, 5, 1, '#6a6672'); rect(ctx, 226, 96, 28, 9, P.goldLight); rect(ctx, 228, 98, 24, 5, '#3a352d');
      [[150, 236], [330, 236]].forEach(([x, y]) => { for (let i = 0; i < 5; i += 1) rect(ctx, x + i * 8, y, 4, 2, P.goldLight); });
      table(ctx, 340, 110, 50, 14, '#4a443b'); rect(ctx, 346, 113, 12, 7, '#9aa3ab'); circle(ctx, 372, 116, 3, P.rust); rect(ctx, 380, 113, 6, 6, P.cyan);
      sofa(ctx, 200, 270, 70, '#3a352d'); floorLamp(ctx, 190, 262);
    },
    trading: (ctx) => {
      ring(ctx, 240, 190, 44, shade(P.green, -0.4)); for (let a = 0; a < 24; a += 1) { const t = (a * Math.PI) / 12; rect(ctx, 240 + Math.cos(t) * 40 - 1, 190 + Math.sin(t) * 40 - 1, 3, 2, a % 3 ? P.green : P.magenta); }
      credenza(ctx, 'L', 56, 70, [P.green, P.cyan, P.magenta], '#162a2a'); credenza(ctx, 'R', 56, 70, [P.green, P.cyan, P.magenta], '#162a2a');
      chair(ctx, 214, 116, '#1f4a44', 'bottom'); chair(ctx, 258, 116, '#1f4a44', 'bottom');
      pedestal(ctx, 150, 268, P.gold); pedestal(ctx, 320, 268, P.gold); floorLamp(ctx, 186, 256, P.green); floorLamp(ctx, 294, 256, P.green);
      [[214, 186, 'left'], [257, 186, 'right'], [236, 164, 'top'], [236, 208, 'bottom']].forEach(([x, y, d]) => chair(ctx, x, y, '#1f4a44', d));
      // News and risk boards standing on the floor.
      [[150, 60, P.green], [308, 60, P.magenta]].forEach(([x, y, c]) => { shadow(ctx, x, y, 24, 7); rect(ctx, x, y, 24, 7, P.obsidian); for (let i = 0; i < 5; i += 1) rect(ctx, x + 2 + i * 4, y + 5 - (i * 3) % 4, 3, 1 + (i * 3) % 4, c); pool(ctx, x + 12, y + 14, 14, c, 0.06); });
    },
    family: (ctx) => {
      credenza(ctx, 'L', 160, 30, [P.bone, '#F2B24C', P.rust], '#6a4a36'); credenza(ctx, 'R', 60, 70, [P.rust, P.bone, '#2f5a44', '#F2B24C', P.cyan], '#6a4a36');
      floorLamp(ctx, 410, 116, '#F2B24C'); floorLamp(ctx, 264, 116, '#F2B24C'); lightRing(ctx, 110, 123, 44, '#F2B24C');
      // Pet bed, coat bench by the door and a family photo table.
      circle(ctx, 310, 268, 9, '#873E35'); circle(ctx, 310, 267, 6, '#c9a37a');
      sofa(ctx, 130, 284, 56, '#c9a37a');
      table(ctx, 196, 60, 50, 12, '#6a4a36'); [200, 212, 224, 236].forEach((x, i) => { rect(ctx, x, 62, 7, 8, P.gold); rect(ctx, x + 1, 63, 5, 6, [P.cyan, P.bone, '#F2B24C', P.rust][i]); });
      rug(ctx, 204, 286, 72, 22, '#873E35');
    },
    outreach: (ctx) => {
      [[40, 44], [40, 110], [40, 176]].forEach(([x, y]) => { rect(ctx, x + 43, y, 1, 14, P.magenta); rect(ctx, x + 43, y + 30, 1, 10, P.magenta); desk(ctx, x + 6, y + 6, 30, 8, '#3a2548', P.gold); monitor(ctx, x + 10, y + 6, P.magenta); monitor(ctx, x + 22, y + 6, P.goldLight); pool(ctx, x + 21, y + 14, 16, P.magenta, 0.07); });
      credenza(ctx, 'R', 124, 60, [P.magenta, P.goldLight, P.bone, P.purpleLight]);
      // Satellite dish model and a wall of thank-you gifts.
      pedestal(ctx, 340, 130, P.bone); line(ctx, 345, 134, 352, 126, '#c9ccd4', 1); circle(ctx, 353, 125, 2, P.magenta);
      lightRing(ctx, 240, 218, 56, P.magenta); floorLamp(ctx, 142, 180, P.magenta); floorLamp(ctx, 338, 180, P.magenta);
      table(ctx, 370, 270, 60, 12, '#2c2333'); [374, 388, 402, 416].forEach((x, i) => { rect(ctx, x, 272, 9, 8, [P.magenta, P.goldLight, P.cyan, P.bone][i]); rect(ctx, x + 4, 272, 1, 8, P.gold); });
      // Signal rings rippling out across the floor from the owner's desk.
      [70, 90, 110].forEach((r) => { for (let a = 20; a < 160; a += 3) { const t = (a * Math.PI) / 180; withAlpha(ctx, 0.25, () => dot(ctx, 240 + Math.cos(t) * r, 64 + Math.sin(t) * r * 0.9, P.magenta)); } });
    },
  };

  // HD 3D room pictures (assets/rooms/<id>.jpg). If one is missing, the code-drawn room is used instead.
  // They are big (4K), so each one loads only when you first walk into that room.
  const HD = {};
  const asked = {};
  const loadHD = (id) => { if (asked[id] || !ROOMS[id]) return; asked[id] = true; const img = new Image(); img.onload = () => { HD[id] = img; }; img.src = `assets/rooms/${id}.jpg`; };

  const cache = new Map();
  const getInterior = (b, key = b.id) => {
    loadHD(b.id);
    if (HD[b.id]) return HD[b.id];
    if (cache.has(key)) return cache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    (ROOMS[b.id] || ROOMS.townhall)(ctx, b);
    if (EXTRAS[b.id] && ROOMS[b.id]) EXTRAS[b.id](ctx, b);
    cache.set(key, canvas);
    return canvas;
  };

  Village.getInterior = getInterior;
  Village.clearInteriors = () => cache.clear();
  Village.ROOM = { w: W, h: H, person: PERSON };
})();
