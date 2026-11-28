import * as THREE from 'three';
import { Planet } from '../../data/types';
import { computeSoftenedGravity } from './math';

export interface CaptureCandidate {
  planet: Planet;
  distance: number;
  normalizedProximity: number; // 0 at boundary, 1 at center
}

/**
 * Constrained gravity field: planets act as fixed/user-positioned gravity wells
 * (no unconstrained N-body drift that destroys layout, PRD §13).
 */
export class GravityField {
  private readonly tmpVec = new THREE.Vector3();
  private readonly sourceVec = new THREE.Vector3();

  /**
   * Total softened gravitational acceleration at a point from all planets
   */
  public sampleAcceleration(point: THREE.Vector3, planets: Planet[], out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    for (const planet of planets) {
      this.sourceVec.set(planet.position[0], planet.position[1], planet.position[2]);
      computeSoftenedGravity(point, this.sourceVec, planet.mass, this.tmpVec);
      out.add(this.tmpVec);
    }
    return out;
  }

  /**
   * Returns all planets whose capture zone contains `point`, sorted by proximity.
   * Capture is decided by user intent / cursor proximity, not just largest mass (PRD §8).
   */
  public findCaptureCandidates(point: THREE.Vector3, planets: Planet[]): CaptureCandidate[] {
    const candidates: CaptureCandidate[] = [];
    for (const planet of planets) {
      this.sourceVec.set(planet.position[0], planet.position[1], planet.position[2]);
      const dist = point.distanceTo(this.sourceVec);
      if (dist <= planet.captureRadius) {
        candidates.push({
          planet,
          distance: dist,
          normalizedProximity: 1 - dist / planet.captureRadius,
        });
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates;
  }
}
