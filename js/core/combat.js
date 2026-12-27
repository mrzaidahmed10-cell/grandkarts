// Combat layer: mounted weapons, health, kills and the game modes built on them.
// Pure logic (no rendering). Race owns one Combat instance when the mode is a combat mode; everything is deterministic
// given the race rng, and runs at the fixed 1/60 step. Player aim arrives through race.input (fire, zoom, aim direction).
import { clamp, wrapPi } from './util.js';

// All weapons are mounted on the roof and aimed with the camera crosshair ("as if held in a hand").
export const WEAPONS = [
  { id: 'gatling', name: 'Gatling Turret', kind: 'hit', dmg: 5.5, rof: 0.07, pellets: 1, spread: 0.03, range: 130, mag: 90, reload: 1.7, auto: true, color: '#ffd24a', zoom: 0, desc: 'Fast, steady stream. Great all-rounder.' },
  { id: 'shotgun', name: 'Scatter Cannon', kind: 'hit', dmg: 7.5, rof: 0.85, pellets: 9, spread: 0.085, range: 42, mag: 6, reload: 2.1, auto: true, color: '#ff9a3d', zoom: 0, desc: 'Devastating up close.' },
  { id: 'sniper', name: 'Longshot Rifle', kind: 'hit', dmg: 72, rof: 1.25, pellets: 1, spread: 0.0, range: 420, mag: 5, reload: 2.5, auto: false, color: '#7fe9ff', zoom: 22, desc: 'Hold zoom, one clean shot.' },
  { id: 'rpg', name: 'Rocket Launcher', kind: 'rocket', dmg: 88, splash: 10.5, speed: 70, rof: 1.8, pellets: 1, spread: 0.0, range: 260, mag: 3, reload: 3.2, auto: false, color: '#ff5a3a', zoom: 0, desc: 'Big splash damage. Leads moving targets.' },
];
export const MAX_HP = 100;

export const COMBAT_MODES = {
  dm: { id: 'dm', name: 'Deathmatch', tag: 'FREE FOR ALL', desc: 'Everyone for themselves. First to the kill target wins.', target: 15, time: 300, respawn: 3, teams: false, unit: 'kills' },
  tdm: { id: 'tdm', name: 'Team Deathmatch', tag: '2 TEAMS', desc: 'Red vs Blue. Team kills add up; no friendly fire.', target: 25, time: 360, respawn: 3, teams: true, unit: 'kills' },
  lms: { id: 'lms', name: 'Last Kart Standing', tag: 'SURVIVAL', desc: 'Two lives each. Last one alive wins.', lives: 2, time: 420, respawn: 3.5, teams: false, unit: 'lives' },
  koth: { id: 'koth', name: 'King of the Hill', tag: 'CONTROL', desc: 'Hold the glowing zone alone to score. It moves every 40 s.', target: 75, time: 360, respawn: 3, teams: false, unit: 'seconds' },
  gunrace: { id: 'gunrace', name: 'Gun Race', tag: 'ARMED RACE', desc: 'A normal race, but everybody is armed. Wreck the leaders.', race: true, respawn: 2.5, teams: false, unit: 'laps' },
};
export const isCombatMode = (m) => !!COMBAT_MODES[m];

const FIRE_DY = 1.85;      // muzzle height above the kart origin
const HIT_R = 1.75;        // hit sphere radius (around the kart's middle)

export class Combat {
  constructor(race, opts = {}) {
    this.race = race; this.def = COMBAT_MODES[race.mode]; this.mode = race.mode;
    this.target = opts.target ?? this.def.target ?? 0;
    this.timeLimit = opts.timeLimit ?? this.def.time ?? 0;
    this.shots = []; this.feed = []; this.zone = null; this.done = false; this.winnerId = null;
    this.teamScore = [0, 0]; this.nextId = 1;
    race.karts.forEach((k, i) => {
      k.hp = MAX_HP; k.dead = false; k.respawnT = 0; k.kills = 0; k.deaths = 0; k.score = 0; k.dmgDealt = 0;
      k.lives = this.def.lives || 0; k.wpn = 0; k.ammo = WEAPONS.map((w) => w.mag); k.reloadT = 0; k.fireCd = 0;
      k.team = this.def.teams ? (k.team ?? i % 2) : -1; k.aimYaw = k.h; k.aimPitch = 0; k.zoomed = false; k.lastHitBy = null; k.lastHitT = -9;
      k.aiTarget = null; k.aiTargetT = 0; k.aiLock = 0; k.hillT = 0;
      k.prevCombat = { next: false, prev: false, slot: -1 };
    });
    if (this.mode === 'koth') this.moveZone(true);
    this.hillMoveAt = 40;
  }

  get timeLeft() { return this.timeLimit ? Math.max(0, this.timeLimit - Math.max(0, this.race.time)) : 0; }
  push(text, team = -1) { this.feed.push({ text, t: this.race.time, team }); if (this.feed.length > 6) this.feed.shift(); }

  // ------------------------------------------------------------------ main step
  step(dt) {
    const R = this.race;
    if (R.state === 'countdown' || this.done) return;
    for (const k of R.karts) {
      if (k.remote) continue;
      k.fireCd = Math.max(0, k.fireCd - dt);
      if (k.reloadT > 0) { k.reloadT -= dt; if (k.reloadT <= 0) { k.ammo[k.wpn] = WEAPONS[k.wpn].mag; R.emit('reloaded', { id: k.id }); } }
      if (k.dead) {
        k.respawnT -= dt;
        if (k.respawnT <= 0 && (!this.def.lives || k.lives > 0)) this.respawnKart(k);
        continue;
      }
      let a;
      if (k.isPlayer && !k.auto) a = this.playerAim(k);
      else a = this.botAim(k, dt);
      this.handleWeapon(k, a, dt);
    }
    this.stepShots(dt);
    if (this.mode === 'koth') this.stepHill(dt);
    this.checkEnd();
  }

  playerAim(k) {
    const inp = this.race.input, A = inp.aim;
    const o = k.prevCombat;
    if (inp.wpnNext && !o.next) this.switchWeapon(k, 1);
    if (inp.wpnPrev && !o.prev) this.switchWeapon(k, -1);
    if (inp.wpnSlot >= 0 && inp.wpnSlot !== o.slot && inp.wpnSlot < WEAPONS.length) this.setWeapon(k, inp.wpnSlot);
    o.next = !!inp.wpnNext; o.prev = !!inp.wpnPrev; o.slot = inp.wpnSlot ?? -1;
    k.zoomed = !!inp.zoom && WEAPONS[k.wpn].zoom > 0;
    const d = A || { x: Math.sin(k.h), y: 0, z: Math.cos(k.h) };
    return { fire: !!inp.fire, dx: d.x, dy: d.y, dz: d.z };
  }

  setWeapon(k, i) { if (i === k.wpn) return; k.wpn = i; k.reloadT = 0; k.fireCd = Math.max(k.fireCd, 0.25); this.race.emit('weapon', { id: k.id, wpn: i }); }
  switchWeapon(k, dir) { this.setWeapon(k, (k.wpn + dir + WEAPONS.length) % WEAPONS.length); }

  handleWeapon(k, a, dt) {
    const W = WEAPONS[k.wpn];
    const len = Math.hypot(a.dx, a.dy, a.dz) || 1; const dx = a.dx / len, dy = a.dy / len, dz = a.dz / len;
    k.aimYaw = Math.atan2(dx, dz); k.aimPitch = Math.asin(clamp(dy, -1, 1));
    if (!a.fire || k.fireCd > 0 || k.reloadT > 0 || k.finished) return;
    if (k.ammo[k.wpn] <= 0) { k.reloadT = W.reload; this.race.emit('reload', { id: k.id, wpn: k.wpn }); return; }
    k.ammo[k.wpn]--; k.fireCd = W.rof;
    if (k.ammo[k.wpn] <= 0) { k.reloadT = W.reload; this.race.emit('reload', { id: k.id, wpn: k.wpn }); }
    k.invulnT = Math.min(k.invulnT, 0.3);   // shooting ends spawn protection
    const ox = k.x + dx * 1.5, oy = FIRE_DY + (k.y || 0) + dy * 1.5, oz = k.z + dz * 1.5;
    const spread = k.zoomed ? 0 : W.spread;
    if (W.kind === 'rocket') {
      const sp = k.speed > 0 ? 0 : 0;
      this.shots.push({ id: this.nextId++, type: 'rocket', owner: k.id, team: k.team, x: ox, y: oy, z: oz, vx: dx * W.speed + k.vx * 0.5, vy: dy * W.speed, vz: dz * W.speed + k.vz * 0.5, age: 0, life: W.range / W.speed, w: k.wpn });
      this.race.emit('shot', { id: k.id, wpn: k.wpn, ox, oy, oz, dx, dy, dz, len: 0, rocket: true });
      void sp;
      return;
    }
    for (let p = 0; p < W.pellets; p++) {
      let px = dx, py = dy, pz = dz;
      if (spread > 0) { const r = this.race.rnd; px += (r() - 0.5) * 2 * spread; py += (r() - 0.5) * 2 * spread; pz += (r() - 0.5) * 2 * spread; const l = Math.hypot(px, py, pz); px /= l; py /= l; pz /= l; }
      const hit = this.rayKart(k, ox, oy, oz, px, py, pz, W.range);
      let tlen = W.range;
      if (py < -0.0005) tlen = Math.min(tlen, -oy / py);   // ground stops the round
      if (hit && hit.t < tlen) {
        tlen = hit.t;
        this.damage(hit.k, W.dmg, k, W.id, { x: px, z: pz, imp: W.id === 'sniper' ? 7 : W.id === 'shotgun' ? 1.2 : 0.35 });
      }
      this.race.emit('shot', { id: k.id, wpn: k.wpn, ox, oy, oz, dx: px, dy: py, dz: pz, len: tlen, hit: !!hit, first: p === 0 });
    }
  }

  // ray vs. enemy kart spheres; returns the nearest { k, t }
  rayKart(shooter, ox, oy, oz, dx, dy, dz, range) {
    let best = null;
    for (const o of this.race.karts) {
      if (o === shooter || o.dead || o.out || o.finished && !this.def.race) continue;
      if (shooter.team >= 0 && o.team === shooter.team) continue;
      const cx = o.x - ox, cy = 0.9 + (o.y || 0) - oy, cz = o.z - oz;
      const t0 = cx * dx + cy * dy + cz * dz; if (t0 < 0 || t0 > range) continue;
      const d2 = cx * cx + cy * cy + cz * cz - t0 * t0, r = HIT_R + (o.P.radius ? o.P.radius * 0.15 : 0);
      if (d2 > r * r) continue;
      const t = t0 - Math.sqrt(r * r - d2);
      if (!best || t < best.t) best = { k: o, t: Math.max(0, t) };
    }
    return best;
  }

  stepShots(dt) {
    const R = this.race;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], sub = 2, h = dt / sub; let boom = false;
      for (let j = 0; j < sub && !boom; j++) {
        s.vy -= 3.5 * h; s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h; s.age += h;
        if (s.y <= 0.15) boom = true;
        else for (const o of R.karts) {
          if (o.dead || o.out || (s.age < 0.18 && o.id === s.owner)) continue;
          if (s.team >= 0 && o.team === s.team) continue;
          if ((o.x - s.x) ** 2 + (0.9 + (o.y || 0) - s.y) ** 2 + (o.z - s.z) ** 2 < (HIT_R + 0.3) ** 2) { boom = true; break; }
        }
        if (s.age > s.life) boom = true;
      }
      if (boom) { this.explode(s); this.shots.splice(i, 1); }
    }
  }

  explode(s) {
    const R = this.race, W = WEAPONS[s.w], owner = R.kartById(s.owner);
    R.emit('explosion', { x: s.x, y: Math.max(0.3, s.y), z: s.z, big: true, r: W.splash });
    for (const o of R.karts) {
      if (o.dead || o.out) continue;
      if (s.team >= 0 && o.team === s.team && o.id !== s.owner) continue;
      const d = Math.hypot(o.x - s.x, 0.9 - s.y, o.z - s.z);
      if (d > W.splash) continue;
      const f = 1 - d / W.splash, nx = (o.x - s.x) / (d || 1), nz = (o.z - s.z) / (d || 1);
      const self = o.id === s.owner;
      this.damage(o, W.dmg * (0.25 + 0.75 * f) * (self ? 0.35 : 1), owner || null, W.id, { x: nx, z: nz, imp: 3 + 16 * f });
    }
  }

  // ------------------------------------------------------------------ damage / death
  damage(v, amt, from, weapon, push) {
    const R = this.race;
    if (v.dead || v.out || v.invulnT > 0 || this.done) return false;
    if (v.shieldT > 0) { v.shieldT = 0; v.invulnT = 0.6; R.emit('shield-pop', { id: v.id }); return false; }
    v.hp -= amt; v.lastHitBy = from ? from.id : null; v.lastHitT = R.time;
    if (from && from !== v) from.dmgDealt += amt;
    if (push) { v.vx += push.x * push.imp; v.vz += push.z * push.imp; if (push.imp > 8) R.hitKart(v, 'seeker'); }
    R.emit('dmg', { to: v.id, from: from ? from.id : null, amt, weapon, x: v.x, y: 1.3 + (v.y || 0), z: v.z, dirx: push ? push.x : 0, dirz: push ? push.z : 0 });
    if (v.hp <= 0) this.kill(v, from, weapon);
    return true;
  }

  kill(v, from, weapon) {
    const R = this.race;
    v.hp = 0; v.dead = true; v.out = true; v.deaths++; v.respawnT = this.def.respawn || 3; v.zoomed = false;
    v.vx = v.vz = 0; v.speed = 0;
    const self = !from || from === v;
    if (!self) { from.kills++; from.score++; if (from.team >= 0) this.teamScore[from.team]++; }
    else if (this.mode === 'dm' || this.mode === 'tdm') { v.score = Math.max(0, v.score - 0); }
    if (this.def.lives) { v.lives--; if (v.lives <= 0) { v.outAt = R.time; } }
    const W = weapon ? WEAPONS.find((w) => w.id === weapon) : null;
    this.push(self ? `${v.name} wiped out` : `${from.name}  ▸  ${v.name}`, from ? from.team : -1);
    R.emit('kill', { killer: self ? null : from.id, victim: v.id, weapon: W ? W.id : null, x: v.x, z: v.z });
    R.emit('explosion', { x: v.x, y: 1, z: v.z, big: true, r: 6, death: true });
  }

  spawnPoint(k) {
    const R = this.race, T = R.track; let best = null, bestD = -1;
    for (let n = 0; n < 8; n++) {
      const idx = Math.floor(R.rnd() * T.N), lane = (R.rnd() - 0.5) * 1.4 * (T.def?.width ?? 24) * 0.4;
      const p = T.pointAt(idx, lane);
      let d = 1e9; for (const o of R.karts) if (o !== k && !o.dead) d = Math.min(d, Math.hypot(o.x - p.x, o.z - p.z));
      if (d > bestD) { bestD = d; best = { idx, lane, p }; }
    }
    return best;
  }

  respawnKart(k) {
    const R = this.race, T = R.track;
    if (this.def.race) { R.respawn(k); k.hp = MAX_HP; k.dead = false; k.out = false; k.invulnT = 2.5; k.ammo = WEAPONS.map((w) => w.mag); k.reloadT = 0; return; }
    const s = this.spawnPoint(k); if (!s) return;
    k.x = s.p.x; k.z = s.p.z; k.h = s.p.h; k.vx = k.vz = 0; k.speed = 0; k.steer = 0; k.yaw = 0; k.slip = 0; k.off = s.lane; k.idx = s.idx; k.lastF = s.idx; k.stuckT = 0; k.wrongT = 0;
    k.spinT = 0; k.spinAng = 0; k.boostT = 0; k.boostPow = 0; k.air = false; k.y = 0; k.vy = 0; k.flipP = k.flipR = 0;
    R.endDriftSilently(k);
    k.hp = MAX_HP; k.dead = false; k.out = false; k.invulnT = 2.5; k.ammo = WEAPONS.map((w) => w.mag); k.reloadT = 0; k.fireCd = 0.4; k.aiTarget = null;
    R.emit('respawn', { id: k.id });
  }

  heal(k, amt) {
    if (k.dead) return false;
    const was = k.hp; k.hp = Math.min(MAX_HP, k.hp + amt); k.ammo = WEAPONS.map((w, i) => Math.max(k.ammo[i], Math.ceil(w.mag * 0.6)));
    this.race.emit('heal', { id: k.id, amt: k.hp - was });
    return true;
  }

  // ------------------------------------------------------------------ King of the Hill
  moveZone(first) {
    const R = this.race, T = R.track, idx = Math.floor(R.rnd() * T.N), p = T.pointAt(idx, 0);
    this.zone = { x: p.x, z: p.z, r: 20, idx };
    if (!first) { this.push('The hill has moved!'); R.emit('hill-move', { x: p.x, z: p.z }); }
  }
  stepHill(dt) {
    const R = this.race, Z = this.zone; if (!Z) return;
    if (R.time > this.hillMoveAt) { this.moveZone(false); this.hillMoveAt = R.time + 40; }
    const inside = R.karts.filter((k) => !k.dead && !k.out && Math.hypot(k.x - Z.x, k.z - Z.z) < Z.r);
    Z.holder = inside.length === 1 ? inside[0].id : null; Z.contested = inside.length > 1;
    if (inside.length === 1) { const k = inside[0]; k.hillT += dt; k.score = Math.floor(k.hillT); }
  }

  // ------------------------------------------------------------------ bots
  botAim(k, dt) {
    const R = this.race, W = WEAPONS[k.wpn], sk = k.skill ?? 0.5;
    k.aiTargetT -= dt;
    let tgt = k.aiTarget ? R.kartById(k.aiTarget) : null;
    if (!tgt || tgt.dead || k.aiTargetT <= 0) {
      let best = null, bs = 1e9;
      for (const o of R.karts) {
        if (o === k || o.dead || o.out || (k.team >= 0 && o.team === k.team)) continue;
        let d = Math.hypot(o.x - k.x, o.z - k.z);
        if (this.mode === 'koth' && this.zone) d = Math.hypot(o.x - this.zone.x, o.z - this.zone.z) * 0.5 + d * 0.5;
        if (this.mode === 'gunrace') d += (o.rank > k.rank ? 60 : 0);   // chase whoever is ahead
        d *= 0.7 + R.rnd() * 0.6;
        if (d < bs) { bs = d; best = o; }
      }
      tgt = best; k.aiTarget = tgt ? tgt.id : null; k.aiTargetT = 1.2 + R.rnd() * 1.6; k.aiLock = 0;
    }
    if (!tgt) return { fire: false, dx: Math.sin(k.h), dy: 0, dz: Math.cos(k.h) };
    const dist = Math.hypot(tgt.x - k.x, tgt.z - k.z);
    // weapon choice by range
    const want = dist > 95 && k.ammo[2] > 0 ? 2 : dist > 28 && k.ammo[3] > 0 && sk > 0.25 ? 3 : dist < 17 && k.ammo[1] > 0 ? 1 : k.ammo[0] > 0 ? 0 : k.ammo[1] > 0 ? 1 : k.ammo[3] > 0 ? 3 : 0;
    if (want !== k.wpn && k.fireCd <= 0) this.setWeapon(k, want);
    const Wn = WEAPONS[k.wpn], pv = Wn.kind === 'rocket' ? Wn.speed : Wn.id === 'sniper' ? 600 : 220, tt = dist / pv;
    const px = tgt.x + tgt.vx * tt * 0.9, pz = tgt.z + tgt.vz * tt * 0.9, py = 0.9;
    let dx = px - k.x, dz = pz - k.z, dy = py - FIRE_DY - (k.y || 0);
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const err = (1 - sk) * 0.07 + 0.012, t = R.time;
    dx += Math.sin(t * 3.1 + k.slot) * err; dz += Math.cos(t * 2.7 + k.slot * 2) * err; dy += Math.sin(t * 2.2) * err * 0.5;
    k.aiLock += dt;
    const inRange = dist < Wn.range * 0.8;
    return { fire: inRange && k.aiLock > 0.35 + (1 - sk) * 0.5, dx, dy, dz };
  }

  /** Bots in combat modes: steer toward their target instead of the racing line (unless near a wall or racing). */
  aiDrive(k, base) {
    if (this.def.race || k.dead) return base;
    const R = this.race, tgt = k.aiTarget ? R.kartById(k.aiTarget) : null;
    if (this.mode === 'koth' && this.zone && (!tgt || Math.hypot(tgt.x - k.x, tgt.z - k.z) > 55)) return this.driveTo(k, base, this.zone.x, this.zone.z, 6);
    if (!tgt || tgt.dead) return base;
    const dist = Math.hypot(tgt.x - k.x, tgt.z - k.z);
    if (dist > 150) return base;
    return this.driveTo(k, base, tgt.x, tgt.z, dist < 22 ? -1 : 24);
  }
  driveTo(k, base, tx, tz, keep) {
    const T = this.race.track, half = (T.def?.width ?? 24) * 0.5;
    if (Math.abs(k.off) > half * 0.82 || k.surface === 'off' || k.stuckT > 0.6) return base;   // near a wall: trust the racing line
    const err = wrapPi(Math.atan2(tx - k.x, tz - k.z) - k.h);
    const dist = Math.hypot(tx - k.x, tz - k.z);
    let steer = clamp(-err * 2.0, -1, 1);
    if (keep < 0) steer = clamp(-(err + 1.3 * Math.sign(Math.sin(this.race.time * 0.7 + k.slot) || 1)) * 1.4, -1, 1);   // strafe when too close
    const thr = dist > keep + 8 ? 1 : 0.55, drift = Math.abs(err) > 0.7 && k.speed > 30;
    return { ...base, steer, throttle: thr, brake: 0, drift };
  }

  // ------------------------------------------------------------------ end conditions
  checkEnd() {
    const R = this.race; if (this.done || this.def.race) return;
    const alive = R.karts.filter((k) => !k.dead || k.respawnT > 0 && (!this.def.lives || k.lives > 0));
    let over = false;
    const top = (key) => Math.max(...R.karts.map(key));
    if (this.mode === 'dm' && top((k) => k.kills) >= this.target) over = true;
    if (this.mode === 'tdm' && Math.max(...this.teamScore) >= this.target) over = true;
    if (this.mode === 'koth' && top((k) => k.hillT) >= this.target) over = true;
    if (this.mode === 'lms' && R.karts.filter((k) => k.lives > 0).length <= 1) over = true;
    if (this.timeLimit && R.time >= this.timeLimit) over = true;
    void alive;
    if (over) this.finish();
  }

  scoreOf(k) { return this.mode === 'koth' ? k.hillT : this.mode === 'lms' ? k.lives * 1000 + k.kills : this.mode === 'tdm' ? this.teamScore[k.team] * 1000 + k.kills : k.kills; }

  finish() {
    const R = this.race; this.done = true;
    const order = [...R.karts].sort((a, b) => this.scoreOf(b) - this.scoreOf(a) || a.deaths - b.deaths);
    order.forEach((k, i) => { k.out = false; k.dead = false; k.finished = true; k.finishTime = R.time + i * 0.001; k.rank = i + 1; k.auto = true; });
    this.winnerId = order[0].id; order[0].winner = true;
    R.emit('combat-end', { winner: order[0].id, team: order[0].team });
    R.emit('finish', { id: order[0].id, time: R.time });
  }

  /** Sorted scoreboard rows for the HUD / results. */
  board() {
    const R = this.race;
    return [...R.karts].sort((a, b) => (b.finished && a.finished ? a.rank - b.rank : this.scoreOf(b) - this.scoreOf(a) || a.deaths - b.deaths))
      .map((k) => ({ id: k.id, name: k.name, isPlayer: !!k.isPlayer, team: k.team, kills: k.kills, deaths: k.deaths, score: this.mode === 'koth' ? Math.floor(k.hillT) : this.mode === 'lms' ? k.lives : k.kills, dead: !!k.dead, color: k.color }));
  }
}
