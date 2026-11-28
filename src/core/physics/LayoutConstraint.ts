import * as THREE from 'three';
import { Planet, Vec3 } from '../../data/types';

const MIN_SURFACE_GAP = 42;

/**
 * V1.1 Vast 3D Anti-overlap spatial constraint:
 * Prevents planet overlap in monumental 3D space without ever displacing existing planets.
 */
export function resolvePlanetCollision(
  desired: THREE.Vector3,
  radius: number,
  selfId: string | null,
  planets: Planet[]
): THREE.Vector3 {
  const out = desired.clone();
  const otherPos = new THREE.Vector3();
  const diff = new THREE.Vector3();

  for (let pass = 0; pass < 4; pass++) {
    let pushed = false;
    for (const p of planets) {
      if (p.id === selfId) continue;
      otherPos.set(p.position[0], p.position[1], p.position[2]);
      const minDist = radius + p.appearance.radius + MIN_SURFACE_GAP;
      diff.subVectors(out, otherPos);
      const dist = diff.length();
      if (dist < minDist) {
        if (dist < 0.01) {
          diff.set(1, 0.35, 0.6).normalize();
        } else {
          diff.divideScalar(dist);
        }
        out.copy(otherPos).addScaledVector(diff, minDist);
        pushed = true;
      }
    }
    if (!pushed) break;
  }

  return out;
}

/**
 * Finds a clean non-overlapping position in vast true-3D space for newly created planets
 */
export function findFreePlanetPosition(radius: number, planets: Planet[]): Vec3 {
  const count = planets.length;
  const goldenAngle = 2.399963229728653;
  const ringDist = 175 + Math.sqrt(count + 1) * 58;
  const angle = count * goldenAngle + 0.85;
  const y = (((count * 7) % 5) - 2) * 44;

  const candidate = new THREE.Vector3(Math.cos(angle) * ringDist, y, Math.sin(angle) * ringDist);
  const resolved = resolvePlanetCollision(candidate, radius, null, planets);
  return [
    Number(resolved.x.toFixed(2)),
    Number(resolved.y.toFixed(2)),
    Number(resolved.z.toFixed(2)),
  ];
}
