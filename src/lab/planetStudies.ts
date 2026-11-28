import * as THREE from 'three';
import { createSeededRandom } from '../core/physics/math';

export type StudyId = 'C1' | 'C2' | 'C3' | 'C4';
export type MorphStateMode = 'stable' | 'potential' | 'capture' | 'dissipate';

export interface StudyMeta {
  id: StudyId;
  name: string;
  subtitle: string;
  concept: string;
}

export const STUDY_LIST: StudyMeta[] = [
  {
    id: 'C1',
    name: 'C1 · Gravitational Mantle',
    subtitle: '引力地幔核（浑厚凝实）',
    concept: '消除过尖的中心奇点，改用宽厚内幔 + 外壳密度汇聚带 + 极短微光冕，配合 3D 有机密度团块，兼具行星重量感与纯粒子通透感。',
  },
  {
    id: 'C2',
    name: 'C2 · Swirl Nebula Planet',
    subtitle: '旋涡星尘行星（流动气态巨星）',
    concept: '纯体积粒子在纬向差速剪切与 3D 涡旋扰动中形成丝绸般的星尘气流与明暗云带，像一颗由星尘呼吸流转而成的气态行星。',
  },
  {
    id: 'C3',
    name: 'C3 · Luminous Strata Cloud',
    subtitle: '光晕层云体（三层通透景深）',
    concept: '三层嵌套的半透明体积云壳（内核云 / 中层云 / 边界星纱）以微弱差速旋转，层间留有微妙空隙，呈现极强的内部空间层次与立体视差。',
  },
  {
    id: 'C4',
    name: 'C4 · Accretion Halo',
    subtitle: '吸积星尘体（星云→行星临界态）',
    concept: '凝实微扁的体积星体外部缠绕着缓慢向内旋聚的星尘吸积纱，呈现“念头正在被引力凝聚成形”的诗意临界状态。',
  },
];

const VOLUMETRIC_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;
  uniform float uRadius;
  uniform float uDiffSpin;      // differential latitude rotation strength
  uniform float uMorphPotential;// 0 = stable planet, 1 = diffuse potential cloud
  uniform float uMorphDissipate;// 0 = stable, 1 = outward completion dissipation
  uniform float uCapturePulse;  // 0..1 inward gravitational ripple
  uniform vec3 uLightDir;

  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aRadial;      // normalized radius 0..1.35
  attribute vec3 aColor;
  attribute vec3 aDriftDir;     // organic outward / swirl vector for state morphing

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float rLen = max(length(p), 0.001);
    vec3 dir = p / rLen;

    // 1. Differential latitude rotation (gives gas-giant / living stardust flow)
    if (uDiffSpin > 0.001) {
      float latFactor = 1.0 - abs(dir.y) * 0.62;
      float ang = uTime * uDiffSpin * latFactor * (0.65 + 0.35 * aRadial);
      float c = cos(ang);
      float s = sin(ang);
      p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
      dir = p / rLen;
    }

    // 2. Subtle coherent micro-perturbation (zero rigid-body feel, zero chaotic static):
    //    - Coherent low-frequency 3D swell so neighboring motes drift together softly
    //    - Tiny per-particle tangential float, slightly freer near the outer corona
    float outerFreedom = 0.35 + 0.65 * clamp(aRadial, 0.0, 1.25);
    vec3 swell = vec3(
      sin(p.y * 0.28 + uTime * 0.48 + p.z * 0.18),
      cos(p.z * 0.26 - uTime * 0.42 + p.x * 0.16),
      sin(p.x * 0.28 + uTime * 0.45 - p.y * 0.18)
    ) * (0.22 * outerFreedom);

    // Individual gentle floating orbit around home slot
    vec3 microFloat = aDriftDir * (sin(uTime * 0.72 + aPhase) * 0.14 * outerFreedom);
    p += swell + microFloat;

    // Gentle living shimmer
    float shimmer = 0.88 + 0.12 * sin(uTime * 1.15 + aPhase * 2.7);

    // 3. Task-State Visual Language:
    // - Potential (unconfirmed AI cue): loosens outward with gentle swirl
    if (uMorphPotential > 0.001) {
      float expand = 1.0 + uMorphPotential * (0.48 + 0.35 * sin(aPhase * 2.0));
      float sw = uMorphPotential * 0.65 * (1.2 - min(aRadial, 1.0));
      float cs = cos(sw);
      float sn = sin(sw);
      vec3 swirled = vec3(p.x * cs - p.z * sn, p.y, p.x * sn + p.z * cs);
      p = swirled * expand + aDriftDir * (uMorphPotential * 2.4);
    }

    // - Capture Pulse (comet arriving): inward gravitational wave contracting through the volume
    float pulseBoost = 0.0;
    if (uCapturePulse > 0.001) {
      float waveFront = 1.35 - uCapturePulse * 1.45;
      float band = exp(-pow((aRadial - waveFront) * 5.5, 2.0));
      p *= (1.0 - band * 0.065 * sin(uCapturePulse * 3.14159));
      pulseBoost = band * 0.85 * sin(uCapturePulse * 3.14159);
    }

    // - Completion Dissipation: graceful outward release into starlight
    if (uMorphDissipate > 0.001) {
      float d2 = uMorphDissipate * uMorphDissipate;
      p += (dir * (4.5 + aRadial * 7.5) + aDriftDir * 3.2) * d2;
    }

    vec4 worldPos = modelMatrix * vec4(p, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    float camDist = max(-mvPos.z, 0.5);

    // Pure volumetric depth attenuation (no solid sphere!)
    vec4 centerMv = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float depthNorm = clamp((mvPos.z - centerMv.z) / max(uRadius, 1.0), -1.0, 1.0);
    float frontFactor = smoothstep(-1.05, 0.72, depthNorm);

    // Soft directional starlight across the volume (rich terminator without killing the dark side)
    vec3 worldDir = normalize(mat3(modelMatrix) * dir);
    float ndl = dot(worldDir, normalize(uLightDir));
    float lit = smoothstep(-0.48, 0.82, ndl);

    // Subtle cool-indigo shadow depth vs warm luminous lit stardust
    vec3 backTint = mix(aColor * 0.48, vec3(0.24, 0.34, 0.52), 0.38);
    vec3 frontCol = mix(aColor * 0.78, aColor * 1.24 + vec3(0.08, 0.1, 0.14), lit);
    vColor = mix(backTint, frontCol, frontFactor) + vec3(0.75, 0.86, 1.0) * pulseBoost;

    // State alpha modulation + gentle individual stardust shimmer
    float potAlpha = 1.0 - uMorphPotential * 0.52;
    float dissAlpha = max(0.0, 1.0 - uMorphDissipate * 1.15);
    vAlpha = aAlpha * shimmer * (0.2 + 0.8 * frontFactor) * (0.52 + 0.48 * lit + pulseBoost * 0.45) * potAlpha * dissAlpha;

    gl_Position = projectionMatrix * mvPos;
    float pt = aSize * uSizeScale * uPixelRatio * (112.0 / camDist) * (1.0 + uMorphDissipate * 0.35);
    gl_PointSize = clamp(pt, 0.92 * uPixelRatio, 4.3 * uPixelRatio);
  }
`;

const VOLUMETRIC_FRAG = /* glsl */ `
  uniform float uOpacity;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.003) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Silky organic stardust mote (soft circular edge + crisp luminous center)
    float core = smoothstep(0.36, 0.04, d);
    float halo = exp(-d * 6.5) * 0.4;
    float shape = clamp(core * 0.84 + halo, 0.0, 1.0);

    vec3 col = mix(vColor, vec3(0.97, 0.99, 1.0), core * 0.24);
    gl_FragColor = vec4(col, shape * vAlpha * uOpacity);
  }
`;

export interface BuiltStudy {
  group: THREE.Group;
  update: (dt: number, elapsedTime: number, morph: { potential: number; dissipate: number; capturePulse: number }) => void;
  dispose: () => void;
  particleCount: number;
}

const LIGHT_DIR = new THREE.Vector3(0.76, 0.36, 0.54).normalize();

/**
 * Smooth domain-warped 3D organic density field (fBm-inspired trigonometric turbulence)
 */
function organicField3D(x: number, y: number, z: number, seedPhase: number): number {
  const wx = x + Math.sin(y * 2.3 + seedPhase) * 0.38;
  const wy = y + Math.cos(z * 2.1 - seedPhase * 0.7) * 0.38;
  const wz = z + Math.sin(x * 2.5 + seedPhase * 0.5) * 0.38;

  const n1 = Math.sin(wx * 2.7 + wy * 1.9) * Math.cos(wz * 2.6 - wx * 1.5);
  const n2 = Math.sin(wy * 5.1 - wz * 3.8 + seedPhase) * Math.cos(wx * 4.4 + wy * 2.2) * 0.5;
  const n3 = Math.sin((wx + wy + wz) * 6.5) * 0.22;
  return THREE.MathUtils.clamp(0.5 + 0.32 * n1 + 0.22 * n2 + 0.14 * n3, 0, 1);
}

function createRingPoints(
  radius: number,
  colorHex: string,
  seed: number,
  count: number
): { points: THREE.Points; material: THREE.ShaderMaterial } {
  const rand = createSeededRandom(seed + 777);
  const base = new THREE.Color(colorHex);
  const starlight = new THREE.Color('#E8EFF9');

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const phases = new Float32Array(count);
  const radials = new Float32Array(count);
  const drifts = new Float32Array(count * 3);

  const innerR = radius * 1.38;
  const outerR = radius * 2.14;
  const tilt = 0.32;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    let t = rand();
    if (t > 0.45 && t < 0.52) t += 0.08;
    const r = THREE.MathUtils.lerp(innerR, outerR, Math.min(t, 1));
    const lx = Math.cos(a) * r;
    const ly = (rand() - 0.5) * 0.14;
    const lz = Math.sin(a) * r;

    positions[i * 3] = lx;
    positions[i * 3 + 1] = ly * cosT - lz * sinT;
    positions[i * 3 + 2] = ly * sinT + lz * cosT;

    const band = 0.5 + 0.5 * Math.sin(t * 26.0);
    const c = base.clone().lerp(starlight, 0.2 + band * 0.25);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    sizes[i] = 0.52 + band * 0.34;
    alphas[i] = 0.14 + band * 0.24;
    phases[i] = rand() * Math.PI * 2;
    radials[i] = 1.2;
    drifts[i * 3] = (rand() - 0.5) * 1.5;
    drifts[i * 3 + 1] = (rand() - 0.5) * 1.5;
    drifts[i * 3 + 2] = (rand() - 0.5) * 1.5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
  geo.setAttribute('aDriftDir', new THREE.BufferAttribute(drifts, 3));

  const material = new THREE.ShaderMaterial({
    vertexShader: VOLUMETRIC_VERT,
    fragmentShader: VOLUMETRIC_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
      uSizeScale: { value: 0.82 },
      uRadius: { value: outerR },
      uDiffSpin: { value: 0 },
      uMorphPotential: { value: 0 },
      uMorphDissipate: { value: 0 },
      uCapturePulse: { value: 0 },
      uLightDir: { value: LIGHT_DIR.clone() },
      uOpacity: { value: 0.68 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return { points: new THREE.Points(geo, material), material };
}

/**
 * Builds one of the 4 Volumetric Core (Scheme C) pure-particle variants
 * Exploring the liminal space between diffuse nebula and weighty condensed planet.
 */
export function buildParticleStudy(studyId: StudyId, colorHex = '#9BB9EB', withRing = true): BuiltStudy {
  const group = new THREE.Group();
  const radius = 14.2;
  const seed = 224737;
  const seedPhase = (seed % 1000) * 0.019;
  const rand = createSeededRandom(seed);

  // Subtle 3-tone color palette derived from user's planet color
  const baseColor = new THREE.Color(colorHex);
  const hsl = { h: 0, s: 0, l: 0 };
  baseColor.getHSL(hsl);
  const warmHeart = new THREE.Color().setHSL((hsl.h + 0.04) % 1, Math.max(0.15, hsl.s * 0.65), 0.86);
  const midHue = new THREE.Color().setHSL(hsl.h, Math.min(0.46, hsl.s * 0.92), 0.68);
  const coolRim = new THREE.Color().setHSL((hsl.h + 0.08) % 1, Math.min(0.42, hsl.s * 0.85), 0.52);

  const materials: THREE.ShaderMaterial[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const updaters: Array<
    (dt: number, t: number, morph: { potential: number; dissipate: number; capturePulse: number }) => void
  > = [];
  let totalParticles = 0;

  const makeMaterial = (opts: { opacity: number; sizeScale: number; diffSpin?: number }) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_VERT,
      fragmentShader: VOLUMETRIC_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
        uSizeScale: { value: opts.sizeScale },
        uRadius: { value: radius },
        uDiffSpin: { value: opts.diffSpin ?? 0 },
        uMorphPotential: { value: 0 },
        uMorphDissipate: { value: 0 },
        uCapturePulse: { value: 0 },
        uLightDir: { value: LIGHT_DIR.clone() },
        uOpacity: { value: opts.opacity },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(mat);
    return mat;
  };

  if (studyId === 'C1') {
    // =========================================================================
    // C1 · GRAVITATIONAL MANTLE (Broad weighty mantle + condensed organic crust)
    // =========================================================================
    const count = 48000;
    totalParticles += count;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const phases = new Float32Array(count);
    const radials = new Float32Array(count);
    const drifts = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const u = rand();
      const v = rand();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);

      const density = organicField3D(nx, ny, nz, seedPhase);

      // Weighty planetary radial profile (NO pinched center dot!):
      // 34% broad inner mantle (0.22..0.78R), 54% condensed outer crust (0.78..1.00R), 12% soft corona (1.00..1.16R)
      const roll = rand();
      let rNorm: number;
      if (roll < 0.34) {
        rNorm = 0.2 + Math.pow(rand(), 0.72) * 0.58;
      } else if (roll < 0.88) {
        // Density peaks cleanly near 0.90-0.98R to give unmistakable planetary silhouette & weight
        rNorm = 0.78 + Math.pow(rand(), 0.55) * 0.22 + (density - 0.5) * 0.045;
      } else {
        rNorm = 1.0 + Math.pow(rand(), 1.9) * 0.18;
      }

      const r = radius * rNorm;
      positions[i * 3] = nx * r;
      positions[i * 3 + 1] = ny * r;
      positions[i * 3 + 2] = nz * r;

      // Subtle 3-tone stratification
      const c = new THREE.Color();
      if (rNorm < 0.65) {
        c.copy(warmHeart).lerp(midHue, (rNorm - 0.2) / 0.45);
      } else if (rNorm < 0.98) {
        c.copy(midHue).lerp(warmHeart, Math.max(0, (density - 0.58) * 1.1));
      } else {
        c.copy(midHue).lerp(coolRim, 0.55);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = rNorm > 0.78 && rNorm <= 1.02 ? 0.58 + density * 0.48 : 0.48 + rand() * 0.42;
      alphas[i] =
        rNorm < 0.78
          ? 0.09 + density * 0.14
          : rNorm <= 1.02
            ? 0.16 + density * 0.34
            : 0.08 + rand() * 0.14;
      phases[i] = rand() * Math.PI * 2;
      radials[i] = rNorm;
      drifts[i * 3] = (rand() - 0.5) * 2.0;
      drifts[i * 3 + 1] = (rand() - 0.5) * 2.0;
      drifts[i * 3 + 2] = (rand() - 0.5) * 2.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
    geo.setAttribute('aDriftDir', new THREE.BufferAttribute(drifts, 3));
    geometries.push(geo);

    const mat = makeMaterial({ opacity: 0.8, sizeScale: 0.9, diffSpin: 0.04 });
    const pts = new THREE.Points(geo, mat);
    group.add(pts);
    updaters.push((dt, t, m) => {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uMorphPotential.value = m.potential;
      mat.uniforms.uMorphDissipate.value = m.dissipate;
      mat.uniforms.uCapturePulse.value = m.capturePulse;
      pts.rotation.y += dt * 0.028;
    });
  } else if (studyId === 'C2') {
    // =========================================================================
    // C2 · SWIRL NEBULA PLANET (Volumetric Gas-Giant Bands & Flowing Eddies)
    // =========================================================================
    const count = 48000;
    totalParticles += count;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const phases = new Float32Array(count);
    const radials = new Float32Array(count);
    const drifts = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const u = rand();
      const v = rand();
      const baseTheta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const ny = Math.cos(phi);
      const rSlice = Math.sin(phi);

      // Zonal swirl shear: latitude-dependent flow eddies
      const swirl = Math.sin(ny * 7.5 + seedPhase) * 0.55 + Math.cos(ny * 14.0 - baseTheta * 2.0) * 0.22;
      const theta = baseTheta + swirl;
      const nx = rSlice * Math.cos(theta);
      const nz = rSlice * Math.sin(theta);

      // Flowing atmospheric band brightness (silky Jupiter/Neptune-like volumetric bands)
      const bandField =
        0.5 +
        0.34 * Math.sin(ny * 11.5 + Math.sin(nx * 2.6 + seedPhase) * 1.4) +
        0.16 * Math.cos(ny * 22.0 + nz * 2.5);
      const density = THREE.MathUtils.clamp(bandField, 0, 1);

      const roll = rand();
      let rNorm: number;
      if (roll < 0.28) {
        rNorm = 0.25 + Math.pow(rand(), 0.7) * 0.52;
      } else if (roll < 0.86) {
        // Slightly oblate volumetric atmospheric shell (0.76..1.01R)
        rNorm = 0.76 + Math.pow(rand(), 0.52) * 0.25;
      } else {
        rNorm = 1.0 + Math.pow(rand(), 1.8) * 0.2;
      }

      const r = radius * rNorm;
      positions[i * 3] = nx * r;
      positions[i * 3 + 1] = ny * r * 0.92; // Subtle gas-giant oblateness
      positions[i * 3 + 2] = nz * r;

      const c = coolRim.clone().lerp(midHue, 0.35 + density * 0.65);
      if (density > 0.66) c.lerp(warmHeart, (density - 0.66) * 1.6);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = 0.52 + density * 0.54;
      alphas[i] = rNorm < 0.76 ? 0.08 + density * 0.14 : rNorm <= 1.02 ? 0.14 + density * 0.36 : 0.07 + rand() * 0.12;
      phases[i] = baseTheta + ny * 4.0;
      radials[i] = rNorm;
      drifts[i * 3] = -nz * 1.6;
      drifts[i * 3 + 1] = (rand() - 0.5) * 1.4;
      drifts[i * 3 + 2] = nx * 1.6;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
    geo.setAttribute('aDriftDir', new THREE.BufferAttribute(drifts, 3));
    geometries.push(geo);

    const mat = makeMaterial({ opacity: 0.82, sizeScale: 0.92, diffSpin: 0.14 });
    const pts = new THREE.Points(geo, mat);
    group.add(pts);
    updaters.push((dt, t, m) => {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uMorphPotential.value = m.potential;
      mat.uniforms.uMorphDissipate.value = m.dissipate;
      mat.uniforms.uCapturePulse.value = m.capturePulse;
      pts.rotation.y += dt * 0.022;
    });
  } else if (studyId === 'C3') {
    // =========================================================================
    // C3 · LUMINOUS STRATA CLOUD (3 Nested Translucent Volumetric Shells)
    // =========================================================================
    const buildLayer = (
      count: number,
      rMin: number,
      rMax: number,
      colA: THREE.Color,
      colB: THREE.Color,
      alphaScale: number,
      sizeScale: number,
      spinRate: number,
      phaseOffset: number
    ) => {
      totalParticles += count;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const alphas = new Float32Array(count);
      const phases = new Float32Array(count);
      const radials = new Float32Array(count);
      const drifts = new Float32Array(count * 3);

      for (let i = 0; i < count; i++) {
        const u = rand();
        const v = rand();
        const theta = 2 * Math.PI * u;
        const phi = Math.acos(2 * v - 1);
        const nx = Math.sin(phi) * Math.cos(theta);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(theta);

        const density = organicField3D(nx, ny, nz, seedPhase + phaseOffset);
        const rNorm = THREE.MathUtils.lerp(rMin, rMax, Math.pow(rand(), 0.78)) + (density - 0.5) * 0.03;
        const r = radius * rNorm;

        positions[i * 3] = nx * r;
        positions[i * 3 + 1] = ny * r;
        positions[i * 3 + 2] = nz * r;

        const c = colA.clone().lerp(colB, density);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;

        sizes[i] = (0.5 + density * 0.45) * sizeScale;
        alphas[i] = (0.12 + density * 0.34) * alphaScale;
        phases[i] = rand() * Math.PI * 2;
        radials[i] = rNorm;
        drifts[i * 3] = (rand() - 0.5) * 2.0;
        drifts[i * 3 + 1] = (rand() - 0.5) * 2.0;
        drifts[i * 3 + 2] = (rand() - 0.5) * 2.0;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
      geo.setAttribute('aDriftDir', new THREE.BufferAttribute(drifts, 3));
      geometries.push(geo);

      const mat = makeMaterial({ opacity: 0.78, sizeScale: 0.88, diffSpin: 0.03 });
      const pts = new THREE.Points(geo, mat);
      group.add(pts);
      updaters.push((dt, t, m) => {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uMorphPotential.value = m.potential;
        mat.uniforms.uMorphDissipate.value = m.dissipate;
        mat.uniforms.uCapturePulse.value = m.capturePulse;
        pts.rotation.y += dt * spinRate;
      });
    };

    // Inner glowing heart cloud
    buildLayer(12000, 0.16, 0.48, midHue, warmHeart, 0.72, 1.0, 0.055, 0.0);
    // Mid atmospheric cloud layer
    buildLayer(16000, 0.62, 0.84, coolRim, midHue, 0.76, 0.95, -0.025, 2.1);
    // Outer luminous boundary stardust veil
    buildLayer(20000, 0.92, 1.04, midHue, warmHeart, 1.0, 1.02, 0.035, 4.7);
  } else {
    // =========================================================================
    // C4 · ACCRETION HALO (Liminal Nebula-to-Planet with Inward Spiral Veil)
    // =========================================================================
    const count = 48000;
    totalParticles += count;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const phases = new Float32Array(count);
    const radials = new Float32Array(count);
    const drifts = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const roll = rand();
      let px: number, py: number, pz: number, rNorm: number, density: number;

      if (roll < 0.72) {
        // Condensed oblate volumetric core-to-surface body
        const u = rand();
        const v = rand();
        const theta = 2 * Math.PI * u;
        const phi = Math.acos(2 * v - 1);
        const nx = Math.sin(phi) * Math.cos(theta);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(theta);

        density = organicField3D(nx, ny, nz, seedPhase);
        rNorm = 0.24 + Math.pow(rand(), 0.58) * 0.74;
        const r = radius * rNorm;
        px = nx * r;
        py = ny * r * 0.94;
        pz = nz * r;
      } else {
        // Pure isotropic organic outer stardust fade (smooth Gaussian-like falloff, zero hard/boxy edges)
        const u = rand();
        const v = rand();
        const theta = 2 * Math.PI * u;
        const phi = Math.acos(2 * v - 1);
        const nx = Math.sin(phi) * Math.cos(theta);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(theta);

        const field = organicField3D(nx, ny, nz, seedPhase + 1.3);
        const t = Math.pow(rand(), 2.4); // Smooth natural concentration near surface, gently dissolving outward
        rNorm = 0.94 + t * 0.28 + (field - 0.5) * 0.06;
        const r = radius * rNorm;
        px = nx * r;
        py = ny * r * 0.94;
        pz = nz * r;
        density = (1.0 - t) * (0.45 + field * 0.55);
      }

      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      const c = new THREE.Color();
      if (rNorm < 0.65) {
        c.copy(warmHeart).lerp(midHue, rNorm / 0.65);
      } else if (rNorm <= 1.0) {
        c.copy(midHue).lerp(warmHeart, Math.max(0, (density - 0.55) * 0.95));
      } else {
        c.copy(coolRim).lerp(midHue, density);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = rNorm <= 1.0 ? 0.55 + density * 0.48 : 0.45 + density * 0.4;
      alphas[i] = rNorm <= 1.0 ? 0.14 + density * 0.3 : 0.08 + density * 0.24;
      phases[i] = rand() * Math.PI * 2;
      radials[i] = rNorm;
      drifts[i * 3] = (rand() - 0.5) * 2.0;
      drifts[i * 3 + 1] = (rand() - 0.5) * 2.0;
      drifts[i * 3 + 2] = (rand() - 0.5) * 2.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
    geo.setAttribute('aDriftDir', new THREE.BufferAttribute(drifts, 3));
    geometries.push(geo);

    const mat = makeMaterial({ opacity: 0.8, sizeScale: 0.9, diffSpin: 0.09 });
    const pts = new THREE.Points(geo, mat);
    group.add(pts);
    updaters.push((dt, t, m) => {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uMorphPotential.value = m.potential;
      mat.uniforms.uMorphDissipate.value = m.dissipate;
      mat.uniforms.uCapturePulse.value = m.capturePulse;
      pts.rotation.y += dt * 0.034;
    });
  }

  // Optional delicate particle ring
  if (withRing) {
    const ring = createRingPoints(radius, colorHex, seed, 5200);
    totalParticles += 5200;
    group.add(ring.points);
    materials.push(ring.material);
    geometries.push(ring.points.geometry);
    updaters.push((dt, t, m) => {
      ring.material.uniforms.uTime.value = t;
      ring.material.uniforms.uMorphPotential.value = m.potential;
      ring.material.uniforms.uMorphDissipate.value = m.dissipate;
      ring.material.uniforms.uCapturePulse.value = m.capturePulse;
      ring.points.rotation.y += dt * 0.022;
    });
  }

  group.rotation.z = -0.22;

  return {
    group,
    particleCount: totalParticles,
    update: (dt, t, morph) => {
      for (const fn of updaters) fn(dt, t, morph);
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
