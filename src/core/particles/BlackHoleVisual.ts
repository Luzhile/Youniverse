import * as THREE from 'three';
import { createSeededRandom } from '../physics/math';
import { createParticleMaterial } from './shaders';

export const BLACK_HOLE_POS: [number, number, number] = [-76, -28, -68];

/**
 * P1 Black Hole — Gravitational Well (PRD §10 & §12):
 * - True light-occluding Event Horizon core (#020204) swallowing background starlight
 * - Luminous photon ring + gravitational lensing halo + swirling accretion disc
 * - Orbiting amber dust remnants reflecting the count of safely deferred tasks
 * - Responsive intake/eject pulse whenever a task enters or leaves the well
 */
export class BlackHoleVisual {
  public readonly group = new THREE.Group();
  public readonly proxyMesh: THREE.Mesh;

  private horizonCore: THREE.Mesh;
  private discPoints: THREE.Points;
  private material: THREE.ShaderMaterial;
  private remnantGroup = new THREE.Group();
  private remnantPoints: THREE.Points | null = null;
  private remnantMat: THREE.ShaderMaterial | null = null;
  private lastRemnantCount = -1;
  private intakeFlash = 0;

  constructor() {
    this.group.position.set(BLACK_HOLE_POS[0], BLACK_HOLE_POS[1], BLACK_HOLE_POS[2]);

    // True dark Event Horizon sphere that occludes background stars behind the singularity
    const horizonGeo = new THREE.SphereGeometry(3.85, 32, 32);
    const horizonMat = new THREE.MeshBasicMaterial({
      color: 0x020204,
      depthWrite: true,
      depthTest: true,
    });
    this.horizonCore = new THREE.Mesh(horizonGeo, horizonMat);
    this.group.add(this.horizonCore);

    const rand = createSeededRandom(99107);
    const count = 4600;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const phases = new Float32Array(count);

    const photonWarm = new THREE.Color('#E8C9A0');
    const outerCool = new THREE.Color('#8E7CC3');
    const starWhite = new THREE.Color('#F5EFE4');

    for (let i = 0; i < count; i++) {
      const isPhotonRing = i < 1050;
      const isLensedArc = !isPhotonRing && i < 1850;

      if (isPhotonRing) {
        const a = rand() * Math.PI * 2;
        const r = 4.05 + (rand() - 0.5) * 0.42;
        positions[i * 3] = Math.cos(a) * r;
        positions[i * 3 + 1] = (rand() - 0.5) * 0.24;
        positions[i * 3 + 2] = Math.sin(a) * r;
        const c = photonWarm.clone().lerp(starWhite, 0.5);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
        sizes[i] = 0.84 + rand() * 0.42;
        alphas[i] = 0.72 + rand() * 0.26;
      } else if (isLensedArc) {
        const a = rand() * Math.PI * 2;
        const r = 4.25 + rand() * 1.05;
        positions[i * 3] = Math.cos(a) * r;
        positions[i * 3 + 1] = Math.sin(a) * r;
        positions[i * 3 + 2] = (rand() - 0.5) * 0.55;
        const c = photonWarm.clone().lerp(outerCool, 0.42);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
        sizes[i] = 0.58 + rand() * 0.34;
        alphas[i] = 0.28 + rand() * 0.28;
      } else {
        const t = Math.pow(rand(), 1.32);
        const r = 4.5 + t * 9.8;
        const a = rand() * Math.PI * 2 + t * 2.5;
        const y = (rand() - 0.5) * (0.26 + t * 0.62);
        positions[i * 3] = Math.cos(a) * r;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = Math.sin(a) * r;
        const c = photonWarm.clone().lerp(outerCool, t);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
        sizes[i] = 0.56 + (1 - t) * 0.46;
        alphas[i] = (1 - t * 0.72) * (0.26 + rand() * 0.35);
      }
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.material = createParticleMaterial({ opacity: 0.88, sizeScale: 0.92, breathAmp: 0.045 });
    this.discPoints = new THREE.Points(geo, this.material);
    this.discPoints.rotation.x = 0.34;
    this.discPoints.rotation.z = -0.22;
    this.group.add(this.discPoints);

    this.remnantGroup.rotation.copy(this.discPoints.rotation);
    this.group.add(this.remnantGroup);

    // Raycast proxy sphere
    const proxyGeo = new THREE.SphereGeometry(9.8, 12, 12);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    this.proxyMesh.userData = { entityType: 'blackhole', entityId: 'black-hole' };
    this.group.add(this.proxyMesh);
  }

  /**
   * Renders delicate orbiting amber stardust clusters around the outer accretion rim
   * representing deferred tasks safely resting inside the gravitational well.
   */
  public syncDeferredCount(count: number): void {
    const clamped = Math.min(24, Math.max(0, count));
    if (clamped === this.lastRemnantCount) return;
    this.lastRemnantCount = clamped;

    if (this.remnantPoints) {
      this.remnantGroup.remove(this.remnantPoints);
      this.remnantPoints.geometry.dispose();
      this.remnantMat?.dispose();
      this.remnantPoints = null;
      this.remnantMat = null;
    }

    if (clamped === 0) return;

    const ptsPerTask = 18;
    const total = clamped * ptsPerTask;
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const phases = new Float32Array(total);
    const rand = createSeededRandom(7731 + clamped * 19);
    const amber = new THREE.Color('#F2D5A7');

    let idx = 0;
    for (let t = 0; t < clamped; t++) {
      const baseAngle = (t / clamped) * Math.PI * 2;
      const baseR = 11.0 + (t % 3) * 1.15;
      const baseY = ((t % 3) - 1) * 0.55;
      for (let p = 0; p < ptsPerTask; p++) {
        const spread = p === 0 ? 0 : 0.25 + rand() * 0.55;
        const a = baseAngle + (rand() - 0.5) * 0.08;
        const r = baseR + (rand() - 0.5) * spread;
        positions[idx * 3] = Math.cos(a) * r;
        positions[idx * 3 + 1] = baseY + (rand() - 0.5) * spread;
        positions[idx * 3 + 2] = Math.sin(a) * r;
        colors[idx * 3] = amber.r;
        colors[idx * 3 + 1] = amber.g;
        colors[idx * 3 + 2] = amber.b;
        sizes[idx] = p === 0 ? 1.5 : 0.65 + rand() * 0.45;
        alphas[idx] = p === 0 ? 0.92 : 0.45 + rand() * 0.35;
        phases[idx] = rand() * Math.PI * 2;
        idx++;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.remnantMat = createParticleMaterial({ opacity: 0.9, sizeScale: 0.95, breathAmp: 0.05 });
    this.remnantPoints = new THREE.Points(geo, this.remnantMat);
    this.remnantGroup.add(this.remnantPoints);
  }

  public triggerIntakePulse(): void {
    this.intakeFlash = 1.0;
  }

  public update(dt: number, elapsedTime: number): void {
    this.material.uniforms.uTime.value = elapsedTime;
    this.discPoints.rotation.y += dt * (0.28 + this.intakeFlash * 1.15);
    this.remnantGroup.rotation.y += dt * 0.14;
    if (this.remnantMat) {
      this.remnantMat.uniforms.uTime.value = elapsedTime;
    }
    if (this.intakeFlash > 0) {
      this.intakeFlash = Math.max(0, this.intakeFlash - dt * 1.15);
      this.material.uniforms.uOpacity.value = 0.88 + this.intakeFlash * 0.62;
    }
  }

  public getParticleCount(): number {
    return (
      this.discPoints.geometry.attributes.position.count +
      (this.remnantPoints ? this.remnantPoints.geometry.attributes.position.count : 0)
    );
  }

  public dispose(): void {
    this.horizonCore.geometry.dispose();
    (this.horizonCore.material as THREE.Material).dispose();
    this.discPoints.geometry.dispose();
    this.material.dispose();
    if (this.remnantPoints) {
      this.remnantPoints.geometry.dispose();
      this.remnantMat?.dispose();
    }
    this.proxyMesh.geometry.dispose();
    (this.proxyMesh.material as THREE.Material).dispose();
  }
}
