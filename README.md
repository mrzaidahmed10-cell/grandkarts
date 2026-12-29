# GrandKarts (formerly Slipstream)

A fast, drift-heavy kart racer for the browser. Three.js, no build step.

- 3 karts + 3 small cars, 12 paints, 4 liveries (all procedural 3D)
- 6 tracks: Apex Stadium, Dune Run (desert), Frostbite Pass (winter), Coral Cove (beach), Redwood Run (forest), Neon Harbor (city)
- Drift mini-turbos, rocket starts, boost pads, 6 items, ice/sand/wet surfaces
- First run: guided test drive, then an adaptive skill check that sets AI difficulty (Rookie → Legend); rating keeps adapting
- Quick Race, Grand Prix (Sun / Moon cups), Time Trial, Garage, online leaderboards
- Keyboard, gamepad and touch controls (steering wheel or buttons, gas and brake pedals); V cycles Chase / Far / Hood cameras
- HDR post-processing (bloom, MSAA, speed blur, per-map grading), gearbox + engine model, sampled engine/tyre audio
- Weather (rain, storm, snow, fog), MPH gauge with RPM/gear/nitro, 5 camera modes (right-mouse drag to look around), rarer item boxes shown only when held
- Team battles (1v1, 2v2, 3v3), private party codes (synchronized same-seed races, ranked in lobby), 13-vehicle Garage shop, coins, XP and daily challenges
- Jump (J, 2 s cooldown) with air tricks: hold Drift in the air and steer / throttle to flip, land clean for a boost; manual gearbox (X / Z) with perfect-shift boosts and a rev limiter; first-person Cockpit camera
- Garage customization: custom paint + accent colour pickers, finishes (matte → chrome), rims, underglow, boost-flame colours, helmet, race number; premium parts are bought with coins
- Accounts + progress sync via Cloudflare Pages Functions + KV

## Deploy (Cloudflare Pages)

1. Create a Pages project from this repo. Framework preset: None. Build command: leave blank. Build output directory: leave blank or `/` (the site is at the repo root: `index.html`, `js/`, `css/`, `vendor/`).
2. Create a KV namespace and bind it to the project (Settings → Bindings → KV namespace) with variable name `SLIPSTREAM_KV` (production and preview).
3. `functions/` must stay at the repo root: it serves `/api/*`.

## Local dev

```
node tools/serve.mjs 8123   # serves the repo root and runs the real /api handler with a file-backed mock KV
node tools/test-api.mjs     # API tests
```

Real-time multiplayer later will need Workers + Durable Objects.

## v7 — Circuit, Elimination, Slipstream
- **Career · The Circuit**: 18 events in four tiers (Rookie → Legend), 3 star objectives each (place, flips, drift boosts, slingshots, clean racing, par times). Stars unlock tiers; tier clears pay coins and unlock free cars.
- **Elimination**: last place is knocked out every 17 s; last one standing wins.
- **Slipstream**: tuck behind a rival to charge the draft bar, then slingshot past.
- **Mirror layouts** for every track (Setup → Layout), and **24 Achievements** with coin rewards.

## v8
- **Time of day** (Setup → Time of day, and used by some Career events): Noon, Dusk, Night.
- **Live Career objectives** tick off / fail during the race.
- **3 new items**: EMP Pulse (slows rivals within 32 m), Phase Cloak (5 s ghost + invulnerable), Launch Spring (instant jump for flips).
- **Photo mode** (Pause → Photo mode): orbit camera, FOV/tilt, five filters, PNG capture.

- **2 new tracks**: Canyon Rush (fast desert loop) and Ridge Rally (tight forest switchbacks), plus a Star Cup.

## v9
- **Fix**: game no longer breaks when the player finishes a race (finished player kart had no autopilot and the sim crashed every frame).
- **Speed**: ~20% higher top speeds (140-155 mph), stronger acceleration, aero downforce for high-speed grip.
- **Phones**: landscape and portrait HUD/menu layouts, rotate hint.

## v10–v11
- Setup screen redesign, AI jumps/flips, night headlight cones, instant replay (results → Replay: play/pause, speed, scrub, auto/chase/trackside/orbit/heli cameras).
- Handling: stiffer, less twitchy steering (slower keyboard ramp, expo curve, lower yaw gain, speed-sensitive lock).
- Boost pad arrows now point (and scroll) in the direction of travel.
- Rendering: soft shadows, 4× MSAA on medium and high.
- Renamed GrandKarts; new favicon, app icons and manifest; red/gold grand-prix theme.
- New track **Downtown Iowa City** (+ Hawkeye Cup): a hand-built street circuit inspired by the Clinton / Market / Gilbert / Burlington grid and the Old Capitol. It is NOT built from Google Earth or OSM data (not reachable from the build sandbox), so it is an approximation, not a survey.
- Internal names (`SLIPSTREAM_KV`, `slipstream.*` localStorage keys) are unchanged on purpose so existing deployments and saves keep working.
- Iowa City layout rework: origin Clinton St × Iowa Ave; Old Capitol/Pentacrest, Ped Mall, Englert, Prairie Lights, Gabe's and Hamburg Inn placed from published coordinates; ~20 other downtown venues (Airliner, Summit, Pullman, Basta, The Mill, Zombie Burger, …) placed from street addresses with signs on their facades. Positions are approximate (±20–40 m), blocks between them are procedural.

## v12: live multiplayer
- Party races are now live: WebRTC data channels (js/net.js) carry kart snapshots at 20 Hz; the server (KV) only relays the one-time handshake via `/api/party/:code/sig`. Everyone sees everyone's karts with name tags; the host simulates and shares the AI field; item *hits* are synced (shell/oil/mine effects land on the victim's machine), the projectiles themselves are not drawn for others.
- The race holds until the shared server start time, and remote karts are interpolated on the race clock, so lag shows up as a ~120 ms visual delay, not as desync.
- Limits: public STUN only (no TURN relay) — some mobile/corporate NATs won't connect; kart-on-kart bumping is resolved on each machine separately; not cheat-proof.
- Fixed: Canyon, Ridge and Downtown Iowa City were rejected by the party API; lobby no longer crashes on an empty poll reply.
- Downtown Iowa City v2: dense street grid on the real street lines (instanced mid-rises with brick/limestone facade textures, lintels/sills/mullions, storefront bands with awnings, cornices, rooftop units), asphalt streets with sidewalks, surface lots, a detailed Old Capitol (columned portico + pediment, drum, lathe-turned dome, lantern), the Iowa River with banks and a Burlington St bridge, clearer atmosphere.

## v13 - building variety, Xbox controller, braking

- Downtown Iowa City now uses eight building types (Italianate brick, Chicago-style buff brick, Art Deco, mid-century, glass towers, modern mixed-use, parking ramps, gabled houses) with their own proportions, palettes and rooflines, placed by district. Plaza Towers, The Chauncey, Park@201, the Graduate and Ecumenical Towers are placed by real height. See `js/render/buildings.js`.
- Xbox / standard gamepad: radial dead zone, View = respawn, stick click = look back, rumble on hits/boosts/landings, full menu navigation (D-pad or stick, A select, B back, LB/RB tabs).
- Braking is progressive (pedal ramps in, bite grows with speed) at about 3-3.5 g instead of a constant 6 g; grip eases back after a drift instead of snapping. `node tools/scenarios.mjs [vehicle]` prints acceleration, coast, braking, turn-in, drift, jump and contact measurements.

## v15 party dock & friends
- **Party dock** (`js/ui/dock.js`, `css/dock.css`): a party pill in the bottom corner on every screen (bottom-left on phones). Expand it for the party (create / join by code, member list with host crown, ready and team state, copy invite, leave) or for Friends. It remembers whether it is open. During a race it shrinks to a member-count chip on the right edge and never takes focus. Press **P** to toggle it.
- **One party session**: the dock owns create, join, leave, poll and rejoin. The party page (Party Race) is a view on that state, so there is one poll loop and no duplicate chains. A reload rejoins the saved party. A party that expired or closed says so once.
- **Host moderation**: Kick, Ban (second click to confirm), Unban and Make host, in the dock or on the party page. Kick and ban work in the lobby. A kicked player sees a "kicked" notice on the next poll; a banned player cannot rejoin. If the host leaves, the longest-standing member takes over, and the last member leaving closes the lobby.
- **Friends** (logged-in accounts only; guests see "Log in to add friends"): add by username, accept or decline requests, friends list with online dot (heartbeat every 30 s, online = seen within 60 s), remove. A friend who is in a lobby and chose to share it can be joined from the list, and you can invite friends to your party. Invites show as a toast and in the Friends tab for 10 minutes.
- **API** (`functions/api/[[path]].js`): `POST /api/party/:code/{kick,ban,unban,promote}`, `GET /api/friends`, `POST /api/friends/{request,accept,decline,remove,invite}`, `POST /api/presence`. KV keys: `f:<user>`, `pr:<user>` (TTL 90 s), `inv:<user>` (TTL 10 min). Player ids sent to clients stay opaque hashes.
- **Tests**: `node tools/test-api.mjs` covers kick, ban (join refused), unban, promote, host handoff, kick during a race, and the friends and invite flow.

## v16 combat modes
Menu → More modes → Combat. Five modes: Deathmatch, Team Deathmatch, Last Standing, King of the Hill, Gun Race. Roof-mounted turret you aim like a hand-held weapon (mouse / right stick / touch drag): Gatling, Scatter Cannon, Longshot Rifle (zoom), Rocket Launcher. Health pickups from item boxes. Logic in `js/core/combat.js` (test: `node tools/combat-sim.mjs`), visuals in `js/render/weapons.js`, HUD in `js/ui/combathud.js`. Currently local vs bots only (not networked in party races).

## Key binds
Settings → Controls → Key binds. Every keyboard and mouse action can be rebound: click **Rebind**, then press a key or mouse button (Esc cancels, Backspace clears, the row's Reset restores its default, and **Reset all to default** clears every change). A key taken from another action unbinds it there, and a note says so. Defaults and the action list are in `DEFAULT_BINDS` and `BIND_ACTIONS` in `js/input.js`; the player's overrides are stored as `settings.binds` (only changed actions are saved). Mouse buttons (`Mouse0`, `Mouse1`, `Mouse2`) work for held actions only, not for pause, respawn or camera. Hint text reads the bound keys through `keyName(action)`. Gamepad mapping is unchanged.

## Season 2 vehicles
- 13 new cars (26 in total): Hopper Kei, Tri-Ryder (three-wheeler), Jackal Buggy, Courier Van, Trailhound Estate (rally wagon), Belle 1934 (vintage tourer), Ember Rod (hot rod), Sheriff Interceptor (police cruiser), Titan Crusher (monster truck), Bulwark APC (armoured combat truck), Sovereign Limo, Halo Hover, Corona R (hypercar). Roster in `js/core/vehicles.js`, models in `js/render/vehicles.js` (`hopperSpec`, `buggyCar`, `trikeCar`, ..., `GARAGE_SPECS`).
- Garage has family filter tabs (All, Kart, Small, Sport, Muscle, Classic, Off-road, Work, Future) and a count line.
- Optional `look.roofY` in the roster sets the roof height for the weapon turret mount (used by Sheriff, Bulwark).
- Hull and wheel mesh resolution was lowered (hull 100×64, cabin glass 56×36, tyres 32 segments): cars are about 55–65k triangles, not the 25k target.

## Weapons (15 guns)
Fifteen roof-mounted weapons in `WEAPONS` (`js/core/combat.js`): Gatling, Scatter Cannon, Longshot Rifle (zoom), Rocket Launcher, Burst Rifle (3-round bursts), Minigun (spins up), Plasma Rifle (slow bolts), Railgun (hold to charge, pierces every kart in line, zoom), Flamethrower (short cone, burn over time), Grenade Launcher (bouncing grenades on a fuse), Mine Layer (six proximity mines behind the kart), Homing Missiles (lock on near the crosshair), Arc Tesla (chain lightning), Shock Cannon (knockback and slow), Boomerang Disc (out and back). Each has a `tier` label shown in the HUD and arsenal. Turret models are built lazily per weapon in `js/render/weapons.js`; projectile meshes and tracers are in `ShotFx`. Shot sounds are keyed by weapon id in `js/audio.js`. Bots pick weapons by range band (`chooseWeapon`). The HUD strip shows five slots around the selected weapon, keys 1–9, then `+`; next/prev cycle through all fifteen. Test: `node tools/combat-sim.mjs` also forces every weapon index on bots and fails if any cannot fire.

## Combat arenas (Game Modes only)
Arenas are flagged `arena: true` in `js/core/tracks.js` and listed only in the Game Modes picker (`ARENA_TRACKS`); `RACE_TRACKS` now holds circuits only, so quick race, cups, the party race picker and the demo never show them. Arena defs carry `obstacles` (`circle` or `box`, box `w` across / `d` along its heading `h`, optional `top` height), `spawns` ({x,z,h}), and `itemPoints`. Eight arenas: Crater, Foundry, Colosseum, Junkyard Derby, Orbital Dock, Frozen Lake, Pirate Cove, Reactor Core. Cover collides in `Race.collideObstacles` (push-out, bounce, speed scrub on impact). Shots can use `track.blockedBy(x, z, y)`, which returns the covering obstacle or null. Visuals are built per theme in `js/render/themes_arena.js` (`obstacles(ctx, obs)`) from the factories in `props_arena.js`, and the minimap and thumbnail draw the true footprints. `node tools/combat-sim.mjs` runs every arena.
