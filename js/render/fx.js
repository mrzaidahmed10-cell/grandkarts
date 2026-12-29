// Particle effects facade + skid marks.  Two instanced billboard pools (alpha smoke/dust, additive sparks/fire) and one
// alpha "solid" pool (debris, grit, leaves, confetti) = 3 draw calls for all particles, plus one instanced ring mesh for
// shock waves.  Public API kept from the old point-sprite version: tireSmoke, dust, spark, boostFlame, explosion, burst,
// rgba, rand, skid, add/smoke .emit(); new: clods, waterSpray, exhaust, debris, shockwave, column, leaves, confetti.
import { THREE } from './gfx.js';
import { ParticlePool, particleAtlas } from './particles2.js';

// per-quality budgets (max live particles per pool) and emission multiplier
const TIER = {
  low:    { smoke: 260,  add: 360,  solid: 160, mul: 0.45, rings: 3 },
  medium: { smoke: 560,  add: 700,  solid: 300, mul: 0.8,  rings: 4 },
  high:   { smoke: 1000, add: 1100, solid: 420, mul: 1,    rings: 6 },
};
const HDR_ADD = 1.8;   // additive pool brightness: pushes sparks/fire over the bloom threshold without touching the UI

export class Effects {
  constructor(scene, opts = {}) {
    const q = TIER[opts.quality] || TIER.medium;
    this.q = q; this.mul = q.mul;
    this.group = new THREE.Group(); this.group.name = 'fx';
    this.shared = { uTime: { value: 0 }, uLit: { value: new THREE.Vector3(1, 1, 1) }, uAtlas: { value: particleAtlas() } };
    this.smoke = new ParticlePool({ max: q.smoke, additive: false, hdr: 1, shared: this.shared });
    this.add = new ParticlePool({ max: q.add, additive: true, hdr: HDR_ADD, shared: this.shared });
    this.solid = new ParticlePool({ max: q.solid, additive: false, hdr: 1, shared: this.shared, cells: [1, 2] });
    this.group.add(this.smoke.mesh, this.add.mesh, this.solid.mesh);
    this.rings = new ShockRings(q.rings); this.group.add(this.rings.mesh);
    this.skid = new SkidMarks(this.group);
    this.columns = []; this.wind = { x: 0, z: 0 };
    this.tmp = new THREE.Color(); this._rc = new Map();
    this._litS = new THREE.Vector3(1, 1, 1);
    scene.add(this.group);
    this.t = 0;
  }
  setScale() { /* billboards are world-sized now; kept for API compatibility */ }

  /** colour helper: cached hex -> linear rgb (rgb may be pushed above 1 by callers for HDR) */
  rgba(hex, a) {
    let e = this._rc.get(hex);
    if (!e) { this.tmp.set(hex); e = [this.tmp.r, this.tmp.g, this.tmp.b]; this._rc.set(hex, e); }
    return [e[0], e[1], e[2], a];
  }
  rand(a) { return (Math.random() - 0.5) * 2 * a; }
  /** cheap emission thinning for low tiers: returns true when this emit should happen */
  go(p = 1) { return this.mul >= 1 || Math.random() < this.mul * p; }

  // ------------------------------------------------------------ per-kart effects (called from game.js emitKartFx)
  tireSmoke(x, z, vx, vz, color = '#d9dde6', amt = 1) {
    if (!this.go()) return;
    // a puff that drifts with the car and swirls: wide, slow-growing, low alpha
    this.smoke.emit([x + this.rand(0.3), 0.25, z + this.rand(0.3)],
      [vx * 0.12 + this.rand(0.9), 0.8 + Math.random() * 0.9, vz * 0.12 + this.rand(0.9)],
      0.9 + Math.random() * 0.6, 0.9 * amt, 3.6 * amt, this.rgba(color, 0.5), this.rgba(color, 0), 0, 0.9, 1, 0, 0.6);
  }
  dust(x, z, vx, vz, color = '#c9a56a', amt = 1) {
    if (!this.go()) return;
    this.smoke.emit([x + this.rand(0.5), 0.3, z + this.rand(0.5)], [vx * 0.1 + this.rand(1.2), 1.0 + Math.random(), vz * 0.1 + this.rand(1.2)],
      1.0 + Math.random() * 0.6, 1.0 * amt, 4.2 * amt, this.rgba(color, 0.42), this.rgba(color, 0), 0.25, 1.0, 1, 0, 0.8);
  }
  /** flung clods of dirt / gravel / grass / sand (solid pool, bounce on the ground) */
  clods(x, z, vx, vz, color, n = 1, amt = 1) {
    for (let i = 0; i < n; i++) {
      if (!this.go()) continue;
      this.solid.emit([x + this.rand(0.4), 0.25, z + this.rand(0.4)], [vx * 0.2 + this.rand(3.5), 2.5 + Math.random() * 3, vz * 0.2 + this.rand(3.5)],
        0.7 + Math.random() * 0.5, 0.12 * amt, 0.08, this.rgba(color, 1), this.rgba(color, 0.8), 15, 0.25, -1, 0, 0.2, 1);
    }
  }
  /** drift / scrape sparks: velocity-aligned streaks, HDR so they bloom */
  spark(x, y, z, vx, vz, color) {
    this.add.emit([x, y, z], [vx + this.rand(4), 2 + Math.random() * 3.5, vz + this.rand(4)], 0.26 + Math.random() * 0.2,
      0.2, 0.05, this.rgba(color, 1), this.rgba(color, 0), 12, 0.5, 2, 1.6, 0, 1);
  }
  /** boost exhaust: flame tongues that stretch back out of the pipe, with a little turbulent wobble (heat shimmer proxy) */
  boostFlame(x, y, z, fx, fz, speed) {
    const j = 0.25;
    this.add.emit([x + this.rand(0.1), y, z + this.rand(0.1)],
      [-fx * (4 + Math.random() * 5) + this.rand(j), this.rand(0.4), -fz * (4 + Math.random() * 5) + this.rand(j)],
      0.2 + Math.random() * 0.14, 0.7, 0.12, this.rgba('#ffd98a', 0.95), this.rgba('#ff5a18', 0), 0, 0.5, 3, 0.8, 0.5);
  }
  /** water spray from the rear wheels: rooster tails on wet tarmac, fine mist when slow */
  waterSpray(x, z, fx, fz, speed, amt = 1) {
    if (!this.go(0.6)) return;
    const back = 0.35 * Math.min(speed, 40);
    this.smoke.emit([x + this.rand(0.3), 0.2, z + this.rand(0.3)],
      [-fx * back + this.rand(1.2), 2.5 + Math.random() * 2.5, -fz * back + this.rand(1.2)],
      0.5 + Math.random() * 0.4, 0.45 * amt, 1.9 * amt, this.rgba('#e2ecf8', 0.32), this.rgba('#cfe0f2', 0), 3.5, 1.1, -1, 0, 0.3);
  }
  /** cold-start / idle exhaust: low grey-white cloud that leaves the pipe slowly */
  exhaust(x, y, z, fx, fz) {
    if (!this.go(0.7)) return;
    this.smoke.emit([x, y, z], [-fx * 0.5 + this.rand(0.3), 0.7 + Math.random() * 0.5, -fz * 0.5 + this.rand(0.3)],
      1.1 + Math.random() * 0.6, 0.22, 0.95, this.rgba('#c9cdd6', 0.3), this.rgba('#c9cdd6', 0), 0, 1.2, -1, 0, 0.4);
  }
  /** brake disc glow sparks (hot metal shedding sparks) */
  brakeSpark(x, y, z, vx, vz) {
    if (!this.go(0.5)) return;
    this.add.emit([x, y, z], [vx * 0.2 + this.rand(2), 1 + Math.random() * 2, vz * 0.2 + this.rand(2)], 0.22 + Math.random() * 0.16,
      0.12, 0.03, this.rgba('#ff9a3a', 1), this.rgba('#ff4a10', 0), 10, 0.6, 2, 1.2, 0, 1);
  }

  // ------------------------------------------------------------ events
  /** pop of spray or sparks at a point, mixed colours allowed through n */
  burst(x, y, z, color, n = 18) {
    const k0 = Math.max(1, Math.round(n * this.mul));
    for (let k = 0; k < k0; k++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2, s = 3 + Math.random() * 6;
      this.add.emit([x, y, z], [Math.cos(a) * s, 2 + Math.random() * 6 * e, Math.sin(a) * s], 0.45 + Math.random() * 0.3, 0.62, 0.08,
        this.rgba(color, 1), this.rgba(color, 0), 8, 0.9, 2, k & 1 ? 0.8 : 0, 0.3);
    }
  }
  /** debris chunks from a collision or an explosion */
  debris(x, y, z, color, n = 10) {
    for (let k = 0; k < n; k++) {
      if (!this.go()) continue;
      const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 7;
      this.solid.emit([x, y, z], [Math.cos(a) * s, 3 + Math.random() * 6, Math.sin(a) * s], 0.9 + Math.random() * 0.6,
        0.14 + Math.random() * 0.18, 0.12, this.rgba(color, 1), this.rgba(color, 1), 16, 0.4, -1, 0, 0.2, 1);
    }
  }
  /** shock ring on the ground (instanced, one draw) */
  shockwave(x, z, r1 = 9, life = 0.5, color = '#ffd9a0') { this.rings.add(x, 0.12, z, r1, life, color); }
  /** long-lived smoke column that drifts with the wind (driven from update) */
  column(x, z, dur = 4.5, amt = 1) { if (this.columns.length < 4) this.columns.push({ x, z, t: 0, dur, amt, acc: 0 }); }
  /** falling leaves / confetti */
  leaves(x, y, z, colors = ['#7a9a3a', '#b5862a', '#6b4a26']) {
    if (!this.go(0.4)) return;
    this.solid.emit([x + this.rand(3), y, z + this.rand(3)], [this.rand(1), -0.4, this.rand(1)], 5 + Math.random() * 3, 0.2, 0.18,
      this.rgba(colors[(Math.random() * colors.length) | 0], 1), this.rgba(colors[0], 0.9), 0.9, 1.4, 1, 0, 0.7);
  }
  confetti(x, y, z, n = 60) {
    const cols = ['#ff4fa8', '#ffd21f', '#46ffe0', '#7dd3ff', '#9d7bff', '#5dff9a'];
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 7;
      this.solid.emit([x, y, z], [Math.cos(a) * s, 6 + Math.random() * 9, Math.sin(a) * s], 2.8 + Math.random() * 2.2, 0.22, 0.2,
        this.rgba(cols[k % cols.length], 1), this.rgba(cols[k % cols.length], 0.6), 4, 1.6, 1, 0, 0.5, 1);
    }
  }
  explosion(x, z) {
    const m = this.mul;
    // fireball: hot HDR puffs that cool from orange to black smoke (additive dark = invisible)
    for (let k = 0; k < Math.round(16 * m); k++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 5;
      this.add.emit([x + this.rand(0.8), 0.9, z + this.rand(0.8)], [Math.cos(a) * s, 1.5 + Math.random() * 3, Math.sin(a) * s], 0.5 + Math.random() * 0.4,
        2.4, 4.6, this.rgba('#ffb040', 0.85), this.rgba('#ff3a0a', 0), 0, 3, 1, 0, 0.4);
    }
    for (let k = 0; k < Math.round(40 * m); k++) {
      const a = Math.random() * Math.PI * 2, s = 4 + Math.random() * 13;
      this.add.emit([x, 0.6, z], [Math.cos(a) * s, 3 + Math.random() * 8, Math.sin(a) * s], 0.4 + Math.random() * 0.5, 1.2, 0.2,
        this.rgba(k % 3 ? '#ffb02e' : '#fff3b0', 1), this.rgba('#ff3a0a', 0), 9, 1.4, 2, 2.4, 0, 1);
    }
    for (let k = 0; k < Math.round(22 * m); k++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6;
      this.smoke.emit([x, 0.7, z], [Math.cos(a) * s, 2 + Math.random() * 4, Math.sin(a) * s], 1.1 + Math.random() * 0.8, 2.2, 6.5,
        this.rgba('#3a3a40', 0.7), this.rgba('#18181c', 0), 0, 1.6, -1, 0, 0.8);
    }
    this.debris(x, 0.8, z, '#2a2420', Math.round(12 * m));
    this.shockwave(x, z, 10, 0.5);
    this.column(x, z, 5, 1);
  }
  /** big blast (rocket / shot-fx blast): explosion plus an extra fireball and a taller column */
  blast(x, y, z, r = 8) {
    this.explosion(x, z);
    for (let k = 0; k < Math.round(20 * this.mul); k++) {
      const a = Math.random() * Math.PI * 2, el = Math.random() * 1.2, s = (3 + Math.random() * r) * 1.1;
      this.add.emit([x, y || 1, z], [Math.cos(a) * s, 2 + Math.random() * 9 * el + 3, Math.sin(a) * s], 0.5 + Math.random() * 0.5, 1.8, 0.2,
        this.rgba(k % 2 ? '#ffd27a' : '#ff8a2e', 1), this.rgba('#ff3a0a', 0), 9, 1.2, 2, 1.6, 0, 1);
    }
    this.add.emit([x, y || 1, z], [0, 0, 0], 0.18, 2 + r * 0.45, 0.5, this.rgba('#fff4c8', 1), this.rgba('#ffb02e', 0), 0, 0, 1);   // flash
    this.shockwave(x, z, r * 1.4, 0.6, '#ffe6b0');
    this.column(x, z, 7, 1.4);
  }

  // ------------------------------------------------------------ frame
  /** env: { sun, hemi } from the world (sets the light tint on smoke); wind {x,z} optional */
  update(dt, t = 0, env = null) {
    this.t = t; this.shared.uTime.value = t;
    if (env) this._light(env);
    if (env?.wind) { this.wind.x = env.wind.x; this.wind.z = env.wind.z; }
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const c = this.columns[i]; c.t += dt;
      if (c.t >= c.dur) { this.columns.splice(i, 1); continue; }
      c.acc += dt * 26 * c.amt * this.mul;
      while (c.acc >= 1) {
        c.acc -= 1;
        const up = 1.8 + Math.random() * 1.4;
        this.smoke.emit([c.x + this.rand(1.2), 0.8, c.z + this.rand(1.2)], [this.wind.x * 0.6 + this.rand(0.8), up, this.wind.z * 0.6 + this.rand(0.8)],
          3.2 + Math.random() * 1.8, 1.6, 6.2, this.rgba('#4a4a52', 0.55), this.rgba('#2a2a30', 0), 0, 0.5, -1, 0, 0.7);
      }
    }
    this.smoke.update(dt); this.add.update(dt); this.solid.update(dt);
    this.rings.update(dt);
  }
  _light(env) {
    const L = this._litS, s = env.sun, h = env.hemi;
    let r = 0.45, g = 0.45, b = 0.5;
    if (s) { const k = (s.intensity || 0) / 2.6; r += s.color.r * k * 0.8; g += s.color.g * k * 0.8; b += s.color.b * k * 0.8; }
    if (h) { const k = (h.intensity || 0) / 1.2 * 0.5; r += h.color.r * k; g += h.color.g * k; b += h.color.b * k; }
    const cl = (x) => Math.min(1.25, Math.max(0.12, x));
    L.set(cl(r), cl(g), cl(b));
    this.shared.uLit.value.lerp(L, 0.1);
  }
}

// ------------------------------------------------------------ shock rings (one instanced mesh)
class ShockRings {
  constructor(cap) {
    this.cap = cap; this.slots = [];
    for (let i = 0; i < cap; i++) this.slots.push({ live: false, x: 0, y: 0, z: 0, r1: 1, t: 0, life: 1, c: new THREE.Color() });
    const geo = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, color: 0xffffff }), cap);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const z = new THREE.Color(0, 0, 0); for (let i = 0; i < cap; i++) this.mesh.setColorAt(i, z);
    this._m = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.mesh.count = cap; this._col = new THREE.Color();
  }
  add(x, y, z, r1, life, hex) {
    let s = this.slots.find((o) => !o.live) || this.slots.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    s.live = true; s.x = x; s.y = y; s.z = z; s.r1 = r1; s.t = 0; s.life = life; s.c.set(hex);
    s.c.multiplyScalar(1.6);   // HDR ring: blooms gently
  }
  update(dt) {
    const m = this._m, p = this._p, q = this._q, sc = this._s, col = this._col;
    for (let i = 0; i < this.cap; i++) {
      const s = this.slots[i];
      if (!s.live) { this.mesh.setMatrixAt(i, this._zero); continue; }
      s.t += dt;
      const u = s.t / s.life;
      if (u >= 1) { s.live = false; this.mesh.setMatrixAt(i, this._zero); this.mesh.setColorAt(i, col.setRGB(0, 0, 0)); continue; }
      const r = s.r1 * (1 - Math.pow(1 - u, 3));
      p.set(s.x, s.y, s.z); q.identity(); sc.set(r, 1, r);
      m.compose(p, q, sc); this.mesh.setMatrixAt(i, m);
      const f = (1 - u) * (1 - u);
      this.mesh.setColorAt(i, col.copy(s.c).multiplyScalar(f));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class SkidMarks {
  constructor(parent, max = 900) {
    this.max = max; this.head = 0;
    this.pos = new Float32Array(max * 4 * 3); this.col = new Float32Array(max * 4 * 4);
    const idx = [];
    for (let i = 0; i < max; i++) { const b = i * 4; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    const g = new THREE.BufferGeometry();
    this.gp = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.gc = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.gp); g.setAttribute('color', this.gc); g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, fog: true });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    parent.add(this.mesh);
    this.last = new Map();
  }
  segment(key, x, z, hx, hz, width, alpha) {
    // hx,hz: unit heading; the quad spans width across the perpendicular
    const prev = this.last.get(key);
    const px = -hz * width * 0.5, pz = hx * width * 0.5;
    if (!prev || Math.hypot(prev.x - x, prev.z - z) > 6) { this.last.set(key, { x, z, px, pz }); return; }
    if (Math.hypot(prev.x - x, prev.z - z) < 0.45) return;
    const i = this.head; this.head = (this.head + 1) % this.max;
    const o = i * 12, y = 0.045;
    this.pos.set([prev.x - prev.px, y, prev.z - prev.pz, prev.x + prev.px, y, prev.z + prev.pz, x - px, y, z - pz, x + px, y, z + pz], o);
    const c = i * 16;
    for (let k = 0; k < 4; k++) { this.col[c + k * 4] = 0.04; this.col[c + k * 4 + 1] = 0.04; this.col[c + k * 4 + 2] = 0.05; this.col[c + k * 4 + 3] = alpha; }
    this.gp.needsUpdate = this.gc.needsUpdate = true;
    this.last.set(key, { x, z, px, pz });
  }
  breakLine(key) { this.last.delete(key); }
  clear() { this.col.fill(0); this.pos.fill(0); this.gp.needsUpdate = this.gc.needsUpdate = true; this.last.clear(); this.head = 0; }
}
