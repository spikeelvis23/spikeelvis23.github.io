// paths.js — makes sure every front door has a clear walkway to a street or the town square.
// It finds a route for each building, then removes any tree, lamp, bench, container or parked car
// standing on that route. The routes are saved in Village.doorPaths for the agents to walk later.

(() => {
  const N = Village.N;
  const key = (x, y) => `${x},${y}`;
  const tilesOf = (b) => {
    const out = [];
    for (let y = Math.floor(b.y); y < Math.ceil(b.y + b.d); y += 1) {
      for (let x = Math.floor(b.x); x < Math.ceil(b.x + b.w); x += 1) out.push(key(x, y));
    }
    return out;
  };

  // Solid things nobody can walk through: buildings, towers and the rail pillars.
  const solid = new Set();
  [...Village.buildings, ...Village.towers].forEach((b) => tilesOf(b).forEach((k) => solid.add(k)));
  for (let x = 1; x < N; x += 4) solid.add(key(x, Math.floor(Village.rail.y)));

  // Loose objects that can be cleared away.
  const propLists = ['trees', 'lamps', 'benches'];
  const propTiles = () => {
    const set = new Set();
    propLists.forEach((name) => Village[name].forEach(([x, y]) => set.add(key(Math.floor(x), Math.floor(y)))));
    Village.parkedCars.forEach((c) => set.add(key(Math.floor(c.x), Math.floor(c.y))));
    Village.containers.forEach((c) => { set.add(key(Math.floor(c.x), Math.floor(c.y))); set.add(key(Math.floor(c.x) + 1, Math.floor(c.y))); });
    return set;
  };

  // The tile right outside the middle of the door wall.
  const doorTile = (b) => {
    const mx = Math.floor(b.x + b.w / 2), my = Math.floor(b.y + b.d / 2);
    return [[mx, Math.ceil(b.y + b.d)], [Math.ceil(b.x + b.w), my], [mx, Math.floor(b.y) - 1], [Math.floor(b.x) - 1, my]][b.doorSide];
  };
  const isGoal = (x, y) => Village.isRoad(x, y) || Village.isPlaza(x, y);

  const route = (start, avoid) => {
    const [sx, sy] = start;
    if (sx < 0 || sy < 0 || sx >= N || sy >= N || solid.has(key(sx, sy))) return null;
    const from = new Map([[key(sx, sy), null]]);
    const queue = [[sx, sy]];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (isGoal(x, y)) {
        const path = [];
        for (let k = key(x, y); k; k = from.get(k)) path.unshift(k.split(',').map(Number));
        return path;
      }
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const nx = x + dx, ny = y + dy, k = key(nx, ny);
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || from.has(k) || solid.has(k) || (avoid && avoid.has(k))) return;
        from.set(k, key(x, y));
        queue.push([nx, ny]);
      });
    }
    return null;
  };

  Village.doorPaths = {};
  Village.pathTiles = new Set();
  Village.blockedDoors = [];
  Village.buildings.forEach((b) => {
    const start = doorTile(b);
    const props = propTiles();
    // Anything on the doorstep, or on the tile straight out from it, always goes.
    const [ox, oy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][b.doorSide];
    const ahead = [start[0] + ox, start[1] + oy];
    props.delete(key(start[0], start[1]));
    props.delete(key(ahead[0], ahead[1]));
    const path = route(start, props) || route(start, null);
    if (!path) { Village.blockedDoors.push(b.id); return; }
    Village.doorPaths[b.id] = path;
    path.forEach(([x, y]) => Village.pathTiles.add(key(x, y)));
    if (!solid.has(key(ahead[0], ahead[1]))) Village.pathTiles.add(key(ahead[0], ahead[1]));
  });

  // Clear anything standing on a walkway.
  const onPath = (x, y) => Village.pathTiles.has(key(Math.floor(x), Math.floor(y)));
  Village.cleared = [];
  propLists.forEach((name) => {
    Village[name] = Village[name].filter(([x, y]) => { if (onPath(x, y)) { Village.cleared.push(`${name} at ${x},${y}`); return false; } return true; });
  });
  Village.parkedCars = Village.parkedCars.filter((c) => { if (onPath(c.x, c.y)) { Village.cleared.push(`parked car at ${c.x},${c.y}`); return false; } return true; });
  Village.containers = Village.containers.filter((c) => { if (onPath(c.x, c.y) || onPath(c.x + 1, c.y)) { Village.cleared.push(`container at ${c.x},${c.y}`); return false; } return true; });
  Village.isWalkway = (x, y) => Village.pathTiles.has(key(x, y));
})();
