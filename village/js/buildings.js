// buildings.js — the town layout. All positions are in tiles on a 48 x 48 grid.
// x runs to the lower right on screen, y to the lower left (before any spin).
// doorSide: 0 = south (+y), 1 = east (+x), 2 = north (-y), 3 = west (-x).
// h = wall height in pixels. Signs and seasonal looks live in signs.js.
// art: which views have a real picture in assets/buildings/<id>-<view>.png. 'front' shows the door wall
// on the lower left; 'right', 'back' and 'left' are the building turned one more quarter each time.
// Any view not listed is drawn by code. A '-left' picture can be the front flipped.
// artInset: how much of the picture (as a share of its width) hangs past the lot on the left and right.

window.Village = window.Village || {};

Village.N = 48; // the town is N x N tiles

Village.PALETTE = {
  obsidian: '#111114',
  charcoal: '#25252B',
  gold: '#B89A63',
  rust: '#A95032',
  brick: '#873E35',
  bone: '#E8E1D5',
  cyan: '#00D9F5',
  magenta: '#E83FA8',
  purple: '#542C75',
  goldLight: '#E2C27F',
  purpleLight: '#A874DE',
  green: '#7FD06A',
};

const PV = Village.PALETTE;

// ---------- buildings you can click and enter ----------
Village.buildings = [
  {
    id: 'townhall', name: 'Village Town Hall',
    resident: 'SpikeDaDon & Sammie J', role: 'Founders', department: 'Central Administration',
    x: 21, y: 17, w: 6, d: 8, h: 105, doorSide: 0,
    art: ['front', 'left'], // real art in assets/buildings/townhall-<view>.png; add 'right' and 'back' as they are made
    wall: '#2b2833', roof: '#34303d', glow: PV.goldLight, glow2: PV.cyan, neon: PV.purpleLight, doorGlow: PV.goldLight,
    tier: { inset: 1.2, h: 40 },
    props: [['dome', 0.5, 0.45], ['dish', 0.15, 0.2], ['dish', 0.85, 0.2], ['antenna', 0.85, 0.8], ['vents', 0.15, 0.8]],
    interior: 'hall',
  },
  {
    id: 'malik', name: 'Maker Factory',
    resident: 'Malik', role: 'Business Strategist · Products', department: 'Products',
    x: 5, y: 4, w: 6, d: 6, h: 44, doorSide: 0,
    shape: 'factory', extra: 70,
    wall: '#2d2a2e', roof: '#38343a', glow: PV.goldLight, glow2: PV.cyan, neon: PV.gold, doorGlow: PV.goldLight,
    tier: { inset: 1.5, h: 26 },
    props: [['dish', 0.25, 0.3], ['antenna', 0.75, 0.3], ['garden', 0.5, 0.75]],
    interior: 'strategy',
  },
  {
    id: 'moneybagyo', name: 'Finance Office',
    resident: 'Moneybagyo', role: 'Financial Advisor', department: 'Money',
    x: 33, y: 4, w: 6, d: 6, h: 58, doorSide: 0,
    shape: 'vault', extra: 40,
    wall: '#2c2925', roof: '#37332e', glow: PV.goldLight, glow2: PV.goldLight, neon: PV.gold, doorGlow: PV.goldLight,
    props: [['vents', 0.25, 0.3], ['vents', 0.6, 0.3], ['antenna', 0.8, 0.75], ['solar', 0.35, 0.7]],
    interior: 'finance',
  },
  {
    id: 'claudy', name: 'Newsroom',
    resident: 'Claudy B', role: 'Software Developer · AI News', department: 'AI News',
    x: 5, y: 15, w: 6, d: 6, h: 84, doorSide: 1,
    shape: 'newsroom', extra: 70,
    wall: '#20272b', roof: '#2a3338', glow: PV.cyan, glow2: '#7FEFFF', neon: PV.cyan, doorGlow: PV.cyan,
    props: [['servers', 0.3, 0.35], ['servers', 0.3, 0.65], ['antenna', 0.75, 0.3], ['antenna', 0.75, 0.7]],
    interior: 'lab',
  },
  {
    id: 'scouty', name: 'Intelligence Bureau',
    resident: 'Scouty To Hotty', role: 'Research Agent', department: 'Intelligence Bureau',
    x: 37, y: 15, w: 6, d: 6, h: 115, doorSide: 0,
    art: ['front', 'left'], artInset: { front: [0.1353, 0.2044], left: [0.2044, 0.1353] },
    wall: '#221f30', roof: '#2d2940', glow: PV.purpleLight, glow2: PV.cyan, neon: PV.purpleLight, doorGlow: PV.cyan,
    props: [['dome', 0.5, 0.5], ['dish', 0.2, 0.25], ['dish', 0.8, 0.75], ['antenna', 0.2, 0.8]],
    interior: 'intel',
  },
  {
    id: 'blandsheep', name: 'BLANDSHEEP Store',
    resident: 'BLANDSHEEP CREW', role: 'Virtual clothing store', department: 'Retail',
    x: 5, y: 27, w: 5, d: 5, h: 95, doorSide: 1, store: true, mural: 2,
    art: ['front', 'right', 'back', 'left'],
    wall: '#2a2422', roof: '#352d2a', glow: PV.green, glow2: PV.bone, neon: PV.green, doorGlow: PV.green,
    props: [['vents', 0.3, 0.4], ['garden', 0.7, 0.6]],
    interior: 'store',
  },
  {
    id: 'spike', name: 'Creative Studio',
    resident: 'SpikeDaDon', role: 'Founder / Creative Director', department: 'Creative Studio · YouTube',
    x: 6, y: 37, w: 6, d: 6, h: 100, doorSide: 1,
    art: ['front', 'left'],
    wall: '#221e23', roof: '#2e292f', glow: PV.goldLight, glow2: PV.magenta, neon: PV.magenta, doorGlow: PV.goldLight,
    tier: { inset: 1.4, h: 22 },
    props: [['speakers', 0.3, 0.35], ['speakers', 0.7, 0.35], ['dish', 0.5, 0.75]],
    interior: 'studio',
  },
  {
    id: 'sammie', name: 'Executive Administration',
    resident: 'Sammie J', role: 'Co-founder / Chief of Staff', department: 'Executive Administration · Inbox',
    x: 33, y: 37, w: 6, d: 6, h: 100, doorSide: 1,
    art: ['front', 'left'],
    wall: '#241f2c', roof: '#302a3a', glow: PV.goldLight, glow2: PV.purpleLight, neon: PV.magenta, doorGlow: PV.magenta,
    tier: { inset: 1.4, h: 22 },
    props: [['dish', 0.3, 0.3], ['garden', 0.6, 0.65], ['antenna', 0.8, 0.3]],
    interior: 'command',
  },
  // ---------- town spots (not agent houses) ----------
  {
    id: 'arcade', name: 'Arcade',
    resident: 'Town spot', role: 'Arcade', department: 'Fun', place: true, use: 'Hanging out and games',
    x: 8, y: 32, w: 5, d: 5, h: 95, doorSide: 1,
    art: ['front', 'left'], artInset: { front: [0, 0.1413], left: [0.1413, 0] },
    wall: '#26222c', roof: '#322d3a', glow: PV.magenta, glow2: PV.cyan, neon: PV.magenta, doorGlow: PV.purpleLight,
    props: [['vents', 0.3, 0.3], ['antenna', 0.7, 0.6]],
    interior: 'arcade',
  },
  {
    id: 'ramen', name: 'Ramen Shop',
    resident: 'Town spot', role: 'Restaurant', department: 'Food', place: true, use: 'Night debrief: the whole team meets here at the end of the day',
    x: 43, y: 17, w: 5, d: 5, h: 95, doorSide: 0,
    art: ['front', 'left'], artInset: { front: [0, 0.0703], left: [0.0703, 0] },
    wall: '#2a2522', roof: '#352f2b', glow: PV.goldLight, glow2: PV.purpleLight, neon: '#E2A04F', doorGlow: '#E2A04F',
    props: [['vents', 0.3, 0.3], ['dish', 0.7, 0.6]],
    interior: 'ramen',
  },
  {
    id: 'workshop', name: 'Repair Workshop',
    resident: 'Town spot', role: 'Workshop', department: 'Repairs', place: true, use: 'Fixing robots and cars',
    x: 38, y: 27, w: 5, d: 5, h: 95, doorSide: 0,
    art: ['front', 'left'], artInset: { front: [0.0574, 0.1073], left: [0.1073, 0.0574] },
    wall: '#2c2822', roof: '#38332b', glow: PV.goldLight, glow2: PV.cyan, neon: PV.rust, doorGlow: PV.goldLight,
    props: [['vents', 0.3, 0.4], ['solar', 0.65, 0.5]],
    interior: 'workshop',
  },
  // ---------- open positions: original code-drawn buildings, true from all four sides ----------
  {
    id: 'trading', name: 'Trading Tower',
    resident: 'Open position', role: 'Trading', department: 'Trading', place: true, use: 'Home of the trading agent',
    status: 'Open position. The agents hire for this when the village needs it.',
    x: 27, y: 4, w: 3, d: 3, h: 165, extra: 60, doorSide: 0, shape: 'tower',
    wall: '#12303a', roof: '#1b2a30', glow: PV.green, glow2: PV.cyan, neon: PV.green, doorGlow: PV.green,
    interior: 'finance',
  },
  {
    id: 'family', name: 'The Home',
    resident: 'Open position', role: 'Family', department: 'Family', place: true, use: 'Home of the family agent',
    status: 'Open position. The agents hire for this when the village needs it.',
    x: 18, y: 42, w: 4, d: 4, h: 36, extra: 50, doorSide: 2, shape: 'home',
    wall: '#6b4638', roof: '#A95032', glow: '#F2B24C', glow2: PV.bone, neon: '#F2B24C', doorGlow: '#F2B24C',
    interior: 'hall',
  },
  {
    id: 'outreach', name: 'Signal Station',
    resident: 'Open position', role: 'Outreach', department: 'Outreach', place: true, use: 'Home of the outreach agent',
    status: 'Open position. The agents hire for this when the village needs it.',
    x: 42, y: 37, w: 4, d: 4, h: 32, extra: 60, doorSide: 3, shape: 'station',
    wall: '#2c2333', roof: '#3a2f44', glow: PV.magenta, glow2: PV.goldLight, neon: PV.magenta, doorGlow: PV.goldLight,
    interior: 'command',
  },
];

// ---------- background towers (not enterable) for the dense stacked look ----------
Village.towers = [
  { x: 13, y: 3, w: 4, d: 4, h: 70 }, { x: 17.5, y: 2, w: 4, d: 4, h: 55 }, { x: 41, y: 3, w: 4, d: 5, h: 62 }, { x: 1, y: 3, w: 3, d: 5, h: 50 }, { x: 18, y: 7, w: 4, d: 3, h: 42 },
  { x: 28, y: 8, w: 3, d: 3, h: 52 }, { x: 14, y: 38, w: 4, d: 5, h: 61 }, { x: 27, y: 37, w: 5, d: 4, h: 55 },
  { x: 28, y: 43, w: 4, d: 3, h: 49 },
  { x: 1, y: 40, w: 3, d: 5, h: 46 }, { x: 45, y: 27, w: 2, d: 5, h: 42 },
  { x: 1, y: 15, w: 2, d: 6, h: 44 },
];


// ---------- streets ----------
// Tiles marked as road. The ring road circles the plaza; spokes run out to the edges.
Village.isRoad = (x, y) => {
  const inRing = x >= 14 && x < 34 && y >= 14 && y < 34;
  const ringBand = inRing && (x < 17 || x >= 31 || y < 17 || y >= 31);
  const spokeNS = x >= 23 && x < 26 && (y < 14 || y >= 34);
  const spokeEW = y >= 23 && y < 26 && (x < 14 || x >= 34);
  return ringBand || spokeNS || spokeEW;
};
Village.isPlaza = (x, y) => x >= 17 && x < 31 && y >= 23 && y < 31;

// Town square features.
Village.hologram = { x: 24, y: 28.2 };
Village.speakerTower = { x: 19.5, y: 24.5 };

// Elevated rail line across the north side.
Village.rail = { y: 11.5, z: 52 };

// ---------- street props ----------
Village.trees = [
  [17.6, 23.6], [30.4, 23.6], [17.6, 30.4], [30.4, 30.4], [21, 30.4], [27, 30.4],
  [2, 12], [12.5, 2.5], [21.5, 12.5], [31, 12.5], [39, 12], [46, 12], [2, 34.5],
  [21.5, 35.5], [31, 35.5], [36, 34.5], [46, 35], [12.5, 13], [12.5, 22], [12.5, 26.5], [35, 22],
  [35, 26.5], [13, 46], [22, 46.5], [33, 46], [40, 46], [46, 46], [2, 46], [9, 46.5], [36, 12.5], [6, 12.6],
];

Village.lamps = [];
for (let i = 15; i <= 33; i += 4) {
  Village.lamps.push([i, 13.4], [i, 34.6], [13.4, i], [34.6, i]);
}
[[24.6, 3], [22.4, 8], [24.6, 40], [22.4, 45], [3, 22.4], [8, 26.6], [40, 22.4], [45, 26.6]].forEach((p) => Village.lamps.push(p));

Village.benches = [[19, 28.5], [29, 28.5], [20.5, 26], [27.5, 26]];

Village.parkedCars = [
  { x: 13.2, y: 17.5, dir: 1, color: PV.rust }, { x: 13.2, y: 29, dir: 1, color: PV.purple },
  { x: 34.8, y: 19.5, dir: 1, color: '#2e4a5a' }, { x: 35.2, y: 31, dir: 1, color: PV.magenta },
  { x: 41, y: 33.6, dir: 0, color: PV.gold },
];

Village.containers = [
  { x: 39, y: 33, color: PV.rust }, { x: 41.4, y: 33, color: '#2e4a5a' },
];

// Moving traffic. Each path is a loop of points (tiles); speed in tiles per second.
Village.carPaths = [
  { pts: [[15.2, 15.2], [32.8, 15.2], [32.8, 32.8], [15.2, 32.8]], speed: 3.2, cars: 3 },
  { pts: [[16.4, 31.6], [31.6, 31.6], [31.6, 16.4], [16.4, 16.4]], speed: 2.6, cars: 2 },
  { pts: [[23.6, 0.6], [23.6, 14.6], [25.4, 14.6], [25.4, 0.6]], speed: 2.8, cars: 1 },
  { pts: [[0.6, 23.6], [14.6, 23.6], [14.6, 25.4], [0.6, 25.4]], speed: 2.4, cars: 1 },
  { pts: [[33.6, 23.6], [47.4, 23.6], [47.4, 25.4], [33.6, 25.4]], speed: 3, cars: 1 },
  { pts: [[23.6, 33.6], [23.6, 47.4], [25.4, 47.4], [25.4, 33.6]], speed: 2.6, cars: 1 },
];

// Robots and drones.
Village.robotPaths = [
  { pts: [[13.5, 14], [13.5, 34]], speed: 0.8, kind: 'bot' },
  { pts: [[34.5, 34], [34.5, 14]], speed: 0.7, kind: 'bot' },
  { pts: [[18, 25.7], [30, 25.7], [30, 30], [18, 30]], speed: 0.6, kind: 'bot' },
  { pts: [[14, 13.5], [34, 13.5]], speed: 0.9, kind: 'bot' },
];
Village.drones = [
  { cx: 24, cy: 27, r: 6, z: 74, speed: 0.35 },
  { cx: 9, cy: 24, r: 5, z: 92, speed: -0.28 },
  { cx: 38, cy: 10, r: 4, z: 110, speed: 0.4 },
];
Village.mech = { x: 37, y: 30.5 };
Village.vendingBot = { x: 28.5, y: 30 };

// Blimps that drift over the town carrying ads (ads are listed in signs.js).
Village.blimps = [
  { y: 9, z: 215, speed: 1.1, ad: 0 },
  { y: 38, z: 255, speed: -0.8, ad: 1 },
];
