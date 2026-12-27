// Weapon visuals: roof-mounted turrets that follow the aim, bullet tracers, rocket meshes and the effects around them.
import * as THREE from 'three';
import { WEAPONS } from '../core/combat.js';

const METAL = new THREE.MeshStandardMaterial({ color: '#2a2e38', metalness: 0.7, roughness: 0.38 });
const DARK = new THREE.MeshStandardMaterial({ color: '#15171d', metalness: 0.5, roughness: 0.55 });
const cyl = (r0, r1, len, seg = 12, mat = METAL) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, seg), mat); m.rotation.x = Math.PI / 2; return m; };   // along +z
const box = (w, h, d, mat = METAL) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const glow = (c) => new THREE.MeshBasicMaterial({ color: c });

function build(i, accent) {
  const g = new THREE.Group(), A = new THREE.MeshStandardMaterial({ color: accent, metalness: 0.3, roughness: 0.4, emissive: accent, emissiveIntensity: 0.25 });
  const m = { spin: null, muzzle: new THREE.Object3D() };
  if (i === 0) {          // gatling: housing, spinning barrel cluster, ammo drum
    g.add(at(box(0.5, 0.42, 0.9), 0, 0, -0.1));
    const drum = cyl(0.26, 0.26, 0.3, 14, DARK); drum.rotation.set(0, 0, Math.PI / 2); drum.position.set(0.38, -0.08, -0.2); g.add(drum);
    const cl = new THREE.Group(); cl.position.set(0, 0, 0.35);
    for (let b = 0; b < 6; b++) { const a = b / 6 * Math.PI * 2, br = cyl(0.045, 0.045, 1.25, 8); br.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.6); cl.add(br); }
    const ring = cyl(0.21, 0.21, 0.08, 14, A); ring.position.z = 1.15; cl.add(ring); g.add(cl); m.spin = cl;
    m.muzzle.position.set(0, 0, 1.85);
  } else if (i === 1) {   // scatter cannon: fat twin barrels + pump
    for (const y of [0.1, -0.1]) { const b = cyl(0.13, 0.15, 1.5, 12); b.position.set(0, y, 0.55); g.add(b); }
    const pump = box(0.34, 0.22, 0.55, A); pump.position.set(0, -0.28, 0.5); g.add(pump);
    const st = box(0.3, 0.34, 0.7, DARK); st.position.set(0, -0.02, -0.5); g.add(st);
    m.muzzle.position.set(0, 0, 1.4);
  } else if (i === 2) {   // longshot rifle: long barrel, scope with glowing lens
    const b = cyl(0.05, 0.065, 2.5, 10); b.position.set(0, 0, 0.9); g.add(b);
    const body = box(0.18, 0.28, 1.1, METAL); body.position.set(0, -0.04, -0.2); g.add(body);
    const stock = box(0.16, 0.3, 0.7, DARK); stock.position.set(0, -0.12, -0.95); g.add(stock);
    const sc = cyl(0.09, 0.09, 0.6, 12, DARK); sc.position.set(0, 0.2, 0.05); g.add(sc);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), glow(accent)); lens.position.set(0, 0.2, 0.36); g.add(lens);
    const brake = cyl(0.09, 0.09, 0.18, 10, A); brake.position.z = 2.1; g.add(brake);
    m.muzzle.position.set(0, 0, 2.25);
  } else {                // rocket launcher: wide tube, flared back, loaded warhead
    const t = cyl(0.3, 0.3, 2.3, 16); t.position.set(0, 0, 0.5); g.add(t);
    const back = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 16, 1, true), METAL); back.rotation.x = -Math.PI / 2; back.position.set(0, 0, -0.85); g.add(back);
    const band = cyl(0.33, 0.33, 0.12, 16, A); band.position.set(0, 0, 0.9); g.add(band);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 12), new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.5 })); head.rotation.x = Math.PI / 2; head.position.set(0, 0, 1.9); g.add(head);
    const sight = box(0.06, 0.2, 0.06, DARK); sight.position.set(0, 0.36, 0.9); g.add(sight);
    m.muzzle.position.set(0, 0, 2.0);
  }
  g.add(m.muzzle); g.visible = false;
  return { g, ...m };
}

export function makeTurret(kartVis, accent = '#ffd21f') {
  const body = kartVis.body; body.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(body), c = bb.getCenter(new THREE.Vector3());
  const root = kartVis.root; root.updateMatrixWorld(true);
  const lc = root.worldToLocal(c.clone()), top = root.worldToLocal(new THREE.Vector3(c.x, bb.max.y, c.z)).y;
  const T = new THREE.Group();
  const yawG = new THREE.Group(), pitchG = new THREE.Group();
  const mount = cyl(0.34, 0.4, 0.26, 14, METAL); mount.rotation.x = 0; mount.position.y = 0.13;        // pedestal on the roof
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 18), new THREE.MeshBasicMaterial({ color: accent })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.26;
  T.add(mount, ring, yawG); yawG.position.y = 0.3; yawG.add(pitchG); pitchG.position.y = 0.32;
  const ws = WEAPONS.map((w, i) => { const b = build(i, new THREE.Color(w.color)); pitchG.add(b.g); return b; });
  T.position.set(lc.x, top - 0.02, lc.z - 0.1);
  T.visible = false;
  root.add(T);
  return { group: T, yawG, pitchG, ws, cur: -1, heat: 0 };
}

/** Update turret orientation/visibility for one kart. heading is the kart's visual heading (root yaw). */
export function updateTurret(tu, k, heading, dt, show) {
  tu.group.visible = show;
  if (!show) return;
  if (tu.cur !== k.wpn) { tu.ws.forEach((w, i) => (w.g.visible = i === k.wpn)); tu.cur = k.wpn; }
  let dy = k.aimYaw - heading; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  tu.yawG.rotation.y += (dy - tu.yawG.rotation.y) * Math.min(1, dt * 22);
  if (Math.abs(dy - tu.yawG.rotation.y) > 3) tu.yawG.rotation.y = dy;   // wrapped around: don't spin the long way
  tu.pitchG.rotation.x += (-k.aimPitch - tu.pitchG.rotation.x) * Math.min(1, dt * 22);
  const w = tu.ws[k.wpn];
  if (w.spin) { const firing = k.fireCd > 0 && k.fireCd < 0.12; tu.heat += ((firing ? 1 : 0) - tu.heat) * Math.min(1, dt * 8); w.spin.rotation.z += dt * (4 + 40 * tu.heat); }
  // recoil kick
  const kick = k.fireCd > 0 ? Math.min(1, k.fireCd / Math.max(0.06, WEAPONS[k.wpn].rof)) : 0;
  w.g.position.z = -0.12 * kick * (k.wpn === 0 ? 0.25 : 1);
}

export class ShotFx {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx; this.tracers = []; this.rockets = new Map(); this.free = [];
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.rGeo = (() => { const g = new THREE.Group(); const t = cyl(0.16, 0.16, 1.2, 10, new THREE.MeshStandardMaterial({ color: '#c8c8c8', metalness: 0.4 })); const h = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 10), new THREE.MeshStandardMaterial({ color: '#ff5a3a' })); h.rotation.x = Math.PI / 2; h.position.z = 0.8; const f = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffb02e' })); f.position.z = -0.7; g.add(t, h, f); return g; })();
  }
  tracer(e) {
    const W = WEAPONS[e.wpn], len = Math.max(0.5, e.len), thick = W.id === 'sniper' ? 0.1 : W.id === 'shotgun' ? 0.035 : 0.05;
    let m = this.free.pop();
    if (!m) { m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.frustumCulled = false; m.renderOrder = 7; this.scene.add(m); }
    m.material.color.set(W.color); m.material.opacity = 1; m.visible = true;
    const seg = Math.min(len, W.id === 'sniper' ? len : 40);   // short streak for rapid fire, full beam for the rifle
    const sx = e.ox + e.dx * (len - seg) * 0.0, sy = e.oy + e.dy * (len - seg) * 0.0, sz = e.oz + e.dz * (len - seg) * 0.0;
    m.position.set(sx + e.dx * seg / 2, sy + e.dy * seg / 2, sz + e.dz * seg / 2);
    m.scale.set(thick, thick, seg); m.lookAt(m.position.x + e.dx, m.position.y + e.dy, m.position.z + e.dz);
    this.tracers.push({ m, age: 0, life: W.id === 'sniper' ? 0.28 : 0.09, e, seg });
    const c = this.fx.rgba(W.color, 1), c2 = this.fx.rgba(W.color, 0);
    if (e.first !== false) this.fx.add.emit([e.ox, e.oy, e.oz], [e.dx * 5, e.dy * 5, e.dz * 5], 0.08, W.id === 'shotgun' ? 1.4 : 0.9, 0.2, c, c2);
    if (e.hit) { const hx = e.ox + e.dx * len, hy = e.oy + e.dy * len, hz = e.oz + e.dz * len; this.fx.burst(hx, hy, hz, '#ffe9a8', 5); }
    else if (e.dy < -0.001 && W.id !== 'gatling') { const hx = e.ox + e.dx * len, hz = e.oz + e.dz * len; this.fx.dust(hx, hz, 0, 0, '#cfc7b4', 0.5); }
  }
  update(dt, shots, t) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const s = this.tracers[i]; s.age += dt; const u = s.age / s.life;
      if (u >= 1) { s.m.visible = false; this.free.push(s.m); this.tracers.splice(i, 1); continue; }
      s.m.material.opacity = 1 - u;
    }
    const live = new Set();
    for (const s of shots) {
      live.add(s.id); let r = this.rockets.get(s.id);
      if (!r) { r = this.rGeo.clone(); this.scene.add(r); this.rockets.set(s.id, r); }
      r.position.set(s.x, s.y, s.z); r.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz); r.rotateZ(t * 12);
      this.fx.add.emit([s.x - s.vx * 0.012, s.y, s.z - s.vz * 0.012], [0, 0.3, 0], 0.18, 0.9, 0.1, this.fx.rgba('#ffd27a', 1), this.fx.rgba('#ff5a1a', 0));
      this.fx.smoke.emit([s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02], [this.fx.rand(0.6), this.fx.rand(0.6), this.fx.rand(0.6)], 0.9, 0.5, 2.0, this.fx.rgba('#cfcfd6', 0.55), this.fx.rgba('#6a6a72', 0));
    }
    for (const [id, r] of this.rockets) if (!live.has(id)) { this.scene.remove(r); this.rockets.delete(id); }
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
  clear() { for (const t of this.tracers) { t.m.visible = false; this.free.push(t.m); } this.tracers.length = 0; for (const r of this.rockets.values()) this.scene.remove(r); this.rockets.clear(); }
}
