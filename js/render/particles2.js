// Instanced billboard particles.  One THREE.Mesh per pool = one draw call per pool, regardless of count.
// State lives in typed arrays and is written in place each frame (no per-frame allocation).  Per-instance
// attributes: aPos, aVel, aSize (size, streak length, rotation, atlas cell), aCol (rgba, HDR rgb allowed), aMeta (seed, turbulence).
// Vertex shader: billboards (or velocity-aligned streaks when aSize.y > 0), cheap curl-like wobble, near-camera fade.
// Fragment shader: procedural atlas sample; alpha pools use normal blending with ground-contact fade, additive pools
// use HDR colour (values > 1 feed UnrealBloomPass) and toneMapped off.
import { THREE, fbm } from './gfx.js';

// ------------------------------------------------------------ procedural sprite atlas (2x2 cells, 128 px each)
// cell 0 = smoke wisp, 1 = soft puff, 2 = spark / glow core, 3 = flame / ember teardrop.  Alpha only; colour comes per vertex.
let ATLAS = null;
export function particleAtlas() {
  if (ATLAS) return ATLAS;
  const S = 128, W = S * 2;
  const c = document.createElement('canvas'); c.width = c.height = W;
  const ctx = c.getContext('2d'), img = ctx.createImageData(W, W), d = img.data;
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
    const kind = cy * 2 + cx;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x / (S - 1)) * 2 - 1, v = 1 - (y / (S - 1)) * 2;   // v up
      const r = Math.hypot(u, v);
      let a = 0;
      if (kind === 0) {          // smoke wisp: warped fbm inside a soft disc
        const wx = fbm(u * 2.1 + cx * 5.3, v * 2.1 + cy * 3.7, 4), wy = fbm(u * 2.4 + 9.1, v * 2.4 - 4.2, 3);
        const f = fbm(u * 2.6 + (wx - 0.5) * 2.4, v * 2.0 + (wy - 0.5) * 2.2 - 0.3 * v, 4);
        a = Math.pow(Math.max(0, 1 - r), 1.5) * ss(0.28, 0.72, f);
      } else if (kind === 1) {   // puff: round, lumpy edge
        const f = fbm(u * 2.8 + 3.0, v * 2.8 - 1.0, 4);
        a = Math.pow(Math.max(0, 1 - r), 1.1) * ss(0.25, 0.85, f * 1.2);
      } else if (kind === 2) {   // spark glow: hot core + soft halo
        a = Math.min(1, Math.exp(-r * r * 22) + 0.35 * Math.pow(Math.max(0, 1 - r), 2.2));
      } else {                   // flame / ember: teardrop with turbulent tongues
        const body = Math.pow(Math.max(0, 1 - r), 1.0) * (1 - ss(0.2, 0.9, Math.max(0, v - 0.25)) * 0.9);
        const f = fbm(u * 3.0, v * 2.2 + 7.0, 3);
        a = body * ss(0.22, 0.75, f + 0.35 * (1 - v) * 0.6);
      }
      const o = ((cy * S + y) * W + cx * S + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.max(0, Math.min(255, a * 255)) | 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 2;
  ATLAS = t; return t;
}

// ------------------------------------------------------------ shaders
const VS = /* glsl */`
attribute vec3 aPos; attribute vec3 aVel; attribute vec4 aSize; attribute vec4 aCol; attribute vec2 aMeta;
uniform float uTime;
varying vec2 vUv; varying vec4 vCol; varying float vCell; varying float vDist; varying float vH;
void main(){
  vec3 p = aPos;
  // turbulence: cheap curl-like swirl, amplitude per particle (aMeta.y), phase per particle (aMeta.x)
  float tt = uTime * 1.25 + aMeta.x * 6.2832;
  p += aMeta.y * vec3(sin(p.y * 1.9 + tt) + cos(p.z * 1.4 - tt * 0.7), 0.4 * sin(p.x * 1.2 + tt * 0.8), cos(p.x * 1.6 + tt) + sin(p.z * 1.8 + tt * 1.1)) * 0.5;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec2 corner = position.xy;                  // -0.5 .. 0.5
  float sz = aSize.x;
  // streak basis: projected velocity direction (view space)
  vec2 vv = (viewMatrix * vec4(aVel, 0.0)).xy;
  float vl = length(vv);
  vec2 dir = vl > 1e-4 ? vv / vl : vec2(0.0, 1.0);
  vec2 perp = vec2(-dir.y, dir.x);
  float Llen = max(sz, length(aVel) * aSize.y * 0.05);
  vec2 streak = -dir * (corner.y + 0.5) * Llen + perp * corner.x * sz;
  float rot = aSize.z;
  vec2 bill = vec2(cos(rot) * corner.x - sin(rot) * corner.y, sin(rot) * corner.x + cos(rot) * corner.y) * sz;
  mv.xy += aSize.y > 0.0 ? streak : bill;
  gl_Position = projectionMatrix * mv;
  vUv = corner + 0.5; vCol = aCol; vCell = aSize.w; vDist = -mv.z; vH = aPos.y;
}`;

const FS = (additive) => /* glsl */`
uniform sampler2D uAtlas; uniform vec3 uLit; uniform float uHdr;
varying vec2 vUv; varying vec4 vCol; varying float vCell; varying float vDist; varying float vH;
void main(){
  vec2 cell = vec2(mod(vCell, 2.0), floor(vCell * 0.5));
  vec2 uv = vec2((cell.x + vUv.x) * 0.5, 1.0 - (cell.y + 1.0 - vUv.y) * 0.5);
  float a = texture2D(uAtlas, uv).a * vCol.a;
  // soft near-camera fade (no hard cut when a puff passes the lens) and ground-contact fade (no hard edge where it meets the road)
  a *= smoothstep(0.7, 3.5, vDist) * smoothstep(-0.02, 0.45, vH);
  if (a < 0.003) discard;
  #ifdef ADDITIVE
    gl_FragColor = vec4(vCol.rgb * uHdr * a, 1.0);   // premultiplied, one-add (no tone-map: HDR feeds bloom)
  #else
    gl_FragColor = vec4(vCol.rgb * uLit, a);
  #endif
  #include <colorspace_fragment>
}`;

// ------------------------------------------------------------ pool
export class ParticlePool {
  /** @param {object} o {max, additive, hdr, shared} */
  constructor({ max, additive = false, hdr = 1, shared, cells = [0, 1, 2, 3] }) {
    this.max = max; this.additive = additive; this.head = 0; this.hi = 0;
    this.cells = cells;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.size = new Float32Array(max * 4);       // size, stretch, rotation, cell
    this.col = new Float32Array(max * 4);
    this.meta = new Float32Array(max * 2);       // seed, turbulence
    this.age = new Float32Array(max); this.life = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4);
    this.spin = new Float32Array(max); this.bounce = new Uint8Array(max); this.st0 = new Float32Array(max);
    this.live = new Uint8Array(max);
    // the geometry's own instanced attributes (the same objects are flagged for upload in update())
    const A = (arr, n) => new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    this.aPos = A(this.pos, 3); this.aVel = A(this.vel, 3); this.aSize = A(this.size, 4); this.aCol = A(this.col, 4); this.aMeta = A(this.meta, 2);
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    quad.setIndex([0, 1, 2, 2, 1, 3]);
    quad.setAttribute('aPos', this.aPos); quad.setAttribute('aVel', this.aVel); quad.setAttribute('aSize', this.aSize);
    quad.setAttribute('aCol', this.aCol); quad.setAttribute('aMeta', this.aMeta);
    quad.instanceCount = max;
    this.uniforms = { uTime: shared.uTime, uLit: shared.uLit, uAtlas: shared.uAtlas, uHdr: { value: hdr } };
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: (additive ? '#define ADDITIVE\n' : '') + FS(additive), uniforms: this.uniforms,
      transparent: true, depthWrite: false, fog: false, toneMapped: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(quad, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 8 : 6;
  }

  /** Emit one particle. c0/c1: [r,g,b,a] start/end (rgb may exceed 1 for HDR). cell < 0 picks a random atlas cell.
   *  stretch > 0 turns it into a velocity-aligned streak; turb = swirl amplitude; bounce = reflect off the ground. */
  emit(p, v, life, s0, s1, c0, c1, grav = 0, drag = 0, cell = -1, stretch = 0, turb = 0.0, bounce = 0) {
    const i = this.head; this.head = (this.head + 1) % this.max; if (this.hi < i + 1) this.hi = i + 1;
    const o3 = i * 3, o4 = i * 4;
    this.pos[o3] = p[0]; this.pos[o3 + 1] = p[1]; this.pos[o3 + 2] = p[2];
    this.vel[o3] = v[0]; this.vel[o3 + 1] = v[1]; this.vel[o3 + 2] = v[2];
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.grav[i] = grav; this.drag[i] = drag;
    this.st0[i] = stretch; this.bounce[i] = bounce ? 1 : 0; this.live[i] = 1;
    const r = Math.random();
    this.size[o4 + 3] = cell >= 0 ? cell : this.cells[(r * this.cells.length) | 0];
    this.size[o4 + 2] = Math.random() * 6.283; this.spin[i] = (Math.random() - 0.5) * 3;
    this.meta[i * 2] = Math.random(); this.meta[i * 2 + 1] = turb;
    for (let k = 0; k < 4; k++) { this.c0[o4 + k] = c0[k]; this.c1[o4 + k] = c1[k]; this.col[o4 + k] = c0[k]; }
    this.size[o4] = s0; this.size[o4 + 1] = stretch;
  }

  /** Advance live particles; writes the typed arrays in place and flags the instance attributes for upload. */
  update(dt) {
    let hi = 0, live = 0;
    for (let i = 0; i < this.hi; i++) {
      if (!this.live[i]) continue;
      const o3 = i * 3, o4 = i * 4;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) { this.live[i] = 0; this.size[o4] = 0; this.col[o4 + 3] = 0; continue; }
      live++; hi = i + 1;
      const dr = Math.exp(-this.drag[i] * dt);
      const vx = this.vel[o3] * dr, vz = this.vel[o3 + 2] * dr;
      let vy = this.vel[o3 + 1] * dr - this.grav[i] * dt;
      let py = this.pos[o3 + 1] + vy * dt;
      if (this.bounce[i] && py < 0.03) { py = 0.03; vy = -vy * 0.35; }   // ground bounce, damped
      this.vel[o3] = vx; this.vel[o3 + 1] = vy; this.vel[o3 + 2] = vz;
      this.pos[o3] += vx * dt; this.pos[o3 + 1] = py; this.pos[o3 + 2] += vz * dt;
      // colour: linear ramp; alpha also eases in over the first 10% so puffs do not pop
      const fin = Math.min(1, t * 10);
      for (let k = 0; k < 3; k++) this.col[o4 + k] = this.c0[o4 + k] + (this.c1[o4 + k] - this.c0[o4 + k]) * t;
      this.col[o4 + 3] = (this.c0[o4 + 3] + (this.c1[o4 + 3] - this.c0[o4 + 3]) * t) * fin;
      // size: ease-out growth
      const g = 1 - (1 - t) * (1 - t);
      this.size[o4] = this.s0[i] + (this.s1[i] - this.s0[i]) * g;
      this.size[o4 + 2] += this.spin[i] * dt;
      this.size[o4 + 1] = this.st0[i];
    }
    this.hi = hi;
    if (live || this._wasLive) {
      this.aPos.needsUpdate = this.aVel.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = true;
    }
    this._wasLive = live > 0;
    return live;
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

