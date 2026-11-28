import * as THREE from 'three';
import { GLOBAL_LIGHT_DIR } from '../core/particles/shaders';
import { createSeededRandom } from '../core/physics/math';

export type ShipStudyId = 'filament' | 'stardust' | 'gossamer';

export interface ShipStudyMeta {
  id: ShipStudyId;
  code: string;
  name: string;
  enName: string;
  direction: string;
  summary: string;
  palette: [string, string, string];
}

export const SHIP_STUDY_LIST: ShipStudyMeta[] = [
  {
    id: 'filament',
    code: 'A',
    name: '星丝折纸',
    enName: 'STARLIGHT FILAMENTS',
    direction: '光丝方向 · 无实面',
    summary: '以连续渐变光丝勾勒折纸轮廓与主脊线，剔除一切杂乱内线与灰色实体面，机首与翼尖点缀微弱星芒节点，轻盈如星图丝线。',
    palette: ['#F7FAFF', '#9BB9EB', '#4B699E'],
  },
  {
    id: 'stardust',
    code: 'B',
    name: '星尘凝聚',
    enName: 'PURE STARDUST ORIGAMI',
    direction: '纯粒子方向 · 零线条',
    summary: '100% 纯体积星尘粒子构成，零线条、零多边形面片。靠折痕处的高密度凝聚与翼面渐变稀疏自然呈现清晰几何轮廓与立体明暗。',
    palette: ['#F4F7FE', '#A8C6F4', '#5A79B2'],
  },
  {
    id: 'gossamer',
    code: 'C',
    name: '光纱折翼',
    enName: 'LUMINOUS GOSSAMER VEIL',
    direction: '光纱方向 · 蝉翼折纸',
    summary: '将半透明月光光纱绷于折纸折痕之上：面心轻薄透星、折痕处自然泛起丝绸柔光，随视角流转微弱珠光，无任何内部三角杂线。',
    palette: ['#F6F1E7', '#A9C7F5', '#6882AD'],
  },
];

export interface BuiltShipStudy {
  id: ShipStudyId;
  group: THREE.Group;
  update: (dt: number, elapsed: number, cruising: boolean) => void;
  dispose: () => void;
}

// =============================================================================
// EXACT SHARED ORIGAMI SPACECRAFT GEOMETRY (100% faithful to main universe ship)
// =============================================================================
const V = {
  nose: new THREE.Vector3(0, 0, 0.39),
  tailTop: new THREE.Vector3(0, 0.11, -0.39),
  tailBottom: new THREE.Vector3(0, -0.1, -0.39),
  tailLeft: new THREE.Vector3(-0.18, 0, -0.39),
  tailRight: new THREE.Vector3(0.18, 0, -0.39),

  wingFront: new THREE.Vector3(0, 0, 0.16),
  wingTipL: new THREE.Vector3(-0.46, 0, -0.28),
  wingBackL: new THREE.Vector3(-0.32, 0, -0.34),
  wingRootBack: new THREE.Vector3(0, 0, -0.18),
  wingBackR: new THREE.Vector3(0.32, 0, -0.34),
  wingTipR: new THREE.Vector3(0.46, 0, -0.28),

  finFront: new THREE.Vector3(0, 0.05, 0.06),
  finPeak: new THREE.Vector3(0, 0.19, -0.26),
  finBack: new THREE.Vector3(0, 0.04, -0.34),
};

interface OrigamiTri {
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Vector3;
  /** Which edges are true visible origami creases: [bc, ca, ab] (matches barycentric x, y, z = 0) */
  creaseMask: [number, number, number];
  /** Area weight / role */
  role: 'fuselage' | 'wing' | 'fin';
}

const ORIGAMI_TRIANGLES: OrigamiTri[] = [
  // Fuselage 4 clean diamond faces (all 3 edges are true folds)
  { a: V.nose, b: V.tailLeft, c: V.tailTop, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
  { a: V.nose, b: V.tailTop, c: V.tailRight, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
  { a: V.nose, b: V.tailRight, c: V.tailBottom, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
  { a: V.nose, b: V.tailBottom, c: V.tailLeft, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },

  // Left Swept Delta Wing (split into 2 triangles; internal diagonal [wingFront, wingBackL] is masked = 0!)
  { a: V.wingFront, b: V.wingTipL, c: V.wingBackL, creaseMask: [1.0, 0.0, 1.0], role: 'wing' },
  { a: V.wingFront, b: V.wingBackL, c: V.wingRootBack, creaseMask: [0.95, 0.35, 0.0], role: 'wing' },

  // Right Swept Delta Wing (internal diagonal [wingFront, wingBackR] is masked = 0!)
  { a: V.wingFront, b: V.wingBackR, c: V.wingTipR, creaseMask: [1.0, 1.0, 0.0], role: 'wing' },
  { a: V.wingFront, b: V.wingRootBack, c: V.wingBackR, creaseMask: [0.95, 0.0, 0.35], role: 'wing' },

  // Dorsal Fin
  { a: V.finFront, b: V.finPeak, c: V.finBack, creaseMask: [1.0, 0.3, 1.0], role: 'fin' },
];

// =============================================================================
// VERSION A: STARLIGHT FILAMENTS (光丝方向)
// Continuous tapered luminous silk filaments + subtle star-knot glints + wake rings
// =============================================================================
function buildFilamentShip(): BuiltShipStudy {
  const group = new THREE.Group();

  // Primary exterior origami ridges & secondary quiet folds
  const primaryEdges: Array<[THREE.Vector3, THREE.Vector3, number]> = [
    [V.nose, V.tailTop, 1.0],
    [V.nose, V.tailBottom, 0.72],
    [V.nose, V.tailLeft, 0.92],
    [V.nose, V.tailRight, 0.92],
    [V.wingFront, V.wingTipL, 1.0],
    [V.wingTipL, V.wingBackL, 0.88],
    [V.wingBackL, V.wingRootBack, 0.75],
    [V.wingRootBack, V.wingBackR, 0.75],
    [V.wingBackR, V.wingTipR, 0.88],
    [V.wingTipR, V.wingFront, 1.0],
    [V.finFront, V.finPeak, 0.95],
    [V.finPeak, V.finBack, 0.72],
  ];

  // Build volumetric tapered micro-tubes so filaments have silky width & luminous core (never 1px aliased WebGL lines!)
  const tubePositions: number[] = [];
  const tubeNormals: number[] = [];
  const tubeUvs: number[] = [];
  const tubeWeights: number[] = [];
  const tubeIndices: number[] = [];
  let vertOffset = 0;

  const radialSegs = 6;
  const lenSegs = 10;
  const tmpDir = new THREE.Vector3();
  const tmpPerp1 = new THREE.Vector3();
  const tmpPerp2 = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();
  const refUp = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(1, 0, 0);

  const addFilament = (a: THREE.Vector3, b: THREE.Vector3, weight: number, baseRadius: number) => {
    tmpDir.subVectors(b, a).normalize();
    const up = Math.abs(tmpDir.dot(refUp)) > 0.92 ? altUp : refUp;
    tmpPerp1.crossVectors(tmpDir, up).normalize();
    tmpPerp2.crossVectors(tmpDir, tmpPerp1).normalize();

    for (let i = 0; i <= lenSegs; i++) {
      const t = i / lenSegs;
      tmpPt.lerpVectors(a, b, t);
      // Taper slightly thicker near the nose (+z) and finer toward trailing edges (-z)
      const zNorm = THREE.MathUtils.clamp((tmpPt.z + 0.42) / 0.84, 0, 1);
      const r = baseRadius * (0.68 + 0.52 * zNorm) * (0.8 + 0.2 * weight);

      for (let j = 0; j < radialSegs; j++) {
        const ang = (j / radialSegs) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = tmpPerp1.x * ca + tmpPerp2.x * sa;
        const ny = tmpPerp1.y * ca + tmpPerp2.y * sa;
        const nz = tmpPerp1.z * ca + tmpPerp2.z * sa;

        tubePositions.push(tmpPt.x + nx * r, tmpPt.y + ny * r, tmpPt.z + nz * r);
        tubeNormals.push(nx, ny, nz);
        tubeUvs.push(t, zNorm);
        tubeWeights.push(weight);
      }
    }

    for (let i = 0; i < lenSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const jNext = (j + 1) % radialSegs;
        const aIdx = vertOffset + i * radialSegs + j;
        const bIdx = vertOffset + (i + 1) * radialSegs + j;
        const cIdx = vertOffset + (i + 1) * radialSegs + jNext;
        const dIdx = vertOffset + i * radialSegs + jNext;
        tubeIndices.push(aIdx, bIdx, dIdx, bIdx, cIdx, dIdx);
      }
    }
    vertOffset += (lenSegs + 1) * radialSegs;
  };

  for (const [a, b, w] of primaryEdges) {
    addFilament(a, b, w, 0.0048);
  }
  // Whisper-thin tail aperture diamond (very quiet structural closure)
  addFilament(V.tailTop, V.tailLeft, 0.42, 0.003);
  addFilament(V.tailLeft, V.tailBottom, 0.42, 0.003);
  addFilament(V.tailBottom, V.tailRight, 0.42, 0.003);
  addFilament(V.tailRight, V.tailTop, 0.42, 0.003);

  const filamentGeo = new THREE.BufferGeometry();
  filamentGeo.setAttribute('position', new THREE.Float32BufferAttribute(tubePositions, 3));
  filamentGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tubeNormals, 3));
  filamentGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tubeUvs, 2));
  filamentGeo.setAttribute('aWeight', new THREE.Float32BufferAttribute(tubeWeights, 1));
  filamentGeo.setIndex(tubeIndices);

  const filamentMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCruise: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute float aWeight;
      varying vec2 vUv;
      varying float vWeight;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying float vLocalZ;
      void main() {
        vUv = uv;
        vWeight = aWeight;
        vLocalZ = position.z;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCruise;
      varying vec2 vUv;
      varying float vWeight;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying float vLocalZ;
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        // Silky cylindrical core: brightest at center of the filament, soft falloff at edge
        float core = pow(abs(dot(N, V)), 0.55);

        // Nose-to-tail starlight gradient
        float zGrad = clamp(vUv.y, 0.0, 1.0);
        // Gentle harmonic silk wave gliding from nose toward tail
        float wavePos = 0.42 - fract(uTime * (0.28 + uCruise * 0.22)) * 0.92;
        float wave = exp(-pow((vLocalZ - wavePos) * 5.8, 2.0)) * (0.35 + uCruise * 0.35);

        vec3 tailCol = vec3(0.42, 0.59, 0.88);
        vec3 midCol = vec3(0.76, 0.87, 0.99);
        vec3 noseCol = vec3(0.98, 0.99, 1.0);

        vec3 col = mix(tailCol, midCol, smoothstep(0.0, 0.6, zGrad));
        col = mix(col, noseCol, smoothstep(0.55, 1.0, zGrad));
        col += vec3(0.85, 0.93, 1.0) * wave;

        float alpha = clamp((0.36 + 0.56 * zGrad + wave * 0.3) * vWeight * (0.45 + 0.55 * core), 0.0, 0.98);
        gl_FragColor = vec4(col * 1.18, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const filamentMesh = new THREE.Mesh(filamentGeo, filamentMat);
  group.add(filamentMesh);

  // Subtle 4-point star-knot glints ONLY at the 4 apex vertices (nose, wingTipL, wingTipR, finPeak)
  const apexPts = [V.nose, V.wingTipL, V.wingTipR, V.finPeak];
  const starPos = new Float32Array(apexPts.length * 3);
  const starSize = new Float32Array([1.35, 1.05, 1.05, 0.9]);
  apexPts.forEach((p, i) => {
    starPos[i * 3] = p.x;
    starPos[i * 3 + 1] = p.y;
    starPos[i * 3 + 2] = p.z;
  });
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute float aSize;
      varying float vTwinkle;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mv.z, 0.4);
        vTwinkle = 0.82 + 0.18 * sin(uTime * 2.1 + position.x * 12.0 + position.z * 8.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uPixelRatio * (38.0 / dist), 8.0, 32.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        // Delicate 4-point anisotropic star glint
        float core = exp(-d * 14.0);
        float crossH = exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 6.5) * 0.65;
        float crossV = exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 6.5) * 0.65;
        float shape = clamp(core + crossH + crossV, 0.0, 1.0);
        gl_FragColor = vec4(vec3(0.95, 0.98, 1.0), shape * 0.85 * vTwinkle);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  group.add(new THREE.Points(starGeo, starMat));

  // Delicate concentric filament wake rings at the tail
  const wakeRings: Array<{ mesh: THREE.LineLoop; phase: number; mat: THREE.LineBasicMaterial }> = [];
  for (let rIdx = 0; rIdx < 3; rIdx++) {
    const segs = 48;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.075, Math.sin(a) * 0.055, 0));
    }
    const rMat = new THREE.LineBasicMaterial({
      color: 0xa8c8fa,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const loop = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), rMat);
    loop.position.set(0, 0, -0.4);
    group.add(loop);
    wakeRings.push({ mesh: loop, phase: rIdx / 3, mat: rMat });
  }

  let cruiseSmooth = 0.5;

  return {
    id: 'filament',
    group,
    update(dt, elapsed, cruising) {
      cruiseSmooth = THREE.MathUtils.lerp(cruiseSmooth, cruising ? 1 : 0.15, 1 - Math.exp(-4 * dt));
      filamentMat.uniforms.uTime.value = elapsed;
      filamentMat.uniforms.uCruise.value = cruiseSmooth;
      starMat.uniforms.uTime.value = elapsed;

      for (const ring of wakeRings) {
        const cycle = (elapsed * (0.45 + cruiseSmooth * 0.65) + ring.phase) % 1;
        ring.mesh.position.z = -0.395 - cycle * (0.14 + cruiseSmooth * 0.28);
        const s = 0.82 + cycle * (0.55 + cruiseSmooth * 0.45);
        ring.mesh.scale.setScalar(s);
        ring.mat.opacity = Math.sin(cycle * Math.PI) * (0.28 + cruiseSmooth * 0.42);
      }
    },
    dispose() {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
    },
  };
}

// =============================================================================
// VERSION B: PURE STARDUST ORIGAMI (纯粒子方向 — ZERO lines, ZERO solid faces)
// Sculpted purely via anisotropic crease-concentrated particle density + 3D shading
// =============================================================================
function buildStardustShip(): BuiltShipStudy {
  const group = new THREE.Group();
  const rand = createSeededRandom(20261127);

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const sizes: number[] = [];
  const alphas: number[] = [];
  const phases: number[] = [];
  const edgeWeights: number[] = [];

  const starBright = new THREE.Color('#F5F8FF');
  const mistBlue = new THREE.Color('#9BB9EB');
  const deepIndigo = new THREE.Color('#6483BC');

  const tmpN = new THREE.Vector3();
  const tmpAB = new THREE.Vector3();
  const tmpAC = new THREE.Vector3();
  const tmpP = new THREE.Vector3();

  const pushMote = (
    p: THREE.Vector3,
    n: THREE.Vector3,
    edgeW: number,
    size: number,
    alpha: number
  ) => {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    const zGrad = THREE.MathUtils.clamp((p.z + 0.42) / 0.84, 0, 1);
    const c = deepIndigo
      .clone()
      .lerp(mistBlue, 0.35 + zGrad * 0.45)
      .lerp(starBright, Math.min(1, edgeW * 0.65 + zGrad * 0.35));
    colors.push(c.r, c.g, c.b);
    sizes.push(size);
    alphas.push(alpha);
    phases.push(rand() * Math.PI * 2);
    edgeWeights.push(edgeW);
  };

  for (const tri of ORIGAMI_TRIANGLES) {
    tmpAB.subVectors(tri.b, tri.a);
    tmpAC.subVectors(tri.c, tri.a);
    tmpN.crossVectors(tmpAB, tmpAC).normalize();

    const area = tmpAB.clone().cross(tmpAC).length() * 0.5;

    // 1. High-density crease-hugging stardust (creates crisp sculptural origami silhouette purely from density!)
    const edges: Array<[THREE.Vector3, THREE.Vector3, number]> = [
      [tri.b, tri.c, tri.creaseMask[0]],
      [tri.c, tri.a, tri.creaseMask[1]],
      [tri.a, tri.b, tri.creaseMask[2]],
    ];
    for (const [e0, e1, mask] of edges) {
      if (mask < 0.25) continue;
      const len = e0.distanceTo(e1);
      const count = Math.round(len * 440 * mask);
      for (let i = 0; i < count; i++) {
        const t = rand();
        tmpP.lerpVectors(e0, e1, t);
        // Tight organic cross-section scatter around the crease (exponentially denser at core)
        const spread = Math.pow(rand(), 2.8) * 0.011;
        const ang = rand() * Math.PI * 2;
        tmpP.x += Math.cos(ang) * spread;
        tmpP.y += Math.sin(ang) * spread * 0.7;
        tmpP.z += (rand() - 0.5) * spread;
        pushMote(tmpP, tmpN, 0.92 * mask, 0.36 + rand() * 0.24, (0.42 + rand() * 0.42) * mask);
      }
    }

    // 2. Feathered interior facet stardust (denser near true creases, airy & translucent at facet center)
    const interiorCount = Math.max(180, Math.round(area * 3400));
    for (let i = 0; i < interiorCount; i++) {
      let u = rand();
      let v = rand();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const w = 1 - u - v;

      // Bias distribution slightly toward visible creases for natural ink-wash origami shading
      const dEdge = Math.min(
        tri.creaseMask[0] > 0.2 ? u : 1,
        tri.creaseMask[1] > 0.2 ? v : 1,
        tri.creaseMask[2] > 0.2 ? w : 1
      );
      const edgeProximity = Math.exp(-dEdge * 6.5);
      // Thin out the very center of wide wing faces so stars peek through delicately
      if (rand() > 0.34 + edgeProximity * 0.66) continue;

      tmpP
        .copy(tri.a)
        .multiplyScalar(u)
        .addScaledVector(tri.b, v)
        .addScaledVector(tri.c, w);

      // Subtle volumetric thickness along facet normal
      const thickness = (rand() - 0.5) * (tri.role === 'wing' ? 0.009 : 0.014);
      tmpP.addScaledVector(tmpN, thickness);

      pushMote(
        tmpP,
        tmpN,
        edgeProximity * 0.65,
        0.26 + edgeProximity * 0.22 + rand() * 0.14,
        0.14 + edgeProximity * 0.32 + rand() * 0.12
      );
    }
  }

  // 3. Soft condensing tail ember cloud (pure stardust)
  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.75) * 0.078;
    const zBack = -0.39 - Math.pow(rand(), 1.8) * 0.16;
    tmpP.set(Math.cos(a) * r, Math.sin(a) * r * 0.75, zBack);
    tmpN.set(0, 0, -1);
    pushMote(tmpP, tmpN, 0.85, 0.32 + rand() * 0.28, 0.22 + (1 - Math.abs(zBack + 0.39) / 0.16) * 0.45);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aNormal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setAttribute('aEdgeW', new THREE.Float32BufferAttribute(edgeWeights, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
      uCruise: { value: 0.5 },
      uLightDir: { value: GLOBAL_LIGHT_DIR.clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uCruise;
      uniform vec3 uLightDir;

      attribute vec3 aNormal;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aPhase;
      attribute float aEdgeW;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        float tailMask = smoothstep(0.15, -0.45, p.z);
        // Whisper-quiet micro-drift; trailing stardust gently streams aft when cruising
        float breathe = sin(uTime * 1.35 + aPhase) * 0.004 * (1.0 - aEdgeW * 0.65);
        p += aNormal * breathe;
        p.z -= tailMask * uCruise * (0.015 + 0.03 * fract(uTime * 0.55 + aPhase * 0.159)) * (1.0 - aEdgeW * 0.55);

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vec4 mvPos = viewMatrix * worldPos;
        float dist = max(-mvPos.z, 0.35);

        // Volumetric depth + directional origami plane shading
        vec4 centerMv = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float depthNorm = clamp((mvPos.z - centerMv.z) / 0.55, -1.0, 1.0);
        float frontFactor = smoothstep(-1.0, 0.75, depthNorm);

        vec3 worldN = normalize(mat3(modelMatrix) * aNormal);
        float ndl = abs(dot(worldN, normalize(uLightDir)));
        float lit = 0.55 + 0.45 * smoothstep(0.05, 0.85, ndl);

        vColor = aColor * (0.68 + 0.58 * lit) * (0.62 + 0.38 * frontFactor);
        float shimmer = 0.88 + 0.12 * sin(uTime * 1.9 + aPhase * 2.1);
        vAlpha = aAlpha * shimmer * (0.42 + 0.58 * frontFactor);

        gl_Position = projectionMatrix * mvPos;
        float pt = aSize * uPixelRatio * (18.0 / dist);
        gl_PointSize = clamp(pt, 1.15 * uPixelRatio, 4.4 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.38, 0.04, d);
        float halo = exp(-d * 6.8) * 0.42;
        float shape = clamp(core * 0.86 + halo, 0.0, 1.0);
        vec3 col = mix(vColor, vec3(0.98, 0.99, 1.0), core * 0.25);
        gl_FragColor = vec4(col, shape * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  group.add(new THREE.Points(geo, mat));

  let cruiseSmooth = 0.5;

  return {
    id: 'stardust',
    group,
    update(dt, elapsed, cruising) {
      cruiseSmooth = THREE.MathUtils.lerp(cruiseSmooth, cruising ? 1 : 0.12, 1 - Math.exp(-4 * dt));
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uCruise.value = cruiseSmooth;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// =============================================================================
// VERSION C: LUMINOUS GOSSAMER VEIL (光纱方向 — 蝉翼折纸)
// Custom barycentric-masked translucent moonlight silk facets + delicate wingtip mist
// =============================================================================
function buildGossamerShip(): BuiltShipStudy {
  const group = new THREE.Group();

  const positions: number[] = [];
  const normals: number[] = [];
  const barys: number[] = [];
  const masks: number[] = [];

  const tmpAB = new THREE.Vector3();
  const tmpAC = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  for (const tri of ORIGAMI_TRIANGLES) {
    tmpAB.subVectors(tri.b, tri.a);
    tmpAC.subVectors(tri.c, tri.a);
    tmpN.crossVectors(tmpAB, tmpAC).normalize();

    const verts = [tri.a, tri.b, tri.c];
    const bCoords = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    for (let k = 0; k < 3; k++) {
      positions.push(verts[k].x, verts[k].y, verts[k].z);
      normals.push(tmpN.x, tmpN.y, tmpN.z);
      barys.push(bCoords[k][0], bCoords[k][1], bCoords[k][2]);
      masks.push(tri.creaseMask[0], tri.creaseMask[1], tri.creaseMask[2]);
    }
  }

  const meshGeo = new THREE.BufferGeometry();
  meshGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  meshGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  meshGeo.setAttribute('aBary', new THREE.Float32BufferAttribute(barys, 3));
  meshGeo.setAttribute('aMask', new THREE.Float32BufferAttribute(masks, 3));

  const gossamerMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCruise: { value: 0.5 },
      uLightDir: { value: GLOBAL_LIGHT_DIR.clone() },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aBary;
      attribute vec3 aMask;
      varying vec3 vBary;
      varying vec3 vMask;
      varying vec3 vLocalPos;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vBary = aBary;
        vMask = aMask;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCruise;
      uniform vec3 uLightDir;

      varying vec3 vBary;
      varying vec3 vMask;
      varying vec3 vLocalPos;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = abs(dot(N, V));
        float fresnel = pow(1.0 - ndv, 2.4);

        // Barycentric edge luminescence: ONLY illuminates true origami creases (vMask > 0), zero internal diagonals!
        float e0 = exp(-vBary.x * 26.0) * vMask.x;
        float e1 = exp(-vBary.y * 26.0) * vMask.y;
        float e2 = exp(-vBary.z * 26.0) * vMask.z;
        float sharpCrease = clamp(max(e0, max(e1, e2)), 0.0, 1.0);

        float softEdge0 = exp(-vBary.x * 7.5) * vMask.x;
        float softEdge1 = exp(-vBary.y * 7.5) * vMask.y;
        float softEdge2 = exp(-vBary.z * 7.5) * vMask.z;
        float gossamerBorder = clamp(max(softEdge0, max(softEdge1, softEdge2)), 0.0, 1.0);

        // Subtle woven silk micro-anisotropy along the origami paper grain
        float grain = 0.94 + 0.06 * sin(vLocalPos.z * 68.0 + vLocalPos.x * 42.0 + uTime * 0.6);

        // Directional moonlight + pearlescent warm-ivory to cool-sky shift
        float ndl = abs(dot(N, normalize(uLightDir)));
        float zGrad = clamp((vLocalPos.z + 0.42) / 0.84, 0.0, 1.0);

        vec3 pearlIvory = vec3(0.96, 0.94, 0.90);
        vec3 skySilk = vec3(0.62, 0.78, 0.97);
        vec3 twilightBlue = vec3(0.36, 0.50, 0.74);

        vec3 veilCol = mix(twilightBlue, skySilk, 0.35 + ndl * 0.45 + zGrad * 0.25);
        veilCol = mix(veilCol, pearlIvory, clamp(fresnel * 0.68 + gossamerBorder * 0.42, 0.0, 1.0));
        veilCol += pearlIvory * sharpCrease * (0.62 + uCruise * 0.16);
        veilCol *= grain;

        // Airy gossamer opacity: ultra-delicate translucent center (stars shine through!), luminous silk crease
        float alpha = 0.065 + fresnel * 0.22 + gossamerBorder * 0.22 + sharpCrease * 0.52;
        alpha = clamp(alpha * (0.78 + 0.22 * zGrad), 0.0, 0.92);

        gl_FragColor = vec4(veilCol, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  group.add(new THREE.Mesh(meshGeo, gossamerMat));

  // Whisper-light stardust veil at wingtips & tail ember (marries the gossamer crane to the particle universe)
  const rand = createSeededRandom(88421);
  const dustCount = 260;
  const dPos = new Float32Array(dustCount * 3);
  const dCol = new Float32Array(dustCount * 3);
  const dSize = new Float32Array(dustCount);
  const dAlpha = new Float32Array(dustCount);
  const dPhase = new Float32Array(dustCount);

  const pearl = new THREE.Color('#F6F1E7');
  const sky = new THREE.Color('#9BB9EB');

  for (let i = 0; i < dustCount; i++) {
    let px = 0;
    let py = 0;
    let pz = 0;
    if (i < 120) {
      // Soft tail ember mist
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.7) * 0.068;
      px = Math.cos(a) * r;
      py = Math.sin(a) * r * 0.75;
      pz = -0.395 - Math.pow(rand(), 1.6) * 0.18;
    } else {
      // Delicate trailing wingtip gossamer motes
      const side = i % 2 === 0 ? -1 : 1;
      const t = rand();
      const base = new THREE.Vector3().lerpVectors(
        side < 0 ? V.wingTipL : V.wingTipR,
        side < 0 ? V.wingBackL : V.wingBackR,
        t
      );
      px = base.x + (rand() - 0.5) * 0.04;
      py = base.y + (rand() - 0.5) * 0.03;
      pz = base.z - Math.pow(rand(), 1.8) * 0.14;
    }
    dPos[i * 3] = px;
    dPos[i * 3 + 1] = py;
    dPos[i * 3 + 2] = pz;
    const c = sky.clone().lerp(pearl, rand() * 0.7);
    dCol[i * 3] = c.r;
    dCol[i * 3 + 1] = c.g;
    dCol[i * 3 + 2] = c.b;
    dSize[i] = 0.24 + rand() * 0.24;
    dAlpha[i] = 0.2 + rand() * 0.35;
    dPhase[i] = rand() * Math.PI * 2;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
  dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dAlpha, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));

  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
      uCruise: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uCruise;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float drift = fract(uTime * (0.25 + uCruise * 0.45) + aPhase * 0.159);
        p.z -= drift * (0.04 + uCruise * 0.14);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(-mv.z, 0.35);
        vColor = aColor;
        vAlpha = aAlpha * sin(drift * 3.14159);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / dist), 1.0 * uPixelRatio, 3.8 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float s = exp(-d * 7.5);
        gl_FragColor = vec4(vColor, s * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  group.add(new THREE.Points(dustGeo, dustMat));

  let cruiseSmooth = 0.5;

  return {
    id: 'gossamer',
    group,
    update(dt, elapsed, cruising) {
      cruiseSmooth = THREE.MathUtils.lerp(cruiseSmooth, cruising ? 1 : 0.15, 1 - Math.exp(-4 * dt));
      gossamerMat.uniforms.uTime.value = elapsed;
      gossamerMat.uniforms.uCruise.value = cruiseSmooth;
      dustMat.uniforms.uTime.value = elapsed;
      dustMat.uniforms.uCruise.value = cruiseSmooth;
    },
    dispose() {
      meshGeo.dispose();
      gossamerMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
    },
  };
}

export function buildShipStudy(id: ShipStudyId): BuiltShipStudy {
  if (id === 'filament') return buildFilamentShip();
  if (id === 'stardust') return buildStardustShip();
  return buildGossamerShip();
}
