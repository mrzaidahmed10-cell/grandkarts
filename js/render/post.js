// Post-processing pipeline (renderer-owned, HDR linear throughout):
//   scene -> HDR target + depth texture (no MSAA: a multisampled depth texture does not resolve reliably, which
//            corrupted the depth-based fog/shafts; SMAA does the anti-aliasing instead)
//   -> Atmos pass: per-pixel camera motion blur (High), exponential height fog with sun in-scatter, radial light shafts (High/Medium)
//   -> GTAO ambient occlusion, half resolution (High, or Medium when forced in Settings)
//   -> emissive bloom (High)
//   -> SMAA 1x edge anti-aliasing (both)
//   -> grade: radial speed blur, chromatic fringe, lift/gain/gamma, split-toning, saturation/contrast,
//      halation, sun glare, film grain, vignette, impact flash
//   -> OutputPass (ACES filmic tone mapping + sRGB)
// Quality tiers: low = direct render (no post). medium = atmos + grade (+ optional AO / shafts).
// high = everything. Per-pass costs are documented in README.md ("Graphics pipeline").
import * as THREE from 'three';
import { EffectComposer } from '../../vendor/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from '../../vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../vendor/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../../vendor/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from '../../vendor/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from '../../vendor/addons/postprocessing/SMAAPass.js';

// Half-resolution GTAO: the AO buffer is smooth, so half the pixels cost a quarter of the work.
class HalfGTAO extends GTAOPass {
  setSize(w, h) { super.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }
}

// ---------------------------------------------------------------- atmosphere: motion blur + fog + light shafts
const AtmosShader = {
  uniforms: {
    tDiffuse: { value: null },        // set per frame to the HDR scene target (textureID is not 'tDiffuse' so the composer does not overwrite it)
    tDepth: { value: null },
    uInvVP: { value: new THREE.Matrix4() },
    uPrevVP: { value: new THREE.Matrix4() },
    uCam: { value: new THREE.Vector3() },
    uMB: { value: 0 },                // motion blur length multiplier (0 = off)
    uMBMax: { value: 0.014 },         // cap in uv units
    uMBTaps: { value: 8 },
    uFogCol: { value: new THREE.Color(0x8fa8c0) },
    uFogDen: { value: 0.0007 },
    uFogFall: { value: 0.04 },
    uFogMax: { value: 0.7 },
    uScatter: { value: 0.55 },        // how strongly the fog takes the sun's colour
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(1, 1, 1) },
    uSunUV: { value: new THREE.Vector2(-9, -9) },
    uShaft: { value: 0 },             // light-shaft strength (0 = off)
    uShaftTaps: { value: 8 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, tDepth;
    uniform mat4 uInvVP, uPrevVP;
    uniform vec3 uCam, uSunDir, uSunCol, uFogCol;
    uniform vec2 uSunUV;
    uniform float uMB, uMBMax, uFogDen, uFogFall, uFogMax, uShaft, uScatter;
    uniform int uMBTaps, uShaftTaps;
    varying vec2 vUv;
    vec3 worldAt(vec2 uv, float d){ vec4 p = uInvVP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
    void main(){
      float d = texture2D(tDepth, vUv).x;            // sky writes no depth, so it reads as 1.0 (far plane)
      vec3 wp = worldAt(vUv, d);
      vec3 col;
      // 1) camera motion blur: reproject the world point with last frame's view-projection; static world + sky get the true camera velocity
      if (uMB > 0.0) {
        vec4 pp = uPrevVP * vec4(wp, 1.0);
        vec2 v = (vUv - (pp.xy / pp.w * 0.5 + 0.5)) * uMB;
        float L = length(v); if (L > uMBMax) v *= uMBMax / L;
        vec3 acc = vec3(0.0);
        for (int i = 0; i < 16; i++) {
          if (i >= uMBTaps) break;
          float t = (float(i) + 0.5) / float(uMBTaps) - 0.5;
          acc += texture2D(tDiffuse, vUv + v * t).rgb;
        }
        col = acc / float(uMBTaps);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }
      // 2) exponential height fog: thins with altitude, starts ~25 m out, in-scatters towards the sun
      float sky = step(0.99995, d);
      vec3 rv = wp - uCam; float dist = length(rv); vec3 rdir = rv / max(dist, 1e-3);
      float dens = uFogDen * exp(-uFogFall * max(wp.y, 0.0));
      float f = min((1.0 - exp(-dens * max(dist - 25.0, 0.0))) * (1.0 - sky), uFogMax);
      float sc = pow(max(dot(rdir, uSunDir), 0.0), 7.0);
      col = mix(col, mix(uFogCol, uSunCol, sc * uScatter), f);
      // 3) light shafts: march from the pixel towards the sun's screen position; only sky samples let light through,
      //    geometry blocks it, and the glow falls off with distance from the sun so the rest of the frame is not washed out
      if (uShaft > 0.0) {
        vec2 st = (uSunUV - vUv) / float(uShaftTaps) * 0.85;
        vec2 p = vUv; float w = 1.0, acc = 0.0, ws = 0.0;
        for (int i = 0; i < 12; i++) {
          if (i >= uShaftTaps) break;
          p += st;
          float dd = texture2D(tDepth, clamp(p, vec2(0.002), vec2(0.998))).x;
          acc += step(0.99995, dd) * w; ws += w; w *= 0.86;
        }
        float rad = exp(-3.2 * length(vUv - uSunUV));
        col += uSunCol * (acc / ws) * uShaft * rad;
      }
      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }`,
};

// ---------------------------------------------------------------- grade
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeed: { value: 0 },      // 0..1 radial blur / zoom strength
    uBoost: { value: 0 },      // 0..1 boost tint + extra fringe
    uVig: { value: 0.32 },     // vignette strength
    uFringe: { value: 0.0005 },
    uSat: { value: 1.08 },
    uCon: { value: 1.06 },
    uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uLift: { value: new THREE.Vector3(0, 0, 0) },
    uGain: { value: new THREE.Vector3(1, 1, 1) },
    uGamma: { value: 1.0 },
    uShadow: { value: new THREE.Vector3(1, 1, 1) },   // split-tone colour for shadows
    uHigh: { value: new THREE.Vector3(1, 1, 1) },     // split-tone colour for highlights
    uSplit: { value: 0.6 },
    uGrain: { value: 0.03 },
    uHalo: { value: 0 },       // halation strength around bright lights (High only)
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uHit: { value: 0 },        // impact flash (red vignette)
    uAspect: { value: 1 },
    uTaps: { value: 8 },
    uSunUV: { value: new THREE.Vector2(-9, -9) }, // sun position on screen (uv); off-screen = no glare
    uSunVis: { value: 0 },                          // 0..1 how much of the sun is in view / not overcast
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uSpeed, uBoost, uVig, uFringe, uSat, uCon, uHit, uAspect, uSunVis, uGamma, uSplit, uGrain, uHalo, uTime;
    uniform vec3 uTint, uLift, uGain, uShadow, uHigh; uniform int uTaps; uniform vec2 uSunUV, uRes;
    varying vec2 vUv;
    float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
      // chromatic fringe grows towards the edges and with boost
      vec2 f = c * (uFringe + uBoost * 0.0016) * (0.3 + r2 * 3.0);
      vec3 col;
      float blur = uSpeed * smoothstep(0.06, 0.5, r2) * 0.04;
      if (blur > 0.0004) {
        vec3 acc = vec3(0.0); float wsum = 0.0;
        for (int i = 0; i < 12; i++) {
          if (i >= uTaps) break;
          float t = float(i) / float(uTaps);
          vec2 uv = vUv - c * blur * t;
          float w = 1.0 - t * 0.6;
          acc += vec3(texture2D(tDiffuse, uv + f).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - f).b) * w; wsum += w;
        }
        col = acc / wsum;
      } else {
        col = vec3(texture2D(tDiffuse, vUv + f).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - f).b);
      }
      // halation: only the over-bright part of the image bleeds a warm ring (8 taps)
      if (uHalo > 0.0) {
        vec3 ring = vec3(0.0); vec2 px = vec2(4.0) / uRes;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7853982;
          ring += max(texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * px).rgb - 1.2, vec3(0.0));
        }
        col += ring * vec3(1.0, 0.42, 0.2) * uHalo * 0.125;
      }
      // filmic lift / gain / gamma (linear)
      col = max(col, vec3(0.0));
      col = col * uGain + uLift * (1.0 - min(col, vec3(1.0)));
      col = pow(max(col, vec3(0.0)), vec3(1.0 / uGamma));
      // split-toning: cool shadows, warm highlights (or whatever the preset says)
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col *= mix(vec3(1.0), uShadow, (1.0 - smoothstep(0.02, 0.45, l)) * uSplit);
      col *= mix(vec3(1.0), uHigh, smoothstep(0.45, 1.6, l) * uSplit);
      // saturation + contrast pivot (existing grade)
      l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.18) * uCon + 0.18; col = max(col, 0.0);
      col *= uTint;
      col += vec3(0.05, 0.16, 0.30) * uBoost * smoothstep(0.1, 0.6, r2) * 0.9;
      // sun glare: a soft streak-free halo around the sun's screen position when the camera faces it
      vec2 gd = (vUv - uSunUV) * vec2(uAspect, 1.0); float gr2 = dot(gd, gd);
      col += vec3(1.0, 0.93, 0.8) * (exp(-gr2 * 110.0) * 0.22 + exp(-gr2 * 7.0) * 0.03) * uSunVis;
      // film grain (multiplicative, so it lives in the mid-tones and highlights more than black)
      float g = hash12(vUv * uRes + fract(uTime) * vec2(97.0, 53.0)) - 0.5;
      col *= 1.0 + g * uGrain;
      // vignette
      float v = smoothstep(0.12, 0.62, r2);
      col *= 1.0 - v * uVig;
      col = mix(col, col * vec3(1.6, 0.35, 0.3), uHit * v * 1.4);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// Per-scene look. Keys: bloom/threshold (emissive bloom), vig, sat/con/tint (legacy grade), lift/gain/gamma
// (filmic curve), shadow/high/split (split-toning), grain, halo (halation), fogDen/fogFall/fogMax (height fog), scatter (sun in-scatter),
// shaft (light-shaft strength), ao (GTAO radius in metres, scaled to the kart ~3 m and wide tracks).
const DEFAULT_LOOK = {
  bloom: 0.3, threshold: 1.1, vig: 0.3, sat: 1.08, con: 1.06, tint: [1, 1, 1],
  lift: [0, 0, 0], gain: [1, 1, 1], gamma: 1, shadow: [1, 1, 1], high: [1, 1, 1], split: 0.6,
  grain: 0.03, halo: 0.45, fogDen: 0.0007, fogFall: 0.04, fogMax: 0.7, scatter: 0.55, shaft: 0.16, ao: 1.2,
};

export class Post {
  constructor(renderer, quality) {
    this.renderer = renderer; this.quality = quality; this.enabled = quality !== 'low';
    this.scene = null; this.camera = null; this.composer = null; this.sceneRT = null; this.ao = null; this.bloom = null;
    this.flags = { ao: false, volumetric: true, motionBlur: true };   // resolved from Settings > Graphics by game.js
    this.look_ = { ...DEFAULT_LOOK };
    this.params = { speed: 0, boost: 0, hit: 0, sunU: -9, sunV: -9, sunVis: 0, shaft: 0, fogK: 1, sunDir: null, sunCol: null };
    this._vp = new THREE.Matrix4(); this._prevVP = null; this._invVP = new THREE.Matrix4(); this._dirty = true;
    if (this.enabled) this.build();
  }

  /** flags: { ao, volumetric, motionBlur } from Settings > Graphics (already resolved per quality tier). */
  configure(flags = {}) {
    const next = { ...this.flags, ...flags };
    const needRebuild = next.ao !== this.flags.ao;
    this.flags = next;
    if (needRebuild && this.enabled) { this.dispose(); this.build(); }
    else if (this.composer) this._applyFlags();
  }

  build() {
    const r = this.renderer, size = r.getDrawingBufferSize(new THREE.Vector2());
    const high = this.quality === 'high';
    // HDR MSAA target with a depth texture: the scene is drawn here, the depth feeds motion blur, fog and shafts
    this.sceneRT = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0, colorSpace: THREE.LinearSRGBColorSpace });
    this.sceneRT.depthTexture = new THREE.DepthTexture(size.x, size.y);
    const c = new EffectComposer(r, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0, colorSpace: THREE.LinearSRGBColorSpace }));
    this.atmos = new ShaderPass(AtmosShader, 'tNone');   // reads the scene target directly, not the composer buffer
    this.grade = new ShaderPass(GradeShader);
    this.smaa = new SMAAPass();
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), high ? 0.42 : 0.34, 0.55, 0.92);
    this.output = new OutputPass();
    c.addPass(this.atmos);
    if (this.flags.ao) {
      this.ao = new HalfGTAO(new THREE.Scene(), new THREE.PerspectiveCamera(), size.x, size.y);
      this.ao.output = GTAOPass.OUTPUT.Default;
      c.addPass(this.ao);
    }
    c.addPass(this.bloom); c.addPass(this.smaa); c.addPass(this.grade); c.addPass(this.output);
    this.composer = c;
    this.grade.uniforms.uTaps.value = high ? 10 : 6;
    this.atmos.uniforms.uMBTaps.value = 8;
    this.atmos.uniforms.uShaftTaps.value = high ? 8 : 5;
    this.atmos.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this._prevVP = null;
    this._applyFlags();
    this.look(this.look_);
    this.setSize(this._w || size.x / r.getPixelRatio(), this._h || size.y / r.getPixelRatio(), r.getPixelRatio());
  }

  _applyFlags() {
    const high = this.quality === 'high';
    this.bloom.enabled = high;                              // bloom is the priciest pass; High only (unchanged)
    if (this.ao) this.ao.enabled = !!this.flags.ao;
    this.atmos.uniforms.uMBTaps.value = 8;
    this._dirty = true;
  }

  setQuality(q) {
    if (q === this.quality) return;
    this.dispose(); this.quality = q; this.enabled = q !== 'low'; if (this.enabled) this.build();
  }

  setSize(w, h, pr) {
    this._w = w; this._h = h;
    if (!this.composer) return;
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.sceneRT.setSize(W, H);
    this.grade.uniforms.uAspect.value = w / h;
    this.grade.uniforms.uRes.value.set(W, H);
  }

  /** Per-scene look (theme preset). Only uniforms change, so no shader recompiles. */
  look(opts = {}) {
    this.look_ = { ...DEFAULT_LOOK, ...opts };   // presets are complete descriptions on top of the defaults
    const L = this.look_;
    if (!this.composer) return;
    this.bloom.strength = L.bloom * (this.quality === 'high' ? 1 : 0.8); this.bloom.threshold = L.threshold;
    const u = this.grade.uniforms;
    u.uVig.value = L.vig; u.uSat.value = L.sat; u.uCon.value = L.con; u.uTint.value.set(...L.tint);
    u.uLift.value.set(...L.lift); u.uGain.value.set(...L.gain); u.uGamma.value = L.gamma;
    u.uShadow.value.set(...L.shadow); u.uHigh.value.set(...L.high); u.uSplit.value = L.split;
    u.uGrain.value = L.grain; u.uHalo.value = this.quality === 'high' ? L.halo : 0;
    const a = this.atmos.uniforms;
    a.uFogDen.value = L.fogDen; a.uFogFall.value = L.fogFall; a.uFogMax.value = L.fogMax; a.uScatter.value = L.scatter;
    if (this.ao) this.ao.updateGtaoMaterial({ radius: L.ao, distanceExponent: 1.5, thickness: 1.0, scale: 1.0 });
  }

  render(scene, camera, dt = 0.016) {
    if (!this.enabled || !this.composer) { this.renderer.render(scene, camera); return; }
    const r = this.renderer, P = this.params, a = this.atmos.uniforms;
    // 1) scene -> HDR target (+ depth)
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    r.setRenderTarget(null);
    // 2) matrices for reprojection
    camera.updateMatrixWorld();
    this._vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this._prevVP) this._prevVP = this._vp.clone();
    this._invVP.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    const hi = this.quality === 'high';
    a.tDiffuse.value = this.sceneRT.texture;
    a.uInvVP.value.copy(this._invVP); a.uPrevVP.value.copy(this._prevVP); a.uCam.value.copy(camera.position);
    a.uMB.value = this.flags.motionBlur && hi ? P.speed * 0.4 : 0;
    a.uMBMax.value = 0.014;
    a.uFogCol.value.copy(scene.fog ? scene.fog.color : _FOG0);
    a.uFogDen.value = this.look_.fogDen * (P.fogK ?? 1);
    a.uSunDir.value.copy(P.sunDir || _UP); a.uSunCol.value.copy(P.sunCol || _WHITE);
    a.uSunUV.value.set(P.sunU ?? -9, P.sunV ?? -9);
    a.uShaft.value = this.flags.volumetric ? (P.shaft || 0) : 0;
    if (!this.flags.volumetric) { a.uFogDen.value = 0; }
    // 3) grade-side uniforms (radial speed blur, boost, hit flash, sun glare, grain clock)
    this._smoothGrade(P, dt);
    this.composer.render(dt);
    this._prevVP.copy(this._vp);
  }

  _smoothGrade(P, dt) {
    const g = this.grade.uniforms, k = 1 - Math.exp(-dt * 8);
    g.uSpeed.value += (P.speed * (this.quality === 'high' ? 1 : 0.55) - g.uSpeed.value) * k;
    g.uBoost.value += (P.boost - g.uBoost.value) * k;
    g.uHit.value += (P.hit - g.uHit.value) * (1 - Math.exp(-dt * 14));
    g.uSunUV.value.set(P.sunU ?? -9, P.sunV ?? -9); g.uSunVis.value = P.sunVis ?? 0;
    g.uTime.value += dt;
  }

  dispose() {
    if (this.composer) {
      this.composer.renderTarget1?.dispose(); this.composer.renderTarget2?.dispose();
      this.bloom?.dispose?.(); this.atmos?.dispose?.(); this.grade?.dispose?.(); this.smaa?.dispose?.();
      this.ao?.dispose?.();
      this.composer = null;
    }
    this.sceneRT?.depthTexture?.dispose(); this.sceneRT?.dispose(); this.sceneRT = null;
    this.ao = null; this.bloom = null;
  }
}
const _UP = new THREE.Vector3(0, 1, 0), _WHITE = new THREE.Color(1, 1, 1), _FOG0 = new THREE.Color(0x8fa8c0);
