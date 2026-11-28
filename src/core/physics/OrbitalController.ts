import * as THREE from 'three';
import { OrbitParams, Vec3 } from '../../data/types';

/**
 * Analytic orbital position evaluator (PRD §13):
 * Uses stable analytic circular/inclined orbits rather than per-frame Euler integration
 * so satellites never drift away or collide.
 */
export class OrbitalController {
  public evaluatePosition(
    planetCenter: Vec3,
    orbit: OrbitParams,
    elapsedTime: number,
    out: THREE.Vector3
  ): THREE.Vector3 {
    const angle = orbit.phase + elapsedTime * orbit.speed;
    const xLocal = Math.cos(angle) * orbit.radius;
    const zLocal = Math.sin(angle) * orbit.radius;

    // Apply orbital inclination around X axis
    const cosInc = Math.cos(orbit.inclination);
    const sinInc = Math.sin(orbit.inclination);
    const yRot = -zLocal * sinInc;
    const zRot = zLocal * cosInc;

    return out.set(planetCenter[0] + xLocal, planetCenter[1] + yRot, planetCenter[2] + zRot);
  }

  public evaluateTangentVelocity(orbit: OrbitParams, elapsedTime: number, out: THREE.Vector3): THREE.Vector3 {
    const angle = orbit.phase + elapsedTime * orbit.speed;
    const vx = -Math.sin(angle) * orbit.radius * orbit.speed;
    const vz = Math.cos(angle) * orbit.radius * orbit.speed;

    const cosInc = Math.cos(orbit.inclination);
    const sinInc = Math.sin(orbit.inclination);
    return out.set(vx, -vz * sinInc, vz * cosInc);
  }
}
