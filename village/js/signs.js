// signs.js — store signs, seasons, holiday events and music. Edit this file to change the defaults.
// You can also change any sign inside the page ("Edit sign" on a building). Those edits are saved in
// your browser and sit on top of the defaults here.

window.Village = window.Village || {};
const PS = Village.PALETTE;

// ---------- signs ----------
// symbol: one of crown, emblem, headphones, growth, vault, code, search, infinity, star, heart, bolt
// color:  the neon color of the sign
// image:  optional picture for the sign panel, e.g. 'assets/signs/blandsheep-logo.png'
// windowImage: optional picture shown in the front windows (store displays)
Village.SIGNS = {
  townhall: { symbol: 'emblem', color: PS.goldLight, image: null, windowImage: null },
  malik: { symbol: 'growth', color: PS.goldLight, image: null, windowImage: null },
  moneybagyo: { symbol: 'vault', color: PS.goldLight, image: null, windowImage: null },
  claudy: { symbol: 'code', color: PS.cyan, image: null, windowImage: null },
  scouty: { symbol: 'search', color: PS.cyan, image: null, windowImage: null },
  blandsheep: { symbol: 'infinity', color: PS.green, image: null, windowImage: null },
  spike: { symbol: 'headphones', color: PS.goldLight, image: null, windowImage: null },
  sammie: { symbol: 'crown', color: PS.goldLight, image: null, windowImage: null },
};

// ---------- seasons ----------
// Each season changes trees, ground details and can override any sign.
Village.SEASONS = {
  spring: {
    label: 'Spring',
    trees: ['#5b2350', '#8f2f78', '#E83FA8', '#f59bd2'],
    specks: '#f59bd2',
    signs: { blandsheep: { color: '#f59bd2' } },
  },
  summer: {
    label: 'Summer',
    trees: ['#16301c', '#2a5232', '#45793f', '#76a85a'],
    specks: null,
    signs: {},
  },
  fall: {
    label: 'Fall',
    trees: ['#4a1f14', '#873E35', '#A95032', '#E2A04F'],
    specks: '#c26a2c',
    signs: { blandsheep: { color: '#E2A04F' } },
  },
  winter: {
    label: 'Winter',
    trees: ['#1a2a2a', '#2c4442', '#6f8f8c', '#E8E1D5'],
    specks: '#E8E1D5',
    snow: true,
    lights: true,
    signs: { blandsheep: { color: '#9fe7ff' } },
  },
};

// Which season a month belongs to (1 = January).
Village.seasonForMonth = (m) => (m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'fall');

// ---------- holiday events ----------
// date: 'MM-DD'. fireworks: launches fireworks through the day. signs: sign overrides for that day.
Village.EVENTS = [
  { date: '01-01', name: 'New Year', fireworks: true },
  { date: '07-04', name: 'Fourth of July', fireworks: true },
  { date: '10-31', name: 'Halloween', signs: { blandsheep: { color: '#E2A04F' }, townhall: { color: '#A874DE' } } },
  { date: '12-31', name: "New Year's Eve", fireworks: true },
];

// ---------- town speaker ----------
// Put your own songs in assets/music and list them here, e.g. 'assets/music/my-song.mp3'.
// With no songs listed, the speaker plays a built-in synthwave loop.
Village.MUSIC = {
  tracks: [],
};

// ---------- billboards and blimp ads ----------
// Edit, add or remove ads here. lines: one or two short lines. color: the neon color.
// Languages are mixed on purpose: English, Japanese and Luganda.
Village.ADS = [
  { lines: ['BLANDSHEEP', 'CREW'], color: PS.green },
  { lines: ['ブランドシープ'], color: PS.magenta },            // Japanese: "BLANDSHEEP"
  { lines: ['TUKWANIRIZA'], color: PS.goldLight },            // Luganda: "we welcome you"
  { lines: ['NEW DROP', 'BLANDSHEEP'], color: PS.cyan },
  { lines: ['WEBALE NNYO'], color: PS.green },                // Luganda: "thank you very much"
  { lines: ['ようこそ'], color: PS.cyan },                     // Japanese: "welcome"
  { lines: ['新作', 'BLANDSHEEP'], color: PS.goldLight },      // Japanese: "new release"
  { lines: ['OLI OTYA?'], color: PS.magenta },                // Luganda: "how are you?"
];
// Tall narrow signs on the sides of towers, read top to bottom.
Village.VERTICAL_SIGNS = ['ブランドシープ', 'BLANDSHEEP', 'WEBALE', 'ようこそ', 'KAMPALA', '東京', 'CREW', '新作'];
