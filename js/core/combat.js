// Combat layer: mounted weapons, health, kills and the game modes built on them.
// Pure logic (no rendering). Race owns one Combat instance when the mode is a combat mode; everything is deterministic
// given the race rng, and runs at the fixed 1/60 step. Player aim arrives through race.input (fire, zoom, aim direction).
import { clamp, wrapPi } from './util.js';

// All weapons are mounted on the roof and aimed with the camera crosshair ("as if held in a hand").
// kind: hit (hitscan pellets) · rocket · proj (slow bolt) · lob (bouncing grenade) · missile (homing) · disc (boomerang)
//       rail (charge, pierces every kart in line) · arc (chain lightning) · mine (static trap)
// Optional fields: burst (rounds per trigger) + gap (s between rounds) · spin (spin-up s) · charge (s to full) · g (gravity, default 3.5)
//   · bounce · fuse · imp (knockback) · slow {f,t} · burn {dps,t} · chain/chainR · arm/life/max (mines) · turn/maxSpeed/lock (missiles)
//   · outT (disc out-flight). band = [near, far] ideal range for bot weapon choice. tier = label shown in the arsenal and HUD.
export const WEAPONS = [
  { id: 'gatling', name: 'Gatling Turret', kind: 'hit', tier: 'SUSTAINED DPS', dmg: 5.5, rof: 0.07, pellets: 1, spread: 0.03, range: 130, mag: 90, reload: 1.7, auto: true, color: '#ffd24a', zoom: 0, band: [0, 110], desc: 'Fast, steady stream. Great all-rounder.' },
  { id: 'shotgun', name: 'Scatter Cannon', kind: 'hit', tier: 'CLOSE BURST', dmg: 7.5, rof: 0.85, pellets: 9, spread: 0.085, range: 42, mag: 6, reload: 2.1, auto: true, color: '#ff9a3d', zoom: 0, imp: 1.2, band: [0, 22], desc: 'Devastating up close.' },
  { id: 'sniper', name: 'Longshot Rifle', kind: 'hit', tier: 'ONE-SHOT SNIPE', dmg: 72, rof: 1.25, pellets: 1, spread: 0, range: 420, mag: 5, reload: 2.5, auto: false, color: '#7fe9ff', zoom: 22, imp: 7, band: [90, 420], desc: 'Hold zoom, one clean shot.' },
  { id: 'rpg', name: 'Rocket Launcher', kind: 'rocket', tier: 'AREA BURST', dmg: 88, splash: 10.5, speed: 70, rof: 1.8, pellets: 1, spread: 0, range: 260, mag: 3, reload: 3.2, auto: false, color: '#ff5a3a', zoom: 0, band: [25, 200], desc: 'Big splash damage. Leads moving targets.' },
  { id: 'burst', name: 'Burst Rifle', kind: 'hit', tier: 'SUSTAINED DPS', dmg: 10.5, rof: 0.55, burst: 3, gap: 0.075, pellets: 1, spread: 0.012, range: 150, mag: 36, reload: 1.9, auto: true, color: '#ffe066', zoom: 0, band: [15, 100], desc: 'Three-round bursts. Accurate at medium range.' },
  { id: 'minigun', name: 'Minigun', kind: 'hit', tier: 'HEAVY DPS', dmg: 3.6, rof: 0.075, spin: 1.1, pellets: 1, spread: 0.035, range: 120, mag: 240, reload: 3.6, auto: true, color: '#c6ff4d', zoom: 0, imp: 0.5, band: [0, 70], desc: 'Spins up for a second, then shreds. Slow to start, huge ammo.' },
  { id: 'plasma', name: 'Plasma Rifle', kind: 'proj', tier: 'SUSTAINED DPS', dmg: 16, splash: 3.2, speed: 48, g: 0, rof: 0.2, pellets: 1, spread: 0.004, range: 150, mag: 40, reload: 2.2, auto: true, color: '#b56bff', zoom: 0, band: [20, 140], desc: 'Slow glowing bolts, small splash, no drop.' },
  { id: 'railgun', name: 'Railgun', kind: 'rail', tier: 'ONE-SHOT PIERCE', dmg: 60, charge: 1.3, rof: 1.0, pellets: 1, spread: 0, range: 520, mag: 5, reload: 2.8, auto: false, color: '#ff4fd8', zoom: 24, imp: 6, band: [120, 520], desc: 'Hold to charge, release to pierce every kart in line.' },
  { id: 'flame', name: 'Flamethrower', kind: 'hit', tier: 'CLOSE DPS + BURN', dmg: 1.6, rof: 0.06, pellets: 2, spread: 0.13, range: 17, mag: 160, reload: 2.6, auto: true, color: '#ffb000', zoom: 0, imp: 0.2, burn: { dps: 4, t: 2.2 }, band: [0, 12], desc: 'Short cone. Targets keep burning after you stop.' },
  { id: 'grenade', name: 'Grenade Launcher', kind: 'lob', tier: 'AREA ARC', dmg: 52, splash: 6.5, speed: 36, g: 14, bounce: 2, fuse: 2.4, rof: 0.85, pellets: 1, spread: 0, range: 90, mag: 5, reload: 2.8, auto: false, color: '#c2b280', zoom: 0, band: [18, 90], desc: 'Arcing grenades. Bounce twice, then blow on a 2.4 s fuse.' },
  { id: 'mine', name: 'Mine Layer', kind: 'mine', tier: 'TRAP', dmg: 60, splash: 4.2, arm: 0.9, life: 40, max: 6, rof: 0.9, pellets: 1, spread: 0, range: 0, mag: 5, reload: 3.0, auto: false, color: '#ff3b6b', zoom: 0, band: [7, 16], desc: 'Drops proximity mines behind your kart. Six live at once.' },
  { id: 'missile', name: 'Homing Missiles', kind: 'missile', tier: 'HOMING', dmg: 40, splash: 4.6, speed: 34, maxSpeed: 46, turn: 2.6, lock: 0.22, life: 4.2, g: 0, rof: 0.8, pellets: 1, spread: 0, range: 260, mag: 6, reload: 3.0, auto: true, color: '#7dffa0', zoom: 0, band: [25, 260], desc: 'Locks the kart nearest your crosshair and curves after it.' },
  { id: 'tesla', name: 'Arc Tesla', kind: 'arc', tier: 'CHAIN LIGHTNING', dmg: 17, chain: 3, chainR: 20, rof: 0.6, pellets: 1, spread: 0, range: 70, mag: 30, reload: 2.2, auto: true, color: '#3d7bff', zoom: 0, band: [0, 40], desc: 'Lightning jumps to up to three more karts near the first hit.' },
  { id: 'shock', name: 'Shock Cannon', kind: 'hit', tier: 'CONTROL', dmg: 17, rof: 0.55, pellets: 1, spread: 0.015, range: 110, mag: 12, reload: 2.4, auto: true, color: '#66ffe6', zoom: 0, imp: 9, slow: { f: 0.55, t: 1.6 }, band: [10, 70], desc: 'Heavy knockback. Slows the target for a moment.' },
  { id: 'disc', name: 'Boomerang Disc', kind: 'disc', tier: 'SUSTAINED DPS', dmg: 24, speed: 34, outT: 1.1, life: 3, rof: 0.85, pellets: 1, spread: 0, range: 40, mag: 6, reload: 2.4, auto: true, color: '#e8f0ff', zoom: 0, imp: 0.6, band: [8, 60], desc: 'Flies out, curves back. Hits each kart once each way.' },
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
const GRAVITY = 3.5;       // default projectile gravity
const MINE_TRIGGER = 2.4;  // horizontal distance at which an armed mine goes off
// rough single-target damage per second; used only for bot weapon choice
export const dpsOf = (W) => (W.kind === 'mine' ? 20 : (W.dmg * W.pellets * (W.burst || 1)) / W.rof);

export class Combat {
  constructor(race, opts = {}) {
    this.race = race; this.def = COMBAT_MODES[race.mode]; this.mode = race.mode;
    this.target = opts.target ?? this.def.target ?? 0;
    this.timeLimit = opts.timeLimit ?? this.def.time ?? 0;
    this.shots = []; this.feed = []; this.zone = null; this.done = false; this.winnerId = null;
    this.teamScore = [0, 0]; this.nextId = 1;
    race.karts.forEach((k, i) => {
      k.hp = MAX_HP; k.dead = false; k.respawnT = 0; k.kills = 0; k.deaths = 0; k.score = 0; k.dmgDealt = 0;
      k.lives = this.def.lives || 0; k.wpn = 0; k.fireCd = 0; this.resetGuns(k);
      k.team = this.def.teams ? (k.team ?? i % 2) : -1; k.aimYaw = k.h; k.aimPitch = 0; k.zoomed = false; k.lastHitBy = null; k.lastHitT = -9;
      k.aiTarget = null; k.aiTargetT = 0; k.aiLock = 0; k.hillT = 0; k.wpnPickT = 0;
      k.prevCombat = { next: false, prev: false, slot: -1 };
    });
    if (this.mode === 'koth') this.moveZone(true);
    this.hillMoveAt = 40;
  }

  get timeLeft() { return this.timeLimit ? Math.max(0, this.timeLimit - Math.max(0, this.race.time)) : 0; }
  push(text, team = -1) { this.feed.push({ text, t: this.race.time, team }); if (this.feed.length > 6) this.feed.shift(); }

  /** Ammo and per-weapon state for a fresh kart (spawn, respawn, race respawn). */
  resetGuns(k) {
    k.ammo = WEAPONS.map((w) => w.mag); k.reloadT = 0;
    k.spin = 0; k.charge = 0; k.burstLeft = 0; k.burstCd = 0; k.burnT = 0; k.burnAcc = 0; k.slowT = 0;
  }

  /** Burning (damage over time) and slowed (speed cap) status. */
  statusTick(k, dt) {
    if (k.burnT > 0) {
      k.burnT -= dt; k.burnAcc = (k.burnAcc || 0) + k.burnDps * dt;
      if (k.burnAcc >= 1.5 || k.burnT <= 0) { const amt = k.burnAcc; k.burnAcc = 0; this.damage(k, amt, this.race.kartById(k.burnBy), 'flame', null); }
    }
    if (k.slowT > 0) { k.slowT -= dt; const cap = k.P.vmax * k.slowF; if (Math.abs(k.speed) > cap) k.speed = Math.sign(k.speed) * cap; }
  }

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
      this.statusTick(k, dt);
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

  setWeapon(k, i) {
    if (i === k.wpn) return;
    k.wpn = i; k.reloadT = 0; k.fireCd = Math.max(k.fireCd, 0.25); k.charge = 0; k.burstLeft = 0; k.spin = 0;
    this.race.emit('weapon', { id: k.id, wpn: i });
  }
  switchWeapon(k, dir) { this.setWeapon(k, (k.wpn + dir + WEAPONS.length) % WEAPONS.length); }

  rofOf(k, W) { return W.spin ? W.rof * (1.5 - 0.9 * k.spin) : W.rof; }   // a spun-up minigun fires faster
  startReload(k, W) { k.reloadT = W.reload; this.race.emit('reload', { id: k.id, wpn: k.wpn }); }

  handleWeapon(k, a, dt) {
    const W = WEAPONS[k.wpn];
    const len = Math.hypot(a.dx, a.dy, a.dz) || 1; const dx = a.dx / len, dy = a.dy / len, dz = a.dz / len;
    k.aimYaw = Math.atan2(dx, dz); k.aimPitch = Math.asin(clamp(dy, -1, 1));
    if (k.finished) return;
    const trig = !!a.fire, canFire = k.reloadT <= 0 && k.ammo[k.wpn] > 0;
    if (W.spin) k.spin = clamp(k.spin + (trig && canFire ? dt / W.spin : -dt * 1.6 / W.spin), 0, 1);
    if (k.burstLeft > 0) {                           // a burst keeps going after the trigger lets go
      k.burstCd -= dt;
      if (k.burstCd <= 0) { if (canFire) { k.burstLeft--; k.burstCd = W.gap; this.fire(k, W, dx, dy, dz, 1); } else k.burstLeft = 0; }
      return;
    }
    if (W.charge) {                                  // hold to charge; release (or full charge) to fire
      const ready = canFire && k.fireCd <= 0;
      if (trig && ready && k.charge < 1) { k.charge = Math.min(1, k.charge + dt / W.charge); return; }
      if (k.charge > 0) { const p = k.charge; k.charge = 0; if (ready) this.fire(k, W, dx, dy, dz, 0.45 + 0.55 * p); }
      return;
    }
    if (!trig || k.fireCd > 0 || k.reloadT > 0) return;
    if (k.ammo[k.wpn] <= 0) { this.startReload(k, W); return; }
    if (W.burst) { k.burstLeft = W.burst - 1; k.burstCd = W.gap; k.fireCd = W.rof; }
    this.fire(k, W, dx, dy, dz, 1);
  }

  /** One round leaves the turret. */
  fire(k, W, dx, dy, dz, power) {
    k.ammo[k.wpn]--;
    if (!W.burst) k.fireCd = this.rofOf(k, W);
    if (k.ammo[k.wpn] <= 0) { k.burstLeft = 0; this.startReload(k, W); }
    k.invulnT = Math.min(k.invulnT, 0.3);   // shooting ends spawn protection
    const ox = k.x + dx * 1.5, oy = FIRE_DY + (k.y || 0) + dy * 1.5, oz = k.z + dz * 1.5;
    const base = { id: k.id, wpn: k.wpn, ox, oy, oz, dx, dy, dz };
    switch (W.kind) {
      case 'hit': return this.fireHitscan(k, W, base);
      case 'rail': return this.fireRail(k, W, base, power);
      case 'arc': return this.fireArc(k, W, base);
      case 'mine': return this.dropMine(k, W);
      default: return this.launch(k, W, base);
    }
  }

  fireHitscan(k, W, base) {
    const spread = k.zoomed ? 0 : W.spread * (W.spin ? 1.4 - 0.8 * k.spin : 1);
    for (let p = 0; p < W.pellets; p++) {
      let px = base.dx, py = base.dy, pz = base.dz;
      if (spread > 0) { const r = this.race.rnd; px += (r() - 0.5) * 2 * spread; py += (r() - 0.5) * 2 * spread; pz += (r() - 0.5) * 2 * spread; const l = Math.hypot(px, py, pz); px /= l; py /= l; pz /= l; }
      const hit = this.rayKart(k, base.ox, base.oy, base.oz, px, py, pz, W.range);
      let tlen = W.range;
      if (py < -0.0005) tlen = Math.min(tlen, -base.oy / py);   // ground stops the round
      tlen = Math.min(tlen, this.clipObs(base.ox, base.oy, base.oz, px, py, pz, tlen));
      if (hit && hit.t < tlen) { tlen = hit.t; this.hurt(hit.k, W.dmg, W, k, { x: px, z: pz }); }
      this.race.emit('shot', { ...base, dx: px, dy: py, dz: pz, len: tlen, hit: !!hit, first: p === 0 });
    }
  }

  /** Railgun: every kart on the line takes the hit; the ground stops it. */
  fireRail(k, W, base, power) {
    const dmg = W.dmg * power;
    const hits = this.rayKarts(k, base.ox, base.oy, base.oz, base.dx, base.dy, base.dz, W.range);
    let tlen = W.range;
    if (base.dy < -0.0005) tlen = Math.min(tlen, -base.oy / base.dy);
    let n = 0;
    for (const h of hits) if (h.t < tlen) { n++; this.hurt(h.k, dmg, W, k, { x: base.dx, z: base.dz }); }
    this.race.emit('shot', { ...base, len: tlen, hit: n > 0, first: true, pierce: n, power });
  }

  /** Tesla: the first kart on the line is struck, then lightning jumps to nearby karts. */
  fireArc(k, W, base) {
    const R = this.race, first = this.rayKart(k, base.ox, base.oy, base.oz, base.dx, base.dy, base.dz, W.range);
    const pts = [[base.ox, base.oy, base.oz]], struck = [];
    const at = (o) => [o.x, 1.1 + (o.y || 0), o.z];
    if (first) {
      struck.push(first.k); pts.push(at(first.k));
      this.hurt(first.k, W.dmg, W, k, { x: base.dx, z: base.dz });
      let cur = first.k;
      for (let i = 1; i <= W.chain; i++) {
        let nxt = null, bd = W.chainR;
        for (const o of R.karts) {
          if (o === k || o.dead || o.out || struck.includes(o) || (k.team >= 0 && o.team === k.team)) continue;
          const d = Math.hypot(o.x - cur.x, o.z - cur.z); if (d < bd) { bd = d; nxt = o; }
        }
        if (!nxt) break;
        struck.push(nxt); pts.push(at(nxt));
        this.hurt(nxt, W.dmg * (1 - 0.22 * i), W, k, { x: nxt.x - cur.x, z: nxt.z - cur.z });
        cur = nxt;
      }
    } else pts.push([base.ox + base.dx * W.range * 0.5, base.oy + base.dy * W.range * 0.5, base.oz + base.dz * W.range * 0.5]);
    this.race.emit('shot', { ...base, len: first ? first.t : W.range * 0.5, hit: !!first, first: true, arc: pts });
  }

  /** Mine layer: drops a mine just behind the kart (relative to its heading). Six live at most per kart. */
  dropMine(k, W) {
    const mine = this.shots.filter((s) => s.type === 'mine' && s.owner === k.id);
    if (mine.length >= W.max) this.shots.splice(this.shots.indexOf(mine[0]), 1);
    const bx = k.x - Math.sin(k.h) * 2.4, bz = k.z - Math.cos(k.h) * 2.4;
    this.shots.push({ id: this.nextId++, type: 'mine', owner: k.id, team: k.team, w: k.wpn, x: bx, y: 0.15, z: bz, vx: 0, vy: 0, vz: 0, age: 0, life: W.life, arm: W.arm, armed: false });
    this.race.emit('shot', { id: k.id, wpn: k.wpn, ox: bx, oy: 0.3, oz: bz, dx: 0, dy: -1, dz: 0, len: 0, hit: false, first: true, drop: true });
  }

  /** Projectiles: rockets, plasma bolts, grenades, homing missiles and boomerang discs. */
  launch(k, W, base) {
    const dx = base.dx, dy = base.dy, dz = base.dz;
    const s = {
      id: this.nextId++, type: W.id, owner: k.id, team: k.team, w: k.wpn,
      x: base.ox, y: base.oy, z: base.oz,
      vx: dx * W.speed + k.vx * 0.5, vy: dy * W.speed + (W.kind === 'lob' ? 6 : 0), vz: dz * W.speed + k.vz * 0.5,
      age: 0, life: W.life ?? (W.kind === 'lob' ? W.fuse : W.range / W.speed), spd: W.speed,
      target: W.kind === 'missile' ? this.lockTarget(k, base, W) : null, bounces: W.bounce || 0, hitIds: [], back: false, y0: base.oy,
    };
    this.shots.push(s);
    this.race.emit('shot', { ...base, len: 0, hit: false, first: true, proj: true, rocket: W.kind === 'rocket' });
  }

  /** Missile lock: the enemy closest to the crosshair inside the lock cone. */
  lockTarget(k, base, W) {
    let best = null, bc = Math.cos(W.lock);
    for (const o of this.race.karts) {
      if (o === k || o.dead || o.out || (k.team >= 0 && o.team === k.team)) continue;
      const cx = o.x - base.ox, cy = 0.9 + (o.y || 0) - base.oy, cz = o.z - base.oz, l = Math.hypot(cx, cy, cz) || 1;
      if (l > W.range) continue;
      const c = (cx * base.dx + cy * base.dy + cz * base.dz) / l;
      if (c > bc) { bc = c; best = o.id; }
    }
    return best;
  }

  // ray vs. enemy kart spheres; returns every hit sorted by distance
  /** distance along a ray at which arena cover blocks it (1 m steps) */
  clipObs(ox, oy, oz, dx, dy, dz, len) {
    const T = this.race.track; if (!T.blockedBy) return len;
    for (let t = 1; t < len; t += 1) if (T.blockedBy(ox + dx * t, oz + dz * t, oy + dy * t)) return t;
    return len;
  }
  rayKarts(shooter, ox, oy, oz, dx, dy, dz, range) {
    const out = [];
    for (const o of this.race.karts) {
      if (o === shooter || o.dead || o.out || o.finished && !this.def.race) continue;
      if (shooter.team >= 0 && o.team === shooter.team) continue;
      const cx = o.x - ox, cy = 0.9 + (o.y || 0) - oy, cz = o.z - oz;
      const t0 = cx * dx + cy * dy + cz * dz; if (t0 < 0 || t0 > range) continue;
      const d2 = cx * cx + cy * cy + cz * cz - t0 * t0, r = HIT_R + (o.P.radius ? o.P.radius * 0.15 : 0);
      if (d2 > r * r) continue;
      out.push({ k: o, t: Math.max(0, t0 - Math.sqrt(r * r - d2)) });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  rayKart(shooter, ox, oy, oz, dx, dy, dz, range) { return this.rayKarts(shooter, ox, oy, oz, dx, dy, dz, range)[0] || null; }

  /** One weapon hit: direct damage plus the weapon's status effects (slow, burn). */
  hurt(v, amt, W, from, dir) {
    if (!this.damage(v, amt, from, W.id, { x: dir.x, z: dir.z, imp: W.imp ?? 0.35 })) return;
    if (W.slow) { v.slowT = W.slow.t; v.slowF = W.slow.f; }
    if (W.burn) { v.burnT = W.burn.t; v.burnDps = W.burn.dps; v.burnBy = from ? from.id : null; }
  }

  stepShots(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], W = WEAPONS[s.w];
      const gone = s.type === 'mine' ? this.stepMine(s, W, dt) : s.type === 'disc' ? this.stepDisc(s, W, dt) : this.stepProjectile(s, W, dt);
      if (gone) this.shots.splice(i, 1);
    }
  }

  /** Projectile flight with gravity, bounces, homing and kart contact. Returns true when it blows up. */
  stepProjectile(s, W, dt) {
    const R = this.race, sub = 2, h = dt / sub;
    let boom = false;
    for (let j = 0; j < sub && !boom; j++) {
      if (s.target) this.steerHoming(s, W, h);
      s.vy -= (W.g ?? GRAVITY) * h; s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h; s.age += h;
      if (R.track.blockedBy && R.track.blockedBy(s.x, s.z, s.y)) boom = true;
      else if (s.y <= 0.15) { if (s.bounces > 0) { s.bounces--; s.y = 0.15; s.vy = Math.abs(s.vy) * 0.45; s.vx *= 0.7; s.vz *= 0.7; } else boom = true; }
      else for (const o of R.karts) {
        if (o.dead || o.out || (s.age < 0.18 && o.id === s.owner)) continue;
        if (s.team >= 0 && o.team === s.team) continue;
        if ((o.x - s.x) ** 2 + (0.9 + (o.y || 0) - s.y) ** 2 + (o.z - s.z) ** 2 < (HIT_R + 0.3) ** 2) { boom = true; break; }
      }
      if (!boom && s.age > s.life) boom = true;
    }
    if (boom) this.explode(s);
    return boom;
  }

  steerHoming(s, W, h) {
    const tg = this.race.kartById(s.target);
    if (!tg || tg.dead || tg.out) { s.target = null; return; }
    const dx = tg.x - s.x, dy = 0.9 + (tg.y || 0) - s.y, dz = tg.z - s.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
    const b = Math.min(1, W.turn * h * 1.6);
    const ux = s.vx / sp + (dx / l - s.vx / sp) * b, uy = s.vy / sp + (dy / l - s.vy / sp) * b, uz = s.vz / sp + (dz / l - s.vz / sp) * b;
    const ul = Math.hypot(ux, uy, uz) || 1;
    s.spd = Math.min(W.maxSpeed, s.spd + 26 * h);
    s.vx = ux / ul * s.spd; s.vy = uy / ul * s.spd; s.vz = uz / ul * s.spd;
  }

  /** Boomerang: flies straight out, turns back to its owner, hits each kart once per pass. */
  stepDisc(s, W, dt) {
    const R = this.race, owner = R.kartById(s.owner);
    s.age += dt;
    if (!s.back && s.age >= W.outT) { s.back = true; s.hitIds = []; }
    if (s.back) {
      if (!owner || owner.dead || owner.out) return true;
      const dx = owner.x - s.x, dz = owner.z - s.z, dl = Math.hypot(dx, dz);
      if (dl < 1.6) return true;                       // caught
      const sp = Math.hypot(s.vx, s.vz) || W.speed, b = Math.min(1, dt * 3.2);
      const ux = s.vx / sp + (dx / dl - s.vx / sp) * b, uz = s.vz / sp + (dz / dl - s.vz / sp) * b, ul = Math.hypot(ux, uz) || 1;
      s.vx = ux / ul * W.speed; s.vz = uz / ul * W.speed;
    }
    s.x += s.vx * dt; s.z += s.vz * dt; s.y = s.y0;
    for (const o of R.karts) {
      if (o.dead || o.out || o.id === s.owner || (s.team >= 0 && o.team === s.team) || s.hitIds.includes(o.id)) continue;
      if ((o.x - s.x) ** 2 + (0.9 + (o.y || 0) - s.y) ** 2 + (o.z - s.z) ** 2 < (HIT_R + 0.4) ** 2) {
        s.hitIds.push(o.id); this.hurt(o, W.dmg, W, owner, { x: s.vx, z: s.vz });
      }
    }
    return s.age > s.life;
  }

  /** Mine: arms after a moment, then goes off when an enemy drives close. Expires quietly. */
  stepMine(s, W, dt) {
    s.age += dt; s.armed = s.age >= s.arm;
    if (s.age >= s.life) return true;
    if (!s.armed) return false;
    for (const o of this.race.karts) {
      if (o.dead || o.out || (s.team >= 0 && o.team === s.team)) continue;
      if (Math.hypot(o.x - s.x, o.z - s.z) < MINE_TRIGGER) { this.explode(s); return true; }
    }
    return false;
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
    v.vx = v.vz = 0; v.speed = 0; v.burnT = 0; v.slowT = 0;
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
    const list = T.def?.spawns;   // arenas: hand-placed spawn points (x, z, h), clear of cover
    for (let n = 0; n < 8; n++) {
      let idx, lane, p;
      if (list && list.length) {
        const s = list[Math.floor(R.rnd() * list.length)], loc = T.locate(s.x, s.z, -1);
        idx = loc.idx; lane = loc.off; p = { x: s.x, z: s.z, h: s.h };
      } else {
        idx = Math.floor(R.rnd() * T.N); lane = (R.rnd() - 0.5) * 1.4 * (T.def?.width ?? 24) * 0.4;
        p = T.pointAt(idx, lane);
      }
      let d = 1e9; for (const o of R.karts) if (o !== k && !o.dead) d = Math.min(d, Math.hypot(o.x - p.x, o.z - p.z));
      if (d > bestD) { bestD = d; best = { idx, lane, p }; }
    }
    return best;
  }

  respawnKart(k) {
    const R = this.race, T = R.track;
    if (this.def.race) { R.respawn(k); k.hp = MAX_HP; k.dead = false; k.out = false; k.invulnT = 2.5; this.resetGuns(k); return; }
    const s = this.spawnPoint(k); if (!s) return;
    k.x = s.p.x; k.z = s.p.z; k.h = s.p.h; k.vx = k.vz = 0; k.speed = 0; k.steer = 0; k.yaw = 0; k.slip = 0; k.off = s.lane; k.idx = s.idx; k.lastF = s.idx; k.stuckT = 0; k.wrongT = 0;
    k.spinT = 0; k.spinAng = 0; k.boostT = 0; k.boostPow = 0; k.air = false; k.y = 0; k.vy = 0; k.flipP = k.flipR = 0;
    R.endDriftSilently(k);
    k.hp = MAX_HP; k.dead = false; k.out = false; k.invulnT = 2.5; this.resetGuns(k); k.fireCd = 0.4; k.aiTarget = null;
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
  /** Bot weapon by distance: each weapon scores by how well its band fits the range; noise keeps bots varied. */
  chooseWeapon(k, dist) {
    const R = this.race; let best = k.wpn, bs = -1e9;
    WEAPONS.forEach((W, i) => {
      if (k.ammo[i] <= 0) return;
      const [lo, hi] = W.band, mid = (lo + hi) / 2, half = Math.max(1, (hi - lo) / 2);
      let s = dist >= lo && dist <= hi ? 6 - (Math.abs(dist - mid) / half) * 2 + Math.min(3, dpsOf(W) / 25) : -Math.min(Math.abs(dist - lo), Math.abs(dist - hi)) / 10;
      if (dist > W.range * 0.9) s -= 3;
      if (i === k.wpn) s += 1;                       // a little hysteresis
      s += (R.rnd() - 0.5) * 1.6;
      if (s > bs) { bs = s; best = i; }
    });
    return best;
  }

  botAim(k, dt) {
    const R = this.race, sk = k.skill ?? 0.5;
    k.aiTargetT -= dt; k.wpnPickT = (k.wpnPickT || 0) - dt;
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
    if (k.wpnPickT <= 0 && k.fireCd <= 0 && !k.burstLeft && !k.charge) {
      k.wpnPickT = 0.9 + R.rnd() * 0.6;
      const want = this.chooseWeapon(k, dist);
      if (want !== k.wpn) this.setWeapon(k, want);
    }
    const Wn = WEAPONS[k.wpn];
    const pv = Wn.kind === 'rail' ? 900 : Wn.id === 'sniper' ? 600 : Wn.speed || 220, tt = dist / pv;
    const px = tgt.x + tgt.vx * tt * 0.9, pz = tgt.z + tgt.vz * tt * 0.9, py = 0.9 + (Wn.kind === 'lob' ? dist * 0.1 : 0);   // lobbed shots aim high
    let dx = px - k.x, dz = pz - k.z, dy = py - FIRE_DY - (k.y || 0);
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const err = (1 - sk) * 0.07 + 0.012, t = R.time;
    dx += Math.sin(t * 3.1 + k.slot) * err; dz += Math.cos(t * 2.7 + k.slot * 2) * err; dy += Math.sin(t * 2.2) * err * 0.5;
    k.aiLock += dt;
    const inRange = Wn.kind === 'mine' ? dist >= Wn.band[0] && dist <= Wn.band[1] && R.rnd() < 0.015 : dist < Wn.range * 0.8;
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
