// sims.js — the six villagers walking around town.
// Only villagers that /village/state reports as connected === true are drawn. Nobody is faked.
// They walk on road, plaza and door-walkway tiles only (found with a breadth-first search),
// so they never cut across buildings. A small name tag shows only while they are working or meeting.
(() => {
  const { proj, rect } = Village.ISO, P = Village.PALETTE, N = Village.N;
  const SPOTS = {
    townhall: [24, 25.5], malik: [8, 10.6], moneybagyo: [36, 10.6], claudy: [11.6, 18],
    scouty: [40, 21.6], spike: [12.6, 40], sammie: [32.6, 39], ramen: [44.5, 22.6],
    blandsheep: [10.6, 29.5], plaza: [24, 27], arcade: [13.4, 34.5],
  };
  const LOOK = {
    spike: ['#e83fa8', '#e2c27f'], sammie: ['#a874de', '#e2c27f'], malik: ['#a95032', '#e2c27f'],
    claudy: ['#00d9f5', '#20272b'], moneybagyo: ['#7fd06a', '#e2c27f'], scouty: ['#542c75', '#00d9f5'],
  };
  const FONT = '"Arial Black", "Noto Sans JP", sans-serif';

  // ---------- walk grid ----------
  const key = (x, y) => `${x},${y}`;
  const walkable = (x, y) => x >= 0 && y >= 0 && x < N && y < N &&
    (Village.isRoad(x, y) || Village.isPlaza(x, y) || (Village.isWalkway && Village.isWalkway(x, y)));

  // Closest walkable tile to any point (spiral search outward).
  const snap = (fx, fy) => {
    const cx = Math.floor(fx), cy = Math.floor(fy);
    if (walkable(cx, cy)) return [cx, cy];
    for (let r = 1; r < N; r += 1) {
      let best = null, bestD = Infinity;
      for (let y = cy - r; y <= cy + r; y += 1) for (let x = cx - r; x <= cx + r; x += 1) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || !walkable(x, y)) continue;
        const d = Math.hypot(x + 0.5 - fx, y + 0.5 - fy);
        if (d < bestD) { bestD = d; best = [x, y]; }
      }
      if (best) return best;
    }
    return [cx, cy];
  };

  // Breadth-first search over walkable tiles. Returns tile centres from start to goal.
  const route = (from, to) => {
    const [sx, sy] = from, [gx, gy] = to;
    const prev = new Map([[key(sx, sy), null]]);
    const queue = [[sx, sy]];
    for (let qi = 0; qi < queue.length; qi += 1) {
      const [x, y] = queue[qi];
      if (x === gx && y === gy) {
        const out = [];
        for (let k = key(x, y); k; k = prev.get(k)) { const [px, py] = k.split(',').map(Number); out.unshift([px + 0.5, py + 0.5]); }
        return out;
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = key(nx, ny);
        if (prev.has(k) || !walkable(nx, ny)) continue;
        prev.set(k, key(x, y)); queue.push([nx, ny]);
      }
    }
    return null;
  };

  // The door tile of a building, if paths.js found one; otherwise the snapped spot.
  const doorOf = (id) => {
    const p = Village.doorPaths && Village.doorPaths[id];
    return p && p.length ? p[0] : null;
  };
  const goalFor = (spotId, jx = 0, jy = 0) => {
    const door = doorOf(spotId);
    const base = SPOTS[spotId] || SPOTS.plaza;
    const tile = door && walkable(door[0], door[1]) ? door : snap(base[0] + jx, base[1] + jy);
    return { tile, x: tile[0] + 0.5 + jx * 0.3, y: tile[1] + 0.5 + jy * 0.3 };
  };

  // Send an actor to a goal along the grid.
  const sendTo = (a, goal) => {
    const start = snap(a.x, a.y);
    const path = route(start, goal.tile);
    a.path = path ? [...path.slice(1), [goal.x, goal.y]] : [[goal.x, goal.y]];
    a.goalKey = key(goal.tile[0], goal.tile[1]);
  };

  // ---------- live state ----------
  const actors = new Map();
  let lastFetch = 0;

  async function sync() {
    try {
      const d = await (await fetch('/village/state')).json();
      const seen = new Set();
      d.villagers.forEach((v, i) => {
        if (v.connected !== true) { actors.delete(v.id); return; }
        seen.add(v.id);
        let a = actors.get(v.id);
        if (!a) {
          const home = goalFor(v.building);
          a = { id: v.id, name: v.name, x: home.x, y: home.y, path: [], goalKey: '', status: v.status, task: '',
            nextRoam: performance.now() + 3000 + i * 2500 };
          actors.set(v.id, a);
        }
        a.name = v.name;
        a.status = v.status;
        a.task = v.task || '';
        if (v.status === 'working' || v.status === 'meeting') {
          const goal = goalFor(v.target || v.building, (i % 3) - 1, Math.floor(i / 3) - 0.5);
          if (a.goalKey !== key(goal.tile[0], goal.tile[1])) sendTo(a, goal);
        }
      });
      actors.forEach((_, id) => { if (!seen.has(id)) actors.delete(id); });
    } catch (e) { /* server busy; keep last known state */ }
  }

  // ---------- drawing ----------
  // Full-body character art (same files as the Jarvis dashboard). Falls back to the pixel figure if an image is missing.
  const ART = { spike: 'spikedadon', sammie: 'sammie-j', malik: 'malik', claudy: 'claudy-b', moneybagyo: 'moneybagyo', scouty: 'scouty-to-hotty' };
  const IMGS = {};
  Object.entries(ART).forEach(([id, file]) => { const im = new Image(); im.src = `assets/agents/${file}@1x.webp`; IMGS[id] = im; });
  const FIG_H = 26; // height in town pixels (buildings use the same units)

  // Small floating pixel tag: name on top, WORKING / MEETING underneath.
  function drawTag(ctx, a, x, top, t) {
    const col = a.status === 'working' ? P.cyan : P.goldLight;
    const label = a.status === 'working' ? 'WORKING' : 'MEETING';
    const bob = Math.round(Math.sin(t / 260));
    ctx.save();
    ctx.font = `bold 6px ${FONT}`;
    const w = Math.ceil(Math.max(ctx.measureText(a.name).width, ctx.measureText(label).width * 0.85) + 8);
    const h = 15, x0 = Math.round(x - w / 2), y0 = Math.round(top - h - 4 + bob);
    rect(ctx, x0 - 1, y0 - 1, w + 2, h + 2, col);
    rect(ctx, x0, y0, w, h, '#0b0b0e');
    rect(ctx, x - 1, y0 + h + 1, 2, 2, col); // little pointer
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f0ea'; ctx.fillText(a.name, x, y0 + 4.5, w - 4);
    ctx.font = `bold 5px ${FONT}`;
    ctx.fillStyle = col; ctx.fillText(label, x, y0 + 10.5, w - 4);
    if (Math.floor(t / 450) % 2) rect(ctx, x0 + 2, y0 + 9, 2, 2, col); // blinking live dot
    ctx.restore();
  }

  function drawChar(ctx, a, vx, vy, t) {
    const moving = a.path.length > 0;
    const bob = moving ? Math.round(Math.abs(Math.sin(t / 110)) * 2) : 0;
    const p = proj(vx, vy, bob), [coat, trim] = LOOK[a.id] || [P.cyan, P.goldLight];
    const busy = a.status === 'working' || a.status === 'meeting';
    const im = IMGS[a.id];
    if (im && im.complete && im.naturalWidth) {
      const h = FIG_H, w = Math.round(h * im.naturalWidth / im.naturalHeight);
      ctx.save();
      ctx.fillStyle = 'rgba(17,17,20,0.45)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, w * 0.45, 2.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, p.x - w / 2, p.y - h, w, h);
      ctx.restore();
      if (busy) drawTag(ctx, a, p.x, p.y - h, t);
      return;
    }
    rect(ctx, p.x - 3, p.y - 1, 6, 2, 'rgba(17,17,20,0.45)');
    rect(ctx, p.x - 3, p.y - 12, 6, 12, P.obsidian);
    rect(ctx, p.x - 2, p.y - 7, 4, 5, coat);
    rect(ctx, p.x - 2, p.y - 11, 4, 4, '#d9b89c');
    rect(ctx, p.x - 2, p.y - 12, 4, 2, trim);
    if (busy) drawTag(ctx, a, p.x, p.y - 12, t);
  }

  Village.drawSims = (ctx, add, t, dt) => {
    if (t - lastFetch > 2500) { lastFetch = t; sync(); }
    actors.forEach((a, id) => {
      if (a.status === 'idle' && !a.path.length && t > a.nextRoam) {
        const pool = ['plaza', 'blandsheep', 'arcade', id, 'townhall'];
        sendTo(a, goalFor(pool[Math.floor(Math.random() * pool.length)], (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2));
        a.nextRoam = t + 10000 + Math.random() * 9000;
      }
      // Walk the waypoints one by one (straight lines between neighbouring road tiles).
      let budget = 1.8 * dt;
      while (budget > 0 && a.path.length) {
        const [wx, wy] = a.path[0], dx = wx - a.x, dy = wy - a.y, dist = Math.hypot(dx, dy);
        if (dist <= budget) { a.x = wx; a.y = wy; budget -= dist; a.path.shift(); }
        else { a.x += (dx / dist) * budget; a.y += (dy / dist) * budget; budget = 0; }
      }
      add(a.x, a.y, (vx, vy) => drawChar(ctx, a, vx, vy, t), 0.25);
    });
  };
})();
