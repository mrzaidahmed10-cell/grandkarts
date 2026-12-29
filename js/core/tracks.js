// Track definitions. `ctrl` is a closed loop of [x, z, (width)] control points.
// By convention point 0 is (0,0) heading +z, so every grid starts on a straight.
import { Track } from './track.js';

// Ring / rounded-rectangle loops for the arenas. Arenas are centred on the origin, so their scenery
// stays correct under the mirrored (~m) variants; the start point sits on the left side at (-R, 0) heading +z.
function ringCtrl(n, A, B, eps) { // ellipse with radial wobble, even in phi so the heading at the start is exactly +z
  const out = [];
  for (let k = 0; k < n; k++) {
    const p = (2 * Math.PI * k) / n, r = 1 + eps * (Math.cos(3 * p) - 1);
    out.push([+(-A * r * Math.cos(p)).toFixed(1), +(B * r * Math.sin(p)).toFixed(1)]);
  }
  return out;
}
function roundRectCtrl(HX, HZ, R, arcN = 4) { // straights + quarter-circle corners of radius R (R must exceed the wall offset)
  const P = [], cx = HX - R, cz = HZ - R;
  const seg = (x0, z0, x1, z1, n) => { for (let k = 0; k < n; k++) P.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]); };
  const arc = (ax, az, a0, a1, n) => { for (let k = 0; k < n; k++) { const a = a0 + (a1 - a0) * k / n; P.push([+(ax + R * Math.cos(a)).toFixed(1), +(az + R * Math.sin(a)).toFixed(1)]); } };
  seg(-HX, 0, -HX, cz, 3); arc(-cx, cz, Math.PI, Math.PI / 2, arcN);
  seg(-cx, HZ, cx, HZ, 2); arc(cx, cz, Math.PI / 2, 0, arcN);
  seg(HX, cz, HX, -cz, 4); arc(cx, -cz, 0, -Math.PI / 2, arcN);
  seg(cx, -HZ, -cx, -HZ, 2); arc(-cx, -cz, -Math.PI / 2, -Math.PI, arcN);
  seg(-HX, -cz, -HX, 0, 3);
  return P.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
}

// ---- arena layout helpers (run once at load; the results are plain data stored on the def) -----------------
// n samples spaced evenly by arc length around a closed control polygon (phase in [0,1) slides them along the loop).
function polyPts(ctrl, n, phase = 0) {
  const m = ctrl.length, L = [0];
  for (let i = 0; i < m; i++) { const a = ctrl[i], b = ctrl[(i + 1) % m]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const tot = L[m], out = [];
  for (let k = 0; k < n; k++) {
    const s = (((k + phase) / n) % 1) * tot; let i = 0;
    while (i < m - 1 && L[i + 1] < s) i++;
    const a = ctrl[i], b = ctrl[(i + 1) % m], t = (s - L[i]) / (L[i + 1] - L[i] || 1);
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    out.push({ x: a[0] + dx * t, z: a[1] + dz * t, tx: dx / l, tz: dz / l, h: Math.atan2(dx, dz) });
  }
  return out;
}
const polyLen = (ctrl) => { let s = 0; for (let i = 0; i < ctrl.length; i++) { const a = ctrl[i], b = ctrl[(i + 1) % ctrl.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; };
// a point `lane` metres to the side of a sample (same sign convention as Track.pointAt: right = (-tz, tx))
const sideOf = (p, lane) => ({ x: +(p.x - p.tz * lane).toFixed(2), z: +(p.z + p.tx * lane).toFixed(2), h: p.h });
const circ = (q, r, top, kind) => ({ type: 'circle', x: q.x, z: q.z, r, top, kind });
const boxAt = (q, w, d, top, kind) => ({ type: 'box', x: q.x, z: q.z, w, d, h: q.h, top, kind }); // w across the lane, d along it
const clearOf = (q, obs, m) => obs.every((o) => { const d = Math.hypot(q.x - o.x, q.z - o.z); return d >= (o.type === 'circle' ? o.r : Math.max(o.w, o.d) / 2) + m; });
// kart start / respawn points: lane offset from the centre line, dropped where they would sit inside cover
const spawnsFor = (ctrl, obs, n, phase, lane = 0) => polyPts(ctrl, n, phase).map((p) => sideOf(p, lane)).filter((q) => clearOf(q, obs, 6)).map((q) => ({ x: q.x, z: q.z, h: q.h }));
// item boxes at these centre-line samples (layoutPickups turns them into single-lane rows)
const itemsFor = (ctrl, obs, n, phase, lane = 0) => polyPts(ctrl, n, phase).map((p) => sideOf(p, lane)).filter((q) => clearOf(q, obs, 4)).map((q) => [q.x, q.z]);

// ---- arena layouts ----------------------------------------------------------------------------------------
const COL_C = ringCtrl(24, 186, 186, 0);                         // Colosseum: circular sand pit
const COL_OBS = [
  ...polyPts(COL_C, 16, 0.5).map((p) => circ(sideOf(p, -34), 3.2, 9, 'pillar')),
  ...polyPts(COL_C, 8, 0.25).map((p) => boxAt(sideOf(p, 36), 3, 12, 2.6, 'rubble')),
];
const JY_C = roundRectCtrl(170, 200, 95, 5);                      // Junkyard: rounded yard loop
const JY_OBS = [
  ...polyPts(JY_C, 16, 0).map((p, k) => boxAt(sideOf(p, k % 2 ? 22 : -22), 4.4, 2.2, 2.6, 'car')),
  ...polyPts(JY_C, 6, 0.5).map((p) => circ(sideOf(p, 0), 1.6, 3.2, 'tyres')),
];
const OR_C = roundRectCtrl(160, 120, 70, 6);                      // Orbital Dock: station hangar loop
const OR_OBS = [
  ...polyPts(OR_C, 8, 0).map((p) => circ(sideOf(p, 18), 3, 7, 'pylon')),
  ...polyPts(OR_C, 8, 0.5).map((p) => boxAt(sideOf(p, -20), 5.8, 2.8, 3.6, 'crate')),
];
const FL_C = ringCtrl(24, 196, 150, 0.04);                        // Frozen Lake: ring of ice around a cracked island
const FL_OBS = [
  ...polyPts(FL_C, 16, 0).map((p) => circ(sideOf(p, -30), 3.4, 10, 'icePillar')),
  ...polyPts(FL_C, 8, 0.5).map((p) => circ(sideOf(p, 28), 4.5, 3.5, 'boulder')),
];
const PC_C = ringCtrl(26, 200, 170, 0);                           // Pirate Cove: sand spit around a lagoon
const PC_OBS = [
  ...polyPts(PC_C, 14, 0).map((p) => boxAt(sideOf(p, -26), 3.4, 3.4, 2.6, 'crate')),
  ...polyPts(PC_C, 18, 0.5).map((p) => circ(sideOf(p, 24), 1.2, 1.8, 'barrel')),
];
const RX_C = ringCtrl(24, 172, 172, 0);                           // Reactor Core: deck around a glowing pit
const RX_OBS = [
  ...polyPts(RX_C, 12, 0).map((p) => circ(sideOf(p, -28), 4.2, 6, 'tank')),
  ...polyPts(RX_C, 12, 0.5).map((p) => boxAt(sideOf(p, 28), 4.2, 1.8, 2.4, 'console')),
];
// Existing arenas gain cover too: crater wrecks, foundry columns and ladles.
const CR_C = ringCtrl(20, 228, 200, 0.03);
const CR_OBS = polyPts(CR_C, 12, 0).map((p, k) => boxAt(sideOf(p, k % 2 ? 30 : -30), 1.9, 4.1, 2.0, 'wreck'));
const FD_C = roundRectCtrl(150, 215, 110, 8);
const FD_OBS = [
  ...polyPts(FD_C, 8, 0).map((p) => circ(sideOf(p, -34), 1.8, 14, 'column')),
  ...polyPts(FD_C, 8, 0.5).map((p) => circ(sideOf(p, 36), 2.8, 2.2, 'ladle')),
];

export const TRACK_DEFS = [
  {
    id: 'apex', name: 'Apex Stadium', theme: 'stadium', laps: 3, width: 26, wallGap: 4,
    blurb: 'Floodlit grandstands, tire walls and a tight infield chicane.',
    difficulty: 1, itemRows: 7, pads: 5,
    zones: [],
    ctrl: [[0, 0], [0, 100], [0, 200], [10, 285], [55, 345], [130, 372], [210, 350], [255, 290], [262, 215], [235, 150], [185, 110], [170, 60], [200, 10], [250, -40], [275, -110], [260, -190], [215, -250], [145, -280], [75, -270], [35, -225], [15, -160], [0, -90]],
  },
  {
    id: 'dune', name: 'Dune Run', theme: 'desert', laps: 3, width: 28, wallGap: 13,
    blurb: 'Canyon sweepers, a mesa hairpin and soft sand drifts.',
    difficulty: 2, itemRows: 7, pads: 5,
    zones: [{ type: 'sand', u: 0.33, len: 40 }, { type: 'sand', u: 0.78, len: 40 }],
    ctrl: [[0, 0], [0, 100], [-10, 190], [-60, 255], [-140, 285], [-225, 260], [-275, 195], [-265, 120], [-205, 75], [-130, 60], [-80, 20], [-85, -45], [-150, -85], [-220, -80], [-280, -125], [-290, -200], [-240, -260], [-160, -285], [-80, -270], [-30, -215], [-5, -150], [0, -90]],
  },
  {
    id: 'frost', name: 'Frostbite Pass', theme: 'winter', laps: 3, width: 23, wallGap: 10, scale: 0.88,
    blurb: 'A snowbound mountain pass with sheets of black ice.',
    difficulty: 3, itemRows: 8, pads: 5,
    zones: [{ type: 'ice', u: 0.2, len: 50 }, { type: 'ice', u: 0.52, len: 55 }, { type: 'ice', u: 0.83, len: 45 }],
    ctrl: [[0, 0], [0, 100], [30, 175], [95, 215], [170, 205], [215, 150], [205, 80], [245, 25], [320, 15], [375, 60], [385, 135], [345, 200], [270, 235], [250, 305], [295, 365], [285, 440], [215, 480], [135, 455], [110, 390], [55, 350], [-20, 365], [-85, 335], [-105, 265], [-75, 200], [-90, 130], [-85, 50], [-100, -30], [-92, -100], [-52, -138], [-8, -125], [0, -90]],
  },
  {
    id: 'cove', name: 'Coral Cove', theme: 'beach', laps: 3, width: 26, wallGap: 14, mirror: true,
    blurb: 'A sandbar loop around a turquoise lagoon at golden hour.',
    difficulty: 2, itemRows: 7, pads: 5,
    zones: [{ type: 'wet', u: 0.28, len: 45 }, { type: 'wet', u: 0.7, len: 45 }],
    ctrl: [[0, 0], [0, 110], [-20, 200], [-75, 260], [-150, 275], [-220, 245], [-255, 180], [-245, 105], [-195, 55], [-130, 45], [-95, 0], [-90, -70], [-115, -130], [-170, -165], [-230, -170], [-285, -210], [-295, -280], [-250, -340], [-170, -360], [-100, -330], [-45, -275], [-10, -190], [0, -90]],
  },
  {
    id: 'redwood', name: 'Redwood Run', theme: 'forest', laps: 3, width: 24, wallGap: 11, scale: 0.78,
    blurb: 'Giant redwoods, a mossy ravine and long flowing esses.',
    difficulty: 3, itemRows: 8, pads: 5,
    zones: [{ type: 'wet', u: 0.45, len: 50 }],
    ctrl: [[0, 0], [0, 110], [25, 200], [90, 250], [170, 240], [215, 185], [200, 115], [150, 70], [155, 10], [210, -30], [270, -20], [320, 40], [335, 120], [300, 190], [330, 260], [395, 300], [400, 370], [340, 415], [260, 400], [215, 345], [150, 330], [85, 360], [20, 350], [-35, 300], [-45, 225], [-100, 175], [-165, 180], [-215, 130], [-205, 55], [-150, 10], [-135, -60], [-118, -130], [-78, -178], [-30, -170], [-6, -130], [0, -90]],
  },
  {
    id: 'neon', name: 'Neon Harbor', theme: 'city', laps: 3, width: 24, wallGap: 5,
    blurb: 'A rain-slick night street circuit through the harbor district.',
    difficulty: 4, itemRows: 7, pads: 5,
    zones: [{ type: 'wet', u: 0.4, len: 50 }, { type: 'wet', u: 0.9, len: 40 }],
    ctrl: [[0, 0], [0, 100], [0, 200], [0, 270], [40, 320], [110, 335], [200, 330], [265, 300], [290, 240], [275, 170], [225, 130], [160, 125], [110, 90], [105, 30], [150, -15], [230, -30], [300, -60], [330, -125], [310, -195], [250, -240], [170, -255], [100, -235], [60, -190], [40, -140], [0, -90]],
  },
  {
    id: 'canyon', name: 'Canyon Rush', theme: 'desert', laps: 3, width: 30, wallGap: 14, scale: 1.05,
    blurb: 'A huge, fast desert loop: flat-out sweepers and one brutal hairpin.',
    difficulty: 2, itemRows: 8, pads: 6,
    zones: [{ type: 'sand', u: 0.22, len: 35 }, { type: 'sand', u: 0.6, len: 35 }],
    ctrl: [[0, 0], [0, 130], [-10, 240], [-60, 320], [-150, 360], [-250, 350], [-320, 300], [-335, 225], [-290, 165], [-215, 150], [-160, 110], [-165, 40], [-225, -10], [-295, -30], [-345, -85], [-340, -160], [-285, -215], [-205, -240], [-130, -250], [-60, -235], [-15, -190], [0, -120], [0, -50]],
  },
  {
    id: 'ridge', name: 'Ridge Rally', theme: 'forest', laps: 3, width: 23, wallGap: 11, scale: 0.85,
    blurb: 'Tight, technical switchbacks through the pines. No room to breathe.',
    difficulty: 4, itemRows: 8, pads: 5,
    zones: [{ type: 'wet', u: 0.3, len: 45 }, { type: 'wet', u: 0.75, len: 40 }],
    ctrl: [[0, 0], [0, 90], [20, 160], [80, 195], [150, 175], [175, 115], [140, 60], [85, 35], [75, -25], [120, -75], [190, -90], [250, -50], [285, 10], [275, 85], [235, 140], [250, 205], [310, 235], [320, 300], [270, 345], [195, 335], [150, 290], [95, 300], [40, 340], [-30, 330], [-70, 280], [-60, 215], [-100, 160], [-170, 150], [-215, 100], [-205, 35], [-150, -10], [-140, -80], [-100, -140], [-40, -165], [0, -130], [0, -60]],
  },
  {
    id: 'iowacity', name: 'Downtown Iowa City', theme: 'town', mirror: true, laps: 3, width: 24, wallGap: 5, scale: 1,
    blurb: 'Clinton, Market, Gilbert and College Street, laid out from real downtown coordinates: Old Capitol, the Ped Mall, the Englert, Prairie Lights.',
    difficulty: 3, itemRows: 7, pads: 5,
    zones: [],
    ctrl: [[0, -60], [0, 40], [0, 140], [0, 210], [14, 252], [50, 272], [110, 276], [190, 276], [270, 276], [318, 268], [348, 238], [358, 190], [358, 120], [358, 40], [358, -40], [358, -130], [358, -210], [350, -265], [322, -305], [270, -325], [200, -328], [130, -328], [60, -328], [28, -318], [8, -296], [0, -260], [0, -190], [0, -125]],
  },
  {
    id: 'crater', name: 'Crater Arena', theme: 'desert', look: 'crater', arena: true, laps: 2, width: 150, wallGap: 8,
    blurb: 'A wide-open impact bowl around a ruined butte. Drive the whole ring; no walls in the middle.',
    difficulty: 2, itemRows: 6, pads: 4,
    zones: [{ type: 'sand', u: 0.55, len: 90 }],
    ctrl: CR_C, obstacles: CR_OBS, spawns: spawnsFor(CR_C, CR_OBS, 20, 0.5), itemPoints: itemsFor(CR_C, CR_OBS, 12, 0),
  },
  {
    id: 'foundry', name: 'Neon Foundry', theme: 'town', look: 'foundry', arena: true, laps: 2, width: 118, wallGap: 7,
    blurb: 'An indoor steel mill at night: furnace glow, catwalks and a wide loop around the crane bay.',
    difficulty: 3, itemRows: 6, pads: 4,
    zones: [{ type: 'wet', u: 0.3, len: 70 }],
    ctrl: FD_C, obstacles: FD_OBS, spawns: spawnsFor(FD_C, FD_OBS, 16, 0.25), itemPoints: itemsFor(FD_C, FD_OBS, 12, 0),
  },
  {
    id: 'colosseum', name: 'Colosseum', theme: 'desert', look: 'colosseum', arena: true, laps: 2, width: 118, wallGap: 6,
    blurb: 'A circular sand pit under tiered stone stands. Sixteen pillars and broken rubble walls make the cover.',
    difficulty: 2, itemRows: 6, pads: 4, zones: [],
    ctrl: COL_C, obstacles: COL_OBS, spawns: spawnsFor(COL_C, COL_OBS, 24, 0.5, 8), itemPoints: itemsFor(COL_C, COL_OBS, 12, 0),
  },
  {
    id: 'junkyard', name: 'Junkyard Derby', theme: 'town', look: 'junkyard', arena: true, laps: 2, width: 112, wallGap: 6,
    blurb: 'A scrapyard after dark: lanes of crushed cars, tyre stacks and cranes over the crusher yard.',
    difficulty: 3, itemRows: 6, pads: 4, zones: [{ type: 'sand', u: 0.6, len: 60 }],
    ctrl: JY_C, obstacles: JY_OBS, spawns: spawnsFor(JY_C, JY_OBS, 20, 0.25), itemPoints: itemsFor(JY_C, JY_OBS, 12, 0.25),
  },
  {
    id: 'orbital', name: 'Orbital Dock', theme: 'city', look: 'orbital', arena: true, laps: 2, width: 96, wallGap: 5,
    blurb: 'A station hangar with a glass floor. Shuttle pylons and cargo crates, and a planet turning far below.',
    difficulty: 3, itemRows: 6, pads: 4, zones: [],
    ctrl: OR_C, obstacles: OR_OBS, spawns: spawnsFor(OR_C, OR_OBS, 20, 0), itemPoints: itemsFor(OR_C, OR_OBS, 12, 0.25),
  },
  {
    id: 'frozen', name: 'Frozen Lake', theme: 'winter', look: 'frozenlake', arena: true, laps: 2, width: 124, wallGap: 5,
    blurb: 'A frozen lake with a cracked island in the middle. Ice pillars and boulders, and grip that comes and goes.',
    difficulty: 3, itemRows: 6, pads: 4,
    zones: [{ type: 'ice', u: 0, len: polyLen(FL_C) / 2 }, { type: 'ice', u: 0.5, len: polyLen(FL_C) / 2 }],
    ctrl: FL_C, obstacles: FL_OBS, spawns: spawnsFor(FL_C, FL_OBS, 24, 0), itemPoints: itemsFor(FL_C, FL_OBS, 12, 0.25),
  },
  {
    id: 'pirate', name: 'Pirate Cove', theme: 'beach', look: 'pirate', arena: true, laps: 2, width: 112, wallGap: 6,
    blurb: 'A sand spit around a lagoon with a wrecked galleon. Crate piles, powder barrels and a shallow shore.',
    difficulty: 2, itemRows: 6, pads: 4,
    zones: [{ type: 'wet', u: 0.25, len: 60 }],
    ctrl: PC_C, obstacles: PC_OBS, spawns: spawnsFor(PC_C, PC_OBS, 26, 0.5), itemPoints: itemsFor(PC_C, PC_OBS, 12, 0.25),
  },
  {
    id: 'reactor', name: 'Reactor Core', theme: 'city', look: 'reactor', arena: true, laps: 2, width: 112, wallGap: 6,
    blurb: 'A reactor deck around a glowing core pit. Coolant tanks and control consoles give cover.',
    difficulty: 4, itemRows: 6, pads: 4, zones: [],
    ctrl: RX_C, obstacles: RX_OBS, spawns: spawnsFor(RX_C, RX_OBS, 24, 0.25), itemPoints: itemsFor(RX_C, RX_OBS, 12, 0.25),
  },
  {
    id: 'skyport', name: 'Skyport Circuit', theme: 'town', look: 'skyport', laps: 3, width: 26, wallGap: 12,
    blurb: 'A cliffside airfield: a long runway straight, hangars and a control tower over the sea.',
    difficulty: 3, itemRows: 8, pads: 5,
    zones: [{ type: 'wet', u: 0.6, len: 45 }],
    ctrl: [[0, 0], [0, 120], [0, 260], [0, 400], [0, 540], [30, 640], [110, 705], [220, 735], [320, 718], [385, 660], [410, 560], [410, 430], [395, 300], [375, 170], [340, 60], [300, -40], [220, -110], [120, -150], [40, -130], [0, -80]],
  },
  {
    id: 'training', name: 'Proving Grounds', theme: 'stadium', laps: 99, width: 30, wallGap: 4, hidden: true, training: true,
    blurb: 'Closed course for the test drive.',
    difficulty: 0, itemRows: 2, pads: 2, zones: [],
    ctrl: [[0, 0], [0, 110], [10, 200], [60, 255], [135, 260], [185, 215], [185, 150], [140, 105], [150, 45], [200, 5], [235, -55], [215, -125], [155, -165], [85, -160], [35, -135], [0, -90]],
  },
];

export const CUPS = [
  { id: 'sun', name: 'Sun Cup', tracks: ['apex', 'dune', 'cove'] },
  { id: 'moon', name: 'Moon Cup', tracks: ['frost', 'redwood', 'neon'] },
  { id: 'star', name: 'Star Cup', tracks: ['canyon', 'ridge', 'neon~m'] },
  { id: 'hawk', name: 'Hawkeye Cup', tracks: ['iowacity', 'apex~m', 'iowacity~m'] },
];

const cache = new Map();

export function getTrack(id) {
  if (cache.has(id)) return cache.get(id);
  const mir = id.endsWith('~m'), baseId = mir ? id.slice(0, -2) : id;
  const def = TRACK_DEFS.find((t) => t.id === baseId);
  if (!def) throw new Error('Unknown track ' + id);
  const d = { ...def };
  const sc = def.scale ?? 1, mx = (def.mirror ? -1 : 1) * (mir ? -1 : 1);
  d.ctrl = def.ctrl.map((p) => [p[0] * sc * mx, p[1] * sc, p[2]]);
  const t = new Track(d);
  t.def = mir ? { ...def, id, name: def.name + ' (Mirror)' } : def; t.mirrored = mir;
  layoutPickups(t);
  cache.set(id, t);
  return t;
}

// Circuits only: quick race, cups, lobby race picker, demo and the race sim. Arenas are combat-only (see ARENA_TRACKS).
export const RACE_TRACKS = TRACK_DEFS.filter((t) => !t.hidden && !t.arena);
export const ARENA_TRACKS = TRACK_DEFS.filter((t) => t.arena);

// Pick straight-ish stretches for item rows and boost pads; assign hazard zones.
function layoutPickups(t) {
  const def = t.def, N = t.N;
  const straightness = (i) => {
    let m = 0;
    for (let d = -6; d <= 6; d++) m = Math.max(m, Math.abs(t.K[(i + d + N) % N]));
    return m;
  };
  const bestNear = (u, span = 0.035) => {
    const c = Math.round(u * N);
    const r = Math.round(span * N);
    let best = c, bs = 1e9;
    for (let d = -r; d <= r; d++) {
      const i = (c + d + N) % N;
      const s = straightness(i) + Math.abs(d) * 1e-5;
      if (s < bs) { bs = s; best = i; }
    }
    return best;
  };
  t.itemRows = [];
  if (def.itemPoints) { // arenas: hand-checked open spots (one lane each; race.js keeps every other row)
    for (const [x, z] of def.itemPoints) { const loc = t.locate(x, z, -1); t.itemRows.push({ idx: loc.idx, lanes: [+loc.off.toFixed(2)] }); }
  } else for (let k = 0; k < (def.itemRows || 0); k++) {
    const u = 0.06 + (k / def.itemRows) * 0.92;
    t.itemRows.push({ idx: bestNear(u), lanes: k % 2 ? [-8, 0, 8] : [-4, 4] });
  }
  t.pads = [];
  for (let k = 0; k < (def.pads || 0); k++) {
    const u = 0.06 + ((k + 0.5) / def.pads) * 0.92;
    const idx = bestNear(u + 0.01, 0.03);
    t.pads.push({ idx, lane: [0, -6, 6, 0, -5][k % 5], len: 9 });
  }
  t.zones = (def.zones || []).map((z) => ({ type: z.type, i0: Math.round(z.u * N), i1: Math.round(z.u * N + z.len / t.step) }));
}

export function zoneAt(track, idx) {
  for (const z of track.zones) if (idx >= z.i0 && idx <= z.i1) return z.type;
  return null;
}
