import * as THREE from 'three';
import { Task } from '../../data/types';
import { createParticleMaterial } from './shaders';

interface TrailParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Unassigned Comet visual (PRD §8 & §12):
 * - Dense bright nucleus + diffuse coma
 * - Motion trail particles driven by actual velocity (dissipates when captured)
 */
export class CometVisual {
  public readonly group = new THREE.Group();
  public readonly proxyMesh: THREE.Mesh;
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();

  private headPoints: THREE.Points;
  private headMaterial: THREE.ShaderMaterial;
  private trailPoints: THREE.Points;
  private trailMaterial: THREE.ShaderMaterial;
  private trailParticles: TrailParticle[] = [];
  private readonly maxTrail = 140;
  private emitAcc = 0;
  private taskId: string;

  constructor(task: Task) {
    this.taskId = task.id;
    const p = task.cometPosition ?? [0, 8, 12];
    const v = task.cometVelocity ?? [1.2, -0.2, -0.8];
    this.position.set(p[0], p[1], p[2]);
    this.velocity.set(v[0], v[1], v[2]);

    // 1. Nucleus + Coma (local to group)
    const headCount = 130;
    const hPos = new Float32Array(headCount * 3);
    const hCol = new Float32Array(headCount * 3);
    const hSize = new Float32Array(headCount);
    const hAlpha = new Float32Array(headCount);
    const hPhase = new Float32Array(headCount);

    const coreColor = new THREE.Color('#F5F7FA');
    const comaColor = new THREE.Color('#DEC49C');

    for (let i = 0; i < headCount; i++) {
      const isCore = i < 55;
      const r = isCore ? Math.random() * 0.28 : 0.25 + Math.random() * 0.72;
      const u = Math.random();
      const vR = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * vR - 1);
      hPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      hPos[i * 3 + 1] = r * Math.cos(phi);
      hPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = isCore ? coreColor : comaColor.clone().lerp(coreColor, Math.random() * 0.4);
      hCol[i * 3] = c.r;
      hCol[i * 3 + 1] = c.g;
      hCol[i * 3 + 2] = c.b;
      hSize[i] = isCore ? 1.15 + Math.random() * 0.6 : 0.65 + Math.random() * 0.5;
      hAlpha[i] = isCore ? 0.95 : 0.38 + Math.random() * 0.3;
      hPhase[i] = Math.random() * Math.PI * 2;
    }

    const headGeo = new THREE.BufferGeometry();
    headGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
    headGeo.setAttribute('aColor', new THREE.BufferAttribute(hCol, 3));
    headGeo.setAttribute('aSize', new THREE.BufferAttribute(hSize, 1));
    headGeo.setAttribute('aAlpha', new THREE.BufferAttribute(hAlpha, 1));
    headGeo.setAttribute('aPhase', new THREE.BufferAttribute(hPhase, 1));

    this.headMaterial = createParticleMaterial({ opacity: 0.96, sizeScale: 1.05, breathAmp: 0.1 });
    this.headPoints = new THREE.Points(headGeo, this.headMaterial);
    this.group.add(this.headPoints);

    // Raycast proxy sphere (generous for easy drag-capture)
    const proxyGeo = new THREE.SphereGeometry(1.45, 12, 12);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    this.proxyMesh.userData = { entityType: 'comet', entityId: task.id };
    this.group.add(this.proxyMesh);

    this.group.position.copy(this.position);

    // 2. World-space particle trail
    const tPos = new Float32Array(this.maxTrail * 3);
    const tCol = new Float32Array(this.maxTrail * 3);
    const tSize = new Float32Array(this.maxTrail);
    const tAlpha = new Float32Array(this.maxTrail);
    const tPhase = new Float32Array(this.maxTrail);

    for (let i = 0; i < this.maxTrail; i++) {
      this.trailParticles.push({
        pos: this.position.clone(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      });
      tCol[i * 3] = comaColor.r;
      tCol[i * 3 + 1] = comaColor.g;
      tCol[i * 3 + 2] = comaColor.b;
      tSize[i] = 0.7;
      tAlpha[i] = 0;
      tPhase[i] = Math.random() * Math.PI * 2;
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    trailGeo.setAttribute('aColor', new THREE.BufferAttribute(tCol, 3));
    trailGeo.setAttribute('aSize', new THREE.BufferAttribute(tSize, 1));
    trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(tAlpha, 1));
    trailGeo.setAttribute('aPhase', new THREE.BufferAttribute(tPhase, 1));

    this.trailMaterial = createParticleMaterial({ opacity: 0.85, sizeScale: 0.9, breathAmp: 0.04 });
    this.trailPoints = new THREE.Points(trailGeo, this.trailMaterial);
    this.trailPoints.frustumCulled = false;
  }

  public getTrailObject(): THREE.Points {
    return this.trailPoints;
  }

  public update(dt: number, elapsedTime: number, speedOverride?: number): void {
    this.group.position.copy(this.position);
    this.headMaterial.uniforms.uTime.value = elapsedTime;
    this.trailMaterial.uniforms.uTime.value = elapsedTime;

    const speed = speedOverride ?? this.velocity.length();
    const emitRate = Math.min(95, 16 + speed * 8.5);
    this.emitAcc += dt * emitRate;

    while (this.emitAcc >= 1) {
      this.emitAcc -= 1;
      const slot = this.trailParticles.find((p) => p.life <= 0);
      if (slot) {
        slot.pos.copy(this.position).add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22,
            (Math.random() - 0.5) * 0.22
          )
        );
        // Trail drifts opposite to motion with slight dispersion
        slot.vel
          .copy(this.velocity)
          .multiplyScalar(-0.18)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 0.5,
              (Math.random() - 0.5) * 0.5,
              (Math.random() - 0.5) * 0.5
            )
          );
        slot.maxLife = 0.65 + Math.min(1.1, speed * 0.08) + Math.random() * 0.35;
        slot.life = slot.maxLife;
      }
    }

    const posAttr = this.trailPoints.geometry.attributes.position as THREE.BufferAttribute;
    const alphaAttr = this.trailPoints.geometry.attributes.aAlpha as THREE.BufferAttribute;
    const sizeAttr = this.trailPoints.geometry.attributes.aSize as THREE.BufferAttribute;

    for (let i = 0; i < this.maxTrail; i++) {
      const p = this.trailParticles[i];
      if (p.life > 0) {
        p.life -= dt;
        p.pos.addScaledVector(p.vel, dt);
        const ratio = Math.max(0, p.life / p.maxLife);
        posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
        alphaAttr.setX(i, ratio * 0.62);
        sizeAttr.setX(i, 0.35 + ratio * 0.85);
      } else {
        alphaAttr.setX(i, 0);
      }
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  public getParticleCount(): number {
    return 130 + this.maxTrail;
  }

  public getTaskId(): string {
    return this.taskId;
  }

  public dispose(): void {
    this.headPoints.geometry.dispose();
    this.headMaterial.dispose();
    this.trailPoints.geometry.dispose();
    this.trailMaterial.dispose();
    this.proxyMesh.geometry.dispose();
    (this.proxyMesh.material as THREE.Material).dispose();
  }
}
