// Vehicle roster: stats feed the physics, `look` feeds the 3D builders.
// Stat scale is 0..1 (shown as bars in the garage).
export const VEHICLES = [
  {
    id: 'comet', type: 'kart', name: 'Comet',
    price: 0, cls: 'Kart',
    blurb: 'The all-rounder. Predictable, forgiving, quick off the line.',
    stats: { speed: 0.6, accel: 0.6, handling: 0.6, weight: 0.5 },
    look: { width: 1.7, nose: 1.0, wing: 'tall', tire: 1.0, engine: 'twin', roll: false },
  },
  {
    id: 'bruiser', type: 'kart', name: 'Bruiser',
    price: 700, cls: 'Kart',
    blurb: 'Heavy, wide, and fast on the long straights. Slow to wind up.',
    stats: { speed: 0.88, accel: 0.32, handling: 0.4, weight: 0.9 },
    look: { width: 1.95, nose: 0.75, wing: 'wide', tire: 1.22, engine: 'big', roll: true },
  },
  {
    id: 'whisper', type: 'kart', name: 'Whisper',
    price: 400, cls: 'Kart',
    blurb: 'Featherweight with razor turn-in. Out-accelerates everything.',
    stats: { speed: 0.4, accel: 0.88, handling: 0.9, weight: 0.22 },
    look: { width: 1.5, nose: 1.35, wing: 'slim', tire: 0.9, engine: 'single', roll: false },
  },
  {
    id: 'pip', type: 'car', name: 'Pip',
    price: 0, cls: 'Compact',
    blurb: 'A retro city mini. Tiny, tossable, and surprisingly punchy.',
    stats: { speed: 0.42, accel: 0.8, handling: 0.82, weight: 0.3 },
    look: { model: 'pip' },
  },
  {
    id: 'dart', type: 'car', name: 'Rally Dart',
    price: 550, cls: 'Compact',
    blurb: 'A turbo hatch built for loose surfaces. Grippy and balanced.',
    stats: { speed: 0.72, accel: 0.66, handling: 0.62, weight: 0.55 },
    look: { model: 'dart' },
  },
  {
    id: 'roadster', type: 'car', name: 'Roadster Zero',
    price: 800, cls: 'Sport',
    blurb: 'A low open-top roadster with a long top speed and a wide arc.',
    stats: { speed: 0.82, accel: 0.5, handling: 0.52, weight: 0.45 },
    look: { model: 'roadster' },
  },
  {
    id: 'fennec', type: 'car', name: 'Fennec RS', price: 900, cls: 'Compact',
    blurb: 'A hot hatch with a big wing, bigger attitude, and zero understeer excuses.',
    stats: { speed: 0.7, accel: 0.78, handling: 0.8, weight: 0.42 },
    look: { model: 'fennec' },
  },
  {
    id: 'mesa', type: 'car', name: 'Mesa 4x4', price: 1100, cls: 'Truck',
    blurb: 'Lifted pickup on chunky all-terrains. Heavy, steady, and happiest off the tarmac.',
    stats: { speed: 0.62, accel: 0.55, handling: 0.5, weight: 0.85, offroad: 0.9 },
    look: { model: 'mesa' },
  },
  {
    id: 'marauder', type: 'car', name: 'Marauder 69', price: 1300, cls: 'Muscle',
    blurb: 'A classic fastback muscle coupe. Big noise, big stripes, big slides.',
    stats: { speed: 0.8, accel: 0.7, handling: 0.48, weight: 0.78 },
    look: { model: 'marauder' },
  },
  {
    id: 'brawler', type: 'car', name: 'Brawler R/T', price: 1600, cls: 'Muscle',
    blurb: 'Four-door muscle with a long hood and a louder attitude. Monstrous pull, heavy hands.',
    stats: { speed: 0.93, accel: 0.82, handling: 0.46, weight: 0.88 },
    look: { model: 'brawler' },
  },
  {
    id: 'kestrel', type: 'car', name: 'Kestrel GT', price: 1900, cls: 'Sport',
    blurb: 'A razor-sharp grand-touring coupe. Balanced, precise, and quick everywhere.',
    stats: { speed: 0.85, accel: 0.8, handling: 0.92, weight: 0.55 },
    look: { model: 'kestrel' },
  },
  {
    id: 'zephyr', type: 'car', name: 'Zephyr EV', price: 2600, cls: 'Electric',
    blurb: 'Electric hyper-sedan. Silent, instant torque, and a seriously long stride.',
    stats: { speed: 0.9, accel: 0.97, handling: 0.78, weight: 0.7 },
    look: { model: 'zephyr' },
  },
  {
    id: 'vortex', type: 'car', name: 'Vortex LX', price: 3500, cls: 'Super',
    blurb: 'Mid-engine wedge supercar. The fastest thing here, and it knows it. Twitchy.',
    stats: { speed: 0.99, accel: 0.93, handling: 0.88, weight: 0.4 },
    look: { model: 'vortex' },
  },
  // ---- season 2 additions (each has its own model in js/render/vehicles.js)
  {
    id: 'hopper', type: 'car', name: 'Hopper Kei', price: 300, cls: 'Mini',
    blurb: 'Tiny flatbed kei truck. Cheap, nimble, and gutless on the straights.',
    stats: { speed: 0.42, accel: 0.8, handling: 0.8, weight: 0.22 },
    look: { model: 'hopper' }, radius: 1.3,
  },
  {
    id: 'trike', type: 'car', name: 'Tri-Ryder', price: 350, cls: 'Trike',
    blurb: 'Three-wheeler in a bubble pod. Pivots on a coin and runs out of road early.',
    stats: { speed: 0.36, accel: 0.9, handling: 0.92, weight: 0.14 },
    look: { model: 'trike' }, radius: 1.1,
  },
  {
    id: 'jackal', type: 'car', name: 'Jackal Buggy', price: 500, cls: 'Offroad',
    blurb: 'Open-wheel dune buggy on a roll cage. Floats over sand and gravel; tarmac grip is a suggestion.',
    stats: { speed: 0.62, accel: 0.78, handling: 0.7, weight: 0.3, offroad: 0.95 },
    look: { model: 'buggy' }, radius: 1.35,
  },
  {
    id: 'courier', type: 'car', name: 'Courier Van', price: 500, cls: 'Van',
    blurb: 'Boxy delivery van. Heavy, slow to pull, and very hard to push around.',
    stats: { speed: 0.58, accel: 0.42, handling: 0.42, weight: 0.9 },
    look: { model: 'courier' }, radius: 1.65,
  },
  {
    id: 'trailhound', type: 'car', name: 'Trailhound Estate', price: 650, cls: 'Rally',
    blurb: 'Rally wagon with a roof rack, spot lamps and a spare on the tailgate. Dependable everywhere.',
    stats: { speed: 0.66, accel: 0.6, handling: 0.66, weight: 0.6, offroad: 0.75 },
    look: { model: 'trailhound' },
  },
  {
    id: 'belle', type: 'car', name: 'Belle 1934', price: 1000, cls: 'Classic',
    blurb: 'Pre-war open tourer with wire wheels and a long bonnet. Elegant, and slightly scary in the corners.',
    stats: { speed: 0.6, accel: 0.48, handling: 0.58, weight: 0.62 },
    look: { model: 'belle' },
  },
  {
    id: 'ember', type: 'car', name: 'Ember Rod', price: 1200, cls: 'Classic',
    blurb: 'Hot rod with a chrome blower poking out of the bonnet. Big torque, small cockpit, no excuses.',
    stats: { speed: 0.78, accel: 0.8, handling: 0.42, weight: 0.6 },
    look: { model: 'ember' },
  },
  {
    id: 'sheriff', type: 'car', name: 'Sheriff Interceptor', price: 1450, cls: 'Cruiser',
    blurb: 'Pursuit-spec sedan with a roof light bar and heavy-duty springs. It always catches up.',
    stats: { speed: 0.84, accel: 0.72, handling: 0.6, weight: 0.76 },
    look: { model: 'sheriff', roofY: 1.5 },
  },
  {
    id: 'titan', type: 'car', name: 'Titan Crusher', price: 2200, cls: 'Monster',
    blurb: 'Monster truck on five-foot tyres. Flattens everything in its path and takes forever to stop.',
    stats: { speed: 0.52, accel: 0.5, handling: 0.32, weight: 1.0, offroad: 1.0 },
    look: { model: 'titan' }, radius: 1.9,
  },
  {
    id: 'bulwark', type: 'car', name: 'Bulwark APC', price: 2000, cls: 'Combat',
    blurb: 'Armoured personnel carrier with a roof turret ring. Built for the deathmatch, not the podium.',
    stats: { speed: 0.5, accel: 0.4, handling: 0.34, weight: 1.0, offroad: 0.6 },
    look: { model: 'bulwark', roofY: 1.4 }, radius: 1.8,
  },
  {
    id: 'sovereign', type: 'car', name: 'Sovereign Limo', price: 2100, cls: 'Luxury',
    blurb: 'Stretched chauffeur limo with a rear bench and chrome everywhere. Ridiculous, and it still goes.',
    stats: { speed: 0.78, accel: 0.5, handling: 0.42, weight: 0.95 },
    look: { model: 'sovereign' }, radius: 1.75,
  },
  {
    id: 'halo', type: 'car', name: 'Halo Hover', price: 2800, cls: 'Hover',
    blurb: 'Futuristic hover-style coupe with a bubble canopy and a glowing light strip. Looks like it floats. Mostly does.',
    stats: { speed: 0.86, accel: 0.9, handling: 0.85, weight: 0.3 },
    look: { model: 'halo' },
  },
  {
    id: 'corona', type: 'car', name: 'Corona R', price: 4000, cls: 'Hyper',
    blurb: 'Low, wide hypercar with a bubble canopy and quad exhausts. Faster than the Vortex, and it sounds it.',
    stats: { speed: 0.98, accel: 0.9, handling: 0.86, weight: 0.38 },
    look: { model: 'corona' },
  },
];

// Garage display order (cheapest first within each family) and the free starters everyone owns.
export const STARTER_VEHICLES = ['comet', 'pip'];
export const VEHICLE_ORDER = ['comet', 'pip', 'hopper', 'whisper', 'trike', 'jackal', 'dart', 'courier', 'trailhound', 'bruiser', 'belle', 'roadster', 'fennec', 'ember', 'mesa', 'marauder', 'sheriff', 'brawler', 'kestrel', 'halo', 'titan', 'bulwark', 'sovereign', 'zephyr', 'vortex', 'corona'];

// Garage filter families. Each car class belongs to one family; the garage shows one family tab at a time.
export const FAMILIES = ['All', 'Kart', 'Small', 'Sport', 'Muscle', 'Classic', 'Off-road', 'Work', 'Future'];
const FAMILY_BY_CLS = {
  Kart: 'Kart', Mini: 'Small', Trike: 'Small', Compact: 'Small',
  Sport: 'Sport', Super: 'Sport', Hyper: 'Sport', Luxury: 'Sport',
  Muscle: 'Muscle', Classic: 'Classic',
  Offroad: 'Off-road', Rally: 'Off-road', Truck: 'Off-road', Monster: 'Off-road',
  Van: 'Work', Cruiser: 'Work', Combat: 'Work',
  Electric: 'Future', Hover: 'Future',
};
export const familyOf = (v) => FAMILY_BY_CLS[v.cls] || 'Sport';

export const VEHICLE_BY_ID = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));

export const PAINTS = [
  { id: 'crimson', name: 'Crimson', color: '#e0243a', accent: '#ffd23f' },
  { id: 'tangerine', name: 'Tangerine', color: '#ff7a1a', accent: '#1b2a49' },
  { id: 'sun', name: 'Sunburst', color: '#ffc61a', accent: '#d7263d' },
  { id: 'lime', name: 'Volt', color: '#8ee000', accent: '#10151f' },
  { id: 'emerald', name: 'Emerald', color: '#0fa968', accent: '#f4f4f4' },
  { id: 'teal', name: 'Lagoon', color: '#12b5b0', accent: '#ff5d8f' },
  { id: 'azure', name: 'Azure', color: '#1d6fe8', accent: '#f4f4f4' },
  { id: 'indigo', name: 'Indigo', color: '#4b3fd6', accent: '#7dffd8' },
  { id: 'violet', name: 'Violet', color: '#9a3ff0', accent: '#ffe14d' },
  { id: 'rose', name: 'Rose', color: '#ff4f9a', accent: '#ffffff' },
  { id: 'graphite', name: 'Graphite', color: '#3b4252', accent: '#ff5a36' },
  { id: 'pearl', name: 'Pearl', color: '#eef1f6', accent: '#e0243a' },
];
export const PAINT_BY_ID = Object.fromEntries(PAINTS.map((p) => [p.id, p]));

export const STRIPES = [
  { id: 'none', name: 'Clean' },
  { id: 'dual', name: 'Twin Stripe' },
  { id: 'chevron', name: 'Chevron' },
  { id: 'checker', name: 'Checker' },
];

// Global tyre grip scale (m/s^2 budget multiplier). Tuned so lap times stay near the pre-chassis baseline.
export const GRIP_SCALE = 1.35;
// Chassis / drivetrain data for the sim (optional; see README "Vehicle physics").
// drive: 'rwd' | 'fwd' | 'awd'   bal: front static weight fraction   cg: CG height (m)   wb: wheelbase (m)
// track: track width (m)   df: aero downforce 0..1   grip: tyre grip multiplier   ind: 'na' | 'turbo' | 'blower' | 'ev'
// gears: gearbox ratios (1 = single-speed EV reduction)
export const VEHICLE_PHYS = {
  comet:      { drive: 'rwd', bal: 0.42, cg: 0.22, wb: 1.6, track: 1.0, df: 0.15, grip: 1.00, ind: 'na',     gears: 6 },
  bruiser:    { drive: 'rwd', bal: 0.45, cg: 0.30, wb: 1.7, track: 1.1, df: 0.05, grip: 0.95, ind: 'na',     gears: 6 },
  whisper:    { drive: 'rwd', bal: 0.40, cg: 0.20, wb: 1.45, track: 0.95, df: 0.15, grip: 1.00, ind: 'na',   gears: 6 },
  pip:        { drive: 'fwd', bal: 0.60, cg: 0.40, wb: 2.2, track: 1.3, df: 0.00, grip: 0.95, ind: 'na',     gears: 5 },
  dart:       { drive: 'awd', bal: 0.56, cg: 0.42, wb: 2.3, track: 1.4, df: 0.05, grip: 1.00, ind: 'turbo',  gears: 6 },
  roadster:   { drive: 'rwd', bal: 0.52, cg: 0.42, wb: 2.4, track: 1.45, df: 0.05, grip: 0.98, ind: 'na',    gears: 6 },
  fennec:     { drive: 'awd', bal: 0.55, cg: 0.42, wb: 2.5, track: 1.45, df: 0.35, grip: 1.02, ind: 'turbo', gears: 6 },
  mesa:       { drive: 'awd', bal: 0.57, cg: 0.70, wb: 3.2, track: 1.6, df: 0.05, grip: 0.90, ind: 'na',     gears: 6 },
  marauder:   { drive: 'rwd', bal: 0.56, cg: 0.50, wb: 2.8, track: 1.55, df: 0.05, grip: 0.95, ind: 'na',    gears: 6 },
  brawler:    { drive: 'rwd', bal: 0.58, cg: 0.50, wb: 3.0, track: 1.6, df: 0.02, grip: 0.92, ind: 'na',     gears: 6 },
  kestrel:    { drive: 'rwd', bal: 0.50, cg: 0.40, wb: 2.6, track: 1.5, df: 0.25, grip: 1.02, ind: 'na',     gears: 6 },
  zephyr:     { drive: 'awd', bal: 0.52, cg: 0.38, wb: 2.8, track: 1.55, df: 0.10, grip: 1.00, ind: 'ev',    gears: 1 },
  vortex:     { drive: 'rwd', bal: 0.40, cg: 0.32, wb: 2.6, track: 1.6, df: 0.70, grip: 1.05, ind: 'na',     gears: 6 },
  hopper:     { drive: 'fwd', bal: 0.62, cg: 0.45, wb: 1.9, track: 1.2, df: 0.00, grip: 0.90, ind: 'na',     gears: 5 },
  trike:      { drive: 'fwd', bal: 0.60, cg: 0.30, wb: 1.2, track: 1.0, df: 0.00, grip: 0.85, ind: 'ev',    gears: 1 },
  jackal:     { drive: 'rwd', bal: 0.42, cg: 0.40, wb: 2.2, track: 1.5, df: 0.10, grip: 0.85, ind: 'na',     gears: 6 },
  courier:    { drive: 'rwd', bal: 0.60, cg: 0.75, wb: 3.4, track: 1.7, df: 0.00, grip: 0.85, ind: 'na',     gears: 5 },
  trailhound: { drive: 'awd', bal: 0.54, cg: 0.60, wb: 2.7, track: 1.5, df: 0.02, grip: 0.95, ind: 'na',     gears: 6 },
  belle:      { drive: 'rwd', bal: 0.55, cg: 0.55, wb: 3.0, track: 1.4, df: 0.00, grip: 0.80, ind: 'na',     gears: 4 },
  ember:      { drive: 'rwd', bal: 0.55, cg: 0.48, wb: 2.8, track: 1.5, df: 0.00, grip: 0.85, ind: 'blower', gears: 4 },
  sheriff:    { drive: 'rwd', bal: 0.56, cg: 0.50, wb: 2.8, track: 1.55, df: 0.08, grip: 0.95, ind: 'na',    gears: 5 },
  titan:      { drive: 'awd', bal: 0.50, cg: 1.00, wb: 3.2, track: 2.2, df: 0.00, grip: 0.70, ind: 'na',     gears: 4 },
  bulwark:    { drive: 'awd', bal: 0.50, cg: 0.80, wb: 3.0, track: 1.8, df: 0.00, grip: 0.85, ind: 'na',     gears: 4 },
  sovereign:  { drive: 'rwd', bal: 0.56, cg: 0.55, wb: 3.8, track: 1.75, df: 0.02, grip: 0.90, ind: 'na',    gears: 5 },
  halo:       { drive: 'rwd', bal: 0.50, cg: 0.30, wb: 2.5, track: 1.5, df: 0.30, grip: 1.00, ind: 'ev',     gears: 1 },
  corona:     { drive: 'rwd', bal: 0.40, cg: 0.30, wb: 2.5, track: 1.7, df: 0.60, grip: 1.08, ind: 'na',     gears: 6 },
};
const PHYS_DEFAULT = { drive: 'rwd', bal: 0.52, cg: 0.45, wb: 2.5, track: 1.5, df: 0.10, grip: 1.0, ind: 'na', gears: 6 };

// Derive physics constants from the 0..1 stats (and the chassis table above).
export function physicsFor(vehicleId) {
  const v = VEHICLE_BY_ID[vehicleId] || VEHICLES[0];
  const s = v.stats;
  const ph = { ...PHYS_DEFAULT, ...(VEHICLE_PHYS[v.id] || {}) };
  const aLat = (21 + s.handling * 6) * 1.95;  // lateral accel budget (m/s^2)
  const gears = Math.max(1, ph.gears | 0);
  // fraction of top speed reached at redline in each gear: geometric spacing from 0.22 up to top gear
  const ratios = gears > 1 ? Array.from({ length: gears }, (_, i) => Math.pow(0.22, (gears - 1 - i) / (gears - 1))) : [1];
  return {
    vmax: (34 + s.speed * 6) * 1.72,   // m/s  (~63-69 => 140-155 mph)
    accel: (15 + s.accel * 11) * 1.72,   // m/s^2 at standstill
    maxTurn: (1.75 + s.handling * 0.85) * 1.08,  // rad/s at low speed (legacy; the chassis uses steerMax)
    aLat,
    weight: 0.7 + s.weight * 0.9,
    radius: v.radius ?? (v.type === 'car' ? 1.55 : 1.45),
    offroad: s.offroad ?? 0.3,        // 0..1 tolerance of rough surfaces (optional stat)
    // chassis
    grip: aLat * 1.32 * ph.grip * GRIP_SCALE,      // peak tyre budget (m/s^2) at mu 1 before weather / temperature / downforce
    drive: ph.drive, bal: ph.bal, cg: ph.cg, wb: ph.wb, track: ph.track, df: ph.df, ind: ph.ind,
    a: ph.wb * (1 - ph.bal), b: ph.wb * ph.bal,   // CG to front / rear axle (m)
    k2: 0.2 * ph.wb * ph.wb,          // yaw radius of gyration squared (m^2), per unit mass
    steerMax: (v.type === "kart" ? 0.3 : 0.36) * (0.9 + 0.2 * s.handling),   // road-wheel angle at full lock (rad)
    brakeF: 0.62,                     // front share of braking
    gears, ratios,
  };
}
