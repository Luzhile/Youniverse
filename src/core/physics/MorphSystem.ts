import * as THREE from 'three';

/**
 * Condensation & Dispersion physics (PRD §13):
 * a = a_gravity + k * (p_target - p) - γ * v + a_noise
 * Used for Potential Satellite condensation (accept -> solid satellite)
 * and dispersion (reject -> diffuse & fade).
 */
export interface MorphParticleSet {
  count: number;
  positions: Float32Array;
  velocities: Float32Array;
  targets: Float32Array;
  mode: 'diffuse' | 'condensing' | 'dispersing';
  progress: number;
  opacity: number;
}

export class MorphSystem {
  public createSet(count: number, diffuseRadius: number, targetRadius: number): MorphParticleSet {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const targets = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      // Diffuse cloud initial position
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const rDiff = diffuseRadius * (0.45 + Math.pow(Math.random(), 0.55) * 0.85);
      positions[i * 3] = rDiff * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = rDiff * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = rDiff * Math.cos(phi);

      // Condensed target sphere position
      const rTarg = targetRadius * Math.pow(Math.random(), 0.4);
      targets[i * 3] = rTarg * Math.sin(phi) * Math.cos(theta);
      targets[i * 3 + 1] = rTarg * Math.sin(phi) * Math.sin(theta);
      targets[i * 3 + 2] = rTarg * Math.cos(phi);
    }

    return {
      count,
      positions,
      velocities,
      targets,
      mode: 'diffuse',
      progress: 0,
      opacity: 0.52,
    };
  }

  public step(set: MorphParticleSet, dt: number, elapsedTime: number): boolean {
    const { count, positions, velocities, targets, mode } = set;

    if (mode === 'diffuse') {
      // Gentle breathing drift around diffuse cloud
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const px = positions[i3];
        const py = positions[i3 + 1];
        const pz = positions[i3 + 2];
        const phase = i * 0.37 + elapsedTime * 0.9;
        const ax = Math.sin(phase) * 0.25 - px * 0.08;
        const ay = Math.cos(phase * 0.8) * 0.25 - py * 0.08;
        const az = Math.sin(phase * 1.15) * 0.25 - pz * 0.08;
        velocities[i3] = (velocities[i3] + ax * dt) * 0.96;
        velocities[i3 + 1] = (velocities[i3 + 1] + ay * dt) * 0.96;
        velocities[i3 + 2] = (velocities[i3 + 2] + az * dt) * 0.96;
        positions[i3] += velocities[i3] * dt;
        positions[i3 + 1] += velocities[i3 + 1] * dt;
        positions[i3 + 2] += velocities[i3 + 2] * dt;
      }
      set.opacity = 0.48 + Math.sin(elapsedTime * 1.6) * 0.08;
      return false;
    }

    if (mode === 'condensing') {
      // Spring-damped convergence + gentle swirl into tight satellite core
      set.progress = Math.min(1, set.progress + dt * 0.95);
      const k = 9.0 + set.progress * 12.0;
      const gamma = 4.2;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const dx = targets[i3] - positions[i3];
        const dy = targets[i3 + 1] - positions[i3 + 1];
        const dz = targets[i3 + 2] - positions[i3 + 2];

        // Subtle tangential swirl while condensing
        const swirl = (1 - set.progress) * 2.2;
        const ax = k * dx - gamma * velocities[i3] - positions[i3 + 2] * swirl;
        const ay = k * dy - gamma * velocities[i3 + 1];
        const az = k * dz - gamma * velocities[i3 + 2] + positions[i3] * swirl;

        velocities[i3] += ax * dt;
        velocities[i3 + 1] += ay * dt;
        velocities[i3 + 2] += az * dt;

        positions[i3] += velocities[i3] * dt;
        positions[i3 + 1] += velocities[i3 + 1] * dt;
        positions[i3 + 2] += velocities[i3 + 2] * dt;
      }
      set.opacity = THREE.MathUtils.lerp(0.55, 1.0, set.progress);
      return set.progress >= 1;
    }

    // Dispersing (rejected suggestion)
    set.progress = Math.min(1, set.progress + dt * 1.1);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const px = positions[i3];
      const py = positions[i3 + 1];
      const pz = positions[i3 + 2];
      const len = Math.sqrt(px * px + py * py + pz * pz) + 0.01;
      const push = 4.2;
      velocities[i3] += (px / len) * push * dt;
      velocities[i3 + 1] += (py / len) * push * dt;
      velocities[i3 + 2] += (pz / len) * push * dt;
      positions[i3] += velocities[i3] * dt;
      positions[i3 + 1] += velocities[i3 + 1] * dt;
      positions[i3 + 2] += velocities[i3 + 2] * dt;
    }
    set.opacity = Math.max(0, 0.52 * (1 - set.progress));
    return set.progress >= 1;
  }
}
