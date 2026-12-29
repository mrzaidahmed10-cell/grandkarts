// In-scene volumetric light + fog.  Everything here is an instanced mesh (one draw each) or a pooled particle emitter:
//   beams    : headlight / tail-light cones for the 2 nearest karts (night, dusk, rain, storm, fog only)         1 draw
//   halos    : neon / street-light glow billboards along the track (HDR, falloff by radius)                    1 draw
//   fog      : 3 layers of ground-hugging noise banks, world-anchored on a 5x5 tile grid around the focus     3 draws
//   shafts   : translucent light columns through the canopy (redwood-type profiles)                           1 draw
//   shimmer  : faint heat-haze sheet over desert asphalt near the car                                        1 draw
//   motes    : dust / pollen in the sunbeams and falling leaves (via fx pools, no draw of their own)
// Tiers: low = nothing; medium = beams + halos; high = everything.
import { THREE } from './gfx.js';

const TILE = 100;      // fog tile size (m)
const SHAFT_CELL = 36; // shaft grid cell (m)

// per track id: what this place looks like.  Halo colours are HDR-ish (multiplied in the shader).
const PROFILE = {
  frost:   { fog: '#cfe6ff', dens: 0.55 },
  cove:    { fog: '#f2dcc0', dens: 0.32, motes: true },
  redwood: { fog: '#b9c9a6', dens: 0.6, shafts: '#fff1c0', motes: true, leaves: true },
  neon:    { halos: ['#ff3ec8', '#2ee6ff', '#ffb02e'] },
  foundry: { halos: ['#ff8a2e', '#ffd27a'] },
  orbital: { halos: ['#46ffe0', '#7dd3ff'] },
  reactor: { halos: ['#46ff9a', '#9dff5a'] },
  dune:    { shimmer: '#ffd9a0' },
  canyon:  { shimmer: '#ffd9a0' },
  crater:  { shimmer: '#ffd9a0' },
};
const MIST = '#9aa9bd';   // wet haze colour for rain / storm / fog weather

// ------------------------------------------------------------ shaders
const NOISE = /* glsl */`
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }`;

const FOG_VS = /* glsl */`
varying vec3 vW;
void main(){ vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const FOG_FS = /* glsl */`
uniform float uTime, uScale, uDens, uSpeed, uH, uFlash; uniform vec2 uFocus; uniform vec3 uCol;
varying vec3 vW;
${NOISE}
void main(){
  vec2 w = vW.xz * uScale + vec2(uTime * uSpeed, uTime * uSpeed * 0.4);
  float n = fbm3(w) * 0.7 + fbm3(w * 2.7 + 4.0) * 0.3;
  float d = smoothstep(0.36, 0.78, n) * uDens;
  float dist = length(vW.xz - uFocus);
  d *= 1.0 - smoothstep(110.0, 230.0, dist);          // fade out well before the tile edge (no seam)
  d *= 0.6 + 0.4 * (1.0 - uH);                          // lowest layer thickest
  vec3 col = uCol * (1.0 + uFlash * 2.2);               // lightning lights the haze from inside
  gl_FragColor = vec4(col, clamp(d, 0.0, 0.85));
}`;

const BEAM_VS = /* glsl */`
uniform float uTime; varying float vT; varying float vFres; varying float vY; varying vec3 vCol;
void main(){
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 nW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vFres = abs(dot(nW, normalize(cameraPosition - wp.xyz)));
  vT = position.z; vY = wp.y; vCol = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BEAM_FS = /* glsl */`
uniform float uTime, uGain; varying float vT; varying float vFres; varying float vY; varying vec3 vCol;
void main(){
  float along = pow(max(0.0, 1.0 - vT), 1.6);            // brightest at the lens
  float flick = 0.9 + 0.1 * sin(uTime * 9.0 + vT * 6.0);
  float soft = pow(vFres, 0.8);                           // soft silhouette: fades where the cone turns edge-on
  float ground = smoothstep(0.0, 0.9, vY);                // depth-style fade where the beam meets the road
  float a = along * soft * flick * ground * 0.6 * uGain;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vCol * a, 1.0);                     // additive, premultiplied
}`;

const SHAFT_VS = /* glsl */`
varying float vT; varying float vFres; varying vec3 vW;
void main(){
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 nW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vFres = abs(dot(nW, normalize(cameraPosition - wp.xyz)));
  vT = position.y; vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SHAFT_FS = /* glsl */`
uniform float uTime, uGain; uniform vec3 uCol; varying float vT; varying float vFres; varying vec3 vW;
${NOISE}
void main(){
  float n = fbm3(vec2(vW.x * 0.25 + uTime * 0.05, vW.y * 0.6 - uTime * 0.12) + vW.z * 0.07);
  float a = smoothstep(0.0, 0.7, vT) * pow(vFres, 0.6) * (0.55 + 0.6 * n) * 0.34 * uGain;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uCol * a, 1.0);
}`;

const HALO_VS = /* glsl */`
varying vec2 vUv; varying vec3 vCol;
void main(){
  vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float s = length((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vec4 mv = viewMatrix * c; mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv; vUv = position.xy + 0.5; vCol = instanceColor;
}`;
const HALO_FS = /* glsl */`
uniform float uGain; varying vec2 vUv; varying vec3 vCol;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float a = exp(-r * r * 7.0) * 0.5 + pow(max(0.0, 1.0 - r), 3.0) * 0.35;
  gl_FragColor = vec4(vCol * a * uGain, 1.0);
}`;

const SHIMMER_VS = /* glsl */`
varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const SHIMMER_FS = /* glsl */`
uniform float uTime, uGain; uniform vec2 uFocus; uniform vec3 uCol; varying vec3 vW;
${NOISE}
void main(){
  float wob = vn(vec2(vW.x * 0.35 + uTime * 2.1, vW.z * 0.9 - uTime * 1.3));
  float streak = smoothstep(0.55, 0.95, wob) * (0.5 + 0.5 * sin(vW.z * 1.7 + uTime * 3.4));
  float d = length(vW.xz - uFocus); float fade = 1.0 - smoothstep(10.0, 30.0, d);
  float a = streak * fade * 0.09 * uGain;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uCol * a, 1.0);
}`;

// ------------------------------------------------------------ helpers
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export class VolumeLights {
  /** opts: { quality, track, volumetric } — volumetric follows Settings > Graphics (resolved in game.js: on for Medium and High by default) */
  constructor(scene, { quality = 'medium', track = null, volumetric = true } = {}) {
    this.scene = scene; this.quality = quality;
    this.tier = { beams: quality !== 'low', halos: quality !== 'low', vol: volumetric && quality !== 'low' };
    this.track = track; this.profile = (track && PROFILE[track.id]) || {};
    this.group = new THREE.Group(); this.group.name = 'vlights'; scene.add(this.group);
    this.u = { uTime: { value: 0 }, uFlash: { value: 0 }, uFocus: { value: new THREE.Vector2() } };
    // one gain uniform per effect, so each can be switched independently
    this.gBeam = { value: 0 }; this.gHalo = { value: 1 }; this.gShaft = { value: 1 }; this.gShim = { value: 0 };
    this.cx = 1e9; this.cz = 1e9; this._m = new THREE.Matrix4(); this._t = new THREE.Matrix4(); this._r = new THREE.Matrix4(); this._s = new THREE.Matrix4();
    this._fogCol = new THREE.Color(this.profile.fog || MIST); this._fogCur = new THREE.Color(this.profile.fog || MIST);
    this._mist = 0; this._dens = 0;
    if (this.tier.beams) this._buildBeams();
    if (this.tier.halos && this.profile.halos && track) this._buildHalos();
    if (this.tier.vol) {
      this._buildFog();
      if (this.profile.shafts) this._buildShafts();
      if (this.profile.shimmer) this._buildShimmer();
    }
  }

  _buildBeams() {
    const cone = new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);   // apex at origin, base at +z
    const mat = new THREE.ShaderMaterial({ vertexShader: BEAM_VS, fragmentShader: BEAM_FS, uniforms: { uTime: this.u.uTime, uGain: this.gBeam },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false });
    this.beams = new THREE.InstancedMesh(cone, mat, 8); this.beams.count = 8; this.beams.frustumCulled = false; this.beams.renderOrder = 4; this.beams.visible = false;
    this.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 8; i++) this.beams.setColorAt(i, new THREE.Color(0, 0, 0));
    this.group.add(this.beams);
  }

  _buildHalos() {
    const T = this.track, cols = this.profile.halos.map((c) => new THREE.Color(c).multiplyScalar(2.2));
    const pts = [];
    for (let i = 0; i < T.N; i += 12) {
      const w = T.pointAt(i).w || 20;
      for (const side of [-1, 1]) { const p = T.pointAt(i, side * (w / 2 + 1.8)); pts.push([p.x, p.z]); }
    }
    const n = Math.min(pts.length, 240);
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.ShaderMaterial({ vertexShader: HALO_VS, fragmentShader: HALO_FS, uniforms: { uGain: this.gHalo }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    this.halos = new THREE.InstancedMesh(geo, mat, n); this.halos.frustumCulled = false; this.halos.renderOrder = 5; this.halos.visible = false;
    this.halos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(6.5, 6.5, 6.5);
    for (let i = 0; i < n; i++) {
      p.set(pts[i][0], 4.8, pts[i][1]);
      m.compose(p, q, s); this.halos.setMatrixAt(i, m);
      this.halos.setColorAt(i, cols[i % cols.length]);
    }
    this.group.add(this.halos);
  }

  _buildFog() {
    const plane = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);
    this.fogLayers = [];
    const LAY = [{ h: 0.6, scale: 1 / 46, speed: 0.6 }, { h: 1.8, scale: 1 / 70, speed: -0.4 }, { h: 3.4, scale: 1 / 105, speed: 0.25 }];
    for (let L = 0; L < LAY.length; L++) {
      const mat = new THREE.ShaderMaterial({ vertexShader: FOG_VS, fragmentShader: FOG_FS, transparent: true, depthWrite: false, fog: false, toneMapped: false,
        uniforms: { uTime: this.u.uTime, uScale: { value: LAY[L].scale }, uDens: { value: 0 }, uSpeed: { value: LAY[L].speed }, uH: { value: L / 2 },
          uFlash: this.u.uFlash, uFocus: this.u.uFocus, uCol: { value: new THREE.Color() } } });
      const m = new THREE.InstancedMesh(plane, mat, 25); m.count = 25; m.frustumCulled = false; m.renderOrder = 2;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // per-layer height: fixed (the tile transform only moves in x/z)
      this.fogLayers.push({ mesh: m, h: LAY[L].h, mat });
      this.group.add(m);
    }
    this.cx = 1e9;   // force first placement
  }

  _placeFog(fx, fz) {
    for (const L of this.fogLayers) {
      const m = L.mesh; let i = 0;
      for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
        this._t.makeTranslation((fx + k) * TILE, L.h, (fz + j) * TILE);
        m.setMatrixAt(i++, this._t);
      }
      m.instanceMatrix.needsUpdate = true;
    }
  }

  _buildShafts() {
    const geo = new THREE.ConeGeometry(1, 1, 18, 1, true).rotateX(Math.PI).translate(0, 0.5, 0);   // apex on the ground, base up
    const mat = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: this.u.uTime, uGain: this.gShaft, uCol: { value: new THREE.Color(this.profile.shafts) } } });
    this.shafts = new THREE.InstancedMesh(geo, mat, 9); this.shafts.count = 9; this.shafts.frustumCulled = false; this.shafts.renderOrder = 4;
    this.shafts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shafts); this._shaftCell = { x: 1e9, z: 1e9 };
  }

  _placeShafts(fx, fz) {
    const cx = Math.floor(fx / SHAFT_CELL), cz = Math.floor(fz / SHAFT_CELL);
    if (cx === this._shaftCell.x && cz === this._shaftCell.z) return;
    this._shaftCell.x = cx; this._shaftCell.z = cz;
    let i = 0;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const gx = cx + k, gz = cz + j;
      const ox = (hash(gx, gz) - 0.5) * SHAFT_CELL * 0.8, oz = (hash(gz + 9, gx + 3) - 0.5) * SHAFT_CELL * 0.8;
      const h = 15 + hash(gx + 1, gz + 7) * 8, r = 1.6 + hash(gz, gx + 5) * 1.6;
      this._t.makeTranslation(gx * SHAFT_CELL + SHAFT_CELL / 2 + ox, 0, gz * SHAFT_CELL + SHAFT_CELL / 2 + oz);
      this._r.makeRotationZ((hash(gx, gz + 2) - 0.5) * 0.18);
      this._s.makeScale(r, h, r);
      this._m.multiplyMatrices(this._t, this._r).multiply(this._s);
      this.shafts.setMatrixAt(i++, this._m);
    }
    this.shafts.instanceMatrix.needsUpdate = true;
  }

  _buildShimmer() {
    const geo = new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2);
    this.shimmer = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: SHIMMER_VS, fragmentShader: SHIMMER_FS, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      blending: THREE.AdditiveBlending, uniforms: { uTime: this.u.uTime, uGain: this.gShim, uFocus: this.u.uFocus, uCol: { value: new THREE.Color(this.profile.shimmer) } } }));
    this.shimmer.position.y = 0.09; this.shimmer.renderOrder = 3; this.shimmer.frustumCulled = false; this.shimmer.visible = false;
    this.group.add(this.shimmer);
  }

  /** env: { camera, focus (Vector3), race, visuals (Map id->vis), dark, weather (kind), wet, flash, fog (THREE.Fog), fx, dt, t, speed, desert }  */
  update(dt, t, env) {
    this.u.uTime.value = t;
    const focus = env.focus, cam = env.camera;
    const dark = !!env.dark;
    const wk = env.weather || 'clear', rainy = wk === 'rain' || wk === 'storm' || wk === 'fog';
    const mistTarget = rainy ? (wk === 'fog' ? 1 : wk === 'storm' ? 0.85 : 0.6) : 0;
    this._mist += (mistTarget - this._mist) * Math.min(1, dt * 1.5);
    this.u.uFlash.value = env.flash || 0;
    // fog colour follows the scene fog (so the banks match the distance haze), pulled to mist colour in the wet
    if (env.fog?.color) this._fogCur.lerp(env.fog.color, Math.min(1, dt * 2));
    const col = this._tmpC || (this._tmpC = new THREE.Color());
    col.copy(this._fogCur).lerp(new THREE.Color(MIST), this._mist * 0.6);
    const fogDens = (this.profile.dens ?? 0) + this._mist * 0.9;
    const focusCell = [Math.floor(focus.x / TILE), Math.floor(focus.z / TILE)];
    this.u.uFocus.value.set(focus.x, focus.z);

    if (this.tier.vol && this.fogLayers) {
      const want = fogDens > 0.02 ? 1 : 0;
      for (const L of this.fogLayers) { L.mat.uniforms.uDens.value = fogDens * want; L.mat.uniforms.uCol.value.copy(col); }
      if (focusCell[0] !== this.cx || focusCell[1] !== this.cz) { this.cx = focusCell[0]; this.cz = focusCell[1]; this._placeFog(this.cx, this.cz); }
      this.fogLayers.forEach((L) => { L.mesh.visible = want > 0; });
      if (this.shafts) this._placeShafts(focus.x, focus.z);
      if (this.shimmer) { const on = !!env.desert && (env.speed || 0) > 6; this.shimmer.visible = on; this.gShim.value = on ? 1 : 0; }
    }
    // beams: night, dusk, rain/storm/fog and dark tracks
    const gainBeam = dark || rainy ? 1 : 0;
    if (this.beams) {
      this.beams.visible = gainBeam > 0; this.gBeam.value = gainBeam;
      if (gainBeam > 0 && env.race && env.visuals) this._updateBeams(env, cam);
    }
    // neon: full strength at night, a quieter glow by day
    this.gHalo.value = dark ? 1 : 0.35;
    // motes / leaves via fx pools
    const fx = env.fx;
    if (fx && this.tier.vol && this.profile.motes && cam) {
      for (let n = 0; n < 2 * fx.mul; n++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 26;
        fx.add.emit([focus.x + Math.cos(a) * r, 1 + Math.random() * 7, focus.z + Math.sin(a) * r], [fx.rand(0.15), fx.rand(0.08), fx.rand(0.15)],
          3 + Math.random() * 3, 0.07, 0.07, fx.rgba('#fff0c8', 0.22), fx.rgba('#fff0c8', 0), 0, 0.3, 2, 0, 0.5);
      }
    }
    if (fx && this.tier.vol && this.profile.leaves && Math.random() < dt * 1.6) fx.leaves(focus.x + (Math.random() - 0.5) * 50, 9 + Math.random() * 6, focus.z + (Math.random() - 0.5) * 50);
  }

  _updateBeams(env, cam) {
    const karts = env.race.karts, V = env.visuals, cx = cam.position.x, cz = cam.position.z;
    const pick = [];
    for (const k of karts) {
      if (k.out) continue;
      const vis = V.get(k.id); if (!vis || !vis.v.root.visible) continue;
      const d = (k.x - cx) ** 2 + (k.z - cz) ** 2;
      if (d > 70 * 70) continue;
      pick.push({ d, root: vis.v.root });
      if (pick.length >= 6) break;
    }
    pick.sort((a, b) => a.d - b.d);
    let n = 0; const M = this._m, T = this._t, R = this._r, S = this._s;
    const lamps = [{ x: -0.55, y: 0.5, z: 1.9, rotY: 0, len: 17, r: 1.9, col: '#fff0c4', tilt: -0.06 }, { x: 0.55, y: 0.5, z: 1.9, rotY: 0, len: 17, r: 1.9, col: '#fff0c4', tilt: -0.06 },
      { x: -0.5, y: 0.5, z: -2.0, rotY: Math.PI, len: 4.2, r: 0.5, col: '#ff2a2a', tilt: 0 }, { x: 0.5, y: 0.5, z: -2.0, rotY: Math.PI, len: 4.2, r: 0.5, col: '#ff2a2a', tilt: 0 }];
    const tmpCol = this._tmpCol || (this._tmpCol = new THREE.Color());
    for (const p of pick.slice(0, 2)) {
      p.root.updateMatrix();
      for (const L of lamps) {
        if (n >= 8) break;
        T.makeTranslation(L.x, L.y, L.z); R.makeRotationY(L.rotY); M.multiplyMatrices(p.root.matrix, T); M.multiply(R);
        R.makeRotationX(L.tilt); M.multiply(R);
        S.makeScale(L.r, L.r, L.len); M.multiply(S);
        this.beams.setMatrixAt(n, M); this.beams.setColorAt(n, tmpCol.set(L.col)); n++;
      }
    }
    for (; n < 8; n++) { S.makeScale(0, 0, 0); this.beams.setMatrixAt(n, S); }
    this.beams.instanceMatrix.needsUpdate = true; if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    this.scene.remove(this.group);
  }
}
