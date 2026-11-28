import * as THREE from 'three';
import { OrbitParams, Planet } from '../../data/types';
import { computeSoftenedGravity } from './math';

export interface ActiveCapture {
  taskId: string;
  targetPlanetId: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  targetOrbit: OrbitParams;
  progress: number; // 0 -> 1
  duration: number;
  startPos: THREE.Vector3;
  onComplete: () => void;
}

/**
 * Controlled braking + curved orbital insertion for comets (PRD §8 & §13):
 * Pure two-body gravity cannot permanently capture an unbound comet, so we apply
 * softened gravity + velocity damping + smooth orbital tangency steering.
 */
export class CaptureController {
  private captures = new Map<string, ActiveCapture>();
  private readonly tmpGrav = new THREE.Vector3();
  private readonly tmpDesired = new THREE.Vector3();
  private readonly tmpPlanetPos = new THREE.Vector3();

  public startCapture(
    taskId: string,
    startPos: THREE.Vector3,
    initialVelocity: THREE.Vector3,
    planet: Planet,
    targetOrbit: OrbitParams,
    onComplete: () => void
  ): void {
    this.captures.set(taskId, {
      taskId,
      targetPlanetId: planet.id,
      position: startPos.clone(),
      velocity: initialVelocity.clone(),
      targetOrbit,
      progress: 0,
      duration: 1.45,
      startPos: startPos.clone(),
      onComplete,
    });
  }

  public isCapturing(taskId: string): boolean {
    return this.captures.has(taskId);
  }

  public getCaptureState(taskId: string): ActiveCapture | undefined {
    return this.captures.get(taskId);
  }

  public update(
    dt: number,
    elapsedTime: number,
    planetsById: Map<string, Planet>,
    evaluateOrbitPos: (center: [number, number, number], orbit: OrbitParams, t: number, out: THREE.Vector3) => THREE.Vector3
  ): void {
    const completed: ActiveCapture[] = [];

    for (const cap of this.captures.values()) {
      const planet = planetsById.get(cap.targetPlanetId);
      if (!planet) {
        completed.push(cap);
        continue;
      }

      cap.progress = Math.min(1, cap.progress + dt / cap.duration);
      this.tmpPlanetPos.set(planet.position[0], planet.position[1], planet.position[2]);

      // Target orbital point
      evaluateOrbitPos(planet.position, cap.targetOrbit, elapsedTime, this.tmpDesired);

      // Softened gravity pull + dissipative braking + steering toward target orbital slot
      computeSoftenedGravity(cap.position, this.tmpPlanetPos, planet.mass, this.tmpGrav);
      const springStrength = 3.5 + cap.progress * 14.0;
      const damping = 2.6 + cap.progress * 5.0;

      const ax = this.tmpGrav.x * 0.4 + (this.tmpDesired.x - cap.position.x) * springStrength - cap.velocity.x * damping;
      const ay = this.tmpGrav.y * 0.4 + (this.tmpDesired.y - cap.position.y) * springStrength - cap.velocity.y * damping;
      const az = this.tmpGrav.z * 0.4 + (this.tmpDesired.z - cap.position.z) * springStrength - cap.velocity.z * damping;

      cap.velocity.x += ax * dt;
      cap.velocity.y += ay * dt;
      cap.velocity.z += az * dt;

      cap.position.addScaledVector(cap.velocity, dt);

      // Smooth final lock-in so transition to analytic orbit is seamless
      if (cap.progress > 0.72) {
        const blend = (cap.progress - 0.72) / 0.28;
        cap.position.lerp(this.tmpDesired, blend * blend);
      }

      if (cap.progress >= 1) {
        completed.push(cap);
      }
    }

    for (const cap of completed) {
      this.captures.delete(cap.taskId);
      cap.onComplete();
    }
  }
}
