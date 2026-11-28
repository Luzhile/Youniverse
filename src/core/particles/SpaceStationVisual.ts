import * as THREE from 'three';
import { createParticleMaterial } from './shaders';

export const SPACE_STATION_POS: [number, number, number] = [34, -8, 52];

/**
 * P1 Space Station — The Observatory (PRD §9 & §12):
 * Multi-ring ordered geometric particle observatory (~3,200 particles) contrasting
 * with organic planet nebulae, equipped with a 3D spherical pulse scan wave.
 */
export class SpaceStationVisual {
  public readonly group = new THREE.Group();
  public readonly proxyMesh: THREE.Mesh;

  private ringGroup = new THREE.Group();
  private meridianGroup = new THREE.Group();
  private points: THREE.Points;
  private meridianPoints: THREE.Points;
  private material: THREE.ShaderMaterial;
  private meridianMat: THREE.ShaderMaterial;
  private scanWave: THREE.LineLoop;
  private scanShell: THREE.Points;
  private scanShellMat: THREE.ShaderMaterial;
  private scanProgress = 0;

  constructor() {
    this.group.position.set(SPACE_STATION_POS[0], SPACE_STATION_POS[1], SPACE_STATION_POS[2]);
    this.group.add(this.ringGroup);
    this.group.add(this.meridianGroup);

    const positions: number[] = [];
    const colors: number[] = [];
    const sizes: number[] = [];
    const alphas: number[] = [];
    const phases: number[] = [];

    const silver = new THREE.Color('#E2E9F5');
    const sky = new THREE.Color('#9BB9EB');
    const warmBeacon = new THREE.Color('#F3F7FF');

    const push = (x: number, y: number, z: number, c: THREE.Color, size: number, alpha: number) => {
      positions.push(x, y, z);
      colors.push(c.r, c.g, c.b);
      sizes.push(size);
      alphas.push(alpha);
      phases.push(Math.random() * Math.PI * 2);
    };

    // 1. Outer ordered habitat torus ring (r = 6.2, layered cross-section)
    const outerSegs = 320;
    for (let i = 0; i < outerSegs; i++) {
      const a = (i / outerSegs) * Math.PI * 2;
      for (let k = -2; k <= 2; k++) {
        const r = 6.2 + k * 0.19;
        const y = Math.sin(k * 0.9) * 0.16;
        const isTick = i % 16 === 0;
        push(Math.cos(a) * r, y, Math.sin(a) * r, isTick ? sky : silver, isTick ? 1.05 : 0.78, isTick ? 0.88 : 0.64);
      }
    }

    // 2. Mid observatory ring (r = 4.1)
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      push(Math.cos(a) * 4.1, 0.22, Math.sin(a) * 4.1, silver, 0.72, 0.56);
      push(Math.cos(a) * 4.1, -0.22, Math.sin(a) * 4.1, sky, 0.68, 0.48);
    }

    // 3. Inner docking hub ring (r = 2.1)
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      push(Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1, sky, 0.92, 0.85);
    }

    // 4. Six geometric radial spokes + central luminous beacon spire
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      for (let j = 0; j < 28; j++) {
        const r = 2.1 + (j / 27) * 4.1;
        push(Math.cos(a) * r, 0, Math.sin(a) * r, silver, 0.66, 0.54);
      }
    }
    for (let y = -3.4; y <= 3.4; y += 0.14) {
      const coreBoost = Math.abs(y) < 0.6;
      push(0, y, 0, coreBoost ? warmBeacon : sky, coreBoost ? 1.15 : 0.7, coreBoost ? 0.94 : 0.6);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));

    this.material = createParticleMaterial({ opacity: 0.9, sizeScale: 0.9, breathAmp: 0.025 });
    this.points = new THREE.Points(geo, this.material);
    this.ringGroup.add(this.points);
    this.ringGroup.rotation.x = 0.42;

    // 5. Tilted counter-rotating meridian observatory arc (~600 particles)
    const mPos: number[] = [];
    const mCol: number[] = [];
    const mSize: number[] = [];
    const mAlpha: number[] = [];
    const mPhase: number[] = [];
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const r = 4.9;
      mPos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      const c = i % 12 === 0 ? warmBeacon : sky;
      mCol.push(c.r, c.g, c.b);
      mSize.push(i % 12 === 0 ? 0.92 : 0.62);
      mAlpha.push(i % 12 === 0 ? 0.78 : 0.44);
      mPhase.push(Math.random() * Math.PI * 2);
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
    mGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(mCol, 3));
    mGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(mSize, 1));
    mGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(mAlpha, 1));
    mGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(mPhase, 1));

    this.meridianMat = createParticleMaterial({ opacity: 0.78, sizeScale: 0.85, breathAmp: 0.02 });
    this.meridianPoints = new THREE.Points(mGeo, this.meridianMat);
    this.meridianGroup.add(this.meridianPoints);
    this.meridianGroup.rotation.set(0.3, 0.5, 0.55);

    // Subtle geometric hairline ring
    const wirePts: THREE.Vector3[] = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      wirePts.push(new THREE.Vector3(Math.cos(a) * 6.2, 0, Math.sin(a) * 6.2));
    }
    const wireLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(wirePts),
      new THREE.LineBasicMaterial({ color: 0x9bb9eb, transparent: true, opacity: 0.22 })
    );
    this.ringGroup.add(wireLine);

    // Expanding equatorial ring + 3D Fibonacci spherical particle shell scan wave
    const scanPts: THREE.Vector3[] = [];
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      scanPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    this.scanWave = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(scanPts),
      new THREE.LineBasicMaterial({ color: 0x9bb9eb, transparent: true, opacity: 0, depthWrite: false })
    );
    this.scanWave.visible = false;
    this.group.add(this.scanWave);

    const shellCount = 360;
    const sPos = new Float32Array(shellCount * 3);
    const sCol = new Float32Array(shellCount * 3);
    const sSize = new Float32Array(shellCount);
    const sAlpha = new Float32Array(shellCount);
    const sPhase = new Float32Array(shellCount);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < shellCount; i++) {
      const y = 1 - (i / (shellCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      sPos[i * 3] = Math.cos(theta) * r;
      sPos[i * 3 + 1] = y;
      sPos[i * 3 + 2] = Math.sin(theta) * r;
      sCol[i * 3] = sky.r;
      sCol[i * 3 + 1] = sky.g;
      sCol[i * 3 + 2] = sky.b;
      sSize[i] = 0.9;
      sAlpha[i] = 0.72;
      sPhase[i] = i * 0.1;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
    sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));
    sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
    this.scanShellMat = createParticleMaterial({ opacity: 0, sizeScale: 1.0, breathAmp: 0 });
    this.scanShell = new THREE.Points(sGeo, this.scanShellMat);
    this.scanShell.visible = false;
    this.group.add(this.scanShell);

    // Raycast proxy sphere
    const proxyGeo = new THREE.SphereGeometry(7.6, 12, 12);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    this.proxyMesh.userData = { entityType: 'station', entityId: 'space-station' };
    this.group.add(this.proxyMesh);
  }

  public triggerScanWave(): void {
    this.scanProgress = 0.01;
    this.scanWave.visible = true;
    this.scanShell.visible = true;
  }

  public update(dt: number, elapsedTime: number): void {
    this.material.uniforms.uTime.value = elapsedTime;
    this.meridianMat.uniforms.uTime.value = elapsedTime;
    this.points.rotation.y += dt * 0.14;
    this.meridianPoints.rotation.z -= dt * 0.09;

    if (this.scanProgress > 0) {
      this.scanProgress += dt * 0.45;
      const eased = 1 - Math.pow(1 - Math.min(1, this.scanProgress), 2.2);
      const scale = 6 + eased * 195;
      this.scanWave.scale.setScalar(scale);
      this.scanShell.scale.setScalar(scale * 0.85);
      const fade = Math.max(0, 1 - this.scanProgress);
      (this.scanWave.material as THREE.LineBasicMaterial).opacity = fade * 0.42;
      this.scanShellMat.uniforms.uOpacity.value = fade * 0.55;
      this.scanShellMat.uniforms.uTime.value = elapsedTime;
      if (this.scanProgress >= 1) {
        this.scanProgress = 0;
        this.scanWave.visible = false;
        this.scanShell.visible = false;
      }
    }
  }

  public getParticleCount(): number {
    return (
      this.points.geometry.attributes.position.count +
      this.meridianPoints.geometry.attributes.position.count
    );
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
    this.meridianPoints.geometry.dispose();
    this.meridianMat.dispose();
    this.scanWave.geometry.dispose();
    (this.scanWave.material as THREE.Material).dispose();
    this.scanShell.geometry.dispose();
    this.scanShellMat.dispose();
    this.proxyMesh.geometry.dispose();
    (this.proxyMesh.material as THREE.Material).dispose();
  }
}
