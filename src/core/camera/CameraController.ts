import * as THREE from 'three';
import { ArrivalStyle } from '../navigation/NavigationController';
import { clamp, damp } from '../physics/math';

/**
 * Youniverse V1.1 Cinematic Third-Person Perspective Camera:
 * - 52° cinematic FOV (within 45°–60° range), far plane 3200 for deep-space starfield
 * - Follows the tiny ship in third-person while staying completely independent of ship attitude
 * - Frames nearby monumental planets dramatically (allowing foreground planets to overflow viewport edges)
 * - Free 360° drag look lets user turn in any direction to discover distant planets as faint starlight
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;

  private anchorPoint = new THREE.Vector3(6, 9, 26);
  private lookPoint = new THREE.Vector3(-16, 4, -12);

  private yaw = 0.58;
  private targetYaw = 0.58;
  private pitch = -0.05;
  private targetPitch = -0.05;
  private distance = 12.8;
  private targetDistance = 12.8;

  private readonly minDistance = 2.4;
  private readonly maxDistance = 95;
  public static readonly PLANET_IDLE_DISTANCE = 12.8;
  public static readonly PLANET_REMOTE_DISTANCE = 48.0;

  // Dynamic FOV & cinematic chase/arrival camera state
  private currentFov = 50;
  private cinematicBlend = 0; // 0 = free third-person orbit, 1 = cinematic transit / arrival choreography
  private userOverrodeLook = false;
  private wasInTransit = false;
  private arrivalGlideTimer = 0; // Gentle slow pull-back timer after arriving at a planet (eliminates sudden zoom-out!)
  private lastStyleKey = '';
  private cineCamPos = new THREE.Vector3();
  private cineLookAt = new THREE.Vector3();
  private smoothForward = new THREE.Vector3(0, 0, -1);
  private smoothUp = new THREE.Vector3(0, 1, 0);
  private elapsed = 0;
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpDesiredPos = new THREE.Vector3();
  private readonly tmpDesiredLook = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 3200);
    this.applyImmediate();
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public orbitBy(deltaX: number, deltaY: number): void {
    if (this.cinematicBlend > 0.05 && !this.userOverrodeLook) {
      // Smoothly hand off current camera angle into user's free-look orbit
      const off = new THREE.Vector3().subVectors(this.camera.position, this.anchorPoint);
      const horiz = Math.max(0.01, Math.hypot(off.x, off.z));
      this.yaw = this.targetYaw = Math.atan2(off.x, off.z);
      this.pitch = this.targetPitch = clamp(Math.atan2(off.y, horiz), -1.2, 1.2);
      this.distance = this.targetDistance = clamp(off.length(), this.minDistance, this.maxDistance);
      this.userOverrodeLook = true;
    }
    this.targetYaw -= deltaX * 0.0048;
    this.targetPitch = clamp(this.targetPitch + deltaY * 0.0044, -1.32, 1.32);
  }

  public zoomBy(deltaY: number): void {
    const factor = 1 + deltaY * 0.001;
    this.targetDistance = clamp(this.targetDistance * factor, this.minDistance, this.maxDistance);
    // Cancel automatic arrival glide immediately so manual wheel zoom always feels crisp and responsive
    this.arrivalGlideTimer = 0;
  }

  public setPreferredDistance(dist: number, gentleGlide = false): void {
    this.targetDistance = clamp(dist, this.minDistance, this.maxDistance);
    if (gentleGlide) {
      this.arrivalGlideTimer = 2.4;
    }
  }

  /**
   * Hands off seamlessly from the camera's exact current world position (e.g. after completing a satellite task)
   * with only a whisper-subtle sway and a smooth backward pull to the target idle distance — zero wild swing.
   */
  public pullBackSmoothlyTo(anchorPos: THREE.Vector3, targetDist: number): void {
    this.anchorPoint.copy(anchorPos);
    const off = new THREE.Vector3().subVectors(this.camera.position, this.anchorPoint);
    const horiz = Math.max(0.01, Math.hypot(off.x, off.z));
    const currentYaw = Math.atan2(off.x, off.z);
    const currentPitch = clamp(Math.atan2(off.y, horiz), -0.75, 0.75);
    const currentDist = clamp(off.length(), this.minDistance, this.maxDistance);

    this.yaw = currentYaw;
    this.targetYaw = currentYaw + 0.055; // Subtle ~3° gentle sway while pulling back
    this.pitch = currentPitch;
    this.targetPitch = clamp(currentPitch * 0.85, -0.42, 0.42);
    this.distance = currentDist;
    this.targetDistance = clamp(targetDist, this.minDistance, this.maxDistance);
    this.cinematicBlend = 0;
    this.userOverrodeLook = false;
    this.arrivalGlideTimer = 3.2;
  }

  /**
   * Aligns camera gently behind the ship looking toward a newly chosen target
   * without locking out user free-look afterward.
   */
  public orientToward(
    fromPos: THREE.Vector3,
    toPos: THREE.Vector3,
    preferredDistance?: number,
    gentleGlide = false
  ): void {
    const dx = fromPos.x - toPos.x;
    const dy = fromPos.y - toPos.y;
    const dz = fromPos.z - toPos.z;
    const horiz = Math.max(0.01, Math.hypot(dx, dz));
    const desiredYaw = Math.atan2(dx, dz) + 0.24; // Dramatic off-axis framing so colossal planet overflows viewport edge
    const desiredPitch = clamp(Math.atan2(dy, horiz) - 0.04, -0.45, 0.45);

    // Shortest angular path for yaw
    const diff = ((desiredYaw - this.targetYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.targetYaw += diff;
    this.targetPitch = desiredPitch;

    if (preferredDistance !== undefined) {
      this.targetDistance = clamp(preferredDistance, this.minDistance, this.maxDistance);
    }
    if (gentleGlide) {
      this.userOverrodeLook = false;
      this.arrivalGlideTimer = 3.8;
    }
  }

  public getDistance(): number {
    return this.distance;
  }

  public update(
    dt: number,
    shipPos: THREE.Vector3,
    shipQuat: THREE.Quaternion,
    shipSpeed: number,
    inTransit: boolean,
    arrivalStyle: ArrivalStyle,
    targetWorldPos: THREE.Vector3 | null,
    targetId: string | null
  ): void {
    this.elapsed += dt;

    // Reset manual look override whenever user navigates to a new target or starts transit
    const styleKey = `${targetId ?? 'none'}:${arrivalStyle}`;
    if ((inTransit && !this.wasInTransit) || styleKey !== this.lastStyleKey) {
      this.userOverrodeLook = false;
      this.lastStyleKey = styleKey;
      this.cineCamPos.copy(this.camera.position);
      this.cineLookAt.copy(this.lookPoint);
      this.camera.getWorldDirection(this.smoothForward).normalize();
      this.smoothUp.set(0, 1, 0);
    }

    // When arriving at a planet from transit, hand off seamlessly from exact chase position
    // and glide slowly backward over ~2.6s instead of snapping/jumping out!
    if (!inTransit && this.wasInTransit && arrivalStyle === 'planet_orbit' && !this.userOverrodeLook) {
      const off = new THREE.Vector3().subVectors(this.camera.position, shipPos);
      const horiz = Math.max(0.01, Math.hypot(off.x, off.z));
      this.yaw = this.targetYaw = Math.atan2(off.x, off.z);
      this.pitch = this.targetPitch = clamp(Math.atan2(off.y, horiz), -0.6, 0.6);
      this.distance = clamp(off.length(), this.minDistance, this.maxDistance);
      this.targetDistance = CameraController.PLANET_IDLE_DISTANCE;
      this.cinematicBlend = 0;
      this.arrivalGlideTimer = 4.2;
    }
    this.wasInTransit = inTransit;
    if (this.arrivalGlideTimer > 0) {
      this.arrivalGlideTimer = Math.max(0, this.arrivalGlideTimer - dt);
    }

    const isSatelliteArrival = !inTransit && arrivalStyle !== 'planet_orbit' && targetWorldPos !== null;
    const useCinematic = (inTransit || isSatelliteArrival) && !this.userOverrodeLook;
    this.cinematicBlend = damp(this.cinematicBlend, useCinematic ? 1 : 0, useCinematic ? 2.0 : 1.1, dt);

    // Follow anchor smoothly
    const followLambda = inTransit ? 8.5 : 7.5;
    this.anchorPoint.x = damp(this.anchorPoint.x, shipPos.x, followLambda, dt);
    this.anchorPoint.y = damp(this.anchorPoint.y, shipPos.y, followLambda, dt);
    this.anchorPoint.z = damp(this.anchorPoint.z, shipPos.z, followLambda, dt);

    // Dynamic FOV: silky slow return to 50° upon arrival
    let desiredFov = 50;
    if (inTransit && !this.userOverrodeLook) {
      desiredFov = clamp(50.5 + shipSpeed * 0.12, 50.5, 61);
    } else if (isSatelliteArrival && !this.userOverrodeLook) {
      desiredFov =
        arrivalStyle === 'composite_traverse' ? 48 : arrivalStyle === 'normal_landing' ? 46 : 52;
    }
    this.currentFov = damp(this.currentFov, desiredFov, this.arrivalGlideTimer > 0 ? 0.85 : 2.6, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle living weightless micro-drift (never feels frozen into a static 3D model)
    const driftX = Math.sin(this.elapsed * 0.27) * 0.065;
    const driftY = Math.cos(this.elapsed * 0.21) * 0.045;

    // 1. Standard third-person free-orbit pose (calm, well-weighted pan & distance glide during arrival/onboarding!)
    const angleLambda = this.arrivalGlideTimer > 0 && !this.userOverrodeLook ? 1.45 : 6.2;
    this.yaw = damp(this.yaw, this.targetYaw, angleLambda, dt);
    this.pitch = damp(this.pitch, this.targetPitch, angleLambda, dt);
    const distLambda = this.arrivalGlideTimer > 0 && !this.userOverrodeLook ? 1.25 : 4.8;
    this.distance = damp(this.distance, this.targetDistance, distLambda, dt);

    const cosPitch = Math.cos(this.pitch);
    const orbitCamX = this.anchorPoint.x + Math.sin(this.yaw) * cosPitch * this.distance + driftX;
    const orbitCamY = this.anchorPoint.y + Math.sin(this.pitch) * this.distance + driftY;
    const orbitCamZ = this.anchorPoint.z + Math.cos(this.yaw) * cosPitch * this.distance;
    this.lookPoint.set(this.anchorPoint.x, this.anchorPoint.y + 0.72, this.anchorPoint.z);

    // 2. Cinematic Transit & Satellite Arrival Choreographies
    this.tmpForward.set(0, 0, 1).applyQuaternion(shipQuat).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(shipQuat).normalize();

    // Smooth ONLY the turning direction (slow, graceful rotation on flight & satellite hops — never whips!)
    // while keeping camera tightly anchored to shipPos (ZERO high-speed lag during inter-planet flight!)
    const turnLambda = inTransit ? 1.35 : 1.5;
    this.smoothForward.lerp(this.tmpForward, 1 - Math.exp(-turnLambda * dt)).normalize();
    this.smoothUp.lerp(this.tmpUp, 1 - Math.exp(-turnLambda * dt)).normalize();
    this.tmpRight.crossVectors(this.smoothForward, this.smoothUp).normalize();

    if (inTransit) {
      // Smooth Over-The-Tail Pilot Chase Cam:
      // Gently widens slightly as ship decelerates during braking so arrival handoff feels seamless
      const brakeEase = clamp(1 - shipSpeed / 22, 0, 1);
      const tailDist = clamp(2.55 + shipSpeed * 0.008 + brakeEase * 1.4, 2.55, 4.1);
      this.cineCamPos
        .copy(shipPos)
        .addScaledVector(this.smoothForward, -tailDist)
        .addScaledVector(this.smoothUp, 0.58 + brakeEase * 0.24);
      this.cineLookAt
        .copy(shipPos)
        .addScaledVector(this.smoothForward, 20.0)
        .addScaledVector(this.smoothUp, 0.22);
    } else if (arrivalStyle === 'normal_landing' && targetWorldPos) {
      // Golden-ratio 3/4 companion framing: ship silhouette poised in lower-left, glowing satellite framed cleanly in open space
      const radialOut = new THREE.Vector3().subVectors(shipPos, targetWorldPos);
      if (radialOut.lengthSq() < 0.01) radialOut.set(1, 0, 0);
      radialOut.normalize();
      this.tmpDesiredPos
        .copy(shipPos)
        .addScaledVector(this.smoothForward, -2.55)
        .addScaledVector(radialOut, 1.35)
        .addScaledVector(this.smoothUp, 0.68);
      this.tmpDesiredPos.x += driftX * 1.4;
      this.tmpDesiredPos.y += driftY * 1.4;
      this.tmpDesiredLook.copy(targetWorldPos).lerp(shipPos, 0.26);
      this.cineCamPos.lerp(this.tmpDesiredPos, 1 - Math.exp(-2.6 * dt));
      this.cineLookAt.lerp(this.tmpDesiredLook, 1 - Math.exp(-2.8 * dt));
    } else if (arrivalStyle === 'periodic_orbit' && targetWorldPos) {
      // Sweeping banking companion follow outside the periodic ring so both ring & ship breathe cleanly
      const radialOut = new THREE.Vector3().subVectors(shipPos, targetWorldPos);
      if (radialOut.lengthSq() < 0.01) radialOut.set(1, 0, 0);
      radialOut.normalize();
      this.tmpDesiredPos
        .copy(shipPos)
        .addScaledVector(this.smoothForward, -2.85)
        .addScaledVector(radialOut, 1.55)
        .addScaledVector(this.smoothUp, 1.05);
      this.tmpDesiredLook.copy(targetWorldPos).lerp(shipPos, 0.22);
      this.cineCamPos.lerp(this.tmpDesiredPos, 1 - Math.exp(-3.0 * dt));
      this.cineLookAt.lerp(this.tmpDesiredLook, 1 - Math.exp(-3.0 * dt));
    } else if (arrivalStyle === 'composite_traverse' && targetWorldPos) {
      // Cinematic side-profile companion shot outside the Stardust Cocoon (leaves right side clear for depth spine UI)
      const radialOut = new THREE.Vector3().subVectors(shipPos, targetWorldPos);
      if (radialOut.lengthSq() < 0.01) radialOut.set(1, 0, 0);
      radialOut.normalize();
      this.tmpDesiredPos
        .copy(shipPos)
        .addScaledVector(this.smoothForward, -3.1)
        .addScaledVector(radialOut, 1.95)
        .addScaledVector(this.smoothUp, 0.85);
      this.tmpDesiredPos.x += driftX;
      this.tmpDesiredPos.y += driftY;
      this.tmpDesiredLook.copy(targetWorldPos).lerp(shipPos, 0.14);
      this.cineCamPos.lerp(this.tmpDesiredPos, 1 - Math.exp(-2.8 * dt));
      this.cineLookAt.lerp(this.tmpDesiredLook, 1 - Math.exp(-3.0 * dt));
    } else if (arrivalStyle === 'blackhole_overlook' && targetWorldPos) {
      // Panoramic Event Horizon Overlook: Black Hole accretion disk in foreground, entire universe of planets ahead
      const universeCenter = new THREE.Vector3(34, -8, 52);
      const towardUniverse = new THREE.Vector3().subVectors(universeCenter, targetWorldPos).normalize();
      this.tmpDesiredPos
        .copy(shipPos)
        .addScaledVector(towardUniverse, -8.5)
        .add(new THREE.Vector3(0, 3.2, 0));
      this.tmpDesiredPos.x += driftX * 1.5;
      this.tmpDesiredPos.y += driftY * 1.5;
      // Look past the Black Hole rim out toward the distant planets
      this.tmpDesiredLook.copy(targetWorldPos).lerp(universeCenter, 0.42);
      this.cineCamPos.lerp(this.tmpDesiredPos, 1 - Math.exp(-2.2 * dt));
      this.cineLookAt.lerp(this.tmpDesiredLook, 1 - Math.exp(-2.2 * dt));
    } else {
      this.tmpDesiredPos.set(orbitCamX, orbitCamY, orbitCamZ);
      this.tmpDesiredLook.copy(this.lookPoint);
      this.cineCamPos.lerp(this.tmpDesiredPos, 1 - Math.exp(-3.0 * dt));
      this.cineLookAt.lerp(this.tmpDesiredLook, 1 - Math.exp(-3.0 * dt));
    }

    const b = this.cinematicBlend;
    this.camera.position.set(
      THREE.MathUtils.lerp(orbitCamX, this.cineCamPos.x, b),
      THREE.MathUtils.lerp(orbitCamY, this.cineCamPos.y, b),
      THREE.MathUtils.lerp(orbitCamZ, this.cineCamPos.z, b)
    );
    const finalLook = new THREE.Vector3(
      THREE.MathUtils.lerp(this.lookPoint.x, this.cineLookAt.x, b),
      THREE.MathUtils.lerp(this.lookPoint.y, this.cineLookAt.y, b),
      THREE.MathUtils.lerp(this.lookPoint.z, this.cineLookAt.z, b)
    );
    this.camera.lookAt(finalLook);
  }

  private applyImmediate(): void {
    const cosPitch = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cosPitch * this.distance;
    const offsetY = Math.sin(this.pitch) * this.distance;
    const offsetZ = Math.cos(this.yaw) * cosPitch * this.distance;

    this.camera.position.set(
      this.anchorPoint.x + offsetX,
      this.anchorPoint.y + offsetY,
      this.anchorPoint.z + offsetZ
    );
    this.camera.lookAt(this.lookPoint);
  }
}
