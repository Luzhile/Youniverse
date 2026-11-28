import * as THREE from 'three';
import { createParticleMaterial } from './shaders';

/**
 * P1 Active Route 3D Visual (PRD §10 & A12):
 * Renders an ordered cruise path in 3D space using icy-blue stardust arcs:
 * - Visited legs: soft dim silver-blue
 * - Current active leg: luminous flowing pulse particles leading to the active node
 * - Upcoming legs: sparse delicate guiding dots
 */
export class RouteVisual {
  public readonly group = new THREE.Group();
  private points: THREE.Points;
  private material: THREE.ShaderMaterial;
  private readonly maxParticles = 320;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private phases: Float32Array;

  constructor() {
    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    this.sizes = new Float32Array(this.maxParticles);
    this.alphas = new Float32Array(this.maxParticles);
    this.phases = new Float32Array(this.maxParticles);

    for (let i = 0; i < this.maxParticles; i++) {
      this.phases[i] = i * 0.25;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(this.phases, 1));

    this.material = createParticleMaterial({ opacity: 0.9, sizeScale: 0.95, breathAmp: 0.03 });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.group.visible = false;
  }

  public update(nodePositions: THREE.Vector3[], currentIndex: number, elapsedTime: number): void {
    if (nodePositions.length < 2) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.material.uniforms.uTime.value = elapsedTime;

    const segCount = nodePositions.length - 1;
    const perSeg = Math.max(8, Math.floor(this.maxParticles / segCount));
    const colVisited = new THREE.Color('#6F8299');
    const colActive = new THREE.Color('#A9CEFF');
    const colUpcoming = new THREE.Color('#DCE8F7');

    const mid = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const curve = new THREE.QuadraticBezierCurve3();

    let idx = 0;
    for (let s = 0; s < segCount; s++) {
      const a = nodePositions[s];
      const b = nodePositions[s + 1];
      mid.copy(a).add(b).multiplyScalar(0.5);
      mid.y += Math.min(24, a.distanceTo(b) * 0.1);
      curve.v0.copy(a);
      curve.v1.copy(mid);
      curve.v2.copy(b);

      const isActiveLeg = s === currentIndex - 1 || (currentIndex === 0 && s === 0);
      const isVisited = s < currentIndex - 1;
      const col = isActiveLeg ? colActive : isVisited ? colVisited : colUpcoming;

      for (let j = 0; j < perSeg && idx < this.maxParticles; j++) {
        const baseT = j / perSeg;
        const t = isActiveLeg ? (baseT + elapsedTime * 0.24) % 1.0 : baseT;
        curve.getPoint(t, tmp);

        this.positions[idx * 3] = tmp.x;
        this.positions[idx * 3 + 1] = tmp.y;
        this.positions[idx * 3 + 2] = tmp.z;

        this.colors[idx * 3] = col.r;
        this.colors[idx * 3 + 1] = col.g;
        this.colors[idx * 3 + 2] = col.b;

        this.sizes[idx] = isActiveLeg ? 1.1 : isVisited ? 0.55 : 0.72;
        this.alphas[idx] = isActiveLeg ? 0.88 : isVisited ? 0.24 : 0.48;
        idx++;
      }
    }

    // Hide unused particle slots
    for (let k = idx; k < this.maxParticles; k++) {
      this.alphas[k] = 0;
    }

    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  public getParticleCount(): number {
    return this.group.visible ? this.maxParticles : 0;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
