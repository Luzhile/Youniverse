import * as THREE from 'three';

/**
 * Unified virtual star light direction across the universe
 */
export const GLOBAL_LIGHT_DIR = new THREE.Vector3(0.76, 0.36, 0.54).normalize();

/**
 * Youniverse Pure-Volumetric Generative Planet Shader (Migrated from Particle Lab C4):
 * - 100% pure volumetric particles (ZERO solid spheres, ZERO frosted glass)
 * - Coherent low-frequency 3D swell + radial-weighted individual micro-float + gentle shimmer
 * - Pure view-space depth attenuation + soft directional starlight bias
 * - GPU distance LOD (`aLod` + `uLodBudget`) + inward gravitational capture pulse (`uCapturePulse`)
 */
export const PLANET_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uRadius;
  uniform float uLodBudget;
  uniform float uDiffSpin;
  uniform float uCapturePulse;
  uniform vec3 uLightDir;

  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aLod;
  attribute float aRadial;
  attribute vec3 aColor;
  attribute vec3 aDriftDir;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (aLod > uLodBudget) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = vec3(0.0);
      return;
    }

    vec3 p = position;
    float rLen = max(length(p), 0.001);
    vec3 dir = p / rLen;

    // 1. Subtle differential latitude rotation
    if (uDiffSpin > 0.001) {
      float latFactor = 1.0 - abs(dir.y) * 0.55;
      float ang = uTime * uDiffSpin * latFactor * (0.65 + 0.35 * aRadial);
      float c = cos(ang);
      float s = sin(ang);
      p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
      dir = p / rLen;
    }

    // 2. Gentle low-frequency 3D swell + micro-float (preserves crisp spherical silhouette)
    float outerFreedom = 0.35 + 0.65 * clamp(aRadial, 0.0, 1.25);
    vec3 swell = vec3(
      sin(p.y * 0.28 + uTime * 0.48 + p.z * 0.18),
      cos(p.z * 0.26 - uTime * 0.42 + p.x * 0.16),
      sin(p.x * 0.28 + uTime * 0.45 - p.y * 0.18)
    ) * (0.09 * outerFreedom);
    vec3 microFloat = aDriftDir * (sin(uTime * 0.72 + aPhase) * 0.07 * outerFreedom);
    p += swell + microFloat;

    // 3. Inward gravitational capture pulse (triggered when a comet enters orbit)
    float pulseBoost = 0.0;
    if (uCapturePulse > 0.001) {
      float waveFront = 1.3 - uCapturePulse * 1.4;
      float band = exp(-pow((aRadial - waveFront) * 5.2, 2.0));
      p *= (1.0 - band * 0.06 * sin(uCapturePulse * 3.14159));
      pulseBoost = band * 0.85 * sin(uCapturePulse * 3.14159);
    }

    float shimmer = 0.88 + 0.12 * sin(uTime * 1.15 + aPhase * 2.7);

    vec4 worldPos = modelMatrix * vec4(p, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    float camDist = max(-mvPos.z, 0.5);

    // Pure volumetric depth attenuation through the cloud (no solid occluder!)
    vec4 centerMv = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float depthNorm = clamp((mvPos.z - centerMv.z) / max(uRadius, 1.0), -1.0, 1.0);
    float frontFactor = smoothstep(-1.05, 0.72, depthNorm);

    // Celestial Chiaroscuro with distance-balanced additive density compensation:
    // Near/mid planets spread across many pixels -> boost per-particle luminance & size;
    // Far planets compress into tiny screen disks -> attenuate additive overlap so they never outshine the foreground planet.
    vec3 worldDir = normalize(mat3(modelMatrix) * dir);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    float ndl = dot(worldDir, normalize(uLightDir));
    float lit = smoothstep(-0.42, 0.68, ndl);
    float rimGlow = pow(1.0 - abs(dot(worldDir, viewDir)), 2.0) * 0.30;
    float nearFactor = smoothstep(uRadius * 11.5, uRadius * 2.0, camDist);
    float farColorSoften = mix(1.0, 0.68, smoothstep(115.0, 360.0, camDist));

    vec3 backTint = mix(aColor * 0.62, vec3(0.26, 0.35, 0.52), 0.30);
    vec3 frontCol = mix(aColor * 0.96, aColor * 1.58 + vec3(0.16, 0.19, 0.23), lit);
    vColor = (mix(backTint, frontCol, frontFactor)
      + aColor * (rimGlow + nearFactor * 0.26)) * farColorSoften
      + vec3(0.75, 0.86, 1.0) * pulseBoost;

    float lodFade = smoothstep(uLodBudget, max(0.0, uLodBudget - 0.16), aLod);
    float farFade = smoothstep(1400.0, 160.0, camDist);
    float nearAlphaBoost = 1.0 + nearFactor * 0.72;
    float farDensityAtten = mix(1.0, 0.20, smoothstep(100.0, 340.0, camDist));
    vAlpha = aAlpha * shimmer * lodFade * (0.40 + 0.60 * frontFactor) * (0.68 + 0.32 * lit + pulseBoost * 0.45) * (0.78 + 0.22 * farFade) * nearAlphaBoost * farDensityAtten;

    gl_Position = projectionMatrix * mvPos;
    float pt = aSize * uSizeScale * uPixelRatio * ((146.0 + nearFactor * 36.0) / camDist);
    gl_PointSize = clamp(pt, 0.92 * uPixelRatio, 5.1 * uPixelRatio);
  }
`;

export const PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uBreathAmp;

  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;

    float breath = 1.0 + sin(uTime * 0.75 + aPhase) * (uBreathAmp * 0.35);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mvPosition.z, 0.5);

    gl_Position = projectionMatrix * mvPosition;

    float pointSize = aSize * uSizeScale * uPixelRatio * (84.0 / dist) * breath;
    gl_PointSize = clamp(pointSize, 1.0 * uPixelRatio, 4.6 * uPixelRatio);

    float distFade = smoothstep(1600.0, 90.0, dist);
    vAlpha = aAlpha * (0.92 + 0.08 * sin(uTime * 0.8 + aPhase)) * max(distFade, 0.24);
  }
`;

export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.003) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Silky organic stardust mote: crisp pinpoint center + delicate soft halo
    float core = smoothstep(0.36, 0.04, d);
    float halo = exp(-d * 6.5) * 0.4;
    float shape = clamp(core * 0.84 + halo, 0.0, 1.0);

    vec3 finalColor = mix(vColor, vec3(0.97, 0.99, 1.0), core * 0.24);
    gl_FragColor = vec4(finalColor, shape * vAlpha * uOpacity);
  }
`;

export function createPlanetParticleMaterial(options?: {
  radius?: number;
  opacity?: number;
  sizeScale?: number;
  diffSpin?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PLANET_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
      uSizeScale: { value: options?.sizeScale ?? 0.9 },
      uRadius: { value: options?.radius ?? 14.0 },
      uLodBudget: { value: 1.0 },
      uDiffSpin: { value: options?.diffSpin ?? 0.08 },
      uCapturePulse: { value: 0.0 },
      uLightDir: { value: GLOBAL_LIGHT_DIR.clone() },
      uOpacity: { value: options?.opacity ?? 0.8 },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createParticleMaterial(options?: {
  opacity?: number;
  sizeScale?: number;
  breathAmp?: number;
  additive?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
      uSizeScale: { value: options?.sizeScale ?? 0.9 },
      uBreathAmp: { value: options?.breathAmp ?? 0.04 },
      uOpacity: { value: options?.opacity ?? 0.82 },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: options?.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}
