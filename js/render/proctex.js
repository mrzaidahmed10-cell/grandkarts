// Procedural surface detail: tileable baked texture sets (albedo + normal + roughness), a world-space
// macro-variation hook that breaks up tiling from the chase camera, and shader-side bump helpers for
// geometry that has no UVs (car parts, walls, props). Everything is generated once in JS and cached.
import * as THREE from 'three';
import { detailFlags } from './gfx.js';

// ---------------------------------------------------------------- tileable noise (CPU)
function hash2i(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// value noise on a lattice with independent periods px, py: wraps exactly, so the texture tiles seamlessly
function tn(x, y, px, py, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const ax = ((x0 % px) + px) % px, ay = ((y0 % py) + py) % py;
  const bx = (ax + 1) % px, by = (ay + 1) % py;
  const a = hash2i(ax, ay, seed), b = hash2i(bx, ay, seed), c = hash2i(ax, by, seed), d = hash2i(bx, by, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// fractal sum over a tile of `base` lattice cells (u, v in [0,1))
function tfbm(u, v, base, oct, seed) {
  let s = 0, amp = 0.5, n = 0, f = 1;
  for (let o = 0; o < oct; o++) { s += tn(u * base * f, v * base * f, base * f, base * f, seed + o * 17) * amp; n += amp; amp *= 0.5; f *= 2; }
  return s / n;
}

// ---------------------------------------------------------------- surface recipes
// fn(u, v, px, py, out): out[0] = height 0..1, out[1] = luminance multiplier, out[2] = tint mix (0 base .. 1 alt), out[4] = roughness 0..1
const RECIPES = {
  asphalt(u, v, x, y, o) {
    const tone = tfbm(u, v, 6, 4, 1), agg = tfbm(u, v, 96, 2, 3), pix = hash2i(x, y, 9);
    const crack = 1 - Math.abs(2 * tfbm(u, v, 3, 3, 12) - 1);
    const cm = sstep(0.93, 0.985, crack);
    const tar = sstep(0.66, 0.74, tfbm(u, v, 4, 3, 31));
    o[0] = 0.55 * agg + 0.45 * pix - 0.9 * cm * 0.6 + 0.12 * tone;
    o[1] = 0.8 + 0.3 * (tone - 0.5) + 0.22 * (pix - 0.5) - 0.5 * cm - 0.18 * tar;
    o[2] = tar * 0.6;
    o[4] = 0.8 + 0.12 * (pix - 0.5) - 0.3 * tar + 0.08 * (tone - 0.5);
  },
  concrete(u, v, x, y, o) {
    const blot = tfbm(u, v, 5, 4, 41), pix = hash2i(x, y, 43), pore = sstep(0.985, 0.995, pix);
    o[0] = 0.5 + 0.35 * (blot - 0.5) + 0.2 * (pix - 0.5) - 0.8 * pore;
    o[1] = 0.9 + 0.22 * (blot - 0.5) + 0.12 * (pix - 0.5) - 0.3 * pore;
    o[2] = 0; o[4] = 0.85 + 0.1 * (pix - 0.5) + 0.08 * (blot - 0.5);
  },
  grass(u, v, x, y, o) {
    const blade = tn(u * 96, v * 24, 96, 24, 5) * 0.6 + tn(u * 192, v * 48, 192, 48, 6) * 0.4; // streaks
    const patch = tfbm(u, v, 4, 4, 8), pix = hash2i(x, y, 11);
    o[0] = 0.45 + 0.5 * (blade - 0.5) + 0.15 * (pix - 0.5);
    o[1] = 0.78 + 0.35 * (blade - 0.5) + 0.25 * (patch - 0.5);
    o[2] = sstep(0.4, 0.7, patch) * 0.8;
    o[4] = 0.92 + 0.06 * (blade - 0.5);
  },
  sand(u, v, x, y, o) {
    const warp = tfbm(u, v, 3, 3, 4), fine = hash2i(x, y, 13);
    const rip = 0.5 + 0.5 * Math.sin(2 * Math.PI * (6 * v + 0.35 * warp));
    o[0] = 0.55 * rip + 0.2 * (fine - 0.5) + 0.2 * warp;
    o[1] = 0.86 + 0.2 * (rip - 0.5) + 0.12 * (fine - 0.5);
    o[2] = 0.35 * warp;
    o[4] = 0.93 + 0.05 * (fine - 0.5);
  },
  dirt(u, v, x, y, o) {
    const peb = tn(u * 40, v * 40, 40, 40, 21), pix = hash2i(x, y, 23), blot = tfbm(u, v, 4, 3, 25);
    const pebble = sstep(0.62, 0.7, peb);
    o[0] = 0.4 + 0.4 * pebble + 0.2 * (pix - 0.5);
    o[1] = 0.82 + 0.3 * (blot - 0.5) + 0.22 * (pebble - 0.4) + 0.1 * (pix - 0.5);
    o[2] = pebble * 0.9;
    o[4] = 0.94 - 0.1 * pebble;
  },
  snow(u, v, x, y, o) {
    const drift = tfbm(u, v, 4, 4, 51), spark = sstep(0.985, 0.998, hash2i(x, y, 53));
    o[0] = 0.5 + 0.25 * (drift - 0.5) + 0.1 * (spark);
    o[1] = 0.96 + 0.05 * (drift - 0.5) + 0.2 * spark;
    o[2] = 0.3 * drift;
    o[4] = 0.62 + 0.12 * (drift - 0.5) - 0.12 * spark;
  },
  rock(u, v, x, y, o) {
    const r = 1 - Math.abs(2 * tfbm(u, v, 5, 5, 61) - 1), strata = 0.5 + 0.5 * Math.sin(2 * Math.PI * (4 * v + 0.25 * tfbm(u, v, 3, 2, 63)));
    const pix = hash2i(x, y, 65);
    o[0] = 0.6 * r + 0.25 * strata + 0.15 * (pix - 0.5);
    o[1] = 0.8 + 0.3 * (r - 0.5) + 0.12 * (pix - 0.5);
    o[2] = 0.3 * strata;
    o[4] = 0.82 + 0.12 * (pix - 0.5);
  },
  brick(u, v, x, y, o) { // 4 courses per tile across, 8 rows: grid is integer so it tiles
    const bu = u * 4, bv = v * 8, row = Math.floor(bv);
    const off = (row & 1) * 0.5;
    const fu = (bu + off) - Math.floor(bu + off), fv = bv - row;
    const mortar = fu < 0.07 || fv < 0.1 ? 1 : 0;
    const blot = tfbm(u, v, 6, 3, 71), pix = hash2i(x, y, 73);
    o[0] = mortar ? 0.2 : 0.7 + 0.2 * (blot - 0.5) + 0.1 * (pix - 0.5);
    o[1] = mortar ? 0.85 : 0.9 + 0.25 * (blot - 0.5) + 0.15 * (pix - 0.5);
    o[2] = mortar;
    o[4] = mortar ? 0.95 : 0.8 + 0.1 * (pix - 0.5);
  },
  plaster(u, v, x, y, o) {
    const t = tfbm(u, v, 8, 3, 81), pix = hash2i(x, y, 83);
    o[0] = 0.5 + 0.2 * (t - 0.5) + 0.12 * (pix - 0.5);
    o[1] = 0.94 + 0.14 * (t - 0.5) + 0.08 * (pix - 0.5);
    o[2] = 0; o[4] = 0.88 + 0.06 * (pix - 0.5);
  },
  panel(u, v, x, y, o) { // metal sheet panels: seams on an integer grid, brushed streaks
    const su = u * 4, sv = v * 4;
    const seam = Math.min(su - Math.floor(su), sv - Math.floor(sv)) < 0.025 ? 1 : 0;
    const brush = tn(u * 3, v * 256, 3, 256, 91), pix = hash2i(x, y, 93);
    o[0] = seam ? 0.1 : 0.6 + 0.2 * (brush - 0.5) + 0.05 * (pix - 0.5);
    o[1] = seam ? 0.55 : 0.92 + 0.18 * (brush - 0.5) + 0.08 * (pix - 0.5);
    o[2] = 0;
    o[4] = seam ? 0.6 : 0.38 + 0.12 * (brush - 0.5) + 0.05 * (pix - 0.5);
  },
};

// Default colours per recipe (sRGB). mono recipes ignore these and multiply the vertex colour instead.
const BASE = {
  asphalt: ['#3a3d45', '#1d1f24'], concrete: ['#a9a69e', '#8c887f'], grass: ['#4f8a3c', '#2d5a25'],
  sand: ['#e6c48c', '#c9a46a'], dirt: ['#7a5a3c', '#5a4330'], snow: ['#f4f8ff', '#d9e6ff'],
  rock: ['#8b8580', '#5e5a55'], brick: ['#a4422c', '#c9c2b2'], plaster: ['#e8e0cc', '#e8e0cc'], panel: ['#9aa2ad', '#8a929c'],
};
const BUMP = { asphalt: 3.2, concrete: 2.2, grass: 2.6, sand: 1.6, dirt: 3.4, snow: 1.2, rock: 4.5, brick: 3.8, plaster: 1.6, panel: 1.8 };

const cache = new Map();

function bake(kind, size, mono) {
  const N = size, fn = RECIPES[kind], out = [0, 0, 0, 0, 0];
  const H = new Float32Array(N * N), L = new Float32Array(N * N), T = new Float32Array(N * N), R = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    out[0] = 0; out[1] = 1; out[2] = 0; out[4] = 0.8;
    fn((x + 0.5) / N, (y + 0.5) / N, x, y, out);
    const i = y * N + x;
    H[i] = out[0]; L[i] = out[1]; T[i] = out[2]; R[i] = out[4];
  }
  // albedo: lerp between two colours by tint, scaled by luminance (mono: pure luminance, tinted by vertex colour)
  const [ca, cb] = BASE[kind] ? BASE[kind].map((h) => new THREE.Color(h)) : [new THREE.Color(1, 1, 1), new THREE.Color(1, 1, 1)];
  const alb = new Uint8Array(N * N * 4), nrm = new Uint8Array(N * N * 4), rgh = new Uint8Array(N * N * 4);
  const bump = BUMP[kind] ?? 2;
  const tmp = new THREE.Color();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, k = i * 4;
    if (mono) { const l = Math.min(1, L[i] * 0.85); alb[k] = alb[k + 1] = alb[k + 2] = l * 255; }
    else {
      tmp.copy(ca).lerp(cb, T[i]).multiplyScalar(Math.min(1.25, L[i]));
      alb[k] = tmp.r * 255; alb[k + 1] = tmp.g * 255; alb[k + 2] = tmp.b * 255;
    }
    alb[k + 3] = 255;
    // Sobel-style gradient with wrap-around, then tangent-space normal (OpenGL convention)
    const xl = (x + N - 1) % N, xr = (x + 1) % N, yu = (y + N - 1) % N, yd = (y + 1) % N;
    const dx = (H[y * N + xr] - H[y * N + xl]) * 0.5 * bump * N / 256;
    const dy = (H[yd * N + x] - H[yu * N + x]) * 0.5 * bump * N / 256;
    let nx = -dx, ny = -dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nrm[k] = (nx * 0.5 + 0.5) * 255; nrm[k + 1] = (ny * 0.5 + 0.5) * 255; nrm[k + 2] = (nz * 0.5 + 0.5) * 255; nrm[k + 3] = 255;
    const rv = Math.round(Math.min(1, Math.max(0, R[i])) * 255);
    rgh[k] = 0; rgh[k + 1] = rv; rgh[k + 2] = 0; rgh[k + 3] = 255;
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true; return t;
  };
  return { map: mk(alb, true), normalMap: mk(nrm, false), roughnessMap: mk(rgh, false) };
}

// Cached texture set. kind: asphalt|concrete|grass|sand|dirt|snow|rock|brick|plaster|panel.
// mono: luminance-only albedo, meant to be multiplied by vertex colours (terrain, shoulders).
// Quality decides resolution and whether normal/roughness maps are produced at all (Low returns null).
export function texSet(kind, { quality = 'high', mono = false } = {}) {
  const f = detailFlags(quality);
  if (!f.normal) return null;
  const size = f.texSize;
  const key = `${kind}|${size}|${mono}`;
  if (!cache.has(key)) cache.set(key, bake(kind, size, mono));
  return cache.get(key);
}

// Apply a texture set to a MeshStandard/Physical material. The uv scale stays on the geometry. keepMap keeps an
// existing albedo (e.g. painted road lines); otherwise the set's albedo replaces it. Returns the material.
export function applyTexSet(mat, set, { normalScale = 1, roughMul = null, keepMap = false } = {}) {
  if (!set) return mat;
  if (!keepMap) mat.map = set.map;
  mat.normalMap = set.normalMap;
  mat.normalScale = new THREE.Vector2(normalScale, normalScale);
  mat.roughnessMap = set.roughnessMap;
  if (roughMul !== null) mat.roughness = roughMul;
  mat.needsUpdate = true;
  return mat;
}

// ---------------------------------------------------------------- shader plumbing
// Chains onto whatever onBeforeCompile/cache key a material already has, and gives every combination of
// hooks its own program cache key (the default key is onBeforeCompile.toString(), which would collide).
export function pdEnable(mat, tag, hook) {
  const prevHook = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const tags = mat.userData.pdTags || (mat.userData.pdTags = []);
  mat.onBeforeCompile = (sh, r) => {
    prevHook?.call(mat, sh, r);
    hook(sh);
  };
  tags.push(tag);
  const base = prevKey ? prevKey.bind(mat) : () => 'base';
  mat.customProgramCacheKey = () => base() + '|pd:' + tags.join('+');
  mat.userData.pdMark = true;
  mat.needsUpdate = true;
  return mat;
}

// inserts `code` after `anchor` in the shader source, once (marker stops double insertion)
function after(src, anchor, marker, code) {
  if (src.includes(marker) || !src.includes(anchor)) return src;
  return src.replace(anchor, `${anchor}\n/*${marker}*/\n${code}\n`);
}
function addVarying(sh) {
  sh.vertexShader = after(sh.vertexShader, '#include <common>', 'pd-vary',
    'varying vec3 vPdW; varying vec3 vPdO; varying mat3 vPdNM;');
  sh.vertexShader = after(sh.vertexShader, '#include <project_vertex>', 'pd-vtx',
    'vPdO = position; vPdNM = normalMatrix; { vec4 pdw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\npdw = instanceMatrix * pdw;\n#endif\nvPdW = (modelMatrix * pdw).xyz; }');
  sh.fragmentShader = after(sh.fragmentShader, '#include <common>', 'pd-fvary',
    'varying vec3 vPdW; varying vec3 vPdO; varying mat3 vPdNM;');
}
const NOISE3 = `
float pdH3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pdN3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pdH3(i), pdH3(i + vec3(1,0,0)), f.x), mix(pdH3(i + vec3(0,1,0)), pdH3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pdH3(i + vec3(0,0,1)), pdH3(i + vec3(1,0,1)), f.x), mix(pdH3(i + vec3(0,1,1)), pdH3(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 pdGrad(vec3 p){ float n0 = pdN3(p); const float e = 0.05;
  return vec3(pdN3(p + vec3(e,0,0)) - n0, pdN3(p + vec3(0,e,0)) - n0, pdN3(p + vec3(0,0,e)) - n0) / e; }
float pdMacro(vec3 w){ vec2 q = w.xz; return 0.6 * pdN3(vec3(q * 0.0167, 0.5)) + 0.4 * pdN3(vec3(q * 0.063, 2.5)); }`;
function addNoise(sh) {
  sh.fragmentShader = after(sh.fragmentShader, '#include <common>', 'pd-noise', NOISE3);
}

// Macro variation: slow world-space albedo + roughness drift, so tiled ground does not read as a repeat.
// strength: albedo +/- fraction. rough: roughness +/- amount.
export function macroVariation(mat, { strength = 0.14, rough = 0.12, scale = 1, quality = 'high' } = {}) {
  if (!detailFlags(quality).macro) return mat;
  return pdEnable(mat, `macro${strength}-${rough}-${scale}`, (sh) => {
    addVarying(sh); addNoise(sh);
    sh.fragmentShader = after(sh.fragmentShader, '#include <color_fragment>', 'pd-macro-c',
      `{ float pmk = pdMacro(vPdW * ${scale.toFixed(3)}); diffuseColor.rgb *= 1.0 + (pmk - 0.5) * ${(strength * 2).toFixed(3)}; }`);
    sh.fragmentShader = after(sh.fragmentShader, '#include <roughnessmap_fragment>', 'pd-macro-r',
      `{ float pmk = pdMacro(vPdW * ${scale.toFixed(3)}); roughnessFactor = clamp(roughnessFactor + (pmk - 0.5) * ${(rough * 2).toFixed(3)}, 0.04, 1.0); }`);
  });
}

// Surface-gradient bump from 3D noise, for meshes with no UVs. space 'obj' follows the mesh (cars),
// 'world' keeps it fixed in the world (ground, walls, instanced props). amp is the bump strength.
export function shaderBump(mat, { freq = 40, amp = 0.2, space = 'obj', quality = 'high', tag = '' } = {}) {
  if (!detailFlags(quality).normal) return mat;
  return pdEnable(mat, `bump${freq}-${amp}-${space}${tag}`, (sh) => {
    addVarying(sh); addNoise(sh);
    const toView = space === 'world' ? 'mat3(viewMatrix) * g' : 'vPdNM * g';
    const pos = space === 'world' ? 'vPdW' : 'vPdO';
    sh.fragmentShader = after(sh.fragmentShader, '#include <normal_fragment_maps>', 'pd-bump',
      `{ vec3 g = pdGrad(${pos} * ${freq.toFixed(2)}); vec3 gv = ${toView}; normal = normalize(normal - ${amp.toFixed(4)} * (gv - dot(gv, normal) * normal)); }`);
  });
}

// Clearcoat orange peel: high-frequency micro-bump on the clear layer only (physical materials).
export function clearcoatPeel(mat, { freq = 260, amp = 0.05, quality = 'high' } = {}) {
  if (!detailFlags(quality).clearcoatDetail) return mat;
  mat.clearcoatNormalMap = null;
  return pdEnable(mat, `peel${freq}-${amp}`, (sh) => {
    addVarying(sh); addNoise(sh);
    sh.fragmentShader = after(sh.fragmentShader, '#include <clearcoat_normal_fragment_maps>', 'pd-peel',
      `#ifdef USE_CLEARCOAT\n{ vec3 g = pdGrad(vPdO * ${freq.toFixed(2)}); vec3 gv = vPdNM * g; clearcoatNormal = normalize(clearcoatNormal - ${amp.toFixed(4)} * (gv - dot(gv, clearcoatNormal) * clearcoatNormal)); }\n#endif`);
  });
}

// Shader AO for merged car parts (no baked AO exists): darkens the undercarriage, the ground-side of the
// body and the wheel-arch zones by world height above ground. A heuristic, not a baked map.
export function heightAO(mat, { floor = 0.42, y0 = 0.08, y1 = 0.42, quality = 'high' } = {}) {
  if (!detailFlags(quality).ao) return mat;
  return pdEnable(mat, `ao${floor}-${y0}-${y1}`, (sh) => {
    addVarying(sh); addNoise(sh);
    sh.fragmentShader = after(sh.fragmentShader, '#include <color_fragment>', 'pd-ao',
      `{ float pao = mix(${floor.toFixed(3)}, 1.0, smoothstep(${y0.toFixed(3)}, ${y1.toFixed(3)}, vPdO.y)); diffuseColor.rgb *= pao; }`);
  });
}

export const _internal = { RECIPES, bake };
