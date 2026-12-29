// Track thumbnails drawn on a canvas (theme art + glowing track outline), cached as data URLs.
import { getTrack } from '../core/tracks.js';
const THEME_ART = {
  stadium: ['#1b2a63', '#ff9a63', '#3a8c44'], desert: ['#3b82d8', '#ffe0a8', '#e0b070'], winter: ['#16306b', '#ffc9a0', '#e9f1ff'],
  beach: ['#2f7fd6', '#ffd7a8', '#27c3cf'], forest: ['#7fb0c8', '#eef4de', '#3f6a38'], city: ['#04061a', '#6b2a78', '#162040'], town: ['#4f8fd8', '#cfe6ff', '#8a8d94'],
  crater: ['#2b2456', '#f0a070', '#8a4a34'], foundry: ['#06070c', '#ff7a2a', '#1a1d28'], skyport: ['#2f7fd6', '#ffe1b0', '#1d6aa0'],
  colosseum: ['#3d62b4', '#f0c08a', '#c99a64'], junkyard: ['#2a2d36', '#c8875a', '#4a4038'], orbital: ['#02040c', '#243a6e', '#2c3550'],
  frozenlake: ['#0b1f55', '#d2ecff', '#e6f4ff'], pirate: ['#2a86dc', '#ffe0b0', '#e0c08a'], reactor: ['#0c0406', '#c2481e', '#2a0f12'],
};
// Landmark silhouettes on the horizon for the new looks.
function silhouette(g, look, w, h, seed) {
  const base = h * 0.62;
  g.fillStyle = 'rgba(12,8,18,0.5)';
  if (look === 'crater') { // central butte with the ruined tower, rim mesas
    g.beginPath(); g.moveTo(w * 0.34, base); g.lineTo(w * 0.41, base - h * 0.2); g.lineTo(w * 0.59, base - h * 0.2); g.lineTo(w * 0.66, base); g.fill();
    g.fillRect(w * 0.47, base - h * 0.33, w * 0.05, h * 0.14);
    g.beginPath(); g.moveTo(w * 0.02, base); g.lineTo(w * 0.1, base - h * 0.12); g.lineTo(w * 0.2, base); g.fill();
    g.beginPath(); g.moveTo(w * 0.82, base); g.lineTo(w * 0.9, base - h * 0.16); g.lineTo(w * 0.98, base); g.fill();
  } else if (look === 'foundry') { // smokestacks and a gantry girder
    for (const [x, hh] of [[0.1, 0.34], [0.18, 0.26], [0.8, 0.38], [0.88, 0.3]]) g.fillRect(w * x, base - h * hh, w * 0.025, h * hh);
    g.fillRect(w * 0.42, base - h * 0.3, w * 0.22, h * 0.02); g.fillRect(w * 0.42, base - h * 0.3, w * 0.01, h * 0.3);
  } else if (look === 'skyport') { // hangars and a control tower
    g.beginPath(); g.moveTo(w * 0.08, base); g.lineTo(w * 0.08, base - h * 0.02); g.arc(w * 0.18, base - h * 0.02, w * 0.1, Math.PI, 0); g.lineTo(w * 0.28, base); g.fill();
    g.beginPath(); g.moveTo(w * 0.36, base); g.lineTo(w * 0.36, base - h * 0.02); g.arc(w * 0.46, base - h * 0.02, w * 0.1, Math.PI, 0); g.lineTo(w * 0.56, base); g.fill();
    g.fillRect(w * 0.7, base - h * 0.3, w * 0.02, h * 0.3); g.fillRect(w * 0.66, base - h * 0.33, w * 0.1, h * 0.04);
  }
}
const cache = new Map();
export function trackThumb(trackId, w = 480, h = 270) {
  const key = trackId + w;
  if (cache.has(key)) return cache.get(key);
  const t = getTrack(trackId), look = t.def.look || t.theme, [c0, c1, c2] = THEME_ART[look];
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, c0); sky.addColorStop(0.62, c1); sky.addColorStop(0.621, c2); sky.addColorStop(1, c2);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  // horizon silhouettes
  g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.moveTo(0, h * 0.62);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.62 - (Math.sin(x * 0.03 + t.length) * 9 + Math.sin(x * 0.011) * 16 + 16)); g.lineTo(w, h * 0.62); g.fill();
  silhouette(g, look, w, h, t.length);
  if (t.theme === 'city') { g.fillStyle = '#0b0f26'; for (let x = 0; x < w; x += 22) { const bh = 30 + ((x * 7919) % 60); g.fillRect(x, h * 0.62 - bh, 18, bh); g.fillStyle = '#ffe9a0'; for (let y = h * 0.62 - bh + 6; y < h * 0.62 - 4; y += 9) if (((x + y) * 31) % 5 < 2) g.fillRect(x + 4, y, 3, 4); g.fillStyle = '#0b0f26'; } }
  // track outline
  const b = t.bounds(0), pad = 34, sx = (w - pad * 2) / (b.maxX - b.minX), sz = (h * 0.8 - pad) / (b.maxZ - b.minZ), s = Math.min(sx, sz);
  const ox = (w - (b.maxX - b.minX) * s) / 2, oy = h * 0.14;
  const P = (i) => [ox + (t.X[i] - b.minX) * s, oy + (b.maxZ - t.Z[i]) * s * 0.78 + h * 0.05];
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = () => { g.beginPath(); for (let i = 0; i <= t.N; i += 2) { const [x, y] = P(i % t.N); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); };
  path(); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 15; g.stroke();
  path(); g.strokeStyle = '#2b3140'; g.lineWidth = 11; g.stroke();
  path(); g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; g.setLineDash([7, 8]); g.stroke(); g.setLineDash([]);
  for (const z of t.zones) { g.beginPath(); for (let i = z.i0; i <= z.i1; i++) { const [x, y] = P(i % t.N); i === z.i0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.strokeStyle = z.type === 'ice' ? '#bfe6ff' : z.type === 'sand' ? '#f0c878' : '#6aa8ff'; g.lineWidth = 6; g.stroke(); }
  // arena cover: drawn at its true footprint (box corners pushed through the same world-to-pixel map)
  const Q = (x, z) => [ox + (x - b.minX) * s, oy + (b.maxZ - z) * s * 0.78 + h * 0.05];
  for (const o of t.obstacles || []) {
    g.fillStyle = '#161922'; g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
    g.beginPath();
    if (o.type === 'circle') { const [px, py] = Q(o.x, o.z); g.arc(px, py, Math.max(1.5, o.r * s), 0, 7); }
    else {
      const ax = o.ax, az = o.az, bx = o.bx, bz = o.bz, hw = o.hw, hd = o.hd;
      [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([u, v], k) => { const [px, py] = Q(o.x + ax * u + bx * v, o.z + az * u + bz * v); k ? g.lineTo(px, py) : g.moveTo(px, py); });
    }
    g.closePath(); g.fill(); g.stroke();
  }
  const [sx0, sy0] = P(0); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(sx0, sy0, 6.5, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 2; g.stroke();
  const url = cv.toDataURL('image/jpeg', 0.86); cache.set(key, url); return url;
}

// Map emblems: a bold flat badge per theme (used wherever a small map icon is needed).
const EMBLEM = {
  stadium: ['#ff9a3d', '<path d="M8 30h32M12 30V18l12-6 12 6v12M20 30v-8h8v8" />'],
  desert: ['#ffb830', '<circle cx="34" cy="14" r="5"/><path d="M10 36h28M20 36V20M20 26h-5v-6M20 24h5v-5"/>'],
  winter: ['#7fd4ff', '<path d="M24 8v32M10 16l28 16M10 32l28-16M20 10l4 4 4-4M20 38l4-4 4 4"/>'],
  beach: ['#2ee0c8', '<path d="M6 34q6-6 12 0t12 0 12 0M26 30V14M26 14q-8-2-12 4M26 14q8-2 12 4M26 14q-3-5-9-5"/>'],
  forest: ['#5fd16a', '<path d="M24 8l10 12h-6l8 10H12l8-10h-6zM24 30v8"/>'],
  city: ['#ff4fa8', '<path d="M8 38V22h8v16M16 38V12h10v26M26 38V20h8v18M34 38V26h6v12M20 18h2M20 24h2M20 30h2"/>'],
  town: ['#ffd21f', '<path d="M8 38h32M12 38V26h24v12M16 26v-4h16v4M24 22v-4M20 18a4 4 0 018 0M24 12v-3"/>'],
  crater: ['#ff8a4a', '<path d="M4 38h40M8 38l5-14h22l5 14M16 24l2-8h12l2 8M24 16V8M20 8h8"/>'],
  foundry: ['#ff7a2a', '<path d="M6 38h36M10 38V16h5v22M20 38V10h5v28M30 38V20h8v18M8 16h30M26 16v-5h6v5"/>'],
  skyport: ['#7fd4ff', '<path d="M6 38h36M9 38V28a7 7 0 0114 0v10M28 38V16h4v22M24 16h12M30 10v6"/>'],
  colosseum: ['#ffc46a', '<path d="M6 38h36M9 38V22h30v16M13 22V14M19 22V14M25 22V14M31 22V14M37 22V14M8 14h32"/>'],
  junkyard: ['#ffb020', '<path d="M6 38h36M10 38V30h10v8M24 38V24h14v14M12 30v-4h6v4M28 24v-6h6v6"/>'],
  orbital: ['#5fd8ff', '<circle cx="24" cy="24" r="14"/><path d="M6 24h36M24 6v36M11 13l26 22"/>'],
  frozenlake: ['#bfeaff', '<path d="M6 36h36M14 36l4-14 4 14M26 36l5-18 5 18"/><path d="M24 8v8M20 12l4 4 4-4"/>'],
  pirate: ['#ffd23f', '<path d="M6 36q6-5 12 0t12 0 12 0M24 32V10M24 10l10 12H24M24 10L14 22h10"/>'],
  reactor: ['#ff7a1a', '<circle cx="24" cy="24" r="12"/><circle cx="24" cy="24" r="4"/><path d="M24 6v6M24 36v6M6 24h6M36 24h6"/>'],
};
export function trackIcon(trackId, size = 44) {
  const t = getTrack(trackId), [c, d] = EMBLEM[t.def.look || t.theme] || EMBLEM.stadium;
  return `<svg class="temblem" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><path d="M6 6h36l0 28-18 9L6 34z" fill="#10131c" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"/><g transform="translate(5 3) scale(.78)" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`;
}
