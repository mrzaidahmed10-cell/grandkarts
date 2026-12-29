// Weapon visuals: roof-mounted turrets that follow the aim, bullet/beam tracers, projectile meshes (rockets, plasma,
// grenades, missiles, discs, mines) and the effects around them. Turret models are built lazily per weapon, from primitives.
import * as THREE from 'three';
import { WEAPONS } from '../core/combat.js';

const METAL = new THREE.MeshStandardMaterial({ color: '#2a2e38', metalness: 0.7, roughness: 0.38 });
const DARK = new THREE.MeshStandardMaterial({ color: '#15171d', metalness: 0.5, roughness: 0.55 });
const cyl = (r0, r1, len, seg = 12, mat = METAL) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, seg), mat); m.rotation.x = Math.PI / 2; return m; };   // along +z
const box = (w, h, d, mat = METAL) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
const ring = (r, tube, mat) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 14), mat);          // ring around +z
const ball = (r, mat, seg = 10) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, 7), mat);
const accentMat = (accent) => new THREE.MeshStandardMaterial({ color: accent, metalness: 0.3, roughness: 0.4, emissive: accent, emissiveIntensity: 0.25 });

/** Builds one turret model (barrel along +z, origin on the pedestal). Primitives only, so triangle counts stay small. */
function build(W, accent) {
  const g = new THREE.Group(), A = accentMat(accent), GL = glow(accent);
  const m = { spin: null };
  let mz = 1.5;   // muzzle depth
  switch (W.id) {
    case 'gatling': {      // housing, spinning barrel cluster, ammo drum
      g.add(at(box(0.5, 0.42, 0.9), 0, 0, -0.1));
      const drum = cyl(0.26, 0.26, 0.3, 14, DARK); drum.rotation.set(0, 0, Math.PI / 2); drum.position.set(0.38, -0.08, -0.2); g.add(drum);
      const cl = new THREE.Group(); cl.position.set(0, 0, 0.35);
      for (let b = 0; b < 6; b++) { const a = b / 6 * Math.PI * 2, br = cyl(0.045, 0.045, 1.25, 8); br.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.6); cl.add(br); }
      const r = cyl(0.21, 0.21, 0.08, 14, A); r.position.z = 1.15; cl.add(r); g.add(cl); m.spin = cl;
      mz = 1.85; break;
    }
    case 'shotgun': {      // fat twin barrels + pump
      for (const y of [0.1, -0.1]) { const b = cyl(0.13, 0.15, 1.5, 12); b.position.set(0, y, 0.55); g.add(b); }
      g.add(at(box(0.34, 0.22, 0.55, A), 0, -0.28, 0.5));
      g.add(at(box(0.3, 0.34, 0.7, DARK), 0, -0.02, -0.5));
      mz = 1.4; break;
    }
    case 'sniper': {       // long barrel, scope with glowing lens
      g.add(at(cyl(0.05, 0.065, 2.5, 10), 0, 0, 0.9));
      g.add(at(box(0.18, 0.28, 1.1), 0, -0.04, -0.2));
      g.add(at(box(0.16, 0.3, 0.7, DARK), 0, -0.12, -0.95));
      g.add(at(cyl(0.09, 0.09, 0.6, 12, DARK), 0, 0.2, 0.05));
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), GL); lens.position.set(0, 0.2, 0.36); g.add(lens);
      g.add(at(cyl(0.09, 0.09, 0.18, 10, A), 0, 0, 2.1));
      mz = 2.25; break;
    }
    case 'rpg': {          // wide tube, flared back, loaded warhead
      g.add(at(cyl(0.3, 0.3, 2.3, 16), 0, 0, 0.5));
      const back = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 16, 1, true), METAL); back.rotation.x = -Math.PI / 2; back.position.set(0, 0, -0.85); g.add(back);
      g.add(at(cyl(0.33, 0.33, 0.12, 16, A), 0, 0, 0.9));
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 12), new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.5 })); head.rotation.x = Math.PI / 2; head.position.set(0, 0, 1.9); g.add(head);
      g.add(at(box(0.06, 0.2, 0.06, DARK), 0, 0.36, 0.9));
      mz = 2.0; break;
    }
    case 'burst': {        // carbine with an accent rail and a three-port compensator
      g.add(at(box(0.2, 0.24, 1.0), 0, 0, 0.1));
      g.add(at(box(0.07, 0.04, 0.9, A), 0, 0.15, 0.1));
      g.add(at(box(0.14, 0.36, 0.22, DARK), 0, -0.28, -0.05));
      g.add(at(box(0.14, 0.2, 0.5, DARK), 0, -0.06, -0.72));
      g.add(at(cyl(0.05, 0.05, 0.7, 8), 0, 0.02, 0.85));
      g.add(at(cyl(0.09, 0.09, 0.3, 10, A), 0, 0.02, 1.3));
      mz = 1.5; break;
    }
    case 'minigun': {      // heavy receiver, power pack with a glowing cell, eight barrels on a spinning cluster
      g.add(at(box(0.36, 0.36, 0.9), 0, 0, -0.2));
      g.add(at(box(0.5, 0.26, 0.42, DARK), 0, -0.34, -0.12));
      g.add(at(box(0.1, 0.1, 0.36, A), 0.26, -0.34, -0.12));
      g.add(at(ring(0.2, 0.03, METAL), 0, 0, 0.3));
      g.add(at(ring(0.2, 0.03, METAL), 0, 0, 1.05));
      const cl = new THREE.Group(); cl.position.set(0, 0, 0.3);
      for (let b = 0; b < 8; b++) { const a = b / 8 * Math.PI * 2; cl.add(at(cyl(0.03, 0.03, 1.3, 6), Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.7)); }
      g.add(cl); m.spin = cl;
      mz = 1.7; break;
    }
    case 'plasma': {       // sleek body, capacitor orb, glowing emitter ring
      g.add(at(box(0.22, 0.26, 1.2), 0, 0, 0.1));
      g.add(at(box(0.14, 0.3, 0.2, DARK), 0, -0.27, -0.28));
      g.add(at(ball(0.17, GL), 0, 0.26, -0.3));
      g.add(at(ring(0.14, 0.035, GL), 0, 0, 0.95));
      g.add(at(cyl(0.1, 0.13, 0.5, 10, DARK), 0, 0, 1.2));
      mz = 1.5; break;
    }
    case 'railgun': {      // two rails, accent coils, glowing core, capacitor bank at the back
      for (const x of [-0.14, 0.14]) g.add(at(box(0.07, 0.07, 2.6), x, 0.02, 0.35));
      g.add(at(box(0.09, 0.09, 2.3, GL), 0, 0.02, 0.35));
      for (const z of [-0.2, 0.25, 0.7, 1.15]) g.add(at(ring(0.2, 0.045, A), 0, 0.02, z));
      g.add(at(box(0.42, 0.34, 0.6, DARK), 0, -0.24, -0.75));
      mz = 1.8; break;
    }
    case 'flame': {        // fuel tank on the back, wand, glowing pilot nozzle
      g.add(at(cyl(0.3, 0.3, 1.0, 14, DARK), 0, -0.05, -0.8));
      g.add(at(cyl(0.07, 0.07, 1.2, 8), 0, 0, 0.2));
      g.add(at(cyl(0.12, 0.16, 0.22, 10, A), 0, 0, 0.9));
      const pilot = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 10), GL); pilot.rotation.x = Math.PI / 2; pilot.position.set(0, 0, 1.2); g.add(pilot);
      mz = 1.45; break;
    }
    case 'grenade': {      // stubby fat tube with loaded grenades on top
      g.add(at(cyl(0.23, 0.23, 1.1, 14), 0, 0, 0.3));
      g.add(at(cyl(0.27, 0.27, 0.1, 14, A), 0, 0, 0.9));
      for (const [x, y] of [[-0.16, 0.2], [0.16, 0.2], [0, 0.34]]) g.add(at(ball(0.1, A, 8), x, y, 0));
      g.add(at(box(0.14, 0.3, 0.2, DARK), 0, -0.3, -0.25));
      mz = 1.2; break;
    }
    case 'mine': {         // rack of three domes with lamps, chute behind
      g.add(at(box(0.9, 0.12, 0.7), 0, 0, 0.1));
      for (const x of [-0.3, 0, 0.3]) { const d = ball(0.16, DARK, 10); d.scale.y = 0.5; g.add(at(d, x, 0.09, 0.1)); g.add(at(ball(0.05, GL, 6), x, 0.2, 0.1)); }
      g.add(at(cyl(0.14, 0.2, 0.5, 10, DARK), 0, -0.1, -0.45));
      mz = 0.5; break;
    }
    case 'missile': {      // four-tube pod with a lock reticle
      g.add(at(box(0.7, 0.7, 0.12), 0, 0, -0.05));
      for (const [x, y] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
        g.add(at(cyl(0.1, 0.1, 1.3, 8, DARK), x, y, 0.55));
        g.add(at(cyl(0.12, 0.12, 0.07, 8, A), x, y, 1.2));
      }
      g.add(at(ring(0.16, 0.025, GL), 0, 0, 1.45));
      mz = 1.45; break;
    }
    case 'tesla': {        // horizontal emitter arm with coils and a glowing ball
      g.add(at(box(0.5, 0.3, 0.6, DARK), 0, -0.2, -0.25));
      g.add(at(cyl(0.07, 0.07, 1.2, 8), 0, 0, 0.35));
      for (const z of [0.0, 0.3, 0.6]) g.add(at(ring(0.12, 0.02, A), 0, 0, z));
      g.add(at(ball(0.2, GL, 12), 0, 0, 1.0));
      g.add(at(ring(0.26, 0.02, GL), 0, 0, 1.0));
      mz = 1.25; break;
    }
    case 'shock': {        // heavy receiver, flared muzzle, piston, shock coil
      g.add(at(box(0.5, 0.42, 1.0), 0, 0, 0));
      g.add(at(cyl(0.15, 0.15, 0.9, 12), 0, 0, 0.95));
      const flare = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.45, 14, 1, true), A); flare.rotation.x = -Math.PI / 2; flare.position.set(0, 0, 1.7); g.add(flare);
      g.add(at(box(0.14, 0.5, 0.14, DARK), 0, -0.44, 0.1));
      g.add(at(ring(0.22, 0.03, GL), 0, 0, 0.45));
      mz = 1.95; break;
    }
    case 'disc': {         // cradle with forks; a spinning disc sits in front
      g.add(at(box(0.5, 0.1, 0.9), 0, -0.12, 0));
      for (const x of [-0.27, 0.27]) g.add(at(box(0.07, 0.34, 0.6, DARK), x, 0.04, 0.15));
      const d = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 20), A); disc.rotation.x = Math.PI / 2;   // axis along z
      d.add(disc); d.position.set(0, 0.04, 0.45); g.add(d); m.spin = d;
      g.add(at(cyl(0.08, 0.08, 0.12, 8, DARK), 0, 0.04, 0.45));
      mz = 0.6; break;
    }
    default: break;
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, mz); g.add(muzzle);
  g.visible = false;
  return { g, spin: m.spin };
}

export function makeTurret(kartVis, accent = '#ffd21f') {
  const body = kartVis.body; body.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(body), c = bb.getCenter(new THREE.Vector3());
  const root = kartVis.root; root.updateMatrixWorld(true);
  const lc = root.worldToLocal(c.clone()), top = kartVis.roofY ?? root.worldToLocal(new THREE.Vector3(c.x, bb.max.y, c.z)).y;
  const T = new THREE.Group();
  const yawG = new THREE.Group(), pitchG = new THREE.Group();
  const mount = cyl(0.34, 0.4, 0.26, 14, METAL); mount.rotation.x = 0; mount.position.y = 0.13;        // pedestal on the roof
  const ring0 = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 18), new THREE.MeshBasicMaterial({ color: accent })); ring0.rotation.x = Math.PI / 2; ring0.position.y = 0.26;
  T.add(mount, ring0, yawG); yawG.position.y = 0.3; yawG.add(pitchG); pitchG.position.y = 0.32;
  T.position.set(lc.x, top - 0.02, lc.z - 0.1);
  T.visible = false;
  root.add(T);
  // models are built the first time a kart holds that weapon
  return { group: T, yawG, pitchG, ws: new Array(WEAPONS.length).fill(null), cur: -1, heat: 0 };
}

/** Update turret orientation/visibility for one kart. heading is the kart's visual heading (root yaw). */
export function updateTurret(tu, k, heading, dt, show) {
  tu.group.visible = show;
  if (!show) return;
  if (tu.cur !== k.wpn) {
    if (!tu.ws[k.wpn]) { const b = build(WEAPONS[k.wpn], new THREE.Color(WEAPONS[k.wpn].color)); tu.ws[k.wpn] = b; tu.pitchG.add(b.g); }
    tu.ws.forEach((w, i) => { if (w) w.g.visible = i === k.wpn; }); tu.cur = k.wpn;
  }
  let dy = k.aimYaw - heading; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  tu.yawG.rotation.y += (dy - tu.yawG.rotation.y) * Math.min(1, dt * 22);
  if (Math.abs(dy - tu.yawG.rotation.y) > 3) tu.yawG.rotation.y = dy;   // wrapped around: don't spin the long way
  tu.pitchG.rotation.x += (-k.aimPitch - tu.pitchG.rotation.x) * Math.min(1, dt * 22);
  const W = WEAPONS[k.wpn], w = tu.ws[k.wpn];
  const firing = k.fireCd > 0 && k.fireCd < 0.12; tu.heat += ((firing ? 1 : 0) - tu.heat) * Math.min(1, dt * 8);
  if (w.spin) w.spin.rotation.z += dt * (4 + 40 * (W.spin ? k.spin : tu.heat));   // minigun follows its spin-up; others follow heat
  // recoil kick
  const kick = k.fireCd > 0 ? Math.min(1, k.fireCd / Math.max(0.06, W.rof)) : 0;
  w.g.position.z = -0.12 * kick * (k.wpn === 0 ? 0.25 : 1);
}

// Projectile meshes, one template per shot type (cloned per shot).
function makeProjectile(type) {
  const g = new THREE.Group();
  if (type === 'rpg') {
    const t = cyl(0.16, 0.16, 1.2, 10, new THREE.MeshStandardMaterial({ color: '#c8c8c8', metalness: 0.4 }));
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 10), new THREE.MeshStandardMaterial({ color: '#ff5a3a' })); h.rotation.x = Math.PI / 2; h.position.z = 0.8;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffb02e' })); f.position.z = -0.7;
    g.add(t, h, f);
  } else if (type === 'plasma') {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: '#e7c9ff' })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: '#b56bff', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })));
  } else if (type === 'grenade') {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: '#5a5a3c', metalness: 0.5, roughness: 0.5 })));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 5, 12), new THREE.MeshBasicMaterial({ color: '#c2b280' })); band.rotation.x = Math.PI / 2; g.add(band);
  } else if (type === 'missile') {
    g.add(cyl(0.09, 0.09, 0.55, 8, new THREE.MeshStandardMaterial({ color: '#e8f0e8', metalness: 0.3, roughness: 0.4 })));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 8), new THREE.MeshStandardMaterial({ color: '#7dffa0' })); nose.rotation.x = Math.PI / 2; nose.position.z = 0.375; g.add(nose);
    for (let f = 0; f < 4; f++) { const fin = box(0.02, 0.2, 0.16, DARK); fin.position.set(0, 0, -0.25); fin.rotation.z = f * Math.PI / 2; g.add(fin); }
  } else if (type === 'disc') {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16), new THREE.MeshStandardMaterial({ color: '#e8f0ff', emissive: '#9fb8ff', emissiveIntensity: 0.6 })));
  } else if (type === 'mine') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), DARK); dome.scale.y = 0.55; g.add(dome);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffcc33' })); lamp.position.y = 0.16; lamp.name = 'lamp'; g.add(lamp);
  }
  return g;
}

export class ShotFx {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx; this.tracers = []; this.shotMeshes = new Map(); this.free = [];
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.tmpl = {};
  }
  template(type) { return this.tmpl[type] || (this.tmpl[type] = makeProjectile(type)); }

  /** A thin additive segment from a point along a direction (pooled box, fades out over `life`). */
  seg(ox, oy, oz, dx, dy, dz, len, thick, color, life) {
    let m = this.free.pop();
    if (!m) { m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.frustumCulled = false; m.renderOrder = 7; this.scene.add(m); }
    m.material.color.set(color); m.material.opacity = 1; m.visible = true;
    m.position.set(ox + dx * len / 2, oy + dy * len / 2, oz + dz * len / 2);
    m.scale.set(thick, thick, Math.max(0.01, len)); m.lookAt(m.position.x + dx, m.position.y + dy, m.position.z + dz);
    this.tracers.push({ m, age: 0, life });
  }

  tracer(e) {
    const fx = this.fx;
    if (e.drop) { fx.dust(e.ox, e.oz, 0, 0, '#9aa0a8', 0.4); return; }   // mine set down
    const W = WEAPONS[e.wpn], c = fx.rgba(W.color, 1), c2 = fx.rgba(W.color, 0);
    if (e.first !== false) fx.add.emit([e.ox, e.oy, e.oz], [e.dx * 5, e.dy * 5, e.dz * 5], 0.08, W.id === 'shotgun' ? 1.4 : 0.9, 0.2, c, c2);   // muzzle flash
    if (e.proj) { if (W.id === 'missile') fx.smoke.emit([e.ox, e.oy, e.oz], [0, 1, 0], 0.6, 0.4, 2.2, fx.rgba('#d8d8e0', 0.5), fx.rgba('#6a6a72', 0)); return; }
    if (e.arc) { this.bolt(e.arc, W); return; }
    if (W.id === 'flame') {          // a cone of fire particles, no beam
      for (let p = 0; p < 2; p++) fx.add.emit([e.ox + e.dx * 1.2, e.oy + e.dy * 1.2, e.oz + e.dz * 1.2], [e.dx * 9 + fx.rand(1.2), e.dy * 6 + 1, e.dz * 9 + fx.rand(1.2)], 0.28 + Math.random() * 0.15, 0.5, 1.2, fx.rgba('#ffd27a', 1), fx.rgba('#ff3a0a', 0), 0, 1.2);
      if (Math.random() < 0.25) fx.smoke.emit([e.ox + e.dx * 4, e.oy + e.dy * 4, e.oz + e.dz * 4], [fx.rand(0.6), 0.8, fx.rand(0.6)], 0.8, 0.5, 2.2, fx.rgba('#3a3a40', 0.5), fx.rgba('#101014', 0));
      if (e.hit) fx.burst(e.ox + e.dx * e.len, e.oy + e.dy * e.len, e.oz + e.dz * e.len, '#ffb000', 4);
      return;
    }
    const len = Math.max(0.5, e.len);
    if (W.id === 'railgun') {        // long magenta beam with a white core and sparks along it
      this.seg(e.ox, e.oy, e.oz, e.dx, e.dy, e.dz, len, 0.14, W.color, 0.55);
      this.seg(e.ox, e.oy, e.oz, e.dx, e.dy, e.dz, len, 0.05, '#ffffff', 0.3);
      for (let d = 6; d < len; d += 16) fx.burst(e.ox + e.dx * d, e.oy + e.dy * d, e.oz + e.dz * d, '#ffb8f2', 3);
      if (e.hit) fx.burst(e.ox + e.dx * len, e.oy + e.dy * len, e.oz + e.dz * len, '#ffb8f2', 8);
      return;
    }
    const thick = { sniper: 0.1, shotgun: 0.035, shock: 0.12, burst: 0.045, minigun: 0.04 }[W.id] ?? 0.05;
    const life = W.id === 'sniper' ? 0.28 : W.id === 'shock' ? 0.16 : W.id === 'burst' ? 0.07 : W.id === 'minigun' ? 0.05 : 0.09;
    const seg = Math.min(len, W.id === 'sniper' ? len : 40);   // short streak for rapid fire, full beam for the rifle
    this.seg(e.ox, e.oy, e.oz, e.dx, e.dy, e.dz, seg, thick, W.color, life);
    if (W.id === 'minigun' && e.first !== false) fx.add.emit([e.ox, e.oy - 0.2, e.oz], [fx.rand(2), 2, fx.rand(2)], 0.4, 0.12, 0.02, fx.rgba('#e9c46a', 1), fx.rgba('#8a6a20', 0), 10, 0.2);   // shell casings
    if (e.hit) { const hx = e.ox + e.dx * len, hy = e.oy + e.dy * len, hz = e.oz + e.dz * len; fx.burst(hx, hy, hz, W.id === 'shock' ? '#66ffe6' : '#ffe9a8', W.id === 'shock' ? 10 : 5); }
    else if (e.dy < -0.001 && W.id !== 'gatling') { const hx = e.ox + e.dx * len, hz = e.oz + e.dz * len; fx.dust(hx, hz, 0, 0, '#cfc7b4', 0.5); }
  }

  /** Tesla: jagged blue bolts between the struck karts. */
  bolt(pts, W) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], N = 5;
      let prev = a;
      for (let n = 1; n <= N; n++) {
        const t = n / N, j = () => (Math.random() - 0.5) * 0.9;
        const p = n === N ? b : [a[0] + (b[0] - a[0]) * t + j(), a[1] + (b[1] - a[1]) * t + j(), a[2] + (b[2] - a[2]) * t + j()];
        const dx = p[0] - prev[0], dy = p[1] - prev[1], dz = p[2] - prev[2], l = Math.hypot(dx, dy, dz) || 1;
        this.seg(prev[0], prev[1], prev[2], dx / l, dy / l, dz / l, l, 0.05, W.color, 0.13);
        prev = p;
      }
      if (i > 0) this.fx.burst(b[0], b[1], b[2], W.color, 6);
    }
  }

  update(dt, shots, t) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const s = this.tracers[i]; s.age += dt; const u = s.age / s.life;
      if (u >= 1) { s.m.visible = false; this.free.push(s.m); this.tracers.splice(i, 1); continue; }
      s.m.material.opacity = 1 - u;
    }
    const live = new Set();
    for (const s of shots) {
      live.add(s.id); let r = this.shotMeshes.get(s.id);
      if (!r) {
        r = this.template(s.type).clone(); this.scene.add(r); this.shotMeshes.set(s.id, r);
        const lp = r.getObjectByName('lamp'); if (lp) lp.material = lp.material.clone();   // each mine blinks on its own
      }
      r.position.set(s.x, s.y, s.z);
      const fx = this.fx;
      switch (s.type) {
        case 'rpg':
          r.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz); r.rotateZ(t * 12);
          fx.add.emit([s.x - s.vx * 0.012, s.y, s.z - s.vz * 0.012], [0, 0.3, 0], 0.18, 0.9, 0.1, fx.rgba('#ffd27a', 1), fx.rgba('#ff5a1a', 0));
          fx.smoke.emit([s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02], [fx.rand(0.6), fx.rand(0.6), fx.rand(0.6)], 0.9, 0.5, 2.0, fx.rgba('#cfcfd6', 0.55), fx.rgba('#6a6a72', 0));
          break;
        case 'missile':
          r.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
          fx.add.emit([s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02], [0, 0.2, 0], 0.16, 0.6, 0.1, fx.rgba('#ffb36b', 1), fx.rgba('#ff4a1a', 0));
          fx.smoke.emit([s.x - s.vx * 0.03, s.y, s.z - s.vz * 0.03], [fx.rand(0.4), 0.4, fx.rand(0.4)], 0.9, 0.4, 2.4, fx.rgba('#e0e0e8', 0.45), fx.rgba('#6a6a72', 0));
          break;
        case 'plasma':
          if (Math.random() < 0.6) fx.add.emit([s.x, s.y, s.z], [fx.rand(1), fx.rand(1), fx.rand(1)], 0.2, 0.25, 0.02, fx.rgba('#d6a6ff', 0.9), fx.rgba('#b56bff', 0));
          break;
        case 'grenade': r.rotation.set(t * 7, t * 5, 0); break;
        case 'disc': r.rotation.y = t * 22; if (s.back && Math.random() < 0.5) fx.add.emit([s.x, s.y, s.z], [0, 0, 0], 0.2, 0.3, 0.02, fx.rgba('#e8f0ff', 0.9), fx.rgba('#9fb8ff', 0)); break;
        case 'mine': {
          const lamp = r.getObjectByName('lamp');
          if (lamp) lamp.material.color.set(!s.armed ? '#ffcc33' : Math.floor(t * 4) % 2 ? '#ff2a2a' : '#401010');
          break;
        }
        default: break;
      }
    }
    for (const [id, r] of this.shotMeshes) if (!live.has(id)) { this.scene.remove(r); this.shotMeshes.delete(id); }
  }

  blast(e) {
    const fx = this.fx, r = e.r || 8;
    fx.explosion(e.x, e.z);
    for (let k = 0; k < 26; k++) {
      const a = Math.random() * Math.PI * 2, el = Math.random() * 1.2, s = (3 + Math.random() * r) * 1.1;
      fx.add.emit([e.x, e.y || 1, e.z], [Math.cos(a) * s, 2 + Math.random() * 9 * el + 3, Math.sin(a) * s], 0.5 + Math.random() * 0.5, 1.8, 0.2, fx.rgba(k % 2 ? '#ffd27a' : '#ff8a2e', 1), fx.rgba('#ff3a0a', 0), 9, 1.2);
    }
    for (let k = 0; k < 10; k++) fx.smoke.emit([e.x + fx.rand(2), (e.y || 1) + Math.random() * 2, e.z + fx.rand(2)], [fx.rand(3), 3 + Math.random() * 4, fx.rand(3)], 1.6 + Math.random(), 2.5, 8, fx.rgba('#2a2a30', 0.75), fx.rgba('#101014', 0), 0, 1.2);
    fx.add.emit([e.x, e.y || 1, e.z], [0, 0, 0], 0.18, 2 + r * 0.45, 0.5, fx.rgba('#fff4c8', 1), fx.rgba('#ffb02e', 0));   // flash
  }

  clear() {
    for (const t of this.tracers) { t.m.visible = false; this.free.push(t.m); }
    this.tracers.length = 0;
    for (const r of this.shotMeshes.values()) this.scene.remove(r);
    this.shotMeshes.clear();
  }
}
