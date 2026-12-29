// Cheap subsurface scattering for standard/physical materials: a wrapped-diffuse term plus a thickness-based
// transmission term that brightens the surface when the sun is behind it. No extra passes or textures.
//   applySSS(material, { color, strength, power, thickness })
// Fragment-only; it adds light on top of the lit result, so it does not depend on the shadow map.
import * as THREE from 'three';
import { detailFlags } from './gfx.js';

export function applySSS(material, { color = '#ffffff', strength = 0.4, power = 3.0, thickness = 0.6, quality = 'high' } = {}) {
  if (!detailFlags(quality).sss) return material;
  const u = {
    uSSSColor: { value: new THREE.Color(color) },
    uSSSStrength: { value: strength },
    uSSSPower: { value: power },
    uSSSThick: { value: thickness },
  };
  const prevHook = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.userData.sss = { color: u.uSSSColor.value, strength: u.uSSSStrength, power: u.uSSSPower, thick: u.uSSSThick };
  material.onBeforeCompile = (sh, r) => {
    prevHook?.call(material, sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uSSSColor; uniform float uSSSStrength, uSSSPower, uSSSThick;`)
      .replace('#include <opaque_fragment>', `
{
#if NUM_DIR_LIGHTS > 0
  vec3 sssL = directionalLights[0].direction; vec3 sssC = directionalLights[0].color;
#elif NUM_SUN_LIGHTS > 0
  vec3 sssL = sunLights[0].direction; vec3 sssC = sunLights[0].color;
#else
  vec3 sssL = vec3(0.0, 1.0, 0.0); vec3 sssC = vec3(0.0);
#endif
  vec3 sssV = normalize(vViewPosition);
  float sssWrap = clamp((dot(normal, sssL) + 0.5) / 1.5, 0.0, 1.0) * 0.5;
  float sssBack = pow(clamp(dot(-sssV, sssL), 0.0, 1.0), uSSSPower) * uSSSThick;
  outgoingLight += diffuseColor.rgb * uSSSColor * sssC * (sssWrap + sssBack) * uSSSStrength;
}
#include <opaque_fragment>`);
  };
  // unique program per SSS setting (the default key is the hook's source text, which is shared by every material)
  material.customProgramCacheKey = () => (prevKey ? prevKey.call(material) : 'sss-base') + '|sss';
  material.needsUpdate = true;
  return material;
}

// Convenience setter for materials that already carry SSS (e.g. to change strength per item).
export function setSSS(material, { color, strength, power, thickness } = {}) {
  const s = material.userData?.sss; if (!s) return;
  if (color) s.color.set(color);
  if (strength !== undefined) s.strength.value = strength;
  if (power !== undefined) s.power.value = power;
  if (thickness !== undefined) s.thick.value = thickness;
}
