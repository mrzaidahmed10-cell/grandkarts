// Headless combat simulation: bots fight in every combat mode on each map; checks that matches end and scores make sense.
import { Race } from '../js/core/race.js';
import { getTrack } from '../js/core/tracks.js';
import { VEHICLES } from '../js/core/vehicles.js';
import { COMBAT_MODES } from '../js/core/combat.js';

let bad = 0;
const maps = process.argv[2] ? [process.argv[2]] : ['crater', 'foundry', 'apex'];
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
console.log(bad ? `${bad} FAILED` : 'combat sim ok');
process.exit(bad ? 1 : 0);
