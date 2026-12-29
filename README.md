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

## Controller, keyboard and menus

- **Input device**: `input.device` is `touch`, `gamepad` or `keyboard`, set by the last real input. Touch controls appear only for touch input and are hidden while a controller is in use. The HUD and key hints show controller glyphs while a controller is active.
- **Menu navigation** (`js/ui/nav.js`): D-pad or left stick moves focus spatially; A selects; B goes back; LB / RB switch tab rows; right stick or LT / RT scrolls; Y opens the party dock; Start pauses. Keyboard: arrows or WASD move, Enter or Space select, Backspace goes back.
- **Gamepad keyboard**: text fields open an on-screen keyboard when a controller is in use (A types, X deletes, Y space, Start done, B cancels).
- **Race and photo**: Start pauses, the right stick click switches camera. Photo mode uses the left stick to orbit, triggers to zoom, LB / RB to raise or lower, X to capture, Y for filters.
- **Controller bindings** are in Settings → Key binds → Controller, stored in `settings.padBinds` (button indices, standard mapping). Menu navigation buttons are fixed.

## Vehicle physics (chassis, tyres, drivetrain)

The race sim (`js/core/race.js`) uses a bicycle chassis with per-axle tyres, integrated at 1/60 s with 5 substeps. It stays deterministic and uses the same `Race` API.

- **Chassis:** `chassis(state, P, controls, dt)` is a pure function (no track access). Body velocity and yaw are integrated in world space. Yaw inertia is `P.k2 = 0.2·wheelbase²`.
- **Tyres:** each axle uses a Pacejka-lite lateral curve (`TYRE.B`, `TYRE.C`) inside a friction ellipse. Longitudinal demand is capped at the axle peak. Peak capacity grows with load to the power 0.92, so transfer costs total grip.
- **Load transfer:** longitudinal shifts front/rear from the last substep's acceleration. Lateral shifts side to side. Both use the `cgHeight / wheelbase` and `cgHeight / track` ratios.
- **Locked tyres:** braking past the peak without ABS locks the wheel. A locked tyre uses sliding friction against its own velocity (about 0.78 of peak). The handbrake locks the rear (`TYRE.HB` caps its force).
- **Surfaces:** road / kerb / off-road (scaled by the `offroad` stat) / ice / sand / wet mu tables. `gripMul` (weather) applies on top. Standing water (hydroplaning) reduces grip above about 25 m/s in wet weather.
- **Tyre state:** `k.tyreT` (temperature, warms grip) and `k.tyreWear` (small, capped at 12%).
- **Speed-sensitive steering:** road-wheel angle drops up to 45% at top speed.

### Per-vehicle fields (`js/core/vehicles.js`)

`VEHICLE_PHYS[id]` holds optional fields; missing ones fall back to `PHYS_DEFAULT`.

| key | meaning |
|---|---|
| `drive` | `'rwd'` \| `'fwd'` \| `'awd'` (AWD splits 50/50) |
| `bal` | static front weight fraction |
| `cg` | CG height (m) |
| `wb` | wheelbase (m) |
| `track` | track width (m) |
| `df` | aero downforce 0..1 |
| `grip` | tyre grip multiplier |
| `ind` | `'na'` \| `'turbo'` (lag, blow-off) \| `'blower'` (instant) \| `'ev'` |
| `gears` | gear count (6 typical, 1 for EV). Ratios are geometric from 0.22 to top gear. |

`GRIP_SCALE` (currently 1.35) scales the whole tyre budget. It was tuned so AI lap times stay near the pre-chassis baseline.

### Drivetrain

- Torque curve with a gearbox of `gears` ratios, shift cut, rev limiter, and engine braking (`k.nr`).
- Auto shifts on rpm and load, with earlier kick-down under throttle.
- Launch control: hold throttle and brake together at a standstill. Releasing gives a short burst (`k.launch`, `k.launchT`).
- Turbo: boost builds with lag (`k.turbo`), and the blower is instant.

### Driver assists

- Levels: `settings.assists` = `'off'` \| `'standard'` \| `'full'`. Default is `'standard'`, and unknown values also map to standard.
- `off`: no ABS, no TC.
- `standard`: ABS and traction control.
- `full`: ABS, TC, stability control (yaw pulled toward what the steering asks for, within grip), steering assist (trims lock when the rear slides), and the `line` flag (racing-line / braking guide, UI only, not rendered).
- Wiring: `main.js` `playRace` calls `setRaceAssists(store.profile.settings.assists)`. The module default is read by every `Race` constructed without `opts.assists`. AI always runs with ABS and TC.
- Overriding per race: `new Race({ assists: 'full' })`, or an object such as `{ abs: true, tc: false }`.

### Collisions and walls

- Car-to-car contact is mass-aware. A glancing hit applies Coulomb friction along the contact tangent (mu 0.25), which spins both cars (yaw changes are clamped to ±1.2 rad/s).
- Walls bleed tangential speed in proportion to the impact (scrape), and the friction nudges the nose (clamped to ±1.5 rad/s).

### Visuals

`updateKartVisual` uses `k.roll` (lateral load), `k.pitch` (fore-aft load), `k.squat` (rear squat under power), `k.wheelSpin` (drive slip) and `k.wheelLock` (locked wheels). All are smoothed in `stepKart`.

### Audio hook

`audio.updateEngine(...)` accepts optional `turbo` (0..1, use `k.turbo`) and `wheelLock` (0..1, use `k.wheelLock`). These are not yet passed from `game.js`.

### Tests

- `node tools/test-physics.mjs`: includes understeer gradient sign, weight transfer, ABS stopping distance < locked, power oversteer (RWD vs FWD), handbrake rotation, TC on ice, assists, gearbox, glancing contact spin, tyre state bounds and determinism.
- `node tools/sim.mjs`: prints best lap per track and skill. Exit code 1 if any race fails to finish, respawns, or has a lap time outside 15–150 s.

### Known gaps

- Nothing was tested by feel. Numbers are tuned against sim lap times and stability checks only.
- The handbrake spins a kart violently at high speed. Drifting is physically driven, so tier boosts rarely fire.
- Ice (frost) is grip-limited now and about 25–40% slower than before.
- Skill spread on redwood and ridge was already flat before this change and is still flat.

## Visual realism notes
- Settings keys read by the renderer (all default **on** when unset): `motionBlur` (speed radial blur), `reflections` (environment light/reflections at 50% when off), `glare` (sun halo when facing the sun). The settings screen does not expose them yet.
- Quality tiers are unchanged: low = direct render, medium = HDR + grade, high = MSAA 4 + bloom + PCFSoft shadows.
- Wet races: tarmac puddles follow the weather wetness (world-space noise mask, no extra draw calls).
- Each car has a ground-contact blob (one instanced draw for all cars); brake discs and tail lamps glow with the physics' brake pressure.

## Graphics pipeline (sky, light, shadows, post)

Files: `js/render/post.js` (post chain), `js/render/sky.js` (HDR sky + environment), `js/game.js` (sun/shadow/quality setup), Settings > Graphics in `js/ui/screens.js`, defaults in `js/store.js`.

**Frame order** (medium and high; low renders straight to the canvas):

1. Scene drawn into an HDR target (half-float, linear) with a depth texture. No MSAA: a multisampled depth texture did not resolve reliably and corrupted the depth-based fog and shafts. Anti-aliasing is SMAA instead.
2. **Atmos pass** (one full-screen quad): per-pixel camera motion blur (High), exponential height fog that takes the sun's colour (in-scatter), and radial light shafts that only let sky samples through.
3. **GTAO** ambient occlusion at half resolution (High by default; Medium if forced on).
4. **Bloom** (High only, unchanged).
5. **SMAA 1x** edge anti-aliasing.
6. **Grade**: the existing radial speed blur and chromatic fringe, then lift / gamma / gain, split-toning, saturation and contrast, halation (High), sun glare, film grain, vignette, impact flash.
7. **OutputPass**: ACES filmic tone mapping and sRGB, as before.

**Sky and light.** `createSky` now renders the sun as an HDR disc (about 22–26x white, so it blooms and lights reflections) and moonlit themes use an HDR moon. `setSunDir` points the visible disc, the directional light and therefore the shadows at one direction. `buildSkyEnv` renders the same sky into the PMREM environment once per scene, so reflections see the sun. The old generic environment from `world.js` is replaced at scene build.

**Shadows.** The shadow frustum follows the kart and snaps in light space to whole shadow texels, which stops shimmer. Sizes: High 4096 map, ±34 m; Medium 2048, ±40 m; Low 1024, ±48 m. High uses PCFSoft; Medium uses PCF with radius 1.5. Shadows end at the frustum edge (there is no cascade and no distance fade).

**Per-pass cost** (render passes measured per frame with `renderer.render` calls, same session):

| Pass | Cost | Tier |
| --- | --- | --- |
| Scene + shadow map | the scene (as before), shadow map now 4096 on High | all |
| Atmos (motion blur 8 taps, depth fog, shafts 8 taps) | one full-screen quad, 9 depth reads per pixel | medium: fog + 5-tap shafts; high: all |
| GTAO | an extra full scene pass with normal material (about the scene's draw calls again), plus AO, denoise and blend quads, half-res targets | high; medium if forced |
| Bloom | as before | high |
| SMAA | three full-screen quads, two half-float targets | medium + high |
| Grade | one quad, up to 10 radial taps, plus 8 halation taps on high | all |

Measured `renderer.render` calls per frame on apex: low 1, medium 7 (12 with AO forced on), high 20 with everything off and 25 with AO on. Draw-call totals swing with the visible set as the car moves, so they were not used for comparison. Swiftshader cannot give real frame times, so the GPU cost itself is unmeasured.

**Settings > Graphics** (`store.js` defaults):

- `ao`: `auto` | `on` | `off` (auto = High only).
- `volumetric`: `auto` | `on` | `off` (fog and light shafts; auto = High and Medium).
- `shadows`: `auto` | `low` | `medium` | `high` (auto follows the tier).
- `motionBlur`: boolean, default on. It gates the per-pixel camera blur (High only) and the existing speed blur.
- `reflections`, `glare`: booleans, default on.

Changing a Graphics setting calls `applyQuality()`. Quality and Graphics settings are re-read before every scene and garage build, because the settings proxy can load after the `Game` is constructed.

**Looks.** `POST_LOOK` in `game.js` has one entry per track id (apex, dune, frost, cove, redwood, ridge, canyon, iowacity, neon), per arena look and per theme alias. Each sets bloom, lift/gain/gamma, split-toning, halation, grain, height fog density and in-scatter, and light-shaft strength. Weather scales fog density and shafts (`WEATHER_FX`).

**Known limits.** Motion blur is camera-only: karts are not blurred by their own velocity. Shadows have no cascades or distance fade. GTAO is a second full scene pass, so it is the largest single cost. SMAA works on HDR input before the grade. Cloud shadows do not exist.

## Procedural surface detail (render tiers)

- `js/render/proctex.js`: tileable baked sets (albedo, normal, roughness) for asphalt, concrete, grass, sand, dirt, snow, rock, brick, plaster and metal panels, cached per size; a world-space macro-variation hook; shader bump for geometry without UVs; clearcoat orange peel; height-based AO for merged car parts.
- `js/render/subsurface.js`: `applySSS(material, {color, strength, power, thickness})`, a wrapped-diffuse plus transmission term (item boxes, helmets).
- `js/render/gfx.js`: `detailFlags(quality)` and `setDetailQuality(q)`. Low = plain materials, Medium = 256 px normal/roughness maps, High = 512 px maps plus macro variation, planar water, SSS, clearcoat peel and AO.
- Planar water at High uses `vendor/addons/objects/Reflector.js` at half resolution. Vehicles use `setVehicleLod(v, dist)` (game.js render loop) to hide trim beyond 35 m.

## Particles, volumetric light and weather (fx pass)

- `js/render/particles2.js`: `ParticlePool` = instanced billboards with typed-array state written in place (no per-frame allocation). One mesh per pool, so one draw call per pool. Per-instance `aPos/aVel/aSize/aCol/aMeta`; `aSize.y > 0` turns a particle into a velocity-aligned streak. The vertex shader adds a cheap curl-like swirl; the fragment shader samples a procedural 2x2 alpha atlas (`particleAtlas()`: smoke wisp, puff, spark glow, flame teardrop) built from the `fbm` in gfx.js at startup.
- Pools (budgets per tier, `TIER` in fx.js): `smoke` (alpha) 260/560/1000, `add` (additive, HDR colour x1.8 so it blooms) 360/700/1100, `solid` (alpha debris, leaves, confetti) 160/300/420 for Low/Medium/High. Shock rings are one instanced mesh (3/4/6 slots).
- Lighting on particles: `uLit` is a tint from the sun and hemisphere lights (`Effects.update` takes `{sun, hemi}`). Near-camera fade and ground-contact fade are applied in the fragment shader. There is no scene depth texture, so this is not true soft-particle depth.
- Emitters (fx.js): `tireSmoke`, `dust`, `clods` (surface debris), `spark` (streaks), `boostFlame`, `waterSpray` (rooster tails on wet road), `exhaust` (cold-start idle cloud), `brakeSpark`, `debris`, `explosion` + `shockwave` + `column` (smoke column with wind drift), `blast`, `burst`, `leaves`, `confetti` (finish). Older callers (`weapons.js`, `game.js`) keep the `add.emit` / `smoke.emit` signature with optional `cell, stretch, turb, bounce` at the end.
- `js/render/lights.js` (`VolumeLights`): headlight and tail-light cones (instanced, for the 2 nearest karts, night / dusk / rain / storm / fog only; they replace the old per-kart beam meshes), neon halos along the track (HDR, falloff by radius; Neon Harbor, Neon Foundry, Orbital Dock, Reactor Core), world-anchored 5x5-tile fog banks in 3 layers (volumetric tier), redwood light shafts, desert heat-haze sheet, dust motes and leaves.
- Volumetrics follow Settings > Graphics > Volumetric (`gfx.volumetric`, on for Medium and High by default). Low has no fog banks, shafts or shimmer.
- Bloom: additive pools and halos are HDR, and the `toneMapped: false` materials feed the existing UnrealBloomPass. The UI is untouched.
- Known gaps: no scene depth-based soft particles; the heat shimmer is an additive haze, not a refraction; no sandstorm weather kind; weather rain/snow streaks are unchanged from before.
