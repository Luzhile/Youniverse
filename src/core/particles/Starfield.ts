import * as THREE from 'three';
import { createSeededRandom } from '../physics/math';
import { createParticleMaterial } from './shaders';

/**
 * Youniverse V1.1 Multi-Depth 3D Parallax Starfield:
 * - True volumetric 3D layers (near dust motes, mid-space stars, deep-void sparse stars)
 * - Generates natural parallax as the ship & camera move through deep space
 * - Near-black void dominance, sparse distant stars, zero nebula textures
 */
export class Starfield {
  public readonly group = new THREE.Group();
  private layers: Array<{ points: THREE.Points; material: THREE.ShaderMaterial }> = [];

  constructor() {
    // Layer 1: Near-field sparse cosmic dust motes (strongest parallax during ship flight)
    this.addLayer({
      seed: 11027,
      count: 420,
      minR: 35,
      maxR: 280,
      sizeMin: 0.28,
      sizeMax: 0.62,
      alphaMin: 0.08,
      alphaMax: 0.22,
      opacity: 0.62,
    });

    // Layer 2: Mid-space sparse stars
    this.addLayer({
      seed: 42079,
      count: 900,
      minR: 280,
      maxR: 780,
      sizeMin: 0.42,
      sizeMax: 1.05,
      alphaMin: 0.24,
      alphaMax: 0.56,
      opacity: 0.88,
    });

    // Layer 3: Deep-void distant pinpoint stars
    this.addLayer({
      seed: 88177,
      count: 1150,
      minR: 780,
      maxR: 1650,
      sizeMin: 0.48,
      sizeMax: 1.25,
      alphaMin: 0.28,
      alphaMax: 0.66,
      opacity: 0.92,
    });
  }

  private addLayer(cfg: {
    seed: number;
    count: number;
    minR: number;
    maxR: number;
    sizeMin: number;
    sizeMax: number;
    alphaMin: number;
    alphaMax: number;
    opacity: number;
  }): void {
    const rand = createSeededRandom(cfg.seed);
    const positions = new Float32Array(cfg.count * 3);
    const colors = new Float32Array(cfg.count * 3);
    const sizes = new Float32Array(cfg.count);
    const alphas = new Float32Array(cfg.count);
    const phases = new Float32Array(cfg.count);

    const starlight = new THREE.Color('#DCE3EE');
    const coolTint = new THREE.Color('#9BB9EB');
    const warmTint = new THREE.Color('#DEC49C');

    for (let i = 0; i < cfg.count; i++) {
      const u = rand();
      const v = rand();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      // Volumetric radial distribution
      const r = THREE.MathUtils.lerp(cfg.minR, cfg.maxR, Math.pow(rand(), 0.72));

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tintRoll = rand();
      const c =
        tintRoll < 0.82
          ? starlight
          : tintRoll < 0.92
            ? starlight.clone().lerp(coolTint, 0.25)
            : starlight.clone().lerp(warmTint, 0.22);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = THREE.MathUtils.lerp(cfg.sizeMin, cfg.sizeMax, Math.pow(rand(), 2.4));
      alphas[i] = THREE.MathUtils.lerp(cfg.alphaMin, cfg.alphaMax, rand());
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const material = createParticleMaterial({
      opacity: cfg.opacity,
      sizeScale: 0.82,
      breathAmp: 0.03,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;

    this.group.add(points);
    this.layers.push({ points, material });
  }

  public update(elapsedTime: number): void {
    for (const layer of this.layers) {
      layer.material.uniforms.uTime.value = elapsedTime;
    }
  }

  public getParticleCount(): number {
    return this.layers.reduce((acc, l) => acc + l.points.geometry.attributes.position.count, 0);
  }

  public dispose(): void {
    for (const l of this.layers) {
      l.points.geometry.dispose();
      l.material.dispose();
    }
  }
}
