import * as THREE from 'three';
import { fuiAudio } from '../audio/fuiAudio';
import { NavPhase } from '../../data/types';
import { createParticleMaterial, GLOBAL_LIGHT_DIR } from '../particles/shaders';
import { createSeededRandom } from '../physics/math';

export type ArrivalStyle =
  | 'planet_orbit'
  | 'normal_landing'
  | 'periodic_orbit'
  | 'composite_traverse'
  | 'blackhole_overlook';

export interface ObstacleSphere {
  id: string;
  center: THREE.Vector3;
  safeRadius: number;
}

export interface NavTarget {
  id: string;
  kind: 'planet' | 'satellite' | 'potential' | 'comet';
  getPosition: (out: THREE.Vector3) => THREE.Vector3;
  standoffDistance: number;
  arrivalMode: 'orbiting' | 'landing' | 'traversing';
  arrivalStyle?: ArrivalStyle;
  /** Host planet center if this target orbits a planet (enables true Hohmann/Keplerian orbital transfer) */
  hostPlanetCenter?: THREE.Vector3;
  hostPlanetSafeRadius?: number;
  /** For composite satellites: returns 0..1 progress of completed/skipped rings so ship flies deeper inward */
  getStepProgress?: () => number;
}

interface ThrusterParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Youniverse V1.2 Minimalist 3D Spacecraft + Inertial Auto-Navigation:
 * - Sculpted minimalist 3D hull (dark graphite solid facets + crisp geometric ridge wireframe + clear forward nose + rear thruster ring)
 * - Remains deliberately tiny (~0.75 units) relative to monumental planets
 * - Emits fine crystalline thruster trail during active transit; quiets/shuts off thruster during calm companion orbit
 */
export class NavigationController {
  public readonly shipGroup = new THREE.Group();
  public readonly trailPoints: THREE.Points;

  public readonly position = new THREE.Vector3(6, 9, 24);
  public readonly velocity = new THREE.Vector3();
  public phase: NavPhase = 'idle';

  public target: NavTarget | null = null;
  private obstacles: ObstacleSphere[] = [];
  private useKeplerTransfer = false;
  private startPos = new THREE.Vector3();
  private startRelDir = new THREE.Vector3();
  private startRelRadius = 20;
  private controlOffset = new THREE.Vector3();
  private transitElapsed = 0;
  private transitDuration = 5.4;
  private arrivalElapsed = 0;
  private totalDist = 0;
  private orbitAngle = 0.85;
  private shipStardustMat: THREE.ShaderMaterial;
  private cruiseGlow = 0.15;

  private readonly tmpTargetPos = new THREE.Vector3();
  private readonly tmpGoalPos = new THREE.Vector3();
  private readonly tmpControlPos = new THREE.Vector3();
  private readonly tmpPrevPos = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpLookMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  private trailMaterial: THREE.ShaderMaterial;
  private trailParticles: ThrusterParticle[] = [];
  private readonly maxTrail = 130;
  private emitAcc = 0;

  constructor() {
    // =========================================================================
    // PURE STARDUST ORIGAMI SPACECRAFT (Version B — 星尘凝聚)
    // - 100% pure volumetric stardust particles (ZERO lines, ZERO solid faces)
    // - Exact origami geometry sculpted purely via anisotropic crease density + 3D shading
    // =========================================================================
    const nose = new THREE.Vector3(0, 0, 0.39);
    const tailTop = new THREE.Vector3(0, 0.11, -0.39);
    const tailBottom = new THREE.Vector3(0, -0.1, -0.39);
    const tailLeft = new THREE.Vector3(-0.18, 0, -0.39);
    const tailRight = new THREE.Vector3(0.18, 0, -0.39);

    const wingFront = new THREE.Vector3(0, 0, 0.16);
    const wingTipL = new THREE.Vector3(-0.46, 0, -0.28);
    const wingBackL = new THREE.Vector3(-0.32, 0, -0.34);
    const wingRootBack = new THREE.Vector3(0, 0, -0.18);
    const wingBackR = new THREE.Vector3(0.32, 0, -0.34);
    const wingTipR = new THREE.Vector3(0.46, 0, -0.28);

    const finFront = new THREE.Vector3(0, 0.05, 0.06);
    const finPeak = new THREE.Vector3(0, 0.19, -0.26);
    const finBack = new THREE.Vector3(0, 0.04, -0.34);

    const origamiTris: Array<{
      a: THREE.Vector3;
      b: THREE.Vector3;
      c: THREE.Vector3;
      creaseMask: [number, number, number];
      role: 'fuselage' | 'wing' | 'fin';
    }> = [
      { a: nose, b: tailLeft, c: tailTop, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
      { a: nose, b: tailTop, c: tailRight, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
      { a: nose, b: tailRight, c: tailBottom, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
      { a: nose, b: tailBottom, c: tailLeft, creaseMask: [0.55, 1.0, 1.0], role: 'fuselage' },
      { a: wingFront, b: wingTipL, c: wingBackL, creaseMask: [1.0, 0.0, 1.0], role: 'wing' },
      { a: wingFront, b: wingBackL, c: wingRootBack, creaseMask: [0.95, 0.35, 0.0], role: 'wing' },
      { a: wingFront, b: wingBackR, c: wingTipR, creaseMask: [1.0, 1.0, 0.0], role: 'wing' },
      { a: wingFront, b: wingRootBack, c: wingBackR, creaseMask: [0.95, 0.0, 0.35], role: 'wing' },
      { a: finFront, b: finPeak, c: finBack, creaseMask: [1.0, 0.3, 1.0], role: 'fin' },
    ];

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

    const pushMote = (p: THREE.Vector3, n: THREE.Vector3, edgeW: number, size: number, alpha: number) => {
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

    for (const tri of origamiTris) {
      tmpAB.subVectors(tri.b, tri.a);
      tmpAC.subVectors(tri.c, tri.a);
      tmpN.crossVectors(tmpAB, tmpAC).normalize();
      const area = tmpAB.clone().cross(tmpAC).length() * 0.5;

      // 1. High-density crease-hugging stardust
      const edges: Array<[THREE.Vector3, THREE.Vector3, number]> = [
        [tri.b, tri.c, tri.creaseMask[0]],
        [tri.c, tri.a, tri.creaseMask[1]],
        [tri.a, tri.b, tri.creaseMask[2]],
      ];
      for (const [e0, e1, mask] of edges) {
        if (mask < 0.25) continue;
        const len = e0.distanceTo(e1);
        const count = Math.round(len * 420 * mask);
        for (let i = 0; i < count; i++) {
          const t = rand();
          tmpP.lerpVectors(e0, e1, t);
          const spread = Math.pow(rand(), 2.8) * 0.011;
          const ang = rand() * Math.PI * 2;
          tmpP.x += Math.cos(ang) * spread;
          tmpP.y += Math.sin(ang) * spread * 0.7;
          tmpP.z += (rand() - 0.5) * spread;
          pushMote(tmpP, tmpN, 0.92 * mask, 0.38 + rand() * 0.24, (0.45 + rand() * 0.42) * mask);
        }
      }

      // 2. Feathered interior facet stardust
      const interiorCount = Math.max(160, Math.round(area * 3200));
      for (let i = 0; i < interiorCount; i++) {
        let u = rand();
        let v = rand();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        const w = 1 - u - v;
        const dEdge = Math.min(
          tri.creaseMask[0] > 0.2 ? u : 1,
          tri.creaseMask[1] > 0.2 ? v : 1,
          tri.creaseMask[2] > 0.2 ? w : 1
        );
        const edgeProximity = Math.exp(-dEdge * 6.5);
        if (rand() > 0.34 + edgeProximity * 0.66) continue;

        tmpP.copy(tri.a).multiplyScalar(u).addScaledVector(tri.b, v).addScaledVector(tri.c, w);
        const thickness = (rand() - 0.5) * (tri.role === 'wing' ? 0.009 : 0.014);
        tmpP.addScaledVector(tmpN, thickness);
        pushMote(
          tmpP,
          tmpN,
          edgeProximity * 0.65,
          0.28 + edgeProximity * 0.22 + rand() * 0.14,
          0.16 + edgeProximity * 0.32 + rand() * 0.12
        );
      }
    }

    // 3. Soft condensing tail ember cloud
    for (let i = 0; i < 220; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.75) * 0.076;
      const zBack = -0.39 - Math.pow(rand(), 1.8) * 0.16;
      tmpP.set(Math.cos(a) * r, Math.sin(a) * r * 0.75, zBack);
      tmpN.set(0, 0, -1);
      pushMote(tmpP, tmpN, 0.85, 0.34 + rand() * 0.26, 0.24 + (1 - Math.abs(zBack + 0.39) / 0.16) * 0.46);
    }

    const shipGeo = new THREE.BufferGeometry();
    shipGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    shipGeo.setAttribute('aNormal', new THREE.Float32BufferAttribute(normals, 3));
    shipGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    shipGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    shipGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
    shipGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    shipGeo.setAttribute('aEdgeW', new THREE.Float32BufferAttribute(edgeWeights, 1));

    this.shipStardustMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2.5) },
        uCruise: { value: 0.15 },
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
          float breathe = sin(uTime * 1.35 + aPhase) * 0.004 * (1.0 - aEdgeW * 0.65);
          p += aNormal * breathe;
          p.z -= tailMask * uCruise * (0.014 + 0.03 * fract(uTime * 0.55 + aPhase * 0.159)) * (1.0 - aEdgeW * 0.55);

          vec4 worldPos = modelMatrix * vec4(p, 1.0);
          vec4 mvPos = viewMatrix * worldPos;
          float dist = max(-mvPos.z, 0.35);

          vec4 centerMv = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float depthNorm = clamp((mvPos.z - centerMv.z) / 0.55, -1.0, 1.0);
          float frontFactor = smoothstep(-1.0, 0.75, depthNorm);

          vec3 worldN = normalize(mat3(modelMatrix) * aNormal);
          float ndl = abs(dot(worldN, normalize(uLightDir)));
          float lit = 0.56 + 0.44 * smoothstep(0.05, 0.85, ndl);

          // Distance-adaptive additive attenuation: prevents thousands of overlapping motes from blowing out UnrealBloomPass at idle/remote distances
          float distAtten = mix(1.0, 0.22, smoothstep(3.5, 22.0, dist));

          vColor = aColor * (0.64 + 0.44 * lit) * (0.64 + 0.36 * frontFactor) * mix(1.0, 0.62, smoothstep(4.0, 20.0, dist));
          float shimmer = 0.9 + 0.1 * sin(uTime * 1.9 + aPhase * 2.1);
          vAlpha = aAlpha * shimmer * (0.44 + 0.56 * frontFactor) * distAtten;

          gl_Position = projectionMatrix * mvPos;
          float pt = aSize * uPixelRatio * (24.0 / dist);
          gl_PointSize = clamp(pt, 0.85 * uPixelRatio, 3.6 * uPixelRatio);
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
          float core = smoothstep(0.36, 0.04, d);
          float halo = exp(-d * 7.8) * 0.18;
          float shape = clamp(core * 0.88 + halo, 0.0, 1.0);
          vec3 col = mix(vColor, vec3(0.95, 0.97, 1.0), core * 0.16);
          gl_FragColor = vec4(col, shape * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const shipPoints = new THREE.Points(shipGeo, this.shipStardustMat);
    this.shipGroup.add(shipPoints);
    this.shipGroup.position.copy(this.position);

    // Fine crystalline thruster particle trail
    const tPos = new Float32Array(this.maxTrail * 3);
    const tCol = new Float32Array(this.maxTrail * 3);
    const tSize = new Float32Array(this.maxTrail);
    const tAlpha = new Float32Array(this.maxTrail);
    const tPhase = new Float32Array(this.maxTrail);
    const thrusterCol = new THREE.Color('#A8C7FA');

    for (let i = 0; i < this.maxTrail; i++) {
      this.trailParticles.push({
        pos: this.position.clone(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.55,
      });
      tCol[i * 3] = thrusterCol.r;
      tCol[i * 3 + 1] = thrusterCol.g;
      tCol[i * 3 + 2] = thrusterCol.b;
      tSize[i] = 0.4;
      tAlpha[i] = 0;
      tPhase[i] = Math.random() * Math.PI * 2;
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    trailGeo.setAttribute('aColor', new THREE.BufferAttribute(tCol, 3));
    trailGeo.setAttribute('aSize', new THREE.BufferAttribute(tSize, 1));
    trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(tAlpha, 1));
    trailGeo.setAttribute('aPhase', new THREE.BufferAttribute(tPhase, 1));

    this.trailMaterial = createParticleMaterial({ opacity: 0.72, sizeScale: 0.58, breathAmp: 0.02 });
    this.trailPoints = new THREE.Points(trailGeo, this.trailMaterial);
    this.trailPoints.frustumCulled = false;
  }

  /**
   * Cubic Bezier S-curve easing (P0=0, P1=0, P2=1, P3=1 with gentle departure & arrival):
   * Evaluates cubic-bezier(0.65, 0.0, 0.35, 1.0) via smooth parametric approximation
   * so startup accelerates gently from 0 and braking decelerates smoothly to 0.
   */
  private evalBezierEaseInOut(u: number): number {
    const t = THREE.MathUtils.clamp(u, 0, 1);
    // Quintic-blended cubic S-curve closely matching cubic-bezier(0.65, 0, 0.35, 1)
    const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const quintic = t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
    return cubic * 0.55 + quintic * 0.45;
  }

  public setObstacles(obstacles: ObstacleSphere[]): void {
    this.obstacles = obstacles;
  }

  /**
   * Ensures a 3D point never penetrates any planet's safe orbital clearance envelope.
   * Smoothly deflects the point radially outward onto the planetary limb.
   */
  private enforcePlanetaryClearance(pos: THREE.Vector3): void {
    for (const obs of this.obstacles) {
      this.tmpVecA.subVectors(pos, obs.center);
      const dist = this.tmpVecA.length();
      if (dist < obs.safeRadius) {
        if (dist < 0.001) {
          this.tmpVecA.set(0, 1, 0);
        } else {
          this.tmpVecA.divideScalar(dist);
        }
        pos.copy(obs.center).addScaledVector(this.tmpVecA, obs.safeRadius);
      }
    }
  }

  public navigateTo(target: NavTarget, instant = false): void {
    this.target = target;
    target.getPosition(this.tmpTargetPos);
    this.startPos.copy(this.position);
    this.totalDist = Math.max(0.1, this.position.distanceTo(this.tmpTargetPos));

    const dx = this.position.x - this.tmpTargetPos.x;
    const dz = this.position.z - this.tmpTargetPos.z;
    this.orbitAngle = Math.atan2(dz, dx);

    // Detect if ship is already within the target's host planet gravitational well -> True Hohmann/Keplerian orbital transfer!
    this.useKeplerTransfer = false;
    if (target.hostPlanetCenter && target.hostPlanetSafeRadius) {
      const startDistToHost = this.startPos.distanceTo(target.hostPlanetCenter);
      if (startDistToHost < target.hostPlanetSafeRadius * 4.2) {
        this.useKeplerTransfer = true;
        this.startRelRadius = Math.max(target.hostPlanetSafeRadius, startDistToHost);
        this.startRelDir.subVectors(this.startPos, target.hostPlanetCenter).normalize();
      }
    }

    // Satellite-to-satellite Keplerian transfers: brisk 1.4-2.65s (<3s); inter-planet voyages stay contemplative (2.4-7.4s)
    this.transitDuration = this.useKeplerTransfer
      ? THREE.MathUtils.clamp(1.35 + (this.totalDist / 26) * 0.65, 1.4, 2.65)
      : THREE.MathUtils.clamp(2.2 + Math.pow(this.totalDist, 0.58) * 0.24, 2.4, 7.4);
    this.transitElapsed = 0;
    this.arrivalElapsed = 0;

    // For deep-space transits, compute an arc control offset that actively bends AROUND any intervening planet!
    const travel = new THREE.Vector3().subVectors(this.tmpTargetPos, this.startPos);
    const side = new THREE.Vector3().crossVectors(travel, this.upVec);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    const arcMag = Math.min(34, this.totalDist * 0.14);
    this.controlOffset.copy(side).multiplyScalar(arcMag).addScaledVector(this.upVec, arcMag * 0.3);

    // Check if the midpoint passes too close to any planet; if so, deflect controlOffset outward around its limb!
    const midTest = new THREE.Vector3().addVectors(this.startPos, this.tmpTargetPos).multiplyScalar(0.5).add(this.controlOffset);
    for (const obs of this.obstacles) {
      const toMid = new THREE.Vector3().subVectors(midTest, obs.center);
      const d = toMid.length();
      const clearance = obs.safeRadius * 1.45;
      if (d < clearance) {
        if (d < 0.01) toMid.copy(side);
        else toMid.divideScalar(d);
        this.controlOffset.addScaledVector(toMid, clearance - d + 6.0);
      }
    }

    if (instant) {
      this.skipToTarget();
      return;
    }

    // Restrained deep-space departure breath ONLY for real inter-planetary voyages
    if (this.totalDist > 32) {
      fuiAudio.playWarpDepart();
    }

    this.phase = 'aligning';
  }

  /**
   * Smoothly settles the ship into calm planetary idle orbit from its current angular position
   * WITHOUT triggering a wild chase-cam transit burn (used when pressing Esc from a satellite or completing a task).
   */
  public settleToOrbit(target: NavTarget): void {
    this.target = target;
    target.getPosition(this.tmpTargetPos);
    const dx = this.position.x - this.tmpTargetPos.x;
    const dz = this.position.z - this.tmpTargetPos.z;
    this.orbitAngle = Math.atan2(dz, dx);
    this.arrivalElapsed = 0;
    this.phase = target.arrivalMode;
  }

  public skipToTarget(): void {
    if (!this.target) return;
    this.target.getPosition(this.tmpTargetPos);
    this.computeStandOffGoal(this.tmpTargetPos, this.tmpGoalPos);
    this.position.copy(this.tmpGoalPos);
    this.velocity.set(0, 0, 0);
    this.phase = this.target.arrivalMode;
    this.shipGroup.position.copy(this.position);
    this.shipGroup.lookAt(this.tmpTargetPos);
  }

  public cancelNavigation(): void {
    this.target = null;
    this.velocity.multiplyScalar(0.25);
    this.phase = 'idle';
  }

  public getCurrentTarget(): NavTarget | null {
    return this.target;
  }

  public getTargetPosition(out: THREE.Vector3): boolean {
    if (!this.target) return false;
    this.target.getPosition(out);
    return true;
  }

  public getArrivalStyle(): ArrivalStyle {
    return this.target?.arrivalStyle ?? 'planet_orbit';
  }

  private computeStandOffGoal(targetPos: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const style = this.target?.arrivalStyle ?? 'planet_orbit';

    if (style === 'normal_landing') {
      // Serene low-orbit crescent standoff: smoothly glides alongside the satellite instead of diving into it
      const settle = 1 - Math.exp(-this.arrivalElapsed * 1.1);
      const hoverDist = THREE.MathUtils.lerp(3.15, 2.35, settle);
      const microBob = Math.sin(this.arrivalElapsed * 1.25) * 0.06;
      return out.set(
        targetPos.x + Math.cos(this.orbitAngle) * hoverDist,
        targetPos.y + 0.42 + microBob,
        targetPos.z + Math.sin(this.orbitAngle) * hoverDist
      );
    }

    if (style === 'composite_traverse') {
      // Graceful companion orbit cleanly outside the Stardust Cocoon, gliding gently inward as outer shells shed
      const prog = this.target?.getStepProgress ? this.target.getStepProgress() : 0;
      const orbitR = THREE.MathUtils.lerp(4.25, 2.65, prog);
      return out.set(
        targetPos.x + Math.cos(this.orbitAngle) * orbitR,
        targetPos.y + Math.sin(this.orbitAngle * 0.8) * 0.52 + 0.24,
        targetPos.z + Math.sin(this.orbitAngle) * orbitR
      );
    }

    if (style === 'periodic_orbit') {
      // Continuous graceful tilted companion ring flight well outside the luminous periodic ring
      const r = 2.95;
      return out.set(
        targetPos.x + Math.cos(this.orbitAngle) * r,
        targetPos.y + Math.sin(this.orbitAngle * 1.0) * 0.68,
        targetPos.z + Math.sin(this.orbitAngle) * r
      );
    }

    if (style === 'blackhole_overlook') {
      // Poised calmly on the outer rim of the Black Hole, facing back toward the universe of planets
      const universeCenter = new THREE.Vector3(34, -8, 52);
      const awayFromUniverse = new THREE.Vector3().subVectors(targetPos, universeCenter);
      if (awayFromUniverse.lengthSq() < 0.01) awayFromUniverse.set(-1, 0, -1);
      awayFromUniverse.normalize();
      const side = new THREE.Vector3(-awayFromUniverse.z, 0, awayFromUniverse.x).normalize();
      const hoverBob = Math.sin(this.arrivalElapsed * 0.75) * 0.16;
      return out
        .copy(targetPos)
        .addScaledVector(awayFromUniverse, 24)
        .addScaledVector(side, 7.5)
        .add(new THREE.Vector3(0, 7.2 + hoverBob, 0));
    }

    const r = this.target?.standoffDistance ?? 22;
    return out.set(
      targetPos.x + Math.cos(this.orbitAngle) * r,
      targetPos.y + r * 0.16,
      targetPos.z + Math.sin(this.orbitAngle) * r
    );
  }

  public update(dt: number, elapsedTime: number): void {
    this.trailMaterial.uniforms.uTime.value = elapsedTime;
    this.shipStardustMat.uniforms.uTime.value = elapsedTime;

    const isActivelyTransiting =
      this.phase === 'aligning' ||
      this.phase === 'accelerating' ||
      this.phase === 'cruising' ||
      this.phase === 'braking';

    if (this.target) {
      this.target.getPosition(this.tmpTargetPos);

      if (!isActivelyTransiting) {
        this.arrivalElapsed += dt;
        const style = this.target.arrivalStyle ?? 'planet_orbit';

        // Distinct angular motion per celestial arrival style
        if (style === 'periodic_orbit') {
          this.orbitAngle += 0.38 * dt; // Continuous lively companion flight
        } else if (style === 'composite_traverse') {
          this.orbitAngle += 0.22 * dt; // Serene companion orbit around the unfolding Stardust Cocoon
        } else if (style === 'planet_orbit') {
          this.orbitAngle += 0.045 * dt; // Majestic slow planetary orbit
        } else if (style === 'normal_landing') {
          this.orbitAngle += 0.12 * dt; // Poetic slow companion crescent drift alongside the satellite
        }
        // Note: blackhole_overlook holds calmly still (zero aimless circling!)

        this.computeStandOffGoal(this.tmpTargetPos, this.tmpGoalPos);

        const prevPos = this.position.clone();
        const followRate = style === 'composite_traverse' ? 2.6 : style === 'normal_landing' ? 2.6 : 4.2;
        this.position.lerp(this.tmpGoalPos, 1 - Math.exp(-followRate * dt));
        this.enforcePlanetaryClearance(this.position);
        this.velocity.subVectors(this.position, prevPos).divideScalar(Math.max(dt, 0.001));

        if (style === 'normal_landing') {
          // Graceful tangential companion attitude: nose sweeps gently along the crescent arc with subtle inward gaze
          const tangentDir = new THREE.Vector3(-Math.sin(this.orbitAngle), 0, Math.cos(this.orbitAngle));
          const tangentPoint = this.position.clone().addScaledVector(tangentDir, 2.2);
          const gracefulLook = tangentPoint.lerp(this.tmpTargetPos, 0.34);
          this.tmpLookMat.lookAt(gracefulLook, this.position, this.upVec);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          const subtleBank = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.14);
          this.tmpQuat.multiply(subtleBank);
          this.shipGroup.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-3.4 * dt));
        } else if (style === 'composite_traverse') {
          // Gentle companion orbit attitude: slight tangent heading with inward bank toward the cocoon
          const tangentLook = this.position.clone().add(this.velocity.clone().multiplyScalar(0.85)).lerp(this.tmpTargetPos, 0.28);
          this.tmpLookMat.lookAt(tangentLook, this.position, this.upVec);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          const bankQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.18);
          this.tmpQuat.multiply(bankQuat);
          this.shipGroup.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-4.5 * dt));
        } else if (style === 'periodic_orbit') {
          // Continuous banking companion flight tangent to the periodic ring
          const tangentLook = this.position.clone().add(this.velocity.clone().multiplyScalar(0.95));
          this.tmpLookMat.lookAt(tangentLook, this.position, this.upVec);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          // Slight inward wing-bank toward the ring center
          const bankQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.32);
          this.tmpQuat.multiply(bankQuat);
          this.shipGroup.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-5.0 * dt));
        } else if (style === 'blackhole_overlook') {
          // Face calmly across the Black Hole toward the glowing planets of the universe
          const universeCenter = new THREE.Vector3(34, -8, 52);
          this.tmpLookMat.lookAt(universeCenter, this.position, this.upVec);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          this.shipGroup.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-3.0 * dt));
        } else {
          const lookAhead = this.position
            .clone()
            .add(this.velocity.clone().multiplyScalar(0.75))
            .lerp(this.tmpTargetPos, 0.3);
          this.tmpLookMat.lookAt(lookAhead, this.position, this.upVec);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          this.shipGroup.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-4.5 * dt));
        }
      } else {
        this.computeStandOffGoal(this.tmpTargetPos, this.tmpGoalPos);
        this.transitElapsed += dt;
        const u = THREE.MathUtils.clamp(this.transitElapsed / Math.max(this.transitDuration, 0.1), 0, 1);
        const s = this.evalBezierEaseInOut(u);

        this.tmpPrevPos.copy(this.position);

        if (this.useKeplerTransfer && this.target.hostPlanetCenter && this.target.hostPlanetSafeRadius) {
          // TRUE HOHMANN / KEPLERIAN ELLIPTICAL ORBITAL TRANSFER AROUND THE HOST PLANET:
          // Never cuts through the planet! Sweeps smoothly around the planetary limb along a Keplerian ellipse.
          const center = this.target.hostPlanetCenter;
          const safeR = this.target.hostPlanetSafeRadius;

          this.tmpVecB.subVectors(this.tmpGoalPos, center);
          const r2 = Math.max(safeR, this.tmpVecB.length());
          this.tmpVecB.normalize();

          const r1 = this.startRelRadius;
          const semiMajor = 0.5 * (r1 + r2);
          const ecc = Math.abs(r2 - r1) / Math.max(r1 + r2, 0.01);

          // True anomaly nu sweeps 0 -> PI along the transfer ellipse (periapsis <-> apoapsis)
          const nu = s * Math.PI;
          const sign = r2 >= r1 ? 1 : -1;
          const rKepler = (semiMajor * (1 - ecc * ecc)) / (1 + sign * ecc * Math.cos(nu));
          const rClamped = Math.max(safeR, rKepler);

          // Spherical linear interpolation (slerp) of orbital unit direction around the planet center
          const dot = THREE.MathUtils.clamp(this.startRelDir.dot(this.tmpVecB), -1, 1);
          const omega = Math.acos(dot);
          if (omega < 0.001) {
            this.tmpVecA.copy(this.tmpVecB);
          } else if (omega > Math.PI - 0.02) {
            // Antipodal transfer (180° opposite side): pick clean equatorial orbital plane around planet
            const perp = new THREE.Vector3().crossVectors(this.startRelDir, this.upVec);
            if (perp.lengthSq() < 0.01) perp.set(1, 0, 0);
            perp.normalize();
            this.tmpVecA
              .copy(this.startRelDir)
              .multiplyScalar(Math.cos(s * Math.PI))
              .addScaledVector(perp, Math.sin(s * Math.PI));
          } else {
            const sinO = Math.sin(omega);
            const wA = Math.sin((1 - s) * omega) / sinO;
            const wB = Math.sin(s * omega) / sinO;
            this.tmpVecA.copy(this.startRelDir).multiplyScalar(wA).addScaledVector(this.tmpVecB, wB).normalize();
          }

          this.position.copy(center).addScaledVector(this.tmpVecA, rClamped);
        } else {
          // Deep-space Bezier transfer with active planetary limb avoidance (never flies through any planet)
          this.tmpControlPos.addVectors(this.startPos, this.tmpGoalPos).multiplyScalar(0.5).add(this.controlOffset);
          const inv = 1 - s;
          const w0 = inv * inv;
          const w1 = 2 * inv * s;
          const w2 = s * s;

          this.position.set(
            w0 * this.startPos.x + w1 * this.tmpControlPos.x + w2 * this.tmpGoalPos.x,
            w0 * this.startPos.y + w1 * this.tmpControlPos.y + w2 * this.tmpGoalPos.y,
            w0 * this.startPos.z + w1 * this.tmpControlPos.z + w2 * this.tmpGoalPos.z
          );
          this.enforcePlanetaryClearance(this.position);
        }

        this.velocity.subVectors(this.position, this.tmpPrevPos).divideScalar(Math.max(dt, 0.001));

        // Update navigation state machine phases along the transfer burn profile
        if (u < 0.14) this.phase = 'aligning';
        else if (u < 0.36) this.phase = 'accelerating';
        else if (u < 0.68) this.phase = 'cruising';
        else if (u < 1.0) this.phase = 'braking';

        const lookPoint =
          u > 0.84
            ? this.position.clone().add(this.velocity.clone().multiplyScalar(0.3)).lerp(this.tmpTargetPos, (u - 0.84) / 0.16)
            : this.position.clone().add(this.velocity.clone().normalize().multiplyScalar(10));
        if (this.velocity.lengthSq() > 0.001) {
          this.tmpLookMat.lookAt(lookPoint, this.position, this.upVec);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          this.shipGroup.quaternion.slerp(this.tmpQuat, 1 - Math.exp(-3.6 * dt));
        }

        if (u >= 1) {
          this.phase = this.target.arrivalMode;
          this.velocity.multiplyScalar(0.15);
        }
      }
    } else {
      this.velocity.multiplyScalar(Math.exp(-2.2 * dt));
      this.position.addScaledVector(this.velocity, dt);
    }

    this.shipGroup.position.copy(this.position);

    // Pure stardust slipstream flow during active transit / periodic companion flight
    const isPeriodicFlight = !isActivelyTransiting && this.target?.arrivalStyle === 'periodic_orbit';
    const targetCruise = isActivelyTransiting ? 1.0 : isPeriodicFlight ? 0.55 : 0.12;
    this.cruiseGlow = THREE.MathUtils.lerp(this.cruiseGlow, targetCruise, 1 - Math.exp(-5 * dt));
    this.shipStardustMat.uniforms.uCruise.value = this.cruiseGlow;
    this.updateThrusterTrail(dt, isActivelyTransiting || isPeriodicFlight);
  }

  private updateThrusterTrail(dt: number, isThrusting: boolean): void {
    const speed = this.velocity.length();
    if (isThrusting && speed > 1.0) {
      this.emitAcc += dt * Math.min(105, 22 + speed * 1.3);
      const backward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.shipGroup.quaternion);

      while (this.emitAcc >= 1) {
        this.emitAcc -= 1;
        const slot = this.trailParticles.find((p) => p.life <= 0);
        if (slot) {
          slot.pos.copy(this.position).addScaledVector(backward, 0.42);
          slot.vel
            .copy(backward)
            .multiplyScalar(1.8 + Math.min(16, speed * 0.1))
            .add(
              new THREE.Vector3(
                (Math.random() - 0.5) * 0.12,
                (Math.random() - 0.5) * 0.12,
                (Math.random() - 0.5) * 0.12
              )
            );
          slot.maxLife = 0.42 + Math.random() * 0.3;
          slot.life = slot.maxLife;
        }
      }
    }

    const posAttr = this.trailPoints.geometry.attributes.position as THREE.BufferAttribute;
    const alphaAttr = this.trailPoints.geometry.attributes.aAlpha as THREE.BufferAttribute;
    for (let i = 0; i < this.maxTrail; i++) {
      const p = this.trailParticles[i];
      if (p.life > 0) {
        p.life -= dt;
        p.pos.addScaledVector(p.vel, dt);
        const ratio = Math.max(0, p.life / p.maxLife);
        posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
        alphaAttr.setX(i, ratio * 0.58);
      } else {
        alphaAttr.setX(i, 0);
      }
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.shipGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      if ((obj as THREE.Mesh).material) {
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m.dispose();
      }
    });
    this.trailPoints.geometry.dispose();
    this.trailMaterial.dispose();
  }
}
