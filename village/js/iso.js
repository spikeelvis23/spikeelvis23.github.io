// iso.js — drawing tools for the angled town, with a free camera.
// The camera can turn any amount (yaw) and tilt up and down (elev). Every shape is placed with proj(),
// so the whole town follows the camera. Walls are painted in their own flat space and slanted to fit.

window.Village = window.Village || {};

(() => {
  const N = Village.N;
  const BASE_ELEV = Math.PI / 6; // the classic 2:1 pixel-art angle
  const cam = { yaw: 0, elev: BASE_ELEV, cos: 1, sin: 0, squash: 0.5, zs: 1 };
  const setCam = (yaw, elev) => {
    cam.yaw = yaw;
    cam.elev = Math.max(0.3, Math.min(1.25, elev));
    cam.cos = Math.cos(yaw);
    cam.sin = Math.sin(yaw);
    cam.squash = Math.sin(cam.elev);
    cam.zs = Math.cos(cam.elev) / Math.cos(BASE_ELEV);
  };
  const pushCanon = () => { const saved = [cam.yaw, cam.elev]; setCam(0, BASE_ELEV); return saved; };
  const popCanon = (saved) => setCam(saved[0], saved[1]);

  // Turn a map point around the middle of town.
  const view = (x, y) => {
    const dx = x - N / 2, dy = y - N / 2;
    return [dx * cam.cos - dy * cam.sin + N / 2, dx * cam.sin + dy * cam.cos + N / 2];
  };
  // Map point (tiles, height in px) to a screen point.
  const proj = (x, y, z = 0) => {
    const [xr, yr] = view(x, y);
    return { x: (xr - yr) * 16, y: (xr + yr) * 16 * cam.squash - z * cam.zs };
  };
  // Bigger = closer to the viewer. Used to draw far things first.
  const depth = (x, y) => { const [xr, yr] = view(x, y); return xr + yr; };
  // Screen point back to the ground point under it.
  const unproject = (sx, sy) => {
    const a = sx / 16, b = sy / (16 * cam.squash);
    const xr = (a + b) / 2 - N / 2, yr = (b - a) / 2 - N / 2;
    return { x: xr * cam.cos + yr * cam.sin + N / 2, y: -xr * cam.sin + yr * cam.cos + N / 2 };
  };
  // Which of the four classic angles the camera is nearest to (0..3).
  const quadrant = () => ((Math.round(-cam.yaw / (Math.PI / 2)) % 4) + 4) % 4;
  const visibleSides = () => { const r = quadrant(); return { left: (4 - r) % 4, right: (5 - r) % 4 }; };

  // Kept so older code reads the same: the camera now does the turning.
  const rotPoint = (x, y) => [x, y];
  const rotBox = (x, y, w, d) => ({ x, y, w, d });
  const rotDir = (dx, dy) => [dx, dy];

  const shade = (hex, amt) => {
    const n = parseInt(hex.slice(1), 16);
    const mix = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
    return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
  };

  const rect = (ctx, x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const fillPoly = (ctx, pts, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  };
  const line = (ctx, a, b, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const strokePoly = (ctx, pts, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
  };

  // A block standing on the map. Returns the walls you can see, left to right on screen.
  // Each wall knows which side of the block it is: 0 south, 1 east, 2 north, 3 west.
  const SIDES = [[2, 0, 1], [1, 1, 2], [0, 2, 3], [3, 3, 0]];
  const box = (ctx, x, y, w, d, z, h, c, outline = Village.PALETTE.obsidian) => {
    const cs = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
    const top = cs.map(([a, b]) => proj(a, b, z + h));
    const bot = cs.map(([a, b]) => proj(a, b, z));
    const mid = depth(x + w / 2, y + d / 2);
    const faces = [];
    if (h > 0) {
      SIDES.forEach(([side, i, j]) => {
        const md = depth((cs[i][0] + cs[j][0]) / 2, (cs[i][1] + cs[j][1]) / 2);
        if (md <= mid + 1e-6) return;
        const [L, R] = top[i].x <= top[j].x ? [i, j] : [j, i];
        const wpx = (side % 2 === 0 ? w : d) * 16;
        faces.push({
          side, w: wpx, h, cx: (top[i].x + top[j].x) / 2,
          poly: [top[L], top[R], bot[R], bot[L]],
          m: [(top[R].x - top[L].x) / wpx, (top[R].y - top[L].y) / wpx, 0, cam.zs, top[L].x, top[L].y],
        });
      });
      faces.sort((a, b) => a.cx - b.cx);
      faces.forEach((f, k) => {
        fillPoly(ctx, f.poly, k === 0 && faces.length > 1 ? c.left : faces.length > 1 ? c.right : c.left);
        if (outline) strokePoly(ctx, f.poly, outline);
      });
    }
    fillPoly(ctx, top, c.top);
    if (outline) strokePoly(ctx, top, outline);
    if (c.edge) strokePoly(ctx, top, c.edge);
    const blank = { side: -1, w: 0, h: 0, m: [1, 0, 0, 1, 0, 0], poly: [] };
    return { faces, left: faces[0] || blank, right: faces[1] || faces[0] || blank };
  };

  // Paint in a wall's own flat space: u = px across, v = px down from the top edge.
  const onFace = (ctx, face, fn) => {
    ctx.save();
    ctx.transform(face.m[0], face.m[1], 0, face.m[3], face.m[4], face.m[5]);
    fn();
    ctx.restore();
  };
  const faceRect = (ctx, face, u, v, w, h, color) => {
    if (!face.w) return;
    onFace(ctx, face, () => { ctx.fillStyle = color; ctx.fillRect(u, v, w, h); });
  };
  const faceImage = (ctx, face, img, u, v, w, h) => {
    if (!face.w) return;
    onFace(ctx, face, () => { ctx.imageSmoothingEnabled = false; ctx.drawImage(img, u, v, w, h); });
  };
  const faceBitmap = (ctx, face, bmp, u, v, scale, colors) => {
    if (!face.w) return;
    onFace(ctx, face, () => {
      bmp.forEach((row, ry) => [...row].forEach((ch, rx) => {
        if (!colors[ch]) return;
        ctx.fillStyle = colors[ch];
        ctx.fillRect(u + rx * scale, v + ry * scale, scale, scale);
      }));
    });
  };

  // Flat shape on the ground, from map points.
  const groundPoly = (ctx, pts, r, z, color) => fillPoly(ctx, pts.map(([x, y]) => proj(x, y, z)), color);

  // Outline of a block on screen, for clicking and highlighting.
  const hullOf = (rb, H) => {
    const pts = [];
    [[rb.x, rb.y], [rb.x + rb.w, rb.y], [rb.x + rb.w, rb.y + rb.d], [rb.x, rb.y + rb.d]].forEach(([x, y]) => { pts.push(proj(x, y, 0)); pts.push(proj(x, y, H)); });
    pts.sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [], upper = [];
    pts.forEach((p) => { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); });
    [...pts].reverse().forEach((p) => { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); });
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  };

  // Glowing symbols: shapes only, never letters.
  const SYMBOLS = {
    crown: ['x...x...x', 'xx.xxx.xx', 'xxxxxxxxx', 'xxxxxxxxx', '.xxxxxxx.'],
    emblem: ['..xxxxx..', '.x..x..x.', 'x..xxx..x', 'x.xxxxx.x', 'x..xxx..x', '.x..x..x.', '..xxxxx..'],
    headphones: ['..xxxxx..', '.x.....x.', 'x.......x', 'x.......x', 'xx.....xx', 'xx.....xx'],
    growth: ['.......xx', '......x.x', '.....x...', 'x...x.x..', 'x.x.x.x.x', 'x.x.x.x.x'],
    vault: ['.xxxxx.', 'x..x..x', 'x.xxx.x', 'xxx.xxx', 'x.xxx.x', 'x..x..x', '.xxxxx.'],
    code: ['..x.....x..', '.x....x..x.', 'x....x....x', '.x..x....x.', '..x.....x..'],
    search: ['.xxx...', 'x...x..', 'x...x..', 'x...x..', '.xxxx..', '....xx.', '.....xx'],
    infinity: ['.xx...xx.', 'x..x.x..x', 'x...x...x', 'x..x.x..x', '.xx...xx.'],
    star: ['....x....', '...xxx...', 'xxxxxxxxx', '.xxxxxxx.', '..xx.xx..', '.xx...xx.'],
    heart: ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'],
    bolt: ['...xx', '..xx.', '.xxxx', '...x.', '..x..', '.x...'],
  };

  // The oni-mask mural for the BLANDSHEEP store wall.
  const ONI = [
    'o.........o', 'oo.ggggg.oo', '.ggggggggg.', 'ggdgggggdgg', 'gokogggokog',
    'ggggggggggg', 'gdgggdgggdg', '.gwkwkwkwg.', '..gwwwwwg..', '...ggggg...',
  ];

  Village.ISO = {
    cam, setCam, pushCanon, popCanon, proj, depth, unproject, quadrant, visibleSides, rotPoint, rotBox, rotDir,
    shade, rect, fillPoly, line, box, onFace, faceRect, faceImage, faceBitmap, groundPoly, hullOf, SYMBOLS, ONI, BASE_ELEV,
  };
})();
