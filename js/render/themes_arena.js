// Environments for the three new maps. Each entry has the same shape as THEMES in themes.js
// (light, terrain, road, shoulder, wall, water, weather, scenery(ctx)); themes.js merges them in.
//   crater  : Crater Arena. Bowl of desert floor, central butte with a ruined tower, rim of mesas. Sunset.
//   foundry : Neon Foundry. Indoor steel mill at night: hall shell, gantry girders, furnaces, catwalks, light cones.
//   skyport : Skyport Circuit. Cliffside airfield: runway, hangars, control tower, parked airliners, sea.
import { THREE, canvasTex, fbm, noise2, mat4, glowTex, lerpColor, GeoBuilder } from './gfx.js';
import * as P from './props.js';
import * as A from './props_arena.js';
import { clamp, smoothstep, lerp } from '../core/util.js';

const PI = Math.PI;
// Clear of the racing surface and its walls by `clear` metres. (freeAt(ctx, ) caps distTo at min+2, so it is useless for wide walls.)
const freeAt = (ctx, x, z, clear) => ctx.track.distTo(x, z, ctx.corr + clear + 2) >= ctx.corr + clear;
const col = (h) => new THREE.Color(h);
const M = (x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => mat4([x, y, z], [rx, ry, rz], typeof s === 'number' ? [s, s, s] : s);
function noiseColor(out, a, b, n) { return out.copy(col(a)).lerp(col(b), clamp(n, 0, 1)); }

let _mats = null;
function mats() {
  if (_mats) return _mats;
  _mats = {
    vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    vcFlat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }),
  };
  return _mats;
}

function glowPts(ctx, positions, { color = '#ffe9b0', size = 9, opacity = 0.9 } = {}) {
  if (!positions.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
  const m = new THREE.PointsMaterial({ map: glowTex(color, 64), size, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity, fog: false });
  const p = new THREE.Points(g, m); p.frustumCulled = false; ctx.group.add(p); return p;
}

// Distant silhouette ring (same construction as themes.js).
function horizonRing(ctx, { color = '#7c8fb4', top = '#aab8d6', h0 = 40, h1 = 150, seed = 3, radius = 1150 } = {}) {
  const segs = 180, g = new THREE.CylinderGeometry(radius, radius, 1, segs, 1, true);
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  const base = col(color), tp = col(top), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), up = p.getY(i) > 0;
    const a = Math.atan2(z, x);
    const hgt = h0 + (fbm(a * 3 + seed, 0.5, 4) * 0.7 + fbm(a * 11 + seed, 3.3, 3) * 0.3) * (h1 - h0);
    p.setY(i, up ? hgt : -80);
    t.copy(up ? tp : base);
    c[i * 3] = t.r; c[i * 3 + 1] = t.g; c[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.BackSide, depthWrite: false }));
  const b = ctx.bounds;
  m.position.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
  m.renderOrder = -5; m.frustumCulled = false;
  ctx.group.add(m);
}

// +1 when the inner side of the loop is to the right of the heading, -1 when it is to the left.
const innerSide = (track, i) => (track.X[i] * track.RX[i] + track.Z[i] * track.RZ[i] < 0 ? 1 : -1);

// Samples the centre line every stepM metres at lateral offset lane(i). Each sample: x, z, h (heading), y (ground), r (random).
function ringAt(ctx, stepM, lane) {
  const { track } = ctx, out = [], every = Math.max(1, Math.round(stepM / track.step));
  for (let i = 0; i < track.N; i += every) {
    const p = track.pointAt(i, lane(i));
    out.push({ x: p.x, z: p.z, h: p.h, i, y: ctx.heightAt(p.x, p.z), r: ctx.rnd() });
  }
  return out;
}

// Random points in an annulus around the origin (arena centre), kept off the racing surface and its walls.
function polar(ctx, n, rMin, rMax, { clear = 6, tries = 30, minY = -1e9, maxY = 1e9 } = {}) {
  const out = [];
  for (let k = 0; k < n * tries && out.length < n; k++) {
    const a = ctx.rnd() * PI * 2, r = Math.sqrt(lerp(rMin * rMin, rMax * rMax, ctx.rnd()));
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!freeAt(ctx, x, z, clear)) continue;
    const y = ctx.heightAt(x, z); if (y < minY || y > maxY) continue;
    out.push({ x, y, z, r: ctx.rnd(), a });
  }
  return out;
}

// Skyport island: an ellipse centred at (0, 290), symmetric in x so the mirrored (~m) layout stays on land.
const ISL = { cx: 0, cz: 290, rx: 480, rz: 520 };
const inland = (x, z) => (1 - Math.hypot((x - ISL.cx) / ISL.rx, (z - ISL.cz) / ISL.rz)) * ISL.rx; // approx metres from the cliff edge
function landPts(ctx, n, qMin, qMax, { minY = 0.4, tries = 30 } = {}) {
  const out = [];
  for (let k = 0; k < n * tries && out.length < n; k++) {
    const a = ctx.rnd() * PI * 2, q = Math.sqrt(lerp(qMin * qMin, qMax * qMax, ctx.rnd()));
    const x = ISL.cx + Math.cos(a) * ISL.rx * q, z = ISL.cz + Math.sin(a) * ISL.rz * q;
    if (!freeAt(ctx, x, z, 6)) continue;
    const y = ctx.heightAt(x, z); if (y < minY) continue;
    out.push({ x, y, z, r: ctx.rnd(), a });
  }
  return out;
}

function corrTex(rx, ry, base) {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(0.5, 'rgba(255,255,255,0.13)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
      c.fillStyle = g; c.fillRect(x, 0, 16, h);
    }
    for (let k = 0; k < 46; k++) { c.fillStyle = `rgba(120,62,24,${0.04 + Math.random() * 0.08})`; c.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 30, 4 + Math.random() * 20); }
  }, { repeat: [rx, ry] });
}

// ================================================================ CRATER ARENA
const crater = {
  light: { sun: '#ffb070', sunInt: 3.1, sunDir: [0.85, 0.2, 0.42], hemiSky: '#8f86c0', hemiGround: '#8a5040', hemiInt: 1.0, fog: '#d69068', fogNear: 220, fogFar: 1150, exposure: 1.05 },
  terrain: {
    ramp: 120,
    // bowl: floor rises gently to the central butte, then the outer rim climbs to a crater wall
    height: (x, z) => {
      const rr = Math.hypot(x, z);
      return 9 * smoothstep(120, 40, rr) + 44 * smoothstep(300, 470, rr) + (fbm(x / 110, z / 110, 3) - 0.5) * 7;
    },
    color: (c, y, d, x, z) => {
      const rr = Math.hypot(x, z);
      const ring = Math.abs(Math.sin(rr * 0.07 + fbm(x / 60, z / 60, 3) * 6));
      noiseColor(c, '#b8764e', '#dca06a', ring * 0.5 + fbm(x / 35, z / 35, 3) * 0.6);
      if (rr > 300) c.lerp(col('#7a4a36'), clamp((rr - 300) / 120, 0, 0.7));
    },
    rough: 1,
  },
  road: { base: '#6e5241', line: '#f3dcb0', rough: 0.92, env: 0.3 },
  shoulder: (c, i, o) => { noiseColor(c, '#a5785a', '#caa07a', noise2(i * 0.3, Math.abs(o) * 0.3)); },
  wall: {
    rough: 0.95, jitter: 0.6, flat: true,
    profile: [[0, 0], [-0.4, 1.2], [0.1, 2.4], [1.1, 3.1], [2.4, 2.7], [3.1, 0]],
    color: (s, j, y) => lerpColor('#8f5a3e', '#d59a6a', clamp(y / 3.1 + noise2(s * 0.08, j) * 0.4 - 0.2, 0, 1)),
  },
  water: null, weather: null,
  scenery(ctx) {
    const m = mats(), { track } = ctx, rnd = ctx.rnd, W = track.W, gap = track.wallGap;
    horizonRing(ctx, { color: '#b06a4c', top: '#e4a27a', h0: 50, h1: 160, seed: 21 });

    // central butte and the ruined tower on top: the landmark
    const by = ctx.heightAt(0, 0);
    ctx.inst(P.mesa(4, 46, 30, ['#a4532f', '#c4703f', '#d78a4c', '#9a4a2b', '#c06a3a', '#e0a062']), m.vcFlat, [M(0, by - 1.5, 0, 0.4)], { cast: true });
    ctx.inst(A.ruinTower(2), m.vc, [M(-3, by + 28.5, 0, 0.6)], { cast: true });

    // rubble around the butte, inside the bowl
    const rub = polar(ctx, 40, 56, 98, { clear: 5 });
    [0, 1, 2].forEach((k) => ctx.inst(A.rockLo(k * 5 + 1, '#8e5a3e', '#c98a5c', 1), m.vcFlat,
      rub.filter((_, i) => i % 3 === k).map((p) => M(p.x, p.y - 0.8, p.z, p.r * 6, 1.4 + p.r * 2.2)), { cast: false }));

    // cover beside the walls (visual only: it sits off the racing surface)
    const inner = (off) => (i) => innerSide(track, i) * (W[i] / 2 + gap + off);
    const outer = (off) => (i) => -innerSide(track, i) * (W[i] / 2 + gap + off);
    const bars = ringAt(ctx, 16, inner(2.4)).filter((p) => p.r < 0.7);
    ctx.inst(A.barrier(), m.vc, bars.map((p) => M(p.x, p.y + 0.02, p.z, p.h - PI / 2)), { cast: false });
    const wrecks = [...ringAt(ctx, 75, inner(7)).filter((p) => p.r < 0.6), ...ringAt(ctx, 60, outer(8)).filter((p) => p.r < 0.6)];
    [1, 2, 3, 4].forEach((k) => ctx.inst(A.wreck(k), m.vc, wrecks.filter((_, i) => i % 4 === k - 1).map((p) => M(p.x, p.y + 0.01, p.z, p.r * 6)), { cast: false }));
    const drums = ringAt(ctx, 9, outer(4.2)).filter((p) => p.r < 0.5);
    const drumCols = ['#e0592a', '#2d6fb8', '#c8c8c0', '#7d8a4a', '#2a2a2a'];
    ctx.inst(A.drum(), m.vc, drums.map((p) => M(p.x, p.y, p.z, p.r * 9)), { colors: drums.map((p) => col(drumCols[Math.floor(p.r * 14) % 5])) });
    ctx.inst(P.tireStack(), m.vc, ringAt(ctx, 110, outer(6)).filter((p) => p.r < 0.5).map((p) => M(p.x, p.y, p.z, p.h)), { cast: false });
    const junk = ringAt(ctx, 90, outer(14)).filter((p) => p.r > 0.5 && p.r < 0.8);
    ctx.inst(A.junk(3), m.vc, junk.map((p) => M(p.x, p.y, p.z, p.r * 6)), { cast: false });

    // crater rim: mesas, rock fields, an arch and desert scrub
    const mes = polar(ctx, 16, 330, 480, { clear: 16 });
    [0, 1, 2].forEach((k) => ctx.inst(P.mesa(k * 2 + 7, 24 + k * 8, 34 + k * 12), m.vcFlat,
      mes.filter((_, i) => i % 3 === k).map((p) => M(p.x, p.y - 8, p.z, p.r * 6, 0.9 + p.r * 0.5)), { cast: true }));
    const rocks = polar(ctx, 70, 300, 490, { clear: 7 });
    [0, 1, 2].forEach((k) => ctx.inst(A.rockLo(k * 9 + 2, '#9a6244', '#d8a070', 1.2), m.vcFlat,
      rocks.filter((_, i) => i % 3 === k).map((p) => M(p.x, p.y - 0.5, p.z, p.r * 6, 2.4 + p.r * 5)), { cast: false }));
    const arches = polar(ctx, 2, 340, 420, { clear: 20 });
    ctx.inst(P.rockArch(), m.vcFlat, arches.map((p) => M(p.x, p.y - 1, p.z, p.r * 6, 1.1)), { cast: true });
    ctx.inst(P.cactus(0), m.vc, polar(ctx, 40, 300, 470, { clear: 8 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.6)), { cast: false });
    ctx.inst(P.cactus(1), m.vc, polar(ctx, 26, 300, 470, { clear: 8 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.5)), { cast: false });
    ctx.inst(P.deadTree(), m.vc, polar(ctx, 22, 60, 470, { clear: 8 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.6)), { cast: false });
    ctx.inst(P.shrub(), m.vc, polar(ctx, 110, 60, 470, { clear: 6 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.8)), { cast: false });

    // dust drifting through the low sun
    const dustN = 180, dpos = new Float32Array(dustN * 3), dbase = new Float32Array(dustN * 3);
    for (let k = 0; k < dustN; k++) {
      const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 300;
      dpos[k * 3] = Math.cos(a) * r; dpos[k * 3 + 1] = 1 + rnd() * 14; dpos[k * 3 + 2] = Math.sin(a) * r;
    }
    dbase.set(dpos);
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dm = new THREE.PointsMaterial({ map: glowTex('#ffd9a0', 32), size: 3.2, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false });
    const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; ctx.group.add(dust);
    ctx.animators.push((dt, t) => {
      const a = dg.attributes.position.array;
      for (let k = 0; k < dustN; k++) a[k * 3 + 1] = 1 + (((dbase[k * 3 + 1] - 1 + t * (0.5 + (k % 7) * 0.1)) % 14) + 14) % 14;
      dg.attributes.position.needsUpdate = true;
    });
  },
};

// ================================================================ NEON FOUNDRY
const FOUNDRY_HALF = { HX: 286, HZ: 352, H: 46 }; // hall half-extents and ceiling height
const foundry = {
  light: { sun: '#c9d2e6', sunInt: 0.5, sunDir: [0.25, 1, 0.2], hemiSky: '#4b505c', hemiGround: '#2a2622', hemiInt: 1.0, fog: '#0c0e14', fogNear: 70, fogFar: 430, exposure: 1.3 },
  terrain: {
    ramp: 40,
    height: () => 0.02,
    color: (c, y, d, x, z) => {
      const n = fbm(x / 25, z / 25, 3);
      if (Math.abs(x) > FOUNDRY_HALF.HX || Math.abs(z) > FOUNDRY_HALF.HZ) { noiseColor(c, '#1d1f25', '#262830', n); return; }
      noiseColor(c, '#4a4d55', '#5e626b', n);
      if (Math.abs(d - 66) < 1.1) c.lerp(col('#e0b020'), 0.85); // painted safety line along the wall
    },
    rough: 0.7,
  },
  road: { base: '#2c2f36', line: '#ffd23f', rough: 0.62, metal: 0.05, env: 0.8 },
  shoulder: (c, i, o) => { noiseColor(c, '#3e424c', '#4d525e', noise2(i * 0.3, Math.abs(o) * 0.5)); },
  wall: {
    rough: 0.65, jitter: 0, stride: 1,
    profile: [[0, 0], [0, 1.2], [0.6, 1.2], [0.6, 0]],
    color: (s, j, y) => { if (y > 1.1) return '#ff9a2e'; return Math.floor(s / 4) % 2 ? '#e8b020' : '#16181e'; },
  },
  water: null, weather: null,
  scenery(ctx) {
    const m = mats(), { track } = ctx, rnd = ctx.rnd, W = track.W, gap = track.wallGap;
    const { HX, HZ, H } = FOUNDRY_HALF;
    const inner = (off) => (i) => innerSide(track, i) * (W[i] / 2 + gap + off);
    const outer = (off) => (i) => -innerSide(track, i) * (W[i] / 2 + gap + off);
    const steelMat = new THREE.MeshStandardMaterial({ color: '#2c3340', roughness: 0.6, metalness: 0.5 });
    const glowCyan = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // ---- hall shell: corrugated walls, a ceiling that is only visible from below
    const wx = new THREE.MeshStandardMaterial({ map: corrTex(48, 4, '#8a909c'), roughness: 0.62, metalness: 0.45 });
    const wz = new THREE.MeshStandardMaterial({ map: corrTex(64, 4, '#8a909c'), roughness: 0.62, metalness: 0.45 });
    const wall = (geo, mat, x, y, z) => { const q = new THREE.Mesh(geo, mat); q.position.set(x, y, z); q.receiveShadow = true; ctx.group.add(q); };
    wall(new THREE.BoxGeometry(2 * HX + 6, H, 3), wx, 0, H / 2, HZ);
    wall(new THREE.BoxGeometry(2 * HX + 6, H, 3), wx, 0, H / 2, -HZ);
    wall(new THREE.BoxGeometry(3, H, 2 * HZ + 6), wz, HX, H / 2, 0);
    wall(new THREE.BoxGeometry(3, H, 2 * HZ + 6), wz, -HX, H / 2, 0);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(2 * HX + 6, 2 * HZ + 6).rotateX(PI / 2), new THREE.MeshStandardMaterial({ color: '#15171d', roughness: 0.95 }));
    ceil.position.y = H; ctx.group.add(ceil);

    // ---- roof steel: beams across and along the hall, cyan light strips under them (one draw each)
    const roofSteel = new GeoBuilder();
    for (const z of [-150, 0, 150]) roofSteel.add(new THREE.BoxGeometry(2 * HX - 4, 1.6, 1.4), '#3d4553', { pos: [0, H - 6, z] });
    for (const x of [-220, -110, 0, 110, 220]) roofSteel.add(new THREE.BoxGeometry(1.4, 1.6, 2 * HZ - 6), '#3d4553', { pos: [x, H - 6, 0] });
    ctx.group.add(new THREE.Mesh(roofSteel.build(), m.vc));
    const strips = new GeoBuilder();
    for (const z of [-150, 0, 150]) strips.add(new THREE.BoxGeometry(2 * HX - 12, 0.14, 0.7), '#7ff5ff', { pos: [0, H - 7, z] });
    for (const x of [-220, -110, 0, 110, 220]) strips.add(new THREE.BoxGeometry(0.7, 0.14, 2 * HZ - 12), '#7ff5ff', { pos: [x, H - 7, 0] });
    ctx.group.add(new THREE.Mesh(strips.build(), m.glow));

    // ---- gantry girders across the bay, with pillars at the walls and crane trolleys
    const gantry = new GeoBuilder();
    for (const z of [-60, 110]) {
      gantry.add(new THREE.BoxGeometry(2 * HX - 14, 2.2, 1.6), '#505b6e', { pos: [0, 30, z] });
      for (const x of [-(HX - 6), HX - 6]) gantry.add(new THREE.BoxGeometry(1.8, 34, 1.8), '#3b4453', { pos: [x, 17, z] });
    }
    ctx.group.add(new THREE.Mesh(gantry.build(), m.vc));
    ctx.inst(A.trolley(), m.vc, [M(-40, 28.2, -60), M(70, 28.2, 110)], { cast: false });
    // hall columns along the walls
    const cols = [];
    for (let x = -HX + 12; x < HX; x += 24) { cols.push(M(x, 0, HZ - 2, 0, [1.1, H / 34, 1.1])); cols.push(M(x, 0, -HZ + 2, 0, [1.1, H / 34, 1.1])); }
    for (let z = -HZ + 24; z < HZ; z += 24) { cols.push(M(HX - 2, 0, z, 0, [1.1, H / 34, 1.1])); cols.push(M(-HX + 2, 0, z, 0, [1.1, H / 34, 1.1])); }
    ctx.inst(A.pillar(), steelMat, cols, { cast: false });

    // ---- high bays and light cones under the roof
    const lamps = [];
    for (const x of [-240, -160, -80, 0, 80, 160, 240]) for (const z of [-300, -200, -100, 0, 100, 200, 300]) lamps.push([x + (rnd() - 0.5) * 16, z + (rnd() - 0.5) * 16]);
    const hb = A.highBay();
    ctx.inst(hb.solid, m.vc, lamps.map(([x, z]) => M(x, H - 2.5, z)), { cast: false });
    ctx.inst(hb.glow, m.glow, lamps.map(([x, z]) => M(x, H - 2.5, z)));
    const coneTex = canvasTex(4, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#3c3c3c'); g.addColorStop(0.55, '#ffffff'); g.addColorStop(1, '#6a6a6a');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, { wrap: false });
    const coneGeo = new THREE.ConeGeometry(10, H - 3, 22, 1, true).translate(0, (H - 3) / 2, 0);
    const coneMat = new THREE.MeshBasicMaterial({ color: '#f2f6ff', transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, fog: false, alphaMap: coneTex });
    ctx.inst(coneGeo, coneMat, lamps.map(([x, z]) => M(x, H - 3, z)));

    // ---- furnaces in the infield, smokestacks in the outer corners
    const furSpots = [[-42, -66], [44, 74], [-30, 118], [36, -122]].filter(([x, z]) => freeAt(ctx, x, z, 6));
    const fs = A.furnace();
    ctx.inst(fs.solid, m.vc, furSpots.map(([x, z]) => M(x, 0, z, 0.5)), { cast: true });
    ctx.inst(fs.glow, m.glow, furSpots.map(([x, z]) => M(x, 0, z, 0.5)));
    const stackSpots = [[-252, -312], [252, 312], [-252, 312], [252, -312]].filter(([x, z]) => freeAt(ctx, x, z, 6));
    const sk = A.smokestack();
    ctx.inst(sk.solid, m.vc, stackSpots.map(([x, z]) => M(x, 0, z)), { cast: true });
    ctx.inst(sk.glow, m.glow, stackSpots.map(([x, z]) => M(x, 0, z)));

    // ---- steam from furnaces and stacks
    const steamSrc = [...furSpots.map(([x, z]) => [x, 16, z]), ...stackSpots.map(([x, z]) => [x, 43, z])];
    const steamN = steamSrc.length * 14, spos = new Float32Array(steamN * 3), sbase = new Float32Array(steamN * 3);
    steamSrc.forEach(([x, y, z], s) => { for (let k = 0; k < 14; k++) { const q = (s * 14 + k) * 3; sbase[q] = x + (rnd() - 0.5) * 3; sbase[q + 1] = y + k * 2.6; sbase[q + 2] = z + (rnd() - 0.5) * 3; } });
    spos.set(sbase);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    const steam = new THREE.Points(sg, new THREE.PointsMaterial({ map: glowTex('#e6ebf3', 64), size: 9, transparent: true, opacity: 0.2, depthWrite: false, sizeAttenuation: true, fog: true }));
    steam.frustumCulled = false; ctx.group.add(steam);
    ctx.animators.push((dt, t) => {
      const a = sg.attributes.position.array;
      for (let q = 0; q < steamN; q++) {
        const ph = ((sbase[q * 3 + 1] - 16) + t * 3.2 + (q % 5)) % 36;
        a[q * 3] = sbase[q * 3] + Math.sin(t * 0.7 + q) * 0.6 + ph * 0.04;
        a[q * 3 + 1] = sbase[q * 3 + 1] - 16 + ph;
        a[q * 3 + 2] = sbase[q * 3 + 2];
      }
      sg.attributes.position.needsUpdate = true;
    });

    // ---- catwalks inside the loop, pipe runs and containers outside it
    const cat = A.catwalk(12);
    ctx.inst(cat, m.vc, ringAt(ctx, 12, inner(9)).map((p) => M(p.x, p.y, p.z, p.h - PI / 2)), { cast: false });
    const pipes = A.pipeRun(12);
    ctx.inst(pipes, m.vc, ringAt(ctx, 12, outer(7)).map((p) => M(p.x, p.y, p.z, p.h - PI / 2)), { cast: false });
    ctx.inst(P.containers(2, 2, 2), m.vc, ringAt(ctx, 45, outer(24)).filter((p) => p.r < 0.7).map((p) => M(p.x, p.y, p.z, p.h)), { cast: false });

    // ---- neon on the wall caps: cyan inside, orange outside
    const strip = new THREE.BoxGeometry(0.25, 0.12, 2.4);
    const cyanS = ringAt(ctx, 4, inner(0.1)), orS = ringAt(ctx, 4, outer(0.1));
    ctx.inst(strip, glowCyan, cyanS.map((p) => M(p.x, p.y + 1.25, p.z, p.h)), { colors: cyanS.map(() => col('#56f0ff')) });
    ctx.inst(strip, glowCyan, orS.map((p) => M(p.x, p.y + 1.25, p.z, p.h)), { colors: orS.map(() => col('#ff8a2a')) });
    glowPts(ctx, lamps.slice(0, 20).map(([x, z]) => [x, H - 8, z]), { color: '#9fd8ff', size: 34, opacity: 0.25 });
  },
};

// ================================================================ SKYPORT CIRCUIT
const skyport = {
  light: { sun: '#ffd49a', sunInt: 2.9, sunDir: [-0.55, 0.35, 0.6], hemiSky: '#9cc8ea', hemiGround: '#8fa9b0', hemiInt: 1.05, fog: '#e8d4b8', fogNear: 260, fogFar: 1500, exposure: 1.0 },
  terrain: {
    ramp: 30,
    height: (x, z) => lerp(-5, 1.4 + 3.2 * fbm(x / 150 + 3, z / 150, 3), smoothstep(6, 26, inland(x, z))),
    color: (c, y, d, x, z) => {
      const m = inland(x, z), n = fbm(x / 30, z / 30, 3);
      if (m < 0) noiseColor(c, '#2e6f9a', '#3b7ea6', n);
      else if (y < 1.6) noiseColor(c, '#d9c596', '#c7b07f', n);
      else noiseColor(c, '#6f8d4c', '#8aa35c', n);
      if (m > 0 && m < 26) c.lerp(col('#9c8a72'), 0.5);
    },
    rough: 1,
  },
  road: { base: '#4b4f57', line: '#ffffff', rough: 0.8, env: 0.5 },
  shoulder: (c, i, o) => { noiseColor(c, '#8d9096', '#a6a9ae', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.8, jitter: 0, stride: 1,
    profile: [[0, 0], [0, 0.9], [0.4, 0.9], [0.4, 0]],
    color: (s, j, y) => { if (y > 0.85) return '#ffffff'; return Math.floor(s / 6) % 2 ? '#d62f2f' : '#f2f2f2'; },
  },
  water: { level: -2.2, color: '#1d6aa0', opacity: 0.92 }, weather: null,
  scenery(ctx) {
    const m = mats(), { track } = ctx, rnd = ctx.rnd;
    horizonRing(ctx, { color: '#7fb6d6', top: '#a8d4e6', h0: 8, h1: 22, seed: 31 });
    const ok = (x, z, c = 12) => freeAt(ctx, x, z, c) && ctx.heightAt(x, z) > 0.8;

    // airfield: hangars, control tower, terminal, parked airliners, fuel tanks
    const hang = [[150, 150, 0], [150, 252, 0], [292, 330, PI / 2]].filter(([x, z]) => ok(x, z, 14));
    ctx.inst(A.hangar(70), m.vc, hang.map(([x, z, ry]) => M(x, ctx.heightAt(x, z), z, ry)), { cast: true });
    const tw = [68, 360];
    if (ok(tw[0], tw[1])) {
      const ct = A.controlTower(), ty = ctx.heightAt(tw[0], tw[1]);
      ctx.inst(ct.solid, m.vc, [M(tw[0], ty, tw[1])], { cast: true });
      ctx.inst(ct.glow, m.glow, [M(tw[0], ty, tw[1])]);
    }
    const term = [[125, -40]].filter(([x, z]) => ok(x, z, 14));
    const tm = A.terminal(60);
    ctx.inst(tm.solid, m.vc, term.map(([x, z]) => M(x, ctx.heightAt(x, z), z)), { cast: true });
    ctx.inst(tm.glow, m.glow, term.map(([x, z]) => M(x, ctx.heightAt(x, z), z)));
    const apron = [[70, 40], [108, 40], [150, 40]].filter(([x, z]) => ok(x, z, 6));
    ctx.inst(A.airplane(), m.vc, apron.map(([x, z], k) => M(x, ctx.heightAt(x, z), z, k % 2 ? 0.05 : -0.05)), { cast: true });
    const fuel = [[248, 14], [262, 30], [248, 46]].filter(([x, z]) => ok(x, z, 10));
    ctx.inst(A.fuelTank(), m.vc, fuel.map(([x, z]) => M(x, ctx.heightAt(x, z), z)), { cast: true });

    // runway edge lights, both sides, every 14 m
    const rl = [];
    for (let z = 0; z <= 540; z += 14) for (const x of [-17, 17]) rl.push({ x, z, c: z > 480 ? '#ffb347' : '#ffffff' });
    ctx.inst(A.runwayLight(), new THREE.MeshBasicMaterial({ color: 0xffffff }), rl.map((p) => M(p.x, 0, p.z)), { colors: rl.map((p) => col(p.c)) });
    glowPts(ctx, rl.filter((_, i) => i % 3 === 0).map((p) => [p.x, 1.2, p.z]), { color: '#ffffff', size: 14, opacity: 0.6 });

    // harbour and cliffs: rock faces at the cliff edge, sea stacks, a lighthouse, ships offshore
    const coast = [];
    for (let k = 0; k < 90; k++) {
      const a = (k / 90) * PI * 2 + rnd() * 0.05, q = 0.955 + rnd() * 0.02;
      coast.push({ x: ISL.cx + Math.cos(a) * ISL.rx * q, z: ISL.cz + Math.sin(a) * ISL.rz * q, r: rnd() });
    }
    [0, 1].forEach((k) => ctx.inst(A.rockLo(7 + k, '#7a6650', '#d9c3a0', 1.6), m.vcFlat,
      coast.filter((_, i) => i % 2 === k).map((p) => M(p.x, -1.5 + p.r, p.z, p.r * 6, 8 + p.r * 6)), { cast: false }));
    const stacks = [];
    for (let k = 0; k < 14; k++) { const a = (k / 14) * PI * 2 + 0.2; stacks.push({ x: ISL.cx + Math.cos(a) * ISL.rx * 1.06, z: ISL.cz + Math.sin(a) * ISL.rz * 1.06, r: rnd() }); }
    ctx.inst(A.rockLo(11, '#6f5f4c', '#b9a58a', 1.3), m.vcFlat, stacks.map((p) => M(p.x, -3.5, p.z, p.r * 6, 5 + p.r * 6)), { cast: false });
    const lh = P.lighthouse(), lhx = -420, lhz = 470;
    ctx.inst(lh.solid, m.vc, [M(lhx, ctx.heightAt(lhx, lhz), lhz, 0, 1.4)], { cast: true });
    ctx.inst(lh.glow, m.glow, [M(lhx, ctx.heightAt(lhx, lhz), lhz, 0, 1.4)]);
    glowPts(ctx, [[lhx, ctx.heightAt(lhx, lhz) + 48, lhz]], { color: '#fff2b0', size: 80, opacity: 0.7 });
    const ships = [[-720, 300, 0.6], [660, 760, -0.8], [-300, -360, 0.2]].map(([x, z, ry]) => ({ x, z, ry }));
    ctx.inst(P.ship(), m.vc, ships.map((s) => M(s.x, -2.2, s.z, s.ry)), { cast: false });

    // wind turbines on the high ground away from the track
    const tur = landPts(ctx, 5, 0.25, 0.6, { minY: 0.8 });
    ctx.inst(A.turbine(), m.vc, tur.map((p) => M(p.x, p.y, p.z, p.r * 6)), { cast: true });

    // scrub and grass on the plateau
    ctx.inst(P.shrub(), m.vc, landPts(ctx, 150, 0.15, 0.9, { minY: 0.8 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.8)), { cast: false });
    ctx.inst(P.fern(), m.vc, landPts(ctx, 90, 0.15, 0.9, { minY: 0.8 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 1 + p.r * 0.8)), { cast: false });
  },
};

// ================================================================ COMBAT ARENAS
// Cover visuals: one instanced group per variant. Each kind lists builders v[]; instance i uses v[i % n].
// A builder returns geometry or { solid, glow }. Box cover is placed with ry = heading, circles get ry from yaw.
function coverProps(ctx, obs, kinds) {
  const m = mats(), groups = new Map();
  obs.forEach((o, i) => {
    const K = kinds[o.kind]; if (!K) return;
    const v = i % K.v.length, key = o.kind + '|' + v;
    if (!groups.has(key)) groups.set(key, { K, v, list: [] });
    groups.get(key).list.push(o);
  });
  for (const { K, v, list } of groups.values()) {
    const g = K.v[v](), yaw = K.yaw || ((o) => (o.type === 'box' ? o.h : 0));
    const mx = list.map((o) => M(o.x, ctx.heightAt(o.x, o.z), o.z, yaw(o)));
    if (g.solid) { ctx.inst(g.solid, m.vc, mx, { cast: true }); ctx.inst(g.glow, m.glow, mx); }
    else ctx.inst(g, m.vc, mx, { cast: true });
  }
}
// Lathe-built stepped stands (double-sided, vertex-coloured by tier).
function latheStands(ctx, R0, dr, dy, tiers, seats) {
  const pts = [new THREE.Vector2(R0, 0)];
  for (let k = 0; k < tiers; k++) { pts.push(new THREE.Vector2(R0 + k * dr, (k + 1) * dy), new THREE.Vector2(R0 + (k + 1) * dr, (k + 1) * dy)); }
  pts.push(new THREE.Vector2(R0 + tiers * dr, 0));
  const b = new GeoBuilder();
  b.add(new THREE.LatheGeometry(pts, 96), (x, y) => {
    const t = Math.min(tiers - 1, Math.floor(y / dy)), frac = (y % dy) / dy;
    return frac < 0.3 ? '#5c5249' : seats[t % seats.length];
  }, { pos: [0, -0.2, 0] });
  const mesh = new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  mesh.receiveShadow = true; ctx.group.add(mesh);
  // crowd: small coloured figures on each tread (one instanced draw)
  const figs = [], cols = [], pal = ['#e8453c', '#f4f1ea', '#2d6fb8', '#f2c94c', '#3aa76d', '#8a3fb0'];
  for (let k = 0; k < tiers; k++) {
    const r = R0 + (k + 0.5) * dr, y = (k + 1) * dy + 0.45;
    for (let a = 0; a < 230; a++) {
      if (ctx.rnd() < 0.7) continue;
      const ang = (a / 230) * PI * 2 + ctx.rnd() * 0.02;
      figs.push(M(Math.cos(ang) * r, y, Math.sin(ang) * r, -ang)); cols.push(col(pal[Math.floor(ctx.rnd() * pal.length)]));
    }
  }
  ctx.inst(new THREE.BoxGeometry(0.7, 0.9, 0.55), new THREE.MeshStandardMaterial({ roughness: 0.85 }), figs, { colors: cols });
}

// ---------------------------------------------------------------- COLOSSEUM
const colosseum = {
  light: { sun: '#ffd49a', sunInt: 2.7, sunDir: [0.5, 0.32, 0.72], hemiSky: '#9fb8e0', hemiGround: '#b08a5a', hemiInt: 1.05, fog: '#e8c59a', fogNear: 240, fogFar: 1300, exposure: 1.05 },
  terrain: {
    ramp: 40,
    height: (x, z) => -0.08 + 0.9 * smoothstep(240, 420, Math.hypot(x, z)) * fbm(x / 90, z / 90, 3),
    color: (c, y, d, x, z) => {
      if (d < 65) noiseColor(c, '#d9b47a', '#e6c891', fbm(x / 22, z / 22, 3));   // sand pit
      else if (Math.hypot(x, z) < 250) noiseColor(c, '#a48a68', '#bca07c', fbm(x / 30, z / 30, 3));   // plaza
      else noiseColor(c, '#8f7b62', '#a6906f', fbm(x / 50, z / 50, 3));
    },
    rough: 0.95,
  },
  road: { base: '#d2a86c', line: '#fff2d6', rough: 0.95, env: 0.2 },
  shoulder: (c, i, o) => { noiseColor(c, '#b8966a', '#cfae80', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.9, jitter: 0, stride: 1,
    profile: [[0, 0], [0, 1.5], [0.9, 1.5], [0.9, 0]],
    color: (s, j, y) => { if (y > 1.45) return '#f1e6cf'; return Math.floor(s / 5) % 2 ? '#b8452a' : '#e9dcc4'; },
  },
  water: null, weather: null,
  scenery(ctx) {
    const m = mats(), rnd = ctx.rnd;
    horizonRing(ctx, { color: '#c28a5a', top: '#f0c08a', h0: 40, h1: 110, seed: 41 });
    latheStands(ctx, 258, 7, 3.6, 6, ['#b5503a', '#3d7fb0', '#d9c7a4', '#b5503a', '#8f5a44', '#e9dcc4']);
    // colonnade on the outside of the stands
    const cols = []; for (let k = 0; k < 48; k++) { const a = (k / 48) * PI * 2, x = Math.cos(a) * 318, z = Math.sin(a) * 318; cols.push(M(x, ctx.heightAt(x, z), z, -a)); }
    ctx.inst(A.colonnadeColumn(), m.vc, cols, { cast: false });
    glowPts(ctx, cols.map((q) => [q.elements[12], 14.6, q.elements[14]]), { color: '#ffb55a', size: 40, opacity: 0.55 });
    // central monument in the pit
    ctx.inst(A.plinthObelisk(), m.vc, [M(0, -0.08, 0)], { cast: true });
    // dust in the low sun
    const dn = 120, dp = new Float32Array(dn * 3);
    for (let k = 0; k < dn; k++) { const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 260; dp[k * 3] = Math.cos(a) * r; dp[k * 3 + 1] = 2 + rnd() * 16; dp[k * 3 + 2] = Math.sin(a) * r; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: glowTex('#ffe0b0', 32), size: 3, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    dust.frustumCulled = false; ctx.group.add(dust);
  },
  obstacles(ctx, obs) {
    coverProps(ctx, obs, {
      pillar: { v: [() => A.ruinPillar(1), () => A.ruinPillar(2)] },
      rubble: { v: [() => A.rubbleWall(1), () => A.rubbleWall(2)] },
    });
  },
};

// ---------------------------------------------------------------- JUNKYARD
const junkyard = {
  light: { sun: '#ffb36a', sunInt: 2.8, sunDir: [-0.7, 0.2, 0.45], hemiSky: '#8a7e78', hemiGround: '#4a3c32', hemiInt: 1.35, fog: '#7a6252', fogNear: 320, fogFar: 1300, exposure: 1.22 },
  terrain: {
    ramp: 40,
    height: (x, z) => -0.08 + smoothstep(270, 360, Math.hypot(x, z)) * (3 + 6 * fbm(x / 70, z / 70, 3)) + 0.5 * fbm(x / 40, z / 40, 2),
    color: (c, y, d, x, z) => {
      if (d < 62) noiseColor(c, '#4a4541', '#5a524a', fbm(x / 20, z / 20, 3));      // asphalt
      else if (Math.hypot(x, z) < 262) noiseColor(c, '#6a5240', '#7d6247', fbm(x / 25, z / 25, 3));   // dirt
      else noiseColor(c, '#5e4a36', '#6f5a42', fbm(x / 45, z / 45, 3));
    },
    rough: 1,
  },
  road: { base: '#3d3a38', line: '#f2c14e', rough: 0.9, env: 0.3 },
  shoulder: (c, i, o) => { noiseColor(c, '#6d5c4a', '#80705a', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.85, jitter: 0.3, stride: 1,
    profile: [[0, 0], [0, 1.4], [0.7, 1.4], [0.7, 0]],
    color: (s, j, y) => { if (y > 1.3) return '#2a2a2e'; return Math.floor(s / 4) % 2 ? '#e6a53a' : '#1d1d20'; },
  },
  water: null, weather: null,
  scenery(ctx) {
    const m = mats(), { track } = ctx, rnd = ctx.rnd, W = track.W, gap = track.wallGap;
    horizonRing(ctx, { color: '#6d5a6a', top: '#c08a6a', h0: 35, h1: 120, seed: 51 });
    const outer = (off) => (i) => -innerSide(track, i) * (W[i] / 2 + gap + off);
    // gantry cranes in the crusher yard (inside the loop, out of play)
    const cr = A.craneTower();
    const cp = [[-62, -96, 0.3], [62, -96, -0.4], [-62, 96, 2.8], [62, 96, 3.4]].map(([x, z, a]) => M(x, ctx.heightAt(x, z), z, a));
    ctx.inst(cr.solid, m.vc, cp, { cast: true }); ctx.inst(cr.glow, m.glow, cp);
    glowPts(ctx, cp.map((q) => [q.elements[12], 42.4, q.elements[14]]), { color: '#ff4a3a', size: 26, opacity: 0.8 });
    // wrecks and tyre piles stacked outside the walls
    const wr = ringAt(ctx, 36, outer(8)).filter((p) => p.r < 0.6);
    [1, 2, 3].forEach((k) => ctx.inst(A.crushedCar(k), m.vc, wr.filter((_, i) => i % 3 === k - 1).map((p) => M(p.x, p.y + 0.01, p.z, p.h)), { cast: false }));
    const ty = ringAt(ctx, 30, outer(4)).filter((p) => p.r < 0.5);
    ctx.inst(A.tyrePile(), m.vc, ty.map((p) => M(p.x, p.y, p.z, p.r * 6)), { cast: false });
    ctx.inst(A.junk(4), m.vc, polar(ctx, 30, 300, 430, { clear: 10 }).map((p) => M(p.x, p.y, p.z, p.r * 6)), { cast: false });
    // sodium lamps along the outside of the walls
    const sl = P.streetlight(), lamps = ringAt(ctx, 60, outer(3));
    ctx.inst(sl.solid, m.vc, lamps.map((p) => M(p.x, p.y, p.z, p.h)), { cast: false });
    ctx.inst(sl.glow, m.glow, lamps.map((p) => M(p.x, p.y, p.z, p.h)));
    // smoke from the crusher
    const sm = []; for (let k = 0; k < 60; k++) sm.push([(rnd() - 0.5) * 120, 10 + rnd() * 50, (rnd() - 0.5) * 120]);
    glowPts(ctx, sm, { color: '#9c8f86', size: 40, opacity: 0.18 });
  },
  obstacles(ctx, obs) {
    coverProps(ctx, obs, {
      car: { v: [() => A.crushedCar(1), () => A.crushedCar(2), () => A.crushedCar(3)] },
      tyres: { v: [() => A.tyrePile()] },
    });
  },
};

// ---------------------------------------------------------------- ORBITAL DOCK
// Station deck (rounded rectangle) with a glass-like window in the middle: the floor drops away to a planet far below.
const orbital = {
  light: { sun: '#fff4e0', sunInt: 2.6, sunDir: [0.8, 0.25, -0.4], hemiSky: '#5a7ab4', hemiGround: '#1a2440', hemiInt: 1.05, fog: '#0c1830', fogNear: 520, fogFar: 1700, exposure: 1.18 },
  terrain: {
    ramp: 40,
    height: () => -240,   // the deck ends in a drop to the planet below; the window and the outside are the same void
    color: (c, y, d, x, z) => {
      if (d < 53) noiseColor(c, '#2c3550', '#343f5e', fbm(x / 14, z / 14, 2));   // deck
      else if (d < 74) noiseColor(c, '#3a4560', '#46506e', fbm(x / 14, z / 14, 2));   // ledge
      else noiseColor(c, '#3d8ee0', '#56c8b0', fbm(x / 60, z / 60, 3));              // planet surface
    },
    rough: 0.5,
  },
  road: { base: '#2a3346', line: '#5fd8ff', rough: 0.5, metal: 0.4, env: 1.0 },
  shoulder: (c, i, o) => { noiseColor(c, '#3a4560', '#46506e', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.45, jitter: 0, stride: 1,
    profile: [[0, 0], [0, 1.2], [0.5, 1.2], [0.5, 0]],
    color: (s, j, y) => { if (y > 1.1) return '#5fd8ff'; return '#e8edf5'; },
  },
  water: null, weather: null,
  scenery(ctx) {
    const m = mats(), rnd = ctx.rnd;
    // planet far below the deck, and solar arrays and antennae hanging in space above it
    const pl = A.planetBall();
    ctx.inst(pl, m.vc, [M(0, -1350, 0)], { cast: false });
    const sa = []; for (let k = 0; k < 14; k++) { const a = rnd() * PI * 2, r = 270 + rnd() * 160; sa.push(M(Math.cos(a) * r, 30 + rnd() * 35, Math.sin(a) * r, -a)); }
    ctx.inst(new THREE.BoxGeometry(42, 0.4, 14), new THREE.MeshStandardMaterial({ color: '#1f3f78', roughness: 0.3, metalness: 0.6, envMapIntensity: 1.5 }), sa, { cast: false });
    ctx.inst(new THREE.BoxGeometry(0.5, 6, 0.5), m.vc, sa.map((q) => M(q.elements[12], q.elements[13] - 3.5, q.elements[14], 0)), { cast: false });
    // rim lights along the deck edge
    const rim = ctx.along(60, { out: 1.2, jitter: 0, sides: [-1, 1] });
    glowPts(ctx, rim.map((p) => [p.x, 0.8, p.z]), { color: '#5fd8ff', size: 16, opacity: 0.8 });
    const ptsFlat = ctx.along(20, { out: -6, jitter: 0, sides: [-1, 1] }).map((p) => [p.x, 0.4, p.z]);
    glowPts(ctx, ptsFlat, { color: '#fff4e0', size: 24, opacity: 0.5 });
  },
  obstacles(ctx, obs) {
    coverProps(ctx, obs, {
      pylon: { v: [() => A.dockPylon()] },
      crate: { v: [() => A.shuttleCrate()] },
    });
  },
};

// ---------------------------------------------------------------- FROZEN LAKE
const frozenlake = {
  light: { sun: '#dce9ff', sunInt: 2.2, sunDir: [-0.5, 0.45, 0.6], hemiSky: '#b8d4f2', hemiGround: '#d8e8f4', hemiInt: 1.3, fog: '#dfeeff', fogNear: 260, fogFar: 1400, exposure: 1.1 },
  terrain: {
    ramp: 40,
    height: (x, z, d) => {
      const r = Math.hypot(x, z);
      const island = 2.6 + 0.9 * fbm(x / 40, z / 40, 3);
      const shore = 0.3 + 2.5 * smoothstep(280, 420, r) * (0.6 + fbm(x / 80, z / 80, 3));
      return r < 92 ? island : lerp(island, shore, smoothstep(92, 120, r));
    },
    color: (c, y, d, x, z) => {
      const r = Math.hypot(x, z);
      if (d < 67) {
        const crack = Math.abs(Math.sin((x + z) * 0.09 + fbm(x / 30, z / 30, 3) * 9));
        noiseColor(c, '#9fd6ee', '#c6ecfa', fbm(x / 16, z / 16, 3));
        if (crack < 0.035) c.lerp(col('#5f9fc4'), 0.7);
      } else if (r < 110) noiseColor(c, '#f0f7ff', '#ffffff', fbm(x / 20, z / 20, 3));   // snow on the island
      else noiseColor(c, '#e4f0fa', '#f6fbff', fbm(x / 45, z / 45, 3));
    },
    rough: 0.9,
  },
  road: { base: '#9fd6ee', line: '#ffffff', rough: 0.15, metal: 0.1, env: 1.2 },
  shoulder: (c, i, o) => { noiseColor(c, '#e4f4fc', '#ffffff', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.3, jitter: 0.2, stride: 1,
    profile: [[0, 0], [0, 1.5], [0.6, 1.5], [0.6, 0]],
    color: (s, j, y) => { if (y > 1.4) return '#ffffff'; return '#bfeaff'; },
  },
  water: null, weather: 'snow',
  scenery(ctx) {
    const m = mats(), { track } = ctx;
    horizonRing(ctx, { color: '#b9d5f2', top: '#f4fbff', h0: 60, h1: 200, seed: 61 });
    ctx.inst(P.pine({ snow: 0.6 }), m.vc, ctx.scatter(90, { min: 60, max: 360, minGap: 24, minY: 1.0 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.8)), { cast: true });
    ctx.inst(P.iceSpire(), m.vc, ctx.scatter(30, { min: 80, max: 380, minGap: 40, minY: 1.0 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.8 + p.r * 1.2)), { cast: false });
    const cab = P.cabin();
    const cabAt = [M(14, ctx.heightAt(14, 0) - 0.2, 0, 0.5)];
    ctx.inst(cab.solid, m.vc, cabAt, { cast: true }); ctx.inst(cab.glow, m.glow, cabAt);
    ctx.inst(P.snowman(), m.vc, [M(-22, ctx.heightAt(-22, 8), 8, 0.4), M(-30, ctx.heightAt(-30, -4), -4, 2.1)], { cast: false });
  },
  obstacles(ctx, obs) {
    coverProps(ctx, obs, {
      icePillar: { v: [() => A.iceCrystal(1), () => A.iceCrystal(2)] },
      boulder: { v: [() => A.iceBoulder(1), () => A.iceBoulder(2)] },
    });
  },
};

// ---------------------------------------------------------------- PIRATE COVE
// Sand spit around a lagoon, with a wrecked galleon and boats. Water is the lagoon and the sea beyond the beach.
const pirate = {
  light: { sun: '#ffd6a0', sunInt: 2.8, sunDir: [0.6, 0.32, 0.55], hemiSky: '#8fc2ea', hemiGround: '#7a9aa0', hemiInt: 1.05, fog: '#e8d6b4', fogNear: 260, fogFar: 1500, exposure: 1.0 },
  terrain: {
    ramp: 40,
    height: (x, z) => {
      const r = Math.hypot(x, z), land = 0.9 + 0.8 * fbm(x / 50, z / 50, 3);
      return lerp(lerp(-4.5, land, smoothstep(120, 150, r)), -4, smoothstep(290, 330, r));
    },
    color: (c, y, d, x, z) => {
      const r = Math.hypot(x, z);
      if (r < 125) noiseColor(c, '#2b6e80', '#3c8090', fbm(x / 20, z / 20, 3));   // lagoon floor
      else if (d < 62) noiseColor(c, '#e4c48e', '#d4b07a', fbm(x / 18, z / 18, 3));   // sand deck
      else if (r < 300) noiseColor(c, '#e0c08a', '#ecd0a0', fbm(x / 40, z / 40, 3));   // beach
      else noiseColor(c, '#2a6a90', '#2f7aa0', fbm(x / 60, z / 60, 3));                // sea
    },
    rough: 0.9,
  },
  road: { base: '#c9ad7c', line: '#fff3d0', rough: 0.85, env: 0.4 },
  shoulder: (c, i, o) => { noiseColor(c, '#d8b884', '#e6c894', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.9, jitter: 0.2, stride: 1,
    profile: [[0, 0], [0, 1.3], [0.5, 1.3], [0.5, 0]],
    color: (s, j, y) => { if (y > 1.2) return '#3a2818'; return Math.floor(s / 5) % 2 ? '#8a6238' : '#6b4a2b'; },
  },
  water: { level: -2.2, color: '#1d7aa8', opacity: 0.9 }, weather: null,
  scenery(ctx) {
    const m = mats(), { track } = ctx;
    horizonRing(ctx, { color: '#78b4d6', top: '#b6d8ea', h0: 10, h1: 30, seed: 71 });
    // boats moored in the lagoon and a wreck on the beach
    ctx.inst(P.sailboat(), m.vc, [M(-40, -2.2, 20, 0.6, 2.2), M(38, -2.2, -30, 2.4, 2.2)], { cast: false });
    ctx.inst(A.galleonWreck(), m.vc, [M(-268, ctx.heightAt(-268, 60), 60, 0.9)], { cast: true });
    ctx.inst(P.palm(0), m.vc, ctx.scatter(60, { min: 20, max: 200, minGap: 14, minY: 0.3 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.9 + p.r * 0.7)), { cast: true });
    ctx.inst(P.tikiHut(), m.vc, ctx.scatter(4, { min: 60, max: 220, minGap: 60, minY: 0.3 }).map((p) => M(p.x, p.y, p.z, p.r * 6)), { cast: true });
    ctx.inst(P.shrub(), m.vc, ctx.scatter(120, { min: 6, max: 200, minY: 0.3 }).map((p) => M(p.x, p.y, p.z, p.r * 6, 0.8 + p.r * 0.8)), { cast: false });
    const lh = P.lighthouse();
    ctx.inst(lh.solid, m.vc, [M(-300, ctx.heightAt(-300, -120), -120, 0, 1.2)], { cast: true });
    ctx.inst(lh.glow, m.glow, [M(-300, ctx.heightAt(-300, -120), -120, 0, 1.2)]);
  },
  obstacles(ctx, obs) {
    coverProps(ctx, obs, {
      crate: { v: [() => A.cargoCrate(1), () => A.cargoCrate(2)] },
      barrel: { v: [() => A.powderBarrel()] },
    });
  },
};

// ---------------------------------------------------------------- REACTOR CORE
// Steel deck around a glowing pit with a reactor core in the middle.
const reactor = {
  light: { sun: '#ff8a4a', sunInt: 1.0, sunDir: [0.2, 1, 0.1], hemiSky: '#5a2a26', hemiGround: '#2a1412', hemiInt: 1.35, fog: '#2a1012', fogNear: 280, fogFar: 950, exposure: 1.3 },
  terrain: {
    ramp: 40,
    height: (x, z) => lerp(-9, 0.02, smoothstep(96, 120, Math.hypot(x, z))),
    color: (c, y, d, x, z) => {
      const r = Math.hypot(x, z);
      if (r < 100) noiseColor(c, '#c8320f', '#ff7a1a', fbm(x / 14, z / 14, 3));   // molten pit
      else if (d < 62) noiseColor(c, '#3a3f48', '#444b55', fbm(x / 20, z / 20, 3));   // deck
      else noiseColor(c, '#55565a', '#666669', fbm(x / 40, z / 40, 3));
    },
    rough: 0.7,
  },
  road: { base: '#2b2e33', line: '#ffb020', rough: 0.55, metal: 0.3, env: 0.8 },
  shoulder: (c, i, o) => { noiseColor(c, '#4a4f58', '#5a606a', noise2(i * 0.3, Math.abs(o) * 0.4)); },
  wall: {
    rough: 0.6, jitter: 0, stride: 1,
    profile: [[0, 0], [0, 1.3], [0.5, 1.3], [0.5, 0]],
    color: (s, j, y) => { if (y > 1.2) return '#ff7a1a'; return Math.floor(s / 6) % 2 ? '#ffc230' : '#1a1c20'; },
  },
  water: null, weather: null,
  scenery(ctx) {
    const m = mats(), { track } = ctx;
    horizonRing(ctx, { color: '#2a1416', top: '#5a2418', h0: 30, h1: 110, seed: 81 });
    // glowing pit: a molten disc plus the reactor core standing in it
    const disc = new THREE.Mesh(new THREE.CircleGeometry(100, 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glowTex('#ff8a2a', 256), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    disc.position.y = -8.6; ctx.group.add(disc);
    ctx.inst(new THREE.CylinderGeometry(9, 9.5, 9, 28).translate(0, -4.5, 0), m.vc, [M(0, 0, 0)], { cast: true });
    const top = new THREE.Mesh(new THREE.CircleGeometry(8.6, 28).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#ffb040', fog: false }));
    top.position.y = 0.1; ctx.group.add(top);
    glowPts(ctx, [[0, 4, 0]], { color: '#ffa040', size: 180, opacity: 0.6 });
    // cooling towers around the outside, pipes along the wall, stacks in the corners
    const ct = [0, 1, 2, 3, 4, 5].map((k) => { const a = (k / 6) * PI * 2 + 0.5, x = Math.cos(a) * 292, z = Math.sin(a) * 292; return M(x, ctx.heightAt(x, z), z); });
    ctx.inst(A.coolingTower(), m.vc, ct, { cast: true });
    glowPts(ctx, ct.map((q) => [q.elements[12], 53, q.elements[14]]), { color: '#ff5030', size: 30, opacity: 0.8 });
    const pipes = A.pipeRun(12);
    const outer = (off) => (i) => -innerSide(track, i) * (track.W[i] / 2 + track.wallGap + off);
    ctx.inst(pipes, m.vc, ringAt(ctx, 12, outer(6)).map((p) => M(p.x, p.y, p.z, p.h - PI / 2)), { cast: false });
    const sk = A.smokestack();
    const sp = [[-250, -250], [250, 250], [-250, 250], [250, -250]].filter(([x, z]) => freeAt(ctx, x, z, 8));
    ctx.inst(sk.solid, m.vc, sp.map(([x, z]) => M(x, ctx.heightAt(x, z), z)), { cast: true });
    ctx.inst(sk.glow, m.glow, sp.map(([x, z]) => M(x, ctx.heightAt(x, z), z)));
    const dr = polar(ctx, 40, 300, 440, { clear: 12 });
    ctx.inst(P.containers(2, 2, 2), m.vc, dr.map((p) => M(p.x, p.y, p.z, p.r * 6)), { cast: false });
    // warning lights around the pit rim
    glowPts(ctx, ringAt(ctx, 40, (i) => innerSide(track, i) * (track.W[i] / 2 + track.wallGap + 1)).map((p) => [p.x, 1.6, p.z]), { color: '#ff3a1a', size: 18, opacity: 0.8 });
  },
  obstacles(ctx, obs) {
    const sol = [() => A.coolantTank()];
    coverProps(ctx, obs, {
      tank: { v: sol },
      console: { v: [() => A.consoleUnit()] },
    });
  },
};

// Cover for the existing arenas (retrofit: same collision data as tracks.js, visuals built to match it).
crater.obstacles = (ctx, obs) => coverProps(ctx, obs, { wreck: { v: [() => A.wreck(1), () => A.wreck(2), () => A.wreck(3)], yaw: (o) => o.h - PI / 2 } });
foundry.obstacles = (ctx, obs) => coverProps(ctx, obs, {
  column: { v: [() => A.steelColumn()] },
  ladle: { v: [() => A.ladle()] },
});

export const ARENA_THEMES = { crater, foundry, skyport, colosseum, junkyard, orbital, frozenlake, pirate, reactor };
