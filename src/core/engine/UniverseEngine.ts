import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OrbitParams, Planet, SpatialLabelData, Task } from '../../data/types';
import { SelectionRef, useUniverseStore } from '../../store/useUniverseStore';
import { fuiAudio } from '../audio/fuiAudio';
import { CameraController } from '../camera/CameraController';
import { NavigationController } from '../navigation/NavigationController';
import { BLACK_HOLE_POS, BlackHoleVisual } from '../particles/BlackHoleVisual';
import { CometVisual } from '../particles/CometSystem';
import { PlanetVisual } from '../particles/PlanetCloud';
import { PotentialSatelliteVisual, SatelliteVisual } from '../particles/SatelliteCloud';
import { RouteVisual } from '../particles/RouteVisual';
import { SPACE_STATION_POS, SpaceStationVisual } from '../particles/SpaceStationVisual';
import { Starfield } from '../particles/Starfield';
import { CaptureController } from '../physics/CaptureController';
import { GravityField } from '../physics/GravityField';
import { resolvePlanetCollision } from '../physics/LayoutConstraint';
import { MorphSystem } from '../physics/MorphSystem';
import { OrbitalController } from '../physics/OrbitalController';

/**
 * Main Three.js Universe Engine (PRD §13, §14, §17):
 * Decoupled from React render cycle; reads Zustand state imperatively and
 * pushes throttled telemetry & projected spatial labels.
 */
export class UniverseEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private cameraCtrl: CameraController;
  private navCtrl: NavigationController;
  private starfield: Starfield;
  private spaceStation: SpaceStationVisual;
  private blackHole: BlackHoleVisual;
  private routeVisual: RouteVisual;

  private gravityField = new GravityField();
  private orbitalCtrl = new OrbitalController();
  private captureCtrl = new CaptureController();
  private morphSystem = new MorphSystem();

  private planetVisuals = new Map<string, PlanetVisual>();
  private satelliteVisuals = new Map<string, SatelliteVisual>();
  private potentialVisuals = new Map<string, PotentialSatelliteVisual>();
  private cometVisuals = new Map<string, CometVisual>();

  // Subtle tether line while dragging a comet near a planet capture zone
  private captureTether: THREE.Line;
  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private dragPlane = new THREE.Plane();
  private dragIntersect = new THREE.Vector3();

  private draggingCometId: string | null = null;
  private draggingPlanetId: string | null = null;
  private activeCapturePlanetId: string | null = null;
  private isOrbitDragging = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };
  private dragMoved = false;

  private rafId = 0;
  private lastTime = 0;
  private elapsedTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lastTelemetryPush = 0;
  private lastNavNonce = 0;
  private lastBlackHolePulseNonce = 0;
  private wasTransitingToPlanet = false;
  private hasInitialHydratedNav = false;
  private lastPlanetId: string | null = null;
  private onboardingActive = false;
  private disposed = false;

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpGrav = new THREE.Vector3();

  private onLabelsUpdate?: (labels: SpatialLabelData[]) => void;

  constructor(container: HTMLElement, onLabelsUpdate?: (labels: SpatialLabelData[]) => void) {
    this.container = container;
    this.onLabelsUpdate = onLabelsUpdate;

    // Renderer setup (#050609 deep space void, crisp DPR)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setClearColor(0x050609, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // True linear deep-space black so OutputPass sRGB conversion renders velvety #050609 (not lifted grey-blue)
    this.scene.background = new THREE.Color().setRGB(0.0016, 0.002, 0.0034);

    const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
    this.cameraCtrl = new CameraController(aspect);

    // Restrained filmic UnrealBloomPass (fuses stardust ridges & Fresnel crescent without neon blowout)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.cameraCtrl.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.34,
      0.48,
      0.58
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.starfield = new Starfield();
    this.scene.add(this.starfield.group);

    this.spaceStation = new SpaceStationVisual();
    this.scene.add(this.spaceStation.group);

    this.blackHole = new BlackHoleVisual();
    this.scene.add(this.blackHole.group);

    this.routeVisual = new RouteVisual();
    this.scene.add(this.routeVisual.group);

    this.navCtrl = new NavigationController();
    this.scene.add(this.navCtrl.shipGroup);
    this.scene.add(this.navCtrl.trailPoints);

    // Tether line for comet drag-capture feedback
    const tetherGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const tetherMat = new THREE.LineBasicMaterial({
      color: 0xe1e6ef,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.captureTether = new THREE.Line(tetherGeo, tetherMat);
    this.captureTether.visible = false;
    this.scene.add(this.captureTether);

    this.bindEvents();
    this.syncEntitiesFromStore();

    // Initial gentle navigation to first preset planet
    const initialSel = useUniverseStore.getState().selection;
    if (initialSel) {
      this.handleNavigateRequest(initialSel, false);
    }

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public skipNavigation(): void {
    this.navCtrl.skipToTarget();
  }

  public resetOverview(): void {
    // Pull back slightly in third-person to scan the surrounding sky (never forced flat god-view)
    this.navCtrl.cancelNavigation();
    this.cameraCtrl.setPreferredDistance(38, true);
  }

  public setOnboardingActive(active: boolean): void {
    this.onboardingActive = active;
  }

  public pullBackToRemoteView(): void {
    this.cameraCtrl.setPreferredDistance(CameraController.PLANET_REMOTE_DISTANCE, true);
  }

  /**
   * Pulls back smoothly to remote view AND pans the camera to look toward the other planets in deep space,
   * so distant planets & the Space Station are prominently visible across the viewport.
   */
  public showDistantUniverseView(): void {
    const state = useUniverseStore.getState();
    const focusedPlanetId =
      state.selection?.type === 'planet'
        ? state.selection.id
        : state.selection?.type === 'satellite'
          ? state.tasks.find((t) => t.id === state.selection?.id)?.planetId ?? null
          : null;

    const others = state.planets.filter((p) => p.id !== focusedPlanetId);
    if (others.length > 0) {
      const centroid = new THREE.Vector3();
      for (const p of others) {
        centroid.x += p.position[0];
        centroid.y += p.position[1];
        centroid.z += p.position[2];
      }
      centroid.divideScalar(others.length);
      this.cameraCtrl.orientToward(
        this.navCtrl.position,
        centroid,
        CameraController.PLANET_REMOTE_DISTANCE,
        true
      );
    } else {
      this.cameraCtrl.setPreferredDistance(CameraController.PLANET_REMOTE_DISTANCE, true);
    }
  }

  public setIdlePlanetView(): void {
    this.cameraCtrl.setPreferredDistance(CameraController.PLANET_IDLE_DISTANCE, true);
  }

  /**
   * Smoothly frames the active host planet squarely on-screen at idle distance
   * (used by onboarding when returning from a satellite so the planet & + Empty Satellite are guaranteed visible).
   */
  public focusHostPlanetIdle(): void {
    const state = useUniverseStore.getState();
    const pid =
      state.selection?.type === 'planet'
        ? state.selection.id
        : state.selection?.type === 'satellite'
          ? state.tasks.find((t) => t.id === state.selection?.id)?.planetId ?? null
          : state.planets[0]?.id ?? null;
    const planet = pid ? state.planets.find((p) => p.id === pid) : undefined;
    if (planet) {
      const pPos = new THREE.Vector3(planet.position[0], planet.position[1], planet.position[2]);
      this.cameraCtrl.orientToward(
        this.navCtrl.position,
        pPos,
        CameraController.PLANET_IDLE_DISTANCE,
        true
      );
    } else {
      this.cameraCtrl.setPreferredDistance(CameraController.PLANET_IDLE_DISTANCE, true);
    }
  }

  public isActivelyInTransit(): boolean {
    const p = this.navCtrl.phase;
    return p === 'aligning' || p === 'accelerating' || p === 'cruising' || p === 'braking';
  }

  /**
   * Triggers visual completion feedback in 3D:
   * - normal satellite -> particle dissipation animation, then commits archive (PRD §6.1)
   * - periodic / composite -> luminous pulse + immediate state commit
   */
  public completeSatelliteWithFX(taskId: string): void {
    const state = useUniverseStore.getState();
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const vis = this.satelliteVisuals.get(taskId);
    const shouldDissipateAndArchive =
      task.placement === 'satellite' &&
      (task.kind === 'normal' || (task.kind === 'composite' && task.status === 'completed'));

    if (shouldDissipateAndArchive && vis && !state.reducedMotion) {
      if (vis.isDissipating()) return;
      fuiAudio.playCompleteDissolve();
      vis.startDissipation(() => {
        useUniverseStore.getState().toggleTaskComplete(taskId);
      });
      return;
    }

    if (vis && !state.reducedMotion) {
      vis.triggerPulse();
    }
    fuiAudio.playCompleteDissolve();
    state.toggleTaskComplete(taskId);
  }

  public pulseSatellite(taskId: string): void {
    const vis = this.satelliteVisuals.get(taskId);
    if (vis && !useUniverseStore.getState().reducedMotion) {
      vis.triggerPulse();
    }
  }

  public triggerStationScanWave(): void {
    fuiAudio.playScanWave();
    this.spaceStation.triggerScanWave();
  }

  public triggerBlackHoleIntake(): void {
    this.blackHole.triggerIntakePulse();
  }

  /**
   * Button-based comet capture fallback (PRD §17 accessibility: all drag actions have button equivalents)
   */
  public triggerCaptureAnimation(taskId: string, planetId: string): void {
    const comet = this.cometVisuals.get(taskId);
    const planet = useUniverseStore.getState().planets.find((p) => p.id === planetId);
    if (!planet) return;

    if (!comet) {
      useUniverseStore.getState().captureCometToPlanet(taskId, planetId);
      return;
    }

    const existingCount = useUniverseStore
      .getState()
      .tasks.filter((t) => t.planetId === planetId && t.placement === 'satellite').length;
    const targetOrbit: OrbitParams = {
      radius: planet.appearance.radius + 3.6 + existingCount * 1.65,
      inclination: (Math.random() - 0.5) * 0.55,
      phase: Math.atan2(comet.position.z - planet.position[2], comet.position.x - planet.position[0]),
      speed: 0.24,
    };

    this.captureCtrl.startCapture(taskId, comet.position, comet.velocity, planet, targetOrbit, () => {
      this.planetVisuals.get(planetId)?.triggerCapturePulse();
      useUniverseStore.getState().captureCometToPlanet(taskId, planetId);
    });
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private updatePointerNDC(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private getPickableProxies(): THREE.Object3D[] {
    const proxies: THREE.Object3D[] = [this.spaceStation.proxyMesh, this.blackHole.proxyMesh];
    for (const c of this.cometVisuals.values()) proxies.push(c.proxyMesh);
    for (const s of this.satelliteVisuals.values()) proxies.push(s.proxyMesh);
    for (const p of this.potentialVisuals.values()) proxies.push(p.proxyMesh);
    for (const pl of this.planetVisuals.values()) proxies.push(pl.proxyMesh);
    return proxies;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointerPos = { x: e.clientX, y: e.clientY };
    this.dragMoved = false;

    this.updatePointerNDC(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNDC, this.cameraCtrl.camera);

    // In Edit Layout Mode, dragging a planet repositions it with anti-overlap constraints (PRD §5 & A03)
    if (useUniverseStore.getState().editLayoutMode) {
      const planetProxies = Array.from(this.planetVisuals.values()).map((p) => p.proxyMesh);
      const planetHits = this.raycaster.intersectObjects(planetProxies, false);
      if (planetHits.length > 0) {
        const planetId = planetHits[0].object.userData.entityId as string;
        const vis = this.planetVisuals.get(planetId);
        if (vis) {
          this.draggingPlanetId = planetId;
          const camDir = new THREE.Vector3();
          this.cameraCtrl.camera.getWorldDirection(camDir);
          this.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), vis.group.position);
          useUniverseStore.getState().selectEntity({ type: 'planet', id: planetId }, false);
          this.renderer.domElement.style.cursor = 'grabbing';
          return;
        }
      }
    }

    // Check if user grabbed a comet for drag-capture
    const cometProxies = Array.from(this.cometVisuals.values()).map((c) => c.proxyMesh);
    const cometHits = this.raycaster.intersectObjects(cometProxies, false);
    if (cometHits.length > 0) {
      const cometId = cometHits[0].object.userData.entityId as string;
      const comet = this.cometVisuals.get(cometId);
      if (comet && !this.captureCtrl.isCapturing(cometId)) {
        this.draggingCometId = cometId;
        const camDir = new THREE.Vector3();
        this.cameraCtrl.camera.getWorldDirection(camDir);
        this.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), comet.position);
        useUniverseStore.getState().selectEntity({ type: 'comet', id: cometId }, false);
        this.renderer.domElement.style.cursor = 'grabbing';
        return;
      }
    }

    this.isOrbitDragging = true;
  };

  private onPointerMove = (e: PointerEvent): void => {
    const dx = e.clientX - this.lastPointerPos.x;
    const dy = e.clientY - this.lastPointerPos.y;
    this.lastPointerPos = { x: e.clientX, y: e.clientY };

    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 4) {
      this.dragMoved = true;
    }

    if (this.draggingPlanetId) {
      const state = useUniverseStore.getState();
      const planet = state.planets.find((p) => p.id === this.draggingPlanetId);
      if (!planet) return;
      this.updatePointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNDC, this.cameraCtrl.camera);

      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragIntersect)) {
        const resolved = resolvePlanetCollision(
          this.dragIntersect,
          planet.appearance.radius,
          planet.id,
          state.planets
        );
        state.movePlanetPosition(
          planet.id,
          [Number(resolved.x.toFixed(2)), Number(resolved.y.toFixed(2)), Number(resolved.z.toFixed(2))],
          false
        );
      }
      return;
    }

    if (this.draggingCometId) {
      const comet = this.cometVisuals.get(this.draggingCometId);
      if (!comet) return;
      this.updatePointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNDC, this.cameraCtrl.camera);

      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragIntersect)) {
        // Track drag velocity for dynamic comet tail
        comet.velocity.subVectors(this.dragIntersect, comet.position).multiplyScalar(12);
        comet.position.copy(this.dragIntersect);

        // Evaluate capture candidates (PRD §8)
        const planets = useUniverseStore.getState().planets;
        const candidates = this.gravityField.findCaptureCandidates(comet.position, planets);
        if (candidates.length > 0) {
          this.activeCapturePlanetId = candidates[0].planet.id;
          const posAttr = this.captureTether.geometry.attributes.position as THREE.BufferAttribute;
          posAttr.setXYZ(0, comet.position.x, comet.position.y, comet.position.z);
          posAttr.setXYZ(
            1,
            candidates[0].planet.position[0],
            candidates[0].planet.position[1],
            candidates[0].planet.position[2]
          );
          posAttr.needsUpdate = true;
          this.captureTether.visible = true;
        } else {
          this.activeCapturePlanetId = null;
          this.captureTether.visible = false;
        }
      }
      return;
    }

    if (this.isOrbitDragging) {
      this.cameraCtrl.orbitBy(dx, dy);
      return;
    }

    // Hover cursor feedback
    this.updatePointerNDC(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNDC, this.cameraCtrl.camera);
    const hits = this.raycaster.intersectObjects(this.getPickableProxies(), false);
    this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'default';
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.draggingPlanetId) {
      const planetId = this.draggingPlanetId;
      this.draggingPlanetId = null;
      this.renderer.domElement.style.cursor = 'default';
      const planet = useUniverseStore.getState().planets.find((p) => p.id === planetId);
      if (planet) {
        useUniverseStore.getState().movePlanetPosition(planet.id, planet.position, true);
      }
      return;
    }

    if (this.draggingCometId) {
      const cometId = this.draggingCometId;
      const targetPlanetId = this.activeCapturePlanetId;
      this.draggingCometId = null;
      this.activeCapturePlanetId = null;
      this.captureTether.visible = false;
      this.renderer.domElement.style.cursor = 'default';

      if (targetPlanetId) {
        this.triggerCaptureAnimation(cometId, targetPlanetId);
      } else {
        // Released outside capture zone: stays unassigned (PRD §8 & A07)
        const comet = this.cometVisuals.get(cometId);
        if (comet) comet.velocity.multiplyScalar(0.18);
      }
      return;
    }

    this.isOrbitDragging = false;

    // Click selection if pointer barely moved
    if (!this.dragMoved) {
      this.updatePointerNDC(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNDC, this.cameraCtrl.camera);
      const hits = this.raycaster.intersectObjects(this.getPickableProxies(), false);
      if (hits.length > 0) {
        const { entityType, entityId } = hits[0].object.userData as {
          entityType: 'planet' | 'satellite' | 'comet' | 'potential' | 'station' | 'blackhole';
          entityId: string;
        };
        useUniverseStore.getState().selectEntity({ type: entityType, id: entityId }, true);
      }
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.cameraCtrl.zoomBy(e.deltaY);
  };

  private onResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.cameraCtrl.setAspect(w / h);
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    // Global search shortcut Ctrl+K / Cmd+K
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      useUniverseStore.getState().setSearchOpen(!useUniverseStore.getState().searchOpen);
      return;
    }
    // Cancel drags or modals on Escape (PRD §8 & A07)
    if (e.key === 'Escape') {
      if (this.draggingPlanetId) {
        this.draggingPlanetId = null;
        this.renderer.domElement.style.cursor = 'default';
      } else if (this.draggingCometId) {
        this.draggingCometId = null;
        this.activeCapturePlanetId = null;
        this.captureTether.visible = false;
        this.renderer.domElement.style.cursor = 'default';
      }
    }
  };

  private handleNavigateRequest(target: SelectionRef, instant: boolean): void {
    if (!target) return;
    const state = useUniverseStore.getState();

    // Sync all planetary clearance envelopes into NavigationController so ship NEVER clips through any planet
    this.navCtrl.setObstacles(
      state.planets.map((p) => ({
        id: p.id,
        center: new THREE.Vector3(p.position[0], p.position[1], p.position[2]),
        safeRadius: p.appearance.radius * 1.24 + 1.8,
      }))
    );

    if (target.type === 'planet') {
      const planet = state.planets.find((p) => p.id === target.id);
      if (!planet) return;
      const pPos = new THREE.Vector3(planet.position[0], planet.position[1], planet.position[2]);
      // Intimate close-orbit standoff so the monumental planet looms & overflows the viewport edge
      const standoff = planet.appearance.radius * 1.26 + 2.2;
      const prevTarget = this.navCtrl.getCurrentTarget();
      const returningFromOwnSat =
        (prevTarget?.kind === 'satellite' || prevTarget?.kind === 'potential') &&
        prevTarget.hostPlanetCenter &&
        prevTarget.hostPlanetCenter.distanceToSquared(pPos) < 1;

      const planetNavTarget = {
        id: planet.id,
        kind: 'planet' as const,
        getPosition: (out: THREE.Vector3) => {
          const latest = useUniverseStore.getState().planets.find((p) => p.id === planet.id);
          return latest
            ? out.set(latest.position[0], latest.position[1], latest.position[2])
            : out.copy(pPos);
        },
        standoffDistance: standoff,
        arrivalMode: 'orbiting' as const,
        arrivalStyle: 'planet_orbit' as const,
        hostPlanetCenter: pPos,
        hostPlanetSafeRadius: planet.appearance.radius * 1.24 + 1.8,
      };

      if (returningFromOwnSat) {
        // Ship smoothly turns back onto host planet orbit while camera holds steady with a gentle sway & smooth pull-back to idle
        this.navCtrl.settleToOrbit(planetNavTarget);
        this.cameraCtrl.pullBackSmoothlyTo(this.navCtrl.position, CameraController.PLANET_IDLE_DISTANCE);
      } else {
        this.navCtrl.navigateTo(planetNavTarget, instant);
        this.cameraCtrl.orientToward(this.navCtrl.position, pPos, CameraController.PLANET_IDLE_DISTANCE);
      }

      const isSwitchingPlanet =
        this.hasInitialHydratedNav && this.lastPlanetId !== null && this.lastPlanetId !== planet.id;
      const keepPendingAutoOpen = this.wasTransitingToPlanet && this.lastPlanetId === planet.id;
      this.lastPlanetId = planet.id;

      if (
        instant &&
        isSwitchingPlanet &&
        !returningFromOwnSat &&
        !this.onboardingActive &&
        state.activeSurface === 'none'
      ) {
        useUniverseStore.getState().openSurface('context_index');
      }
      this.wasTransitingToPlanet =
        !instant && !returningFromOwnSat && (isSwitchingPlanet || keepPendingAutoOpen);
      this.hasInitialHydratedNav = true;
    } else if (target.type === 'satellite') {
      this.wasTransitingToPlanet = false;
      const sat = this.satelliteVisuals.get(target.id);
      const task = state.tasks.find((t) => t.id === target.id);
      if (!sat || !task) return;
      const hostPlanet = task.planetId ? state.planets.find((p) => p.id === task.planetId) : undefined;
      const arrivalStyle =
        task.kind === 'composite'
          ? ('composite_traverse' as const)
          : task.kind === 'periodic'
            ? ('periodic_orbit' as const)
            : ('normal_landing' as const);

      this.navCtrl.navigateTo(
        {
          id: task.id,
          kind: 'satellite',
          getPosition: (out) => {
            const v = this.satelliteVisuals.get(task.id);
            return v ? out.copy(v.group.position) : out;
          },
          standoffDistance: task.kind === 'composite' ? 2.5 : task.kind === 'periodic' ? 2.15 : 1.15,
          arrivalMode:
            task.kind === 'composite' ? 'traversing' : task.kind === 'periodic' ? 'orbiting' : 'landing',
          arrivalStyle,
          hostPlanetCenter: hostPlanet
            ? new THREE.Vector3(hostPlanet.position[0], hostPlanet.position[1], hostPlanet.position[2])
            : undefined,
          hostPlanetSafeRadius: hostPlanet ? hostPlanet.appearance.radius * 1.24 + 1.8 : undefined,
          getStepProgress:
            task.kind === 'composite'
              ? () => {
                  const latest = useUniverseStore.getState().tasks.find((t) => t.id === task.id);
                  if (!latest?.steps || latest.steps.length === 0) return 0;
                  const done = latest.steps.filter((s) => s.status !== 'pending').length;
                  return done / latest.steps.length;
                }
              : undefined,
        },
        instant
      );
      this.cameraCtrl.orientToward(this.navCtrl.position, sat.group.position, 4.2);
    } else if (target.type === 'potential') {
      this.wasTransitingToPlanet = false;
      const pot = this.potentialVisuals.get(target.id);
      if (!pot) return;
      this.navCtrl.navigateTo(
        {
          id: target.id,
          kind: 'potential',
          getPosition: (out) => {
            const v = this.potentialVisuals.get(target.id);
            return v ? out.copy(v.group.position) : out;
          },
          standoffDistance: 4.0,
          arrivalMode: 'orbiting',
        },
        instant
      );
      this.cameraCtrl.orientToward(this.navCtrl.position, pot.group.position, 7.0);
    } else if (target.type === 'comet') {
      this.wasTransitingToPlanet = false;
      const comet = this.cometVisuals.get(target.id);
      if (!comet) return;
      this.navCtrl.navigateTo(
        {
          id: target.id,
          kind: 'comet',
          getPosition: (out) => {
            const v = this.cometVisuals.get(target.id);
            return v ? out.copy(v.position) : out;
          },
          standoffDistance: 5.0,
          arrivalMode: 'orbiting',
        },
        instant
      );
      this.cameraCtrl.orientToward(this.navCtrl.position, comet.position, 8.5);
    } else if (target.type === 'station') {
      this.wasTransitingToPlanet = false;
      const sPos = new THREE.Vector3(SPACE_STATION_POS[0], SPACE_STATION_POS[1], SPACE_STATION_POS[2]);
      this.navCtrl.navigateTo(
        {
          id: 'space-station',
          kind: 'planet',
          getPosition: (out) => out.copy(sPos),
          standoffDistance: 12.5,
          arrivalMode: 'orbiting',
        },
        instant
      );
      this.cameraCtrl.orientToward(this.navCtrl.position, sPos, 11);
    } else if (target.type === 'blackhole') {
      this.wasTransitingToPlanet = false;
      const bPos = new THREE.Vector3(BLACK_HOLE_POS[0], BLACK_HOLE_POS[1], BLACK_HOLE_POS[2]);
      this.navCtrl.navigateTo(
        {
          id: 'black-hole',
          kind: 'planet',
          getPosition: (out) => out.copy(bPos),
          standoffDistance: 24,
          arrivalMode: 'orbiting',
          arrivalStyle: 'blackhole_overlook',
        },
        instant
      );
      this.cameraCtrl.orientToward(this.navCtrl.position, bPos, 16);
    }
  }

  private syncEntitiesFromStore(): void {
    const state = useUniverseStore.getState();
    const planetsById = new Map<string, Planet>(state.planets.map((p) => [p.id, p]));

    // 1. Sync Planets
    const activePlanetIds = new Set(state.planets.map((p) => p.id));
    for (const [id, vis] of this.planetVisuals) {
      if (!activePlanetIds.has(id)) {
        this.scene.remove(vis.group);
        vis.dispose();
        this.planetVisuals.delete(id);
      }
    }
    for (const planet of state.planets) {
      let vis = this.planetVisuals.get(planet.id);
      if (!vis) {
        vis = new PlanetVisual(planet);
        this.scene.add(vis.group);
        this.planetVisuals.set(planet.id, vis);
      } else {
        vis.sync(planet);
      }
    }

    // 2. Sync Satellites
    const satTasks = state.tasks.filter((t) => t.placement === 'satellite' && t.planetId);
    const activeSatIds = new Set(satTasks.map((t) => t.id));
    for (const [id, vis] of this.satelliteVisuals) {
      if (!activeSatIds.has(id)) {
        this.scene.remove(vis.group);
        this.scene.remove(vis.orbitLine);
        vis.dispose();
        this.satelliteVisuals.delete(id);
      }
    }
    for (const task of satTasks) {
      const planet = planetsById.get(task.planetId!);
      if (!planet) continue;
      let vis = this.satelliteVisuals.get(task.id);
      if (!vis) {
        vis = new SatelliteVisual(task, planet.appearance.color, planet.position);
        this.scene.add(vis.group);
        this.scene.add(vis.orbitLine);
        this.satelliteVisuals.set(task.id, vis);
      } else {
        vis.sync(task, planet.appearance.color);
        vis.updateOrbitCenter(task, planet.position);
      }
      const hasSelectedSat = state.selection?.type === 'satellite';
      const isSelectedSat = hasSelectedSat && state.selection?.id === task.id;
      const planetVis = this.planetVisuals.get(planet.id);
      const nearHostPlanet = planetVis
        ? this.cameraCtrl.camera.position.distanceTo(planetVis.group.position) < planet.appearance.radius * 5.2
        : false;
      // When a specific satellite is selected, hide all OTHER satellites' orbit lines for clean focus
      vis.orbitLine.visible = hasSelectedSat ? isSelectedSat : state.showOrbits || nearHostPlanet;
      vis.setSelected(isSelectedSat);
    }

    // 3. Sync Comets
    const cometTasks = state.tasks.filter((t) => t.placement === 'comet');
    const activeCometIds = new Set(cometTasks.map((t) => t.id));
    for (const [id, vis] of this.cometVisuals) {
      if (!activeCometIds.has(id)) {
        this.scene.remove(vis.group);
        this.scene.remove(vis.getTrailObject());
        vis.dispose();
        this.cometVisuals.delete(id);
      }
    }
    for (const task of cometTasks) {
      if (!this.cometVisuals.has(task.id)) {
        const vis = new CometVisual(task);
        this.scene.add(vis.group);
        this.scene.add(vis.getTrailObject());
        this.cometVisuals.set(task.id, vis);
      }
    }

    // 4. Sync Potential Satellites (AI Suggestions)
    const activeSugIds = new Set(state.suggestions.map((s) => s.id));
    for (const [id, vis] of this.potentialVisuals) {
      if (!activeSugIds.has(id)) {
        this.scene.remove(vis.group);
        vis.dispose();
        this.potentialVisuals.delete(id);
      }
    }
    for (const sug of state.suggestions) {
      const planet = planetsById.get(sug.targetPlanetId);
      if (!planet) continue;
      let vis = this.potentialVisuals.get(sug.id);
      if (!vis) {
        vis = new PotentialSatelliteVisual(sug, planet.appearance.color, this.morphSystem);
        this.scene.add(vis.group);
        this.potentialVisuals.set(sug.id, vis);
      }
      if (sug.state === 'condensing') vis.setMode('condensing');
      else if (sug.state === 'dispersing') vis.setMode('dispersing');
      else vis.setMode('diffuse');
    }

    // 4.5 Sync Black Hole deferred remnants & intake/eject pulse
    const deferredCount = state.tasks.filter(
      (t) => t.placement === 'blackhole' || t.status === 'deferred'
    ).length;
    this.blackHole.syncDeferredCount(deferredCount);
    if (state.blackHolePulseNonce !== this.lastBlackHolePulseNonce) {
      this.lastBlackHolePulseNonce = state.blackHolePulseNonce;
      this.blackHole.triggerIntakePulse();
    }

    // 5. Handle explicit navigation requests
    if (state.navRequest && state.navRequest.nonce !== this.lastNavNonce) {
      this.lastNavNonce = state.navRequest.nonce;
      this.handleNavigateRequest(state.navRequest.target, state.navRequest.instant);
    }
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    // Pause updates if tab hidden (PRD §17)
    if (document.hidden) {
      this.lastTime = now;
      return;
    }

    const rawDt = (now - this.lastTime) / 1000;
    const dt = Math.min(rawDt, 0.05); // Fixed max step stability cap
    this.lastTime = now;
    this.elapsedTime += dt;

    this.syncEntitiesFromStore();

    const state = useUniverseStore.getState();
    const planetsById = new Map<string, Planet>(state.planets.map((p) => [p.id, p]));

    // Update Starfield & P1 Deep-Space Structures
    this.starfield.update(this.elapsedTime);
    this.spaceStation.update(dt, this.elapsedTime);
    this.blackHole.update(dt, this.elapsedTime);

    const resolveEntityWorldPos = (ref: { type: 'planet' | 'task'; id: string }): THREE.Vector3 | null => {
      if (ref.type === 'planet') {
        const pv = this.planetVisuals.get(ref.id);
        return pv ? pv.group.position : null;
      }
      const sv = this.satelliteVisuals.get(ref.id);
      if (sv) return sv.group.position;
      const cv = this.cometVisuals.get(ref.id);
      return cv ? cv.position : null;
    };

    // Update Active Route 3D Stardust Path
    const activeRoute = state.activeRouteId
      ? state.routes.find((r) => r.id === state.activeRouteId)
      : undefined;
    if (activeRoute && activeRoute.nodes.length >= 2) {
      const pts: THREE.Vector3[] = [];
      for (const node of activeRoute.nodes) {
        const pos = resolveEntityWorldPos(node);
        if (pos) pts.push(pos.clone());
      }
      this.routeVisual.update(pts, activeRoute.currentIndex, this.elapsedTime);
    } else {
      this.routeVisual.update([], 0, this.elapsedTime);
    }

    // Update Planets & Distance LOD + Context Immersion Dimming (idle/close -> dim other planets; remote -> reveal all)
    const camPos = this.cameraCtrl.camera.position;
    const camOrbitDist = this.cameraCtrl.getDistance();
    const focusedHostPlanetId =
      state.selection?.type === 'planet'
        ? state.selection.id
        : state.selection?.type === 'satellite'
          ? state.tasks.find((t) => t.id === state.selection?.id)?.planetId ?? null
          : state.selection?.type === 'potential'
            ? state.suggestions.find((s) => s.id === state.selection?.id)?.targetPlanetId ?? null
            : null;
    const remoteReveal = THREE.MathUtils.smoothstep(camOrbitDist, 22, 42);
    const otherPlanetMul =
      this.isActivelyInTransit() || !focusedHostPlanetId || this.draggingCometId
        ? 1.0
        : THREE.MathUtils.lerp(0.14, 1.0, remoteReveal);

    const draggingComet = this.draggingCometId ? this.cometVisuals.get(this.draggingCometId) : null;
    for (const planet of state.planets) {
      const vis = this.planetVisuals.get(planet.id);
      if (!vis) continue;
      const camDist = camPos.distanceTo(vis.group.position);
      const isHost = planet.id === focusedHostPlanetId;
      vis.update(dt, this.elapsedTime, camDist, isHost ? 1.0 : otherPlanetMul);

      let captureProximity = 0;
      if (draggingComet) {
        const d = draggingComet.position.distanceTo(vis.group.position);
        if (d < planet.captureRadius) {
          captureProximity = 1 - d / planet.captureRadius;
        }
      }
      const isSelected = state.selection?.type === 'planet' && state.selection.id === planet.id;
      vis.setHighlightState(isSelected, captureProximity);
    }

    // Update Satellites (analytic orbits)
    for (const task of state.tasks) {
      if (task.placement !== 'satellite' || !task.planetId || !task.orbit) continue;
      const planet = planetsById.get(task.planetId);
      const vis = this.satelliteVisuals.get(task.id);
      if (!planet || !vis) continue;
      this.orbitalCtrl.evaluatePosition(planet.position, task.orbit, this.elapsedTime, vis.group.position);
      vis.update(dt, this.elapsedTime);
    }

    // Update Potential Satellites (MorphSystem condensation & dispersion)
    for (const sug of state.suggestions) {
      const planet = planetsById.get(sug.targetPlanetId);
      const vis = this.potentialVisuals.get(sug.id);
      if (!planet || !vis) continue;
      this.orbitalCtrl.evaluatePosition(planet.position, sug.orbit, this.elapsedTime, vis.group.position);
      const finished = vis.update(dt, this.elapsedTime, this.morphSystem);
      if (finished) {
        if (sug.state === 'condensing') {
          state.finalizeCondensedSuggestion(sug.id);
        } else if (sug.state === 'dispersing') {
          state.removeSuggestion(sug.id);
        }
      }
    }

    // Update Active Comet Captures
    this.captureCtrl.update(dt, this.elapsedTime, planetsById, (center, orbit, t, out) =>
      this.orbitalCtrl.evaluatePosition(center, orbit, t, out)
    );

    // Update Comets (gentle ambient drift + softened gravity bend when not dragged/capturing)
    for (const [taskId, comet] of this.cometVisuals) {
      const activeCap = this.captureCtrl.getCaptureState(taskId);
      if (activeCap) {
        comet.position.copy(activeCap.position);
        comet.velocity.copy(activeCap.velocity);
        // Trail fades as capture progresses
        comet.update(dt, this.elapsedTime, comet.velocity.length() * (1 - activeCap.progress * 0.85));
      } else if (this.draggingCometId === taskId) {
        comet.update(dt, this.elapsedTime);
      } else {
        // Gentle bounded drift with subtle softened gravity curve
        this.gravityField.sampleAcceleration(comet.position, state.planets, this.tmpGrav);
        comet.velocity.addScaledVector(this.tmpGrav, dt * 0.08);

        // Soft boundary tether so unassigned comets never fly off into infinity
        const distFromOrigin = comet.position.length();
        if (distFromOrigin > 38) {
          comet.velocity.addScaledVector(comet.position, -0.025 * dt);
        }
        // Speed clamp
        const spd = comet.velocity.length();
        if (spd > 4.2) comet.velocity.multiplyScalar(4.2 / spd);
        if (spd < 0.7) comet.velocity.multiplyScalar(1 + 0.5 * dt);

        comet.position.addScaledVector(comet.velocity, dt);
        comet.update(dt, this.elapsedTime);
      }
    }

    // Update Ship Auto-Navigation
    this.navCtrl.update(dt, this.elapsedTime);

    // Camera follows ship with distinct cinematic transit & satellite arrival choreography
    const inTransit =
      this.navCtrl.phase === 'aligning' ||
      this.navCtrl.phase === 'accelerating' ||
      this.navCtrl.phase === 'cruising' ||
      this.navCtrl.phase === 'braking';

    // Auto-open Context Index sidebar upon arriving at a clicked planet (suppressed during onboarding)
    if (this.wasTransitingToPlanet && !inTransit && this.navCtrl.getArrivalStyle() === 'planet_orbit') {
      this.wasTransitingToPlanet = false;
      const curState = useUniverseStore.getState();
      if (!this.onboardingActive && curState.activeSurface === 'none' && curState.selection?.type === 'planet') {
        curState.openSurface('context_index');
      }
    }
    const hasTargetPos = this.navCtrl.getTargetPosition(this.tmpVec);
    this.cameraCtrl.update(
      dt,
      this.navCtrl.position,
      this.navCtrl.shipGroup.quaternion,
      this.navCtrl.velocity.length(),
      inTransit,
      this.navCtrl.getArrivalStyle(),
      hasTargetPos ? this.tmpVec : null,
      this.navCtrl.getCurrentTarget()?.id ?? null
    );

    // Render with restrained filmic Bloom
    this.composer.render();

    // Project 2D spatial labels imperatively (avoids heavy React re-renders)
    if (this.onLabelsUpdate) {
      this.onLabelsUpdate(state.showLabels ? this.computeSpatialLabels(state.planets, state.tasks) : []);
    }

    // Throttled telemetry update (every 250ms)
    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (now - this.lastTelemetryPush > 250) {
      const fps = this.fpsAccum > 0 ? Math.round(this.fpsFrames / this.fpsAccum) : 60;
      let totalParticles =
        this.starfield.getParticleCount() + this.spaceStation.getParticleCount() + this.blackHole.getParticleCount();
      for (const p of this.planetVisuals.values()) totalParticles += p.getParticleCount();
      for (const s of this.satelliteVisuals.values()) totalParticles += s.getParticleCount();
      for (const pot of this.potentialVisuals.values()) totalParticles += pot.getParticleCount();
      for (const c of this.cometVisuals.values()) totalParticles += c.getParticleCount();

      state.setTelemetry({
        fps,
        particleCount: totalParticles,
        navPhase: this.navCtrl.phase,
        shipSpeed: Number(this.navCtrl.velocity.length().toFixed(1)),
        cameraDistance: Number(this.cameraCtrl.getDistance().toFixed(1)),
      });
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.lastTelemetryPush = now;
    }
  };

  private computeSpatialLabels(planets: Planet[], tasks: Task[]): SpatialLabelData[] {
    const labels: SpatialLabelData[] = [];
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const camPos = this.cameraCtrl.camera.position;
    const selection = useUniverseStore.getState().selection;
    const suggestions = useUniverseStore.getState().suggestions;

    const projectPoint = (worldPos: THREE.Vector3) => {
      this.tmpProj.copy(worldPos).project(this.cameraCtrl.camera);
      const visible = this.tmpProj.z < 1 && this.tmpProj.z > -1;
      const x = (this.tmpProj.x * 0.5 + 0.5) * width;
      const y = (-this.tmpProj.y * 0.5 + 0.5) * height;
      const dist = camPos.distanceTo(worldPos);
      return { x, y, dist, visible };
    };

    const camOrbitDist = this.cameraCtrl.getDistance();
    const focusedHostPlanetId =
      selection?.type === 'planet'
        ? selection.id
        : selection?.type === 'satellite'
          ? tasks.find((t) => t.id === selection.id)?.planetId ?? null
          : selection?.type === 'potential'
            ? suggestions.find((s) => s.id === selection.id)?.targetPlanetId ?? null
            : null;
    const remoteReveal = THREE.MathUtils.smoothstep(camOrbitDist, 22, 42);
    const otherLabelMul =
      this.isActivelyInTransit() || !focusedHostPlanetId || this.draggingCometId
        ? 1.0
        : THREE.MathUtils.lerp(0.0, 1.0, remoteReveal);

    // Planet labels (other planets dim/hide in idle & close immersion, awaken smoothly toward remote view)
    for (const planet of planets) {
      const vis = this.planetVisuals.get(planet.id);
      if (!vis) continue;
      const isHost = planet.id === focusedHostPlanetId;
      const isCaptureCandidate = this.activeCapturePlanetId === planet.id;
      if (!isHost && !isCaptureCandidate && otherLabelMul < 0.04) continue;
      this.tmpVec.copy(vis.group.position);
      this.tmpVec.y += planet.appearance.radius + 2.6;
      const p = projectPoint(this.tmpVec);
      if (!p.visible) continue;
      const taskCount = tasks.filter((t) => t.planetId === planet.id && t.placement === 'satellite').length;
      const baseOp = THREE.MathUtils.clamp(1.15 - p.dist / 420, 0.46, 0.96);
      labels.push({
        id: planet.id,
        type: 'planet',
        title: planet.name,
        subtitle: isCaptureCandidate
          ? '松开以捕获入轨'
          : p.dist > 140
            ? `${Math.round(p.dist)} ly`
            : `${taskCount} 卫星`,
        x: THREE.MathUtils.clamp(p.x, 86, width - 86),
        y: THREE.MathUtils.clamp(p.y, 58, height - 76),
        opacity: isHost || isCaptureCandidate ? baseOp : baseOp * otherLabelMul,
        visible: true,
        color: planet.appearance.color,
        isSelected: selection?.type === 'planet' && selection.id === planet.id,
        isCaptureCandidate,
      });
    }

    // Satellite labels (higher minimum contrast, edge-clamped)
    for (const task of tasks) {
      if (task.placement !== 'satellite') continue;
      const vis = this.satelliteVisuals.get(task.id);
      if (!vis) continue;
      this.tmpVec.copy(vis.group.position);
      this.tmpVec.y += 1.7;
      const p = projectPoint(this.tmpVec);
      if (!p.visible || p.dist > 82) continue;
      const isSelected = selection?.type === 'satellite' && selection.id === task.id;
      const opacity = isSelected ? 0.98 : THREE.MathUtils.clamp(1.2 - p.dist / 85, 0.56, 0.92);

      const kindTag = task.kind === 'periodic' ? '周期' : task.kind === 'composite' ? '复合' : '';
      labels.push({
        id: task.id,
        type: 'satellite',
        title: task.title,
        subtitle: task.status === 'dormant' ? '休眠' : kindTag,
        x: THREE.MathUtils.clamp(p.x, 86, width - 86),
        y: THREE.MathUtils.clamp(p.y, 58, height - 76),
        opacity,
        visible: true,
        color: '#EEF2F8',
        isSelected,
      });
    }

    // Potential AI satellite labels
    for (const sug of suggestions) {
      const vis = this.potentialVisuals.get(sug.id);
      if (!vis) continue;
      this.tmpVec.copy(vis.group.position);
      this.tmpVec.y += 1.5;
      const p = projectPoint(this.tmpVec);
      if (!p.visible || p.dist > 70) continue;
      labels.push({
        id: sug.id,
        type: 'potential',
        title: sug.title,
        subtitle: sug.state === 'condensing' ? '凝聚中…' : 'AI 线索',
        x: THREE.MathUtils.clamp(p.x, 86, width - 86),
        y: THREE.MathUtils.clamp(p.y, 58, height - 76),
        opacity: THREE.MathUtils.clamp(1.15 - p.dist / 75, 0.52, 0.94),
        visible: true,
        color: '#C8B0E5',
        isSelected: selection?.type === 'potential' && selection.id === sug.id,
      });
    }

    // Comet labels
    for (const task of tasks) {
      if (task.placement !== 'comet') continue;
      const vis = this.cometVisuals.get(task.id);
      if (!vis) continue;
      this.tmpVec.copy(vis.position);
      this.tmpVec.y += 1.4;
      const p = projectPoint(this.tmpVec);
      if (!p.visible) continue;
      labels.push({
        id: task.id,
        type: 'comet',
        title: task.title,
        subtitle: this.draggingCometId === task.id ? '拖向行星捕获区' : '彗星',
        x: THREE.MathUtils.clamp(p.x, 86, width - 86),
        y: THREE.MathUtils.clamp(p.y, 58, height - 76),
        opacity: 0.94,
        visible: true,
        color: '#DEC49C',
        isSelected: selection?.type === 'comet' && selection.id === task.id,
      });
    }

    // Space Station & Black Hole spatial labels (P1)
    {
      this.tmpVec.set(SPACE_STATION_POS[0], SPACE_STATION_POS[1] + 7.2, SPACE_STATION_POS[2]);
      const sp = projectPoint(this.tmpVec);
      if (sp.visible) {
        labels.push({
          id: 'space-station',
          type: 'station',
          title: '空间站',
          subtitle: sp.dist > 140 ? `${Math.round(sp.dist)} ly` : '全局扫描与调度',
          x: THREE.MathUtils.clamp(sp.x, 86, width - 86),
          y: THREE.MathUtils.clamp(sp.y, 58, height - 76),
          opacity: THREE.MathUtils.clamp(1.1 - sp.dist / 360, 0.42, 0.92),
          visible: true,
          color: '#9BB9EB',
          isSelected: selection?.type === 'station',
        });
      }

      this.tmpVec.set(BLACK_HOLE_POS[0], BLACK_HOLE_POS[1] + 9.5, BLACK_HOLE_POS[2]);
      const bp = projectPoint(this.tmpVec);
      if (bp.visible) {
        const deferredCount = tasks.filter((t) => t.placement === 'blackhole' || t.status === 'deferred').length;
        labels.push({
          id: 'black-hole',
          type: 'blackhole',
          title: '黑洞',
          subtitle: deferredCount > 0 ? `${deferredCount} 搁置` : bp.dist > 140 ? `${Math.round(bp.dist)} ly` : '搁置与恢复',
          x: THREE.MathUtils.clamp(bp.x, 86, width - 86),
          y: THREE.MathUtils.clamp(bp.y, 58, height - 76),
          opacity: THREE.MathUtils.clamp(1.1 - bp.dist / 360, 0.42, 0.92),
          visible: true,
          color: '#E8C9A0',
          isSelected: selection?.type === 'blackhole',
        });
      }
    }

    // 2D Overlap Detection & Avoidance pass (V1.2 §6):
    // Priority: selected / capture candidate > planets > comets > satellites > potentials
    const priority = (l: SpatialLabelData) =>
      (l.isSelected || l.isCaptureCandidate ? 10 : 0) +
      (l.type === 'planet' ? 4 : l.type === 'comet' ? 3 : l.type === 'satellite' ? 2 : 1);

    labels.sort((a, b) => priority(b) - priority(a));

    const placed: Array<{ x: number; y: number; halfW: number; h: number }> = [];
    for (const l of labels) {
      const estHalfW = Math.min(110, Math.max(42, (l.title.length * 12 + (l.subtitle?.length ?? 0) * 7) * 0.55));
      const boxH = 22;

      for (let attempt = 0; attempt < 12; attempt++) {
        const hit = placed.find(
          (b) => Math.abs(l.x - b.x) < estHalfW + b.halfW && Math.abs(l.y - b.y) < boxH
        );
        if (!hit) break;
        // Near bottom edge, always stack upward (-1); near top edge, always stack downward (+1)
        const dir = hit.y > height - 130 ? -1 : hit.y < 130 ? 1 : l.y >= hit.y ? 1 : -1;
        l.y = THREE.MathUtils.clamp(hit.y + dir * (boxH + 4), 72, height - 76);
      }

      placed.push({ x: l.x, y: l.y, halfW: estHalfW, h: boxH });
    }

    return labels;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.unbindEvents();

    for (const v of this.planetVisuals.values()) v.dispose();
    for (const v of this.satelliteVisuals.values()) v.dispose();
    for (const v of this.potentialVisuals.values()) v.dispose();
    for (const v of this.cometVisuals.values()) v.dispose();
    this.starfield.dispose();
    this.navCtrl.dispose();
    this.captureTether.geometry.dispose();
    (this.captureTether.material as THREE.Material).dispose();

    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
