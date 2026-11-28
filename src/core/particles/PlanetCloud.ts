import * as THREE from 'three';
import { Planet } from '../../data/types';
import { createSeededRandom } from '../physics/math';
import { createParticleMaterial, createPlanetParticleMaterial } from './shaders';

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

/**
 * Youniverse Pure-Volumetric Generative Art Particle Planet (Migrated from Particle Lab C4):
 * - 100% pure volumetric particles (ZERO solid spheres, ZERO frosted glass)
 * - Weighty condensed volumetric body + isotropic soft outer stardust fade + subtle micro-perturbation
 * - Optional tilted multi-band dust ring
 * - GPU distance LOD + distant faint starlight beacon + gravitational capture pulse
 */
export class PlanetVisual {
  public readonly group = new THREE.Group();
  public readonly tiltGroup = new THREE.Group();
  public readonly ringTiltGroup = new THREE.Group();
  public readonly proxyMesh: THREE.Mesh;
  public readonly captureHalo: THREE.LineLoop;

  private points: THREE.Points | null = null;
  private ringPoints: THREE.Points | null = null;
  private distantBeacon: THREE.Points;
  private beaconMaterial: THREE.ShaderMaterial;
  private material: THREE.ShaderMaterial;
  private ringMaterial: THREE.ShaderMaterial;
  private spinSpeed = 0.032;
  private capturePulse = 0;
  private planetId: string;
  private currentAppearanceKey = '';

  constructor(planet: Planet) {
    this.planetId = planet.id;
    this.material = createPlanetParticleMaterial({
      radius: planet.appearance.radius,
      opacity: 0.94,
      sizeScale: 1.04,
      diffSpin: 0.08,
    });
    // Dedicated rigid-spin material for planetary ring (uDiffSpin = 0 prevents tilted ring shear/twist!)
    this.ringMaterial = createPlanetParticleMaterial({
      radius: planet.appearance.radius * 1.9,
      opacity: 0.9,
      sizeScale: 0.96,
      diffSpin: 0.0,
    });

    this.group.position.set(planet.position[0], planet.position[1], planet.position[2]);
    this.group.add(this.tiltGroup);
    this.tiltGroup.add(this.ringTiltGroup);

    // Transparent raycast proxy sphere (invisible helper for picking only)
    const proxyGeo = new THREE.SphereGeometry(Math.max(planet.appearance.radius * 1.12, 6), 16, 16);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.proxyMesh = new THREE.Mesh(proxyGeo, proxyMat);
    this.proxyMesh.userData = { entityType: 'planet', entityId: planet.id };
    this.group.add(this.proxyMesh);

    // Capture zone subtle ring (hidden unless dragging a comet near this planet)
    this.captureHalo = this.createCircleLine(planet.captureRadius, planet.appearance.color, 0.0);
    this.captureHalo.rotation.x = Math.PI / 2;
    this.captureHalo.visible = false;
    this.group.add(this.captureHalo);

    // Distant faint starlight beacon (only visible when far away in deep space)
    const baseCol = new THREE.Color(planet.appearance.color);
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    bGeo.setAttribute('aColor', new THREE.Float32BufferAttribute([baseCol.r, baseCol.g, baseCol.b], 3));
    bGeo.setAttribute('aSize', new THREE.Float32BufferAttribute([3.2], 1));
    bGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute([0.9], 1));
    bGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute([0.5], 1));
    this.beaconMaterial = createParticleMaterial({ opacity: 0.0, sizeScale: 1.35, breathAmp: 0.06 });
    this.distantBeacon = new THREE.Points(bGeo, this.beaconMaterial);
    this.group.add(this.distantBeacon);

    this.sync(planet);
  }

  private createCircleLine(radius: number, color: string, opacity: number): THREE.LineLoop {
    const segments = 96;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity,
      depthWrite: false,
    });
    return new THREE.LineLoop(geo, mat);
  }

  public triggerCapturePulse(): void {
    this.capturePulse = 0.01;
  }

  public sync(planet: Planet): void {
    this.group.position.set(planet.position[0], planet.position[1], planet.position[2]);
    this.spinSpeed = planet.appearance.spin * 0.28;
    this.tiltGroup.rotation.z = planet.appearance.tilt;
    this.ringTiltGroup.rotation.x = planet.appearance.ringTilt;
    this.material.uniforms.uRadius.value = planet.appearance.radius;
    this.ringMaterial.uniforms.uRadius.value = planet.appearance.radius * 1.9;

    const app = planet.appearance;
    const key = JSON.stringify(app);
    if (key === this.currentAppearanceKey) return;
    this.currentAppearanceKey = key;

    // Update proxy scale
    this.proxyMesh.geometry.dispose();
    this.proxyMesh.geometry = new THREE.SphereGeometry(Math.max(app.radius * 1.12, 6), 16, 16);

    // Update beacon color
    const bCol = new THREE.Color(app.color);
    const bAttr = this.distantBeacon.geometry.attributes.aColor as THREE.BufferAttribute;
    bAttr.setXYZ(0, bCol.r, bCol.g, bCol.b);
    bAttr.needsUpdate = true;

    this.rebuildPointCloud(planet);
  }

  private rebuildPointCloud(planet: Planet): void {
    if (this.points) {
      this.tiltGroup.remove(this.points);
      this.points.geometry.dispose();
      this.points = null;
    }
    if (this.ringPoints) {
      this.ringTiltGroup.remove(this.ringPoints);
      this.ringPoints.geometry.dispose();
      this.ringPoints = null;
    }

    const app = planet.appearance;
    const rand = createSeededRandom(app.seed);
    const seedPhase = (app.seed % 1000) * 0.019;

    // Rich 3-tone color palette derived from planet hue so each planet reads unmistakably distinct
    const baseColor = new THREE.Color(app.color);
    const hsl = { h: 0, s: 0, l: 0 };
    baseColor.getHSL(hsl);
    const warmHeart = new THREE.Color().setHSL((hsl.h + 0.04) % 1, Math.max(0.24, hsl.s * 0.72), 0.86);
    const midHue = new THREE.Color().setHSL(hsl.h, Math.min(0.76, hsl.s * 0.98), 0.68);
    const coolRim = new THREE.Color().setHSL((hsl.h + 0.08) % 1, Math.min(0.68, hsl.s * 0.92), 0.54);
    const starlight = new THREE.Color('#E8EFF9');

    // Pure volumetric particle count (22,000 - 38,000 with GPU LOD so 4+ planets stay silky 60fps!)
    const effectiveCount = Math.min(38000, Math.max(22000, Math.round(app.particleCount * 5.2)));
    const ringCount = app.ring ? Math.floor(effectiveCount * 0.16) : 0;
    const bodyTotal = effectiveCount - ringCount;

    const positions = new Float32Array(bodyTotal * 3);
    const colors = new Float32Array(bodyTotal * 3);
    const sizes = new Float32Array(bodyTotal);
    const alphas = new Float32Array(bodyTotal);
    const phases = new Float32Array(bodyTotal);
    const lods = new Float32Array(bodyTotal);
    const radials = new Float32Array(bodyTotal);
    const drifts = new Float32Array(bodyTotal * 3);

    const oblateY = app.shape === 'ellipsoid' ? 0.8 : 1.0;
    const outerFraction = THREE.MathUtils.clamp(0.18 + app.dispersion * 0.35, 0.14, 0.36);

    // 1. Volumetric Stardust Body + Isotropic Organic Outer Fade
    for (let i = 0; i < bodyTotal; i++) {
      const u = rand();
      const v = rand();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);

      const isOuter = rand() < outerFraction;
      let rNorm: number;
      let density: number;

      if (!isOuter) {
        density = organicField3D(nx, ny, nz, seedPhase);
        const radialExp = THREE.MathUtils.clamp(0.75 / Math.max(0.45, app.density * 0.95), 0.35, 0.9);
        rNorm = 0.22 + Math.pow(rand(), radialExp) * 0.76;
      } else {
        const field = organicField3D(nx, ny, nz, seedPhase + 1.3);
        const t = Math.pow(rand(), 2.4);
        rNorm = 0.96 + t * (0.14 + app.dispersion * 0.32) + (field - 0.5) * 0.015;
        density = (1.0 - t) * (0.45 + field * 0.55);
      }

      const r = app.radius * rNorm;
      positions[i * 3] = nx * r;
      positions[i * 3 + 1] = ny * r * oblateY;
      positions[i * 3 + 2] = nz * r;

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

      sizes[i] = rNorm <= 1.0 ? 0.62 + density * 0.5 : 0.5 + density * 0.4;
      alphas[i] = rNorm <= 1.0 ? 0.22 + density * 0.36 : 0.12 + density * 0.26;
      phases[i] = rand() * Math.PI * 2;
      lods[i] = rand();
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
    geo.setAttribute('aLod', new THREE.BufferAttribute(lods, 1));
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
    geo.setAttribute('aDriftDir', new THREE.BufferAttribute(drifts, 3));

    this.points = new THREE.Points(geo, this.material);
    this.tiltGroup.add(this.points);

    // 2. Optional Silky Multi-Band Planetary Ring (own rigid XZ plane inside ringTiltGroup — ZERO twist!)
    if (ringCount > 0) {
      const rPos = new Float32Array(ringCount * 3);
      const rCol = new Float32Array(ringCount * 3);
      const rSz = new Float32Array(ringCount);
      const rAl = new Float32Array(ringCount);
      const rPh = new Float32Array(ringCount);
      const rLod = new Float32Array(ringCount);
      const rRad = new Float32Array(ringCount);
      const rDrift = new Float32Array(ringCount * 3);

      const innerR = app.radius * 1.38;
      const outerR = app.radius * 2.16;

      for (let j = 0; j < ringCount; j++) {
        const a = rand() * Math.PI * 2;
        let t = rand();
        if (t > 0.45 && t < 0.52) t += 0.08;
        const r = THREE.MathUtils.lerp(innerR, outerR, Math.min(t, 1));
        rPos[j * 3] = Math.cos(a) * r;
        rPos[j * 3 + 1] = (rand() - 0.5) * 0.14;
        rPos[j * 3 + 2] = Math.sin(a) * r;

        const band = 0.5 + 0.5 * Math.sin(t * 26.0);
        const c = midHue.clone().lerp(starlight, 0.2 + band * 0.25);
        rCol[j * 3] = c.r;
        rCol[j * 3 + 1] = c.g;
        rCol[j * 3 + 2] = c.b;

        rSz[j] = 0.58 + band * 0.36;
        rAl[j] = 0.22 + band * 0.3;
        rPh[j] = rand() * Math.PI * 2;
        rLod[j] = rand();
        rRad[j] = 0.35; // gentle subtle drift on ring plane
        rDrift[j * 3] = (rand() - 0.5) * 0.35;
        rDrift[j * 3 + 1] = (rand() - 0.5) * 0.12;
        rDrift[j * 3 + 2] = (rand() - 0.5) * 0.35;
      }

      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
      rGeo.setAttribute('aColor', new THREE.BufferAttribute(rCol, 3));
      rGeo.setAttribute('aSize', new THREE.BufferAttribute(rSz, 1));
      rGeo.setAttribute('aAlpha', new THREE.BufferAttribute(rAl, 1));
      rGeo.setAttribute('aPhase', new THREE.BufferAttribute(rPh, 1));
      rGeo.setAttribute('aLod', new THREE.BufferAttribute(rLod, 1));
      rGeo.setAttribute('aRadial', new THREE.BufferAttribute(rRad, 1));
      rGeo.setAttribute('aDriftDir', new THREE.BufferAttribute(rDrift, 3));

      this.ringPoints = new THREE.Points(rGeo, this.ringMaterial);
      this.ringTiltGroup.add(this.ringPoints);
    }
  }

  public setHighlightState(_isSelected: boolean, captureProximity: number): void {
    const capMat = this.captureHalo.material as THREE.LineBasicMaterial;
    if (captureProximity > 0) {
      this.captureHalo.visible = true;
      capMat.opacity = 0.18 + captureProximity * 0.52;
      const pulse = 1.0 + Math.sin(performance.now() * 0.008) * 0.02;
      this.captureHalo.scale.setScalar(pulse);
    } else {
      this.captureHalo.visible = false;
      capMat.opacity = 0;
    }
  }

  public update(dt: number, elapsedTime: number, cameraDistance: number, focusOpacityMul = 1.0): void {
    this.material.uniforms.uTime.value = elapsedTime;
    this.ringMaterial.uniforms.uTime.value = elapsedTime;
    this.beaconMaterial.uniforms.uTime.value = elapsedTime;

    // Smoothly dim non-focused planets when immersed near the active planet (idle & close range)
    const targetBodyOp = 0.92 * focusOpacityMul;
    const targetRingOp = 0.88 * focusOpacityMul;
    this.material.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      this.material.uniforms.uOpacity.value as number,
      targetBodyOp,
      1 - Math.exp(-5 * dt)
    );
    this.ringMaterial.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      this.ringMaterial.uniforms.uOpacity.value as number,
      targetRingOp,
      1 - Math.exp(-5 * dt)
    );

    if (this.capturePulse > 0) {
      this.capturePulse += dt * 0.85;
      if (this.capturePulse >= 1) this.capturePulse = 0;
    }
    this.material.uniforms.uCapturePulse.value = this.capturePulse;
    this.ringMaterial.uniforms.uCapturePulse.value = this.capturePulse;

    // Dynamic GPU LOD: smoothly thin distant planets to prevent additive screen-space blowout
    let lodBudget = 1.0;
    if (cameraDistance > 125) {
      lodBudget = THREE.MathUtils.clamp(1.0 - (cameraDistance - 125) / 320, 0.16, 1.0);
    }
    this.material.uniforms.uLodBudget.value = lodBudget;
    this.ringMaterial.uniforms.uLodBudget.value = lodBudget;

    // Distant faint starlight beacon fades in gently beyond 180 units (restrained so far planets stay softer than the active one)
    const beaconOpacity = THREE.MathUtils.clamp((cameraDistance - 180) / 180, 0, 0.36) * focusOpacityMul;
    this.beaconMaterial.uniforms.uOpacity.value = beaconOpacity;
    this.distantBeacon.visible = beaconOpacity > 0.01;

    if (this.points) {
      this.points.rotation.y += this.spinSpeed * dt;
    }
    if (this.ringPoints) {
      this.ringPoints.rotation.y += this.spinSpeed * 0.72 * dt;
    }
  }

  public getParticleCount(): number {
    const body = this.points ? this.points.geometry.attributes.position.count : 0;
    const ring = this.ringPoints ? this.ringPoints.geometry.attributes.position.count : 0;
    return body + ring;
  }

  public getPlanetId(): string {
    return this.planetId;
  }

  public dispose(): void {
    if (this.points) this.points.geometry.dispose();
    if (this.ringPoints) this.ringPoints.geometry.dispose();
    this.material.dispose();
    this.ringMaterial.dispose();
    this.distantBeacon.geometry.dispose();
    this.beaconMaterial.dispose();
    this.proxyMesh.geometry.dispose();
    (this.proxyMesh.material as THREE.Material).dispose();
    this.captureHalo.geometry.dispose();
    (this.captureHalo.material as THREE.Material).dispose();
  }
}
