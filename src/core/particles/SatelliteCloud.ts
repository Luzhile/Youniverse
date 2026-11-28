import * as THREE from 'three';
import { Step, Suggestion, Task } from '../../data/types';
import { createSeededRandom } from '../physics/math';
import { MorphParticleSet, MorphSystem } from '../physics/MorphSystem';
import { createParticleMaterial } from './shaders';

interface CocoonShell {
  stepId: string;
  points: THREE.Points;
  material: THREE.ShaderMaterial;
  spinSpeed: number;
  baseOpacity: number;
  shedding: boolean;
  shedProgress: number;
  tangents: Float32Array;
  radials: Float32Array;
  status: Step['status'];
  isActive: boolean;
}

/**
 * Satellite visual with distinct pure-particle silhouettes:
 * - normal: crisp volumetric stardust sphere
 * - periodic: closed luminous ring + phase core
 * - composite: Stardust Cocoon (multi-layer translucent volumetric shells that shed tangentially
 *   like cosmic tidal plumes as each step completes, progressively unveiling the awakening core!)
 */
export class SatelliteVisual {
  public readonly group = new THREE.Group();
  public readonly proxyMesh: THREE.Mesh;
  public readonly orbitLine: THREE.LineLoop;

  private points: THREE.Points | null = null;
  private material: THREE.ShaderMaterial;
  private taskId: string;
  private stateSignature = '';

  // Composite Stardust Cocoon dedicated layers
  private cocoonGroup = new THREE.Group();
  private cocoonShells = new Map<string, CocoonShell>();
  private cocoonCore: THREE.Points | null = null;
  private cocoonCoreMat: THREE.ShaderMaterial | null = null;
  private prevStepStatuses = new Map<string, Step['status']>();

  // Particle feedback animation state (dissipation / pulse)
  private animMode: 'none' | 'dissipating' | 'pulse' = 'none';
  private animProgress = 0;
  private animVelocities: Float32Array | null = null;
  private onDissipateComplete: (() => void) | null = null;

  constructor(task: Task, planetColor: string, planetPos: [number, number, number]) {
    this.taskId = task.id;
    this.material = createParticleMaterial({ opacity: 0.84, sizeScale: 0.84, breathAmp: 0.05 });

    const proxyGeo = new THREE.SphereGeometry(task.kind === 'composite' ? 2.2 : 1.15, 12, 12);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    this.proxyMesh.userData = { entityType: 'satellite', entityId: task.id };
    this.group.add(this.proxyMesh);
    this.group.add(this.cocoonGroup);

    this.orbitLine = this.createOrbitLine(task, planetColor, planetPos);
    this.sync(task, planetColor);
  }

  private createOrbitLine(task: Task, color: string, planetPos: [number, number, number]): THREE.LineLoop {
    const orbit = task.orbit ?? { radius: 18, inclination: 0, phase: 0, speed: 0.1 };
    const pts: THREE.Vector3[] = [];
    const segs = 96;
    const cosInc = Math.cos(orbit.inclination);
    const sinInc = Math.sin(orbit.inclination);

    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * orbit.radius;
      const z = Math.sin(a) * orbit.radius;
      pts.push(new THREE.Vector3(planetPos[0] + x, planetPos[1] - z * sinInc, planetPos[2] + z * cosInc));
    }

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
    });
    return new THREE.LineLoop(geo, mat);
  }

  public updateOrbitCenter(task: Task, planetPos: [number, number, number]): void {
    const orbit = task.orbit ?? { radius: 18, inclination: 0, phase: 0, speed: 0.1 };
    const attr = this.orbitLine.geometry.attributes.position as THREE.BufferAttribute;
    const cosInc = Math.cos(orbit.inclination);
    const sinInc = Math.sin(orbit.inclination);
    for (let i = 0; i < attr.count; i++) {
      const a = (i / attr.count) * Math.PI * 2;
      const x = Math.cos(a) * orbit.radius;
      const z = Math.sin(a) * orbit.radius;
      attr.setXYZ(i, planetPos[0] + x, planetPos[1] - z * sinInc, planetPos[2] + z * cosInc);
    }
    attr.needsUpdate = true;
  }

  public sync(task: Task, planetColor: string): void {
    const sig = `${task.kind}:${task.status}:${planetColor}:${JSON.stringify(task.steps ?? [])}`;
    if (sig === this.stateSignature) return;
    this.stateSignature = sig;

    if (task.kind === 'composite') {
      // Remove non-composite single points if converted
      if (this.points) {
        this.group.remove(this.points);
        this.points.geometry.dispose();
        this.points = null;
      }
      this.syncStardustCocoon(task, planetColor);
      return;
    }

    // Cleanup cocoon if converted away from composite
    if (this.cocoonShells.size > 0 || this.cocoonCore) {
      this.disposeCocoon();
    }

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }

    const seed = Array.from(task.id).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
    const rand = createSeededRandom(seed);
    const base = new THREE.Color(planetColor);
    const starlight = new THREE.Color('#E1E6EF');
    const completedDim = new THREE.Color('#64748B');

    const isCompleted = task.status === 'completed' || task.status === 'dormant';
    const positions: number[] = [];
    const colors: number[] = [];
    const sizes: number[] = [];
    const alphas: number[] = [];
    const phases: number[] = [];

    const pushPt = (x: number, y: number, z: number, c: THREE.Color, size: number, alpha: number) => {
      positions.push(x, y, z);
      colors.push(c.r, c.g, c.b);
      sizes.push(size);
      alphas.push(alpha);
      phases.push(rand() * Math.PI * 2);
    };

    if (task.kind === 'normal') {
      const count = 260;
      const radius = 0.65;
      for (let i = 0; i < count; i++) {
        const u = rand();
        const v = rand();
        const theta = 2 * Math.PI * u;
        const phi = Math.acos(2 * v - 1);
        const r = radius * (0.24 + 0.76 * Math.pow(rand(), 0.45));
        const c = isCompleted ? completedDim : base.clone().lerp(starlight, 0.35 + rand() * 0.35);
        pushPt(
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi),
          r * Math.sin(phi) * Math.sin(theta),
          c,
          0.72 + rand() * 0.68,
          isCompleted ? 0.22 : 0.62 + rand() * 0.34
        );
      }
    } else if (task.kind === 'periodic') {
      const ringCount = 280;
      const ringR = 0.88;
      for (let i = 0; i < ringCount; i++) {
        const a = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.08;
        const r = ringR + (rand() - 0.5) * 0.14;
        const y = (rand() - 0.5) * 0.1;
        const c = isCompleted ? completedDim : base.clone().lerp(starlight, 0.45);
        pushPt(Math.cos(a) * r, y, Math.sin(a) * r, c, 0.68 + rand() * 0.56, isCompleted ? 0.24 : 0.72);
      }
      for (let i = 0; i < 45; i++) {
        const r = rand() * 0.22;
        const a = rand() * Math.PI * 2;
        pushPt(Math.cos(a) * r, (rand() - 0.5) * 0.14, Math.sin(a) * r, starlight, 0.68, isCompleted ? 0.2 : 0.6);
      }
    }

    const geo = new THREE.BufferGeometry();
    const posArr = new Float32Array(positions);
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));

    this.animVelocities = new Float32Array(posArr.length);
    for (let i = 0; i < posArr.length; i += 3) {
      const px = posArr[i];
      const py = posArr[i + 1];
      const pz = posArr[i + 2];
      const len = Math.sqrt(px * px + py * py + pz * pz) + 0.05;
      const spd = 2.4 + rand() * 3.8;
      this.animVelocities[i] = (px / len) * spd + (rand() - 0.5) * 1.1;
      this.animVelocities[i + 1] = (py / len) * spd + (rand() - 0.5) * 1.1;
      this.animVelocities[i + 2] = (pz / len) * spd + (rand() - 0.5) * 1.1;
    }

    this.points = new THREE.Points(geo, this.material);
    this.points.scale.setScalar(task.status === 'dormant' ? 0.58 : 1.0);
    this.group.add(this.points);
  }

  /**
   * Builds/updates the multi-layer Stardust Cocoon for composite satellites:
   * - Each step is a translucent volumetric stardust shell (outer cool/airy -> inner warm/dense)
   * - Completing a step triggers a 1.4s tangential Tidal Shedding plume instead of popping out
   * - Skipping a step turns that shell into a sparse ghostly outer veil (recoverable anytime)
   * - Central core progressively awakens as layers shed
   */
  private syncStardustCocoon(task: Task, planetColor: string): void {
    const steps = task.steps ?? [];
    const activeIdx = steps.findIndex((s) => s.status === 'pending');
    const completedCount = steps.filter((s) => s.status === 'completed').length;
    const progress = steps.length > 0 ? completedCount / steps.length : 1;

    const baseCol = new THREE.Color(planetColor);
    const hsl = { h: 0, s: 0, l: 0 };
    baseCol.getHSL(hsl);
    const outerCool = new THREE.Color().setHSL((hsl.h + 0.08) % 1, Math.min(0.4, hsl.s * 0.8), 0.58);
    const innerWarm = new THREE.Color().setHSL((hsl.h + 0.03) % 1, Math.max(0.15, hsl.s * 0.55), 0.88);
    const starWhite = new THREE.Color('#F4F7FC');

    // 1. Progressive Awakening Core
    if (!this.cocoonCore) {
      const rand = createSeededRandom(55109);
      const coreCount = 260;
      const pos = new Float32Array(coreCount * 3);
      const col = new Float32Array(coreCount * 3);
      const sz = new Float32Array(coreCount);
      const al = new Float32Array(coreCount);
      const ph = new Float32Array(coreCount);

      for (let i = 0; i < coreCount; i++) {
        const u = rand();
        const v = rand();
        const th = 2 * Math.PI * u;
        const phi = Math.acos(2 * v - 1);
        const r = 0.44 * Math.pow(rand(), 0.55);
        pos[i * 3] = r * Math.sin(phi) * Math.cos(th);
        pos[i * 3 + 1] = r * Math.cos(phi);
        pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(th);
        const c = innerWarm.clone().lerp(starWhite, 0.55 + rand() * 0.45);
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
        sz[i] = 0.65 + rand() * 0.55;
        al[i] = 0.55 + rand() * 0.42;
        ph[i] = rand() * Math.PI * 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));

      this.cocoonCoreMat = createParticleMaterial({ opacity: 0.45, sizeScale: 0.9, breathAmp: 0.08 });
      this.cocoonCore = new THREE.Points(geo, this.cocoonCoreMat);
      this.cocoonGroup.add(this.cocoonCore);
    }

    // Core awakens progressively as each layer sheds!
    if (this.cocoonCoreMat && this.cocoonCore) {
      const allResolved = activeIdx === -1;
      this.cocoonCoreMat.uniforms.uOpacity.value = allResolved ? 1.0 : 0.34 + progress * 0.58;
      this.cocoonCore.scale.setScalar(allResolved ? 1.38 : 0.85 + progress * 0.42);
    }

    // 2. Sync each step's volumetric stardust shell
    const activeIds = new Set(steps.map((s) => s.id));
    for (const [id, shell] of this.cocoonShells) {
      if (!activeIds.has(id) && !shell.shedding) {
        this.cocoonGroup.remove(shell.points);
        shell.points.geometry.dispose();
        shell.material.dispose();
        this.cocoonShells.delete(id);
      }
    }

    steps.forEach((step, idx) => {
      const prevStatus = this.prevStepStatuses.get(step.id);
      const existing = this.cocoonShells.get(step.id);
      const t = steps.length <= 1 ? 0 : idx / (steps.length - 1); // 0 = outermost, 1 = innermost
      const shellRadius = THREE.MathUtils.lerp(2.05, 0.96, t);
      const isActive = idx === activeIdx;

      // Trigger Tidal Shedding animation if this step JUST transitioned to 'completed'!
      if (step.status === 'completed') {
        if (existing && !existing.shedding && prevStatus && prevStatus !== 'completed') {
          existing.shedding = true;
          existing.shedProgress = 0;
          existing.status = 'completed';
        } else if (existing && !existing.shedding) {
          // Already completed on initial load -> remove silently
          this.cocoonGroup.remove(existing.points);
          existing.points.geometry.dispose();
          existing.material.dispose();
          this.cocoonShells.delete(step.id);
        }
        this.prevStepStatuses.set(step.id, step.status);
        return;
      }

      // If step was reopened or created, build its volumetric stardust shell
      if (!existing || existing.shedding || existing.status !== step.status) {
        if (existing) {
          this.cocoonGroup.remove(existing.points);
          existing.points.geometry.dispose();
          existing.material.dispose();
          this.cocoonShells.delete(step.id);
        }

        const shell = this.createCocoonShell(
          step,
          idx,
          shellRadius,
          t,
          isActive,
          outerCool,
          baseCol,
          innerWarm
        );
        this.cocoonGroup.add(shell.points);
        this.cocoonShells.set(step.id, shell);
      } else {
        // Update active highlight smoothly without regenerating geometry
        existing.isActive = isActive;
        existing.baseOpacity = step.status === 'skipped' ? 0.16 : isActive ? 0.86 : 0.44;
        existing.material.uniforms.uOpacity.value = existing.baseOpacity;
      }

      this.prevStepStatuses.set(step.id, step.status);
    });
  }

  private createCocoonShell(
    step: Step,
    idx: number,
    shellRadius: number,
    depthT: number,
    isActive: boolean,
    outerCool: THREE.Color,
    midCol: THREE.Color,
    innerWarm: THREE.Color
  ): CocoonShell {
    const seed = Array.from(step.id).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 101 + idx * 17);
    const rand = createSeededRandom(seed);
    const isSkipped = step.status === 'skipped';
    const count = isSkipped ? 180 : Math.round(520 - depthT * 120);

    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const al = new Float32Array(count);
    const ph = new Float32Array(count);
    const tangents = new Float32Array(count * 3);
    const radials = new Float32Array(count * 3);

    const shellTint = depthT < 0.5
      ? outerCool.clone().lerp(midCol, depthT * 2)
      : midCol.clone().lerp(innerWarm, (depthT - 0.5) * 2);
    const skippedCol = new THREE.Color('#6B768A');

    // Each layer has a subtle unique tilt & organic flow thickness
    const tiltX = (idx - 1) * 0.28;
    const tiltZ = (idx % 2 === 0 ? 1 : -1) * 0.22;
    const thickness = isSkipped ? 0.04 : THREE.MathUtils.lerp(0.24, 0.11, depthT);

    for (let i = 0; i < count; i++) {
      const u = rand();
      const v = rand();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);

      // Organic volumetric wave density across the shell
      const wave = 0.5 + 0.5 * Math.sin(ny * 5.2 + idx * 1.4) * Math.cos(theta * 3.0 - idx);
      const r = shellRadius + (rand() - 0.5) * thickness + (wave - 0.5) * 0.08;

      const px = nx * r;
      const py = ny * r;
      const pz = nz * r;
      pos[i * 3] = px;
      pos[i * 3 + 1] = py;
      pos[i * 3 + 2] = pz;

      // Store outward radial & azimuthal tangent vectors for silky Tidal Shedding plumes
      radials[i * 3] = nx;
      radials[i * 3 + 1] = ny;
      radials[i * 3 + 2] = nz;

      const tLen = Math.hypot(nx, nz) + 0.001;
      tangents[i * 3] = -nz / tLen;
      tangents[i * 3 + 1] = (rand() - 0.5) * 0.35;
      tangents[i * 3 + 2] = nx / tLen;

      const c = isSkipped
        ? skippedCol
        : shellTint.clone().lerp(innerWarm, wave * (isActive ? 0.45 : 0.18));
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;

      sz[i] = isSkipped ? 0.52 + rand() * 0.25 : 0.62 + wave * 0.48;
      al[i] = isSkipped ? 0.25 + rand() * 0.2 : 0.28 + wave * 0.52;
      ph[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));

    const baseOpacity = isSkipped ? 0.16 : isActive ? 0.86 : 0.44;
    const material = createParticleMaterial({
      opacity: baseOpacity,
      sizeScale: isActive ? 0.92 : 0.8,
      breathAmp: isActive ? 0.1 : 0.04,
    });
    const points = new THREE.Points(geo, material);
    points.rotation.set(tiltX, 0, tiltZ);

    return {
      stepId: step.id,
      points,
      material,
      spinSpeed: isSkipped ? 0.03 : (idx % 2 === 0 ? 1 : -1) * (0.14 + depthT * 0.12),
      baseOpacity,
      shedding: false,
      shedProgress: 0,
      tangents,
      radials,
      status: step.status,
      isActive,
    };
  }

  private disposeCocoon(): void {
    for (const s of this.cocoonShells.values()) {
      this.cocoonGroup.remove(s.points);
      s.points.geometry.dispose();
      s.material.dispose();
    }
    this.cocoonShells.clear();
    if (this.cocoonCore) {
      this.cocoonGroup.remove(this.cocoonCore);
      this.cocoonCore.geometry.dispose();
      this.cocoonCore = null;
    }
    if (this.cocoonCoreMat) {
      this.cocoonCoreMat.dispose();
      this.cocoonCoreMat = null;
    }
  }

  public startDissipation(onComplete: () => void): void {
    this.animMode = 'dissipating';
    this.animProgress = 0;
    this.onDissipateComplete = onComplete;
  }

  public triggerPulse(): void {
    if (this.animMode === 'dissipating') return;
    this.animMode = 'pulse';
    this.animProgress = 0;
  }

  public isDissipating(): boolean {
    return this.animMode === 'dissipating';
  }

  public setSelected(selected: boolean): void {
    const mat = this.orbitLine.material as THREE.LineBasicMaterial;
    mat.opacity = selected ? 0.24 : 0.075;
  }

  public update(dt: number, elapsedTime: number): void {
    this.material.uniforms.uTime.value = elapsedTime;

    // Update Composite Stardust Cocoon layers & Tidal Shedding plumes
    if (this.cocoonCore && this.cocoonCoreMat) {
      this.cocoonCoreMat.uniforms.uTime.value = elapsedTime;
      this.cocoonCore.rotation.y += dt * 0.25;

      // Full-entity archive dissipation for unveiled composite core
      if (this.animMode === 'dissipating') {
        this.animProgress = Math.min(1, this.animProgress + dt * 1.45);
        this.cocoonCore.scale.setScalar(1.38 + this.animProgress * 2.2);
        this.cocoonCoreMat.uniforms.uOpacity.value = Math.max(0, 1 - this.animProgress);
        this.orbitLine.visible = false;
        if (this.animProgress >= 1) {
          const cb = this.onDissipateComplete;
          this.onDissipateComplete = null;
          this.animMode = 'none';
          this.group.visible = false;
          cb?.();
        }
        return;
      }

      const toRemove: string[] = [];
      for (const [id, shell] of this.cocoonShells) {
        shell.material.uniforms.uTime.value = elapsedTime;

        if (shell.shedding) {
          // 1.4s 3-beat Tidal Shedding: inhale contraction -> tangential spiral plume -> dissolve
          shell.shedProgress = Math.min(1, shell.shedProgress + dt / 1.4);
          const posAttr = shell.points.geometry.attributes.position as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;

          if (shell.shedProgress < 0.16) {
            // Beat 1: subtle inward inhale
            const shrink = 1 - dt * 0.45;
            for (let i = 0; i < arr.length; i++) arr[i] *= shrink;
            shell.material.uniforms.uOpacity.value = shell.baseOpacity * (1 + shell.shedProgress * 2.2);
          } else {
            // Beat 2 & 3: spiral tangential cosmic wind shedding
            const k = (shell.shedProgress - 0.16) / 0.84;
            const tangSpeed = (2.6 + k * 4.2) * dt;
            const radSpeed = (1.4 + k * 3.6) * dt;
            for (let i = 0; i < arr.length; i += 3) {
              arr[i] += shell.tangents[i] * tangSpeed + shell.radials[i] * radSpeed;
              arr[i + 1] += shell.tangents[i + 1] * tangSpeed + shell.radials[i + 1] * radSpeed;
              arr[i + 2] += shell.tangents[i + 2] * tangSpeed + shell.radials[i + 2] * radSpeed;
            }
            shell.material.uniforms.uOpacity.value = Math.max(0, shell.baseOpacity * 1.25 * (1 - k * k));
          }
          posAttr.needsUpdate = true;

          if (shell.shedProgress >= 1) {
            toRemove.push(id);
          }
        } else {
          shell.points.rotation.y += shell.spinSpeed * dt;
          if (shell.isActive) {
            // Subtle living tidal pulse on the active layer
            const pulse = 1 + Math.sin(elapsedTime * 1.9) * 0.025;
            shell.points.scale.setScalar(pulse);
            shell.material.uniforms.uOpacity.value = shell.baseOpacity * (0.9 + 0.14 * Math.sin(elapsedTime * 1.9));
          }
        }
      }

      for (const id of toRemove) {
        const s = this.cocoonShells.get(id);
        if (s) {
          this.cocoonGroup.remove(s.points);
          s.points.geometry.dispose();
          s.material.dispose();
          this.cocoonShells.delete(id);
        }
      }
      return;
    }

    // Normal & Periodic satellite animations
    if (this.animMode === 'dissipating' && this.points && this.animVelocities) {
      this.animProgress = Math.min(1, this.animProgress + dt * 1.45);
      const posAttr = this.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const ease = 0.7 + this.animProgress * 2.2;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += this.animVelocities[i] * dt * ease;
        arr[i + 1] += this.animVelocities[i + 1] * dt * ease;
        arr[i + 2] += this.animVelocities[i + 2] * dt * ease;
      }
      posAttr.needsUpdate = true;
      const flare =
        this.animProgress < 0.18
          ? 1.0 + this.animProgress * 3.0
          : Math.max(0, 1.54 * (1 - (this.animProgress - 0.18) / 0.82));
      this.material.uniforms.uOpacity.value = Math.max(0, 0.9 * flare);
      this.material.uniforms.uSizeScale.value = 0.9 * (1 + this.animProgress * 0.6);
      this.orbitLine.visible = false;

      if (this.animProgress >= 1) {
        const cb = this.onDissipateComplete;
        this.onDissipateComplete = null;
        this.animMode = 'none';
        this.group.visible = false;
        cb?.();
      }
      return;
    }

    if (this.animMode === 'pulse' && this.points) {
      this.animProgress = Math.min(1, this.animProgress + dt * 1.8);
      const wave = Math.sin(this.animProgress * Math.PI);
      this.points.scale.setScalar(1 + wave * 0.38);
      this.material.uniforms.uOpacity.value = 0.84 + wave * 0.42;
      if (this.animProgress >= 1) {
        this.animMode = 'none';
        this.points.scale.setScalar(1);
        this.material.uniforms.uOpacity.value = 0.84;
      }
    }

    if (this.points) {
      this.points.rotation.y += dt * 0.55;
      this.points.rotation.x += dt * 0.18;
    }
  }

  public getParticleCount(): number {
    let total = this.points ? this.points.geometry.attributes.position.count : 0;
    if (this.cocoonCore) total += this.cocoonCore.geometry.attributes.position.count;
    for (const s of this.cocoonShells.values()) total += s.points.geometry.attributes.position.count;
    return total;
  }

  public getTaskId(): string {
    return this.taskId;
  }

  public dispose(): void {
    if (this.points) this.points.geometry.dispose();
    this.disposeCocoon();
    this.material.dispose();
    this.proxyMesh.geometry.dispose();
    (this.proxyMesh.material as THREE.Material).dispose();
    this.orbitLine.geometry.dispose();
    (this.orbitLine.material as THREE.Material).dispose();
  }
}

/**
 * Potential Satellite visual (AI Association Cue, PRD §7 & §12):
 * Distinct ethereal lavender/iris uncondensed nebula cloud + dual tilted dashed aura rings,
 * clearly differentiated from condensed real satellites; condenses on accept or disperses on reject.
 */
export class PotentialSatelliteVisual {
  public readonly group = new THREE.Group();
  public readonly proxyMesh: THREE.Mesh;
  public readonly morphSet: MorphParticleSet;

  private points: THREE.Points;
  private material: THREE.ShaderMaterial;
  private auraRingA: THREE.LineLoop;
  private auraRingB: THREE.LineLoop;
  private suggestionId: string;

  constructor(suggestion: Suggestion, _planetColor: string, morphSystem: MorphSystem) {
    this.suggestionId = suggestion.id;
    // Larger, airier uncondensed nebula cloud than real satellites
    this.morphSet = morphSystem.createSet(240, 1.95, 0.58);
    this.material = createParticleMaterial({ opacity: 0.62, sizeScale: 0.92, breathAmp: 0.18 });

    const irisCore = new THREE.Color('#E2D2F9');
    const lavenderMist = new THREE.Color('#B596E8');
    const paleCyan = new THREE.Color('#A8C5F4');
    const colors = new Float32Array(this.morphSet.count * 3);
    const sizes = new Float32Array(this.morphSet.count);
    const alphas = new Float32Array(this.morphSet.count);
    const phases = new Float32Array(this.morphSet.count);

    for (let i = 0; i < this.morphSet.count; i++) {
      const mixT = Math.random();
      const c = lavenderMist
        .clone()
        .lerp(mixT > 0.65 ? irisCore : paleCyan, Math.random() * 0.65);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      sizes[i] = 0.55 + Math.random() * 0.72;
      alphas[i] = 0.34 + Math.random() * 0.38;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.morphSet.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.points = new THREE.Points(geo, this.material);
    this.group.add(this.points);

    // Dual counter-tilted dashed astronomical aura rings (unmistakable "uncondensed AI clue" silhouette)
    const buildDashedRing = (r: number, colorHex: string, opacity: number) => {
      const pts: THREE.Vector3[] = [];
      const segs = 64;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const rGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const rMat = new THREE.LineDashedMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity,
        dashSize: 0.24,
        gapSize: 0.22,
        depthWrite: false,
      });
      const loop = new THREE.LineLoop(rGeo, rMat);
      loop.computeLineDistances();
      return loop;
    };

    this.auraRingA = buildDashedRing(1.55, '#C8B0E5', 0.42);
    this.auraRingA.rotation.set(0.48, 0.2, 0.32);
    this.auraRingB = buildDashedRing(1.92, '#A8C5F4', 0.26);
    this.auraRingB.rotation.set(-0.62, 0.4, -0.45);
    this.group.add(this.auraRingA, this.auraRingB);

    const proxyGeo = new THREE.SphereGeometry(1.75, 10, 10);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    this.proxyMesh.userData = { entityType: 'potential', entityId: suggestion.id };
    this.group.add(this.proxyMesh);
  }

  public setMode(mode: 'diffuse' | 'condensing' | 'dispersing'): void {
    if (this.morphSet.mode !== mode) {
      this.morphSet.mode = mode;
      this.morphSet.progress = 0;
    }
  }

  public update(dt: number, elapsedTime: number, morphSystem: MorphSystem): boolean {
    const done = morphSystem.step(this.morphSet, dt, elapsedTime);
    this.points.geometry.attributes.position.needsUpdate = true;
    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uOpacity.value = this.morphSet.opacity;

    // Gentle counter-rotation & breathing of the dashed aura rings
    this.auraRingA.rotation.y += dt * 0.26;
    this.auraRingB.rotation.y -= dt * 0.19;
    const breath = 0.95 + Math.sin(elapsedTime * 1.45) * 0.06;
    const ringFactor = this.morphSet.mode === 'diffuse' ? breath : Math.max(0, 1 - this.morphSet.progress);
    this.auraRingA.scale.setScalar(ringFactor);
    this.auraRingB.scale.setScalar(ringFactor);
    (this.auraRingA.material as THREE.LineDashedMaterial).opacity = 0.42 * this.morphSet.opacity;
    (this.auraRingB.material as THREE.LineDashedMaterial).opacity = 0.26 * this.morphSet.opacity;
    return done;
  }

  public getParticleCount(): number {
    return this.morphSet.count;
  }

  public getSuggestionId(): string {
    return this.suggestionId;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
    this.auraRingA.geometry.dispose();
    (this.auraRingA.material as THREE.Material).dispose();
    this.auraRingB.geometry.dispose();
    (this.auraRingB.material as THREE.Material).dispose();
    this.proxyMesh.geometry.dispose();
    (this.proxyMesh.material as THREE.Material).dispose();
  }
}
