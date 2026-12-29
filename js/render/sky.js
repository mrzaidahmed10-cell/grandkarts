// Procedural sky dome: gradient, sun/moon, fbm clouds, stars, aurora.
import { THREE } from './gfx.js';

const vert = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const frag = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uTop, uMid, uHorizon, uGround, uSunDir, uSunColor, uMoonDir;
uniform float uTime, uCloud, uStars, uAurora, uSunSize, uMoon, uHaze;
uniform float uSunPeak;   // HDR radiance of the sun disc (linear, >> 1): blooms and lights reflections
uniform vec3 uCloudLit, uCloudDark;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++){ s += noise(p)*a; p = p*2.03 + 7.1; a *= 0.5; }
  return s;
}
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col;
  if (h >= 0.0){
    float t = pow(clamp(h, 0.0, 1.0), 0.45);
    col = mix(uHorizon, uMid, smoothstep(0.0, 0.35, t));
    col = mix(col, uTop, smoothstep(0.3, 1.0, t));
  } else {
    col = mix(uHorizon, uGround, smoothstep(0.0, 0.25, -h));
  }
  // atmospheric haze toward the horizon
  col = mix(col, uHorizon, uHaze * exp(-abs(h) * 6.0));

  // stars
  if (uStars > 0.0 && h > 0.0){
    vec3 sp = d * 220.0;
    vec3 cell = floor(sp);
    float r = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 fp = fract(sp) - 0.5;
    float star = smoothstep(0.985, 1.0, r) * smoothstep(0.35, 0.0, length(fp));
    float tw = 0.7 + 0.3 * sin(uTime * 2.0 + r * 60.0);
    col += vec3(0.85, 0.9, 1.0) * star * tw * uStars * smoothstep(0.02, 0.35, h);
  }
  // aurora
  if (uAurora > 0.0 && h > 0.05){
    vec2 uv = d.xz / (h + 0.35);
    float band = fbm(vec2(uv.x * 1.3 + uTime * 0.03, uv.y * 0.8 - uTime * 0.02));
    float curtain = smoothstep(0.42, 0.62, band) * smoothstep(0.08, 0.3, h) * (1.0 - smoothstep(0.55, 0.9, h));
    float streak = 0.6 + 0.4 * sin(uv.x * 14.0 + band * 9.0 + uTime * 0.7);
    vec3 ac = mix(vec3(0.15, 1.0, 0.55), vec3(0.55, 0.3, 1.0), smoothstep(0.25, 0.7, h));
    col += ac * curtain * streak * uAurora;
  }
  // sun
  float sd = max(dot(d, uSunDir), 0.0);
  float disc = smoothstep(uSunSize, uSunSize * 0.82, 1.0 - sd);
  // HDR: the disc is ~uSunPeak times brighter than white, the corona falls off smoothly into the haze
  col += uSunColor * (pow(sd, 900.0) * uSunPeak * 0.12 + pow(sd, 80.0) * 0.12 + pow(sd, 10.0) * 0.04);
  col = mix(col, uSunColor * uSunPeak, disc * step(0.0, uSunSize));
  // moon
  if (uMoon > 0.0){
    float md = dot(d, uMoonDir);
    float moon = smoothstep(0.9993, 0.9996, md);
    col += vec3(0.9, 0.95, 1.0) * moon * uMoon + vec3(0.5, 0.6, 0.9) * pow(max(md, 0.0), 80.0) * 0.35 * uMoon;
  }
  // clouds
  if (uCloud > 0.0 && h > 0.0){
    vec2 uv = d.xz / (h + 0.22) * 0.55 + vec2(uTime * 0.012, uTime * 0.004);
    float c = fbm(uv * 1.7);
    float cov = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.28, c);
    float c2 = fbm(uv * 1.7 + uSunDir.xz * 0.12);
    float lit = clamp(0.55 + (c - c2) * 3.2, 0.0, 1.0);
    vec3 cc = mix(uCloudDark, uCloudLit, lit);
    cc += uSunColor * pow(sd, 8.0) * 0.45;
    cov *= smoothstep(0.0, 0.14, h);
    col = mix(col, cc, cov * 0.92);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export const SKY_THEMES = {
  stadium: { top: '#142a63', mid: '#4a63a8', horizon: '#ffb07a', ground: '#2a2f45', sunDir: [0.55, 0.16, 0.6], sunColor: '#ffb27a', cloud: 0.3, cloudLit: '#ffd7b8', cloudDark: '#5a5f95', stars: 0.5, aurora: 0, sunSize: 0.00022, moon: 0, haze: 0.45 },
  desert: { top: '#2f78d6', mid: '#7fb8ee', horizon: '#ffe6bf', ground: '#d9b074', sunDir: [0.35, 0.78, 0.5], sunColor: '#fff0cf', cloud: 0.2, cloudLit: '#ffffff', cloudDark: '#b9c8de', stars: 0, aurora: 0, sunSize: 0.0004, moon: 0, haze: 0.6 },
  winter: { top: '#0f2766', mid: '#3b64b3', horizon: '#ffcaa6', ground: '#c8d8f0', sunDir: [-0.6, 0.12, 0.55], sunColor: '#ffd0a0', cloud: 0.34, cloudLit: '#ffe3d1', cloudDark: '#56679a', stars: 0.55, aurora: 0.55, sunSize: 0.0003, moon: 0, haze: 0.5 },
  beach: { top: '#2a74d4', mid: '#74b6f0', horizon: '#ffd7a8', ground: '#2e8fb0', sunDir: [-0.65, 0.3, 0.55], sunColor: '#ffc78a', cloud: 0.3, cloudLit: '#fff1e0', cloudDark: '#9fb4d6', stars: 0, aurora: 0, sunSize: 0.0006, moon: 0, haze: 0.55 },
  forest: { top: '#6fa3c4', mid: '#a9cfd0', horizon: '#eef4de', ground: '#4a5f43', sunDir: [0.4, 0.5, 0.7], sunColor: '#fff2c8', cloud: 0.42, cloudLit: '#ffffff', cloudDark: '#b4c6cc', stars: 0, aurora: 0, sunSize: 0.0003, moon: 0, haze: 0.75 },
  crater: { top: '#2e2a6c', mid: '#8a4f7a', horizon: '#ffb27a', ground: '#7a4a36', sunDir: [0.85, 0.2, 0.42], sunColor: '#ffb070', cloud: 0.28, cloudLit: '#ffd2a8', cloudDark: '#5a3f6e', stars: 0.1, aurora: 0, sunSize: 0.0012, moon: 0, haze: 0.55 },
  foundry: { top: '#050609', mid: '#0a0c12', horizon: '#14161f', ground: '#0a0b0f', sunDir: [0, 1, 0], sunColor: '#8fa8ff', cloud: 0, cloudLit: '#202430', cloudDark: '#101218', stars: 0, aurora: 0, sunSize: 0, moon: 0, haze: 0.2 },
  skyport: { top: '#2f7fd6', mid: '#8fc6ef', horizon: '#ffe1b0', ground: '#4a8fb0', sunDir: [-0.55, 0.35, 0.6], sunColor: '#ffd49a', cloud: 0.3, cloudLit: '#fff4e6', cloudDark: '#9fb5d0', stars: 0, aurora: 0, sunSize: 0.0007, moon: 0, haze: 0.6 },
  town: { top: '#3f86dc', mid: '#8fc3f0', horizon: '#f1f6ff', ground: '#8a8d94', sunDir: [0.42, 0.62, 0.55], sunColor: '#fff3d6', cloud: 0.38, cloudLit: '#ffffff', cloudDark: '#b9c8de', stars: 0, aurora: 0, sunSize: 0.0004, moon: 0, haze: 0.5 },
  city: { top: '#03061a', mid: '#141238', horizon: '#6b2a78', ground: '#0b0b1c', sunDir: [0, -0.5, 1], sunColor: '#000000', cloud: 0.25, cloudLit: '#6a4c9a', cloudDark: '#1a1636', stars: 0.9, aurora: 0, sunSize: 0, moon: 1, moonDir: [-0.45, 0.5, 0.74], haze: 0.7 },
  // ---- combat arenas (keyed by track.def.look)
  colosseum: { top: '#3d62b4', mid: '#f0b47a', horizon: '#ffdca6', ground: '#c99a64', sunDir: [0.5, 0.3, 0.72], sunColor: '#ffe2a2', cloud: 0.18, cloudLit: '#fff0d6', cloudDark: '#9a8ab4', stars: 0, aurora: 0, sunSize: 0.0009, moon: 0, haze: 0.25 },
  junkyard: { top: '#2a2d36', mid: '#5b5350', horizon: '#c8875a', ground: '#4a4038', sunDir: [-0.7, 0.16, 0.45], sunColor: '#ffb070', cloud: 0.55, cloudLit: '#d89a70', cloudDark: '#3a3438', stars: 0.05, aurora: 0, sunSize: 0.0005, moon: 0, haze: 0.4 },
  orbital: { top: '#02040c', mid: '#0b1430', horizon: '#243a6e', ground: '#060812', sunDir: [0.8, 0.25, -0.4], sunColor: '#fff4e0', cloud: 0, cloudLit: '#202a40', cloudDark: '#101828', stars: 1, aurora: 0, sunSize: 0.00035, moon: 0, haze: 0.05 },
  frozenlake: { top: '#0b1f55', mid: '#3a66ae', horizon: '#d2ecff', ground: '#e6f4ff', sunDir: [-0.5, 0.2, 0.6], sunColor: '#cfe8ff', cloud: 0.3, cloudLit: '#f4fbff', cloudDark: '#7f9cc8', stars: 0.6, aurora: 0.7, sunSize: 0.0003, moon: 0, haze: 0.2 },
  pirate: { top: '#2a86dc', mid: '#86c8f2', horizon: '#ffe0b0', ground: '#2e9ab8', sunDir: [0.6, 0.32, 0.55], sunColor: '#ffd08a', cloud: 0.36, cloudLit: '#fff3e0', cloudDark: '#9ab4d4', stars: 0, aurora: 0, sunSize: 0.0007, moon: 0, haze: 0.2 },
  reactor: { top: '#0c0406', mid: '#2a0f12', horizon: '#c2481e', ground: '#120708', sunDir: [0, -0.2, 1], sunColor: '#000000', cloud: 0, cloudLit: '#3a1a14', cloudDark: '#120608', stars: 0.2, aurora: 0, sunSize: 0, moon: 0, haze: 0.45 },
};

export const TOD_SKY = {
  noon: { top: '#2a6fd0', mid: '#7ab4ee', horizon: '#e4f0ff', sunDir: [0.3, 0.9, 0.3], sunColor: '#fff6e0', stars: 0, moon: 0, aurora: 0, cloud: 0.34, sunSize: 0.0006 },
  dusk: { top: '#2b2a6e', mid: '#a0508a', horizon: '#ff9a5a', sunDir: [0.55, 0.07, 0.6], sunColor: '#ff8a50', stars: 0.15, moon: 0, cloudLit: '#ffb08a', cloudDark: '#4a2a5a' },
  night: { top: '#01030f', mid: '#091034', horizon: '#1b2650', ground: '#05070f', sunDir: [0, -0.5, 1], sunColor: '#000000', stars: 1, moon: 1, moonDir: [-0.4, 0.5, 0.6], cloud: 0.25, cloudLit: '#4a5a9a', cloudDark: '#0a1030' },
};
// Sun-disc radiance (HDR, linear) per time of day. Night/moonlit skies use the moon instead (uMoon).
const SUN_PEAK = { noon: 26, dusk: 9, night: 0, default: 22 };

export function createSky(theme, tod) {
  const T = { ...(SKY_THEMES[theme] || SKY_THEMES.desert), ...(TOD_SKY[tod] || {}) };
  const v3 = (a) => new THREE.Vector3(...a).normalize();
  const peak = SUN_PEAK[tod] ?? (T.moon ? 0 : SUN_PEAK.default);
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(T.top) }, uMid: { value: new THREE.Color(T.mid) }, uHorizon: { value: new THREE.Color(T.horizon) }, uGround: { value: new THREE.Color(T.ground) },
      uSunDir: { value: v3(T.sunDir) }, uSunColor: { value: new THREE.Color(T.sunColor) }, uMoonDir: { value: v3(T.moonDir || [0, 1, 0]) },
      uTime: { value: 0 }, uCloud: { value: T.cloud }, uStars: { value: T.stars }, uAurora: { value: T.aurora }, uSunSize: { value: T.sunSize * 2.5 }, uMoon: { value: T.moon }, uHaze: { value: T.haze },
      uSunPeak: { value: peak },
      uCloudLit: { value: new THREE.Color(T.cloudLit) }, uCloudDark: { value: new THREE.Color(T.cloudDark) },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.scale.setScalar(1500);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  const u = mat.uniforms;
  return {
    mesh, params: T, material: mat,
    sunDir: v3(T.sunDir),
    update(camPos, t) { mesh.position.copy(camPos); u.uTime.value = t; },
    /** Point the sun disc (and, for moonlit themes, the moon disc) at the directional light so the
     *  visible sun, the cast shadows and the reflected HDR environment all agree. */
    setSunDir(dir, color) {
      const d = dir.clone().normalize();
      if (T.moon) u.uMoonDir.value.copy(d); else u.uSunDir.value.copy(d);
      if (color && !T.moon) u.uSunColor.value.set(color.r, color.g, color.b);
    },
  };
}

/**
 * Build the reflection / image-based-lighting environment from the same HDR sky the player sees.
 * Runs once per scene (not per frame). The sun is an HDR disc, so mirror-like surfaces get a real
 * highlight. Returns a PMREM texture the caller owns (dispose it when the scene is cleared).
 */
export function buildSkyEnv(renderer, sky) {
  const pm = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const m = new THREE.Mesh(sky.mesh.geometry, sky.material);
  m.scale.setScalar(50);
  env.add(m);
  const tex = pm.fromScene(env, 0.02, 0.1, 200).texture;
  pm.dispose();
  return tex;
}
