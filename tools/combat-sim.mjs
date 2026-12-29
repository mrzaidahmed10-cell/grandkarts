// Headless combat simulation: bots fight in every combat mode on each map; checks that matches end and scores make sense.
// Then forces every weapon index onto bots in turn: each must fire, and no step may throw or produce non-finite state.
import { Race } from '../js/core/race.js';
import { getTrack } from '../js/core/tracks.js';
import { VEHICLES } from '../js/core/vehicles.js';
import { COMBAT_MODES, WEAPONS, dpsOf } from '../js/core/combat.js';

let bad = 0;
const maps = process.argv[2] ? [process.argv[2]] : ['crater', 'foundry', 'colosseum', 'junkyard', 'orbital', 'frozen', 'pirate', 'reactor', 'apex'];
for (const trackId of maps) for (const mode of Object.keys(COMBAT_MODES)) {
  if (mode === 'gunrace' && trackId !== 'apex') continue;
  const track = getTrack(trackId);
  const entries = Array.from({ length: 8 }, (_, i) => ({ id: 'b' + i, name: 'Bot' + i, vehicle: VEHICLES[i % VEHICLES.length].id, color: '#fff', skill: 0.3 + 0.1 * i }));
  const race = new Race({ track, laps: 2, entries, seed: 11, rubber: 0, mode });
  let steps = 0, ev = { shot: 0, dmg: 0, kill: 0, explosion: 0, respawn: 0 };
  while (race.state !== 'finished' && steps < 60 * 60 * 9) {
    race.step(1 / 60); steps++;
    for (const e of race.drain()) if (ev[e.type] !== undefined) ev[e.type]++;
  }
  const c = race.combat, rows = c.board().slice(0, 3).map((r) => `${r.name} ${r.kills}/${r.deaths}`).join(', ');
  const ok = race.state === 'finished' && ev.shot > 50 && (mode === 'gunrace' || ev.kill > 0);
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', trackId.padEnd(8), mode.padEnd(8), `${(steps / 60) | 0}s`, JSON.stringify(ev), '|', rows);
}

// Every weapon index must fire without throwing: force each one on bots for a few seconds.
console.log('\nweapon fire check (forced on all bots, 8 s each)');
for (let w = 0; w < WEAPONS.length; w++) {
  const W = WEAPONS[w], track = getTrack('crater');
  const entries = Array.from({ length: 4 }, (_, i) => ({ id: 'b' + i, name: 'Bot' + i, vehicle: VEHICLES[i % VEHICLES.length].id, color: '#fff', skill: 0.7 }));
  const race = new Race({ track, laps: 1, entries, seed: 100 + w, rubber: 0, mode: 'dm' });
  const c = race.combat;
  c.chooseWeapon = () => w;   // instance override: bots keep this weapon
  let shots = 0, dmg = 0, err = null, nonFinite = false;
  try {
    for (let s = 0; s < 60 * 8; s++) {
      for (const k of race.karts) if (!k.dead) k.ammo[w] = Math.max(k.ammo[w], 1);   // keep it firing
      race.step(1 / 60);
      for (const e of race.drain()) { if (e.type === 'shot' && e.wpn === w) shots++; if (e.type === 'dmg') dmg += e.amt; }
      if (c.shots.some((sh) => ![sh.x, sh.y, sh.z].every(Number.isFinite))) nonFinite = true;
      if (race.karts.some((k) => !Number.isFinite(k.hp))) nonFinite = true;
    }
  } catch (e) { err = e; }
  const ok = !err && !nonFinite && shots > 0;
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', String(w).padStart(2), W.id.padEnd(9), W.kind.padEnd(8), `shots ${String(shots).padStart(4)}`, `dmg ${dmg.toFixed(0).padStart(4)}`, `dps~${dpsOf(W).toFixed(0).padStart(3)}`, err ? 'THREW: ' + err.message : nonFinite ? 'NON-FINITE STATE' : '');
}
console.log(bad ? `${bad} FAILED` : 'combat sim ok');
process.exit(bad ? 1 : 0);
