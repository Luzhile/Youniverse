import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so planet appearance is 100% reproducible from seed (PRD §5)
 */
export function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Virtual gravitational constant tuned for Youniverse spatial scale (PRD §13)
 */
export const VIRTUAL_G = 14.0;
export const SOFTENING_EPS = 2.4;

/**
 * Softened Newtonian gravity acceleration:
 * a = G * M * (r_j - r_i) / (|r_j - r_i|^2 + eps^2)^(3/2)
 */
export function computeSoftenedGravity(
  pos: THREE.Vector3,
  sourcePos: THREE.Vector3,
  mass: number,
  out: THREE.Vector3,
  eps = SOFTENING_EPS
): THREE.Vector3 {
  out.subVectors(sourcePos, pos);
  const distSq = out.lengthSq();
  const denom = Math.pow(distSq + eps * eps, 1.5);
  if (denom < 1e-6) return out.set(0, 0, 0);
  return out.multiplyScalar((VIRTUAL_G * mass) / denom);
}

/**
 * Circular orbital velocity v = sqrt(G * M / r)
 */
export function circularOrbitSpeed(mass: number, radius: number): number {
  return Math.sqrt((VIRTUAL_G * mass) / Math.max(radius, 0.5));
}

/**
 * Ideal Kepler orbital period T = 2 * pi * sqrt(a^3 / (G * M))
 */
export function keplerPeriod(mass: number, semiMajorAxis: number): number {
  return 2 * Math.PI * Math.sqrt(Math.pow(Math.max(semiMajorAxis, 0.5), 3) / (VIRTUAL_G * Math.max(mass, 0.1)));
}

/**
 * Tidal acceleration approximation: Δa ≈ 2 * G * M * L / r^3
 */
export function tidalAcceleration(mass: number, bodySpan: number, distance: number): number {
  const r = Math.max(distance, 1.0);
  return (2 * VIRTUAL_G * mass * bodySpan) / (r * r * r);
}

/**
 * Simple 3D smooth pseudo-noise for particle breathing & morph turbulence
 */
export function simpleNoise3(x: number, y: number, z: number, t: number): THREE.Vector3 {
  const nx = Math.sin(x * 0.7 + t * 1.1) * Math.cos(y * 0.6 - t * 0.8);
  const ny = Math.sin(y * 0.7 - t * 0.9) * Math.cos(z * 0.6 + t * 1.2);
  const nz = Math.sin(z * 0.7 + t * 1.0) * Math.cos(x * 0.6 - t * 0.7);
  return new THREE.Vector3(nx, ny, nz);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}
