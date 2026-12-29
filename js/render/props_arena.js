// Prop geometry for the arena and circuit maps (Crater Arena, Neon Foundry, Skyport Circuit).
// Same conventions as props.js: vertex-coloured, merged with GeoBuilder, placed with ctx.inst (one draw call
// per instanced group, split per 320 m cell). Multi-part factories return { solid, glow } where glow is the
// emissive part drawn with the shared glow material.
import { THREE, GeoBuilder, noise2, lerpColor } from './gfx.js';

const PI = Math.PI;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s);
const sph = (r, ws = 10, hs = 7) => new THREE.SphereGeometry(r, ws, hs);
const hash = (n) => { const s = Math.sin(n * 91.345 + 17.13) * 43758.5453; return s - Math.floor(s); };

// ================================================================ CRATER (desert ruins)
// Broken stone tower that sits on the central butte: the arena landmark.
export function ruinTower(seed = 1) {
  const b = new GeoBuilder();
  const stone = (x, y, z) => lerpColor('#7a5f4c', '#d4b391', 0.2 + 0.8 * noise2(x * 0.22 + seed * 3.1, y * 0.16 + z * 0.22));
  b.add(box(12, 24, 12), stone, { pos: [0, 12, 0] });                       // lower shaft
  b.add(box(10.6, 9, 10.6), stone, { pos: [0, 28.5, 0] });                  // upper storey
  b.add(box(5, 7, 4.5), stone, { pos: [3.2, 34.5, 3.0], rot: [0, 0.25, 0.05] }); // jagged broken top
  b.add(box(3.6, 3.2, 4.0), stone, { pos: [-3.0, 33.2, -2.6], rot: [0.12, -0.5, 0] });
  b.add(box(4.5, 2.2, 3.6), stone, { pos: [-1.4, 38.2, 1.2], rot: [-0.2, 0.8, 0.12] });
  for (const [y, w] of [[9, 13.6], [17, 13.6], [26, 12.4]]) b.add(box(w, 0.7, 2.2), '#8c7460', { pos: [0, y, 7.1] });
  for (let f = 0; f < 4; f++) {                                              // window recesses, 3 rows, 2 per face
    const ang = (f * PI) / 2, nx = Math.sin(ang), nz = Math.cos(ang), tx = Math.cos(ang), tz = -Math.sin(ang);
    for (let r = 0; r < 3; r++) for (const u of [-2.6, 2.6]) {
      const y = 6 + r * 8 + (f % 2) * 1.2;
      b.add(box(1.5, 3, 0.3), '#1b1612', { pos: [nx * 6.1 + tx * u, y, nz * 6.1 + tz * u], rot: [0, ang, 0] });
    }
  }
  for (let k = 0; k < 5; k++) {                                              // rebar stubs
    const a = hash(seed * 7 + k) * PI * 2;
    b.add(cyl(0.1, 0.1, 3.4, 5), '#5a4a40', { pos: [Math.cos(a) * 5.4, 37 + hash(k) * 3, Math.sin(a) * 5.4], rot: [0.3 * Math.sin(a), 0, 0.3 * Math.cos(a)] });
  }
  return b.build();
}

// Wrecked car: tilted body, dark cabin, four wheels; the paint is picked by seed.
export function wreck(seed = 1) {
  const b = new GeoBuilder();
  const paint = ['#6a4636', '#4d5560', '#8a3b2a', '#5c6b58', '#7d7a4e'][seed % 5];
  const tilt = (((seed * 7) % 5) - 2) * 0.08, roll = (((seed * 3) % 4) - 1.5) * 0.06;
  const rust = (x, y, z) => lerpColor(paint, '#3b2a22', 0.2 + 0.6 * noise2(x * 0.9 + seed, z * 0.9));
  b.add(box(4.1, 0.85, 1.85), rust, { pos: [0, 0.95, 0], rot: [roll, 0, tilt] });
  b.add(box(2.2, 0.8, 1.7), '#23272e', { pos: [-0.25, 1.7, 0], rot: [roll, 0, tilt] });
  b.add(box(0.2, 0.6, 1.6), '#4a5260', { pos: [0.85, 1.7, 0], rot: [roll, 0, tilt] });   // A-pillar glass edge
  for (const [x, z] of [[1.35, 1.0], [1.35, -1.0], [-1.35, 1.0], [-1.35, -1.0]]) {
    b.add(cyl(0.42, 0.42, 0.34, 12), '#16171a', { pos: [x, 0.42, z], rot: [PI / 2, 0, 0] });
  }
  return b.build();
}

// Concrete barrier, unit length along x.
export function barrier() {
  const b = new GeoBuilder();
  const c = (x, y, z) => lerpColor('#cdcac1', '#8c8982', 0.15 + 0.6 * noise2(x * 0.7, y * 0.9 + z));
  b.add(box(3.4, 0.95, 0.9), c, { pos: [0, 0.475, 0] });
  b.add(box(3.4, 0.16, 0.95), '#dedbd2', { pos: [0, 0.99, 0] });
  b.add(box(0.8, 0.5, 0.2), '#2a2a2a', { pos: [-1.0, 0.5, 0.46] });            // grime / tag
  return b.build();
}

// Oil drum; paint comes from the instance colour (body is white).
export function drum() {
  const b = new GeoBuilder();
  b.add(cyl(0.44, 0.44, 0.98, 14), '#ffffff', { pos: [0, 0.49, 0] });
  b.add(cyl(0.46, 0.46, 0.08, 14), '#2a2a2e', { pos: [0, 0.96, 0] });
  b.add(cyl(0.46, 0.46, 0.08, 14), '#2a2a2e', { pos: [0, 0.04, 0] });
  b.add(cyl(0.455, 0.455, 0.07, 14), '#3c3c42', { pos: [0, 0.62, 0] });
  return b.build();
}

// Scrap pile: a few rusted sheets, pipes and chunks.
export function junk(seed = 1) {
  const b = new GeoBuilder();
  const pal = ['#5b5f66', '#7a4a34', '#3f4650', '#a8a49c', '#6b5a3b'];
  for (let k = 0; k < 6; k++) {
    const r = hash(seed * 13 + k), a = k * 1.1, c = pal[(k + seed) % pal.length];
    if (k % 2) b.add(box(0.8 + r, 0.5 + r * 0.6, 0.9), c, { pos: [Math.cos(a) * 0.9, 0.3, Math.sin(a) * 0.9], rot: [r, a, r * 0.6] });
    else b.add(cyl(0.3 + r * 0.2, 0.3 + r * 0.2, 1.2, 8), c, { pos: [Math.cos(a) * 0.7, 0.5, Math.sin(a) * 0.7], rot: [0.3 + r, a, 1.2] });
  }
  return b.build();
}

// ================================================================ FOUNDRY (steel mill, night)
// Gantry girder spanning the hall (length along x), with a painted walkway edge.
export function girder(len) {
  const b = new GeoBuilder();
  b.add(box(len, 1.8, 1.5), '#3b4555', { pos: [0, 0, 0] });
  b.add(box(len, 0.28, 0.28), '#ffb000', { pos: [0, 1.05, 0.9] });
  b.add(box(len, 0.28, 0.28), '#ffb000', { pos: [0, 1.05, -0.9] });
  return b.build();
}

// Crane trolley with a hook on a cable.
export function trolley() {
  const b = new GeoBuilder();
  b.add(box(4.2, 1.7, 3.0), '#f0a020', { pos: [0, 1.0, 0] });
  b.add(box(3.0, 0.9, 2.2), '#2a2f38', { pos: [0, 2.2, 0] });
  b.add(cyl(0.08, 0.08, 4.4, 5), '#20242c', { pos: [0, -1.2, 0] });
  b.add(new THREE.TorusGeometry(0.4, 0.12, 6, 10), '#d8dce2', { pos: [0, -3.5, 0], rot: [PI / 2, 0, 0] });
  return b.build();
}

// Steel pillar, 34 m tall, unit footprint.
export function pillar() { return box(1.4, 34, 1.4).translate(0, 17, 0); }

// Furnace vessel: steel shell, orange heat band and an open mouth that glows (solid + glow).
export function furnace() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(cyl(3.4, 3.7, 15, 16), (x, y) => lerpColor('#7a808b', '#4a4f59', y / 15), { pos: [0, 8.5, 0] });
  s.add(cyl(3.95, 3.95, 0.9, 16), '#2e323a', { pos: [0, 1.0, 0] });
  s.add(cyl(3.95, 3.95, 0.9, 16), '#2e323a', { pos: [0, 15.9, 0] });
  for (let k = 0; k < 4; k++) { const a = (k * PI) / 2 + PI / 4; s.add(box(0.8, 9, 0.8), '#3a3f48', { pos: [Math.cos(a) * 2.9, 4.5, Math.sin(a) * 2.9] }); }
  s.add(cyl(1.3, 1.7, 2.6, 12), '#41464f', { pos: [0, 17.6, 0] });
  s.add(box(2.6, 2.0, 1.2), '#2a2e35', { pos: [0, 3.0, 3.6] });              // mouth surround
  g.add(cyl(3.52, 3.52, 0.9, 16), '#ff7a1a', { pos: [0, 5.6, 0] });          // heat band
  g.add(cyl(3.52, 3.52, 0.5, 16), '#ffd070', { pos: [0, 11.6, 0] });
  g.add(box(2.0, 1.4, 0.2), '#ffb040', { pos: [0, 2.9, 4.22] });            // open mouth
  return { solid: s.build(), glow: g.build() };
}

// Smokestack, 42 m, banded red and white, with a beacon. Solid + glow.
export function smokestack() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  for (let k = 0; k < 6; k++) s.add(cyl(1.9 - k * 0.08, 2.0 - k * 0.08, 7, 14), k % 2 ? '#e7e2d8' : '#b74a33', { pos: [0, 3.5 + k * 7, 0] });
  s.add(cyl(2.3, 2.3, 0.6, 14), '#2c2f36', { pos: [0, 42.3, 0] });
  g.add(sph(0.7, 8, 6), '#ff3030', { pos: [0, 43.2, 0] });
  return { solid: s.build(), glow: g.build() };
}

// Catwalk module, unit length along x (deck at 7 m, rails at 8 m).
export function catwalk(len = 12) {
  const b = new GeoBuilder(), deck = '#5a6373', rail = '#c7a23a';
  b.add(box(len, 0.22, 1.7), deck, { pos: [0, 7.0, 0] });
  for (const z of [-0.85, 0.85]) b.add(cyl(0.05, 0.05, len, 6), rail, { pos: [0, 8.0, z], rot: [0, 0, PI / 2] });
  for (const x of [-len / 2 + 0.3, len / 2 - 0.3]) {
    for (const z of [-0.85, 0.85]) {
      b.add(box(0.25, 7, 0.25), '#3b4350', { pos: [x, 3.5, z] });
      b.add(cyl(0.05, 0.05, 1.0, 5), rail, { pos: [x, 8.5, z] });
    }
  }
  return b.build();
}

// Insulated pipe run, unit length along x, carried on posts at about 4.6 m.
export function pipeRun(len = 12) {
  const b = new GeoBuilder();
  b.add(cyl(0.42, 0.42, len, 10), (x, y, z) => lerpColor('#c77a3a', '#9c5a2e', 0.5 + 0.5 * noise2(x * 0.3, z)), { pos: [0, 4.6, 0], rot: [0, 0, PI / 2] });
  for (const x of [-len / 2 + 0.3, len / 2 - 0.3]) b.add(cyl(0.6, 0.6, 0.25, 10), '#7d8592', { pos: [x, 4.6, 0], rot: [0, 0, PI / 2] });
  for (const x of [-len / 2 + 2, 0, len / 2 - 2]) b.add(box(0.3, 4.6, 0.3), '#4a5260', { pos: [x, 2.3, 0] });
  return b.build();
}

// High-bay fixture under the roof (solid + glowing lens).
export function highBay() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(box(3.2, 0.5, 1.4), '#2a2e36', { pos: [0, 0, 0] });
  g.add(box(2.9, 0.08, 1.1), '#dff6ff', { pos: [0, -0.28, 0] });
  return { solid: s.build(), glow: g.build() };
}

// ================================================================ SKYPORT (cliffside airfield)
// Aircraft hangar: half-round roof along z (springline at y 8, span 44), flat end walls, dark door.
export function hangar(L = 70) {
  const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(22, 22, L, 24, 1, true, PI / 2, PI).rotateX(PI / 2), '#cfd3d9', { pos: [0, 8, 0] });
  b.add(box(44, 8, L), '#dcd9d2', { pos: [0, 4, 0] });
  for (const s of [-1, 1]) {
    b.add(box(44, 30, 0.8), '#c9ccd2', { pos: [0, 15, (s * L) / 2] });
    b.add(box(30, 16, 0.4), '#2a2f38', { pos: [0, 8, s * (L / 2 + 0.5)] });
  }
  return b.build();
}

// Control tower: shaft, glazed cab (glow), roof, mast and red beacon (solid + glow).
export function controlTower() {
  const s = new GeoBuilder(), g = new GeoBuilder(), c = '#e4e6ea';
  s.add(cyl(5.2, 6.2, 14, 14), c, { pos: [0, 7, 0] });
  s.add(cyl(2.8, 3.8, 26, 12), c, { pos: [0, 27, 0] });
  s.add(cyl(6.8, 5.2, 5.5, 16), '#d5d9df', { pos: [0, 42.5, 0] });
  s.add(cyl(7.2, 7.2, 0.6, 16), '#3a3f48', { pos: [0, 45.5, 0] });
  s.add(cyl(0.15, 0.15, 9, 6), '#9aa0a8', { pos: [0, 50.5, 0] });
  g.add(cyl(6.9, 6.9, 2.6, 16), '#8fdcff', { pos: [0, 42.5, 0] });
  g.add(sph(0.5, 8, 6), '#ff3b3b', { pos: [0, 55.2, 0] });
  return { solid: s.build(), glow: g.build() };
}

// Terminal building, unit length along x, facing +z: body, roof, dark glass band and a lit band (solid + glow).
export function terminal(L = 60) {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(box(L, 7, 14), '#e9e5dc', { pos: [0, 3.5, 0] });
  s.add(box(L + 2, 0.8, 16), '#5b6470', { pos: [0, 7.4, 0] });
  s.add(box(L - 2, 2.8, 0.3), '#2b4a66', { pos: [0, 4.6, 7.1] });
  s.add(box(L - 1, 0.6, 0.6), '#c9ced6', { pos: [0, 1.2, 7.1] });
  g.add(box(L - 4, 0.9, 0.2), '#ffd08a', { pos: [0, 2.6, 7.16] });
  return { solid: s.build(), glow: g.build() };
}

// Small airliner, nose at +z, parked on its wheels: fuselage, wings, tail, two engines.
export function airplane() {
  const b = new GeoBuilder(), white = '#f2f5f8';
  b.add(cyl(0.9, 1.5, 22, 12), white, { pos: [0, 3.2, 0], rot: [PI / 2, 0, 0] });
  b.add(box(26, 0.35, 4.6), '#e4e9ef', { pos: [0, 2.4, 1.2] });
  b.add(box(8.5, 0.28, 2.6), '#e4e9ef', { pos: [0, 3.6, -10] });
  b.add(box(0.3, 4.2, 3.2), '#2a58a8', { pos: [0, 5.6, -10.6] });
  for (const x of [-6.5, 6.5]) b.add(cyl(0.9, 0.9, 3.6, 10), '#c9d0d8', { pos: [x, 1.6, 3.2], rot: [PI / 2, 0, 0] });
  b.add(box(0.4, 0.5, 0.2), '#c62828', { pos: [0, 4.4, 10.6] });
  return b.build();
}

// Fuel tank: cylinder with a flattened dome.
export function fuelTank() {
  const b = new GeoBuilder();
  b.add(cyl(4, 4, 8, 16), '#d9dee6', { pos: [0, 5, 0] });
  b.add(sph(4, 16, 8), '#d9dee6', { pos: [0, 9, 0], scale: [1, 0.45, 1] });
  for (const a of [0, 2.1, 4.2]) b.add(box(0.5, 4.2, 0.5), '#5b6470', { pos: [Math.cos(a) * 3.6, 2.1, Math.sin(a) * 3.6] });
  return b.build();
}

// Wind turbine, nacelle and hub facing +z, three blades: a static silhouette.
export function turbine() {
  const b = new GeoBuilder(), w = '#f0f2f5';
  b.add(cyl(0.7, 1.4, 34, 10), w, { pos: [0, 17, 0] });
  b.add(box(2.6, 2.4, 6), w, { pos: [0, 34.5, 1.2] });
  b.add(sph(0.7, 8, 6), w, { pos: [0, 34.5, 4.6] });
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * PI) / 3 + 0.3;
    b.add(box(0.7, 16, 0.25), '#e8ecf0', { pos: [0, 34.5, 4.6].map((v, j) => (j === 0 ? Math.cos(a) * 8 : j === 1 ? v + Math.sin(a) * 8 : v)), rot: [0, 0, a - PI / 2] });
  }
  return b.build();
}

// Runway edge light: a small emissive cube (used with instance colours).
export function runwayLight() { return box(0.55, 0.55, 0.55).translate(0, 0.3, 0); }

// Scatter rock: detail-1 icosahedron (80 faces) with radial jitter and strata colour. About a quarter of props.js rock().
export function rockLo(seed = 0, c0 = '#8a8a92', c1 = '#c4c4cc', stretch = 1) {
  const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const p = g.attributes.position, n = p.count, colArr = new Float32Array(n * 3);
  const a = new THREE.Color(c0), b = new THREE.Color(c1), t = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.8 + 0.35 * noise2(x * 1.6 + seed * 3.7, z * 1.6 + y * 1.6 + seed);
    p.setXYZ(i, x * k, y * k * 0.75 * stretch, z * k);
    t.copy(a).lerp(b, Math.min(1, Math.max(0, y * 0.6 + 0.5)));
    colArr[i * 3] = t.r; colArr[i * 3 + 1] = t.g; colArr[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  g.computeVertexNormals();
  return g;
}

// ================================================================ COMBAT ARENAS
// Cover factories. Each one matches its collision footprint from tracks.js: circles are centred on the origin with
// radius r, and boxes are built along local x (across the lane, w) and local z (along it, d), so placing them with
// ry = heading lines up exactly. Multi-part cover returns { solid, glow }; glow uses the shared emissive material.
const stone = (base, lo, s = 0.4) => (x, y, z) => lerpColor(base, lo, 0.2 + 0.6 * noise2(x * s + y * 0.3, z * s));

// Colosseum: ruined drum pillar, footprint radius 3.2.
export function ruinPillar(seed = 1) {
  const b = new GeoBuilder(), st = stone('#dccbaa', '#a08c6a', 0.5);
  b.add(cyl(3.2, 3.2, 0.8, 16), '#b9a888', { pos: [0, 0.4, 0] });
  b.add(cyl(2.7, 2.85, 6.6, 16), st, { pos: [0, 4.1, 0] });
  for (let k = 0; k < 3; k++) b.add(cyl(2.92, 2.92, 0.3, 16), '#9c8a6c', { pos: [0, 2.2 + k * 2.1, 0] });
  b.add(cyl(2.65, 2.5, 1.5, 16), '#e4d4b2', { pos: [0, 8.0, 0] });
  b.add(box(3.2, 1.0, 2.4), '#c6b28e', { pos: [0.3, 8.9, 0], rot: [0, 0.4, 0.08] });
  return b.build();
}

// Colosseum: broken wall, footprint 3 x 12 (blocks along z), two courses, 2.6 m high.
export function rubbleWall(seed = 1) {
  const b = new GeoBuilder(), st = stone('#cdb48c', '#8e7858', 0.6);
  for (const z of [-4.5, -1.5, 1.5, 4.5]) b.add(box(2.9, 1.3, 2.9), st, { pos: [0, 0.65, z], rot: [0, (noise2(z + seed, 1) - 0.5) * 0.12, 0] });
  for (const z of [-3, 0, 3]) b.add(box(2.7, 1.3, 2.8), st, { pos: [0.1, 1.95, z], rot: [0, (noise2(z, seed) - 0.5) * 0.2, 0] });
  return b.build();
}

// Colosseum: the broken-pillar-and-plinth monument in the middle of the pit (visual only).
export function plinthObelisk() {
  const b = new GeoBuilder(), st = stone('#e2d2b0', '#b2a082', 0.3);
  b.add(box(12, 1.2, 12), st, { pos: [0, 0.6, 0] });
  b.add(box(9, 1.2, 9), st, { pos: [0, 1.8, 0] });
  b.add(box(6.5, 1.2, 6.5), st, { pos: [0, 3.0, 0] });
  b.add(cyl(1.9, 2.2, 12, 4).rotateY(PI / 4), '#d8c7a4', { pos: [0, 9.6, 0] });
  b.add(cyl(0.2, 1.1, 2.2, 4).rotateY(PI / 4), '#f0e2c0', { pos: [0, 16.8, 0] });
  return b.build();
}

// Colonnade column for the stands (14 m, unit footprint).
export function colonnadeColumn() {
  const b = new GeoBuilder();
  b.add(box(2.4, 0.8, 2.4), '#e9dcc2', { pos: [0, 0.4, 0] });
  b.add(cyl(0.95, 1.05, 12.2, 14), '#ddd0b6', { pos: [0, 7.1, 0] });
  b.add(cyl(1.25, 1.0, 0.8, 14), '#efe4cf', { pos: [0, 13.5, 0] });
  b.add(box(2.6, 0.6, 2.6), '#efe4cf', { pos: [0, 14.2, 0] });
  return b.build();
}

// Junkyard: crushed car stack, footprint 4.4 x 2.2, top 2.6. Colour from the seed.
export function crushedCar(seed = 1) {
  const b = new GeoBuilder(), pal = ['#7a4a34', '#4d5560', '#8a3b2a', '#5c6b58', '#7d7a4e', '#2f3b52'], paint = pal[seed % pal.length];
  const rust = (x, y, z) => lerpColor(paint, '#3b2a22', 0.25 + 0.5 * noise2(x * 0.9 + seed, z * 0.9 + y));
  b.add(box(4.4, 1.2, 2.2), rust, { pos: [0, 0.6, 0] });
  b.add(box(4.2, 1.2, 2.1), rust, { pos: [0.05, 1.8, 0] });
  b.add(box(2.9, 0.2, 1.8), '#1d2026', { pos: [-0.2, 2.5, 0] });
  return b.build();
}

// Junkyard: tyre pile, radius 1.6, about 3.2 m high.
export function tyrePile() {
  const b = new GeoBuilder();
  for (let k = 0; k < 5; k++) b.add(new THREE.TorusGeometry(1.05, 0.5, 8, 16).rotateX(PI / 2), k % 2 ? '#1c1c1f' : '#2c2c31', { pos: [0, 0.5 + k * 0.6, 0] });
  return b.build();
}

// Junkyard: yellow gantry crane for the crusher yard (visual, outside the play band). Beacon is the glow part.
export function craneTower() {
  const s = new GeoBuilder(), g = new GeoBuilder(), Y = '#e0a824', Yd = '#c99420';
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) s.add(box(0.5, 40, 0.5), Y, { pos: [x, 20, z] });
  for (let y = 4; y < 40; y += 6) {
    s.add(box(3.6, 0.35, 0.35), Yd, { pos: [0, y, -1.6] }); s.add(box(3.6, 0.35, 0.35), Yd, { pos: [0, y, 1.6] });
    s.add(box(0.35, 0.35, 3.6), Yd, { pos: [-1.6, y, 0] }); s.add(box(0.35, 0.35, 3.6), Yd, { pos: [1.6, y, 0] });
  }
  s.add(box(1.1, 1.1, 40), Y, { pos: [0, 40.5, 16] });
  s.add(box(2.4, 1.8, 6), '#3a3f4c', { pos: [0, 40.5, -4] });
  s.add(box(2.2, 2.2, 2.6), '#ffd060', { pos: [1.6, 38.6, -2] });
  s.add(cyl(0.06, 0.06, 18, 4), '#2a2a2a', { pos: [0, 31, 32] });
  g.add(sph(0.45, 8, 6), '#ff3a2a', { pos: [0, 42.4, 0] });
  g.add(box(1.4, 0.3, 0.3), '#ffe39a', { pos: [0, 40.5, 33.5] });
  return { solid: s.build(), glow: g.build() };
}

// Junkyard / reactor: cooling tower shell (hyperboloid), about 52 m high.
export function coolingTower() {
  const pts = []; for (let k = 0; k <= 16; k++) { const y = (k / 16) * 52; pts.push(new THREE.Vector2(12 + 0.012 * (y - 26) ** 2, y)); }
  const b = new GeoBuilder();
  b.add(new THREE.LatheGeometry(pts, 24), (x, y) => lerpColor('#8b9199', '#c7ccd2', clamp01((y) / 52)), {});
  return b.build();
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Reactor: coolant tank, footprint radius 4.2, top 6.
export function coolantTank() {
  const b = new GeoBuilder();
  b.add(cyl(4.1, 4.1, 5.1, 20), '#8a939e', { pos: [0, 2.55, 0] });
  b.add(sph(4.15, 20, 8), '#7e8793', { pos: [0, 5.1, 0], scale: [1, 0.22, 1] });
  for (const y of [1.2, 4.0]) b.add(new THREE.TorusGeometry(4.12, 0.12, 6, 20).rotateX(PI / 2), '#e0a020', { pos: [0, y, 0] });
  return b.build();
}

// Reactor: control console, footprint 4.2 x 1.8, top 2.4. The screen is the glow part.
export function consoleUnit() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(box(4.2, 2.0, 1.8), '#3c434d', { pos: [0, 1.0, 0] });
  s.add(box(3.8, 0.5, 0.9), '#1d2026', { pos: [0, 2.05, 0.3], rot: [-0.35, 0, 0] });
  g.add(box(3.4, 0.14, 0.5), '#66ffd0', { pos: [0, 2.2, 0.3], rot: [-0.35, 0, 0] });
  return { solid: s.build(), glow: g.build() };
}

// Orbital: docking pylon, radius 3.0, top 7. Glow is the ring light at the top.
export function dockPylon() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(cyl(2.9, 2.9, 6.4, 18), '#cfd8e6', { pos: [0, 3.2, 0] });
  s.add(cyl(3.0, 3.0, 0.5, 18), '#4a5568', { pos: [0, 0.25, 0] });
  s.add(cyl(2.5, 2.5, 0.3, 18), '#8fa0b8', { pos: [0, 6.5, 0] });
  g.add(new THREE.TorusGeometry(2.95, 0.12, 6, 20).rotateX(PI / 2), '#5fd8ff', { pos: [0, 6.75, 0] });
  return { solid: s.build(), glow: g.build() };
}

// Orbital: cargo crate, footprint 5.8 x 2.8, top 3.6.
export function shuttleCrate() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(box(5.8, 3.4, 2.8), '#e8edf5', { pos: [0, 1.7, 0] });
  for (const z of [-1.0, 1.0]) s.add(box(5.9, 0.22, 0.2), '#7a8aa3', { pos: [0, 3.5, z] });
  s.add(box(0.3, 3.4, 2.9), '#7a8aa3', { pos: [-2.6, 1.7, 0] });
  s.add(box(0.3, 3.4, 2.9), '#7a8aa3', { pos: [2.6, 1.7, 0] });
  g.add(box(4.6, 0.12, 0.12), '#5fd8ff', { pos: [0, 2.2, 1.42] });
  return { solid: s.build(), glow: g.build() };
}

// Frozen Lake: ice crystal pillar, footprint radius 3.4, top 10. Core is the glow part.
export function iceCrystal(seed = 1) {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(new THREE.CylinderGeometry(1.1, 3.4, 10, 7).translate(0, 5, 0), (x, y) => lerpColor('#9fdcf4', '#eafaff', y / 10 + 0.1 * noise2(x, y)), {});
  for (let k = 0; k < 3; k++) {
    const a = seed + k * 2.1;
    s.add(new THREE.ConeGeometry(0.7, 3.2, 5), '#c9f0ff', { pos: [Math.cos(a) * 1.9, 1.6, Math.sin(a) * 1.9], rot: [0.12 * Math.sin(a), 0, 0.12 * Math.cos(a)] });
  }
  g.add(new THREE.CylinderGeometry(0.35, 0.35, 9, 6).translate(0, 4.6, 0), '#7fe9ff', {});
  return { solid: s.build(), glow: g.build() };
}

// Frozen Lake: low ice boulder, radius 4.5, top 3.2.
export function iceBoulder(seed = 1) {
  const g = new THREE.IcosahedronGeometry(4.5, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.92 + 0.08 * noise2(x * 0.5 + seed, z * 0.5 + y * 0.5); p.setXYZ(i, x * k, y * k * 0.72, z * k); }
  g.computeVertexNormals();
  const b = new GeoBuilder();
  b.add(g, (x, y, z) => lerpColor('#c8ecfa', '#ffffff', 0.5 + 0.5 * noise2(x * 0.3 + seed, z * 0.3)), {});
  return b.build();
}

// Pirate Cove: stacked crate, footprint 3.4 x 3.4, top 2.6.
export function cargoCrate(seed = 1) {
  const b = new GeoBuilder();
  b.add(box(3.4, 2.4, 3.4), (x, y, z) => lerpColor('#9a6a3a', '#6e4a28', 0.3 + 0.5 * noise2(x + seed, z + y)), { pos: [0, 1.2, 0] });
  for (const y of [0.6, 1.8]) b.add(box(3.5, 0.14, 3.5), '#3a2818', { pos: [0, y, 0] });
  b.add(box(0.12, 2.5, 3.5), '#4a3220', { pos: [-1.7, 1.25, 0] });
  return b.build();
}

// Pirate Cove: powder barrel, radius 1.2, top 1.8.
export function powderBarrel() {
  const b = new GeoBuilder();
  b.add(cyl(1.1, 1.1, 1.6, 14), '#8a5a30', { pos: [0, 0.8, 0] });
  for (const y of [0.3, 1.3]) b.add(new THREE.TorusGeometry(1.12, 0.07, 5, 14).rotateX(PI / 2), '#3a2a1c', { pos: [0, y, 0] });
  b.add(cyl(0.8, 0.8, 0.12, 12), '#d8c8a0', { pos: [0, 1.66, 0] });
  return b.build();
}

// Foundry (retrofit): steel column, radius 1.8, top 14.
export function steelColumn() {
  const b = new GeoBuilder();
  b.add(cyl(1.8, 1.8, 0.6, 12), '#4a5160', { pos: [0, 0.3, 0] });
  b.add(cyl(1.4, 1.55, 13.2, 12), (x, y) => lerpColor('#5d6676', '#9aa3b2', y / 14), { pos: [0, 7.2, 0] });
  b.add(cyl(1.8, 1.8, 0.5, 12), '#4a5160', { pos: [0, 13.8, 0] });
  return b.build();
}

// Foundry (retrofit): molten ladle, radius 2.8, top 2.2. Metal surface is the glow part.
export function ladle() {
  const s = new GeoBuilder(), g = new GeoBuilder();
  s.add(cyl(2.6, 2.2, 1.9, 16), '#3a3f4a', { pos: [0, 0.95, 0] });
  s.add(new THREE.TorusGeometry(2.7, 0.14, 6, 16).rotateX(PI / 2), '#8a8f9a', { pos: [0, 1.95, 0] });
  g.add(cyl(2.35, 2.35, 0.08, 16), '#ff8a2a', { pos: [0, 1.9, 0] });
  return { solid: s.build(), glow: g.build() };
}

// Set dressing (no collision): a planet for the orbital window, vertex-lit from its own noise.
export function planetBall() {
  const b = new GeoBuilder();
  b.add(new THREE.SphereGeometry(1000, 56, 40), (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1, nx = x / l, ny = y / l, nz = z / l, n = 0.5 * noise2(nx * 3 + 4, nz * 3) + 0.5 * noise2(ny * 6, nx * 6 + nz);
    return lerpColor(n > 0.55 ? '#d8e8f0' : '#2c6aa8', n > 0.45 ? '#3aa08a' : '#0c2a54', 0.4 + 0.6 * n);
  }, {});
  return b.build();
}

// Pirate Cove: a wrecked galleon on the beach (visual). Sails are two-sided planes.
export function galleonWreck() {
  const b = new GeoBuilder();
  b.add(box(9, 5, 26), '#5a3a22', { pos: [0, 2.2, 0], rot: [0.05, 0.1, -0.12] });
  b.add(box(9.4, 1.2, 26.4), '#3a2414', { pos: [0, 0.4, 0], rot: [0.05, 0.1, -0.12] });
  b.add(cyl(0.3, 0.35, 15, 6), '#4a3020', { pos: [0, 8.8, -2], rot: [0.1, 0, 0.12] });
  for (const [y, w] of [[13, 7], [9, 8.5]]) {
    b.add(new THREE.PlaneGeometry(w, 4.2), '#e8dcc0', { pos: [0, y, -2.4], rot: [0, 0, 0.1] });
    b.add(new THREE.PlaneGeometry(w, 4.2).rotateY(PI), '#e8dcc0', { pos: [0, y, -2.4], rot: [0, 0, 0.1] });
  }
  return b.build();
}
