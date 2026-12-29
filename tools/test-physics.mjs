// Jump / flip / manual-gearbox checks (headless).
import { Race } from '../js/core/race.js';
import { getTrack } from '../js/core/tracks.js';
import { VEHICLES } from '../js/core/vehicles.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
function mk() {
  const track = getTrack('apex');
  const race = new Race({ track, laps: 3, entries: [{ id: 'me', name: 'Me', vehicle: 'comet', color: 'crimson', isPlayer: true }], seed: 3 });
  const evs = []; const step = (inp, n = 1) => { Object.assign(race.input, inp); for (let i = 0; i < n; i++) { race.step(1 / 60); evs.push(...race.drain()); } };
  return { race, step, evs, k: race.player };
}
// steer toward the road tangent so the kart stays on track for a few seconds
let { race, step, evs, k } = mk();
step({ throttle: 1 }, 60 * 3.2); // through countdown
step({ throttle: 1 }, 60 * 3);
ok(k.speed > 15, 'accelerates (' + k.speed.toFixed(1) + ' m/s)');
step({ throttle: 1, jump: true }, 1); step({ throttle: 1, jump: false }, 1);
ok(k.air && k.y > 0, 'jump leaves the ground');
step({ throttle: 1 }, 30);
step({ throttle: 1, jump: true }, 1); ok(k.jumpCd > 1, 'jump cooldown active (' + k.jumpCd.toFixed(2) + ')');
step({ throttle: 1, jump: false }, 70);
ok(!k.air && k.y === 0, 'lands'); ok(evs.some((e) => e.type === 'land' || e.type === 'crash-land' || e.type === 'flip'), 'land event');
// cooldown blocks a second jump
({ race, step, evs, k } = mk()); step({ throttle: 1 }, 60 * 6);
step({ throttle: 1, jump: true }, 1); step({ throttle: 1, jump: false }, 60 * 1.2); step({ throttle: 1, jump: true }, 1);
ok(evs.filter((e) => e.type === 'jump').length === 1 || k.air === false, 'second jump blocked inside cooldown');
// flip: hold drift + back/front rotation in the air -> flip boost
({ race, step, evs, k } = mk()); step({ throttle: 1 }, 60 * 6);
step({ throttle: 1, jump: true }, 1); step({ throttle: 1, jump: false, drift: true }, 1);
let t = 0; while (k.air && t++ < 200) step({ throttle: 1, drift: true, steer: 0 }, 1);
ok(evs.some((e) => e.type === 'flip') || evs.some((e) => e.type === 'crash-land' || e.type === 'land'), 'air tricks resolve (' + evs.filter((e) => /flip|land/.test(e.type)).map((e) => e.type).join(',') + ')');
// force a clean 1-flip: set rotation accum near 2pi then land
({ race, step, evs, k } = mk()); step({ throttle: 1 }, 60 * 6); step({ throttle: 1, jump: true }, 1);
k.flipP = Math.PI * 2 + 0.2; k.y = 0.1; k.vy = -3; step({ throttle: 0 }, 2);
ok(evs.some((e) => e.type === 'flip'), 'clean flip landing awards flip boost'); ok(k.boostT > 0, 'boost granted');
({ race, step, evs, k } = mk()); step({ throttle: 1 }, 60 * 6); step({ throttle: 1, jump: true }, 1);
k.flipP = Math.PI; k.y = 0.1; k.vy = -3; const sp0 = k.speed; step({ throttle: 0 }, 2);
ok(evs.some((e) => e.type === 'crash-land') && k.speed < sp0 * 0.7, 'landing upside-down wipes out');
// manual gearbox
({ race, step, evs, k } = mk()); step({ throttle: 0, manual: true }, 60 * 3.2); step({ throttle: 1, manual: true }, 60 * 4);
ok(k.gear === 1 && k.limiter, 'manual: stays in 1st and hits the limiter (rpm ' + k.rpm.toFixed(2) + ')');
const v1 = k.speed; step({ throttle: 1, manual: true }, 60 * 2); ok(Math.abs(k.speed - v1) < 3, 'rev limiter caps speed in gear');
step({ throttle: 1, manual: true, gearUp: true }, 1); step({ throttle: 1, manual: true, gearUp: false }, 1);
ok(k.gear === 2, 'manual upshift works'); step({ throttle: 1, manual: true }, 60 * 3); ok(k.speed > v1 + 3, 'accelerates in 2nd');
// elimination: nobody finishes laps; last place is knocked out on schedule, last survivor wins
{
  const track = getTrack('apex');
  const entries = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, name: id, vehicle: 'comet', color: 'crimson', skill: 0.3 + i * 0.2, slot: i, isPlayer: false }));
  const r = new Race({ track, laps: 3, entries, seed: 5, mode: 'elim', rubber: 0.5, items: false });
  const evs = []; for (let i = 0; i < 60 * 150 && r.state !== 'finished'; i++) { r.step(1 / 60); evs.push(...r.drain()); if (r.karts.every((k) => k.finished)) break; }
  const out = evs.filter((e) => e.type === 'elim');
  ok(out.length === 3, 'elimination knocks out all but one (' + out.length + ')');
  ok(r.karts.filter((k) => k.winner).length === 1, 'exactly one winner'); const res = r.results(); ok(res[0].id === r.karts.find((k) => k.winner).id, 'winner ranked first');
  ok(new Set(res.map((x) => x.place)).size === 4, 'unique places');
}
// slipstream: a car tucked behind another builds draft charge
{
  const track = getTrack('apex');
  const entries = [{ id: 'lead', name: 'L', vehicle: 'comet', color: 'crimson', skill: 0.9, slot: 0, isPlayer: false }, { id: 'me', name: 'Me', vehicle: 'comet', color: 'azure', skill: 0.8, slot: 1, isPlayer: false }, { id: 'c3', name: 'C', vehicle: 'comet', color: 'teal', skill: 0.85, slot: 2, isPlayer: false }];
  const r = new Race({ track, laps: 3, entries, seed: 9, items: false }); let maxD = 0;
  for (let i = 0; i < 60 * 40; i++) { r.step(1 / 60); maxD = Math.max(maxD, ...r.karts.map((k) => k.draft)); }
  ok(maxD > 0.2, 'draft charge builds behind another car (max ' + maxD.toFixed(2) + ')');
}

// ---- new items: pulse slows nearby karts, ghost grants invulnerability, spring launches
{
  const track = getTrack('apex');
  const entries = [0, 1, 2].map((i) => ({ id: 'a' + i, name: 'A' + i, vehicle: VEHICLES[i].id, color: '#fff', skill: 0.5 }));
  const race = new Race({ track, laps: 3, entries, seed: 3, rubber: 0 });
  for (let i = 0; i < 60 * 9; i++) race.step(1 / 60);
  const k = race.karts[0], o = race.karts[1];
  o.x = k.x + 6; o.z = k.z; o.speed = 40; k.item = 'pulse'; k.rollT = 0; k.itemCd = 0; race.useItem(k);
  ok(o.speed < 30, 'pulse slows nearby kart (' + o.speed.toFixed(1) + ')');
  k.item = 'ghost'; k.itemCd = 0; race.useItem(k); ok(k.ghostT > 4 && k.invulnT > 4, 'ghost grants invuln');
  ok(!race.hitKart(k, 'mine'), 'ghost blocks hits');
  k.item = 'spring'; k.itemCd = 0; k.air = false; race.useItem(k); ok(k.air && k.vy > 11.5, 'spring launches');
  
}


// ---- regression: player kart on autopilot after finishing must not crash the sim
{
  const track = getTrack('apex');
  const entries = [{ id: 'me', name: 'Me', vehicle: VEHICLES[0].id, color: '#fff', skill: 0.5, isPlayer: true }, { id: 'b', name: 'B', vehicle: VEHICLES[1].id, color: '#fff', skill: 0.5 }];
  const race = new Race({ track, laps: 1, entries, seed: 5, rubber: 0 });
  race.input = { steer: 0, throttle: 1, brake: 0, drift: false, item: false };
  for (let i = 0; i < 60 * 6; i++) race.step(1 / 60);
  let threw = false;
  try { race.player.finished = true; race.player.auto = true; for (let i = 0; i < 60 * 12; i++) race.step(1 / 60); } catch (e) { threw = true; console.log(e.message); }
  ok(!threw && Number.isFinite(race.player.x), 'finished player coasts under AI without crashing');
}

// ---- chassis / tyre model (bicycle + per-axle friction ellipse). Drives chassis() directly, no track.
import { chassis, TYRE, resolveAssists, ASSIST_LEVELS } from '../js/core/race.js';
import { physicsFor as physFor } from '../js/core/vehicles.js';
const CDT = 1 / 60 / TYRE.SUB;
const ctl = (o = {}) => ({ steer: 0, drive: 0, brake: 0, resist: 0, hb: false, abs: true, tc: true, sc: false, mu: 1, aero: 1, air: false, ...o });
const stateAt = (u, extra = {}) => ({ vx: 0, vz: u, yaw: 0, h: 0, aLon: 0, latA: 0, ...extra });
const uOf = (s) => s.vx * Math.sin(s.h) + s.vz * Math.cos(s.h);
function run(s, P, c, secs) { let o; for (let i = 0; i < Math.round(60 * secs); i++) for (let j = 0; j < TYRE.SUB; j++) o = chassis(s, P, c, CDT); return o; }
// understeer gradient: characteristic speed term R = (yaw rate * u) / road-wheel angle. Understeer: R falls as lateral load rises.
{
  const P = physFor('comet'), u = 25;
  const dEff = (st) => st * P.steerMax * (1 - 0.45 * u / P.vmax);
  const lo = stateAt(u), hi = stateAt(u); run(lo, P, ctl({ steer: 0.2 }), 1.5); run(hi, P, ctl({ steer: 0.6 }), 1.5);
  const Rlo = -lo.yaw * u / dEff(0.2), Rhi = -hi.yaw * u / dEff(0.6);
  ok(Rlo > Rhi && Rlo > 0, 'understeer gradient is positive (R ' + Rlo.toFixed(0) + ' -> ' + Rhi.toFixed(0) + ' as lateral load rises)');
}
// weight transfer: braking loads the front, power loads the rear, cornering moves load to the outside
{
  const P = physFor('comet');
  const sb = stateAt(30); const ob = run(sb, P, ctl({ brake: 40 }), 0.3);
  ok(ob.fF > P.bal + 0.04, 'braking shifts load forward (front ' + ob.fF.toFixed(2) + ' > static ' + P.bal + ')');
  const sa = stateAt(5); const oa = run(sa, P, ctl({ drive: 40 }), 0.3);
  ok(oa.fF < P.bal - 0.03, 'acceleration shifts load rearward (front ' + oa.fF.toFixed(2) + ')');
  const sc = stateAt(25); const oc = run(sc, P, ctl({ steer: 0.5 }), 0.8);
  ok(Math.abs(oc.xT) > 0.02 && Math.sign(oc.xT) === Math.sign(sc.latA), 'cornering moves load to the outside (xT ' + oc.xT.toFixed(2) + ')');
}
// ABS: shorter stop than locked wheels on low grip
{
  const P = physFor('comet');
  const stop = (abs) => { const s = stateAt(30); let dist = 0, locked = 0; for (let i = 0; i < 60 * 10 && uOf(s) > 0.3; i++) { const o = run(s, P, ctl({ brake: 40, abs, mu: 0.6 }), 1 / 60); dist += Math.max(0, uOf(s)) / 60; locked += o.lock; } return { dist, locked }; };
  const a = stop(true), l = stop(false);
  ok(l.locked > 0 && a.dist < l.dist - 0.5, 'ABS stops shorter than locked wheels (ABS ' + a.dist.toFixed(1) + 'm vs locked ' + l.dist.toFixed(1) + 'm)');
}
// power oversteer / drivetrain: rear-drive under power rotates more than the same car front-driven
{
  const P = physFor('comet'), Pf = { ...P, drive: 'fwd' };
  const sr = stateAt(15), sf = stateAt(15);
  run(sr, P, ctl({ steer: 0.12, drive: 40 }), 0.6); run(sf, Pf, ctl({ steer: 0.12, drive: 40 }), 0.6);
  ok(-sr.yaw > -sf.yaw + 0.02, 'rear-drive car rotates more under power than front-drive (' + (-sr.yaw).toFixed(2) + ' vs ' + (-sf.yaw).toFixed(2) + ')');
  const sx = stateAt(10); const ox = run(sx, Pf, ctl({ drive: 40 }), 0.2);
  ok(ox.FxF > ox.FxR, 'front-drive puts the drive force through the front axle');
}
// handbrake: locking the rear lets the car rotate
{
  const P = physFor('comet');
  const a = stateAt(25), b = stateAt(25); run(a, P, ctl({ steer: 0.25 }), 0.3); run(b, P, ctl({ steer: 0.25, hb: true }), 0.3);
  ok(Math.abs(b.yaw) > Math.abs(a.yaw) * 2, 'handbrake rotates the car (yaw ' + Math.abs(b.yaw).toFixed(2) + ' vs ' + Math.abs(a.yaw).toFixed(2) + ')');
}
// traction control: on ice a launch with TC gains more distance than wheelspin without it
{
  const P = physFor('vortex');
  const withTc = stateAt(0), noTc = stateAt(0);
  run(withTc, P, ctl({ drive: P.accel, tc: true, mu: 0.25 }), 1); run(noTc, P, ctl({ drive: P.accel, tc: false, mu: 0.25 }), 1);
  ok(uOf(withTc) > uOf(noTc) + 0.5, 'traction control launches harder on ice (' + uOf(withTc).toFixed(1) + ' vs ' + uOf(noTc).toFixed(1) + ' m/s)');
}
// assists: the three levels and the per-key override
ok(!resolveAssists('off').abs && !resolveAssists('off').tc, 'assists off: no ABS, no TC');
ok(resolveAssists('standard').abs && resolveAssists('standard').tc && !resolveAssists('standard').sc, 'assists standard: ABS + TC only');
ok(resolveAssists('full').sc && resolveAssists('full').steer, 'assists full: stability + steering assist');
ok(resolveAssists(undefined).abs === ASSIST_LEVELS.standard.abs, 'unset assists default to standard');
// gearbox: six speeds for ordinary cars, a single reduction for EVs, ratios rising to top gear
{
  const r = physFor('comet').ratios, ev = physFor('zephyr').ratios;
  ok(r.length === 6 && r.every((v, i) => i === 0 || v > r[i - 1]) && r[5] === 1, 'six-speed gearbox, ratios rising to top gear');
  ok(ev.length === 1, 'EV uses a single-speed reduction');
}
// glancing car-to-car contact: friction spins both cars; a head-on contact does not
{
  const track = getTrack('apex');
  const r = new Race({ track, laps: 3, entries: [{ id: 'a', name: 'A', vehicle: 'comet', color: '#fff', skill: 0.5, slot: 0 }, { id: 'b', name: 'B', vehicle: 'comet', color: '#fff', skill: 0.5, slot: 1 }], seed: 3, items: false });
  const [a, b] = r.karts; const p = a.P.radius + b.P.radius;
  a.x = 0; a.z = 0; b.x = p * 0.9; b.z = 0; a.vx = 10; a.vz = 4; b.vx = 0; b.vz = 0; a.yaw = b.yaw = 0;
  r.collideKarts();
  ok(Math.abs(a.yaw) + Math.abs(b.yaw) > 0.01, 'glancing contact spins the cars (yaw ' + a.yaw.toFixed(3) + ', ' + b.yaw.toFixed(3) + ')');
  const c = new Race({ track, laps: 3, entries: [{ id: 'a', name: 'A', vehicle: 'comet', color: '#fff', skill: 0.5, slot: 0 }, { id: 'b', name: 'B', vehicle: 'comet', color: '#fff', skill: 0.5, slot: 1 }], seed: 3, items: false });
  const [c1, c2] = c.karts; c1.x = 0; c1.z = 0; c2.x = p * 0.9; c2.z = 0; c1.vx = 10; c1.vz = 0; c2.vx = 0; c2.vz = 0; c1.yaw = c2.yaw = 0;
  c.collideKarts();
  ok(Math.abs(c1.yaw) < 1e-9 && Math.abs(c2.yaw) < 1e-9, 'head-on contact does not spin the cars');
}
// stability over a full race: tyre state stays bounded and finite; same seed gives the same result
{
  const track = getTrack('apex');
  const mk = () => new Race({ track, laps: 2, entries: [{ id: 'me', name: 'Me', vehicle: 'vortex', color: '#fff', skill: 0.5, isPlayer: true }, { id: 'b', name: 'B', vehicle: 'comet', color: '#fff', skill: 0.7 }], seed: 11, rubber: 0 });
  const r = mk(); let worst = 0, fin = true;
  for (let i = 0; i < 60 * 40; i++) {
    r.input = { steer: Math.sin(i / 37), throttle: 1, brake: 0, drift: false, item: false, reset: false, jump: false, gearUp: false, gearDn: false, manual: false };
    r.step(1 / 60);
    for (const k of r.karts) { worst = Math.max(worst, k.tyreT, k.tyreWear * 10); if (!Number.isFinite(k.x + k.z + k.vx + k.vz + k.yaw)) fin = false; }
  }
  ok(fin && worst <= 1.2, 'tyre state finite and bounded over 40 s (worst ' + worst.toFixed(2) + ')');
  const a = mk(), b2 = mk();
  for (let i = 0; i < 60 * 15; i++) { a.step(1 / 60); b2.step(1 / 60); }
  ok(a.karts[0].x === b2.karts[0].x && a.karts[0].z === b2.karts[0].z, 'same seed reproduces the same race (deterministic)');
}

console.log(fails ? fails + ' FAILED' : 'physics ok'); process.exit(fails ? 1 : 0);